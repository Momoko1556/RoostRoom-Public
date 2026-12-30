import {test} from 'node:test';
import assert from 'node:assert/strict';
import {create,apply,settle,inbox,view} from '../room.mjs';
let serial=0;
const at=1000000;
const binding={adapter:'test',thread:'A',agent:'one'};
const evt=(s,kind,extra={},clock=at)=>apply(s,{id:'evt'+(++serial),kind,...extra},clock);
const bound=()=>evt(create(at),'bind',binding);
test('low needs route through sleep, food and games until recovery',()=>{
 const s=create(at);s.needs={energy:20,food:20,mood:20};
 assert.equal(settle(s,at).avatar,'bed');
 assert.equal(settle(s,at+18*60000).avatar,'fridge');
 assert.equal(settle(s,at+30*60000).avatar,'tv');
 assert.equal(settle(s,at+60*60000).avatar,'window');
});
test('actual task takes precedence; an active invitation intent resumes afterward',()=>{
 const s=bound();
 evt(s,'intent',{...binding,spot:'tea'});assert.equal(s.avatar,'tea');
 evt(s,'job',{...binding,phase:'working',jobId:'job'});assert.equal(s.avatar,'desk');
 evt(s,'job',{...binding,phase:'finished',jobId:'job'},at+1000);assert.equal(s.avatar,'tea');
});
test('work without heartbeat expires rather than looking active indefinitely',()=>{
 const s=bound();
 evt(s,'job',{...binding,phase:'working',jobId:'job'});
 assert.equal(settle(s,at+46000).job.phase,'unknown');assert.notEqual(s.avatar,'desk');
});
test('intent expires, survives no fictional hidden task',()=>{
 const s=bound();evt(s,'intent',{...binding,spot:'door',duration:5000});
 assert.equal(s.avatar,'door');assert.equal(settle(s,at+6000).avatar,'window');
});
test('event and correlated reply de-duplicate',()=>{
 const s=bound();const input={id:'ask',kind:'invite',text:'来喝茶？'};
 apply(s,input,at);apply(s,input,at);assert.equal(s.messages.length,1);
 evt(s,'reply',{...binding,text:'好',replyTo:'ask'});
 assert.throws(()=>evt(s,'reply',{...binding,text:'好',replyTo:'ask'}),/已回复/);
 assert.equal(s.messages.length,2);assert.deepEqual(inbox(s,binding).map(e=>e.id),['ask']);
});
test('thread, adapter and agent all isolate the inbox and visible chat',()=>{
 const s=bound();evt(s,'chat',{text:'only A'});
 for(const b of [{...binding,thread:'B'},{...binding,agent:'two'},{...binding,adapter:'other'}]){
  assert.throws(()=>inbox(s,b),/绑定/);
  assert.throws(()=>evt(s,'intent',{...b,spot:'tea'}),/绑定/);
  evt(s,'bind',b);assert.equal(view(s).messages.length,0);
  evt(s,'bind',binding);
 }
 assert.equal(view(s).messages[0].text,'only A');
});
test('unbound messages never forward retroactively',()=>{
 const s=create(at);evt(s,'chat',{text:'private'});evt(s,'bind',binding);assert.equal(inbox(s,binding).length,0);
});
test('unsafe art protocols are not stored and state extracts no bridge secrets',()=>{
 const s=bound();evt(s,'customize',{art:'data:image/svg+xml;base64,PHN2Zz4=',name:'小屋'});const v=view(s);
 assert.equal(v.room.art,'');assert.deepEqual(v.binding,{adapter:'test'});assert.equal(v.room.name,'小屋');
});
test('legacy saves derive standing position; movement leaves the resting pose',()=>{
 const legacy=create(at);
 legacy.player='tea';
 delete legacy.playerPosition;
 delete legacy.playerPose;
 assert.equal(view(legacy).player,'tea');
 assert.equal(view(legacy).playerPose,'standing');
 assert.ok(Number.isFinite(view(legacy).playerPosition.x));
 evt(legacy,'interact',{action:'rest',spot:'bed'});
 assert.equal(view(legacy).playerPose,'resting');
 assert.throws(()=>evt(legacy,'player',{x:400,y:224}),/坐标/);
 assert.throws(()=>evt(legacy,'player',{x:'400',y:400}),/坐标/);
 evt(legacy,'player',{x:400.25,y:455.5});
 assert.deepEqual(view(legacy).playerPosition,{x:400.25,y:455.5});
 assert.equal(view(legacy).playerPose,'standing');
 evt(legacy,'player',{spot:'tea'});
 assert.equal(view(legacy).player,'tea');
});
test('furniture interaction verifies action and spot, and only rests persist',()=>{
 const s=create(at);
 for(const [action,spot] of Object.entries({type:'desk',drink:'tea',play:'tv',reach:'fridge'})){
  assert.throws(()=>evt(s,'interact',{action,spot:'window'}),/物品/);
  evt(s,'interact',{action,spot});
  const next=view(s);
  assert.equal(next.player,spot);
  assert.equal(next.playerPose,action==='drink'?'resting':'standing');
  assert.equal(next.playerAction,action);
  assert.ok(next.playerActionUntil>at);
  assert.equal(view(settle(s,next.playerActionUntil)).playerAction,action==='drink'?'sit':null);
 }
 assert.throws(()=>evt(s,'interact',{action:'dance',spot:'window'}),/互动/);
 assert.throws(()=>evt(s,'interact',{action:'lie',spot:'sofa'}),/物品/);
 evt(s,'interact',{action:'lie',spot:'bed'});
 assert.equal(view(settle(s,at+60000)).playerAction,'lie');
 assert.equal(view(s).playerPose,'resting');
 assert.equal(view(s).playerActionUntil,null);
 evt(s,'player',{spot:'tea'},at+61000);
 assert.equal(view(s).playerAction,null);
 // An old disk record had only resting pose and a compatible spot.
 delete s.playerAction;
 delete s.playerActionUntil;
 s.player='sofa';s.playerPose='resting';
 assert.equal(view(s).playerAction,'sit');
 evt(s,'interact',{action:'stand'},at+62000);
 assert.equal(view(s).playerPose,'standing');
 assert.equal(view(s).playerAction,null);
});

