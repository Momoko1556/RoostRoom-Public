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
test('Windows DPAPI persisted pass survives restart, enforces original expiry, identity, origin and revoke',{skip:process.platform!=='win32'},async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-pass-'));const file=join(data,'online-agent-pass-v1.dpapi');
 let now=Date.now(),expires=now+24*3600000,active=binding,revoked=false,logins=0;const originalExpiry=expires;
 const factory=()=>{const client=new EventEmitter();client.connectionStatus={connected:false};client.login=async(agentId,accessCode,{roostAvatar})=>{
  logins++;assert.equal(agentId,id);assert.equal(accessCode,code);if(revoked)throw Error('server revoked');return {agentId,displayName:'fiction',avatarId:roostAvatar,expiresAt:expires};
 };client.enterWorld=async()=>{client.connectionStatus.connected=true;return {world:{}}};client.logout=async()=>{client.connectionStatus.connected=false};return {client,inbox:{stop(){}}};};
 const store=()=>createOnlinePassStore({data,scope});
 const visit=()=>createOnlineVisit({readBinding:()=>active,factory,now:()=>now,passStore:store()});
 let v=visit();
 try{
  assert.equal(v.state().authorized,false);await v.authorize(id,code);assert.equal(v.state().identity.expiresAt,originalExpiry);
  const encrypted=await readFile(file,'utf8');assert(!encrypted.includes(code));assert(!encrypted.includes(id));assert(!JSON.stringify(v.state()).includes(code));
  await v.close();assert((await stat(file)).isFile());now+=60000;v=visit();assert.equal(v.state().authorized,true);assert.equal(v.state().away,false);assert.equal(v.state().identity.expiresAt,originalExpiry);
  assert.equal(logins,1);await v.call(binding,{action:'enter'});assert.equal(logins,2);assert.equal(v.state().away,true);
  await v.call(binding,{action:'return'});await v.close();v=visit();assert.equal(v.state().authorized,true);
  revoked=true;await assert.rejects(v.call(binding,{action:'enter'}));assert.equal(v.state().away,false);revoked=false;
  await v.revoke();assert.equal(v.state().authorized,false);await assert.rejects(stat(file));await v.close();v=visit();assert.equal(v.state().authorized,false);
  expires=now+1000;await v.authorize(id,code);await v.close();now+=1001;v=visit();assert.equal(v.state().authorized,false);await assert.rejects(stat(file));
  expires=now+60000;await v.authorize(id,code);await v.close();active={...binding,thread:'different-room'};v=visit();assert.equal(v.state().authorized,false);await assert.rejects(stat(file));await v.close();
  active=binding;v=visit();await v.authorize(id,code);await v.close();assert.equal(createOnlinePassStore({data,scope:'other-site'}).load(),null);await assert.rejects(stat(file));
  assert.equal(createOnlinePassStore({data,scope,platform:'linux'}),null);
 }finally{await v.close();await rm(data,{recursive:true,force:true});}
});
