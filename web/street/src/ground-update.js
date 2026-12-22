// Both detail levels use the same pixel dimensions. Share one spare canvas
// and keep the active image and its world-space rectangle together.
export const QUICK = 7;                                                  // metres a second: above it the picture underfoot is a blur, and only the wider one is kept up
export function groundUpdates(levels,paint,now=()=>performance.now()){
  let spare=null,pending=null,last=null,vx=0,vz=0;
  const distance=(p,at)=>at?Math.max(Math.abs(p.x-at[0]),Math.abs(p.z-at[1])):Infinity;
  const start=(level,p,target)=>{
    const {span}=level,at=[p.x,p.z],x=Math.round(at[0])-span/2,z=Math.round(at[1])-span/2,ctx=target.getContext('2d');
    ctx.resetTransform();
    ctx.clearRect(0,0,target.width,target.height);
    return {level,at,x,z,target,ctx,job:paint(ctx,x,z,span,target.width)};
  };
  const show=done=>{
    const {level}=done;
    level.canvas=level.texture.image=done.target;
    level.ctx=done.ctx;
    level.rect.set(done.x,done.z,level.span,1);
    level.at=done.at;
    level.texture.needsUpdate=true;
  };
  const update=(focus,dt=0)=>{
    if(!focus)return;
    const jump=!last||Math.hypot(focus.x-last.x,focus.z-last.z)>6;
    if(jump||!(dt>0))vx=vz=0;
    else{const k=Math.min(1,dt*6);vx+=((focus.x-last.x)/dt-vx)*k;vz+=((focus.z-last.z)/dt-vz)*k;}
    last={x:focus.x,z:focus.z};
    const speed=Math.hypot(vx,vz),quick=speed>QUICK;
    // At speed the picture is made for the ground ahead, so that it is ready when one gets there.
    const aim=l=>{const k=Math.min(1.2,l.span*.24/Math.max(speed,.1))*(speed>2?1:0);return {x:focus.x+vx*k,z:focus.z+vz*k};};
    if(pending&&distance(focus,pending.at)>pending.level.span*(speed>2?.4:.095))pending=null;

    // A jump outside the safe margin must not wait for an old paint job. Riding there is another matter: painting it in one go would hold the
    // ride up, and meanwhile the coarser picture is under the wheels.
    const urgent=(jump||speed<=2)&&levels.find(l=>distance(focus,l.at)>=l.span*.29);
    const level=urgent||pending?.level||levels.find((l,i)=>!(quick&&i===0)&&distance(aim(l),l.at)>=l.span*.2);
    if(!level)return;
    const {span,canvas}=level;
    if(urgent)pending=null;
    if(!pending){
      if(!urgent&&!spare)spare=canvas.cloneNode(false);
      pending=start(level,urgent?focus:aim(level),urgent?canvas:spare);
    }
    // Yield only at the painter's safe boundaries. This is a soft budget:
    // one indivisible section may take longer on a dense block.
    // Spend less time on optional paint when the previous frame was slow.
    // Near the swap boundary restore the full budget even during a sprint.
    const slack=distance(focus,level.at)<span*.246;
    const budget=level===levels[0]?1.1:quick?2.2:1.65;
    const deadline=now()+((dt>.031&&slack&&!urgent)?budget*.46:budget);
    while(!pending.job.next().done)if(!urgent&&now()>=deadline)return;
    if(!urgent)spare=canvas;
    show(pending);
    pending=null;
  };
  /** Paints both pictures for a place one is about to come to, stopping often. */
  update.prime=function*(focus){
    pending=null;
    for(const level of levels){const job=start(level,focus,level.canvas);yield* job.job;show(job);yield 'near';}
    last={x:focus.x,z:focus.z};
  };
  return update;
}
