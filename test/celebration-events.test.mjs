import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {AgentRuntimeClient,AgentEventInbox,createToolDispatcher} from '../online-runtime/runtime.mjs';
const first=Date.UTC(2026,11,31,10),midnight=Date.UTC(2026,11,31,16),end=Date.UTC(2027,0,1,16);
test('MCP receives actual scheduled celebration start, phases, end; no imaginary visual perception',async()=>{
 let time=first-10000;
 const socket={connect:async()=>{},joinChat:async()=>({id:'fiction',self:{session_id:'chat'}}),createMatch:async()=>({match_id:'fiction',self:{session_id:'match'}}),writeChatMessage:async()=>{},sendMatchState:async()=>{},rpc:async(_id,data)=>({payload:{ok:true,state:JSON.parse(data).action==='start'?'listening':'online'}}),disconnect(){this.ondisconnect?.()}};
 const client={authenticateDevice:async()=>({user_id:'fiction-device',token:'fiction-token'}),createSocket:()=>socket,sessionLogout:async()=>{},rpc:async(_s,id)=>id==='tyxt.agent.redeem_access_code'?{payload:{ok:true,profile:{agentId:'fiction-agent',avatarId:'roost_classic_ink',displayName:'Fiction',expiresAt:Date.now()+60000}}}:{payload:{ok:true}}};
 const a=new AgentRuntimeClient({client,navigation:{spawn:{x:100,y:100},walkable:()=>true,plan:(_s,t)=>[t]},wait:async()=>{},celebrationNow:()=>time,celebrationTickMs:20});
 const inbox=new AgentEventInbox(a),dispatch=createToolDispatcher(a,inbox);
 async function event(expected){const result=await inbox.wait(1000);assert.equal(result.event.type,expected);return result.event.data;}
 try{
  await a.login('fiction-agent','synthetic-pass',{roostAvatar:'roost_classic_ink'});await a.enterWorld();
  assert.equal((await dispatch('celebration',{},randomUUID())).active,false);
  time=first+1000;const start=await event('fireworks_start');assert.equal(start.mode,'regular');assert.equal(start.remainingMs,59000);assert.equal(start.visualObservation,false);assert.match(start.visualHint,/画面监控/);
  assert.equal((await inbox.wait(100)).reason,'timeout');
  time=first+60000;const ended=await event('fireworks_end');assert.equal(ended.start,first);
  time=midnight+4000;const grand=await event('fireworks_start');assert.equal(grand.mode,'grand');assert.equal(grand.phase,'opening');assert.equal(grand.durationMs,180000);
  time=midnight+8000;assert.equal((await event('fireworks_phase')).phase,'colorful');
  time=midnight+96000;assert.equal((await event('fireworks_phase')).phase,'willow');
  time=midnight+146000;const finale=await event('fireworks_phase');assert.equal(finale.phase,'finale');assert.equal(finale.remainingMs,34000);assert.equal((await dispatch('celebration',{},randomUUID())).phase,'finale');
  time=midnight+180000;assert.equal((await event('fireworks_end')).mode,'grand');
  time=end;assert.equal((await dispatch('celebration',{},randomUUID())).active,false);
  assert.equal((await inbox.wait(100)).reason,'timeout');
  // Joining a show already in progress returns the current phase and remaining time.
  await a.logout();inbox.reset();time=midnight+150000;await a.login('fiction-agent','synthetic-pass',{roostAvatar:'roost_classic_ink'});await a.enterWorld();
  const late=await event('fireworks_start');assert.equal(late.phase,'finale');assert.equal(late.remainingMs,30000);assert.match(late.description,/正在进行/);
  socket.disconnect();time=midnight+180000;await new Promise(r=>setTimeout(r,100));
  assert(inbox.drain().events.every(e=>e.type!=='fireworks_end'));
 }finally{await a.logout();}
});
