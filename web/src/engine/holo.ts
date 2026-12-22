/**
 * What the Holo basemap builds, beside what the shaders repaint (uHolo in buildings.ts, ground.ts, water.ts, trees.ts, sky.ts): the
 * edges of every near building as lines of light, seen faintly through whatever stands before them, and a point of light at the top
 * corners of the taller ones. The lines are the buildings' own edges, found in the tile's mesh; nothing in them is imagined.
 */
import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';
import type { Sections } from './codec.ts';

/** Two faces meeting flatter than this (the cosine between them) share a surface, and no line is drawn. */
const FLAT = 0.86;
/** Buildings at least this tall, metres, carry points at their corners. */
const NODE = 32;

/** The edges and corner points of a building tile: for each end x, y, z in sixteenths of a metre and the building's height × 64 + a shade of 0..63. */
export function edges(s: Sections): { lines: Int16Array; nodes: Int16Array } {
  const P: Int16Array | undefined = s.p, A: Uint8Array = s.a, I: Uint16Array | Uint32Array = s.i, lines: number[] = [], nodes: number[] = []; if (!P) return { lines: new Int16Array(), nodes: new Int16Array() };
  const n = P.length / 4, id = new Int32Array(n), at = new Map<number, number>();
  // corners in one place are one corner, whichever face they were written for
  for (let v = 0; v < n; v++) { const k = ((P[4 * v] + 32768) * 65536 + P[4 * v + 1] + 32768) * 65536 + P[4 * v + 2] + 32768, h = at.get(k); if (h === undefined) { at.set(k, v); id[v] = v; } else id[v] = h; }
  const N = new Float32Array(I.length), open = new Map<number, number>();
  const put = (a: number, b: number) => {
    const ha = P[4 * a + 3] / 8, hb = P[4 * b + 3] / 8; if (ha < 0.6 && hb < 0.6) return;   // where a wall goes into the ground
    const st = A[4 * a], H = A[4 * a + 2], w = H * 64 + (A[4 * a + 1] >> 2); if (st === 8) return;
    for (const v of [a, b]) lines.push(P[4 * v], P[4 * v + 1], P[4 * v + 2], w);
    const up = Math.abs(P[4 * a + 1] - P[4 * b + 1]), flat = Math.hypot(P[4 * a] - P[4 * b], P[4 * a + 2] - P[4 * b + 2]), top = ha > hb ? a : b;
    if (H >= NODE && up > 160 && flat < 16 && Math.max(ha, hb) > H * 0.6) nodes.push(P[4 * top], P[4 * top + 1], P[4 * top + 2], w);
  };
  for (let k = 0, t = 0; k < I.length; k += 3, t += 3) {
    const a = 4 * I[k], b = 4 * I[k + 1], c = 4 * I[k + 2], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, L = Math.hypot(x, y, z); if (!L) continue; N[t] = x / L; N[t + 1] = y / L; N[t + 2] = z / L;
    for (let e = 0; e < 3; e++) {
      const p = id[I[k + e]], q = id[I[k + ((e + 1) % 3)]]; if (p === q) continue; const key = p < q ? p * n + q : q * n + p, o = open.get(key);
      if (o === undefined) { open.set(key, t); continue; } open.delete(key);
      if (Math.abs(N[o] * N[t] + N[o + 1] * N[t + 1] + N[o + 2] * N[t + 2]) < FLAT) put(p, q);
    }
  }
  for (const key of open.keys()) put(Math.floor(key / n), key % n);   // an edge with a face on one side only
  return { lines: Int16Array.from(lines), nodes: Int16Array.from(nodes) };
}

