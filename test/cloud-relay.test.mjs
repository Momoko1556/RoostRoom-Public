import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {serve} from '../server.mjs';
import {create} from '../room.mjs';
import {createUnifiedRelay} from '../relay-hub.mjs';
import {createRoomBroker} from '../relay-broker.mjs';
import {createServer} from 'node:http';

const publicOrigin='https://relay.example.com';
const resource=publicOrigin+'/mcp';
const rand=()=>randomBytes(32).toString('base64url');
const pkce=s=>createHash('sha256').update(s).digest('base64url');
const callback1='https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-fiction';
const callback2='https://client.example.com/oauth/callback';
const close=async s=>{s.closeAllConnections();await new Promise(r=>s.close(r));};

test('one shared URL, automatic Gemini-style client registration and two isolated real rooms', {timeout:20000}, async t=>{
 const relay=createUnifiedRelay({publicOrigin,brokerOptions:{leaseMs:60000,pairMs:300000,jobMs:5000}});
 relay.listen(0,'127.0.0.1');await once(relay,'listening');const base='http://127.0.0.1:'+relay.address().port;
 const rooms=[];
 t.after(async()=>{for(const r of rooms){await close(r.server);await rm(r.data,{recursive:true,force:true});}await close(relay);});
 async function room(name){
  const data=await mkdtemp(join(tmpdir(),'roost-hub-test-'));
  const state=create();state.room.name=name;await writeFile(join(data,'room.json'),JSON.stringify(state));
  const server=serve({port:0,data,relayOrigin:base,allowLoopbackRelayTest:true,cloudOwnerApproval:false,onlineUrl:'disabled'});
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;const cookie=(await fetch(url+'/room')).headers.get('set-cookie').split(';')[0];
  const key=(await readFile(join(data,'bridge.key'),'utf8')).trim();
  const r={data,server,url,cookie,key};rooms.push(r);return r;
 }
 const A=await room('虚构房间A'),B=await room('虚构房间B');
 const req=(p,opt={})=>fetch(base+p,{redirect:'manual',...opt});
 const form=(path,fields,headers={})=>req(path,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...headers},body:new URLSearchParams(fields)});
 const localPage=(r)=>fetch(r.url+'/cloud-connect',{headers:{cookie:r.cookie}});
 const localForm=(r,action,extra={})=>fetch(r.url+'/cloud-connect',{method:'POST',redirect:'manual',headers:{cookie:r.cookie,origin:r.url,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({action,...extra})});
 const dcr=(redirects,method='none')=>req('/oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({client_name:'Synthetic host',redirect_uris:redirects,token_endpoint_auth_method:method,grant_types:['authorization_code','refresh_token'],response_types:['code']})});
 assert.equal((await fetch(A.url+'/cloud-connect',{headers:{authorization:'Bearer '+A.key}})).status,403);
 assert.equal((await fetch(A.url+'/cloud-connect',{method:'POST',headers:{cookie:A.cookie,origin:'https://evil.example.com','content-type':'application/x-www-form-urlencoded'},body:'action=start'})).status,403);
 const meta=await (await req('/.well-known/oauth-authorization-server')).json();
 assert.equal(meta.registration_endpoint,publicOrigin+'/oauth/register');
 assert.equal((await dcr(['https://127.0.0.1/callback'])).status,400);
 const googleUris=['r','a'].flatMap(type=>['oauth-redirect.googleusercontent.com','oauth-redirect-sandbox.googleusercontent.com','oauth-redirect-test.googleusercontent.com'].map(host=>'https://'+host+'/'+type+'/user_bound_custom-mcp-fiction'));
 const clientA=await (await dcr(googleUris,'client_secret_post')).json();
 const clientB=await (await dcr([callback2])).json();
 assert.ok(clientA.client_id&&clientA.client_secret);assert.ok(clientB.client_id&&!clientB.client_secret);
 assert.equal((await localForm(A,'start')).status,303);assert.equal((await localForm(B,'start')).status,303);
 await delay(100);
 const pageA=await (await localPage(A)).text(),pageB=await (await localPage(B)).text();
 const getCode=page=>page.match(/id="pair-code" readonly value="([^"]+)"/)[1];
 const a=getCode(pageA),b=getCode(pageB);assert.notEqual(a,b);
 assert.ok(pageA.includes(base+'/mcp')&&pageB.includes(base+'/mcp'));
 async function grant(client,callback,pairCode,room){
  const verifier=rand();
  const q=new URLSearchParams({client_id:client.client_id,redirect_uri:callback,response_type:'code',scope:'roostroom',resource,state:'user-confirmed-state',code_challenge:pkce(verifier),code_challenge_method:'S256'});
  const page=await req('/oauth/authorize?'+q);assert.equal(page.status,200);
  assert.equal(page.headers.get('referrer-policy'),'same-origin');
  const html=await page.text();assert.ok(html.includes(new URL(callback).hostname));
  const uid=html.match(/name="request_id" value="([^"]+)"/)[1];
  const f={request_id:uid,decision:'allow',owner_proof:pairCode};
  assert.equal((await form('/oauth/authorize',f,{origin:'https://evil.example.com'})).status,403);
  const consent=await form('/oauth/authorize',f,{origin:publicOrigin});
  assert.equal(consent.status,303,await consent.clone().text());
  assert.match(await (await localPage(room)).text(),/正在等待平台完成关联/);
  const red=new URL(consent.headers.get('location'));assert.equal(red.origin,new URL(callback).origin);assert.equal(red.searchParams.get('state'),'user-confirmed-state');
  const exchange={client_id:client.client_id,...(client.client_secret?{client_secret:client.client_secret}:{}),code:red.searchParams.get('code'),redirect_uri:callback,grant_type:'authorization_code',code_verifier:verifier,resource};
  assert.equal((await form('/oauth/token',{...exchange,code_verifier:rand()})).status,400);
  const res=await form('/oauth/token',exchange);assert.equal(res.status,200);
  assert.equal((await form('/oauth/token',exchange)).status,400);
  return res.json();
 }
 const tokenA=await grant(clientA,callback1,a,A),tokenB=await grant(clientB,callback2,b,B);
 async function rpc(access,method,params={},id=1){
  const res=await req('/mcp',{method:'POST',headers:{authorization:'Bearer '+access,'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',method,params,...(id===false?{}:{id})})});
  if(res.status===202)return {status:202};
  const value=await res.json();return {status:res.status,value};
 }
 async function invoke(access,name,args={}){
  const r=await rpc(access,'tools/call',{name,arguments:args});assert.equal(r.status,200);
  assert.ok(r.value?.result&&!r.value.result.isError,JSON.stringify(r.value));return JSON.parse(r.value.result.content[0].text);
 }
 for(const t of [tokenA,tokenB]){
  const init=await rpc(t.access_token,'initialize',{protocolVersion:'2025-11-25'});assert.equal(init.value.result.protocolVersion,'2025-11-25');
  assert.equal((await rpc(t.access_token,'notifications/initialized',{},false)).status,202);
  const toolList=await rpc(t.access_token,'tools/list');assert.equal(toolList.value.result.tools.length,10);
 }
 assert.equal((await invoke(tokenA.access_token,'online',{action:'status'})).authorized,false);
 assert.equal((await invoke(tokenB.access_token,'online',{action:'status'})).authorized,false);
 assert.equal((await invoke(tokenA.access_token,'status')).room.name,'虚构房间A');
 assert.equal((await invoke(tokenB.access_token,'status')).room.name,'虚构房间B');
 const s=await fetch(A.url+'/api/event',{method:'POST',headers:{cookie:A.cookie,origin:A.url,'content-type':'application/json'},body:JSON.stringify({kind:'chat',id:'only-a',text:'仅A可见'})});assert.equal(s.status,200);
 const inboxA=await invoke(tokenA.access_token,'inbox'),inboxB=await invoke(tokenB.access_token,'inbox');
 assert.equal(inboxA.events.find(e=>e.id==='only-a').text,'仅A可见');assert.equal(inboxB.events.length,0);
 await invoke(tokenA.access_token,'reply',{replyTo:'only-a',text:'只回复A'});
 const refused=await rpc(tokenB.access_token,'tools/call',{name:'reply',arguments:{replyTo:'only-a',text:'不应跨房间'}});
 assert.ok(refused.value.result.isError);
 assert.equal((await fetch(base+'/api/state',{headers:{authorization:'Bearer '+tokenA.access_token}})).status,404);
 assert.ok(!(await (await localPage(A)).text()).includes(a),'paired one-time code hidden');
 const q=new URLSearchParams({client_id:clientB.client_id,redirect_uri:callback2,response_type:'code',code_challenge:pkce(rand()),code_challenge_method:'S256'});
 const replayPage=await (await req('/oauth/authorize?'+q)).text(),uid=replayPage.match(/name="request_id" value="([^"]+)"/)[1];
 assert.equal((await form('/oauth/authorize',{request_id:uid,decision:'allow',owner_proof:a},{origin:publicOrigin})).status,403);
 const rev=await form('/oauth/revoke',{client_id:clientA.client_id,client_secret:clientA.client_secret,token:tokenA.refresh_token});assert.equal(rev.status,200);
 assert.equal((await rpc(tokenA.access_token,'tools/list')).status,401);
 assert.match(await (await localPage(A)).text(),/授权已撤销/);
 assert.equal((await localForm(A,'stop')).status,303);
 assert.equal((await invoke(tokenB.access_token,'status')).room.name,'虚构房间B');
 const unbind=await fetch(B.url+'/api/event',{method:'POST',headers:{authorization:'Bearer '+B.key,'content-type':'application/json'},body:JSON.stringify({kind:'unbind'})});
 assert.equal(unbind.status,200);
 await delay(150);
 assert.equal((await rpc(tokenB.access_token,'tools/list')).status,401);
});


