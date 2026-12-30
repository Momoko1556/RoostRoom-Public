import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {artPath} from '../art-paths.mjs';
import {skinAsset,hasSkinFile} from '../public/skins.js';
import {themeCastFileNames} from '../public/people.js';
const root=new URL('../',import.meta.url);
const m=JSON.parse(readFileSync(new URL('test/cat-art-calibration.json',root),'utf8'));
const expected=['pet-cat-0','pet-cat-1','pet-cat-2','tease-cat-0','tease-cat-1','tease-cat-2'];
test('all six casts have two authored cat actions, three calibrated cels each',()=>{
 assert.deepEqual(m.canvas,[320,360]);assert.deepEqual(m.anchor,[160,338]);
 let count=0;for(const skin of ['classic','modern','vintage'])for(const role of ['ink','peach']){
  const frames=m.roles[skin+'-'+role];assert.deepEqual(Object.keys(frames).sort(),expected.slice().sort());
  for(const action of expected){
   const info=frames[action],name='people/'+role+'-'+action+'.webp';
   assert(hasSkinFile(skin,name));assert(themeCastFileNames(skin).has(name.slice(7)));
   assert.equal(info.file,'public/paint/'+artPath(skin,name));
   assert.match(skinAsset(skin,'/paint/'+name),skin==='classic'&&action.startsWith('pet-cat')?/\?v=106$/:/\?v=105$/);
   const bytes=readFileSync(new URL(info.file,root));assert.equal(bytes.subarray(0,4).toString(),'RIFF');
   assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256);
   assert.equal(info.footAnchor[0],160);assert(Math.abs(info.footAnchor[1]-338)<=1);
   assert(info.headBandWide/info.standingSideBand>=.92&&info.headBandWide/info.standingSideBand<=1.08);
   if(skin==='classic'&&action.startsWith('pet-cat')){
    assert.equal(info.stanceLocked,true);
    assert.equal(info.headHeight,info.standingHeadHeight);
    assert.equal(info.headBandWide,info.standingSideBand);
    assert.equal(createHash('sha256').update(readFileSync(new URL(info.standingSourcePath,root))).digest('hex'),info.standingSourceSha256);
    assert(info.lockedRegions.headRows.endYExclusive>=110);
    assert.equal(info.lockedRegions.lowerBody.endYExclusive,360);
   }
   assert(info.alphaBBox[0]>=0&&info.alphaBBox[1]>=0&&info.alphaBBox[2]<=320&&info.alphaBBox[3]<=360);
   assert(info.contact[0]>160&&info.contact[0]<=320&&info.contact[1]>=0&&info.contact[1]<=360);
   count++;
  }
  for(const action of ['pet-cat','tease-cat'])assert.equal(new Set(expected.filter(a=>a.startsWith(action)).map(a=>frames[a].sha256)).size,3);
 }
 assert.equal(count,36);
});
