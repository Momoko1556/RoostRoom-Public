import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atProgress,direction,trajectory,WALK_SPEED,DEPTH_SPEED} from '../public/motion.js';
test('direction changes at turns and idle holds previous direction',()=>{
 assert.equal(direction(1,0),'east');assert.equal(direction(0,1),'south');
 assert.equal(direction(-1,0),'west');assert.equal(direction(0,-1),'north');
 assert.equal(direction(0,0,'east'),'east');
 const path=trajectory([{x:0,y:0},{x:100,y:0},{x:100,y:77}]);
 const mid=atProgress(path,.75);
 assert.equal(mid.facing,'south');assert.equal(mid.x,100);
 assert.ok(Math.abs(mid.y-38.5)<.01);
});
test('long trips are not accelerated by capping their duration',()=>{
 const path=trajectory([{x:30,y:100},{x:790,y:100}]);
 assert.equal(path.duration,760/WALK_SPEED*1000);
 assert.ok(path.duration>6500);
 const vertical=trajectory([{x:0,y:0},{x:0,y:WALK_SPEED*DEPTH_SPEED}]);
 assert.ok(Math.abs(vertical.duration-1000)<.01);
});
