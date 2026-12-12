import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTenant, readTenant, tenantIds, tenantView } from '../server/src/core/tenant.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

/** A project folder with these cities in it, each no more than a name. */
function project(...cities: string[]) {
  const root = mkdtempSync(join(tmpdir(), 'tenant-')); mkdirSync(join(root, 'tenants'));
  for (const id of cities) { mkdirSync(join(root, 'cities', id), { recursive: true }); writeFileSync(join(root, 'cities', id, 'city.json'), JSON.stringify({ id, name: id.toUpperCase(), region: 'Greater ' + id })); }
  return root;
}
const two = () => ({ v: 1, id: 't', name: 'T', cities: [{ id: 'a', port: 8787 }, { id: 'b', port: 8788, tiles: 'data/b', data: 'data/b' }] });

describe('a tenant file', () => {
  const root = project('a', 'b');
  it('is read as written when it is sound', () => expect(checkTenant(two(), 't', root).cities.map((c) => c.id)).toEqual(['a', 'b']));
  it('must carry the name of its file', () => expect(() => checkTenant(two(), 'other', root)).toThrow(/"id" is "t"/));
  it('refuses a city that is not there', () => expect(() => checkTenant({ ...two(), cities: [{ id: 'nowhere', port: 8787 }] }, 't', root)).toThrow(/no city "nowhere"/));
  it('refuses a city listed twice', () => expect(() => checkTenant({ ...two(), cities: [{ id: 'a', port: 8787 }, { id: 'a', port: 8788, tiles: 'x', data: 'x' }] }, 't', root)).toThrow(/listed twice/));
  it('refuses one port for two cities', () => expect(() => checkTenant({ ...two(), cities: [{ id: 'a', port: 8787 }, { id: 'b', port: 8787, tiles: 'data/b', data: 'data/b' }] }, 't', root)).toThrow(/port 8787/));
  it('refuses two cities in one tiles or data folder', () => {
    expect(() => checkTenant({ ...two(), cities: [{ id: 'a', port: 8787 }, { id: 'b', port: 8788, data: 'data/b' }] }, 't', root)).toThrow(/shares its tiles folder/);
    expect(() => checkTenant({ ...two(), cities: [{ id: 'a', port: 8787 }, { id: 'b', port: 8788, tiles: 'data/b' }] }, 't', root)).toThrow(/shares its data folder/);
  });
  it('refuses a folder outside the project', () => { for (const tiles of ['../elsewhere', '/tmp/x']) expect(() => checkTenant({ ...two(), cities: [{ id: 'a', port: 8787, tiles }] }, 't', root)).toThrow(/inside the project/); });
  it('needs a port or an https address for every city', () => {
    expect(() => checkTenant({ ...two(), cities: [{ id: 'a' }] }, 't', root)).toThrow(/needs a "port"/);
    expect(() => checkTenant({ ...two(), cities: [{ id: 'a', url: 'http://a.example' }] }, 't', root)).toThrow(/https address/);
    expect(checkTenant({ ...two(), cities: [{ id: 'a', url: 'https://a.example/' }] }, 't', root).cities[0].url).toBe('https://a.example/');
  });
  it('tells the page names and addresses, and not where files are', () => {
    const v = tenantView(checkTenant(two(), 't', root), 'b', root);
    expect(v).toEqual({ id: 't', name: 'T', city: 'b', cities: [{ id: 'a', name: 'A', region: 'Greater a', port: 8787 }, { id: 'b', name: 'B', region: 'Greater b', port: 8788 }] });
    expect(JSON.stringify(v)).not.toContain('data/b');
  });
  it('is not shown by a city it does not list', () => expect(() => tenantView(checkTenant(two(), 't', root), 'c', root)).toThrow(/does not list "c"/));
  it('is found by name', () => { writeFileSync(join(root, 'tenants', 't.json'), JSON.stringify(two())); expect(tenantIds(root)).toEqual(['t']); expect(readTenant('t', root).name).toBe('T'); expect(() => readTenant('none', root)).toThrow(/No tenant "none"/); expect(() => readTenant('../t', root)).toThrow(/lowercase/); });
});

describe('the tenants here', () => {
  it('are all sound', () => { for (const id of tenantIds()) expect(() => readTenant(id), id).not.toThrow(); });
  it('offer cities under names that tell them apart', () => { for (const id of tenantIds()) { const t = readTenant(id), names = tenantView(t, t.cities[0].id).cities.map((c) => c.name); expect(new Set(names).size, id).toBe(names.length); } });
  it('give every city served here a recipe or tiles to be fetched', () => { for (const id of tenantIds()) for (const c of readTenant(id).cities) expect(existsSync(join(ROOT, 'cities', c.id, 'bake.sh')) || existsSync(join(ROOT, 'cities', c.id, 'bake.json')) || existsSync(join(ROOT, 'cities', c.id, 'tiles.env')), c.id).toBe(true); });
  it('are what the page asks for', () => { const app = readFileSync(join(ROOT, 'web/src/ui/app.ts'), 'utf8'), main = readFileSync(join(ROOT, 'server/src/main.ts'), 'utf8'); expect(app).toContain("fetch('/api/tenant')"); expect(main).toContain("case '/api/tenant'"); });
});
