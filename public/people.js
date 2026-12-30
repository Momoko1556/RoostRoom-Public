import {skinAsset,validDirectionalImage,isSkin,hasSkinFile} from './skins.js';
import {castMotion} from './cast-motion.js';
import {castAssetState} from './cast-assets.js';
// Full-body transparent painterly sprites in a common grounded 256×360 canvas.
// Foot center (128,338) is the invariant origin, including sitting; west mirrors east.
const version='088';
export const roomAvatarScale=.74;
// Approved paired nap presentation. This is not an avatar-scale override.
export const napPairFrame=Object.freeze({x:590.95,y:138.78,w:138.10,h:191.22,depth:341,src:'/paint/sofa-nap-together.webp?v='+version});
const frameURL=(who,state)=>'/paint/people/'+who+'-'+state+'.webp?v='+version;
// List only shipped supplemental action textures here; other actions remain semantically intact.
const eating=['hold','raise','bite','chew','lower'].map(k=>'eat-'+k);
const mealCycle=['eat-hold','eat-raise','eat-bite','eat-chew','eat-lower'];
const mealCuts=[.15,.28,.43,.75];
export function mealFrame(phase){
 const progress=Math.max(0,phase/fullCycle);
 const next=mealCuts.findIndex(cut=>progress<cut);
 return mealCycle[next<0?mealCycle.length-1:next];
}
const teaStates=['tea-hold','tea-sip'];
export function teaFrame(phase){
 const step=((phase/fullCycle)%1+1)%1;
 return step>=.36&&step<.69?'tea-sip':'tea-hold';
}
export const readingCycleMs=4000;
// Authored gamepad poses: neutral, face-button press, neutral, stick tilt.
const playCels=[0,1,0,2];
export function playCel(phase){
 const progress=((phase/(Math.PI*2))%1+1)%1;
 return playCels[Math.floor(progress*playCels.length)];
}
const deskFrames=['type-alt','desk-play-alt'];
// The video ends on the starting pose. Drop that duplicate for seamless playback.
export const jogFrames=Array.from({length:16},(_,i)=>'jog-side-'+String(i).padStart(2,'0'));
export function jogFrame(phase,frames=jogFrames){
 const turn=phase/(Math.PI*2);
 return frames[Math.floor((turn-Math.floor(turn))*frames.length)%frames.length];
}
const catFrames=['pet-cat-0','pet-cat-1','pet-cat-2','tease-cat-0','tease-cat-1','tease-cat-2'];
// Legacy cat-reach stays addressable but is no longer a renderer dependency.
const extras=[...jogFrames,...catFrames,...deskFrames,...teaStates,...eating,'play','nap','read','eat','type','desk-play','fridge-reach','fridge-eat'];
const extra={ink:['drink',...extras],peach:extras};
const actionDirection={run:'north','pet-cat':'east','tease-cat':'east',type:'north','desk-play':'north',drink:'south',play:'south',reach:'west',eat:'south',nap:'south',read:'south'};
const fullCycle=Math.PI*2;



export function characterScale(y,who='ink'){
 // Same camera as the fixed furniture; only the moving body is depth-scaled.
 const k=Math.min(1,Math.max(0,(y-235)/130));
 return (205+60*k+Math.max(0,Math.min(170,y-365))*.14)*(who==='peach'?.94:1)*roomAvatarScale;
}

