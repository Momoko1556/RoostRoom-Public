// Optional, single-room OAuth-protected MCP gateway. Native room server stays loopback-only.
import {createServer} from 'node:http';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const SCOPE='roostroom';
const alphabet=/^[A-Za-z0-9_-]{43,128}$/;
const hex=/^[a-f0-9]{64}$/;
const knownTools=new Set(['status','inbox','wait_event','reply','act','invite_user','say','work_start','work_end','online']);
const knownMethods=new Set(['initialize','ping','tools/list','tools/call','notifications/initialized','notifications/cancelled']);
const hash=v=>createHash('sha256').update(v).digest('hex');
const challenge=v=>createHash('sha256').update(v).digest('base64url');
const random=()=>randomBytes(32).toString('base64url');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const escape=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const problem=(status,message)=>Object.assign(Error(message),{status});
function validPublicRedirect(value){try{if(typeof value!=='string'||value.length>1024)return false;const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!u.port&&/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(u.hostname)&&u.hostname.includes('.')&&!/^(?:\d+\.){3}\d+$/.test(u.hostname)&&!/(\.local|\.internal|\.localhost|\.invalid|\.test)$/i.test(u.hostname)&&u.href===value;}catch{return false;}}
function checkedURL(value,originOnly=false){
 const u=new URL(value);
 if(u.protocol!=='https:'||u.username||u.password||u.hash||(originOnly&&(u.pathname!=='/'||u.search)))throw Error('Require a valid HTTPS '+(originOnly?'origin':'redirect URI'));
 return originOnly?u.origin:u.href;
}
function single(params,name,required=false){
 const values=params.getAll(name);
 if(values.length>1||required&&values.length!==1)throw problem(400,'invalid_request');
 return values[0]??'';
}
async function body(req,max=65536){
 const len=Number(req.headers['content-length']||0);
 if(len>max)throw problem(413,'request_too_large');
 let n=0;const chunks=[];
 for await(const chunk of req){n+=chunk.length;if(n>max)throw problem(413,'request_too_large');chunks.push(chunk);}
 return Buffer.concat(chunks).toString('utf8');
}
function type(req,contentType){
 if(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!==contentType)throw problem(415,'unsupported_media_type');
}
function json(res,status,value){
 res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
 res.end(JSON.stringify(value));
}
function empty(res,status,headers={}){res.writeHead(status,headers);res.end();}
function html(res,status,message){
 // Same-origin HTML form POSTs must retain their Origin; no referrer is sent cross-origin.
 res.setHeader('Referrer-Policy','same-origin');
 res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'});
 res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>栖间 · 远程授权</title><body><main><h1>栖间 · 远程授权</h1>'+message+'</main></body></html>');
}
function validateConfig(config,broker){
 const publicOrigin=checkedURL(config.publicOrigin,true);
 const upstream=broker?null:new URL(config.upstream);
 if(!broker&&(upstream.protocol!=='http:'||upstream.hostname!=='127.0.0.1'||upstream.pathname!=='/mcp'||upstream.search||upstream.hash||upstream.username||upstream.password))throw Error('Upstream must be a fixed 127.0.0.1 MCP endpoint');
 if((!broker&&(!alphabet.test(config.upstreamToken)||!hex.test(config.ownerProofHash)))||typeof config.bindingLabel!=='string'||!config.bindingLabel.trim()||config.bindingLabel.length>128)throw Error('Missing private upstream token, owner proof hash or binding label');
 if(!Array.isArray(config.tools)||!config.tools.length||new Set(config.tools).size!==config.tools.length||config.tools.some(t=>!knownTools.has(t)))throw Error('Explicit tool allowlist required');
 const clients=new Map();
 for(const c of config.clients??[]){
  if(typeof c.id!=='string'||!/^[A-Za-z0-9._-]{6,100}$/.test(c.id)||clients.has(c.id)||typeof c.name!=='string'||!c.name.trim()||c.name.length>100||!Array.isArray(c.redirectUris)||!c.redirectUris.length||!['none','client_secret_post','client_secret_basic'].includes(c.authMethod))throw Error('Invalid OAuth client');
  if(c.authMethod==='none'?c.secretHash!=null:!hex.test(c.secretHash))throw Error('Invalid client secret configuration');
  clients.set(c.id,{...c,redirectUris:c.redirectUris.map(u=>checkedURL(u))});
 }
 const dynamicRedirectUris=(config.dynamicRedirectUris??[]).map(u=>checkedURL(u));
 if(config.discoveryOnly===true){if(clients.size||dynamicRedirectUris.length)throw Error('Discovery-only mode must have no clients or allowed callbacks');}
 else if(!broker&&!clients.size&&!dynamicRedirectUris.length)throw Error('Configure at least one exact allowed OAuth redirect URI');
 return {publicOrigin,upstream,clients,dynamicRedirectUris,tools:new Set(config.tools)};
}
export function createRemoteGateway(config,broker=null,storage=null){
 const {publicOrigin,upstream,clients,dynamicRedirectUris,tools}=validateConfig(config,broker);
 const resource=publicOrigin+'/mcp';
 const protectedMetadata=publicOrigin+'/.well-known/oauth-protected-resource/mcp';
 const pending=new Map(),codes=new Map(),grants=new Map(),tokens=new Map(),refreshes=new Map(),rates=new Map();
 const fixedCount=clients.size,discoveryOnly=config.discoveryOnly===true,scopedOnly=config.scopedOnly===true;
 const stored=storage?.read('oauth');
 if(stored){for(const c of stored.clients??[]){if(clients.has(c.id)||typeof c.id!=='string'||!Array.isArray(c.redirectUris)||c.redirectUris.some(u=>!validPublicRedirect(u)))throw Error('Invalid stored OAuth client');clients.set(c.id,c);}for(const [k,v] of stored.grants??[])grants.set(k,v);for(const [k,v] of stored.tokens??[])tokens.set(k,v);for(const [k,v] of stored.refreshes??[])refreshes.set(k,v);}
 const fixedIds=new Set((config.clients??[]).map(c=>c.id));
 function persist(){storage?.write('oauth',{clients:[...clients.values()].filter(c=>!fixedIds.has(c.id)),grants:[...grants],tokens:[...tokens],refreshes:[...refreshes]});}
 const authorizeTTL=15*60000,codeTTL=60000,accessTTL=15*60000,refreshTTL=(broker?30:1)*24*3600000;
 const inviteCapacity=broker?Number(config.inviteCapacity||0):0;
 if(!Number.isInteger(inviteCapacity)||inviteCapacity<0||inviteCapacity>24)throw Error('Invalid invite capacity');
 const roomInflight=new Map();
 let inflight=0,server,closed=false,roomRevoked=false;
 // The broker persists the revoked room first (fail closed), then synchronously
 // removes associated OAuth metadata before returning success. Startup reconciles
 // any interrupted two-write sequence before accepting requests.
 function purgeRoom(roomLocator,roomGrant){
  const ids=new Set();let changed=false;
  for(const [id,g] of grants)if(g.roomLocator===roomLocator||roomGrant&&g.room===roomGrant){ids.add(id);grants.delete(id);changed=true;}
  for(const map of [pending,codes])for(const [key,v] of map)if(v.roomLocator===roomLocator||roomGrant&&v.room===roomGrant)map.delete(key);
  for(const map of [tokens,refreshes])for(const [key,v] of map)if(ids.has(v.grant)||!grants.has(v.grant)){map.delete(key);changed=true;}
  for(const [id,c] of clients)if(!fixedIds.has(id)&&c.roomLocator===roomLocator){clients.delete(id);changed=true;}
  if(changed)persist();
 }
 const clearGrant=id=>{
  const grant=grants.get(id);grants.delete(id);if(broker&&grant?.room)broker.release(grant.room);
  for(const [k,v] of tokens)if(v.grant===id)tokens.delete(k);
  for(const [k,v] of refreshes)if(v.grant===id)refreshes.delete(k);persist();
 };
 function prune(){
  const now=Date.now();let changed=false;
  for(const map of [pending,codes,tokens])for(const [k,v] of map)if(v.expires<=now||(map===pending||map===codes)&&v.roomLocator&&broker&&!broker.hasRoom(v.roomLocator)){map.delete(k);if(map===tokens)changed=true;}
  for(const [k,v] of grants)if(v.expires<=now||(broker&&!broker.active(v.room)))clearGrant(k);
  for(const map of [tokens,refreshes])for(const [k,v] of map)if(!grants.has(v.grant)){map.delete(k);changed=true;}
  for(const [id,c] of clients)if(!fixedIds.has(id)&&!([...grants.values(),...pending.values(),...codes.values()].some(x=>x.client===id))&&((c.roomLocator&&broker&&!broker.hasRoom(c.roomLocator))||(c.registeredAt&&c.registeredAt<now-86400000))){clients.delete(id);changed=true;}if(changed)persist();
  for(const [key,v] of rates)if(v.until<=now)rates.delete(key);
 }
 function limit(key,count){
  const now=Date.now();let x=rates.get(key);
  if(!x||x.until<=now){x={n:0,until:now+60000};rates.set(key,x);}
  if(++x.n>count)throw problem(429,'rate_limited');
 }
 function clientFrom(req,form){
  const h=req.headers.authorization;
  let id=single(form,'client_id'),secret=single(form,'client_secret');
  if(h){
   if(id||secret||!h.startsWith('Basic '))throw problem(401,'invalid_client');
   const decoded=Buffer.from(h.slice(6),'base64').toString('utf8'),colon=decoded.indexOf(':');
   if(colon<0)throw problem(401,'invalid_client');
   try{id=decodeURIComponent(decoded.slice(0,colon).replace(/\+/g,' '));secret=decodeURIComponent(decoded.slice(colon+1).replace(/\+/g,' '));}catch{throw problem(401,'invalid_client');}
  }
  const c=clients.get(id);
  if(!c||c.authMethod==='none'&&(h||secret)||c.authMethod==='client_secret_basic'&&!h||c.authMethod==='client_secret_post'&&h||c.authMethod!=='none'&&!equal(hash(secret),c.secretHash))throw problem(401,'invalid_client');
  return c;
 }
 function reportCallback(value){
  // Diagnostic output only, never a grant. No query, fragment, tokens, names or request data.
  try{const u=new URL(value);if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&['oauth-redirect.googleusercontent.com','oauth-redirect-sandbox.googleusercontent.com','oauth-redirect-test.googleusercontent.com'].includes(u.hostname)&&/^\/(r|a)\/[A-Za-z0-9._~-]{1,160}$/.test(u.pathname))console.log('Observed Gemini callback (untrusted; confirm your own setup): '+u.origin+u.pathname);}catch{}
 }
 function authRequest(p,roomLocator=null,expectedResource=resource){
  const id=single(p,'client_id',true),c=clients.get(id);
  const redirect=single(p,'redirect_uri',true),state=single(p,'state'),scope=single(p,'scope'),aud=single(p,'resource');
  const pkce=single(p,'code_challenge',true);
  if(!c||(c.roomLocator??null)!==roomLocator||!c.redirectUris.includes(redirect)||single(p,'response_type',true)!=='code'||single(p,'code_challenge_method',true)!=='S256'||!alphabet.test(pkce)||pkce.length!==43||state.length>2048||scope&&scope!==SCOPE||aud&&aud!==expectedResource)throw problem(400,'invalid_authorization_request');
  return {client:id,redirect,state,pkce,roomLocator,expires:Date.now()+authorizeTTL};
 }
 function issue(id,g,refreshToken){
  // Stable refresh token for Gemini persistent linking, but bounded by absolute grant expiry.
  for(const [key,v] of tokens)if(v.grant===id)tokens.delete(key);
  const access=random();tokens.set(hash(access),{grant:id,expires:Math.min(Date.now()+accessTTL,g.expires)});
  persist();return {access_token:access,token_type:'Bearer',expires_in:Math.max(1,Math.floor((Math.min(Date.now()+accessTTL,g.expires)-Date.now())/1000)),refresh_token:refreshToken,scope:SCOPE};
 }
 function bearer(req,res,roomLocator=null,metadata=protectedMetadata){
  const raw=String(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9_-]{43,128})$/i)?.[1];
  const t=raw&&tokens.get(hash(raw)),g=t&&grants.get(t.grant);
  if(!t||!g||(g.roomLocator??null)!==roomLocator||t.expires<=Date.now()||g.expires<=Date.now()||(broker&&!broker.active(g.room))){
   res.setHeader('WWW-Authenticate','Bearer resource_metadata="'+metadata+'", scope="'+SCOPE+'"');
   json(res,401,{error:'invalid_token'});return null;
  }
  return g;
 }
 async function mcp(req,res,roomLocator=null,metadata=protectedMetadata){
  const authorizedGrant=bearer(req,res,roomLocator,metadata);if(!authorizedGrant)return;
  if(discoveryOnly)throw problem(403,'discovery_only');
  if(req.method!=='POST')return empty(res,405,{Allow:'POST'});
  if(req.headers.origin&&req.headers.origin!==publicOrigin)throw problem(403,'invalid_origin');
  type(req,'application/json');
  let msg;try{msg=JSON.parse(await body(req));}catch(e){if(e.status)throw e;return json(res,400,{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});}
  const id=msg?.id??null;
  if(!msg||Array.isArray(msg)||msg.jsonrpc!=='2.0'||typeof msg.method!=='string'||Object.hasOwn(msg,'id')&&(typeof msg.id!=='string'&&typeof msg.id!=='number')||msg.params!=null&&(typeof msg.params!=='object'||Array.isArray(msg.params)))return json(res,400,{jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}});
  if(!knownMethods.has(msg.method))return Object.hasOwn(msg,'id')?json(res,200,{jsonrpc:'2.0',id,error:{code:-32601,message:'Method unavailable on remote gateway'}}):empty(res,202);
  if(Object.hasOwn(msg,'id')&&msg.method.startsWith('notifications/'))return json(res,400,{jsonrpc:'2.0',id,error:{code:-32600,message:'Notification must not include an id'}});
  if(!Object.hasOwn(msg,'id')&&!msg.method.startsWith('notifications/'))return empty(res,400);
  if(msg.method==='tools/call'&&!tools.has(msg.params?.name))return json(res,200,{jsonrpc:'2.0',id,error:{code:-32602,message:'Tool not authorized'}});
  if(inflight>=(inviteCapacity?inviteCapacity*2:8)||inviteCapacity&&(roomInflight.get(roomLocator)||0)>=2)throw problem(429,'gateway_busy');
  inflight++;if(inviteCapacity)roomInflight.set(roomLocator,(roomInflight.get(roomLocator)||0)+1);
  const abort=new AbortController();
  res.once('close',()=>abort.abort());
  try{
   // No incoming headers, URL, or supplied credential is passed through.
   const upstreamHeaders={Authorization:'Bearer '+config.upstreamToken,'Content-Type':'application/json',Accept:'application/json, text/event-stream'};
   let result;
   if(broker){const out=await broker.call(authorizedGrant.room,msg,abort.signal);if(out.status===202&&msg.method.startsWith('notifications/'))return empty(res,202);if(out.status!==200)throw Error('remote room unavailable');result=out.body;}
   else{const r=await fetch(upstream,{method:'POST',headers:upstreamHeaders,body:JSON.stringify(msg),signal:AbortSignal.any([abort.signal,AbortSignal.timeout(35000)]),redirect:'error'});if(r.status===202&&msg.method.startsWith('notifications/'))return empty(res,202);if(!r.ok||!(r.headers.get('content-type')||'').startsWith('application/json'))throw Error('upstream unavailable');result=await r.json();}
   if(result?.jsonrpc!=='2.0'||result.id!==id)throw Error('invalid upstream response');
   if(result.error?.code===-32002){if(broker){for(const [id,g] of grants)if(g.room===authorizedGrant.room)clearGrant(id);}else{roomRevoked=true;pending.clear();codes.clear();for(const id of grants.keys())clearGrant(id);}}
   if(msg.method==='initialize'&&result.result)result.result.capabilities={tools:{}};
   if(msg.method==='tools/list'&&Array.isArray(result.result?.tools))result.result.tools=result.result.tools.filter(t=>tools.has(t.name));
   return json(res,200,result);
  }catch{
   if(!res.destroyed)return json(res,503,{jsonrpc:'2.0',id,error:{code:-32000,message:'Room unavailable; check binding and server. A failed write may have completed; check state before retrying.'}});
  }finally{inflight--;if(inviteCapacity){const n=(roomInflight.get(roomLocator)||1)-1;if(n)roomInflight.set(roomLocator,n);else roomInflight.delete(roomLocator);}}
 }
 async function handle(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('Pragma','no-cache');
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  res.setHeader('Strict-Transport-Security','max-age=31536000');
  try{
   if(closed)throw problem(503,'gateway_closed');
   if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//')||req.url.length>8192)throw problem(400,'invalid_request');
   const target=new URL(req.url,publicOrigin);
   if(target.origin!==publicOrigin)throw problem(400,'invalid_request');
   const host=String(req.headers.host||'');
   if(host!==new URL(publicOrigin).host&&host!=='127.0.0.1:'+server.address().port)throw problem(400,'invalid_host');
   prune();
   let path=target.pathname,roomLocator=null;
   const direct=path.match(/^\/r\/([A-Za-z0-9_-]{43})(\/mcp|\/oauth\/(?:authorize|complete|token|revoke|register))$/);
   const meta=path.match(/^\/\.well-known\/(oauth-protected-resource|oauth-authorization-server)\/r\/([A-Za-z0-9_-]{43})(\/mcp)?$/);
   const oidc=path.match(/^\/r\/([A-Za-z0-9_-]{43})\/\.well-known\/oauth-authorization-server$/);
   if(direct){roomLocator=direct[1];path=direct[2];}
   else if(meta){roomLocator=meta[2];path='/.well-known/'+meta[1]+(meta[3]??'');}
   else if(oidc){roomLocator=oidc[1];path='/.well-known/oauth-authorization-server';}
   if(roomLocator&&!broker?.hasRoom(roomLocator))throw problem(404,'room_unavailable');
   // A production relay issues OAuth clients only for room-specific issuers.
   if(scopedOnly&&!roomLocator&&path.startsWith('/oauth/'))throw problem(404,'room_specific_endpoint_required');
   const suffix=roomLocator?'/r/'+roomLocator:'',issuer=publicOrigin+suffix,expectedResource=issuer+'/mcp',metadata=publicOrigin+'/.well-known/oauth-protected-resource'+suffix+'/mcp';
   if(path==='/mcp')return await mcp(req,res,roomLocator,metadata);
   if(broker&&path.startsWith('/relay/')){await broker.handle(req,res,path);return;}
   if(req.method==='GET'&&['/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp'].includes(path)){
    return json(res,200,{resource:expectedResource,authorization_servers:[issuer],scopes_supported:[SCOPE],bearer_methods_supported:['header']});
   }
   if(req.method==='GET'&&path==='/.well-known/oauth-authorization-server'){
    return json(res,200,{issuer,authorization_endpoint:issuer+'/oauth/authorize',token_endpoint:issuer+'/oauth/token',revocation_endpoint:issuer+'/oauth/revoke',...((dynamicRedirectUris.length||discoveryOnly||broker)&&(!scopedOnly||roomLocator)?{registration_endpoint:issuer+'/oauth/register'}:{}),response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],code_challenge_methods_supported:['S256'],scopes_supported:[SCOPE],token_endpoint_auth_methods_supported:['none','client_secret_post','client_secret_basic'],revocation_endpoint_auth_methods_supported:['none','client_secret_post','client_secret_basic']});
   }
   if(path==='/oauth/register'&&req.method==='POST'&&(dynamicRedirectUris.length||discoveryOnly||broker)){
    if(roomLocator){if([...clients.values()].filter(c=>c.roomLocator===roomLocator).length>=4)throw problem(429,'room_client_capacity');limit('register:'+roomLocator,4);}limit('register',inviteCapacity?inviteCapacity*4:12);type(req,'application/json');
    let p;try{p=JSON.parse(await body(req,8192));}catch(e){if(e.status)throw e;throw problem(400,'invalid_client_metadata');}
    if(roomLocator&&!broker.hasRoom(roomLocator))throw problem(404,'room_unavailable');
    if(roomLocator&&[...clients.values()].filter(c=>c.roomLocator===roomLocator).length>=4)throw problem(429,'room_client_capacity');
    const {redirect_uris:uris,token_endpoint_auth_method:method='client_secret_basic',client_name:name='Remote MCP client'}=p??{};
    if(discoveryOnly){if(Array.isArray(uris))for(const u of uris.slice(0,8))reportCallback(u);throw problem(400,'discovery_only_configure_exact_redirect');}
    if(clients.size-fixedCount>=(inviteCapacity?inviteCapacity*4:broker?48:12)||!Array.isArray(uris)||!uris.length||uris.length>8||uris.some(u=>broker?!validPublicRedirect(u):!dynamicRedirectUris.includes(u))||!['none','client_secret_post','client_secret_basic'].includes(method)||typeof name!=='string'||name.length>100||(p.grant_types!==undefined&&(!Array.isArray(p.grant_types)||p.grant_types.some(g=>!['authorization_code','refresh_token'].includes(g))))||(p.response_types!==undefined&&(!Array.isArray(p.response_types)||p.response_types.some(g=>g!=='code'))))throw problem(400,'invalid_client_metadata');
    const id='roost-'+random(),secret=method==='none'?null:random();
    clients.set(id,{id,name,redirectUris:uris,authMethod:method,secretHash:secret?hash(secret):null,roomLocator,registeredAt:Date.now()});persist();
    return json(res,201,{client_id:id,...(secret?{client_secret:secret,client_secret_expires_at:0}:{}),client_id_issued_at:Math.floor(Date.now()/1000),client_name:name,redirect_uris:uris,token_endpoint_auth_method:method,grant_types:['authorization_code','refresh_token'],response_types:['code'],scope:SCOPE});
   }
   if(path==='/oauth/authorize'&&req.method==='GET'){
    if(roomRevoked)throw problem(503,'room_binding_revoked');
    if(inviteCapacity&&roomLocator)limit('authorize:'+roomLocator,6);limit('authorize',inviteCapacity?inviteCapacity*6:60);if(discoveryOnly){reportCallback(single(target.searchParams,'redirect_uri'));throw problem(400,'discovery_only_configure_exact_redirect');}const p=authRequest(target.searchParams,roomLocator,expectedResource);
    if(pending.size>=64||inviteCapacity&&roomLocator&&[...pending.values()].filter(v=>v.roomLocator===roomLocator).length>=2)throw problem(429,'too_many_pending');
    const uid=random();pending.set(uid,p);
    const c=clients.get(p.client);
    if(roomLocator){
     if(!broker.requestApproval(roomLocator,uid,{name:c.name,callbackHost:new URL(p.redirect).hostname,expires:p.expires})){pending.delete(uid);throw problem(409,'room_not_available_or_already_connected');}
     return empty(res,303,{Location:issuer+'/oauth/complete?request_id='+uid});
    }
    return html(res,200,'<p>连接：'+escape(c.name)+'（客户端名称由连接方提供）</p><p>授权后返回：'+escape(new URL(p.redirect).hostname)+'；房间绑定：'+escape(config.bindingLabel)+'</p><p>允许工具：'+escape([...tools].join(', '))+'</p><p>只在你自己发起的连接中，输入栖间显示的一次性房间配对码。不要向 AI 或其他人提供此码。</p><form method="post" action="/oauth/authorize"><input type="hidden" name="request_id" value="'+uid+'"><label>房主授权码 <input type="password" name="owner_proof" required autocomplete="off"></label><button name="decision" value="allow">确认授权</button><button name="decision" value="deny" formnovalidate>拒绝</button></form>');
   }
   if(path==='/oauth/complete'&&roomLocator&&req.method==='GET'){
    const uid=single(target.searchParams,'request_id',true),a=pending.get(uid);
    if(!a||a.roomLocator!==roomLocator)return html(res,400,'<p>授权请求已过期，请从 AI 平台重新发起连接。</p>');
    const decision=broker.approvalStatus(roomLocator,uid),callback=new URL(a.redirect);
    if(a.state)callback.searchParams.set('state',a.state);
    if(decision==='waiting')return html(res,200,'<meta http-equiv="refresh" content="3"><p>请回到栖间的「连接云端 AI」，确认这次入住申请。</p><p>连接方：'+escape(clients.get(a.client).name)+'（名称由连接方提供）</p><p>回调域名：'+escape(new URL(a.redirect).hostname)+'</p><p>核对标记：'+escape(uid.slice(0,6))+'</p><p>本页会自动等待授权，无需输入配对码。</p><p><a href="'+escape(issuer+'/oauth/complete?request_id='+uid)+'">刷新授权结果</a></p>');
    pending.delete(uid);
    if(decision!=='allow'){broker.rejectApproval(roomLocator,uid);callback.searchParams.set('error','access_denied');return empty(res,303,{Location:callback.href});}
    if(codes.size>=64)throw problem(429,'too_many_codes');
    const room=broker.consumeApproval(roomLocator,uid);if(!room)throw problem(403,'room_approval_unavailable');
    const code=random();codes.set(hash(code),{...a,room,expires:Date.now()+codeTTL});callback.searchParams.set('code',code);return empty(res,303,{Location:callback.href});
   }
   if(path==='/oauth/authorize'&&req.method==='POST'){
    if(roomLocator)throw problem(405,'confirm_in_local_room');
    if(roomRevoked)throw problem(503,'room_binding_revoked');
    if(discoveryOnly)throw problem(403,'discovery_only');
    limit('proof',20);
    if(req.headers.origin!==publicOrigin)throw problem(403,'invalid_origin');
    type(req,'application/x-www-form-urlencoded');const p=new URLSearchParams(await body(req,8192));
    const uid=single(p,'request_id',true),a=pending.get(uid);
    if(!a||a.roomLocator)throw problem(400,'expired_request');
    const decision=single(p,'decision',true);
    if(decision!=='allow'&&decision!=='deny')throw problem(400,'invalid_request');
    const callback=new URL(a.redirect);
    if(a.state)callback.searchParams.set('state',a.state);
    if(decision==='deny'){pending.delete(uid);callback.searchParams.set('error','access_denied');return empty(res,303,{Location:callback.href});}
    const proof=single(p,'owner_proof',true);let room=null;
    if(broker){room=broker.claimPair(proof);if(!room)throw problem(403,'invalid_or_expired_pair_code');}else if(!equal(hash(proof),config.ownerProofHash))throw problem(403,'invalid_owner_proof');
    pending.delete(uid);
    if(codes.size>=64)throw problem(429,'too_many_codes');
    const code=random();codes.set(hash(code),{...a,room,expires:Date.now()+codeTTL});
    callback.searchParams.set('code',code);return empty(res,303,{Location:callback.href});
   }
   if((path==='/oauth/token'||path==='/oauth/revoke')&&req.method==='POST'){
    if(discoveryOnly)throw problem(403,'discovery_only');
    if(inviteCapacity&&roomLocator)limit('token:'+roomLocator,8);limit('token',inviteCapacity?Math.max(120,inviteCapacity*8):120);type(req,'application/x-www-form-urlencoded');const p=new URLSearchParams(await body(req,8192));
    const c=clientFrom(req,p);
    if((c.roomLocator??null)!==roomLocator)throw problem(401,'invalid_client');
    if(path==='/oauth/revoke'){
     const k=hash(single(p,'token',true)),entry=tokens.get(k)||refreshes.get(k);
     if(entry&&grants.get(entry.grant)?.client===c.id)clearGrant(entry.grant);
     return empty(res,200);
    }
    if(single(p,'resource')&&single(p,'resource')!==expectedResource||single(p,'scope')&&single(p,'scope')!==SCOPE)throw problem(400,'invalid_target');
    if(roomRevoked)throw problem(400,'invalid_grant');
    const grantType=single(p,'grant_type',true);
    if(grantType==='authorization_code'){
     const k=hash(single(p,'code',true)),a=codes.get(k),verifier=single(p,'code_verifier',true);
     if(!a||(broker&&!broker.usable(a.room))||a.client!==c.id||(a.roomLocator??null)!==roomLocator||single(p,'redirect_uri',true)!==a.redirect||!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)||!equal(challenge(verifier),a.pkce))throw problem(400,'invalid_grant');
     codes.delete(k);
     if(grants.size>=24)throw problem(429,'too_many_grants');
     const grant=random(),refreshToken=random(),g={client:c.id,room:a.room,roomLocator,expires:Date.now()+refreshTTL};
     if(broker&&!broker.activate(a.room))throw problem(400,'invalid_grant');
     grants.set(grant,g);refreshes.set(hash(refreshToken),{grant});
     return json(res,200,issue(grant,g,refreshToken));
    }
    if(grantType==='refresh_token'){
     const refreshToken=single(p,'refresh_token',true),r=refreshes.get(hash(refreshToken)),g=r&&grants.get(r.grant);
     if(!g||g.client!==c.id||(g.roomLocator??null)!==roomLocator||g.expires<=Date.now()||(broker&&!broker.active(g.room)))throw problem(400,'invalid_grant');
     // Absolute grant expiry prevents a stolen stable refresh token from living forever.
     return json(res,200,issue(r.grant,g,refreshToken));
    }
    throw problem(400,'unsupported_grant_type');
   }
   return json(res,404,{error:'not_found'});
  }catch(e){
   if(res.destroyed)return;
   if(res.headersSent){res.end();return;}
   const status=e.status??500;
   if(status===401)res.setHeader('WWW-Authenticate','Basic realm="roostroom"');
   if(status===429)res.setHeader('Retry-After','60');
   // Do not send or log raw request bodies, secrets, or stack traces.
   return json(res,status,{error:e.status?e.message:'internal_error'});
  }
 }
 broker?.onInvalidated?.(purgeRoom);
 try{broker?.reconcile?.();prune();}catch(e){broker?.close();throw e;}
 server=createServer({headersTimeout:10000,requestTimeout:40000,maxHeaderSize:16384},handle);
 server.maxConnections=inviteCapacity?128:64;
 server.on('close',()=>{closed=true;broker?.close();pending.clear();codes.clear();tokens.clear();refreshes.clear();grants.clear();});
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const file=process.argv[2];
 if(!file)throw Error('Usage: node remote-mcp-gateway.mjs <private-config.json>');
 const data=JSON.parse(readFileSync(file,'utf8'));
 const {upstreamTokenFile,...config}=data;
 if(!upstreamTokenFile||Object.hasOwn(config,'upstreamToken'))throw Error('Use upstreamTokenFile only');
 config.upstreamToken=readFileSync(upstreamTokenFile,'utf8').trim();
 const server=createRemoteGateway(config),port=Number(config.port??4197);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid gateway port');
 server.listen(port,'127.0.0.1',()=>console.log('Private remote MCP gateway listening on 127.0.0.1:'+port+'; HTTPS front door not configured by this process.'));
 for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>{server.closeAllConnections();server.close();});
}
