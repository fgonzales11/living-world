/**
 * Vehicles with bodies, near the view: the cars that traffic.ts puts on the road, standing where the ground's shader has them. That shader gives up
 * their paint as they come in (uBodies) and keeps their shadows and the light of their lamps on the road.
 * Eight simple shapes of our own, a draw call each and none for a kind that is not there.
 */
import * as THREE from 'three';
import type { Engine } from './engine.ts';
import type { Tier } from './device.ts';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';
import { treeUniforms } from './trees.ts';
import { BOX, DIM, KIND, MARGIN, PAINT, T, carsOn, dense, fromKerb, join, laneDir, type Car, type Strip } from './traffic.ts';

/** What a face is made of. */
const PART = { paint: 0, glass: 1, dark: 2, head: 3, tail: 4, box: 5, sign: 6, cabin: 7, skin: 8 };
type Quad = [x0: number, x1: number, w: number];

/** A shape put together from blocks: x forward, y up, z to the right, with the origin on the road under its middle. */
class Shape {
  p: number[] = []; n: number[] = []; k: number[] = []; i: number[] = [];
  face(c: number[][], part: number) {
    const [a, b, d] = c, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], L = Math.hypot(N[0], N[1], N[2]) || 1, o = this.p.length / 3;
    for (const q of c) { this.p.push(...q); this.n.push(N[0] / L, N[1] / L, N[2] / L); this.k.push(part); } for (let j = 1; j + 1 < c.length; j++) this.i.push(o, o + j, o + j + 1);
  }
  /** A block between two heights whose foot and top are oblongs (from x0 to x1, w to either side): its front, back, sides and top. */
  block(y0: number, [a0, a1, aw]: Quad, y1: number, [b0, b1, bw]: Quad, f: number, b = f, s = f, t: number | null = f) {
    this.face([[a1, y0, aw], [a1, y0, -aw], [b1, y1, -bw], [b1, y1, bw]], f); this.face([[a0, y0, -aw], [a0, y0, aw], [b0, y1, bw], [b0, y1, -bw]], b);
    this.face([[a0, y0, aw], [a1, y0, aw], [b1, y1, bw], [b0, y1, bw]], s); this.face([[a1, y0, -aw], [a0, y0, -aw], [b0, y1, -bw], [b1, y1, -bw]], s);
    if (t !== null) this.face([[b0, y1, bw], [b1, y1, bw], [b1, y1, -bw], [b0, y1, -bw]], t); return this;
  }
  /** A pair of wheels on an axle, or with w 0 one in the middle. */
  wheels(x: number, r: number, w: number, thick = 0.24) {
    const ring = [0, 1, 2, 3, 4, 5, 6, 7], D = PART.dark;
    for (const s of w ? [1, -1] : [1]) {
      const zo = w ? s * w : thick / 2, zi = zo - s * thick, at = (k: number, z: number) => [x + r * Math.cos((k * Math.PI) / 4), r + r * Math.sin((k * Math.PI) / 4), z], out = ring.map((k) => at(k, zo));
      this.face(s > 0 ? out : out.reverse(), D); if (!w) this.face(ring.map((k) => at(k, zi)).reverse(), D);
      for (const k of ring) this.face(s > 0 ? [at(k + 1, zo), at(k, zo), at(k, zi), at(k + 1, zi)] : [at(k, zo), at(k + 1, zo), at(k + 1, zi), at(k, zi)], D);
    }
    return this;
  }
  /** Lamps, a pair w from the middle: on the front (head) or on the back. */
  lamps(x: number, y0: number, y1: number, w: number, half: number, head: boolean) { for (const s of w ? [1, -1] : [1]) { const z0 = s * w - half, z1 = s * w + half; this.face(head ? [[x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]] : [[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]], head ? PART.head : PART.tail); } return this; }
  /** The same four-cornered face on the right side and the left: points x, y, z with z to the right. */
  pair(q: number[][], part: number) { this.face(q, part); this.face(q.map(([x, y, z]) => [x, y, -z]).reverse(), part); return this; }
  done() { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(this.k, 1)); g.setIndex(this.i); return g; }
}
const P = PART;
function car(kind: 'saloon' | 'suv' | 'van' | 'taxi'): Shape {
  const s = new Shape(), suv = kind === 'suv', van = kind === 'van', [L, W, H] = DIM[KIND[kind]], h = L / 2, w = W / 2, up = suv ? 0.08 : van ? 0.1 : 0;
  // the sill, dark; the flanks, out to the widest line; the shoulder, drawn in to the bonnet and the boot
  s.block(0.17, [-h + 0.25, h - 0.3, w - 0.13], 0.34 + up, [-h + 0.06, h - 0.08, w - 0.05], P.dark, P.dark, P.dark, null);
  s.block(0.34 + up, [-h + 0.04, h - 0.06, w - 0.05], 0.66 + up, [-h, h, w], P.paint, P.paint, P.paint, null);
  if (van) {
    s.block(0.76, [-h, h, w], 1.12, [-h + 0.02, h - 0.45, w - 0.02], P.paint).block(1.12, [-h + 0.02, h - 0.45, w - 0.02], 1.84, [-h + 0.06, h - 1.35, w - 0.12], P.glass, P.paint, P.paint, null).block(1.84, [-h + 0.06, h - 1.35, w - 0.12], H, [-h + 0.16, h - 1.75, w - 0.24], P.paint);
    s.pair([[h - 1.95, 1.16, w - 0.01], [h - 0.75, 1.16, w - 0.01], [h - 1.45, 1.76, w - 0.095], [h - 1.95, 1.76, w - 0.095]], P.glass);
  } else {
    const belt = suv ? 1.02 : 0.9, a: Quad = [suv ? -h + 0.12 : -h + 0.62, 0.98, w - 0.1], b: Quad = [suv ? -h + 0.5 : -h + 1.35, suv ? 0.2 : 0.14, w - 0.3];
    s.block(0.66 + up, [-h, h, w], belt, [-h + (suv ? 0.06 : 0.12), h - 0.3, w - 0.07], P.paint).block(belt, a, H - 0.05, b, P.glass, P.glass, P.glass, null).block(H - 0.05, b, H, [b[0] + 0.12, b[1] - 0.12, b[2] - 0.07], P.paint);
    s.pair([[-0.48, belt, a[2] + 0.012], [-0.36, belt, a[2] + 0.012], [-0.38, H - 0.05, b[2] + 0.012], [-0.46, H - 0.05, b[2] + 0.012]], P.paint);   // the pillar between the doors
    if (kind === 'taxi') s.block(H, [-0.42, -0.14, 0.34], H + 0.17, [-0.38, -0.18, 0.3], P.sign);
  }
  s.lamps(h + 0.012, 0.58 + up, 0.74 + up, w - 0.36, 0.22, true).lamps(-h - 0.012, 0.64 + up, van ? 1.05 : 0.82 + up, w - 0.24, van ? 0.09 : 0.18, false);
  const r = suv || van ? 0.36 : 0.32; return s.wheels(h - (van ? 0.95 : 0.88), r, w + 0.01).wheels(-h + (van ? 1.05 : 0.9), r, w + 0.01);
}
function truck(artic: boolean): Shape {
  const s = new Shape(), [L, W, H] = DIM[artic ? KIND.artic : KIND.truck], h = L / 2, w = W / 2, back = h - (artic ? 2.35 : 2.0), box = back - (artic ? 0.95 : 0.12), top = artic ? 3.1 : 2.55, win = back + (artic ? 1.25 : 0.7);
  s.block(0.5, [-h + 0.15, h - 0.2, 0.55], 0.98, [-h + 0.1, h - 0.2, 0.55], P.dark);
  s.block(0.42, [back, h - 0.04, w - 0.04], 1.5, [back, h, w - 0.03], P.paint, P.dark, P.paint, null).block(1.5, [back, h, w - 0.03], 2.3, [back, h - 0.16, w - 0.09], P.glass, P.dark, P.glass, null).block(2.3, [back, h - 0.16, w - 0.09], top, [back + 0.05, h - (artic ? 0.9 : 0.4), w - 0.16], P.paint, P.dark, P.paint);
  s.pair([[back, 1.5, w - 0.015], [win, 1.5, w - 0.015], [win, 2.3, w - 0.075], [back, 2.3, w - 0.075]], P.paint);   // the back of the cab's side has no window
  s.block(0.98, [-h, box, w], H, [-h, box, w], P.box).lamps(h + 0.02, 0.72, 0.92, w - 0.32, 0.2, true).lamps(-h - 0.02, 0.72, 0.94, w - 0.24, 0.17, false);
  s.wheels(h - 1.15, 0.5, w - 0.03, 0.32).wheels(artic ? back - 0.9 : -h + 1.9, 0.5, w - 0.03, 0.5); if (artic) s.wheels(back - 2.05, 0.5, w - 0.03, 0.5).wheels(-h + 1.6, 0.5, w - 0.03, 0.5).wheels(-h + 2.75, 0.5, w - 0.03, 0.5); return s;
}
function bus(): Shape {
  const s = new Shape(), [L, W, H] = DIM[KIND.bus], h = L / 2, w = W / 2;
  s.block(0.28, [-h + 0.08, h - 0.08, w - 0.05], 1.12, [-h, h, w], P.paint, P.paint, P.paint, null).block(1.12, [-h, h, w], 2.42, [-h + 0.05, h - 0.12, w - 0.05], P.cabin, P.cabin, P.cabin, null).block(2.42, [-h + 0.05, h - 0.12, w - 0.05], 2.86, [-h + 0.12, h - 0.25, w - 0.16], P.paint).block(2.86, [-3.6, -0.9, 0.75], H, [-3.4, -1.1, 0.65], P.paint);
  for (let x = -h + 1.5; x < h - 1; x += 1.72) s.pair([[x - 0.05, 1.12, w + 0.012], [x + 0.05, 1.12, w + 0.012], [x + 0.05, 2.42, w - 0.038], [x - 0.05, 2.42, w - 0.038]], P.paint);
  return s.lamps(h + 0.015, 0.62, 0.84, w - 0.34, 0.2, true).lamps(-h - 0.015, 0.8, 1.06, w - 0.22, 0.13, false).wheels(h - 2.6, 0.48, w + 0.01, 0.3).wheels(-h + 3.1, 0.48, w + 0.01, 0.5);
}
function moto(): Shape {
  const s = new Shape().wheels(0.72, 0.31, 0, 0.13).wheels(-0.7, 0.31, 0, 0.15);
  s.block(0.36, [-0.72, 0.62, 0.13], 0.78, [-0.85, 0.42, 0.15], P.paint).block(0.78, [0.36, 0.62, 0.33], 1.0, [0.34, 0.46, 0.35], P.dark);   // the frame and tank, the bars
  s.block(0.74, [-0.42, 0.08, 0.2], 1.3, [-0.2, 0.14, 0.24], P.skin).block(1.3, [-0.13, 0.15, 0.13], 1.55, [-0.1, 0.12, 0.11], P.dark);   // the rider and the helmet
  return s.lamps(0.66, 0.68, 0.82, 0, 0.07, true).lamps(-0.86, 0.68, 0.78, 0, 0.08, false);
}
/** The shape of each kind of vehicle, in the order of KIND. */
export const shapes = () => [car('saloon'), car('suv'), car('van'), moto(), truck(false), truck(true), bus(), car('taxi')].map((s) => s.done());

