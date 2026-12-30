// In-memory development broker: no room snapshots, names or chat archives are stored.
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
const token=()=>randomBytes(32).toString('base64url');
const hash=s=>createHash('sha256').update(s).digest('hex');
const hex=/^[a-f0-9]{64}$/;
const random=/^[A-Za-z0-9_-]{43}$/;
const pair=/^[A-Za-z0-9_-]{24}$/;
const maxBody=128*1024;
const methods=new Set(['initialize','ping','tools/list','tools/call','notifications/initialized','notifications/cancelled']);
export function createRoomBroker({leaseMs=60000,pairMs=300000,jobMs=35000,maxRooms=32,storage=null,enrollmentHash=null,requireApproval=false,admission=null}={}){
 if(enrollmentHash!==null&&!hex.test(enrollmentHash))throw Error('Invalid enrollment hash');
 const rooms=new Map(),pairs=new Map(),grants=new Map(),jobs=new Map(),approvals=new Map();
 let registration={n:0,until:0},onInvalidated=()=>{};
 const saved=storage?.read('broker')??[];
 if(!Array.isArray(saved))throw Error('Invalid broker metadata');
 for(const item of saved){if(!random.test(item.id)||!hex.test(item.proof)||!hex.test(item.pairHash)||item.grant&&!random.test(item.grant)||rooms.has(item.id))throw Error('Invalid stored room metadata');const r={...item,ready:false,expires:0,wait:null};rooms.set(r.id,r);if(r.grant)grants.set(r.grant,r);else if(!r.revoked&&r.pairExpires>Date.now())pairs.set(r.pairHash,r);}
 function persist(){storage?.write('broker',[...rooms.values()].map(({ready,expires,wait,...r})=>r));}
 const now=()=>Date.now();
 function reply(res,status,value){if(res.destroyed||res.writableEnded)return;res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));}
 async function body(req){if(String(req.headers['content-type']||'').split(';')[0]!=='application/json')throw Error('unsupported_media_type');let n=0,c=[];for await(const x of req){n+=x.length;if(n>maxBody)throw Error('too_large');c.push(x);}return JSON.parse(Buffer.concat(c));}
 function done(j,result){if(!jobs.has(j.id))return;jobs.delete(j.id);clearTimeout(j.timer);j.abort?.();j.resolve(result);}
 function offline(r){r.ready=false;r.expires=0;if(r.wait){r.wait({jobs:[]});r.wait=null;}for(const j of jobs.values())if(j.room===r.id)done(j,{status:503,error:'Room offline; write may have completed'});}
 function drop(r){offline(r);for(const [id,a] of approvals)if(a.device===r.id)approvals.delete(id);rooms.delete(r.id);pairs.delete(r.pairHash);if(r.grant)grants.delete(r.grant);persist();onInvalidated(r.id,r.grant); }
 function prune(){for(const [id,a] of approvals)if(a.expires<=now())approvals.delete(id);for(const r of rooms.values()){if(admission&&!admission.authorize(r.installation)){drop(r);continue;}if(r.ready&&r.expires<=now())offline(r);if(!r.ready&&((!r.grant&&r.pairExpires<=now())||now()-(r.lastSeen??r.pairExpires)>30*86400000))drop(r);}for(const [k,r] of pairs)if(r.pairExpires<=now())pairs.delete(k);for(const [id,r] of grants)if(!r.activated&&r.claimExpires<=now())release(id);}
 const timer=setInterval(prune,1000).unref();
 function deliver(r){
  if(!r.wait)return;
  const pending=[...jobs.values()].filter(j=>j.room===r.id&&!j.delivered).slice(0,r.wait.capacity??4);
  if(!pending.length)return;
  // A delivered operation is never replayed, even if the client disappears.
  for(const j of pending)j.delivered=true;
  const finish=r.wait;r.wait=null;finish({jobs:pending.map(j=>({id:j.id,message:j.message}))});
 }
 function claimPair(code){
  prune();if(typeof code!=='string'||!pair.test(code))return null;
  const r=pairs.get(hash(code));
  if(!r||r.approvalMode||r.grant||r.pairExpires<=now()||!r.ready)return null;
  return createGrant(r);
 }
 function createGrant(r){pairs.delete(r.pairHash);r.grant=token();r.activated=false;r.claimExpires=now()+70000;grants.set(r.grant,r);persist();return r.grant;
 }
 function hasRoom(id){prune();const r=rooms.get(id);return !!r&&r.approvalMode&&!r.revoked&&(r.grant||r.pairExpires>now());}
 function requestApproval(device,id,info){prune();const r=rooms.get(device);if(!hasRoom(device)||!r.ready||r.grant||!random.test(id)||approvals.size>=64||[...approvals.values()].filter(a=>a.device===device).length>=(admission?2:3))return false;approvals.set(id,{device,id,name:String(info.name).slice(0,100),callbackHost:String(info.callbackHost).slice(0,253),expires:Math.min(info.expires,r.pairExpires),decision:null});return true;}
 function approvalStatus(device,id){prune();const a=approvals.get(id);if(!a||a.device!==device)return 'expired';return a.decision??'waiting';}
 function consumeApproval(device,id){const a=approvals.get(id),r=rooms.get(device);if(approvalStatus(device,id)!=='allow'||!r||!r.ready||r.grant)return null;for(const [key,v] of approvals)if(v.device===device)approvals.delete(key);return createGrant(r);}
 function rejectApproval(device,id){const a=approvals.get(id);if(a?.device===device)approvals.delete(id);}
 function usable(id){prune();const r=grants.get(id);return !!r&&(r.activated||r.claimExpires>now());}
 function active(id){return usable(id)&&!!grants.get(id)?.activated;}
 function activate(id){const r=grants.get(id);if(!usable(id)||!r)return false;r.activated=true;persist();return true;}
 function release(id){const r=grants.get(id);if(!r)return;grants.delete(id);r.grant=null;r.activated=false;r.revoked=true;persist();onInvalidated(r.id,id);for(const j of jobs.values())if(j.room===r.id)done(j,{status:503,error:'Authorization revoked; verify unfinished work'});}
 async function call(grant,message,signal){
  prune();const r=grants.get(grant);
  if(!r||!r.activated||!r.ready||r.expires<=now())return {status:503,error:'Room offline or revoked'};
  if(!message||!methods.has(message.method))return {status:400,error:'Unsupported method'};
  if(jobs.size>=64||[...jobs.values()].filter(j=>j.room===r.id).length>=(admission?2:8))return {status:429,error:'Room busy'};
  if(signal?.aborted)return {status:503,error:'Request cancelled'};
  return new Promise(resolve=>{
   const j={id:token(),room:r.id,message,resolve,delivered:false};
   j.timer=setTimeout(()=>done(j,{status:503,error:'Room reply timed out; check room state before retrying'}),jobMs);
   if(signal){const cancelled=()=>done(j,{status:503,error:'Request cancelled; verify room state'});signal.addEventListener('abort',cancelled,{once:true});j.abort=()=>signal.removeEventListener('abort',cancelled);}
   jobs.set(j.id,j);deliver(r);
  });
 }
 async function handle(req,res,path){
  if(!path.startsWith('/relay/'))return false;
  prune();
  if(req.method!=='POST'){reply(res,405,{error:'method_not_allowed'});return true;}
  let p;try{p=await body(req);}catch{reply(res,400,{error:'invalid_request'});return true;}
  if(!p||typeof p!=='object'||Array.isArray(p)){reply(res,400,{error:'invalid_request'});return true;}
  prune(); // A slow request body must not outlive an installation revocation.
  if(path==='/relay/enroll'){
   if(!admission){reply(res,404,{error:'not_found'});return true;}
   if(!admission.redeem(p.code,p.installHash)){reply(res,403,{error:'invalid_or_unavailable_invite'});return true;}
   reply(res,200,{ok:true});return true;
  }
  if(path==='/relay/register'){
   const installation=admission?.verify(String(req.headers['x-roost-enrollment']||''))??null;
   if(admission&&!installation){reply(res,403,{error:'enrollment_required'});return true;}
   if(requireApproval&&p.approvalMode!==true){reply(res,400,{error:'room_approval_required'});return true;}
   if(admission&&[...rooms.values()].some(r=>r.installation===installation&&!r.revoked)){reply(res,409,{error:'installation_already_connected'});return true;}
   // Private pilot admission only; the installation credential is never forwarded to an AI host.
   if(enrollmentHash){const value=String(req.headers['x-roost-enrollment']||'');if(!random.test(value)||!timingSafeEqual(Buffer.from(hash(value),'hex'),Buffer.from(enrollmentHash,'hex'))){reply(res,403,{error:'enrollment_required'});return true;}}
   if(registration.until<=now())registration={n:0,until:now()+60000};
   if(admission)for(const old of rooms.values())if(old.installation===installation&&old.revoked)drop(old);
   if(rooms.size>=maxRooms||(!admission&&++registration.n>24)){reply(res,429,{error:'registration_capacity'});return true;}

   if(!hex.test(p.pairHash)||pairs.has(p.pairHash)||p.approvalMode!==undefined&&typeof p.approvalMode!=='boolean'){reply(res,400,{error:'invalid_pair'});return true;}
   if(admission&&!admission.consume(installation)){reply(res,429,{error:'installation_capacity'});return true;}
   const secret=token(),r={id:token(),installation,proof:hash(secret),pairHash:p.pairHash,approvalMode:p.approvalMode===true,pairExpires:now()+(p.approvalMode===true?30*60000:pairMs),expires:now()+leaseMs,lastSeen:now(),ready:false,grant:null,wait:null};
   rooms.set(r.id,r);pairs.set(r.pairHash,r);persist();reply(res,201,{device:r.id,secret,pairExpires:r.pairExpires,leaseMs});return true;
  }
  const r=rooms.get(p.device),secret=String(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if(!r||!secret||hash(secret)!==r.proof){reply(res,401,{error:'unauthorized_device'});return true;}
  r.expires=now()+leaseMs;if(now()-(r.lastSeen??0)>3600000){r.lastSeen=now();persist();}
  if(path==='/relay/disconnect'){drop(r);reply(res,200,{ok:true});return true;}
  if(path==='/relay/poll'){
   if(r.wait){reply(res,409,{error:'poll_already_active'});return true;}
   const capacity=p.capacity??4;
   if(!Number.isInteger(capacity)||capacity<1||capacity>4){reply(res,400,{error:'invalid_poll_capacity'});return true;}
   r.ready=true;
   await new Promise(resolve=>{
    let settled=false;
    const finish=v=>{if(settled)return;settled=true;clearTimeout(to);if(r.wait===finish)r.wait=null;reply(res,200,v);resolve();};
    const to=setTimeout(()=>finish({jobs:[]}),15000);
    finish.capacity=capacity;res.once('close',()=>finish({jobs:[]}));r.wait=finish;deliver(r);
   });return true;
  }
  if(path==='/relay/result'){
   const j=jobs.get(p.id);
   if(!j||j.room!==r.id||!j.delivered){reply(res,409,{error:'unknown_job'});return true;}
   if(!p.result||![200,202,400,503].includes(p.result.status)){reply(res,400,{error:'bad_result'});return true;}
   if(p.result.status===200&&(p.result.body?.jsonrpc!=='2.0'||p.result.body.id!==j.message.id)){reply(res,400,{error:'rpc_mismatch'});return true;}
   done(j,p.result);reply(res,200,{ok:true});return true;
  }
  if(path==='/relay/approval'){
   const a=approvals.get(p.id);
   if(!r.approvalMode||!a||a.device!==r.id||a.expires<=now()||r.grant||a.decision||!['allow','deny'].includes(p.decision)){reply(res,409,{error:'approval_unavailable'});return true;}
   a.decision=p.decision;reply(res,200,{ok:true});return true;
  }
  if(path==='/relay/status'){reply(res,200,{paired:!!r.activated,pending:!!r.grant&&!r.activated||r.approvalMode&&[...approvals.values()].some(a=>a.device===r.id&&a.decision==='allow'&&a.expires>now()),revoked:!!r.revoked,pairExpires:r.pairExpires,approvalMode:!!r.approvalMode,approvals:r.approvalMode?[...approvals.values()].filter(a=>a.device===r.id&&a.expires>now()&&!a.decision).map(({id,name,callbackHost,expires})=>({id,name,callbackHost,expires})):[]});return true;}
  reply(res,404,{error:'not_found'});return true;
 }
 return {handle,claimPair,hasRoom,reconcile:prune,onInvalidated(fn){onInvalidated=fn;},requestApproval,approvalStatus,consumeApproval,rejectApproval,usable,active,activate,release,call,close(){clearInterval(timer);for(const r of rooms.values())offline(r);}};
}

