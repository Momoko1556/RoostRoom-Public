import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {serve} from '../server.mjs';
const cli=promisify(execFile);
const cwd=new URL('../',import.meta.url);
test('reconnecting the same local bridge preserves the running process and one accepted tea invitation', {timeout:15000},async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-reconnect-'));
 const server=serve({port:0,data});await once(server,'listening');
 const port=server.address().port, root='http://127.0.0.1:'+port;
 const env={...process.env,ROOST_DATA:data,ROOST_PORT:String(port),ROOST_ADAPTER:'test-cli',ROOST_THREAD:'test-room',ROOST_AGENT:'test-agent'};
 const command=(...args)=>cli(process.execPath,['bridge.mjs',...args],{env,cwd,timeout:6000});
 const cookie=(await fetch(root)).headers.get('set-cookie').split(';')[0];
 const state=async()=>{const res=await fetch(root+'/api/state',{headers:{cookie}});assert.equal(res.status,200);return res.json()};
 const release=join(data,'release-test-child');let finished;
 try{
  await command('bind');
  const child=spawn(process.execPath,['bridge.mjs','run','Harmless local test','--',process.execPath,'-e',
    "const fs=require('node:fs'); const timer=setInterval(()=>{if(fs.existsSync(process.argv[1])){clearInterval(timer);clearTimeout(fail)}},25);const fail=setTimeout(()=>process.exit(2),9000)",release],{env,cwd,stdio:['ignore','ignore','pipe']});
  let stderr='';child.stderr.setEncoding('utf8').on('data',s=>stderr+=s);
  finished=once(child,'close').then(([code])=>({code,stderr}));
  for(let n=0;n<100&&(await state()).job?.phase!=='working';n++)await delay(30);
  assert.equal((await state()).avatar,'desk');
  const res=await fetch(root+'/api/event',{method:'POST',headers:{cookie,'Content-Type':'application/json'},
    body:JSON.stringify({kind:'invite',id:'tea-invite',spot:'tea',action:'drink',text:'Test tea invitation'})});
  assert.equal(res.status,200);
  const inbox=JSON.parse((await command('inbox')).stdout);
  assert.equal(inbox.events.filter(e=>e.id==='tea-invite'&&e.action==='drink').length,1);
  await command('act','tea','drink','20000','tea-invite');
  assert.equal((await state()).avatarQueuedFor,'tea');
  await command('bind');
  const desk=await state();
  await writeFile(release,'');
  assert.deepEqual(await finished,{code:0,stderr:''});
  assert.equal(desk.job?.phase,'working');
  assert.equal(desk.avatarAction,'type');
  assert.equal(desk.avatarQueuedFor,'tea');
  let after=await state();
  assert.equal(after.job.phase,'finished');
  assert.equal(after.avatar,'tea');
  assert.equal(after.avatarAction,'drink');
  assert.equal(after.avatarQueuedFor,null);
  await command('bind');
  assert.deepEqual((await state()).job,after.job);
  assert.equal((await state()).avatarAction,'drink');
 }finally{
  if(finished){await writeFile(release,'');await finished}
  server.closeAllConnections();await new Promise(r=>server.close(r));await rm(data,{recursive:true,force:true});
 }
});