// Artwork stays anchored at the soles. Rigid head, eased shoulder/torso bands, no image-wide squash.
// Keep the body rigid and pivot only the reaching arm about its shoulder.
const layered=new Set(['read','idle','sit','watch','nap','play','reach','pet-cat','tease-cat']);
export const napHeadScale=Object.freeze({peach:1.13,ink:1.115});
function paintMotion(ctx,img,pose,phase,who,headScale=napHeadScale[who]){
 const wave=Math.sin(phase),drift=Math.sin(phase*2+.2), breath=(1-Math.cos(phase))/2;
 const traits={
  idle:[.95,1.6,.32],sit:[1.7,2.45,.7],watch:[2.8,1.9,1.5],
  nap:[.9,2.9,.45],play:[1.9,2.2,3.6],reach:[4.6,2.1,4.8]
 }[pose];
 const position=(y)=>{
  // Chest moves more than the head; the foot band below the knees stays put.
  const ease=t=>Math.max(0,Math.min(1,t));
  const shoulders=ease((265-y)/100),chest=Math.max(0,1-Math.abs(y-196)/56);
  const dx=wave*traits[0]*shoulders+drift*traits[2]*chest;
  const dy=-breath*traits[1]*shoulders-(pose==='nap'?breath*1.8:wave*.7)*chest;
  // A crown-to-chin calibration only; the shoulders ease to unmodified pelvis/legs.
  const anchor=126,head=pose==='nap'?headScale-1:0;
  const headWidth=head*ease((165-y)/39);
  const lift=y<anchor?(y-anchor)*head:0;
  return [dx,y+dy+lift,headWidth];
 };
 ctx.clearRect(0,0,256,360);
 for(let y=0;y<360;y+=8){
  const size=Math.min(360-y,8),[x1,y1,s1]=position(y),[x2,y2,s2]=position(y+size);
  const factor=(s1+s2)/2, axis=who==='peach'?111:140;
  ctx.drawImage(img,0,y,256,size,(x1+x2)/2-axis*factor,y1,256*(1+factor),y2-y1);
 }
}
function turnProgress(phase){
 const ms=((phase/fullCycle)%1+1)%1*readingCycleMs;
 return Math.min(1,Math.max(0,(ms-2900)/920));
}
export function readFrame(phase){
 const t=turnProgress(phase);
 return t>0&&t<1?'read-turn-'+(1+Math.floor(t*5)):'read';
}
function paintReading(ctx,img,phase,who,book){
 ctx.clearRect(0,0,256,360);
 ctx.drawImage(img,0,0);
 const t=turnProgress(phase);
 if(t<=0||t>=1)return;
 // The cover hides the lower part of the leaf. Anchor its visible edge to the gutter.
 const peach=who==='peach', [x,y,span]=book??[peach?125:134,peach?189:180,30];
 const angle=Math.PI*t*t*(3-2*t),lift=Math.sin(angle),side=Math.cos(angle);
 const dx=side*span,dy=-(peach?10:side>0?13:10)*Math.abs(side)-22*lift;
 ctx.save();ctx.translate(x,y);
 ctx.globalAlpha=Math.min(1,t*9,(1-t)*9);
 ctx.beginPath();ctx.moveTo(0,0);
 const curve=dx*.42+lift*5;
 ctx.quadraticCurveTo(curve,dy*.72,dx,dy);
 const curl=-side*lift*9;
 ctx.lineTo(dx+curl,dy-3);
 ctx.quadraticCurveTo(curve+curl,dy*.72-4,0,-3);
 ctx.closePath();
 const paper=ctx.createLinearGradient(0,0,dx,dy);
 paper.addColorStop(0,'#bf8c65');paper.addColorStop(.48,'#ffe6be');
 paper.addColorStop(1,side>0?'#fff5da':'#f2cf9d');
 ctx.fillStyle=paper;ctx.fill();ctx.lineWidth=.65;ctx.strokeStyle='#b88359';ctx.stroke();
 ctx.restore();
}

// Online avatar format: one idle row and four directional walk rows.
const sheetNames=who=>[who+'-idle_4dir.png',who+'-walk_4dir.png'];
const directions=['south','east','west','north'];
export function sheetFrame(facing,walkMs){
 const direction=directions.indexOf(facing);
 if(walkMs===null)return {row:0,column:direction};
 const step=walkMs*6/1000;
 return {row:direction,column:Math.floor(step)%4};
}

// The preloader, renderer and release pack share the same per-theme filename set.
export function themeCastFileNames(id){
 const names=new Set(['ink','peach'].flatMap(who=>[
  'sit',...extra[who]
 ].map(state=>who+'-'+castAssetState(id,who,state)+'.webp')));
 for(const who of ['ink','peach'])for(const name of sheetNames(who))names.add(name);
 // Preserve legacy HTTP URLs without preloading or displaying the retired art.
 for(const who of ['ink','peach'])names.add(who+'-cat-reach.webp');
 if(id==='modern')names.add('ink-read-motion.webp');
 names.add('ink-play-motion.webp');
 names.add('peach-play-motion.webp');
 // Legacy classic URLs remain public contracts and resolve to the active PNG/WebP action.
 if(id==='classic')for(const name of ['ink-drink','ink-eat','peach-eat','ink-fridge-eat','peach-fridge-eat'])names.add(name+'.webp');
 return names;
}