test('TV watch shares the lounge seat, and fixture switches persist separately',()=>{
 const s=create(at);
 assert.deepEqual(view(s).fixtures,{tv:false,lamp:true,fridge:false});
 evt(s,'fixture',{fixture:'lamp',on:false});
 assert.deepEqual(view(s).fixtures,{tv:false,lamp:false,fridge:false});
 evt(s,'interact',{action:'watch',spot:'tv'});
 assert.equal(view(s).playerAction,'watch');assert.equal(view(s).playerPose,'resting');
 assert.equal(view(s).fixtures.tv,true);
 assert.deepEqual(view(s).playerPosition,{x:659,y:345});
 evt(s,'fixture',{fixture:'tv',on:false});
 assert.deepEqual(view(s).fixtures,{tv:false,lamp:false,fridge:false});
 assert.equal(view(s).player,'sofa');assert.equal(view(s).playerAction,'sit');
 assert.throws(()=>evt(s,'fixture',{fixture:'lamp',on:1}),/开关/);
 assert.throws(()=>evt(s,'fixture',{fixture:'door',on:true}),/灯具/);
});
test('co-use needs an independent bound action and leaves the other occupant alone',()=>{
 const s=bound();
 evt(s,'interact',{spot:'sofa',action:'read'});
 const invite=evt(s,'invite',{spot:'sofa',action:'read',text:'一起读书'}).events.at(-1);
 assert.notEqual(view(s).avatarAction,'read');
 assert.equal(inbox(s,binding).at(-1).action,'read');
 assert.throws(()=>evt(s,'intent',{...binding,thread:'wrong',spot:'sofa',action:'read'}),/绑定/);
 assert.throws(()=>evt(s,'intent',{...binding,spot:'sofa',action:'nap',inviteId:invite.id}),/邀请/);
 evt(s,'intent',{...binding,spot:'sofa',action:'read',inviteId:invite.id});
 assert.equal(view(s).avatarAction,'read');
 assert.equal(view(s).playerAction,'read');
 evt(s,'interact',{action:'stand'});
 assert.equal(view(s).avatarAction,'read');
 assert.equal(view(s).playerAction,null);
 evt(s,'interact',{spot:'bed',action:'lie'});
 evt(s,'intent',{...binding,spot:'bed',action:'lie'});
 evt(s,'job',{...binding,jobId:'work',phase:'working'});
 assert.equal(view(s).avatarAction,'type');
 assert.equal(view(s).playerAction,'lie');
 evt(s,'job',{...binding,jobId:'work',phase:'finished'});
 assert.equal(view(s).avatarAction,'lie');
});
test('eating affects only the actor, once per accepted Agent intent',()=>{
 const s=bound(), before=s.needs.food;
 evt(s,'fixture',{fixture:'fridge',on:true});
 evt(s,'interact',{action:'eat',spot:'fridge',food:'pastry'});
 assert.equal(s.needs.food,before);
 const intent={...binding,kind:'intent',action:'eat',spot:'fridge',id:'unique-eat'};
 apply(s,intent,at);assert.equal(s.needs.food,before);
 assert.equal(view(s).avatarWaitingFor,'fridge');
 assert.equal(view(s).furnitureUse.fridge,'player');
 evt(s,'interact',{action:'stand'});
 assert.equal(s.needs.food,before+18);
 apply(s,intent,at);settle(s,at);
 assert.equal(s.needs.food,before+18);
 evt(s,'interact',{action:'desk-play',spot:'desk'});
 assert.equal(view(s).playerAction,'desk-play');
 assert.equal(view(s).avatarAction,'eat');
});
test('exclusive work desk preserves owner action and starts real work pose immediately after release',()=>{
 const s=bound();
 evt(s,'interact',{action:'desk-play',spot:'desk'});
 const before=view(s);
 evt(s,'job',{...binding,jobId:'work',phase:'working'});
 assert.equal(view(s).activity,'working');
 assert.equal(view(s).playerAction,'desk-play');
 assert.deepEqual(view(s).playerPosition,before.playerPosition);
 assert.equal(view(s).avatarWaitingFor,'desk');
 assert.equal(view(s).furnitureUse.desk,'player');
 settle(s,before.playerActionUntil);
 assert.equal(view(s).avatarWaitingFor,null);
 assert.equal(view(s).avatarAction,'type');
 assert.equal(view(s).furnitureUse.desk,'agent');
 assert.throws(()=>evt(s,'interact',{action:'desk-play',spot:'desk'},before.playerActionUntil),/使用/);
 evt(s,'job',{...binding,jobId:'work',phase:'finished'},before.playerActionUntil);
 assert.equal(view(s).furnitureUse.desk,null);
});

