/**
 * The Hollywood Sign, which no map of buildings holds: nine white letters 13.7 m high standing on the hillside, each at the
 * height of the ground under it. Built from bars at about its real size and place; the shapes of the letters are plain.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COMMON_FRAG, U } from '../engine/env.ts';
import type { Engine } from '../engine/engine.ts';

const H = 13.7, W = 9.4, STEP = 12.2, B = 2.1, DEEP = 0.8;
/** The bars of each letter, on a square one unit wide and high: [x0, y0, x1, y1], from the lower left. */
const BARS: Record<string, [number, number, number, number][]> = {
  H: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0.5, 1, 0.5]], O: [[0, 0, 0, 1], [1, 0, 1, 1], [0, 0, 1, 0], [0, 1, 1, 1]], L: [[0, 0, 0, 1], [0, 0, 1, 0]],
  Y: [[0, 1, 0.5, 0.5], [1, 1, 0.5, 0.5], [0.5, 0, 0.5, 0.5]], W: [[0, 1, 0.25, 0], [0.25, 0, 0.5, 0.7], [0.5, 0.7, 0.75, 0], [0.75, 0, 1, 1]], D: [[0, 0, 0, 1], [0, 0, 0.7, 0], [0, 1, 0.7, 1], [0.7, 0, 1, 0.25], [1, 0.25, 1, 0.75], [1, 0.75, 0.7, 1]],
};
export function letters(word: string, ground: (x: number) => number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  [...word].forEach((c, i) => {
    const x = (i - (word.length - 1) / 2) * STEP, y = ground(x), w = W - B, h = H - B;
    for (const [x0, y0, x1, y1] of BARS[c]) {
      const dx = (x1 - x0) * w, dy = (y1 - y0) * h, g = new THREE.BoxGeometry(Math.hypot(dx, dy) + B, B, DEEP);
      g.rotateZ(Math.atan2(dy, dx)); g.translate(x + ((x0 + x1) / 2 - 0.5) * w, y + B / 2 + ((y0 + y1) / 2) * h + 1, 0); parts.push(g);
    }
  });
  return mergeGeometries(parts)!;
}
/** Stand it with its middle at x, z (engine metres), facing south over the city. */
export function mount(en: Engine, x: number, z: number) {
  const m = new THREE.Mesh(letters('HOLLYWOOD', (dx) => Math.max(0, en.city.height(x + dx, z))), new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...U },
    vertexShader: 'varying vec3 vN,vW; void main(){ vN=normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
    fragmentShader: COMMON_FRAG + 'varying vec3 vN,vW; void main(){ vec3 c=vec3(.95)*(uSunCol*max(dot(normalize(vN),uSunDir),0.)*.8+uSkyCol*1.2+uLamps*.35); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }',
  }));
  m.position.set(x, 0, z); en.scene.add(m);
}