// Validate before changing the room's visible style. Do not silently borrow
// classic character art or classic paired/bed composites for an incomplete skin.
export function hasCompleteCast(id){
 if(id==='classic')return true;
 if(!Object.hasOwn(castMotion,id))return false;
 const owns=url=>skinAsset(id,url).startsWith('/paint/skins/'+id+'/');
 return [...themeCastFileNames(id)].every(name=>owns('/paint/people/'+name))&&
  [napPairFrame.src,...['empty','peach','ink','both'].map(who=>'/paint/bed-'+who+'.png')].every(owns);
}

export function createPerson(kind){
 let who=kind==='agent'?'ink':'peach';
 const el=document.createElement('div');
 el.className='person-raster';
 el.dataset.skin='classic';
 el.setAttribute('aria-hidden','true');
 el.dataset.who=who;el.dataset.role=kind;
 // No temporary default costume while the first complete cast decodes.
 el.style.visibility='hidden';
 const pictures=new Map();
 const canvas=document.createElement('canvas');
 canvas.width=256;canvas.height=360;canvas.className='person-motion';
 canvas.hidden=true;el.append(canvas);
 const ctx=canvas.getContext('2d');
 let cachedMotion='',sheetImages=[null,null],readingAtlas=null,playAtlas=null;
 const steam=document.createElement('i');
 steam.className='tea-steam';el.append(steam);
 let last=null,lastArgs={},currentSkin='classic',committed=null,wanted=null,generation=0,inFlight=null;
 const keyOf=(skin,role)=>skin+':'+role;
 function setSkin(id){
  return setCast({skin:id,who:wanted?.who??who});
 }
 function setCast(selection){
  const {skin:id,who:nextWho}=selection??{};
  if(!isSkin(id)||!Object.hasOwn(extra,nextWho))return Promise.resolve(false);
  const key=keyOf(id,nextWho);
  if(wanted?.key===key&&inFlight)return inFlight;
  const ticket=++generation;
  wanted={skin:id,who:nextWho,key};
  if(committed===key){
   inFlight=null;delete el.dataset.castPending;delete el.dataset.castError;
   el.style.visibility='';return Promise.resolve(true);
  }
  el.dataset.castPending=key;delete el.dataset.castError;
  const refresh=()=>{cachedMotion='';render(lastArgs);};
  // Keep role ownership separate from artwork. A failed new cast never
  // silently becomes the old role or classic fallback.
  const failed=()=>{
   if(ticket===generation){
    inFlight=null;delete el.dataset.castPending;
    el.dataset.castError=key;el.style.visibility='hidden';
   }
   return false;
  };
  const owned=name=>hasSkinFile(id,'people/'+name);
  const url=name=>skinAsset(id,'/paint/people/'+name);
  const expected=id==='classic'?'/paint/people/':'/paint/skins/'+id+'/people/';
  const names=[...new Set(['sit',...extra[nextWho]])];
  const required=names.map(state=>nextWho+'-'+castAssetState(id,nextWho,state)+'.webp').concat(sheetNames(nextWho));
  if(required.some(name=>!owned(name)||!url(name).startsWith(expected)))return Promise.resolve(failed());
  const decode=img=>img.complete&&img.naturalWidth?Promise.resolve():img.decode();
  const incoming=new Map();
  for(const state of names){
   const img=new Image();img.alt='';img.draggable=false;
   img.dataset.frame=state;img.className='person-frame';
   if(/^(pet|tease)-cat-[0-2]$/.test(state))img.className+=' cat-cel';
   img.src=url(nextWho+'-'+castAssetState(id,nextWho,state)+'.webp');incoming.set(state,img);
  }
  const sheets=sheetNames(nextWho).map(name=>{
   const image=new Image();image.src=url(name);return image;
  });
  const movement=sheets.map((image,index)=>decode(image).then(()=>{
   if(!validDirectionalImage(sheetNames(nextWho)[index],image.naturalWidth,image.naturalHeight))throw Error('Invalid directional sheet');
  }));
  let readLoaded=null,playLoaded=null;
  const optional=(name,save)=>{
   if(!owned(name)||!url(name).startsWith(expected))return;
   const image=new Image();image.src=url(name);
   void decode(image).then(()=>{
    save(image);
    if(committed===key){readingAtlas=readLoaded;playAtlas=playLoaded;refresh();}
   },()=>{});
  };
  if(id==='modern'&&nextWho==='ink')optional('ink-read-motion.webp',i=>{readLoaded=i;});
  optional(nextWho+'-play-motion.webp',i=>{if(i.naturalWidth===256&&i.naturalHeight===1080)playLoaded=i;});
  // Commit all mandatory render resources in one synchronous transaction.
  // Any superseded request resolves false without mutating the current cast.
  inFlight=Promise.all([...incoming.values()].map(decode).concat(movement)).then(()=>{
   if(ticket!==generation)return false;
   for(const node of pictures.values())node.remove();
   pictures.clear();
   for(const [state,node] of incoming){pictures.set(state,node);el.insertBefore(node,canvas);}
   sheetImages=sheets;readingAtlas=readLoaded;playAtlas=playLoaded;
   currentSkin=id;who=nextWho;committed=key;inFlight=null;
   el.dataset.skin=id;el.dataset.who=who;delete el.dataset.castPending;delete el.dataset.castError;
   el.style.visibility='';last=null;refresh();return true;
  },failed);
  return inFlight;
 }
 function render(args){
  lastArgs=args;
  const {facing='south',gait=null,pose='idle',weight=0,phase=0,dynamic=false,y=365}=args;
  const yaw=facing==='west'?'east':facing;
  const anatomy=castMotion[currentSkin]?.[who];
  const walking=gait!==null&&pose==='idle';
  const p=walking?((gait%fullCycle)+fullCycle)%fullCycle:0;
  const ready=state=>pictures.get(state)?.complete&&pictures.get(state).naturalWidth>0;
  const fridgeState=pose==='reach'&&facing==='west'&&ready('fridge-reach')?'fridge-reach':null;
  const foodState=pose==='eat'&&ready(mealFrame(phase))?mealFrame(phase):null;
  const teaState=pose==='drink'&&ready(teaFrame(phase))?teaFrame(phase):null;

  const deskState=dynamic&&(pose==='type'||pose==='desk-play')&&Math.sin(phase)>.05&&ready(pose+'-alt')?pose+'-alt':null;
  const jog=pose==='run'?jogFrame(phase,anatomy?.run):null;
  // Authored modern/vintage teasing low cel hangs below the middle perch; use the two reachable illustrated swings.
  const catSequence=pose==='tease-cat'&&currentSkin!=='classic'?[0,2,0,2]:[0,1,2,1];
  const catCel=dynamic?catSequence[Math.min(3,Math.floor((((phase%fullCycle)+fullCycle)%fullCycle)/fullCycle*4))]:0;
  const catGesture=['pet-cat','tease-cat'].includes(pose)&&ready(pose+'-'+catCel)?pose+'-'+catCel:null;
  const actionState=(jog&&ready(jog)?jog:null)||catGesture||teaState||fridgeState||foodState||deskState||pose;
  const hasAction=Object.hasOwn(actionDirection,pose)&&weight>=.48&&ready(actionState);
  const frontSeat=['sit','play','drink','watch','read','nap'].includes(pose)&&weight>=.48;
  const lie=pose==='lie', lying=lie&&weight>=.5;
  // Movement is now exclusively the user-supplied four-direction sheets.
  const state=hasAction?actionState:frontSeat?'sit':'movement';
  const height=lying?84:characterScale(y,who);
  // Classic owner artwork sits 9 world pixels to the right of its former
  // visual mark. Ease with pose weight; room route, seat and hitbox stay put.
  const deskSeatX=currentSkin==='classic'&&who==='peach'&&['type','desk-play'].includes(pose)
   ?9*Math.max(0,Math.min(1,weight)):0;
  el.style.translate=deskSeatX?deskSeatX/(256/318*height)*100+'% 0':'';
  const group=el.parentElement?.parentElement;
  if(group){
   group.style.setProperty('--actor-height',height/550*100+'%');
   group.style.setProperty('--actor-width',(lying?70:256/318*height)/1160*100+'%');
  }
  const readTime=state==='read'&&dynamic?turnProgress(phase):0;
  // Three authored poses: steady grip, pinched lifted leaf, and hand settling the leaf.
  const readingCel=readingAtlas&&readTime>0&&readTime<1?(readTime<.22?2:readTime<.70?1:2):0;
  const authoredGame=pose==='play';
  const gameCel=authoredGame&&dynamic&&playAtlas?playCel(phase):0;
  el.dataset.frame=state==='read'&&dynamic?(readingAtlas?(['read','read-lift','read-settle'][readingCel]):readFrame(phase)):authoredGame&&dynamic&&playAtlas&&state==='play'?['play','play-button','play-stick'][gameCel]:state;
  el.dataset.mirror=String(hasAction?Boolean(fridgeState)||Boolean(catGesture&&facing==='west')||actionDirection[pose]==='west':!frontSeat&&facing==='west');
  el.dataset.lie=String(lying);
  el.dataset.headScale=String(pose==='nap'&&weight>=.99?(anatomy?.napHead??napHeadScale[who]):1);
  const animated=Boolean(!catGesture&&ctx&&(dynamic||pose==='nap'||catGesture)&&!walking&&!lying&&layered.has(pose)&&(!authoredGame||playAtlas)&&ready(state)&&(weight>=.99||pose==='idle'));
  const wantsSheet=Boolean(ctx&&!hasAction&&!frontSeat&&!lying);
  // Never show the retired legacy WebP walk/idle silhouette while the modern
  // sheets are loading or failed. Keep the new directional idle if only the
  // walking atlas is not yet ready; otherwise show a pending canvas.
  const useWalk=wantsSheet&&walking&&Boolean(sheetImages[1]);
  const sheet=wantsSheet&&(useWalk?sheetImages[1]:sheetImages[0]);
  const useSheet=Boolean(sheet);
  if(useSheet){
   const {row,column}=sheetFrame(facing,useWalk?(args.walkMs??0):null);
   const key=(useWalk?'walk':walking?'walk-await-idle':'idle')+'-'+facing+'-'+column;
   if(cachedMotion!==key){
    ctx.clearRect(0,0,256,360);
    ctx.imageSmoothingQuality='high';
    // Match the 318px body and y=338 foot anchor of furniture poses.
    ctx.drawImage(sheet,column*832,row*1120,832,1120,8,20,240,324);
    cachedMotion=key;
   }
  el.dataset.frame=key;
   el.dataset.mirror='false';
  }
  if(wantsSheet&&!useSheet){
   if(cachedMotion!=='movement-loading'){ctx.clearRect(0,0,256,360);cachedMotion='movement-loading';}
   el.dataset.frame='movement-loading';el.dataset.mirror='false';
  }
  el.dataset.motionSource=wantsSheet?(useWalk?'sheet-walk':useSheet?'sheet-idle':'loading'):'action';
  canvas.hidden=!(animated||wantsSheet);
  el.toggleAttribute('data-layered',Boolean(animated||wantsSheet));
  if(animated&&!wantsSheet){
   const angular=((phase%fullCycle)+fullCycle)%fullCycle;
   const tick=Math.round(angular*22);
   const key=authoredGame?state+':play:'+gameCel:state+':'+pose+':'+tick+':'+readingCel;
   if(key!==cachedMotion){
    if(authoredGame&&playAtlas){
      ctx.clearRect(0,0,256,360);
      ctx.drawImage(playAtlas,0,360*gameCel,256,360,0,0,256,360);
     }
     else if(pose==='read'&&readingAtlas){
     ctx.clearRect(0,0,256,360);
     ctx.drawImage(readingAtlas,0,360*readingCel,256,360,0,0,256,360);
    }
    else if(pose==='read')paintReading(ctx,pictures.get(state),phase,who,anatomy?.book);
    else paintMotion(ctx,pictures.get(state),pose,tick/22,who,anatomy?.napHead);
    cachedMotion=key;
   }
  }
  el.toggleAttribute('data-cat-cel',Boolean(catGesture&&hasAction));
  if(state!==last){
   if(last)pictures.get(last)?.removeAttribute('data-active');
   pictures.get(state)?.setAttribute('data-active','true');
   last=state;
  }
  // The only rhythmic motion during a walk is small rise/fall; sprite poses move limbs, not the whole actor left/right.
  el.style.setProperty('--gait-y',walking?-Math.abs((yaw==='south'||yaw==='north')?Math.cos(p):Math.sin(p))*1.2+'px':'0px');
  const leaning=(pose==='reach'?-.035:pose==='type'?-.012:0)*weight;
  el.style.setProperty('--action-lean',leaning+(pose==='type'?Math.sin(phase)*.005*weight:0)+'rad');
  steam.toggleAttribute('data-visible',pose==='drink'&&weight>.75&&!teaState);
 }
 setSkin('classic');
 return {el,render,setSkin,setCast};
}
