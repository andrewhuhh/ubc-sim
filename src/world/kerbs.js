import * as THREE from 'three';
import { heightAt } from './terrain.js';
import { colliders, RIM } from './colliders.js';
import { bake } from './furniture.js';
import { QUALITY } from '../core/quality.js';

const TILE = 512;
const GROUP = 'kerbs';
const Y = 0.13;
const C = {
  apron: new THREE.Color('#bab5aa'), tactile: new THREE.Color('#d9b13b'), dome: new THREE.Color('#b08a28'), kerb: new THREE.Color('#c9c5bb'),
};
const UP = [0, 1, 0];

/**
 * Kerbs at crossings from OSM barrier=kerb nodes (furniture.kerb, size: 0 flush, 1 lowered, 2 raised, 3 rolled, plus 10
 * with tactile paving). Each sits on the edge of the nearest road: lowered, flush and rolled kerbs get a pale concrete
 * ramp apron, tactile ones a yellow truncated-dome pad at the edge, raised ones a kerb stone. Draped paint and stones
 * merge into one mesh per 512 m tile, shown within marking range.
 */
export function addKerbs({ data, group, paint, drape }) {
  const own = { objects: [], colliders: GROUP };
  const roads = data.roads.filter((r) => r.t === 'road');
  const segs = new Map();
  for (const r of roads) for (let i = 0; i + 3 < r.p.length; i += 2) {
    const s = { ax: r.p[i], az: r.p[i + 1], bx: r.p[i + 2], bz: r.p[i + 3], hw: r.w / 2 };
    for (let ix = Math.floor((Math.min(s.ax, s.bx) - 10) / 32); ix <= Math.floor((Math.max(s.ax, s.bx) + 10) / 32); ix++) {
      for (let iz = Math.floor((Math.min(s.az, s.bz) - 10) / 32); iz <= Math.floor((Math.max(s.az, s.bz) + 10) / 32); iz++) {
        const k = ix * 65536 + iz;
        if (!segs.has(k)) segs.set(k, []);
        segs.get(k).push(s);
      }
    }
  }
  const nearest = (x, z) => {
    let best = null;
    for (const s of segs.get(Math.floor(x / 32) * 65536 + Math.floor(z / 32)) || []) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz;
      if (l2 < 0.01) continue;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)), px = s.ax + dx * t, pz = s.az + dz * t;
      const d = Math.hypot(x - px, z - pz) - s.hw;
      if (d < 3.5 && d > -s.hw - 0.5 && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, px, pz, ux: dx / Math.sqrt(l2), uz: dz / Math.sqrt(l2), hw: s.hw };
    }
    return best;
  };

  const tiles = new Map();
  const placed = [];
  const a = data.furniture?.kerb || [];
  for (let i = 0; i + 3 < a.length; i += 4) {
    const x = a[i], z = a[i + 1], kind = a[i + 3] % 10, tactile = a[i + 3] >= 10;
    const r = nearest(x, z);
    if (!r || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.2)) continue;
    placed.push([x, z]);
    const side = Math.sign((x - r.px) * -r.uz + (z - r.pz) * r.ux) || 1, nx = -r.uz * side, nz = r.ux * side;
    const ex = r.px + nx * r.hw, ez = r.pz + nz * r.hw;
    const key = Math.floor(ex / TILE) + '_' + Math.floor(ez / TILE);
    if (!tiles.has(key)) {
      const t = { p: [], n: [], c: [], parts: [], at: [] };
      t.d = drape(t);
      tiles.set(key, t);
    }
    const T = tiles.get(key);
    T.at.push([ex, ez]);
    const rect = (u0, u1, n0, n1, col, y = Y) => {
      const P = (u, n) => [ex + r.ux * u + nx * n, y, ez + r.uz * u + nz * n];
      T.d.poly([P(u0, n0), P(u1, n0), P(u1, n1), P(u0, n1)], UP, col);
    };
    if (kind === 2) {
      const cx = ex + nx * 0.12, cz = ez + nz * 0.12, y = heightAt(cx, cz);
      T.parts.push([new THREE.BoxGeometry(0.25, 0.32, 2.4), new THREE.Matrix4().makeRotationY(Math.atan2(r.ux, r.uz)).setPosition(cx, y + 0.0, cz), C.kerb]);
      colliders.obb(cx, cz, r.ux, r.uz, 1.2, 0.13, y - 0.1, y + 0.16, RIM, GROUP);
    } else rect(-1.3, 1.3, 0, 1.4, C.apron, Y - 0.004);
    if (!tactile) continue;
    rect(-0.9, 0.9, 0.05, 0.65, C.tactile);
    for (let iu = 0; iu < 7; iu++) for (let in_ = 0; in_ < 3; in_++) {
      const u = -0.72 + iu * 0.24, n = 0.15 + in_ * 0.2;
      rect(u - 0.04, u + 0.04, n - 0.04, n + 0.04, C.dome, Y + 0.002);
    }
  }

  const mat = paint(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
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
    m.name = 'kerbs';
    m.receiveShadow = true;
    m.visible = false;
    m.userData.at = t.at;
    group.add(m);
    own.objects.push(m);
    meshes.push(m);
  }

  let fx = Infinity, fz = Infinity, rev = -1;
  return {
    ...own,
    update(focus) {
      if (!focus || (Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 10 && rev === QUALITY.rev)) return;
      fx = focus.x;
      fz = focus.z;
      rev = QUALITY.rev;
      const reach = QUALITY.markRange * 0.8;
      for (const m of meshes) m.visible = m.userData.at.some(([x, z]) => Math.hypot(x - fx, z - fz) < reach);
    },
  };
}
