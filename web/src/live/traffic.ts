/**
 * The traffic of the hour: asks the model of what is usual (web/street/src/flow.js) how dense and how fast it is here, at the time and in the weather the
 * light is set to, and tells the roads (engine/traffic.ts). It is typical traffic, not a measurement; where a feed gives road speeds now, they pull it their way.
 */
import * as THREE from 'three';
import { CITY } from '../../../shared/city.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { CELL, ROUND, T } from '../engine/traffic.ts';
import { U } from '../engine/env.ts';
import { Vehicles } from '../engine/vehicles.ts';
import type { Engine } from '../engine/engine.ts';
import { regionOf } from '../street/region.ts';
import { flowAt, hireAt, momentAt, onDay, placeFor, roadAt, say, type Flow, type Moment, type Place, type Road } from '../../street/src/flow.js';
import { CABS, dayFor, type Day } from '../../street/src/town-flow.js';
import type { Clock } from '../ui/clock.ts';
import { layer } from './layers.ts';
import type { Live } from './store.ts';

/** The roads by the ground's class: street, arterial, motorway. */
const ROADS: Road[] = ['street', 'arterial', 'highway'];
/** How much faster than the rest each lane goes, from the kerb in; the pace of the lights along the streets of the night basemaps, metres a second. */
const LANE = [0.93, 1, 1.05, 1.09], LIGHTS = [30, 30, 60], /** a whole number of every one of their patterns (ground.ts) */ TURN = 237120;
/** Of the long vehicles and taxis of a city, how many more than elsewhere keep to each class of road. */
const TRUCKS = [0.6, 0.8, 1.3], BUSES = [0.5, 1.5, 0.3], TAXIS = [0.9, 1.15, 0.4];

/** Taxis that are one colour, in linear light. Elsewhere they are painted as other cars are. */
export function taxiColour(p: Pick<Place, 'country' | 'city'>): THREE.Color | null { const c = CABS[p.city ?? ''] ?? CABS[p.country]; return c ? new THREE.Color(c) : null; }
/** The moment the light stands for, and the weather. A season chosen in the light panel is a month of its own, by the hemisphere as in the street view, on the same day of the week. */
export function momentFor(t: number, tz: string, preview: string | null, wx: string | undefined, lat: number): { w: Moment; wx: string } {
  const season = preview === 'snow' ? 'winter' : preview === 'spring' || preview === 'summer' || preview === 'autumn' ? preview : null, now = momentAt(t, tz), d: Day = [now.year, now.month, now.day], day = dayFor(d, season, lat);
  return { w: day.join() === d.join() ? now : onDay(...day, now.hour), wx: preview === 'snow' || preview === 'rain' || preview === 'fog' ? preview : season ? 'clear' : wx ?? 'clear' };
}
/** Of the pairs of cells, how many must hold one long vehicle for a share of all vehicles to be long, at a density. In whole 4096ths, which a graphics card holds exactly. */
export function longShare(share: number, density: number, cell: number) { const p = Math.min(0.97, Math.max(0.01, density * cell)), two = 1 - (1 - p) ** 2; return Math.round((4096 * 2 * p * share) / (two * (1 - share) + 2 * p * share)) / 4096; }

