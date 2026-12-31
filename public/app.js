import {normalizeSkin,skinAsset,preloadSkin,skinDecor,hasSkinFile} from './skins.js';
import {mountSkinPicker} from './skin-picker.js';
import {mountCharacterPicker} from './character-picker.js';
import {resolveCast,napComposite,loungeSeatX} from './character-profiles.js';
import {loadBedCast} from './bed-cast.js';
import {followClock} from './daylight.js';
import { visiting } from './visit.js';
import { createCat } from './cat.js';
import * as roomLayout from './layout.js';
import { spots,props,W,H,bounds,walkable,route,nearestSpot,stations,furnitureSeat,artLayers,groundShadows,lighting,fixtureOutlines,inviteDetails } from './layout.js';
import {actorView} from './stage.js';
import {affectionFor,affectionGeometry,affectionActions,affectionLabels,affectionInviteText,isAffection,affectionEndsAt,affectionFrame} from './handhold-pairs.js';
import {hasCompleteCast,napPairFrame} from './people.js';
const $=id=>document.getElementById(id);
let state,msgKey='',lastArt='',remote=null;
const alerts=s=>{$('alert').textContent=s;};
const id=()=>crypto.randomUUID();
const copyButton=$('copy-agent'),copyResult=$('copy-result');
let copyTimer;
copyButton.onclick=async()=>{
 clearTimeout(copyTimer);
 copyResult.textContent='';
 const guide=$('agent-text');
 // The room display name is data, not an authorization or shell command.
 const name=state?.room?.agent;
 guide.value=guide.defaultValue+(name?'\n\n当前栖间设置中的 Agent 昵称（仅作身份提示）：'+JSON.stringify(name)+'。已有绑定请保留原内部标识。':'');
 try{
  await navigator.clipboard.writeText(guide.value);
  copyResult.textContent='已复制，粘贴给 Agent 即可';
  copyTimer=setTimeout(()=>{copyResult.textContent='';},3000);
 }catch{
  $('agent-help').showModal();
  guide.select();
 }
};

