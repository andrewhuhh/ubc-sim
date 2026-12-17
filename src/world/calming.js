import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { paintMaterial } from '../render/paint.js';
import { heightAt } from './terrain.js';
import { calmingList } from './trafficplan.js';
import { depthOffset } from '../render/depthoffset.js';
import { claimUpload } from '../core/framebudget.js';

const MAX = 48, STEP = 0.5, ROAD = 0.1;
const ASPHALT = new THREE.Color('#53575c'), PAINT = new THREE.Color('#e9e6dc');
// Profiles along the road (metres from the centre to height): a rounded hump, and the two ramps of a table, whose top is
// left open so the crosswalk paint (at the marking height) shows.
const PROFILE = {
  1: { half: 1.85, top: 0, h: (a) => 0.08 * Math.cos((a / 1.85) * Math.PI * 0.5) ** 2 },
  2: { half: 3, top: 1.8, h: (a) => 0.03 * Math.min(1, (3 - a) / 1.2) },
};

/**
 * Speed humps and raised tables at the OSM traffic-calming nodes on roads: a low draped slab across the carriageway with
 * white triangles on each ramp pointing up it. The ones nearest the player share one mesh, rebuilt
 * when that set changes, so they cost one draw. The traffic plan slows over them (world/trafficplan.js).
 */
export function addCalming({ data, group }) {
  const list = calmingList(data.ctl).map((c) => {
    const P = PROFILE[c.kind], pos = [], col = [], nx = -c.uz, nz = c.ux, half = c.w / 2 - 0.2;
    const at = (a, o, lift = 0) => {
      const x = c.x + c.ux * a + nx * o, z = c.z + c.uz * a + nz * o;
      return [x, heightAt(x, z) + ROAD + P.h(Math.abs(a)) + lift, z];
    };
    const quad = (p, q, r, s, k) => {
      pos.push(...p, ...q, ...r, ...p, ...r, ...s);
      for (let i = 0; i < 6; i++) col.push(k.r, k.g, k.b);
    };
    for (let a = -P.half; a < P.half - 1e-6; a += STEP) {
      const b = Math.min(P.half, a + STEP);
      if (Math.abs(a + b) / 2 < P.top) continue;
      quad(at(a, -half), at(b, -half), at(b, half), at(a, half), ASPHALT);
    }
    for (const s of [-1, 1]) {
      const a0 = s * (P.half - 0.15), a1 = s * Math.max(P.top + 0.15, P.half * 0.35);
      for (let o = -half + 0.6; o <= half - 0.6 + 1e-6; o += 1.2) {
        const tip = at(a1, o, 0.01), l = at(a0, o - 0.35, 0.01), r = at(a0, o + 0.35, 0.01);
        pos.push(...l, ...r, ...tip);
        for (let i = 0; i < 3; i++) col.push(PAINT.r, PAINT.g, PAINT.b);
      }
    }
    return { ...c, id: Math.round(c.x * 10) * 7919 + Math.round(c.z * 10), pos, col };
  });
  const mat = depthOffset(paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })));
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
  mat.userData.plain = true;
  mat.userData.plain = true;
  mesh.name = 'traffic-calming';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.visible = false;
  group.add(mesh);
  let fx = Infinity, fz = Infinity, key = '';
  return {
    count: list.length,
    materials: [mat],
    update(focus) {
      if (!focus || Math.abs(focus.x - fx) + Math.abs(focus.z - fz) < 16) return;
      fx = focus.x;
      fz = focus.z;
      const R = QUALITY.markRange, d = (c) => Math.hypot(c.x - fx, c.z - fz);
      const near = list.filter((c) => d(c) < R).sort((a, b) => d(a) - d(b)).slice(0, MAX);
      const k = near.map((c) => c.id).join(',');
      if (k === key) return;
      if (!claimUpload(near.reduce((a, c) => a + c.pos.length * 3, 0) * 4)) { fx = Infinity; return; }
      key = k;
      const cat = (name) => {
        const arr = new Float32Array(near.reduce((a, c) => a + c[name].length, 0));
        let o = 0;
        for (const c of near) { arr.set(c[name], o); o += c[name].length; }
        return arr;
      };
      mesh.geometry.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(cat('pos'), 3));
      g.setAttribute('color', new THREE.BufferAttribute(cat('col'), 3));
      g.computeVertexNormals();
      mesh.geometry = g;
      mesh.visible = near.length > 0;
    },
  };
}
