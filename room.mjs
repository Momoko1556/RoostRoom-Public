import {isSkin,normalizeSkin} from './public/skins.js';
import {isCast,normalizeCast,resolveCast} from './public/character-profiles.js';
import { randomUUID } from 'node:crypto';
import {statSync} from 'node:fs';
import {affectionFor,affectionGeometry,affectionLabels,isAffection} from './public/handhold-pairs.js';
import {spots,walkable,furnitureSeat,route} from './public/layout.js';
import {trajectory,POSE_MS} from './public/motion.js';
export {spots};
const known=Object.keys(spots);
const clean = (s,n=500)=>typeof s==='string'?s.trim().slice(0,n):'';
const clamp = x=>Math.max(0,Math.min(100,x));
const validPosition=walkable;
const positionOf = spot=>{const [x,y]=spots[spot]??spots.door; return {x,y}};
const nearestSpot = (x,y)=>known.reduce((best,key)=>{
 const [a,b]=spots[key], [c,d]=spots[best];
 return (a-x)**2+(b-y)**2<(c-x)**2+(d-y)**2?key:best;
},'door');
const place = (s,spot,position=positionOf(spot),pose='standing')=>{
 s.player=spot;s.playerPosition=position;s.playerPose=pose;s.playerAction=null;s.playerActionUntil=null;s.playerFoodChoice=null;
};
const actionSpots={type:'desk',drink:'tea',play:'tv',watch:'sofa',reach:'fridge',sit:'sofa',lie:'bed',nap:'sofa',read:'sofa','desk-play':'desk',eat:'fridge',run:'treadmill','pet-cat':'cat','tease-cat':'cat','hold-hands':'window',hug:'window',kiss:'window',lift:'window'};
const actionMs={type:7500,drink:4000,play:7500,reach:3500,'desk-play':9000,eat:5500,run:9000,'pet-cat':4500,'tease-cat':5000};
const validAction=(spot,action)=>typeof action==='string'&&Object.hasOwn(actionSpots,action)&&(actionSpots[action]===spot||action==='watch'&&spot==='tv');
const sharedActions={sofa:['sit','watch','read','nap'],bed:['lie'],tea:['drink']};
const sharedLabels={sit:'沙发休息',watch:'看电视',read:'阅读',nap:'小睡',lie:'躺下休息',drink:'喝茶'};
const affectionReady=(s,action)=>{
 const def=affectionFor(resolveCast(s.room.ownerCast,s.room.skin,'player'),resolveCast(s.room.agentCast,s.room.skin,'agent'),action);
 try{return def&&Object.values(affectionGeometry(def).floor).every(p=>walkable(p.x,p.y))&&statSync(new URL('./public/'+def.file,import.meta.url)).isFile()?def:null;}catch{return null;}
};
export const affectionAsset=(s,action)=>affectionReady(s,action);
const pairAction=s=>s.pair?.action??'hold-hands'; // old saved handhold pairs retain their meaning
const clearPair=s=>{if(!s.pair)return;s.pair=null;if(isAffection(s.playerAction)){s.playerAction=null;s.playerActionUntil=null;}if(isAffection(s.intent?.action))s.intent=null;};
const reverseShared=(s,spot,action)=>Boolean(sharedActions[spot]?.includes(action)||(spot==='window'&&isAffection(action)&&affectionReady(s,action)));
const reverseLabel=action=>affectionLabels[action]??sharedLabels[action];
const cancelAffectionRequest=(e,now)=>{e.response={status:'cancelled',at:now};if(e.wake==='pending')e.wake='cancelled';};
const cancelPendingAffection=(s,now)=>{
 for(const e of s.events)if(e.kind==='invite'&&isAffection(e.action)&&!e.response)cancelAffectionRequest(e,now);
 if(isAffection(s.agentInvitation?.action))s.agentInvitation=null;
};
const startAffection=(s,action,id,until)=>{
 const def=affectionReady(s,action);
 place(s,'window',{...affectionGeometry(def).floor.player});s.playerAction=action;
 s.pair={id,action,until,signature:def.signature};
};
const ordinaryCycle=[
 {spot:'sofa',action:'read',ms:14500},
 {spot:'tea',action:'drink',ms:10500},
 {spot:'tv',action:'play',ms:12500},
 {spot:'bed',action:'lie',ms:18000},
 {spot:'desk',action:'desk-play',ms:13000},
 {spot:'treadmill',action:'run',ms:actionMs.run,arrival:true},
 {spot:'cat',action:'tease-cat',ms:actionMs['tease-cat'],arrival:true},
 {spot:'cat',action:'pet-cat',ms:actionMs['pet-cat'],arrival:true},
];
const initialWait=10000, quietGap=4000;
const loungeSpots=new Set(['sofa','tea','tv']);
const routineConflict=(s,spot)=>spot!=='window'&&!!s.playerAction&&
 (s.player===spot||loungeSpots.has(spot)&&loungeSpots.has(s.player));
