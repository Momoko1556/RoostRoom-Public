import {createPerson,readingCycleMs} from './people.js';
import {W,H,route} from './layout.js';
import {atProgress,direction,trajectory,POSE_MS,STRIDE,smooth} from './motion.js';
const pct=(value,dimension)=>value/dimension*100+'%';
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const cycle=Math.PI*2;
const repetitive={run:800,'pet-cat':1220,'tease-cat':970,idle:5100,sit:4600,watch:4050,nap:4200,read:readingCycleMs,type:800,drink:2450,play:1380,reach:1500,eat:2300,'desk-play':1060};
const mark=(el,point)=>{el.style.setProperty('--x',pct(point.x,W));el.style.setProperty('--y',pct(point.y,H));el.style.zIndex=String(10+Math.round(point.depth??point.y));};
let raf=0,last=0;
const live=new Set();
function schedule(v){live.add(v);if(!raf)raf=requestAnimationFrame(tick);}
function tick(t){
 raf=0;
 if(t-last>=28){last=t;for(const v of live)if(!v.frame(t))live.delete(v);}
 if(live.size)raf=requestAnimationFrame(tick);
}
export function actorView(wrapper,kind){
 const rig=createPerson(kind);
 const sprite=wrapper.querySelector('.sprite');
 sprite.replaceChildren(rig.el);
 const label=wrapper.querySelector('span');
 let lastPoseFrame;
 let position=null,facing='south',pose='idle',weight=0,step=0,transition,walk,phaseStart=performance.now();
 const draw=(gait=null,phase=0,dynamic=false)=>{
  mark(wrapper,position);
  wrapper.dataset.facing=facing;wrapper.dataset.pose=pose;
  wrapper.toggleAttribute('data-floor-edge',position.y>H-22);
  wrapper.dataset.sitting=String(weight>.5&&['sit','lie','nap','read','watch','play','drink'].includes(pose));
  wrapper.dataset.walking=String(gait!==null);
  wrapper.dataset.poseWeight=weight.toFixed(3);
  rig.render({facing,gait,walkMs:walk?Math.max(0,performance.now()-walk.start):0,pose,weight,phase,dynamic,y:position.y});
  const poseFrame=wrapper.dataset.pose+':'+wrapper.dataset.poseWeight+':'+wrapper.dataset.walking;
  if(poseFrame!==lastPoseFrame){
   lastPoseFrame=poseFrame;
   wrapper.dispatchEvent(new CustomEvent('poseframe'));
  }
  if(gait!==null||reduce.matches)wrapper.dispatchEvent(new CustomEvent('walkpoint',{detail:position}));
 };
 const stop=()=>{if(walk){const w=walk;walk=null;w.resolve(false);}if(transition){const t=transition;transition=null;t.resolve(false);}};
 const view={
  setSkin(id){return rig.setSkin(id);},
  setCast(selection){return rig.setCast(selection);},
  label(text){label.textContent=text;},
  point(){return position&&{...position};},
  get busy(){return Boolean(walk||transition);},
  canRepose(seat){return Boolean(position&&seat&&!walk&&pose!=='idle'&&weight>=.99&&
    (transition?.continuous||Math.hypot(position.x-seat.x,position.y-seat.y)<1));},
  repose(to,next,nextFacing=null){
   if(!position||reduce.matches){view.snap(to,next,nextFacing);return Promise.resolve(true);}
   stop();facing=nextFacing??facing;pose=next;weight=1;phaseStart=performance.now();
   if(Math.hypot(to.x-position.x,to.y-position.y)<.1){view.snap(to,next,facing);return Promise.resolve(true);}
   return new Promise(resolve=>{
    transition={from:{...position},to:{...to},next,initial:1,end:1,continuous:true,start:performance.now(),resolve};
    draw();schedule(view);
   });
  },
  cancel(){stop();if(position)draw();},
  snap(to,next='idle',nextFacing=null){
   stop();position={...to};pose=next;weight=next==='idle'?0:1;facing=nextFacing??facing;phaseStart=performance.now();draw();
   if(!reduce.matches&&Object.hasOwn(repetitive,pose))schedule(view);
  },
  frame(t){
   if(walk){
    const w=walk,f=Math.min(1,Math.max(0,(t-w.start)/w.path.duration)),loc=atProgress(w.path,f);
    position={x:loc.x,y:loc.y};facing=loc.facing??facing;
    if(f<1){draw((step+loc.distance)/STRIDE*cycle);return true;}
    step=(step+w.path.length)%STRIDE;walk=null;phaseStart=t;draw();w.resolve(true);return !reduce.matches;
   }
   if(transition){
    const tr=transition,f=Math.min(1,Math.max(0,(t-tr.start)/POSE_MS)),q=smooth(f);
    position={x:tr.from.x+(tr.to.x-tr.from.x)*q,y:tr.from.y+(tr.to.y-tr.from.y)*q,depth:tr.to.depth??tr.from.depth};
    weight=tr.initial+(tr.end-tr.initial)*q;
    if(f<1){draw();return true;}
    transition=null;position={...tr.to};pose=tr.next;weight=tr.end;phaseStart=t;draw();tr.resolve(true);
   }
   if(Object.hasOwn(repetitive,pose)&&!reduce.matches){
    const progress=(t-phaseStart)/repetitive[pose];const repeatMeal=kind==='agent'&&pose==='eat';
    draw(null,(repeatMeal?progress%1:progress)*cycle,true);
    return repeatMeal||pose!=='eat'||progress<1;
   }
   return false;
  },
  async go(to,path=null){
   if(!position){view.snap(to);return true;}
   stop();
   const points=path??route(position,to);
   if(points.length<2)return false;
   const track=trajectory(points);
   pose='idle';weight=0;delete position.depth;
   if(reduce.matches||track.length<.1){
    const target=atProgress(track,1);
    view.snap(to,'idle',target.facing);return true;
   }
   walk={path:track,start:performance.now()};
   draw(step/STRIDE*cycle);
   return new Promise(resolve=>{walk.resolve=resolve;schedule(view);});
  },
  change(to,next,nextFacing=null){
   if(!position){view.snap(to,next,nextFacing);return Promise.resolve(true);}
   if(reduce.matches){view.snap(to,next,nextFacing);return Promise.resolve(true);}
   stop();
   facing=nextFacing??((next==='idle')?direction(to.x-position.x,to.y-position.y,facing):facing);
   if(next!=='idle'){pose=next;weight=0;}
   const end=next==='idle'?0:1;
   return new Promise(resolve=>{transition={from:{...position},to:{...to},next,initial:weight,end,start:performance.now(),resolve};draw();schedule(view);});
  }
 };
 reduce.addEventListener('change',()=>{
  if(!position||walk||transition)return;
  phaseStart=performance.now();draw();
  if(!reduce.matches&&Object.hasOwn(repetitive,pose))schedule(view);
 });
 return view;
}
