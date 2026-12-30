import {serve} from '../server.mjs';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
export async function fixture(ask){
 const data=await mkdtemp(join(tmpdir(),'roost-codex-'));
 const server=serve({data,port:0,ask});
 await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;
 const cookie=(await fetch(url)).headers.get('set-cookie').split(';')[0];
 const authorization='Bearer '+(await readFile(join(data,'bridge.key'),'utf8')).trim();
 const binding={adapter:'Codex',thread:'room-test',agent:'moyuan'};
 const post=async(body,agent=false)=>{
  const res=await fetch(url+'/api/event',{method:'POST',headers:{'Content-Type':'application/json',...(agent?{authorization}:{cookie})},body:JSON.stringify({id:randomUUID(),...(agent?binding:{}),...body})});
  const result=await res.json();assert.equal(res.status,200,result.error);return result.state;
 };
 const state=async()=>await (await fetch(url+'/api/state',{headers:{cookie}})).json();
 const wait=async()=>{
  for(let i=0;i<400;i++){
   const s=await state();
   if(!s.codex?.thinking){assert.ok(!s.codex?.error,s.codex?.error);return s;}
   await delay(250);
  }
  throw Error('room reply timed out');
 };
 const close=async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(data,{recursive:true,force:true})};
 return {post,wait,state,close};
}
