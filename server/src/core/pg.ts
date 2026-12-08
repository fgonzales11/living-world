import postgres from 'postgres';
import { gzipSync } from 'node:zlib';
import { MOVING, type Delta, type Observation, type SourceHealth } from '../../../shared/model.ts';
import type { FrameRow, History } from './db.ts';
import type { Store } from './store.ts';

/**
 * History in Postgres, for hosts whose disk does not last (Vercel). The same tables as the SQLite history, in a schema of
 * their own so a database's public API never sees them, plus the live relay: the poller writes every delta and, now and
 * then, a whole snapshot; the web servers read them back (see relay.ts).
 *
 * Writes go through one queue in order and never make the caller wait. The feeds' small memories (kv) are read at start
 * and kept in memory, so reading them stays as immediate as it was with SQLite.
 */
const S = 'living';
/** Times are whole milliseconds in the tables. SQLite let a feed's fractional ones through; bigint does not. */
const ms = (x: number | null | undefined) => (x == null || !Number.isFinite(x) ? null : Math.round(x));
const SCHEMA = `
  create schema if not exists ${S};
  create table if not exists ${S}.frames(t bigint primary key, n int not null, body bytea not null);
  create table if not exists ${S}.events(id text primary key, kind text, source text, t bigint, start bigint, stop bigint, lat double precision, lon double precision, first_seen bigint, last_seen bigint, body text);
  create index if not exists events_seen on ${S}.events(last_seen);
  create table if not exists ${S}.env(key text, t bigint, body text, primary key(key, t));
  create table if not exists ${S}.obs(id text, t bigint, body text, primary key(id, t));
  create table if not exists ${S}.kv(k text primary key, v text, exp bigint);
  create table if not exists ${S}.health(id text primary key, last_success bigint, latency double precision, newest bigint, ok int not null default 0, fail int not null default 0);
  create table if not exists ${S}.snapshot(id int primary key, writer text not null, seq bigint not null, at bigint not null, body bytea not null);
  create table if not exists ${S}.delta(seq bigserial primary key, writer text not null, at bigint not null, body text not null);
  create index if not exists delta_at on ${S}.delta(at);
`;

/** The connection string Vercel's Supabase and Neon integrations give carries settings of their own; only sslmode means anything here. */
export function cleanUrl(url: string) {
  const u = new URL(url), keep = u.searchParams.get('sslmode');
  u.search = ''; if (keep) u.searchParams.set('sslmode', keep);
  return u.toString();
}

export class PgDb implements History {
  private kv = new Map<string, { v: any; exp: number | null }>();
  private tail: Promise<unknown> = Promise.resolve();
  private pending = 0;
  private closed = false;
  private lastSeq = 0;

  private constructor(readonly sql: postgres.Sql) {}

  /** Connects, makes the tables if they are missing, and reads the feeds' memories when this process will use them. */
  static async open(url: string, o: { kv: boolean } = { kv: true }) {
    const sql = postgres(cleanUrl(url), {
      // a pooler in transaction mode (Supabase on 6543) cannot keep prepared statements between queries
      prepare: false, max: +(process.env.PG_POOL ?? 4), idle_timeout: 30, connect_timeout: 15, onnotice: () => {},
      // counts and times are bigint in the tables; they fit in a JS number
      types: { bigint: { to: 20, from: [20], parse: (x: string) => Number(x), serialize: (x: number) => String(x) } },
    });
    // Processes that start together (a poller and web servers) would race to make the same tables. A lock held for the length
    // of one transaction lets one make them while the others wait; it also works through a pooler in transaction mode.
    await sql.begin(async (tx) => { await tx`select pg_advisory_xact_lock(7316542)`; await tx.unsafe(SCHEMA); });
    const db = new PgDb(sql);
    if (o.kv) for (const r of await sql<{ k: string; v: string; exp: number | null }[]>`select k, v, exp from ${sql(S)}.kv where exp is null or exp > ${Date.now()}`) {
      try { db.kv.set(r.k, { v: JSON.parse(r.v), exp: r.exp }); } catch { /* a bad row is skipped */ }
    }
    return db;
  }

  /** Runs writes one after another. If the database is away so long that writes pile up, the oldest kinds that matter least are dropped. */
  private later(what: string, fn: () => Promise<unknown>, droppable = false): boolean {
    if (this.closed || (droppable && this.pending > 300)) return false;
    this.pending++;
    this.tail = this.tail.then(fn).catch((e) => console.error(`history ${what}:`, e?.message ?? e)).finally(() => { this.pending--; });
    return true;
  }
  /** Resolves when every write asked for so far is done. */
  settled() { return this.tail; }

