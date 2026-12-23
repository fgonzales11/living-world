// As street-shot.mjs, with what a check of a change may need, by environment: PHONE=1 a phone (touch, small screen), BLOCK=<part of an address> requests that fail,
// and every address that answers 400 or more is named. GC=1 exposes gc() to the page.
import { createRequire } from 'node:module'; const require=createRequire(import.meta.url);
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium, devices } = require('playwright');
const [,, dir, out, query, js='', steps='6', w='1280', h='720'] = process.argv, E=process.env;
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.glb':'model/gltf-binary','.hdr':'application/octet-stream'};
const srv=http.createServer((q,r)=>{const p=path.join(dir,decodeURIComponent(q.url.split('?')[0]));if(!fs.existsSync(p)||fs.statSync(p).isDirectory()){console.log('MISSING',q.url);r.writeHead(404);return r.end();}r.writeHead(200,{'Content-Type':T[path.extname(p)]||'application/octet-stream'});fs.createReadStream(p).pipe(r);}).listen(0);
await new Promise(r=>srv.on('listening',r)); const port=srv.address().port;
const b=await chromium.launch({executablePath:process.env.CHROMIUM||(fs.existsSync('/opt/pw-browsers/chromium')?'/opt/pw-browsers/chromium':undefined),args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist',...(E.GC?['--js-flags=--expose-gc']:[])]});
const pg=await b.newPage(E.PHONE?{...devices['Pixel 7'],viewport:{width:+w,height:+h}}:{viewport:{width:+w,height:+h}});
pg.on('console',m=>{if(['error','warning'].includes(m.type())&&!/GPU stall|swiftshader/i.test(m.text()))console.log(m.type(),m.text().slice(0,600));});pg.on('pageerror',e=>console.log('PAGEERR',e.message,e.stack?.slice(0,400)));
pg.on('response',r=>{if(r.status()>=400)console.log('STATUS',r.status(),r.url());});pg.on('requestfailed',r=>console.log('FAILED',r.url().slice(0,200),r.failure()?.errorText));
if(E.BLOCK){const re=new RegExp(E.BLOCK);await pg.route(u=>re.test(u.href),r=>r.abort());}
await pg.addInitScript(()=>{sessionStorage.setItem('lb.force','1');const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>window.__hold?0:raf(f);});
const t0=Date.now();await pg.goto(`http://localhost:${port}/street.html?${query}`);
await pg.waitForFunction(()=>globalThis.hakoniwa?.state?.world&&document.getElementById('veil')?.classList.contains('out'),null,{timeout:400000,polling:500});
console.log('built',((Date.now()-t0)/1000).toFixed(1)+'s');
await pg.evaluate(()=>{window.__hold=true;document.head.append(Object.assign(document.createElement('style'),{textContent:'body>*:not(#view){display:none!important}'}));});
const shots=js.startsWith('@')?JSON.parse(fs.readFileSync(js.slice(1),'utf8')):[{name:'',js}];
for(const s of shots){const t=Date.now();const r=await pg.evaluate(async({js,steps})=>{const {game,state}=hakoniwa,w=state.world;const v=js?await(new Function('game','state','w','return (async()=>{'+js+'})()'))(game,state,w):null;for(let i=0;i<steps;i++)game.stepFrame(33);return v;},{js:s.js,steps:+(s.steps??steps)}).catch(e=>({error:String(e).slice(0,400)}));
if(r!=null)console.log(s.name,JSON.stringify(r).slice(0,4000));if(s.shot!==false){const d=await pg.evaluate(()=>hakoniwa.game.canvas.toDataURL('image/png'));fs.writeFileSync(s.name?out.replace('.png',`-${s.name}.png`):out,Buffer.from(d.split(',')[1],'base64'));}console.log('shot',s.name,((Date.now()-t)/1000).toFixed(1)+'s');}
await b.close();srv.close();