test('same binding neither extends a heartbeat nor reapplies an accepted intent; rebinding resets',()=>{
 const s=bound();
 evt(s,'invite',{text:'一起喝茶',spot:'tea',action:'drink'});
 const inviteId=s.events.at(-1).id;
 evt(s,'job',{...binding,phase:'working',jobId:'job'});
 evt(s,'intent',{...binding,spot:'tea',action:'drink',inviteId,duration:15000},at+10);
 evt(s,'bind',binding,at+46000);
 assert.equal(s.job.phase,'unknown');
 assert.equal(s.job.until,at+45000);
 assert.equal(s.avatarAction,'drink');
 assert.equal(s.intent.until,at+61000);
 assert.equal(s.intent.applied,true);
 evt(s,'bind',binding,at+46000);
 assert.equal(s.intent.until,at+61000);
 evt(s,'bind',{...binding,thread:'B'},at+46000);
 assert.equal(s.job,null);
 assert.equal(s.intent,null);
 assert.deepEqual(inbox(s,{...binding,thread:'B'}),[]);
 assert.throws(()=>evt(s,'job',{...binding,phase:'finished',jobId:'job'},at+46000),/会话绑定不匹配/);
 const other={...binding,thread:'B'};
 evt(s,'job',{...other,phase:'working',jobId:'other'},at+46000);
 evt(s,'intent',{...other,spot:'tea',action:'drink'},at+46000);
 evt(s,'unbind',other,at+46000);
 assert.equal(s.job,null);
 assert.equal(s.intent,null);
});
test('opening and closing fridge is separate from one duplicate-safe food action',()=>{
 const s=create(at);
 assert.throws(()=>evt(s,'interact',{spot:'fridge',action:'eat',food:'pastry'}),/打开/);
 evt(s,'fixture',{fixture:'fridge',on:true});
 assert.equal(view(s).fixtures.fridge,true);
 assert.equal(view(s).player,'door');
 assert.equal(view(s).playerAction,null);
 assert.equal(Object.hasOwn(view(s),'playerFood'),false);
 const agentFood=s.needs.food;
 assert.throws(()=>evt(s,'interact',{spot:'fridge',action:'eat',food:'missing'}),/选择/);
 const meal={id:'meal-a',kind:'interact',spot:'fridge',action:'eat',food:'pastry'};
 apply(s,meal,at);
 assert.equal(view(s).playerAction,'eat');
 assert.equal(view(s).playerFoodChoice,'pastry');
 assert.equal(view(s).fixtures.fridge,false);
 assert.equal(Object.hasOwn(view(s),'playerFood'),false);
 assert.equal(s.needs.food,agentFood);
 const disk=JSON.parse(JSON.stringify(s));
 disk.events=[]; // A durable meal receipt still blocks a replay after recent-event eviction.
 evt(disk,'fixture',{fixture:'fridge',on:true});
 apply(disk,meal,at);
 assert.equal(view(disk).playerAction,'eat');
 assert.equal(view(disk).fixtures.fridge,true); // Replay did not close the newly opened fridge.
 assert.equal(Object.hasOwn(view(disk),'playerFood'),false);
 assert.equal(view(settle(disk,at+26000)).fixtures.fridge,false);
 assert.equal(view(disk).playerFoodChoice,null);
});

