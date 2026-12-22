/**
 * The way to another place, on the page with no bake behind it: a line under the title that opens a search of the whole
 * world, and a few places to start from. A place on the map already drawn is flown to, which is also how a street or an
 * address is found here; choosing any other loads the page again with that place in its address, and nothing else is
 * needed, since no place has files of its own.
 *
 * Two searches are asked together. Open-Meteo's geocoder (GeoNames) knows the world's cities, towns and postal codes
 * and serves a page wherever it is hosted. Photon (a geocoder over OpenStreetMap) knows streets and addresses as well,
 * but its public server refuses pages on shared hosting addresses (*.vercel.app and others): once it has refused, it
 * is not asked again, and places are still found.
 */
import type { Engine } from '../engine/engine.ts';
import type { Clock } from '../ui/clock.ts';
export interface Hit { name: string; where: string; lat: number; lon: number }
const START: Hit[] = [
  { name: 'Santa Cruz', where: 'California', lat: 36.9741, lon: -122.0308 }, { name: 'Charleston', where: 'South Carolina', lat: 32.7795, lon: -79.9375 }, { name: 'Pittsburgh', where: 'Pennsylvania', lat: 40.4406, lon: -79.9959 },
  { name: 'Chicago', where: 'Illinois', lat: 41.8819, lon: -87.6278 }, { name: 'San Francisco', where: 'California', lat: 37.7936, lon: -122.3965 },
  { name: 'Bozeman', where: 'Montana', lat: 45.6793, lon: -111.0373 }, { name: 'Lisbon', where: 'Portugal', lat: 38.7139, lon: -9.1394 },
];
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]) => { const e = document.createElement(tag); Object.assign(e, props); e.append(...kids); return e; };

const key = (h: Hit) => h.name + '|' + h.lat.toFixed(1) + '|' + h.lon.toFixed(1);
/** Cities, towns and postal codes by name. "Springfield, Illinois" is understood; written without the comma it is tried with one. */
async function places(q: string, signal: AbortSignal): Promise<Hit[]> {
  const ask = async (name: string) => {
    const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=7&language=en&format=json&name=' + encodeURIComponent(name), { signal }); if (!r.ok) throw new Error(String(r.status));
    return ((await r.json()).results ?? []) as { name?: string; latitude?: number; longitude?: number; admin1?: string; country?: string }[];
  };
  let found = await ask(q); const cut = q.lastIndexOf(' ');
  if (!found.length && cut > 0 && !q.includes(',')) found = await ask(q.slice(0, cut) + ',' + q.slice(cut));
  return found.filter((p) => p.name && Number.isFinite(p.latitude) && Number.isFinite(p.longitude)).map((p) => ({ name: p.name!, where: [p.admin1 !== p.name ? p.admin1 : '', p.country].filter(Boolean).join(', '), lat: p.latitude!, lon: p.longitude! }));
}
/** Whether Photon is asked: not after it has refused this site, which is remembered while the tab lives. */
let streets = (() => { try { return sessionStorage.getItem('lp.photon') !== 'no'; } catch { return true; } })();
async function photon(q: string, near: { lat: number; lon: number }, signal: AbortSignal): Promise<Hit[]> {
  if (!streets) return [];
  let r: Response;
  // a refusal comes without the header that lets the page read it, so it looks like a failed connection
  try { r = await fetch(`https://photon.komoot.io/api/?limit=7&lang=en&lat=${near.lat.toFixed(2)}&lon=${near.lon.toFixed(2)}&q=` + encodeURIComponent(q), { signal }); if (!r.ok) throw new Error(String(r.status)); }
  catch (e) { if ((e as Error).name !== 'AbortError') { streets = false; try { sessionStorage.setItem('lp.photon', 'no'); } catch { /* ignore */ } } throw e; }
  const out: Hit[] = [];
  for (const f of (await r.json()).features ?? []) {
    const p = f.properties ?? {}, c = f.geometry?.coordinates; if (!Array.isArray(c) || !p.name) continue;
    out.push({ name: p.name, where: [p.city !== p.name ? p.city : '', p.state, p.country].filter(Boolean).join(', '), lat: c[1], lon: c[0] });
  }
  return out;
}
/** What both searches find: streets and addresses on the map shown first, then the world's places, then the rest. Fails only when neither answers. */
export async function search(q: string, near: { lat: number; lon: number }, here: (h: Hit) => boolean, signal: AbortSignal): Promise<Hit[]> {
  const [a, b] = await Promise.allSettled([places(q, signal), photon(q, near, signal)]);
  if (a.status === 'rejected' && b.status === 'rejected') throw a.reason;
  const world = a.status === 'fulfilled' ? a.value : [], osm = b.status === 'fulfilled' ? b.value : [], out: Hit[] = [], seen = new Set<string>();
  for (const h of [...osm.filter(here), ...world, ...osm.filter((h) => !here(h))]) { const k = key(h), n = h.name + '|' + h.where; if (seen.has(k) || seen.has(n)) continue; seen.add(k); seen.add(n); out.push(h); }
  return out;
}

