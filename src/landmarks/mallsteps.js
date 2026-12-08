import * as THREE from 'three';
import { RELIEF } from '../core/relief.js';
import { mallMaterial } from '../render/mainmall.js';
import { paintMaterial } from '../render/paint.js';
import { colliders, RIM, STEP_UP } from '../world/colliders.js';
import { heightAt } from '../world/terrain.js';
import { ARCS } from './mallstepsdata.js';

// Stone ledges on the lawn west of Ladner Clock Tower. The adjacent OSM
// rock staircase keeps its own builder. See docs/relief-steps.md.
export function addMallSteps({ merge, mats }) {
  if (!RELIEF) return;
  const turf = mallMaterial(paintMaterial(new THREE.MeshStandardMaterial({
    color: '#86ab62', roughness: 0.95,
  }), { ground: true, far: true }));
  const batches = new Map();
  function quad(material, a, b, c, d) {
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  for (const arc of ARCS) {
    const inner = arc.r - arc.width / 2, outer = inner + arc.width, bank = outer + 1.03;
    const at = (a, r) => [arc.x + Math.cos(a) * r, arc.z + Math.sin(a) * r];
    const base = (a, r) => heightAt(...at(a, r));
    const point = (a, r, y) => {
      const [x, z] = at(a, r);
      return [x, y, z];
    };
    // Account for the grade already present in the coarse terrain. Keep some
    // headroom below the 60 cm step limit for a player approaching uphill.
    const sections = arc.cuts.map(a => {
      const lo = base(a, inner), hi = base(a, outer);
      const existing = Math.max(0, base(a, arc.r + 0.825) - hi);
      const rise = Math.min(STEP_UP - 0.09, Math.max(0.34, arc.rise - existing));
      return { a, top: lo + rise, floor: Math.min(lo, hi) - 0.24, back: base(a, bank) - 0.04 };
    });
    for (let i = 1; i < sections.length; i++) {
      const l = sections[i - 1], r = sections[i];
      const middle = (l.a + r.a) / 2, half = (r.a - l.a) / 2;
      const stone = i % 4 === 2 ? mats.concrete : mats.stone;
      // Shared cuts register adjacent wedges exactly. Only the bevel recedes
      // at a joint, leaving no holes through the continuous walking surface.
      const section = (s, sign) => {
        const a = s.a, inset = a + sign * 0.013 / arc.r;
        return [
          point(a, inner, s.floor), point(a, inner, s.top - 0.026),
          point(inset, inner + 0.02, s.top), point(inset, outer - 0.016, s.top),
          point(a, outer, s.top - 0.025), point(a, outer, s.floor),
          point(a, bank, s.back),
        ];
      };
      const a = section(l, 1), b = section(r, -1);
      for (let j = 0; j < 5; j++) quad(stone, a[j], b[j], b[j + 1], a[j + 1]);
      // Fill the shallow V-shaped joint on both ends of the cap.
      quad(mats.darkConcrete, a[1], a[2], a[3], a[4]);
      quad(mats.darkConcrete, b[4], b[3], b[2], b[1]);
      if (i === 1) quad(stone, a[5], a[0], a[1], a[4]);
      if (i === sections.length - 1) quad(stone, b[0], b[5], b[4], b[1]);
      quad(turf, a[4], b[4], b[6], a[6]);
      if (i === 1) quad(mats.soil, point(l.a, bank, l.floor), a[5], a[4], a[6]);
      if (i === sections.length - 1) quad(mats.soil, b[5], point(r.a, bank, r.floor), b[6], b[4]);
      // A sloping top follows each chord. Cover the full outer edge so two
      // neighbouring chord boxes cannot leave a gap at the joint. RIM matches
      // the existing walkable steps and never pushes a walker or vehicle aside.
      const support = (front, rear, lf, rf, lb, rb) => {
        const radius = (front + rear) / 2, k = Math.cos(half);
        const [x, z] = at(middle, radius * k);
        const dx = (rf + rb - lf - lb) / (4 * radius * Math.sin(half));
        const dz = (lf + rf - lb - rb) / (2 * (rear - front) * k);
        const h = (lf + rf + lb + rb) / 4;
        const body = colliders.roof(x, z, -Math.sin(middle), Math.cos(middle),
          rear * Math.sin(half) + 0.001, (rear - front) * k / 2 + 0.001,
          Math.min(l.floor, r.floor, lb - 0.12, rb - 0.12), [dx, dz, h], 'mall-steps');
        body.f = RIM;
      };
      support(inner, outer, l.top, r.top, l.top, r.top);
      support(outer, bank, l.top - 0.025, r.top - 0.025, l.back, r.back);
    }
  }
  for (const [material, positions] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    merge(material).add(geometry);
    geometry.dispose();
  }
}
