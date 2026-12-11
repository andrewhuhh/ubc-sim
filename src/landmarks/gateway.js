import * as THREE from 'three';
import { baseOf, heightAt } from '../world/terrain.js';
import { colliders, ARCH, POST, MESH } from '../world/colliders.js';
import { libraryMaterial } from '../buildings/materials.js';
import { paintedDoors } from '../buildings/doors.js';
import { edges, place } from './shapes.js';

// MacIsaac Health Building, opened as Gateway Health (Perkins&Will with Schmidt Hammer Lassen, 2025), at University
// Boulevard and Wesbrook Mall behind the UBC letters. Six storeys (RJC, UBC planning DP20037): two blocks clad in white
// precast panels whose punched windows, narrow or doubled, step across the panel grid floor by floor, either side of a
// glazed atrium slot on University Boulevard with a glass bay hung in it over a wood soffit; a glazed ground floor with
// terracotta piers under a white fascia. Heights are read off UBC's January 2026 photo from the Wesbrook crossing
// (news.ubc.ca, Paul Joseph) against the footprint and a camera solved from its corners, and agree with Perkins&Will's
// south-elevation render to about a metre: parapet 27 m over the University Boulevard sidewalk (UBC's records give
// 36 m, which six storeys can't reach), ground floor to the soffit 5 m, a tall second floor, then 3.6 m floors. The
// shell keeps the glass behind the panels (and the interior and doors inside); this draws the panel screen just clear
// of it. The north and west faces have no reference photo and take the south faces' panel pattern; the first stretch
// of the Wesbrook face is blank, as the photo shows.

const NAME = 'MacIsaac Health Building';
const KEY = 'landmark:gateway';
/** Heights over the University Boulevard sidewalk: parapet, ground-floor soffit, floor levels of Levels 2 to 6 and the roof slab. */
export const GATEWAY = { parapet: 27, soffit: 5, floors: [5.8, 12, 15.6, 19.2, 22.8, 26.4], sill: 0.35, head: 0.45 };
const PANEL = { module: 1.7, narrow: 0.8, wide: 1.35, depth: 0.22, off: 0.14, corner: 0.6 };
// The atrium slot's back wall (its midpoint), the glass bay hung in it (heights over the sidewalk, depth into the slot,
// how far it stands proud of the mouth) and the blank first run of the Wesbrook face.
const ATRIUM = { at: [-135, -665.4], y0: 14.4, y1: 22.7, depth: 2.6, proud: 0.3 };
const BLANK = 14;
const PIER = { every: 12, w: 0.9, d: 0.45, door: 2.6 };

const hash = (i) => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

/** Sets the shell (glass, no fins or parapet, its roof under the parapet); returns what addGateway draws from. */
export function prepareGateway(data) {
  const b = data.buildings.find((r) => r.n === NAME);
  if (!b) return null;
  const n = b.p.length / 2, pt = (i) => [b.p[((i + n) % n) * 2], b.p[((i + n) % n) * 2 + 1]];
  let back = -1, best = 3;
  for (let i = 0; i < n; i++) {
    const [ax, az] = pt(i), [bx, bz] = pt(i + 1), d = Math.hypot((ax + bx) / 2 - ATRIUM.at[0], (az + bz) / 2 - ATRIUM.at[1]);
    if (d < best) { best = d; back = i; }
  }
  const slot = back < 0 ? null : { mouth: [pt(back - 1), pt(back + 2)], back: [pt(back), pt(back + 1)] };
  const y = baseOf(b);
  const g = slot ? Math.max(heightAt(...slot.mouth[0]), heightAt(...slot.mouth[1])) : y;
  Object.assign(b, { H: g + GATEWAY.floors[5] - y, st: 'glass', finned: true, bare: true, lh: g + GATEWAY.parapet - y + 2 });
  return { p: b.p, y, g, slot, doors: paintedDoors(b) || [] };
}