/** kept: the places whose tiles the site keeps beside the page, which are then the ones offered to start from. */
export function mount(here: { lat: number; lon: number; half: number; name: string }, kept: Hit[] = []) {
  const mast = document.querySelector('.mast'), root = mast?.parentElement; if (!mast || !root) return;
  const css = el('style', {}, `.goto{pointer-events:auto;font:inherit;font-size:12.5px;color:#f2eee5d9;text-decoration:underline;text-decoration-color:#f2eee54d;text-underline-offset:3px;margin-top:7px;padding:0;background:none;border:0;cursor:pointer}.goto:hover,.goto:focus-visible{color:var(--acc)}
.gobox{position:absolute;left:16px;top:112px;width:318px;max-width:calc(100vw - 32px);background:var(--bg);border-radius:13px;padding:14px 20px 16px;z-index:3;animation:slide .22s ease-out}.gobox .quiet{margin-top:10px}.gobox .hit{display:flex;align-items:center}.gobox .hit>button:first-child{flex:1;min-width:0}.gobox .hit>.in{flex:none;width:auto;color:var(--acc);font-weight:600;padding:6px 10px;border-radius:8px}.gobox .hit>.in:hover,.gobox .hit>.in:focus-visible{background:#ffffff18}.gobox .res{max-height:min(44vh,400px);overflow-y:auto}.ambient .goto,.ambient .gobox{opacity:0;pointer-events:none!important}`);
  const open = el('button', { className: 'goto', type: 'button', title: 'Show any other place' }, 'Go to another place');
  const inp = el('input', { type: 'search', placeholder: 'A city, a town, an address: anywhere', autocomplete: 'off', spellcheck: false }); inp.setAttribute('aria-label', 'Go to another place');
  const list = el('ul', { className: 'res' }), note = el('p', { className: 'quiet' });
  // what the box can find depends on whether the street search serves this site
  const tell = () => { note.textContent = (streets ? 'A street or address on this map is flown to. ' : 'Any city, town or postal code is found by name. ') + (kept.length ? 'The places listed are kept on this site and open quickest; anywhere else is drawn afresh from Overture Maps, here in your browser, in a few seconds.' : 'Anywhere else is drawn afresh, here in your browser, in a few seconds.'); };
  tell();
  const box = el('section', { className: 'gobox', hidden: true }, inp, list, note); box.setAttribute('aria-label', 'Go to another place');
  // a place on the map already drawn is flown to; any other is drawn afresh
  const onMap = (h: Hit) => { const r = here.half * 1000 - 1500; return Math.abs((h.lon - here.lon) * 111320 * Math.cos((here.lat * Math.PI) / 180)) < r && Math.abs((h.lat - here.lat) * 111320) < r; };
  const go = (h: Hit) => {
    const app = (window as { lb?: { app?: { fly(lon: number, lat: number, dist?: number): void } } }).lb?.app;
    if (onMap(h) && app) { app.fly(h.lon, h.lat, 900); toggle(false); return; }
    const u = new URL(location.href); u.hash = ''; u.search = ''; u.searchParams.set('at', `${h.lat.toFixed(4)},${h.lon.toFixed(4)}${here.half !== 12 ? ',' + here.half : ''}`); u.searchParams.set('name', h.name); location.href = u.href;
  };
  // straight into its streets: over the map when it is on it, and as a page of its own when it is not, which need not wait for a map
  const enter = async (h: Hit) => {
    const lb = (window as { lb?: { e: Engine; clock: Clock; app: { fly(lon: number, lat: number, dist?: number): void } } }).lb;
    if (onMap(h) && lb) { toggle(false); (await import('../ui/enter.ts')).enterStreet(lb.e, lb.clock, lb.app, h); return; }
    location.href = 'street.html?' + new URLSearchParams({ at: `${h.lat.toFixed(5)},${h.lon.toFixed(5)}`, name: h.name });
  };
  const show = (hits: Hit[], empty = '') => {
    list.replaceChildren(...hits.map((h) => el('li', { className: 'hit' }, el('button', { type: 'button', onclick: () => go(h) }, el('span', {}, h.name), el('em', {}, onMap(h) ? `On this map · ${h.where}` : h.where)), el('button', { type: 'button', className: 'in', title: `Walk in ${h.name}`, ariaLabel: `Enter ${h.name}`, onclick: () => void enter(h) }, 'Enter'))));
    if (!hits.length && empty) list.append(el('li', { className: 'quiet' }, empty));
  };
  const starts = () => show((kept.length ? kept : START).filter((s) => !onMap(s)));
  let timer = 0, ask: AbortController | null = null;
  inp.oninput = () => {
    clearTimeout(timer); ask?.abort(); const q = inp.value.trim();
    // a pasted pair of coordinates needs no search
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(q);
    if (m && Math.abs(+m[1]) <= 85 && Math.abs(+m[2]) <= 180) { show([{ name: `${(+m[1]).toFixed(4)}, ${(+m[2]).toFixed(4)}`, where: 'This point', lat: +m[1], lon: +m[2] }]); return; }
    if (!q) { starts(); return; }
    // the places kept here are found by name at once, with no search behind them
    const low = q.toLowerCase(), byName = (k: Hit) => (k.name.toLowerCase().startsWith(low) ? 0 : 1), mine = kept.filter((k) => `${k.name}, ${k.where}`.toLowerCase().includes(low)).sort((a, b) => byName(a) - byName(b));
    if (q.length < 3) { if (mine.length) show(mine); else starts(); return; }
    show(mine);
    timer = window.setTimeout(async () => {
      const mineAsk = (ask = new AbortController());
      try { const hits = await search(q, here, onMap, mineAsk.signal), have = new Set(mine.map(key)); if (mineAsk.signal.aborted) return; show([...mine, ...hits.filter((h) => !have.has(key(h)))], 'Nothing by that name.'); }
      catch (e) { if ((e as Error).name !== 'AbortError' && !mineAsk.signal.aborted) show(mine, 'The place search could not be reached. A latitude and longitude, typed as 43.615, -116.202, opens that point.'); }
      tell();
    }, 280);
  };
  inp.onkeydown = (e) => { if (e.key === 'Enter') list.querySelector('button')?.click(); else if (e.key === 'Escape') toggle(false); e.stopPropagation(); };
  const toggle = (on: boolean) => { box.toggleAttribute('hidden', !on); if (on) { inp.value = ''; starts(); inp.focus(); } };
  open.onclick = () => toggle(box.hasAttribute('hidden'));
  addEventListener('pointerdown', (e) => { if (!box.hasAttribute('hidden') && !box.contains(e.target as Node) && e.target !== open) toggle(false); });
  document.head.append(css); mast.append(open); root.append(box);
}
