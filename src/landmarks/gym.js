import * as THREE from 'three';
import { baseOf } from '../world/terrain.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { obb, at, T } from './shapes.js';

const BOULEVARD = [-203, -609];
const HALL = { s0: -24, s1: 33, t0: -22, t1: 22, base: 6.5, top: 14.2 };
const KEY = 'landmark:gym';

export function prepareGym(data) {
  const b = data.buildings.find((r) => r.n === 'War Memorial Gym');
  if (!b) return null;
  let o = obb(b.p);
  if ((BOULEVARD[0] - o.x) * -Math.sin(o.a) + (BOULEVARD[1] - o.z) * Math.cos(o.a) < 0) o = { ...o, a: o.a + Math.PI };
  Object.assign(b, { H: HALL.base, l: 2, st: 'modern', c: '#eeede6', lh: HALL.top + 3 });
  const c = Math.cos(o.a), s = Math.sin(o.a), local = [];
  for (let i = 0; i < b.p.length; i += 2) {
    const dx = b.p[i] - o.x, dz = b.p[i + 1] - o.z;
    local.push([dx * c + dz * s, -dx * s + dz * c]);
  }
  let front = null;
  local.forEach((p, i) => {
    const q = local[(i + 1) % local.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]), mid = (p[1] + q[1]) / 2;
    if (len > 30 && Math.abs(q[1] - p[1]) < len * 0.3 && (!front || mid > front.mid)) front = { mid, s: (p[0] + q[0]) / 2, len, yaw: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  });
  if (front && Math.abs(front.yaw) > Math.PI / 2) front.yaw += front.yaw > 0 ? -Math.PI : Math.PI;
  return { o: { ...o, y: baseOf(b) }, front };
}

function lettering() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = '#284a86';
  g.font = 'bold 50px Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('WAR  MEMORIAL  GYM', 512, 34);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function addGym(plan, { group, merge, mats, M, paint }) {
  const { o, front } = plan, F = T(o.x, o.y, o.z, -o.a);
  const at3 = (x, y, z, ry = 0, rz = 0) => F.clone().multiply(T(x, y, z, ry, 0, rz));
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const solid = (s, t, hs, ht, y0, y1, f = ARCH) => {
    const [x, z] = at(o, s, t);
    colliders.obb(x, z, Math.cos(o.a), Math.sin(o.a), hs, ht, o.y + y0, o.y + y1, f, KEY);
  };
  const { s0, s1, t0, t1, base, top } = HALL;
  const L = s1 - s0, D = t1 - t0, sc = (s0 + s1) / 2, tc = (t0 + t1) / 2, gh = top - base;
  const glaze = merge(M('#b4c8de', { roughness: 0.2, metalness: 0.25 })), W = merge(mats.white), Gr = merge(mats.darkMetal);
  glaze.add(box(L, gh, D), at3(sc, base + gh / 2, tc));
  W.add(box(L + 0.3, 1.1, D + 0.3), at3(sc, top + 0.55, tc));
  W.add(box(L + 6, 0.45, D + 6.5), at3(sc + 0.5, top + 1.32, tc));
  W.add(box(L + 6.2, 0.2, D + 6.7), at3(sc + 0.5, top + 1.12, tc));
  solid(sc, tc, L / 2, D / 2, base - 0.2, top + 1.1);
  solid(sc + 0.5, tc, L / 2 + 3, D / 2 + 3.25, top + 1.1, top + 1.55);
  for (const side of [-1, 1]) {
    const t = side > 0 ? t1 : t0;
    for (let k = 0; k <= 8; k++) {
      const s = s0 + (k * L) / 8;
      W.add(box(0.8, gh + 0.2, 1.1), at3(s, base + gh / 2, t + side * 0.35));
      solid(s, t + side * 0.35, 0.4, 0.55, base, top, POST);
    }
    for (const y of [base + 2.6, base + 5.3]) Gr.add(box(L, 0.14, 0.12), at3(sc, y, t + side * 0.07));
    for (let k = 0; k < 32; k++) Gr.add(box(0.08, gh, 0.1), at3(s0 + ((k + 0.5) * L) / 32, base + gh / 2, t + side * 0.06));
  }
  for (const side of [-1, 1]) {
    const s = side > 0 ? s1 : s0;
    for (let k = 0; k <= 6; k++) {
      const t = t0 + (k * D) / 6;
      W.add(box(1.1, gh + 0.2, 0.8), at3(s + side * 0.35, base + gh / 2, t));
    }
  }
  if (front) {
    const mat = paint(new THREE.MeshStandardMaterial({ map: lettering(), transparent: true, alphaTest: 0.4, roughness: 0.6 }));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(30, front.len * 0.5), 1.9), mat);
    sign.applyMatrix4(at3(front.s, base - 2.0, front.mid + 0.12, -front.yaw));
    group.add(sign);
  }
}
