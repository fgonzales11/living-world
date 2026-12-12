import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as zlib from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);

const bakeOnly = process.argv[2] === '--bake-only';
const out = bakeOnly ? undefined : process.argv[2];
if (!bakeOnly && typeof zlib.zstdCompress !== 'function') throw new Error('The atlas exporter needs a Node.js build with Zstandard support.');
const jobs = Number(process.env.ATLAS_JOBS ?? 1);
if (!Number.isSafeInteger(jobs) || jobs < 1) throw new Error('ATLAS_JOBS must be a positive integer.');
const places = readFileSync('streaming/atlas-places.txt', 'utf8').trimEnd().split('\n').map((line) => {
  const [slug, name, lat, lon, half] = line.split('|');
  return { id: slug + '-streamed', name, lat, lon, half };
});

function cacheMatches({ id, name, lat, lon, half }) {
  try {
    const city = JSON.parse(readFileSync(`cities/${id}/city.json`, 'utf8'));
    const tiles = `data/${id}/city`;
    const times = JSON.parse(readFileSync(`${tiles}/times.json`, 'utf8'));
    const meta = JSON.parse(zlib.gunzipSync(readFileSync(`${tiles}/meta.json.gz`)));
    const dlat = +half / 111;
    const dlon = +half / (111.32 * Math.cos(+lat * Math.PI / 180));
    return city?.id === id && city.name === name && city.center?.lat === +lat && city.center?.lon === +lon
      && Math.abs(city.bounds?.south - (+lat - dlat)) <= 0.0000051
      && Math.abs(city.bounds?.north - (+lat + dlat)) <= 0.0000051
      && Math.abs(city.bounds?.west - (+lon - dlon)) <= 0.0000051
      && Math.abs(city.bounds?.east - (+lon + dlon)) <= 0.0000051
      && meta?.city === id && Number.isFinite(times?.total)
      && existsSync(`${tiles}/height.bin.gz`) && existsSync(`${tiles}/shore.bin.gz`);
  } catch (error) {
    if (['ENOENT', 'Z_DATA_ERROR', 'Z_BUF_ERROR'].includes(error.code) || error instanceof SyntaxError) return false;
    throw error;
  }
}

function bake({ id, name, lat, lon, half }) {
  return new Promise((resolve, reject) => {
    const child = spawn('sh', ['streaming/place.sh', id, name, lat, lon, half], { stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${name}: bake stopped (${signal ?? `exit ${code}`}).`));
    });
  });
}

let next = 0;
const failures = [];
async function work() {
  while (next < places.length) {
    const index = next++;
    const place = places[index];
    try {
      const cached = cacheMatches(place);
      console.log(`[${index + 1}/${places.length}] ${place.name} · ${cached ? 'using cached tiles' : 'baking tiles'}`);
      if (!cached) await bake(place);
    } catch (error) {
      console.error(error.message);
      failures.push(place.name);
    }
  }
}
await Promise.all(Array.from({ length: Math.min(jobs, places.length) }, work));
if (failures.length) throw new Error(`Could not prepare the atlas for ${failures.join(', ')}. Completed bakes are cached for the next run.`);

if (!bakeOnly) {
  execFileSync(process.execPath, ['tools/export-html.mjs', '--atlas', out ?? 'release/streamed-cities.html', ...places.map(({ id }) => id)], {
    stdio: 'inherit',
    env: { ...process.env, LEVEL: process.env.LEVEL ?? '3', ENC: process.env.ENC ?? '16' },
  });
}
