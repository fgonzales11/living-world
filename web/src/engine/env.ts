import * as THREE from 'three';

/** Uniforms shared by reference across every material in the city. */
const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
const f = (v = 0) => ({ value: v });
export const U = {
  uSunDir: v3(0.4, 0.7, 0.3), uSunCol: v3(2.6, 2.4, 2.1), uSkyCol: v3(0.5, 0.6, 0.75), uGndCol: v3(0.3, 0.28, 0.25),
  uHorizon: v3(0.8, 0.85, 0.9), uZenith: v3(0.3, 0.5, 0.8), uFogCol: v3(0.8, 0.85, 0.9), uFogDen: f(0.00002), uHaze: f(0), uFocusDist: f(5000),
  uYear: f(9999), uNight: f(0), uLamps: f(0), uTime: f(0), uHour: f(12), uWet: f(0), uSnow: f(0), uLeaf: f(1), uAutumn: f(0), uSpring: f(0), uGrass: f(1),
  uShadowMap: { value: null as THREE.Texture | null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: f(1), uShadowTexel: f(1 / 4096), uShadowWorld: f(1),
  uNoise: { value: null as THREE.Texture | null }, uHeight: { value: null as THREE.Texture | null }, uHeightBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uCloudOff: { value: new THREE.Vector2() }, uCloud: f(0.2), uWind: { value: new THREE.Vector2(1, 0) }, uTide: f(0), uWave: f(0.4), uNoSea: f(0), uEdgeMist: f(1),
  uRefl: f(0), uReflOn: f(0), uReflTex: { value: null as THREE.Texture | null }, uRes: { value: new THREE.Vector2(1, 1) }, uTraffic: f(0.5), uTrafficOn: f(1), uXray: f(0), uPx: f(0.001), uMoonDir: v3(-0.4, 0.5, 0.2), uMoon: f(0), uFlash: f(0), uPlain: f(0), uNeon: f(0), uFut: f(0), uMtx: f(0), uHolo: f(0),
  /** aerial photographs under the map (stream/imagery.ts): four pictures, coarse to fine, each with the box it covers as x, z, 1/width, 1/depth.
   *  uImgSoft: how coarse the third is, in units of the two metres a pixel the looks were set for */
  uImg0: { value: null as THREE.Texture | null }, uImg1: { value: null as THREE.Texture | null }, uImg2: { value: null as THREE.Texture | null }, uImg3: { value: null as THREE.Texture | null },
  uImgBox0: { value: new THREE.Vector4() }, uImgBox1: { value: new THREE.Vector4() }, uImgBox2: { value: new THREE.Vector4() }, uImgBox3: { value: new THREE.Vector4() }, uImgOn: f(0), uImgSoft: f(1),
};

export const COMMON_FRAG = /* glsl */ `
precision highp float; precision highp sampler2D; precision highp sampler2DShadow;
uniform vec3 uSunDir,uSunCol,uSkyCol,uGndCol,uHorizon,uZenith,uFogCol,uMoonDir;
uniform float uFogDen,uHaze,uFocusDist,uNight,uLamps,uTime,uHour,uWet,uSnow,uLeaf,uAutumn,uSpring,uGrass,uShadowOn,uShadowTexel,uShadowWorld,uCloud,uXray,uPx,uMoon,uFlash,uPlain,uNeon,uFut,uMtx,uHolo,uTraffic,uTrafficOn,uTide,uWave,uRefl,uReflOn,uNoSea,uEdgeMist;
uniform vec2 uCloudOff,uWind; uniform vec4 uHeightBox;
uniform sampler2DShadow uShadowMap; uniform sampler2D uNoise,uHeight; uniform mat4 uShadowMat;
uniform sampler2D uImg0,uImg1,uImg2,uImg3; uniform vec4 uImgBox0,uImgBox1,uImgBox2,uImgBox3; uniform float uImgOn,uImgSoft;
// true where a 4 km far tile must give way to a loaded 1 km tile. Integer maths, because floating-point powers of two are not exact on every GPU.
bool farMasked(vec2 L,float mask){ vec2 c=floor((vec2(L.x,-L.y)+2000.)/1000.); if(c.x<0.||c.x>3.||c.y<0.||c.y>3.) return false; int b=int(c.y)*4+int(c.x); return ((int(mask+.5)>>b)&1)==1; }
// the mirrored pass for water reflections keeps only what stands above the water
#define REFLCLIP if(uRefl>.5&&vW.y<uTide+.05) discard;
// the cyberpunk basemap: one of five sign colours from a hash
vec3 neonHue(float h){ return h<.34?vec3(.05,.82,1.):h<.62?vec3(1.,.07,.60):h<.80?vec3(.52,.20,1.):h<.93?vec3(.08,1.,.72):vec3(1.,.52,.07); }
// the futuristic basemap: its cool accents, from cyan through blue to violet, against the amber of windows and streets
vec3 futHue(float h){ return h<.40?vec3(.10,.46,1.):h<.70?vec3(.12,.78,1.):vec3(.46,.24,1.); }
// which roofs have a garden, by a building's own random shade (0..255), its height and style; gardens() in futuristic.ts asks the same
bool futGarden(float r255,float H,int st){ return H>13.5&&st!=0&&st!=6&&st!=8&&mod(r255*37.,100.)<(H>40.?56.:34.); }
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float noise(vec2 p){return texture(uNoise,p).r;}
float shadowAt(vec3 wp, vec3 N){
  if(uShadowOn<.5) return 1.;
  float ndl=clamp(dot(N,uSunDir),0.,1.);
  vec3 p=wp+N*uShadowWorld*(1.4-ndl)*1.6;
  vec4 c=uShadowMat*vec4(p,1.); vec3 s=c.xyz/c.w*.5+.5;
  if(s.z>1.||s.x<0.||s.x>1.||s.y<0.||s.y>1.) return 1.;
  float e=min(min(s.x,1.-s.x),min(s.y,1.-s.y)); float fade=smoothstep(0.,.06,e);
  s.z-=.0006; float a=h21(gl_FragCoord.xy)*6.283; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); float r=0.;
  for(int i=0;i<7;i++){float t=(float(i)+.5)/7.;vec2 o=R*(vec2(cos(float(i)*2.4),sin(float(i)*2.4))*sqrt(t)*2.1);r+=texture(uShadowMap,vec3(s.xy+o*uShadowTexel,s.z));}
  return mix(1.,r/7.,fade);
}
float cloudAt(vec2 xz){
  vec2 p=xz*.000055+uCloudOff; float n=noise(p)*.62+noise(p*2.7+.3)*.26+noise(p*7.1+.7)*.12;
  return smoothstep(.74-uCloud*.5,.98-uCloud*.42,n+.06);
}
float cloudShadow(vec3 wp){ return 1.-.5*cloudAt(wp.xz-uSunDir.xz/max(uSunDir.y,.25)*1400.)*smoothstep(0.,.15,uCloud)*(1.-smoothstep(.8,1.,uCloud)); }
vec3 sky(vec3 d){ float h=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-exp(-h*3.6)); float s=max(dot(d,uSunDir),0.); c+=uSunCol*(pow(s,350.)*1.2+pow(s,9.)*.055)*(1.-uCloud*.85); return c; }
// Aerial photographs over the place: the colour at a point, and in .a how much of it there is (none where no picture reaches).
// The finest picture that covers the point wins, and a coarser one is read only where that one runs out. dx and dy are the
// point's change across a pixel, so the caller sets the blur (and, being given, they let a picture be read inside a branch).
vec4 imgLevel(sampler2D t,vec4 b,vec2 xz,vec2 dx,vec2 dy){ vec2 uv=(xz-b.xy)*b.zw, e=min(uv,1.-uv); float k=smoothstep(0.,.06,min(e.x,e.y)); if(k<=0.) return vec4(0.); vec4 c=textureGrad(t,uv,dx*b.zw,dy*b.zw); return vec4(c.rgb/max(c.a,.004),c.a*k); }
// The close picture, half a metre a pixel or better, is sharp where the others would be a blur: it has a blur of its own (sf, the
// others' is s), and imgF tells the caller how much of the colour came from it.
float imgF=0.;
float imgNear(float px){ return smoothstep(.12,.6,px/uImgSoft); }
vec4 imagery(vec2 xz,vec2 gx,vec2 gy,float s,float sf){
  vec2 dx=gx*s, dy=gy*s; vec4 c=imgLevel(uImg3,uImgBox3,xz,gx*sf,gy*sf); imgF=c.a; vec3 acc=c.rgb*c.a; float w=c.a;
  if(w<.999){ vec4 n=imgLevel(uImg2,uImgBox2,xz,dx,dy); acc+=n.rgb*n.a*(1.-w); w+=n.a*(1.-w); }
  if(w<.999){ vec4 m=imgLevel(uImg1,uImgBox1,xz,dx,dy); acc+=m.rgb*m.a*(1.-w); w+=m.a*(1.-w);
    if(w<.999){ vec4 f=imgLevel(uImg0,uImgBox0,xz,dx,dy); acc+=f.rgb*f.a*(1.-w); w+=f.a*(1.-w); } }
  return vec4(acc/max(w,.004),w*uImgOn*(1.-uNeon)*(1.-uFut)*(1.-uMtx)*(1.-uHolo)*(1.-uPlain));
}
// A photograph is already lit. As a surface colour it is brought up to the brightness of the map's own colours, though less where it is
// bright already, so a white roof keeps its detail; and what lay in shadow, dark and blue under the sky, is made grey and lifted, since the map casts its own.
vec3 imgAlb(vec3 c){ float l=max(c.r,max(c.g,c.b)), bx=(c.b-max(c.r,c.g))/max(l,.02); c=mix(c,vec3(dot(c,vec3(.3,.5,.2))),smoothstep(.02,.2,bx)*smoothstep(.5,.2,l)*.9); return c*(mix(1.5,1.12,smoothstep(.3,.75,l))+1.2*smoothstep(.09,0.,l)); }
vec3 lit(vec3 alb, vec3 N, vec3 wp, float ao){
  float ndl=max(dot(N,uSunDir),0.); float sh=ndl>0.?shadowAt(wp,N)*cloudShadow(wp):0.;
  vec3 amb=mix(uGndCol,uSkyCol,N.y*.5+.5);
  vec3 moon=vec3(.10,.14,.24)*uMoon*max(dot(N,uMoonDir),0.);
  return alb*(uSunCol*ndl*sh+(amb+moon)*ao+uFlash*vec3(1.6,1.7,2.1));
}
// edge: how much of the mist at the map's edge falls on it. All of it on what stands on the ground; what flies is seen above it.
// uEdgeMist: 1 as built. A page that holds the map in a frame sets it to 0 (lb.U.uEdgeMist.value) where the mist, which reaches three to six
// kilometres in from the edge, would hide what that page shows there: the ground is then drawn as it is up to the edge of the place.
vec3 fogE(vec3 c, vec3 wp, vec3 cam, float edge){
  float d=distance(wp,cam), k=1./(1.+uFocusDist/7000.); float x=max(0.,d-uFocusDist*.8);
  float f=1.-exp(-x*uFogDen*(.25+.75*k)); f=max(f,uHaze*(1.-exp(-d/uFocusDist*1.1))*(.35+.65*k)); f*=mix(1.,exp(-max(wp.y,0.)*.0016),.6);
  edge*=uEdgeMist; vec4 b=uHeightBox; float e=min(wp.x-b.x-700.,min(wp.z-b.y-1200.,b.y+b.w-1700.-wp.z)); float east=b.x+b.z-wp.x; if(uNoSea>.5) e=min(e,east-700.); /* a place with no sea ends in mist to the east as well */ e-=(noise(wp.xz*.00017)-.5)*2600.; f=max(f,edge*(1.-smoothstep(-200.,3000.,e))); if(uNoSea<.5) f=max(f,edge*(1.-smoothstep(-30000.,3000.,east)));
  return mix(c,uFogCol,clamp(f,0.,1.));
}
vec3 fog(vec3 c, vec3 wp, vec3 cam){ return fogE(c,wp,cam,1.); }
vec3 terrainN(vec2 xz,float k){
  vec2 uv=(xz-uHeightBox.xy)/uHeightBox.zw, e=1./vec2(textureSize(uHeight,0));
  float l=texture(uHeight,uv-vec2(e.x,0.)).r,r=texture(uHeight,uv+vec2(e.x,0.)).r,d=texture(uHeight,uv-vec2(0.,e.y)).r,t=texture(uHeight,uv+vec2(0.,e.y)).r;
  return normalize(vec3((l-r)*k,62.5,(d-t)*k));
}
`;
export const COMMON_VERT = /* glsl */ `precision highp float; uniform float uTime,uTide;`;

/** Tileable value-noise texture: cheap clouds, water and surface variation. */
export function makeNoise(n = 256): THREE.DataTexture {
  const d = new Uint8Array(n * n), oct = [8, 16, 32, 64], acc = new Float32Array(n * n);
  let seed = 1337; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  oct.forEach((k, o) => {
    const g = Float32Array.from({ length: k * k }, rnd), amp = 0.5 ** o;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * k, fy = (y / n) * k, ix = Math.floor(fx), iy = Math.floor(fy);
      let u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const G = (a: number, b: number) => g[((b % k) * k) + (a % k)];
      acc[y * n + x] += amp * ((G(ix, iy) * (1 - u) + G(ix + 1, iy) * u) * (1 - v) + (G(ix, iy + 1) * (1 - u) + G(ix + 1, iy + 1) * u) * v);
    }
  });
  let lo = Infinity, hi = -Infinity; for (const a of acc) { lo = Math.min(lo, a); hi = Math.max(hi, a); }
  for (let i = 0; i < acc.length; i++) d[i] = ((acc[i] - lo) / (hi - lo)) * 255;
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
