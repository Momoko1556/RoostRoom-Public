import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHmac} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {serve} from '../server.mjs';
import {create} from '../room.mjs';
import {callbackURL,publicAddress,secretBytes} from '../mcp-webhook.mjs';

test('webhook destination and secret constraints',()=>{
 for(const ip of ['127.0.0.1','0.0.0.0','100.64.0.1','169.254.169.254','10.0.0.2','192.168.1.3','::1','::ffff:127.0.0.1','224.0.0.2'])
  assert.equal(publicAddress(ip),false,ip);
 assert.ok(publicAddress('8.8.8.8'));
 for(const url of ['http://host.test','https://host.test.evil.test','https://user@host.test','https://host.test:8443','https://host.test/#bad'])
  assert.throws(()=>callbackURL(url,['host.test']));
 for(const n of [23,65])assert.throws(()=>secretBytes('whsec_'+randomBytes(n).toString('base64')));
});

test('HTTP subscription, webhook, tool round trip and lifecycle',{timeout:15000},async t=>{
 const data=await mkdtemp(join(tmpdir(),'rr-events-'));
 const state=create();
 state.needs.food=20;
 await writeFile(join(data,'room.json'),JSON.stringify(state));
 let server,url,key,fail=true;
 const token=randomBytes(32).toString('hex');
 const binding={adapter:'Dot',thread:'test',agent:'moyuan'};
 const bytes=randomBytes(32);
 const delivery={mode:'webhook',url:'https://host.test/receiver',secret:'whsec_'+bytes.toString('base64')};
 const received=[],checks=[];
 async function transport(dest,h,raw){
  const value=JSON.parse(raw);
  const signature=createHmac('sha256',bytes).update(h['webhook-id']+'.'+h['webhook-timestamp']+'.'+raw).digest('base64');
  checks.push(h['webhook-signature'].split(' ').includes('v1,'+signature)&&!!h['X-MCP-Subscription-Id']);
  if(value.type==='verification')return {status:200,body:JSON.stringify({challenge:dest.endsWith('bad')?'bad':value.challenge})};
  received.push(value);
  if(value.name==='room.message'&&fail){fail=false;return {status:503};}
  return {status:200};
 }
 const close=async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));};
 async function start(){
  server=serve({data,port:0,mcp:{binding,token,transport,hosts:['host.test']}});
  await once(server,'listening');
  url='http://127.0.0.1:'+server.address().port;
  key=(await readFile(join(data,'bridge.key'),'utf8')).trim();
 }
 await start();
 t.after(async()=>{await close();await rm(data,{recursive:true,force:true});});
 const post=async(path,body,auth)=>fetch(url+path,{method:'POST',headers:{authorization:'Bearer '+auth,'content-type':'application/json'},body:JSON.stringify(body)});
 const event=async body=>assert.equal((await post('/api/event',body,key)).status,200);
 const rpc=async(method,params={})=>(await post('/mcp',{jsonrpc:'2.0',id:1,method,params},token)).json();
 async function tool(name,args={}){
  const {result}=await rpc('tools/call',{name,arguments:args});
  assert.ok(!result.isError,result.content[0].text);
  return JSON.parse(result.content[0].text);
 }
 assert.equal((await post('/mcp',{},key)).status,401);
 assert.equal((await post('/api/event',{kind:'unbind'},token)).status,401);
 assert.ok((await rpc('events/list')).error);
 await event({kind:'bind',...binding});
 assert.ok((await rpc('initialize')).result.capabilities.events);
 assert.equal((await rpc('tools/list')).result.tools.length,10);
 const names=(await rpc('events/list')).result.events.map(e=>e.name);
 assert.equal(names.length,4);
 const sub=(name,d=delivery,ttlMs)=>rpc('events/subscribe',{name,arguments:{},delivery:d,ttlMs});
 assert.equal((await sub(names[0],{...delivery,url:'https://host.test/bad'})).error.code,-32015);
 for(const name of names){
  const first=await sub(name);
  assert.ok(first.result?.id,JSON.stringify(first));
  assert.equal((await sub(name)).result.id,first.result.id);
 }
 const home=await fetch(url);
 const stream=await fetch(url+'/api/live',{headers:{cookie:home.headers.get('set-cookie').split(';')[0]}});
 await stream.body.cancel();
 const msg={id:'question',kind:'chat',text:'你好'};
 const waiting=tool('wait_event',{timeoutMs:3000});
 await delay(100);
 await event(msg);
 assert.equal((await waiting).cursor,'question');
 await event(msg);
 assert.equal(received.filter(e=>e.name==='room.message').length,1);
 await close();
 await start();
 await event({id:'tea',kind:'invite',spot:'tea',action:'drink',text:'喝茶'});
 for(let i=0;i<55&&received.length<5;i++)await delay(100);
 assert.deepEqual(new Set(received.map(e=>e.name)),new Set(names));
 const msgs=received.filter(e=>e.name==='room.message');
 assert.equal(msgs.length,2);
 assert.equal(msgs[0].eventId,msgs[1].eventId);
 assert.deepEqual(msgs[0].data,{id:'question'});
 assert.equal((await tool('inbox')).events.length,2);
 await tool('reply',{replyTo:'question',text:'好呀'});
 await tool('act',{spot:'tea',action:'drink',inviteId:'tea'});
 assert.equal((await tool('status')).pending,0);
 assert.equal((await tool('status')).events.subscriptions.length,4);
 const count=received.length;
 for(let i=0;i<2;i++)assert.deepEqual((await rpc('events/unsubscribe',{name:'room.message',delivery:{mode:'webhook',url:delivery.url}})).result,{});
 await event({...msg,id:'after'});
 assert.equal(received.length,count);
 await sub('room.message',delivery,5);
 await delay(20);
 await event({...msg,id:'expired'});
 assert.equal(received.length,count);
 await event({kind:'unbind'});
 assert.ok((await rpc('events/list')).error);
 await event({kind:'bind',...binding});
 await event({id:'gone',kind:'invite',spot:'tea',action:'drink',text:'喝茶'});
 assert.equal(received.length,count);
 assert.ok(checks.every(Boolean));
});
