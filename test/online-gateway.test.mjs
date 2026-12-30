import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,rm,readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createOnlineGateway,onlineAvatar,resolveOnlineApi} from '../online-gateway.mjs';
import {serve} from '../server.mjs';
import {once} from 'node:events';
test('all six owner casts map to exact appearance IDs, not AI or room names',()=>{
 for(const skin of ['classic','modern','vintage'])for(const who of ['ink','peach']){
  assert.equal(onlineAvatar({skin,ownerCast:'theme-'+who,owner:'other'}),'roost_'+skin+'_'+who);
  assert.equal(onlineAvatar({skin:'classic',ownerCast:skin+'-'+who,agentCast:'theme-ink'}),'roost_'+skin+'_'+who);
 }
 assert.throws(()=>resolveOnlineApi('https://star.example','http://star.example/'));
 assert.throws(()=>resolveOnlineApi('https://star.example','https://unrelated.example/'));
 assert.equal(resolveOnlineApi('http://localhost:5173/','http://127.0.0.1:7350'),'http://127.0.0.1:7350');
 assert.equal(resolveOnlineApi('https://tyxt.site/'),'https://api-online.tyxt.site');
 assert.throws(()=>resolveOnlineApi('https://other.example/','https://api-online.tyxt.site/'));
 assert.throws(()=>resolveOnlineApi('https://tyxt.site/','https://unrelated.example/'));
});
test('installation persists across process recreation, only short ticket enters URL, explicit revoke rotates credentials',async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-key-qa-'));let requests=[],n=0;
 const fetcher=async(url,opt)=>{const body=JSON.parse(opt.body);requests.push({url,body});if(url.includes('/authenticate/device'))return Response.json({token:'synthetic-local-auth'});const payload=JSON.parse(body);if(url.endsWith('.issue'))return Response.json({payload:JSON.stringify({ok:true,ticket:(++n).toString(16).padStart(64,'0')})});return Response.json({payload:JSON.stringify({ok:true})})};
 try{
  let g=createOnlineGateway({data,fetcher});const site='http://localhost:5173/',code='a'.repeat(64);
  assert.equal(g.state(site),'unlinked');assert.equal(requests.length,0);
  await g.enroll(site,code);assert.equal(g.state(site),'linked');const file=(await readdir(data)).find(x=>x.startsWith('online-key-'));assert(file);
  const before=JSON.parse(await readFile(join(data,file),'utf8'));assert.notEqual(before.credential,code);
  g=createOnlineGateway({data,fetcher});const first=await g.enter(site,{skin:'modern',ownerCast:'theme-ink'}),second=await g.enter(site,{skin:'modern',ownerCast:'theme-ink'});
  assert.notEqual(first,second);assert.equal(new URL(first).search,'');assert.equal(new URL(first).hash.length,71);assert(!first.includes(before.credential));assert(!first.includes(before.device));assert.equal(JSON.parse(requests.at(-1).body).avatar,'roost_modern_ink');
  await g.revoke(site);assert.equal(g.state(site),'pending');const after=JSON.parse(await readFile(join(data,file),'utf8'));assert.notEqual(after.credential,before.credential);assert.notEqual(after.device,before.device);
 }finally{await rm(data,{recursive:true,force:true})}
});
test('setting page is owner-only, denies cross-site or bridge-only mutations and never embeds a secret',async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-setup-qa-'));const s=serve({port:0,data,mcp:null});await once(s,'listening');const origin='http://127.0.0.1:'+s.address().port;
 try{
 const cookie=(await fetch(origin)).headers.get('set-cookie').split(';')[0];assert.equal((await fetch(origin+'/online/setup')).status,403);
 const page=await fetch(origin+'/online/setup',{headers:{cookie}});assert.equal(page.status,200);assert.equal(page.headers.get('referrer-policy'),'same-origin');assert((await page.text()).includes('确认关联并进入星庭'));
 const req=await fetch(origin+'/online/setup',{method:'POST',headers:{cookie,origin:'https://evil.example','content-type':'application/x-www-form-urlencoded'},body:'action=enroll&code='+'b'.repeat(64)});assert.equal(req.status,403);
 const key=(await readFile(join(data,'bridge.key'),'utf8')).trim();assert.equal((await fetch(origin+'/online/setup',{headers:{authorization:'Bearer '+key}})).status,403);
 assert.equal((await readdir(data)).filter(x=>x.startsWith('online-key-')).length,0);
 }finally{s.closeAllConnections();await new Promise(r=>s.close(r));await rm(data,{recursive:true,force:true})}
});
test('fresh installation: first door automatically creates guest, retries a lost response and keeps same credential on second opening',async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-auto-key-qa-'));let requests=[],n=0,fail=true;
 const fetcher=async(url,opt)=>{const body=JSON.parse(opt.body);requests.push({url,body});
 if(url.includes('/authenticate/device'))return Response.json({token:'synthetic-local-auth'});
 if(url.endsWith('.guest_enroll')&&fail){fail=false;return new Response('lost response',{status:503});}
 if(url.endsWith('.issue'))return Response.json({payload:JSON.stringify({ok:true,ticket:(++n).toString(16).padStart(64,'0')})});
 return Response.json({payload:JSON.stringify({ok:true})});};
 try{
 const site='http://localhost:5173/',room={skin:'classic',ownerCast:'theme-peach'};let g=createOnlineGateway({data,fetcher});
 assert.equal(g.state(site),'unlinked');await assert.rejects(g.enter(site,room));assert.equal(g.state(site),'pending');
 const first=JSON.parse(requests.find(r=>r.url.endsWith('.guest_enroll')).body);
 g=createOnlineGateway({data,fetcher});const a=await g.enter(site,room),b=await g.enter(site,room);
 assert(a.startsWith(site+'#roost='));assert.notEqual(a,b);assert.equal(g.state(site),'linked');
 const guestRequests=requests.filter(r=>r.url.endsWith('.guest_enroll'));assert.equal(guestRequests.length,2);assert.deepEqual(JSON.parse(guestRequests[1].body),first);
 assert(!a.includes(first.credential));assert(!a.includes(first.device));assert.equal(requests.filter(r=>r.url.endsWith('.issue')).length,2);
 assert.equal(await g.state(site),'linked');
 }finally{await rm(data,{recursive:true,force:true})}
});