test('relay jobs are scoped to a device and are never delivered twice after ambiguous failure',{timeout:5000},async t=>{
 const broker=createRoomBroker({leaseMs:5000,pairMs:1000,jobMs:250});
 const server=createServer((req,res)=>void broker.handle(req,res,new URL(req.url,'http://127.0.0.1').pathname));server.listen(0,'127.0.0.1');await once(server,'listening');
 const base='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{broker.close();await close(server);});
 const pairCode=randomBytes(18).toString('base64url');
 async function reg(code){return (await fetch(base+'/relay/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pairHash:createHash('sha256').update(code).digest('hex')})})).json();}
 const a=await reg(pairCode),b=await reg(randomBytes(18).toString('base64url'));
 const send=(d,path,extras={},signal)=>fetch(base+path,{method:'POST',headers:{authorization:'Bearer '+d.secret,'content-type':'application/json'},body:JSON.stringify({device:d.device,...extras}),signal});
 assert.equal(broker.claimPair(pairCode),null,'offline room not claimable');
 const poll=send(a,'/relay/poll');await delay(30);
 const grant=broker.claimPair(pairCode);assert.ok(grant);assert.equal(broker.active(grant),false);assert.ok(broker.activate(grant));assert.equal(broker.claimPair(pairCode),null);
 const msg={jsonrpc:'2.0',id:42,method:'tools/call',params:{name:'say',arguments:{text:'only A'}}};
 const call=broker.call(grant,msg);
 const batch=await (await poll).json();assert.equal(batch.jobs.length,1);
 const job=batch.jobs[0];assert.equal(job.message.id,42);
 const spoof=await send(b,'/relay/result',{id:job.id,result:{status:200,body:{jsonrpc:'2.0',id:42,result:{}}}});
 assert.equal(spoof.status,409);
 assert.equal((await call).status,503);
 const late=await send(a,'/relay/result',{id:job.id,result:{status:200,body:{jsonrpc:'2.0',id:42,result:{}}}});
 assert.equal(late.status,409);
 // next poll stays pending, no automatic replay
 const ac=new AbortController(),pending=send(a,'/relay/poll',{},ac.signal);
 let returned=false;pending.then(()=>{returned=true;},()=>{});await delay(80);assert.equal(returned,false);ac.abort();await pending.catch(()=>{});
 assert.equal((await send(a,'/relay/disconnect')).status,200);assert.equal(broker.active(grant),false);
});


test('one-time pairing survives relay and local room restart without re-entering the code',{timeout:15000},async t=>{
 const data=await mkdtemp(join(tmpdir(),'roost-persist-room-')),storageDir=await mkdtemp(join(tmpdir(),'roost-persist-relay-'));
 let hub,room;const portRef={hub:0,room:0};
 t.after(async()=>{if(room?.listening)await close(room);if(hub?.listening)await close(hub);await rm(data,{recursive:true,force:true});await rm(storageDir,{recursive:true,force:true});});
 async function startHub(){hub=createUnifiedRelay({publicOrigin,storageDir,brokerOptions:{jobMs:2000}});hub.listen(portRef.hub,'127.0.0.1');await once(hub,'listening');portRef.hub=hub.address().port;}
 await startHub();const base='http://127.0.0.1:'+portRef.hub;
 async function startRoom(){room=serve({port:portRef.room,data,relayOrigin:base,allowLoopbackRelayTest:true,cloudOwnerApproval:false,onlineUrl:'disabled'});await once(room,'listening');portRef.room=room.address().port;}
 const state=create();state.room.name='重启测试私房间';await writeFile(join(data,'room.json'),JSON.stringify(state));await startRoom();const url='http://127.0.0.1:'+portRef.room;
 const cookie=(await fetch(url+'/room')).headers.get('set-cookie').split(';')[0];
 const post=(path,body,contentType='application/json',ext={})=>fetch(base+path,{method:'POST',redirect:'manual',headers:{'content-type':contentType,...ext},body:contentType==='application/json'?JSON.stringify(body):new URLSearchParams(body)});
 const client=await (await post('/oauth/register',{client_name:'Restart test',redirect_uris:[callback2],token_endpoint_auth_method:'client_secret_post'})).json();
 const kickoff=await fetch(url+'/cloud-connect',{method:'POST',redirect:'manual',headers:{cookie,origin:url,'content-type':'application/x-www-form-urlencoded'},body:'action=start'});assert.equal(kickoff.status,303);
 await delay(100);
 const page=await (await fetch(url+'/cloud-connect',{headers:{cookie}})).text(),pair=page.match(/id="pair-code" readonly value="([^"]+)"/)[1];
 const verifier=rand(),q=new URLSearchParams({client_id:client.client_id,response_type:'code',redirect_uri:callback2,code_challenge:pkce(verifier),code_challenge_method:'S256'});
 const auth=await (await fetch(base+'/oauth/authorize?'+q)).text(),uid=auth.match(/name="request_id" value="([^"]+)"/)[1];
 const consent=await post('/oauth/authorize',{request_id:uid,decision:'allow',owner_proof:pair},'application/x-www-form-urlencoded',{origin:publicOrigin});
 assert.equal(consent.status,303);
 const code=new URL(consent.headers.get('location')).searchParams.get('code');
 const credentials={client_id:client.client_id,client_secret:client.client_secret,grant_type:'authorization_code',redirect_uri:callback2,code,code_verifier:verifier};
 const response=await post('/oauth/token',credentials,'application/x-www-form-urlencoded');assert.equal(response.status,200);const token=await response.json();
 async function ready(access=token.access_token){
  for(let i=0;i<12;i++){
   try{const r=await post('/mcp',{jsonrpc:'2.0',id:77,method:'tools/call',params:{name:'status',arguments:{}}},'application/json',{authorization:'Bearer '+access});if(r.status===200){const v=await r.json();if(v.result&&!v.result.isError){return JSON.parse(v.result.content[0].text);}}}catch{}await delay(200);
  }
  assert.fail('connection did not recover');
 }
 assert.equal((await ready()).room.name,'重启测试私房间');
 await close(hub);await startHub();
 assert.equal((await ready()).room.name,'重启测试私房间');
 await close(room);await startRoom();
 assert.equal((await ready()).room.name,'重启测试私房间');
 const refreshed=await post('/oauth/token',{client_id:client.client_id,client_secret:client.client_secret,grant_type:'refresh_token',refresh_token:token.refresh_token},'application/x-www-form-urlencoded');
 assert.equal(refreshed.status,200);const newToken=await refreshed.json();assert.equal(newToken.refresh_token,token.refresh_token);
 assert.equal((await ready(newToken.access_token)).room.name,'重启测试私房间');
 const serialized=await readFile(join(storageDir,'relay-auth-v1.json'),'utf8');
 for(const secret of [pair,client.client_secret,token.access_token,token.refresh_token,'重启测试私房间'])assert.ok(!serialized.includes(secret),'hub stores no plaintext credentials or room name');
 const device=JSON.parse(await readFile(join(data,'cloud-connection-v1.json'),'utf8'));assert.ok(!serialized.includes(device.credentials.secret));
 const cookie2=(await fetch(url+'/room')).headers.get('set-cookie').split(';')[0];
 const stop=await fetch(url+'/cloud-connect',{method:'POST',redirect:'manual',headers:{cookie:cookie2,origin:url,'content-type':'application/x-www-form-urlencoded'},body:'action=stop'});assert.equal(stop.status,303);
 const revoked=await post('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'},'application/json',{authorization:'Bearer '+newToken.access_token});assert.equal(revoked.status,401);
});