test('after tea Peach stays seated on the sofa and Agent control remains independent',()=>{
 const s=bound();
 evt(s,'intent',{...binding,spot:'tea',action:'drink',duration:30000});
 evt(s,'interact',{spot:'tea',action:'drink'},at);
 assert.equal(view(s).playerAction,'drink');
 settle(s,at+4001);
 assert.equal(view(s).player,'sofa');
 assert.equal(view(s).playerPose,'resting');
 assert.equal(view(s).playerAction,'sit');
 assert.equal(view(s).avatarAction,'drink');
 evt(s,'interact',{action:'stand'},at+4100);
 assert.equal(view(s).playerAction,null);
 assert.equal(view(s).avatarAction,'drink');
});
test('system-only ordinary life waits, survives repeated reads, alternates, and persists',()=>{
 let s=create(at);s.needs.food=92;
 for(let i=1000;i<10000;i+=1000)assert.equal(settle(s,at+i).avatar,'window');
 settle(s,at+10000);
 assert.equal(view(s).avatarAction,'read');
 assert.equal(view(s).activity,'routine');
 const end=view(s).routine.until;
 s=JSON.parse(JSON.stringify(s));
 settle(s,at+11000);assert.equal(view(s).routine.until,end);
 settle(s,end);assert.equal(view(s).avatarAction,null);
 settle(s,end+7500);assert.equal(view(s).avatarAction,'drink');
 assert.equal(view(s).job,null);
});
test('real job, explicit control and critical needs preempt ordinary activity',()=>{
 const s=bound();s.needs.food=92;
 settle(s,at+10000);assert.equal(view(s).avatarAction,'read');
 evt(s,'intent',{...binding,spot:'tea',action:'drink',duration:5000},at+11000);
 assert.equal(view(s).activity,'intent');
 evt(s,'job',{...binding,jobId:'task',phase:'working'},at+12000);
 assert.equal(view(s).activity,'working');assert.equal(view(s).routine,null);
 settle(s,at+58000);
 assert.equal(s.job.phase,'unknown');assert.equal(view(s).activity,'intent');
 evt(s,'unbind',{},at+59000);
 assert.equal(s.job,null);assert.equal(s.intent,null);assert.equal(view(s).avatar,'window');
 settle(s,at+69000);assert.ok(view(s).routine);
 s.needs.energy=8;
 settle(s,at+70000);assert.equal(view(s).avatar,'bed');assert.equal(view(s).routine,null);
});
test('ordinary life does not join occupied seating or switch the owner television on',()=>{
 const s=create(at);s.needs.food=92;
 evt(s,'interact',{spot:'sofa',action:'nap'},at+500);
 settle(s,at+10000);
 assert.equal(view(s).avatarAction,'lie');
 assert.equal(view(s).avatar,'bed');
 assert.equal(view(s).playerAction,'nap');
 settle(s,view(s).routine.until);
 settle(s,at+33000);
 assert.equal(view(s).avatarAction,'desk-play');
 assert.equal(view(s).fixtures.tv,false);
 assert.notEqual(view(s).avatar,'tv');
});
test('cat patrols the tree without Agent, keeps time across save, and declines while asleep',()=>{
 let s=create(at);
 assert.equal(view(s).cat.action,'watch');
 const next=()=>settle(s,s.cat.until);
 next();assert.deepEqual([view(s).cat.perch,view(s).cat.action],['upper','hop']);
 s=JSON.parse(JSON.stringify(s));
 next();assert.deepEqual([view(s).cat.perch,view(s).cat.action],['upper','watch']);
 next();assert.deepEqual([view(s).cat.perch,view(s).cat.action],['middle','hop']);
 next();assert.equal(view(s).cat.action,'groom');
 next();assert.equal(view(s).cat.action,'play');
 next();assert.deepEqual([view(s).cat.perch,view(s).cat.action],['lower','hop']);
 next();assert.deepEqual([view(s).cat.perch,view(s).cat.action],['lower','sleep']);
 const before=s.player;
 assert.throws(()=>evt(s,'interact',{spot:'cat',action:'tease-cat'},at+42000),/稍后/);
 assert.equal(s.player,before);assert.equal(view(s).cat.action,'sleep');
});
test('cat reactions have durable event receipts, cooldown, and do not affect agent appetite',()=>{
 const s=bound(), food=s.needs.food;
 const p={id:'pet-one',kind:'interact',spot:'cat',action:'pet-cat'};
 apply(s,p,at);
 assert.equal(view(s).cat.action,'purr');assert.equal(view(s).cat.lastReaction.by,'player');
 assert.throws(()=>evt(s,'intent',{...binding,spot:'cat',action:'tease-cat'},at+500),/稍后/);
 assert.equal(view(s).needs.food,food);assert.equal(Object.hasOwn(view(s),'playerFood'),false);
 settle(s,at+5000);
 const a={id:'cat-agent',...binding,kind:'intent',spot:'cat',action:'tease-cat'};
 s.cat.until=at+25000;
 apply(s,a,at+9000);
 const arrival=s.intent.arrive;
 assert.ok(arrival>at+9000);
 assert.equal(view(s).cat.lastReaction.by,'player');
 settle(s,arrival);
 assert.equal(view(s).cat.lastReaction.by,'agent');assert.equal(view(s).cat.action,'play');
 assert.equal(view(s).cat.perch,'middle');
 s.events=[];apply(s,a,arrival+500);
 assert.equal(view(s).cat.lastReaction.at,arrival);
 s.events=[];apply(s,p,arrival+500);
 assert.equal(view(s).cat.lastReaction.by,'agent');
});
test('treadmill is exclusive, Agent intent awaits release and each run ends in nine seconds',()=>{
 const s=bound();
 evt(s,'interact',{spot:'treadmill',action:'run'});
 evt(s,'intent',{...binding,spot:'treadmill',action:'run'});
 assert.equal(view(s).furnitureUse.treadmill,'player');
 assert.equal(view(s).avatarWaitingFor,'treadmill');
 settle(s,at+9000);
 assert.equal(view(s).avatarAction,'run');assert.equal(view(s).furnitureUse.treadmill,'agent');
 assert.throws(()=>evt(s,'interact',{spot:'treadmill',action:'run'},at+9001),/使用/);
 assert.equal(s.intent.until-s.intent.arrive,9000);
 const finish=s.intent.until;
 settle(s,finish);
 assert.equal(view(s).furnitureUse.treadmill,null);
 assert.throws(()=>evt(s,'interact',{spot:'cat',action:'run'},finish+1000),/不支持/);
});

