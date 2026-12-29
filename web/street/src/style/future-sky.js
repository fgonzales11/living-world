// The sky of the futuristic streets (street.html?basemap=futuristic): as if the town stood close under the arm of a galaxy. Broad ribbons of rose and gold
// light arch over it from horizon to horizon, and between them lie dark, streaked fields full of golden and white stars. All of it is invented.
//
// The ribbons are worked out once and kept as a picture, since every point takes some eighty look-ups of noise; what is drawn afresh in each frame is only
// the stars, which have to be sharp, and the glow along the horizon. The picture is laid round the ribbons' own axis, so that turning it slowly makes the
// light stream along the ribbons while they stay where they are.
import * as T from 'three';
import { setClouds, WIND } from './sky.js';

/** The axis the ribbons run round (y up). They climb from the horizon at about forty degrees. */
export const AXIS = new T.Vector3(0.52, 0.70, -0.49).normalize();
/** Radians a second the light moves along them. */
const STREAM = 0.0011;
/** The light of this sky on the town: what the preset's own night has in blue (app.js). */
export const FUTURE_MOOD = { sunColor: '#ffe2c4', ambientSky: '#bfa3a6', ambientGround: '#5a4c48', skyTop: '#3a2430', skyHorizon: '#c07f62', fog: '#4a303a', cloudColor: '#d9a1a4' };
/** What a finish would add for an ordinary night, in place of FINISH_LIGHT.night (play.js), and the grade of the last pass (post-pipeline.js). */
export const FUTURE_LIGHT = { fill: 0.72, env: 0.8, bounce: '#5f5046', sun: 0.8 };
export const FUTURE_GRADE = { exposure: 1.2, bloom: 0.62, threshold: 0.72, saturation: 1.06, contrast: 1.06, tint: [1.03, 1.0, 0.99], vignette: 0.26, air: 0 };
/** Always night, and the streets wet, so that the sky lies in them too. Rain and snow that were asked for stay. */
export const futureHour = hour => (hour >= 19.8 || hour < 4.5 ? hour : 22);

const NOISE = /* glsl */`
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }`;
const FRAME = (() => { const x = new T.Vector3(0, 1, 0).cross(AXIS).normalize(), y = AXIS.clone().cross(x); return new T.Matrix3().set(x.x, x.y, x.z, y.x, y.y, y.z, AXIS.x, AXIS.y, AXIS.z); })();   // world -> the ribbons' frame, z along the axis

