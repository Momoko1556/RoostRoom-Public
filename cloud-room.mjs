import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {agentTools,createAgentCalls} from './agent-tools.mjs';
import {createLocalEnrollment} from './local-enrollment.mjs';
import {createOutboundRoom} from './relay-broker.mjs';

const escaped=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const keys=['adapter','thread','agent'];
const matches=(a,b)=>!!a&&!!b&&keys.every(k=>a[k]===b[k]);
const sameBinding=(a,b)=>!a&&!b||matches(a,b);
const tools=agentTools();
export function createCloudRoom({origin,data,read,api,allowLoopbackTest=false,ownerApproval=true,enrollmentToken=null,inviteMode=false}){
 let connector=null,active=null,calls=null,busy=false,closed=false,retryTimer=null,notice='';
 const path=data&&join(data,'cloud-connection-v1.json');
 const enrollment=inviteMode&&origin?createLocalEnrollment({origin,data,allowLoopbackTest}):null;
 function saved(){if(!path)return null;try{return JSON.parse(readFileSync(path,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}
 function persist(value){if(!path)return;if(!value){try{unlinkSync(path);}catch(e){if(e.code!=='ENOENT')throw e;}return;}const tmp=path+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'});renameSync(tmp,path);}
 function current(){return {...(connector?.state()??{running:false,paired:false,pairCode:null,expires:null,mcpUrl:origin?new URL(origin).origin+'/mcp':null,lastError:notice}),inviteMode:!!enrollment,enrolled:enrollment?.enrolled()??false};}
 async function start({replace=false,resume=null}={}){
  if(!origin)throw Error('尚未配置统一云端服务');
  if(enrollment&&!enrollment.enrolled())throw Error('请先使用一次性邀请码激活云端接入');
  if(closed||busy)throw Error('正在处理连接，请稍候');
  if(connector?.state().running)throw Error('连接已开启，请先断开');
  const previous=read().binding?{...read().binding}:null;
  if(resume&&!matches(previous,resume.binding))throw Error('原远程绑定已改变，请重新关联');
  if(previous&&!replace&&!resume)throw Error('已有 Agent 连接，请先确认替换');
  busy=true;
  const next=resume?resume.binding:{adapter:'Cloud MCP',thread:randomUUID(),agent:previous?.agent||'cloud-resident'};
  let candidate,localCalls;
  try{
   candidate=createOutboundRoom({origin,allowLoopbackTest,approvalMode:ownerApproval,enrollmentToken:enrollment?.token()??enrollmentToken,dispatch:async(msg,signal)=>{
    const id=msg?.id??null;
    if(!matches(read().binding,next)||closed||!localCalls)return {status:200,body:{jsonrpc:'2.0',id,error:{code:-32002,message:'房间绑定已撤销'}}};
    if(!Object.hasOwn(msg,'id')&&msg.method?.startsWith('notifications/'))return {status:202};
    let result;
    try{
     switch(msg.method){
      case 'initialize':{const v=['2025-11-25','2025-06-18','2025-03-26'];result={protocolVersion:v.includes(msg.params?.protocolVersion)?msg.params.protocolVersion:v[0],capabilities:{tools:{}},serverInfo:{name:'roostroom-agent',version:'0.12.0'}};break;}
      case 'ping':result={};break;
      case 'tools/list':result={tools};break;
      case 'tools/call':{try{const out=await localCalls.call(msg.params?.name,msg.params?.arguments??{},signal);result={content:[{type:'text',text:JSON.stringify(out)}]};}catch(e){result={isError:true,content:[{type:'text',text:e.message}]};}break;}
      default:return {status:200,body:{jsonrpc:'2.0',id,error:{code:-32601,message:'Method not found'}}};
     }
     return {status:200,body:{jsonrpc:'2.0',id,result}};
    }catch{return {status:200,body:{jsonrpc:'2.0',id,error:{code:-32603,message:'Local tool unavailable'}}};}
   }});
   if(resume)localCalls=createAgentCalls(tools,api,next);
   await candidate.start(resume?.credentials??null);
   if(closed||!sameBinding(previous,read().binding))throw Error('房间身份已改变，请重新操作');
   if(!resume)await api('/api/event',{kind:'bind',id:randomUUID(),...next});
   if(!matches(read().binding,next))throw Error('绑定失败');
   localCalls??=createAgentCalls(tools,api,next);persist({version:1,origin:new URL(origin).origin,binding:next,credentials:candidate.credentials()});active=next;calls=localCalls;connector=candidate;notice='';
   return current();
  }catch(e){if(resume){candidate?.pause();}else{await candidate?.stop();if(matches(read().binding,next))try{await api('/api/event',{kind:'unbind',id:randomUUID(),...next});}catch{}}localCalls?.stop();throw e;}
  finally{busy=false;}
 }
 async function stop({unbind=false}={}){
  if(unbind&&busy)throw Error('正在连接，请稍后再断开');
  clearTimeout(retryTimer);retryTimer=null;const old=saved();const previous=active??old?.binding,c=connector;
  connector=null;active=null;calls?.stop();calls=null;
  const confirmed=c?await c.stop():false;persist(null);if(old&&!confirmed)notice='本地连接已断开；中转服务撤销未获得确认，旧连接无法再控制本机。';else notice='';
  if(unbind&&matches(read().binding,previous))await api('/api/event',{kind:'unbind',id:randomUUID(),...previous});
 }
 async function resume(){if(!origin||closed||busy||connector?.state().running)return;const old=saved();if(old?.version===1&&old.origin===new URL(origin).origin&&matches(read().binding,old.binding))try{await start({resume:old});}catch(e){notice='等待中转服务重新连接';if(!closed&&!/401/.test(e.message))retryTimer=setTimeout(()=>void resume(),5000);else notice='原授权已失效，请重新连接';}}
 return {start,stop,resume,async activate(code){if(!enrollment||connector?.state().running||busy)throw Error('请先断开当前连接');await enrollment.activate(code);return current();},async approve(id,decision){if(!connector||!matches(active,read().binding))throw Error('房间未连接或绑定已改变');return connector.approve(id,decision);},async refresh(){if(connector)await connector.refresh();return current();},state:current,observe(){if(active&&!matches(active,read().binding))void stop().catch(()=>{});},close(){closed=true;clearTimeout(retryTimer);connector?.pause();calls?.stop();connector=null;active=null;calls=null;}};
}

export function cloudSetupHtml(state,{configured,bound,message=''}={}){
 const e=escaped;const status=state.running?(state.paired?'已授权':state.pending?'正在等待平台完成关联':state.revoked?'授权已撤销，请断开重新连接':state.approvals?.length?'等待你确认入住':state.expires&&state.expires<=Date.now()?'连接地址已到期':'等待 AI 连接'):'未连接';
 const data=state.running?'<p>① 在 AI 平台添加此 MCP 地址</p><div class="copy"><input id="mcp-address" readonly value="'+e(state.mcpUrl)+'"><button type="button" data-copy="mcp-address">复制地址</button></div>'+(state.approvalMode?state.paired?'<p>已连接，无需再次确认。</p>':state.pending?'<p data-waiting>已同意入住，等待平台完成授权。</p>':state.expires&&state.expires<=Date.now()&&!state.approvals?.length?'<p>连接地址已到期，请断开后重新生成。</p>':state.approvals?.length?'<h2>AI 入住申请</h2>'+state.approvals.map(a=>'<section><p>连接方：<strong>'+e(a.name)+'</strong>（由连接方提供）</p><p>授权后返回：'+e(a.callbackHost)+'</p><p>核对标记：'+e(a.id.slice(0,6))+'，请与 AI 平台授权页核对。</p><form method="post"><input type="hidden" name="action" value="approve"><input type="hidden" name="id" value="'+e(a.id)+'"><button name="decision" value="allow">同意入住</button> <button name="decision" value="deny">拒绝</button></form></section>').join(''):'<p data-waiting>② 在 AI 平台发起连接后，回来确认入住申请。无需输入房间码。等待页面会自动更新。首次未配对的地址有效期为30分钟。</p>':state.pairCode&&!state.paired?'<p>② 平台跳转栖间授权页时，粘贴一次性房间码</p><div class="copy"><input id="pair-code" readonly value="'+e(state.pairCode)+'"><button type="button" data-copy="pair-code">复制房间码</button></div><p>房间码五分钟内有效，仅授权当前房间；禁止分享给聊天模型。</p>' :'<p>'+(state.paired?'房间码已使用。':state.pending?'请等待平台完成授权。':'没有可用房间码，请断开后重新生成。')+'</p>')+'<form method="get"><button>刷新连接状态</button></form><form method="post"><input type="hidden" name="action" value="stop"><button>断开并撤销</button></form>':
 configured&&state.inviteMode&&!state.enrolled?'<p>首次启用云端接入，请输入群内领取的一次性邀请码。激活仅限本机，无需交给 AI 或每次重新填写。</p><form method="post"><input type="hidden" name="action" value="activate"><label>邀请码 <input name="code" type="password" autocomplete="off" required maxlength="25"></label><button>激活云端接入</button></form>':configured?'<p>开启后栖间主动向统一服务发起安全连接，无需开放电脑端口。只有你确认的房间工具可用。中转服务会临时处理工具请求、动作与返回的房间聊天内容，不上传房间存档或 AI 平台的历史记忆。</p><form method="post"><input type="hidden" name="action" value="start">'+(bound?'<label><input type="checkbox" required name="replace" value="1"> 我确认停止并替换当前 Agent 连接（不会修改角色外貌、名字或人格）</label>':'')+'<button>生成连接地址</button></form>'+(state.inviteMode?'<details><summary>更换或恢复云端激活</summary><form method="post"><input type="hidden" name="action" value="activate"><label>新邀请码 <input name="code" type="password" autocomplete="off" required maxlength="25"></label><button>重新激活</button></form></details>':''):'<p>统一云端 MCP 服务尚未配置。当前仍可使用原本机 Agent 接入方式。</p>';
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>栖间 · 云端接入</title><style>body{margin:0;background:#f7f2eb;color:#47352b;font:16px system-ui,sans-serif}main{max-width:660px;margin:42px auto;padding:28px;background:#fff9ef;border:1px solid #e3d8c9;border-radius:22px;box-shadow:0 7px 30px #816a441a}h1{font-size:28px}.badge{display:inline-block;padding:6px 12px;border-radius:16px;background:#ebdfca}button{cursor:pointer;border:0;border-radius:12px;padding:11px 15px;color:#fff;background:#947052;font-weight:bold;margin:8px 0}input[readonly],input[type=password]{width:100%;min-width:0;padding:11px;background:#fff;border:1px solid #d3c5b3;border-radius:9px;box-sizing:border-box}.copy{display:flex;gap:8px;align-items:center}.copy button{white-space:nowrap}a{color:#815f43}label{display:block;margin:14px 0}.notice{color:#8e4a3a}@media(max-width:700px){main{margin:14px;padding:20px}}</style><main><a href="/room">← 回到栖间</a><h1>让你的 AI 回家</h1><span class="badge">'+status+'</span><p class="notice" role="status">'+e(message||state.lastError)+'</p>'+data+'<p id="copy-status" role="status"></p><p>本地 Agent 仍使用原接入提示。云端支持情况取决于宿主是否提供标准远程 MCP 和 OAuth。</p></main><script src="/cloud-connect.js"></script></html>';
}
