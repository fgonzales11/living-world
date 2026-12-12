import { randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import type { Delta } from '../../../shared/model.ts';
import type { PgDb } from './pg.ts';
import type { Store } from './store.ts';

/**
 * The live city, passed from the one process that polls the feeds to the web servers that show it, through Postgres.
 *
 * The poller writes each delta as its store makes it, and the whole state every SNAPSHOT_MS. A web server starts from the
 * snapshot and applies the deltas that came after it, about once a second. Each poller writes under a name of its own, and
 * a web server follows the name of the latest snapshot: while a new deployment takes over, readers move to the new poller
 * at its first snapshot. A delta the poller could not write also gets the poller a new name, so no reader goes on without it.
 */
const SNAPSHOT_MS = 30000, KEEP_DELTAS_MS = 180000;

export function publish(store: Store, db: PgDb) {
  let writer = randomUUID();
  const snapshot = () => { store.flush(); db.pushSnapshot(writer, store.snapshot()); };
  const off = store.onDelta((d) => { if (!db.pushDelta(writer, d)) { writer = randomUUID(); console.warn('relay: a delta was dropped; starting over with a new snapshot'); setTimeout(snapshot, 0); } });
  const timers = [setTimeout(snapshot, 3000), setInterval(snapshot, SNAPSHOT_MS), setInterval(() => db.pruneDeltas(KEEP_DELTAS_MS), 60000)];
  return () => { off(); timers.forEach((t) => clearInterval(t)); };
}

export class Mirror {
  private writer = ''; private seq = 0; private checkedAt = 0; private busy: Promise<void> | null = null; private timer?: NodeJS.Timeout;
  /** When the state was last brought up to date, and when the poller last made it. */
  syncedAt = 0; sourceAt = 0;

  constructor(private store: Store, private db: PgDb, private everyMs = 1000) {}

  start() { const loop = () => { this.sync().catch(() => {}).finally(() => { this.timer = setTimeout(loop, this.everyMs); }); }; loop(); }
  stop() { clearTimeout(this.timer); }

  /** Up to date to within `maxAgeMs`, for a request that is about to show the state. */
  async fresh(maxAgeMs = 2500) { if (Date.now() - this.syncedAt > maxAgeMs) await this.sync().catch((e) => console.error('mirror:', e?.message ?? e)); }

  /** One catch-up at a time: callers arriving while one runs share it. */
  sync() { return (this.busy ??= this.step().finally(() => { this.busy = null; })); }

  private async step() {
    // A host may pause this process between requests. After a long pause the deltas it missed may be gone, so start again.
    if (!this.writer || Date.now() - this.syncedAt > KEEP_DELTAS_MS / 2) return this.load();
    await this.catchUp();
    // a new poller, or this one starting over, is followed from its first snapshot
    if (Date.now() - this.checkedAt > 10000) { this.checkedAt = Date.now(); const s = await this.db.snapshotWriter(); if (s && s.writer !== this.writer) return this.load(); }
    this.store.flush(); this.syncedAt = Date.now();
  }

  private async load() {
    const s = await this.db.readSnapshot();
    if (!s) { this.syncedAt = Date.now(); return; } // no poller has written yet
    this.store.replace(JSON.parse(gunzipSync(s.body).toString()));
    this.writer = s.writer; this.seq = s.seq; this.sourceAt = s.at; this.checkedAt = Date.now();
    await this.catchUp();
    this.store.flush(); this.syncedAt = Date.now();
    console.log(`mirror: following poller ${this.writer.slice(0, 8)} from delta ${this.seq}`);
  }

  private async catchUp() {
    for (let more = true; more;) {
      const rows = await this.db.readDeltas(this.seq, this.writer);
      for (const r of rows) { const d: Delta = JSON.parse(r.body); this.store.apply(d); this.seq = r.seq; this.sourceAt = d.now; }
      more = rows.length === 500;
    }
  }
}
