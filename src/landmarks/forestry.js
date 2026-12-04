import * as THREE from 'three';
import { baseOf } from '../world/terrain.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { mean, T } from './shapes.js';

const KEY = 'landmark:forestry';
const MAIN_MALL = [-304, 58];
const CIRS = { at: [-623, -175], wings: 467, hall: 5372, bridge: 5371 };
const PORTAL = { h: 15.5, col: 1.8, beam: 2.4, out: 3.2, span: 15 };

function edges(p) {
  const [cx, cz] = mean(p), n = p.length / 2, out = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az, len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const ux = dx / len, uz = dz / len, mx = ax + dx / 2, mz = az + dz / 2;
    let nx = -uz, nz = ux;
    if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; }
    out.push({ len, ux, uz, nx, nz, mx, mz, ry: Math.atan2(-uz, ux) });
  }
  return out;
}

const place = (e, y) => (s, yy, off) => T(e.mx + e.ux * s + e.nx * off, y + yy, e.mz + e.uz * s + e.nz * off, e.ry);

export function prepareForestry(data) {
  const byName = (n) => data.buildings.find((b) => b.n === n);
  const fsc = byName('Forest Sciences Centre'), esb = byName('Earth Sciences Building');
  if (fsc) Object.assign(fsc, { st: 'modern', c: '#dccaa8', l: 4 });
  if (esb) Object.assign(esb, { st: 'glass' });
  const near = (b) => { const [x, z] = mean(b.p); return Math.hypot(x - CIRS.at[0], z - CIRS.at[1]) < 20; };
  const cirs = data.buildings.find((b) => b.id === CIRS.wings && near(b));
  if (cirs) Object.assign(cirs, { n: 'Centre for Interactive Research on Sustainability', st: 'glass', lh: cirs.H + 3 });
  const hall = data.buildings.find((b) => b.id === CIRS.hall && near(b));
  if (hall) hall.rc = '#6f8f4f';
  const bridge = data.buildings.find((b) => b.id === CIRS.bridge && near(b));
  if (bridge) bridge.st = 'glass';
  return {
    cirs: cirs && { p: cirs.p, H: cirs.H, y: baseOf(cirs) },
    fsc: fsc && { p: fsc.p, H: fsc.H, y: baseOf(fsc) },
    esb: esb && { p: esb.p, H: esb.H, y: baseOf(esb) },
  };
}

