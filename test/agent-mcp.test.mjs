import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {serve} from '../server.mjs';

test('dedicated MCP tools bind to one room conversation', {timeout:15000},async t=>{
 const data=await mkdtemp(join(tmpdir(),'roost-agent-'));
 const server=serve({port:0,data});
 await once(server,'listening');
 const port=server.address().port;
 const key=(await readFile(join(data,'bridge.key'),'utf8')).trim();
 const child=spawn(process.execPath,['mcp.mjs','--agent','Dot','room-test','moyuan'],{
  env:{...process.env,ROOST_DATA:data,ROOST_PORT:port},stdio:['pipe','pipe','inherit']
 });
 t.after(async()=>{
  child.stdin.end();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await rm(data,{recursive:true,force:true});
 });
 const post=async body=>{
  const r=await fetch('http://127.0.0.1:'+port+'/api/event',{method:'POST',
   headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal(r.status,200);
  return (await r.json()).state;
 };
 const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 let serial=0;
 async function rpc(method,params={},notify=false){
  const id=++serial;
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',...(!notify&&{id}),method,params})+'\n');
  if(notify)return;
  const msg=JSON.parse((await lines.next()).value);
  assert.equal(msg.id,id);
  assert.ok(msg.result,JSON.stringify(msg.error));
  return msg.result;
 }
 async function call(name,args={},error=false){
  const r=await rpc('tools/call',{name,arguments:args});
  assert.equal(!!r.isError,error,r.content[0].text);
  if(!error)return JSON.parse(r.content[0].text);
 }
 await rpc('initialize',{protocolVersion:'2025-11-25'});
 await rpc('notifications/initialized',{},true);
 assert.deepEqual((await rpc('tools/list')).tools.map(t=>t.name),
  ['status','inbox','wait_event','reply','act','invite_user','say','work_start','work_end','online']);
 const binding={kind:'bind',adapter:'Dot',thread:'room-test',agent:'moyuan'};
 await post(binding);
 const requestId=++serial;
 child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:requestId,method:'tools/call',params:{name:'wait_event'}})+'\n');
 assert.deepEqual(await rpc('ping'),{});
 await rpc('notifications/cancelled',{requestId},true);
 await call('wait_event',{timeoutMs:0},true);
 assert.equal((await call('wait_event',{timeoutMs:100})).timedOut,true);
 const arrived=call('wait_event',{timeoutMs:5000});
 await new Promise(resolve=>setTimeout(resolve,150));
 await post({kind:'chat',id:'msg',text:'你好'});
 const first=await arrived;
 assert.equal(first.cursor,'msg');
 assert.equal(first.events[0].text,'你好');
 await post({kind:'invite',id:'tea',spot:'tea',action:'drink',text:'喝茶吗'});
 assert.deepEqual((await call('wait_event',{after:first.cursor})).events.map(e=>e.id),['tea']);
 assert.equal((await call('status')).pending,2);
 assert.deepEqual((await call('inbox')).events.map(e=>e.id),['msg','tea']);
 await call('reply',{replyTo:'msg',text:'你好呀'});
 await call('reply',{replyTo:'msg',text:'重复'},true);
 await call('act',{spot:'bed',action:'lie',inviteId:'tea'},true);
 assert.equal((await call('act',{spot:'tea',action:'drink',inviteId:'tea'})).avatarAction,'drink');
 await call('act',{spot:'tea',action:'drink',inviteId:'tea'},true);
 assert.deepEqual((await call('inbox')).events,[]);
 await call('say',{text:'好呀'});
 await call('say',{text:'bad',kind:'unbind'},true);
 const {jobId}=await call('work_start',{label:'测试任务'});
 assert.equal((await call('status')).avatarAction,'type');
 await call('work_start',{label:'冲突'},true);
 await call('work_end',{jobId:'wrong'},true);
 await call('work_end',{jobId});
 assert.equal((await call('status')).job.phase,'finished');
 const next=await call('work_start',{label:'测试失败'});
 await call('work_end',{jobId:next.jobId,phase:'failed'});
 assert.equal((await call('status')).job.phase,'failed');
 await post({...binding,kind:'invite-mode',enabled:true});
 const waiting=call('wait_event',{after:'tea',timeoutMs:5000});
 await new Promise(resolve=>setTimeout(resolve,150));
 await post({kind:'invite',id:'auto',spot:'tea',action:'drink',text:'一起喝茶'});
 const auto=await waiting;
 assert.equal(auto.events[0].automatic,true);
 assert.equal(auto.events[0].status,'accepted');
 assert.deepEqual((await call('inbox')).events,auto.events);
 await call('reply',{replyTo:'auto',text:'来啦'});
 await call('reply',{replyTo:'auto',text:'重复'},true);
 assert.deepEqual((await call('inbox')).events,[]);
 const job=await call('work_start',{label:'忙碌中'});
 await post({kind:'invite',id:'busy',spot:'tea',action:'drink',text:'再喝一杯'});
 const busy=await call('wait_event',{after:auto.cursor});
 assert.equal(busy.events[0].status,'busy');
 assert.equal(busy.events[0].feedbackRequested,true);
 await call('reply',{replyTo:'busy',text:'等我忙完'});
 await call('work_end',{jobId:job.jobId});
 const blocked=call('wait_event',{timeoutMs:5000},true);
 await new Promise(resolve=>setTimeout(resolve,100));
 await post({...binding,thread:'other'});
 await blocked;
 await post(binding);
 const s=await post({kind:'chat',text:'再见'});
 assert.equal(s.messages.at(-2).text,'等我忙完');
 const forged=await fetch('http://127.0.0.1:'+port+'/api/event',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({kind:'invite',spot:'window',action:'hold-hands',text:'fake'})});
 assert.equal(forged.status,403);
 const invite=await call('invite_user',{spot:'window',action:'hold-hands',text:'牵手吗？',duration:60000});
 assert.equal(invite.status,'pending');assert.ok(invite.inviteId);
 const cookie=(await fetch('http://127.0.0.1:'+port+'/')).headers.get('set-cookie').split(';')[0];
 const response=await fetch('http://127.0.0.1:'+port+'/api/event',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({kind:'answer-invite',inviteId:invite.inviteId,accepted:true})});
 assert.equal(response.status,200);assert.equal((await response.json()).state.pair.id,invite.inviteId);
 const result=(await call('inbox')).events.find(e=>e.kind==='invite-answer');
 assert.ok(result);assert.equal(result.automatic,true);assert.equal(result.status,'accepted');
 await call('reply',{replyTo:result.id,text:'来啦'});
 await post({...binding,thread:'other'});
 await call('status',{},true);
 await call('inbox',{},true);
 await call('say',{text:'跨会话'},true);
});
