// The moving pictures of the futuristic screens, on the map (web/src/engine/futuristic.ts) and in the street (future-city.js): drawn, not loaded. A mountain
// lake, an aurora, drifting ribbons and a reef of bubbles; show(k, p, seed, seconds) with p.x and p.y from 0 to about 1. Whoever uses it brings h21 and noise.
export const SCREEN_PICTURES = /* glsl */`
vec3 lake(vec2 p,float s,float t){
  float shore=.30; bool under=p.y<shore; vec2 q=p; if(under){ q.y=2.*shore-p.y; q.x+=(noise(vec2(p.x*.4,p.y*2.6-t*.03))-.5)*.05; }
  vec3 c=mix(vec3(.62,.34,.95),vec3(.05,.20,.85),smoothstep(shore,1.25,q.y)); c=mix(c,vec3(1.,.52,.62),exp(-pow((q.y-shore-.10)*5.,2.))*.75);
  c+=vec3(1.,.86,.70)*smoothstep(.10,.085,length(q-vec2(.35+.3*fract(s),shore+.62)))*.8; c+=vec3(.9)*smoothstep(.50,.8,noise(vec2(q.x*.22+t*.004+s,q.y*.7)))*.16;
  float a=shore+.10+.55*noise(vec2(q.x*.17+s*.31,.13)), b=shore+.02+.34*noise(vec2(q.x*.23+s*.77,.61)); float snow=smoothstep(.25,.42,q.y-shore+.1*noise(q*.8));
  c=mix(c,mix(vec3(.16,.20,.55),vec3(.80,.86,1.),snow),smoothstep(.006,-.006,q.y-a)); c=mix(c,vec3(.05,.12,.34),smoothstep(.006,-.006,q.y-b));
  return under?c*vec3(.42,.62,.95):c; }
vec3 aurora(vec2 p,float s,float t){
  vec3 c=mix(vec3(.01,.03,.12),vec3(.03,.01,.10),p.y); for(int i=0;i<3;i++){ float f=float(i), x=p.x*.16+f*.37+s, y=.25+.2*f+.5*(noise(vec2(x+t*.004,f*.3+t*.002))-.3); float d=p.y-y; c+=mix(vec3(.05,1.,.72),vec3(.55,.22,1.),clamp(d*2.4+f*.2,0.,1.))*smoothstep(-.02,.03,d)*exp(-max(d,0.)*3.6)*(.35+.65*noise(vec2(p.x*1.3+f,t*.01)))*.9; } return c; }
vec3 ribbons(vec2 p,float s,float t){
  vec3 c=vec3(.02,.03,.16); for(int i=0;i<5;i++){ float f=float(i), y=.12+.19*f+.17*sin(p.x*(1.6+f*.35)+t*(.22+.05*f)+s+f*1.9); float d=abs(p.y-y); c+=mix(vec3(.10,.55,1.),vec3(.95,.22,.80),fract(f*.37+s*.1+p.x*.12))*(exp(-d*d*260.)*.9+exp(-d*9.)*.18); } return c; }
vec3 reef(vec2 p,float s,float t){
  vec3 c=mix(vec3(.01,.10,.34),vec3(.03,.50,.78),p.y*.8); for(int i=0;i<3;i++){ float f=float(i)+1.; vec2 q=p*(1.6+f*1.1)+vec2(s+f*3.1,-t*(.05+.03*f)); vec2 k=floor(q); vec2 o=vec2(h21(k+s),h21(k+7.+s)); float R=.10+.22*h21(k+3.), d=length(fract(q)-.5-(o-.5)*.4); c+=mix(vec3(.2,.9,1.),vec3(1.,.45,.75),h21(k+11.))*(smoothstep(R,R-.02,d)*.22+smoothstep(.035,0.,abs(d-R))*.55)/f; } return c; }
vec3 show(int k,vec2 p,float s,float t){ return k==0||k==3?lake(p,s,t):k==1?aurora(p,s,t):k==2?ribbons(p,s,t):reef(p,s,t); }
`;
