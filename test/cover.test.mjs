import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {serve} from '../server.mjs';

test('startup cover has a real home navigation; room route retains existing authorization and assets',async()=>{
 const data=await mkdtemp(join(tmpdir(),'rr-cover-'));
 const server=serve({port:0,data});await once(server,'listening');
 const root='http://127.0.0.1:'+server.address().port;
 try{
  const landing=await fetch(root);const html=await landing.text();
  assert.equal(landing.status,200);assert.match(html,/<h1 id="cover-title"[^>]*>/);
  assert.match(html,/href="\/room"/);assert.match(html,/回家/);assert.doesNotMatch(html,/\/app\.js/);
  const asset=await fetch(root+'/paint/roost-cover.webp');
  assert.equal(asset.status,200);assert.equal(asset.headers.get('content-type'),'image/webp');
  const bytes=Buffer.from(await asset.arrayBuffer());assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<1_000_000);
  const css=await fetch(root+'/cover.css');assert.equal(css.status,200);assert.match(await css.text(),/prefers-reduced-motion/);
  const room=await fetch(root+'/room');assert.equal(room.status,200);
  const cookie=room.headers.get('set-cookie').split(';')[0];assert.match(await room.text(),/id="scene"/);
  assert.equal((await fetch(root+'/api/state')).status,401);
  assert.equal((await fetch(root+'/api/state',{headers:{cookie}})).status,200);
  const chat=await fetch(root+'/api/event',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({kind:'chat',id:'cover-qa',text:'QA'})});
  assert.equal(chat.status,200);
  const reentered=await fetch(root+'/room');const again=reentered.headers.get('set-cookie').split(';')[0];
  const state=await (await fetch(root+'/api/state',{headers:{cookie:again}})).json();
  assert.ok(state.messages.some(m=>m.id==='cover-qa' || m.text==='QA'));
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(data,{recursive:true,force:true});}
});
