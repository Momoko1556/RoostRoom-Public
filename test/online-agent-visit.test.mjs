import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once,EventEmitter} from 'node:events';
import {serve} from '../server.mjs';
import {compactAgentMap} from '../online-visit.mjs';
import {agentTools,createAgentCalls} from '../agent-tools.mjs';
import {AgentRuntimeClient,AgentEventInbox} from '../online-runtime/runtime.mjs';
const bind={adapter:'QA',thread:'fiction-A',agent:'synthetic-muse'};
const id='fiction-independent-agent',code='qa-only-code-do-not-use';
const fullMap=()=>{
 const width=112,height=63,grid=value=>Array.from({length:height},()=>Array(width).fill(value));
 const ground=grid('grass');ground[5][4]='path';ground[15][20]='user_farm';
 return {ok:true,found:true,activeMap:{worldId:'world_main',activeVersion:51,map:{worldId:'world_main',tileSize:16,width,height,layers:{ground,groundVariants:grid('grass_variant_01')},farmPlots:Array.from({length:72},(_,i)=>({plotId:'plot-'+i,farmType:'user_farm',row:15+Math.floor(i/12),col:20+i%12,widthTiles:1,heightTiles:1})),objects:Array.from({length:120},(_,i)=>({id:'object-'+i,objectType:i===0?'teahouse':'tree_small',row:6,col:i%112,variantKey:'cosmetic',widthTiles:1,heightTiles:2}))}}};
};
const envelopeBytes=v=>Buffer.byteLength(JSON.stringify({id:'fiction',result:{status:200,body:{jsonrpc:'2.0',id:'fiction',result:{content:[{type:'text',text:JSON.stringify(v)}]}}}}));
test('full-size map is faithfully compacted, paginated, and fits relay JSON body',()=>{
 const raw=fullMap();assert(envelopeBytes(raw)>128*1024);
 const pages=[];let page=0;
 do{const m=compactAgentMap(raw,page);assert(envelopeBytes(m)<32*1024);assert.equal(m.groundRows.length,63);assert.equal(m.groundRows[5][4],'P');assert.equal(m.groundRows[15][20],'F');assert.equal(m.groundRows[0].length,112);assert.equal(m.activeVersion,51);assert.equal(m.tileSize,16);assert.equal(m.plotCount,72);assert.equal(m.objectCount,120);assert(!JSON.stringify(m).includes('grass_variant_01'));pages.push(...m.locations);page=m.nextPage;}while(page!==null);
 assert.equal(pages.length,192);assert.equal(new Set(pages.map(p=>p.plotId??p.id)).size,192);assert.deepEqual(pages.slice(0,72).map(p=>p.plotId),raw.activeMap.map.farmPlots.map(p=>p.plotId));assert.equal(pages[72].objectType,'teahouse');assert.throws(()=>compactAgentMap(raw,3));assert.throws(()=>compactAgentMap(raw,-1));assert.equal(compactAgentMap({ok:true,found:false}).found,false);
});
test('portable runtime uses its own local bundle and starts disconnected',()=>{
 const c=new AgentRuntimeClient();assert.equal(new AgentEventInbox(c).status().connected,false);
});
test('owner-only independent Agent permission, door, online tools, return, rebind and revoke',async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-agent-travel-'));let log=[],devices=new Set();
 const factory=()=>{const c=new EventEmitter();c.connectionStatus={connected:false,identity:null};c.login=async(agentId,accessCode,{roostAvatar,bindingDevice}={})=>{
  assert.equal(agentId,id);if(accessCode===code&&bindingDevice)devices.add(bindingDevice);else if(accessCode!==''||!devices.has(bindingDevice))throw Error('bad');
  log.push('login');const identity={agentId,displayName:'Virtual Muse',avatarId:roostAvatar,expiresAt:Date.now()+600000,permanentBinding:true};c.connectionStatus.identity=identity;return identity;
 };c.revokeBinding=async(_id,device)=>devices.delete(device);c.enterWorld=async()=>{log.push('enter');c.connectionStatus.connected=true;return {world:{worldId:'fiction'}}};
 c.logout=async()=>{log.push('logout');c.connectionStatus.connected=false;c.connectionStatus.identity=null;};
 c.move=async(x,y)=>{log.push(['move',x,y]);c.pos={x,y}};c.position=()=>c.pos;
 c.nearby=()=>({players:[{playerId:'known-peer'}]});let verified;c.profile=async peerId=>{verified=peerId;return {ok:true,profile:{accountId:peerId??id,profileType:'agent'},trust:'untrusted-ugc'}};c.friendAdd=async peerId=>{if(peerId!=='known-peer'&&peerId!==verified)throw Error('庭友未经核验');log.push(['friend_add',peerId]);return {requested:true,peerId,state:'outgoing'}};c.friendRequests=async(action,args)=>action==='list'?{peers:[{id:'incoming-peer',state:'incoming',requestAt:1234}]}:{decision:args.decision,peerId:args.peerId};c.rpc=async(id,args)=>{log.push([id,args]);return id==='tyxt.map_active.get'?fullMap():{ok:true}};for(const method of ['daily','fishing','greenhouse','tea','courtyard','sheepWalk'])c[method]=async(...args)=>{log.push([method,...args]);return {ok:true}};c.privateHistory=async(peerId,params)=>({peerId,...params,messages:[]});c.celebrationStatus=()=>({active:false,source:'new-year-schedule'});c.chat=async text=>log.push(['chat',text]);c.assets=async()=>({coins:1});return {client:c,inbox:{stop(){},wait:async()=>({reason:'timeout'})}};};
 const s=serve({port:0,data,mcp:null,relayOrigin:null,onlineVisitFactory:factory});await once(s,'listening');
 const root='http://127.0.0.1:'+s.address().port;
 const cookie=(await fetch(root)).headers.get('set-cookie').split(';')[0];const key=(await readFile(join(data,'bridge.key'),'utf8')).trim();
 const bridge={authorization:'Bearer '+key,'content-type':'application/json'};
 const post=async(path,body,headers=bridge)=>fetch(root+path,{method:'POST',headers,body:JSON.stringify(body)});
 const api=async(path,body)=>{const r=await post(path,body);const result=await r.json();if(!r.ok)throw Error(result.error);return result;};
 const calls=createAgentCalls(agentTools(),api,bind);
 const owner=(body,headers={cookie,origin:root,'content-type':'application/x-www-form-urlencoded'})=>fetch(root+'/online/agent',{method:'POST',headers,body:new URLSearchParams(body)});
 try{
  assert.equal((await post('/api/event',{...bind,kind:'bind',id:'bind'})).status,200);
  assert.equal((await fetch(root+'/online/agent',{headers:bridge})).status,403);
  assert.equal((await owner({action:'authorize',agentId:id,accessCode:code},{...bridge,origin:root,'content-type':'application/x-www-form-urlencoded'})).status,403);
  assert.equal((await owner({action:'authorize',agentId:id,accessCode:code},{cookie,origin:'https://evil.example','content-type':'application/x-www-form-urlencoded'})).status,403);
  assert.equal((await calls.call('online',{action:'status'})).authorized,false);
  await calls.call('act',{spot:'door'});await assert.rejects(calls.call('online',{action:'enter'}));
  assert.equal(log.includes('enter'),false);
  let r=await owner({action:'authorize',agentId:id,accessCode:'wrong'});assert.equal(r.status,400);
  r=await owner({action:'authorize',agentId:id,accessCode:code});assert.equal(r.status,200);assert(!(await r.text()).includes(code));
  const status=await calls.call('online',{action:'status'});assert.equal(status.authorized,true);assert.equal(status.away,false);assert.equal(status.identity.agentId,id);
  assert.equal((await post('/api/online-agent',{...bind,thread:'other-agent',action:'enter'})).status,400);
  const guide=await calls.call('online',{action:'life_guide'});assert.equal(guide.title,'星庭生活指南');assert(guide.activities.some(x=>x.name==='牧场'));const menu=await calls.call('online',{action:'menu'});assert.deepEqual(menu.lifeGuide,guide);assert(menu.sections.some(s=>s.actions.includes('friend_respond')&&s.actions.includes('private_history')));assert.equal(menu.games.length,8);assert(menu.games.some(s=>s.name==='sheep_walk'));
  const entered=await calls.call('online',{action:'enter'});assert.equal(entered.away,true);assert.equal(entered.identity.avatarId,'roost_classic_ink');assert.deepEqual(entered.lifeGuide,guide);assert.deepEqual(entered.celebration,{active:false,source:'new-year-schedule'});assert.deepEqual(await calls.call('online',{action:'celebration'}),entered.celebration);assert.deepEqual((await calls.call('online',{action:'enter'})).lifeGuide,guide);assert.deepEqual(await calls.call('online',{action:'private_history',peerId:'friend-fixture',pendingOnly:true}),{peerId:'friend-fixture',pendingOnly:true,messages:[]});
  const map=await calls.call('online',{action:'world_map'});assert.equal(map.format,'agent-map-v1');assert(envelopeBytes(map)<32*1024);assert.equal(map.locations[0].plotId,'plot-0');const nextMap=await calls.call('online',{action:'world_map',params:{page:map.nextPage}});assert.equal(nextMap.page,1);await assert.rejects(calls.call('online',{action:'world_map',params:{page:9}}));
  const friends=await calls.call('online',{action:'friends'});assert.equal(friends.peers[0].state,'incoming');
  await assert.rejects(calls.call('online',{action:'friend_respond',peerId:'incoming-peer',requestAt:1235,decision:'accept'}));
  assert.equal((await calls.call('online',{action:'friend_respond',peerId:'incoming-peer',requestAt:1234,decision:'accept'})).decision,'accept');
  await assert.rejects(calls.call('online',{action:'friend_add',peerId:'unknown-peer'}));
  assert.equal((await calls.call('online',{action:'friend_add',peerId:'known-peer'})).requested,true);
  const remoteProfile=await calls.call('online',{action:'profile',peerId:'remote-peer'});assert.equal(remoteProfile.profile.profile.accountId,'remote-peer');assert.equal(remoteProfile.visitAvatar,undefined);
  assert.equal((await calls.call('online',{action:'friend_add',peerId:'remote-peer'})).requested,true);
  assert.equal((await calls.call('online',{action:'profile'})).profile.profile.accountId,id);
  const play=(gameTool,params)=>calls.call('online',{action:'play',gameTool,params});
  await play('daily',{action:'claim'});assert.deepEqual(log.at(-1),['daily','claim']);
  await play('farm',{action:'plant',plotId:'fiction-plot',cropId:'wheat'});assert.equal(log.at(-1)[0],'tyxt.farm.plant_crop');assert.equal(log.at(-1)[1].cropId,'wheat');
  await play('farm',{action:'harvest',plotId:'fiction-plot'});assert.equal(log.at(-1)[0],'tyxt.assets.harvest_crop');
  await play('fishing',{action:'cast'});assert.deepEqual(log.at(-1),['fishing','cast']);
  await play('greenhouse',{action:'plant',flower:'rose',slot:0,requestId:'seed-1'});assert.equal(log.at(-1)[0],'greenhouse');
  await assert.rejects(play('greenhouse',{action:'plant',flower:'rose',slot:0}));
  await play('trade',{action:'buy_item',quantity:1,itemId:'seed_carrot',requestId:'buy-1'});assert.equal(log.at(-1)[0],'tyxt.assets.item_action');
  await assert.rejects(play('trade',{action:'buy_item',quantity:1,itemId:'seed_carrot'}));
  await play('tea',{action:'star',operation:'lobby'});await play('tea',{action:'star',operation:'say',text:'fiction tea',requestId:'tea-1'});assert.equal(log.at(-1)[0],'tea');
  await assert.rejects(play('tea',{action:'post',title:'not supported'}));
  await play('courtyard',{action:'poke',peerSessionId:'fiction-session'});assert.equal(log.at(-1)[0],'courtyard');
  await play('sheep_walk',{action:'claim',requestId:'sheep-round-1'});assert.equal(log.at(-1)[0],'sheepWalk');
  await assert.rejects(play('sheep_walk',{action:'checkpoint',position:{x:0,y:0},stopId:'test'}));
  await assert.rejects(calls.call('online',{action:'play',gameTool:'login',params:{agentId:'forged',accessCode:'forged'}}));
  assert.equal((await (await fetch(root+'/api/state',{headers:{cookie}})).json()).onlineVisit.away,true);
  await assert.rejects(calls.call('act',{spot:'sofa'}));
  assert.deepEqual(await calls.call('online',{action:'move',x:120.5,y:300}),{x:120.5,y:300});
  await assert.rejects(calls.call('online',{action:'move',x:-1,y:20}));
  assert.deepEqual(await calls.call('online',{action:'chat',text:'Hello fictional world'}),{sent:true});
  assert.equal((await calls.call('online',{action:'assets'})).coins,1);
  const quiet=await calls.call('online',{action:'wait_event',timeoutMs:100});assert.equal(quiet.reason,'timeout');assert.match(quiet.activityHint,/继续自己选择的活动/);
  await assert.rejects(calls.call('online',{action:'trade'}));
  assert.equal((await calls.call('online',{action:'return'})).returned,true);
  assert.equal((await calls.call('online',{action:'status'})).away,false);
  await calls.call('act',{spot:'door'});assert.equal((await calls.call('online',{action:'enter'})).away,true);
  r=await owner({action:'revoke'});assert.equal(r.status,200);assert.equal((await calls.call('online',{action:'status'})).authorized,false);
  await assert.rejects(calls.call('online',{action:'enter'}));
  await owner({action:'authorize',agentId:id,accessCode:code});await calls.call('act',{spot:'door'});await calls.call('online',{action:'enter'});
  await post('/api/event',{...bind,kind:'unbind',id:'unbind'});assert.equal((await (await fetch(root+'/api/state',{headers:{cookie}})).json()).onlineVisit.away,false);
  await assert.rejects(calls.call('online',{action:'status'}));
  for(const f of await readdir(data)){const text=await readFile(join(data,f),'utf8');assert(!text.includes(code),'credential was persisted');}
 }finally{s.closeAllConnections();await new Promise(r=>s.close(r));await rm(data,{recursive:true,force:true});}
});

