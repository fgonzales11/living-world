import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';
import { T, TRAFFIC_GLSL } from './traffic.ts';

// index order must match MAT in tools/bake/bake.py  [day colour]
const PAL: [string, string][] = [
  ['land', '#cdc5b3'], ['park', '#a3b57c'], ['wood', '#869b68'], ['grass', '#adbb85'], ['pitch', '#93b070'], ['cemetery', '#a9b68c'], ['golf', '#a6ba7d'], ['beach', '#e6d8b4'], ['wetland', '#a5ad84'], ['rock', '#b3ada2'],
  ['residential', '#c9c4ae'], ['commercial', '#d4cabb'], ['industrial', '#c9c3b8'], ['campus', '#d2cfb4'], ['railyard', '#b8b0a3'], ['construction', '#cdb997'], ['parking', '#b9b4aa'], ['plaza', '#d9cbb3'], ['aerodrome', '#b9bd96'], ['apron', '#bdb9b0'],
  ['pier', '#b39f84'], ['seawall', '#a1988a'], ['track', '#b56a50'], ['playground', '#cdb58b'], ['scrub', '#9ba878'], ['reserve', '#9fb07c'], ['pool', '#6fb7c4'], ['sidewalk', '#c3bbac'], ['footpath', '#d6cbb4'], ['service', '#a19b90'],
  ['street', '#86837f'], ['avenue', '#7a7774'], ['highway', '#6f6d6b'], ['runway', '#6e6f72'], ['taxiway', '#8a8987'], ['rail', '#8d8274'], ['breakwater', '#9c948a'], ['water', '#4f7f8e'], ['deckside', '#b2aca2'], ['busway', '#a0685a'], ['concourse', '#c8c0b0'],
  ['steel', '#a9adad'], ['vermilion', '#e2683c'], ['amber', '#e0b13a'],   // the towers and cables of the great bridges
  ['skyblue', '#8eb4d2'], ['palegreen', '#7f9f86'], ['offwhite', '#e6e3dc'], ['granite', '#c8bda5'], ['darksteel', '#54585c'],   // and the other paints they come in (stream/cables.ts)
];
const col = PAL.map(([, c]) => { const k = new THREE.Color(c); return new THREE.Vector3(k.r, k.g, k.b); });
export const MATS = Object.fromEntries(PAL.map(([n], i) => [n, i]));

const VERT = COMMON_VERT + /* glsl */ `
attribute vec4 pos4; attribute vec4 attr; varying vec3 vW; varying float vAlong; varying float vMat; varying float vW8; varying float vInfo; varying float vAcross; varying vec2 vL;
void main(){ vec4 A=floor(attr*255.+.5); vec4 w=modelMatrix*vec4(pos4.xyz,1.); vW=w.xyz; vL=pos4.xz*2047.9375; vMat=A.x; vAcross=A.y/127.5-1.; vW8=A.z*.25; vInfo=A.w; vAlong=pos4.w*8191.75; gl_Position=projectionMatrix*viewMatrix*w; }`
  ;

