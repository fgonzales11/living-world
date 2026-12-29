// How finely the street is drawn, in one place. It starts at 'ultra'; the page steps down by itself when the frames come too slowly (nextLevel), and the
// person can choose a level and how far trees and plants reach (app.js). Everything that can be drawn finer or plainer reads `quality` when it is drawn.
export const LEVELS = ['low', 'medium', 'high', 'ultra'];
/**
 * pixels: most screen pixels drawn per CSS pixel; shadow: side of the sun's shadow map; fineShadow: that of the second one near the eye (0: none); msaa: samples; overTime: the picture is averaged over time (style/over-time.js); detail: reach of small details (1 = as designed);
 * trees: metres to which trees and shrubs are drawn in some form; leaves: metres to which they are drawn leaf by leaf; grass: metres of standing grass;
 * near: metres within which people, animals and vehicles have their finest shape; people, cars, animals: most of each about at once (of cars there are as many as is usual for the place and the hour, town-flow.js, up to this); birds: pigeons and sparrows, besides; mirror: reflections drawn as a second picture;
 * water: how much of the water is drawn (style/water.js): 0 a flat sheet with ripples, 1 swell and shore foam, 2 finer waves, breaking crests and rain rings, 3 light on the bed in the shallows.
 */
export const QUALITY = {
  ultra: { pixels: 2, shadow: 4096, fineShadow: 2048, msaa: 4, overTime: true, detail: 1.5, trees: 1500, leaves: 160, grass: 60, near: 45, people: 24, cars: 36, animals: 12, mirror: true, water: 3, birds: 48 },
  high: { pixels: 1.5, shadow: 4096, fineShadow: 2048, msaa: 4, overTime: true, detail: 1, trees: 900, leaves: 90, grass: 35, near: 28, people: 16, cars: 24, animals: 8, mirror: true, water: 2, birds: 28 },
  medium: { pixels: 1.25, shadow: 3072, fineShadow: 0, msaa: 2, overTime: true, detail: 0.8, trees: 600, leaves: 50, grass: 20, near: 16, people: 10, cars: 14, animals: 4, mirror: true, water: 1, birds: 14 },
  low: { pixels: 1, shadow: 2048, fineShadow: 0, msaa: 0, overTime: false, detail: 0.6, trees: 350, leaves: 25, grass: 8, near: 8, people: 6, cars: 8, animals: 2, mirror: false, water: 0, birds: 0 },
};
/** On a phone or a tablet, which closes a page that holds too much, no level goes beyond these. */
const LITE = { shadow: 1536, fineShadow: 0, msaa: 2, overTime: false, trees: 350, leaves: 30, grass: 10, near: 10, people: 4, cars: 5, animals: 1, water: 1, birds: 0 };
/** What is in use now. `vegetation`: metres chosen by the person for trees and plants, or null for the level's own. */
export const quality = { level: 'ultra', lite: false, vegetation: null, ...QUALITY.ultra };
export function setLevel(level, { lite = quality.lite } = {}) {
  const q = QUALITY[level] ?? QUALITY.ultra; Object.assign(quality, q, { level: QUALITY[level] ? level : 'ultra', lite });
  if (lite) for (const [k, most] of Object.entries(LITE)) quality[k] = Math.min(quality[k], most);
  if (quality.vegetation != null) setVegetation(quality.vegetation);
  return quality;
}
/** How far trees and plants are drawn, in metres; null: as far as the level says. What is drawn leaf by leaf follows, within the level's own reach. */
export function setVegetation(metres) {
  const q = QUALITY[quality.level]; quality.vegetation = metres;
  quality.trees = metres ?? q.trees; quality.leaves = Math.min(q.leaves, quality.trees); quality.grass = Math.min(q.grass, quality.trees);
  if (quality.lite) { quality.leaves = Math.min(quality.leaves, LITE.leaves); quality.grass = Math.min(quality.grass, LITE.grass); if (metres == null) quality.trees = Math.min(quality.trees, LITE.trees); }
  return quality;
}
/** The level to go to after a few seconds at this many frames a second: one step down when it is slow, never up again by itself. */
export function nextLevel(level, fps) { const i = LEVELS.indexOf(level); return i > 0 && fps < (i === 1 ? 24 : 30) ? LEVELS[i - 1] : level; }
/**
 * How fast the picture comes, judged from the milliseconds between one frame and the next. The middle one counts, not the average: a single stop of half a second (a town being built, a browser
 * that holds the page back for a moment) says nothing about how finely one can draw. add() answers with the frames a second once a verdict is due, and 0 until then: after a span in which
 * something had just changed, and after two slow spans in a row, or one that is very slow. A page that takes seconds for each frame is judged as well.
 */
export function createPace(span = 3000, slow = 30, crawling = 12) {
  let gaps = [], time = 0, before = false, skip = true;
  return {
    reset() { gaps = []; time = 0; before = false; skip = true; },
    add(ms) {
      if (!(ms > 0) || ms > 20000) return 0;
      gaps.push(ms); time += ms;
      if (time < span || gaps.length < 3) return 0;
      const fps = 1000 / gaps.sort((a, b) => a - b)[gaps.length >> 1], again = before;
      gaps = []; time = 0; before = fps < slow;
      if (skip) { skip = before = false; return 0; }
      return before && !again && fps >= crawling ? 0 : fps;
    },
  };
}
