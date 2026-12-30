import {test} from 'node:test';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {serve} from '../server.mjs';
test('stdio host reads only its conversation and delivers a real action round trip',async()=>{
 const data=await mkdtemp(join(tmpdir(),'roost-mcp-'));const server=serve({port:0,data});
 const binding={adapter:'adapter',thread:'thread',agent:'agent'};
 try{
  await once(server,'listening');const port=server.address().port;
  const key=(await readFile(join(data,'bridge.key'),'utf8')).trim();
  const response=await fetch('http://127.0.0.1:'+port+'/api/event',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({kind:'bind',...binding})});
  assert.equal(response.status,200);
  const invite=await fetch('http://127.0.0.1:'+port+'/api/event',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({id:'joint-read',kind:'invite',spot:'sofa',action:'read',text:'一起看书'})});
  assert.equal(invite.status,200);
  assert.notEqual((await invite.json()).state.avatarAction,'read');
  const cli=spawn(process.execPath,['bridge.mjs','act','sofa','read','45000','joint-read'],{env:{...process.env,ROOST_DATA:data,ROOST_PORT:port,ROOST_ADAPTER:'adapter',ROOST_THREAD:'thread',ROOST_AGENT:'agent'},stdio:['ignore','ignore','inherit']});
  assert.equal((await once(cli,'close'))[0],0);
  const read=await fetch('http://127.0.0.1:'+port+'/api/state',{headers:{authorization:'Bearer '+key}});
  assert.equal((await read.json()).avatarAction,'read');
  const origin='http://127.0.0.1:'+port;
  const post=body=>fetch(origin+'/api/event',{method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await post({kind:'interact',spot:'desk',action:'type'})).status,200);
  const queued=spawn(process.execPath,['bridge.mjs','act','desk','desk-play'],{env:{...process.env,ROOST_DATA:data,ROOST_PORT:port,ROOST_ADAPTER:'adapter',ROOST_THREAD:'thread',ROOST_AGENT:'agent'},stdio:['ignore','pipe','inherit']});
  let status='';queued.stdout.on('data',d=>status+=d);
  assert.equal((await once(queued,'close'))[0],0);
  assert.equal(JSON.parse(status).avatarWaitingFor,'desk');
  const released=await (await post({kind:'interact',action:'stand'})).json();
  assert.equal(released.state.avatarAction,'desk-play');
  assert.equal((await post({kind:'interact',spot:'desk',action:'type'})).status,400);
  const child=spawn(process.execPath,['mcp.mjs','adapter','thread','agent'],{env:{...process.env,ROOST_DATA:data,ROOST_PORT:port},stdio:['pipe','pipe','inherit']});
  let out='';child.stdout.on('data',c=>out+=c);const req=(id,method,params)=>({jsonrpc:'2.0',...(id!==null&&{id}),method,params});
  child.stdin.end([
   req(1,'initialize',{protocolVersion:'2025-11-25'}),req(null,'notifications/initialized'),req(2,'tools/list'),
   req(3,'tools/call',{name:'room_move',arguments:{spot:'tea'}}),req(4,'tools/call',{name:'room_state',arguments:{}}),req(5,'tools/call',{name:'room_move',arguments:{spot:'desk',action:'desk-play'}})
  ].map(s=>JSON.stringify(s)+'\n').join(''));
  const [code]=await once(child,'close');assert.equal(code,0);
  const rows=out.trim().split('\n').map(JSON.parse);
  assert.equal(rows[1].result.tools.length,4);
  const move=rows[1].result.tools.find(t=>t.name==='room_move').inputSchema.properties;
  assert.ok(move.spot.enum.includes('cat')&&move.spot.enum.includes('treadmill'));
  for(const action of ['pet-cat','tease-cat','run'])assert.ok(move.action.enum.includes(action));
  assert.ok(JSON.parse(rows[3].result.content[0].text).cat?.perch);
  assert.equal(JSON.parse(rows[2].result.content[0].text).avatar,'tea');
  assert.equal(JSON.parse(rows[3].result.content[0].text).avatar,'tea');
  assert.equal(JSON.parse(rows[3].result.content[0].text).avatarAction,'drink');
  assert.equal(JSON.parse(rows[4].result.content[0].text).avatarAction,'desk-play');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await rm(data,{recursive:true,force:true});}
});
