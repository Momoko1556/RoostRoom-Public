import {artFolders,artPath} from './art-paths.mjs';
import {skinFiles} from './public/skin-files.js';
import {allAffectionAtlases,isAffection} from './public/handhold-pairs.js';
import {createHttpMcp,eventConfig} from './mcp-http.mjs';
import {createCloudRoom,cloudSetupHtml} from './cloud-room.mjs';
import {readCloudReleaseConfig} from './cloud-release-config.mjs';
import {createWorkReader,syncWork} from './codex-work.mjs';
import {createResponder} from './codex-responder.mjs';
import {DEFAULT_ONLINE_URL,LEGACY_ONLINE_URL,resolveOnlineEntry} from './online-entry.mjs';
import {createOnlineGateway,onlineSetupHtml,onlineClientOptions} from './online-gateway.mjs';
import {createOnlineVisit,onlineAgentHtml} from './online-visit.mjs';
import {createOnlinePassStore} from './online-pass-store.mjs';
import {resolveCast} from './public/character-profiles.js';

import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,renameSync,statSync,createReadStream} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createWaiters,feedback} from './agent-wait.mjs';
import {apply,create,inbox,settle,view,affectionAsset} from './room.mjs';
const dir=fileURLToPath(new URL('./public/',import.meta.url));
const files={'/cloud-connect.js':['cloud-connect.js','text/javascript; charset=utf-8'],'/':['cover.html','text/html; charset=utf-8'],'/room':['index.html','text/html; charset=utf-8'],'/cover.css':['cover.css','text/css; charset=utf-8'],'/paint/roost-cover.webp':['paint/roost-cover.webp','image/webp'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/layout.js':['layout.js','text/javascript; charset=utf-8'],'/visit.js':['visit.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/icon.svg':['icon.svg','image/svg+xml']};
files['/studio/game-seat.svg']=['studio/game-seat.svg','image/svg+xml'];
for(const entry of Object.values(allAffectionAtlases).flatMap(Object.values))files[entry.url]=[entry.file,entry.file.endsWith('.webp')?'image/webp':'image/png'];
for(const name of ['daylight','stage','motion','people','cat','skins','skin-files','skin-picker','cast-motion','cast-assets','character-profiles','character-picker','bed-cast','music','handhold-pairs','affection-atlases'])files['/'+name+'.js']=[name+'.js','text/javascript; charset=utf-8'];
for(const id of Object.keys(artFolders)){
 const prefix=id==='classic'?'/paint/':'/paint/skins/'+id+'/';
 for(const asset of skinFiles[id]){
  files[prefix+asset]=['paint/'+artPath(id,asset),asset.endsWith('.png')?'image/png':'image/webp'];
 }
}
for(const name of ['watch','sleep','groom','hop','crouch']){
 const path='paint/cat/cat-'+name+'.webp';files['/'+path]=[path,'image/webp'];
}
const userKinds=new Set(['player','codex-pause','call-cat','interact','invite','chat','customize','fixture','answer-invite','finish-affection']);
export function serve({port=4196,ask,mcp=eventConfig(),data=process.env.ROOST_DATA||'data',onlineUrl=process.env.ROOST_ONLINE_URL||DEFAULT_ONLINE_URL,onlineApiUrl=process.env.ROOST_ONLINE_API_URL,onlineServerKey=process.env.ROOST_ONLINE_SERVER_KEY,onlineVisitFactory,listenerGraceMs=15000,relayOrigin,relayReleaseConfigFile,allowLoopbackRelayTest=false,cloudOwnerApproval=true,relayInviteMode,relayEnrollmentToken=process.env.ROOST_RELAY_ENROLLMENT_FILE?readFileSync(process.env.ROOST_RELAY_ENROLLMENT_FILE,'utf8').trim():process.env.ROOST_RELAY_ENROLLMENT_TOKEN||null}={}) {
 if(relayOrigin===undefined){const defaults=readCloudReleaseConfig({file:relayReleaseConfigFile});relayOrigin=defaults.origin;relayInviteMode??=defaults.inviteMode;if(defaults.warning)console.warn(defaults.warning);}
 relayInviteMode??=process.env.ROOST_RELAY_INVITE_MODE==='1';
 data=resolve(data);mkdirSync(data,{recursive:true,mode:0o700});
 const onlineGateway=createOnlineGateway({data,apiUrl:onlineApiUrl,serverKey:onlineServerKey});
 const legacyOnlineGateway=createOnlineGateway({data});
 const isOfficialMigration=destination=>new URL(destination).origin===new URL(DEFAULT_ONLINE_URL).origin&&onlineGateway.state(destination)!=='linked'&&legacyOnlineGateway.state(LEGACY_ONLINE_URL)==='linked';
 const stateFile=join(data,'room.json'), keyFile=join(data,'bridge.key');
 const get=path=>{try{return readFileSync(path,'utf8')}catch(e){if(e.code!=='ENOENT')throw e;}};
 let state=JSON.parse(get(stateFile)||'null')??create();delete state.onlineAway;
 let passStore=null;
 try{const passOptions=onlineClientOptions(onlineUrl,onlineApiUrl,onlineServerKey);passStore=createOnlinePassStore({data,scope:JSON.stringify([passOptions.host,passOptions.port,passOptions.ssl])});}catch{/* Disabled/invalid Online configuration must not prevent the local room from opening. */}
 const onlineVisit=createOnlineVisit({passStore,readBinding:()=>state.binding,readAvatar:()=>{const c=resolveCast(state.room.agentCast,state.room.skin,"agent");return "roost_"+c.skin+"_"+c.who;},clientOptions:()=>onlineClientOptions(onlineUrl,onlineApiUrl,onlineServerKey),notify:()=>{const away=onlineVisit.state().away,previous=!!state.onlineAway;if(away!==previous){
  state.onlineAway=away;if(!away){state.avatar='door';state.intent={spot:'door',until:Date.now()+45000};}
  settle(state,Date.now());save(state);
 }emit();},factory:onlineVisitFactory});
 const key=get(keyFile)?.trim()??randomBytes(32).toString('hex'), ui=randomBytes(32).toString('hex');
 if(!get(keyFile))writeFileSync(keyFile,key+'\n',{mode:0o600,flag:'wx'});
 const equal=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
 const save=s=>{const tmp=stateFile+'.tmp';const {onlineAway,...persisted}=s;writeFileSync(tmp,JSON.stringify(persisted),{mode:0o600});renameSync(tmp,stateFile)};
 const peers=new Set();
 const listeners=new Map();
 function publishInvite(entry){
  for(const [stream,identity] of listeners){
   if(identity!==JSON.stringify(state.binding)||stream.writableLength>65536){
    listeners.delete(stream);stream.end();continue;
   }
   if(entry?.kind==='invite')stream.write('data: '+JSON.stringify(entry)+'\n\n');
  }
 }
 const json=(res,n,o)=>{res.writeHead(n,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(o))};
 const waits=createWaiters(()=>state,json,()=>emit(),{graceMs:listenerGraceMs});
 let listenerRevision=0,lastListenerKey='';
 const listenerView=()=>{
  const binding=state.binding,identity=JSON.stringify(binding);
  const waitState=waits.status();
  const listenerStatus=waitState!=='idle'?waitState:binding&&[...listeners.values()].some(value=>value===identity)?'invites':'idle';
  const key=identity+'|'+listenerStatus;
  if(key!==lastListenerKey){lastListenerKey=key;listenerRevision++;}
  return {listenerStatus,listenerRevision,listening:listenerStatus!=='idle'};
 };
 const uiView=()=>({...view(state),...listenerView(),onlineVisit:onlineVisit.state()});
 const frame=()=>`data: ${JSON.stringify(uiView())}\n\n`;
 let lastUi='';
 const emit=()=>{if(!peers.size)return;const body=frame();if(lastUi!==body){lastUi=body;for(const p of peers){if(p.writableLength>1000000)p.destroy();else p.write(body);}}};
 const responder=createResponder({read:()=>state,ask,commit(next){save(next);state=next;emit();}});
 const readJson=async req=>{let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>385000)throw new Error('内容过大');chunks.push(c)}return JSON.parse(Buffer.concat(chunks));};
 const localApi=async(path,body,signal)=>{
  const response=await fetch('http://127.0.0.1:'+server.address().port+path,{
   method:body?'POST':'GET',headers:{authorization:'Bearer '+key,'content-type':'application/json'},
   body:body&&JSON.stringify(body),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(3500),redirect:'error'});
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  return result;
 };
 const cloud=createCloudRoom({origin:relayOrigin,data,read:()=>state,api:localApi,allowLoopbackTest:allowLoopbackRelayTest,ownerApproval:cloudOwnerApproval,enrollmentToken:relayEnrollmentToken,inviteMode:relayInviteMode});
 const gateway=mcp?createHttpMcp({config:mcp,data,read:()=>state,api:localApi}):null;
 const server=createServer(async(req,res)=>{
  try {
   const expectedPort=server.address().port;
   const hosts=[`127.0.0.1:${expectedPort}`,`localhost:${expectedPort}`];
   if(!hosts.includes(req.headers.host))return json(res,403,{error:'仅本机访问'});
   const origin='http://'+req.headers.host;
   if(req.headers.origin&&req.headers.origin!==origin)return json(res,403,{error:'拒绝跨站操作'});
   if(req.headers['sec-fetch-site']&&!['same-origin','none'].includes(req.headers['sec-fetch-site']))return json(res,403,{error:'拒绝跨站操作'});
   res.setHeader('Cache-Control','no-store');
   res.setHeader('X-Content-Type-Options','nosniff');
   res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
   const url=new URL(req.url,origin);
   if(gateway&&url.pathname==='/mcp')return await gateway.http(req,res,readJson,json);
   // This one allowlisted local file is optional and never comes from room data.
   if(url.pathname==='/audio/Porcelain_Hours.mp3'&&['GET','HEAD'].includes(req.method)){
    const filename=join(dir,'audio','Porcelain_Hours.mp3');
    let size;try{const stat=statSync(filename);if(!stat.isFile()||stat.size<=0)return json(res,404,{error:'本地背景音乐不存在'});size=stat.size;}catch(e){if(e.code==='ENOENT')return json(res,404,{error:'本地背景音乐不存在'});throw e;}
    res.setHeader('Content-Type','audio/mpeg');res.setHeader('Accept-Ranges','bytes');
    let start=0,end=size-1,code=200;
    if(req.method==='GET'&&req.headers.range){
     const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
     if(m&&(m[1]||m[2])){
      if(m[1]){start=Number(m[1]);end=m[2]?Math.min(end,Number(m[2])):end;}
      else{start=Math.max(0,size-Number(m[2]));}
     }else start=size;
     if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||start>end){
      res.setHeader('Content-Range','bytes */'+size);res.writeHead(416);res.end();return;
     }
     code=206;res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size);
    }
    res.setHeader('Content-Length',end-start+1);res.writeHead(code);
    if(req.method==='HEAD'){res.end();return;}
    const stream=createReadStream(filename,{start,end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);return;
   }
   const prefix='roost_'+expectedPort+'=';
   const cookie=(req.headers.cookie??'').split(';').map(t=>t.trim()).find(t=>t.startsWith(prefix))?.slice(prefix.length);
   const asUi=equal(cookie,ui), asBridge=equal(req.headers.authorization,'Bearer '+key);
   if(req.method==='GET'&&Object.hasOwn(files,url.pathname)){
    const [name,type]=files[url.pathname];
    let body;
    try{body=readFileSync(join(dir,name))}catch(e){if(e.code==='ENOENT')return json(res,404,{error:'素材不存在'});throw e;}
    res.setHeader('Content-Type',type);
    if(url.pathname.startsWith('/paint/'))res.setHeader('Cache-Control','private, max-age=3600');
    if(url.pathname==='/'||url.pathname==='/room')res.setHeader('Set-Cookie',`${prefix}${ui}; HttpOnly; SameSite=Strict; Path=/`);
    return res.end(body);
   }
   if(url.pathname==='/cloud-connect'&&['GET','POST'].includes(req.method)){
    if(!asUi)return json(res,403,{error:'只有房主可以连接云端 Agent'});
    const page=(code,s,message='')=>{res.writeHead(code,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'same-origin'});res.end(cloudSetupHtml(s,{configured:!!relayOrigin,bound:!!state.binding,message}));};
    if(req.method==='GET')return page(200,await cloud.refresh());
    if(req.headers.origin!==origin||!String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))return json(res,403,{error:'拒绝非本机表单操作'});
    let form='';for await(const chunk of req){form+=chunk.toString();if(Buffer.byteLength(form)>512)return json(res,413,{error:'表单过长'});}
    const fields=new URLSearchParams(form);
    try{
     if(fields.get('action')==='activate')await cloud.activate(fields.get('code'));
     else if(fields.get('action')==='start'){if(!relayOrigin)return page(503,cloud.state(),'统一服务尚未部署');await cloud.start({replace:fields.get('replace')==='1'});}
     else if(fields.get('action')==='approve')await cloud.approve(fields.get('id'),fields.get('decision'));
     else if(fields.get('action')==='stop')await cloud.stop({unbind:true});
     else return page(400,cloud.state(),'未知操作');
     res.writeHead(303,{Location:'/cloud-connect'});res.end();return;
    }catch(e){return page(400,cloud.state(),e.message);}
   }
   if(url.pathname==='/online/agent'&&['GET','POST'].includes(req.method)){
    if(!asUi)return json(res,403,{error:'只有房主可以授权独立 Agent 账号'});
    const page=(code,message='')=>{res.writeHead(code,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'same-origin'});res.end(onlineAgentHtml(onlineVisit.state(),!!state.binding,message));};
    if(req.method==='GET')return page(200);
    if(req.headers.origin!==origin||!String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))return json(res,403,{error:'拒绝非本机表单操作'});
    let form='';for await(const chunk of req){form+=chunk.toString();if(Buffer.byteLength(form)>1024)return json(res,413,{error:'表单过长'});}
    const fields=new URLSearchParams(form);
    try{
     if(fields.get('action')==='authorize')await onlineVisit.authorize(fields.get('agentId')||'',fields.get('accessCode')||'');
     else if(fields.get('action')==='revoke'){if(!await onlineVisit.revoke())return page(200,'本机许可已撤销并断开，星庭服务器注销未确认；可在星庭我的 Agent 中撤销旧许可。');}
     else return page(400,'未知操作。');
     return page(200,'操作完成。');
    }catch(e){return page(400,e.message);}
   }
   if(url.pathname==='/online/setup'&&['GET','POST'].includes(req.method)){
    if(!asUi)return json(res,403,{error:'只有房间用户可以关联星庭账号'});
    const destination=resolveOnlineEntry(onlineUrl,req.headers.host);
    if(!destination)return json(res,503,{error:'桃源星庭入口地址未正确配置'});
    const page=(code,state,message)=>{res.writeHead(code,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'same-origin'});res.end(onlineSetupHtml(state,message))};
    let status;
    try{status=onlineGateway.state(destination)}catch{return page(503,'unlinked','本地或星庭配置异常，请检查设置。')}
    if(req.method==='GET')return page(200,status,isOfficialMigration(destination)?'星庭已迁移至香港正式站。旧的本地通行证不能直接通用，请先使用已有账号登录正式站，再生成新的关联通行证。旧凭据不会被删除。':'');
    if(req.headers.origin!==origin||!String(req.headers['content-type']||'').startsWith('application/x-www-form-urlencoded'))return json(res,403,{error:'拒绝非本机表单操作'});
    let form='';for await(const chunk of req){form+=chunk.toString();if(Buffer.byteLength(form)>1024)return json(res,413,{error:'表单过长'});}
    const fields=new URLSearchParams(form);
    try{
     if(fields.get('action')==='revoke'){if(fields.get('confirm')!=='1')return page(400,status,'请先确认已保存原账号或愿意放弃临时入口。');await onlineGateway.revoke(destination);return page(200,'unlinked','已解除栖间关联，旧星庭账号和资产未删除。再次开门将创建新的访客身份；如要回到原账号，请先用已有账号通行证关联。')}
     if(fields.get('action')!=='enroll')return page(400,status,'未知操作。');
     await onlineGateway.enroll(destination,fields.get('code')||'');
     res.writeHead(303,{'Location':'/online/enter','Referrer-Policy':'no-referrer'});res.end();return;
    }catch{return page(400,status,'通行证无效、已使用、已到期或星庭未连接。请重新获取关联通行证。')}
   }
   if(req.method==='GET'&&url.pathname==='/online/normal'){
    if(!asUi)return json(res,403,{error:'只有房间用户可以使用房门入口'});
    const destination=resolveOnlineEntry(onlineUrl,req.headers.host);
    if(!destination)return json(res,503,{error:'桃源星庭入口地址未正确配置'});
    res.writeHead(303,{'Location':destination,'Referrer-Policy':'no-referrer'});res.end();return;
   }
   if(req.method==='GET'&&url.pathname==='/online/enter'){
    if(/prefetch|prerender/i.test(String(req.headers['sec-purpose']||req.headers.purpose||''))){res.writeHead(204);res.end();return;}
    if(!asUi)return json(res,403,{error:'只有房间用户可以使用房门入口'});
    const destination=resolveOnlineEntry(onlineUrl,req.headers.host);
    if(!destination)return json(res,503,{error:'桃源星庭入口地址未正确配置'});
    let target;try{
     if(isOfficialMigration(destination)&&url.searchParams.get('newGuest')!=='1'){res.writeHead(303,{'Location':'/online/setup','Referrer-Policy':'no-referrer'});res.end();return;}
     target=await onlineGateway.enter(destination,state.room);
    }catch{
     let status='unlinked';try{status=onlineGateway.state(destination)}catch{}
     res.writeHead(503,{'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'same-origin'});
     res.end(onlineSetupHtml(status,'暂时无法自动进入星庭。请使用下方普通登录入口，或稍后重试；原有账号及资产不会被修改。'));return;
    }
    res.writeHead(303,{'Location':target,'Referrer-Policy':'no-referrer'});res.end();return;
   }
   if(!asUi&&!asBridge)return json(res,401,{error:'未授权'});
   if(req.method==='POST'&&url.pathname==='/api/online-agent'){
    if(!asBridge)return json(res,403,{error:'只有当前绑定的 Agent 可执行外出工具'});
    const input=await readJson(req);
    const {adapter,thread,agent,...args}=input;
    const binding={adapter,thread,agent};
    if(args.action==='enter'&&!onlineVisit.state().away&&state.avatar!=='door')return json(res,400,{error:'请先用 act 移动到房门（spot:door）。'});
    const result=await onlineVisit.call(binding,args);emit();return json(res,200,result);
   }
   if(req.method==='GET'&&url.pathname==='/api/state'){settle(state,Date.now());return json(res,200,uiView());}
   if(req.method==='GET'&&url.pathname==='/api/live'&&asUi){
    if(peers.size>=8)return json(res,429,{error:'打开的房间过多'});
    settle(state,Date.now());
    if(!peers.size)gateway?.arrive();
    res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'});res.write(frame());peers.add(res);
    res.on('close',()=>{
     peers.delete(res);
     if(!peers.size)settle(state,Date.now());
    });return;
   }
   if(req.method==='GET'&&url.pathname==='/api/invites/live'&&asBridge){
    inbox(state,Object.fromEntries(url.searchParams));
    if(listeners.size>=8)return json(res,429,{error:'邀请监听器过多'});
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
    listeners.set(res,JSON.stringify(state.binding));
    res.on('close',()=>{if(listeners.delete(res))emit();});
    res.write(': ready\n\n');emit();return;
   }
   if(req.method==='GET'&&url.pathname==='/api/events/status'&&asBridge){
    return json(res,200,{enabled:!!gateway,...gateway?.summary()});
   }
   if(req.method==='GET'&&url.pathname==='/api/wait'&&asBridge)return waits.wait(res,Object.fromEntries(url.searchParams));
   if(req.method==='GET'&&url.pathname==='/api/agent'&&asBridge){
    const {events}=feedback(state,Object.fromEntries(url.searchParams));
    const {room,activity,avatar,avatarAction,avatarWaitingFor,avatarQueuedFor,needs,playerNeeds,job,cat}=view(settle(state,Date.now()));
    if(state.job?.mcp)job.jobId=state.job.id;
    return json(res,200,{events,status:{room:{name:room.name,agent:room.agent,owner:room.owner},
     activity,avatar,avatarAction,avatarWaitingFor,avatarQueuedFor,needs,playerNeeds,job,cat,pending:events.length,...listenerView(),onlineVisit:onlineVisit.state()}});
   }
   if(req.method==='GET'&&url.pathname==='/api/inbox'&&asBridge)return json(res,200,{events:inbox(state,Object.fromEntries(url.searchParams))});
   if(req.method==='POST'&&url.pathname==='/api/event'){
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return json(res,415,{error:'需要 JSON'});
    const msg=await readJson(req);
    if(onlineVisit.state().away&&['intent','agent-invite','invite','answer-invite'].includes(msg?.kind))return json(res,409,{error:'Agent 正在星庭，请先回栖间再互动。'});
    if(['invite','chat'].includes(msg?.kind)&&!msg.id)msg.id=randomBytes(16).toString('hex');
         if((msg?.kind==='answer-invite'||msg?.kind==='finish-affection'||msg?.kind==='invite'&&isAffection(msg.action))&&!asUi)return json(res,403,{error:'只有房间用户可以发起双人亲密互动或回应 Agent 邀请'});
if(!asBridge&&!userKinds.has(msg?.kind))return json(res,403,{error:'仅 Agent 适配器可发此动作'});
    const pendingAction=msg.kind==='answer-invite'&&msg.accepted===true?state.agentInvitation?.action:msg.action;
    if(['invite','intent','agent-invite','answer-invite'].includes(msg.kind)&&isAffection(pendingAction)){
     const def=affectionAsset(state,pendingAction);
     try{if(!def||!statSync(join(dir,def.file)).isFile())throw Error('missing');}
     catch{return json(res,400,{error:'当前角色组合的互动素材不可用'});}
    }
    const next=apply(structuredClone(state),msg);
    const fresh=state.revision!==next.revision;
    const entry=msg.kind==='invite'?next.events.find(e=>e.id===msg.id&&e.kind==='invite'):null;
    save(next);state=next;emit();
    if(fresh){
     waits.notify();
     publishInvite(entry);
     responder.pump();
     cloud.observe();onlineVisit.observe();
     if(gateway){
      const event=next.events.findLast(e=>e.id===String(msg.id).trim().slice(0,96));
      try{gateway.change(['invite','chat'].includes(msg.kind)?event:null);}
      catch{console.error('栖间事件保存失败');}
     }
    }
    return json(res,200,{ok:true,state:uiView(),inviteResponse:entry?.response});
   }
   json(res,404,{error:'路径不存在'});
  }catch(e){if(!res.headersSent)json(res,400,{error:e.message});else res.end();}
 });
 const readWork=createWorkReader();
 let polling=false,closed=false;
 const desktopThread=()=>state.binding?.adapter==='Codex'?state.binding.thread:null;
 async function pollWork(){
  if(polling||closed)return;
  polling=true;
  try{
   const thread=desktopThread();
   const kind=await readWork(thread);
   if(!thread||closed||desktopThread()!==thread)return;
   const now=Date.now(),previous=state.job?.phase;
   syncWork(state,kind,now);
   if(previous!==state.job?.phase){settle(state,now);emit();}
  }finally{polling=false;}
 }
 const workTimer=setInterval(pollWork,1000).unref();
 const timer=setInterval(()=>{settle(state,Date.now());emit();gateway?.observe();},2000).unref();
 const checkpoint=setInterval(()=>{try{save(state)}catch(e){console.error('保存失败:',e.code??e.message)}},60000).unref();
 server.once('listening',()=>{pollWork();responder.pump();void cloud.resume().catch(()=>{});});
 server.on('close',()=>{closed=true;waits.close();void onlineVisit.close();cloud.close();gateway?.close();clearInterval(workTimer);responder.close();clearInterval(timer);clearInterval(checkpoint);});
 server.listen(port,'127.0.0.1');
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const server=serve({port:Number(process.env.ROOST_PORT||4196)});
 server.on('listening',()=>console.log('栖间 · http://127.0.0.1:'+server.address().port));
 for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{server.closeAllConnections();server.close(()=>process.exit(0));});
}
