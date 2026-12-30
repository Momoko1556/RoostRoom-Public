import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {serve} from '../server.mjs';
import {musicPreferences,installMusic,prefKey} from '../public/music.js';

test('local music preference defaults quiet, rejects malformed or external values',()=>{
 assert.deepEqual(musicPreferences(null),{wanted:true,volume:.18});
 assert.deepEqual(musicPreferences('bad'),{wanted:true,volume:.18});
 assert.deepEqual(musicPreferences('{"wanted":"yes","volume":-10,"src":"https://invalid"}'),{wanted:true,volume:0});
 assert.deepEqual(musicPreferences('{"wanted":true,"volume":3}'),{wanted:true,volume:1});
});
function fake(raw=null,mode='normal'){ let attempts=0;const handlers={};const activationRoot={addEventListener(k,f){handlers[k]=f;}};
 const storage={data:raw,getItem(){return this.data;},setItem(k,v){assert.equal(k,prefKey);this.data=v;}};
 class Element extends EventTarget{attrs={};setAttribute(k,v){this.attrs[k]=v;}}
 const audio=new Element();Object.assign(audio,{paused:true,error:null,load(){this.error=null;},pause(){this.paused=true;this.dispatchEvent(new Event('pause'));},
  async play(){attempts++;if(mode==='blocked'||mode==='block-first'&&attempts===1)throw new DOMException('gesture required','NotAllowedError');
   if(mode==='missing'){this.error={code:4};this.dispatchEvent(new Event('error'));this.dispatchEvent(new Event('pause'));throw Error('missing');}
   this.paused=false;this.dispatchEvent(new Event('playing'));}});
 const button=new Element(),volume=new Element(),status=new Element();const ctl=installMusic({audio,button,volume,status,storage,activationRoot});
 return {audio,button,volume,status,storage,ctl,handlers,get attempts(){return attempts;}};
}
test('play, pause, volume and successful playback are independent of room state',async()=>{
 const f=fake(JSON.stringify({wanted:false}));assert.equal(f.audio.volume,.18);assert.equal(f.audio.loop,true);
 assert.equal(f.status.textContent,'未播放');
 f.button.dispatchEvent(new Event('click'));await Promise.resolve();
 assert.equal(f.status.textContent,'正在播放');assert.equal(f.button.attrs['aria-pressed'],'true');
 f.volume.value='33';f.volume.dispatchEvent(new Event('input'));assert.equal(f.audio.volume,.33);
 f.button.dispatchEvent(new Event('click'));assert.equal(f.status.textContent,'已暂停');
 assert.deepEqual(JSON.parse(f.storage.data),{wanted:false,volume:.33});
});
test('a blocked autoplay and an inaccessible file do not claim to be playing',async()=>{
 const blocked=fake('{"wanted":true,"volume":0.2}','blocked');await Promise.resolve();await Promise.resolve();
 assert.equal(blocked.status.textContent,'点击启用音乐');assert.equal(blocked.button.attrs['aria-pressed'],'false');
 const missing=fake(null,'missing');await Promise.resolve();
 assert.equal(missing.status.textContent,'音乐文件不可用');assert.equal(missing.button.attrs['aria-pressed'],'false');missing.audio.error=null;missing.audio.dispatchEvent(new Event('pause'));assert.equal(missing.status.textContent,'音乐文件不可用');
});
test('default-on retries only on trusted non-toggle activation, honors pause and never retries missing',async()=>{
 const f=fake(null,'block-first');await Promise.resolve();await Promise.resolve();
 assert.equal(f.ctl.preferences.wanted,true);assert.equal(f.status.textContent,'点击启用音乐');
 f.handlers.click({isTrusted:false,target:{},type:'click'});assert.equal(f.attempts,1);
 f.handlers.click({isTrusted:true,target:f.button,type:'click'});assert.equal(f.attempts,1);
 f.handlers.keydown({isTrusted:true,target:{},type:'keydown',key:'Escape'});assert.equal(f.attempts,1);
 f.handlers.click({isTrusted:true,target:{},type:'click'});await Promise.resolve();
 assert.equal(f.attempts,2);assert.equal(f.status.textContent,'正在播放');
 f.button.dispatchEvent(new Event('click'));f.handlers.keydown({isTrusted:true,target:{},type:'keydown',key:'Enter'});
 assert.equal(f.attempts,2);assert.equal(f.ctl.preferences.wanted,false);
 const saved=fake('{"wanted":false,"volume":0}');saved.handlers.click({isTrusted:true,target:{},type:'click'});assert.equal(saved.attempts,0);assert.equal(saved.audio.volume,0);
 const missing=fake(null,'missing');await Promise.resolve();missing.handlers.click({isTrusted:true,target:{},type:'click'});assert.equal(missing.attempts,1);
});
test('fixed audio endpoint respects local file presence, ranges and same origin',async()=>{
 const state=mkdtempSync(join(tmpdir(),'rr-music-test-')); const server=serve({port:0,data:state});await once(server,'listening');
 try{
  const base='http://127.0.0.1:'+server.address().port,uri=base+'/audio/Porcelain_Hours.mp3';
  const file=new URL('../public/audio/Porcelain_Hours.mp3',import.meta.url);
  const blocked=await fetch(uri,{headers:{Origin:'https://invalid.example'}});assert.equal(blocked.status,403);
  const h=await fetch(uri,{method:'HEAD'});
  if(!existsSync(file)){assert.equal(h.status,404);assert.equal((await fetch(uri)).status,404);return;}
  const bytes=readFileSync(file);assert.equal(h.status,200);
  assert.equal(h.headers.get('content-type'),'audio/mpeg');
  assert.equal(h.headers.get('accept-ranges'),'bytes');
  assert.equal(Number(h.headers.get('content-length')),bytes.length);
  for(const [range,start,end] of [['bytes=2-22',2,22],['bytes=-19',bytes.length-19,bytes.length-1],['bytes=0-99999999',0,bytes.length-1]]){
   const r=await fetch(uri,{headers:{Range:range}});
   assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes '+start+'-'+end+'/'+bytes.length);
   assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes.subarray(start,end+1));
  }
  for(const range of ['bytes=999999999-','bytes=-0','bytes=20-10','bytes=0-1,3-4']){
   const r=await fetch(uri,{headers:{Range:range}});assert.equal(r.status,416);assert.equal(r.headers.get('content-range'),'bytes */'+bytes.length);
  }
  const full=await fetch(uri);assert.equal(full.status,200);assert.deepEqual(Buffer.from(await full.arrayBuffer()),bytes);
 }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});