import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AgentRuntimeClient} from '../online-runtime/runtime.mjs';
test('actual bundled collision map: before casting, Agent walks from fishing NPC to visible circle',async()=>{
 const moves=[],casts=[];
 const socket={connect:async()=>{},joinChat:async()=>({id:'fiction',self:{session_id:'chat'}}),createMatch:async()=>({match_id:'fiction',self:{session_id:'match'}}),writeChatMessage:async()=>{},sendMatchState:async(_id,op,data)=>{if(op===1)moves.push(JSON.parse(new TextDecoder().decode(data)))},disconnect(){this.ondisconnect?.();}};
 let agent;
 const client={authenticateDevice:async()=>({user_id:'fiction-device',token:'fiction-token'}),rpc:async(_s,id)=>{const now=Date.now();if(id==='tyxt.agent.redeem_access_code')return {payload:{ok:true,profile:{agentId:'fiction',avatarId:'roost_classic_ink',displayName:'Fiction',expiresAt:now+60000}}};if(id==='tyxt.fishing.cast'){casts.push(agent.position());return {payload:{ok:true,now,state:{castAt:now,readyAt:now+6000,expiresAt:now+66000}}}};return {payload:{ok:true,now}}},createSocket:()=>socket,sessionLogout:async()=>{}};
 agent=new AgentRuntimeClient({client,wait:async()=>{}});
 try{
  await agent.login('fiction','synthetic-code',{roostAvatar:'roost_classic_ink'});await agent.enterWorld();
  const spot=(await agent.fishing('get')).fishingSpot;assert.deepEqual(spot,{x:1242,y:750,radius:20});
  await assert.rejects(agent.fishing('cast'),/光圈/);assert.equal(casts.length,0);
  await agent.move(1326,661);
  const guide=agent.guide('npc:guyuan');assert.deepEqual(guide.fishingSpot,spot);
  const start=moves.length;
  const got=await agent.fishing('cast');assert.equal(got.inFishingSpot,true);
  assert(casts.length===1);assert(Math.hypot(casts[0].x-spot.x,casts[0].y-spot.y)<=spot.radius);
  assert(moves.slice(start).length>3,'must really walk, not teleport');
  const last=moves.at(-1);assert(last.fishing.state);assert(Math.hypot(last.position.x-spot.x,last.position.y-spot.y)<=spot.radius);
  assert(moves.slice(start).every((m,i,arr)=>!i||Math.hypot(m.position.x-arr[i-1].position.x,m.position.y-arr[i-1].position.y)<=20.01));
  console.log('Observed actual route from NPC to circle',casts[0], 'movement packets',moves.length-start);
 }finally{await agent.logout();}
});
