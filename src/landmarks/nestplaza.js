import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, POST, ARCH } from '../world/colliders.js';
import { tag } from '../world/props.js';
import { WALL } from '../activities/rec/recdata.js';

// The plaza between the Nest, the Life Building and MacInnes Field, fitted to Esri z20 imagery: a red paver band holding the three glass pyramid skylights of the MacInnes Field Parkade, a bollard line
// along the field and a long concrete bench.
const BAND = { o: [-379.9, -737.3], a: [0.857, -0.517], L: 15.9, W: 8.1 };
const BOLLARDS = [[-374.0, -724.7], [-351.6, -735.3], [-343.8, -751.8]];
const BENCH = [[-356.0, -751.8], [-344.3, -745.0]];
const GROUP = 'nest';


export function addNestPlaza({ M, mats, merge, box, T }) {
  const [ax, az] = BAND.a, bx = -az, bz = ax;
  const B = (s, t) => [BAND.o[0] + ax * s + bx * t, BAND.o[1] + az * s + bz * t];
  const C = merge(mats.concrete), K = merge(mats.darkMetal), Gl = merge(mats.glass);
  const yaw = Math.atan2(ax, az);
  const [cx, cz] = B(BAND.L / 2, BAND.W / 2), cy = Math.min(...[[0, 0], [BAND.L, 0], [BAND.L, BAND.W], [0, BAND.W]].map(([s, t]) => heightAt(...B(s, t))));
  merge(M('#b9675e', { roughness: 0.9 })).add(box(BAND.W, 0.8, BAND.L), T(cx, cy - 0.05, cz, yaw));
  colliders.obb(cx, cz, ax, az, BAND.L / 2, BAND.W / 2, cy - 0.45, cy + 0.35, ARCH, GROUP);
  for (const f of [1 / 6, 1 / 2, 5 / 6]) {
    const [x, z] = B(BAND.L * f, BAND.W / 2), y = cy + 0.3;
    C.add(box(4.2, 0.5, 4.2), T(x, y + 0.2, z, yaw));
    Gl.add(new THREE.ConeGeometry(2.75, 1.5, 4, 1), T(x, y + 1.2, z, yaw + Math.PI / 4));
    for (const r of [0, Math.PI / 2]) {
      const m = new THREE.Matrix4().makeRotationY(yaw + r).multiply(new THREE.Matrix4().makeRotationZ(Math.atan2(1.5, 1.95)));
      K.add(box(4.6, 0.09, 0.09), new THREE.Matrix4().makeTranslation(x, y + 1.2, z).multiply(m));
      const m2 = new THREE.Matrix4().makeRotationY(yaw + r).multiply(new THREE.Matrix4().makeRotationZ(-Math.atan2(1.5, 1.95)));
      K.add(box(4.6, 0.09, 0.09), new THREE.Matrix4().makeTranslation(x, y + 1.2, z).multiply(m2));
    }
    colliders.obb(x, z, ax, az, 2.1, 2.1, y - 0.2, y + 1.6, ARCH, GROUP);
  }

  const tz = WALL.tz;
  for (let i = 0; i + 1 < BOLLARDS.length; i++) {
    const [pa, pb] = [BOLLARDS[i], BOLLARDS[i + 1]], len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), n = Math.round(len / 2.4);
    for (let k = i ? 1 : 0; k <= n; k++) {
      const x = pa[0] + ((pb[0] - pa[0]) * k) / n, z = pa[1] + ((pb[1] - pa[1]) * k) / n;
      if (Math.hypot(x - tz[0], z - tz[1]) < 5) continue;
      const y = heightAt(x, z);
      K.add(new THREE.CylinderGeometry(0.1, 0.1, 0.95, 8), T(x, y + 0.47, z));
      tag([colliders.cyl(x, z, 0.1, y - 0.1, y + 0.95, POST, GROUP)], 'bollard');
    }
  }

  const [[ux0, uz0], [ux1, uz1]] = BENCH, bl = Math.hypot(ux1 - ux0, uz1 - uz0), mx = (ux0 + ux1) / 2, mz = (uz0 + uz1) / 2, by = heightAt(mx, mz);
  C.add(box(bl, 0.45, 0.9), T(mx, by + 0.2, mz, -Math.atan2(uz1 - uz0, ux1 - ux0)));
  const bench = colliders.obb(mx, mz, ux1 - ux0, uz1 - uz0, bl / 2, 0.45, by - 0.2, by + 0.45, ARCH, GROUP);
  bench.d = { seat: { x: mx, z: mz, ux: (ux1 - ux0) / bl, uz: (uz1 - uz0) / bl, half: bl / 2 - 0.5, h: Math.atan2(-(uz1 - uz0), ux1 - ux0), y: by + 0.45, ground: by } };
}
