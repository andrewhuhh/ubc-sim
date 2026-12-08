import * as THREE from 'three';
import { baseOf, heightAt, GROUND } from '../world/terrain.js';
import { colliders, POST } from '../world/colliders.js';
import { obb, at, T } from './shapes.js';
import { BEATY, plan } from './beatydata.js';

const MAIN_MALL = [-505, -300];
// Columns on the glass line's 6.4 m bay (Patkau ground plan).
const SLAB = { side: 2, front: 4.5, back: 1, th: 0.6, bay: 6.4, col: 0.8 };
const KEY = 'landmark:beaty';

export function prepareBeaty(data) {
  const b = data.buildings.find((r) => r.n === 'Beaty Biodiversity Museum');
  if (!b) return null;
  let o = obb(b.p);
  if ((MAIN_MALL[0] - o.x) * -Math.sin(o.a) + (MAIN_MALL[1] - o.z) * Math.cos(o.a) < 0) o = { ...o, a: o.a + Math.PI };
  // The interior's entry level: the ground outside the north door, which the museum enters with "no lips or stairs".
  b.door = heightAt(...plan(BEATY.doors.north[0] - 1.5, BEATY.doors.north[1])) + GROUND;
  return { o: { ...o, y: baseOf(b) }, H: b.H };
}

function lettering(text) {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 96;
  const g = cv.getContext('2d');
  g.fillStyle = '#d9d8d2';
  g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#3b3d3c';
  g.font = '600 46px Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, cv.width / 2, cv.height / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function addBeaty(plan, { group, merge, M, paint }) {
  const { o, H } = plan, { L, W } = o, F = T(o.x, o.y, o.z, -o.a), ux = Math.cos(o.a), uz = Math.sin(o.a);
  const at3 = (x, y, z) => F.clone().multiply(T(x, y, z));
  const Cn = merge(M('#e6e5df', { roughness: 0.9 }));
  const depth = W + SLAB.front + SLAB.back, mid = (SLAB.front - SLAB.back) / 2;
  Cn.add(new THREE.BoxGeometry(L + SLAB.side * 2, SLAB.th, depth), at3(0, H + SLAB.th / 2, mid));
  const [sx, sz] = at(o, 0, mid);
  colliders.obb(sx, sz, ux, uz, L / 2 + SLAB.side, depth / 2, o.y + H, o.y + H + SLAB.th, POST, KEY);
  const n = Math.max(2, Math.round(L / SLAB.bay)), t = W / 2 + 0.6;
  for (let k = 0; k <= n; k++) {
    const s = -L / 2 + (k * L) / n;
    Cn.add(new THREE.BoxGeometry(SLAB.col, H, SLAB.col), at3(s, H / 2, t));
    const [x, z] = at(o, s, t);
    colliders.obb(x, z, ux, uz, SLAB.col / 2, SLAB.col / 2, o.y, o.y + H, POST, KEY);
  }
  const ws = -L / 2 + 6, wt = W / 2 + SLAB.front + 4;
  Cn.add(new THREE.BoxGeometry(9, 1.1, 0.5), at3(ws, 0.55, wt));
  const [wx, wz] = at(o, ws, wt);
  colliders.obb(wx, wz, ux, uz, 4.5, 0.25, o.y, o.y + 1.1, POST, KEY);
  const mat = paint(new THREE.MeshStandardMaterial({ map: lettering('BEATY BIODIVERSITY MUSEUM'), roughness: 0.85 }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 0.8), mat);
  m.applyMatrix4(at3(ws, 0.6, wt + 0.26));
  group.add(m);
}
