
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {create,apply,view,settle} from '../room.mjs';
import {serve} from '../server.mjs';
import {affectionFor,affectionGeometry,affectionActions,affectionFrame,affectionEndsAt,affectionLabels,allAffectionAtlases} from '../public/handhold-pairs.js';
import {walkable} from '../public/layout.js';
import {agentTools} from '../agent-tools.mjs';
import {feedback} from '../agent-wait.mjs';
const roles=['classic','modern','vintage'].flatMap(skin=>['ink','peach'].map(who=>({skin,who,id:skin+'-'+who})));
const actions=['hold-hands','hug','kiss','lift'];
const b={adapter:'Dot',thread:'affection-test',agent:'moyuan'};
const t=1000;
const init=(owner,agent)=>{const s=create(t);apply(s,{kind:'customize',ownerCast:owner.id,agentCast:agent.id},t);apply(s,{kind:'bind',...b},t);return s;};
const ask=(s,action,id='owner-ask',at=t+1)=>apply(s,{kind:'invite',id,spot:'window',action,text:'一起吧'},at);
const accept=(s,action,id='owner-ask',at=t+2)=>apply(s,{kind:'intent',...b,inviteId:id,action,spot:'window',duration:60000},at);
const reverse=(s,action,id='agent-ask',at=t+1)=>apply(s,{kind:'agent-invite',...b,id,action,spot:'window',text:'一起吧',duration:60000},at);
const reply=(s,id='agent-ask',accepted=true,at=t+2)=>apply(s,{kind:'answer-invite',id:'answer-'+id,inviteId:id,accepted},at);
test('affection entries are action-specific, cast-canonical, valid and use exact local raster assets',()=>{
 const seen=Object.fromEntries(actions.map(action=>[action,new Set()]));
 for(const owner of roles)for(const agent of roles)for(const action of actions){
  const allowed=affectionActions(owner,agent).includes(action),def=affectionFor(owner,agent,action);
  if(!allowed){assert.equal(def,null);continue;}
  if(!def)continue;
  const back=affectionFor(agent,owner,action);assert.equal(back.key,def.key);assert.equal(def.assetKey,action+':'+def.key);
  assert.equal(def.action,action);assert.equal(def.width%4,0);assert(def.leftFoot>=0&&def.leftFoot<def.rightFoot&&def.rightFoot<def.width/4);
  const g=affectionGeometry(def);for(const p of Object.values(g.floor))assert(walkable(p.x,p.y));
  assert.notEqual(g.floor.player.x,g.floor.agent.x);
  if(owner.id!==agent.id)assert.equal(back.playerLeft,!def.playerLeft);
  if(action!=='hold-hands'){
   assert.equal(def.url,'/paint/pairs/'+action+'/'+def.key+'.webp');
   assert.equal(def.file,'paint/people/双人/'+action+'/'+def.key+'.webp');
   const bytes=readFileSync(new URL('../public/'+def.file,import.meta.url));assert.equal(bytes.subarray(0,4).toString(),'RIFF');assert.equal(bytes.subarray(8,12).toString(),'WEBP');
  }
  seen[action].add(def.key);
 }
 for(const action of actions)assert.equal(seen[action].size,Object.keys(allAffectionAtlases[action]).length,'unreachable/invalid manifest entries: '+action);
 const actual=Object.fromEntries(actions.map(action=>[action,seen[action].size]));
 if(process.env.ROOST_REQUIRE_AFFECTION_MATRIX==='1')assert.deepEqual(actual,{'hold-hands':21,hug:21,kiss:9,lift:9});
 console.log('authored pair coverage:',JSON.stringify(actual));
});
test('affection policy never moves owner without exact consent; unavailable combinations are rejected',()=>{
 for(const owner of roles)for(const agent of roles)for(const action of actions){
  let s=init(owner,agent),before=view(s).playerPosition,def=affectionFor(owner,agent,action);
  assert.throws(()=>apply(s,{kind:'intent',...b,spot:'window',action},t+1),/邀请/);
  assert.throws(()=>apply(s,{kind:'interact',spot:'window',action},t+1),/互动/);
  assert.deepEqual(view(s).playerPosition,before);
  if(!def){
   assert.throws(()=>ask(s,action));assert.throws(()=>reverse(s,action));assert.equal(view(s).pair,null);continue;
  }
  ask(s,action);assert.equal(view(s).pair,null);assert.deepEqual(view(s).playerPosition,before);
  const other=actions.find(a=>a!==action);assert.throws(()=>accept(s,other));assert.throws(()=>accept(s,action,'bogus'));
  accept(s,action);let v=view(s);assert.equal(v.pair.action,action);assert.equal(v.pair.signature,def.signature);assert.equal(v.playerAction,action);assert.equal(v.avatarAction,action);assert.deepEqual(v.playerPosition,affectionGeometry(def).floor.player);
  assert.throws(()=>accept(s,action),/已处理/);
  apply(s,{kind:'player',x:382,y:422},t+3);assert.equal(view(s).pair,null);
  s=init(owner,agent);before=view(s).playerPosition;reverse(s,action);assert.deepEqual(view(s).playerPosition,before);assert.equal(view(s).pair,null);reply(s);
  v=view(s);assert.equal(v.pair.action,action);assert.equal(v.playerAction,action);assert.equal(v.avatarAction,action);assert.deepEqual(v.playerPosition,affectionGeometry(def).floor.player);
  const receipt=feedback(s,b).events.find(x=>x.id==='answer-agent-ask');
  assert(receipt);assert.equal(receipt.decidedBy,'owner');assert.equal(receipt.automatic,true);assert.equal(receipt.status,'accepted');
  const revision=v.revision;reply(s,'agent-ask',true,t+3);assert.equal(view(s).revision,revision);
  assert.throws(()=>apply(s,{kind:'answer-invite',id:'duplicate-accept',inviteId:'agent-ask',accepted:true},t+3));
 }
});
test('all available gestures cancel pending/active consent on cast/work/movement/rebind and time out safely',()=>{
 for(const action of actions){
  const owner=roles.find(o=>roles.some(a=>affectionFor(o,a,action)));if(!owner)continue;
  const agent=roles.find(a=>affectionFor(owner,a,action));
  for(const change of [
   {kind:'player',x:382,y:422},
   {kind:'interact',action:'sit',spot:'sofa'},
   {kind:'customize',ownerCast:roles.find(a=>a.id!==owner.id).id},
   {kind:'bind',...b,thread:'other'},
   {kind:'job',...b,jobId:'actual',phase:'working',label:'test'},
   {kind:'unbind'}
  ]){
   let s=init(owner,agent);ask(s,action);apply(s,change,t+2);assert.throws(()=>accept(s,action,'owner-ask',t+3));assert.equal(view(s).pair,null);
   s=init(owner,agent);reverse(s,action);apply(s,change,t+2);assert.equal(view(s).agentInvitation,null);assert.throws(()=>reply(s,'agent-ask',true,t+3));
   s=init(owner,agent);ask(s,action);accept(s,action);apply(s,change,t+3);assert.equal(view(s).pair,null);
  }
  let s=init(owner,agent);ask(s,action);settle(s,t+122000);assert.throws(()=>accept(s,action,'owner-ask',t+122001));assert.equal(view(s).pair,null);
  s=init(owner,agent);reverse(s,action);reply(s,'agent-ask',false);assert.equal(view(s).pair,null);assert.equal(feedback(s,b).events.find(x=>x.kind==='invite-answer').status,'declined');
  s=init(owner,agent);reverse(s,action);settle(s,t+122000);assert.equal(view(s).agentInvitation,null);
 }
});
test('brief gestures play once, return to the grounded first cel and stale completion cannot end a newer action',()=>{
 for(const action of ['kiss','lift']){
  const finish=affectionEndsAt(action);const sequence=[];for(let t=0;t<=finish+1000;t+=30){const f=affectionFrame(action,t);if(sequence.at(-1)!==f)sequence.push(f);}
  assert.deepEqual(sequence,[0,1,2,3,0]);assert.equal(affectionFrame(action,finish+100000),0);
  assert.equal(affectionFrame(action,100,true),2);assert.equal(affectionFrame(action,finish,true),0);
  const owner=roles.find(o=>roles.some(a=>affectionFor(o,a,action)));if(!owner)continue;
  const agent=roles.find(a=>affectionFor(owner,a,action));const s=init(owner,agent);
  ask(s,action);accept(s,action);
  apply(s,{kind:'finish-affection',pairId:'wrong'},t+3);assert.equal(view(s).pair.id,'owner-ask');
  apply(s,{kind:'finish-affection',pairId:'owner-ask'},t+4);assert.equal(view(s).pair,null);
  ask(s,action,'new',t+5);accept(s,action,'new',t+6);
  apply(s,{kind:'finish-affection',pairId:'owner-ask'},t+7);assert.equal(view(s).pair.id,'new');
 }
 assert.equal(affectionEndsAt('hold-hands'),null);assert.equal(affectionEndsAt('hug'),null);
 for(const action of ['hold-hands','hug'])assert.deepEqual([...new Set(Array.from({length:200},(_,i)=>affectionFrame(action,i*50)))].sort(),[0,1,2,3]);
});
test('MCP schemas and HTTP authorization expose the new gestures without allowing bridge-forged owner consent',async()=>{
 for(const name of ['act','invite_user'])for(const action of actions)assert(agentTools().find(x=>x.name===name).inputSchema.properties.action.enum.includes(action));
 const data=await mkdtemp(join(tmpdir(),'roost-affection-api-'));let server;
 try{
  server=serve({port:0,data,mcp:null});await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port,key=(await readFile(join(data,'bridge.key'),'utf8')).trim(),cookie=(await fetch(base+'/')).headers.get('set-cookie').split(';')[0];
  const post=(input,ui=false)=>fetch(base+'/api/event',{method:'POST',headers:{'content-type':'application/json',...(ui?{cookie}:{authorization:'Bearer '+key})},body:JSON.stringify(input)});
  assert.equal((await post({kind:'bind',...b})).status,200);
  for(const action of actions){
   assert.equal((await post({kind:'invite',spot:'window',action,text:'forged'})).status,403);
   assert.equal((await post({kind:'intent',...b,spot:'window',action})).status,400);
   assert.equal((await post({kind:'answer-invite',inviteId:'forged',accepted:true})).status,403);
   assert.equal((await post({kind:'finish-affection',pairId:'forged'})).status,403);
  }
  assert.equal((await post({kind:'customize',ownerCast:'classic-ink',agentCast:'modern-ink'},true)).status,200);
  for(const action of ['kiss','lift']){
   assert.equal((await post({kind:'invite',spot:'window',action,text:'invalid'},true)).status,400);
   assert.equal((await post({kind:'agent-invite',...b,spot:'window',action,text:'invalid'})).status,400);
  }
 }finally{if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await rm(data,{recursive:true,force:true,maxRetries:5});}
});
