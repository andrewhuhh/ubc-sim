import * as THREE from 'three';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { heightAt } from '../world/terrain.js';
import { pointInRing } from '../world/physics.js';
import { T } from './landmarks.js';

// The Lower Mall Precinct build on the old St. John's College site (2111 Lower Mall), as it stood in December 2026:
// the college came down in May 2026 and below-grade concrete started that fall. Six residence buildings rise around a
// courtyard (1-3 along Lower Mall, 4-6 along Marine Drive, 5 the low mass-timber one), three tower cranes work the
// site, and the 1926 UBC Fire Hall sits cribbed on its new slab in the courtyard, moved there on 9 November 2026.
// Drawn into the site builder's merged meshes (landmarks/sites.js), so it adds no draw calls of its own.

const SITE = "Saint John's College";
const C = [-922, -225];
const U = [-0.457, -0.889], V = [-0.889, 0.457];
const GROUP = 'site:lowermall';
// [u, v, core height, deck progress 0..1]: buildings 1-3 by Lower Mall, 4-6 by Marine Drive.
const BUILDINGS = [[36, -46, 15, 1], [0, -52, 21, 1], [-34, -46, 9, 0.6], [34, 44, 12, 0.8], [0, 50, 4.5, 0.3], [-36, 42, 8, 0.7]];
const CRANES = [[16, -24, 2.6], [-20, 22, 0.4], [44, 8, 4.1]];
const FIRE_HALL = [0, -2];

function dressLowerMall({ data, put, mats, M, box, item }) {
  const area = data.areas.find((a) => a.n === SITE);
  if (!area) return;
  const mat = { maroon: M('#9b3038', { roughness: 0.9 }), rebar: mats['#8a6a2f'], form: mats.yellow, shingle: mats.roof };
  const at = (u, v) => [C[0] + U[0] * u + V[0] * v, C[1] + U[1] * u + V[1] * v];
  const yaw = Math.atan2(-U[1], U[0]);
  const inside = (x, z, m = 0) => pointInRing(area.p, x, z) && [[m, 0], [-m, 0], [0, m], [0, -m]].every(([dx, dz]) => pointInRing(area.p, x + dx, z + dz));
  const low = (x, z, r) => Math.min(...[[0, 0], [r, r], [-r, r], [r, -r], [-r, -r]].map(([dx, dz]) => heightAt(x + dx, z + dz)));

  const drape = (target, u0, v0, w, d, lift) => {
    const pos = [], step = 3;
    const nu = Math.max(1, Math.round(w / step)), nv = Math.max(1, Math.round(d / step));
    const P = (i, j) => {
      const [x, z] = at(u0 - w / 2 + (w * i) / nu, v0 - d / 2 + (d * j) / nv);
      return [x, heightAt(x, z) + lift, z];
    };
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), e = P(i, j + 1);
        pos.push(...a, ...c, ...e, ...a, ...b, ...c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    put(target, g);
  };

  for (const [u, v, h, deck] of BUILDINGS) {
    const [x, z] = at(u, v);
    if (!inside(x, z, 14)) continue;
    const y = low(x, z, 12);
    const w = 30 * (0.5 + deck * 0.5), d = 24;
    drape(mats.concrete, u, v, w, d, 0.45);
    if (deck < 1) drape(mat.rebar, u + w / 2 + 4, v, 8, d * 0.8, 0.35);
    for (const [du, dv, l, r] of [[0, -d / 2, w, 0], [0, d / 2, w, 0], [-w / 2, 0, d, 1], [w / 2, 0, d, 1]]) {
      const n = Math.max(1, Math.round(l / 6));
      for (let k = 0; k < n; k++) {
        const t = -l / 2 + (l * (k + 0.5)) / n, [ex, ez] = r ? at(u + du, v + dv + t) : at(u + du + t, v + dv);
        put(mat.form, box(l / n, 0.5, 0.1), T(ex, heightAt(ex, ez) + 0.75, ez, yaw + (r ? Math.PI / 2 : 0)));
        put(mats.steel, box(l / n, 0.05, 0.05), T(ex, heightAt(ex, ez) + 1.5, ez, yaw + (r ? Math.PI / 2 : 0)));
      }
    }
    put(mats.concrete, box(7, h, 9), T(x, y + h / 2, z, yaw));
    put(mat.form, box(7.8, 2.6, 9.8), T(x, y + h + 1.1, z, yaw));
    put(mats.steel, box(8.4, 0.12, 10.4), T(x, y + h + 2.45, z, yaw));
    for (const s of [-1, 1]) put(mats.yellow, box(0.08, 1.1, 10.4), T(x, y + h + 3, z, yaw).multiply(T(s * 4.2, 0, 0)));
    colliders.obb(x, z, Math.cos(yaw), -Math.sin(yaw), 3.9, 4.9, y, y + h + 2.4, ARCH, GROUP);
  }

  for (const [u, v, a] of CRANES) {
    const [x, z] = at(u, v);
    if (inside(x, z, 3)) item('crane', x, z, a);
  }
  for (const [u, v, a, kind] of [[-47, -66, yaw, 'trailer'], [-47, -66, yaw, 'trailer2'], [-38, -72, yaw, 'trailer'], [52, -20, yaw + 1.57, 'container'], [-46, 10, yaw, 'container'], [10, 22, 0, 'pile'], [-12, -24, 0, 'pile']]) {
    const [x, z] = at(u, v);
    if (!inside(x, z, 4)) continue;
    if (kind === 'trailer2') {
      const y = low(x, z, 4) + 3;
      put(mats.white, box(9.6, 2.7, 3), T(x, y + 1.35, z, a));
      put(mats.dark, box(7.6, 0.8, 3.04), T(x, y + 1.8, z, a));
      colliders.obb(x, z, Math.cos(a), -Math.sin(a), 4.8, 1.5, y, y + 2.7, ARCH, GROUP);
    } else item(kind, x, z, a);
  }

  for (let k = 0; k < 5; k++) {
    const [x, z] = at(24 + k * 2.2, 20), y = heightAt(x, z);
    put(mat.rebar, box(0.5, 0.35, 11), T(x, y + 0.3, z, yaw + 1.57));
    put(mats.wood, box(0.2, 0.2, 2.6), T(x, y + 0.08, z, yaw));
  }
  for (let k = 0; k < 4; k++) {
    const [x, z] = at(-24 + (k % 2) * 3.4, 18 + Math.floor(k / 2) * 3.6), y = heightAt(x, z), n = 3 + (k % 3);
    put(mat.form, box(2.6, 0.12 * n, 1.2), T(x, y + 0.06 * n + 0.1, z, yaw));
    put(mats.wood, box(2.2, 0.12, 0.12), T(x, y + 0.06, z, yaw));
  }
  for (let k = 0; k < 3; k++) {
    const [x, z] = at(-52 + k * 1.5, -58), y = heightAt(x, z);
    put(mats.band, box(1.2, 2.3, 1.2), T(x, y + 1.15, z, yaw));
    put(mats.white, box(1.25, 0.12, 1.25), T(x, y + 2.35, z, yaw));
  }

  fireHall(...at(...FIRE_HALL), Math.atan2(-V[0], -V[1]), { put, mats, mat, box, low });
}

