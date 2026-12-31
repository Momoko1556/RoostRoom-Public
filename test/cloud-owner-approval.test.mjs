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
const origin='https://relay.example.com',callback='https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-fiction';
const rand=()=>randomBytes(32).toString('base64url'),pkce=s=>createHash('sha256').update(s).digest('base64url');
const close=async s=>{s.closeAllConnections();await new Promise(r=>s.close(r));};
for(const invitationMode of [false,true,'admin'])test('room-specific MCP, owner-only approval and scope-bound token (invite='+invitationMode+')', {timeout:20000},async t=>{
 const enrollment=rand(),storageDir=await mkdtemp(join(tmpdir(),'roost-production-auth-'));
 const relay=createUnifiedRelay({publicOrigin:origin,production:true,storageDir,...(invitationMode?{inviteAdmission:{}}:{enrollmentHash:createHash('sha256').update(enrollment).digest('hex')})});relay.listen(0,'127.0.0.1');await once(relay,'listening');
 const base='http://127.0.0.1:'+relay.address().port,rooms=[];
 t.after(async()=>{for(const r of rooms){await close(r.server);await rm(r.data,{recursive:true,force:true});}await close(relay);await rm(storageDir,{recursive:true,force:true});});
 const req=(p,opt={})=>fetch(base+p,{redirect:'manual',...opt});
 const localPage=async r=>(await fetch(r.url+'/cloud-connect',{headers:{cookie:r.cookie}})).text();
 const localForm=(r,action,extra={},from=r.url)=>fetch(r.url+'/cloud-connect',{method:'POST',redirect:'manual',headers:{cookie:r.cookie,origin:from,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({action,...extra})});
 async function room(name){
  const data=await mkdtemp(join(tmpdir(),'roost-nocode-test-')),state=create();state.room.name=name;await writeFile(join(data,'room.json'),JSON.stringify(state));
  const server=serve({port:0,data,relayOrigin:base,allowLoopbackRelayTest:true,onlineUrl:'disabled',relayEnrollmentToken:invitationMode?null:enrollment,relayInviteMode:invitationMode});await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port,cookie=(await fetch(url+'/room')).headers.get('set-cookie').split(';')[0];
  const r={data,server,url,cookie};rooms.push(r);if(invitationMode){const invite=relay.inviteAdministration.issue();assert.equal((await localForm(r,'activate',{code:invite.code})).status,303);}assert.equal((await localForm(r,'start')).status,303);await delay(120);const page=await localPage(r);
  assert.ok(!page.includes('id="pair-code"'));const mcp=page.match(/id="mcp-address" readonly value="([^"]+)"/)[1];r.path=new URL(mcp).pathname;r.issuer=r.path.slice(0,-4);return r;
 }
 const A=await room('虚构 A'),B=await room('虚构 B');assert.notEqual(A.path,B.path);
 assert.equal((await req(A.path)).status,401);
 const meta=await (await req('/.well-known/oauth-protected-resource'+A.path)).json();assert.equal(meta.resource,origin+A.path);assert.deepEqual(meta.authorization_servers,[origin+A.issuer]);
 const authmeta=await (await req('/.well-known/oauth-authorization-server'+A.issuer)).json();assert.equal(authmeta.issuer,origin+A.issuer);assert.equal(authmeta.registration_endpoint,origin+A.issuer+'/oauth/register');
 async function register(r){const res=await req(r.issuer+'/oauth/register',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({client_name:'Google',redirect_uris:[callback],token_endpoint_auth_method:'none'})});assert.equal(res.status,201);return res.json();}
 const ca=await register(A),cb=await register(B);
 const q=(r,c,v)=>new URLSearchParams({client_id:c.client_id,redirect_uri:callback,response_type:'code',scope:'roostroom',resource:origin+r.path,state:'synthetic-state',code_challenge:pkce(v),code_challenge_method:'S256'});
 const va=rand(),vb=rand();
 assert.equal((await req(B.issuer+'/oauth/authorize?'+q(B,ca,va))).status,400);
 const a=await req(A.issuer+'/oauth/authorize?'+q(A,ca,va));assert.equal(a.status,303,await a.clone().text());const aWait=new URL(a.headers.get('location')),aId=aWait.searchParams.get('request_id');
 const b=await req(B.issuer+'/oauth/authorize?'+q(B,cb,vb));assert.equal(b.status,303);const bWait=new URL(b.headers.get('location')),bId=bWait.searchParams.get('request_id');
 const wa=await req(aWait.pathname+aWait.search);assert.equal(wa.status,200);assert.match(await wa.text(),/无需输入配对码/);
 const aPage=await localPage(A),bPage=await localPage(B);assert.match(aPage,/同意入住/);assert.match(aPage,/oauth-redirect.googleusercontent.com/);assert.ok(aPage.includes(aId)&&!aPage.includes(bId)&&bPage.includes(bId)&&!bPage.includes(aId));
 assert.equal((await localForm(A,'approve',{id:aId,decision:'allow'},'https://evil.example.com')).status,403);
 assert.equal((await localForm(B,'approve',{id:aId,decision:'allow'})).status,400);
 assert.equal((await req(A.issuer+'/oauth/authorize',{method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:'request_id='+aId+'&decision=allow'})).status,405);
 assert.equal((await localForm(B,'approve',{id:bId,decision:'deny'})).status,303);
 const denied=await req(bWait.pathname+bWait.search);assert.equal(denied.status,303);assert.equal(new URL(denied.headers.get('location')).searchParams.get('error'),'access_denied');
 assert.equal((await localForm(A,'approve',{id:aId,decision:'allow'})).status,303);
 const approved=await req(aWait.pathname+aWait.search);assert.equal(approved.status,303,await approved.clone().text());
 const redirect=new URL(approved.headers.get('location'));assert.equal(redirect.searchParams.get('state'),'synthetic-state');assert.ok(redirect.searchParams.get('code'));
 assert.equal((await req(aWait.pathname+aWait.search)).status,400);
 const payload={client_id:ca.client_id,grant_type:'authorization_code',code:redirect.searchParams.get('code'),redirect_uri:callback,code_verifier:va,resource:origin+A.path};
 const exchange=(r,values)=>req(r.issuer+'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(values)});
 assert.equal((await exchange(B,payload)).status,401);assert.equal((await exchange(A,{...payload,code_verifier:rand()})).status,400);
 const tokenRes=await exchange(A,payload);assert.equal(tokenRes.status,200,await tokenRes.clone().text());const token=await tokenRes.json();
 assert.equal((await exchange(A,payload)).status,400);
 let rpcId=0;
 async function invoke(path,access,name,args={}){return req(path,{method:'POST',headers:{authorization:'Bearer '+access,'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:++rpcId,method:'tools/call',params:{name,arguments:args}})});}
 const own=await invoke(A.path,token.access_token,'status');assert.equal(own.status,200);assert.equal(JSON.parse((await own.json()).result.content[0].text).room.name,'虚构 A');
 // Exercise the real room waiter, not only synthetic dispatch timing.
 const waiting=invoke(A.path,token.access_token,'wait_event',{timeoutMs:8000});
 let listening=false;
 for(let i=0;i<40;i++){if((await (await fetch(A.url+'/api/state',{headers:{cookie:A.cookie}})).json()).listening){listening=true;break;}await delay(25);}
 assert.ok(listening,'actual room is waiting');
 const before=performance.now();
 const during=await invoke(A.path,token.access_token,'status');assert.equal(during.status,200);
 assert.ok(performance.now()-before<1500,'status should not wait for listener timeout');
 const said=await invoke(A.path,token.access_token,'say',{text:'synthetic concurrent reply'});assert.equal(said.status,200);
 assert.ok(!(await said.json()).result.isError);
 assert.equal((await fetch(A.url+'/api/event',{method:'POST',headers:{cookie:A.cookie,origin:A.url,'content-type':'application/json'},body:JSON.stringify({kind:'chat',id:'synthetic-message',text:'synthetic room event'})})).status,200);
 const waited=await waiting;assert.equal(waited.status,200);
 const event=JSON.parse((await waited.json()).result.content[0].text);assert.equal(event.timedOut,false);assert.ok(event.events.some(e=>e.text==='synthetic room event'));
 const afterWait=await (await fetch(A.url+'/api/state',{headers:{cookie:A.cookie}})).json();assert.equal(afterWait.listenerStatus,'renewing');assert.equal(afterWait.listening,true);
 assert.equal((await invoke(B.path,token.access_token,'status')).status,401);assert.equal((await invoke('/mcp',token.access_token,'status')).status,401);
 async function call(name,args={}){const response=await invoke(A.path,token.access_token,name,args);assert.equal(response.status,200);const result=(await response.json()).result;assert.ok(result&&!result.isError,JSON.stringify(result));return JSON.parse(result.content[0].text);}
 const inbox=await call('inbox');assert.ok(inbox.events.some(e=>e.id==='synthetic-message'));
 assert.equal((await call('reply',{replyTo:'synthetic-message',text:'fiction reply'})).ok,true);
 const job=await call('work_start',{label:'实际运行本机测试'});assert.ok(job.jobId);assert.equal((await call('status')).avatarAction,'type');
 await call('work_end',{jobId:job.jobId,phase:'finished'});assert.equal((await call('status')).job.phase,'finished');
 assert.equal((await call('act',{spot:'sofa',action:'read',duration:10000})).ok,true);
 const invite=await call('invite_user',{spot:'tea',action:'drink',text:'fiction invitation',duration:60000});
 assert.equal(invite.status,'pending');assert.ok(invite.inviteId);
 const accepted=await fetch(A.url+'/api/event',{method:'POST',headers:{cookie:A.cookie,origin:A.url,'content-type':'application/json'},body:JSON.stringify({kind:'answer-invite',inviteId:invite.inviteId,accepted:true})});
 assert.equal(accepted.status,200);const acceptedState=(await accepted.json()).state;assert.equal(acceptedState.playerAction,'drink');assert.equal(acceptedState.avatarAction,'drink');
 const answer=(await call('inbox')).events.find(e=>e.kind==='invite-answer');assert.equal(answer.status,'accepted');
 assert.equal((await call('reply',{replyTo:answer.id,text:'fiction acceptance'})).ok,true);
 assert.match(await localPage(A),/已授权/);
 const metadata=join(storageDir,'relay-auth-v1.json'),beforeRevoke=JSON.parse(await readFile(metadata,'utf8'));
 if(invitationMode==='admin'){const account=beforeRevoke.broker.find(x=>x.id===A.issuer.slice(3)).installation;assert.equal(relay.inviteAdministration.revoke(account),true);}else assert.equal((await localForm(A,'stop')).status,303);
 // The stop acknowledgement must itself guarantee durable revocation, before any subsequent MCP request.
 const immediate=JSON.parse(await readFile(join(storageDir,'relay-auth-v1.json'),'utf8'));assert.equal(immediate.oauth.grants.length,0,'stop must purge persisted OAuth grants before acknowledgement');assert.equal(immediate.oauth.refreshes.length,0);assert.equal(immediate.oauth.tokens.length,0);assert.ok(!immediate.oauth.clients.some(c=>c.roomLocator===A.issuer.slice(3)));assert.ok(immediate.oauth.clients.some(c=>c.roomLocator===B.issuer.slice(3)),'unrelated room client preserved');
 assert.equal((await invoke(A.path,token.access_token,'status')).status,404);
 const saved=JSON.parse(await readFile(metadata,'utf8'));assert.equal(saved.oauth.grants.length,0,'disconnect releases persistent grant slots');assert.equal(saved.oauth.refreshes.length,0);assert.equal(saved.oauth.tokens.length,0);assert.ok(!saved.oauth.clients.some(c=>c.roomLocator===A.issuer.slice(3)));
 // Simulate interruption between durable broker revoke and OAuth metadata write. A
 // new process must reconcile stale OAuth metadata even before its first request.
 const restoredDir=await mkdtemp(join(tmpdir(),'roost-interrupted-revoke-'));
 try{
  await writeFile(join(restoredDir,'relay-auth-v1.json'),JSON.stringify({...saved,oauth:beforeRevoke.oauth}));
  const recovered=createUnifiedRelay({publicOrigin:origin,production:true,storageDir:restoredDir,...(invitationMode?{inviteAdmission:{}}:{enrollmentHash:createHash('sha256').update(enrollment).digest('hex')})});recovered.listen(0,'127.0.0.1');await once(recovered,'listening');
  try{
   const recoveredState=JSON.parse(await readFile(join(restoredDir,'relay-auth-v1.json'),'utf8'));assert.equal(recoveredState.oauth.grants.length,0);assert.equal(recoveredState.oauth.refreshes.length,0);assert.equal(recoveredState.oauth.tokens.length,0);assert.ok(!recoveredState.oauth.clients.some(c=>c.roomLocator===A.issuer.slice(3)));assert.ok(recoveredState.oauth.clients.some(c=>c.roomLocator===B.issuer.slice(3)));
   const denied=await fetch('http://127.0.0.1:'+recovered.address().port+A.path,{headers:{authorization:'Bearer '+token.access_token}});assert.equal(denied.status,404);
  }finally{await close(recovered);}
 }finally{await rm(restoredDir,{recursive:true,force:true});}
});
