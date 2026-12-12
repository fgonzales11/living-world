// Rebuild the self-contained street scene from the sibling waterfront checkout.
// The generated file is shipped with si-boston so ordinary builds need no sibling.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const repo = fileURLToPath(new URL('../', import.meta.url));
const root = resolve(repo, process.env.SF_WATERFRONT || '../san-francisco-waterfront');
const { build } = await import(pathToFileURL(join(root, 'node_modules/vite/dist/node/index.js')));
const result = await build({
  root, logLevel: 'warn', define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: 'sf-street-entry',
    enforce: 'pre',
    transform(code, id) {
      if (id !== join(root, 'src/main.tsx')) return;
      const entry = code.replace('new URLSearchParams(location.search).get(\'mode\')', "new URLSearchParams(location.search).get('mode') ?? document.documentElement.dataset.mode");
      if (entry === code || !entry.includes("'drive'")) throw Error('Expected the free-roam waterfront entry');
      return "import './city.css';import './standalone.css';\n" + entry.replace('<a href="./changes.html">Release notes</a>', '');
    },
  }],
  build: {
    write: false, modulePreload: false, cssCodeSplit: false,
    lib: { entry: join(root, 'src/main.tsx'), name: 'Waterfront', formats: ['iife'] },
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const { output } = Array.isArray(result) ? result[0] : result;
const js = output.find(f => f.type === 'chunk').code;
const css = output.find(f => f.fileName.endsWith('.css')).source;
function embed(path) {
  const type = path.endsWith('.woff2') ? 'font/woff2' : 'image/webp';
  return 'data:' + type + ';base64,' + readFileSync(join(root, 'public', path)).toString('base64');
}
const style = css.replaceAll('url(../', 'url(/').replace(/url\(["']?(\/?[\w/-]+\.(?:webp|woff2))["']?\)/g, (_, path) => 'url(' + embed(path) + ')');
const code = js.replace(/\.\/(?:kiosk-campaigns|billboard-editions)\.webp/g, embed);
if (/\.(webp|woff2)\b/.test(style + code)) throw Error('Unpacked waterfront assets remain');
const page = `<!doctype html><html lang="en" data-mode="__TRAVEL__"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>${style}</style><div id="root"></div><script>${code.replace(/<\/script/gi, '<\\/script')}</script></html>`;
const target = join(repo, 'web/sf/sf-waterfront.html.gz');
writeFileSync(target, gzipSync(page, { level: 9 }));
writeFileSync(join(repo, 'web/sf/sf-notices.txt'), readFileSync(join(root, 'THIRD-PARTY-NOTICES.md')));
console.log('Built', target);
