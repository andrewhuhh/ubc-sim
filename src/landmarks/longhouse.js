import * as THREE from 'three';
import { baseOf } from '../world/terrain.js';
import { edges, place } from './shapes.js';

const EAVE = { H: 8.5, out: 1.8, bay: 1.4 };

export function prepareLonghouse(data) {
  const b = data.buildings.find((r) => r.n === 'First Nations Longhouse');
  if (!b) return null;
  Object.assign(b, { H: EAVE.H, l: 2 });
  return { p: b.p, y: baseOf(b) };
}

export function addLonghouse(plan, { merge, M }) {
  const { p, y } = plan, Cd = merge(M('#7a5338', { roughness: 0.9 })), Rf = merge(M('#5b4636', { roughness: 0.9 }));
  for (const e of edges(p)) {
    if (e.len < 3) continue;
    const put = place(e, y), cnt = Math.max(1, Math.round(e.len / EAVE.bay));
    for (let k = 0; k <= cnt; k++) Cd.add(new THREE.BoxGeometry(0.3, 0.45, EAVE.out + 0.6), put(-e.len / 2 + (k * e.len) / cnt, EAVE.H - 0.1, EAVE.out / 2 - 0.3));
    Rf.add(new THREE.BoxGeometry(e.len + EAVE.out * 2, 0.22, EAVE.out), put(0, EAVE.H + 0.24, EAVE.out / 2));
    Cd.add(new THREE.BoxGeometry(e.len + EAVE.out * 2, 0.5, 0.25), put(0, EAVE.H + 0.1, EAVE.out));
  }
}
