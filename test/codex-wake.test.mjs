import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './codex-fixture.mjs';
import {setTimeout as delay} from 'node:timers/promises';

async function setup(t,ask){
 const f=await fixture(ask);
 t.after(f.close);
 await f.post({kind:'bind'},true);
 await f.post({kind:'chat',text:'private'});
 await f.post({kind:'codex-mode',enabled:true},true);
 return f;
}
const invite={kind:'invite',spot:'sofa',action:'watch',text:'一起看电视'};
test('Codex queues once per event and limits history to enabled messages',async t=>{
 const calls=[];
 const {post,wait}=await setup(t,async c=>{
  calls.push(c);
  await delay(60);
  return {text:'好呀',action:c.message.action||'none'};
 });
 const msg={id:'first-chat',kind:'chat',text:'你好'};
 await post(msg);await post(msg);await post(invite);
 const s=await wait();
 assert.equal(calls.length,2);
 assert.deepEqual(calls[0].history,[]);
 assert.deepEqual(calls[1].history.map(m=>m.text),['你好','好呀']);
 assert.equal(s.activity,'intent');
 assert.equal(s.avatarAction,'watch');
 assert.equal(s.messages.at(-2).replyTo,msg.id);
});
for(const kind of ['codex-pause','unbind'])test(kind+' cancels pending replies',async t=>{
 let signal;
 const {post,state}=await setup(t,async (_,s)=>{
  signal=s;await delay(100,null,{signal:s});return {text:'late',action:'watch'};
 });
 await post(invite);
 await post({kind,paused:true},kind==='unbind');
 assert.ok(signal.aborted);
 if(kind==='codex-pause'){
  await post({kind:'chat',text:'暂停'});
  await post({kind,paused:false});
 }
 await delay(130);
 const s=await state();
 assert.ok(!s.codex?.thinking);
 assert.ok(!s.messages.some(m=>m.from==='agent'));
});
test('Codex reports login failure and recovers on next message without interrupting work',async t=>{
 let n=0;
 const {post,state,wait}=await setup(t,async ()=>{
  if(!n++)throw Error('login');
  return {text:'好',action:'watch'};
 });
 await post({kind:'chat',text:'你好'});
 assert.match((await state()).codex.error,/登录/);
 await post({kind:'job',jobId:'test',phase:'working'},true);
 await post(invite);
 const s=await wait();
 assert.equal(s.activity,'working');
 assert.match(s.messages.at(-1).text,/正在工作/);
});
