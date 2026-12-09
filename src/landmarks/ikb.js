import * as THREE from 'three';
import { heightAt, baseOf, GROUND } from '../world/terrain.js';
import { colliders, ARCH } from '../world/colliders.js';
import { mean, inside, obb, at, rect, T } from './shapes.js';

// Irving K. Barber Learning Centre: the 1925 Main Library's granite heritage core (Sharp & Thompson) between the 2005
// North Wing and the 2008 South Wing (Downs Archambault with HHPA). The core is the footprint's bump toward Main Mall:
// its front range (Peña Room, the twin-stair entrance hall under its gable, Dodson Room) and behind it the Concourse,
// now the Chapman Learning Commons, a 100 x 50 ft hall rising above the new wings to a pitched roof. Heights follow
// HRDEM 2 m elevation data (wing roofs about 17 m over the East Mall sidewalk, the heritage ridge 23 to 25 m); the
// Main Mall door opens on Level 2, the interior's door level (places/ikb.js), about 2.5 m over the plaza.
// Local frame: s along the long walls, t toward Main Mall and the clock tower.

const STONE = '#dfe0de';
/** Heights above the Level 2 floor: the wing roofs, the front range's parapet, the gable bay, the Concourse walls and ridge. */
export const IKB_H = { roof: 13.6, front: 14, bay: 17, walls: 16, ridge: 21 };
/** Depth of the front range (Main Mall face to the Concourse's south wall) and of the Concourse, metres. */
const RANGE = 15.5, CONCOURSE = 15.8, BAY = 6, DOOR = 3.4, NICHE = 0.6;

function frameOf(p) {
  let a = 0, best = 0;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], len = Math.hypot(dx, dz);
    if (len > best) { best = len; a = Math.atan2(dz, dx); }
  }
  return { ...obb(p), a };
}

/** The footprint's outer edge toward +t at each s, sampled every half metre: [[s, t], ...]. */
function profile(o, p) {
  const out = [];
  for (let s = -o.L / 2 - 6; s <= o.L / 2 + 6; s += 0.5) {
    for (let t = o.W / 2 + 12; t > -o.W / 2 - 12; t -= 0.25) {
      if (inside(p, ...at(o, s, t))) { out.push([s, t]); break; }
    }
  }
  return out;
}

/** Sets the building's height and adds the heritage core's granite blocks; returns the plan addIkb draws from. */
export function prepareIkb(data, add, clock) {
  const ikb = data.buildings.find((b) => b.n === 'Irving K. Barber Learning Centre');
  if (!ikb) return null;
  let o = frameOf(ikb.p);
  if ((clock[0] - o.x) * -Math.sin(o.a) + (clock[1] - o.z) * Math.cos(o.a) < 0) o = { ...o, a: o.a + Math.PI };
  const y = baseOf(ikb), edge = profile(o, ikb.p), front = Math.max(...edge.map((e) => e[1]));
  const core = edge.filter((e) => e[1] > front - 1.5).map((e) => e[0]), s0 = Math.min(...core) - 0.25, s1 = Math.max(...core) + 0.25;
  const sc = (s0 + s1) / 2, hw = (s1 - s0) / 2, back = front - RANGE - CONCOURSE;
  let floor = y;
  for (let s = -o.L / 2 + 1; s < o.L / 2; s += 3) for (let t = -o.W / 2 + 1; t < o.W / 2; t += 3) if (inside(ikb.p, ...at(o, s, t))) floor = Math.max(floor, heightAt(...at(o, s, t)) + 0.1);
  floor += GROUND;
  const dy = floor - y, k = { st: 'standard', l: 3, mt: 'granite', y, c: STONE };
  Object.assign(ikb, { H: dy + IKB_H.roof, lh: dy + IKB_H.ridge + 2, finned: true });
  add(rect(o, s0, s1, back, front - RANGE), dy + IKB_H.walls, k);
  for (const [a, b] of [[s0, sc - BAY], [sc + BAY, s1]]) add(rect(o, a, b, front - RANGE, front), dy + IKB_H.front, k);
  // The bay is cut back round the Level 2 doorway (DOOR wide, NICHE deep) so its block lets a walker up to the door, with
  // the stone over the opening as its own block from the door head up. NICHE stays inside the depth an open interior holes
  // the shell behind a door (interiors.js updateCuts), so the block's face never shows through the open doorway.
  add(rect(o, sc - BAY, sc + BAY, front - RANGE, front - NICHE), dy + IKB_H.bay, k);
  for (const [a, b] of [[sc - BAY, sc - DOOR / 2], [sc + DOOR / 2, sc + BAY]]) add(rect(o, a, b, front - NICHE, front), dy + IKB_H.bay, k);
  add(rect(o, sc - DOOR / 2, sc + DOOR / 2, front - NICHE, front), dy + IKB_H.bay, { ...k, m: dy + 3.3 });
  return { o: { ...o, y }, p: ikb.p, H: ikb.H, front, back, sc, hw, dy, ground: heightAt(...at(o, sc, front + 4)) };
}