test('a postponed cat approach does not trigger an off-screen reaction when work finishes',()=>{
 const s=bound();s.cat.until=at+60000;
 evt(s,'intent',{...binding,spot:'cat',action:'tease-cat'},at+100);
 const oldArrival=s.intent.arrive;
 evt(s,'job',{...binding,jobId:'in-between',phase:'working'},at+200);
 assert.equal(s.intent.arrive,undefined);
 const released=oldArrival+1000;
 evt(s,'job',{...binding,jobId:'in-between',phase:'finished'},released);
 assert.equal(view(s).cat.lastReaction,null);
 assert.ok(s.intent.arrive>released);
 settle(s,s.intent.arrive);
 assert.equal(view(s).cat.lastReaction.by,'agent');
});
test('old upper naps descend one perch at a time and never register a false pet response',()=>{
 const s=bound();
 s.cat={perch:'upper',action:'sleep',until:at+5000,index:4,cooldown:0,lastReaction:null};
 const late=at+720000;
 settle(s,late);
 assert.deepEqual([s.cat.perch,s.cat.action],['middle','hop']);
 settle(s,s.cat.until);assert.equal(s.cat.action,'groom');
 settle(s,s.cat.until);assert.equal(s.cat.action,'play');
 settle(s,s.cat.until);assert.deepEqual([s.cat.perch,s.cat.action],['lower','hop']);
 settle(s,s.cat.until);assert.deepEqual([s.cat.perch,s.cat.action],['lower','sleep']);
 evt(s,'intent',{...binding,spot:'cat',action:'pet-cat'},s.stamp+100);
 assert.equal(s.cat.perch,'middle');
 assert.equal(s.cat.lastReaction,null);
 settle(s,s.intent.arrive);
 assert.equal(s.cat.lastReaction.action,'pet-cat');
});

