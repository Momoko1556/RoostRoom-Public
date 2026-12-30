import test from 'node:test';
import assert from 'node:assert/strict';
import {lightAt} from '../public/daylight.js';
test('local dawn and dusk fade in opposite directions and stay dark through midnight',()=>{
 const at=(h,m=0)=>lightAt(new Date(2026,11,20,h,m));
 assert.deepEqual(at(0),at(23,59));
 assert.deepEqual(at(5,59),{period:'night',night:1});
 assert.equal(at(6).night,1);
 assert.deepEqual(at(6,15),{period:'dawn',night:.5});
 assert.deepEqual(at(6,30),{period:'day',night:0});
 assert.equal(at(18).night,0);
 assert.deepEqual(at(18,15),{period:'dusk',night:.5});
 assert.deepEqual(at(18,30),{period:'night',night:1});
});
