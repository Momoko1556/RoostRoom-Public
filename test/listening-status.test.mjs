import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {serve} from '../server.mjs';

test('listening reflects a current authorized in-flight wait, not binding, old polls or persisted data', {timeout:15000},async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-listening-'));
 const server=serve({port:0,data,mcp:null});await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port;
 const authorization='Bearer '+(await readFile(join(data,'bridge.key'),'utf8')).trim();
 const cookie=(await fetch(root)).headers.get('set-cookie').split(';')[0];
 const binding={adapter:'Dot',thread:'listen-check',agent:'moyuan'};
 async function post(kind,extra={}){const r=await fetch(root+'/api/event',{method:'POST',headers:{authorization,'content-type':'application/json'},body:JSON.stringify({id:randomUUID(),kind,...extra})});assert.equal(r.status,200);return r.json();}
 const state=async()=>{const r=await fetch(root+'/api/state',{headers:{cookie}});assert.equal(r.status,200);return r.json();};
 const wait=(source=binding, timeoutMs=5000,signal)=>fetch(root+'/api/wait?'+new URLSearchParams({...source,timeoutMs}),{headers:{authorization},signal});
 const until=async value=>{for(let i=0;i<100;i++){if((await state()).listening===value)return;await new Promise(r=>setTimeout(r,10));}assert.fail('listener status never became '+value)};
 try{
  assert.equal((await state()).listening,false);
  await post('bind',binding);assert.equal((await state()).listening,false);
  assert.equal((await wait({...binding,thread:'wrong'})).status,403);
  assert.equal((await state()).listening,false);
  const waiting=wait();await until(true);
  const check=await fetch(root+'/api/agent?'+new URLSearchParams(binding),{headers:{authorization}});
  assert.equal((await check.json()).status.listening,true);
  await post('chat',{text:'synthetic event'});
  assert.equal((await (await waiting).json()).events.length,1);
  await until(false);
  await post('reply',{...binding,replyTo:(await (await fetch(root+'/api/inbox?'+new URLSearchParams(binding),{headers:{authorization}})).json()).events.at(-1).id,text:'received'});
  const expires=wait(binding,300);await until(true);assert.equal((await (await expires).json()).timedOut,true);await until(false);
  const ctrl=new AbortController();const aborted=wait(binding,5000,ctrl.signal).catch(e=>e.name);await until(true);ctrl.abort();assert.equal(await aborted,'AbortError');await until(false);
  const beforeRebind=wait();await until(true);
  await post('bind',{...binding,thread:'other'});
  assert.equal((await beforeRebind).status,403);await until(false);
  await post('unbind',{...binding,thread:'other'});
  assert.equal((await state()).binding,null);assert.equal((await state()).listening,false);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(data,{recursive:true,force:true});}
});