const routineCanRun=s=>s.needs.energy>=72&&s.needs.food>=65;
const routineCanCat=(s,now,action)=>s.cat.perch==='middle'&&catReady(s,now,action);
const ordinaryState=now=>({index:0,next:now+initialWait,active:null,blocked:false});
function ordinary(s,now,blocked){
 const r=s.ordinary??=ordinaryState(now);
 if(blocked){
  r.active=null;r.blocked=true;return null;
 }
 if(r.blocked){
  r.blocked=false;r.next=now+quietGap;
  return null;
 }
 if(r.active){
  const conflict=routineConflict(s,r.active.spot);
  const switchedOff=r.active.spot==='tv'&&!s.fixtures.tv;
  const a=r.active;
  const noEnergy=a.action==='run'&&!routineCanRun(s);
  const noCat=a.arrive!=null&&isCatAction(a.action)&&!a.applied&&!routineCanCat(s,now,a.action);
  if(!a.action||a.until<=now||conflict||switchedOff||noEnergy||noCat){
   r.active=null;r.next=now+quietGap;
  }else if(a.arrive!=null&&!a.applied&&a.arrive<=now){
   if(isCatAction(a.action))reactCat(s,a.action,'agent',now);
   a.applied=true;a.started=now;
   a.until=now+actionMs[a.action];
  }
  return r.active;
 }
 if(r.next>now)return null;
 for(let attempt=0;attempt<ordinaryCycle.length;attempt++){
  const choice=ordinaryCycle[r.index++%ordinaryCycle.length];
  if(routineConflict(s,choice.spot)||
     (choice.spot==='tv'&&!s.fixtures.tv)||
     (choice.action==='run'&&!routineCanRun(s))||
     (isCatAction(choice.action)&&!routineCanCat(s,now,choice.action)))continue;
  r.active={spot:choice.spot,action:choice.action,until:now+choice.ms};
  if(choice.arrival){
   const from=furnitureSeat(s.avatar,s.avatarAction,'agent')?.floor??positionOf(s.avatar);
   const to=furnitureSeat(choice.spot,choice.action,'agent')?.floor??positionOf(choice.spot);
   const walk=trajectory(route(from,to)).duration;
   if(!Number.isFinite(walk)){r.active=null;continue;}
   const arrive=now+Math.ceil(walk)+(walk>5?(s.avatarAction?2:1)*POSE_MS:0);
   Object.assign(r.active,{arrive,until:arrive+choice.ms,applied:false});
   // Only reserve an already awake middle-perch cat; never wake or teleport it.
   if(isCatAction(choice.action))s.cat.until=Math.max(s.cat.until,arrive+choice.ms);
  }
  return r.active;
 }
 r.next=now+quietGap;
 return null;
}
const legacyAction={desk:'type',tea:'drink',sofa:'sit',bed:'lie',tv:'watch',fridge:'eat'};
const seatedSpots=new Set(['sofa','bed','tv']);
const sitOrLie=(spot)=>spot==='bed'?'lie':spot==='tv'?'watch':'sit';
const exclusive=new Set(['desk','fridge','treadmill']);
const occupiedByPlayer=s=>exclusive.has(s.player)&&!!s.playerAction?s.player:null;
// Autonomous treadmills are free until the resident actually begins exercising.
// Explicit intents and already active actions keep the existing exclusive lock.
const approachingOrdinaryRun=s=>{
 const a=s.ordinary?.active;
 return !s.intent&&!s.care&&s.job?.phase!=='working'&&s.avatar==='treadmill'&&s.avatarAction==='run'&&
  a?.spot==='treadmill'&&a.action==='run'&&Number.isFinite(a.arrive)&&a.applied===false;
};
const occupiedByAgent=(s,spot)=>s.avatar===spot&&!!s.avatarAction&&!(spot==='treadmill'&&approachingOrdinaryRun(s));
export const fridgeFoods=Object.freeze([
 Object.freeze({id:'pastry',label:'点心'}),
]);
const fridgeIdleMs=25000;
const fixtureState=s=>({tv:s.fixtures?.tv===true,lamp:s.fixtures?.lamp!==false,fridge:s.fixtures?.fridge===true});
const catPerches=['lower','middle','upper'];
const catActions=['watch','groom','sleep','play','purr','hop'];
const catCycle=[
 ['middle','watch',10000],['upper','hop',1400],['upper','watch',6000],
 ['middle','hop',1400],['middle','groom',7600],['middle','play',9000],
 ['lower','hop',1400],['lower','sleep',19000],['middle','hop',1400]
];
const isCatAction=action=>action==='pet-cat'||action==='tease-cat';
const createCat=now=>({perch:'middle',action:'watch',until:now+10000,index:0,cooldown:0,lastReaction:null});
function settleCat(s,now){
 const c=s.cat;
 if(!c||!catPerches.includes(c.perch)||!catActions.includes(c.action)||!Number.isFinite(c.until)){
  s.cat=createCat(now);return;
 }
 // v087 could store an upper nap. Resume at the ordinary first downward hop,
 // not at a lower position, even when the room is reopened after a long pause.
 let index;
 if(c.perch==='upper'&&c.action==='sleep')index=3;
 else{
  if(c.until>now)return;
  const matches=([p,a])=>p===c.perch&&a===c.action;
  const current=catCycle[c.index]&&matches(catCycle[c.index])?c.index:catCycle.findIndex(matches);
  if(c.action==='purr'||c.action==='play'&&c.lastReaction?.at+5000===c.until){
   const route={lower:8,middle:0,upper:2};
   index=route[c.perch];
  }else{
   const fallback={lower:8,middle:0,upper:2};
   index=(current<0?fallback[c.perch]:(current+1)%catCycle.length);
  }
 }
 // Advance one visible phase per tick, including a descent after a skipped poll.
 const [perch,action,ms]=catCycle[index];
 s.cat={...c,perch,action,until:now+ms,index};
}
function callCat(s,now){
 const cat=s.cat;
 if(cat.cooldown>now)return;
 // Travel is animated by the client. Reserve the middle pad for the approach.
 Object.assign(cat,{perch:'middle',action:'watch',index:0,until:now+18000});
}
const catReady=(s,now,action)=>s.cat.action!=='sleep'&&s.cat.action!=='hop'&&!(s.cat.cooldown>now)&&
 (action!=='pet-cat'||s.cat.perch==='middle');
