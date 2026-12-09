/**
 * Run every city of a tenant on this machine, each as the site it is: its own page, tiles, history and port.
 *
 *   npm run tenant                      the tenant TENANT names, or the only one in tenants/
 *   npm run tenant -- <id>              that one
 *   npm run tenant -- <id> --no-build   serve the pages already built
 *   npm run tenant -- <id> --only=<city>,<city>
 *
 * A city's facts are part of its page, so each city gets a page of its own, built into dist-tenant/<tenant>/<city>
 * (and built again only when the code or the city's folder is newer). Then one server a city is started on the port
 * the tenant file gives, and the page of each offers the others. Stop them all with Ctrl-C.
 *
 * History stays in files here: the settings that point at a shared Postgres are not passed on, since every city
 * would write into the one database.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readTenant, tenantIds, type TenantCity } from './core/tenant.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2), flag = (n: string) => args.find((a) => a === '--' + n || a.startsWith('--' + n + '='));
const fail = (m: string): never => { console.error(m); process.exit(1); };
const ids = tenantIds(), id = args.find((a) => !a.startsWith('--')) ?? process.env.TENANT ?? (ids.length === 1 ? ids[0] : undefined);
if (!id) fail(ids.length ? `which tenant? npm run tenant -- <${ids.join(' | ')}>` : 'there is no tenant yet: write tenants/<id>.json (server/src/core/tenant.ts says what goes in it)');
let tenant; try { tenant = readTenant(id!); } catch (e) { fail((e as Error).message); }
const only = flag('only')?.split('=')[1]?.split(',').filter(Boolean);
for (const o of only ?? []) if (!tenant!.cities.some((c) => c.id === o)) fail(`--only names "${o}", which tenants/${id}.json does not list`);
const cities = tenant!.cities.filter((c) => c.port !== undefined && (!only || only.includes(c.id)));
if (!cities.length) fail(`tenants/${id}.json gives no city a "port", so there is nothing to serve here`);

const tilesOf = (c: TenantCity) => join(ROOT, c.tiles ?? 'web/public', 'city'), distOf = (c: TenantCity) => join('dist-tenant', id!, c.id);
// a city without tiles, or with another city's, would start and show nothing: say so before anything is built
for (const c of cities) {
  const meta = join(tilesOf(c), 'meta.json'), how = `CITY=${c.id}${c.tiles ? ' TILES_DIR=' + c.tiles : ''} npm run bake`;
  if (!existsSync(meta)) fail(`${c.id} has no tiles in ${tilesOf(c)}. Bake it first: ${how}`);
  const of = JSON.parse(readFileSync(meta, 'utf8')).city ?? 'boston';
  if (of !== c.id) fail(`the tiles in ${tilesOf(c)} were baked for "${of}", not "${c.id}". Bake it: ${how}`);
}

/** The newest change under a folder, in milliseconds. */
function newest(dir: string): number {
  let t = 0; if (!existsSync(dir)) return t;
  for (const f of readdirSync(dir, { withFileTypes: true })) { if (f.name === 'node_modules' || f.name === 'public' || f.name === 'bake') continue; const p = join(dir, f.name); t = Math.max(t, f.isDirectory() ? newest(p) : statSync(p).mtimeMs); }
  return t;
}
const env = (c: TenantCity, more: Record<string, string> = {}) => {
  const e: Record<string, string | undefined> = { ...process.env, CITY: c.id, TILES_DIR: c.tiles ?? '', DATA_DIR: c.data ?? 'data', DIST_DIR: distOf(c), TENANT: id, ...more };
  for (const k of ['POSTGRES_URL', 'ROLE', 'PUBLIC_URL']) delete e[k];
  if (!c.tiles) delete e.TILES_DIR;
  return e;
};
const run = (c: TenantCity, cmd: string[], e: Record<string, string | undefined>, quiet = false) => {
  const p = spawn(process.execPath, cmd, { cwd: ROOT, env: e, stdio: ['ignore', 'pipe', 'pipe'] }), tag = `[${c.id}] `; let kept = '';
  const out = (b: Buffer) => { const s = b.toString(); if (quiet) kept += s; else for (const l of s.split('\n')) if (l.trim()) console.log(tag + l); };
  p.stdout!.on('data', out); p.stderr!.on('data', out);
  return { p, done: new Promise<number>((r) => p.on('exit', (code) => { if (quiet && code) console.error(kept.split('\n').map((l) => tag + l).join('\n')); r(code ?? 1); })) };
};

if (!flag('no-build')) {
  const code = Math.max(newest(join(ROOT, 'web')), newest(join(ROOT, 'shared')), statSync(join(ROOT, 'package.json')).mtimeMs);
  const due = cities.filter((c) => { const page = join(ROOT, distOf(c), 'index.html'); return !existsSync(page) || statSync(page).mtimeMs < Math.max(code, newest(join(ROOT, 'cities', c.id))); });
  if (due.length) console.log(`building the page of ${due.map((c) => c.id).join(', ')}`);
  // one after another: Vite allows one build of a project at a time
  for (const c of due) if (await run(c, [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--config', 'web/vite.config.ts', '--logLevel', 'warn'], env(c), true).done) fail(`the page of ${c.id} did not build`);
} else for (const c of cities) if (!existsSync(join(ROOT, distOf(c), 'index.html'))) fail(`${c.id} has no built page in ${distOf(c)}: run without --no-build`);

if (process.env.POSTGRES_URL) console.log('POSTGRES_URL is set and is not passed on: each city keeps its history in its own folder here');
const live = new Map<string, ChildProcess>(); let stopping = false;
const stop = () => { if (stopping) return; stopping = true; for (const p of live.values()) p.kill('SIGTERM'); setTimeout(() => { for (const p of live.values()) p.kill('SIGKILL'); }, 8000).unref(); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
for (const c of cities) {
  const { p, done } = run(c, ['--import', 'tsx', 'server/src/main.ts'], env(c, { PORT: String(c.port), NODE_ENV: 'production' }));
  live.set(c.id, p);
  void done.then((code) => { live.delete(c.id); if (!stopping) console.error(`[${c.id}] stopped (exit ${code}); the others go on`); if (!live.size) process.exit(stopping ? 0 : 1); });
}
console.log(`${tenant!.name}: ${cities.map((c) => `${c.id} http://localhost:${c.port}/`).join('   ')}`);
