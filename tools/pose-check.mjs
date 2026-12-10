// The pose byte and the stance mode on the wire (player/posedata.js, net/protocol.js): every pose byte a client sends
// fits the two bits the movement state gives it, a receiver reads back what was sent, a client from before the
// 'stance' mode still draws something sensible, and the server's mode tables know the mode.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { POSES, GAIT, STANCE, STANCE_BYTE, HERO_BYTE, WALL_BYTE, FLOOR_BYTE, peerPose } = await import('../src/player/posedata.js');
const { MODES, writeState, readState, stateBytes } = await import('../src/net/protocol.js');
const { BOOTH_POSES } = await import('../src/player/boothdata.js');

// net.js packs pose & 3 beside the act and the flashlight; the state's bytes carry it through the server.
const wire = (mode, pose) => {
  const a = [1000, 1, 2, 3, 0.5, MODES.indexOf(mode), 0, 7, null, (pose & 3) | (5 << 2)], dv = new DataView(new ArrayBuffer(stateBytes(a)));
  writeState(dv, 0, a);
  const b = readState(dv, 0);
  return { mode: MODES[b[5]] || 'idle', pose: b[9] & 3, act: (b[9] >> 2) & 63 };
};

for (const [k, v] of Object.entries({ ...WALL_BYTE, ...STANCE_BYTE, HERO_BYTE, FLOOR_BYTE })) assert.ok(Number.isInteger(v) && v >= 0 && v < 4, k + ' (' + v + ') must fit two bits');
assert.notEqual(WALL_BYTE.left, WALL_BYTE.right);

// Wall-runs: the side survives, and neither side reads as crouched or as a stance.
for (const [side, want] of [['right', 1], ['left', -1]]) {
  const got = wire('wallrun', WALL_BYTE[side]), body = peerPose(got.mode, got.pose);
  assert.deepEqual(body, { stance: null, wall: want, crouch: false, slide: false }, 'a wall-run on the ' + side);
  assert.equal(got.act, 5, 'the act beside the pose survives');
}

// Stances: each pose that names one reaches a peer as that stance, standing.
assert.deepEqual(MODES.slice(0, 11), ['idle', 'walk', 'air', 'climb', 'ride', 'swim', 'sit', 'drive', 'study', 'wallrun', 'ready'], 'mode indexes are the wire format: append only');
for (const [id, g] of Object.entries(GAIT)) {
  assert.ok(g[0] === 'floorSit' || MODES.includes(g[0]), id + ' is sent as a mode peers know');
  if (!g[2]) continue;
  assert.ok(STANCE[g[2]] && g[2] in STANCE_BYTE, id + ' names a stance');
  const got = wire(g[0], STANCE_BYTE[g[2]]);
  assert.deepEqual(peerPose(got.mode, got.pose), { stance: g[2], wall: 0, crouch: false, slide: false }, 'the ' + id + ' pose');
  // A client from before the stance mode reads it as idle: plain standing or the hero keys, never a crouch.
  const old = got.mode === 'stance' ? 'idle' : got.mode;
  assert.ok(got.pose === 0 || got.pose === HERO_BYTE, id + ' falls back to standing or hero on an older client (' + old + ', ' + got.pose + ')');
}
for (const id of Object.keys(POSES)) assert.ok(GAIT[id], 'the ' + id + ' pose has a gait');
for (const p of BOOTH_POSES) assert.ok(!p.stance || STANCE[p.stance], 'the Photobooth pose ' + p.id + ' names a stance');
for (const keys of Object.values(STANCE)) for (const k of Object.keys(keys)) assert.match(k, /^(hip(Y|Z|X|Yaw|Roll)|sp[XYZ]|ch[XY]|hd[XYZ]|(th[XYZ]|kn|ft|sh[XYZ]|up|el[XZ]|ha[XZ])[01])$/, k + ' is an avatar pose key');

// Crouch and slide still read on foot, and a study's byte is never a stance.
assert.deepEqual(peerPose('idle', 1), { stance: null, wall: 0, crouch: true, slide: false });
assert.deepEqual(peerPose('walk', 2), { stance: null, wall: 0, crouch: true, slide: true });
assert.deepEqual(peerPose('sit', 1), { stance: null, wall: 0, crouch: false, slide: false });
assert.equal(peerPose('study', 3).stance, null);
// A study's byte is its own: bit 1 is the book, bit 2 a desk seat (net/players.js). No value of it reads as a stance, a wall side, a crouch or a slide.
for (let b = 0; b < 4; b++) assert.deepEqual(peerPose('study', wire('study', b).pose), { stance: null, wall: 0, crouch: false, slide: false }, 'a study byte of ' + b);
for (let b = 0; b < 4; b++) assert.equal(wire('study', b).pose, b, 'a study byte of ' + b + ' crosses the wire whole');

// The server: a posing player is on foot (the hub zones let them in and keep them) and has a top speed of its own.
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
for (const set of ['INSIDE', 'AFOOT']) assert.match(src('server/hubzone.js'), new RegExp('const ' + set + " = new Set\\(\\[[^\\]]*'stance'"), 'hubzone.js ' + set + ' has the stance mode');
assert.match(src('server/region.js'), /export const TOP = \{[^}]*\bstance: FOOT\b/, 'region.js TOP has the stance mode');
assert.match(src('server/flagtext.js'), /const MODE = \{[^}]*\bstance:/, 'flagtext.js names the stance mode');
console.log('pose-check: ' + Object.keys(STANCE).length + ' stances, ' + MODES.length + ' modes: ok');
