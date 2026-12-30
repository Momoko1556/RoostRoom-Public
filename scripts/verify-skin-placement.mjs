// The redesign is visual: no changes to plan, click targets, action stops or lighting.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const fixed={
 'public/layout.js':'c3f6966b4a03793ab3aa0cfbd4ec5c02fd4506b0',
 'public/motion.js':'39bf65cf388b5a91386f123b6390088e76ac2084',
 'public/stage.js':'8ba4c1e26191ac51bc371dcf4a24c70ded17241f',
};
for(const [relative,reference] of Object.entries(fixed)){
 const bytes=readFileSync(new URL('../'+relative,import.meta.url));
 const id=createHash('sha1').update('blob '+bytes.length+'\x00').update(bytes).digest('hex');
 assert.equal(id,reference,relative+' is not the approved layout/action revision');
}
console.log('PASS: all layout anchors and movement modules equal the v0.9.0 baseline.');
