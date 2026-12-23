import * as THREE from 'three';
import {instancedByArea} from '../mesh.js';
import {centroid} from '../geo.js';

// The perimeter is scenery, never an addressable map feature. Match the
// typical height near each edge without copying outlier towers or landmarks.
export function neighbourhood(scene) {
  const cells=new Map(),half=scene.size/2;
  const key=(x,z)=>Math.round(x/64)*65536+Math.round(z/64);
  for(const b of scene.buildings){
    if(b.style?.hide||b.minHeight||!b.rings[0].length)continue;
    const [x,z]=centroid(b.rings[0]);
    if(Math.max(Math.abs(x),Math.abs(z))<half-135)continue;
    const id=key(x,z),q=cells.get(id)||[0,0];
    q[0]++;q[1]+=Math.min(32,b.height||6);cells.set(id,q);
  }
  const cache=new Map();
  return (x,z)=>{
    const id=key(x,z);
    if(!cache.has(id)){
      let n=0,sum=0;
      for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
        const q=cells.get(id+i*65536+j);
        if(q){n+=q[0];sum+=q[1];}
      }
      cache.set(id,n<4?0:Math.min(1,Math.max(0,(sum/n-5)/15)));
    }
    return cache.get(id);
  };
}

// Windows, storeys and lights for buildings that are only seen from afar. `measure` is the shader text that says, for a corner, where on its wall it is
// (block: across, up, a number of the building's own, 1 on a roof) and how many windows and storeys the wall has (metric).
// How much of a pixel w wide about x lies between lo and hi of a pattern that repeats with every whole number.
const PULSE=`float ran(float x,float lo,float hi){return floor(x)*(hi-lo)+clamp(fract(x)-lo,0.,hi-lo);}
  float pulse(float x,float lo,float hi,float w){return (ran(x+.5*w,lo,hi)-ran(x-.5*w,lo,hi))/w;}
`;
export function windowWalls(material,night,measure){
  material.onBeforeCompile=s=>{
    s.uniforms.evening={value:night?1:0};
    s.vertexShader='varying vec4 block; varying vec2 metric;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n'+measure);
    s.fragmentShader='uniform float evening;varying vec4 block; varying vec2 metric;\n'+PULSE+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec2 grid=block.xy*metric;
      // Windows, piers and storeys are laid down by how much of a pixel they cover (the
      // integral of the pattern over it), each way by itself: nothing shimmers at any range,
      // and a front far off is still storeys when its single windows can no longer be told apart.
      vec2 foot=max(fwidth(grid),vec2(.0001));
      float resolved=1.-smoothstep(.45,1.25,max(foot.x,foot.y));
      vec3 baseTone=diffuseColor.rgb;
      vec2 aa=min(vec2(.43),max(vec2(.01),foot*.5));
      vec2 edge=abs(fract(grid)-vec2(.5,.54));
      vec2 span=vec2(block.z>.68?.385:.245,.235);
      vec2 windowMask=vec2(pulse(grid.x,.5-span.x,.5+span.x,foot.x),pulse(grid.y,.54-span.y,.54+span.y,foot.y));
      float pane=windowMask.x*windowMask.y*(1.-block.w);
      float sill=1.-smoothstep(.015,.033+aa.y,abs(fract(grid.y)-.24));
      vec2 cell=fract((floor(grid)+block.z*37.)*vec2(.1031,.11369));
      cell+=dot(cell,cell.yx+19.19);
      float room=fract((cell.x+cell.y)*cell.x);
      diffuseColor.rgb*=mix(.49,1.,smoothstep(.0,.75,block.y))*(1.-sill*.23);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.09,.133)+room*.069,pane*.9);
      float highRise=step(3.5,metric.y);
      float balcony=highRise*step(.48,block.z)*(1.-smoothstep(.075,.105+aa.y,abs(fract(grid.y)-.18)));
      float band=highRise*step(block.z,.24)*step(.21,fract(grid.y))*step(fract(grid.y),.8);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.093,.134,.16),band*.47);
      diffuseColor.rgb*=1.-.43*balcony;
      // Architectural detail fades before subpixel edges begin to flicker.
      vec2 local=fract(grid);
      float relief=(1.-smoothstep(.038,.15,max(aa.x,aa.y)))*(1.-block.w);
      vec2 lip=span-edge;
      float jamb=min(lip.x,lip.y);
      float bevel=1.-smoothstep(.013,.035+aa.x,abs(jamb));
      float divider=1.-smoothstep(.008,.018+aa.x,edge.x);
      float transom=1.-smoothstep(.008,.015+aa.y,abs(local.y-.657));
      float shadeTop=1.-smoothstep(.0,.13,.54+span.y-local.y);
      float blinds=step(.68,room)*smoothstep(.47+room*.14,.50+room*.14,local.y);
      vec3 glazing=mix(vec3(.026,.044,.059),vec3(.20,.30,.39),local.y*local.y+.27*room);
      glazing=mix(glazing,vec3(.36,.335,.29),blinds*.74);
      glazing*=1.-.54*shadeTop;
      glazing*=1.-.68*max(divider,transom);
      float reveal=1.-smoothstep(.0,.10,abs(local.y-.54-span.y-.018));
      vec3 finish=mix(diffuseColor.rgb,glazing,pane*.9);
      finish*=1.-.50*bevel;
      finish*=1.-.23*reveal*step(edge.x,span.x+.04);
      float joint=1.-smoothstep(.006,.017+aa.y,min(local.y,1.-local.y));
      finish*=1.-.27*joint;
      diffuseColor.rgb=mix(diffuseColor.rgb,finish,relief);
      float coverage=4.*span.x*span.y*(1.-block.w);
      // From afar: the glass of a storey as a dark line, strong piers every few bays, rows with
      // blinds down or lamps on in patches, a plant floor now and then, and a crown. A tower
      // of glass (some of them) mirrors the sky, more towards its top, between thin lines.
      float glassy=highRise*step(.80,fract(block.z*7.31)), wide=mix(windowMask.x,mix(.93,pulse(grid.x,.06,1.,foot.x),.8),glassy), high=mix(windowMask.y,pulse(grid.y,.20,1.,foot.y),glassy);
      float bays=3.+floor(fract(block.z*13.7)*4.), pier=highRise*(1.-glassy*.7)*(1.-pulse(grid.x/bays,.0,1.-.34/bays,foot.x/bays));
      float every=11.+floor(fract(block.z*5.3)*9.), plant=highRise*step(18.,metric.y)*(1.-pulse(grid.y/every+.31,.0,1.-1.25/every,foot.y/every));
      vec2 patchAt=grid/vec2(bays,2.), patchFoot=foot/vec2(bays,2.); float some=fract(sin(dot(floor(patchAt),vec2(12.98,78.23))+block.z*91.)*4375.85);
      float patchy=(some-.5)*(1.-smoothstep(.4,1.1,max(patchFoot.x,patchFoot.y)));
      vec3 mirror=mix(vec3(.16,.22,.28),vec3(.34,.47,.60),smoothstep(.1,1.,block.y)), dark=mix(vec3(.050,.066,.084)+.075*(patchy+.3),mirror*(1.+.35*patchy),glassy);
      vec3 plain=baseTone*(.98-.10*highRise)*(1.-.10*highRise*(1.-pulse(grid.y,.05,1.,foot.y)));
      vec3 average=mix(plain,dark,wide*high*(1.-pier)*(1.-block.w)*.94);
      average=mix(average,vec3(.075,.08,.085),plant*.72*(1.-block.w)); average*=1.-.22*highRise*(1.-block.w)*smoothstep(.0,1.,(block.y-1.)*metric.y+1.);
      diffuseColor.rgb=mix(average,diffuseColor.rgb,resolved);
      float mist=(1.-evening)*smoothstep(120.,1500.,1./gl_FragCoord.w);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.59,.73),mist*.3);
      // Each floor shares a lighting schedule and colour temperature.
      // Keep the mean radiance when the panes become subpixel.
      float row=fract(17.41*block.z+.6021*floor(grid.y));
      float office=highRise*step(.42,block.z);
      float warmth=clamp(.81+room*.16-row*.27-.49*office,.0,1.);
      vec3 kelvin=mix(vec3(.63,.78,1.),vec3(1.18,.575,.215),warmth);
      float openRoom=step(.64+.14*row-.13*office,room);
      float intensity=.27+.34*fract(31.7*block.z);
      // Seen from the side, a room is hidden behind the reveal of its window.
      float facing=smoothstep(.04,.6,abs(dot(normalize(vNormal),normalize(vViewPosition))));
      float visibleRoom=mix((.16+.08*office)*coverage*facing,pane*openRoom,resolved);
      totalEmissiveRadiance+=kelvin*visibleRoom*evening*intensity*(1.-smoothstep(310.,810.,1./gl_FragCoord.w));
    `);
  };
  material.customProgramCacheKey=()=>'window-walls-2'+measure;
  return material;
}

export function distantDistrict(group,items,roof,haze,wallTones,roofTones,night){
  const bodies=[],caps=[],equipment=[],edges=[];
  const air=night?haze:haze.clone().lerp(new THREE.Color('#a4c5e4'),.42);
  const colour=(tone,pale)=>new THREE.Color(tone).lerp(air,pale);
  // Combine adjacent lots along a block, leaving roads and rail gaps clear.
  // This also avoids the appearance of a field of equally narrow towers.
  const index=new Map(items.filter(it=>!it.mapped).map(it=>[it.i*65536+it.j,it]));
  for(const it of items){
    if(it.used||it.drawn)continue;
    if(!it.mapped && (it.tall || it.tone%7===1)){
      const next=index.get(it.i*65536+it.j+(it.turn?1:65536));
      if(next && !next.used && Math.abs(next.y-it.y)<1.4 && next.h<=it.h+3){
        next.used=true;
        it.x=(it.x+next.x)*.5;it.z=(it.z+next.z)*.5;
        it.w+=9.7;it.y=Math.min(it.y,next.y);
      }
    }
    const {x,y,z,w,dp,h,tall,tone,pale}=it,rot=it.rot??(it.turn?Math.PI/2:0);
    const flat=tall||tone%3===0;
    const wall=tall?['#c9cece','#a6b3be','#c9c2b4','#b7afa8'][tone%4]:wallTones[tone%8];
    bodies.push({x,y:y-.65,z,rot,sx:w,sy:h+.65,sz:dp,color:colour(wall,pale)});
    caps.push({x,y:y+h,z,rot,sx:w*1.04,sy:flat ? .17 : Math.min(w,dp)*.2,sz:dp*1.04,color:colour(flat?'#858784':roofTones[tone%roofTones.length],pale)});
    // Silhouettes matter near the map edge. Use instanced ledges for
    // the first streets only, and the filtered window shader beyond them.
    if(it.setback<56){
      const floors=Math.max(1,Math.floor((h+.65)/3.1+.26));
      for(let j=Math.max(1,floors-15);j<=floors;j++){
        const cap=j===floors;
        const lip=cap?.44:tone%3===0?.52:.25;
        edges.push({x,z,rot,y:y-.65+(h+.65)*j/floors-.14,sx:w+lip,sy:cap?.18:.12,
          sz:dp+lip,color:colour(cap?'#707475':'#948f87',pale)});
      }
    }
    if(flat && tone%4!==1 && pale<.67){
      equipment.push({x:x+(tone%3-1)*1.45,y:y+h+.12,z:z+.55,rot,sx:w*.34,sy:tall?2.3:1.2,sz:dp*.29,color:colour('#9e9f99',pale)});
    }
  }
  const box=new THREE.BoxGeometry().translate(0,.5,0);
  const walls=windowWalls(new THREE.MeshLambertMaterial(),night,`
      float seed=fract(dot(instanceMatrix[3].xz,vec2(.137,.293)));
      float face=step(.5,abs(normal.x));
      float width=mix(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz),face);
      float floors=max(1.,floor(instanceMatrix[1].y/3.1+.26));
      block=vec4(mix(position.x,position.z,face)+.5,position.y,seed,abs(normal.y));
      metric=vec2(max(2.,floor(width/(1.95+seed))),floors);
  `);
  const plain=new THREE.MeshLambertMaterial({side:THREE.DoubleSide});
  for(const [g,m,list,name] of [[box,walls,bodies,'Town beyond'],[roof,plain,caps,'Town beyond roofs'],[box,plain,equipment,'Distant rooftop equipment'],[box,plain,edges,'Outer block ledges']]){
    for(const mesh of instancedByArea(g,m,list,name,null,304)){
      mesh.castShadow=mesh.receiveShadow=false;
      group.add(mesh);
    }
  }
}

// One reusable modulation map on the existing terrain apron. No road meshes,
// physics, dynamic lights or additional render passes outside the walkable map.
export function fringeGround(apron,edge,size){
  const span=size+300,n=1024;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const c=canvas.getContext('2d');
  c.fillStyle='#fff';c.fillRect(0,0,n,n);
  c.setTransform(n/span,0,0,n/span,n/2,n/2);
  c.beginPath();
  for(const [a,b,x,z] of edge.tiles)c.rect(a,b,x-a,z-b);
  c.clip();
  c.lineJoin=c.lineCap='round';
  for(let pass=0;pass<3;pass++)for(const [w,line] of edge.roads){
    if(w<5&&pass===2)continue;
    c.beginPath();
    line.forEach(([x,z],i)=>i?c.lineTo(x,z):c.moveTo(x,z));
    c.lineWidth=pass===0?w+1.6:pass===1?w:.32;
    c.strokeStyle=pass===0?'#c4c7ca':pass===1?(w<2?'#ced0d2':'#7b8495'):'#dcdce2';
    c.stroke();
  }
  // Contact is local and independent of sun position.
  for(const [x,z,w,d,r] of edge.blocks){
    c.save();c.translate(x,z);c.rotate(-r);
    for(const k of [2,.8,.35]){
      c.fillStyle='rgba(26,33,44,.19)';
      c.fillRect(-w/2-k,-d/2-k,w+2*k,d+2*k);
    }
    c.restore();
  }
  const tex=new THREE.CanvasTexture(canvas);tex.flipY=false;tex.colorSpace=THREE.SRGBColorSpace;
  const p=apron.geometry.attributes.position,uv=[];
  for(let i=0;i<p.count;i++)uv.push(.5+p.getX(i)/span,.5+p.getZ(i)/span);
  apron.geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  apron.material.map=tex;
}
