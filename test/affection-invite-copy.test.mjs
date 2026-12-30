import test from 'node:test';
import assert from 'node:assert/strict';
import {affectionInviteText} from '../public/handhold-pairs.js';
test('affection invitation copy asks consent naturally for every supported gesture',()=>{
 assert.deepEqual(['hold-hands','kiss','hug','lift'].map(affectionInviteText),['可以牵手吗？','可以亲亲吗？','可以抱抱吗？','可以举高高吗？']);
 assert.equal(affectionInviteText('unrecognized'),null);
});
