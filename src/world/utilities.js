import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, POST } from './colliders.js';
import { bake } from './furniture.js';
import { TOUCH } from '../core/quality.js';
import { KINDS, addAnchor } from './anchors.js';

const TILE = 512;
const GROUP = 'utilities';
const NEAR = TOUCH ? 120 : 220, FAR = TOUCH ? 350 : 700;
const POLE_H = KINDS.pole.h, TOWER_H = KINDS.tower.h;
const C = {
  wood: new THREE.Color('#6b5640'), steel: new THREE.Color('#8f979c'), wire: new THREE.Color('#2a2c2e'), glass: new THREE.Color('#9fb4bf'),
  box: new THREE.Color('#5d6b5a'), cabinet: new THREE.Color('#77807a'), gravel: new THREE.Color('#9b968c'), fence: new THREE.Color('#7d8488'),
  iron: new THREE.Color('#3a3d40'), can: new THREE.Color('#7f878a'),
};
const UP = [0, 1, 0];
const Y_AXIS = new THREE.Vector3(0, 1, 0);

const hash = (x, z, k) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

function rod(parts, A, B, r, col, box = false) {
  const len = A.distanceTo(B);
  if (len < 0.01) return;
  const geo = box ? new THREE.BoxGeometry(r * 2, len, r * 2) : new THREE.CylinderGeometry(r, r, len, 6, 1, true);
  parts.push([geo, new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(Y_AXIS, B.clone().sub(A).normalize()), new THREE.Vector3(1, 1, 1)), col]);
}

const put = (parts, geo, x, y, z, yaw, col) => parts.push([geo, new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), col]);

/** Wire attachment points of a support in world space, across the line at its height. */
const arms = (x, y, z, ax, az, k) => (k ? [-0.95, 0, 0.95] : [-5.5, 0, 5.5]).map((o, i) => new THREE.Vector3(x - az * o, y + (k ? (i === 1 ? 0.35 : 0) : i === 1 ? 4 : 0), z + ax * o));

function pole(parts, x, z, ax, az, trafo) {
  const y = heightAt(x, z), yaw = Math.atan2(ax, az);
  rod(parts, new THREE.Vector3(x, y, z), new THREE.Vector3(x, y + POLE_H, z), 0.14, C.wood);
  put(parts, new THREE.BoxGeometry(2.4, 0.12, 0.12), x, y + POLE_H - 0.5, z, yaw, C.wood);
  for (const p of arms(x, y + POLE_H - 0.3, z, ax, az, 1)) put(parts, new THREE.CylinderGeometry(0.05, 0.07, 0.3, 6), p.x, p.y - 0.15, p.z, 0, C.glass);
  if (trafo) put(parts, new THREE.CylinderGeometry(0.32, 0.32, 0.95, 10), x + az * 0.45, y + POLE_H - 2.6, z - ax * 0.45, 0, C.can);
  colliders.cyl(x, z, 0.2, y - 0.2, y + POLE_H, POST, GROUP);
  return [y + POLE_H - 0.3, addAnchor('pole', x, y, z)];
}

function tower(parts, x, z, ax, az) {
  const y = heightAt(x, z), b = 3.2, t = 0.8, nx = -az, nz = ax;
  const corner = (s, u, v, h) => new THREE.Vector3(x + (ax * u + nx * v) * s, y + h, z + (az * u + nz * v) * s);
  for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) rod(parts, corner(b, u, v, 0), corner(t, u, v, TOWER_H), 0.12, C.steel, true);
  for (let h = 4; h < TOWER_H - 2; h += 5) {
    const s = b + ((t - b) * h) / TOWER_H, s2 = b + ((t - b) * (h + 5)) / TOWER_H;
    for (const [u0, v0, u1, v1] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) {
      rod(parts, corner(s, u0, v0, h), corner(s, u1, v1, h), 0.05, C.steel, true);
      rod(parts, corner(s, u0, v0, h), corner(s2, u1, v1, Math.min(TOWER_H, h + 5)), 0.04, C.steel, true);
    }
  }
  for (const h of [TOWER_H - 4, TOWER_H]) rod(parts, new THREE.Vector3(x - nx * 6, y + h, z - nz * 6), new THREE.Vector3(x + nx * 6, y + h, z + nz * 6), 0.1, C.steel, true);
  colliders.obb(x, z, ax, az, b, b, y - 0.2, y + 4, POST, GROUP);
  return [y + TOWER_H - 4.6, addAnchor('tower', x, y, z)];
}

