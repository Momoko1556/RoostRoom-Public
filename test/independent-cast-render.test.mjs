import test from 'node:test';
import assert from 'node:assert/strict';
import {createPerson,characterScale} from '../public/people.js';

class Element{
 constructor(name='div'){this.name=name;this.children=[];this.attrs=new Map;this.dataset={};this.style={setProperty(k,v){this[k]=v}};this.parentElement=null;}
 append(n){this.children.push(n);n.parentElement=this;}
 insertBefore(n,anchor){const i=this.children.indexOf(anchor);this.children.splice(i<0?this.children.length:i,0,n);n.parentElement=this;}
 remove(){if(this.parentElement){const p=this.parentElement;p.children=p.children.filter(x=>x!==this);this.parentElement=null;}}
 setAttribute(k,v){this.attrs.set(k,v)}
 removeAttribute(k){this.attrs.delete(k)}
 toggleAttribute(k,v){if(v)this.attrs.set(k,'');else this.attrs.delete(k)}
 getContext(){return {clearRect(){},drawImage:(...args)=>{this.lastImage=args[0]}}}
}
let delay=()=>0,fail=()=>false;
class FakeImage extends Element {
 constructor(){super('img');this.naturalWidth=0;this.naturalHeight=0;this.complete=false;}
 decode(){const u=this.src,bad=fail(u),ms=delay(u);
  return new Promise((resolve,reject)=>setTimeout(()=>{if(bad){reject(Error(u));return;}
   this.complete=true;this.naturalWidth=u.includes('_4dir.png')?3328:256;
   this.naturalHeight=u.includes('walk_4dir.png')?4480:u.includes('idle_4dir.png')?1120:360;resolve();},ms));
 }
}
globalThis.document={createElement:n=>new Element(n)};
globalThis.Image=FakeImage;

test('role-specific validated resources atomically replace prior cast and preserve logical kind',async()=>{
 const a=createPerson('agent'),el=a.el;
 assert.equal(await a.setCast({skin:'classic',who:'ink'}),true);
 assert.deepEqual([el.dataset.skin,el.dataset.who,el.dataset.role],['classic','ink','agent']);
 const poses={facing:'west',gait:1.2,walkMs:335,pose:'idle',weight:0,y:330};
 a.render(poses);
 assert.equal(el.dataset.frame,'walk-west-2');
 assert.equal(await a.setCast({skin:'modern',who:'peach'}),true);
 assert.deepEqual([el.dataset.skin,el.dataset.who,el.dataset.role,el.dataset.frame],['modern','peach','agent','walk-west-2']);
 assert.ok(el.children.filter(n=>n.name==='img').every(n=>n.src.includes('/skins/modern/people/peach-')));
 assert.ok(el.children.find(n=>n.name==='canvas').lastImage.src.includes('peach-walk_4dir'));
 a.render({pose:'eat',weight:1,phase:2.1,y:330});
 assert.equal(el.dataset.frame,'eat-bite');
 assert.equal(await a.setSkin('vintage'),true);
 assert.equal(el.dataset.who,'peach');assert.equal(el.dataset.frame,'eat-bite');
 assert.ok(el.children.filter(n=>n.name==='img').every(n=>n.src.includes('/skins/vintage/people/peach-')));
});
test('superseded cast, invalid selection, failed cast and retry never display wrong skin/who',async()=>{
 const a=createPerson('player'),el=a.el;
 await a.setCast({skin:'classic',who:'peach'});
 delay=u=>u.includes('/modern/')?40:1;
 const old=a.setCast({skin:'modern',who:'ink'});
 const latest=a.setCast({skin:'vintage',who:'peach'});
 assert.equal(await latest,true);
 assert.equal(await old,false);
 assert.deepEqual([el.dataset.skin,el.dataset.who,el.dataset.role],['vintage','peach','player']);
 assert.equal(await a.setCast({skin:'made-up',who:'ink'}),false);
 fail=u=>u.includes('/modern/')&&u.includes('ink-nap');
 assert.equal(await a.setCast({skin:'modern',who:'ink'}),false);
 assert.equal(el.dataset.castError,'modern:ink');assert.equal(el.style.visibility,'hidden');
 assert.deepEqual([el.dataset.skin,el.dataset.who],['vintage','peach']);
 fail=()=>false;delay=()=>0;
 assert.equal(await a.setSkin('modern'),true); // Retains failed desired role, not old committed role.
 assert.equal(el.dataset.castError,undefined);assert.equal(el.style.visibility,'');
 assert.deepEqual([el.dataset.skin,el.dataset.who,el.dataset.role],['modern','ink','player']);
 assert.ok(el.children.filter(n=>n.name==='img').every(n=>n.src.includes('/skins/modern/people/ink-')));
});
test('classic female desk offset and characterScale follow chosen art, not player/Agent role',async()=>{
 const a=createPerson('agent'),el=a.el,p=new Element('sprite'),g=new Element('wrapper');g.append(p);p.append(el);
 assert.equal(await a.setCast({skin:'classic',who:'ink'}),true);
 a.render({pose:'type',weight:1,y:255});assert.equal(el.style.translate,'');
 assert.equal(await a.setCast({skin:'classic',who:'peach'}),true);
 assert.notEqual(el.style.translate,'');
 assert.equal(g.style['--actor-height'],characterScale(255,'peach')/550*100+'%');
 assert.equal(el.dataset.frame,'type');
});


test('actorView setCast preserves route and pose transitions without resetting role control',async()=>{
 globalThis.matchMedia=()=>({matches:false,addEventListener(){}});
 globalThis.requestAnimationFrame=()=>1;
 const {actorView}=await import('../public/stage.js');
 const wrapper=new Element('wrapper'),sprite=new Element('sprite'),label=new Element('span');
 wrapper.append(sprite);wrapper.append(label);
 wrapper.querySelector=n=>n==='.sprite'?sprite:label;
 wrapper.dispatchEvent=()=>{};
 sprite.replaceChildren=(n)=>{for(const c of [...sprite.children])c.remove();sprite.append(n);};
 const a=actorView(wrapper,'agent');
 await a.setCast({skin:'classic',who:'ink'});a.snap({x:250,y:330});
 const walk=a.go({x:450,y:330},[{x:250,y:330},{x:450,y:330}]);
 a.frame(performance.now()+90);
 let point=a.point(),gait=sprite.children[0].dataset.frame;
 assert.equal(wrapper.dataset.walking,'true');
 await a.setCast({skin:'modern',who:'peach'});
 assert.equal(a.busy,true);assert.deepEqual(a.point(),point);assert.equal(wrapper.dataset.walking,'true');
 assert.equal(sprite.children[0].dataset.frame,gait);
 a.frame(performance.now()+5000);assert.equal(await walk,true);assert.deepEqual(a.point(),{x:450,y:330});
 const next=a.change({x:450,y:330},'type','north');
 a.frame(performance.now()+120);point=a.point();const weight=wrapper.dataset.poseWeight;
 await a.setCast({skin:'vintage',who:'ink'});
 assert.equal(a.busy,true);assert.deepEqual(a.point(),point);assert.equal(wrapper.dataset.pose,'type');
 assert.equal(wrapper.dataset.poseWeight,weight);a.frame(performance.now()+1000);
 assert.equal(await next,true);assert.equal(wrapper.dataset.poseWeight,'1.000');
 assert.equal(sprite.children[0].dataset.role,'agent');
});
