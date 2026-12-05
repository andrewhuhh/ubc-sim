import * as THREE from 'three';

const BIKE_LANE = 1.5, SYMBOL = 50;
// A bicycle in metres, x to the rider's right and y ahead: wheel centres, then the frame and the sharrow chevrons as segments.
const WHEELS = [[-0.42, 0.3], [0.42, 0.3]], RIM = 0.27;
const FRAME = [[-0.42, 0.3, 0, 0.3], [0, 0.3, -0.12, 0.72], [-0.12, 0.72, 0.32, 0.72], [0, 0.3, 0.32, 0.72], [0.32, 0.72, 0.42, 0.3], [-0.26, 0.8, 0.02, 0.8], [0.26, 0.86, 0.44, 0.86]];
const CHEVRONS = [[-0.4, 1.25, 0, 1.55], [0, 1.55, 0.4, 1.25], [-0.4, 1.6, 0, 1.9], [0, 1.9, 0.4, 1.6]];
const BUS_RED = new THREE.Color('#a04e42'), BUS_TEXT = 80, LANE = 3.3;
// Block letters in a 0.6 by 1 box, x to the reader's right and y ahead, as segments.
const LETTERS = {
  B: [[0, 0, 0, 1], [0, 1, 0.48, 1], [0.48, 1, 0.6, 0.88], [0.6, 0.88, 0.6, 0.62], [0.6, 0.62, 0.48, 0.5], [0, 0.5, 0.48, 0.5], [0.48, 0.5, 0.6, 0.38], [0.6, 0.38, 0.6, 0.12], [0.6, 0.12, 0.48, 0], [0.48, 0, 0, 0]],
  U: [[0, 1, 0, 0], [0, 0, 0.6, 0], [0.6, 0, 0.6, 1]],
  S: [[0.6, 1, 0, 1], [0, 1, 0, 0.5], [0, 0.5, 0.6, 0.5], [0.6, 0.5, 0.6, 0], [0.6, 0, 0, 0]],
};
// Turn arrows in metres: the shaft, then per turn bit (1 left, 2 through, 4 right) the arm's direction from the shaft top.
const SHAFT = 2.4, ARM = 1, HEAD = 1.1;
const ARMS = [[1, -0.51, 0.86], [2, 0, 1], [4, 0.51, 0.86]];

/** Where a road is `d` metres back from its end (ahead 1) or its start (ahead -1), and the travel direction there. */
function fromEnd(r, ahead, d) {
  const n = r.p.length / 2;
  for (let k = 0; k + 1 < n; k++) {
    const i = ahead > 0 ? n - 1 - k : k, j = i - ahead;
    const x = r.p[i * 2], z = r.p[i * 2 + 1], dx = x - r.p[j * 2], dz = z - r.p[j * 2 + 1], len = Math.hypot(dx, dz);
    if (len < 0.01) continue;
    if (d <= len) return { x: x - (dx / len) * d, z: z - (dz / len) * d, fx: dx / len, fz: dz / len };
    d -= len;
  }
  return null;
}

/**
 * Paint along lanes, drawn into the marking tiles through `quad` (a centred rectangle) and `tri` (three [x, z] points),
 * skipping wherever `calm` says a junction hold, stop line or crosswalk is: cycle lanes (roads[].c, [left, right] of the
 * line) as a solid line BIKE_LANE in from the kerb with a bicycle every SYMBOL m, or a sharrow in the middle of a shared
 * lane; bus lanes (roads[].bl) as a red lane with BUS every BUS_TEXT m; and one turn arrow per lane (roads[].tf, tb) near
 * the end it leads to. Symbols face the traffic on their side.
 */
