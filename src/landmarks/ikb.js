import * as THREE from 'three';
import { withGlass } from '../render/glass.js';
import { mallMaterial } from '../render/mainmall.js';
import { SURVEY_ENABLED } from '../buildings/survey.js';
import { RELIEF } from '../core/relief.js';
import { QUALITY } from '../core/quality.js';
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
const RANGE = 15.5, CONCOURSE = 15.8, BAY = 6, DOOR = 3.4, NICHE = 1.2;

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
  // the stone over the opening as its own block from the door head up.
  add(rect(o, sc - BAY, sc + BAY, front - RANGE, front - NICHE), dy + IKB_H.bay, k);
  for (const [a, b] of [[sc - BAY, sc - DOOR / 2], [sc + DOOR / 2, sc + BAY]]) add(rect(o, a, b, front - NICHE, front), dy + IKB_H.bay, k);
  add(rect(o, sc - DOOR / 2, sc + DOOR / 2, front - NICHE, front), dy + IKB_H.bay, { ...k, m: dy + 3.3 });
  return { o: { ...o, y }, p: ikb.p, H: ikb.H, front, back, sc, hw, dy, ground: heightAt(...at(o, sc, front + 4)) };
}

/** The heritage core's stonework, the Concourse roof and the wings' projecting glass bays. */
export function addIkb(plan, { M, mats, merge, box, frameM }) {
  const { o, front, back, sc, hw, dy, p, H } = plan, F = frameM(o), z = front + 0.12;
  const St = merge(M('#bfc1bf')), Roof = merge(mallMaterial(M('#59606a', { roughness: 0.7 }), true));
  const Pl = merge(SURVEY_ENABLED ? mats.stone : M('#d3d4d1', { roughness: 0.95 }));
  const G = merge(SURVEY_ENABLED ? withGlass(M('#344b5b', { roughness: 0.19, metalness: 0.08 })) : mats.darkGlass);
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
  if (RELIEF) heritageFace();
  else {
    St.add(slab(arch(5.2, dy + 4.6, dy + 9.6, dy + 13.4), 0.22), at0(sc, 0, z));
    G.add(slab(arch(4.2, dy + 5.0, dy + 9.6, dy + 12.7), 0.12), at0(sc, 0, z + 0.2));
    Amber.add(slab(arch(4.0, dy + 5.1, dy + 9.6, dy + 12.6), 0.04), at0(sc, 0, z + 0.05));
    for (const s of [-1.05, 0, 1.05]) St.add(box(0.16, 7.8, 0.14), at0(sc + s, dy + 8.9, z + 0.34));
    for (const yy of [dy + 7.0, dy + 9.2]) St.add(box(4.2, 0.16, 0.14), at0(sc, yy, z + 0.34));
    St.add(new THREE.TorusGeometry(0.7, 0.09, 4, 16), at0(sc, dy + 15.1, z + 0.34));
    St.add(box(6.2, 0.35, 0.4), at0(sc, dy + 4.3, z + 0.15));
    St.add(slab(arch(4.2, dy, dy + 2.9, dy + 4.0), 0.4), at0(sc, 0, z - 0.1));
    Pl.add(box(12.1, top, 0.12), at0(sc, top / 2, z - 0.04));
  }
  Pl.add(box(12.5, 0.5, 0.5), at0(sc, top + 0.1, z + 0.1));
  const gable = new THREE.Shape([new THREE.Vector2(-BAY - 0.3, top), new THREE.Vector2(BAY + 0.3, top), new THREE.Vector2(0, dy + IKB_H.ridge)]);
  St.add(slab(gable, RANGE - 0.4), at0(sc, 0, front - RANGE + 0.2));
  solid(sc, front - RANGE / 2, BAY + 0.3, RANGE / 2, o.y + top, o.y + dy + IKB_H.ridge - 2);
  for (const s of [-1, 1]) {
    const pitch = RELIEF ? Math.atan2(IKB_H.ridge - IKB_H.bay, BAY + 0.3) : 0.69;
    const length = RELIEF ? Math.hypot(BAY + 0.3, IKB_H.ridge - IKB_H.bay) + 0.18 : 8.5;
    St.add(box(length, 0.4, RELIEF ? 0.88 : 0.6), at0(sc + s * 3.1, top + (RELIEF ? 2.08 : 2.6), z + 0.15).multiply(T(0, 0, 0, 0, 0, -s * pitch)));
    St.add(box(0.8, 2.0, 0.8), at0(sc + s * 6.1, top + 0.8, z - 0.1));
  }
  St.add(box(0.7, 1.8, 0.7), at0(sc, dy + IKB_H.ridge + 0.4, z - 0.1));

  if (SURVEY_ENABLED && !RELIEF) {
    // Recesses, string courses and leaded glazing. The colour pattern only
    // suggests the heritage glass, without reproducing the original artwork.
    const lead = merge(mats.darkMetal), blue = merge(mats.zinc);
    for (const sign of [-1, 1]) {
      const s = sc + sign * (BAY - 0.42);
      St.add(box(0.7, top, 0.38), at0(s, top / 2, z + 0.18));
      for (const y of [4.3, 11.75, 13.35]) {
        const w = hw - BAY;
        St.add(box(w, 0.21, 0.46), at0(sc + sign * (BAY + w/2), dy + y, z + 0.24));
      }
    }
    for (let i = -3; i <= 3; i++) {
      const h = 7.3 - Math.abs(i) * 0.51;
      lead.add(box(0.036, h, 0.04), at0(sc + i * 0.525, dy + 5 + h/2, z + 0.35));
    }
    for (let j = 0; j < 10; j++) {
      const y = dy + 5.36 + j * 0.54;
      lead.add(box(4.05, 0.038, 0.04), at0(sc, y, z + 0.35));
      for (const i of [-3,-1,1,3]) {
        const mat = (j + i + 3) % 4 === 0 ? Amber : blue;
        mat.add(box(0.26, 0.26, 0.025), at0(sc + i * 0.525, y, z + 0.375).multiply(T(0,0,0,0,0,Math.PI/4)));
      }
    }
  }

  // Main Mall elevation after the 2008 and 2013 photographs in
  // docs/relief-facades.md. All dimensions below are fitted to the existing
  // playable shell. The glazing is an abstract lead grid, not the artwork.
  function heritageFace() {
    const trim = merge(mats.concrete), shadow = merge(mats.darkMetal), timber = merge(mats.wood);
    const fine = QUALITY.level >= 2;
    const block = (batch, s, y, w, h, depth, t) =>
      batch.add(box(w, h, depth), at0(sc + s, dy + y, z + t));
    const face = (batch, s, y, w, h, t) =>
      batch.add(new THREE.PlaneGeometry(w, h), at0(sc + s, dy + y, z + t));
    const bevel = (batch, s, y, w, h, a, t) =>
      batch.add(box(w, h, 0.13), at0(sc + s, dy + y, z + t).multiply(T(0, 0, 0, 0, 0, a)));
    const lancet = (batch, s, w, sill, spring, apex, t, depth) =>
      batch.add(slab(arch(w, sill, spring, apex), depth), at0(sc + s, dy, z + t));
    // A single granite range with a narrower upper gable. The central door
    // keeps the game's sill, step run and opening. No new physics is added.
    block(Pl, 0, (17 + 3.35) / 2, 12.08, 17 - 3.35, 0.2, 0.015);
    for (const sign of [-1, 1]) {
      block(Pl, sign * 3.86, (3.35 - dy) / 2, 4.32, dy + 3.35, 0.2, 0.015);
      block(St, sign * 5.75, 8.5, 0.5, 17, 0.34, 0.18);
      block(trim, sign * 5.75, 15.9, 0.75, 0.34, 0.46, 0.19);
    }
    // Four lights, branching ribs, dark slits on each side and a sloping
    // stone hood. The central window is recessed behind its outer moulding.
    lancet(trim, 0, 5.7, 7.3, 12.1, 15.45, 0.1, 0.25);
    lancet(shadow, 0, 5.08, 7.55, 12.06, 15.05, 0.35, 0.06);
    lancet(G, 0, 4.8, 7.68, 12.02, 14.83, 0.415, 0.04);
    for (let j = -1; j <= 1; j++) {
      const high = j ? 13.9 : 14.85;
      block(trim, j * 1.2, (high + 7.6) / 2, 0.14, high - 7.6, 0.16, 0.5);
    }
    for (let j = 0; j < 4; j++) {
      const s = (j - 1.5) * 1.2, spring = j === 0 || j === 3 ? 12.02 : 12.92;
      for (const sign of [-1, 1]) bevel(trim, s + sign * 0.3, spring + 0.35, 0.97, 0.1, -sign * 0.86, 0.5);
      if (fine) face(shadow, s, (spring + 7.68) / 2, 0.04, spring - 7.68, 0.47);
    }
    for (const h of [9.45, 11.62]) block(trim, 0, h, 4.95, 0.13, 0.14, 0.51);
    if (fine) for (let j = 1; j <= 8; j++) face(shadow, 0, 7.7 + j * 0.54, 4.75, 0.037, 0.472);
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 2; j++) {
        const s = sign * (3.22 + 0.77 * j);
        block(trim, s, 10.25, 0.83, 5.9, 0.2, 0.22);
        face(G, s, 10.25, 0.61, 5.58, 0.34);
        face(St, s, 11.62, 0.66, 0.11, 0.36);
      }
      bevel(trim, sign * 1.24, 13.59, 3.78, 0.13, -sign * 0.88, 0.56);
    }
    // The Tudor entrance and oak panels are decorative skins of the existing
    // portal. Its interaction and interior transition remain in the game.
    lancet(trim, 0, 4.95, 0, 2.7, 4.2, 0.13, 0.36);
    lancet(shadow, 0, 4.35, 0, 2.68, 3.84, 0.5, 0.08);
    lancet(timber, 0, 3.9, 0, 2.52, 3.56, 0.59, 0.06);
    lancet(G, 0, 3.52, 2.25, 2.5, 3.32, 0.65, 0.045);
    for (const sign of [-1, 1]) {
      block(St, sign * 2.46, 1.3, 0.36, 2.6, 0.41, 0.35);
      block(trim, sign * 2.46, 2.65, 0.63, 0.22, 0.55, 0.38);
      block(trim, sign * 2.46, 0.2, 0.62, 0.4, 0.49, 0.36);
      block(timber, sign * 0.89, 1.12, 1.73, 2.22, 0.07, 0.69);
      for (const ds of [-0.39, 0.39]) {
        face(G, sign * 0.89 + ds, 1.5, 0.49, 0.99, 0.739);
        face(shadow, sign * 0.89 + ds, 0.49, 0.49, 0.54, 0.739);
      }
      block(Amber, sign * 0.13, 1.03, 0.07, 0.46, 0.09, 0.79);
      block(shadow, sign * 3.03, 1.62, 0.1, 3.18, 0.13, 0.47);
      block(shadow, sign * 3.03, 3.4, 0.44, 0.74, 0.42, 0.47);
      face(Amber, sign * 3.03, 3.39, 0.29, 0.52, 0.701);
      bevel(trim, sign * 1.48, 6.61, 3.18, 0.25, -sign * 0.24, 0.65);
      block(trim, sign * 4.54, 6.25, 3.12, 0.22, 0.71, 0.41);
      for (let j = 0; j < 4; j++) {
        const s = sign * (3.33 + j * 0.69);
        lancet(shadow, s, 0.44, 5.06, 5.6, 5.95, 0.33, 0.04);
        if (fine) block(St, s + 0.3, 5.51, 0.13, 1.1, 0.26, 0.42);
      }
    }
    block(Pl, 0, 5.36, 12.1, 1.8, 0.26, 0.19);
    block(trim, 0, 4.75, 12.4, 0.25, 0.77, 0.41);
    block(trim, 0, 7.41, 9, 0.24, 0.67, 0.36);
    St.add(new THREE.CylinderGeometry(0.64, 0.64, 0.3, 8), at0(sc, dy + 5.77, z + 0.55, 0).multiply(T(0, 0, 0, 0, Math.PI / 2)));
    bevel(trim, 0, 5.78, 0.7, 0.7, Math.PI / 4, 0.75);
    // Six vertical lights on each projecting reading-room bay. The reference
    // has two rows upstairs and a shorter set of openings below the apron.
    for (const sign of [-1, 1]) {
      const w = hw - BAY, center = sign * (BAY + w / 2), bay = center - sign * 0.42;
      block(Pl, center, (14 - dy) / 2, w + 0.04, dy + 14, 0.24, 0.09);
      // The window bays stand out beyond the wall. Back the glazing up to
      // the coping and leave the central steps and their door recess open.
      solid(sc + bay, z + 0.6, 3.275, 0.67, o.y, o.y + dy + 12.02);
      block(Pl, bay, (11.74 - dy) / 2, 6.55, 11.74 + dy, 0.85, 0.58);
      block(St, center, 13.87, w + 0.35, 0.47, 0.74, 0.32);
      block(trim, center, 12.69, w, 0.19, 0.65, 0.26);
      block(St, bay, 11.67, 7.12, 0.38, 1.28, 0.69);
      block(trim, bay, 11.94, 7.32, 0.16, 1.44, 0.73);
      for (const s of [sign * (hw - 0.7), sign * (BAY + 0.63)]) {
        block(St, s, (13 - dy) / 2, 0.9, 13 + dy, 0.63, 0.43);
        for (const y of [3.7, 9.72, 12.87]) block(trim, s, y, 1.22, 0.23, 0.95, 0.45);
      }
      for (const [lo, hi] of [[-2.4, -1.25], [0.4, 2.95], [6.02, 10.34]]) {
        const h = hi - lo, y = (hi + lo) / 2;
        block(trim, bay, y, 5.72, h + 0.45, 0.24, 1.1);
        face(shadow, bay, y, 5.34, h + 0.07, 1.24);
        face(G, bay, y, 5.23, h, 1.253);
        for (let j = -2; j <= 2; j++) block(trim, bay + j * 0.88, y, 0.125, h, 0.19, 1.285);
        if (lo > 5) block(trim, bay, y, 5.4, 0.15, 0.2, 1.29);
        if (fine && lo > 0) {
          for (let j = 1; j < Math.round(h / 0.37); j++) face(shadow, bay, lo + h * j / Math.round(h / 0.37), 5.23, 0.033, 1.27);
          for (let j = -2.5; j <= 2.5; j++) face(shadow, bay + j * 0.88, y, 0.036, h, 1.27);
        }
        block(St, bay, lo - 0.21, 5.98, 0.22, 0.57, 1.19);
      }
      if (fine) for (let j = 0; j < 5; j++) {
        face(St, bay + (j - 2) * 1.11, 4.7, 0.36, 0.16, 1.04);
        face(St, bay + (j - 2) * 1.11 + 0.47, 3.97, 0.3, 0.15, 1.04);
      }
    }
  }

  // Granite steps up from the plaza to the Level 2 door, over the light well in front of the basement windows.
  const rise = Math.max(0, dy - (plan.ground - o.y)), n = Math.max(1, Math.round(rise / 0.17)), run = 0.36, land = 1.6;
  for (let i = 0; i < n; i++) {
    const h = rise * ((i + 1) / n), d = land + run * (n - 1 - i), w = 6.4 - i * 0.04;
    St.add(box(w, h + 0.4, d), at0(sc, dy - rise + h / 2 - 0.2, front + d / 2));
    solid(sc, front + d / 2, w / 2, d / 2, o.y + dy - rise - 0.5, o.y + dy - rise + h);
  }

  // The flanking blocks: Peña (one side) and Dodson (the other) rise through Levels 3 and 4 behind tall mullioned windows.
  if (!RELIEF) for (const side of [-1, 1]) {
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
  const [mx0, mz0] = mean(p), Cap = merge(mats.metal);
  const Bay = merge(SURVEY_ENABLED ? withGlass(M('#50727a', { roughness: 0.18 })) : M('#5f8f8c', { roughness: 0.3, metalness: 0.2 }));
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
      if (SURVEY_ENABLED) {
        const pane = T(bx + nx * 0.72, o.y + 0.2, bz + nz * 0.72, ry);
        for (let j = 1; j < 4; j++) {
          Cap.add(box(5.4, 0.16, 0.09), pane.clone().multiply(T(0, j * (H - 1.4) / 4, 0)));
          Cap.add(box(0.075, H - 1.4, 0.09), pane.clone().multiply(T((j-2) * 1.35, (H - 1.4) / 2, 0)));
        }
      }
      colliders.obb(bx, bz, ux, uz, 2.7, 0.7, o.y, o.y + H - 0.8, ARCH, 'landmark:ikb');
    }
  }
}