const LINE_VERT = COMMON_VERT + /* glsl */ `attribute vec4 edge; varying vec3 vW; varying vec2 vB; void main(){ vec4 w=modelMatrix*vec4(edge.xyz*.0625,1.); vW=w.xyz; float H=floor(edge.w/64.); vB=vec2(H,edge.w-H*64.); vec4 p=projectionMatrix*viewMatrix*w; p.z-=.00012*p.w; gl_Position=p; }`;
/** Lines are a pixel wide at any distance, so far off, where they crowd, each gives less light. */
const lineMaterial = (behind: boolean) => new THREE.ShaderMaterial({
  uniforms: { ...U, uBehind: { value: behind ? 1 : 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, depthFunc: behind ? THREE.GreaterDepth : THREE.LessEqualDepth, vertexShader: LINE_VERT,
  fragmentShader: COMMON_FRAG + /* glsl */ `
varying vec3 vW; varying vec2 vB; uniform float uBehind;
void main(){
  REFLCLIP
  float d=distance(vW,cameraPosition), px=d*uPx, tall=smoothstep(25.,140.,vB.x), near=smoothstep(4.5,.35,px), far=1./(1.+px*px*.9);
  float pulse=exp(-pow((fract(vW.y*.004-uTime*.06+vB.y*.137)-.5)*14.,2.)); ${'' /* now and then a light climbs the building */}
  vec3 c=mix(vec3(.04,.50,.78),vec3(.16,.86,1.),tall)*(.20+.85*tall+.9*pulse*tall);
  if(uBehind>.5) c*=.035*near*smoothstep(uFocusDist*2.2,uFocusDist*.6,d); else c*=mix(.35,1.,near);
  gl_FragColor=vec4(c*far*uHolo*(fog(vec3(1.),vW,cameraPosition)-fog(vec3(0.),vW,cameraPosition)),1.); }`,
});
const front = lineMaterial(false), behind = lineMaterial(true);
const nodeMaterial = new THREE.ShaderMaterial({
  uniforms: { ...U }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: COMMON_VERT + /* glsl */ `attribute vec4 edge; uniform float uPx; varying vec3 vW; varying float vK; void main(){ vec4 w=modelMatrix*vec4(edge.xyz*.0625,1.); vW=w.xyz; vec4 mv=viewMatrix*w; gl_Position=projectionMatrix*mv; gl_Position.z-=.0009*gl_Position.w; float s=3.4/(uPx*-mv.z); gl_PointSize=clamp(s,2.5,16.); float H=floor(edge.w/64.); vK=min(1.,s/2.5)*(.7+.3*sin(uTime*1.7+edge.w)); }`,
  fragmentShader: COMMON_FRAG + /* glsl */ `varying vec3 vW; varying float vK; void main(){ REFLCLIP vec2 p=gl_PointCoord*2.-1.; float d=dot(p,p); if(d>1.) discard; gl_FragColor=vec4(vec3(.62,.97,1.)*(exp(-d*4.)*.9+exp(-d*16.)*2.2)*vK*uHolo*(fog(vec3(1.),vW,cameraPosition)-fog(vec3(0.),vW,cameraPosition)),1.); }`,
});

/** The wire objects of one tile of full buildings, about the tile's middle. */
export function wire(s: Sections): THREE.Object3D[] {
  const { lines, nodes } = edges(s), out: THREE.Object3D[] = []; if (!lines.length) return out;
  const geo = (a: Int16Array) => { const g = new THREE.BufferGeometry(), b = new THREE.BufferAttribute(a, 4); g.setAttribute('edge', b); g.setAttribute('position', b); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 100, 0), 1500); return g; };
  const put = (o: THREE.LineSegments | THREE.Points, kind: 'wire' | 'ghost', order: number) => { o.userData.look = kind; o.renderOrder = order; o.visible = false; o.matrixAutoUpdate = false; o.frustumCulled = false; out.push(o); };
  const g = geo(lines); put(new THREE.LineSegments(g, front), 'wire', 32); put(new THREE.LineSegments(g, behind), 'ghost', 31); if (nodes.length) put(new THREE.Points(geo(nodes), nodeMaterial), 'wire', 33);
  return out;
}
