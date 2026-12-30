import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {serve} from '../server.mjs';
import {props} from '../public/layout.js';
import {resolveOnlineEntry} from '../online-entry.mjs';

test('door keeps walking and exposes a separate Online entry',()=>{
 assert.deepEqual(props.door[5].map(v=>v[0]),['online-enter','online-setup','approach']);
});
test('Online destination validates scheme and never forwards room host cookies to another local port',()=>{
 assert.equal(resolveOnlineEntry(undefined,'127.0.0.1:4196'),'https://tyxt.site/');
 assert.equal(resolveOnlineEntry('http://127.0.0.1:5173/','localhost:4196'),'http://127.0.0.1:5173/');
 assert.equal(resolveOnlineEntry('https://star.example/game','127.0.0.1:4196'),'https://star.example/game');
 for(const value of ['javascript:alert(1)','data:text/html,x','http://example.com','https://user:password@star.example','https://star.example/?token=x','https://star.example/#x','http://127.0.0.1:4196','http://localhost:4196','invalid'])assert.equal(resolveOnlineEntry(value,'127.0.0.1:4196'),null,value);
});
test('only the local owner UI can navigate; query params cannot change destination or prove identity',async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-online-entry-'));const s=serve({port:0,data,mcp:null,onlineUrl:'https://star.example/game'});await once(s,'listening');
 const root='http://127.0.0.1:'+s.address().port;const req=(suffix,headers={})=>fetch(root+suffix,{headers,redirect:'manual'});
 try{
  const cookie=(await req('/')).headers.get('set-cookie').split(';')[0];
  const key=(await readFile(join(data,'bridge.key'),'utf8')).trim();
  assert.equal((await req('/online/enter')).status,403);
  assert.equal((await req('/online/enter',{authorization:'Bearer '+key})).status,403);
    assert.equal((await req('/online/enter',{cookie,'sec-fetch-site':'cross-site'})).status,403);
  assert.equal((await req('/online/enter',{cookie,'sec-purpose':'prefetch'})).status,204);
  const before=await(await req('/api/state',{cookie})).json();
  const response=await req('/online/normal?url=https://evil.example&role=admin&avatar=roost',{cookie});
  assert.equal(response.status,303);assert.equal(response.headers.get('location'),'https://star.example/game');assert.equal(response.headers.get('referrer-policy'),'no-referrer');assert.equal(response.headers.get('cache-control'),'no-store');
  const after=await(await req('/api/state',{cookie})).json();assert.deepEqual(after.binding,before.binding);assert.deepEqual(after.room,before.room);
 }finally{s.closeAllConnections();await new Promise(r=>s.close(r));await rm(data,{recursive:true,force:true});}
});
test('invalid operator destination fails closed',async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-online-invalid-'));const s=serve({port:0,data,mcp:null,onlineUrl:'javascript:alert(1)'});await once(s,'listening');const root='http://127.0.0.1:'+s.address().port;
 try{const cookie=(await fetch(root)).headers.get('set-cookie').split(';')[0];const response=await fetch(root+'/online/enter',{headers:{cookie},redirect:'manual'});assert.equal(response.status,503);assert(!response.headers.has('location'));}finally{s.closeAllConnections();await new Promise(r=>s.close(r));await rm(data,{recursive:true,force:true});}
});

test('legacy linked installation guides owner to rebind on official site without making a new guest',async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-online-migration-'));
 const legacyOrigin='http://127.0.0.1:7350';
 const keyName='online-key-'+createHash('sha256').update(legacyOrigin).digest('hex').slice(0,16)+'.json';
 const old=JSON.stringify({origin:legacyOrigin,credential:'1'.repeat(64),device:'2'.repeat(64),enrolled:true});
 await writeFile(join(data,keyName),old);
 const s=serve({port:0,data,mcp:null,onlineUrl:'https://tyxt.site/'});await once(s,'listening');
 const root='http://127.0.0.1:'+s.address().port;
 try{
  const cookie=(await fetch(root)).headers.get('set-cookie').split(';')[0];
  const req=p=>fetch(root+p,{headers:{cookie},redirect:'manual'});
  const enter=await req('/online/enter');assert.equal(enter.status,303);assert.equal(enter.headers.get('location'),'/online/setup');
  const setup=await req('/online/setup');assert.equal(setup.status,200);assert((await setup.text()).includes('香港正式站'));
  const normal=await req('/online/normal');assert.equal(normal.status,303);assert.equal(normal.headers.get('location'),'https://tyxt.site/');
  assert.equal(await readFile(join(data,keyName),'utf8'),old);
 }finally{s.closeAllConnections();await new Promise(r=>s.close(r));await rm(data,{recursive:true,force:true});}
});