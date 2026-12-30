import {test} from 'node:test';
import assert from 'node:assert/strict';
import {castIds,isCast,normalizeCast,resolveCast,napComposite,loungeSeatX} from '../public/character-profiles.js';
import {create,apply,view} from '../room.mjs';
import {visible} from '../public/visit.js';

const at=1723456000000;
test('six fixed profiles and two theme-follow choices are strict identifiers',()=>{
 assert.equal(castIds.length,8);
 for(const id of castIds)assert.equal(isCast(id),true);
 for(const v of [null,undefined,42,[],{},'','Modern-ink','https://example.invalid/a.png','../../ink','theme-ink ','__proto__','modern-visitor'])assert.equal(isCast(v),false);
 assert.equal(normalizeCast(null,'agent'),'theme-ink');
 for(const kind of ['owner','player','visitor'])assert.equal(normalizeCast(null,kind),'theme-peach');
 assert.deepEqual(resolveCast('theme-peach','modern','agent'),{skin:'modern',who:'peach'});
 assert.deepEqual(resolveCast('theme-ink','bad','owner'),{skin:'classic',who:'ink'});
 assert.deepEqual(resolveCast('vintage-ink','modern','owner'),{skin:'vintage',who:'ink'});
});
test('all 36 fixed pairings, including all same-gender and reversed roles, persist independently of room skin',()=>{
 const fixed=castIds.filter(x=>!x.startsWith('theme-'));
 let n=0;
 for(const agentCast of fixed)for(const ownerCast of fixed){
  const s=create(at);
  apply(s,{kind:'customize',agentCast,ownerCast,agent:'Agent chosen',owner:'Owner chosen'},at);
  apply(s,{kind:'customize',skin:'modern'},at);
  const r=view(JSON.parse(JSON.stringify(s))).room;
  assert.deepEqual([r.agentCast,r.ownerCast,r.agent,r.owner,r.skin],[agentCast,ownerCast,'Agent chosen','Owner chosen','modern']);
  for(const key of ['agentCast','ownerCast'])assert.deepEqual(resolveCast(r[key],r.skin,key==='agentCast'?'agent':'owner'),{skin:r[key].split('-')[0],who:r[key].split('-')[1]});
  n++;
 }
 assert.equal(n,36);
});
test('legacy/invalid stored values normalize, while invalid requested appearance is atomic',()=>{
 const s=create(at);
 delete s.room.agentCast;delete s.room.ownerCast;
 assert.deepEqual([view(s).room.agentCast,view(s).room.ownerCast],['theme-ink','theme-peach']);
 s.room.agentCast='http://example.invalid';s.room.ownerCast={url:'bad'};
 assert.deepEqual([view(s).room.agentCast,view(s).room.ownerCast],['theme-ink','theme-peach']);
 apply(s,{kind:'customize',agentCast:'theme-peach',ownerCast:'theme-ink',skin:'vintage'},at);
 assert.deepEqual(resolveCast(view(s).room.agentCast,'vintage','agent'),{skin:'vintage',who:'peach'});
 for(const bad of [{agentCast:'../../bad'},{ownerCast:null},{agentCast:'modern-ink',ownerCast:'bad'},{agentCast:'theme-peach',skin:'bad'}]){
  const before=structuredClone(s);
  assert.throws(()=>apply(s,{kind:'customize',name:'must not change',...bad},at+600000));
  assert.deepEqual(s,before);
 }
 const binding=s.binding;const needs=structuredClone(s.needs);
 apply(s,{kind:'customize',owner:'Renamed',ownerCast:'classic-ink'},at);
 assert.deepEqual(s.binding,binding);assert.deepEqual(s.needs,needs);assert.equal(Object.hasOwn(view(s),'playerNeeds'),false);
 assert.equal(view(s).room.agentCast,'theme-peach');
});
test('visitor data carries only allowlisted public appearance fields with normalized cast profiles',()=>{
 const s=create(at);s.room.agentCast='theme-peach';s.room.ownerCast='classic-ink';
 s.room.secret='private'; s.binding={token:'private'};s.messages=['secret'];s.room.art='data:image/png;base64,AAAA';
 const v=visible(s,false);
 assert.deepEqual(Object.keys(v).sort(),['avatar','fixtures','host','room']);
 assert.deepEqual(Object.keys(v.room).sort(),['agent','agentCast','art','name','owner','ownerCast','skin','theme']);
 assert.equal(v.room.art,'');assert.equal(v.room.agentCast,'theme-peach');assert.equal(v.room.ownerCast,'classic-ink');
 assert.equal(JSON.stringify(v).includes('private'),false);
 assert.equal(JSON.stringify(v).includes('secret'),false);
 s.room.agentCast='https://example.invalid/a.png';delete s.room.ownerCast;
 const old=visible(s,false);assert.equal(old.room.agentCast,'theme-ink');assert.equal(old.room.ownerCast,'theme-peach');
 assert.equal(visible(s,true).room.art,'data:image/png;base64,AAAA');
});
test('all 36 ordered resolved pairs use authored nap only for opposite characters in the same cast',()=>{
 const fixed=castIds.filter(x=>!x.startsWith('theme-')).map(x=>resolveCast(x,'classic','agent'));
 let paired=0,mirrored=0;
 for(const left of fixed)for(const right of fixed){
  const result=napComposite(left,right);
  if(left.skin!==right.skin||left.who===right.who)assert.equal(result,null);
  else{
   assert.deepEqual(result,{skin:left.skin,mirror:left.who==='ink'});
   paired++;if(result.mirror)mirrored++;
  }
 }
 assert.equal(paired,6);assert.equal(mirrored,3);
 const legitimate={skin:'classic',who:'ink'};
 for(const invalid of [null,undefined,'theme-peach',[],{}, {skin:'arbitrary',who:'peach'},{skin:'classic',who:'other'},{skin:'classic',who:'peach.webp'}]){
  assert.equal(napComposite(invalid,legitimate),null);assert.equal(napComposite(legitimate,invalid),null);
 }
});
test('seat spacing depends on participating role and width, never gender',()=>{
 assert.equal(loungeSeatX('player',false),622);assert.equal(loungeSeatX('player',true),605);
 assert.equal(loungeSeatX('owner',true),605);
 assert.equal(loungeSeatX('agent',false),696);assert.equal(loungeSeatX('agent',true),713);
 assert.equal(loungeSeatX('agent','true'),696);
});
