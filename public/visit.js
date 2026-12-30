import {normalizeSkin} from './skins.js';
import {normalizeCast} from './character-profiles.js';
const locations=new Set(['desk','window','sofa','bed','bedroom','lamp','fridge','tv','tea','door']);
const ttl=5*60*1000;
const bytes=new TextEncoder();
const pack=x=>btoa(String.fromCharCode(...bytes.encode(JSON.stringify(x))));
const unpack=x=>{
 if(typeof x!=='string'||x.trim().length>35000)throw new Error('配对码无效');
 return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(x.trim()),v=>v.charCodeAt(0))));
};
const clean=(s,n)=>typeof s==='string'?s.slice(0,n):'';
const art=s=>typeof s==='string'&&s.length<=360000&&/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(s)?s:'';
export function visible(s,includeArt){
 const r=s.room;
 return {room:{name:clean(r.name,26),agent:clean(r.agent,26),owner:clean(r.owner,26),theme:['winter','dawn','rain'].includes(r.theme)?r.theme:'winter',skin:normalizeSkin(r.skin),agentCast:normalizeCast(r.agentCast,'agent'),ownerCast:normalizeCast(r.ownerCast,'owner'),art:includeArt?art(r.art):''},
 fixtures:{tv:s.fixtures?.tv===true,lamp:s.fixtures?.lamp!==false},
 avatar:locations.has(s.avatar)?s.avatar:'window',host:locations.has(s.host??s.player)?(s.host??s.player):'door'};
}
async function gather(pc){
 if(pc.iceGatheringState==='complete')return;
 await new Promise(resolve=>{
  function done(){clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();}
  function check(){if(pc.iceGatheringState==='complete')done();}
  const timer=setTimeout(done,4200);pc.addEventListener('icegatheringstatechange',check);
 });
}
export function visiting({read,receive,onPosition,note,end}){
 let pc=null,channel=null,mode=null,admitted=false,pass='',expires=0;
 let parts=[],total=0, last='',guest='door',joined=false, shareArt=false, guard=0;
 function close(say=true){
  const had=!!pc;guard++;if(channel)channel.close();if(pc)pc.close();
  pc=channel=null;mode=null;admitted=joined=false;pass='';expires=0;parts=[];total=0;last='';guest='door';
  if(had){end();if(say)note('串门已结束。');}
 }
 function init(stun,role){
  close(false);mode=role;
  const urls=clean(stun,160).trim();if(urls&&!/^stuns?:[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(urls))throw new Error('请输入正确的 STUN 地址');
  pc=new RTCPeerConnection({iceServers:urls?[{urls}]:[]});
  const peer=pc, round=guard;
  peer.onconnectionstatechange=()=>{
   if(peer!==pc||round!==guard)return;
   if(['failed','closed'].includes(peer.connectionState)){close(false);note('连接未建立或已结束。网络不支持直连时，此版本不会自动中转。');}
   else if(peer.connectionState==='disconnected')note('连接暂时中断。');
  };
  return peer;
 }
 function transmit(obj){
  if(channel?.readyState==='open'&&channel.bufferedAmount<600000)channel.send(JSON.stringify(obj));
 }
 function snapshot(){
  if(mode!=='host'||!admitted)return;
  const snap=visible(read(),shareArt), stateKey=JSON.stringify(snap);
  if(last===stateKey||channel?.readyState!=='open'||channel.bufferedAmount>600000)return;
  // Small bounded messages keep custom artwork from hitting DataChannel message size limits.
  last=stateKey;const {art:img,...rest}=snap.room;
  const n=Math.ceil(img.length/7000);transmit({type:'room',data:{...snap,room:rest},n});
  for(let i=0;i<n;i++)transmit({type:'art',i,data:img.slice(i*7000,(i+1)*7000)});
 }
 function install(c){
  channel=c;
  c.onopen=()=>{if(c!==channel)return;if(mode==='guest')transmit({type:'knock',pass});else note('通道已建立，等待访客验票。');};
  c.onclose=()=>{if(c===channel)close();};
  c.onmessage=e=>{
   if(c!==channel||typeof e.data!=='string'||e.data.length>10000)return;
   try{
    const m=JSON.parse(e.data);
    if(mode==='host'){
     if(m.type==='knock'&&!admitted&&!joined&&m.pass===pass&&Date.now()<=expires){
      admitted=true;joined=true;note('访客已进门。只展示布置，不共享私聊或工作资料。');snapshot();onPosition(guest);
     }else if(m.type==='pos'&&admitted&&locations.has(m.pos)){guest=m.pos;onPosition(guest);}
    }else if(mode==='guest'){
     if(m.type==='room'){
      if(!m.data?.room||!Number.isInteger(m.n)||m.n<0||m.n>52)return;
      const s=visible({ ...m.data,room:{...m.data.room,art:''}},false);
      parts=[];total=m.n;guest=locations.has(guest)?guest:'door';
      receive(s,guest);note('已进入对方房间。这里不会修改房主存档。');
      // Store the sanitized base for the eventual image.
      c.roost=s;
     }
     if(m.type==='art'&&total>0&&m.i===parts.length&&typeof m.data==='string'&&m.data.length<=7000){
      parts.push(m.data);if(parts.length===total&&c.roost){
       c.roost.room.art=art(parts.join(''));receive(c.roost,guest);parts=[];total=0;
      }
     }
    }
   }catch{}
  };
 }
 return {mode:()=>mode,snapshot,close,
  async offer(stun,showArt){
   const peer=init(stun,'host');shareArt=showArt===true;pass=crypto.randomUUID();expires=Date.now()+ttl;
   install(peer.createDataChannel('roost-visit'));await peer.setLocalDescription(await peer.createOffer());await gather(peer);
   if(peer!==pc)throw new Error('房间已关闭');
   if(!/a=candidate:/m.test(peer.localDescription?.sdp??'')){close(false);throw new Error('当前网络未找到可用直连路径；请检查网络或填写获准的 STUN 地址。');}
   note('把邀请码私发给朋友，再粘贴对方的回执。五分钟内有效。');
   return pack({v:1,pass,expires,sdp:peer.localDescription.toJSON()});
  },
  async accept(code,stun){
   const offer=unpack(code);if(offer.v!==1||offer.sdp?.type!=='offer'||typeof offer.pass!=='string'||offer.pass.length!==36||!Number.isFinite(offer.expires)||offer.expires<Date.now()||offer.expires>Date.now()+ttl+30000)throw new Error('邀请码不正确或过期');
   const peer=init(stun,'guest');pass=offer.pass;expires=offer.expires;
   peer.ondatachannel=e=>{if(peer===pc&&!channel&&e.channel.label==='roost-visit')install(e.channel);else e.channel.close();};
   await peer.setRemoteDescription(offer.sdp);await peer.setLocalDescription(await peer.createAnswer());await gather(peer);
   if(peer!==pc)throw new Error('房间已关闭');
   if(!/a=candidate:/m.test(peer.localDescription?.sdp??'')){close(false);throw new Error('当前网络未找到可用直连路径；请检查网络或填写获准的 STUN 地址。');}
   note('把回执私发房主，等待房主确认。');
   return pack({v:1,pass,sdp:peer.localDescription.toJSON()});
  },
  async confirm(code){
   const answer=unpack(code);
   if(mode!=='host'||!pc||admitted||Date.now()>expires||answer.v!==1||answer.pass!==pass||answer.sdp?.type!=='answer')throw new Error('回执不匹配或邀请已过期');
   await pc.setRemoteDescription(answer.sdp);note('等待建立连接…');
  },
  move(pos){if(mode!=='guest'||channel?.readyState!=='open'||!channel.roost||!locations.has(pos))return false;
   guest=pos;transmit({type:'pos',pos});receive(channel.roost,guest);return true;
  }
 };
}
