import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,stat,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {EventEmitter} from 'node:events';
import {createOnlinePassStore} from '../online-pass-store.mjs';
import {createOnlineVisit} from '../online-visit.mjs';
const binding={adapter:'fixture',thread:'fixture-room',agent:'fixture-agent'},id='fiction-agent',code='synthetic-permission-not-a-real-secret';
const scope='fiction-origin';
test('Windows DPAPI durable binding survives sixty days and restart, no code retained, owner revoke and scope isolation',{skip:process.platform!=='win32'},async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-pass-'));const file=join(data,'online-agent-pass-v1.dpapi');
 let now=Date.now(),active=binding,revoked=false,logins=0,device=null;
 const factory=()=>{const client=new EventEmitter();client.connectionStatus={connected:false};client.login=async(agentId,accessCode,{roostAvatar,bindingDevice})=>{
  logins++;assert.equal(agentId,id);if(accessCode===code){device=bindingDevice;revoked=false;}else{assert.equal(accessCode,'');assert.equal(bindingDevice,device);if(revoked)throw Error('server revoked');}
  return {agentId,displayName:'fiction',avatarId:roostAvatar,expiresAt:now+24*3600000,permanentBinding:true};
 };client.enterWorld=async()=>{client.connectionStatus.connected=true;return {world:{}}};client.logout=async()=>{client.connectionStatus.connected=false};client.revokeBinding=async(_id,k)=>{assert.equal(k,device);revoked=true;return true;};return {client,inbox:{stop(){}}};};
 const store=()=>createOnlinePassStore({data,scope}),visit=()=>createOnlineVisit({readBinding:()=>active,factory,now:()=>now,passStore:store()});
 let v=visit();
 try{
  assert.equal(v.state().authorized,false);await v.authorize(id,code);assert.equal(v.state().identity.permanentBinding,true);assert.equal(v.state().identity.expiresAt,null);
  const encrypted=await readFile(file,'utf8');assert(!encrypted.includes(code));assert(!encrypted.includes(device));assert(!JSON.stringify(v.state()).includes(device));assert.equal(store().load().code,undefined);
  await v.close();assert((await stat(file)).isFile());now+=60*86400000;v=visit();assert.equal(v.state().authorized,true);assert.equal(v.state().away,false);
  assert.equal(logins,1);await v.call(binding,{action:'enter'});assert.equal(logins,2);assert.equal(v.state().away,true);
  await v.call(binding,{action:'return'});await v.close();v=visit();assert.equal(v.state().authorized,true);
  revoked=true;await assert.rejects(v.call(binding,{action:'enter'}));assert.equal(v.state().away,false);revoked=false;
  assert.equal(await v.revoke(),true);assert.equal(revoked,true);assert.equal(v.state().authorized,false);await assert.rejects(stat(file));await v.close();v=visit();assert.equal(v.state().authorized,false);
  await v.authorize(id,code);await v.close();active={...binding,thread:'different-room'};v=visit();assert.equal(v.state().authorized,false);await assert.rejects(stat(file));await v.close();
  active=binding;v=visit();await v.authorize(id,code);await v.close();assert.equal(createOnlinePassStore({data,scope:'other-site'}).load(),null);await assert.rejects(stat(file));
  assert.equal(createOnlinePassStore({data,scope,platform:'linux'}),null);
 }finally{await v.close();await rm(data,{recursive:true,force:true});}
});
