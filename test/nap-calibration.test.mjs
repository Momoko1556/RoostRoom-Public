import {artPath} from '../art-paths.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {characterScale,napPairFrame,napHeadScale} from '../public/people.js';
import {castMotion} from '../public/cast-motion.js';
import {furnitureSeat} from '../public/layout.js';

const root=new URL('../',import.meta.url);
const m=JSON.parse(readFileSync(new URL('test/nap-calibration.json',root),'utf8'));
function project(p,q,size,rect){
 return Math.hypot((p[0]-q[0])*rect[0]/size[0],(p[1]-q[1])*rect[1]/size[1]);
}
function geometry(role,which){
 if(which==='paired')return [napPairFrame.w,napPairFrame.h];
 const worldY=furnitureSeat('sofa','nap',role==='peach'?'player':'agent').mark.y;
 assert.equal(worldY,m.worldY);
 const subjectScale=characterScale(worldY,role)/318;
 return [subjectScale*256,subjectScale*360];
}
test('reviewed couch-nap head landmarks are bound to exact raster revisions',()=>{
 assert.deepEqual(Object.keys(m.roles).sort(),['ink','peach']);
 assert.ok(m.tolerance>0&&m.tolerance<=.07);
 for(const [path,asset] of Object.entries(m.assets)){
  assert.equal(createHash('sha256').update(readFileSync(new URL('public/'+path,root))).digest('hex'),asset.sha256,
   'Artwork changed: re-measure reviewed landmarks and repeat the real browser proof: '+path);
  for(const {crown,chin} of Object.values(asset.landmarks))for(const [x,y] of [crown,chin]){
   assert.ok(x>=0&&y>=0&&x<asset.canvas[0]&&y<asset.canvas[1],path);
  }
 }
});
test('solo and paired images hold the approved per-role head size at couch depth',()=>{
 for(const [role,{target,solo,paired}] of Object.entries(m.roles)){
  assert.equal('paint/'+artPath('classic',napPairFrame.src.split('?')[0].slice(7)),paired);
  const lengths=[];
  for(const [type,path] of Object.entries({solo,paired})){
   const asset=m.assets[path],{crown,chin}=asset.landmarks[role];
   const height=project(crown,chin,asset.canvas,geometry(role,type))*(type==='solo'?(castMotion.classic?.[role]?.napHead??napHeadScale[role]):1);
   lengths.push(height);
   assert.ok(Math.abs(height-target)/target<=m.tolerance,`${role} ${type}: ${height.toFixed(2)} vs ${target}`);
  }
  assert.ok(Math.abs(lengths[0]-lengths[1])/target<=m.tolerance,`${role}: solo ${lengths[0]} vs paired ${lengths[1]}`);
 }
});
