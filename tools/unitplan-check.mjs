// Residence unit plans (activities/residences/unitplan.js): every box sits inside its unit (within the outer walls' thickness), each
// plan has as many hooks as homedata.js says, and the entrance, the bed and the wardrobe's face are reachable on foot
// from the entrance: a flood fill over the floor for a walker of the player's radius, blocked by every solid box it
// can't step onto (a bed frame is a step; a wardrobe or wall is not).
import { UNITS } from '../src/activities/residences/homedata.js';
import { UNIT_PLANS } from '../src/activities/residences/unitplan.js';

/** The walker's radius, the most it steps up (m), the head height it must clear and the grid step of the flood fill. */
const R = 0.36, STEP = 0.6, HEAD = 1.7, CELL = 0.05;
/** How far a box may reach past the room's inner faces: into the outer wall's thickness (units.js WALL). */
const SLACK = 0.13;

const errors = [];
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

  const block = P.boxes.filter(([, , y, , h, , , solid]) => solid && y < HEAD && y + h > STEP);
  const nx = Math.ceil(W / CELL), nz = Math.ceil(D / CELL), free = new Uint8Array(nx * nz), seen = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const s = (i + 0.5) * CELL, t = (j + 0.5) * CELL;
      if (s < R || s > W - R || t < R || t > D - R) continue;
      free[i * nz + j] = block.every(([bs, bt, , w, , d]) => {
        const dx = Math.max(Math.abs(s - bs) - w / 2, 0), dz = Math.max(Math.abs(t - bt) - d / 2, 0);
        return dx * dx + dz * dz >= R * R;
      }) ? 1 : 0;
    }
  }
  const cell = ([s, t]) => [Math.min(nx - 1, Math.max(0, Math.floor(s / CELL))), Math.min(nz - 1, Math.max(0, Math.floor(t / CELL)))];
  const near = ([s, t]) => {
    const [ci, cj] = cell([s, t]);
    let best = null, bd = Infinity;
    for (let i = Math.max(0, ci - 3); i <= Math.min(nx - 1, ci + 3); i++) for (let j = Math.max(0, cj - 3); j <= Math.min(nz - 1, cj + 3); j++) {
      const d = (i - ci) ** 2 + (j - cj) ** 2;
      if (free[i * nz + j] && d < bd) { bd = d; best = i * nz + j; }
    }
    return best;
  };
  const start = near([ds, 0.45]);
  if (start == null) { fail(`${u.id}: no room to stand inside the door`); continue; }
  const queue = [start];
  seen[start] = 1;
  while (queue.length) {
    const k = queue.pop(), i = Math.floor(k / nz), j = k % nz;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (a < 0 || b < 0 || a >= nx || b >= nz) continue;
      const m = a * nz + b;
      if (free[m] && !seen[m]) { seen[m] = 1; queue.push(m); }
    }
  }
  for (const [name, at] of [['bed', P.bed], ['locker', P.locker]]) {
    const k = near(at);
    if (k == null || !seen[k]) fail(`${u.id}: the ${name} at [${at}] can't be reached from the door`);
  }
}

if (errors.length) {
  for (const e of errors) console.error('✗ ' + e);
  process.exit(1);
}
console.log(`unitplan-check: ${UNITS.length} plans OK`);
