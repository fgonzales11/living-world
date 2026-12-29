/**
 * The list of planes over or near this place now, so that one can be found without hunting for it in the picture. What it
 * says and in what order is worked out by `board`, from the same planes the map draws (live/fleet.ts); the rest of the file
 * keeps the open list up to date in place: a row stays the same element from one report to the next, so neither the scroll
 * position nor the keyboard's place in the list is lost.
 */
import type { SourceHealth } from '../../../shared/model.ts';
import type { Fleet, Track } from '../live/fleet.ts';
import { compass, h } from './dom.ts';

/** What is read of a plane: the report, and where the map has it now, in metres east and south of the middle. */
export type Plane = Pick<Track, 'kind' | 'x' | 'z'> & { e: Pick<Track['e'], 'id' | 'label' | 'alt' | 'props'> };
export interface Row { id: string; name: string; /** its height, and whether it climbs or descends */ height: string; /** its type and route */ what: string; /** the runway it is using, and where to look for it */ where: string }
export type GroupId = 'landing' | 'leaving' | 'over' | 'ground';
export interface Group { id: GroupId; name: string; rows: Row[] }
const NAMES: Record<GroupId, string> = { landing: 'Landing', leaving: 'Taking off', over: 'Overhead and nearby', ground: 'On the ground' };
const txt = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/** "3.2 mi northeast": how far from the middle of the map, and which way. */
export function away(x: number, z: number) { const mi = Math.hypot(x, z) / 1609.344; return mi < 0.25 ? 'over the middle' : `${mi < 9.95 ? mi.toFixed(1) : Math.round(mi)} mi ${compass((Math.atan2(x, -z) * 180) / Math.PI)}`; }
/** "3,200 ft, descending"; nothing when no height was reported. The same slowest climb counts as in the details of a plane (app.ts). */
export function height(alt: number | undefined, vr: unknown) { if (alt == null) return ''; const ft = Math.max(0, Math.round(alt / 0.3048 / 100) * 100), v = Number(vr) || 0; return `${ft.toLocaleString('en-US')} ft${v > 1.5 ? ', climbing' : v < -1.5 ? ', descending' : ''}`; }

/** The planes in groups, only those with a plane in them: the ones using a runway first, lowest first, then the rest of the sky and the ground, nearest first. */
export function board(planes: Iterable<Plane>): Group[] {
  const g: Record<GroupId, { p: Plane; by: number }[]> = { landing: [], leaving: [], over: [], ground: [] };
  for (const p of planes) {
    if (p.kind !== 'aircraft' && p.kind !== 'helicopter') continue;
    const phase = txt(p.e.props.phase), far = Math.hypot(p.x, p.z), id: GroupId = p.e.props.onGround === true ? 'ground' : /^Landing/.test(phase) ? 'landing' : /^(Taking off|Departing)/.test(phase) ? 'leaving' : 'over';
    g[id].push({ p, by: id === 'landing' || id === 'leaving' ? p.e.alt ?? 0 : far });
  }
  return (Object.keys(NAMES) as GroupId[]).filter((id) => g[id].length).map((id) => ({ id, name: NAMES[id], rows: g[id].sort((a, b) => a.by - b.by || (a.p.e.id < b.p.e.id ? -1 : 1)).map(({ p: { e, x, z } }) => {
    const p = e.props, type = txt(p.typeName) || txt(p.type), from = txt(p.from), to = txt(p.to), route = from && to ? `${from} to ${to}` : from ? `from ${from}` : to ? `to ${to}` : '';
    return { id: e.id, name: e.label, height: id === 'ground' ? '' : height(e.alt, p.vr), what: [type === e.label ? '' : type, route].filter(Boolean).join(' · '), where: [id === 'landing' || id === 'leaving' ? txt(p.phase).replace(/^(Landing at|Taking off from|Landing|Departing) /, '').replace(/^r/, 'R') : '', away(x, z)].filter(Boolean).join(' · ') };
  }) }));
}
/** The same groups with every row that was there before in its old order and the new ones last: a list being pointed at must not move under the hand. */
export function held(groups: Group[], before: string[]): Group[] { const at = new Map(before.map((id, i) => [id, i])), n = (r: Row) => at.get(r.id) ?? Infinity; return groups.map((g) => ({ ...g, rows: g.rows.map((r, i) => ({ r, i })).sort((a, b) => (n(a.r) === n(b.r) ? a.i - b.i : n(a.r) - n(b.r))).map((q) => q.r) })); }

/** How the feed stands: not heard from yet, answering, not answering, or none on this site. */
export type Feed = 'asking' | 'ok' | 'down' | 'none';
export const feedOf = (x: Pick<SourceHealth, 'state'> | undefined, connected = true): Feed => (!connected ? 'down' : !x || x.state === 'starting' ? 'asking' : x.state === 'dormant' ? 'none' : x.state === 'ok' ? 'ok' : 'down');
/** The line under the title. `past` is playback: what was recorded, whatever the feed does now. */
export function says(n: number, feed: Feed, place: string, past = false): string {
  const some = `${n} ${n === 1 ? 'plane' : 'planes'} over or near ${place}`;
  if (past) return n ? `${some} at the time being played back.` : 'No planes were recorded at the time being played back.';
  if (feed === 'none') return 'There is no plane feed on this site, so no planes can be shown.';
  if (feed === 'down') return n ? `The plane feed is not answering just now. ${n === 1 ? 'This plane was' : 'These planes were'} last heard a moment ago.` : 'The plane feed is not answering just now. It will be asked again shortly.';
  if (n) return `${some} now.`;
  return feed === 'asking' ? 'Asking which planes are here.' : `No planes are reported over or near ${place} just now. Where no volunteer has a receiver, none can be.`;
}