export function* paintLanes(roads, { quad, tri, calm, white }) {
  const seg = (x, z, fx, fz, ax, ay, bx, by, stretch, hw = 0.045) => {
    const rx = -fz, rz = fx, px = x + rx * ax + fx * ay * stretch, pz = z + rz * ax + fz * ay * stretch;
    const qx = x + rx * bx + fx * by * stretch, qz = z + rz * bx + fz * by * stretch, l = Math.hypot(qx - px, qz - pz);
    if (l > 0.01) quad((px + qx) / 2, (pz + qz) / 2, (qx - px) / l, (qz - pz) / l, l / 2 + hw, hw, white);
  };
  const WHITE = white;
  // Cycle lanes (roads[].c, [left, right] of the line): a solid line BIKE_LANE in from the kerb and a bicycle every SYMBOL m,
  // or a sharrow in the middle of a shared lane, both facing the traffic on that side and gapped at junctions and crosswalks.
  const bike = (x, z, fx, fz, shared) => {
    const st = 2;
    for (const [cx, cy] of WHEELS) {
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2, b = ((k + 1) / 10) * Math.PI * 2;
        seg(x, z, fx, fz, cx + Math.cos(a) * RIM, cy + (Math.sin(a) * RIM) / st, cx + Math.cos(b) * RIM, cy + (Math.sin(b) * RIM) / st, st);
      }
    }
    for (const s of FRAME) seg(x, z, fx, fz, ...s, st);
    if (shared) for (const s of CHEVRONS) seg(x, z, fx, fz, ...s, st);
  };
  for (const [ri, r] of roads.entries()) {
    if (!(ri & 15)) yield;
    if (!r.c) continue;
    const sides = [[-1, r.c[0]], [1, r.c[1]]].filter(([, k]) => k);
    let s = 0;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
      for (const [side, kind] of sides) {
        const ahead = r.o ? r.o : side, fx = ux * ahead, fz = uz * ahead;
        if (kind === 1) {
          const o = side * (r.w / 2 - BIKE_LANE);
          for (let u = 0; u < len; u += 2) {
            const v = Math.min(len, u + 2), cx = ax + ux * (u + v) / 2 + nx * o, cz = az + uz * (u + v) / 2 + nz * o;
            if (calm(cx, cz)) quad(cx, cz, ux, uz, (v - u) / 2 + 0.02, 0.075, WHITE);
          }
        }
        const o = side * (kind === 1 ? r.w / 2 - BIKE_LANE / 2 : Math.max(1.2, r.w / 2 - 1.6));
        for (let u = (SYMBOL / 2 - (s % SYMBOL) + SYMBOL) % SYMBOL; u < len; u += SYMBOL) {
          const cx = ax + ux * u + nx * o, cz = az + uz * u + nz * o;
          if (calm(cx, cz) && calm(cx + fx * 4, cz + fz * 4) && calm(cx - fx * 2, cz - fz * 2)) bike(cx - fx, cz - fz, fx, fz, kind === 2);
        }
      }
      s += len;
    }
  }

  for (const [ri, r] of roads.entries()) {
    if (!(ri & 15)) yield;
    if (!r.bl) continue;
    const [n, ...lanes] = r.bl, lw = Math.min(LANE, r.w / n);
    let s = 0;
    for (let i = 0; i + 3 < r.p.length; i += 2) {
      const ax = r.p[i], az = r.p[i + 1], dx = r.p[i + 2] - ax, dz = r.p[i + 3] - az, len = Math.hypot(dx, dz);
      if (len < 0.01) continue;
      const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
      for (const k of lanes) {
        const left = r.w / 2 - (n - k) * lw, kerb = k === n - 1 && r.c?.[1] === 1 ? r.w / 2 - BIKE_LANE - 0.1 : left + lw, o = (left + kerb) / 2, half = (kerb - left) / 2;
        for (let u = 0; u < len; u += 2) {
          const v = Math.min(len, u + 2), mx = ax + ux * (u + v) / 2, mz = az + uz * (u + v) / 2;
          if (!calm(mx + nx * o, mz + nz * o)) continue;
          quad(mx + nx * o, mz + nz * o, ux, uz, (v - u) / 2 + 0.02, half - 0.1, BUS_RED);
          if (k > 0) quad(mx + nx * (o - half), mz + nz * (o - half), ux, uz, (v - u) / 2 + 0.02, 0.1, WHITE);
        }
        for (let u = (BUS_TEXT / 2 - (s % BUS_TEXT) + BUS_TEXT) % BUS_TEXT; u < len; u += BUS_TEXT) {
          const cx = ax + ux * u + nx * o, cz = az + uz * u + nz * o;
          if (!calm(cx, cz) || !calm(cx + ux * 3, cz + uz * 3)) continue;
          [...'BUS'].forEach((ch, c) => {
            for (const [x0, y0, x1, y1] of LETTERS[ch]) seg(cx, cz, ux, uz, x0 + (c - 1) * 0.85 - 0.3, y0, x1 + (c - 1) * 0.85 - 0.3, y1, 2.5, 0.12);
          });
        }
      }
      s += len;
    }
  }

  for (const [ri, r] of roads.entries()) {
    if (!(ri & 15)) yield;
    for (const [lanes, ahead] of [[r.tf, 1], [r.tb, -1]]) {
      if (!lanes) continue;
      const n = lanes.length, lw = Math.min(LANE, (r.o ? r.w : r.w / 2) / n);
      lanes.forEach((bits, k) => {
        if (!bits) return;
        const o = r.w / 2 - (r.c?.[ahead > 0 ? 1 : 0] === 1 ? BIKE_LANE : 0) - (n - k - 0.5) * lw;
        for (let d = 8; d <= 30; d += 2) {
          const at = fromEnd(r, ahead, d);
          if (!at) return;
          const fx = at.fx * ahead, fz = at.fz * ahead, x = at.x - fz * o, z = at.z + fx * o;
          if (!calm(x, z) || !calm(x + fx * 5, z + fz * 5)) continue;
          seg(x, z, fx, fz, 0, 0, 0, SHAFT, 1, 0.12);
          for (const [bit, ax, ay] of ARMS) {
            if (!(bits & bit)) continue;
            const sx = ax * ARM, sy = SHAFT + ay * ARM, px = -ay, py = ax;
            seg(x, z, fx, fz, 0, SHAFT, sx, sy, 1, 0.12);
            const at2 = (lx, ly) => [x - fz * lx + fx * ly, z + fx * lx + fz * ly];
            tri([at2(sx + ax * HEAD, sy + ay * HEAD), at2(sx + px * 0.45, sy + py * 0.45), at2(sx - px * 0.45, sy - py * 0.45)]);
          }
          return;
        }
      });
    }
  }
}