test('unbound care walks first, survives reload and chains all three needs without a job',()=>{
 let s=create(at);s.needs={energy:15,food:20,mood:25};
 settle(s,at);
 for(const [need,action,target] of [['energy','lie',82],['food','eat',84],['mood','watch',85]]){
  const start=s.needs[need],{arrive,until}=s.care;
  assert.equal(view(s).care.need,need);
  assert.equal(s.avatarAction,action);
  assert.equal(s.binding,null);assert.equal(s.job,null);assert.equal(s.intent,null);
  settle(s,arrive-1);assert.equal(s.needs[need],start);
  s=JSON.parse(JSON.stringify(s));
  settle(s,(arrive+until)/2);assert.ok(Math.abs(s.needs[need]-(start+target)/2)<1e-8);
  settle(s,until);assert.equal(s.needs[need],target);
 }
 assert.equal(s.care,null);assert.equal(s.avatar,'window');
 assert.equal(s.events.length,0);
});
test('offline care respects the player fridge and yields to explicit control',()=>{
 const s=create(at);
 evt(s,'interact',{spot:'fridge',action:'reach'});
 s.needs.food=18;
 settle(s,at+500);assert.equal(s.avatarWaitingFor,'fridge');assert.equal(s.care,null);
 settle(s,at+4000);assert.equal(s.care.action,'eat');
 const end=s.care.until;
 evt(s,'bind',binding,at+4100);
 evt(s,'job',{...binding,jobId:'real',phase:'working'},at+4200);
 assert.equal(s.care,null);assert.equal(s.avatarAction,'type');
 settle(s,end);assert.ok(s.needs.food<20);
 evt(s,'unbind',{},end+1);assert.equal(s.care.action,'eat');
});
test('turning off the TV during a mood break switches to reading',()=>{
 const s=create(at);s.needs.mood=13;
 settle(s,at);assert.equal(s.avatarAction,'watch');
 evt(s,'fixture',{fixture:'tv',on:false},at+6000);
 assert.equal(s.avatarAction,'read');assert.equal(s.fixtures.tv,false);
 settle(s,s.care.until);assert.equal(s.needs.mood,85);assert.equal(s.care,null);
});