  // ------------------------------------------------------------ writes
  writeFrame(store: Store, t = Date.now()) {
    const rows: FrameRow[] = [];
    for (const e of store.entities.values()) if (MOVING.has(e.kind) && t - e.t < 15 * 60e3)
      rows.push([e.id, e.kind, +e.lat.toFixed(5), +e.lon.toFixed(5), Math.round(e.alt ?? 0), Math.round(e.heading ?? -1), +(e.speed ?? 0).toFixed(1), e.label, String(e.props.color ?? '')]);
    if (rows.length) {
      const sec = Math.round(t / 1000), body = gzipSync(JSON.stringify(rows), { level: 6 });
      this.later('frame', () => this.sql`insert into ${this.sql(S)}.frames values (${sec}, ${rows.length}, ${body}) on conflict (t) do update set n = excluded.n, body = excluded.body`, true);
    }
    return rows.length;
  }

  writeEvents(store: Store, seen: Map<string, string>) {
    const now = Date.now(), changed: Record<string, unknown>[] = [], same: string[] = [];
    for (const e of store.events.values()) {
      const body = JSON.stringify(e);
      if (seen.get(e.id) === body) { same.push(e.id); continue; }
      seen.set(e.id, body);
      changed.push({ id: e.id, kind: e.kind, source: e.source, t: ms(e.t), start: ms(e.start), stop: ms(e.end), lat: e.lat ?? null, lon: e.lon ?? null, first_seen: now, last_seen: now, body });
    }
    for (const id of seen.keys()) if (!store.events.has(id)) seen.delete(id);
    const env = [...store.envs.values()].map((r) => ({ key: r.key, t: ms(r.t), body: JSON.stringify(r) }));
    const sql = this.sql;
    // if the write fails, everything is written again next time, not only what changed after
    this.later('events', () => sql.begin(async (tx) => {
      for (let i = 0; i < changed.length; i += 1000) await tx`insert into ${sql(S)}.events ${sql(changed.slice(i, i + 1000))}
        on conflict (id) do update set last_seen = excluded.last_seen, body = excluded.body, start = excluded.start, stop = excluded.stop`;
      if (same.length) await tx`update ${sql(S)}.events set last_seen = ${now} where id = any(${same})`;
      if (env.length) await tx`insert into ${sql(S)}.env ${sql(env)} on conflict do nothing`;
    }).catch((e) => { seen.clear(); throw e; }));
  }

  writeObs(o: Observation) {
    const body = JSON.stringify(o);
    this.later('obs', () => this.sql`insert into ${this.sql(S)}.obs values (${o.id}, ${ms(o.t)}, ${body}) on conflict (id, t) do update set body = excluded.body`);
  }

  writeHealth(h: SourceHealth, ok: boolean) {
    const r = { id: h.id, s: ms(h.lastSuccess), l: h.latencyMs ?? null, n: ms(h.newestObservation), ok: ok ? 1 : 0, f: ok ? 0 : 1 };
    this.later('health', () => this.sql`insert into ${this.sql(S)}.health (id, last_success, latency, newest, ok, fail) values (${r.id}, ${r.s}, ${r.l}, ${r.n}, ${r.ok}, ${r.f})
      on conflict (id) do update set last_success = coalesce(excluded.last_success, health.last_success), latency = coalesce(excluded.latency, health.latency),
      newest = coalesce(excluded.newest, health.newest), ok = health.ok + excluded.ok, fail = health.fail + excluded.fail`, true);
  }

  kvGet(k: string) {
    const r = this.kv.get(k);
    return !r || (r.exp && r.exp < Date.now()) ? undefined : r.v;
  }
  kvSet(k: string, v: unknown, ttl?: number) {
    const exp = ttl ? Date.now() + ttl : null, text = JSON.stringify(v ?? null);
    this.kv.set(k, { v: JSON.parse(text), exp });
    this.later('kv', () => this.sql`insert into ${this.sql(S)}.kv values (${k}, ${text}, ${exp}) on conflict (k) do update set v = excluded.v, exp = excluded.exp`);
  }