/** A sagging wire from A to B: a parabola in eight pieces, each a crossed pair of thin quads. */
function wire(parts, A, B) {
  const len = A.distanceTo(B), sag = Math.max(0.25, len * 0.025), n = 8;
  let prev = A.clone();
  for (let i = 1; i <= n; i++) {
    const t = i / n, p = A.clone().lerp(B, t);
    p.y -= 4 * sag * t * (1 - t);
    rod(parts, prev, p, 0.018, C.wire, true);
    prev = p;
  }
}

/**
 * Overhead power from OSM (data.power): wooden poles with crossarms, lattice towers where OSM tags power=tower, three
 * sagging wires per span, fenced gravel substations, and pad-mounted transformers, street cabinets and manhole covers
 * from furniture. One merged mesh per 512 m tile, drawn while its supports are in range.
 */
export function addUtilities({ data, group, paint, drape }) {
  const own = { objects: [], colliders: GROUP, anchors: [] };
  const power = data.power || {};
  const tiles = new Map();
  const tileAt = (x, z) => {
    const k = Math.floor(x / TILE) + '_' + Math.floor(z / TILE);
    if (!tiles.has(k)) {
      const t = { p: [], n: [], c: [], parts: [], at: [] };
      t.d = drape(t);
      tiles.set(k, t);
    }
    return tiles.get(k);
  };
  const f = data.furniture || {};
  const each = (kind, fn) => { const a = f[kind] || []; for (let i = 0; i + 3 < a.length; i += 4) fn(a[i], a[i + 1]); };
  const trafos = [], towers = [];
  each('transformer', (x, z) => trafos.push([x, z]));
  each('tower', (x, z) => towers.push([x, z]));
  const supports = [];

  for (const line of power.l || []) {
    const p = line.p, n = p.length / 2, tops = [], reach = [];
    for (let i = 0; i < n; i++) {
      const x = p[i * 2], z = p[i * 2 + 1];
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let ax = p[b * 2] - p[a * 2], az = p[b * 2 + 1] - p[a * 2 + 1];
      const l = Math.hypot(ax, az) || 1;
      ax /= l; az /= l;
      const T = tileAt(x, z), onPole = trafos.findIndex(([tx, tz]) => Math.hypot(tx - x, tz - z) < 1.5);
      if (onPole >= 0) trafos.splice(onPole, 1);
      const lattice = towers.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 2);
      const [top, anchor] = lattice ? tower(T.parts, x, z, ax, az) : pole(T.parts, x, z, ax, az, onPole >= 0);
      own.anchors.push(anchor);
      reach.push(lattice ? FAR : NEAR * 1.6);
      T.at.push([x, z, reach[i]]);
      supports.push([x, z]);
      tops.push(arms(x, top, z, ax, az, !lattice));
    }
    for (let i = 0; i + 1 < n; i++) {
      const T = tileAt((p[i * 2] + p[i * 2 + 2]) / 2, (p[i * 2 + 1] + p[i * 2 + 3]) / 2);
      for (let w = 0; w < 3; w++) wire(T.parts, tops[i][w], tops[i + 1][w]);
      T.at.push([(p[i * 2] + p[i * 2 + 2]) / 2, (p[i * 2 + 1] + p[i * 2 + 3]) / 2, Math.max(reach[i], reach[i + 1])]);
    }
  }
  each('pole', (x, z) => {
    if (supports.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 2)) return;
    const T = tileAt(x, z), a = hash(x, z, 1) * Math.PI;
    own.anchors.push(pole(T.parts, x, z, Math.cos(a), Math.sin(a), false)[1]);
    T.at.push([x, z, NEAR]);
  });

  const subs = [...(power.s || []).map((s) => s.p), ...(() => {
    const out = [], nd = power.n || [];
    for (let i = 0; i + 1 < nd.length; i += 2) out.push([-6, -5, 6, -5, 6, 5, -6, 5].map((v, k) => v + nd[i + (k % 2)]));
    return out;
  })()];
  for (const ring of subs) {
    let cx = 0, cz = 0;
    const m = ring.length / 2;
    for (let i = 0; i < ring.length; i += 2) { cx += ring[i]; cz += ring[i + 1]; }
    cx /= m; cz /= m;
    const T = tileAt(cx, cz);
    T.at.push([cx, cz, NEAR]);
    for (let i = 1; i + 1 < m; i++) T.d.poly([[ring[0], 0.115, ring[1]], [ring[i * 2], 0.115, ring[i * 2 + 1]], [ring[i * 2 + 2], 0.115, ring[i * 2 + 3]]], UP, C.gravel);
    for (let i = 0; i < m; i++) {
      const ax = ring[i * 2], az = ring[i * 2 + 1], bx = ring[((i + 1) % m) * 2], bz = ring[((i + 1) % m) * 2 + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 0.3) continue;
      const k = Math.max(1, Math.round(l / 3));
      for (let j = 0; j <= k; j++) {
        const x = ax + ((bx - ax) * j) / k, z = az + ((bz - az) * j) / k, y = heightAt(x, z);
        rod(T.parts, new THREE.Vector3(x, y, z), new THREE.Vector3(x, y + 2.4, z), 0.04, C.fence);
      }
      for (const h of [0.1, 1.2, 2.4]) rod(T.parts, new THREE.Vector3(ax, heightAt(ax, az) + h, az), new THREE.Vector3(bx, heightAt(bx, bz) + h, bz), 0.02, C.fence, true);
      colliders.obb((ax + bx) / 2, (az + bz) / 2, (bx - ax) / l, (bz - az) / l, l / 2, 0.06, Math.min(heightAt(ax, az), heightAt(bx, bz)) - 0.2, Math.max(heightAt(ax, az), heightAt(bx, bz)) + 2.4, POST, GROUP);
    }
    const y = heightAt(cx, cz);
    put(T.parts, new THREE.BoxGeometry(2.2, 2.0, 1.6), cx, y + 1.0, cz, hash(cx, cz, 2) * Math.PI, C.box);
    put(T.parts, new THREE.BoxGeometry(2.4, 0.3, 1.8), cx, y + 2.15, cz, hash(cx, cz, 2) * Math.PI, C.steel);
  }

  for (const [x, z] of trafos) {
    const T = tileAt(x, z), y = heightAt(x, z), yaw = hash(x, z, 3) * Math.PI;
    put(T.parts, new THREE.BoxGeometry(1.5, 1.1, 1.3), x, y + 0.55, z, yaw, C.box);
    put(T.parts, new THREE.BoxGeometry(1.7, 0.1, 1.5), x, y + 0.03, z, yaw, C.gravel);
    colliders.obb(x, z, Math.cos(yaw), -Math.sin(yaw), 0.75, 0.65, y - 0.1, y + 1.1, POST, GROUP);
    T.at.push([x, z, NEAR * 0.6]);
  }
  each('cabinet', (x, z) => {
    const T = tileAt(x, z), y = heightAt(x, z), yaw = hash(x, z, 4) * Math.PI;
    put(T.parts, new THREE.BoxGeometry(0.9, 1.25, 0.45), x, y + 0.62, z, yaw, C.cabinet);
    put(T.parts, new THREE.BoxGeometry(0.96, 0.05, 0.5), x, y + 1.27, z, yaw, C.box);
    colliders.obb(x, z, Math.cos(yaw), -Math.sin(yaw), 0.45, 0.23, y - 0.1, y + 1.3, POST, GROUP);
    T.at.push([x, z, NEAR * 0.5]);
  });
  each('manhole', (x, z) => {
    const T = tileAt(x, z), ring = (r, y, col) => {
      const pts = [];
      for (let i = 0; i < 12; i++) pts.push([x + Math.cos((i / 12) * Math.PI * 2) * r, y, z + Math.sin((i / 12) * Math.PI * 2) * r]);
      T.d.poly(pts, UP, col);
    };
    ring(0.4, 0.128, C.iron);
    ring(0.3, 0.13, C.steel);
    T.at.push([x, z, NEAR * 0.4]);
  });

  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const meshes = [];
  for (const t of tiles.values()) {
    const props = t.parts.length ? bake(t.parts) : null;
    if (!t.p.length && !props) continue;
    const join = (arr, name) => (props ? [...arr, ...props.attributes[name].array] : arr);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(join(t.p, 'position'), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(join(t.n, 'normal'), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(join(t.c, 'color'), 3));
    g.computeBoundingSphere();
    props?.dispose();
    const m = new THREE.Mesh(g, mat);
    m.name = 'utilities';
    m.receiveShadow = true;
    m.visible = false;
    m.userData.at = t.at;
    group.add(m);
    own.objects.push(m);
    meshes.push(m);
  }
  let fx = Infinity, fz = Infinity;
  return {
    ...own,
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 10) return;
      fx = focus.x;
      fz = focus.z;
      for (const m of meshes) m.visible = m.userData.at.some(([x, z, r]) => Math.hypot(x - fx, z - fz) < r);
    },
  };
}
