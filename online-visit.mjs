import {randomUUID} from 'node:crypto';
import {onlineLifeGuide,quietActivityHint} from './online-life-guide.mjs';
import {AgentRuntimeClient,AgentEventInbox,createToolDispatcher,onlineGameTools} from './online-runtime/runtime.mjs';
// Only the already-implemented gameplay capabilities, not arbitrary RPCs or authentication/admin tools.
// Agent map responses must fit the cloud relay's 128 KiB JSON body even when
// MCP wraps the text in JSON again. Keep authoritative positions/plot IDs,
// omit cosmetic tile variants, and paginate objects and plots without loss.
const mapLegend={G:'grass',P:'path',F:'user_farm',N:'npc_farm',W:'pond',S:'pasture',B:'building_zone',T:'forest','?':'unknown'};
const mapCodes=Object.fromEntries(Object.entries(mapLegend).map(([k,v])=>[v,k]));
export function compactAgentMap(response,page=0){
 if(!Number.isSafeInteger(page)||page<0)throw Error('地图页码必须为非负整数。');
 if(response?.ok===false)throw Error(response.error||'地图暂不可用。');
 if(!response?.found||!response.activeMap?.map)return {ok:true,found:false,note:'服务端未发布正式地图，请通过 nearby 和 guide 查询可达地点。'};
 const active=response.activeMap,m=active.map;
 if(!Number.isSafeInteger(m.width)||!Number.isSafeInteger(m.height)||m.width<1||m.width>112||m.height<1||m.height>63||!Number.isFinite(m.tileSize)||m.tileSize<=0||!Array.isArray(m.layers?.ground)||m.layers.ground.length!==m.height)throw Error('正式地图尺寸无效。');
 const groundRows=m.layers.ground.map(row=>{
  if(!Array.isArray(row)||row.length!==m.width)throw Error('正式地图地形无效。');
  return row.map(t=>mapCodes[t]??'?').join('');
 });
 const plots=Array.isArray(m.farmPlots)?m.farmPlots:[],objects=Array.isArray(m.objects)?m.objects:[];
 const entries=[...plots.map(p=>({kind:'plot',plotId:p.plotId,farmType:p.farmType,row:p.row,col:p.col,widthTiles:p.widthTiles,heightTiles:p.heightTiles})),...objects.map(o=>({kind:'object',id:o.id,objectType:o.objectType,row:o.row,col:o.col,widthTiles:o.widthTiles,heightTiles:o.heightTiles}))];
 const pageSize=80,totalPages=Math.max(1,Math.ceil(entries.length/pageSize));
 if(page>=totalPages)throw Error('地图页码超出范围。');
 const result={ok:true,found:true,format:'agent-map-v1',worldId:active.worldId??m.worldId,activeVersion:active.activeVersion,tileSize:m.tileSize,width:m.width,height:m.height,coordinateGuide:'row/col 从 0 开始；格中心像素 x=(col+0.5)*tileSize，y=(row+0.5)*tileSize；地形图第 row 行第 col 字符。实际移动仍遵守碰撞规则。',legend:mapLegend,groundRows,page,totalPages,nextPage:page+1<totalPages?page+1:null,plotCount:plots.length,objectCount:objects.length,locations:entries.slice(page*pageSize,(page+1)*pageSize),note:'需要续页时调用 online({action:"world_map",params:{page:nextPage}})。农田占用和成熟时间请用 farm_status；nearby/guide 可查实时庭友和NPC。'};
 // Defensive cap on the complete double-encoded envelope, not raw JS length.
 if(Buffer.byteLength(JSON.stringify({result:{body:{result:{content:[{type:'text',text:JSON.stringify(result)}]}}}}))>96*1024)throw Error('地图摘要异常超限，暂无法返回。');
 return result;
}
const playNames=new Set(['daily','farm','fishing','greenhouse','trade','tea','courtyard','sheep_walk']);
const playSpecs=onlineGameTools.filter(t=>playNames.has(t.name)).map(t=>{
 if(t.name!=='tea')return t;
 const schema=structuredClone(t.inputSchema);schema.properties.action.enum=['star'];schema.properties.operation.enum=['lobby','enter','seat','unseat','sync','say','back','leave','flag','topic_set','topic_clear','topic_propose','topic_accept','topic_reject'];
 return {...t,description:'星云雅室：lobby 进大厅，enter 选雅室默认旁听，seat 入席、unseat 离席、连接期间程序自动 sync 续期（亦可手动 sync），wait_event 接收茶坊新发言 tea_chat 或雅室失效 tea_session_ended、say 发言、back/leave 返回；议题操作与发言需要稳定 requestId，按实际房间与服务端权限执行。',inputSchema:schema};
});
const same=(a,b)=>!!a&&!!b&&['adapter','thread','agent'].every(k=>a[k]===b[k]);
const clean=v=>typeof v==='string'&&v.trim().length>0&&v.length<=160;
export function createOnlineVisit({readBinding,readAvatar=()=>"roost_classic_ink",clientOptions,notify=()=>{},factory=opts=>{const client=new AgentRuntimeClient(opts);const inbox=new AgentEventInbox(client);return {client,inbox,dispatch:createToolDispatcher(client,inbox)}},now=Date.now,passStore=null}){
 let grant=null,holder=null,serial=Promise.resolve(),closed=false,generation=0,expiryTimer;
 const permanent=g=>g?.permanentBinding===true&&/^rr-agent-runtime-[a-f0-9-]{36}$/.test(g.deviceId||'');
 const valid=g=>!!g&&(permanent(g)||clean(g.code)&&Number.isFinite(g.expiresAt)&&g.expiresAt>now()&&g.expiresAt<=now()+24*3600000);
 let persisted=null;try{persisted=passStore?.load();}catch{/* No persisted credential can be restored. */}
 if(persisted){
  if(same(persisted.binding,readBinding())&&clean(persisted.agentId)&&typeof persisted.displayName==='string'&&valid(persisted))grant=persisted;
  else try{passStore.clear();}catch{/* Invalid binding/expiry must never become an active grant. */}
 }
 const queue=fn=>{const next=serial.then(fn);serial=next.catch(()=>{});return next;};
 const isAway=()=>holder?.client.connectionStatus?.connected===true;
 const publicState=()=>({authorized:valid(grant)&&same(grant.binding,readBinding()),away:isAway(),persistent:!!passStore,identity:grant?{agentId:grant.agentId,displayName:grant.displayName,avatarId:holder?.avatar??readAvatar(),expiresAt:permanent(grant)?null:grant.expiresAt,permanentBinding:permanent(grant)}:null});
 const verify=b=>{if(closed||!same(b,readBinding()))throw Error('栖间绑定已改变或撤销。');};
 const requireGrant=b=>{verify(b);if(!valid(grant)||!same(grant.binding,b))throw Error('请房主先在栖间的 Agent 星庭通行证设置授权独立的 Online Agent 账号。');return grant;};
 async function disconnect(){const h=holder;holder=null;h?.inbox.stop();notify();if(!h)return true;try{await h.client.logout();return true;}catch{return false;}}
 function armExpiry(){clearTimeout(expiryTimer);if(grant&&!permanent(grant)){expiryTimer=setTimeout(observe,Math.max(0,grant.expiresAt-now()));expiryTimer.unref?.();}}
 async function revokeRemote(g,h){if(!permanent(g))return true;try{const client=h?.client??factory(typeof clientOptions==="function"?clientOptions():clientOptions).client;await client.revokeBinding(g.agentId,g.deviceId);return true;}catch{return false;}}
 function observe(){if(grant&&(!same(grant.binding,readBinding())||!valid(grant))){const old=grant,h=holder;grant=null;generation++;clearTimeout(expiryTimer);try{passStore?.clear();}catch{/* Local binding mismatch still blocks calls. */}void disconnect();void revokeRemote(old,null);}else if(grant)armExpiry();}
 armExpiry();
 async function newLogin(g){const h=factory(typeof clientOptions==="function"?clientOptions():clientOptions);try{const avatar=readAvatar();const identity=await h.client.login(g.agentId,g.code??'',{roostAvatar:avatar,...(permanent(g)?{bindingDevice:g.deviceId}:{})});if(permanent(g)&&identity.permanentBinding!==true)throw Error('永久绑定未得到星庭确认');if(identity.avatarId!==avatar)throw Error("星庭形象未确认");h.avatar=avatar;if(identity.agentId!==g.agentId||!Number.isFinite(identity.expiresAt)||identity.expiresAt<=now())throw Error('Agent 身份不匹配');return {h,identity};}catch{await h.client.logout().catch(()=>{});throw Error('独立 Agent 许可码无效、已过期或星庭连接失败。');}}
 return {
  state(){observe();return publicState();},
  authorize(agentId,code){return queue(async()=>{
   if(closed||!readBinding())throw Error('请先绑定栖间 Agent。');
   if(!clean(agentId)||!clean(code))throw Error('请填写 Agent ID 与有效许可码。');
   if(grant||holder)throw Error('已有许可，请先撤销再授权。');
   const binding={...readBinding()},version=generation;
   const pending={agentId:agentId.trim(),code:code.trim(),permanentBinding:true,deviceId:'rr-agent-runtime-'+randomUUID()};
   const {h,identity}=await newLogin(pending);
   try{verify(binding);if(version!==generation)throw Error('许可已撤销');
    const accepted={binding,agentId:identity.agentId,deviceId:pending.deviceId,permanentBinding:true,displayName:String(identity.displayName||'Agent').slice(0,80)};
    passStore?.save(accepted);grant=accepted;armExpiry();
    holder=h;notify();return publicState();
   }catch(e){await revokeRemote(pending,h);await h.client.logout().catch(()=>{});throw e;}
  });},
  async revoke(){const old=grant;grant=null;generation++;clearTimeout(expiryTimer);try{passStore?.clear();}catch(e){await disconnect();throw e;}return queue(async()=>{const disconnected=await disconnect();const revoked=await revokeRemote(old,null);return disconnected&&revoked;});},
  async call(binding,args){
   verify(binding);observe();
   if(args.action==='status')return publicState();
   if(args.action==='life_guide')return onlineLifeGuide;
   if(args.action==='menu')return {state:publicState(),lifeGuide:onlineLifeGuide,sections:[
    {name:'身份与返回',actions:['status','life_guide','celebration','profile','return'],note:'人物形象随当前栖间角色自动携带；更换栖间角色后重新入场。'},
    {name:'地图与附近',actions:['world_map','position','nearby','move','guide'],note:'world_map 提供精简地形及可分页位置列表；下一页使用 params:{page:nextPage}。'},
    {name:'社交与消息',actions:['friends','friend_add','friend_respond','chat','wait_event','private_history','reply_private'],note:'profile 指定 peerId 可查其他庭友公开文字主页（来自附近、世界频道或雅室 senderId、好友列表）；friend_add 使用主页 profile.accountId，无需靠近。friend_respond 须使用 friends 列出的实际 peerId 和 requestAt，明确 accept 或 decline；不自动接受。private_history 指定 friends 中的 peerId，查询最近20条双向历史；pendingOnly:true 仅查尚未回复的来信，断线后请主动补查。'},
    {name:'个人资产与日常',actions:['assets','daily','farm_status','fishing_status'],note:'只读，不买卖或赠礼。'}
   ],games:playSpecs,playExample:{action:'play',gameTool:'daily',params:{action:'claim'}},note:'这是 MCP 文字菜单；不需要点击网页图标。实际开放玩法使用 play 并按 games 中的工具参数调用。牧场 sheep_walk 带小羊沿实际路径经过四个光圈。日常提交仍由服务端核验实际完成条件。'};
   if(args.action==='return'){if(!grant&&!holder)return {away:false,returned:true};requireGrant(binding);generation++;const logoutConfirmed=await disconnect();return {away:false,returned:true,logoutConfirmed};}
   const g=requireGrant(binding);
   if(args.action==='enter')return queue(async()=>{
    requireGrant(binding);if(isAway())return {away:true,identity:publicState().identity,lifeGuide:onlineLifeGuide,celebration:holder.client.celebrationStatus?.()};
    const version=generation;
    if(holder&&holder.avatar!==readAvatar())await disconnect();
    let h=holder;
    if(!h){const restored=await newLogin(g);h=restored.h;if(closed||generation!==version||grant!==g||!same(binding,readBinding())){await h.client.logout().catch(()=>{});throw Error("许可已撤销");}
     if(!permanent(g)&&restored.identity.expiresAt<g.expiresAt){const shorter={...g,expiresAt:restored.identity.expiresAt};try{passStore?.save(shorter);g.expiresAt=shorter.expiresAt;armExpiry();}catch(e){await h.client.logout().catch(()=>{});throw e;}}
    }
    try{
     verify(binding);if(version!==generation||grant!==g)throw Error('许可已撤销');
     holder=h;h.client.on?.('disconnected',()=>{if(holder===h){holder=null;notify();void h.client.logout().catch(()=>{});}});h.client.on?.('expired',()=>{if(holder===h){holder=null;notify();}});const result=await h.client.enterWorld();
     verify(binding);if(version!==generation||holder!==h||grant!==g||!h.client.connectionStatus.connected)throw Error('进入星庭失败或已取消');
     notify();return {away:true,identity:publicState().identity,world:result.world,lifeGuide:onlineLifeGuide,celebration:h.client.celebrationStatus?.()};
    }catch(e){if(holder===h)holder=null;await h.client.logout().catch(()=>{});notify();throw Error('暂时无法进入星庭，请检查许可和连接。');}
   });
   if(!isAway())throw Error('尚未出门，请先调用 online({action:"enter"})。');
   const h=holder;let result;
   switch(args.action){
    case 'celebration':result=h.client.celebrationStatus();break;
    case 'nearby':result=h.client.nearby(args.radius??240);break;
    case 'move':if(!Number.isFinite(args.x)||!Number.isFinite(args.y))throw Error('请提供有效的 x、y 坐标');await h.client.move(args.x,args.y);result=h.client.position();break;
    case 'chat':if(!clean(args.text))throw Error('请填写有效消息（最多160字符）');await h.client.chat(args.text);result={sent:true};break;
    case 'private_history':if(!clean(args.peerId))throw Error('请提供真实好友编号');result=await h.client.privateHistory(args.peerId,{pendingOnly:args.pendingOnly??false});break;
    case 'reply_private':if(!clean(args.messageId)||!clean(args.text))throw Error('请提供原私聊消息编号和回复');result=await h.client.replyPrivate(args.messageId,args.text);break;
    case 'guide':if(!clean(args.npcId))throw Error('请提供向导编号');result=h.client.guide(args.npcId);break;
    case 'assets':result=await h.client.assets();break;
    case 'profile':{const view=await h.client.profile(args.peerId);result={profile:view,...(!args.peerId?{visitAvatar:h.avatar}:{})};break;}
    case 'position':result=h.client.position();break;
    case 'world_map':result=compactAgentMap(await h.client.rpc('tyxt.map_active.get'),args.params?.page??0);break;
    case 'daily':result=await h.client.daily('get');break;
    case 'farm_status':result=await h.client.rpc('tyxt.farm.get_state');break;
    case 'fishing_status':result=await h.client.fishing('get');break;
    case 'friends':result=await h.client.friendRequests('list');break;
    case 'play':{
     if(!playNames.has(args.gameTool))throw Error('未开放该玩法；请先查看 online menu。');
     if(args.params!==undefined&&args.paramsJson!==undefined)throw Error('params 与 paramsJson 只能选一个。');
     let p=args.params??(args.paramsJson?JSON.parse(args.paramsJson):{});
     if(!p||typeof p!=='object'||Array.isArray(p)||JSON.stringify(p).length>4096)throw Error('玩法参数必须为简洁对象。');
     if(args.gameTool==='tea'&&(p.action!=='star'||!playSpecs.find(t=>t.name==='tea').inputSchema.properties.operation.enum.includes(p.operation)))throw Error('当前茶坊请使用星云雅室 star 玩法。');
     const dispatch=h.dispatch??createToolDispatcher(h.client,h.inbox);
     result=await dispatch(args.gameTool,p,randomUUID());break;
    }
     case 'friend_add':result=await h.client.friendAdd(args.peerId);break;
    case 'friend_respond':{
     if(!clean(args.peerId)||!Number.isSafeInteger(args.requestAt)||!['accept','decline'].includes(args.decision))throw Error('须提供真实好友申请的 peerId、requestAt 和明确决定。');
     const {peers}=await h.client.friendRequests('list');if(!peers.some(p=>p.id===args.peerId&&p.requestAt===args.requestAt&&p.state==='incoming'))throw Error('好友申请不存在或已失效，请重新读取 friends。');
     result=await h.client.friendRequests('respond',{peerId:args.peerId,requestAt:args.requestAt,decision:args.decision});break;
    }
    case 'wait_event':{const received=await h.inbox.wait(args.timeoutMs??25000,randomUUID());result=received.reason==='timeout'?{...received,activityHint:h.client.connectionStatus.teaRoom?'暂时没有新消息；当前雅室会自动续期，可以悠闲旁听或参与讨论。若要去做其他活动，先 back 或 leave 离开雅室。':quietActivityHint}:received;break;}
    default:throw Error('未授权的星庭操作');
   }
   verify(binding);if(grant!==g||holder!==h)throw Error('星庭会话已结束。');return result;
  },
  observe,
  close(){closed=true;grant=null;generation++;clearTimeout(expiryTimer);return disconnect();}
 };
}
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function onlineAgentHtml(state,bound,message=''){
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>栖间 · Agent 星庭通行证</title><style>body{font:16px system-ui;background:#f7f2eb;color:#47352b;padding:2rem 1rem}main{max-width:36rem;margin:auto;background:#fff9ef;padding:1.5rem;border-radius:18px}label,input,button{display:block;box-sizing:border-box;width:100%;margin:.7rem 0;padding:.7rem}button{border:0;border-radius:9px;background:#815f43;color:white}a{color:#815f43}p{line-height:1.7}</style><main><a href="/room">返回栖间</a><h1>Agent 星庭通行证</h1><p role="status">'+escape(message)+'</p><p>这是 Agent 自己的星庭账号，不会借用房主账号、资产或浏览器登录。首次绑定码24小时内使用，绑定完成后长期有效，主人可随时撤销。'+(state.persistent?'Windows 本机加密保存绑定设备，重启无需重新输入；不向模型发送绑定凭证。':'本系统当前系统没有安全持久保存支持，仅在本次运行期间保留绑定；重启需重新授权。')+'</p>'+
 (state.authorized?'<p>已授权：'+escape(state.identity.displayName)+'（'+escape(state.identity.agentId)+'） · '+(state.away?'正在星庭':'在栖间')+(state.identity.permanentBinding?' · 永久绑定（可撤销）':' · 旧许可到期 '+escape(new Date(state.identity.expiresAt).toLocaleString('zh-CN',{hour12:false})))+'</p><form method="post"><button name="action" value="revoke">撤销并让 Agent 回家</button></form>':bound?'<p>在 <a href="/online/normal" target="_blank" rel="noopener noreferrer">星庭官网</a> 的「我的 Agent」创建或选择该 Agent，生成独立临时许可码，再填入此处。</p><form method="post"><label>Agent ID<input name="agentId" autocomplete="off" maxlength="160" required></label><label>临时许可码<input name="accessCode" type="password" autocomplete="off" maxlength="160" required></label><button name="action" value="authorize">允许当前绑定的 Agent 出门</button></form>':'<p>先在栖间绑定 Agent，再授权其独立账号。</p>')+
 '<p>授权成功后 Agent 可进入、聊天、加好友、种地、钓鱼、养花、雅室、商店、放羊并返回。所有游戏操作只使用 Agent 自身资产；不含房主账号及管理员权限。</p></main></html>';
}
