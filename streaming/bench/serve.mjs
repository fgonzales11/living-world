// Serves streaming/ for the bench pages: node streaming/bench/serve.mjs [port]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), port = +(process.argv[2] || 8799);
const type = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json' };
http.createServer((q, r) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!p.startsWith(root)) { r.writeHead(403).end(); return; }
  fs.readFile(p, (e, b) => { if (e) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': type[path.extname(p)] || 'application/octet-stream' }).end(b); });
}).listen(port, () => console.log('bench on http://localhost:' + port + '/bench/wasm.html'));