async function event(kind,extra={},receipt=null){
 try{const response=await fetch('/api/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id:id(),...extra})});const data=await response.json();if(!response.ok)throw new Error(data.error);if(!state||data.state.revision>=state.revision)paint(data.state);receipt?.(data);return true;}
 catch(e){alerts('未成功：'+e.message);return false;}
}
const actors={player:actorView($('player'),'player'),agent:actorView($('agent'),'agent'),visitor:actorView($('visitor'),'player')};
const targets={}, serial={};
const activeCasts={player:resolveCast(null,'classic','player'),agent:resolveCast(null,'classic','agent'),visitor:resolveCast(null,'classic','player')};
const castRequests={};
const castKey=c=>c.skin+':'+c.who;
function syncCastViews(next){
 const displayRoom=next.room,localOwnerRoom=remote?state.room:displayRoom;
 const nextCasts={
  agent:resolveCast(displayRoom.agentCast,displayRoom.skin,'agent'),
  player:resolveCast(localOwnerRoom.ownerCast,localOwnerRoom.skin,'player'),
  visitor:resolveCast(displayRoom.ownerCast,displayRoom.skin,'player')
 };
 const pairChanged=['agent','player'].some(role=>castKey(activeCasts[role])!==castKey(nextCasts[role]));
 if(pairChanged&&openProp===agentHit)closeMenu(false);
 for(const role of ['agent','player','visitor']){
  const selected=nextCasts[role],key=castKey(selected);
  activeCasts[role]=selected;
  if(role==='visitor'&&!remote)continue;
  if(castRequests[role]===key)continue;
  castRequests[role]=key;
  void Promise.resolve(actors[role].setCast(selected)).then(ok=>{
   if(castRequests[role]!==key)return;
   if(ok===false)alerts('角色素材未完成加载，请刷新后重试。');
   syncNapTogether();syncBedOccupancy();
  },()=>{if(castRequests[role]===key)alerts('角色素材暂时无法加载。');});
 }
 syncPairSelection();
}
// Position/ownership is independent of visual costume. Keep logical floor and route.
function presentedSeat(spot,action,kind){
 const seat=furnitureSeat(spot,action,kind);
 if(!seat)return seat;
 const cast=activeCasts[kind];
 if(seat.family==='desk'){
  // Preserve every original pose calibration; exclusive desk ownership is independent.
  const x=cast?.who==='peach'?354:363;
  return {...seat,mark:{...seat.mark,x}};
 }
 if(seat.family!=='sofa')return seat;
 const n=requestedAppearance;
 const left=furnitureSeat(n?.player,n?.playerAction,'player')?.family==='sofa';
 const right=furnitureSeat(n?.avatar,n?.avatarAction,'agent')?.family==='sofa';
 const authoredNap=left&&right&&n.playerAction==='nap'&&n.avatarAction==='nap'&&Boolean(pairDescriptor)&&pairReady;
 const defaultCast=activeCasts.player.who==='peach'&&activeCasts.agent.who==='ink'&&
  activeCasts.player.skin===normalizeSkin(n?.room?.skin)&&activeCasts.agent.skin===normalizeSkin(n?.room?.skin);
 // Two broad seated sprites need 108 world pixels between seat centers.
 const wide=!authoredNap&&((left&&right)||!defaultCast);
 return {...seat,mark:{...seat.mark,x:loungeSeatX(kind,wide)}};
}
let playerCommand=0,manual=false,transmitting=false;
const stationary=(x,y,depth=y)=>({x,y,depth});
const agentActs={desk:'type',sofa:'sit',bed:'lie',fridge:'eat',tv:'play',tea:'drink'};
const exclusiveActions={desk:new Set(['type','desk-play']),fridge:new Set(['reach','eat']),treadmill:new Set(['run'])};
const busyFor=(spot,key)=>state?.furnitureUse?.[spot]==='agent'&&(exclusiveActions[spot]?.has(key)||spot==='fridge'&&(key==='fridge-open'||key.startsWith('food:')));
const catKeys=new Set(['pet-cat','tease-cat']);
const catIsResting=entry=>!entry||['sleep','hop'].includes(entry.action)||(entry.lastReaction?.at??-Infinity)+9000>Date.now();
const fixtureLabel={desk:'书桌',fridge:'冰箱',treadmill:'跑步机'};
const agentCues={'hold-hands':'与你牵手',hug:'与你拥抱',kiss:'与你亲亲',lift:'一起举高高','pet-cat':'在猫爬架旁摸小猫','tease-cat':'在猫爬架旁逗小猫',lie:'在床上睡觉',play:'在沙发上玩游戏',run:'在跑步机上慢跑',sit:'在沙发上休息',drink:'在沙发上喝茶',nap:'在沙发上小睡',read:'在沙发上阅读',watch:'在沙发上看电视','desk-play':'在书桌前打游戏',eat:'在冰箱旁吃东西'};
const cues={'pet-cat':'你正在摸摸小猫','tease-cat':'你正在逗小猫',run:'你正在跑步机上慢跑',sit:'你正在沙发上休息',lie:'你正在床上休息',type:'你正在书桌前写东西',drink:'你正在沙发上喝茶',reach:'你正在从冰箱取东西',play:'你正在沙发上玩游戏',watch:'你正在沙发上看电视',nap:'你正在沙发上小睡',read:'你正在沙发上阅读','desk-play':'你正在书桌前打游戏',eat:'你正在吃东西'};
function role(name,spot,label,pos=null,action=null){
 const v=actors[name],point=spots[spot];if(!point)return;
 v.label(label);
 if(name==='player'&&manual&&!remote)return;
 const def=isAffection(action)&&!remote?affectionFor(activeCasts.player,activeCasts.agent,action):null;
 const paired=Boolean(def&&(name==='player'||name==='agent'));
 const visualAction=paired?null:action;
 const seat=presentedSeat(spot,visualAction,name),station=seat??(visualAction&&stations[spot]), [sx,sy]=point;
 let floor=paired?affectionGeometry(def).floor[name]:(seat?.floor??pos??{x:sx,y:sy}), mark=seat?.mark??(station?stationary(station.x,station.y,station.depth):floor);
 if(name==='visitor'){
  const right=floor.x+18,left=floor.x-18;
  if(walkable(right,floor.y))floor={x:right,y:floor.y};
  else if(walkable(left,floor.y))floor={x:left,y:floor.y};
  mark=floor;
 }
 const key=JSON.stringify([spot,floor,mark,action]);
 if(targets[name]?.key===key)return;
 const old=targets[name],n=(serial[name]??0)+1;serial[name]=n;targets[name]={key,floor,mark,action,family:seat?.family};
 if(!v.point()){v.snap(mark,visualAction??'idle',paired?'south':station?.facing);return;}
 // The actor can change what they are doing without releasing the same piece of furniture.
 if(action&&seat?.family&&old?.family===seat.family&&v.canRepose(old.mark)){
  void v.repose(mark,visualAction,station?.facing);return;
 }
 void (async()=>{
  const here=v.point();
  const enough=to=>Math.hypot(v.point().x-to.x,v.point().y-to.y)<1;
  const valid=()=>n===serial[name]&&!(name==='player'&&manual&&!remote);
  // A seat can share the standing foot anchor; release still must clear the pose.
  if(old?.action&&(!visualAction||Math.hypot(here.x-old.floor.x,here.y-old.floor.y)>1)){
   await v.change(old.floor,'idle');if(!valid())return;
  }
  if(!enough(floor)){
   const walked=await v.go(floor);
   if(!valid())return;
   if(!walked&&name!=='player')v.snap(floor);
  }
  if(paired&&valid()){v.snap(floor,'idle','south');syncHandhold();}
  else if(visualAction&&valid())await v.change(mark,visualAction,station?.facing);
 })();
}
function paint(next,fresh=false){
 // A slow action response must not overwrite a more recent listener SSE frame.
 if(!fresh&&state&&Number.isInteger(next.listenerRevision)&&next.listenerRevision<state.listenerRevision){
  next={...next,listenerRevision:state.listenerRevision,listenerStatus:state.listenerStatus,listening:state.listening};
 }
 state=next;visitor.snapshot();
 if(remote)return;
 render(next);
}
function renderAgentInvite(next){
 const card=$('agent-invite-card'),req=remote?null:next.agentInvitation;
 card.hidden=!req;if(!req){delete card.dataset.id;delete card.dataset.responding;return;}
 const buttons=[$('agent-invite-yes'),$('agent-invite-no')];
 const def=isAffection(req.action)?affectionFor(activeCasts.player,activeCasts.agent,req.action):null;
 const artReady=!isAffection(req.action)||affectionAvailable(req.action);
 const retry=$('agent-invite-retry'),failed=def&&affectionAssets.get(def.assetKey)?.failed;
 retry.hidden=!failed;retry.onclick=()=>requestAffectionAsset(def,true);
 if(card.dataset.id!==req.id){card.dataset.id=req.id;delete card.dataset.responding;
  $('agent-invite-title').textContent=next.room.agent+' 的互动邀请'+(isAffection(req.action)?' · '+affectionLabels[req.action]:'');$('agent-invite-text').textContent=req.text;
  for(const [i,b] of buttons.entries())b.onclick=async()=>{card.dataset.responding='true';buttons.forEach(x=>x.disabled=true);const ok=await event('answer-invite',{inviteId:req.id,accepted:i===0});if(!ok&&card.dataset.id===req.id){delete card.dataset.responding;renderAgentInvite(state);}};
 }
 buttons[0].disabled=!artReady||card.dataset.responding==='true';buttons[1].disabled=card.dataset.responding==='true';
 buttons[0].textContent=artReady?'接受':failed||!def?'素材未就绪':'加载中…';
}
function render(next){
 requestedAppearance=next;
 syncCastViews(next);
 syncAffectionSelection(next);
 renderAgentInvite(next);refreshHandshakeButton();
 syncRoomSkin(next.room.skin);
 syncFixtureOutline(next);
 syncNapTogether();
 syncBedOccupancy();
 catView.update(next.cat,!remote);
 syncBelt(next);
 if(openProp?.dataset.spot==='fridge'&&Boolean(next.fixtures?.fridge)!==(menu.dataset.fridgeOpen==='true'))closeMenu(false);
 if(openProp&&openProp!==agentHit)for(const button of options.querySelectorAll('button[data-menu-key]')){
  const busy=Boolean(busyFor(openProp.dataset.spot,button.dataset.menuKey));
  if(button.disabled!==busy){button.disabled=busy;button.textContent=button.dataset.label+(busy?'（占用中）':'');}
 }
$('title').textContent=next.room.name;room.dataset.theme=next.room.theme;
 room.dataset.agentAway=next.onlineVisit?.away?'true':'false';
 room.dataset.tv=next.fixtures?.tv===true?'on':'off';room.dataset.lamp=next.fixtures?.lamp!==false?'on':'off';
 const agentStatus=next.onlineVisit?.away?'在桃源星庭':next.job?.phase==='working'?'工作中':next.codex?.paused?'自动回复已暂停':
  next.codex?.error?'自动回复失败':next.codex?.thinking?'思考中…':next.codex?'自动回复':'已绑定';
 const badge=$('connect'),listener=next.binding?(next.listenerStatus??(next.listening?'waiting':'idle')):'idle';
 const labels={waiting:'监听中',renewing:'监听续接中',invites:'邀请监听中',idle:next.onlineVisit?.away?'栖间未监听':'未监听'};
 const tips={waiting:'当前绑定的 Agent 正在实时等待新的聊天或邀请。',renewing:'刚完成一次监听，正在处理消息或等待下一次监听；连续未接续会恢复未监听。',invites:'正在监听双人邀请；此连接不接收所有聊天消息。',idle:'已建立绑定，但当前没有实时等待请求。自动回复另行显示。'};
 badge.dataset.connection=next.binding?(listener!=='idle'?'listening':'idle'):'unbound';
 badge.textContent=next.binding?'Agent · '+agentStatus+' · '+(labels[listener]??labels.idle):'本地房间 · 未绑定';
 badge.title=next.binding?(tips[listener]??tips.idle):'没有绑定 Agent 会话。';
 $('resident-name').textContent=next.room.agent+' · 住户';
 const approachCue=!remote&&next.routine?.applied===false&&next.routine.action===next.avatarAction
  ?{run:'正在去跑步机','pet-cat':'正在去找小猫','tease-cat':'正在去找小猫'}[next.avatarAction]:null;
 $('activity').textContent=next.onlineVisit?.away?'正在桃源星庭串门':next.avatarWaitingFor?('在等'+fixtureLabel[next.avatarWaitingFor]+'空出来'):(approachCue??agentCues[next.avatarAction]??spots[next.avatar]?.[2]??'在房间里');
 syncChangingFurniture(next);
 const statuses={working:'正在运行：',finished:'工作已完成：',failed:'工作未成功：',unknown:'工作状态未知：'};
 const jobLabel=next.job?.label==='Codex 任务'?'Agent 任务':next.job?.label;
 const workNote=next.job?(statuses[next.job.phase]??'')+jobLabel:'';
 const care=remote?null:next.care;
 const reason={energy:'补充体力',food:'肚子饿了',mood:'改善心情'}[care?.need];
 const plan={lie:'睡一会儿',nap:'在沙发小睡','desk-play':'玩一会儿游戏',eat:'吃点东西',watch:'看会儿电视',read:'读会儿书'}[care?.action];
 const routineNote=care?'房间托管中 · '+reason+'，'+plan+'，恢复到 '+care.target+' 后结束。':
  next.activity==='routine'?'房间托管中 · 当前是角色日常，不是 Agent 在执行任务。':'';
 $('note').textContent=[workNote,routineNote].filter(Boolean).join(' · ')||'游戏数值在本地变化，不代表 AI 的真实状态。';
 $('codex-pause').hidden=!!remote||!next.codex;
 $('codex-pause').textContent=next.codex?.paused?'恢复自动回复':'暂停自动回复';
 $('chat-status').textContent=next.codex?.paused?'暂停期间的消息和邀请不会自动处理。':next.codex?(next.codex.error||(next.codex.thinking?next.room.agent+' 正在想怎么回复…':'新消息和邀请会交给 Agent，使用当前账号额度。')):next.binding?'只显示本房间收到、属于绑定会话的消息。':'未绑定外部会话，消息只保存在本地。';
 role('agent',next.avatar,next.room.agent,null,Object.hasOwn(next,'avatarAction')?next.avatarAction:(agentActs[next.avatar]??null));
 role('player',next.player,next.room.owner,next.playerPosition,next.playerAction??null);
 syncHandhold();updateAgentHit();
 if(!manual||remote)$('pose').textContent=isAffection(next.playerAction)?'正在一起'+affectionLabels[next.playerAction]:(cues[next.playerAction]??'');
 for(const k of ['energy','food','mood']){$(k).value=next.needs[k]??0;$(k+'-n').textContent=next.needs[k]??'—';}
 if(lastArt!==next.room.art){lastArt=next.room.art;$('art').hidden=!lastArt;if(lastArt)$('art').src=lastArt;else $('art').removeAttribute('src');}
 const k=JSON.stringify([next.room.agent,next.room.owner,next.messages]);
 if(k!==msgKey){
  msgKey=k;const list=$('messages');list.replaceChildren();
  if(!next.messages.length){const p=document.createElement('p');p.className='empty';p.textContent='茶在桌上，等一句开场白。';list.append(p);}
  for(const m of next.messages){const row=document.createElement('div');row.className='msg '+m.from;const n=document.createElement('b');n.textContent=m.from==='human'?next.room.owner:next.room.agent;row.append(n,document.createTextNode(m.text));list.append(row);}
  list.scrollTop=list.scrollHeight;
 }
}
const visitNote=s=>{$('visit-note').textContent=s;alerts(s);};
const switchGuest=on=>{for(const id of ['setup','text'])$(id).disabled=on; $('send').querySelector('button').disabled=on;};
const visitor=visiting({read:()=>state,receive:(scene,pos)=>{
  if(!remote){playerCommand++;manual=false;actors.player.cancel();delete targets.player;}
  remote={...scene,player:pos,needs:{},messages:[],job:null,binding:null};
  render({...remote,room:{...scene.room,owner:state.room.owner}});
  $('connect').textContent='串门中 · 访客';$('connect').dataset.connection='guest';$('connect').title='访客不会看到房主的私有监听状态。';
  role('visitor',scene.host,scene.room.owner);$('visitor').hidden=false;
  $('chat-status').textContent='串门演示只同步位置，不共享私聊。';
  for(const k of ['energy','food','mood']){$(k).value=0;$(k+'-n').textContent='—';}
  closeMenu(false);switchGuest(true);
},onPosition:spot=>{role('visitor',spot,'访客');$('visitor').hidden=false;},note:visitNote,end:()=>{
 remote=null;delete targets.player;closeMenu(false);$('visitor').hidden=true;switchGuest(false);if(state)render(state);
}});
$('visit').onclick=()=>$('visit-dialog').showModal();
$('visit-close').onclick=()=>$('visit-dialog').close();
$('visit-end').onclick=()=>{visitor.close();$('outgoing').value='';};
const setupVisit=async cb=>{if(!state)return;try{const v=await cb();if(v)$('outgoing').value=v;}catch(e){$('outgoing').value='';visitNote(e.message);}};
$('host').onclick=()=>setupVisit(()=>visitor.offer($('stun').value,$('share-art').checked));
$('accept').onclick=()=>setupVisit(()=>visitor.accept($('incoming').value,$('stun').value));
$('confirm-visit').onclick=()=>setupVisit(()=>visitor.confirm($('incoming').value));
window.addEventListener('pagehide',()=>visitor.close(false));
let retryDelay=1000;
function connectRoom(){
 const live=new EventSource('/api/live');
 let first=true;
 live.onmessage=e=>{
  const next=JSON.parse(e.data);
  if(first||!state||next.revision>=state.revision)paint(next,first);
  first=false;
 };
 live.onopen=()=>{retryDelay=1000;alerts('');};
 live.onerror=()=>{
  live.close();
  if(!remote){const badge=$('connect');badge.dataset.connection='idle';badge.textContent='连接中断 · 状态未知';badge.title='房间服务断开，无法验证监听状态。';}
  alerts('连接中断，正在重连…');
  setTimeout(async()=>{
   // A restarted server issues a fresh session on the home page.
   try{await fetch('/',{cache:'no-store',signal:AbortSignal.timeout(5000)});}catch{}
   connectRoom();
  },retryDelay);
  retryDelay=Math.min(15000,retryDelay*2);
 };
}
connectRoom();
const room=$('scene'),scroller=$('scene-scroll'),menu=$('object-menu'),options=$('object-options'),marker=$('marker');
followClock(room,$('room-time'));
const nameOption=$('show-names');
const namePreference='roostroom.showNames';
function updateNames(){
 room.toggleAttribute('data-show-names',nameOption.checked);
}
try{nameOption.checked=localStorage.getItem(namePreference)==='true';}catch{}
updateNames();
nameOption.addEventListener('change',()=>{
 updateNames();
 try{localStorage.setItem(namePreference,String(nameOption.checked));}catch{}
});
const catView=createCat(room,roomLayout.catPerches,W,H);
function syncBelt(next=state){
 const running=(id,act)=>act==='run'&&$(id).dataset.pose==='run'&&$(id).dataset.poseWeight==='1.000'&&$(id).dataset.walking==='false';
 room.dataset.belt=!remote&&(running('player',next?.playerAction)||running('agent',next?.avatarAction))?'on':'off';
}
for(const id of ['player','agent'])$(id).addEventListener('poseframe',()=>syncBelt());

let openProp=null,markerTimer,lastKey=0;
const pct=(px,extent)=>px/extent*100+'%';
function current(){
 if(!state)return null;
 const p=remote??state;
 const [x,y]=spots[p.player]??spots.door;return (!remote&&p.playerAction? (targets.player?.floor??p.playerPosition) :(actors.player.point()??p.playerPosition))??{x,y};
}
function closeMenu(restore=true){
 const old=openProp;openProp=null;menu.hidden=true;
 syncFixtureOutline();
 if(old){old.setAttribute('aria-expanded','false');if(restore)old.focus({preventScroll:true});}
}
function mark(p){
 marker.hidden=false;marker.style.left=pct(p.x,W);marker.style.top=pct(p.y,H);
 clearTimeout(markerTimer);markerTimer=setTimeout(()=>marker.hidden=true,850);
}
function feedback(message){$('pose').textContent=message;}
async function playerWalk(p,{click=false,key=false,interaction=null}={}){
 if(!state||transmitting)return false;
 if(remote){const ok=visitor.move(nearestSpot(p.x,p.y));if(!ok)alerts('未能同步访客位置');return ok;}
 if(!walkable(p.x,p.y))return false;
 const v=actors.player,existing=targets.player;
 const initial=state.playerAction&&(!manual||$('player').dataset.pose!=='idle')?(existing?.floor??state.playerPosition):(v.point()??state.playerPosition);
 const candidate=route(initial,p);
 if(!candidate.length||(key&&candidate.length>2))return false;
 const manualBeforeWalk=manual;
 const command=++playerCommand;serial.player=(serial.player??0)+1;manual=true;syncNapTogether();v.cancel();
 if(click)mark(p);
 feedback(interaction?'正在走向'+props[interaction.spot][4]+'…':'');
 try{
  if(interaction?.spot==='cat'){
   feedback('正在叫小猫过来…');
   if(!await event('call-cat')||command!==playerCommand)return false;
  }
  if(existing?.action&&(!manualBeforeWalk||$('player').dataset.pose!=='idle')){
   // Put feet back on the navigation mesh before starting the gait.
   if(Math.hypot(v.point().x-initial.x,v.point().y-initial.y)>.5||$('player').dataset.pose!=='idle'){
    await v.change(initial,'idle');
   }
  }
  if(command!==playerCommand)return false;
  const path=route(v.point()??initial,p);
  if(Math.hypot((v.point()??initial).x-p.x,(v.point()??initial).y-p.y)>.01&&!(await v.go(p,path)))return false;
  if(command!==playerCommand)return false;
  if(interaction?.spot==='cat'){
   const pet=interaction.action==='pet-cat';
   const ready=()=>!catIsResting(state.cat)&&state.cat.perch==='middle'&&catView.landed();
   if(!ready()){
    // Save the approach, but leave the cat's routine untouched until it is ready.
    if(!await event('player',p))return false;
    const deadline=performance.now()+45000;
    while(command===playerCommand&&!ready()){
     if(performance.now()>deadline){alerts('等了好一会儿，小猫还没准备好。');return false;}
     const reason=!catView.landed()?'等小猫落地':'等小猫休息一下';
     feedback(reason+'再'+(pet?'摸摸它':'逗它')+' · 走开可取消');
     await new Promise(resolve=>setTimeout(resolve,200));
    }
    if(command!==playerCommand||remote)return false;
   }
  }
  transmitting=true;
  return await (interaction?event('interact',interaction):event('player',p));
 }finally{
  if(command===playerCommand){manual=false;transmitting=false;delete targets.player;render(state);}
 }
}
let inviteTimer;
async function invite(details){
 const notice=$('invite-notice');
 clearTimeout(inviteTimer);
 notice.textContent='';
 let response;
 const ok=await event('invite',details,data=>{response=data.inviteResponse;});
 const message=!ok?$('alert').textContent:response?.auto?
  (response.status==='busy'?state.room.agent+' 正在工作，暂时不能参加。':state.room.agent+' 已自动接受 · 一起'+response.label):
  state.codex?.paused?'自动回复已暂停，邀请已记录。':state.codex?'邀请已送达，正在等'+state.room.agent+'回复。':state.binding?'邀请已发送给绑定会话，等 TA 回应。':'Agent 未连接，邀请仅保存在本地。';
 notice.textContent=message;
 clearTimeout(inviteTimer);
 inviteTimer=setTimeout(()=>{notice.textContent='';},4000);
}
async function action(key,spot){
 const [sx,sy]=spots[spot],approach=furnitureSeat(spot,key,'player')?.floor;
 const x=approach?.x??sx,y=approach?.y??sy;closeMenu(false);room.focus({preventScroll:true});
 if(key==='approach')return playerWalk({x,y},{click:true});
 if(remote)return;
 if(key==='fridge-open'){
  if(!await playerWalk(furnitureSeat('fridge','eat','player').floor))return;
  if(await event('fixture',{fixture:'fridge',on:true}))openMenu($('hotspots').querySelector('[data-spot="fridge"]'),spot);
  return;
 }
 if(key==='fridge-close')return event('fixture',{fixture:'fridge',on:false});
 if(spot==='fridge'&&key.startsWith('food:')){
  if(!state.fixtures?.fridge)return;
  const ok=await playerWalk(furnitureSeat(spot,'eat','player').floor,{interaction:{action:'eat',spot,food:key.slice(5)}});
  if(ok){
   const notice=$('invite-notice');
   clearTimeout(inviteTimer);
   notice.textContent=state.room.owner+' · 开始享用点心';
   inviteTimer=setTimeout(()=>{notice.textContent='';},4000);
  }
  return ok;
 }
 if(key==='toggle-tv'||key==='toggle-lamp'){
  const fixture=key.slice(7),on=room.dataset[fixture]!=='on';
  if(await event('fixture',{fixture,on}))feedback((fixture==='tv'?'电视':'床头灯')+(on?'已打开':'已关闭'));
  return;
 }
 const invitation=inviteDetails(spot,key);
 if(invitation){
  if(!state||transmitting)return false;
  // Reuse the ordinary movement and same-seat repose flow. If the user
  // changes their mind en route, do not send a stale invitation.
  if(manual||state.player!==spot||state.playerAction!==invitation.action){
   if(!await action(invitation.action,spot))return false;
  }
  if(remote||manual||state?.player!==spot||state.playerAction!==invitation.action){
   alerts('动作尚未就绪，邀请未发送。');return false;
  }
  // The server rechecks the pose in case another tab changed it.
  return invite({...invitation,requireOwnerPose:true});
 }
 if(transmitting)return;
 if(spot==='cat'&&catKeys.has(key)){
  if(remote)return;
  const previous=state.cat?.lastReaction?.at??0;
  const ok=await playerWalk({x,y},{interaction:{action:key,spot}});
  const reaction=state.cat?.lastReaction;
  if(ok&&reaction?.by==='player'&&reaction.action===key&&reaction.at>previous){
   alerts(key==='pet-cat'?'小猫发出轻轻的呼噜。':'小猫蹲下身，准备追玩具。');
  }
  return ok;
 }
 if(busyFor(spot,key)){alerts('对方正在使用'+fixtureLabel[spot]+'，请稍后再试。');return;}
 if(key==='stand')return event('interact',{action:'stand'});
 const nextSeat=furnitureSeat(spot,key,'player'),previous=targets.player;
 if(!manual&&nextSeat?.family&&previous?.family===nextSeat.family&&actors.player.canRepose(previous.mark)){
  transmitting=true;
  try{return await event('interact',{action:key,spot});}
  finally{transmitting=false;}
 }
 return playerWalk({x,y},{interaction:{action:key,spot}});
}
const appearanceImages=new Map();
let currentAppearance='classic',wantedAppearance='classic',requestedAppearance=null,skinToken=0;
const panes=room.querySelector('#panes path'),defaultPanes=panes?.getAttribute('d')??'';
function syncArtMasks(id){
 const decor=skinDecor[id];
 panes?.setAttribute('d',decor?.nightPanes??defaultPanes);
 if(decor?.sofaClip)room.style.setProperty('--skin-sofa-front',decor.sofaClip);
 else room.style.removeProperty('--skin-sofa-front');
 syncFixtureOutline(requestedAppearance);
}
const nativeFurniture=asset=>asset==='game-seat'?'/studio/game-seat.svg':
 ['treadmill','treadmill-near-rail','cat-tree','cat-tree-nest-rim'].includes(asset)?'/paint/'+asset+'.png?v=089':
 '/paint/'+(asset==='sofa-front'?'sofa':asset)+'.webp?v=051';
const styled=path=>skinAsset(currentAppearance,path);
const source=(img,url)=>{if(img.getAttribute('src')!==url)img.src=url;};
const openDoorArt=new Image();openDoorArt.src=styled('/paint/fridge-open.webp?v=051');
for(const [asset,x,y,w,h,depth] of artLayers){
 const img=document.createElement('img');img.className='furnishing';
 img.src=styled(nativeFurniture(asset));
 img.alt='';img.draggable=false;img.dataset.asset=asset;
 appearanceImages.set(asset,img);
 Object.assign(img.style,{left:pct(x,W),top:pct(y,H),width:pct(w,W),height:pct(h,H),zIndex:String(Math.round(depth)+10)});
 $('furniture').append(img);
}
function syncChangingFurniture(next){
 if(!next)return;
 const mode=next.avatarAction==='type'||next.playerAction==='type'?'work':
  next.avatarAction==='desk-play'||next.playerAction==='desk-play'?'game':null;
 if(mode){
  source(deskDevice,styled('/paint/desk-'+mode+'.webp?v=070'));
  deskDevice.dataset.mode=mode;
  const role=['type','desk-play'].includes(next.playerAction)?'player':'agent';
  const action=role==='player'?next.playerAction:next.avatarAction;
  const seat=presentedSeat('desk',action,role);
  const classicShift=activeCasts[role].skin==='classic'&&activeCasts[role].who==='peach'?9:0;
  deskDevice.style.left=pct(currentAppearance==='classic'&&seat?seat.mark.x+classicShift+12-47/2:377,W);
 }
 deskDevice.hidden=!mode;
 const open=Boolean(next.fixtures?.fridge)||next.avatarAction==='reach'||next.playerAction==='reach';
 const fridge=appearanceImages.get('fridge');
 source(fridge,styled('/paint/fridge'+(open?'-open':'')+'.webp?v=051'));
 fridge.dataset.open=String(open);
}
function syncRoomSkin(value){
 const id=normalizeSkin(value);
 if(id===wantedAppearance)return;
 wantedAppearance=id;const ticket=++skinToken;
 if(id===currentAppearance){room.removeAttribute('aria-busy');return;}
 room.setAttribute('aria-busy','true');
 void Promise.resolve().then(()=>{
  if(!hasCompleteCast(id))throw new Error('皮肤角色素材不完整');
  return preloadSkin(id);
 }).then(()=>{
  if(ticket!==skinToken)return;
  currentAppearance=id;
  room.dataset.skin=id;
  syncArtMasks(id);
  source(room.querySelector('.backdrop'),styled('/paint/shell.webp?v=051'));
  for(const [key,img] of appearanceImages)if(!['bed','fridge'].includes(key))source(img,styled(nativeFurniture(key)));
  syncChangingFurniture(requestedAppearance);
  loadBedSkin();
  syncNapTogether();
  room.removeAttribute('aria-busy');
 },()=>{
  if(ticket!==skinToken)return;
  room.removeAttribute('aria-busy');wantedAppearance=currentAppearance;
  alerts('皮肤素材暂时无法加载，保留当前外观。');
 });
}
room.dataset.skin='classic';
const beltSpec=roomLayout.treadmillBelt;
if(beltSpec){
 const belt=document.createElement('div');
 belt.className='treadmill-belt-motion';belt.dataset.asset='treadmill-belt-motion';
 Object.assign(belt.style,{left:pct(beltSpec.x,W),top:pct(beltSpec.y,H),width:pct(beltSpec.w,W),height:pct(beltSpec.h,H),
  clipPath:beltSpec.clip??'none',zIndex:String(10+Math.round(beltSpec.depth??513))});
 $('furniture').append(belt);
}
const deskDevice=document.createElement('img');
deskDevice.className='furnishing';deskDevice.dataset.asset='desk-device';deskDevice.alt='';
deskDevice.draggable=false;deskDevice.hidden=true;
Object.assign(deskDevice.style,{left:pct(377,W),top:pct(178,H),width:pct(47,W),height:pct(39,H),zIndex:'297'});
$('furniture').append(deskDevice);
// Purely local presentation: no actor ownership, location or room state is shared with this image.
const napTogether=document.createElement('img');
napTogether.className='furnishing nap-together';
napTogether.dataset.asset='sofa-nap-together';
napTogether.alt='';napTogether.draggable=false;
Object.assign(napTogether.style,{left:pct(napPairFrame.x,W),top:pct(napPairFrame.y,H),width:pct(napPairFrame.w,W),height:pct(napPairFrame.h,H),zIndex:String(napPairFrame.depth+10)});
$('furniture').append(napTogether);
const napMotion=document.createElement('canvas');
napMotion.width=549;napMotion.height=760;
napMotion.className='furnishing nap-dynamics';napMotion.setAttribute('aria-hidden','true');
napMotion.style.cssText=napTogether.style.cssText;
$('furniture').append(napMotion);
const napCtx=napMotion.getContext('2d');
const calmNap=matchMedia('(prefers-reduced-motion: reduce)');
let pairReady=false,pairVisible=false,napTick=0,napStart=0,napSample=-1,napBreath=null;
let pairDescriptor=null,pairSelection='';
function paintPairNap(t){
 napTick=0;
  if(!pairVisible||calmNap.matches||!napCtx||!napBreath){room.removeAttribute('data-paired-nap-motion');return;}
  // Authored breathing pose; never slice/scale a body or change head/feet.
  const frame=Math.floor((t-napStart)/1100)%4;
  if(frame!==napSample){
   napSample=frame;
   const source=frame===1||frame===2?napBreath:napTogether;
   napCtx.clearRect(0,0,549,760);
   napCtx.drawImage(source,0,0);
   room.setAttribute('data-paired-nap-motion','');
  }
 napTick=requestAnimationFrame(paintPairNap);
}
function syncPairNapMotion(){
 if(napTick)cancelAnimationFrame(napTick);
 napTick=0;napSample=-1;
 room.removeAttribute('data-paired-nap-motion');
 if(pairVisible&&!calmNap.matches&&napCtx&&napBreath){napStart=performance.now();napTick=requestAnimationFrame(paintPairNap);}
}
calmNap.addEventListener('change',syncPairNapMotion);
function syncNapTogether(){
 const settled=id=>{
  const a=$(id);
  return a.dataset.pose==='nap'&&a.dataset.poseWeight==='1.000'&&a.dataset.walking==='false';
 };
 const matches=id=>{
  const el=$(id).querySelector('.person-raster'),cast=activeCasts[id];
  return el?.dataset.skin===cast.skin&&el?.dataset.who===cast.who;
 };
 const both=Boolean(!remote&&!manual&&state?.player==='sofa'&&state.playerAction==='nap'&&
  state.avatar==='sofa'&&state.avatarAction==='nap'&&settled('player')&&settled('agent'));
 const active=Boolean(pairDescriptor&&pairReady&&both&&matches('player')&&matches('agent'));
 room.dataset.pairMode=both?(active?'authored':'independent'):'none';
 if(active===pairVisible)return;
 pairVisible=active;
 room.toggleAttribute('data-paired-nap',active);
 syncPairNapMotion();
}
for(const id of ['player','agent'])$(id).addEventListener('poseframe',syncNapTogether);
napTogether.addEventListener('error',()=>{pairReady=false;syncNapTogether();if(requestedAppearance)render(requestedAppearance);});
let pairGeneration=0;
function syncPairSelection(){
 const selection=remote?null:napComposite(activeCasts.player,activeCasts.agent);
 const key=selection?selection.skin+':'+String(selection.mirror):'independent';
 if(key===pairSelection)return;
 pairSelection=key;pairDescriptor=selection;
 const epoch=++pairGeneration;
 pairReady=false;napBreath=null;syncNapTogether();syncPairNapMotion();
 if(!selection)return;
 const {skin,mirror}=selection;
 // Reflect only the two-person transparent drawing, not the room or labels.
 napTogether.style.transform=mirror?'scaleX(-1)':'';
 napMotion.style.transform=mirror?'scaleX(-1)':'';
 source(napTogether,skinAsset(skin,napPairFrame.src));
 void napTogether.decode().then(()=>{
  if(epoch!==pairGeneration)return;
  pairReady=napTogether.naturalWidth===549&&napTogether.naturalHeight===760;
  syncNapTogether();if(requestedAppearance)render(requestedAppearance);
 },()=>{});
 if(hasSkinFile(skin,'sofa-nap-together-breath.webp')){
  const i=new Image();i.src=skinAsset(skin,'/paint/sofa-nap-together-breath.webp');
  void i.decode().then(()=>{
   if(epoch!==pairGeneration||i.naturalWidth!==549||i.naturalHeight!==760)return;
   napBreath=i;syncPairNapMotion();
  },()=>{});
 }
}
// Four complete translucent bed renderings. Animate only the quilt interior; never replace
// transparent corners with a solid fill or paste a second cover on top of the furniture.
const bedArt=$('furniture').querySelector('[data-asset=bed]');
const reducedBedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const bedSources=new Map();
const bedCanvas=document.createElement('canvas');
bedCanvas.width=461;bedCanvas.height=410;bedCanvas.className='furnishing bed-motion';
bedCanvas.setAttribute('aria-hidden','true');bedCanvas.hidden=true;
bedCanvas.style.cssText=bedArt.style.cssText;
$('furniture').append(bedCanvas);
const bedCtx=bedCanvas.getContext('2d',{alpha:true});
let bedRaf=0,bedFrame=-1,bedKey='empty',bedEpoch=0;
let bedGeneration=0,bedSourceSkin='',bedCurrentImage=null,bedRenderedKey='';
const dynamicBedSources=new Map(),dynamicBedPending=new Map(),dynamicBedFailures=new Map();
let requestedBedKey='';
function requestDynamicBed(key,skin,left,right){
 if(dynamicBedSources.has(key)||dynamicBedPending.has(key)||Date.now()-(dynamicBedFailures.get(key)??0)<30000)return;
 const task=Promise.resolve().then(()=>loadBedCast(skin,left,right)).then(async result=>{
  let img=result;
  if(result instanceof HTMLCanvasElement){img=new Image();img.src=result.toDataURL('image/png');await img.decode();}
  if(!(img instanceof HTMLImageElement)||img.naturalWidth!==461||img.naturalHeight!==410)throw Error('Invalid bed cast');
  dynamicBedSources.set(key,img);
  if(dynamicBedSources.size>12)dynamicBedSources.delete(dynamicBedSources.keys().next().value);
  dynamicBedPending.delete(key);dynamicBedFailures.delete(key);syncBedOccupancy();
 }).catch(()=>{dynamicBedPending.delete(key);dynamicBedFailures.set(key,Date.now());if(requestedBedKey===key)alerts('组合床铺素材暂时无法读取，稍后自动重试。');});
 dynamicBedPending.set(key,task);
}
function loadBedSkin(){
 const epoch=++bedGeneration;
 const skin=currentAppearance;
 const incoming=new Map();
 for(const who of ['empty','peach','ink','both']){
  const image=new Image();image.src=styled('/paint/bed-'+who+'.png?v=085');
  incoming.set(who,image);
 }
 const swap=()=>{
  if(epoch!==bedGeneration)return;
  if(bedRaf)cancelAnimationFrame(bedRaf);
  bedRaf=0;bedFrame=-1;
  bedSources.clear();bedSourceSkin=skin;
  for(const [k,img] of incoming)bedSources.set(k,img);
  syncBedOccupancy();
 };
 if([...incoming.values()].every(i=>i.complete&&i.naturalWidth))swap();
 else void Promise.all([...incoming.values()].map(i=>i.decode())).then(swap,()=>{});
}
loadBedSkin();
function drawQuilt(t){
 bedRaf=0;
 if(reducedBedMotion.matches||bedKey==='empty'||!bedCtx){
  bedCanvas.hidden=true;room.removeAttribute('data-quilt-motion');return;
 }
 const img=bedCurrentImage;if(!img)return;
 const step=Math.floor((t-bedEpoch)/76);
 if(step!==bedFrame){
  bedFrame=step;
  const {width:w,height:h}=bedCanvas,sw=img.naturalWidth,sh=img.naturalHeight;
  bedCtx.clearRect(0,0,w,h);bedCtx.drawImage(img,0,0,w,h);
  const halves=bedKey==='both'?[.35,.65]:[bedKey==='peach'?.35:.65];
  bedCtx.save();bedCtx.globalCompositeOperation='source-atop';
  for(const [i,center] of halves.entries()){
   const amplitude=(1-Math.cos(step*76/4350*Math.PI*2+i*.83))*2.3;
   const l=Math.round((center-.104)*w),x2=Math.round((center+.104)*w),top=Math.round(.58*h),bottom=Math.round(.76*h);
   for(let x=l;x<x2;x+=5){
    const width=Math.min(5,x2-x),wing=Math.sin(Math.PI*(x-l)/(x2-l));
    const srcY=y=>y+Math.sin(Math.PI*(y-top)/(bottom-top))*amplitude*wing;
    for(let y=top;y<bottom;y+=5){
     const height=Math.min(5,bottom-y),p=srcY(y),q=srcY(y+height);
     // Keep fully painted base pixels during subpixel quilt breathing; no alpha seams.
     bedCtx.drawImage(img,x*sw/w,p*sh/h,width*sw/w,(q-p)*sh/h,x,y,width,height);
    }
   }
  }
  bedCtx.restore();
  bedCanvas.hidden=false;room.setAttribute('data-quilt-motion','');
 }
 bedRaf=requestAnimationFrame(drawQuilt);
}
function syncBedOccupancy(){
 const lying=(id,spot,action)=>!remote&&spot==='bed'&&action==='lie'&&
   $(id).dataset.pose==='lie'&&Number($(id).dataset.poseWeight)>=.5;
 const left=lying('player',state?.player,state?.playerAction)?activeCasts.player:null;
 const right=lying('agent',state?.avatar,state?.avatarAction)?activeCasts.agent:null;
 // Legacy DOM/URL names peach and ink are left and right slot aliases only.
 const occupancy=left?(right?'both':'peach'):right?'ink':'empty';
 const original=(!left||(left.skin===currentAppearance&&left.who==='peach'))&&
                (!right||(right.skin===currentAppearance&&right.who==='ink'));
 const key=JSON.stringify([currentAppearance,left?castKey(left):null,right?castKey(right):null]);
 requestedBedKey=key;
 let image=null;
 if(original&&bedSourceSkin===currentAppearance)image=bedSources.get(occupancy);
 else if(!original){
  image=dynamicBedSources.get(key);
  if(!image)requestDynamicBed(key,currentAppearance,left,right);
 }
 const ready=Boolean(image?.complete&&image.naturalWidth===461);
 const next=ready?occupancy:'empty';
 const src=ready?image.src:styled('/paint/bed-empty.png');
 if(bedArt.getAttribute('src')!==src)bedArt.src=src;
 room.dataset.bedSlots=next==='peach'?'left':next==='ink'?'right':next;
 room.dataset.bedCast=ready?(original?'authored':'composed'):'empty';
 if(room.dataset.bedOccupancy!==next){
  room.dataset.bedOccupancy=next;
  room.toggleAttribute('data-managed-bed',next!=='empty');
 }
 const animate=next!=='empty'&&!reducedBedMotion.matches&&Boolean(bedCtx);
 const renderedKey=ready?key:'empty';
 if(bedRenderedKey!==renderedKey||(!animate&&!bedCanvas.hidden)){
  if(bedRaf)cancelAnimationFrame(bedRaf);
  bedRaf=0;bedFrame=-1;bedEpoch=performance.now();
  bedCanvas.hidden=true;room.removeAttribute('data-quilt-motion');
 }
 bedKey=next;bedCurrentImage=image;bedRenderedKey=renderedKey;
 if(animate&&!bedRaf){bedEpoch=performance.now();bedFrame=-1;bedRaf=requestAnimationFrame(drawQuilt);}
}
for(const id of ['player','agent'])$(id).addEventListener('poseframe',syncBedOccupancy);
reducedBedMotion.addEventListener('change',syncBedOccupancy);
function placeMenu(){
 if(!openProp)return;
 const parent=menu.offsetParent.getBoundingClientRect(),anchor=openProp.getBoundingClientRect();
 const left=Math.min(parent.width-menu.offsetWidth-8,Math.max(8,anchor.left+anchor.width/2-parent.left-menu.offsetWidth/2));
 const base=anchor.bottom-parent.top,above=anchor.top-parent.top-menu.offsetHeight-6;
 menu.style.left=left+'px';menu.style.top=((base+menu.offsetHeight+8<=parent.height)?base+5:Math.max(6,above))+'px';
}
function openAgentMenu(){
 if(remote||!state)return;
 if(openProp===agentHit){closeMenu();return;}
 closeMenu(false);openProp=agentHit;agentHit.setAttribute('aria-expanded','true');$('object-name').textContent=state.room.agent+' · 互动';options.replaceChildren();
 const choices=affectionActions(activeCasts.player,activeCasts.agent);
 if(state.pair){
  const b=document.createElement('button');b.type='button';b.textContent='结束'+affectionLabels[state.pair.action??'hold-hands'];b.onclick=()=>{closeMenu(false);void event('interact',{action:'stand',spot:'window'});};options.append(b);
 }else for(const action of choices){
  const def=affectionFor(activeCasts.player,activeCasts.agent,action);if(def)requestAffectionAsset(def);
  const b=document.createElement('button');b.type='button';b.dataset.affection=action;b.onclick=()=>{if(!affectionAvailable(action))return;closeMenu(false);void invite({spot:'window',action,text:affectionInviteText(action)});};options.append(b);
 }
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent='取消';cancel.onclick=()=>closeMenu(false);options.append(cancel);
 refreshHandshakeButton();
 menu.hidden=false;placeMenu();options.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
}
function openMenu(btn,spot){
 if(openProp===btn){closeMenu();return;}
 closeMenu(false);openProp=btn;menu.dataset.fridgeOpen=String(spot==='fridge'&&Boolean(state?.fixtures?.fridge));btn.setAttribute('aria-expanded','true');$('object-name').textContent=btn===catView.button?'小猫':props[spot][4];
 const items=remote?[['approach','走到这里']]:spot==='fridge'&&state?.fixtures?.fridge?
  [...(state.fridgeFoods??[]).map(f=>['food:'+f.id,'吃'+f.label]),['fridge-close','关上冰箱']]:props[spot][5].map(v=>[...v]);
 if(!remote){
  const couch=['sofa','tv'].includes(spot)&&['sofa','tv','tea'].includes(state?.player);
  const sameSeat=state?.playerAction&&(state.player===spot||couch);
  if(sameSeat){
   items.unshift(['stand',spot==='treadmill'?'停止跑步':'站起']);
   const duplicate=items.findIndex(([key])=>key===state.playerAction);
   if(duplicate>=0)items.splice(duplicate,1);
  }
  for(const item of items){
   if(item[0]==='toggle-tv')item[1]=(room.dataset.tv==='on'?'关闭':'打开')+'电视';
   if(item[0]==='toggle-lamp')item[1]=(room.dataset.lamp==='on'?'关闭':'打开')+'床头灯';
  }
 }
 options.replaceChildren();
 for(const [key,name] of [...items,['cancel','取消']]){
  if(spot==='door'&&['online-enter','online-setup'].includes(key)&&!remote){
   const link=document.createElement('a');link.className='door-link';link.dataset.menuKey=key;link.href=key==='online-setup'?'/online/setup':'/online/enter';link.target='_blank';link.rel='noopener noreferrer';link.textContent=name;link.title='打开星庭，保留当前房间';link.onclick=()=>closeMenu(false);options.append(link);continue;
  }
  const b=document.createElement('button');b.type='button';b.textContent=busyFor(spot,key)?name+'（占用中）':name;b.disabled=Boolean(busyFor(spot,key));b.dataset.menuKey=key;b.dataset.label=name;
  b.onclick=()=>key==='cancel'?closeMenu():action(key,spot);options.append(b);
 }
 menu.hidden=false;syncFixtureOutline();placeMenu();options.querySelector('button:not(:disabled),a[href]')?.focus({preventScroll:true});
}
// An independent silhouette layer preserves generously sized, keyboard-accessible hit areas.
const ns='http://www.w3.org/2000/svg';
const outlineSvg=document.createElementNS(ns,'svg');
outlineSvg.setAttribute('viewBox',`0 0 ${W} ${H}`);
outlineSvg.setAttribute('class','fixture-outline-layer');
outlineSvg.setAttribute('aria-hidden','true');
const activeContour=document.createElementNS(ns,'path');
activeContour.setAttribute('vector-effect','non-scaling-stroke');
outlineSvg.append(activeContour);
$('hotspots').prepend(outlineSvg);
let hoverFixture=null,focusFixture=null;
function syncFixtureOutline(next=state){
 const fixture=openProp===catView.button?'cat-direct':(openProp?.dataset.spot??focusFixture??hoverFixture);
 catView.el.toggleAttribute('data-cat-highlight',fixture==='cat-direct');
 const contour=fixture==='fridge'&&next?.fixtures?.fridge?'fridge-open':fixture;
 const path=skinDecor[currentAppearance]?.outlines?.[contour]??fixtureOutlines[contour]??'';
 // The three painted cat-tree contours share the original x origin.
 if(contour==='cat')activeContour.setAttribute('transform','translate('+(roomLayout.catTreeX-997)+' 0)');
 else activeContour.removeAttribute('transform');
 if(activeContour.getAttribute('d')!==path)activeContour.setAttribute('d',path);
 outlineSvg.dataset.active=fixture??'';
}
const agentHit=document.createElement('button');agentHit.type='button';agentHit.className='agent-hit';agentHit.setAttribute('aria-label','与Agent互动');agentHit.setAttribute('aria-controls','object-menu');agentHit.setAttribute('aria-expanded','false');agentHit.hidden=true;room.append(agentHit);
agentHit.addEventListener('click',e=>{e.stopPropagation();openAgentMenu();});
function updateAgentHit(){
 const paired=room.hasAttribute('data-handhold')&&!handArt.hidden;
 const a=paired?handArt:$('agent'),box=a.getBoundingClientRect(),scene=room.getBoundingClientRect();
 agentHit.hidden=Boolean(remote||state?.onlineVisit?.away||!actors.agent.point()||!box.width);
 if(agentHit.hidden||!scene.width)return;
 // During a composite, both actual characters may be shifted (lifted) relative
 // to their nominal idle wrappers. The pair's visible art remains clickable.
 const margin=paired?.08:.25,top=paired?.06:.07,width=paired?.84:.50,height=paired?.86:.63;
 Object.assign(agentHit.style,{left:(box.left+box.width*margin-scene.left)/scene.width*100+'%',top:(box.top+box.height*top-scene.top)/scene.height*100+'%',width:box.width*width/scene.width*100+'%',height:box.height*height/scene.height*100+'%'});
 if(openProp===agentHit)placeMenu();
}
$('agent').addEventListener('walkpoint',updateAgentHit);$('agent').addEventListener('poseframe',updateAgentHit);window.addEventListener('resize',updateAgentHit);
const handArt=document.createElement('div');handArt.className='handhold-art';handArt.hidden=true;handArt.setAttribute('aria-hidden','true');room.append(handArt);
let handRaf=0,handStart=0,handKey=null,finishedAffectionKey=null;
const affectionAssets=new Map();
function affectionAvailable(action){
 const def=affectionFor(activeCasts.player,activeCasts.agent,action);
 return Boolean(def&&affectionAssets.get(def.assetKey)?.ready);
}
function syncAffectionSelection(next){
 const definitions=remote?[]:affectionActions(activeCasts.player,activeCasts.agent).map(action=>affectionFor(activeCasts.player,activeCasts.agent,action)).filter(Boolean);
 const current=new Set(definitions.map(def=>def.assetKey));
 for(const key of affectionAssets.keys())if(!current.has(key))affectionAssets.delete(key);
 for(const def of definitions)if(def.action==='hold-hands'||next.pair?.action===def.action||next.agentInvitation?.action===def.action||openProp===agentHit)requestAffectionAsset(def);
}
function refreshHandshakeButton(){
 if(openProp!==agentHit)return;
 for(const btn of options.querySelectorAll('[data-affection]')){
  const action=btn.dataset.affection,label=affectionLabels[action],def=affectionFor(activeCasts.player,activeCasts.agent,action);
  const asset=def&&affectionAssets.get(def.assetKey);
  btn.disabled=!asset?.ready||!state?.binding||state?.job?.phase==='working'||manual||transmitting||Boolean(state?.pair);
  btn.textContent=!def?label+'（待制作）':asset?.ready?label:asset?.failed?label+'（加载失败）':label+'（加载中）';
  let retry=options.querySelector('[data-affection-retry="'+action+'"]');
  if(asset?.failed){
   if(!retry){retry=document.createElement('button');retry.type='button';retry.dataset.affectionRetry=action;retry.textContent='重新加载'+label+'素材';btn.after(retry);}
   retry.onclick=()=>requestAffectionAsset(def,true);
  }else retry?.remove();
 }
}
function requestAffectionAsset(def,retry=false){
 if(!def||affectionAssets.has(def.assetKey)&&!retry)return;
 const image=new Image(),asset={image,ready:false,failed:false};affectionAssets.set(def.assetKey,asset);
 image.src=def.url+(retry?'?retry='+Date.now():'');
 // Only the current cast/action set is retained. Late decode events cannot alter newer selections.
 const finished=ok=>{if(affectionAssets.get(def.assetKey)!==asset)return;
  asset.ready=ok&&image.naturalWidth===def.width&&image.naturalHeight===def.height;asset.failed=!asset.ready;
  const loadError=affectionLabels[def.action]+'素材加载或尺寸校验失败，请重新加载。';
  if(!asset.ready)alerts(loadError);
  else if($('alert').textContent===loadError)alerts('');
  refreshHandshakeButton();if(state)renderAgentInvite(state);syncHandhold();
 };
 image.decode().then(()=>finished(true),()=>finished(false));
 if(retry){refreshHandshakeButton();if(state)renderAgentInvite(state);}
}
function syncHandhold(){
 const pair=state?.pair,action=pair?.action??'hold-hands',def=pair?affectionFor(activeCasts.player,activeCasts.agent,action):null,geometry=def?affectionGeometry(def):null;
 if(pair&&def&&!remote)requestAffectionAsset(def);
 const asset=def&&affectionAssets.get(def.assetKey);
 const both=Boolean(pair&&Date.now()<pair.until&&def&&geometry&&pair.signature===def.signature&&!remote&&!manual&&asset?.ready&&state.playerAction===action&&state.avatarAction===action&&['player','agent'].every(k=>{const p=actors[k].point(),t=geometry.floor[k];const el=$(k).querySelector('.person-raster'),cast=activeCasts[k];return p&&el?.dataset.skin===cast.skin&&el?.dataset.who===cast.who&&!actors[k].busy&&Math.hypot(p.x-t.x,p.y-t.y)<1;}));
 if(!both){const wasVisible=!handArt.hidden;handArt.hidden=true;room.removeAttribute('data-handhold');delete room.dataset.affectionAction;handKey=null;if(wasVisible)updateAgentHit();if(pair&&!handRaf&&!remote&&asset?.ready&&Date.now()<pair.until)handRaf=requestAnimationFrame(()=>{handRaf=0;syncHandhold();});return;}
 const image='url("'+asset.image.src+'")';if(handArt.style.backgroundImage!==image)handArt.style.backgroundImage=image;
 const key=pair.id+':'+action;if(handKey!==key){handKey=key;handStart=performance.now();}
 Object.assign(handArt.style,{left:pct(geometry.x,W),top:pct(geometry.y,H),width:pct(geometry.width,W),height:pct(geometry.height,H),zIndex:String(geometry.depth)});
 const wasHidden=handArt.hidden;handArt.hidden=false;room.setAttribute('data-handhold','');room.dataset.affectionAction=action;if(wasHidden)updateAgentHit();
 const elapsed=performance.now()-handStart,endsAt=affectionEndsAt(action);
 const f=affectionFrame(action,elapsed,matchMedia('(prefers-reduced-motion: reduce)').matches);handArt.style.backgroundPositionX=(f*100/3)+'%';
 if(endsAt!==null&&elapsed>=endsAt&&finishedAffectionKey!==key){
  finishedAffectionKey=key;void event('finish-affection',{pairId:pair.id});return;
 }
 if(!handRaf)handRaf=requestAnimationFrame(()=>{handRaf=0;syncHandhold();});
}
for(const k of ['agent','player'])$(k).addEventListener('poseframe',syncHandhold);
const catButton=catView.button;
catButton.addEventListener('click',e=>{e.stopPropagation();openMenu(catButton,'cat');});
catButton.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){hoverFixture='cat-direct';syncFixtureOutline();}});
catButton.addEventListener('pointerleave',()=>{if(hoverFixture==='cat-direct'){hoverFixture=null;syncFixtureOutline();}});
catButton.addEventListener('focus',()=>{if(catButton.matches(':focus-visible')){focusFixture='cat-direct';syncFixtureOutline();}});
catButton.addEventListener('blur',()=>{if(focusFixture==='cat-direct'){focusFixture=null;syncFixtureOutline();}});
catButton.addEventListener('catpoint',()=>{if(openProp===catButton)placeMenu();});
for(const [spot,[x,y,w,h,label]] of Object.entries(props)){
 const b=document.createElement('button');b.type='button';b.className='hotspot';b.dataset.spot=spot;
 b.setAttribute('aria-label',label);b.setAttribute('aria-controls','object-menu');b.setAttribute('aria-expanded','false');
 Object.assign(b.style,{left:pct(x,W),top:pct(y,H),width:pct(w,W),height:pct(h,H)});
 const t=document.createElement('b');t.textContent=label;t.setAttribute('aria-hidden','true');b.append(t);
 b.onclick=e=>{e.stopPropagation();openMenu(b,spot);};
 b.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch'){hoverFixture=spot;syncFixtureOutline();}});
 b.addEventListener('pointerleave',()=>{if(hoverFixture===spot){hoverFixture=null;syncFixtureOutline();}});
 b.addEventListener('focus',()=>{if(b.matches(':focus-visible')){focusFixture=spot;syncFixtureOutline();}});
 b.addEventListener('blur',()=>{if(focusFixture===spot){focusFixture=null;syncFixtureOutline();}});
 $('hotspots').append(b);
}
for(const [x,y,w,h] of groundShadows){
 const shadow=document.createElement('div');shadow.className='ground-shadow';
 Object.assign(shadow.style,{left:pct(x,W),top:pct(y,H),width:pct(w,W),height:pct(h,H)});
 $('furniture').append(shadow);
}
for(const [fixture,kinds] of Object.entries(lighting))for(const [kind,[x,y,w,h,depth]] of Object.entries(kinds)){
 const glow=document.createElement('div');glow.className='room-glow';glow.dataset.fixture=fixture;glow.dataset.kind=kind;
 Object.assign(glow.style,{left:pct(x,W),top:pct(y,H),width:pct(w,W),height:pct(h,H),zIndex:String(Math.round(depth)+10)});
 $('furniture').append(glow);
}
const cameraButtons=[...document.querySelectorAll('[data-camera]')];
const mediaReduce=matchMedia('(prefers-reduced-motion: reduce)');
const scrollCamera=(left,behavior='instant')=>scroller.scrollTo({left,behavior});
for(const btn of cameraButtons)btn.onclick=()=>{
 closeMenu(false);scrollCamera(btn.dataset.camera==='bedroom'?scroller.scrollWidth-scroller.clientWidth:0,mediaReduce.matches?'instant':'smooth');
};
scroller.addEventListener('scroll',()=>{
 placeMenu();
 const range=scroller.scrollWidth-scroller.clientWidth;
 for(const btn of cameraButtons)btn.setAttribute('aria-pressed',String(btn.dataset.camera==='bedroom'?range>0&&scroller.scrollLeft>=range/2:scroller.scrollLeft<Math.max(1,range/2)));
},{passive:true});
$('player').addEventListener('walkpoint',({detail})=>{
 if(!detail)return;
 const width=scroller.clientWidth,scale=room.offsetWidth/W;
 if(room.offsetWidth<=width)return;
 const x=detail.x*scale-localScroll();
 if(x<width*.2||x>width*.8)scrollCamera(detail.x*scale-(x<width*.2?width*.2:width*.8));
});
const localScroll=()=>scroller.scrollLeft;
room.addEventListener('click',e=>{
 if(e.target.closest('button'))return;
 closeMenu(false);room.focus({preventScroll:true});const r=room.getBoundingClientRect();
 const p={x:Math.round((e.clientX-r.left)*W/r.width),y:Math.round((e.clientY-r.top)*H/r.height)};
 if(walkable(p.x,p.y))playerWalk(p,{click:true});
});
document.addEventListener('pointerdown',e=>{if(openProp&&!menu.contains(e.target)&&!e.target.closest('.hotspot,.room-cat-hit,.agent-hit'))closeMenu(false);});
window.addEventListener('resize',placeMenu);
const keys={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&openProp){e.preventDefault();closeMenu();return;}
 if(!Object.hasOwn(keys,e.key)||e.ctrlKey||e.altKey||e.metaKey||openProp||document.querySelector('dialog[open]')||e.target.closest?.('input, textarea, select, [contenteditable]'))return;
 const at=current();if(!at)return;
 e.preventDefault();const now=performance.now();
 if(e.repeat&&now-lastKey<140)return;lastKey=now;
 const [dx,dy]=keys[e.key],step=18;
 const p={x:Math.max(bounds.x,Math.min(bounds.x2,at.x+dx*step)),y:Math.max(bounds.y,Math.min(bounds.y2,at.y+dy*step))};
 if(remote){
  const direction=([x,y])=>{
   const forward=(x-at.x)*dx+(y-at.y)*dy;
   return forward>14?Math.hypot(x-at.x,y-at.y)+Math.abs((x-at.x)*dy-(y-at.y)*dx)*1.7:Infinity;
  };
  const candidate=Object.entries(spots).filter(([k])=>k!==remote.player).sort((a,b)=>direction(a[1])-direction(b[1]))[0];
  if(candidate&&Number.isFinite(direction(candidate[1])))visitor.move(candidate[0]);
 }else playerWalk(p,{key:true});
});
$('codex-pause').onclick=async()=>{
 if(remote||!state?.codex)return;
 $('codex-pause').disabled=true;
 try{await event('codex-pause',{paused:!state.codex.paused});}
 finally{$('codex-pause').disabled=false;}
};
const chatInput=$('text'),sendButton=$('send').querySelector('button');
let draftVersion=0,sending=false;
chatInput.addEventListener('input',()=>draftVersion++);
$('send').onsubmit=async e=>{
 e.preventDefault();
 const text=chatInput.value,version=draftVersion;
 if(remote||sending||!text.trim())return;
 sending=sendButton.disabled=true;
 try{
  if(await event('chat',{text})&&version===draftVersion)chatInput.value='';
 }finally{sending=false;sendButton.disabled=Boolean(remote);}
};
const skinPicker=mountSkinPicker($('decor'));
const characterPicker=mountCharacterPicker($('decor'));
$('setup').onclick=()=>{if(!state||remote)return;for(const k of ['name','agent','owner','theme'])$('decor').elements[k].value=state.room[k];
skinPicker.set(state.room.skin);
characterPicker.set(state.room);
$('decor').elements.art.value='';$('decor').elements.clear.checked=false;$('decor-error').textContent='';$('dialog').showModal();};
$('close').onclick=()=>$('dialog').close();
function readArt(file){
 if(file.size>5000000||!['image/png','image/jpeg','image/webp'].includes(file.type))return Promise.reject(new Error('只允许 5 MB 以内的 PNG、JPG、WebP'));
 return new Promise((resolve,reject)=>{
  const u=URL.createObjectURL(file),i=new Image();
  i.onerror=()=>{URL.revokeObjectURL(u);reject(new Error('图片无法打开'));};
  i.onload=()=>{URL.revokeObjectURL(u);try{const cv=document.createElement('canvas'), z=Math.min(1,480/Math.max(i.width,i.height));cv.width=Math.max(1,i.width*z);cv.height=Math.max(1,i.height*z);cv.getContext('2d').drawImage(i,0,0,cv.width,cv.height);resolve(cv.toDataURL('image/jpeg',.84));}catch(e){reject(e)}};
  i.src=u;
 });
}
$('decor').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target), obj=Object.fromEntries(['name','agent','owner','theme'].map(k=>[k,f.get(k)]));obj.skin=skinPicker.get();Object.assign(obj,characterPicker.get());const file=f.get('art');
$('decor-error').textContent='';
try{if(file?.name)obj.art=await readArt(file);else if(f.get('clear'))obj.art='';
if(await event('customize',obj))$('dialog').close();else $('decor-error').textContent=$('alert').textContent;
}catch(e){$('decor-error').textContent=e.message}};