/** The status line, with its count of planes marked as the way into the list. */
export const linked = (s: string): (Node | string)[] => { const m = /^\d+ planes?/.exec(s)?.[0]; return m ? [h('span', {}, h('u', {}, m), s.slice(m.length))] : [s]; };

interface Of { fleet: Fleet; place: string; feed: () => Feed; past: () => boolean; /** the planes are switched off in Layers */ off: () => boolean; pick: (id: string) => void; sources: () => void }
/** Fill the drawer with the list, and keep it up to date until the drawer is used for something else. */
export function showFlights(drawer: HTMLElement, o: Of) {
  const put = (e: Element, s: string) => { if (e.textContent !== s) e.textContent = s; };
  const line = (cls: string) => h('p', { class: cls }), say = line('quiet'), off = line('quiet'), list = h('div', { class: 'fls' }), head = h('h2', { tabindex: '-1' }, 'Flights');
  const foot = h('p', { class: 'quiet' }, 'Distances are from the middle of the map, heights above the sea. A route is the one scheduled for that flight number, not something the plane reports. ', h('button', { class: 'lk', onclick: o.sources }, 'Where this comes from'));
  type Li = { li: HTMLLIElement; b: HTMLButtonElement; s: HTMLElement[] }; type Box = { box: HTMLElement; n: HTMLElement; ul: HTMLUListElement };
  const rows = new Map<string, Li>(), boxes = new Map<GroupId, Box>(); let order: string[] = [];
  const row = (id: string): Li => { const s = ['b', 'span', 'em', 'em'].map((t) => h(t as 'em')), b = h('button', { onclick: () => { o.pick(id); draw(); } }, s); return { li: h('li', {}, b), b, s }; };
  // the planes on the ground are many and still, so they are folded away until asked for
  const box = (g: Group): Box => { const n = h('i'), ul = h('ul'), t = [g.name, ' ', n]; return { box: g.id === 'ground' ? h('details', {}, h('summary', {}, t), ul) : h('section', { 'aria-label': g.name }, h('h3', {}, t), ul), n, ul }; };
  /** put these in this order, moving only what is out of place */
  const lay = (into: Element, kids: Element[]) => { kids.forEach((k, i) => { if (into.children[i] !== k) into.insertBefore(k, into.children[i] ?? null); }); while (into.children.length > kids.length) into.lastElementChild!.remove(); };
  const draw = () => {
    let gs = board(o.fleet.tracks.values()); const n = gs.reduce((s, g) => s + g.rows.length, 0), at = document.activeElement as HTMLElement | null;
    if (list.matches(':hover') || list.querySelector(':focus-visible')) gs = held(gs, order);
    order = gs.flatMap((g) => g.rows.map((r) => r.id)); const now = new Set(order); for (const id of rows.keys()) if (!now.has(id)) rows.delete(id);
    // scrolled down, the row pointed at, or else the first in sight, stays at the height it has on the screen
    const lis = [...list.querySelectorAll('li')], here = new Set([...rows.values()].map((r) => r.li)), stay = lis.filter((li) => here.has(li)), top = (e: Element) => e.getBoundingClientRect().top, edge = top(drawer), still = drawer.scrollTop > 0 ? stay.find((e) => e.matches(':hover')) ?? stay.find((e) => e.contains(document.activeElement)) ?? stay.find((e) => top(e) >= edge) : undefined, was = still ? top(still) : 0;
    // what leaves the list goes first; if it had the keyboard, the row in its place gets it
    const gone = lis.filter((li) => !here.has(li)), heir = gone.find((li) => li.contains(at)), next = heir && ((heir.nextElementSibling ?? heir.previousElementSibling)?.querySelector('button') ?? head); gone.forEach((li) => li.remove());
    lay(list, gs.map((g) => {
      let b = boxes.get(g.id); if (!b) boxes.set(g.id, (b = box(g))); put(b.n, String(g.rows.length));
      lay(b.ul, g.rows.map((r) => {
        let e = rows.get(r.id); if (!e) rows.set(r.id, (e = row(r.id))); [r.name, r.height, r.what, r.where].forEach((s, i) => { put(e.s[i], s); e.s[i].hidden = !s; });
        const said = [r.name, r.height, r.what, r.where].filter(Boolean).join(', '), on = o.fleet.selected === r.id; if (e.b.getAttribute('aria-label') !== said) e.b.setAttribute('aria-label', said); e.b.classList.toggle('on', on); if (on) e.b.setAttribute('aria-current', 'true'); else e.b.removeAttribute('aria-current'); return e.li;
      })); return b.box;
    }));
    put(say, says(n, o.feed(), o.place, o.past())); put(off, 'Aircraft are switched off in Layers: only the plane you choose is drawn.'); off.hidden = !n || !o.off(); foot.hidden = !n && o.feed() === 'none';
    if (still?.isConnected) drawer.scrollTop += top(still) - was;
    // an element that is moved loses the keyboard: give it back
    if (next) next.focus({ preventScroll: true }); else if (at && at !== document.activeElement && drawer.contains(at)) at.focus({ preventScroll: true });
  };
  // up and down go from row to row, and are kept from the map, which they would move
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); e.stopPropagation();
    const all = [...list.querySelectorAll<HTMLElement>('summary,button')].filter((b) => b.checkVisibility()), i = all.indexOf(document.activeElement as HTMLElement); all[i < 0 ? 0 : Math.max(0, Math.min(all.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };
  const all = h('div', { onkeydown: keys }, h('div', { class: 'dh' }, head), say, off, list, foot); drawer.replaceChildren(all); draw(); head.focus({ preventScroll: true });
  const t = setInterval(() => { if (all.isConnected) draw(); else clearInterval(t); }, 1000);
}
