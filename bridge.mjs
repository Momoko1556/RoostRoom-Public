// First-party local CLI; only the caller's child process is started. No shell parsing.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
const [verb,...args]=process.argv.slice(2);
const binding={adapter:process.env.ROOST_ADAPTER||'local-cli',thread:process.env.ROOST_THREAD||'roost-local',agent:process.env.ROOST_AGENT||'moyuan'};
const root='http://127.0.0.1:'+(process.env.ROOST_PORT||4196);
const key=(await readFile(join(process.env.ROOST_DATA||'data','bridge.key'),'utf8')).trim();
async function api(path,body){
 const res=await fetch(root+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body&&JSON.stringify(body),signal:AbortSignal.timeout(3500)});
 const value=await res.json();if(!res.ok)throw new Error(value.error);return value;
}
const send=(kind,extra={})=>api('/api/event',{id:randomUUID(),kind,...binding,...extra});
try{
 switch(verb){
 case 'events':console.log(JSON.stringify(await api('/api/events/status'),null,2));break;
 case 'status':{
  const {binding:current,codex,job,activity}=await api('/api/state');
  console.log(JSON.stringify({bound:!!current,adapter:current?.adapter??null,autoReply:codex?(codex.paused?'paused':'enabled'):'off',activity,work:job?.phase??null}));
  break;
 }
 case 'bind':case 'unbind':await send(verb);break;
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
 default:throw new Error('用法: status | events | bind | unbind | codex on | codex off | invites auto | invites manual | listen | inbox | reply <事件ID> <文字> | say <文字> | invite-user <地点> <双人动作> <毫秒> <文字> | move <家具位> | act <家具位> <动作> [毫秒] [邀请ID] | run 标签 -- 命令');
 }
}catch(e){console.error(e.message);process.exitCode=1;}
