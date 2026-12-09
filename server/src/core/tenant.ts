import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * A tenant is a named set of cities that one group of people is given, and may move between: tenants/<id>.json.
 * Every city stays a site of its own (one server, one set of tiles, one history), as the engine builds it. The tenant
 * says which of them belong together and where each one is, and the page offers the others under its title.
 *
 *   { "v": 1, "id": "coast", "name": "Coast Cities", "cities": [
 *       { "id": "boston", "port": 8787 },
 *       { "id": "tampa", "port": 8788, "tiles": "data/tampa", "data": "data/tampa" } ] }
 *
 * `port` is where `npm run tenant` serves the city on this machine. `url` is its public address. A page served on its
 * city's port here goes to the others' ports, and any other page to their addresses. `tiles` and `data` are the city's TILES_DIR and DATA_DIR; left out, they are the
 * engine's own (web/public and data), which only one city of a tenant can have.
 */
export interface TenantCity { id: string; port?: number; url?: string; tiles?: string; data?: string }
export interface Tenant { v: 1; id: string; name: string; cities: TenantCity[] }
/** What the page is told: names and addresses, and nothing of where files are kept. */
export interface TenantView { id: string; name: string; city: string; cities: { id: string; name: string; region: string; port?: number; url?: string }[] }

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Say plainly what is wrong with a tenant file. */
export function checkTenant(t: any, id: string, root = ROOT): Tenant {
  const bad = (m: string): never => { throw new Error(`tenants/${id}.json: ${m}`); };
  if (!t || typeof t !== 'object' || Array.isArray(t)) bad('must hold one JSON object');
  if (t.v !== 1) bad(`"v" is ${JSON.stringify(t.v)}; this engine reads version 1`);
  if (t.id !== id) bad(`"id" is ${JSON.stringify(t.id)} but the file is "${id}.json"`);
  if (typeof t.name !== 'string' || !t.name) bad('"name" is required');
  if (!Array.isArray(t.cities) || !t.cities.length) bad('"cities" must list at least one city');
  const seen = new Set<string>(), ports = new Set<number>(), tiles = new Set<string>(), data = new Set<string>();
  const folder = (v: unknown, k: string, c: string) => { if (v === undefined) return; if (typeof v !== 'string' || !v || isAbsolute(v) || normalize(v).startsWith('..')) bad(`"${k}" of ${c} must be a folder inside the project`); };
  for (const c of t.cities) {
    if (!c || typeof c.id !== 'string' || !ID.test(c.id)) bad(`a city needs an "id": lowercase letters, digits and hyphens, not ${JSON.stringify(c?.id)}`);
    if (seen.has(c.id)) bad(`${c.id} is listed twice`); seen.add(c.id);
    if (!existsSync(join(root, 'cities', c.id, 'city.json'))) bad(`there is no city "${c.id}": cities/${c.id}/city.json is missing`);
    if (c.port === undefined && c.url === undefined) bad(`${c.id} needs a "port" to be served on here, or the "url" it is published at`);
    if (c.port !== undefined) { if (!Number.isInteger(c.port) || c.port < 1024 || c.port > 65535) bad(`"port" of ${c.id} must be a whole number from 1024 to 65535`); if (ports.has(c.port)) bad(`port ${c.port} is given to two cities`); ports.add(c.port); }
    if (c.url !== undefined) { let ok = false; try { ok = typeof c.url === 'string' && new URL(c.url).protocol === 'https:'; } catch { /* not an address */ } if (!ok) bad(`"url" of ${c.id} must be an https address`); }
    folder(c.tiles, 'tiles', c.id); folder(c.data, 'data', c.id);
    // two cities in one folder would overwrite each other's tiles, or write into each other's history
    const tk = normalize(c.tiles ?? 'web/public'), dk = normalize(c.data ?? 'data');
    if (c.port !== undefined) { if (tiles.has(tk)) bad(`${c.id} shares its tiles folder (${tk}) with another city: give it "tiles"`); if (data.has(dk)) bad(`${c.id} shares its data folder (${dk}) with another city: give it "data"`); tiles.add(tk); data.add(dk); }
  }
  return t as Tenant;
}

export function readTenant(id: string, root = ROOT): Tenant {
  if (!ID.test(id)) throw new Error(`TENANT must be lowercase letters, digits and hyphens, not "${id}"`);
  const f = join(root, 'tenants', id + '.json');
  if (!existsSync(f)) throw new Error(`No tenant "${id}": ${f} is missing.`);
  let j: unknown; try { j = JSON.parse(readFileSync(f, 'utf8')); } catch (e) { throw new Error(`tenants/${id}.json is not JSON: ${(e as Error).message}`); }
  return checkTenant(j, id, root);
}

/** The tenants there are, by id. */
export const tenantIds = (root = ROOT): string[] => (existsSync(join(root, 'tenants')) ? readdirSync(join(root, 'tenants')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort() : []);

/** The tenant as the page of one of its cities sees it. */
export function tenantView(t: Tenant, city: string, root = ROOT): TenantView {
  if (!t.cities.some((c) => c.id === city)) throw new Error(`tenants/${t.id}.json does not list "${city}", the city this server shows`);
  return { id: t.id, name: t.name, city, cities: t.cities.map((c) => { const j = JSON.parse(readFileSync(join(root, 'cities', c.id, 'city.json'), 'utf8')); return { id: c.id, name: j.name, region: j.region, ...(c.port !== undefined ? { port: c.port } : {}), ...(c.url !== undefined ? { url: c.url } : {}) }; }) };
}
