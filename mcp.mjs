// Local stdio MCP. The host fixes the room identity at process startup.
import {readFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {moveProperties,agentTools,createAgentCalls} from './agent-tools.mjs';
const dedicated=process.argv[2]==='--agent';
const [adapter,thread,agent]=process.argv.slice(dedicated?3:2);
if(!adapter||!thread||!agent){console.error('Usage: node mcp.mjs [--agent] <adapter> <thread> <agent>');process.exit(2);}
const binding={adapter,thread,agent};
const origin='http://127.0.0.1:'+(process.env.ROOST_PORT||4196);
const key=(await readFile(join(process.env.ROOST_DATA||fileURLToPath(new URL('./data/',import.meta.url)),'bridge.key'),'utf8')).trim();
const props={type:'object',properties:{}};
const schema=(properties,required)=>({type:'object',properties,required,additionalProperties:false});
const legacy=[
 {name:'room_state',description:'Read the current authorized local room for the bound conversation.',inputSchema:props},
 {name:'room_inbox',description:'Read user chat and invitations queued for this exact Agent conversation. Reply to a pending item by its id.',inputSchema:props},
 {name:'room_move',description:'Ask the local avatar to walk to a room object. A real work task has priority.',inputSchema:schema(moveProperties,['spot'])},
 {name:'room_say',description:'Display your explicit reply in the room; this does not mirror the entire platform chat. Supply replyTo, the room event id, to deduplicate replies.',inputSchema:schema({text:{type:'string',minLength:1,maxLength:500},replyTo:{type:'string',maxLength:96}},['text'])}
];
const tools=dedicated?agentTools():legacy;
const agentCalls=dedicated?createAgentCalls(tools,api,binding):null;
async function api(path,body,signal){
 const response=await fetch(origin+path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:body&&JSON.stringify(body),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(3500)});
 const value=await response.json();if(!response.ok)throw new Error(value.error);return value;
}
const box=(value,isError=false)=>({content:[{type:'text',text:typeof value==='string'?value:JSON.stringify(value)}],...(isError&&{isError:true})});
let initialized=false;
async function handle(m,signal){
 if(m.method==='initialize'){
  return {protocolVersion:['2024-11-05','2025-03-26','2025-06-18','2025-11-25'].includes(m.params?.protocolVersion)?m.params.protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:dedicated?'roostroom-agent':'roostroom-local',version:'0.9.6'}};
 }
 if(m.method==='notifications/initialized'){initialized=true;return {};}
 if(m.method==='ping')return {};
 if(!initialized)throw Object.assign(new Error('Not initialized'),{code:-32002});
 if(m.method==='tools/list')return {tools};
 if(m.method!=='tools/call')throw Object.assign(new Error('Method not found'),{code:-32601});
 const name=m.params?.name, a=m.params?.arguments??{};
 try{
  if(dedicated)return box(await agentCalls.call(name,a,signal));
  const feed=()=>api('/api/inbox?'+new URLSearchParams(binding));
  if(name==='room_inbox')return box(await feed());
  // Check binding before state exposure, even for a locally authorized host.
  await feed();
  if(name==='room_state'){
   const r=await api('/api/state');
   return box({activity:r.activity,avatar:r.avatar,avatarAction:r.avatarAction,avatarWaitingFor:r.avatarWaitingFor,avatarQueuedFor:r.avatarQueuedFor,needs:r.needs,room:{name:r.room.name},work:r.job?.phase??null,cat:r.cat??null});
  }
  const opts=name==='room_move'?{kind:'intent',spot:a.spot,action:a.action,duration:a.duration,inviteId:a.inviteId}:name==='room_say'?{kind:'reply',text:a.text,replyTo:a.replyTo}:null;
  if(!opts)throw new Error('Unknown tool');
  const result=await api('/api/event',{id:randomUUID(),...binding,...opts});
  return box({ok:true,avatar:result.state.avatar,avatarAction:result.state.avatarAction,avatarWaitingFor:result.state.avatarWaitingFor,avatarQueuedFor:result.state.avatarQueuedFor,activity:result.state.activity,cat:result.state.cat??null});
 }catch(e){return box(e.message,true);}
}
const waits=new Map();
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
 let m;try{m=JSON.parse(line);if(m?.jsonrpc!=='2.0')continue;
 if(m.method==='notifications/cancelled'){waits.get(m.params?.requestId)?.abort();continue;}
 if(!Object.hasOwn(m,'id')&&m.method!=='notifications/initialized')continue;
 // A long wait must not block ping, work_end or other room calls.
 if(dedicated&&m.method==='tools/call'&&m.params?.name==='wait_event'){
  const controller=new AbortController();
  if(waits.has(m.id))throw Error('重复请求 ID');
  waits.set(m.id,controller);
  handle(m,controller.signal).then(result=>{
   if(!controller.signal.aborted)console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result}));
  }).catch(e=>console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,error:{code:e.code??-32603,message:e.message}})))
   .finally(()=>waits.delete(m.id));
  continue;
 }
 const result=await handle(m);if(Object.hasOwn(m,'id'))console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,result}));
 }catch(e){if(m&&Object.hasOwn(m,'id'))console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,error:{code:e.code??-32603,message:e.message}}));}
}

for(const controller of waits.values())controller.abort();
agentCalls?.stop();
