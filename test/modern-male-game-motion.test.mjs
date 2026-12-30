import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {skinFiles} from '../public/skin-files.js';
import {themeCastFileNames} from '../public/people.js';
import {skinAsset} from '../public/skins.js';
import {artPath} from '../art-paths.mjs';
const meta=JSON.parse(readFileSync(new URL('./modern-male-game-calibration.json',import.meta.url),'utf8'));
const bytes=path=>readFileSync(new URL('../public/paint/'+artPath('modern',path),import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
test('modern male gaming uses authored stable-body cels with original seated body and isolated hand changes',()=>{
 const path='people/ink-play-motion.webp';
 assert(skinFiles.modern.includes(path));assert(themeCastFileNames('modern').has('ink-play-motion.webp'));
 assert(skinAsset('modern','/paint/'+path).endsWith('?v=117'));
 assert.equal(sha(bytes(path)),meta.sha256);
 assert.equal(sha(bytes('people/ink-play.webp')),meta.sourceSha256);
 assert.equal(meta.width,256);assert.equal(meta.height,1080);assert.equal(meta.uniqueFrames,3);
 assert.equal(meta.alphaIdentical,true);assert.equal(meta.outsideSelectionIdentical,true);
 for(const f of Object.values(meta.frames)){assert(f.deltaPixels>30);assert(f.bbox[0]>=meta.bbox[0]);assert(f.bbox[1]>=meta.bbox[1]);assert(f.bbox[2]<=meta.bbox[2]);assert(f.bbox[3]<=meta.bbox[3]);}
});