export function addGateway(plan, { merge, M, mats }) {
  const { p, g, slot, doors } = plan;
  const panel = merge(libraryMaterial('concrete-precast', { color: '#eeede8', roughness: 0.6, far: true }));
  const frame = merge(M('#c9ccca', { roughness: 0.45, metalness: 0.3 }));
  const terracotta = merge(libraryMaterial('terracotta', { color: '#94684c', far: true }));
  const glass = merge(mats.glass), wood = merge(mats.glulam);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const { floors, sill, head, parapet, soffit } = GATEWAY, { module, narrow, wide, depth, off, corner } = PANEL;
  const out = off + depth / 2;
  const inSlot = (e) => slot && [slot.back, [slot.mouth[0], slot.back[0]], [slot.back[1], slot.mouth[1]]].some(([a, c]) =>
    Math.hypot(e.mx - (a[0] + c[0]) / 2, e.mz - (a[1] + c[1]) / 2) < 0.5);
  const isBack = (e) => slot && Math.hypot(e.mx - (slot.back[0][0] + slot.back[1][0]) / 2, e.mz - (slot.back[0][1] + slot.back[1][1]) / 2) < 0.5;
  const nearDoor = (x, z, r) => doors.some((d) => Math.hypot(d.x - x, d.z - z) < r);
  const list = edges(p);
  // The Wesbrook face: the longest edge facing east; its blank run starts at its south end.
  const east = list.filter((e) => e.nx > 0.7).sort((a, b) => b.len - a.len)[0];

  list.forEach((e, k) => {
    if (e.len < 3 || isBack(e)) return;
    const put = place(e, g), returns = inSlot(e);
    const L = e.len + 2 * (off + depth), n = Math.max(1, Math.floor((e.len - 2 * corner) / module)), step = (e.len - 2 * corner) / n;
    const south = e === east ? Math.sign(e.uz) : 0;
    // Solid bands: the fascia up to Level 2's sills, each floor's spandrel from the window heads to the next sills, the parapet.
    const bands = [[soffit, floors[0] + sill]];
    for (let f = 0; f < 5; f++) bands.push([floors[f + 1] - head, f < 4 ? floors[f + 1] + sill : parapet]);
    for (const [y0, y1] of bands) panel.add(box(L, y1 - y0, depth), put(0, (y0 + y1) / 2, out));
    panel.add(box(L, 0.12, off + depth + 0.2), put(0, parapet + 0.06, (off + depth) / 2 - 0.1));
    for (let f = 0; f < 5; f++) {
      const y0 = floors[f] + sill, y1 = floors[f + 1] - head, h = y1 - y0;
      let s = -e.len / 2 - off - depth;
      const windows = [];
      for (let m = 0; m < n; m++) {
        const c = -e.len / 2 + corner + (m + 0.5) * step;
        const blank = south && (south > 0 ? e.len / 2 - c : c + e.len / 2) < BLANK;
        if (blank) continue;
        const w = (m + 2 * (4 - f) + k * 3) % 9 < 2 || hash(k * 97 + m * 13 + f) > 0.93 ? wide : narrow;
        windows.push([c - w / 2, c + w / 2]);
      }
      for (const [a, b] of windows) {
        if (a - s > 0.01) panel.add(box(a - s, h, depth), put((s + a) / 2, y0 + h / 2, out));
        frame.add(box(b - a, 0.07, 0.1), put((a + b) / 2, y0 + h * 0.76, off + 0.03));
        s = b;
      }
      const end = e.len / 2 + off + depth;
      if (end - s > 0.01) panel.add(box(end - s, h, depth), put((s + end) / 2, y0 + h / 2, out));
    }
    // One collider over the screen per run of about 6 m, from the soffit to the parapet.
    const runs = Math.ceil(e.len / 6);
    for (let r = 0; r < runs; r++) {
      const s = -e.len / 2 + ((r + 0.5) * e.len) / runs;
      colliders.obb(e.mx + e.ux * s + e.nx * out, e.mz + e.uz * s + e.nz * out, e.ux, e.uz, e.len / runs / 2 + 0.1, depth / 2 + 0.05, g + soffit, g + parapet + 0.12, POST | MESH, KEY);
    }
    if (returns) return;
    // Terracotta piers on the glazed ground floor under the soffit, kept clear of the doors.
    const piers = Math.max(1, Math.round(e.len / PIER.every));
    for (let i = 0; i <= piers; i++) {
      const s = -e.len / 2 + 0.6 + (i * (e.len - 1.2)) / piers, x = e.mx + e.ux * s, z = e.mz + e.uz * s;
      if (nearDoor(x, z, PIER.door)) continue;
      const y0 = heightAt(x + e.nx * 0.3, z + e.nz * 0.3) - g - 0.3;
      terracotta.add(box(PIER.w, soffit - y0, PIER.d), put(s, (soffit + y0) / 2, PIER.d / 2 + 0.02));
      colliders.obb(x + e.nx * (PIER.d / 2 + 0.02), z + e.nz * (PIER.d / 2 + 0.02), e.ux, e.uz, PIER.w / 2, PIER.d / 2, g + y0, g + soffit, ARCH, KEY);
    }
    if (south) {
      // The terracotta baguettes along the first stretch of the Wesbrook face's ground floor.
      for (let s = 0.4; s < BLANK - 2; s += 0.3) {
        const t = south * (e.len / 2 - s), x = e.mx + e.ux * t, z = e.mz + e.uz * t;
        if (nearDoor(x, z, PIER.door)) continue;
        const y0 = heightAt(x + e.nx * 0.3, z + e.nz * 0.3) - g - 0.3;
        terracotta.add(box(0.1, soffit - y0, 0.24), put(t, (soffit + y0) / 2, 0.16));
      }
      const mid = south * (e.len / 2 - (BLANK - 2) / 2);
      colliders.obb(e.mx + e.ux * mid + e.nx * 0.16, e.mz + e.uz * mid + e.nz * 0.16, e.ux, e.uz, (BLANK - 2.4) / 2, 0.12, g - 0.5, g + soffit, ARCH, KEY);
    }
  });

  // The glass bay hung in the atrium slot: from the mouth back into the slot, over a wood soffit, framed in white.
  if (slot) {
    const [[ax, az], [bx, bz]] = slot.mouth, len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
    const [cx, cz] = [(slot.back[0][0] + slot.back[1][0]) / 2, (slot.back[0][1] + slot.back[1][1]) / 2];
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, sgn = (cx - mx) * -uz + (cz - mz) * ux > 0 ? 1 : -1;
    const nx = uz * sgn, nz = -ux * sgn; // out of the slot
    const e = { mx, mz, ux, uz, nx, nz, ry: Math.atan2(-uz, ux) }, put = place(e, g);
    const w = len - 2 * (off + depth + 0.15), d = ATRIUM.depth + ATRIUM.proud, mid = ATRIUM.proud - d / 2, { y0, y1 } = ATRIUM;
    glass.add(box(w, y1 - y0 - 0.5, d), put(0, (y0 + y1) / 2, mid));
    wood.add(box(w, 0.3, d), put(0, y0 + 0.1, mid));
    panel.add(box(w + 0.1, 0.25, d + 0.1), put(0, y1 - 0.12, mid));
    panel.add(box(w + 0.1, 0.2, d + 0.1), put(0, y0 + 0.35, mid));
    for (const s of [-1, 1]) frame.add(box(0.12, y1 - y0, 0.12), put(s * (w / 2 - 0.06), (y0 + y1) / 2, ATRIUM.proud - 0.06));
    colliders.obb(mx + nx * mid, mz + nz * mid, ux, uz, w / 2, d / 2, g + y0, g + y1, ARCH, KEY);
  }
  return true;
}

