import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { addEmitter } from '../render/emitters.js';
import { bake } from '../world/furniture.js';
import { fit } from '../world/sports.js';
import { ORNAMENTAL, MAPLE } from '../world/trees.js';
import { T } from './landmarks.js';

// MacInnes Family Field, the turf on the roof of the MacInnes Field Parkade (UBC DP18045, opened 2020): ball-stop
// netting on black posts down the west side and across the south end, six light poles along the west walkway with
// planters and benches, and the covered walkway between the field and the bus exchange on the east side, glass on
// steel over concrete pillars that carry Brent Sparrow's bronze carvings, with a black mesh fence and netting above.
// The turf and its three small-sided fields are drawn by world/sports.js.

const NAME = 'MacInnes Family Field';
const GROUP = 'macinnes';
const NET_H = 9, POLE_H = 18, CANOPY_H = 4.3, PILLAR_H = 3.4, BAY = 6.4;
const C = Object.fromEntries(Object.entries({
  post: '#1c2023', pole: '#4b5156', head: '#2a2e31', lens: '#e9edf0', concrete: '#c4c1b9', bronze: '#b98250', carve: '#6b4426',
  steel: '#30363b', soil: '#3b3127', planter: '#8f8b83', wood: '#8a6440', iron: '#2b2f33',
}).map(([k, v]) => [k, new THREE.Color(v)]));

/** The field's frame: a runs north to south along the long side, e west to east, metres from the centre. */
function frame(data) {
  const area = data.areas.find((a) => a.n === NAME && a.t === 'pitch');
  if (!area) return null;
  const o = fit(area.p, false);
  const flip = o.uz < 0 ? -1 : 1, ax = o.ux * flip, az = o.uz * flip, ex = az, ez = -ax;
  return {
    L: o.L, W: o.W, ax, az,
    at: (a, e) => [o.x + ax * a + ex * e, o.z + az * a + ez * e],
    /** Inverse of at: [a, e] of a world point. */
    of: (x, z) => [(x - o.x) * ax + (z - o.z) * az, (x - o.x) * ex + (z - o.z) * ez],
  };
}

/** OSM trees in the planters along the west walkway: small ornamentals, not the tall conifers OSM's leaf type gives them. */
function planterTrees(data, F) {
  return data.trees.filter((t) => {
    const [a, e] = F.of(t[0], t[1]);
    return Math.abs(a) < F.L / 2 && e < -F.W / 2 && e > -F.W / 2 - 7;
  });
}

/** Run before plantCampus picks species. The broadleaf beside the bus exchange is tagged needleleaved in OSM. */
export function prepareMacInnes(data) {
  const F = frame(data);
  if (!F) return;
  for (const t of planterTrees(data, F)) Object.assign(t, { 2: 0.55, 3: 0, 4: ORNAMENTAL });
  for (const t of data.trees) {
    const [a, e] = F.of(t[0], t[1]);
    if (Math.abs(a) < F.L / 2 && e > F.W / 2 && e < F.W / 2 + 20 && t[3] === 1) Object.assign(t, { 3: 0, 4: MAPLE });
  }
}

function gridTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 32, 3);
  g.fillRect(0, 0, 3, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** A flat panel with uvs in cells of `cell` metres. Corners are [x, y, z]; a and b along the bottom, h tall. */
function panel(list, ax, ay, az, bx, by, bz, h, cell, alpha) {
  const u = Math.hypot(bx - ax, bz - az) / cell, v = h / cell;
  list.p.push(ax, ay, az, bx, by, bz, bx, by + h, bz, ax, ay, az, bx, by + h, bz, ax, ay + h, az);
  list.uv.push(0, 0, u, 0, u, v, 0, 0, u, v, 0, v);
  for (let i = 0; i < 6; i++) list.c.push(1, 1, 1, alpha);
}

function quadMesh(list, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(list.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(list.c, 4));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return new THREE.Mesh(g, mat);
}

export function addMacInnes({ data, group, paint }) {
  const F = frame(data);
  if (!F) return { objects: [], emitters: [], colliders: GROUP };
  const { L, W, at } = F;
  const yawA = Math.atan2(-F.az, F.ax);
  const parts = [], mesh = { p: [], uv: [], c: [] }, glass = { p: [], uv: [], c: [] }, emitters = [];
  const put = (geo, a, e, y, col, ry = yawA, rx = 0, rz = 0) => {
    const [x, z] = at(a, e);
    parts.push([geo, T(x, heightAt(x, z) + y, z, ry, rx, rz), col]);
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const UP = new THREE.Vector3(0, 1, 0);
  const rod = ([pa, pe, py], [qa, qe, qy], r, col) => {
    const [px, pz] = at(pa, pe), [qx, qz] = at(qa, qe);
    const A = new THREE.Vector3(px, heightAt(px, pz) + py, pz), B = new THREE.Vector3(qx, heightAt(qx, qz) + qy, qz), len = A.distanceTo(B);
    const m = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1));
    parts.push([r > 0.04 ? box(r * 2, len, r * 2.6) : new THREE.CylinderGeometry(r, r, len, 6), m, col]);
  };
  const ground = (a, e) => heightAt(...at(a, e));
  const wall = (a0, e0, a1, e1, y0, y1, kind = POST) => {
    const [x0, z0] = at(a0, e0), [x1, z1] = at(a1, e1), l = Math.hypot(x1 - x0, z1 - z0), b = Math.min(heightAt(x0, z0), heightAt(x1, z1));
    colliders.obb((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / l, (z1 - z0) / l, l / 2, 0.08, b + y0 - 0.1, b + y1, kind, GROUP);
  };
  const net = (list, a0, e0, a1, e1, y0, y1, cell, alpha) => {
    const [x0, z0] = at(a0, e0), [x1, z1] = at(a1, e1);
    panel(list, x0, heightAt(x0, z0) + y0, z0, x1, heightAt(x1, z1) + y0, z1, y1 - y0, cell, alpha);
  };

  // Ball-stop netting down the west side and across the south end, on posts every bay, with gates where the small fields meet.
  const runs = [
    { from: [-L / 2 + 0.6, -W / 2 - 0.4], to: [L / 2 + 0.4, -W / 2 - 0.4], gates: [-L / 6, L / 6] },
    { from: [L / 2 + 0.4, -W / 2 - 0.4], to: [L / 2 + 0.4, W / 2 + 0.5], gates: [0] },
  ];
  for (const { from, to, gates } of runs) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]), n = Math.max(1, Math.round(len / BAY));
    const pt = (k) => [from[0] + ((to[0] - from[0]) * k) / n, from[1] + ((to[1] - from[1]) * k) / n];
    for (let k = 0; k <= n; k++) {
      const [a, e] = pt(k);
      put(box(0.14, NET_H, 0.14), a, e, NET_H / 2, C.post);
      const [x, z] = at(a, e);
      colliders.cyl(x, z, 0.12, heightAt(x, z) - 0.1, heightAt(x, z) + NET_H, POST, GROUP);
    }
    for (let k = 0; k < n; k++) {
      const [a0, e0] = pt(k), [a1, e1] = pt(k + 1), mid = from[0] === to[0] ? (e0 + e1) / 2 : (a0 + a1) / 2;
      const gate = gates.some((g) => Math.abs(g - mid) < len / n / 2);
      net(mesh, a0, e0, a1, e1, gate ? 2.6 : 0, NET_H, 0.1, 0.4);
      if (!gate) wall(a0, e0, a1, e1, 0, NET_H);
      const yaw = Math.atan2(-(at(a1, e1)[1] - at(a0, e0)[1]), at(a1, e1)[0] - at(a0, e0)[0]);
      for (const y of gate ? [2.6, NET_H - 0.05] : [0.05, NET_H - 0.05]) put(box(len / n, 0.04, 0.04), (a0 + a1) / 2, (e0 + e1) / 2, y, C.post, yaw);
    }
  }

  // Light poles along the west walkway: a crossarm of three floodlights aimed at the field.
  for (let i = 0; i < 6; i++) {
    const a = -L / 2 + (L * (i + 0.5)) / 6, e = -W / 2 - 1.6;
    put(new THREE.CylinderGeometry(0.11, 0.19, POLE_H, 10), a, e, POLE_H / 2, C.pole);
    put(box(0.45, 0.6, 0.45), a, e, 0.3, C.concrete);
    put(box(2.2, 0.12, 0.12), a, e + 0.25, POLE_H - 0.2, C.pole);
    for (const d of [-0.8, 0, 0.8]) {
      put(box(0.55, 0.32, 0.5), a + d, e + 0.45, POLE_H - 0.45, C.head, yawA, 0, 0);
      put(box(0.47, 0.02, 0.42), a + d, e + 0.45, POLE_H - 0.62, C.lens);
    }
    const [x, z] = at(a, e + 2), base = ground(a, e);
    emitters.push(addEmitter({ x, y: base + POLE_H - 0.7, z, color: '#eef2ff', power: 1.2, range: 38, floor: base, pool: 12, halo: 1.8, rank: 1.4 }));
    colliders.cyl(...at(a, e), 0.25, base - 0.1, base + POLE_H, POST, GROUP);
  }

  // Planters with small trees and benches between them on the west walkway.
  const trees = planterTrees(data, F).map((t) => F.of(t[0], t[1])).sort((p, q) => p[0] - q[0]);
  for (const [a, e] of trees) {
    put(box(2.4, 0.6, 1.3), a, e, 0.3, C.planter);
    put(box(2.2, 0.06, 1.1), a, e, 0.6, C.soil);
    wall(a - 1.2, e, a + 1.2, e, 0, 0.6, ARCH);
  }
  for (let i = 1; i < trees.length; i++) {
    const [a0, e0] = trees[i - 1], [a1, e1] = trees[i];
    if (a1 - a0 < 4) continue;
    const a = (a0 + a1) / 2, e = (e0 + e1) / 2;
    put(box(1.9, 0.06, 0.5), a, e, 0.45, C.wood);
    for (const d of [-0.75, 0.75]) put(box(0.08, 0.42, 0.44), a + d, e, 0.21, C.iron);
  }

  // The covered walkway: pillars every bay on the fence line from past the north corner to the south end, steel masts
  // through them carrying the glass canopy over the walkway and the netting above it, a mesh fence between pillars.
  const fe = W / 2 + 0.5, a0 = -L / 2 - 9, a1 = L / 2 + 2, n = Math.round((a1 - a0) / BAY), step = (a1 - a0) / n, out = 4.8;
  const art = new Set(Array.from({ length: 10 }, (_, i) => Math.round((n - 10) / 2) + i + 1));
  for (let k = 0; k <= n; k++) {
    const a = a0 + k * step;
    put(box(0.55, PILLAR_H, 0.8), a, fe, PILLAR_H / 2, C.concrete);
    put(box(0.18, NET_H + 0.5, 0.18), a, fe, (NET_H + 0.5) / 2, C.steel);
    rod([a, fe, CANOPY_H], [a, fe + out, CANOPY_H - 0.35], 0.07, C.steel);
    rod([a, fe, CANOPY_H + 2.3], [a, fe + out, CANOPY_H - 0.3], 0.025, C.steel);
    const [x, z] = at(a, fe);
    colliders.obb(x, z, F.ax, F.az, 0.3, 0.42, heightAt(x, z) - 0.1, heightAt(x, z) + PILLAR_H, POST, GROUP);
    if (art.has(k)) {
      put(box(0.42, 2.3, 0.04), a, fe + 0.42, 1.75, C.bronze);
      for (const [y, d] of [[2.55, 0.08], [2.2, -0.08], [1.8, 0.08], [1.4, -0.08], [1.0, 0.08]]) put(box(0.14, 0.05, 0.03), a + d, fe + 0.45, y, C.carve, yawA, 0, d * 6);
    }
    if (k === n) continue;
    const gate = k === 0 || k === n - 1 || Math.abs(a + step / 2) < step / 2;
    net(mesh, a + 0.3, fe, a + step - 0.3, fe, gate ? 2.6 : 0.05, 3.2, 0.15, 1);
    net(mesh, a, fe, a + step, fe, CANOPY_H + 0.3, NET_H, 0.1, 0.4);
    if (!gate) wall(a + 0.3, fe, a + step - 0.3, fe, 0, 3.2);
    for (const y of [3.2, NET_H]) put(box(step, 0.06, 0.06), a + step / 2, fe, y, C.steel);
  }
  for (const [e, y] of [[fe + 0.15, CANOPY_H + 0.15], [fe + out / 2, CANOPY_H - 0.04], [fe + out, CANOPY_H - 0.2]]) {
    put(box(a1 - a0, 0.16, 0.12), (a0 + a1) / 2, e, y, C.steel);
  }
  for (let k = 0; k < n; k++) {
    const p = at(a0 + k * step, fe + 0.1), q = at(a0 + (k + 1) * step, fe + 0.1), po = at(a0 + k * step, fe + out), qo = at(a0 + (k + 1) * step, fe + out);
    const yp = heightAt(...p) + CANOPY_H + 0.24, yq = heightAt(...q) + CANOPY_H + 0.24;
    glass.p.push(p[0], yp, p[1], q[0], yq, q[1], qo[0], yq - 0.35, qo[1], p[0], yp, p[1], qo[0], yq - 0.35, qo[1], po[0], yp - 0.35, po[1]);
    glass.uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    for (let i = 0; i < 6; i++) glass.c.push(1, 1, 1, 1);
  }

  const objects = [];
  const solid = new THREE.Mesh(bake(parts), paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15 })));
  solid.castShadow = solid.receiveShadow = true;
  const netMat = paint(new THREE.MeshStandardMaterial({ color: '#15181a', map: gridTexture(), vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.8 }), { snow: false });
  const nets = quadMesh(mesh, netMat);
  const roof = quadMesh(glass, paint(new THREE.MeshStandardMaterial({ color: '#a9c4cc', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }), { snow: false }));
  for (const [m, name] of [[solid, 'macinnes'], [nets, 'macinnes-nets'], [roof, 'macinnes-glass']]) {
    m.name = name;
    group.add(m);
    objects.push(m);
  }
  return { objects, emitters, colliders: GROUP };
}
