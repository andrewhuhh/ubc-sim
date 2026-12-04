import * as THREE from 'three';
import { baseOf } from '../world/terrain.js';
import { obb, T } from './shapes.js';

const CUBE = { size: 6.2, podium: 6, rows: 4, out: [1.2, 3.6] };

function hash(i) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function preparePharm(data) {
  const b = data.buildings.find((r) => r.n === 'Pharmaceutical Sciences Building');
  if (!b) return null;
  return { o: { ...obb(b.p), y: baseOf(b) }, H: b.H, id: b.id };
}

export function addPharm(plan, { merge, M, mats }) {
  const { o, H, id } = plan, F = T(o.x, o.y, o.z, -o.a), { L, W } = o, c = CUBE.size;
  const at3 = (x, y, z) => F.clone().multiply(T(x, y, z));
  const Pn = merge(M('#dadddf', { roughness: 0.3, metalness: 0.2 })), Gl = merge(mats.glass);
  const rows = Math.min(CUBE.rows, Math.floor((H - CUBE.podium) / c));
  let k = 0;
  for (const end of [-1, 1]) {
    const across = Math.floor(W / c);
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < across; i++) {
        const h = hash(id * 31 + k++);
        if (h < 0.35) continue;
        const out = CUBE.out[0] + h * (CUBE.out[1] - CUBE.out[0]), t = -W / 2 + c / 2 + i * (W - c) / Math.max(1, across - 1);
        (h > 0.55 ? Pn : Gl).add(new THREE.BoxGeometry(out * 2, c - 0.3, c - 0.3), at3(end * L / 2, CUBE.podium + c / 2 + r * c, t));
      }
      for (const side of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          const h = hash(id * 31 + k++);
          if (h < 0.4) continue;
          const out = CUBE.out[0] + h * (CUBE.out[1] - CUBE.out[0]);
          (h > 0.55 ? Pn : Gl).add(new THREE.BoxGeometry(c - 0.3, c - 0.3, out * 2), at3(end * (L / 2 - c / 2 - i * c), CUBE.podium + c / 2 + r * c, side * W / 2));
        }
      }
    }
  }
}
