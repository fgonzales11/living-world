import * as THREE from 'three';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';

const VERT = COMMON_VERT + /* glsl */ `
attribute vec4 pos4; attribute vec4 attr; attribute vec4 yr4; uniform float uYear; varying vec3 vW; varying vec3 vP; varying float vH; varying vec4 vA; varying vec2 vL;
// yr4 holds the year a building was built, low byte then high; a tile without it reads as zero, which always shows
void main(){ vec4 w=modelMatrix*vec4(pos4.xyz,1.); vW=w.xyz; vP=pos4.xyz*2047.9375; vL=vP.xz; vH=pos4.w*4095.875; vA=floor(attr*255.+.5); gl_Position=projectionMatrix*viewMatrix*w;
  if(floor(yr4.x*255.+.5)+floor(yr4.y*255.+.5)*256.>uYear) gl_Position=vec4(2.,2.,2.,1.); }`;

// styles: 0 wood 1 brick 2 brownstone 3 stone 4 concrete 5 glass 6 industrial 7 civic 8 structure 9 modern
const FRAG = COMMON_FRAG + /* glsl */ `
varying vec3 vW; varying vec3 vP; varying float vH; varying vec4 vA; varying vec2 vL; uniform float uMode,uMaskLo;
vec3 pick(vec3 a,vec3 b,vec3 c,vec3 d,float r){return r<.25?a:r<.5?b:r<.75?c:d;}
void main(){
  REFLCLIP
  if(uMode>1.5&&farMasked(vL,uMaskLo)) discard;
  vec3 N=normalize(cross(dFdx(vP),dFdy(vP))); vec3 V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N;
  int st=int(vA.x+.5); float r=floor(vA.y+.5)/255., H=floor(vA.z+.5); int tint=int(vA.w+.5); float r2=fract(r*7.31+.13), r3=fract(r*17.7+.41), r4=fract(r*41.3+.77), r5=fract(r*59.9+.29); float px=max(length(dFdx(vP)),length(dFdy(vP))); vec2 gx=dFdx(vW.xz), gy=dFdy(vW.xz);
  vec3 wall,roof; float fh=3.3, ww=2.6, wf=.46, wfh=.5; float glass=0.;
  ${'' /* a flat roof is dark membrane or gravel, now and then a white one; each material then has its own walls, two families of four, and its own roof where it differs */}
  roof=pick(vec3(.17,.17,.18),vec3(.26,.25,.24),vec3(.23,.21,.19),vec3(.33,.32,.30),r2); if(r5>.86) roof=vec3(.60,.60,.58);
  if(st==0){ wall=mix(pick(vec3(.70,.67,.60),vec3(.60,.56,.45),vec3(.44,.50,.53),vec3(.50,.52,.44),r),pick(vec3(.52,.36,.27),vec3(.64,.56,.34),vec3(.47,.23,.19),vec3(.33,.35,.37),r2),step(.5,r4)); roof=pick(vec3(.20,.19,.19),vec3(.28,.24,.21),vec3(.25,.26,.28),vec3(.36,.29,.24),r2); if(r5>.94) roof=vec3(.40,.25,.19); fh=2.9; ww=2.9; wf=.3; wfh=.42; }
  else if(st==1){ wall=mix(pick(vec3(.43,.235,.18),vec3(.50,.295,.225),vec3(.39,.225,.18),vec3(.54,.37,.29),r),pick(vec3(.60,.50,.36),vec3(.66,.63,.57),vec3(.30,.19,.16),vec3(.50,.30,.20),r2),step(.72,r4)); if(r5>.7&&r5<=.84) roof=vec3(.50,.50,.50); fh=3.2; ww=2.3; wf=.38; wfh=.52; }
  else if(st==2){ wall=pick(vec3(.40,.25,.20),vec3(.46,.30,.23),vec3(.52,.36,.28),vec3(.42,.22,.17),r); fh=3.4; ww=2.2; wf=.42; wfh=.56; }
  else if(st==3){ wall=mix(pick(vec3(.64,.59,.50),vec3(.52,.51,.49),vec3(.58,.49,.38),vec3(.70,.65,.56),r),pick(vec3(.38,.37,.37),vec3(.45,.33,.27),vec3(.60,.58,.55),vec3(.46,.44,.40),r2),step(.6,r4)); fh=3.6; ww=2.4; wf=.42; wfh=.55; }
  else if(st==4){ wall=mix(pick(vec3(.52,.51,.49),vec3(.58,.55,.50),vec3(.44,.44,.44),vec3(.50,.46,.41),r),pick(vec3(.66,.65,.62),vec3(.36,.36,.37),vec3(.56,.50,.42),vec3(.47,.49,.50),r2),step(.65,r4)); fh=3.5; ww=2.2; wf=.62; wfh=.5; }
  else if(st==5){ wall=mix(pick(vec3(.10,.15,.19),vec3(.14,.20,.24),vec3(.07,.09,.11),vec3(.17,.19,.20),r),pick(vec3(.08,.14,.12),vec3(.12,.095,.075),vec3(.20,.23,.25),vec3(.06,.10,.16),r2),step(.6,r4)); fh=3.9; ww=1.6; wf=.88; wfh=.84; glass=1.; }
  else if(st==6){ wall=mix(pick(vec3(.60,.59,.56),vec3(.52,.42,.35),vec3(.66,.64,.60),vec3(.48,.50,.52),r),pick(vec3(.36,.42,.48),vec3(.50,.34,.26),vec3(.70,.69,.66),vec3(.42,.44,.40),r2),step(.7,r4)); roof=pick(vec3(.60,.60,.59),vec3(.68,.68,.67),vec3(.42,.42,.42),vec3(.30,.30,.31),r2); fh=4.6; ww=5.5; wf=.4; wfh=.28; }
  else if(st==7){ wall=pick(vec3(.66,.62,.54),vec3(.55,.31,.24),vec3(.60,.58,.54),vec3(.70,.67,.61),r); roof=pick(vec3(.34,.33,.32),vec3(.36,.45,.41),vec3(.40,.38,.36),vec3(.27,.28,.30),r2); fh=3.9; ww=3.; wf=.4; wfh=.56; }
  else if(st==8){ wall=vec3(.62,.60,.57); roof=vec3(.60,.585,.56); wf=0.; }
  else { wall=mix(pick(vec3(.60,.58,.55),vec3(.24,.25,.27),vec3(.50,.47,.43),vec3(.49,.36,.29),r),pick(vec3(.72,.71,.69),vec3(.36,.42,.47),vec3(.62,.55,.45),vec3(.30,.24,.20),r2),step(.5,r4)); fh=3.4; ww=2.1; wf=.6; wfh=.62; glass=.35; }
  if(tint==2){ wall=vec3(.13,.21,.30); fh=3.8; ww=1.5; wf=.97; wfh=.9; glass=1.; }
  if(tint==9){ wall=vec3(.84,.84,.82); roof=vec3(.80,.80,.78); }
  wall*=(.84+.28*r3)*vec3(1.+.06*(r5-.5),1.,1.-.06*(r5-.5));
  float up=N.y, spec=0., pane=1.; vec3 alb; vec3 emit=vec3(0.); float ao=1.;
  if(tint==10) roof=r2>.62?vec3(.27,.40,.34):vec3(.21,.22,.24); ${'' /* a spire or a dome: slate, or copper gone green, on every face however steep */}
  if(up>.32||tint==10){ alb=roof*(.88+.24*r3); float pitched=1.-smoothstep(.93,.985,up); alb*=(.90+.18*noise(vP.xz*.07+r))*(.94+.12*noise(vP.xz*.011+r*3.));
    if(pitched>.5&&px<.5) alb*=.93+.09*step(.5,fract(vP.y*3.2));
    if(pitched<.5&&st!=0&&st!=8){
      ${'' /* what stands on a flat roof: plant, hatches and skylights as boxes with a shadow on the side away from the sun, drawn while a pixel is smaller than they are */}
      vec2 q=vP.xz/5.5, qc=floor(q), qf=fract(q)-.5; float g=step(.8,h21(qc+r*91.)), k=smoothstep(2.6,.7,px), e=.02+px/5.5;
      vec2 sz=vec2(.16+.2*h21(qc+7.3),.13+.18*h21(qc+13.1)), d=abs(qf)-sz, d2=abs(qf+uSunDir.xz/max(uSunDir.y,.35)*.16)-sz;
      float unit=g*(1.-smoothstep(-e,e,max(d.x,d.y))), shd=g*(1.-smoothstep(-e,e*2.,max(d2.x,d2.y)))*uShadowOn;
      alb=mix(alb,alb*.5,shd*(1.-unit)*k); alb=mix(alb,mix(vec3(.50,.50,.49),vec3(.27,.28,.30),step(.55,h21(qc+3.7))),unit*k); alb*=1.-.03*(1.-k);
    }
    ${'' /* a low roof takes its colour from the photograph, blurred so a roof is one colour and not its neighbour's; a tree's green over it is read as grey, and no roof is darker than roofing is. A tall building leans in a photograph, so its roof stays drawn */}
    if(uImgOn>.01&&H<26.&&st!=8&&tint!=10){ float nk=smoothstep(.12,.6,px), s=mix(10.,5.,nk); vec4 im=imagery(vW.xz,gx*s,gy*s); vec3 ic=imgAlb(im.rgb); ic=mix(ic,vec3(dot(ic,vec3(.3,.45,.25))),smoothstep(0.,.03,ic.g-max(ic.r,ic.b))); float il=dot(ic,vec3(.3,.5,.2)), up2=max(1.,.2/max(il,.03)); ic=mix(vec3(il),ic,1./up2)*up2;
      alb=mix(alb,ic*(.92+.16*r3),im.a*(1.-smoothstep(18.,26.,H))*mix(.7,1.,nk)); }
    ao=1.;
  } else {
    ${'' /* the facade tangent comes from a quantized bearing, so windows hold still however noisy the derivative normal is */}
    float th=floor(atan(N.x,-N.z)*162.97466+.5)/162.97466; vec2 tq=vec2(cos(th),sin(th)); float u=dot(vP.xz,tq); float v=vH; alb=wall;
    ${'' /* weather runs down a wall */}
    if(glass<.5) alb*=.93+.14*noise(vec2(u*.021,v*.0045)+r*9.);
    float win=0., lum=0., id=0., mech=0.;
    ${'' /* a taller building ends in a crown: a plant floor behind louvres, or a cornice, with no windows in it */}
    ${'' /* a height is kept up to 255 m: a tower that reaches it may go on above, so its top is not known and its windows run on */}
    float Ht=H>254.5?1e4:H, chh=max(fh*1.1,H*.04), crown=step(18.,H)*smoothstep(Ht-chh-.2-px*.5,Ht-chh+.2+px*.5,v); float top=step(v,Ht-.5)*(1.-crown);
    if(wf>.01&&v>0.){
      float fu=u/ww, fv=v/fh; vec2 ce=floor(vec2(fu,fv)); vec2 fr=fract(vec2(fu,fv))-.5; float ax=px/ww, ay=px/fh; float lod=smoothstep(.95,.34,max(ax,ay*.8)), lodF=smoothstep(1.25,.5,ay), lodX=smoothstep(1.25,.5,ax);
      float wx=smoothstep(wf*.5+ax*.5,wf*.5-ax*.5,abs(fr.x)), wy=smoothstep(wfh*.5+ay*.5,wfh*.5-ay*.5,abs(fr.y-.04));
      ${'' /* ribbon windows run along a floor; on some tall masonry the glass and its spandrels run up between piers instead */}
      bool ribbon=(st==5&&r2<.4)||(st==4&&r2>.6), vert=!ribbon&&H>26.&&r5>.55&&(st==3||st==4||st==9); if(ribbon) wx=1.; float wyo=mix(wfh,wy,lodF); if(vert) wy=1.;
      ${'' /* too far to resolve windows, a facade still shows its floors as bands of glazing, or its strips */}
      float fx=ribbon?1.:wf, fy=vert?1.:wfh; win=mix(mix(fx*fy*.92,vert?wx*fy*.96:wy*fx*.96,vert?lodX:lodF),wx*wy,lod)*top; id=h21(ce+vec2(r*311.,floor(th*20.)));
      ${'' /* what still reads from far off: one column in every few is solid pier, and a tower has plant floors; each fades to its share of the wall, not to nothing */}
      if(H>13.&&r2>.25&&st!=0&&st!=2&&st!=6){ float nb=floor(3.+4.*r4), dc=abs(mod(fu-.5+nb*.5,nb)-nb*.5), a=max(ax,.03); win*=1.-mix(1./nb,1.-smoothstep(.5-a,.5+a,dc),smoothstep(nb*.5,nb*.18,ax))*(st==5?.75:1.); }
      if(H>70.){ float nm=floor(12.+10.*r2), dm=abs(mod(fv-.5+nm*.5,nm)-nm*.5), a=max(ay,.03); mech=mix(1./nm,1.-smoothstep(.5-a,.5+a,dm),smoothstep(nm*.5,nm*.18,ay))*top; win*=1.-mech; }
      ${'' /* by day a window is a dark room behind glass; some have a blind part way down, more of them in homes */}
      vec3 gl=vec3(.035,.04,.048)*(1.+r3); float blp=st<3?.42:.26, bl=mix(blp,step(1.-blp,h21(ce+vec2(r*171.,5.))),lod)*(1.-glass), drop=.2+.8*h21(ce+vec2(9.,r*37.));
      gl=mix(gl,vec3(.44,.43,.40),bl*.85*mix(.6,step(wfh*(.5-drop),fr.y-.04),lod));
      alb=mix(alb,mix(gl,wall*.75,glass*.55),win*.9); if(vert) alb=mix(alb,wall*.42,win*(1.-wyo)*.92);
      pane=mix(1.,.8+.4*h21(ce+r*5.),lod);
      if(st!=5&&px<.45&&lod>.5) alb*=1.-.18*smoothstep(wf*.5+.06,wf*.5,abs(fr.x))*smoothstep(wfh*.5+.02,wfh*.5+.10,-(fr.y-.04)+.02)*(1.-win);
      ${'' /* who is awake: homes peak in the evening, offices in the day with a sparse late floor */}
      float hr=mix(mix(uHour,20.5,uNeon),18.9,uFut) /* the cyberpunk basemap is always mid-evening, the futuristic one the hour before, with the offices still lit */, home=smoothstep(16.,19.5,hr)*(1.-smoothstep(21.8,25.,hr))+(1.-smoothstep(0.,1.2,hr))*.28+smoothstep(5.2,7.,hr)*(1.-smoothstep(7.5,9.5,hr))*.6, off=smoothstep(6.,8.5,hr)*(1.-smoothstep(17.5,21.5,hr))+.11;
      bool office=H>42.||st==5||st==4||st==7||st==6; float occ=office?off*.56+.06:home*.42+.03; if(st==6) occ*=.35; if(st==3) occ*=.8;
      occ*=mix(.12,1.15,smoothstep(.12,.55,fract(r*29.3))); ${'' /* some buildings are simply dark tonight */}
      float fl=h21(vec2(ce.y,r*97.)); float oc=office?occ*(.25+1.15*step(.45,fl)*fl)*(.45+.75*r3):occ*(.5+r3); float on=step(id,oc); float flick=h21(ce+r*13.);
      vec3 lc=office?mix(vec3(1.,.83,.60),vec3(.80,.89,1.),step(.62,h21(vec2(ce.y*.37,r*71.)))*.85):mix(vec3(1.,.58,.26),vec3(1.,.77,.50),flick); if(flick>.965&&!office) lc=vec3(.45,.6,1.);
      float blk=h21(floor(vec2(u/11.,v/(fh*3.)))+r*53.); float Lf=office?step(h21(vec2(ce.y,r*191.)),oc*1.15)*(.3+.6*blk):oc*(.3+1.2*blk*blk);
      float L=mix(mix(oc*(.25+1.3*blk*blk),Lf,lodF),on*(.35+1.1*flick*flick),lod); lum=win*L*uLamps*(tint==2?.4:1.)*(vert?wyo:1.); emit+=lc*lum*(office?.95:1.05);
      float floorLine=smoothstep(.06,.0,abs(fract(fv)-.02))*lod; if(st==4||st==3||st==9) alb*=1.-.1*floorLine;
      ${'' /* ground-floor glow for shops */}
      if((st==1||st==3||st==9||st==5)&&v<4.&&r3>.45) emit+=vec3(1.,.78,.5)*uLamps*.3*smoothstep(.2,1.,v)*(h21(vec2(floor(u/7.),r*31.))>.45?1.:.1)*(1.-smoothstep(1.5,6.,px)*.6);
      spec=win*(.35+glass*.5)*(vert?wyo:1.);
    }
    ${'' /* the street floor of a building with shops or a lobby is darker glass under a lighter band; plant floors and the crown are louvre or stone */}
    if(H>9.&&st!=0&&st!=2&&st!=6&&st!=8){ float gh=fh*(H>45.?1.9:1.15)+.5; alb=mix(alb,alb*.66,.75*(1.-smoothstep(gh-.25-px*.5,gh+.25+px*.5,v))); alb*=1.+.13*(1.-smoothstep(.1,.4+px*.5,abs(v-gh-.5)))*smoothstep(4.,1.5,px); }
    alb=mix(alb,wall*.5,mech*.9); alb=mix(alb,wall*(r5<.5?.62:1.1),crown); spec*=1.-crown;
    if(st==0&&px<.25) alb*=.95+.07*step(.5,fract(v*4.));
    if(st==2&&v<1.4) alb*=.85; if(v>H-.7&&st!=0&&st!=8&&H>6.) alb*=1.1;
    ao=mix(.52,1.,smoothstep(-1.,9.,v)); if(glass>.5) ao=mix(ao,1.,.3);
  }
  if(tint==1&&H>40.&&up>.12&&up<.93&&vH>H*.72){ alb=vec3(.93,.66,.17); spec=.6; emit+=vec3(1.,.72,.28)*uLamps*.3; } ${'' /* only the curved dome is gilded */}
  if(tint==3&&vH>H*.6){ alb=vec3(.88,.87,.83); emit*=0.; spec=0.; }
  if(tint==5&&up<=.32) alb=mix(alb,vec3(.09,.23,.16),.85);
  if(tint==6){ alb=vec3(.92,.92,.94); emit=mix(vec3(1.,.96,.92),vec3(1.,.12,.08),smoothstep(.22,.3,abs(vH/max(H,1.)-.55)))*uLamps*1.4; }
  if(st==8){ ao=.95; if(up>.93){ alb=mix(alb,vec3(.235,.235,.24),.72); emit+=vec3(1.,.72,.42)*uLamps*.12*(.6+.8*noise(vP.xz*.02)); } else emit+=vec3(1.,.8,.55)*uLamps*(tint==9?.09:.03); }
  if(uNeon>.01){
    ${'' /* cyberpunk: dark towers, every lit window in the building's sign colour, a tube of light along the parapet and bands up the tall ones */}
    vec3 nc=neonHue(fract(r*7.13)), n2=neonHue(fract(r*3.71+.41)); float lumE=dot(emit,vec3(.4,.45,.35)), flr=h11(floor(vH/3.6)+r*57.);
    vec3 ne=mix(nc,n2,step(.72,flr))*lumE*1.9; alb=mix(alb,alb*.20+vec3(.008,.010,.026),uNeon); spec=mix(spec,max(spec,.22),uNeon);
    if(up<=.32&&st!=8){
      float w=max(.55,px*1.25), far=smoothstep(26.,5.,px), tall=smoothstep(9.,22.,H);
      ne+=nc*smoothstep(w,w*.25,abs(H-vH))*step(3.5,H)*(.5+.9*tall)*far*(.55+.45*step(.3,fract(r*17.3)));
      if(H>38.){ float bh=H/floor(2.+3.*fract(r*5.3)), d=abs(fract(vH/bh+.5)-.5)*bh; ne+=n2*smoothstep(w,w*.25,d)*.8*far; }
      if((st==1||st==3||st==9||st==5)&&vH<3.6&&H>7.&&fract(r*11.7)>.3) { float ta=floor(atan(N.x,-N.z)*162.97466+.5)/162.97466; ne+=mix(n2,nc,step(.5,h21(vec2(floor(dot(vP.xz,vec2(cos(ta),sin(ta)))/9.),r*13.))))*smoothstep(2.2,2.6,vH)*smoothstep(3.6,3.2,vH)*.7*smoothstep(6.,1.5,px); }
    }
    emit=mix(emit,ne,uNeon);
  }
  if(uFut>.01){
    ${'' /* futuristic: dark walls full of amber windows, the glow of the street on the lower floors, a cool line on some parapets and light up the tallest towers */}
    float hA=fract(r*9.37), hB=fract(r*5.83+.27), lumE=dot(emit,vec3(.4,.45,.35)), tall=smoothstep(70.,190.,H); vec3 ac=futHue(hB);
    vec3 wc=mix(vec3(1.,.50,.15),vec3(1.,.70,.36),hA); wc=mix(wc,vec3(.55,.78,1.),step(.86,hB)*.8);
    vec3 fe=wc*lumE*2.7; alb=mix(alb,alb*.30*vec3(.80,.90,1.15)+vec3(.004,.006,.012),uFut); spec=mix(spec,max(spec,.12),uFut);
    if(up<=.32&&tint!=10){
      float near=smoothstep(30.,6.,px), w=max(.45,px*.9);
      fe+=vec3(1.,.42,.10)*.10*exp(-max(vH,0.)/13.)*step(-.5,vH);
      if(st!=8&&H>20.&&H<254.5&&hA>.60) fe+=ac*smoothstep(w,w*.25,abs(H-.3-vH))*near*(1.+1.4*tall);
      else if(st!=8&&H>9.&&H<254.5&&hA>.30) fe+=vec3(1.,.62,.28)*smoothstep(w,w*.25,abs(H-.3-vH))*near*.22;
      if(st!=8&&H>95.&&hA>.42){ ${'' /* fins of light run up the tallest, brighter toward the top, with bands across them */}
        float th=floor(atan(N.x,-N.z)*162.97466+.5)/162.97466, fu=dot(vP.xz,vec2(cos(th),sin(th)))/9., a=max(px/9.,.02), fin=mix(.22,smoothstep(.055+a,.055,abs(fract(fu)-.5)),smoothstep(.55,.2,a));
        float hgt=clamp(vH/H,0.,1.), sweep=.75+.25*sin(vH*.05-uTime*.9+r*20.); fe+=mix(ac,vec3(.62,.84,1.),.45)*fin*(.06+1.1*hgt*hgt*hgt)*sweep*smoothstep(95.,170.,H); }
      if(H>60.&&H<254.5&&hA<.75) fe+=mix(ac,vec3(1.,.60,.24),step(hA,.5))*.30*exp(-max(H-vH,0.)/5.);
    } else if(tint==10||up<.93){ if(H>45.) fe+=vec3(1.,.56,.20)*(.09+.16*smoothstep(.6,1.2,vH/H)); } ${'' /* spires and domes on tall buildings are floodlit in gold */}
    if(st==8) fe=mix(vec3(.22,.46,1.),vec3(1.,.62,.28),step(.93,up))*.22;
    if(up>.93&&st!=8){
      if(futGarden(floor(vA.y+.5),H,st)){ ${'' /* a garden: beds and lawns between paths, with small lamps along them; the trees on it are real ones */}
        float n=noise(vP.xz*.043+r*7.), n2=noise(vP.xz*.17+r*3.), path=smoothstep(.035,.0,abs(n-.5)-.012), k=smoothstep(5.,1.,px); vec3 bed=mix(vec3(.030,.070,.022),vec3(.075,.125,.035),n2);
        alb=mix(alb,mix(bed,vec3(.17,.14,.11),path*k),uFut); vec2 q=vP.xz/7., qf=fract(q)-.5+(vec2(h21(floor(q)),h21(floor(q)+9.))-.5)*.5; float lampR=max(.045,px*.12);
        fe+=vec3(1.,.66,.28)*(smoothstep(lampR,lampR*.3,length(qf))*step(.35,h21(floor(q)+r*31.))*2.6*smoothstep(6.,2.,px)+.020*(.3+n2))+bed*.14;
      } else { vec2 q=vP.xz/26.; float g=h21(floor(q)+r*17.); fe+=mix(vec3(.30,.42,.75),ac,step(.85,hB))*.006+vec3(1.,.70,.36)*step(.9,g)*smoothstep(max(.03,px*.05),0.,length(fract(q)-.5))*.9; }
    }
    emit=mix(emit,fe,uFut);
  }
  if(uPlain>0.){ vec3 pc=up>.32?vec3(.80,.78,.73):vec3(.72,.70,.65); alb=mix(alb,pc,uPlain); spec*=1.-uPlain; }
  float sn=uSnow*smoothstep(.45,.8,up)*(st==8?.3:.94); alb=mix(alb,vec3(.88,.90,.94),sn); alb*=1.-.2*uWet*(1.-sn);
  vec3 c=lit(alb,N,vW,ao);
  ${'' /* glass shows what it faces: little of it head on in a masonry wall, a good share on a coated curtain wall, each pane a little differently, each tower in its own tint */}
  if(spec>.01){ vec3 R=reflect(-V,N); float f0=mix(.07,.22+.2*r4,glass), fr=f0+(1.-f0)*.85*pow(1.-max(dot(N,V),0.),4.); vec3 s=sky(vec3(R.x,max(R.y,.02),R.z)); float skyK=mix(.55,1.,smoothstep(-.1,.4,R.y)); s=mix(uGndCol*1.2,s,skyK);
    s*=mix(vec3(1.),pick(vec3(.84,.94,1.),vec3(.86,1.,.95),vec3(1.,.9,.78),vec3(.95,.97,1.),r5),glass)*pane;
    c=mix(c,s*(.75+.25*r3),spec*fr*(st==5?.95:.7)); c+=uSunCol*pow(max(dot(R,uSunDir),0.),90.)*spec*.55*(1.-uCloud); }
  c+=emit*1.15;
  ${'' /* aviation beacons on the tallest roofs */}
  if(H>120.&&H<254.5&&vH>H-3.5&&vH<H+1.&&up<.5) c+=vec3(1.,.05,.02)*uLamps*.22*(1.-.9*uFut)*(.35+.65*smoothstep(-.2,.8,sin(uTime*1.6+r*20.)));
  if(uXray>.01){ c=mix(c,c*.28+vec3(.012,.018,.026),uXray); }
  gl_FragColor=vec4(fog(c,vW,cameraPosition),1.);
}`;
export function buildingMaterial(far: boolean) {
  return new THREE.ShaderMaterial({ uniforms: { ...U, uMode: { value: far ? 2 : 0 }, uMaskLo: { value: 0 } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
}

/** Depth-only material used by the shadow pass for static meshes. */
export const depthMaterial = new THREE.ShaderMaterial({
  uniforms: { uYear: U.uYear }, vertexShader: 'attribute vec4 pos4; attribute vec4 yr4; uniform float uYear; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(pos4.xyz,1.); if(floor(yr4.x*255.+.5)+floor(yr4.y*255.+.5)*256.>uYear) gl_Position=vec4(2.,2.,2.,1.); }', fragmentShader: 'void main(){}', side: THREE.DoubleSide, colorWrite: false,
  polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 2,
});
