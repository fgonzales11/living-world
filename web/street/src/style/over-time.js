// The picture averaged over time (temporal anti-aliasing). Each frame the lens is moved by a part of a pixel, and what is seen is laid over what was seen before, found again
// through the depth and the two cameras. Thin frames, wires, grass, the speckles in which trees change over and the shade of corners get as many samples as frames they stay
// in view, where one frame has four at most and changes which of them it hits with every step.
import * as T from 'three';

/** Moves on with every frame, for whatever scatters its samples by gl_FragCoord (the trees' change-over in foliage.js): another scatter each time, evened out here. Still while nothing evens it out. */
export const drift = { value: new T.Vector2() };
const halton = (i, b) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) { f /= b; r += f * (i % b); } return r; };
/** Where in the pixel the lens looks, in pixels from its middle: sixteen places, as far from one another in turn as they come. */
export const PLACES = Array.from({ length: 16 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);
export const MOVERS = 16;

const known = new WeakMap();
/** Those who move about, as end() below wants them: the one who is played ({ x, y, z, heading, half, long }, drawn as `body`), the cars and the people. */
export function whoMoves(body, me, cars, people, sizes) {
  const list = [], add = (o, long, half, tall, from = o) => { let m = known.get(o); if (!m) known.set(o, m = {}); m.x = from.x; m.y = from.y; m.z = from.z; m.way = from.heading; m.long = long; m.half = half; m.tall = tall; list.push(m); };
  add(body, me.long + 0.45, me.half + 0.35, 2.3, me); for (const c of cars) { const k = sizes[c.kind]; add(c, (k?.long ?? 2.3) + 0.15, (k?.half ?? 0.95) + 0.12, (k?.long ?? 0) > 4 ? 3.4 : 2.4); } for (const p of people) add(p, 0.5, 0.45, 2.1);
  return list;
}

const OVER_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tNow, tPast, tDepth; uniform vec2 size, place; uniform mat4 unproject, past; uniform float keep, still;
uniform int movers; uniform vec4 moverAt[${MOVERS}], moverBy[${MOVERS}], moverWay[${MOVERS}];
varying vec2 vUv;
vec3 split(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 join(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
// what was there before, by a curve through sixteen pixels and not a straight line between four, which softened it a little more with every frame
vec4 before(vec2 uv) {
  vec2 at = uv * size, mid = floor(at - 0.5) + 0.5, f = at - mid;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w12 = w1 + w2;
  vec2 a = (mid - 1.0) / size, b = (mid + w2 / w12) / size, c = (mid + 2.0) / size;
  vec4 s = texture2D(tPast, vec2(b.x, a.y)) * (w12.x * w0.y) + texture2D(tPast, vec2(a.x, b.y)) * (w0.x * w12.y) + texture2D(tPast, b) * (w12.x * w12.y) + texture2D(tPast, vec2(c.x, b.y)) * (w3.x * w12.y) + texture2D(tPast, vec2(b.x, c.y)) * (w12.x * w3.y);
  float w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return vec4(max(s.rgb / w, 0.0), texture2D(tPast, uv).a);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = ivec2(size) - 1; vec3 sum = vec3(0.0), one = vec3(0.0), two = vec3(0.0), low = vec3(9.0), top = vec3(-9.0); float weight = 0.0, depth = 0.0; ivec2 near = p; bool first = true;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(p + ivec2(x, y), ivec2(0), last); vec3 c = split(texelFetch(tNow, q, 0).rgb); vec2 off = vec2(float(x), float(y)) - place; float w = exp(-2.6 * dot(off, off));
    sum += c * w; weight += w; one += c; two += c * c; low = min(low, c); top = max(top, c);
    float d = texelFetch(tDepth, q, 0).x; if (first || nearer(d, depth)) { depth = d; near = q; first = false; }        // an edge goes with what stands in front
  }
  vec3 now = sum / weight;
  // where this was a frame ago
  vec2 here = (vec2(near) + 0.5) / size; vec4 view = unproject * vec4(here * 2.0 - 1.0, clipDepth(depth), 1.0); vec3 at = view.xyz / view.w;      // metres from the eye, along the map's axes
  bool carried = false;
  for (int i = 0; i < ${MOVERS}; i++) { if (i >= movers) break;
    vec3 q = at - moverAt[i].xyz; vec4 way = moverWay[i]; if (q.y < 0.05 || q.y > way.z || abs(dot(q.xz, way.xy)) > moverAt[i].w || abs(dot(q.xz, vec2(way.y, -way.x))) > moverBy[i].w) continue;
    at -= moverBy[i].xyz + way.w * vec3(q.z, 0.0, -q.x); carried = true; break; }                                                          // taken along by whoever walks or drives here
  vec4 clip = past * vec4(at, 1.0); vec2 by = clip.xy / clip.w * 0.5 + 0.5 - (here - place / size), uv = vUv + by;
  if (keep < 0.5 || clip.w <= 0.0 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = vec4(join(now), 1.0); return; }
  vec4 old = before(uv); vec3 was = split(old.rgb);
  // only what could be here now: colours within the spread of the nine about it. What moved without telling, or was hidden, is brought to it and counts as new
  one /= 9.0; vec3 spread = sqrt(max(two / 9.0 - one * one, 0.0)); float speed = length(by * size), calm = 1.0 - min(1.0, speed), wide = mix(1.0, 2.6, calm);
  // (standing still, a thread that this frame's lens has missed is not to be forgotten: it would come and go with the lens)
  vec3 lo = one - spread * wide, hi = one + spread * wide; lo = mix(max(low, lo), lo, calm); hi = mix(min(top, hi), hi, calm); vec3 mid = 0.5 * (lo + hi), half_ = 0.5 * (hi - lo) + 0.0005, way = was - mid, share = abs(way / half_); float out_ = max(share.x, max(share.y, share.z));
  vec3 held = out_ > 1.0 ? mid + way / out_ : was;
  float age = min(old.a, carried ? 4.0 : mix(10.0, still, calm)) * (1.0 - 0.8 * smoothstep(0.05, 0.3, length(was - held)));    // (where someone walks the picture stays young, so that nothing is left behind them)
  gl_FragColor = vec4(join(mix(held, now, 1.0 / (1.0 + age))), age + 1.0);
}`;
// To the screen, a little sharper: the averaging rounds off by about half a pixel. Never beyond what the neighbours have, which would put a rim round every edge.
const SHOW_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tNow; uniform float sharp; varying vec2 vUv;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = textureSize(tNow, 0) - 1; vec3 c = texelFetch(tNow, p, 0).rgb;
  vec3 n = texelFetch(tNow, min(p + ivec2(0, 1), last), 0).rgb, s = texelFetch(tNow, max(p - ivec2(0, 1), ivec2(0)), 0).rgb, e = texelFetch(tNow, min(p + ivec2(1, 0), last), 0).rgb, w = texelFetch(tNow, max(p - ivec2(1, 0), ivec2(0)), 0).rgb;
  vec3 low = min(c, min(min(n, s), min(e, w))), top = max(c, max(max(n, s), max(e, w)));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  gl_FragColor = vec4(clamp(c + sharp * (c - 0.25 * (n + s + e + w)), low, top) + grain / 255.0, 1.0);
}`;

/** `pass` and `target` make a full-screen material and a picture, `draw(material, picture)` draws one (post-pipeline.js). */
export function createOverTime(pass, target, draw, depth) {
  const M = () => new T.Matrix4(), V4 = () => Array.from({ length: MOVERS }, () => new T.Vector4());
  const over = pass(OVER_FRAG, { tNow: { value: null }, tPast: { value: null }, tDepth: { value: null }, size: { value: new T.Vector2(1, 1) }, place: { value: new T.Vector2() }, unproject: { value: M() }, past: { value: M() }, keep: { value: 0 }, still: { value: 16 }, movers: { value: 0 }, moverAt: { value: V4() }, moverBy: { value: V4() }, moverWay: { value: V4() } }, depth);
  const show = pass(SHOW_FRAG, { tNow: { value: null }, sharp: { value: 0.45 } }), u = over.uniforms;
  const lens = M(), lensBack = M(), turned = M(), pastSeen = M(), step = M(), pastEye = new T.Vector3(), eye = new T.Vector3(), look = new T.Vector3(), pastLook = new T.Vector3(); let pictures = [], n = 0, known = false, moved = [];
  return {
    build(w, h) { this.dispose(); pictures = [target(w, h), target(w, h), target(w, h)]; u.size.value.set(w, h); known = false; },
    dispose() { for (const t of pictures) t.dispose(); pictures = []; known = false; drift.value.set(0, 0); },
    get on() { return pictures.length > 0; },
    /** What was seen counts no more: after a cut. */
    forget() { known = false; },
    /** The town has been moved by a vector (into the next square), and the camera with it. */
    shift(by) { pastEye.add(by); },
    /** Whoever moves about: [{ x, y, z, way, long, half, tall }, …] in the town, each the same object from frame to frame. */
    set movers(list) { moved = list; },
    /** Before the scene is drawn: moves the lens. */
    begin(camera) {
      camera.updateMatrixWorld(); lens.copy(camera.projectionMatrix); lensBack.copy(camera.projectionMatrixInverse); const [x, y] = PLACES[n++ % PLACES.length], e = camera.projectionMatrix.elements, { x: w, y: h } = u.size.value;
      e[8] -= 2 * x / w; e[9] -= 2 * y / h; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); u.place.value.set(x, y); drift.value.set(5.588238 * (n % 64), 5.588238 * (n % 64));
    },
    /** Where the finished picture of this frame is to be drawn. */
    get into() { return pictures[2]; },
    end(camera, depthTexture) {
      eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(look);
      // (metres from the eye and not from the middle of the town: those are small numbers near by, which a graphics card keeps to a hair)
      turned.copy(camera.matrixWorldInverse).setPosition(0, 0, 0); u.unproject.value.multiplyMatrices(camera.projectionMatrix, turned).invert();
      camera.projectionMatrix.copy(lens); camera.projectionMatrixInverse.copy(lensBack);
      const far = eye.distanceTo(pastEye); if (far > 3 || look.dot(pastLook) < 0.8) known = false;
      u.past.value.copy(pastSeen).multiply(step.makeTranslation(eye.x - pastEye.x, eye.y - pastEye.y, eye.z - pastEye.z)); u.keep.value = known ? 1 : 0;
      let k = 0; const near = moved.map(m => [m, (m.x - eye.x) ** 2 + (m.z - eye.z) ** 2]).filter(q => q[1] < 6400).sort((a, b) => a[1] - b[1]);
      for (const [m] of near) { const l = m.seenAt; m.seenAt = { x: m.x, y: m.y, z: m.z, way: m.way, n }; if (!l || l.n !== n - 1 || k >= MOVERS) continue; const dx = m.x - l.x, dy = m.y - l.y, dz = m.z - l.z, turn = Math.atan2(Math.sin(m.way - l.way), Math.cos(m.way - l.way)); if (dx * dx + dz * dz > 9 || Math.abs(dx) + Math.abs(dy) + Math.abs(dz) + Math.abs(turn) < 1e-4) continue;
        u.moverAt.value[k].set(m.x - eye.x, m.y - eye.y, m.z - eye.z, m.long); u.moverBy.value[k].set(dx, dy, dz, m.half); u.moverWay.value[k++].set(Math.sin(m.way), Math.cos(m.way), m.tall, turn); }
      u.movers.value = k; u.tNow.value = pictures[2].texture; u.tDepth.value = depthTexture; u.tPast.value = pictures[0].texture; draw(over, pictures[1]);
      pictures = [pictures[1], pictures[0], pictures[2]]; known = true; pastEye.copy(eye); pastLook.copy(look); pastSeen.multiplyMatrices(lens, turned);
      show.uniforms.tNow.value = pictures[0].texture; draw(show, null);
    },
    materials: [over, show], uniforms: u,
  };
}