export class Traffic {
  bodies: Vehicles; flow!: Flow; private place: Place; private next = 0; private gone = new Float64Array(12); private speed = [8, 11, 25]; private to = { den: [0, 1, 2].map(() => [0, 0, 0, 0]), speed: [8, 11, 25], busy: [0.5, 0.5, 0.5], run: [30, 30, 60] }; private fresh = true;
  constructor(private en: Engine, private clock: Clock, private live: Live, /** its words in the list of layers changed */ private said: () => void) {
    this.bodies = new Vehicles(en); const p = (this.place = placeFor({ lat: CITY.center.lat, lon: CITY.center.lon, tz: CITY.tz })), t = taxiColour(p); if (t) T.uTaxi.value.set(t.r, t.g, t.b); if (/^London/.test(p.city ?? '')) T.uBus.value.set(0.5, 0.025, 0.02);
    // the reach is the one of roadAt in flow.js: how the middle of a city gives way to its edge
    T.uHub.value.set(toX(p.center.lon), toZ(p.center.lat), p.center.r * 600, regionOf(p.country).side === 'left' ? 1 : 0); clock.onChange.push(() => { this.next = 0; });
  }
  /** Speeds a feed reports now, against an empty road's, or null where none does. */
  private observed(): number | null { let s = 0, n = 0; for (const e of this.live.entities.values()) if (e.kind === 'roadsegment' && typeof e.props.ratio === 'number') { s += e.props.ratio; n++; } return n > 5 ? s / n : null; }
  private ask() {
    const c = this.clock, { w, wx } = momentFor(c.lightTime(), CITY.tz, c.preview, c.weather()?.wx, CITY.center.lat), f = (this.flow = flowAt(this.place, w, wx)), H = T.uHub.value, at = this.en.rig.focus, away = Math.hypot(at.x - H.x, at.z - H.y) / 1000, seen = this.observed(), to = this.to;
    // the same number of cars an hour at another speed stand closer or farther apart
    const usual = (f.highway.speed / f.highway.free + f.arterial.speed / f.arterial.free) / 2, slow = seen === null ? 1 : Math.min(1.5, Math.max(0.35, seen / usual)), hire = hireAt(f, away).marked;   // (those that look it: a car called by telephone is a car like any other)
    ROADS.forEach((r, i) => {
      const cap = r === 'highway' ? 0.08 : 0.105; to.den[i] = [roadAt(f, r, 0, 1), roadAt(f, r, 0, -1), roadAt(f, r, 1e3, 1), roadAt(f, r, 1e3, -1)].map((q) => Math.min(cap, q.density / slow)); const here = roadAt(f, r, away, 0);
      to.speed[i] = here.speed * slow; to.busy[i] = Math.min(1, Math.max(0.08, f[r].busy / 0.85)); to.run[i] = LIGHTS[i] * (0.5 + 0.5 * Math.min(1, here.speed / here.free));
      const trucks = f.trucks * TRUCKS[i], buses = f.buses * BUSES[i]; T.uMixT.value[i].set(longShare(Math.min(0.45, trucks + buses), (to.den[i][0] + to.den[i][3]) / 2, CELL[i]), Math.round((256 * buses) / (trucks + buses || 1)) / 256, Math.round(4096 * Math.min(0.7, hire * TAXIS[i])) / 4096, Math.round(4096 * Math.min(0.7, f.twowheel)) / 4096);
    });
    const l = layer('traffic'), s = say(f, w), note = 'simulated · ' + s[0].toLowerCase() + s.slice(1); if (l.note !== note) { l.note = note; this.said(); }
  }
  update(dt: number, now: number) {
    if (now >= this.next) { this.next = now + 700; this.ask(); }
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 1.6), to = this.to; this.fresh = false; const run = T.uRun.value.toArray(), busy = T.uBusy.value.toArray();
    for (let c = 0; c < 3; c++) {
      const q = T.uFlowD.value[c].toArray(); T.uFlowD.value[c].fromArray(q.map((v, i) => v + (to.den[c][i] - v) * k)); this.speed[c] += (to.speed[c] - this.speed[c]) * k; busy[c] += (to.busy[c] - busy[c]) * k; run[c] = (run[c] + to.run[c] * dt) % TURN;
      // how far each lane has gone is added up, so that when its speed changes nothing on it jumps
      for (let i = 0; i < 4; i++) { const j = c * 4 + i, g = (this.gone[j] = (this.gone[j] + (this.speed[c] * (c ? LANE[i] : 1) * dt) / CELL[c]) % ROUND), whole = Math.floor(g); T.uGo.value[j].set(whole, Math.fround(g - whole)); }
    }
    T.uRun.value.fromArray(run); T.uBusy.value.fromArray(busy); const on = layer('traffic').on; U.uTrafficOn.value = on ? 1 : 0; this.bodies.update(on);
  }
}
