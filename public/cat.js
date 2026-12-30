// Owns only the local rendered cat. The room server decides behavior and permissions.
const types=['watch','sleep','groom','hop','crouch'];
const order=['lower','middle','upper'];
const allowed=new Set(['watch','groom','sleep','play','purr','hop']);
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);

export function createCat(scene,perches,width,height){
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const el=document.createElement('div');
 el.className='room-cat';el.hidden=true;
 el.setAttribute('role','img');el.setAttribute('aria-label','猫爬架上的小猫');
 const body=document.createElement('div');body.className='cat-sprite';
 const images=new Map();
 for(const name of types){
  const img=new Image();img.alt='';img.draggable=false;img.dataset.frame=name;
  img.src='/paint/cat/cat-'+name+'.webp?v=086';images.set(name,img);body.append(img);
  img.addEventListener('load',()=>{if(current&&!trip.length)paintPose(current.action);});
 }
 const heart=document.createElement('span');heart.className='cat-heart';heart.textContent='♥';heart.setAttribute('aria-hidden','true');
 el.append(body,heart);scene.append(el);
 const button=document.createElement('button');
 button.className='room-cat-hit';button.type='button';button.hidden=true;button.dataset.spot='cat';
 button.setAttribute('aria-label','小猫');
 button.setAttribute('aria-controls','object-menu');button.setAttribute('aria-expanded','false');
 scene.append(button);
 let current=null,place=null,active='',key='',raf=0,trip=[];
 let transitionStart=0,settleUntil=0;
 function setPoint(p){
  el.style.left=p.x/width*100+'%';el.style.top=p.y/height*100+'%';
  el.style.zIndex=String(10+Math.round(p.depth??p.y));
  el.style.setProperty('--cat-width',(p.size??68)/width*100+'%');
  el.style.setProperty('--cat-height',(p.size??68)/height*100+'%');
  button.style.left=el.style.left;button.style.top=el.style.top;
  button.style.width=el.style.getPropertyValue('--cat-width');
  button.style.height=el.style.getPropertyValue('--cat-height');
  if(button.getAttribute('aria-expanded')==='true')button.dispatchEvent(new CustomEvent('catpoint'));
 }
 function paintPose(mode){
  const wanted=mode==='play'?'crouch':mode==='purr'?'watch':mode;
  const ready=n=>images.get(n)?.complete&&images.get(n).naturalWidth>0;
  const next=ready(wanted)?wanted:ready('watch')?'watch':'';
  if(next===active)return;
  if(active)images.get(active)?.removeAttribute('data-active');
  active=next;
  if(active)images.get(active).setAttribute('data-active','true');
  el.dataset.frame=active;
 }
 function respond(){
  const reaction=current.lastReaction,mode=current.action;
  const rubbing=mode==='purr',playing=mode==='play'&&reaction?.action==='tease-cat'&&reaction.at+5000===current.until;
  if(!reaction||(!rubbing&&!playing))return false;
  const owner= reaction.by==='player';
  body.dataset.mirror=String(owner);
  const approach=owner?(playing?-10:0):-38*(motion.matches?1:smooth(Math.min(1,Math.max(0,(Date.now()-reaction.at)/420))));
  const elapsed=Math.max(0,Date.now()-reaction.at-420);
  const phase=motion.matches?0:elapsed/(rubbing?1220:970)*Math.PI*2;
  const reach=(1-Math.cos(phase))/2;
  if(rubbing){
   paintPose(reach>.42?'groom':'watch');
   body.style.translate=(approach+(owner?1:-1)*reach*4)+'% '+(-reach*6)+'%';
  }else{
   const jump=Math.max(0,-Math.cos(phase));
   paintPose(jump>.1?'hop':'crouch');
   body.style.scale=jump>.1?'.88':'1';
   body.style.translate=(approach+(owner?1:-1)*jump*2)+'% '+(-jump*5)+'%';
  }
  if(!motion.matches&&Date.now()<current.until)schedule();
  return true;
 }
 function schedule(){if(!raf)raf=requestAnimationFrame(frame);}
 function frame(t){
  raf=0;
  if(!current||!place)return;
  if(trip.length){
   const [from,to]=trip[0],leavingBed=from===perches.lower,enteringBed=to===perches.lower;
   const elapsed=Math.max(0,t-transitionStart);
   const windup=leavingBed?140:0;
   const f=Math.min(1,Math.max(0,(elapsed-windup)/(leavingBed||enteringBed?510:430)));
   const q=smooth(f);
   const lift=Math.sin(Math.PI*q)*(18+Math.min(21,Math.abs(to.y-from.y)*.23));
   const y=lerp(from.y,to.y,q)-lift;
   setPoint({x:lerp(from.x,to.x,q),y,
    depth:q<.42?(from.depth??from.y):(to.depth??to.y),size:lerp(from.size??68,to.size??68,q)});
   el.dataset.hopping='true';
   // A few pixels of lip cover the feet during launch and touchdown, not the airborne cat.
   el.toggleAttribute('data-in-nest',(leavingBed||enteringBed)&&y>perches.lower.y-8);
   body.dataset.mirror=String(to.x>from.x);
   body.style.setProperty('--landing','1');
   paintPose(elapsed<windup?'crouch':'hop');
   if(f<1){schedule();return;}
   trip.shift();transitionStart=t;setPoint(to);
   if(trip.length){schedule();return;}
   settleUntil=t+180;
  }
  el.dataset.hopping='false';
  el.toggleAttribute('data-in-nest',place==='lower');
  if(respond())return;
  delete body.dataset.mirror;
  paintPose(current.action==='hop'?'watch':current.action);
  const recovery=Math.max(0,(settleUntil-t)/180);
  body.style.setProperty('--landing',String(1-.11*recovery));
  if(recovery>0)schedule();
 }
 function update(state,show=true){
  const valid=show&&state&&perches?.[state.perch];
  if(!valid){
   if(raf)cancelAnimationFrame(raf);
   raf=0;trip=[];current=null;place=null;key='';el.hidden=true;button.hidden=true;
   return;
  }
  el.hidden=false;button.hidden=false;
  const action=allowed.has(state.action)?state.action:'watch';
  const token=[state.perch,action,state.until,state.lastReaction?.at].join('|');
  if(token===key)return;
  key=token;body.style.translate='';body.style.scale='';
  const from=place,to=state.perch;
  current={...state,action};place=to;
  el.dataset.perch=to;el.dataset.action=action;
  el.setAttribute('aria-label','小猫 · '+({watch:'观察',sleep:'睡觉',groom:'舔毛',purr:'呼噜',hop:'跳跃',play:'玩耍'}[action]??'休息'));
  if(!motion.matches&&from&&from!==to){
   const fromIndex=order.indexOf(from),toIndex=order.indexOf(to);
   const steps=[];const sign=Math.sign(toIndex-fromIndex);
   for(let i=fromIndex;i!==toIndex;i+=sign)steps.push([perches[order[i]],perches[order[i+sign]]]);
   trip=steps;transitionStart=performance.now();schedule();
  }else if(!trip.length||motion.matches){
   trip=[];setPoint(perches[to]);el.dataset.hopping='false';
   el.toggleAttribute('data-in-nest',to==='lower');
   body.style.setProperty('--landing','1');delete body.dataset.mirror;
   if(!respond())paintPose(action==='hop'?'watch':action);
  }
 }
 motion.addEventListener('change',()=>{
  if(!current)return;
  if(motion.matches){
   if(raf)cancelAnimationFrame(raf);
   raf=0;trip=[];key='';settleUntil=0;update(current);
  }
 });
 return {update,el,button,landed:()=>!trip.length};
}
