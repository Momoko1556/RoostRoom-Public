import {createEvents,catalog} from './mcp-events.mjs';
import {same} from './mcp-webhook.mjs';
import {agentTools,createAgentCalls} from './agent-tools.mjs';

export function eventConfig(env=process.env){
 if(!env.ROOST_MCP_TOKEN)return null;
 return {token:env.ROOST_MCP_TOKEN,hosts:(env.ROOST_CALLBACK_HOSTS||'').split(',').map(h=>h.trim().toLowerCase()).filter(Boolean),
  binding:{adapter:env.ROOST_ADAPTER,thread:env.ROOST_THREAD,agent:env.ROOST_AGENT||'moyuan'}};
}

export function createHttpMcp({config,data,read,api}){
 const {binding,token,hosts}=config;
 if(!binding.adapter||!binding.thread||!binding.agent||!hosts.length||!/^[-a-zA-Z0-9_]{43,128}$/.test(token))
  throw Error('请配置独立的 MCP 令牌、回调主机名及会话身份');
 // A remote grant must not silently regain authority after a rebind. Opt-in only.
 const matches=()=>Object.keys(binding).every(k=>read().binding?.[k]===binding[k]);
 let seenBinding=matches(),revoked=false;
 const authorized=()=>!revoked&&matches();
 const events=createEvents({...config,data,authorized});
 const tools=agentTools();
 const calls=createAgentCalls(tools,api,binding);
 function publish(name,payload){
  try{events.publish(name,payload);}catch{console.error('栖间事件存储不可用');}
 }
 let arrival=0;
 const lows=new Set();
 function observe(){
  for(const [need,value] of Object.entries(read().needs)){
   if(value>60)lows.delete(need);
   if(value<=55&&!lows.has(need)){
    lows.add(need);
    publish('room.needs_low',{need,value:Math.round(value)});
   }
  }
 }
 function change(entry){
  if(!authorized()){if(config.revokeAfterUnbind&&seenBinding)revoked=true;events.revoke();calls.stop();return;}
  seenBinding=true;
  if(!entry||entry.wake==='pending')return;
  if(entry.kind==='chat'||entry.kind==='invite')
   publish(entry.kind==='chat'?'room.message':'room.invitation',{id:entry.id});
 }
 const versions=['2025-11-25','2025-06-18','2025-03-26'];
 async function dispatch(method,p,signal){
  if(method==='initialize')return {
   protocolVersion:versions.includes(p.protocolVersion)?p.protocolVersion:versions[0],
   capabilities:{tools:{},events:{}},serverInfo:{name:'roostroom-agent',version:'0.9.6'}};
  if(method==='ping')return {};
  if(!authorized())throw Object.assign(Error('房间未绑定此连接'),{code:-32002});
  if(method==='tools/list')return {tools};
  if(method==='tools/call'){
   try{
    const result=await calls.call(p.name,p.arguments??{},p.name==='wait_event'?signal:undefined);
    if(p.name==='status')result.events=events.summary();
    return {content:[{type:'text',text:JSON.stringify(result)}]};
   }catch(e){return {isError:true,content:[{type:'text',text:e.message}]};}
  }
  if(method==='events/list')return {events:catalog};
  if(method==='events/subscribe'||method==='events/unsubscribe')return events.update(p,method==='events/unsubscribe');
  throw Object.assign(Error('Method not found'),{code:-32601});
 }
 async function http(req,res,readJson,json){
  if(!same(req.headers.authorization,'Bearer '+token)){
   res.setHeader('WWW-Authenticate','Bearer');
   return json(res,401,{error:'Unauthorized'});
  }
  if(req.method!=='POST'){res.setHeader('Allow','POST');return json(res,405,{});}
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return json(res,415,{});
  let msg;
  try{msg=await readJson(req);}catch{return json(res,400,{jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});}
  if(msg?.jsonrpc!=='2.0'||typeof msg.method!=='string')return json(res,400,{jsonrpc:'2.0',id:null,error:{code:-32600,message:'Invalid request'}});
  if(!Object.hasOwn(msg,'id')){res.writeHead(202);res.end();return;}
  const controller=new AbortController();
  res.once('close',()=>controller.abort());
  const envelope={jsonrpc:'2.0',id:msg.id};
  try{return json(res,200,{...envelope,result:await dispatch(msg.method,msg.params??{},controller.signal)});}
  catch(e){
   const error=Number.isInteger(e.code)?{code:e.code,message:e.message,data:e.data}:{code:-32603,message:'Internal error'};
   return json(res,200,{...envelope,error});
  }
 }
 return {http,observe,change,summary:events.summary,arrive(){
  if(Date.now()-arrival>30000){arrival=Date.now();publish('room.arrival',{});}
 },close(){calls.stop();events.close();}};
}
