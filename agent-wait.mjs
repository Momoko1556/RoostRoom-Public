import {inbox} from './room.mjs';

// Only expose the bound conversation. Automatic actions still allow a text reply.
export function feedback(state,source,after){
 const history=inbox(state,source);
 const start=after?history.findIndex(e=>e.id===after):-1;
 const replied=new Set(state.messages.map(m=>m.replyTo));
 const events=history.slice(start+1)
  .filter(e=>!replied.has(e.id)&&e.wake!=='pending'&&(!e.response||e.response.auto))
  .map(({id,kind,text,spot,action,at,response})=>({id,kind,text,spot,action,at,
   ...(response?{automatic:true,status:response.status,feedbackRequested:true,...(response.decidedBy?{decidedBy:response.decidedBy}:{})}:{})}));
 return {events,cursor:history.at(-1)?.id??null,...(after&&start<0?{cursorExpired:true}:{})};
}

export function createWaiters(read,json,onChange=()=>{}){
 const pending=new Map();
 // Only actual in-flight long polls for the presently bound identity count.
 // Do not persist presence or count a connection that has already returned.
 const active=()=>{const b=read().binding;return !!b&&[...pending.values()].some(source=>
  ['adapter','thread','agent'].every(k=>source[k]===b[k]));};
 function wait(res,source){
  const ms=Number(source.timeoutMs??20000);
  if(!Number.isInteger(ms)||ms<100||ms>25000)throw Error('等待时间应为 100 到 25000 毫秒');
  if(pending.size>=16)return json(res,429,{error:'等待请求过多'});
  // Reject mismatched identity, immediate feedback and expired cursors before
  // registering an active listener; they do not actually wait for an event.
  let first;
  try{first=feedback(read(),source,source.after);}
  catch(e){return json(res,403,{error:e.message});}
  if(first.events.length||first.cursorExpired)return json(res,200,{...first,timedOut:false});
  let timer;
  function clear(){clearTimeout(timer);if(pending.delete(check))onChange();}
  function check(timedOut=false){
   try{
    const data=feedback(read(),source,source.after);
    if(!timedOut&&!data.events.length&&!data.cursorExpired)return;
    clear();
    json(res,200,{...data,timedOut:timedOut&&!data.events.length});
   }catch(e){clear();json(res,403,{error:e.message});}
  }
  res.once('close',clear);
  pending.set(check,source);
  timer=setTimeout(()=>check(true),ms);
  onChange();
 }
 return {wait,active,notify(){for(const check of pending.keys())check();}};
}