const PAINT = /* glsl */`
precision highp float; varying vec2 vUv;${NOISE}
float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float v=0.,a=.5; for(int i=0;i<5;i++){ v+=a*n3(p); p=p*2.03+vec3(7.1,3.7,5.3); a*=.5; } return v; }
// one ribbon: x is how far across it one is, from -1 at its rose edge to 1 at its bright one. Folds run along it like cloth
vec3 ribbon(float x, vec3 q, float fold, float gold){
  float body=smoothstep(-1.35,-.05,x)*(1.-smoothstep(.62,1.22,x)); if(body<=0.) return vec3(0.);
  float w=x+.55*(fbm(vec3(q.xy*1.3,x*1.1+fold))-.5), a=fbm(vec3(q.xy*1.5,w*3.4+fold*3.)), b=fbm(vec3(q.xy*3.1,w*11.+fold));
  float cloth=.42+.95*smoothstep(.28,.72,a)*(.6+.8*b);
  vec3 rose=vec3(.93,.34,.50), peach=vec3(1.,.60,.42), cream=vec3(1.,.86,.66);
  vec3 c=mix(rose,peach,smoothstep(-.25,.5,w+.3*(gold-.5))); c=mix(c,cream,smoothstep(.35,.95,w+.25*(b-.5)));
  // threads of light in the cloth: the brightest along the outer edge, two fainter ones within, each coming and going along the way
  float t0=exp(-pow((w-.66)/.19,2.))*(.30+1.25*smoothstep(.30,.68,fbm(vec3(q.xy*1.2,fold+2.)))), t1=exp(-pow((w-.20)/.085,2.))*smoothstep(.42,.70,fbm(vec3(q.xy*1.7,fold+6.))), t2=exp(-pow((w+.28)/.06,2.))*smoothstep(.45,.70,fbm(vec3(q.xy*1.9,fold+8.)));
  return c*cloth*body*.60+cream*(t0*(.55+.7*b)*.78+t1*.42)*body+mix(rose,cream,.45)*t2*.38*body;
}
void main(){
  float a=vUv.x*6.2831853, z=vUv.y*2.-1., r=sqrt(max(0.,1.-z*z)); vec3 q=vec3(cos(a)*r,sin(a)*r,z);
  float lat=asin(clamp(z,-1.,1.)), sway=(fbm(q*vec3(1.1,1.1,.6)+4.)-.5)*.34, s=lat+sway;
  // the fields between: dark mauve and umber, drawn out into streaks along the ribbons, with lighter wisps
  float wide=fbm(vec3(q.xy*1.7,s*5.)+11.), streak=fbm(vec3(q.xy*2.3,s*21.)+23.), fine=fbm(vec3(q.xy*4.2,s*64.)+31.);
  vec3 c=mix(vec3(.020,.012,.022),vec3(.115,.062,.072),smoothstep(.30,.72,wide));
  c+=vec3(.20,.125,.115)*pow(smoothstep(.42,.80,streak),1.6)*(.4+fine); c+=vec3(.060,.075,.125)*smoothstep(.52,.80,fbm(vec3(q.xy*2.,s*13.)+47.))*(.5+fine);
  float knot=smoothstep(.56,.76,fbm(vec3(q.xy*3.4,s*9.)+83.));                 // where the stars gather in golden heaps
  c+=vec3(.34,.17,.055)*knot*(.3+.7*streak); float dust=smoothstep(.40,.74,fbm(vec3(q.xy*2.6,s*7.)+61.))*(.35+.65*smoothstep(.35,.62,streak))+knot*.9;
  // the ribbons, by the latitude of their middles and how wide they are
  float glow=0., cover=0.; vec3 light=vec3(0.);
  #define RIBBON(at,wide_,fold,gold) { float x=(s-(at))/(wide_); vec3 k=ribbon(x,q,fold,gold); light+=k; float g=exp(-x*x*.55); glow+=g*.5; cover=max(cover,smoothstep(1.3,.6,abs(x))); }
  RIBBON(.40,.205,1.3,.7) RIBBON(-.13,.090,5.1,.9) RIBBON(-.56,.175,9.7,.4) RIBBON(1.0,.12,14.2,.5) RIBBON(-1.04,.11,19.4,.8)
  c=c*(1.-.75*cover)+light+vec3(.30,.135,.125)*glow*.30;
  gl_FragColor=vec4(c,dust*(1.-.6*cover)+.06);
}`;

