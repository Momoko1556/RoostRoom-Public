export const prefKey='roostroom.music.v1';
export function musicPreferences(raw){
 let p;try{p=JSON.parse(raw??'null');}catch{}
 const volume=typeof p?.volume==='number'&&Number.isFinite(p.volume)?Math.max(0,Math.min(1,p.volume)):.18;
 return {wanted:typeof p?.wanted==='boolean'?p.wanted:true,volume};
}
export function installMusic({audio,button,volume,status,storage,activationRoot}){
 let pref;try{pref=musicPreferences(storage?.getItem(prefKey));}catch{pref=musicPreferences(null);}
 audio.volume=pref.volume;audio.loop=true;volume.value=String(Math.round(pref.volume*100));
 const save=()=>{try{storage?.setItem(prefKey,JSON.stringify(pref));}catch{}};
 let request=0,waitingForGesture=false;
 function show(text,active=false){
  status.textContent=text;button.textContent=active?'暂停':'播放';button.setAttribute('aria-label',active?'暂停背景音乐':'播放背景音乐');
  button.setAttribute('aria-pressed',String(active));
 }
 function idle(){show('已暂停');}
 function missing(){waitingForGesture=false;show('音乐文件不可用');}
 async function start(user=false){
  waitingForGesture=false;
  const ticket=++request;
  if(audio.error&&user)audio.load();
  show('正在加载…',true);
  try{await audio.play();}
  catch(error){if(ticket!==request)return;if(error?.name==='NotAllowedError'){waitingForGesture=pref.wanted;show('点击启用音乐');}else missing();}
 }
 audio.addEventListener('playing',()=>show('正在播放',true));
 audio.addEventListener('waiting',()=>{if(!audio.paused)show('正在缓冲…',true);});
 audio.addEventListener('pause',()=>(audio.error||status.textContent==='音乐文件不可用')?missing():waitingForGesture?show('点击启用音乐'):idle());
 audio.addEventListener('error',()=>{request++;missing();});
 button.addEventListener('click',()=>{
  // A pending play() can be paused without falsely implying audio has begun.
  if(!audio.paused){request++;waitingForGesture=false;pref.wanted=false;save();audio.pause();idle();}
  else{pref.wanted=true;save();void start(true);}
 });
 // Browser autoplay policy may require a real gesture. Retry from that native
 // event only, without consuming its ordinary room action or changing volume.
 function activate(event){
  if(!event.isTrusted||!waitingForGesture||!pref.wanted||audio.error||!audio.paused)return;
  if(event.target===button||button.contains?.(event.target))return;
  if(event.type==='keydown'&&(event.repeat||event.ctrlKey||event.altKey||event.metaKey||['Shift','Control','Alt','Meta','Escape'].includes(event.key)))return;
  void start();
 }
 activationRoot?.addEventListener('click',activate,true);
 activationRoot?.addEventListener('keydown',activate,true);
 volume.addEventListener('input',()=>{
  pref.volume=Math.max(0,Math.min(1,Number(volume.value)/100));audio.volume=pref.volume;save();
 });
 show('未播放');
 if(pref.wanted)void start();
 return {get preferences(){return {...pref};}};
}
if(typeof document!=='undefined'){
 const audio=document.getElementById('room-music');
 if(audio){
  let storage;try{storage=globalThis.localStorage;}catch{}
  installMusic({audio,button:document.getElementById('music-toggle'),volume:document.getElementById('music-volume'),status:document.getElementById('music-status'),storage,activationRoot:document});
 }
}