function prism(w, h, d) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  return g;
}

// The 1926 Fire Hall: maroon rough-cast stucco, white trim, a two-storey middle under a front gable with a parapet,
// lower gabled wings either side, the hose-drying tower behind, three braced bay openings, raised on timber cribs.
function fireHall(x, z, a, { put, mats, mat, box, low }) {
  const g = low(x, z, 9);
  put(mats.concrete, box(28, 0.4, 17), T(x, g + 0.15, z, a));
  const y = g + 1.3;
  const F = (lx, ly, lz, ry = 0, rx = 0, rz = 0) => T(x, y, z, a).multiply(T(lx, ly, lz, ry, rx, rz));
  for (const cx of [-10, -5, 0, 5, 10]) for (const cz of [-4, 0, 4]) {
    put(mats.wood, box(1.2, 0.5, 1.2), F(cx, -0.95, cz));
    put(mats.wood, box(1.2, 0.5, 1.2), F(cx, -0.45, cz, Math.PI / 2));
  }
  put(mats.steel, box(25, 0.3, 0.3), F(0, -0.15, -3));
  put(mats.steel, box(25, 0.3, 0.3), F(0, -0.15, 3));
  const block = (cx, cz, w, d, h, rise) => {
    put(mat.maroon, box(w, h, d), F(cx, h / 2, cz));
    put(mat.maroon, prism(w, rise, d), F(cx, h, cz));
    const hw = w / 2 + 0.35, L = Math.hypot(hw, rise) + 0.2, tilt = Math.atan2(rise, hw);
    for (const s of [-1, 1]) put(mat.shingle, box(L, 0.16, d + 0.5), F(cx + (s * hw) / 2, h + rise / 2 + 0.1, cz, 0, 0, -s * tilt));
    for (const s of [-1, 1]) {
      put(mats.white, box(L, 0.22, 0.12), F(cx + (s * hw) / 2, h + rise / 2 + 0.05, cz + d / 2 + 0.3, 0, 0, -s * tilt));
      put(mats.white, box(0.22, h, 0.22), F(cx + s * (w / 2 - 0.05), h / 2, cz + d / 2));
    }
    put(mats.white, box(w + 0.2, 0.24, 0.16), F(cx, h - 0.1, cz + d / 2 + 0.04));
  };
  const wing = (cx, cz, w, d, h, rise, side) => {
    put(mat.maroon, box(w, h, d), F(cx, h / 2, cz));
    put(mat.maroon, prism(d, rise, w), F(cx, h, cz, Math.PI / 2));
    const hd = d / 2 + 0.4, L = Math.hypot(hd, rise) + 0.2, tilt = Math.atan2(rise, d / 2);
    for (const s of [-1, 1]) {
      put(mat.shingle, box(w + 0.5, 0.16, L), F(cx, h + rise / 2 + 0.05, cz + (s * hd) / 2, 0, s * tilt, 0));
      put(mats.white, box(0.14, 0.24, L), F(cx + side * (w / 2 + 0.2), h + rise / 2, cz + (s * hd) / 2, 0, s * tilt, 0));
      put(mats.white, box(0.22, h, 0.22), F(cx + s * (w / 2 - 0.05), h / 2, cz + d / 2));
    }
    put(mats.white, box(w + 0.3, 0.24, 0.3), F(cx, h - 0.05, cz + d / 2 + 0.1));
  };
  block(0, 0, 8, 10, 6.6, 3);
  wing(-8, 0.3, 8, 9, 3.9, 2.6, -1);
  wing(8, 0.3, 8, 9, 3.9, 2.6, 1);
  put(mat.maroon, prism(8.8, 3.6, 0.5), F(0, 6.6, 5.1));
  const pt = Math.atan2(3.6, 4.4), pl = Math.hypot(4.4, 3.6);
  for (const s of [-1, 1]) {
    put(mats.white, box(pl, 0.3, 0.62), F((s * 4.4) / 2, 6.6 + 1.8 + 0.12, 5.1, 0, 0, -s * pt));
    put(mats.white, box(0.7, 0.9, 0.7), F(s * 4.5, 6.9, 5.1));
  }
  put(mats.white, box(1.1, 0.9, 0.7), F(0, 10.4, 5.1));
  put(mat.maroon, box(3.2, 14, 3.2), F(-2.6, 7, -4.4));
  put(mats.white, box(3.6, 0.35, 3.6), F(-2.6, 14, -4.4));
  put(mat.shingle, new THREE.ConeGeometry(2.5, 1.6, 4), F(-2.6, 15, -4.4, Math.PI / 4));
  for (const s of [-1, 1]) put(mats.white, box(0.8, 1.1, 0.08), F(-2.6, 12.2, -4.4 + s * 1.62));
  for (const [bx, bw, bh] of [[0, 3.4, 3.4], [-8, 5.6, 3.1], [8, 5.6, 3.1]]) {
    const fz = bx === 0 ? 5.02 : 4.82;
    put(mats.dark, box(bw, bh, 0.1), F(bx, bh / 2 + 0.1, fz));
    const t = Math.atan2(bh, bw), L = Math.hypot(bw, bh);
    for (const s of [-1, 1]) put(mats.wood, box(L, 0.22, 0.08), F(bx, bh / 2 + 0.1, fz + 0.08, 0, 0, s * t));
    put(mats.wood, box(bw + 0.3, 0.22, 0.1), F(bx, bh + 0.15, fz + 0.06));
  }
  for (const s of [-1, 1]) {
    put(mats.white, box(1.2, 1.6, 0.08), F(s * 1.7, 4.8, 5.03));
    put(mats.dark, box(0.9, 1.3, 0.1), F(s * 1.7, 4.8, 5.06));
  }
  put(mats.white, box(1.1, 1.3, 0.08), F(0, 8.2, -2.58));
  put(mats.dark, box(0.8, 1.0, 0.1), F(0, 8.2, -2.55));
  colliders.obb(x, z, Math.cos(a), -Math.sin(a), 12.2, 5.2, g, y + 7.2, ARCH, GROUP);
  const tower = new THREE.Vector3(-2.6, 0, -4.4).applyMatrix4(T(x, 0, z, a));
  colliders.obb(tower.x, tower.z, Math.cos(a), -Math.sin(a), 1.6, 1.6, g, y + 14.5, POST, GROUP);
}

/** Site dressers by OSM site name, used in place of the generic construction items. */
export const DRESSERS = { [SITE]: dressLowerMall };