const SKY = /* glsl */`
precision highp float; varying vec3 vDirection; uniform sampler2D picture; uniform mat3 frame; uniform float time, veil, stars;${NOISE}
// stars in a shell of cells: at most one in a cell, its size in cells
vec3 field(vec3 q, float n, float share, float size, float seed){
  vec3 p=q*n, i=floor(p); float h=h31(i+seed); if(h>share) return vec3(0.);
  vec3 at=.5+.5*(vec3(h31(i+seed+3.1),h31(i+seed+7.7),h31(i+seed+13.3))-.5); float d=length(p-i-at), k=h31(i+seed+21.9), tw=.72+.28*sin(time*(1.1+2.3*k)+k*40.);
  vec3 tone=k<.52?vec3(1.,.70,.30):k<.86?vec3(1.,.93,.84):vec3(.62,.78,1.);
  return tone*(smoothstep(size,size*.25,d)+.10*smoothstep(size*3.4,0.,d))*tw*(.35+1.3*fract(k*17.3));
}
void main(){
  vec3 d=normalize(vDirection), up=vec3(d.x,abs(d.y),d.z), b=frame*d;
  float turn=time*${STREAM.toFixed(5)}, c0=cos(turn), s0=sin(turn); vec3 q=vec3(c0*b.x-s0*b.y,s0*b.x+c0*b.y,b.z);
  float u=atan(q.y,q.x)/6.2831853; vec4 p=texture2D(picture,vec2(u<0.?u+1.:u,q.z*.5+.5));
  vec3 c=p.rgb; float dust=min(p.a,1.6);
  if(stars>0.&&d.y>-.02){
    vec3 s=field(q,46.,.04+.16*dust,.105,1.)*2.6+field(q,96.,.06+.50*dust,.16,5.)*1.9+field(q,190.,.06+.60*dust,.24,9.)*1.15;
    c+=s*stars*(.35+.65*smoothstep(1.1,.2,dot(p.rgb,vec3(.33))))*smoothstep(.0,.10,d.y);
  }
  float h=max(d.y,0.);                                                        // low down everything drowns in a golden haze, brightest under where a ribbon comes down
  float low=exp(-h*8.5); c=mix(c,c*.55+vec3(.62,.315,.185)*(.55+.55*dot(p.rgb,vec3(.33))),low*.80);
  c=mix(c,vec3(.105,.070,.075),1.-smoothstep(-.12,-.015,d.y));
  c=mix(c,vec3(dot(c,vec3(.3,.5,.2)))*vec3(.46,.40,.44)+vec3(.045,.034,.042),veil);
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
const DOME = /* glsl */`
varying vec3 vDirection;
void main(){ vDirection=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  #ifdef USE_REVERSED_DEPTH_BUFFER
  gl_Position.z=0.;                                                            // always behind everything
  #else
  gl_Position.z=gl_Position.w;
  #endif
}`;

/** The same calls as createSkyDome (sky.js). weather: 'rain' and 'snow' draw a veil over it; lite: a smaller picture, for a device with little memory. */
export function createFutureSky(renderer, sunDirection, { weather = 'clear', lite = false } = {}) {
  setClouds('night', sunDirection);
  const wide = lite ? 1024 : 2048, picture = new T.WebGLRenderTarget(wide, wide / 2, { type: T.HalfFloatType, depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter, wrapS: T.RepeatWrapping, generateMipmaps: false });
  const paint = new T.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: PAINT, depthTest: false, depthWrite: false, toneMapped: false });
  const material = new T.ShaderMaterial({ vertexShader: DOME, fragmentShader: SKY, side: T.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { picture: { value: picture.texture }, frame: { value: FRAME }, time: WIND.time, stars: { value: 1 }, veil: { value: weather === 'snow' ? 0.5 : weather === 'rain' ? 0.42 : weather === 'cloudy' ? 0.3 : 0 } } });
  const mesh = new T.Mesh(new T.SphereGeometry(1, 32, 16), material); mesh.scale.setScalar(2000); mesh.frustumCulled = false; mesh.renderOrder = -1000; mesh.name = 'Sky dome'; mesh.userData.cameraOcclusion = 'keep';
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), paint), flat = new T.Scene(), eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), around = new T.Scene(), inner = new T.Mesh(mesh.geometry, material); quad.frustumCulled = false; flat.add(quad); inner.scale.setScalar(50); around.add(inner);
  let light = null;
  const bake = () => {
    const into = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(picture); renderer.render(flat, eye); renderer.setRenderTarget(into); renderer.shadowMap.autoUpdate = shadows;
    material.uniforms.stars.value = 0; const pmrem = new T.PMREMGenerator(renderer), made = pmrem.fromScene(around, 0, 0.1, 100); pmrem.dispose(); material.uniforms.stars.value = 1; return made;   // (single stars would turn to blots in the light of the sky)
  };
  light = bake();
  return {
    mesh, intensity: 0.42,
    get environment() { return light.texture; },
    rebake() { light.dispose(); light = bake(); return light.texture; },
    update(camera) { mesh.position.copy(camera.position); },
    dispose() { light.dispose(); picture.dispose(); paint.dispose(); material.dispose(); mesh.geometry.dispose(); quad.geometry.dispose(); },
  };
}
