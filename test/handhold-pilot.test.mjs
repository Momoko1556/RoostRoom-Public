import {test} from 'node:test';
import assert from 'node:assert/strict';
import {create,apply,view,settle} from '../room.mjs';
import {walkable,lighting} from '../public/layout.js';
import {handholdFor,handholdGeometry} from '../public/handhold-pairs.js';
const handholdFloor=handholdGeometry(handholdFor({skin:'classic',who:'peach'},{skin:'classic',who:'ink'})).floor;
import {agentTools} from '../agent-tools.mjs';
const b={adapter:'Dot',thread:'pilot-test',agent:'moyuan'};
const initialize=()=>{const s=create(1000);apply(s,{kind:'bind',...b},1000);return s;};
const request=(s,at=1001,id='invite')=>apply(s,{kind:'invite',id,spot:'window',action:'hold-hands',text:'牵手？'},at);
const accept=(s,at=1002,id='invite')=>apply(s,{kind:'intent',...b,spot:'window',action:'hold-hands',inviteId:id,duration:60000},at);
test('handhold requires real current matching invitation',()=>{
 const s=initialize();assert.throws(()=>apply(s,{kind:'intent',...b,spot:'window',action:'hold-hands'},1001));
 apply(s,{kind:'invite',id:'legacy',text:'hello'},1001);
 assert.throws(()=>accept(s,1002,'legacy'));
 assert.throws(()=>apply(s,{kind:'interact',spot:'window',action:'hold-hands'},1002));
 request(s,1003,'stale');assert.throws(()=>accept(s,122000,'stale'));
 assert.ok(walkable(handholdFloor.player.x,handholdFloor.player.y));assert.ok(walkable(handholdFloor.agent.x,handholdFloor.agent.y));
 assert.ok(agentTools().find(x=>x.name==='act').inputSchema.properties.action.enum.includes('hold-hands'));
});
test('walking or choosing a newer invitation revokes a still-pending handhold',()=>{
 for(const kind of ['player','interact','invite','job','customize','unbind']){
  const s=initialize();request(s);const event={player:{kind:'player',x:400,y:435},interact:{kind:'interact',spot:'sofa',action:'sit'},invite:{kind:'invite',spot:'sofa',action:'read',text:'read'},job:{kind:'job',...b,jobId:'work',phase:'working',label:'test'},customize:{kind:'customize',skin:'modern'},unbind:{kind:'unbind'}}[kind];apply(s,event,1002);if(kind==='unbind')apply(s,{kind:'bind',...b},1002);assert.throws(()=>accept(s,1003));assert.equal(view(s).pair,null);
 }
});
test('accepted handhold synchronizes the two roles and cancellation, expiry and work revoke it',()=>{
 for(const stop of ['move','stand','expiry','working','unbind','cast']){
  const s=initialize();request(s);assert.equal(view(s).pair,null);accept(s);const v=view(s);assert.equal(v.pair.id,'invite');assert.equal(v.avatarAction,'hold-hands');assert.equal(v.playerAction,'hold-hands');
  assert.deepEqual(v.playerPosition,handholdFloor.player);assert.throws(()=>accept(s,1003));
  if(stop==='move')apply(s,{kind:'player',x:400,y:435},1004);
  if(stop==='stand')apply(s,{kind:'interact',action:'stand',spot:'window'},1004);
  if(stop==='expiry')settle(s,63000);
  if(stop==='working')apply(s,{kind:'job',...b,jobId:'work',phase:'working',label:'test'},1004);
  if(stop==='unbind')apply(s,{kind:'unbind'},1004);
  if(stop==='cast')apply(s,{kind:'customize',skin:'vintage'},1004);
  assert.equal(view(s).pair,null,stop);assert.notEqual(view(s).playerAction,'hold-hands',stop);assert.notEqual(view(s).avatarAction,'hold-hands',stop);
 }
});
test('TV spill is positioned above the tea furniture depth, behind foreground TV',()=>assert.deepEqual(lighting.tv.table,[548,295,211,106,397]));
