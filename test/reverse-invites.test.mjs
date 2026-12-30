import {test} from 'node:test';
import assert from 'node:assert/strict';
import {create,apply,view,settle} from '../room.mjs';
import {feedback} from '../agent-wait.mjs';
const b={adapter:'Dot',thread:'reverse-test',agent:'moyuan'};
const init=()=>{const s=create(1000);apply(s,{kind:'bind',...b},1000);return s;};
const request=(s,spot,action,at=1001)=>apply(s,{kind:'agent-invite',...b,id:'reverse',spot,action,text:'一起吧',duration:45000},at);
const answer=(s,accepted,at=1002)=>apply(s,{kind:'answer-invite',id:'answer',inviteId:'reverse',accepted},at);
test('Agent cannot move owner until affirmative response; all seven reverse actions and feedback',()=>{
 for(const [spot,action] of [['window','hold-hands'],['sofa','sit'],['sofa','nap'],['sofa','watch'],['sofa','read'],['bed','lie'],['tea','drink']]){
  const s=init();const before=view(s);
  request(s,spot,action);let pending=view(s);assert.equal(pending.player,before.player);assert.equal(pending.playerAction,before.playerAction);assert.equal(pending.avatarAction,before.avatarAction);
  assert.equal(pending.agentInvitation.id,'reverse');assert.equal(pending.agentInvitation.action,action);
  assert.equal(pending.agentInvitation.thread,undefined);assert.equal(request(s,spot,action,1003).agentInvitation.id,'reverse');assert.throws(()=>apply(s,{kind:'agent-invite',...b,id:'another',spot,action,text:'new'},1003));
  answer(s,true,1004);let after=view(s);assert.equal(after.agentInvitation,null);assert.equal(after.playerAction,action);assert.equal(after.avatarAction,action);
  if(action==='hold-hands')assert.equal(after.pair.id,'reverse');
  const returned=feedback(s,b).events.find(x=>x.id==='answer');assert.equal(returned.kind,'invite-answer');assert.equal(returned.automatic,true);assert.equal(returned.decidedBy,'owner');assert.equal(returned.status,'accepted');
  assert.throws(()=>apply(s,{kind:'answer-invite',inviteId:'reverse',accepted:true},1005));
 }
});
test('decline, timeout, new binding, active job, and invalid action do not move owner',()=>{
 let s=init();request(s,'window','hold-hands');answer(s,false);assert.equal(view(s).pair,null);assert.equal(view(s).playerAction,null);assert.equal(feedback(s,b).events.find(x=>x.id==='answer').status,'declined');
 s=init();request(s,'window','hold-hands');settle(s,122000);assert.equal(view(s).agentInvitation,null);assert.throws(()=>answer(s,true,122001));
 s=init();request(s,'window','hold-hands');apply(s,{kind:'bind',...b,thread:'other'},1003);assert.equal(view(s).agentInvitation,null);assert.throws(()=>answer(s,true,1004));
 s=init();request(s,'window','hold-hands');apply(s,{kind:'job',...b,jobId:'real',phase:'working',label:'test'},1003);assert.equal(view(s).agentInvitation,null);assert.throws(()=>answer(s,true,1004));
 s=init();assert.throws(()=>request(s,'desk','type',1002));
});
