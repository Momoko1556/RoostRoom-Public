import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {skinFiles} from '../public/skin-files.js';
import {themeCastFileNames} from '../public/people.js';
import {skinAsset} from '../public/skins.js';
import {artPath} from '../art-paths.mjs';
const data=JSON.parse(readFileSync(new URL('./female-game-calibration.json',import.meta.url),'utf8'));
test('all three female sofa-game poses use independently authored fixed-body atlases',()=>{
 for(const [skin,meta] of Object.entries(data)){
  const path='people/peach-play-motion.webp';
  assert(skinFiles[skin].includes(path));assert(themeCastFileNames(skin).has('peach-play-motion.webp'));
  assert(skinAsset(skin,'/paint/'+path).endsWith('?v=116'));
  const bytes=readFileSync(new URL('../public/paint/'+artPath(skin,path),import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),meta.sha256);
 }
 assert.equal(Object.keys(data).length,3);
});
