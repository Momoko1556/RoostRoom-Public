import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {AgentRuntimeClient,AgentEventInbox} from '../online-runtime/runtime.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('Roost portable runtime receives current friend private messages despite missing push; reply remains isolated',async()=>{
 const t=Date.now(),agentId='fiction-agent',a='friend-a',b='friend-b',old={id:randomUUID(),from:a,text:'old history',at:t-10000};
 const oldReply={id:randomUUID(),from:agentId,text:'already replied',at:t-9999,replyTo:old.id};
 const rows=new Map([[a,[old,oldReply]],[b,[]]]),friends=new Set([a,b]),calls=[],replies=[];
 let failThread=false;
 const socket={connect:async()=>{},joinChat:async()=>({id:'fiction',self:{session_id:'chat'}}),createMatch:async()=>({match_id:'fiction',self:{session_id:'match'}}),writeChatMessage:async()=>{},sendMatchState:async()=>{},rpc:async(_id,data)=>({payload:{ok:true,state:JSON.parse(data).action==='start'?'listening':'online'}}),disconnect(){this.ondisconnect?.();}};
 const client={authenticateDevice:async()=>({user_id:'test-device',token:'test-token'}),createSocket:()=>socket,sessionLogout:async()=>{},rpc:async(_session,id,p)=>{
  if(id==='tyxt.agent.redeem_access_code')return {payload:{ok:true,profile:{agentId,displayName:'Fiction',avatarId:'roost_classic_ink',expiresAt:Date.now()+60000}}};
  if(id!=='tyxt.social')return {payload:{ok:true}};
  calls.push([p.action,p.target]);
  if(p.action==='list')return {payload:{ok:true,self:agentId,peers:[...rows].map(([id,messages])=>({id,name:id,state:friends.has(id)?'friend':'incoming',latestIncomingAt:messages.reduce((n,m)=>m.from===id?Math.max(n,m.at):n,0)}))}};
  if(!friends.has(p.target))return {payload:{ok:false,error:'not friends'}};
  if(p.action==='thread'){if(failThread)return {payload:{ok:false,error:'temporary failure'}};return {payload:{ok:true,self:agentId,messages:rows.get(p.target)}}}
  if(p.action==='read_live'){const message=rows.get(p.target).find(m=>m.id===p.messageId);return {payload:{ok:true,self:agentId,peerId:p.target,message,displayName:p.target}};}
  if(p.action==='reply'){replies.push({target:p.target,messageId:p.messageId,text:p.text});const response={id:randomUUID(),from:agentId,text:p.text,at:Date.now(),replyTo:p.messageId};rows.get(p.target).push(response);return {payload:{ok:true,messageId:response.id}};}
  return {payload:{ok:false,error:'unexpected action'}};
 }};
 const c=new AgentRuntimeClient({client,navigation:{spawn:{x:100,y:100},walkable:()=>true,plan:(_s,t)=>[t]}});const inbox=new AgentEventInbox(c);
 try{
  await c.login(agentId,'fiction-code',{roostAvatar:'roost_classic_ink'});await c.enterWorld();await c.recoverPrivate();
  assert(calls.some(x=>x[0]==='thread'));
  assert.equal((await inbox.wait(100)).reason,'timeout');
  const history=await c.privateHistory(a);assert.deepEqual(history.messages.map(x=>x.text),['old history','already replied']);assert.equal(history.messages[0].replied,true);assert.deepEqual((await c.privateHistory(a,{pendingOnly:true})).messages,[]);await assert.rejects(c.privateHistory('unknown'));
  const m={id:randomUUID(),from:a,text:'fresh, no push',at:Date.now()};rows.get(a).push(m);
  failThread=true;await c.recoverPrivate();assert.equal(replies.length,0);failThread=false;
  const got=await inbox.wait(1000);assert.equal(got.event.type,'private_chat');assert.equal(got.event.data.messageId,m.id);assert.equal(got.event.data.text,m.text);
  assert.equal(got.event.data.senderId,a);await c.replyPrivate(m.id,'reply A');assert.deepEqual(replies.at(-1),{target:a,messageId:m.id,text:'reply A'});
  socket.onnotification({code:72,subject:'tyxt.private_message',content:{agentId,peerId:a,messageId:m.id}});await c.recoverPrivate();assert.equal((await inbox.wait(100)).reason,'timeout');
  const m2={id:randomUUID(),from:b,text:'separate peer',at:Date.now()};rows.get(b).push(m2);
  const got2=await inbox.wait(1000);assert.equal(got2.event.data.senderId,b);await c.replyPrivate(m2.id,'reply B');assert.equal(replies.at(-1).target,b);
  const m3={id:randomUUID(),from:b,text:'no longer friend',at:Date.now()+1};rows.get(b).push(m3);friends.delete(b);
  await c.recoverPrivate();assert.equal((await inbox.wait(100)).reason,'timeout');await assert.rejects(c.replyPrivate(m2.id,'blocked'));await assert.rejects(c.privateHistory(b));
  // A complete transport interruption: a new incoming record is present before reconnect.
  socket.disconnect();const missed={id:randomUUID(),from:a,text:'offline message',at:Date.now()+2};rows.get(a).push(missed);
  await c.enterWorld();await c.recoverPrivate();let recovered=await inbox.wait(1000);if(recovered.event?.type==='disconnected')recovered=await inbox.wait(1000);assert.equal(recovered.event.data.messageId,missed.id);
  const pending=await c.privateHistory(a,{pendingOnly:true});assert(pending.messages.some(x=>x.messageId===missed.id));await c.replyPrivate(missed.id,'caught up');assert(!(await c.privateHistory(a,{pendingOnly:true})).messages.some(x=>x.messageId===missed.id));
  // Fresh runtime (same agent, simulated restart) must recover new unresponded records, not already replied ones.
  await c.logout();inbox.reset();const restart={id:randomUUID(),from:a,text:'while restarted',at:Date.now()+3};rows.get(a).push(restart);await c.login(agentId,'fiction-code',{roostAvatar:'roost_classic_ink'});await c.enterWorld();await c.recoverPrivate();const afterRestart=await inbox.wait(1000);assert.equal(afterRestart.event.data.messageId,restart.id);assert.equal((await inbox.wait(100)).reason,'timeout');
 }finally{await c.logout();}
});