test('instant invitations are opt-in, bound, deduplicated and never interrupt real work',()=>{
 const s=bound();
 const request={kind:'invite',spot:'sofa',action:'watch',text:'看电视',id:'watch-invite'};
 evt(s,'invite-mode',{...binding,enabled:true});
 apply(s,request,at);
 assert.equal(s.avatarAction,'watch');
 assert.equal(inbox(s,binding).at(-1).response.status,'accepted');
 const rev=s.revision;
 apply(s,request,at+10);assert.equal(s.revision,rev);
 assert.throws(()=>evt(s,'intent',{...binding,spot:'sofa',action:'watch',inviteId:request.id}),/已处理/);
 evt(s,'job',{...binding,jobId:'work',phase:'working'});
 evt(s,'invite',{spot:'bed',action:'lie',text:'一起休息'});
 assert.equal(inbox(s,binding).at(-1).response.status,'busy');
 assert.equal(s.avatarAction,'type');
 evt(s,'bind',{...binding,thread:'new'});
 evt(s,'invite',{spot:'bed',action:'lie',text:'一起休息'});
 assert.equal(s.intent,null);assert.equal(s.events.at(-1).response,undefined);
});
test('agent food decays, reach gives no calories and idle bound residents can recover',()=>{
 const s=bound();
 evt(s,'intent',{...binding,spot:'fridge',action:'reach',duration:300000});
 settle(s,at+120000);
 assert.equal(Object.hasOwn(view(s),'playerFood'),false);assert.equal(view(s).needs.food,73);
 s.needs.food=0;s.needs.energy=8;
 settle(s,at+301000);
 assert.equal(s.care.need,'food');
 settle(s,s.care.until);
 assert.equal(s.needs.food,84);assert.equal(s.care.need,'energy');
});

