import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once,EventEmitter} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {serve} from '../server.mjs';
const cli=promisify(execFile),cwd=new URL('../',import.meta.url);
test('local CLI uses the chosen resident name, keeps existing binding, and enters approved Online account without guessing an ID',{timeout:30000},async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-identity-'));let login=0,enter=0,logout=0;
 const factory=()=>{const client=new EventEmitter();client.connectionStatus={connected:false};
  client.login=async(agentId,code,{roostAvatar}={})=>{assert.equal(agentId,'fiction-online-agent-id');assert.equal(code,'synthetic-only');login++;return {agentId,displayName:'小树',avatarId:roostAvatar,expiresAt:Date.now()+600000,permanentBinding:true};};
  client.enterWorld=async()=>{enter++;client.connectionStatus.connected=true;return {world:{worldId:'fiction'}};};
  client.logout=async()=>{logout++;client.connectionStatus.connected=false;};client.revokeBinding=async()=>true;
  return {client,inbox:{stop(){}}};};
 const server=serve({port:0,data,mcp:null,relayOrigin:null,onlineVisitFactory:factory});await once(server,'listening');
 const port=server.address().port,root='http://127.0.0.1:'+port,cookie=(await fetch(root)).headers.get('set-cookie').split(';')[0];
 const env={...process.env,ROOST_DATA:data,ROOST_PORT:String(port),ROOST_ADAPTER:'fixture-test',ROOST_THREAD:'isolated-session',ROOST_AGENT:'小树'};
 const command=(args,e=env)=>cli(process.execPath,['bridge.mjs',...args],{env:e,cwd,timeout:12000});
 const state=async()=> (await fetch(root+'/api/state',{headers:{cookie}})).json();
 const customize=async agent=>{const r=await fetch(root+'/api/event',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({kind:'customize',agent})});assert.equal(r.status,200);};
 try{
  await customize('小树');const unset={...env};delete unset.ROOST_AGENT;
  await assert.rejects(command(['bind'],unset),/首次绑定.*小树/);assert.equal((await state()).binding,null);
  await command(['bind']);let status=JSON.parse((await command(['status'])).stdout);assert.equal(status.displayName,'小树');assert.equal(status.configuredAgentId,'小树');assert.equal(status.explicitAgentId,true);
  await assert.rejects(command(['online','enter']),/尚未授权/);assert.equal(enter,0);
  const r=await fetch(root+'/online/agent',{method:'POST',headers:{cookie,origin:root,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({action:'authorize',agentId:'fiction-online-agent-id',accessCode:'synthetic-only'})});assert.equal(r.status,200);
  let online=JSON.parse((await command(['online','status'])).stdout);assert.equal(online.identity.agentId,'fiction-online-agent-id');assert.equal(online.identity.displayName,'小树');assert.equal(online.authorized,true);
  await customize('小树新昵称');status=JSON.parse((await command(['status'])).stdout);assert.equal(status.displayName,'小树新昵称');assert.equal(status.configuredAgentId,'小树');assert.equal(status.onlineVisit.authorized,true);
  await assert.rejects(command(['online','status'],{...env,ROOST_AGENT:'他人的标识'}));
  online=JSON.parse((await command(['online','enter'])).stdout);assert.equal(online.away,true);assert.equal(online.identity.agentId,'fiction-online-agent-id');assert.equal(enter,1);assert.equal(login,1);
  online=JSON.parse((await command(['online','enter'])).stdout);assert.equal(online.away,true);assert.equal(enter,1);
  assert.equal(JSON.parse((await command(['online','return'])).stdout).returned,true);assert.equal(logout,1);
  assert.equal((await state()).onlineVisit.authorized,true);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(data,{recursive:true,force:true});}
});