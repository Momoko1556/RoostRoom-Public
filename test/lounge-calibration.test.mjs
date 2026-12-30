import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {characterScale} from '../public/people.js';
import {furnitureSeat} from '../public/layout.js';
const m=JSON.parse(readFileSync(new URL('./lounge-calibration.json',import.meta.url),'utf8'));
test('all reviewed front lounge poses keep each role’s established head scale',()=>{
 assert.ok(m.tolerance>0&&m.tolerance<=.08);
 assert.deepEqual(m.poses.map(p=>p.role+'-'+p.pose).sort(),['ink-play','ink-read','ink-sit','peach-play','peach-read','peach-sit']);
 for(const p of m.poses){
  const bytes=readFileSync(new URL('../public/'+p.path,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),p.sha256,'Re-measure new artwork and inspect the live room: '+p.path);
  const seat=furnitureSeat('sofa',p.pose,p.role==='peach'?'player':'agent');
  assert.equal(seat.mark.y,m.worldY);
  const [w,h]=p.canvas;
  for(const [x,y] of [p.crown,p.chin])assert.ok(x>=0&&x<w&&y>=0&&y<h,p.path);
  const k=characterScale(seat.mark.y,p.role)/318;
  const head=Math.hypot(p.crown[0]-p.chin[0],p.crown[1]-p.chin[1])*k;
  const expected=m.canonical[p.role];
  assert.ok(Math.abs(head-expected)<=m.tolerance*expected,`${p.path}: ${head.toFixed(2)} vs ${expected}`);
 }
});
