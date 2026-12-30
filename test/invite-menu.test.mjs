import {test} from 'node:test';
import assert from 'node:assert/strict';
import {props,inviteDetails} from '../public/layout.js';
import {create,apply,inbox,view} from '../room.mjs';
const binding={adapter:'test',thread:'invite-menu',agent:'moyuan'};
const expected=[['invite','邀请TA一起休息','sit','休息'],['invite:nap','邀请TA一起小睡','nap','小睡'],['invite:read','邀请TA一起阅读','read','阅读'],['invite:watch','邀请TA一起看电视','watch','看电视']];
test('each sofa invitation has a stable, explicit action rather than inheriting the current pose',()=>{
 const menu=props.sofa[5];
 for(const [key,label,action,word] of expected){
  assert.equal(menu.find(([k])=>k===key)?.[1],label);
  const details=inviteDetails('sofa',key);
  assert.equal(details.action,action);assert.equal(details.spot,'sofa');assert.ok(details.text.includes(word));
 }
 assert.equal(inviteDetails('bed','invite').action,'lie');
 assert.equal(inviteDetails('tea','invite').action,'drink');
 assert.equal(inviteDetails('tea','invite:nap'),null);
 assert.equal(inviteDetails('sofa','nap'),null);
});
test('selected invite survives an opposite owner pose and cannot be accepted with a different action',()=>{
 let i=0; const t=1000000;
 for(const [key,,chosen] of expected){
  const s=create(t);
  const event=(kind,extra={})=>apply(s,{id:'id-'+(++i),kind,...extra},t);
  event('bind',binding);
  event('interact',{spot:'sofa',action:chosen==='nap'?'sit':'nap'});
  const original=view(s).playerAction;
  event('invite',inviteDetails('sofa',key));
  const request=inbox(s,binding).at(-1);
  assert.equal(request.action,chosen);assert.equal(view(s).playerAction,original);
  assert.throws(()=>event('intent',{...binding,spot:'sofa',action:chosen==='nap'?'sit':'nap',inviteId:request.id}),/邀请/);
  event('intent',{...binding,spot:'sofa',action:chosen,inviteId:request.id});
  assert.equal(view(s).avatarAction,chosen);
 }
});

test('UI invitations require the owner to perform their selected shared action before delivery',()=>{
 let n=0;const t=1000000;
 for(const [spot,key,chosen] of [...expected.map(([key,,chosen])=>['sofa',key,chosen]),['bed','invite','lie'],['tea','invite','drink']]){
  const s=create(t);
  const event=(kind,extra={})=>apply(s,{id:'ui-'+(++n),kind,...extra},t);
  event('bind',binding);
  event('interact',{spot:'sofa',action:chosen==='nap'?'sit':'nap'});
  const details={...inviteDetails(spot,key),requireOwnerPose:true};
  assert.throws(()=>event('invite',details),/主人动作尚未就绪/);
  assert.equal(inbox(s,binding).length,0);
  event('interact',{spot,action:chosen});
  event('invite',details);
  assert.equal(view(s).playerAction,chosen);assert.equal(view(s).player,spot);
  const request=inbox(s,binding).at(-1);assert.equal(request.action,chosen);
  event('intent',{...binding,spot,action:chosen,inviteId:request.id});
  assert.equal(view(s).avatarAction,chosen);
 }
});
