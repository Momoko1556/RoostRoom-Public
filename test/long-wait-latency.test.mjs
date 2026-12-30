import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createUnifiedRelay} from '../relay-hub.mjs';
import {createOutboundRoom} from '../relay-broker.mjs';
const origin='https://relay.example.com',callback='https://client.example.com/callback';
const rand=()=>randomBytes(32).toString('base64url'),hash=v=>createHash('sha256').update(v).digest('hex'),pkce=v=>createHash('sha256').update(v).digest('base64url');
test('8 rooms: concurrent status must not be blocked by long waits',{timeout:60000},async t=>{
 const storageDir=await mkdtemp(join(tmpdir(),'roost-invite-load-')),relay=createUnifiedRelay({publicOrigin:origin,production:true,storageDir,inviteAdmission:{maxInstallations:8}});
 relay.listen(0,'127.0.0.1');await once(relay,'listening');const base='http://127.0.0.1:'+relay.address().port,roomList=[],authorized=[];
 t.after(async()=>{for(const r of roomList)await r.stop();relay.closeAllConnections();await new Promise(r=>relay.close(r));await rm(storageDir,{recursive:true,force:true});});
 const req=(path,options={})=>fetch(base+path,{redirect:'manual',...options});
 const post=(path,payload,headers={})=>req(path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(payload)});
 for(let index=0;index<8;index++){
  const invite=relay.inviteAdministration.issue(),secret=rand();
  assert.equal((await post('/relay/enroll',{code:invite.code,installHash:hash(secret)})).status,200);
  const room=createOutboundRoom({origin:base,allowLoopbackTest:true,approvalMode:true,enrollmentToken:secret,dispatch:async msg=>{
    if(msg.params?.name==='wait_event')await delay(8000);
    return {status:200,body:{jsonrpc:'2.0',id:msg.id,result:{content:[{type:'text',text:String(index)}]}}};
  }});
  roomList.push(room);await room.start();const path=new URL(room.state().mcpUrl).pathname,issuer=path.slice(0,-4),verifier=rand();
  const c=await post(issuer+'/oauth/register',{client_name:'Synthetic test',redirect_uris:[callback],token_endpoint_auth_method:'none'});
  assert.equal(c.status,201);const client=(await c.json()).client_id;
  let query=new URLSearchParams({client_id:client,redirect_uri:callback,response_type:'code',scope:'roostroom',resource:origin+path,state:'test',code_challenge:pkce(verifier),code_challenge_method:'S256'});
  let a=await req(issuer+'/oauth/authorize?'+query);if(a.status===409){await delay(50);a=await req(issuer+'/oauth/authorize?'+query);}
  assert.equal(a.status,303);const wait=new URL(a.headers.get('location')),id=wait.searchParams.get('request_id');await room.approve(id,'allow');
  const complete=await req(wait.pathname+wait.search);assert.equal(complete.status,303);const code=new URL(complete.headers.get('location')).searchParams.get('code');
  const tokenResponse=await req(issuer+'/oauth/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:client,grant_type:'authorization_code',code,redirect_uri:callback,code_verifier:verifier,resource:origin+path})});
  assert.equal(tokenResponse.status,200);
  authorized.push({path,access:(await tokenResponse.json()).access_token,index});
 }
 assert.throws(()=>relay.inviteAdministration.issue(),/capacity/);
 const invoke=(r,name='status',access=r.access,id=1)=>post(r.path,{jsonrpc:'2.0',id,method:'tools/call',params:{name,arguments:{}}},{authorization:'Bearer '+access});
 const waits=authorized.map(r=>invoke(r,'wait_event'));
 await delay(150);
 const beforeQuick=performance.now();
 const quick=await Promise.all(authorized.map(r=>invoke(r,'status',r.access,2)));
 console.log('STATUS_LATENCY_MS',Math.round(performance.now()-beforeQuick),'RSS_BYTES',process.memoryUsage().rss);assert.ok(performance.now()-beforeQuick<1500,'status blocked behind wait');
 for(let i=0;i<quick.length;i++){assert.equal(quick[i].status,200,'status on room '+i);assert.equal((await quick[i].json()).result.content[0].text,String(i));}
 const results=await Promise.all(waits);
 for(let i=0;i<results.length;i++){assert.equal(results[i].status,200,'wait on room '+i);assert.equal((await results[i].json()).result.content[0].text,String(i));}
 assert.equal((await invoke(authorized[1],'status',authorized[0].access)).status,401);
 const a=authorized[0],first=invoke(a,'wait_event'),second=invoke(a,'wait_event',a.access,2);await delay(150);
 assert.equal((await invoke(a,'status',a.access,3)).status,429);
 assert.equal((await invoke(authorized[7],'status')).status,200);
 await Promise.all([first,second]);
});

