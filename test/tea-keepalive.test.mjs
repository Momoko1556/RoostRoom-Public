import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {AgentRuntimeClient,AgentEventInbox,createToolDispatcher} from '../online-runtime/runtime.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function fixture(){
 const agentId='fiction-agent',peerId='fiction-peer',room='starlight',ttl=100,ops=[];
 let entered=false,seat=-1,lastSeen=0,lines=[],lost=false;
 const socket={connect:async()=>{},joinChat:async()=>({id:'fiction',self:{session_id:'chat'}}),createMatch:async()=>({match_id:'fiction',self:{session_id:'match'}}),writeChatMessage:async()=>{},sendMatchState:async()=>{},rpc:async(_id,data)=>({payload:{ok:true,state:JSON.parse(data).action==='start'?'listening':'online'}}),disconnect(){this.ondisconnect?.();}};
 const client={authenticateDevice:async()=>({user_id:'fiction-device',token:'fiction-token'}),createSocket:()=>socket,sessionLogout:async()=>{},rpc:async(_s,id,p)=>{
  if(id==='tyxt.agent.redeem_access_code')return {payload:{ok:true,profile:{agentId,avatarId:'roost_classic_ink',displayName:'Fiction',expiresAt:Date.now()+60000}}};
  if(id!=='tyxt.tea.star')return {payload:{ok:true}};
  const op=p.operation;ops.push(op);const now=Date.now();
  if(entered&&now-lastSeen>ttl){entered=false;seat=-1;}
  if(op==='leave'){entered=false;seat=-1;return {payload:{ok:true}}}
  if(op==='back'||op==='lobby'){entered=false;seat=-1;return {payload:{ok:true,starTea:{room:'',seat:-1,online:[{id:agentId,me:true}],lines:[]}}}}
  if(op==='enter'){entered=true;seat=-1;}
  if(lost||!entered)return {payload:{ok:false,error:'连接已超时，请重新进入茶坊。'}};
  if(op==='seat')seat=0;if(op==='unseat')seat=-1;
  lastSeen=now;
  return {payload:{ok:true,starTea:{room,seat,online:[{id:agentId,me:true}],lines:[...lines]}}};
 }};
 const a=new AgentRuntimeClient({client,navigation:{spawn:{x:100,y:100},walkable:()=>true,plan:(_s,t)=>[t]},wait:async()=>{},teaSyncMs:20});
 const inbox=new AgentEventInbox(a),dispatch=createToolDispatcher(a,inbox);
 return {a,inbox,dispatch,ops,socket,add(text,own=false){const line={id:randomUUID(),authorId:own?agentId:peerId,me:own,name:own?'Fiction':'Friend',text,at:Date.now()};lines.push(line);return line;},lose(){lost=true;},stillSeated:()=>entered&&Date.now()-lastSeen<=ttl&&seat===0};
}
test('Agent remains seated for multiple simulated leases; sync receives new room chat without model calls',async()=>{
 const f=fixture(),{a,inbox,dispatch,ops}=f;
 try{
  await a.login('fiction-agent','fiction-code',{roostAvatar:'roost_classic_ink'});await a.enterWorld();
  f.add('old history');
  await dispatch('tea',{action:'star',operation:'lobby'},randomUUID());
  await dispatch('tea',{action:'star',operation:'enter',room:'starlight'},randomUUID());
  await dispatch('tea',{action:'star',operation:'seat'},randomUUID());
  assert.equal((await inbox.wait(100)).reason,'timeout');
  await sleep(310);assert(f.stillSeated());assert(ops.filter(x=>x==='sync').length>=5);
  f.add('own line',true);const line=f.add('friend new chat');
  const event=await inbox.wait(1000);assert.equal(event.event.type,'tea_chat');assert.equal(event.event.data.messageId,line.id);assert.equal(event.event.data.text,'friend new chat');
  assert.equal((await inbox.wait(100)).reason,'timeout');
  await dispatch('tea',{action:'star',operation:'leave'},randomUUID());const count=ops.length;await sleep(120);assert.equal(ops.length,count);assert.equal(a.connectionStatus.teaRoom,null);
 }finally{await a.logout()}
});
test('lost seat is reported once, never automatically re-enters; disconnect/log out stop sync',async()=>{
 const f=fixture(),{a,inbox,dispatch,ops}=f;
 try{
  await a.login('fiction-agent','fiction-code',{roostAvatar:'roost_classic_ink'});await a.enterWorld();
  await dispatch('tea',{action:'star',operation:'enter',room:'starlight'},randomUUID());await dispatch('tea',{action:'star',operation:'seat'},randomUUID());f.lose();
  const ended=await inbox.wait(1000);assert.equal(ended.event.type,'tea_session_ended');assert.equal(a.connectionStatus.teaRoom,null);
  const last=ops.length;await sleep(150);assert.equal(ops.length,last);assert.equal(ops.filter(x=>x==='enter').length,1);
 }finally{await a.logout()}
 const g=fixture();
 try{
  await g.a.login('fiction-agent','fiction-code',{roostAvatar:'roost_classic_ink'});await g.a.enterWorld();await g.dispatch('tea',{action:'star',operation:'enter',room:'starlight'},randomUUID());await g.dispatch('tea',{action:'star',operation:'seat'},randomUUID());
  await g.a.logout();assert.equal(g.ops.at(-1),'leave');const count=g.ops.length;await sleep(130);assert.equal(g.ops.length,count);
 }finally{await g.a.logout()}
});
