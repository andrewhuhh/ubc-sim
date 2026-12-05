// Residence unit plans (activities/residences/unitplan.js): every box sits inside its unit (within the outer walls' thickness), each
// plan has as many hooks as homedata.js says, and the entrance, the bed and the wardrobe's face are reachable on foot
// from the entrance: a flood fill over the floor for a walker of the player's radius, blocked by every solid box it
// can't step onto (a bed frame is a step; a wardrobe or wall is not; decorfit.js). Then it packs each room with as much decor as
// decorfit.js accepts and walks it again, so no placement the economy allows can cut the bed or the locker off.
import { UNITS } from '../src/activities/residences/homedata.js';
import { UNIT_PLANS } from '../src/activities/residences/unitplan.js';
import { unreachable, seat, fits, extent, decorCap } from '../src/activities/residences/decorfit.js';
import { DECOR_PIECES, GRID, DECOR_MIN } from '../src/activities/residences/decordata.js';

/** How far a box may reach past the room's inner faces: into the outer wall's thickness (units.js WALL). */
const SLACK = 0.13;

const errors = [], fitted = [];
const fail = (msg) => errors.push(msg);

for (const u of UNITS) {
  const P = UNIT_PLANS[u.id];
  if (!P) { fail(u.id + ': no plan'); continue; }
  const [W, D, H] = P.size;
  P.boxes.forEach(([s, t, y, w, h, d, , solid], i) => {
    if (s - w / 2 < -SLACK || s + w / 2 > W + SLACK || t - d / 2 < -SLACK || t + d / 2 > D + SLACK || y < -0.03 || y + h > H + 0.05) fail(`${u.id}: box ${i} [${s}, ${t}, ${y}, ${w}, ${h}, ${d}] leaves the ${W} x ${D} x ${H} m unit`);
    if (typeof solid !== 'boolean') fail(`${u.id}: box ${i} has no solid flag`);
  });
  if (P.hooks.length !== u.hooks) fail(`${u.id}: ${P.hooks.length} hooks in the plan, ${u.hooks} in homedata.js`);
  for (const [s, t, y] of [...P.hooks, P.lamp]) if (s < -0.01 || s > W + 0.01 || t < -0.01 || t > D + 0.01 || y > H) fail(`${u.id}: hook or lamp at [${s}, ${t}, ${y}] outside the unit`);
  const [ds, dw] = P.door;
  if (ds - dw / 2 < 0 || ds + dw / 2 > W) fail(`${u.id}: the door leaves the door wall`);

  const lost = unreachable(P);
  if (lost.includes('door')) { fail(`${u.id}: no room to stand inside the door`); continue; }
  for (const name of lost) fail(`${u.id}: the ${name} at [${P[name]}] can't be reached from the door`);
  const bed = DECOR_PIECES.find((p) => p.kind === 'bed');
  if (fits(P, [], bed, seat(bed, P, 0, 0, 0))) fail(`${u.id}: bedding has no bed to go on`);
  if (decorCap(u.id) < DECOR_MIN) fail(`${u.id}: holds out ${decorCap(u.id)} decor pieces, under ${DECOR_MIN}`);

  // Fill the room with every piece the economy rules would accept, greedily over the grid, and walk it again.
  const placed = [];
  for (let k = 0; placed.length < 60 && k < 4; k++) {
    for (const piece of DECOR_PIECES.filter((p) => p.kind !== 'bed')) {
      for (let s = 0; s <= W; s += GRID) for (let t = 0; t <= D; t += GRID) for (let r = 0; r < 4; r++) {
        const at = seat(piece, P, s, t, r);
        if (at && !fits(P, placed, piece, at)) { placed.push({ piece, at }); s = t = Infinity; break; }
      }
    }
  }
  if (!placed.length) fail(`${u.id}: no decor piece fits anywhere`);
  const left = unreachable(P, placed.filter((o) => o.piece.kind === 'floor').map((o) => extent(o.piece, P, o.at)));
  if (left.length) fail(`${u.id}: ${placed.length} placed pieces cut off the ${left.join(' and ')}`);
  fitted.push(u.id + ' ' + placed.length);
}

if (errors.length) {
  for (const e of errors) console.error('✗ ' + e);
  process.exit(1);
}
console.log(`unitplan-check: ${UNITS.length} plans OK; decor packed in to the wall: ${fitted.join(', ')}`);