/** The heritage core's stonework, the Concourse roof and the wings' projecting glass bays. */
export function addIkb(plan, { M, mats, merge, box, frameM }) {
  const { o, front, back, sc, hw, dy, p, H } = plan, F = frameM(o), z = front + 0.12;
  const St = merge(M('#bfc1bf')), G = merge(mats.darkGlass), Pl = merge(M('#d3d4d1', { roughness: 0.95 })), Roof = merge(M('#59606a', { roughness: 0.7 }));
  const Amber = merge(M('#8a6a3a', { roughness: 0.3, metalness: 0.2 }));
  const solid = (s, t, hs, ht, y0, y1) => {
    const [x, zz] = at(o, s, t);
    colliders.obb(x, zz, Math.cos(o.a), Math.sin(o.a), hs, ht, y0, y1, ARCH);
  };
  const arch = (w, sill, spring, apex) => {
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2, sill);
    sh.lineTo(w / 2, sill);
    sh.lineTo(w / 2, spring);
    sh.quadraticCurveTo(w / 2, spring + (apex - spring) * 0.55, 0, apex);
    sh.quadraticCurveTo(-w / 2, spring + (apex - spring) * 0.55, -w / 2, spring);
    sh.closePath();
    return sh;
  };
  const slab = (sh, d) => new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false, curveSegments: 6 });
  const at0 = (s, y, t, ry = 0) => F.clone().multiply(T(s, y, t, ry));

  // The gabled entrance bay: the Tudor-arch doorway on Level 2, the tall Canadian Jubilee window over the stair hall.
  const top = dy + IKB_H.bay;
  St.add(slab(arch(5.2, dy + 4.6, dy + 9.6, dy + 13.4), 0.22), at0(sc, 0, z));
  G.add(slab(arch(4.2, dy + 5.0, dy + 9.6, dy + 12.7), 0.12), at0(sc, 0, z + 0.2));
  Amber.add(slab(arch(4.0, dy + 5.1, dy + 9.6, dy + 12.6), 0.04), at0(sc, 0, z + 0.05));
  for (const s of [-1.05, 0, 1.05]) St.add(box(0.16, 7.8, 0.14), at0(sc + s, dy + 8.9, z + 0.34));
  for (const yy of [dy + 7.0, dy + 9.2]) St.add(box(4.2, 0.16, 0.14), at0(sc, yy, z + 0.34));
  St.add(new THREE.TorusGeometry(0.7, 0.09, 4, 16), at0(sc, dy + 15.1, z + 0.34));
  St.add(box(6.2, 0.35, 0.4), at0(sc, dy + 4.3, z + 0.15));
  St.add(slab(arch(4.2, dy, dy + 2.9, dy + 4.0), 0.4), at0(sc, 0, z - 0.1));
  Pl.add(box(12.1, top, 0.12), at0(sc, top / 2, z - 0.04));
  Pl.add(box(12.5, 0.5, 0.5), at0(sc, top + 0.1, z + 0.1));
  const gable = new THREE.Shape([new THREE.Vector2(-BAY - 0.3, top), new THREE.Vector2(BAY + 0.3, top), new THREE.Vector2(0, dy + IKB_H.ridge)]);
  St.add(slab(gable, RANGE - 0.4), at0(sc, 0, front - RANGE + 0.2));
  solid(sc, front - RANGE / 2, BAY + 0.3, RANGE / 2, o.y + top, o.y + dy + IKB_H.ridge - 2);
  for (const s of [-1, 1]) {
    St.add(box(8.5, 0.4, 0.6), at0(sc + s * 3.1, top + 2.6, z + 0.15).multiply(T(0, 0, 0, 0, 0, -s * 0.69)));
    St.add(box(0.8, 2.0, 0.8), at0(sc + s * 6.1, top + 0.8, z - 0.1));
  }
  St.add(box(0.7, 1.8, 0.7), at0(sc, dy + IKB_H.ridge + 0.4, z - 0.1));

  // Granite steps up from the plaza to the Level 2 door, over the light well in front of the basement windows.
  const rise = Math.max(0, dy - (plan.ground - o.y)), n = Math.max(1, Math.round(rise / 0.17)), run = 0.36, land = 1.6;
  for (let i = 0; i < n; i++) {
    const h = rise * ((i + 1) / n), d = land + run * (n - 1 - i), w = 6.4 - i * 0.04;
    St.add(box(w, h + 0.4, d), at0(sc, dy - rise + h / 2 - 0.2, front + d / 2));
    solid(sc, front + d / 2, w / 2, d / 2, o.y + dy - rise - 0.5, o.y + dy - rise + h);
  }

  // The flanking blocks: Peña (one side) and Dodson (the other) rise through Levels 3 and 4 behind tall mullioned windows.
  for (const side of [-1, 1]) {
    const a = sc + side * BAY, b = sc + side * hw, bx = (a + b) / 2, w = Math.abs(b - a) - 4.6;
    Pl.add(box(Math.abs(b - a), dy + IKB_H.front, 0.12), at0(bx, (dy + IKB_H.front) / 2, z));
    Pl.add(box(Math.abs(b - a) + 0.4, 0.5, 0.5), at0(bx, dy + IKB_H.front + 0.05, z + 0.1));
    for (const [y0, y1, cols, rows] of [[dy - 2.2, dy - 0.7, 4, 1], [dy + 0.9, dy + 3.4, 4, 2], [dy + 5.4, dy + 11.2, 5, 3]]) {
      const h = y1 - y0;
      St.add(box(w + 0.6, h + 0.6, 0.5), at0(bx, y0 + h / 2, z + 0.25));
      G.add(box(w, h, 0.1), at0(bx, y0 + h / 2, z + 0.52));
      for (let k = 1; k < cols; k++) St.add(box(0.16, h, 0.14), at0(bx - w / 2 + (k * w) / cols, y0 + h / 2, z + 0.6));
      for (let k = 1; k < rows; k++) St.add(box(w, 0.16, 0.14), at0(bx, y0 + (k * h) / rows, z + 0.6));
    }
  }

  // The Concourse: granite walls rising past the wing roofs, tall pointed clerestory windows on both long walls and a
  // Gothic window in each end gable, under a pitched slate-grey roof.
  const cw = hw * 2, ct = (back + front - RANGE) / 2, wall = dy + IKB_H.walls, ridge = dy + IKB_H.ridge, half = (front - RANGE - back) / 2;
  const roof = new THREE.Shape([new THREE.Vector2(-half - 0.6, wall - 0.2), new THREE.Vector2(half + 0.6, wall - 0.2), new THREE.Vector2(0, ridge)]);
  Roof.add(slab(roof, cw + 0.8).rotateY(Math.PI / 2), at0(sc - hw - 0.4, 0, ct));
  for (const side of [-1, 1]) {
    const gab = new THREE.Shape([new THREE.Vector2(-half, wall), new THREE.Vector2(half, wall), new THREE.Vector2(0, ridge - 0.3)]);
    St.add(slab(gab, 0.5).rotateY(Math.PI / 2), at0(sc + side * hw - (side > 0 ? 0.5 : 0), 0, ct));
    G.add(slab(arch(3.0, wall - 2.6, wall + 0.6, ridge - 1.4), 0.1).rotateY(Math.PI / 2), at0(sc + side * (hw + 0.05), 0, ct));
    for (let k = 0; k < 7; k++) {
      const s = sc - cw / 2 + 2.6 + (k * (cw - 5.2)) / 6, tw = side > 0 ? front - RANGE + 0.12 : back - 0.12;
      G.add(slab(arch(1.7, dy + IKB_H.roof + 0.3, wall - 1.4, wall - 0.4), 0.1), at0(s, 0, tw - (side > 0 ? 0 : 0.1)));
    }
  }

  // The wings' projecting glass bays, every 6.4 m on the long walls, but not on the heritage core's faces.
  const [mx0, mz0] = mean(p), Bay = merge(M('#5f8f8c', { roughness: 0.3, metalness: 0.2 })), Cap = merge(mats.metal);
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
    if (len < 14) continue;
    const ux = dx / len, uz = dz / len, cx = ax + dx / 2, cz = az + dz / 2;
    let nx = -uz, nz = ux;
    if ((cx - mx0) * nx + (cz - mz0) * nz < 0) { nx = -nx; nz = -nz; }
    const ry = Math.atan2(-uz, ux), cnt = Math.floor((len - 4) / 6.4);
    for (let k = 0; k < cnt; k++) {
      const u = -((cnt - 1) * 6.4) / 2 + k * 6.4, bx = cx + ux * u + nx * 0.7, bz = cz + uz * u + nz * 0.7;
      const ls = (bx - o.x) * Math.cos(o.a) + (bz - o.z) * Math.sin(o.a);
      if (Math.abs(ls - sc) < hw + 3) continue;
      Bay.add(box(5.4, H - 1.4, 1.4), T(bx, o.y + 0.2 + (H - 1.4) / 2, bz, ry));
      Cap.add(box(5.7, 0.35, 1.4), T(bx, o.y + H - 1.0, bz, ry));
      for (const f of [-1, 1]) Cap.add(box(0.14, H - 1.4, 1.5), T(bx + ux * f * 2.7, o.y + 0.2 + (H - 1.4) / 2, bz + uz * f * 2.7, ry));
      colliders.obb(bx, bz, ux, uz, 2.7, 0.7, o.y, o.y + H - 0.8, ARCH, 'landmark:ikb');
    }
  }
}
