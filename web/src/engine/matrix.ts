/**
 * What the Matrix basemap adds, beside what the shaders repaint (uMtx in buildings.ts, ground.ts, water.ts, trees.ts, sky.ts): the
 * signs its walls are written in, and panels of falling code on a face or two of some tall buildings (dress() in futuristic.ts
 * chooses the faces, the same ones its screens use). The panels are imagined.
 */
import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';

/** Sixteen signs of five by six points, after the half-width katakana and figures of the film. */
export const SIGNS = [
  '##### ....# ..#.# ..##. ..#.. .#...', '...#. ..#.. .##.. #.#.. ..#.. ..#..', '..#.. ##### #...# ....# ...#. .##..', '..... ##### ..#.. ..#.. ..#.. #####',
  '...#. ##### ..##. .#.#. #..#. ..##.', '..#.. ##### ..#.. ##### ..#.. ..#..', '.#### .#..# #...# ...#. ..#.. .#...', '##### ....# ....# ....# ....# #####',
  '.#.#. ##### .#.#. ...#. ..#.. .#...', '.##.. ....# ##..# ....# ...#. ###..', '#.#.# #.#.# ....# ...#. ..#.. .#...', '.###. ..... ##### ..#.. ..#.. .#...',
  '#.... #.... ###.. #..#. #.... #....', '.###. #...# #..## #.#.# ##..# .###.', '##### ...#. ..#.. .##.. ....# ####.', '#...# #...# #...# ....# ...#. .##..',
].map((s) => [...s.replace(/ /g, '')].reduce((n, c, i) => n + (c === '#' ? 2 ** i : 0), 0));

/**
 * code(): how bright a point of a written wall is. `m` is the place on the wall in metres, `cell` the size of a sign, `px` metres to
 * a pixel along the wall and up it, `s` the wall's own number. x: the signs, y: the bright head of a falling run. Where a sign would
 * fall under a pixel or two the cells double in size, so a far wall is still made of points of light and does not go flat.
 */
export const CODE = /* glsl */ `
const int SIGN[16]=int[16](${SIGNS.join(',')});
float sign5(vec2 f,float h){ vec2 q=floor(vec2(f.x*6.,(1.-f.y)*7.)); if(q.x>4.||q.y>5.) return 0.; return float((SIGN[int(h*15.99)]>>int(q.y*5.+q.x))&1); }
// the first power of two that is no less than x, at least 1; whole numbers, because a floating-point power is not exact on every GPU
float twice(float x){ int n=1; for(int i=0;i<12;i++){ if(float(n)>=x) break; n*=2; } return float(n); }
vec2 code(vec2 m,vec2 cell,vec2 px,float s){
  vec2 lod=vec2(twice(px.x*1.7/cell.x),twice(px.y*1.7/cell.y)), g=m/(cell*lod), c=floor(g), f=fract(g); float hc=h21(vec2(c.x,s)), len=(26.+34.*fract(hc*7.7))/lod.y, sp=(2.5+6.5*fract(hc*13.3))/lod.y;
  float q=fract((c.y+uTime*sp)/len+hc*9.), run=exp(-q*4.2), head=smoothstep(1.6/len,.4/len,q), turn=floor(uTime*(.25+1.5*fract(hc*29.))+h21(c+s)*7.), hh=h21(c+s*3.1), lit=step(.44,hh)*(.35+1.3*fract(hh*37.)*fract(hh*37.));
  vec2 a=px/cell; float k=smoothstep(.34,.13,max(a.x,a.y)), far=smoothstep(16.,48.,max(lod.x*cell.x,lod.y*cell.y)), gapped=mix(1.,step(f.x,.84)*step(f.y,.80),smoothstep(.5,.2,max(a.x/lod.x,a.y/lod.y)));
  float ink=mix(lit*.42*gapped,sign5(f,h21(c+vec2(turn,s)))*lit,k); return vec2(mix(ink*(.07+1.0*run),.055,far),ink*head*(1.-far)); }
`;

/** A panel of code, as large and bright as an advertisement. */
export const codeMaterial = new THREE.ShaderMaterial({
  uniforms: { ...U },
  vertexShader: COMMON_VERT + 'attribute vec3 face; varying vec3 vW; varying vec2 vU; varying vec3 vF; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vU=uv; vF=face; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader: COMMON_FRAG + CODE + /* glsl */ `
varying vec3 vW; varying vec2 vU; varying vec3 vF;
void main(){
  REFLCLIP
  float px=max(length(dFdx(vW)),length(dFdy(vW))); vec2 m=vU*vF.xy; float n=max(6.,floor(vF.x/2.6)), w=vF.x/n; vec2 k=code(m,vec2(w,w*1.2),vec2(length(vec2(dFdx(m.x),dFdy(m.x))),length(vec2(dFdx(m.y),dFdy(m.y)))),vF.z);
  vec3 c=vec3(.03,1.,.30)*(k.x*2.6+.035)+vec3(.60,1.,.72)*k.y*3.2;
  vec2 e=min(m,vF.xy-m); float b=min(e.x,e.y), fr=max(.35,px*.9); c+=vec3(.05,1.,.35)*1.1*smoothstep(fr,fr*.4,b);
  gl_FragColor=vec4(fog(c*uMtx,vW,cameraPosition),1.); }`,
});
