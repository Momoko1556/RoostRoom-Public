import {randomBytes,createHash} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {resolveCast} from './public/character-profiles.js';
import {DEFAULT_ONLINE_URL,PRODUCTION_ONLINE_API} from './online-entry.mjs';
// Same public Nakama client key already distributed in the official web bundle; never an admin credential.
const publicProductionClientKey='bb5fd5ca86c11d796ce51d1ad114a99a29967abf94eca721f8b9133e2246bb06';
const loopback=new Set(['127.0.0.1','localhost','[::1]']);
const hex=/^[a-f0-9]{64}$/;
const secret=()=>randomBytes(32).toString('hex');
export function onlineAvatar(room){
 const {skin,who}=resolveCast(room.ownerCast,room.skin,'player');
 return 'roost_'+skin+'_'+who;
}
export function resolveOnlineApi(destination,configured){
 const site=new URL(destination);const official=site.origin===new URL(DEFAULT_ONLINE_URL).origin;const api=new URL(configured||(official?PRODUCTION_ONLINE_API:loopback.has(site.hostname)?'http://127.0.0.1:7350/':site.origin+'/'));
 if(api.username||api.password||api.search||api.hash||api.pathname!=='/'||!['https:','http:'].includes(api.protocol))throw Error('invalid API');
 if(api.protocol==='http:'&&!loopback.has(api.hostname))throw Error('HTTPS required');
 if(!(official&&api.origin===PRODUCTION_ONLINE_API)&&!(loopback.has(site.hostname)&&loopback.has(api.hostname))&&site.hostname!==api.hostname)throw Error('API and Online host must match');
 return api.origin;
}
export function onlineClientOptions(destination,apiUrl,serverKey){
 const origin=resolveOnlineApi(destination,apiUrl),u=new URL(origin);
 return {host:u.hostname,port:u.port||(u.protocol==='https:'?'443':'80'),ssl:u.protocol==='https:',serverKey:serverKey??(origin===PRODUCTION_ONLINE_API?publicProductionClientKey:'defaultkey')};
}
export function createOnlineGateway({data,apiUrl,serverKey,fetcher=fetch}){
 let serial=Promise.resolve();
 function lock(fn){const next=serial.then(fn);serial=next.catch(()=>{});return next}
 function context(destination){
  const origin=resolveOnlineApi(destination,apiUrl);
  const file=join(data,'online-key-'+createHash('sha256').update(origin).digest('hex').slice(0,16)+'.json');
  return {origin,file};
 }
 function read(ctx){
  let raw;try{raw=readFileSync(ctx.file,'utf8')}catch(e){if(e.code==='ENOENT')return null;throw e}
  const value=JSON.parse(raw);
  if(value.origin!==ctx.origin||!hex.test(value.credential)||!hex.test(value.device)||typeof value.enrolled!=='boolean')throw Error('invalid installation record');
  return value;
 }
 function save(ctx,value){
  const tmp=ctx.file+'.'+secret().slice(0,12)+'.tmp';
  writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'});renameSync(tmp,ctx.file);
 }
 async function post(ctx,path,auth,body){
  const response=await fetcher(ctx.origin+path,{method:'POST',headers:{authorization:auth,'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(6500)});
  if(!response.ok)throw Error('Online rejected request');
  return response.json();
 }
 async function login(ctx,key){
  const result=await post(ctx,'/v2/account/authenticate/device?create=true','Basic '+Buffer.from((serverKey??(ctx.origin===PRODUCTION_ONLINE_API?publicProductionClientKey:'defaultkey'))+':').toString('base64'),{id:'rr-install-'+key.device});
  if(typeof result.token!=='string')throw Error('Online authentication unavailable');
  return result.token;
 }
 async function rpc(ctx,token,name,payload){
  const body=await post(ctx,'/v2/rpc/tyxt.roost.'+name,'Bearer '+token,JSON.stringify(payload));
  const result=typeof body.payload==='string'?JSON.parse(body.payload):body.payload;
  if(!result?.ok)throw Error('Online request failed');
  return result;
 }
 return {
  state(destination){const ctx=context(destination),key=read(ctx);return key?.enrolled?'linked':key?'pending':'unlinked'},
  enroll(destination,code){return lock(async()=>{
   if(!hex.test(code))throw Error('invalid enrollment code');
   const ctx=context(destination);let key=read(ctx);
   if(key?.enrolled)throw Error('installation already enrolled');
   if(!key){key={origin:ctx.origin,credential:secret(),device:secret(),enrolled:false};save(ctx,key);}
   const token=await login(ctx,key);
   await rpc(ctx,token,'enroll',{credential:key.credential,code});
   key.enrolled=true;save(ctx,key);
  })},
  enter(destination,room){return lock(async()=>{
   const ctx=context(destination);let key=read(ctx);
   if(!key){key={origin:ctx.origin,credential:secret(),device:secret(),enrolled:false};save(ctx,key);}
   const token=await login(ctx,key);
   if(!key.enrolled){
    await rpc(ctx,token,'guest_enroll',{credential:key.credential,device:key.device});
    key.enrolled=true;save(ctx,key);
   }
   const result=await rpc(ctx,token,'issue',{credential:key.credential,avatar:onlineAvatar(room)});
   if(!hex.test(result.ticket))throw Error('invalid ticket');
   const url=new URL(destination);url.hash='roost='+result.ticket;return url.href;
  })},
  revoke(destination){return lock(async()=>{
   const ctx=context(destination),key=read(ctx);
   if(!key?.enrolled)throw Error('not enrolled');
   const token=await login(ctx,key);
   await rpc(ctx,token,'revoke',{credential:key.credential});
   // A subsequent enrollment has a different installation credential and device.
   save(ctx,{origin:ctx.origin,credential:secret(),device:secret(),enrolled:false});
  })}
 };
}
export function onlineSetupHtml(state,message=''){
 const linked=state==='linked';
 // All messages are fixed server-owned strings, never user input, tokens, or room data.
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>栖间 · 星庭通行证</title><style>body{font-family:system-ui,sans-serif;background:#f3f1e7;color:#2e4034;padding:3rem 1rem}main{max-width:34rem;margin:auto;padding:2rem;border-radius:18px;background:white;box-shadow:0 12px 45px #273b2418}input,button{box-sizing:border-box;display:block;width:100%;padding:.8rem;border:1px solid #a3b5a4;border-radius:9px;margin:.7rem 0}button{background:#3d6148;color:white;cursor:pointer}p{line-height:1.7}a{color:#3d6148}</style><main><h1>栖间 · 星庭通行证</h1><p role="status">'+message+'</p>'+(linked?'<p>已关联星庭账号。以后开门直接进入。若是临时访客，请先在星庭绑定邮箱保存当前账号，再解除关联或切换已有账号；解除关联不转移或合并资产。</p><p><a href="/online/enter">进入桃源星庭 Online</a> · <a href="/online/normal">普通登录页</a></p><form method="post"><label><input name="confirm" value="1" type="checkbox" required style="display:inline;width:auto;margin-right:.5rem">我已绑定邮箱保存账号，或明确愿意放弃此临时入口</label><button name="action" value="revoke">解除关联（保留星庭账号与资产）</button></form>':'<p>第一次来星庭？无需提前注册或申请通行证，直接开门即可自动获得访客身份。入场后可选择绑定邮箱，保留同一账号和资产。已有星庭账号的用户，也可以在星庭登录并生成一次性关联通行证，在这里关联原账号。</p><form method="post"><label for="code">一次性关联通行证</label><input id="code" name="code" type="password" required pattern="[a-f0-9]{64}" maxlength="64" autocomplete="off"><button name="action" value="enroll">确认关联并进入星庭</button></form><p><a href="/online/enter?newGuest=1">直接以新访客进入星庭</a> · <a href="/online/normal">已有账号，先打开普通登录页</a></p>')+'<p><a href="/online/agent">Agent 星庭通行证 · 让 Agent 自己出门</a></p><p><a href="/">返回栖间</a></p></main></html>';
}
