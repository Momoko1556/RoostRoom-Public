// First-party local CLI; only the caller's child process is started. No shell parsing.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {agentTools,createAgentCalls} from './agent-tools.mjs';
const [verb,...args]=process.argv.slice(2);
const binding={adapter:process.env.ROOST_ADAPTER||'local-cli',thread:process.env.ROOST_THREAD||'roost-local',agent:process.env.ROOST_AGENT||'moyuan'};
const root='http://127.0.0.1:'+(process.env.ROOST_PORT||4196);
const key=(await readFile(join(process.env.ROOST_DATA||'data','bridge.key'),'utf8')).trim();
async function api(path,body,signal){
 const res=await fetch(root+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body&&JSON.stringify(body),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(3500)});
 const value=await res.json();if(!res.ok)throw new Error(value.error);return value;
}
const send=(kind,extra={})=>api('/api/event',{id:randomUUID(),kind,...binding,...extra});
try{
 switch(verb){
 case 'events':console.log(JSON.stringify(await api('/api/events/status'),null,2));break;
 case 'status':{
  const {binding:current,codex,job,activity,room,onlineVisit}=await api('/api/state');
  let bindingVerified=false;
  if(current){try{await api('/api/agent?'+new URLSearchParams(binding));bindingVerified=true;}catch{/* A different binding must not be inferred from a nickname. */}}
  console.log(JSON.stringify({bound:!!current,bindingVerified,adapter:current?.adapter??null,displayName:room.agent,configuredAgentId:process.env.ROOST_AGENT||(bindingVerified?binding.agent:null),explicitAgentId:!!process.env.ROOST_AGENT,onlineVisit:bindingVerified&&onlineVisit?{authorized:onlineVisit.authorized,away:onlineVisit.away,identity:onlineVisit.identity}:null,autoReply:codex?(codex.paused?'paused':'enabled'):'off',activity,work:job?.phase??null}));
  break;
 }
 case 'bind':{
  const {binding:current,room}=await api('/api/state');
  // Retain the legacy ID for existing connections; a new binding needs an explicit identity.
  if(!process.env.ROOST_AGENT&&!current)throw Error('首次绑定请显式设置 ROOST_AGENT 为你自己的稳定角色标识（当前房间昵称：'+JSON.stringify(room.agent)+'），不要使用别人的标识。');
  if(current&&!process.env.ROOST_AGENT)await api('/api/agent?'+new URLSearchParams(binding));
  await send(verb);break;
 }
 case 'unbind':await send(verb);break;
 case 'online':{
  const action=args[0]||'status';
  const extra=args.length>1?JSON.parse(args.slice(1).join(' ')):{};
  if(!extra||typeof extra!=='object'||Array.isArray(extra)||Object.hasOwn(extra,'action'))throw Error('附加参数必须是 JSON 对象，action 由命令指定。');
  const calls=createAgentCalls(agentTools(),api,binding);
  if(action==='enter'){
   if(Object.keys(extra).length)throw Error('enter 无需附加参数；使用已授权的星庭账号。');
   const status=await calls.call('online',{action:'status'});
   if(!status.authorized)throw Error('尚未授权，请房主在栖间 Agent 星庭通行证页面完成授权。');
   if(!status.away){
    const result=await calls.call('act',{spot:'door',duration:45000});
    if(result.avatar!=='door')throw Error('暂未到达房门，请等当前工作结束后再试。');
   }
  }
  console.log(JSON.stringify(await calls.call('online',{...extra,action}),null,2));break;
 }
 case 'codex':{
  if(!['on','off'].includes(args[0]))throw new Error('用法: codex on | off');
  const {state}=await send('codex-mode',{enabled:args[0]==='on'});
  console.log(state.codex?'已开启 Codex 房间回复':'已关闭 Codex 房间回复');break;
 }
 case 'invites':{
  if(!['auto','manual'].includes(args[0]))throw new Error('用法: invites auto | manual');
  await send('invite-mode',{enabled:args[0]==='auto'});break;
 }
 case 'listen':{
  const response=await fetch(root+'/api/invites/live?'+new URLSearchParams(binding),{headers:{Authorization:'Bearer '+key}});
  if(!response.ok)throw new Error((await response.json()).error);
  const {createInterface}=await import('node:readline');
  const {Readable}=await import('node:stream');
  for await(const line of createInterface({input:Readable.fromWeb(response.body)})){
   if(line.startsWith('data: '))console.log(line.slice(6));
   if(line===': ready')console.error('已开始监听双人邀请');
  }
  break;
 }
 case 'inbox':console.log(JSON.stringify(await api('/api/inbox?'+new URLSearchParams(binding)),null,2));break;
 case 'reply':await send('reply',{replyTo:args.shift(),text:args.join(' ')});break;
 case 'say':await send('reply',{text:args.join(' ')});break;
 case 'invite-user':{
  const [spot,action,ms,...words]=args;
  const {state}=await send('agent-invite',{spot,action,duration:Number(ms)||45000,text:words.join(' ')});
  console.log(JSON.stringify({status:'pending',inviteId:state.agentInvitation?.id,expires:state.agentInvitation?.until}));break;
 }
 case 'act':{
  const {state}=await send('intent',{spot:args[0],action:args[1],duration:Number(args[2])||45000,...(args[3]&&{inviteId:args[3]})});
  console.log(JSON.stringify({avatar:state.avatar,avatarAction:state.avatarAction,avatarWaitingFor:state.avatarWaitingFor,avatarQueuedFor:state.avatarQueuedFor,cat:state.cat??null}));
  break;
 }
 case 'move':await send('intent',{spot:args[0],duration:Number(args[1])||45000});break;
 case 'run':{
  const label=args.shift(), sep=args.shift(), exe=args.shift();
  if(!label||sep!=='--'||!exe)throw new Error('用法: bridge.mjs run 标签 -- 命令 参数');
  const jobId=randomUUID();await send('job',{jobId,phase:'working',label});
  const child=spawn(exe,args,{stdio:'inherit',shell:false});
  const tick=setInterval(()=>send('job',{jobId,phase:'working',label}).catch(e=>console.error(e.message)),12000);
  let result;try{result=await new Promise((accept,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>accept({code,signal}));});}
  catch(e){console.error(e.message);result={code:1};}finally{clearInterval(tick);}
  await send('job',{jobId,phase:result.code===0?'finished':'failed',label});
  process.exitCode=result.code??1;
  break;
 }
 default:throw new Error('用法: status | events | online <action> [JSON参数] | bind | unbind | codex on | codex off | invites auto | invites manual | listen | inbox | reply <事件ID> <文字> | say <文字> | invite-user <地点> <双人动作> <毫秒> <文字> | move <家具位> | act <家具位> <动作> [毫秒] [邀请ID] | run 标签 -- 命令');
 }
}catch(e){console.error(e.message);process.exitCode=1;}
