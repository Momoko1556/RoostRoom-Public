import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spots,route,walkable,W,H,passage,stations,artLayers} from '../public/layout.js';
test('floor blocks furniture and navigation goes around it',()=>{
 const start={x:650,y:421},end={x:650,y:343}, blocked={x:650,y:386};
 assert.equal(walkable(blocked.x,blocked.y),false);
 assert.deepEqual(route(start,blocked),[]);
 const path=route(start,end);
 assert.deepEqual(path[0],start);assert.deepEqual(path.at(-1),end);
 assert.ok(path.length>2);
 for(let i=1;i<path.length;i++)for(let f=0;f<=1;f+=.01)assert.ok(walkable(path[i-1].x+(path[i].x-path[i-1].x)*f,path[i-1].y+(path[i].y-path[i-1].y)*f));
 for(const p of Object.values(spots))assert.ok(walkable(p[0],p[1]),p[2]);
});

test('one traversable floor connects the study to the bedroom only through the passage',()=>{
 assert.equal(W,1160);assert.equal(H,550);
 const a={x:795,y:425},b={x:1025,y:295}, path=route(a,b);
 assert.deepEqual(path.at(-1),b);
 assert.ok(path.some((p,i)=>i>0&&path[i-1].x<passage.left&&p.x>passage.right));
 assert.equal(walkable(871,271),false);
 assert.equal(walkable(871,424),true);assert.equal(walkable(871,492),true);
 for(let i=1;i<path.length;i++)for(let f=0;f<=1;f+=.01)assert.ok(walkable(path[i-1].x+(path[i].x-path[i-1].x)*f,path[i-1].y+(path[i].y-path[i-1].y)*f));
 const tv=artLayers.find(([key])=>key==='tv'), sofa=artLayers.find(([key])=>key==='sofa');
 assert.ok(Math.abs(tv[1]+tv[3]/2-(sofa[1]+sofa[3]/2))<7);
 assert.equal(stations.tv.x,stations.sofa.x);assert.equal(stations.tv.y,stations.sofa.y);assert.equal(stations.tv.facing,'south');
});

test('reference layout maintains left-to-right anchors, two lounge aisles, and reachable fixtures',()=>{
 const get=name=>artLayers.find(([key])=>key===name);
 assert.ok(get('fridge')[1]<get('cabinet')[1]&&get('cabinet')[1]<spots.door[0]&&spots.door[0]<get('desk')[1]);
 const chair=get('chair-desk'), desk=get('desk'), rug=get('rug'), tea=get('tea'), bed=get('bed');
 assert.ok(Math.abs(chair[1]+chair[3]/2-(desk[1]+desk[3]/2))<3&&chair[2]>desk[2]);
 assert.ok(rug[1]<tea[1]&&rug[1]+rug[3]>tea[1]+tea[3]);
 assert.ok(bed[1]>passage.right);
 assert.ok(walkable(470,383)&&walkable(816,383));
 for(const [x,y] of Object.values(spots))for(const [tx,ty] of Object.values(spots))assert.ok(route({x,y},{x:tx,y:ty}).length);
});

test('treadmill and cat tree stay on opposite sides of the TV without blocking the arch',async()=>{
 const {artLayers,furnitureSeat,route,walkable,catPerches,spots}=await import('../public/layout.js');
 const [_,tx,ty,tw,th]=artLayers.find(([asset])=>asset==='treadmill');
 const [,vx,,vw]=artLayers.find(([asset])=>asset==='tv');
 const [,cx,cy,cw,ch]=artLayers.find(([asset])=>asset==='cat-tree');
 assert.ok(tx+tw<vx&&vx+vw<cx);
 const runner=furnitureSeat('treadmill','run','player');
 assert.ok(runner.mark.x>tx&&runner.mark.x<tx+tw&&runner.mark.y>ty&&runner.mark.y<ty+th);
 for(const role of ['player','agent']){
  const foot=furnitureSeat('cat','pet-cat',role).floor;
  assert.ok(walkable(foot.x,foot.y)&&route({x:241,y:306},foot).length>1);
 }
 assert.ok(catPerches.lower.y>catPerches.middle.y&&catPerches.middle.y>catPerches.upper.y);
 for(const p of Object.values(catPerches))assert.ok(p.x>cx&&p.x<cx+cw&&p.y>cy&&p.y<cy+ch);
 const [x,y]=spots.bedroom;
 assert.ok(route({x:839,y:423},{x,y}).length>1);
});

test('the marked left area contains a lateral runner and the cat-tree docks sit down-right',async()=>{
 const {artLayers,props,furnitureSeat,treadmillBelt,catPerches,route}=await import('../public/layout.js');
 const [,x,y,w,h]=artLayers.find(([name])=>name==='treadmill');
 assert.ok(x>=28&&x+w<=289&&w/h>1.85);
 const [,,,,tvHeight]=artLayers.find(([n])=>n==='tv');
 const [,,tvTop]=artLayers.find(([n])=>n==='tv');
 // The TV image has a small transparent footer; align visible contacts, not CSS boxes.
 assert.ok(Math.abs(y+h-(tvTop+tvHeight*347/351))<.5);
 assert.deepEqual(props.treadmill.slice(0,4),[x,y,w,h]);
 const [,cx,cy,cw,ch]=artLayers.find(([name])=>name==='cat-tree');
 assert.ok(cx>=920&&cy>=330&&cw>113&&cx+cw<=1140&&cy+ch<=548);
 assert.deepEqual(props.cat.slice(0,4),[cx,cy,cw,ch]);
 for(const action of ['pet-cat','tease-cat']){
  const right=furnitureSeat('cat',action,'player');
  const left=furnitureSeat('cat',action,'agent');
  assert.ok(right.mark.x>cx+cw&&right.mark.x<=1160-75);
  assert.ok(left.mark.x<cx&&left.mark.x>894);
  for(const seat of [left,right])assert.ok(route({x:241,y:306},seat.floor).length>1);
 }
 for(const role of ['player','agent']){
  const runner=furnitureSeat('treadmill','run',role);
  assert.equal(runner.facing,'west');
  assert.ok(route({x:241,y:306},runner.floor).length>1);
  assert.ok(runner.mark.x>treadmillBelt.x&&runner.mark.x<treadmillBelt.x+treadmillBelt.w&&
    runner.mark.y>treadmillBelt.y&&runner.mark.y<treadmillBelt.y+treadmillBelt.h);
 }
 assert.ok(Math.abs((catPerches.lower.x-cx)/cw-.487)<=.015&&Math.abs((catPerches.lower.y-cy)/ch-.918)<=.015);
});
