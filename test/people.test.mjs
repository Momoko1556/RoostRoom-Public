import {test} from 'node:test';
import assert from 'node:assert/strict';
import {characterScale,sheetFrame,mealFrame} from '../public/people.js';
import {stations,spots,artLayers,walkable} from '../public/layout.js';

test('characters match reference height at standing point and maintain room perspective',()=>{
 // At the entry threshold, the rendered bodies have ample clearance under the visible jamb.
 const jamb=205;
 for(const role of ['ink','peach'])assert.ok(characterScale(spots.door[1],role)<jamb*.88);
 assert.equal(characterScale(365),196.1);
 const height=[235,245,280,300,365,480,550].map(y=>characterScale(y));
 assert.ok(height.every((h,i)=>i===0||h>height[i-1]));
 assert.ok(Math.abs(characterScale(365,'peach')/characterScale(365)-.94)<1e-12);
});
test('four-direction movement uses all four original authored walk cels',()=>{
 for(const [row,facing] of ['south','east','west','north'].entries()){
  assert.deepEqual([0,167,334,501,668].map(ms=>sheetFrame(facing,ms)),[0,1,2,3,0].map(column=>({row,column})));
 }
});
test('sitting feet remain on floor and carried depth puts actors ahead of sofa, behind tea table',()=>{
 assert.equal(stations.sofa.x,spots.sofa[0]);assert.equal(stations.sofa.y,spots.sofa[1]);
 assert.deepEqual(stations.sofa,stations.tv);
 const front=artLayers.find(([asset])=>asset==='sofa-front').at(-1);
 const table=artLayers.find(([asset])=>asset==='tea').at(-1);
 assert.ok(stations.sofa.depth>front&&stations.sofa.depth<table);
});

test('the meal cycles through hand-up, bite, chew and hand-down frames',()=>{
 const sample=[0,.2,.35,.55,.9,1.5].map(i=>mealFrame(i*Math.PI*2));
 assert.deepEqual(sample,['eat-hold','eat-raise','eat-bite','eat-chew','eat-lower','eat-lower']);
});

test('video jogging loop plays 16 distinct poses without a duplicated end frame',async()=>{
 const {jogFrame,jogFrames}=await import('../public/people.js');
 const frames=Array.from({length:16},(_,i)=>jogFrame((i+.5)*Math.PI/8));
 assert.deepEqual(frames,jogFrames);
 assert.equal(new Set(frames).size,16);
 assert.equal(jogFrame(2*Math.PI),frames[0]);
 assert.equal(jogFrame(-.001),frames[15]);
});

test('the first walkable row in front of either armrest clears the sofa overlay',()=>{
 const front=artLayers.find(([asset])=>asset==='sofa-front').at(-1);
 for(const x of [530,786]){
  assert.equal(walkable(x,334),false);
  assert.equal(walkable(x,335),true);
  assert.ok(335>front);
  assert.ok(278<front);
 }
});
