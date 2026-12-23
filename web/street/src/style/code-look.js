// The 'code' style (street.html?basemap=matrix): the finished night picture is written over in running characters, wherever it is. It is one full-screen
// pass between the scene and the glow, so nothing in the town has to know of it: the depth buffer says where each pixel stands in the world, and the
// characters are laid on walls, ground and sky from that. Lamps, windows and signs keep their own colour. Near the character the place itself shows
// through; further off there is only the writing. The characters are strokes put together by a hash: they belong to no script.
import * as T from 'three';

/** Opaque things that must not be written over (the rider, the motorcycle) carry this in alpha; leaves carry 0.2 (life.js). */
export const KEEP = 0.6;
export const ROAD = 0.9;                                                 // the carriageway: black, and written on only thinly
export function markAlpha(material, value) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = function (s, r) { before.call(this, s, r); s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n  gl_FragColor.a = ${value.toFixed(2)};`); };
  material.customProgramCacheKey = () => key + '|alpha' + value;
  return material;
}
export const keepClear = material => markAlpha(material, KEEP);
/** The roads of this style are black asphalt; their markings stay, a little dimmed. */
export const CODE_GROUND = { asphalt: '#060707', line: '#b9c4bd', lineYellow: '#a8b0aa' };

/** The grade of the last pass in this style (see WEATHER_LOOK in post-pipeline.js). */
export const CODE_GRADE = { exposure: 1.22, bloom: 0.85, threshold: 0.6, ao: 0.6, saturation: 1.05, contrast: 1.05, tint: [0.97, 1.0, 0.95], vignette: 0.34, air: 0 };

/** Which way the street nearest to a place runs, as [cos, sin] (of the two ways, always the same one). The writing on the ground runs along it. */
export function streetAt(roads, x, z, fallback = [1, 0]) {
  let best = 60 ** 2, out = fallback;
  for (const r of roads) { if (r.kind === 'rail') continue; const p = r.points || []; for (let i = 1; i < p.length; i++) { const ax = p[i - 1][0], az = p[i - 1][1], dx = p[i][0] - ax, dz = p[i][1] - az, l2 = dx * dx + dz * dz; if (l2 < 1) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = (x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2; if (d < best) { best = d; const l = Math.sqrt(l2) * (dx < 0 || (dx === 0 && dz < 0) ? -1 : 1); out = [dx / l, dz / l]; } } }
  return out;
}
/** The direction most of the town's streets run in, as [cos, sin]; walls are written on in its frame. Streets at right angles count as one direction. */
export function streetGrain(roads = []) {
  let c = 0, s = 0;
  for (const r of roads) { if (r.kind === 'rail') continue; const p = r.points || []; for (let i = 1; i < p.length; i++) { const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], a = 4 * Math.atan2(dz, dx), l = Math.hypot(dx, dz); c += Math.cos(a) * l; s += Math.sin(a) * l; } }
  const a = c || s ? Math.atan2(s, c) / 4 : 0; return [Math.cos(a), Math.sin(a)];
}

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tColor, tDepth;
uniform mat4 invProj, camWorld;
uniform vec2 texel, grain, lane, laneWas;
uniform float turned;
uniform vec3 hero, moved;
uniform float time, pixel;
varying vec2 vUv;
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 viewAt(vec2 uv){ vec4 v=invProj*vec4(uv*2.-1.,clipDepth(texture2D(tDepth,uv).x),1.); return v.xyz/v.w; }
float bar(vec2 p, vec2 a, vec2 b){ vec2 d=b-a, q=p-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
// one character in a cell: a few of nine strokes. soft: the size of a pixel in the cell
float mark(vec2 f, float seed, float soft){
  vec2 p=(f-.5)*vec2(2.9,2.6); float b=floor(seed*511.)+1., d=9.;
  #define STROKE(ax,ay,bx,by) if(mod(b,2.)>.5) d=min(d,bar(p,vec2(ax,ay),vec2(bx,by))); b=floor(b*.5);
  STROKE(-.7,-1.,-.7,.1) STROKE(.7,-.2,.7,1.) STROKE(-.7,1.,.7,1.) STROKE(-.7,.1,.5,.1) STROKE(0.,-1.,0.,.6)
  STROKE(.1,-1.,.7,-.6) STROKE(-.7,.9,-.1,.4) STROKE(-.4,-.5,.6,-.5) STROKE(.6,-1.,.6,-.9)
  return smoothstep(.15+soft*1.6,.15-soft*.4,d);
}
// writing that runs down p.y in columns of p.x. Returns the light of the trail and, in y, of its head
vec2 stream(vec2 p, float cell, float footprint, float share, float haste){
  vec2 g=p/vec2(cell,cell*1.25); float col=floor(g.x), hc=h11(col*1.37+cell*91.), row=floor(g.y);
  float span=mix(7.,21.,h11(col*2.11+5.))/cell*.2+10., v=(row/span)+hc*17.+time*haste*mix(.35,1.,h11(col+9.7))/span;
  float turn=floor(v), t=fract(v), on=step(h21(vec2(col,turn)),share);
  float soft=footprint/cell*1.5, seen=smoothstep(.62,.2,soft);
  float s=h21(vec2(col*.73+3.,row+floor(time*(.4+hc)+h21(vec2(col,row))*7.)*13.));
  float ink=mix(.30,mark(fract(g),s,soft),seen);
  float trail=pow(t,2.6)*(.55+.45*s), head=smoothstep(1.-1.6/span,1.,t);
  return vec2(trail,head)*ink*on;
}
// the same at two sizes, so that it can be read from near and does not turn to grey dust far away
vec2 streams(vec2 p, float cell, float footprint, float share, float haste){
  float l=max(0.,log2(footprint*7./cell)), a=floor(l), k=smoothstep(.25,.75,l-a);
  return mix(stream(p,cell*pow(2.,a),footprint,share,haste),stream(p,cell*pow(2.,a+1.),footprint,share,haste),k);
}
void main(){
  vec4 src=texture2D(tColor,vUv); vec3 c=min(src.rgb,vec3(20.)); float depth=texture2D(tDepth,vUv).x;
  const vec3 G=vec3(.05,1.,.30), W=vec3(.62,1.,.76);
  vec3 v=viewAt(vUv), world=(camWorld*vec4(v,1.)).xyz, eye=camWorld[3].xyz, ray=normalize(world-eye);
  if(isSky(depth)){
    float low=1.-smoothstep(-.05,.55,ray.y); vec2 at=vec2(atan(ray.z,ray.x)*60.,ray.y*60.);
    vec2 s=stream(at,.62,pixel*60.,.34,9.)*smoothstep(1.,.45,ray.y);
    gl_FragColor=vec4(G*(.004+.020*low)+G*s.x*.13+W*s.y*.16,1.); return;
  }
  float dist=length(v), peak=max(c.r,max(c.g,c.b)), luma=dot(c,vec3(.2126,.7152,.0722));
  float keep=step(.4,src.a)*step(src.a,.8), leaf=step(src.a,.4), road=step(.84,src.a)*step(src.a,.96);
  float lamp=smoothstep(.22,.95,peak);                                       // what gives light keeps its colour
  vec3 base=mix(vec3(luma)*vec3(.42,.86,.56),c,mix(.30,1.,lamp));
  if(keep>.5){ gl_FragColor=vec4(mix(vec3(luma),c,.92),1.); return; }
  vec3 r=viewAt(vUv+vec2(texel.x,0.))-v, l=v-viewAt(vUv-vec2(texel.x,0.)), u=viewAt(vUv+vec2(0.,texel.y))-v, d=v-viewAt(vUv-vec2(0.,texel.y));
  vec3 n=normalize(mat3(camWorld)*cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(d.z)?u:d));
  float apart=length(world.xz-hero.xz); world-=moved;                       // from square to square the writing stays where it is
  vec2 q=vec2(dot(world.xz,grain),dot(world.xz,vec2(-grain.y,grain.x))), nq=vec2(dot(n.xz,grain),dot(n.xz,vec2(-grain.y,grain.x)));
  float away=smoothstep(5.,30.,apart), facing=max(.12,abs(dot(n,ray))), foot=dist*pixel;
  base*=mix(.92,.40,away*(1.-.75*lamp)); base*=1.-.35*road*(1.-lamp);
  vec3 code=vec3(0.);
  float flat_=smoothstep(.62,.80,n.y);
  if(leaf>.5){
    float s=h21(floor(world.xy*5.)+floor(world.z*5.)*7.+floor(time*2.)); code=G*(.05*smoothstep(.55,1.,s)+.9*step(.985,s))*mix(.35,1.,away);
  } else {
    if(flat_<1.){                                                              // walls: down the front, and brighter where a ledge or a corner turns
      vec2 at=vec2(abs(nq.x)>abs(nq.y)?q.y:q.x,world.y); vec2 s=streams(at,.17,foot/mix(1.,facing,.4),.62,15.);
      float fold=abs(1./(v+r).z+1./(v-l).z-2./v.z)+abs(1./(v+u).z+1./(v-d).z-2./v.z);
      float edge=smoothstep(.5,2.2,fold*dist/pixel)*smoothstep(120.,12.,dist);
      vec2 patch_=floor(at/vec2(2.6,3.4)); float busy=.45+.95*h21(patch_+floor(time*.13+h21(patch_)*9.));
      code+=(G*s.x*busy*1.15+W*s.y*1.25+G*edge*.085*busy)*mix(.24,1.,away)*(1.-flat_);
    }
    if(flat_>0.){                                                             // ground: long runs along the streets, with a bright bead at the head of each
      vec2 s=vec2(0.);
      for(int i=0;i<2;i++){ vec2 e=i==0?lane:laneWas; float k=i==0?turned:1.-turned; if(k<.002) continue;
        vec2 at=vec2(dot(world.xz,vec2(-e.y,e.x)),dot(world.xz,e)); s+=streams(at*vec2(1.,.5),.15,foot/mix(1.,facing,.55),.5,11.)*k*(.35+.65*smoothstep(.25,.8,h21(floor(at.xx/2.3)+3.))); }
      code+=(G*s.x*1.05+W*s.y*1.35)*mix(.16,1.,smoothstep(3.,20.,apart))*flat_*(1.-.72*road);
    }
  }
  code*=(1.-.8*lamp)*smoothstep(.8,3.2,dist);                                // nothing is written right in front of the eye
  vec3 o=base+code; float fog=1.-exp(-max(0.,dist-30.)*.0042);
  o=mix(o,G*.018+o*.12,fog*(1.-.5*lamp));
  gl_FragColor=vec4(o,1.);
}`;

export function createCodePass(vertexShader, depth) {
  const material = new T.ShaderMaterial({ vertexShader, fragmentShader: depth + FRAG, depthTest: false, depthWrite: false, toneMapped: false, uniforms: {
    tColor: { value: null }, tDepth: { value: null }, invProj: { value: new T.Matrix4() }, camWorld: { value: new T.Matrix4() }, texel: { value: new T.Vector2() }, grain: { value: new T.Vector2(1, 0) }, lane: { value: new T.Vector2(1, 0) }, laneWas: { value: new T.Vector2(1, 0) }, turned: { value: 1 }, hero: { value: new T.Vector3() }, moved: { value: new T.Vector3() }, time: { value: 0 }, pixel: { value: 0.001 } } });
  const u = material.uniforms;
  return { material,
    shift(by) { u.moved.value.add(by); },
    place(hero, time, grain, lane) {
      const passed = Math.max(0, Math.min(0.1, time - u.time.value)); u.hero.value.copy(hero); u.time.value = time; if (grain) u.grain.value.fromArray(grain);
      u.turned.value = Math.min(1, u.turned.value + passed / 0.9);           // round a corner, the writing on the ground fades over to the new street
      if (lane && u.turned.value === 1 && Math.abs(lane[0] * u.lane.value.y - lane[1] * u.lane.value.x) > 0.2) { u.laneWas.value.copy(u.lane.value); u.lane.value.fromArray(lane); u.turned.value = 0; }
    },
    prepare(target, camera) { u.tColor.value = target.texture; u.tDepth.value = target.depthTexture; u.invProj.value.copy(camera.projectionMatrixInverse); u.camWorld.value.copy(camera.matrixWorld);
      u.texel.value.set(1 / target.width, 1 / target.height); u.pixel.value = 2 / camera.projectionMatrix.elements[5] / target.height; } };
}