const material = () => new THREE.ShaderMaterial({
  uniforms: { ...U, uA2C: treeUniforms.uA2C }, alphaToCoverage: true,   // (one that comes or goes is let through by the samples of a pixel, or by a pattern where a pixel has one)
  vertexShader: COMMON_VERT + /* glsl */ `
attribute vec4 iP,iF; attribute vec3 iC; attribute float part; varying vec3 vW,vN,vC,vL; varying float vPart,vShow;
void main(){ vec3 F=iF.xyz, R=normalize(vec3(-F.z,0.,F.x)), Up=cross(R,F); vL=position; vPart=part; vShow=iP.w; vC=iC; vN=F*normal.x+Up*normal.y+R*normal.z; vW=iP.xyz+F*position.x+Up*position.y+R*position.z; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`,
  fragmentShader: COMMON_FRAG + /* glsl */ `
uniform float uA2C; varying vec3 vW,vN,vC,vL; varying float vPart,vShow;
void main(){
  if(uA2C<.5&&vShow<1.&&fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=vShow) discard;
  int p=int(vPart+.5); vec3 N=normalize(vN), V=normalize(cameraPosition-vW), emit=vec3(0.); float gl=max(uLamps,uWet*.3);
  vec3 alb=p==0||p==5?vC:p==2?vec3(.022,.023,.026):p==3?vec3(.62,.64,.66):p==4?vec3(.24,.02,.015):p==6?vec3(.75,.68,.42):p==8?vec3(.05,.055,.075):vec3(.018,.024,.030);
  if(uSnow>.01&&N.y>.8&&p<6) alb=mix(alb,vec3(.8),uSnow*.35);
  float dark=max(max(uNeon,uFut),max(uMtx,uHolo)); alb*=mix(1.,.16,dark);
  vec3 c=lit(alb,N,vW,mix(.42,1.,smoothstep(.1,.8,vL.y)));
  ${'' /* the sky in the glass, and a little of it in the paint */}
  float fr=pow(1.-max(dot(N,V),0.),4.); c+=sky(reflect(-V,N))*(p==1||p==7?.10+.5*fr:p==0?.025+.16*fr:0.)*mix(1.,.25,dark);
  if(p==3) emit=vec3(1.,.93,.78)*gl*(3.+5.*max(dot(N,V),0.)); else if(p==4) emit=vec3(1.,.045,.02)*(gl*2.4+.02);
  else if(p==6) emit=vec3(1.,.82,.45)*uLamps*1.3; else if(p==7) emit=vec3(1.,.86,.62)*uLamps*(.30+.22*step(.3,fract(vL.x*.58)))*(1.-.5*dark);
  emit=mix(emit,dot(emit,vec3(.4))*vec3(.05,1.,.34),uMtx*(p==4?.6:1.)); emit=mix(emit,p==4?emit*.5:dot(emit,vec3(.4))*vec3(.12,.75,1.),uHolo);
  ${'' /* the glow of the street on it at night */}
  if(uLamps>.01) c+=alb*vec3(1.,.74,.48)*uLamps*.16*(.45+.55*max(N.y,0.));
  c+=emit; if(uXray>.01) c=mix(c,c*.32+vec3(.012,.018,.026),uXray); gl_FragColor=vec4(fog(c,vW,cameraPosition),uA2C>.5?vShow:1.);
}`,
});