const FRAG = COMMON_FRAG + TRAFFIC_GLSL + /* glsl */ `
varying vec3 vW; varying float vAlong; varying float vMat; varying float vW8; varying float vInfo; varying float vAcross; varying vec2 vL;
uniform vec3 uPal[${PAL.length}]; uniform float uMode; uniform vec2 uFarO; uniform float uMaskLo;
float band(float x,float c,float w,float aa){return 1.-smoothstep(w,w+aa,abs(x-c));}
void main(){
  int m=int(vMat+.5);
  ${'' /* far tiles give way, cell by cell, to loaded near tiles */}
  REFLCLIP
  if(uMode>1.5&&farMasked(vL,uMaskLo)) discard;
  float px=max(length(dFdx(vW)),length(dFdy(vW)));
  vec3 alb=uPal[m]; vec3 N=terrainN(vW.xz,2.1);
  ${'' /* the photograph is the ground's colour where there is one; the lines, wear and seasons below are drawn over it. Close to, where it would be a blur, it is a wash of colour, unless the close picture reaches there */}
  vec2 gx=dFdx(vW.xz), gy=dFdy(vW.xz), ga=vec2(dFdx(vAlong),dFdy(vAlong));
  if(uImgOn>.01&&m!=37&&m!=21&&m<41){ float nk=imgNear(px); vec4 im=imagery(vW.xz,gx,gy,mix(9.,1.,nk),1.); nk=max(nk,imgF); alb=mix(alb,imgAlb(im.rgb),im.a*(m>=28&&m<=34||m==39?mix(.3,.85,nk):mix(.5,1.,nk))); } float rough=noise(vW.xz*.011)*.6+noise(vW.xz*.0017)*.4; vec3 emit=vec3(0.); float road=0.;
  bool veg=(m>=1&&m<=6)||m==8||m==18||m==24||m==25;
  if(m==21||m==38||m>=41||m==20&&abs(normalize(cross(dFdx(vW),dFdy(vW))).y)<.4){ N=normalize(cross(dFdx(vW),dFdy(vW))); if(m==21) alb*=.82+.18*step(.12,fract(vW.y*.8)); }
  if(veg||m==10||m==13){
    float g=veg?1.:.35; float s=noise(vW.xz*.05);
    vec3 dorm=mix(vec3(.47,.45,.29),vec3(.40,.41,.27),s); alb=mix(alb,dorm,(1.-uGrass)*.5*g);
    if(m==2||m==24||m==25) alb=mix(alb,mix(vec3(.44,.25,.09),vec3(.50,.36,.12),s),uAutumn*uLeaf*.4);
    alb*=.86+.26*rough; if(m==4&&px<2.) alb*=.97+.06*step(.5,fract(dot(vW.xz,vec2(.7,.7))*.1));
  } else if(m==0||m==11||m==12||m==15||m==16) alb*=.93+.13*rough;
  if(m==20){ alb*=.9+.14*step(.5,fract(vW.x*.35+vW.z*.2))*smoothstep(1.5,.2,px); }
  if(m==7) alb*=.95+.1*rough;
  if(m>=28&&m<=34||m==39){
    road=1.; float ax=abs(vAcross), hw=vW8*.5, d=vAcross*hw, aa=px*.9; float n=floor(mod(vInfo,16.)+.5), one=step(15.5,mod(vInfo,32.));
    alb*=.94+.1*noise(vW.xz*.021);
    if(m>=30&&m<=32){
      float vis=smoothstep(1.3,.25,px), dash=step(.6,fract(vAlong/12.)); vec3 wl=vec3(.93,.91,.86), yl=vec3(.86,.66,.2);
      float lw=(hw*2.-(m==32?2.4:m==31?1.6:2.))/max(n,1.);
      if(n>1.5){ for(float k=1.;k<n;k++){ float c=-lw*n*.5+lw*k; bool ctr=one<.5&&abs(k-floor(n*.5))<.1; if(ctr) alb=mix(alb,yl,(band(d,c-.16,.05,aa)+band(d,c+.16,.05,aa))*.8*vis*step(30.5,float(m)+.6)); else alb=mix(alb,wl,band(d,c,.07,aa)*dash*.75*vis); } }
      if(m>=31) alb=mix(alb,wl,band(abs(d),hw-.55,.07,aa)*.5*vis);
    } else if(m==33){ float c=band(d,0.,.45,aa)*step(.45,fract(vAlong/60.)); alb=mix(alb,vec3(.95),max(c,band(abs(d),hw-1.2,.4,aa))*.8*smoothstep(6.,1.,px)); float el=step(.93,fract(vAlong/60.))*step(.96,ax); emit+=vec3(1.,.95,.7)*el*uLamps*6.; }
    else if(m==34){ alb=mix(alb,vec3(.8,.62,.15),band(d,0.,.18,aa)*.8*smoothstep(2.5,.5,px)); float el=step(.9,fract(vAlong/30.))*step(.93,ax); emit+=vec3(.15,.35,1.)*el*uLamps*3.; }
    if(m==39) alb=mix(vec3(.52,.36,.31),vec3(.45),.35);
  }
  if(m==35){ road=.3; float vis=smoothstep(1.4,.3,px); float tie=step(.55,fract(vAlong/1.6)); float ra=band(abs(vAcross*1.5),.72,.06,px*.6); alb=mix(mix(alb,vec3(.50,.46,.40),.5),mix(vec3(.52,.47,.41)*(.75+.35*tie),vec3(.40,.38,.37),ra),vis); }
  ${'' /* winter */}
  float plow=road>.5?mix(.55,.12,smoothstep(28.5,31.5,float(m))):1.; float sn=uSnow*plow*smoothstep(.2,.75,N.y)*(.72+.28*smoothstep(.2,.7,rough)); if(m==26||m==37) sn*=.15;
  alb=mix(alb,vec3(.86,.88,.92),clamp(sn,0.,1.)); alb*=1.-.34*uWet*(1.-sn)*(road>.5||!veg?1.:.45);
  if(uNeon>.01){ float l=dot(alb,vec3(.333)); vec3 d=road>.5?vec3(.010,.012,.026)+l*l*vec3(.10,.13,.22):veg?vec3(.004,.022,.024)+l*vec3(.0,.07,.06):vec3(.014,.015,.032)+l*vec3(.035,.035,.07); alb=mix(alb,d,uNeon); }
  if(uFut>.01){ float l=dot(alb,vec3(.333)); vec3 d=road>.5?vec3(.020,.017,.017)+l*l*vec3(.13,.12,.12):veg?vec3(.006,.014,.009)+l*vec3(.022,.045,.020):vec3(.016,.016,.024)+l*vec3(.055,.050,.055); alb=mix(alb,d,uFut); }
  if(uMtx>.01||uHolo>.01){ float l=dot(alb,vec3(.333)); alb=mix(alb,(road>.5?vec3(.006,.012,.009):veg?vec3(.002,.012,.005):vec3(.006,.014,.010))+l*l*vec3(.05,.09,.06),uMtx); alb=mix(alb,(road>.5?vec3(.004,.011,.017):veg?vec3(.002,.014,.016):vec3(.004,.012,.019))+l*l*vec3(.02,.05,.07),uHolo); }
  vec3 c=lit(alb,N,vW,1.);
  if(uWet>.02&&!veg&&sn<.5){ vec3 V=normalize(cameraPosition-vW); vec3 R=reflect(-V,normalize(N+vec3(noise(vW.xz*.09)-.5,0.,noise(vW.zx*.09+.4)-.5)*.05)); float fr=.03+.6*pow(1.-max(V.y,0.),5.); c+=sky(R)*fr*uWet*(road>.5?1.:.35); }
  ${'' /* street lamps */}
  if(road>.5&&m!=33&&m!=34&&uLamps>.01){
    float sp=m==32?46.:m==31?36.:44.; float a=fract(vAlong/sp)-.5; float sd=m==32?vAcross*.4:vAcross*vW8*.5; float q=exp(-(a*a*sp*sp+sd*sd)/(m==32?260.:120.));
    ${'' /* arterials carry the light; side streets are dim; paths in parks are dark */}
    float far=smoothstep(1.,6.,px), lum=mix(q,.24,far), k=m==28?0.:m==29?.13:m==30?.56:m==31?.98:m==39?.6:1.;
    vec3 lc=m==32?vec3(1.,.70,.40):mix(vec3(1.,.62,.30),vec3(1.,.83,.60),smoothstep(.35,.65,noise(vW.xz*.0006+.37)));
    emit+=lc*lum*k*uLamps*.8*(alb+.12);
  } else if(uLamps>.01&&(m==27||m==16||m==17||m==19||m==20||m==11)) emit+=vec3(1.,.75,.5)*alb*uLamps*(m==19?.22:m==27?.09:.045);
  if(uNeon>.01&&road>.5){
    ${'' /* cyberpunk: streets are lines of light, brightest along the kerbs; the colour says how big the street is */}
    vec3 rc=m==32?vec3(1.,.07,.58):m==31||m==39?vec3(.05,.80,1.):m==30?vec3(.30,.26,1.):m>=33?vec3(.08,1.,.70):vec3(.20,.15,.52);
    float k=m==32?1.:m==31||m==39?.75:m==30?.34:m==29?.15:m==28?.05:.5, ax=abs(vAcross), kerb=smoothstep(.58,.86,ax), far=smoothstep(1.2,7.,px);
    emit=emit*mix(1.,.3,uNeon)+rc*k*mix(.10+.9*kerb,.5,far)*uNeon;
  }
  if(uFut>.01){
    vec3 am=mix(vec3(1.,.40,.09),vec3(1.,.60,.24),smoothstep(.35,.65,noise(vW.xz*.0011+.2))), fe=emit;
    if(road>.5&&m<33||m==39){
      ${'' /* futuristic: streets glow amber, and cars leave trails: white one way, red the other */}
      float k=m==32?.95:m==31||m==39?.80:m==30?.40:m==29?.13:.03, far=smoothstep(1.5,8.,px), ax=abs(vAcross); fe=emit*.55+am*k*mix(.20+.24*ax*ax,.42,far);
      if(uTrafficOn>.5&&m>=30&&m<=32){
        float n=max(2.,floor(mod(vInfo,16.)+.5)), x=(vAcross*.5+.5)*n, ln=floor(x), dir=laneDir(ln,n,vInfo), s=dir*vAlong-uRun[m-30]*.5;
        float run=smoothstep(.46,.70,.24*uBusy[m-30]-.10+noise(vec2(s/480.,ln*.137+floor(vInfo)*.031))), aw=max(.10,px*n/max(vW8,1.)*.7), core=exp(-pow((fract(x)-.5)/aw,2.)*.9);
        fe+=(dir>0.?vec3(1.,.13,.05):vec3(1.,.80,.52))*run*mix(core,.32,smoothstep(.35,.8,aw))*(m==32?1.05:m==31?.85:.36);
      }
    } else if(m==27||m==28||m==17||m==11||m==19||m==16||m==40) fe=am*(m==27?.13:m==17?.11:.045);
    else if(m==20||m==21||m==36) fe=mix(am*.10,vec3(.42,.20,1.)*.30,smoothstep(.42,.62,noise(vW.xz*.0013))*(abs(N.y)<.5?1.:.35));
    else if(m==38) fe=mix(vec3(1.,.62,.26)*.55,vec3(.20,.45,1.)*.20,step(.5,abs(N.y)));
    else if(m>=41) fe=mix(vec3(.16,.40,1.),vec3(.65,.82,1.),smoothstep(20.,140.,vW.y))*.55; ${'' /* the great bridges: blue towers, a deck edged in amber */}
    else if(veg) fe=vec3(.9,.62,.25)*alb*.5+vec3(1.,.66,.28)*.8*smoothstep(max(.03,px*.03),0.,length(fract(vW.xz/34.)-.5))*smoothstep(12.,3.,px)*(m==1||m==17?1.:0.);
    emit=mix(emit,fe,uFut);
  }
  if(uMtx>.01){
    ${'' /* Matrix: black wet ground. Streets carry light in broken runs down their lanes, as if the lamps and windows stood in the wet of them */}
    vec3 g=vec3(.03,1.,.32), me=vec3(0.); float wet=smoothstep(.40,.78,noise(vW.xz*.030)*.6+noise(vW.xz*.11+.3)*.4), far=smoothstep(1.5,9.,px);
    if(road>.5){
      float k=m==32?.62:m==31||m==39?.50:m==30?.22:m==29?.07:m==28?.02:.25, n=max(2.,floor(mod(vInfo,16.)+.5)), x=(vAcross*.5+.5)*n, ln=floor(x), dir=laneDir(ln,n,vInfo), hd=h21(vec2(ln,floor(vInfo)));
      float q=fract((dir*vAlong+hd*400.-(m>=30&&m<=32?uRun[m-30]:uTime*18.)*.5)/190.), run=pow(q,mix(9.,3.5,m>=30&&m<=32?uBusy[m-30]:.4)), lane=mix(smoothstep(.42,.12,abs(fract(x)-.5)),.55,smoothstep(.3,1.2,px*n/max(vW8,1.)));
      me=g*k*(mix(.05+.42*wet,.30,far)+run*lane*1.5)+vec3(.55,1.,.7)*k*smoothstep(.985,1.,q)*lane*smoothstep(4.,1.,px);
    } else if(m>=41||m==38) me=g*.10; else if(m==27||m==17||m==11||m==16||m==19) me=g*(.012+.05*wet)*mix(1.,.6,far); else if(!veg) me=g*.010*wet;
    emit=mix(emit,me,uMtx);
  }
  if(uHolo>.01){
    ${'' /* Holo: dark ground ruled in fine squares, the land's heights as contour lines, and streets as bright edges with light running along them; the big ones have a warm core */}
    vec3 cy=vec3(.06,.72,1.), he=vec3(0.); float w=max(.22,px*.8);
    if(road<.5&&m!=37){
      vec2 a=abs(fract(vW.xz/25.+.5)-.5)*25., b=abs(fract(vW.xz/100.+.5)-.5)*100.; float g1=smoothstep(w,w*.2,min(a.x,a.y))*smoothstep(3.2,.7,px), g2=smoothstep(w*1.3,w*.3,min(b.x,b.y))*smoothstep(13.,3.,px);
      float fy=max(fwidth(vW.y),1e-4), steep=smoothstep(.03,.12,sqrt(max(0.,1.-N.y*N.y))), ct=smoothstep(1.5,.4,abs(fract(vW.y/10.+.5)-.5)*10./fy)*steep*smoothstep(5.,2.,fy);
      he=cy*(g1*.055+g2*.12+ct*.20)*(veg?vec3(.6,1.,.8):vec3(1.)); if(m==38||m>=41) he=cy*(m>=41?.55:.16);
    }
    if(road>.5){
      float k=m==32?1.:m==31||m==39?.80:m==30?.42:m==29?.14:m==28?.07:.45, ax=abs(vAcross), far=smoothstep(1.5,8.,px), aa=clamp(px/max(vW8,1.)*2.,.03,.6), kerb=smoothstep(.90-aa,.96,ax);
      bool dr=m>=30&&m<=32; float dir=dr?laneDir(vAcross>0.?1.:0.,2.,vInfo):vAcross>0.?1.:-1., q=fract((dir*vAlong+floor(vInfo)*37.-(dr?uRun[m-30]*.75:uTime*26.))/260.), run=pow(q,mix(11.,4.5,dr?uBusy[m-30]:.4));
      he=cy*k*mix(kerb*1.3+.05,.50,far)+vec3(.45,.95,1.)*k*run*mix(smoothstep(.32,.0,abs(ax-.42)),.30,far)*1.5;
      if(m==32||m==31) he+=vec3(1.,.36,.10)*(m==32?1.3:.95)*mix(smoothstep(.10+aa,.0,ax),.34,far);
    }
    emit=mix(emit,he,uHolo);
  }
  ${'' /* representative traffic: simulated, as dense and as fast as is usual for the place and the hour (traffic.ts) */}
  if(uTrafficOn>.5&&m>=30&&m<=32&&vInfo<250.){
    int k=m-30; float n=max(1.,floor(mod(vInfo,16.)+.5)), hw=vW8*.5, lw=(hw*2.-(m==32?2.4:m==31?1.6:2.))/n, d=vAcross*hw+lw*n*.5, ln=floor(d/lw);
    if(ln>=0.&&ln<n){
      ${'' /* which way the road runs in the world: the way in which the distance along it grows */}
      vec2 t=vec2(ga.x*gy.y-ga.y*gx.y,ga.y*gx.x-ga.x*gy.x)*sign(gx.x*gy.y-gx.y*gy.x); t/=max(length(t),1e-9);
      float dir=laneDir(ln,n,vInfo), den=dense(k,vW.xz,t*dir), gl=max(uLamps,uWet*.35)*(1.-.8*uHolo)*(1.-.6*uMtx);
      vec2 eye=cameraPosition.xz-vW.xz; float s=dir*vAlong, far=smoothstep(2.2,5.5,px), white=smoothstep(-.22,.22,dot(t*dir,eye)/max(length(eye),1.));
      if(far<1.){
        Car q=carAt(k,s,ln,fromKerb(ln,n,vInfo,dir),dir,vInfo,den);
        if(q.show>0.){
          vec3 D=DIM[q.kind]; float L=D.x*.5, W=D.y*.5, o=q.o, x=(d-(ln+.5)*lw-q.x)*dir; ${'' /* x: to the right as the driver sees it */}
          float vis=smoothstep(2.6,.9,px)*q.show, near=uBodies.w*smoothstep(1.,.86,distance(vW.xz,uBodies.xy)/uBodies.z), e=px*.6;
          ${'' /* its shadow lies away from the sun, as far as it is tall; in the shade it is only the dark under it */}
          float sun=abs(o)<L+6.&&uShadowOn>.5&&vis>.02?shadowAt(vW,vec3(0.,1.,0.)):0.; vec2 sd=-uSunDir.xz/max(uSunDir.y,.4)*D.z*.5*sun; float so=dot(sd,t*dir), sx=dot(sd,vec2(-t.y,t.x)*dir);
          float sh=(1.-smoothstep(L+abs(so)*.6,L+abs(so)*.6+.5+px,abs(o-so)))*(1.-smoothstep(W+abs(sx)*.6,W+abs(sx)*.6+.5+px,abs(x-sx))); c*=1.-sh*mix(.24,.5,sun)*vis;
          float body=(1.-smoothstep(L-.1,L+e,abs(o)))*(1.-smoothstep(W-.1,W+e,abs(x)))*(1.-near);
          if(body>0.){
            vec3 cc=coat(q), dark=vec3(.03,.035,.045); bool box=q.kind==4||q.kind==5;
            if(box){ float cab=L-(q.kind==5?3.4:2.2); if(o<cab) cc=BOX[int((q.h>>5)&3u)]; cc*=1.-.8*smoothstep(.3,.1,abs(o-cab)); }
            else if(q.kind==6) cc=mix(cc,cc*.72,step(abs(x),.55)*step(.5,fract(o/4.)));
            else if(q.kind==3) cc=mix(cc,dark,step(abs(o),.5));
            else { ${'' /* glass before and behind the roof */} float r0=q.kind==2?-9.:q.kind==1?-1.7:-1.15, r1=q.kind==2?1.75:.35; float g=(smoothstep(r1,r1+.15,o)-smoothstep(r1+.75,r1+.9,o))+(smoothstep(r0-.7,r0-.55,o)-smoothstep(r0-.1,r0,o)); cc=mix(cc,dark,clamp(g,0.,1.)*step(abs(x),W-.12)*smoothstep(1.1,.35,px)); }
            c=mix(c,lit(cc,vec3(0.,1.,0.),vW,1.),body*vis);
          }
          if(gl>.01){
            ${'' /* lamps: near, the road lit ahead of it and red behind it; farther off a spark, white from those that come and red from those that go */}
            float hl=exp(-pow(max(0.,o-L)/4.5,2.)-x*x*mix(1.4,.75,clamp((o-L)*.3,0.,1.)))*smoothstep(L-.2,L+.5,o)*smoothstep(0.,3.,q.end), tl=exp(-pow((o+L)/1.1,2.)-x*x*.9), w=max(1.3,px*.75), sp=exp(-(o*o+x*x*.6)/(w*w));
            vec3 by=vec3(1.,.92,.76)*hl*.5+vec3(1.,.06,.03)*tl*.9*(1.-.6*near), off=mix(vec3(1.,.07,.03)*.95,vec3(1.,.93,.80)*1.5,white)*sp*(q.kind==3?.5:1.);
            emit+=mix(by,off,smoothstep(.7,1.9,px))*gl*q.show*(1.-far);
          }
        }
      }
      ${'' /* from far the cars run together: as much light as there are lamps, thicker and thinner as it goes */}
      if(far>0.&&gl>.01){ float r=min(den*CELL[k],1.), flow=.45+1.1*smoothstep(.3,.7,noise(vec2((s-uRun[k]*.5)/480.,dir*.21+floor(vInfo)*.037))); emit+=mix(vec3(1.,.09,.04)*.62,vec3(1.,.92,.78),white)*pow(r,.8)*flow*(m==32?1.75:m==31?.95:.36)*far*gl; }
    }
  }
  c+=emit;
  if(uXray>.01){ float g=max(0.,1.-abs(fract(vW.x/200.)-.5)*200./max(px*1.2,.6))*0.; c=mix(c,c*.32+vec3(.012,.018,.026),uXray); }
  gl_FragColor=vec4(fog(c,vW,cameraPosition),1.);
}`;

export function groundMaterial(mode: 'base' | 'overlay' | 'structure' | 'far' | 'faroverlay') {
  const far = mode.startsWith('far'), ov = mode === 'overlay' || mode === 'faroverlay';
  const m = new THREE.ShaderMaterial({
    uniforms: { ...U, ...T, uPal: { value: col }, uMode: { value: far ? 2 : 0 }, uMaskLo: { value: 0 }, uFarO: { value: new THREE.Vector2() } },
    vertexShader: VERT, fragmentShader: FRAG, side: mode === 'structure' || mode === 'base' || mode === 'far' ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (ov) { m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -1.5; m.polygonOffsetUnits = -6; }
  else if (mode === 'structure') { m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1600; }
  else { m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 4; }
  return m;
}
