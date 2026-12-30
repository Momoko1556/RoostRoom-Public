import test from 'node:test';
import assert from 'node:assert/strict';
import {create,settle,apply,view} from '../room.mjs';
const at=1700000000000;
function seed(index=5){
 const s=create(at);
 s.needs={energy:95,food:95,mood:88};
 s.ordinary.index=index;s.ordinary.next=at;
 s.cat.until=at+60000;
 return s;
}
test('ordinary resident approaches treadmill, only earns after arrival, then stops',()=>{
 const s=seed();settle(s,at);
 let a=s.ordinary.active;assert.equal(a.action,'run');assert.equal(view(s).activity,'routine');assert.equal(s.job,null);assert.equal(s.intent,null);
 assert.ok(a.arrive>at);assert.equal(a.applied,false);
 let energy=s.needs.energy,mood=s.needs.mood;
 settle(s,a.arrive-1);assert.ok(s.needs.energy>energy-1);assert.ok(s.needs.mood<=mood);
 settle(s,a.arrive);assert.equal(a.applied,true);assert.equal(a.until,a.started+9000);
 energy=s.needs.energy;mood=s.needs.mood;
 settle(s,a.until);assert.ok(s.needs.energy<energy-1);assert.ok(s.needs.mood>mood);
 assert.equal(s.avatarAction,null);assert.equal(s.ordinary.active,null);
});
test('cat activities require awake middle perch and react only once after arrival',()=>{
 for(const [index,action,catAction] of [[6,'tease-cat','play'],[7,'pet-cat','purr']]){
  let s=seed(index);settle(s,at);
  let a=s.ordinary.active;assert.equal(a.action,action);assert.equal(s.cat.lastReaction,null);
  settle(s,a.arrive-1);assert.equal(s.cat.lastReaction,null);
  s=JSON.parse(JSON.stringify(s));a=s.ordinary.active;settle(s,a.arrive);
  assert.equal(s.cat.lastReaction.action,action);assert.equal(s.cat.lastReaction.by,'agent');assert.equal(s.cat.action,catAction);
  const result=structuredClone(s.cat.lastReaction);settle(s,a.arrive+1000);assert.deepEqual(s.cat.lastReaction,result);
 }
});
test('sleep, cooldown, other perch, and owner cat activity prevent cat leisure',()=>{
 for(const patch of [{action:'sleep',perch:'lower'},{action:'hop'},{cooldown:at+9000},{perch:'upper'}]){
  const s=seed(6);Object.assign(s.cat,patch);settle(s,at);assert.notEqual(s.avatar,'cat');assert.equal(s.cat.lastReaction,null);
 }
 const s=seed(6);s.player='cat';s.playerAction='tease-cat';s.playerActionUntil=at+60000;settle(s,at);assert.notEqual(s.avatar,'cat');
});
test('low needs and owner treadmill occupancy preempt run',()=>{
 const s=seed();s.needs.energy=49;settle(s,at);assert.equal(s.avatarAction,'lie');assert.notEqual(s.activity,'working');
 const p=seed();p.player='treadmill';p.playerAction='run';p.playerActionUntil=at+60000;settle(p,at);assert.notEqual(p.avatar,'treadmill');
});
test('work interrupts approach, expires, and future ordinary visits still happen',()=>{
 const s=seed(6);settle(s,at);
 const binding={adapter:'test',thread:'thread',agent:'agent'};
 apply(s,{...binding,kind:'bind'},at+1);
 apply(s,{...binding,kind:'job',jobId:'job',phase:'working'},at+5);
 assert.equal(s.avatarAction,'type');assert.equal(s.ordinary.active,null);assert.equal(s.cat.lastReaction,null);
 apply(s,{...binding,kind:'job',jobId:'job',phase:'finished'},at+1000);
 settle(s,at+11000);assert.notEqual(s.activity,'working');
 assert.ok(s.ordinary.active);assert.equal(s.intent,null);
});
test('reopening after a missed cat visit does not fabricate a reaction or retroactive credit',()=>{
 let s=seed(6);settle(s,at);const end=s.ordinary.active.until;
 s=JSON.parse(JSON.stringify(s));const mood=s.needs.mood;
 settle(s,end+30000);assert.equal(s.cat.lastReaction,null);assert.ok(s.needs.mood<=mood);
 assert.equal(s.ordinary.active,null);
 settle(s,end+35000);assert.ok(s.ordinary.active||s.care);
});
test('independent binding and paused reply mode do not fabricate a job or block local routine',()=>{
 const s=seed();s.ordinary.next=at+100;
 const b={adapter:'test',thread:'other-chat',agent:'other-agent'};
 apply(s,{...b,kind:'bind'},at);
 // A local pause is only reply control; the room keeps its own ordinary life.
 s.binding.paused=true;
 settle(s,at+100);assert.equal(s.avatarAction,'run');assert.equal(s.activity,'routine');assert.equal(s.job,null);
 assert.deepEqual([s.binding.thread,s.binding.agent,s.binding.paused],['other-chat','other-agent',true]);
});
test('reopen mid-run keeps a finite end and never starts a second exercise receipt',()=>{
 let s=seed();settle(s,at);settle(s,s.ordinary.active.arrive);
 const a=structuredClone(s.ordinary.active);
 s=JSON.parse(JSON.stringify(s));settle(s,a.started+1000);assert.deepEqual(s.ordinary.active,a);
 settle(s,a.until);assert.equal(s.ordinary.active,null);assert.equal(s.avatarAction,null);
});
test('default untouched initial room naturally includes all three new activities within ten minutes',()=>{
 const s=create(at),seen=new Set();let previous=null;
 for(let now=at;now<=at+600000;now+=2000){
  settle(s,now);const a=s.ordinary.active;
  if(a?.applied&&a!==previous){seen.add(a.action);previous=a;}
 }
 for(const action of ['run','tease-cat','pet-cat'])assert.ok(seen.has(action),action);
 assert.equal(s.job,null);assert.equal(s.intent,null);
});
test('cat mood credit is bounded by the actual started interval across lengthy restart',()=>{
 let s=seed(7);settle(s,at);let a=s.ordinary.active;
 settle(s,a.arrive);assert.equal(a.applied,true);
 const before=s.needs.mood,start=a.started,end=a.until;
 s=JSON.parse(JSON.stringify(s));settle(s,end+120000);
 const reward=(end-start)/60000*6,loss=120000/60000*.24;
 assert.ok(Math.abs(s.needs.mood-(before+reward-loss))<.00001);
 assert.equal(s.ordinary.active,null);
});
test('owner may claim the treadmill while autonomous resident is still approaching',()=>{
 const s=seed();settle(s,at);const a=s.ordinary.active;
 assert.equal(a.applied,false);assert.equal(view(s).furnitureUse.treadmill,null);
 apply(s,{kind:'interact',spot:'treadmill',action:'run'},a.arrive-1);
 assert.equal(view(s).furnitureUse.treadmill,'player');
 assert.equal(s.playerAction,'run');assert.equal(s.ordinary.active,null);
 assert.notEqual(s.avatar,'treadmill');
});
test('a genuinely running resident or explicit treadmill intent retains exclusive ownership',()=>{
 const s=seed();settle(s,at);settle(s,s.ordinary.active.arrive);
 assert.equal(s.ordinary.active.applied,true);assert.equal(view(s).furnitureUse.treadmill,'agent');
 assert.throws(()=>apply(s,{kind:'interact',spot:'treadmill',action:'run'},s.stamp),/使用/);
 assert.equal(s.playerAction,null);
 const t=seed();t.ordinary.next=at+60000;
 const b={adapter:'test',thread:'thread',agent:'agent'};
 apply(t,{...b,kind:'bind'},at);apply(t,{...b,kind:'intent',spot:'treadmill',action:'run'},at);
 assert.ok(t.intent.arrive>at);assert.equal(view(t).furnitureUse.treadmill,'agent');
 assert.throws(()=>apply(t,{kind:'interact',spot:'treadmill',action:'run'},at),/使用/);
});