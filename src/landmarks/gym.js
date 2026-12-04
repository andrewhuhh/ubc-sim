import * as THREE from 'three';
import { baseOf } from '../world/terrain.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { obb, at, T } from './shapes.js';

const BOULEVARD = [-203, -609];
const HALL = { s0: -24, s1: 33, t0: -22, t1: 22, base: 5, band: 1.7, top: 14.6, pier: 1.0 };
const KEY = 'landmark:gym';

export function prepareGym(data) {
  const b = data.buildings.find((r) => r.n === 'War Memorial Gym');
  if (!b) return null;
  let o = obb(b.p);
  if ((BOULEVARD[0] - o.x) * -Math.sin(o.a) + (BOULEVARD[1] - o.z) * Math.cos(o.a) < 0) o = { ...o, a: o.a + Math.PI };
  Object.assign(b, { H: HALL.base, l: 1, st: 'modern', c: '#eeede6', lh: HALL.top + 3 });
  return { o: { ...o, y: baseOf(b) } };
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
  const { o } = plan, F = T(o.x, o.y, o.z, -o.a);
  const at3 = (x, y, z) => F.clone().multiply(T(x, y, z));
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const solid = (s, t, hs, ht, y0, y1, f = ARCH) => {
    const [x, z] = at(o, s, t);
    colliders.obb(x, z, Math.cos(o.a), Math.sin(o.a), hs, ht, o.y + y0, o.y + y1, f, KEY);
  };
  const { s0, s1, t0, t1, base, band, top, pier } = HALL;
  const L = s1 - s0, D = t1 - t0, sc = (s0 + s1) / 2, tc = (t0 + t1) / 2, g0 = base + band, gh = top - g0;
  const glaze = merge(M('#c8d8ea', { roughness: 0.18, metalness: 0.12 })), W = merge(mats.white), Gr = merge(mats.darkMetal);
  glaze.add(box(L, gh, D), at3(sc, g0 + gh / 2, tc));
  W.add(box(L + 2 * pier, band, D + 2 * pier), at3(sc, base + band / 2, tc));
  W.add(box(L + 0.3, 1.3, D + 0.3), at3(sc, top + 0.65, tc));
  W.add(box(L + 6, 0.45, D + 6.5), at3(sc + 0.5, top + 1.52, tc));
  W.add(box(L + 6.2, 0.2, D + 6.7), at3(sc + 0.5, top + 1.32, tc));
  solid(sc, tc, L / 2 + pier, D / 2 + pier, base - 0.2, g0);
  solid(sc, tc, L / 2, D / 2, g0, top + 1.3);
  solid(sc + 0.5, tc, L / 2 + 3, D / 2 + 3.25, top + 1.3, top + 1.75);
  for (const side of [-1, 1]) {
    const t = side > 0 ? t1 : t0;
    for (let k = 0; k <= 8; k++) {
      const s = s0 + (k * L) / 8;
      W.add(box(pier, gh, pier + 0.1), at3(s, g0 + gh / 2, t + side * pier / 2));
      solid(s, t + side * pier / 2, pier / 2, pier / 2, g0, top, POST);
    }
    for (const y of [g0 + gh * 0.36, g0 + gh * 0.7]) Gr.add(box(L, 0.16, 0.12), at3(sc, y, t + side * 0.07));
    for (let k = 0; k < 32; k++) Gr.add(box(0.08, gh, 0.1), at3(s0 + ((k + 0.5) * L) / 32, g0 + gh / 2, t + side * 0.06));
  }
  for (const side of [-1, 1]) {
    const s = side > 0 ? s1 : s0;
    for (let k = 0; k <= 6; k++) W.add(box(pier + 0.1, gh, pier), at3(s + side * pier / 2, g0 + gh / 2, t0 + (k * D) / 6));
  }
  const mat = paint(new THREE.MeshStandardMaterial({ map: lettering(), transparent: true, alphaTest: 0.4, roughness: 0.6 }));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(26, 1.6), mat);
  sign.applyMatrix4(at3(sc - 4, base + band / 2, t1 + pier + 0.03));
  group.add(sign);
}
