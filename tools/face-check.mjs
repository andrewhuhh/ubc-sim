// The face data (player/facedata.js) and the indexed body merge (player/meshmerge.js): every expression the avatar can
// name exists and stays in range, a blink is shorter than its periods, and the face bones start where the body's end,
// so the head's paint group covers them and garments.js (which feeds the baked thumbnails) needs no change.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { FACE, BLINK, EXPRESSION, FACE_MOVE } = await import('../src/player/facedata.js');
const { STANCE } = await import('../src/player/posedata.js');

for (const id of ['rest', 'wave', 'cheer', 'fall', 'doze', ...Object.keys(STANCE)]) assert.ok(EXPRESSION[id], 'an expression for ' + id);
for (const [id, e] of Object.entries(EXPRESSION)) {
  assert.deepEqual(Object.keys(e), ['smile', 'up', 'tilt', 'shut'], id + ' has the four face values');
  assert.ok(e.smile >= 0 && e.smile <= 1 && Math.abs(e.up) <= 1 && Math.abs(e.tilt) <= 0.5 && (e.shut === 0 || e.shut === 1), id + ' is in range');
}
assert.ok(BLINK.every.every((e) => e > 10 * BLINK.shut) && BLINK.scale > 0 && BLINK.scale < 0.3, 'a blink is brief');
assert.ok(FACE_MOVE.flat > 0 && FACE_MOVE.flat < 0.2 && FACE_MOVE.up < FACE.brow.at[1] - FACE.eyes[1], 'a raised brow stays on the forehead and a flat mouth keeps some height');
assert.ok(FACE.mouth.at[1] < FACE.eyes[1] && FACE.eyes[1] < FACE.brow.at[1], 'mouth under eyes under brows');

const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const group = JSON.parse(src('src/player/garments.js').match(/export const BONE_GROUP = (\[[^\]]*\]);/)[1]);
assert.equal(group.length, 19, 'the body has 19 bones; the face bones follow (meshmerge.js FACE_BONE)');
assert.match(src('src/player/look.js'), /mergeIndexed\(parts\)/, 'buildBody merges indexed');
assert.match(src('src/player/avatar.js'), /this\.faceOff = \(mask & 1\) === 1/, 'the face hides with the head in first person');
console.log('face-check: ' + Object.keys(EXPRESSION).length + ' expressions: ok');
