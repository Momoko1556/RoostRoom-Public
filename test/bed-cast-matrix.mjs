import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {artPath} from '../art-paths.mjs';
const skins=['classic','modern','vintage'];
const root=path.resolve('.');
const page=`<!doctype html><meta charset="utf-8"><style>body{background:#d7cfc6;font:14px sans-serif;margin:0;display:grid;grid-template-columns:repeat(6,240px);gap:3px} canvas,img{width:230px;height:205px;display:block}</style><script type="module">
import{loadBedCast}from '/bed-cast.js';
const casts=['classic','modern','vintage'].flatMap(skin=>['peach','ink'].map(who=>({skin,who})));
const roomChoice=new URL(location.href).searchParams.get('room');
const rooms=roomChoice?[roomChoice]:['classic','modern','vintage'];
const all=[null,...casts];
const canvas=()=>Object.assign(document.createElement('canvas'),{width:461,height:410});
const pixels=im=>{const ctx=canvas().getContext('2d');ctx.drawImage(im,0,0);return ctx.getImageData(0,0,461,410).data};
const state=(a,b)=>a?(b?'both':'peach'):b?'ink':'empty';
const pfx=s=>s==='classic'?'/paint/':'/paint/skins/'+s+'/';
const base=new Map();
for(let room of rooms)for(let name of ['empty','ink','peach','both']){
 let i=new Image();i.src=pfx(room)+'bed-'+name+'.png';await i.decode();base.set(room+name,pixels(i));
}
let checked=0,problems=[];
await Promise.all(rooms.flatMap(room=>all.flatMap(a=>all.map(async b=>{
 const label=(c)=>c?c.skin+'/'+c.who:'empty';
 const d=document.body.appendChild(document.createElement('div'));d.textContent=room+' '+label(a)+' · '+label(b);
 const im=await loadBedCast(room,a,b);
 d.appendChild(im.cloneNode?im instanceof HTMLCanvasElement?(()=>{let q=canvas();q.getContext('2d').drawImage(im,0,0);return q})():im.cloneNode():im);
 let out=pixels(im),before=base.get(room+state(a,b)),alphaDiff=0,rgbDiff=0;
 for(let k=0;k<out.length;k+=4){if(out[k+3]!==before[k+3])alphaDiff++;if(out[k]!==before[k]||out[k+1]!==before[k+1]||out[k+2]!==before[k+2])rgbDiff++;}
 let native=(!a||(a.skin===room&&a.who==='peach'))&&(!b||(b.skin===room&&b.who==='ink'));
 if(alphaDiff||native!==(rgbDiff===0))problems.push({room,a,b,alphaDiff,rgbDiff});
 checked++;
}))));
const report=document.createElement('pre');report.textContent=JSON.stringify({checked,problems});report.style.gridColumn='1 / -1';report.style.maxHeight='120px';report.style.overflow='auto';document.body.prepend(report);
document.title='READY';
</script>`;
const room=process.argv[2]||'classic';
if(!skins.includes(room))throw Error('Invalid room palette');
const out=process.argv[3]?path.resolve(process.argv[3]):fs.mkdtempSync(path.join(os.tmpdir(),'roostroom-bed-matrix-'));
fs.mkdirSync(out,{recursive:true});
const modules=new Set(['/bed-cast.js','/skins.js','/skin-files.js','/cast-assets.js','/cast-motion.js']);
const svc=http.createServer((req,res)=>{
 try{
 let u=new URL(req.url,'http://127.0.0.1').pathname;
 if(u==='/'){res.setHeader('Content-Type','text/html');res.end(page);return}
 let f;
 if(modules.has(u))f='public'+u;
 else{
  const match=/^\/paint\/(?:skins\/(modern|vintage)\/)?(bed-(?:empty|peach|ink|both)\.png)$/.exec(u);
  if(!match){res.statusCode=404;res.end('Unknown test asset');return;}
  f='public/paint/'+artPath(match[1]||'classic',match[2]);
 }
 let file=path.join(root,f);res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':'image/png');res.end(fs.readFileSync(file));
 }catch(e){res.statusCode=404;res.end(String(e))}
});
await new Promise(r=>svc.listen(0,'127.0.0.1',r));
const profile=path.join(out,'chrome-'+room+'-'+Date.now());fs.mkdirSync(profile);
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--disable-background-networking','--disable-default-apps','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
let ws;
async function wait(f){for(let i=0;i<500;i++){try{let v=await f();if(v)return v}catch{}await new Promise(r=>setTimeout(r,100))}throw Error('matrix timed out')}
try{
 const port=await wait(()=>fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0]);
 const t=await wait(async()=>(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page'));
 ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 let id=0;const pending=new Map(),errors=[];
 ws.addEventListener('message',e=>{let msg=JSON.parse(e.data);if(msg.id&&pending.has(msg.id)){let q=pending.get(msg.id);pending.delete(msg.id);msg.error?q.reject(Error(msg.error.message)):q.resolve(msg.result)}if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.text)});
 const call=(method,params={})=>new Promise((resolve,reject)=>{let i=++id;pending.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async expression=>(await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true})).result.value;
 await call('Runtime.enable');await call('Page.enable');await call('Emulation.setDeviceMetricsOverride',{width:1465,height:2330,deviceScaleFactor:1,mobile:false});
 await call('Page.navigate',{url:'http://127.0.0.1:'+svc.address().port+'/?room='+room});
 await wait(()=>ev("document.title==='READY'"));
 const report=JSON.parse(await ev("document.querySelector('pre').textContent"));
 console.log(JSON.stringify({room,...report,errors}));
 fs.writeFileSync(path.join(out,'bed-cast-'+room+'-matrix.json'),JSON.stringify({room,...report,errors},null,2));
 const pic=await call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'bed-cast-'+room+'-matrix.png'),Buffer.from(pic.data,'base64'));
 if(report.checked!==49||report.problems.length||errors.length)throw Error('matrix audit failed');
 await Promise.race([call('Browser.close').catch(()=>{}),new Promise(r=>setTimeout(r,1000))]);
}finally{try{ws?.close()}catch{};try{chrome.kill()}catch{};svc.close()}