function reactCat(s,action,by,now){
 s.cat={...s.cat,perch:'middle',index:0,action:action==='pet-cat'?'purr':'play',
        until:now+actionMs[action],cooldown:now+9000,lastReaction:{by,action,at:now}};
}
const bindFields = ['adapter','thread','agent'];
const initialNeeds={energy:82,food:74,mood:85};
const displayStats=n=>Object.fromEntries(Object.entries(n).map(([k,v])=>[k,Math.round(v)]));
function advanceStats(n,action,minutes){
 if(minutes<=0)return;
 const energyRate={lie:4,nap:2,sit:.6,run:-12}[action]??-.42;
 const moodRate={watch:3,play:3,drink:3,read:2,'pet-cat':6,'tease-cat':6,run:4}[action]??-.24;
 n.energy=clamp(n.energy+minutes*energyRate);
 n.food=clamp(n.food-minutes*(action==='run'?4:.38));
 n.mood=clamp(n.mood+minutes*moodRate);
}
export function create(now=Date.now()) {
 return {version:1, revision:0, needs:{...initialNeeds}, stamp:now,
 room:{name:'春日客厅',agent:'墨渊',owner:'桃子',theme:'winter',skin:'classic',agentCast:'theme-ink',ownerCast:'theme-peach',art:''}, avatar:'window', player:'door',playerPosition:positionOf('door'),playerPose:'standing',playerAction:null,playerActionUntil:null,
 fixtures:{tv:false,lamp:true,fridge:false},fridgeOpenUntil:null,playerFoodChoice:null,ordinary:ordinaryState(now),cat:createCat(now),intent:null,binding:null,job:null, activity:'idle', events:[], messages:[]};
}
// Local care uses the same destinations and poses as explicit commands.
// A trip does not replenish a need until the resident reaches the furniture.
const careRules=[
 {need:'energy',target:82,spot:'bed',action:'lie',duration:45000},
 {need:'food',target:84,spot:'fridge',action:'eat',duration:8000},
 {need:'mood',target:85,spot:'tv',action:'watch',duration:22000}
];
function planCare(s,now,occupied){
 if(s.intent||s.job?.phase==='working'){s.care=null;return null;}
 const current=s.care;
 const tvOff=current?.spot==='tv'&&!s.fixtures.tv;
 if(current&&current.until>now&&!tvOff)return current;
 s.care=null;
 // Urgent needs interrupt leisure. Otherwise wait for a natural break.
 const r=s.ordinary??=ordinaryState(now);
 const ready=!r.blocked&&!r.active&&now>=r.next;
 const limit=ready?80:55;
 const rule=tvOff?careRules[2]:careRules
  .filter(item=>s.needs[item.need]<=limit)
  .sort((a,b)=>s.needs[a.need]-s.needs[b.need])[0];
 if(!rule)return null;
 const {need,target,duration}=rule;
 let {spot,action}=rule;
 if(need==='energy'&&routineConflict(s,'bed')){
  spot='sofa';action='nap';
 }
 if(need==='mood'&&routineConflict(s,'tv')){
  spot='desk';action='desk-play';
 }else if(need==='mood'&&tvOff){
  spot='sofa';action='read';
 }
 if(occupied===spot)return {spot,action,need,target,waiting:true};
 const from=furnitureSeat(s.avatar,s.avatarAction,'agent')?.floor??positionOf(s.avatar);
 const to=furnitureSeat(spot,action,'agent')?.floor??positionOf(spot);
 const walk=trajectory(route(from,to)).duration;
 const arrive=now+Math.ceil(walk)+(walk>0&&s.avatarAction?2:1)*POSE_MS;
 return s.care={need,spot,action,initial:s.needs[need],target,arrive,until:arrive+duration};
}
export function settle(s,now,before=s.stamp) {
 settleCat(s,now);
 if(s.onlineAway){s.care=null;s.intent=null;s.agentInvitation=null;if(s.pair)clearPair(s);if(s.ordinary)s.ordinary.active=null;s.avatar='door';s.avatarAction=null;}
 for(const e of s.events)if(e.kind==='invite'&&isAffection(e.action)&&!e.response&&now-e.at>120000)cancelAffectionRequest(e,now);
 if(s.agentInvitation&&(s.agentInvitation.until<=now||!s.binding||!bindFields.every(k=>s.binding[k]===s.agentInvitation[k])||s.job?.phase==='working'||!reverseShared(s,s.agentInvitation.spot,s.agentInvitation.action)||(isAffection(s.agentInvitation.action)&&s.agentInvitation.signature!==affectionReady(s,s.agentInvitation.action)?.signature&&!(s.agentInvitation.action==='hold-hands'&&!s.agentInvitation.signature))))s.agentInvitation=null;
 if(s.pair&&(s.pair.until<=now||s.job?.phase==='working'||!s.binding||!s.pair.signature||affectionReady(s,pairAction(s))?.signature!==s.pair.signature||s.playerAction!==pairAction(s)||s.intent?.action!==pairAction(s)))clearPair(s);
 const dt=Math.min(360,Math.max(0,(now-before)/60000));
 const n=s.needs, at=s.avatar, priorOrdinary=s.ordinary?.active;
 // Retire obsolete player needs from earlier saves; preserve all actions and receipts.
 for(const key of ['playerEnergy','playerFood','playerMood','playerNeeds','playerOnline'])delete s[key];
 if(s.care){
  const {need,arrive,until,initial,target}=s.care;
  const progress=Math.max(0,Math.min(1,(now-arrive)/(until-arrive)));
  const loss={energy:.42,food:.38,mood:.24};
  for(const key of Object.keys(loss)){
   if(key===need)n[key]=clamp(initial+(target-initial)*progress-loss[key]*Math.max(0,now-until)/60000);
   else n[key]=clamp(n[key]-dt*loss[key]);
  }
  s.stamp=now;
 }else if(dt>=1/600) {
  // An expired ordinary visit cannot earn hours of room recovery across a long pause.
  const end=priorOrdinary?.until??s.intent?.until??now;
  const idleTime=Math.min(dt,Math.max(0,(now-end)/60000));
  let locationTime=dt-idleTime;
  if(priorOrdinary?.arrive!=null){
   // The avatar action is exposed during approach so the renderer can walk.
   // Count only observed, actually started leisure; never retro-credit a skipped visit.
   locationTime=priorOrdinary.applied?Math.min(dt,Math.max(0,(Math.min(now,end)-Math.max(before,priorOrdinary.started??priorOrdinary.arrive))/60000)):0;
  }
  advanceStats(n,s.avatarAction,locationTime);
  advanceStats(n,null,dt-locationTime);
  s.stamp=now;
 }
 if(Number.isFinite(s.playerActionUntil)&&s.playerActionUntil<=now){
  if(s.player==='tea'&&s.playerAction==='drink'){
   place(s,'sofa',positionOf('sofa'),'resting');s.playerAction='sit';
  }else{s.playerAction=null;s.playerActionUntil=null;s.playerFoodChoice=null;}
 }
 const job=s.job;
 if(job?.phase==='working'&&job.until<=now) s.job={...job,phase:'unknown'};
 const playerFixture=occupiedByPlayer(s);
 const work=s.job?.phase==='working';
 // Let a finite owner action finish in place; pause the Agent intent clock while it cannot run.
 if(s.intent){
  const i=s.intent;
  const blocked=work||(exclusive.has(i.spot)&&i.spot===playerFixture);
  if(i.remaining==null&&i.until<=now)s.intent=null;
  else if(blocked&&i.remaining==null){
   // An interrupted approach must start from the new location, not its old arrival clock.
   if((i.action==='run'||isCatAction(i.action))&&i.arrive>now)delete i.arrive;
   i.remaining=i.until-now;i.until=null;
  }else if(!blocked&&i.remaining!=null){
   i.until=now+i.remaining;delete i.remaining;
  }
 }
 const timed=s.intent&&(s.intent.action==='run'||isCatAction(s.intent.action))?s.intent:null;
 if(timed&&!work&&timed.remaining==null&&timed.arrive==null){
  const from=furnitureSeat(at,s.avatarAction,'agent')?.floor??positionOf(at);
  const to=furnitureSeat(timed.spot,timed.action,'agent')?.floor??positionOf(timed.spot);
  const walk=trajectory(route(from,to)).duration;
  timed.arrive=now+Math.ceil(walk)+(walk>5?(s.avatarAction?2:1)*POSE_MS:0);
  timed.until=timed.arrive+actionMs[timed.action];
  if(isCatAction(timed.action))callCat(s,now);
 }

 s.fixtures=fixtureState(s);
 if(s.fixtures.fridge&&(!Number.isFinite(s.fridgeOpenUntil)||s.fridgeOpenUntil<=now)){
  s.fixtures.fridge=false;s.fridgeOpenUntil=null;
 }
 if(!work&&s.intent&&isCatAction(s.intent.action)&&!s.intent.applied&&s.intent.arrive<=now){
  if(catReady(s,now,s.intent.action)){
   reactCat(s,s.intent.action,'agent',now);s.intent.applied=true;
  }else{s.intent=null;}
 }
 if(s.onlineAway){s.avatar='door';s.avatarAction=null;s.avatarWaitingFor=null;s.avatarQueuedFor=null;s.activity='away';return s;}
 const care=planCare(s,now,playerFixture);
 const leisure=ordinary(s,now,!!(work||s.intent||care));
 const desired=(work?'desk':null)??s.intent?.spot??care?.spot??leisure?.spot??'window';
 s.avatarWaitingFor=desired===playerFixture?desired:null;
 s.avatarQueuedFor=s.intent?.remaining!=null?s.intent.spot:null;
 s.avatar=s.avatarWaitingFor?'window':desired;
 if(s.avatar==='tv'&&at!=='tv')s.fixtures.tv=true;
 const activeIntent=!work&&s.intent?.spot===s.avatar?s.intent:null;
 if(activeIntent?.action&&!activeIntent.applied&&!isCatAction(activeIntent.action)){
  activeIntent.applied=true;
  if((activeIntent.action==='eat'||(!activeIntent.action&&activeIntent.spot==='fridge')))n.food=clamp(n.food+18);
  if(activeIntent.action==='desk-play')n.mood=clamp(n.mood+10);
  if(activeIntent.action==='watch'||activeIntent.spot==='tv')s.fixtures.tv=true;
 }
 const proposedAction=s.avatarWaitingFor?null:work?'type':(activeIntent?(activeIntent.action??legacyAction[s.avatar]):(care?.action??leisure?.action))??null;
 s.avatarAction=['watch','play'].includes(proposedAction)&&!s.fixtures.tv?'sit':proposedAction;
 s.activity=work?'working':s.intent?'intent':(care||leisure?.action)?'routine':'idle';
 return s;
}
function requireThat(p,m){if(!p)throw new Error(m)}
const add=(s,list,row)=>{s[list].push(row); if(s[list].length>150)s[list].shift();};
export function apply(s,input,now=Date.now()) {
 requireThat(input&&typeof input==='object'&&!Array.isArray(input),'动作格式不正确');
 if(input.kind==='customize'&&Object.hasOwn(input,'skin'))requireThat(isSkin(input.skin),'不支持的房间风格');
 if(input.kind==='customize')for(const k of ['agentCast','ownerCast'])if(Object.hasOwn(input,k))requireThat(isCast(input[k]),'不支持的角色外观');
 const id=clean(input.id,96)||randomUUID();
 if(s.events.some(e=>e.id===id)||(input.kind==='interact'&&input.action==='eat'&&s.playerMealIds?.includes(id))||(['interact','intent'].includes(input.kind)&&isCatAction(input.action)&&s.catInteractionIds?.includes(id)))return s;
 settle(s,now);
 let entry={id,kind:input.kind,at:now}; const b=s.binding;
 const thread=clean(input.thread,128);
 const verifyBinding=()=>requireThat(b&&b.thread===thread&&b.adapter===input.adapter&&b.agent===input.agent,'会话绑定不匹配');
 switch(input.kind) {
 case 'bind':{
   const next=Object.fromEntries(bindFields.map(k=>[k,clean(input[k],128)]));
   requireThat(bindFields.every(k=>next[k]),'缺少适配器、会话或角色');
   // An existing adapter may reconnect during work; only a new binding resets its state.
   if(!b||!bindFields.every(k=>b[k]===next[k])){
    cancelPendingAffection(s,now);s.binding=next;s.job=null;s.intent=null;
   }
   break;
 }
 case 'unbind':cancelPendingAffection(s,now);s.binding=null;s.job=null;s.intent=null;break;
 case 'codex-pause':{
   requireThat(b?.wakeId&&typeof input.paused==='boolean','未启用 Agent 房间回复');
   b.paused=input.paused;
   if(b.paused)for(const e of s.events)if(e.wakeId===b.wakeId&&e.wake==='pending')e.wake='cancelled';
   s.wakeError=null;
   break;
 }
 case 'codex-mode':{
   verifyBinding();
   requireThat(b.adapter==='Codex'&&typeof input.enabled==='boolean','请先绑定 Codex');
   b.paused=false;
   if(input.enabled)b.wakeId??=randomUUID();
   else delete b.wakeId;
   s.wakeError=null;
   break;
 }
 case 'invite-mode':{
   verifyBinding();
   requireThat(typeof input.enabled==='boolean','请指定邀请模式');
   b.autoInvite=input.enabled;
   break;
 }
 case 'job':{
   verifyBinding(); const jobId=clean(input.jobId,96);
   requireThat(jobId&&['working','finished','failed'].includes(input.phase),'工作格式不正确');
   requireThat(input.phase==='working'||s.job?.id===jobId,'找不到匹配的工作');
   requireThat(input.phase!=='working'||!s.job||s.job.id!==jobId||['unknown','working'].includes(s.job.phase),'任务已结束');
   if(input.operation==='start')requireThat(s.job?.phase!=='working','已有任务正在执行');
   if(input.operation==='renew'){
    requireThat(s.job?.id===jobId&&s.job.phase==='working'&&s.job.mcp,'任务已停止');
    s.job.until=now+45000;
    s.revision++;
    return s;
   }
   if(input.operation==='end')requireThat(s.job?.mcp&&s.job.id===jobId&&['working','unknown'].includes(s.job.phase),'找不到对应的 MCP 任务');
   if(input.phase==='working')cancelPendingAffection(s,now);
   s.job={id:jobId,...(input.operation==='start'?{mcp:true}:{}),label:clean(input.label,80)||s.job?.label||'正在处理任务',phase:input.phase,until:now+45000};break;
 }
 case 'intent':{
   verifyBinding();requireThat(known.includes(input.spot),'目标不存在');
   const action=input.action;
   requireThat(action===undefined||validAction(input.spot,action),'此物品不支持该互动');
   if(isAffection(action)){
    const def=affectionReady(s,action);
    requireThat(input.inviteId&&def&&s.job?.phase!=='working','须接受当前组合的有效双人邀请，工作中不可参加');
    const request=s.events.find(e=>e.id===input.inviteId&&e.kind==='invite');
    requireThat(request&&request.spot==='window'&&request.action===action&&now-request.at<=120000&&(request.signature===def.signature||!request.signature&&action==='hold-hands'),'双人邀请已过期或角色已变更，请重新邀请');
   }
   if(isCatAction(action))requireThat(!(s.cat.cooldown>now),'猫正在休息或还不想互动，请稍后再试');
   if(input.inviteId!==undefined){
    const invite=s.events.find(e=>e.kind==='invite'&&e.id===input.inviteId&&bindFields.every(k=>e[k]===b[k]));
    requireThat(!invite?.response,'该邀请已处理');
    requireThat(invite&&(!invite.spot||invite.spot===input.spot)&&(!invite.action||invite.action===action),'邀请不存在或动作不一致');
    invite.response={status:'accepted',at:now};
    if(invite.wake==='pending')invite.wake='done';
   }
   s.intent={spot:input.spot,...(action===undefined?{}:{action,applied:false}),until:now+Math.min(300000,Math.max(5000,Number(input.duration)||45000))};
   if(isAffection(action)){cancelPendingAffection(s,now);startAffection(s,action,input.inviteId,s.intent.until);}
   if(action==='run'||isCatAction(action))s.intent.until=now+30000; // proper action duration begins after the approach
   if(isCatAction(action))(s.catInteractionIds??=[]).push(id);
   if(action!==undefined)entry={...entry,action,spot:input.spot};
   if(input.inviteId!==undefined)entry.inviteId=input.inviteId;
   if(input.wakeId&&input.wakeId===b.wakeId)entry.wakeId=b.wakeId;
   break;
 }
 case 'finish-affection':{
   // A completed brief visual sequence can end in the owning browser only.
   // A late completion from a previous pair must never terminate a newer one.
   if(!s.pair||s.pair.id!==input.pairId||!['kiss','lift'].includes(pairAction(s)))return s;
   clearPair(s);entry.pairId=input.pairId;break;
 }
 case 'call-cat':callCat(s,now);break;
 case 'player':{
   cancelPendingAffection(s,now);
   if(Object.hasOwn(input,'x')||Object.hasOwn(input,'y')){
     requireThat(!Object.hasOwn(input,'spot')&&validPosition(input.x,input.y),'移动坐标不正确');
     const x=input.x,y=input.y;
     place(s,nearestSpot(x,y),{x,y});
   }else{
     requireThat(known.includes(input.spot),'目标不存在');place(s,input.spot);
   }
   break;
 }
 case 'fixture':{
   requireThat(['lamp','tv','fridge'].includes(input.fixture)&&typeof input.on==='boolean','灯具或开关值不正确');
   s.fixtures[input.fixture]=input.on;
   if(input.fixture==='fridge')s.fridgeOpenUntil=input.on?now+fridgeIdleMs:null;
   if(!input.on&&input.fixture==='tv'&&['watch','play'].includes(s.playerAction)){
     place(s,'sofa',positionOf('sofa'),'resting');s.playerAction='sit';
   }
   entry={...entry,fixture:input.fixture,on:input.on};break;
 }
 case 'interact':{
   cancelPendingAffection(s,now);
   let action=input.action;
   if(action==='stand'){
     requireThat(!Object.hasOwn(input,'spot')||(known.includes(input.spot)&&input.spot===s.player),'站起地点不匹配');
     if(s.playerAction==='drink'&&s.player==='tea')place(s,'sofa',furnitureSeat('tea','drink','player').floor);
     else if(s.playerPose==='resting'&&seatedSpots.has(s.player))place(s,s.player);
     else{s.playerPose='standing';s.playerAction=null;s.playerActionUntil=null;s.playerFoodChoice=null;}
   }else{
     if(action==='rest'){
       requireThat(['sofa','bed'].includes(input.spot),'只能在沙发或床边休息');
       action=sitOrLie(input.spot);
     }
     requireThat(!isAffection(action)&&typeof action==='string'&&Object.hasOwn(actionSpots,action),'不支持的物品互动');
     requireThat(validAction(input.spot,action),'此物品不支持该互动');
     requireThat(!(exclusive.has(input.spot)&&occupiedByAgent(s,input.spot)),'该位置正由来客使用，请稍后再试');
     if(isCatAction(action)){
       requireThat(catReady(s,now,action),'猫正在休息或还不想互动，请稍后再试');
       reactCat(s,action,'player',now);
       (s.catInteractionIds??=[]).push(id);
     }
     let food=null;
     if(action==='eat'){
       requireThat(s.fixtures.fridge,'请先打开冰箱');
       food=fridgeFoods.find(item=>item.id===input.food);
       requireThat(food,'请选择冰箱中的食物');
     }
     const persistent=['sit','lie','watch','nap','read'].includes(action);
     place(s,input.spot,['drink','eat','reach','pet-cat','tease-cat'].includes(action)?furnitureSeat(input.spot,action,'player').floor:positionOf(input.spot),persistent||action==='drink'?'resting':'standing');
     if(input.spot==='tv'||action==='watch')s.fixtures.tv=true;
     s.playerAction=action;
     if(food){
       s.playerFoodChoice=food.id;
       (s.playerMealIds??=[]).push(id);
       s.fixtures.fridge=false;s.fridgeOpenUntil=null;
       entry.food=food.id;
     }
     s.playerActionUntil=persistent?null:now+actionMs[action];
   }
   entry={...entry,action,spot:s.player};
   break;
 }
 case 'agent-invite':{
   verifyBinding();
   const text=clean(input.text), spot=input.spot, action=input.action;
   requireThat(text&&reverseShared(s,spot,action),'不支持的双人邀请');
   requireThat(s.job?.phase!=='working','工作中暂时不能邀请');
   requireThat(!s.agentInvitation,'已有一个邀请等待主人回应');
   const duration=Math.min(300000,Math.max(5000,Number(input.duration)||45000));
   s.agentInvitation={id,spot,action,text,duration,until:now+120000,...(isAffection(action)?{signature:affectionReady(s,action).signature}:{}),...Object.fromEntries(bindFields.map(k=>[k,b[k]]))};
   entry={...entry,text,spot,action,...Object.fromEntries(bindFields.map(k=>[k,b[k]]))};
   add(s,'messages',{id,from:'agent',text,thread:b.thread,adapter:b.adapter,agent:b.agent,at:now});
   break;
 }
 case 'answer-invite':{
   const req=s.agentInvitation;
   requireThat(req&&req.id===input.inviteId&&typeof input.accepted==='boolean'&&b&&bindFields.every(k=>b[k]===req[k]),'邀请已失效或不匹配');
   const accepted=input.accepted;
   if(accepted){
    requireThat(s.job?.phase!=='working'&&reverseShared(s,req.spot,req.action),'当前动作不可用');
    clearPair(s);
    const {spot,action,duration}=req;
    // Affirmative owner response supersedes older, still-pending close interaction requests.
    cancelPendingAffection(s,now);
    if(isAffection(action)){
     startAffection(s,action,req.id,now+duration);
    }else{
     const seat=furnitureSeat(spot,action,'player');
     place(s,spot,seat?.floor??positionOf(spot),'resting');s.playerAction=action;
     s.playerActionUntil=action==='drink'?now+duration:null;
     if(action==='watch')s.fixtures.tv=true;
    }
    s.intent={spot,action,applied:false,until:now+duration};
   }
   s.agentInvitation=null;
   const value=accepted?'接受了你的'+reverseLabel(req.action)+'邀请。':'暂时不参加'+reverseLabel(req.action)+'。';
   entry={...entry,kind:'invite-answer',inviteId:req.id,text:value,spot:req.spot,action:req.action,
    ...Object.fromEntries(bindFields.map(k=>[k,b[k]])),response:{auto:true,decidedBy:'owner',status:accepted?'accepted':'declined',at:now}};
   add(s,'messages',{id,from:'human',text:value,thread:b.thread,adapter:b.adapter,agent:b.agent,at:now});
   break;
 }
 case 'invite':
 case 'chat':{
   if(input.kind==='invite')cancelPendingAffection(s,now);
   const value=clean(input.text);
   requireThat(value,'请输入文字');
   entry={...entry,text:value,thread:b?.thread??null,adapter:b?.adapter??null,agent:b?.agent??null};
   if(input.kind==='invite'&&Object.hasOwn(input,'spot')){
     requireThat(known.includes(input.spot),'邀请地点不存在');
     entry.spot=input.spot;
   }
   if(input.kind==='invite'&&Object.hasOwn(input,'action')){
     requireThat(validAction(input.spot,input.action),'邀请地点与动作不匹配');
     entry.action=input.action;
      if(isAffection(input.action)){
       const def=affectionReady(s,input.action);
       requireThat(b&&def&&s.job?.phase!=='working','当前组合有对应动作素材、角色已绑定且空闲时才能邀请');
       entry.signature=def.signature;
      }
   }
   if(input.kind==='invite'&&input.requireOwnerPose===true){
    requireThat(sharedActions[input.spot]?.includes(input.action),'不支持的双人动作');
    requireThat(s.player===input.spot&&s.playerAction===input.action,'主人动作尚未就绪，邀请未发送');
   }
   if(b?.wakeId&&!b.paused){
    requireThat(s.events.filter(e=>e.wakeId===b.wakeId&&e.wake==='pending').length<6,'待回复消息较多，请稍后再发');
    entry.wakeId=b.wakeId;entry.wake='pending';s.wakeError=null;
   }
   add(s,'messages',{id,from:'human',text:value,thread:entry.thread,adapter:entry.adapter,agent:entry.agent,at:now});
   break;
 }
 case 'reply':{
   verifyBinding();const value=clean(input.text);
   const ref=clean(input.replyTo,96);
   requireThat(value&&(!ref||s.events.some(x=>x.id===ref&&x.thread===thread&&x.adapter===b.adapter&&x.agent===b.agent)),'回复或引用不匹配');
   requireThat(!ref||!s.messages.some(x=>x.replyTo===ref),'该消息已回复');
   const original=ref&&s.events.find(e=>e.id===ref);
   if(original?.wake==='pending')original.wake='done';
   add(s,'messages',{id,from:'agent',text:value,thread,adapter:b.adapter,agent:b.agent,replyTo:ref||null,at:now});
   break;
 }
 case 'customize':{
    if(Object.hasOwn(input,'skin')||Object.hasOwn(input,'agentCast')||Object.hasOwn(input,'ownerCast')){cancelPendingAffection(s,now);if(isAffection(s.agentInvitation?.action))s.agentInvitation=null;clearPair(s);}
  if(Object.hasOwn(input,'skin'))s.room.skin=input.skin;
  for(const k of ['agentCast','ownerCast'])if(Object.hasOwn(input,k))s.room[k]=input[k];
   for(const k of ['name','agent','owner'])if(clean(input[k],26))s.room[k]=clean(input[k],26);
   if(['winter','dawn','rain'].includes(input.theme))s.room.theme=input.theme;
   if(input.art==='')s.room.art='';
   if(typeof input.art==='string'&&input.art.length<=360000&&/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(input.art))s.room.art=input.art;
   break;
 }
 default:throw new Error('不支持的动作');
 }
 add(s,'events',entry);s.revision++;
 // The bound adapter may opt into a local, synchronous policy for shared poses only.
 if(entry.kind==='invite'&&!b?.wakeId&&b?.autoInvite&&sharedActions[entry.spot]?.includes(entry.action)){
  const busy=s.job?.phase==='working';
  if(!busy)apply(s,{...b,kind:'intent',spot:entry.spot,action:entry.action,inviteId:id,duration:60000},now);
  entry.response={status:busy?'busy':'accepted',auto:true,at:now,label:sharedLabels[entry.action]};
 }
 return settle(s,now);
}
export function view(s) {
 return {version:s.version,revision:s.revision,needs:displayStats(s.needs),room:{...s.room,skin:normalizeSkin(s.room.skin),agentCast:normalizeCast(s.room.agentCast,'agent'),ownerCast:normalizeCast(s.room.ownerCast,'owner')},
 care:s.care?{need:s.care.need,target:s.care.target,arrive:s.care.arrive,until:s.care.until,spot:s.care.spot,action:s.care.action}:null,
   pair:s.pair?{...s.pair}:null,
  agentInvitation:s.agentInvitation?(({id,spot,action,text,until})=>({id,spot,action,text,until}))(s.agentInvitation):null,
 avatar:s.avatar,avatarAction:s.avatarAction??null,avatarWaitingFor:s.avatarWaitingFor??null,
 avatarQueuedFor:s.avatarQueuedFor??null,player:s.player,fixtures:fixtureState(s),
 furnitureUse:Object.fromEntries([...exclusive].map(spot=>[spot,occupiedByPlayer(s)===spot?'player':
   occupiedByAgent(s,spot)?'agent':null])),
 playerPosition:s.player==='tea'&&s.playerAction==='drink'?furnitureSeat('tea','drink','player').floor:s.playerPose==='resting'?positionOf(s.player):validPosition(s.playerPosition?.x,s.playerPosition?.y)?s.playerPosition:positionOf(s.player),
 playerPose:s.playerPose==='resting'?'resting':'standing',
 playerAction:s.playerAction??(s.playerPose==='resting'&&seatedSpots.has(s.player)?sitOrLie(s.player):null),
 cat:{perch:s.cat?.perch??'middle',action:s.cat?.action??'watch',until:s.cat?.until??null,lastReaction:s.cat?.lastReaction??null},
 playerActionUntil:s.playerActionUntil??null,
 playerFoodChoice:s.playerFoodChoice??null,fridgeFoods,routine:s.ordinary?.active??null,activity:s.activity,job:s.job&&{phase:s.job.phase,label:s.job.source==='desktop'?'Agent 任务':s.job.label},
 codex:s.binding?.wakeId?{paused:!!s.binding.paused,thinking:s.events.some(e=>e.wakeId===s.binding.wakeId&&e.wake==='pending'),error:s.wakeError??null}:null,
 binding:s.binding&&{adapter:s.binding.adapter,...(s.binding.autoInvite&&!s.binding.wakeId?{autoInvite:true}:{})},messages:s.messages.filter(m=>bindFields.every(k=>(m[k]??null)===(s.binding?.[k]??null))).slice(-35)};
}
export function inbox(s,source,pendingOnly=false) {
 const b=s.binding;requireThat(b&&bindFields.every(k=>b[k]===source[k]),'会话绑定不匹配');
 const replied=pendingOnly?new Set(s.messages.map(m=>m.replyTo)):null;
 return s.events.filter(e=>['chat','invite','invite-answer'].includes(e.kind)&&bindFields.every(k=>e[k]===source[k])&&
  (!pendingOnly||(!e.response&&!replied.has(e.id)))).slice(-50).map(({wakeId,...event})=>event);
}
