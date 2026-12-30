import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {atlasEntries,handholdFor,handholdGeometry,affectionActions} from '../public/handhold-pairs.js';
import {create,apply,view} from '../room.mjs';
import {walkable} from '../public/layout.js';
const report=JSON.parse(readFileSync(new URL('./handhold-matrix-audit.json',import.meta.url),'utf8'));
const roles=['classic','modern','vintage'].flatMap(skin=>['peach','ink'].map(who=>({skin,who,id:skin+'-'+who})));
test('all reviewed handhold atlases have fixed 4-cell metadata, lossless asset hashes and paired role placements',()=>{
 assert.equal(Object.keys(atlasEntries).length,report.expectedCount);
 const seen=new Set();
 for(const owner of roles)for(const agent of roles){
  const def=handholdFor(owner,agent),reverse=handholdFor(agent,owner);
  assert.deepEqual(affectionActions(owner,agent),owner.who===agent.who?['hold-hands','hug']:['hold-hands','kiss','hug','lift']);
  if(!def){assert.equal(reverse,null);continue;}
  assert.equal(reverse.key,def.key);seen.add(def.key);
  assert.equal(def.width%4,0);assert(def.leftFoot<def.rightFoot);
  const geo=handholdGeometry(def);
  for(const k of ['player','agent'])assert(walkable(geo.floor[k].x,geo.floor[k].y));
  assert(geo.floor.player.x!==geo.floor.agent.x);
  if(owner.id!==agent.id)assert.equal(def.playerLeft,!reverse.playerLeft);
  if(report.newPairs[def.key]){
   const bytes=readFileSync(new URL('../public/'+def.file,import.meta.url));
   const expected=report.newPairs[def.key];assert.equal(createHash('sha256').update(bytes).digest('hex'),expected.webpSha256);
   assert.deepEqual(expected.uniqueFrames,4);assert.equal(expected.reviewFlag,false);
  }
 }
 assert.equal(seen.size,report.expectedCount);
});
test('each reviewed ordered pair accepts both invitation directions using exact side geometry and cancels safely',()=>{
 const b={adapter:'Dot',thread:'matrix',agent:'moyuan'};let checked=0;
 for(const owner of roles)for(const agent of roles){
  const def=handholdFor(owner,agent);if(!def)continue;checked++;
  const s=create(1000);apply(s,{kind:'customize',ownerCast:owner.id,agentCast:agent.id},1001);apply(s,{kind:'bind',...b},1002);
  const start=view(s).playerPosition;
  apply(s,{kind:'agent-invite',...b,id:'ask',spot:'window',action:'hold-hands',text:'牵手？'},1003);assert.deepEqual(view(s).playerPosition,start);
  apply(s,{kind:'answer-invite',inviteId:'ask',accepted:true},1004);assert.equal(view(s).pair.signature,def.signature);assert.deepEqual(view(s).playerPosition,handholdGeometry(def).floor.player);assert.equal(view(s).avatarAction,'hold-hands');
  apply(s,{kind:'player',x:382,y:422},1005);assert.equal(view(s).pair,null);
  apply(s,{kind:'invite',id:'ask2',spot:'window',action:'hold-hands',text:'牵手？'},1006);
  apply(s,{kind:'intent',...b,inviteId:'ask2',spot:'window',action:'hold-hands'},1007);
  assert.deepEqual(view(s).playerPosition,handholdGeometry(def).floor.player);assert.equal(view(s).pair.signature,def.signature);
 }
 assert(checked>=report.expectedCount);
 if(report.expectedCount===21)assert.equal(checked,36);
});