/** How many vehicles a tier may have bodies for, and the most metres of ground to a pixel they are drawn at. */
const MOST: Record<Tier, number> = { mini: 0, low: 450, medium: 1300, high: 2400 }, CLOSE = 0.72;
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Vehicles {
  group = new THREE.Group(); count = 0; private kinds: { mesh: THREE.Mesh; g: THREE.InstancedBufferGeometry; b: THREE.InstancedInterleavedBuffer; a: Float32Array; n: number }[] = []; private laid = -1; private reach = 700; private ball = new THREE.Sphere();
  constructor(private en: Engine) { this.group.matrixAutoUpdate = false; this.group.visible = false; en.scene.add(this.group); }
  private make() {
    const m = material(), N = MOST.high; for (const g of shapes()) {
      const a = new Float32Array(N * 11), b = new THREE.InstancedInterleavedBuffer(a, 11, 1); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('iF', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.setAttribute('iC', new THREE.InterleavedBufferAttribute(b, 3, 8)); g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.matrixAutoUpdate = false; this.group.add(mesh); this.kinds.push({ mesh, g, b, a, n: 0 });
    }
  }
  /** Set the vehicles about the view. Call it after the lanes have moved on (T.uGo) and before the frame is drawn. */
  update(on: boolean) {
    const en = this.en, most = MOST[en.tier], B = T.uBodies.value, k = on && most ? 1 - step(CLOSE * 0.8, CLOSE, en.mpp) : 0; B.w = k; this.group.visible = k > 0; this.count = 0; if (!k) return;
    if (!this.kinds.length) this.make(); const city = en.city; if (this.laid !== city.laid) { this.laid = city.laid; join([...city.lanes.values()].flat()); }
    const far = Math.min(950, Math.max(320, en.rig.pose.dist)); this.reach = Math.min(this.reach, far); const R = this.reach, cx = en.rig.focus.x, cz = en.rig.focus.z, left = T.uHub.value.w > 0.5; B.set(cx, cz, R, k); for (const q of this.kinds) q.n = 0;
    let total = 0;
    for (const l of city.lanes.values()) for (const s of l) {
      if (Math.hypot(s.x - cx, s.z - cz) > R + s.r) continue; this.ball.center.set(s.x, s.y, s.z); this.ball.radius = s.r + 8; if (!en.frustum.intersectsSphere(this.ball)) continue;
      total += this.along(s, cx, cz, R, k, left, most - total);
    }
    // more than there is room for: a little less far next time
    this.count = total; if (total > most * 0.96) this.reach *= 0.95; else if (total < most * 0.82) this.reach = Math.min(far, this.reach * 1.02);
    for (const q of this.kinds) { q.g.instanceCount = q.n; q.mesh.visible = q.n > 0; if (q.n) { q.b.clearUpdateRanges(); q.b.addUpdateRange(0, q.n * 11); q.b.needsUpdate = true; } }
  }
  private along(s: Strip, cx: number, cz: number, R: number, k: number, left: boolean, room: number): number {
    const v = s.v, N = v.length / 6, a0 = v[3], a1 = v[v.length - 3], n = Math.max(1, s.info & 15), lw = (s.w - MARGIN[s.c]) / n, ball = this.ball, o = { x: 0, y: 0, z: 0 }; let put = 0, at = 0, dir: 1 | -1 = 1, mid = 0;
    const seg = (a: number) => { while (at > 0 && v[at * 6 + 3] > a) at--; while (at < N - 2 && v[at * 6 + 9] <= a) at++; return at * 6; };
    // a point of the lane, on the strip's own corners, so that it is where the shader has it
    const point = (a: number, d: number) => { const i = seg(a), j = i + 6, t = (a - v[i + 3]) / (v[j + 3] - v[i + 3]), q = d / (s.w / 2); o.x = v[i] + (v[j] - v[i]) * t + (v[i + 4] + (v[j + 4] - v[i + 4]) * t) * q; o.y = v[i + 1] + (v[j + 1] - v[i + 1]) * t; o.z = v[i + 2] + (v[j + 2] - v[i + 2]) * t + (v[i + 5] + (v[j + 5] - v[i + 5]) * t) * q; };
    // the density a stretch of the road has, and less than nothing where it is out of view or lies under a ramp
    let i0 = -1, d0 = 0; const den = (q: number) => {
      const i = seg(dir * q); if (i === i0) return d0; i0 = i; const dx = v[i + 6] - v[i], dz = v[i + 8] - v[i + 2], L = Math.hypot(dx, dz) || 1, x = v[i] + dx / 2, z = v[i + 2] + dz / 2; if (Math.hypot(x - cx, z - cz) > R + L / 2 + 12) return (d0 = -1);
      ball.center.set(x, v[i + 1], z); ball.radius = L / 2 + 26; return (d0 = this.en.frustum.intersectsSphere(ball) ? dense(s.c, x, z, (dir * dx) / L, (dir * dz) / L) : -1);
    };
    const set = (q: Car) => {
      if (put >= room) return; const a = dir * q.s, d = mid + q.x, e = DIM[q.kind][0] * 0.34; let show = q.show; if (s.under?.[seg(a) / 6]) return;
      // where a road ends its cars fade, unless it goes on as another
      if (!s.on[0]) show *= Math.min(1, (a - a0) / 7); if (!s.on[1]) show *= Math.min(1, (a1 - a) / 7);
      point(a + dir * e, d); let fx = o.x, fy = o.y, fz = o.z; point(a - dir * e, d); fx -= o.x; fy -= o.y; fz -= o.z; const l = Math.hypot(fx, fy, fz) || 1; point(a, d); show *= k * step(1, 0.86, Math.hypot(o.x - cx, o.z - cz) / R); if (show <= 0.01) return;
      const K = this.kinds[q.kind], A = K.a, w = K.n * 11, taxi = T.uTaxi.value; A[w] = o.x; A[w + 1] = o.y + 0.03; A[w + 2] = o.z; A[w + 3] = show; A[w + 4] = fx / l; A[w + 5] = fy / l; A[w + 6] = fz / l;
      if (q.kind === KIND.taxi && taxi.x >= 0) taxi.toArray(A, w + 8); else if (q.kind === KIND.bus) T.uBus.value.toArray(A, w + 8); else { const c = q.kind === KIND.truck || q.kind === KIND.artic ? BOX[(q.h >>> 5) & 3] : PAINT[q.h & 15]; A[w + 8] = c[0]; A[w + 9] = c[1]; A[w + 10] = c[2]; } K.n++; put++;
    };
    for (let ln = 0; ln < n; ln++) { dir = laneDir(ln, n, s.info, left); mid = (ln + 0.5 - n / 2) * lw; i0 = -1; carsOn(s.c, dir > 0 ? a0 : -a1, dir > 0 ? a1 : -a0, ln, fromKerb(ln, n, s.info, dir, left), dir, s.info, den, set); }
    return put;
  }
}