test('portable client actually loads included map and sends a valid spawn through the reused socket API',async()=>{
 const moves=[];
 const socket={connect:async()=>{},joinChat:async()=>({id:'fiction',self:{session_id:'fiction-chat'}}),createMatch:async()=>({match_id:'fiction-world',self:{session_id:'fiction-match'}}),writeChatMessage:async()=>{},sendMatchState:async(id,op,data)=>moves.push(JSON.parse(new TextDecoder().decode(data))),disconnect(){this.ondisconnect?.();}};
 const client={authenticateDevice:async()=>({user_id:'fiction-device',token:'fiction-token'}),rpc:async(_session,id)=>({payload:id==='tyxt.agent.redeem_access_code'?{ok:true,profile:{agentId:'fiction-account',displayName:'Fiction',avatarId:'visitor_female_01',expiresAt:Date.now()+60000}}:{ok:true}}),createSocket:()=>socket,sessionLogout:async()=>{}};
 const a=new AgentRuntimeClient({client,wait:async()=>{}});
 try{await a.login('fiction-account','fiction-code');await a.enterWorld();assert.equal(a.connectionStatus.connected,true);assert(moves.length>0);assert.equal(moves[0].senderKind,'agent');assert(Number.isFinite(a.position().x));assert(Number.isFinite(a.position().y));await assert.rejects(a.move(690,450));}finally{await a.logout();}
});