  prune(frameHours: number, eventDays: number) {
    const now = Date.now(), sql = this.sql;
    for (const [k, r] of this.kv) if (r.exp && r.exp < now) this.kv.delete(k);
    this.later('prune', async () => {
      await sql`delete from ${sql(S)}.frames where t < ${Math.floor((now - frameHours * 3600e3) / 1000)}`;
      await sql`delete from ${sql(S)}.events where last_seen < ${now - eventDays * 86400e3}`;
      await sql`delete from ${sql(S)}.env where t < ${now - eventDays * 86400e3}`;
      await sql`delete from ${sql(S)}.obs where t < ${now - eventDays * 86400e3}`;
      await sql`delete from ${sql(S)}.kv where exp is not null and exp < ${now}`;
    });
  }

  // ------------------------------------------------------------ reads
  async range() {
    const [r] = await this.sql<{ a: number | null; b: number | null; n: number }[]>`select min(t) a, max(t) b, count(*) n from ${this.sql(S)}.frames`;
    return { from: (r?.a ?? 0) * 1000, to: (r?.b ?? 0) * 1000, frames: r?.n ?? 0 };
  }
  async density(buckets = 96) {
    const { from, to } = await this.range(); if (!to) return [];
    const w = Math.max(1, Math.ceil((to - from) / 1000 / buckets));
    return this.sql<{ t: number; n: number }[]>`select (t / ${w}) * ${w} as t, avg(n)::int as n from ${this.sql(S)}.frames group by 1 order by 1`;
  }
  block(b: number, n = 24) {
    return this.sql<{ t: number; body: Buffer }[]>`select t, body from ${this.sql(S)}.frames where t >= ${b * 300} and t < ${b * 300 + 300} order by t limit ${n}`;
  }
  async envAt(t: number) {
    const rows = await this.sql<{ body: string }[]>`select distinct on (key) body from ${this.sql(S)}.env where t <= ${t} order by key, t desc`;
    return rows.map((r) => JSON.parse(r.body));
  }
  async obsBetween(from: number, to: number) {
    const rows = await this.sql<{ body: string }[]>`select body from ${this.sql(S)}.obs where t between ${from} and ${to} order by t desc limit 300`;
    return rows.map((r) => JSON.parse(r.body));
  }
  health() { return this.sql`select * from ${this.sql(S)}.health` as Promise<any[]>; }

  // ------------------------------------------------------------ live relay
  /** Publishes one delta; its number orders it against the snapshots. False when it had to be dropped: readers then need a new snapshot. */
  pushDelta(writer: string, d: Delta): boolean {
    const body = JSON.stringify(d), at = ms(d.now) ?? Date.now();
    return this.later('delta', async () => { const [r] = await this.sql<{ seq: number }[]>`insert into ${this.sql(S)}.delta (writer, at, body) values (${writer}, ${at}, ${body}) returning seq`; this.lastSeq = r.seq; }, true);
  }
  /** Publishes the whole state. It holds every delta published before it, so a reader continues from the deltas after `seq`. */
  pushSnapshot(writer: string, snap: Delta) {
    const body = gzipSync(JSON.stringify(snap), { level: 4 });
    this.later('snapshot', () => this.sql`insert into ${this.sql(S)}.snapshot values (1, ${writer}, ${this.lastSeq}, ${ms(snap.now) ?? Date.now()}, ${body})
      on conflict (id) do update set writer = excluded.writer, seq = excluded.seq, at = excluded.at, body = excluded.body`, true);
  }
  /** Deltas are only needed until the next snapshot or two. */
  pruneDeltas(keepMs: number) { const before = Date.now() - keepMs; this.later('delta prune', () => this.sql`delete from ${this.sql(S)}.delta where at < ${before}`); }
  async readSnapshot() {
    const [r] = await this.sql<{ writer: string; seq: number; at: number; body: Buffer }[]>`select writer, seq, at, body from ${this.sql(S)}.snapshot where id = 1`;
    return r ?? null;
  }
  async snapshotWriter() {
    const [r] = await this.sql<{ writer: string; at: number }[]>`select writer, at from ${this.sql(S)}.snapshot where id = 1`;
    return r ?? null;
  }
  readDeltas(after: number, writer: string, limit = 500) {
    return this.sql<{ seq: number; body: string }[]>`select seq, body from ${this.sql(S)}.delta where seq > ${after} and writer = ${writer} order by seq limit ${limit}`;
  }

  async close() {
    // writes asked for from here on (a feed finishing as the process stops) are let go
    const last = this.tail; this.closed = true;
    await Promise.race([last, new Promise((r) => setTimeout(r, 4000))]);
    await this.sql.end({ timeout: 2 });
  }
}
