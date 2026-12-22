/**
 * The page with no bake behind it (npm run live): the same engine and interface, but the map is built in the browser for
 * whatever place the address names (web/src/stream/). The place is known only when the page runs, so the city's facts are
 * read from a global the entry sets, and the page's words are general ones until then.
 */
import { cpSync, createReadStream, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeConfig, type Plugin } from 'vite';
import base from './vite.config.ts';

const TITLE = 'Living Places', DESC = 'Any place, drawn in three dimensions in your browser from open map data as you look at it.';
const BOOT = '<svg viewBox="0 0 560 150" aria-hidden="true"><path class="ghost" pathLength="1" d="M0 128H560"/><path class="ink" pathLength="1" d="M0 128H560"/><path class="sea" d="M40 138q14-5 28 0t28 0M150 141q14-5 28 0t28 0 28 0M300 138q14-5 28 0t28 0M420 141q14-5 28 0t28 0 28 0"/></svg>';
const SITE = (process.env.PUBLIC_URL ?? '').replace(/\/+$/, ''); let outDir = '';
/** The places whose tiles the site keeps itself (tools/live_tiles.ts makes them): served at /tiles here, and put in the built site. */
const TILES = fileURLToPath(new URL('../.geo/live-tiles', import.meta.url));
/** The headers a static host should send, kept where a build on Vercel reads them (live/vercel.json). */
const HOST = JSON.parse(readFileSync(new URL('../live/vercel.json', import.meta.url), 'utf8')) as { headers: unknown[] };
const live: Plugin = {
  name: 'live',
  enforce: 'post',
  config: () => ({ define: { __CITY__: 'globalThis.__LIVE_CITY__' } }),
  // the built page is a static site of its own: its pictures are of a place drawn this way, not the base city's film,
  // and it carries the headers a static host should send
  configResolved(c: { build: { outDir: string } }) { outDir = c.build.outDir; },
  configureServer(s) {
    s.middlewares.use('/tiles', (req, res, next) => {
      const p = normalize(join(TILES, decodeURIComponent((req.url ?? '').split('?')[0]))); if (!p.startsWith(TILES + sep) || !existsSync(p) || !statSync(p).isFile()) { res.statusCode = 404; res.end(); return; }
      // an archive is read a range at a time
      const size = statSync(p).size, m = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range ?? '')), a = m ? +m[1] : 0, b = m ? Math.min(size - 1, m[2] ? +m[2] : size - 1) : size - 1;
      if (a > b) { res.statusCode = 416; res.end(); return; }
      res.statusCode = m ? 206 : 200; res.setHeader('Content-Type', p.endsWith('.json') ? 'application/json' : 'application/octet-stream'); res.setHeader('Accept-Ranges', 'bytes'); res.setHeader('Content-Length', b - a + 1); res.setHeader('Cache-Control', 'no-cache');
      if (m) res.setHeader('Content-Range', `bytes ${a}-${b}/${size}`);
      createReadStream(p, { start: a, end: b }).pipe(res);
    });
  },
  closeBundle() {
    if (!outDir || !existsSync(join(outDir, 'index.html'))) return; const media = join(outDir, 'media'), mine = fileURLToPath(new URL('./src/stream/media', import.meta.url));
    rmSync(media, { recursive: true, force: true }); cpSync(mine, media, { recursive: true });
    if (existsSync(join(TILES, 'index.json'))) cpSync(TILES, join(outDir, 'tiles'), { recursive: true });
    // a build on Vercel reads live/vercel.json itself; a folder deployed from here (npm run live:deploy) takes the headers with it
    if (!process.env.VERCEL) writeFileSync(join(outDir, 'vercel.json'), JSON.stringify({ headers: HOST.headers }, null, 2) + '\n');
  },
  transformIndexHtml: {
    order: 'pre',
    // street.html, the walkable town, is a page of its own and has none of the map page's words
    handler: (html, ctx) => ctx.filename.endsWith('street.html') ? html : html
      .replace('<html ', '<html data-standalone data-live ')
      .replace('/src/main.ts', '/src/stream/entry.ts')
      .replace(/<link rel="preload"[^>]*>\n?/, '')
      .replace(/<script type="application\/ld\+json">.*?<\/script>\n?/, '')
      // no server fills in the site's address: PUBLIC_URL at build time does, and without it the tags that need one are left out
      .replace(/^.*%PUBLIC_URL%.*\n/gm, (l) => (SITE ? l.replaceAll('%PUBLIC_URL%', SITE) : ''))
      .replaceAll('%CITY_TITLE%', TITLE).replaceAll('%CITY_NAME%', 'a place').replaceAll('%CITY_REGION%', '').replaceAll('%CITY_DESC%', DESC).replaceAll('%CITY_PICTURE%', TITLE).replaceAll('%CITY_BY%', '').replaceAll('%CITY_BOOT%', BOOT)
      // no server: nothing arrives for the activity list
      .replace('</style>', 'html[data-standalone] .feedbox{display:none}\n</style>'),
  },
};
export default mergeConfig(base, { build: { rollupOptions: { input: { index: fileURLToPath(new URL('./index.html', import.meta.url)), street: fileURLToPath(new URL('./street.html', import.meta.url)) } } }, server: { port: 5183, strictPort: true, open: false }, plugins: [live] });