const retiredNeeds=['playerEnergy','playerFood','playerMood','playerNeeds','playerOnline'];
function assertNoOwnerNeeds(s){
 for(const key of retiredNeeds){
  assert.equal(Object.hasOwn(s,key),false,key);
  assert.equal(Object.hasOwn(view(s),key),false,key);
 }
}
test('old saves retire owner needs without altering identity, pose, chat or agent needs',()=>{
 const s=create(at);
 Object.assign(s,{playerEnergy:0,playerFood:0,playerMood:0,playerNeeds:{energy:0},playerOnline:true});
 s.room.owner='旧主人';s.room.ownerCast='modern-ink';
 s.messages=[{id:'old-msg',from:'human',text:'旧消息'}];
 s.playerMealIds=['old-meal'];
 s.player='sofa';s.playerPose='resting';s.playerAction='read';
 const needs=structuredClone(s.needs),room=structuredClone(s.room),messages=structuredClone(s.messages);
 const disk=JSON.parse(JSON.stringify(s));
 settle(disk,at);
 assertNoOwnerNeeds(disk);
 assert.equal(view(disk).playerAction,'read');
 assert.deepEqual(disk.needs,needs);assert.deepEqual(disk.room,room);assert.deepEqual(disk.messages,messages);
 assert.deepEqual(disk.playerMealIds,['old-meal']);
});
test('owner actions have no stat limits and remain independent of agent needs',()=>{
 const actions=[['bed','lie'],['sofa','nap'],['sofa','read'],['tea','drink'],['desk','desk-play'],['treadmill','run'],['fridge','eat']];
 for(const [spot,action] of actions){
  const s=create(at),needs=structuredClone(s.needs);
  assertNoOwnerNeeds(s);
  if(action==='eat')evt(s,'fixture',{fixture:'fridge',on:true});
  evt(s,'interact',{spot,action,...(action==='eat'?{food:'pastry'}:{})});
  assert.equal(view(s).playerAction,action);
  assert.deepEqual(s.needs,needs);
  assertNoOwnerNeeds(s);
  settle(s,at+60000);
  assertNoOwnerNeeds(s);
 }
});
test('long gaps do not recreate owner needs and resident still recovers',()=>{
 const s=create(at);s.needs.food=20;
 settle(s,at+1000);assert.equal(s.care.need,'food');
 settle(s,s.care.until);assert.equal(s.needs.food,84);
 settle(s,s.stamp+12*3600000);assertNoOwnerNeeds(s);
 settle(s,s.stamp+2000);assertNoOwnerNeeds(s);
});
test('idle recovery chooses the minimum stat, lets it finish, and works for any binding',()=>{
 for(const [adapter,need,action] of [['CC','energy','lie'],['DSH','food','eat'],['ChatGPT','mood','watch'],['Claude','food','eat'],['Codex','energy','lie']]){
  const s=evt(create(at),'bind',{...binding,adapter});
  s.needs={energy:70,food:71,mood:72,[need]:64};
  settle(s,at+10000);
  assert.equal(s.care.need,need);
  assert.equal(s.avatarAction,action);
  const {until,target}=s.care;
  settle(s,until-100);
  assert.equal(s.care.need,need);
  settle(s,until);
  assert.equal(s.needs[need],target);
  settle(s,until+4000);
  assert.notEqual(s.care.need,need);
 }
});
test('occupied lounge does not strand a resident or force the TV on',()=>{
 const s=create(at);
 evt(s,'interact',{spot:'sofa',action:'sit'});
 s.needs={energy:51,food:49,mood:40};
 settle(s,at+1000);
 assert.equal(s.care.need,'mood');
 assert.equal(s.avatarAction,'desk-play');
 assert.equal(s.fixtures.tv,false);
 settle(s,s.care.until);
 assert.equal(s.care.need,'food');
});
test('idle recovery uses the sofa when the bed is occupied',()=>{
 const s=create(at);
 evt(s,'interact',{spot:'bed',action:'lie'});
 s.needs.energy=45;
 settle(s,at+1000);
 assert.equal(s.avatarAction,'nap');
 assert.equal(s.avatar,'sofa');
});

test('bundled room skins survive saves without changing other settings; invalid choices are atomic',()=>{
 const s=create(at);delete s.room.skin;
 assert.equal(view(s).room.skin,'classic');
 evt(s,'customize',{name:'橡木客厅',theme:'rain',skin:'modern'});
 assert.equal(view(JSON.parse(JSON.stringify(s))).room.skin,'modern');
 evt(s,'customize',{skin:'vintage'});
 assert.deepEqual([view(s).room.name,view(s).room.theme,view(s).room.skin],['橡木客厅','rain','vintage']);
 const before=structuredClone(s);
 assert.throws(()=>evt(s,'customize',{skin:'../../bad',name:'bad'},at+2000),/房间风格/);
 assert.deepEqual(s,before);
 evt(s,'customize',{name:'换个名字'});
 assert.equal(view(s).room.skin,'vintage');
 evt(s,'customize',{skin:'classic'});
 assert.equal(view(s).room.skin,'classic');
});
