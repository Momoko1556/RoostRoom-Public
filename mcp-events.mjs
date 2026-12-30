import {createHash,randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {callbackURL,deliver,postSigned,same,secretBytes} from './mcp-webhook.mjs';

const definitions=[
 ['room.message','房主发送聊天消息。请用 inbox 读取待处理消息。',{id:{type:'string'}}],
 ['room.invitation','房主发来双人动作邀请。请用 inbox 确认邀请仍待处理。',{id:{type:'string'}}],
 ['room.arrival','房间网页从无人连接变为有人连接。',{}],
 ['room.needs_low','住户体力、饱腹或心情降至 55 或以下。',{need:{type:'string',enum:['energy','food','mood']},value:{type:'number'}}]
];
const schema=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
export const catalog=definitions.map(([name,description,props])=>({
 name,description,delivery:['webhook'],inputSchema:schema({}),payloadSchema:schema(props)
}));
const hash=value=>createHash('sha256').update(value).digest();
const error=(code,message,reason)=>Object.assign(Error(message),{code,data:reason?{reason}:undefined});
const day=86400000;

// A token change starts a fresh subscription store. No callback secrets enter room.json.
export function createEvents({data,binding,token,hosts,transport=deliver,authorized}){
 const principal=JSON.stringify([binding.adapter,binding.thread,binding.agent]);
 const key=hash(JSON.stringify([token,principal]));
 const file=join(data,'events-'+hash(key).toString('hex').slice(0,24)+'.bin');
 let subs=[];
 if(existsSync(file)){
  const bytes=readFileSync(file);
  const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  cipher.setAuthTag(bytes.subarray(12,28));
  subs=JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString());
 }
 function save(){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  const bytes=Buffer.concat([cipher.update(JSON.stringify(subs)),cipher.final()]);
  writeFileSync(file+'.tmp',Buffer.concat([iv,cipher.getAuthTag(),bytes]),{mode:0o600});
  renameSync(file+'.tmp',file);
 }
 const active=new Map(),verified=new Map();
 let lifetime=new AbortController(),closed=false,epoch=0;
 function remove(sub){
  active.get(sub.id)?.abort();
  subs=subs.filter(s=>s!==sub);
 }
 function revoke(){
  epoch++;
  lifetime.abort();
  lifetime=new AbortController();
  verified.clear();
  if(subs.length){subs=[];save();}
 }
 async function update(p,unsubscribe){
  const args=p.arguments??{},d=p.delivery;
  if(!authorized()||!catalog.some(e=>e.name===p.name)||d?.mode!=='webhook'||
   typeof args!=='object'||Array.isArray(args)||Object.keys(args).length)
   throw error(-32602,'Invalid event or arguments');
  let url;
  try{url=callbackURL(d.url,hosts);}catch{throw error(-32015,'CallbackEndpointError','invalid_url');}
  const id='sub_'+hash(JSON.stringify([principal,url,p.name,{}])).toString('hex');
  const old=subs.find(s=>s.id===id);
  if(unsubscribe){
   epoch++;
   if(old){remove(old);save();}
   return {};
  }
  try{secretBytes(d.secret);}catch{throw error(-32602,'Invalid webhook secret');}
  const ttl=p.ttlMs??day;
  if(!Number.isSafeInteger(ttl)||ttl<1||(!old&&subs.length>=32))throw error(-32602,'Invalid lifetime or subscription limit');
  const next={id,url,name:p.name,secret:d.secret,queue:old?.queue??[]};
  const start=epoch;
  if(!(verified.get(url)>Date.now())){
   const challenge=randomUUID();
   try{
    const r=await postSigned(next,{type:'verification',challenge},transport,lifetime.signal);
    if(r.status<200||r.status>=300||!same(JSON.parse(r.body).challenge,challenge))throw Error();
   }catch(e){throw error(-32015,'CallbackEndpointError',['AbortError','TimeoutError'].includes(e.name)?'timeout':'challenge_failed');}
  }
  if(closed||epoch!==start||!authorized()||(!old&&subs.length>=32)||subs.find(s=>s.id===id)!==old)throw error(-32602,'Subscription changed');
  verified.set(url,Date.now()+300000);
  if(old?.expires>Date.now()){
   if(old.secret!==d.secret){next.previous=old.secret;next.previousUntil=Date.now()+60000;}
   else if(old.previousUntil>Date.now()){next.previous=old.previous;next.previousUntil=old.previousUntil;}
  }
  next.expires=Date.now()+Math.min(day,ttl);
  if(old)remove(old);
  subs.push(next);
  try{save();}catch(e){remove(next);if(old)subs.push(old);throw e;}
  return {id,refreshBefore:new Date(next.expires).toISOString(),cursor:null,truncated:false};
 }
 async function flush(s){
  const item=s.queue[0];
  if(!item||item.due>Date.now()||active.has(s.id))return;
  const controller=new AbortController();
  active.set(s.id,controller);
  try{
   let status=0;
   try{
    callbackURL(s.url,hosts);
    const signal=AbortSignal.any([controller.signal,lifetime.signal,AbortSignal.timeout(Math.max(1,s.expires-Date.now()))]);
    status=(await postSigned(s,item.event,transport,signal)).status;
   }catch{}
   if(closed||!authorized()||!subs.includes(s))return;
   if(status===410)remove(s);
   else if((!status||status===408||status===429||status>=500)&&++item.attempt<6)
    item.due=Date.now()+1000*2**item.attempt;
   else s.queue.shift();
   save();
  }finally{active.delete(s.id);}
 }
 function tick(){
  if(closed)return;
  if(!authorized()){if(subs.length)revoke();return;}
  for(const [url,until] of verified)if(until<=Date.now())verified.delete(url);
  for(const s of subs){
   if(s.expires<=Date.now()||!hosts.includes(new URL(s.url).hostname)){remove(s);save();continue;}
   flush(s).catch(()=>console.error('栖间事件队列保存失败'));
  }
 }
 function publish(name,data){
  if(closed||!authorized())return;
  const targets=subs.filter(s=>s.name===name&&s.expires>Date.now());
  if(!targets.length)return;
  const event={eventId:randomUUID(),name,timestamp:new Date().toISOString(),data,cursor:null};
  for(const sub of targets){
   if(sub.queue.length>=150)sub.queue.splice(1,1);
   sub.queue.push({event,attempt:0,due:0});
  }
  save();
  tick();
 }
 function summary(){
  const live=authorized()?subs.filter(s=>s.expires>Date.now()):[];
  return {subscriptions:live.map(s=>({name:s.name,expires:new Date(s.expires).toISOString(),pending:s.queue.length}))};
 }
 const timer=setInterval(()=>{try{tick();}catch{console.error('栖间事件存储不可用');}},1000).unref();
 return {update,publish,revoke,summary,close(){closed=true;clearInterval(timer);lifetime.abort();}};
}