export function createOutboundRoom({origin,dispatch,allowLoopbackTest=false,approvalMode=false,enrollmentToken=null}){
 if(enrollmentToken!==null&&!random.test(enrollmentToken))throw Error('Invalid enrollment token');
 const base=new URL(origin);
 if(base.username||base.password||base.hash||base.search||base.pathname!=='/'||(base.protocol!=='https:'&&!(allowLoopbackTest&&base.protocol==='http:'&&base.hostname==='127.0.0.1')))throw Error('Cloud relay must use a trusted HTTPS origin');
 let device,secret,pairCode,expires,closed=false,running=false,paired=false,pending=false,revoked=false,lastError='',approvals=[];
 const ac=new AbortController();
 async function post(path,data={},abort=true){
  const r=await fetch(base.origin+path,{method:'POST',redirect:'error',headers:{'content-type':'application/json',...(secret?{authorization:'Bearer '+secret}:{}),...(path==='/relay/register'&&enrollmentToken?{'x-roost-enrollment':enrollmentToken}:{})},body:JSON.stringify({...(device?{device}:{}),...data}),signal:abort?AbortSignal.any([ac.signal,AbortSignal.timeout(25000)]):AbortSignal.timeout(4000)});
  if(!r.ok)throw Error('relay HTTP '+r.status);return r.json();
 }
 const delay=ms=>new Promise(r=>setTimeout(r,ms));
 // Keep an event wait from blocking unrelated status, action or reply calls.
 // The broker honours advertised slots; even if a legacy broker sends too many
 // jobs, dispatch remains bounded and undelivered work is never replayed.
 const activeJobs=new Set(),maxParallel=4;
 async function runJob(j,execute){
  if(!j||!random.test(j.id)||!methods.has(j.message?.method))return;
  let result={status:503,error:'Room busy; operation was not executed'};
  if(execute)try{result=await dispatch(j.message,ac.signal);}catch{result={status:503,error:'Room unavailable'};}
  if(!closed)try{await post('/relay/result',{id:j.id,result});}catch{lastError='Result delivery failed';}
 }
 async function loop(){
  while(!closed){
   try{
    if(activeJobs.size>=maxParallel){await Promise.race(activeJobs);continue;}
    const capacity=maxParallel-activeJobs.size;
    const r=await post('/relay/poll',{capacity});lastError='';
    if(!Array.isArray(r.jobs)||r.jobs.length>4)throw Error('Invalid relay response');
    for(const j of r.jobs){
     if(closed)break;
     if(activeJobs.size>=maxParallel){await runJob(j,false);continue;}
     const task=runJob(j,true);activeJobs.add(task);
     void task.finally(()=>activeJobs.delete(task));
    }
   }catch(e){if(!closed){lastError=e.message;if(/401/.test(e.message)){closed=true;ac.abort();break;}await delay(1000);}}
  }
  running=false;
 }
 return {
  async start(resume=null){if(running||closed)throw Error('Connector already started or stopped');if(resume){if(!random.test(resume.device)||!random.test(resume.secret))throw Error('Bad saved device credential');device=resume.device;secret=resume.secret;const st=await post('/relay/status');paired=!!st.paired;pending=!!st.pending;revoked=!!st.revoked;expires=st.pairExpires;approvalMode=!!st.approvalMode;approvals=st.approvals??[];}else{pairCode=randomBytes(18).toString('base64url');const r=await post('/relay/register',{pairHash:hash(pairCode),approvalMode});if(!random.test(r.device)||!random.test(r.secret)||!Number.isFinite(r.pairExpires))throw Error('Bad registration');device=r.device;secret=r.secret;expires=r.pairExpires;if(approvalMode)pairCode=null;}running=true;void loop();return this.state();},
  credentials(){return device&&secret?{device,secret}:null;},
  pause(){closed=true;ac.abort();},
  async refresh(){if(running&&!closed){try{const r=await post('/relay/status');paired=!!r.paired;pending=!!r.pending;revoked=!!r.revoked;approvals=r.approvals??[];if(paired||pending||revoked)pairCode=null;}catch(e){lastError=e.message;}}return this.state();},
  async approve(id,decision){if(!running||closed||!approvalMode||!random.test(id)||!['allow','deny'].includes(decision))throw Error('授权请求已失效');await post('/relay/approval',{id,decision});return this.refresh();},
  state(){return {running:running&&!closed,paired,pending,revoked,pairCode,expires,approvalMode,approvals,mcpUrl:base.origin+(approvalMode&&device?'/r/'+device:'')+'/mcp',lastError};},
  async stop(){if(closed&&!device)return false;closed=true;ac.abort();let confirmed=false;if(device)try{await post('/relay/disconnect',{},false);confirmed=true;}catch{}device=null;secret=null;pairCode=null;paired=false;pending=false;revoked=false;return confirmed;}
 };
}
