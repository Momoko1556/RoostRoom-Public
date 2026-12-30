import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {createRemoteGateway} from '../remote-mcp-gateway.mjs';

// Reproduce the public-host probe observed on 2026-12-29, without a real
// host, real account, real room, or outbound network. The coordinator's
// synthetic room existence is the only mocked subsystem.
test('scoped MCP discovery stays compatible while global DCR is disabled', {timeout:10000}, async()=>{
 const room=randomBytes(32).toString('base64url'), origin='https://relay.example.com';
 const route='/r/'+room, endpoint=route+'/mcp', discovered=[];
 for (const scopedOnly of [false,true]) {
  const broker={hasRoom:id=>id===room,active:()=>false,close(){}};
  const server=createRemoteGateway({publicOrigin:origin,bindingLabel:'Synthetic fixture',tools:['status'],clients:[],dynamicRedirectUris:[],scopedOnly},broker);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const f=(path,init)=>fetch(base+path,{...init,redirect:'manual'});
  try {
   const head=await f(endpoint,{method:'HEAD'});assert.equal(head.status,401);
   assert.equal(head.headers.get('www-authenticate'),'Bearer resource_metadata="'+origin+'/.well-known/oauth-protected-resource'+endpoint+'", scope="roostroom"');
   const discovery=await f('/.well-known/oauth-protected-resource'+endpoint);assert.equal(discovery.status,200);
   const resource=await discovery.json();assert.equal(resource.resource,origin+endpoint);assert.deepEqual(resource.authorization_servers,[origin+route]);
   const standard=await f('/.well-known/oauth-authorization-server'+route), appended=await f(route+'/.well-known/oauth-authorization-server');
   assert.equal(standard.status,200);assert.equal(appended.status,200);
   const metadata=await standard.json();assert.deepEqual(metadata,await appended.json());
   assert.equal(metadata.issuer,origin+route);assert.equal(metadata.registration_endpoint,origin+route+'/oauth/register');
   assert.ok(metadata.code_challenge_methods_supported.includes('S256'));
   assert.ok(metadata.response_types_supported.includes('code'));
   discovered.push({resource,metadata});
   const probe=await f(endpoint,{method:'POST',headers:{'content-type':'application/json','accept':'application/json, text/event-stream'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'Synthetic probe',version:'1'}}})});
   assert.equal(probe.status,401);assert.equal(probe.headers.get('www-authenticate'),head.headers.get('www-authenticate'));
   const body=JSON.stringify({client_name:'Synthetic DCR',redirect_uris:['https://client.example.com/r/synthetic'],token_endpoint_auth_method:'client_secret_post',grant_types:['authorization_code','refresh_token'],response_types:['code']});
   const post=path=>f(path,{method:'POST',headers:{'content-type':'application/json'},body});
   assert.equal((await post(route+'/oauth/register')).status,201);
   const global=await (await f('/.well-known/oauth-authorization-server')).json();
   assert.equal(Boolean(global.registration_endpoint),!scopedOnly);
   assert.equal((await post('/oauth/register')).status,scopedOnly?404:201);
   assert.equal((await f(endpoint,{method:'GET'})).status,401);
  } finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
 }
 assert.deepEqual(discovered[0],discovered[1],'hardening global registration does not change room-scoped discovery');
});
