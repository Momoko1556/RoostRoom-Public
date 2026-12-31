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

export function createWaiters(read,json,onChange=()=>{},{graceMs=15000,now=Date.now}={}){
 const pending=new Map();
 const identity=b=>b?JSON.stringify([b.adapter,b.thread,b.agent]):null;
 let bound=identity(read().binding),renewUntil=0,renewTimer;
 function resetRenew(){clearTimeout(renewTimer);renewUntil=0;}
 function sync(){const next=identity(read().binding);if(next!==bound){bound=next;resetRenew();}return bound;}
 function active(){const current=sync();return !!current&&[...pending.values()].some(source=>identity(source)===current);}
 // A completed authorized wait is briefly eligible for the next call. Never
 // treat an old binding, an explicit abort, or an ordinary status poll as a listener.
 function renew(source){if(!sync()||identity(source)!==bound)return;resetRenew();renewUntil=now()+graceMs;renewTimer=setTimeout(()=>{renewUntil=0;onChange();},graceMs);renewTimer.unref?.();}
 function status(){return active()?'waiting':bound&&renewUntil>now()?'renewing':'idle';}
 function wait(res,source){
  const ms=Number(source.timeoutMs??20000);
  if(!Number.isInteger(ms)||ms<100||ms>25000)throw Error('等待时间应为 100 到 25000 毫秒');
  if(pending.size>=16)return json(res,429,{error:'等待请求过多'});
  let first;
  try{first=feedback(read(),source,source.after);}
  catch(e){return json(res,403,{error:e.message});}
  if(first.events.length||first.cursorExpired){renew(source);onChange();return json(res,200,{...first,timedOut:false});}
  let timer;
  function clear(completed=false){
   clearTimeout(timer);
   if(!pending.delete(check))return;
   if(completed)renew(source);else if(sync()&&identity(source)===bound&&!active())resetRenew();
   onChange();
  }
  function check(timedOut=false){
   try{
    const data=feedback(read(),source,source.after);
    if(!timedOut&&!data.events.length&&!data.cursorExpired)return;
    clear(true);
    json(res,200,{...data,timedOut:timedOut&&!data.events.length});
   }catch(e){clear();json(res,403,{error:e.message});}
  }
  res.once('close',()=>clear());
  sync();resetRenew();pending.set(check,source);
  timer=setTimeout(()=>check(true),ms);
  onChange();
 }
 return {wait,active,status,notify(){sync();for(const check of pending.keys())check();},close(){resetRenew();}};
}
