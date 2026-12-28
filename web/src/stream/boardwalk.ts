/**
 * Santa Cruz's Boardwalk on the map: the Giant Dipper with its trains and the rides beside it, the very model one walks up to and rides
 * at street level (web/street/src/boardwalk), painted in the map's own light. The buildings it replaces are left out in source.ts.
 */
import * as THREE from 'three';
import { COMMON_FRAG, U } from '../engine/env.ts';
import type { Engine } from '../engine/engine.ts';
import { buildModel } from '../../street/src/boardwalk/model.js';
import { surveyedGround } from '../../street/src/boardwalk/parts.js';

/** Metres from the camera within which the trains and rides turn, and within which any of it is drawn: farther off it is less than a few pixels high. */
const TURNS = 2500, SEEN = 9000;
const VERT = /* glsl */ `
  varying vec3 vN,vW,vC; uniform vec3 paint;
  void main(){ mat4 m=modelMatrix; vC=paint;
  #ifdef USE_INSTANCING
    m=modelMatrix*instanceMatrix;
  #endif
  #ifdef USE_INSTANCING_COLOR
    vC*=instanceColor;
  #endif
    mat3 q=mat3(m); vN=normalize(q*(normal/vec3(dot(q[0],q[0]),dot(q[1],q[1]),dot(q[2],q[2])))); vec4 w=m*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG = COMMON_FRAG + /* glsl */ `
  varying vec3 vN,vW,vC; uniform float glow;
  void main(){ REFLCLIP vec3 n=normalize(vN); if(!gl_FrontFacing) n=-n; float lit=max(dot(n,uSunDir),0.); if(lit>0.) lit*=shadowAt(vW,n)*cloudShadow(vW);
    vec3 c=vC*(uSunCol*lit*.85+uSkyCol*(.6+.4*n.y)+uGndCol*(.3-.3*n.y)+uLamps*vec3(.16,.13,.09));
    c=mix(c,vec3(3.4,2.5,1.3),glow*uLamps); float l=dot(vC,vec3(.3,.5,.2)); c=mix(c,vec3(.04,.62,.2)*(.12+l),uMtx); c=mix(c,vec3(.08,.45,.85)*(.15+l),uHolo);
    gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }`;

/** Stands it with BOARDWALK.at at x, z (engine metres), once the ground is there to stand it on. */
export function mount(en: Engine, x: number, z: number) {
  if (!en.city.heightData) { setTimeout(() => mount(en, x, z), 400); return; }
  const made = new Map<string, THREE.ShaderMaterial>(), paint = (color: string, { name = '' }: { name?: string }) => {
    const k = color + (name === 'bulb'); let m = made.get(k); if (!m) made.set(k, m = new THREE.ShaderMaterial({ uniforms: { ...U, paint: { value: new THREE.Color(color) }, glow: { value: name === 'bulb' ? 1 : 0 } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide })); return m; };
  const model = buildModel({ paint, fine: 0.5, night: false, people: true }), g = model.group, off: number[] = [];
  for (let u = 90; u <= 280; u += 19) for (let v = -80; v <= -15; v += 13) off.push(en.city.height(x + u, z + v) - surveyedGround(u, v));      // the map's ground against the survey's
  off.sort((a, b) => a - b); g.position.set(x, off[off.length >> 1], z); g.updateMatrixWorld(true); en.scene.add(g);
  const still = g.children.filter((o) => /^Giant Dipper, (timber|deck|roof|cream)/.test(o.name)); en.casters.push(...still);
  const at = new THREE.Vector3(x + 180, 10, z - 40);
  en.onFrame.push((dt) => { const d = en.rig.cam.position.distanceTo(at); g.visible = d < SEEN; for (const o of still) o.visible = g.visible; if (d < TURNS) { model.update(dt); g.updateMatrixWorld(); } });
}
