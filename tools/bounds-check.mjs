// Checks the map's bounds (src/world/bounddata.js) against the baked data and each other: CONTENT is the box
// data/campus.json was baked over; SAFE holds CONTENT and the play area an older client clamps to (the previous
// data.bounds less 5 m, so a stale client never reaches the edge of SAFE, let alone HARD); HARD is SAFE grown by HARD_PAD,
// and HARD_PAD covers the fastest legal speed for the whole countdown; the fountain return lies well inside SAFE.
// Run: node tools/bounds-check.mjs
import fs from 'node:fs';
import { CONTENT, SAFE, HARD, HARD_PAD, OUT, RETURN, within } from '../src/world/bounddata.js';
import { TOP_SPEED } from '../src/world/vehicledata.js';

/** data.bounds before AGA-437 grew it: what a client built before then clamps the player to, 5 m inside. */
const LEGACY = [-2070.5, -2432.6, 1925.2, 2211.5];

const fails = [];
const fail = (msg) => fails.push(msg);
const holds = (outer, inner, pad = 0) => inner[0] >= outer[0] + pad && inner[1] >= outer[1] + pad && inner[2] <= outer[2] - pad && inner[3] <= outer[3] - pad;
const data = JSON.parse(fs.readFileSync('data/campus.json', 'utf8'));

if (data.bounds.join() !== CONTENT.join()) fail('data/campus.json bounds ' + data.bounds.join(', ') + ' are not CONTENT ' + CONTENT.join(', '));
if (CONTENT[0] !== LEGACY[0] || CONTENT[1] !== LEGACY[1]) fail('CONTENT moved its min corner, which the baked rasters decode from');
if (!holds(SAFE, CONTENT)) fail('SAFE does not hold CONTENT');
if (!holds(SAFE, LEGACY.map((v, i) => (i < 2 ? v + 5 : v - 5)))) fail("SAFE does not hold an older client's clamp");
if (HARD.some((v, i) => v !== (i < 2 ? SAFE[i] - HARD_PAD : SAFE[i] + HARD_PAD))) fail('HARD is not SAFE grown by HARD_PAD');
if (HARD_PAD < TOP_SPEED * OUT.count + 100) fail('HARD_PAD ' + HARD_PAD + ' m leaves the fastest vehicle (' + TOP_SPEED + ' m/s) under 100 m to spare over ' + OUT.count + ' s');
if (!within(SAFE, RETURN.x, RETURN.z, -500)) fail('the fountain return is within 500 m of the edge of SAFE');

if (fails.length) {
  for (const f of fails) console.error('bounds-check: ' + f);
  process.exit(1);
}
console.log('bounds-check: CONTENT is the baked box, SAFE holds it and an older client, HARD is ' + HARD_PAD + ' m out, the fountain is inside: OK');