function sign(text) {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#7a2a35';
  g.font = 'italic bold 78px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 512, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function addForestry(plan, { group, merge, M, mats, paint }) {
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  if (plan.fsc) {
    const { p, H, y } = plan.fsc, list = edges(p);
    const Pk = merge(M('#b99a86', { roughness: 0.9 })), Bf = merge(M('#cdb999', { roughness: 0.9 }));
    for (const e of list) {
      if (e.len < 4) continue;
      const put = place(e, y), cnt = Math.max(1, Math.round(e.len / 7.5));
      for (let k = 0; k <= cnt; k++) {
        const s = -e.len / 2 + (k * e.len) / cnt;
        Pk.add(box(1.3, 4.2, 0.7), put(s, 2.1, 0.3));
        colliders.obb(e.mx + e.ux * s + e.nx * 0.3, e.mz + e.uz * s + e.nz * 0.3, e.ux, e.uz, 0.65, 0.35, y, y + 4.2, POST, KEY);
      }
      Bf.add(box(e.len + 0.6, 0.6, 0.5), put(0, 4.5, 0.2));
    }
    const door = list.filter((e) => e.len > 6).sort((a, b) => Math.hypot(a.mx - MAIN_MALL[0], a.mz - MAIN_MALL[1]) - Math.hypot(b.mx - MAIN_MALL[0], b.mz - MAIN_MALL[1]))[0];
    if (door) {
      const put = place(door, y), { h, col, beam, out, span } = PORTAL;
      for (const s of [-span / 2, span / 2]) {
        Bf.add(box(col, h - beam, col), put(s, (h - beam) / 2, out));
        Pk.add(box(col + 0.3, 4.2, col + 0.3), put(s, 2.1, out));
        colliders.obb(door.mx + door.ux * s + door.nx * out, door.mz + door.uz * s + door.nz * out, door.ux, door.uz, col / 2, col / 2, y, y + h, ARCH, KEY);
      }
      Bf.add(box(span + col, beam, col), put(0, h - beam / 2, out));
      for (const s of [-span / 2, span / 2]) Bf.add(box(col * 0.8, beam * 0.7, out), put(s, h - beam * 0.35, out / 2));
      const [x, z] = [door.mx + door.nx * (out + col / 2 + 0.02), door.mz + door.nz * (out + col / 2 + 0.02)];
      colliders.obb(door.mx + door.nx * out, door.mz + door.nz * out, door.ux, door.uz, span / 2 + col / 2, col / 2, y + h - beam, y + h, ARCH, KEY);
      const mat = paint(new THREE.MeshStandardMaterial({ map: sign('Forest Sciences Centre'), transparent: true, alphaTest: 0.4, roughness: 0.7 }));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(span * 0.9, span * 0.9 / 8), mat);
      m.applyMatrix4(T(x, y + h - beam / 2, z, door.ry));
      group.add(m);
    }
    const [cx, cz] = mean(p), longest = list.reduce((a, b) => (b.len > a.len ? b : a));
    const ry = longest.ry, ux = longest.ux, uz = longest.uz, L = 44, Wd = 11, rise = 3.2;
    const ridge = new THREE.Shape([new THREE.Vector2(-Wd / 2, 0), new THREE.Vector2(Wd / 2, 0), new THREE.Vector2(0, rise)]);
    const roof = new THREE.ExtrudeGeometry(ridge, { depth: L, bevelEnabled: false });
    roof.translate(0, 0, -L / 2);
    merge(mats.glass).add(roof, T(cx, y + H, cz, ry + Math.PI / 2));
    const Gl = merge(mats.glulam);
    for (let k = 0; k <= 11; k++) {
      const s = -L / 2 + (k * L) / 11;
      for (const side of [-1, 1]) {
        const X = new THREE.Vector3(ux, 0, uz), Z = new THREE.Vector3(-uz * side * Wd / 2, -rise, ux * side * Wd / 2).normalize(), Y = new THREE.Vector3().crossVectors(Z, X);
        Gl.add(box(0.35, 0.45, Math.hypot(Wd / 2, rise) + 0.3), new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(cx + ux * s - uz * side * Wd / 4, y + H + rise / 2 + 0.15, cz + uz * s + ux * side * Wd / 4));
      }
    }
    Gl.add(box(L + 0.6, 0.4, 0.4), T(cx, y + H + rise + 0.1, cz, ry));
  }
  if (plan.cirs) {
    const { p, H, y } = plan.cirs, Gl = merge(mats.glulam), Lf = merge(mats.hedge);
    for (const e of edges(p)) {
      if (e.len < 8) continue;
      const put = place(e, y), cnt = Math.round(e.len / 1.2);
      if (e.nx < -0.6) {
        for (let f = 1; f < 4; f++) {
          Lf.add(box(e.len - 1, 2.4, 0.5), put(0, f * 3.6 + 1.0, 0.9));
          Gl.add(box(e.len - 0.6, 0.18, 1.2), put(0, f * 3.6 - 0.25, 0.6));
        }
        colliders.obb(e.mx + e.nx * 0.9, e.mz + e.nz * 0.9, e.ux, e.uz, e.len / 2, 0.3, y + 3.3, y + H - 0.6, POST, KEY);
        continue;
      }
      for (let k = 1; k < cnt; k++) Gl.add(box(0.14, H - 3.6, 0.55), put(-e.len / 2 + (k * e.len) / cnt, 3.6 + (H - 3.6) / 2, 0.3));
      Gl.add(box(e.len + 0.8, 0.35, 1.6), put(0, H + 0.05, 0.6));
      colliders.obb(e.mx + e.nx * 0.3, e.mz + e.nz * 0.3, e.ux, e.uz, e.len / 2, 0.3, y + 3.6, y + H, POST, KEY);
    }
  }
  if (plan.esb) {
    const { p, H, y } = plan.esb;
    const Gl = merge(mats.glulam);
    for (const e of edges(p)) {
      if (e.len < 12) continue;
      const put = place(e, y), cnt = Math.round(e.len / 1.6);
      for (let k = 1; k < cnt; k++) Gl.add(box(0.28, H - 0.6, 0.7), put(-e.len / 2 + (k * e.len) / cnt, (H - 0.6) / 2, 0.36));
      Gl.add(box(e.len + 1.2, 0.5, 1.4), put(0, H + 0.1, 0.6));
      colliders.obb(e.mx + e.nx * 0.36, e.mz + e.nz * 0.36, e.ux, e.uz, e.len / 2, 0.36, y, y + H, POST, KEY);
    }
  }
}
