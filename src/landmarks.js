import * as THREE from 'three';
import { heightAt, baseOf } from './terrain.js';

export const LANDMARK_POIS = new Set(['flagpole', 'cairn', 'monument', 'Martha Piper Fountain', 'Reconciliation Pole']);

export const CLOCK = [-666.5, -757.4];
const POND = [-1137, -1020];
const MOA_HALL = [-1132, -985];
const CHAN_HALL = { x: -767, z: -1023, r: 21, h: 22 };

let plan = null;

function mean(flat) {
  let x = 0, z = 0;
  for (let i = 0; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; }
  return [(x * 2) / flat.length, (z * 2) / flat.length];
}

function inside(flat, x, z) {
  let s = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const xi = flat[i], zi = flat[i + 1], xj = flat[j], zj = flat[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) s = !s;
  }
  return s;
}

export function obb(flat) {
  const [cx, cz] = mean(flat);
  let sxx = 0, szz = 0, sxz = 0;
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dz = flat[i + 1] - cz;
    sxx += dx * dx; szz += dz * dz; sxz += dx * dz;
  }
  const a = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const ux = Math.cos(a), uz = Math.sin(a);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < flat.length; i += 2) {
    const dx = flat[i] - cx, dz = flat[i + 1] - cz;
    const u = dx * ux + dz * uz, v = -dx * uz + dz * ux;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
  return { x: cx + ux * um - uz * vm, z: cz + uz * um + ux * vm, a, L: u1 - u0, W: v1 - v0 };
}

function facing(o, [tx, tz]) {
  const nx = -Math.sin(o.a), nz = Math.cos(o.a);
  return (tx - o.x) * nx + (tz - o.z) * nz < 0 ? { ...o, a: o.a + Math.PI } : o;
}

export function at(o, s, t) {
  const c = Math.cos(o.a), n = Math.sin(o.a);
  return [o.x + c * s - n * t, o.z + n * s + c * t];
}

function rect(o, s0, s1, t0, t1) {
  return [...at(o, s0, t0), ...at(o, s1, t0), ...at(o, s1, t1), ...at(o, s0, t1)];
}

function circle(x, z, r, n = 24) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(x + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r);
  return out;
}

function frontEdge(o, flat, ss) {
  let best = Infinity;
  for (const s of ss) {
    for (let t = o.W / 2 + 10; t > -o.W / 2; t -= 0.5) {
      if (inside(flat, ...at(o, s, t))) { best = Math.min(best, t); break; }
    }
  }
  return Number.isFinite(best) ? best : o.W / 2;
}

addLandmarks.prepare = (data) => {
  const byName = (n) => data.buildings.find((b) => b.n === n);
  let id = 9990;
  const add = (p, H, extra = {}) => {
    const b = { p, H, id: id++, ...extra };
    data.buildings.push(b);
    return b;
  };
  plan = {};

  const towers = data.buildings.filter((b) => {
    const [x, z] = mean(b.p);
    return Math.hypot(x - CLOCK[0], z - CLOCK[1]) < 6;
  });
  if (towers.length) {
    const y = Math.min(...towers.map(baseOf));
    for (const b of towers) Object.assign(b, { H: 32.5, m: 0, skip: true, y });
    Object.assign(towers[0], { n: 'Ladner Clock Tower', lh: 34 });
    plan.clock = { ...obb(towers[0].p), y };
  } else {
    plan.clock = { x: CLOCK[0], z: CLOCK[1], a: -0.44, L: 4.6, W: 4.6 };
    plan.clock.y = baseOf(add(rect(plan.clock, -2.3, 2.3, -2.3, 2.3), 32.5, { n: 'Ladner Clock Tower', lh: 34, skip: true }));
  }

  const koerner = byName('Walter C. Koerner Library');
  if (koerner) {
    const o = { ...facing(obb(koerner.p), CLOCK), y: baseOf(koerner) };
    Object.assign(koerner, { H: 4.5, st: 'modern', lh: 20 });
    const { L, W } = o;
    [[10, 1.5], [14, 5.5], [18, 9.5]].forEach(([H, inset], k) => {
      add(rect(o, -L / 2 + 3 + k * 0.05, L / 2 - 3 - k * 0.05, -W / 2 + 1 - k * 0.05, W / 2 - inset), H, { st: 'glass', y: o.y });
    });
    for (const s of [-1, 1]) add(circle(...at(o, s * (L / 2 - 3.5), -W / 2 + 6), 4, 16), 19.5, { skip: true, y: o.y });
    plan.koerner = o;
  }

  const ikb = byName('Irving K. Barber Learning Centre');
  if (ikb) {
    const o = facing(obb(ikb.p), CLOCK);
    const y = baseOf(ikb);
    const front = Math.max(...[-15, 0, 15].map((s) => frontEdge(o, ikb.p, [s])));
    add(rect(o, -21, 21, front - 18, front + 1.5), 18.5, { st: 'gothic', y });
    add(rect(o, -5.5, 5.5, front - 8, front + 3), 25, { st: 'gothic', y });
    ikb.lh = 26;
  }

  const iona = byName('Vancouver School of Economics');
  if (iona) {
    iona.H = 16;
    const y = baseOf(iona);
    const o = obb(iona.p);
    const [mx, mz] = mean(iona.p);
    let best = null, bestD = Infinity;
    for (let s = -o.L / 2; s <= o.L / 2; s += 2) {
      for (let t = -o.W / 2; t <= o.W / 2; t += 2) {
        const [x, z] = at(o, s, t);
        const c = { ...o, x, z };
        const ok = [[-7, -7], [7, -7], [7, 7], [-7, 7]].every(([ds, dt]) => inside(iona.p, ...at(c, ds, dt)));
        const d = Math.hypot(c.x - mx, c.z - mz);
        if (ok && d < bestD) { best = c; bestD = d; }
      }
    }
    if (best) {
      add(rect(best, -6, 6, -6, 6), 30, { st: 'gothic', y });
      for (const [ds, dt] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(rect(best, ds * 6 - 1.4, ds * 6 + 1.4, dt * 6 - 1.4, dt * 6 + 1.4), 33.5, { st: 'gothic', y });
      iona.lh = 36;
    }
  }

  const chan = byName('Chan Centre for the Performing Arts');
  if (chan) {
    Object.assign(chan, { H: 9, st: 'modern', lh: CHAN_HALL.h + 2 });
    const y = baseOf(chan);
    add(circle(CHAN_HALL.x, CHAN_HALL.z, CHAN_HALL.r, 32), CHAN_HALL.h, { skip: true, y });
    plan.chan = { ...CHAN_HALL, y };
  }

  const moa = byName('Museum of Anthropology');
  if (moa) {
    Object.assign(moa, { H: 8.5, st: 'modern', lh: 18 });
    const o = { ...facing(obb(moa.p), POND), y: baseOf(moa) };
    const s0 = (MOA_HALL[0] - o.x) * Math.cos(o.a) + (MOA_HALL[1] - o.z) * Math.sin(o.a);
    const front = frontEdge(o, moa.p, [s0 - 8, s0, s0 + 8]);
    plan.moa = { o, s0, t0: front - 8 };
    add(rect(o, s0 - 14, s0 + 14, front - 8, front + 5.2), 14, { skip: true, y: o.y });
  }

  const rose = data.areas.find((a) => a.n === 'Rose Garden');
  if (rose) {
    plan.rose = obb(rose.p);
    plan.rose.y = heightAt(plan.rose.x, plan.rose.z);
  }

  return {
    style: (b) => b.st || null,
    skip: (b) => !!b.skip,
    labelHeight: (b) => b.lh || b.H,
  };
};

class Merge {
  constructor() { this.list = []; }

  add(geo, m) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    if (m) g.applyMatrix4(m);
    this.list.push(g);
    return this;
  }

  geometry() {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal']) {
      const total = this.list.reduce((s, g) => s + g.attributes[name].array.length, 0);
      const arr = new Float32Array(total);
      let o = 0;
      for (const g of this.list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
      out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
    }
    out.computeBoundingSphere();
    return out;
  }
}

const tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpS = new THREE.Vector3(), tmpP = new THREE.Vector3();
function T(x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new THREE.Matrix4().compose(tmpP.set(x, y, z), tmpQ.setFromEuler(tmpE.set(rx, ry, rz)), tmpS.set(sx, sy, sz));
}
function frameM(o) {
  return T(o.x, o.y, o.z, -o.a);
}

function canvasTex(w, h, draw, repeat) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}

const LEAF = [[0, -1], [0.12, -0.75], [0.28, -0.82], [0.22, -0.38], [0.5, -0.6], [0.56, -0.48], [0.82, -0.52], [0.72, -0.28], [0.86, -0.2], [0.52, 0.08], [0.6, 0.22], [0.08, 0.16], [0.06, 0.55], [-0.06, 0.55], [-0.08, 0.16], [-0.6, 0.22], [-0.52, 0.08], [-0.86, -0.2], [-0.72, -0.28], [-0.82, -0.52], [-0.56, -0.48], [-0.5, -0.6], [-0.22, -0.38], [-0.28, -0.82], [-0.12, -0.75]];

const FLAGS = {
  canada: (g, w, h) => {
    g.fillStyle = '#d52b1e';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.fillRect(w / 4, 0, w / 2, h);
    g.fillStyle = '#d52b1e';
    g.beginPath();
    LEAF.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](w / 2 + x * h * 0.36, h / 2 + y * h * 0.36));
    g.fill();
  },
  bc: (g, w, h) => {
    const top = h * 0.6;
    g.fillStyle = '#012169';
    g.fillRect(0, 0, w, top);
    g.lineWidth = top * 0.2;
    g.strokeStyle = '#ffffff';
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, top); g.moveTo(w, 0); g.lineTo(0, top); g.stroke();
    g.lineWidth = top * 0.07;
    g.strokeStyle = '#c8102e';
    g.stroke();
    g.fillStyle = '#ffffff';
    g.fillRect(w / 2 - top * 0.17, 0, top * 0.34, top);
    g.fillRect(0, top / 2 - top * 0.17, w, top * 0.34);
    g.fillStyle = '#c8102e';
    g.fillRect(w / 2 - top * 0.1, 0, top * 0.2, top);
    g.fillRect(0, top / 2 - top * 0.1, w, top * 0.2);
    for (let k = 0; k < 7; k++) {
      g.fillStyle = k % 2 ? '#ffffff' : '#1a4fa0';
      g.beginPath();
      const y0 = top + (k * (h - top)) / 7;
      g.moveTo(0, y0);
      for (let x = 0; x <= w; x += 4) g.lineTo(x, y0 + Math.sin((x / w) * Math.PI * 6) * 2);
      g.lineTo(w, h); g.lineTo(0, h);
      g.fill();
    }
    g.save();
    g.beginPath();
    g.rect(0, 0, w, top + 2);
    g.clip();
    g.fillStyle = '#f4b41a';
    g.beginPath();
    g.arc(w / 2, top, h * 0.22, Math.PI, 0);
    g.fill();
    g.restore();
  },
  ubc: (g, w, h) => {
    g.fillStyle = '#002145';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.font = 'bold ' + Math.round(h * 0.42) + 'px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('UBC', w / 2, h / 2);
    g.fillStyle = '#f2a900';
    g.fillRect(0, h * 0.82, w, h * 0.06);
  },
};

export function addLandmarks({ data, group, paint }) {
  const M = (color, o = {}) => paint(new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o }));
  const mats = {
    darkConcrete: M('#77716b', { roughness: 0.92 }),
    concrete: M('#dcd8cf', { roughness: 0.9 }),
    stone: M('#cdc7bb'),
    granite: M('#bdb7ac', { roughness: 0.7 }),
    metal: M('#b4bcc0', { roughness: 0.4, metalness: 0.55 }),
    darkMetal: M('#4b5257', { roughness: 0.5, metalness: 0.4 }),
    white: M('#f2f0ea', { roughness: 0.5 }),
    black: M('#1e1e1e', { roughness: 0.6 }),
    bronze: M('#8c6a3f', { metalness: 0.7, roughness: 0.35 }),
    wood: M('#6d4d33'),
    hedge: M('#466f37', { roughness: 0.95, flatShading: true }),
    soil: M('#5b4636', { roughness: 1 }),
    paving: M('#d6d0c4', { roughness: 0.95 }),
    glass: paint(new THREE.MeshStandardMaterial({ color: '#7fb4b8', roughness: 0.15, metalness: 0.45, transparent: true, opacity: 0.82 })),
  };
  const skylight = new THREE.MeshStandardMaterial({ color: '#d6ecea', roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
  const clockFace = new THREE.MeshStandardMaterial({ color: '#f1ede2', roughness: 0.6, emissive: new THREE.Color('#fff1c8'), emissiveIntensity: 0 });
  const spray = new THREE.MeshStandardMaterial({ color: '#e4f5ff', transparent: true, opacity: 0.6, roughness: 0.1, depthWrite: false, emissive: new THREE.Color('#9fd3ef'), emissiveIntensity: 0.15 });
  const water = new THREE.MeshStandardMaterial({ color: '#5fb6d8', roughness: 0.08, metalness: 0.1, emissive: new THREE.Color('#1d5f80'), emissiveIntensity: 0.35 });
  const merges = new Map();
  const merge = (mat) => {
    if (!merges.has(mat)) merges.set(mat, new Merge());
    return merges.get(mat);
  };
  const mesh = (geo, mat, m, { cast = true } = {}) => {
    const me = new THREE.Mesh(geo, mat);
    if (m) me.applyMatrix4(m);
    me.castShadow = cast;
    me.receiveShadow = true;
    group.add(me);
    return me;
  };
  const updaters = [];
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  if (plan.clock) {
    const o = plan.clock;
    const F = frameM(o);
    const D = merge(mats.darkConcrete), K = merge(mats.black);
    D.add(box(4.6, 29.6, 4.6), F.clone().multiply(T(0, 14.8, 0)));
    D.add(box(5.1, 2.6, 5.1), F.clone().multiply(T(0, 30.8, 0)));
    D.add(box(5.5, 0.6, 5.5), F.clone().multiply(T(0, 32.4, 0)));
    D.add(box(5.0, 0.5, 5.0), F.clone().multiply(T(0, 0.25, 0)));
    const faces = [];
    for (let k = 0; k < 4; k++) {
      const ry = (k * Math.PI) / 2;
      const out = T(0, 0, 0, ry);
      K.add(box(0.55, 22, 0.12), F.clone().multiply(out).multiply(T(0, 15, 2.31)));
      const face = new THREE.Group();
      face.applyMatrix4(F.clone().multiply(out).multiply(T(0, 30.8, 2.56)));
      const disc = new THREE.Mesh(new THREE.CircleGeometry(1.05, 28), clockFace);
      face.add(disc);
      const hands = [[0.12, 0.62], [0.08, 0.9]].map(([w, len]) => {
        const pivot = new THREE.Group();
        const hand = new THREE.Mesh(box(w, len, 0.04), mats.black);
        hand.position.set(0, len / 2 - 0.08, 0.04);
        pivot.add(hand);
        face.add(pivot);
        return pivot;
      });
      for (let i = 0; i < 12; i++) {
        const tick = new THREE.Mesh(box(0.06, 0.16, 0.03), mats.black);
        const a = (i / 12) * Math.PI * 2;
        tick.position.set(Math.sin(a) * 0.88, Math.cos(a) * 0.88, 0.02);
        tick.rotation.z = -a;
        face.add(tick);
      }
      group.add(face);
      faces.push(hands);
    }
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
    updaters.push((dt, time, hour) => {
      let h = hour;
      if (h == null) {
        const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
        h = Number(parts.hour) + Number(parts.minute) / 60;
      }
      for (const [hh, mm] of faces) {
        hh.rotation.z = -((h % 12) / 12) * Math.PI * 2;
        mm.rotation.z = -(h % 1) * Math.PI * 2;
      }
    });
  }

  if (plan.koerner) {
    const o = plan.koerner, F = frameM(o), { L, W } = o;
    const Me = merge(mats.metal);
    for (const [H, inset] of [[10, 1.5], [14, 5.5], [18, 9.5]]) {
      Me.add(box(L - 5, 0.35, 1.8), F.clone().multiply(T(0, H + 0.18, W / 2 - inset + 0.5)));
      for (let s = -L / 2 + 5; s <= L / 2 - 5; s += 4.5) Me.add(box(0.18, H - 4.6, 0.18), F.clone().multiply(T(s, 4.5 + (H - 4.6) / 2, W / 2 - inset + 0.12)));
    }
    for (const s of [-1, 1]) {
      Me.add(new THREE.CylinderGeometry(4, 4, 19.5, 20), F.clone().multiply(T(s * (L / 2 - 3.5), 9.75, -W / 2 + 6)));
      merge(mats.darkMetal).add(new THREE.CylinderGeometry(4.15, 4.15, 0.5, 20), F.clone().multiply(T(s * (L / 2 - 3.5), 19.5, -W / 2 + 6)));
    }
    const t0 = -W / 2 + 0.9, t1 = W / 2 - 9.5, tc = (t0 + t1) / 2, r = (t1 - t0) / 2 - 0.4, len = L * 0.5;
    mesh(new THREE.CylinderGeometry(r, r, len, 18, 1, true, 0, Math.PI), skylight, F.clone().multiply(T(0, 18, tc, 0, 0, Math.PI / 2)), { cast: false });
    for (let s = -len / 2; s <= len / 2 + 0.01; s += len / 8) {
      Me.add(new THREE.TorusGeometry(r, 0.09, 4, 18, Math.PI), F.clone().multiply(T(s, 18, tc, Math.PI / 2)));
    }
  }

  if (plan.chan) {
    const { x, z, r, h, y } = plan.chan;
    const shingles = canvasTex(256, 256, (g, w, hh) => {
      g.fillStyle = '#b3babe';
      g.fillRect(0, 0, w, hh);
      const n = 8, c = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const v = 168 + Math.floor(Math.random() * 40);
        g.fillStyle = 'rgb(' + v + ',' + (v + 6) + ',' + (v + 10) + ')';
        g.beginPath();
        g.moveTo(i * c + c / 2, j * c + 1);
        g.lineTo(i * c + c - 1, j * c + c / 2);
        g.lineTo(i * c + c / 2, j * c + c - 1);
        g.lineTo(i * c + 1, j * c + c / 2);
        g.fill();
      }
    }, [10, 3]);
    const zinc = paint(new THREE.MeshStandardMaterial({ color: '#ffffff', map: shingles, roughness: 0.45, metalness: 0.15 }));
    mesh(new THREE.CylinderGeometry(r, r, h, 64, 1, true), zinc, T(x, y + h / 2, z));
    mesh(new THREE.CylinderGeometry(r + 0.3, r + 0.3, 1.3, 64, 1, true), mats.glass, T(x, y + h + 0.65, z), { cast: false });
    mesh(new THREE.CircleGeometry(r + 0.3, 64), mats.darkMetal, T(x, y + h + 1.25, z, 0, -Math.PI / 2));
    const fins = merge(mats.darkMetal);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      fins.add(box(0.25, 1.7, 1.2), T(x + Math.cos(a) * (r + 0.6), y + h + 0.6, z + Math.sin(a) * (r + 0.6), -a));
    }
  }

  if (plan.moa) {
    const { o, s0, t0 } = plan.moa, F = frameM(o);
    const C = merge(mats.concrete);
    const N = 6, step = 2.6;
    for (let k = 0; k < N; k++) {
      const t = t0 + k * step, H = 9.5 + k * 1.3;
      for (const s of [-13, 13]) C.add(box(1.1, H, 1.1), F.clone().multiply(T(s0 + s, H / 2, t)));
      C.add(box(28.2, 1.3, 1.1), F.clone().multiply(T(s0, H - 0.65, t)));
      if (k < N - 1) {
        const gh = H - 1.3;
        mesh(box(25.8, gh, step - 1.1), mats.glass, F.clone().multiply(T(s0, gh / 2, t + step / 2)), { cast: false });
      }
    }
    C.add(box(28.2, 1.0, (N - 1) * step + 1.1), F.clone().multiply(T(s0 - 13.6, 0.5, t0 + ((N - 1) * step) / 2)));
  }

  if (plan.rose) {
    const o = plan.rose, F = frameM(o);
    const { L, W } = o;
    mesh(new THREE.PlaneGeometry(L - 2, W - 2), mats.paving, F.clone().multiply(T(0, 0.095, 0, 0, -Math.PI / 2)), { cast: false });
    const curb = merge(mats.stone), hedge = merge(mats.hedge);
    const roses = [];
    const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    const bed = (s, t, ry, w, d) => {
      const m = F.clone().multiply(T(s, 0, t, ry));
      curb.add(box(w, 0.34, d), m.clone().multiply(T(0, 0.17 + 0.09, 0)));
      hedge.add(box(w - 0.4, 0.55, d - 0.4), m.clone().multiply(T(0, 0.34 + 0.27 + 0.09, 0)));
      const n = Math.round((w - 0.8) * (d - 0.8) * 2.6);
      for (let i = 0; i < n; i++) {
        const p = new THREE.Vector3((rnd() - 0.5) * (w - 0.9), 0.98 + rnd() * 0.12, (rnd() - 0.5) * (d - 0.9)).applyMatrix4(m);
        roses.push(p);
      }
    };
    for (let k = 0; k < 8; k++) {
      const phi = (k / 8) * Math.PI * 2 + Math.PI / 8;
      bed(Math.cos(phi) * 11.5, Math.sin(phi) * 11.5, Math.atan2(-Math.cos(phi), -Math.sin(phi)), 7, 3.2);
    }
    for (const [ds, dt] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bed(ds * (L / 2 - 5.5), dt * (W / 2 - 5.5), Math.PI / 4 * ds * dt, 6, 6);
    curb.add(new THREE.CylinderGeometry(2.6, 2.7, 0.5, 24), F.clone().multiply(T(0, 0.34, 0)));
    hedge.add(new THREE.CylinderGeometry(2.2, 2.2, 0.5, 18), F.clone().multiply(T(0, 0.8, 0)));
    const arch = merge(mats.white);
    for (let k = 0; k < 3; k++) arch.add(new THREE.TorusGeometry(3.4, 0.07, 5, 28, Math.PI), F.clone().multiply(T(0, 0.1, 0, (k * Math.PI) / 3, 0, 0, 1, 1.05, 1)));
    arch.add(new THREE.TorusGeometry(2.6, 0.06, 5, 40), F.clone().multiply(T(0, 2.4, 0, 0, Math.PI / 2)));
    const colors = ['#c2253d', '#e0577a', '#f2a0b5', '#f6efe6', '#e8743b', '#a8122c', '#f7c948'].map((c) => new THREE.Color(c));
    const rm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.2, 0), M('#ffffff', { flatShading: true }), roses.length);
    const m4 = new THREE.Matrix4();
    roses.forEach((p, i) => {
      rm.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z));
      rm.setColorAt(i, colors[Math.floor(rnd() * colors.length)]);
    });
    rm.computeBoundingSphere();
    rm.receiveShadow = true;
    group.add(rm);
  }

  const flagFor = (name) => (name === 'Canada' ? 'canada' : name === 'British Columbia' ? 'bc' : 'ubc');
  let flagIndex = 0;
  for (const p of data.pois) {
    const name = p.n || '';
    const gy = heightAt(p.x, p.z);
    if (p.t === 'fountain' && name === 'Martha Piper Fountain') {
      const r = 8.6;
      mesh(new THREE.LatheGeometry([new THREE.Vector2(r - 0.5, 0.2), new THREE.Vector2(r - 0.5, 0.52), new THREE.Vector2(r - 0.45, 0.58), new THREE.Vector2(r + 0.02, 0.58), new THREE.Vector2(r + 0.08, 0)], 64), mats.granite, T(p.x, gy, p.z));
      mesh(new THREE.CircleGeometry(r - 0.5, 64), water, T(p.x, gy + 0.4, p.z, 0, -Math.PI / 2), { cast: false });
      const jets = [];
      for (const [dx, dz] of [[-1.6, 0], [-0.55, 0.4], [0.55, -0.4], [1.6, 0]]) jets.push([p.x + dx, p.z + dz, 4.2 + Math.random() * 0.9]);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        jets.push([p.x + Math.cos(a) * 3.6, p.z + Math.sin(a) * 3.6, 1.2]);
      }
      const jm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.26, 0.06, 1, 10, 1, true).translate(0, 0.5, 0), spray, jets.length);
      jm.frustumCulled = false;
      group.add(jm);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
      updaters.push((dt, time) => {
        jets.forEach(([x, z, h], i) => {
          const k = h * (1 + 0.07 * Math.sin(time * 2.3 + i * 1.7));
          jm.setMatrixAt(i, m4.compose(pos.set(x, gy + 0.4, z), q, sc.set(1 + h * 0.08, k, 1 + h * 0.08)));
        });
        jm.instanceMatrix.needsUpdate = true;
      });
    } else if (p.t === 'flagpole') {
      const H = name === 'Canada' ? 26 : name === 'British Columbia' ? 14 : 12;
      const fh = H * 0.11, fw = fh * 2;
      mesh(new THREE.CylinderGeometry(0.06, 0.13, H, 8), mats.white, T(p.x, gy + H / 2, p.z));
      mesh(new THREE.SphereGeometry(0.16, 10, 8), mats.white, T(p.x, gy + H + 0.1, p.z));
      mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.4, 12), mats.stone, T(p.x, gy + 0.2, p.z));
      const geo = new THREE.PlaneGeometry(fw, fh, 14, 3).translate(fw / 2, 0, 0);
      const base = geo.attributes.position.array.slice();
      const kind = flagFor(name);
      const tex = canvasTex(256, 128, FLAGS[kind]);
      mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }), T(p.x, gy + H - fh / 2 - 0.2, p.z, 0.6));
      const phase = flagIndex++ * 1.3;
      updaters.push((dt, time) => {
        const arr = geo.attributes.position.array;
        for (let i = 0; i < arr.length; i += 3) {
          const x = base[i];
          arr[i + 2] = Math.sin(x * 1.4 - time * 4.2 + phase) * 0.22 * (x / fw) * fh;
        }
        geo.attributes.position.needsUpdate = true;
      });
    } else if (p.t === 'cairn') {
      if (/engineer/i.test(name)) mesh(new THREE.CylinderGeometry(0.45, 1.0, 2.5, 4), M('#b8312f', { flatShading: true }), T(p.x, gy + 1.25, p.z, Math.PI / 4));
      else {
        mesh(new THREE.CylinderGeometry(0.45, 1.5, 3.4, 7), M('#9b968c', { flatShading: true, roughness: 1 }), T(p.x, gy + 1.7, p.z));
        merge(mats.bronze).add(box(0.7, 0.5, 0.06), T(p.x, gy + 1.4, p.z + 1.0, 0, -0.3));
      }
    } else if (p.t === 'monument') {
      if (/bell/i.test(name)) {
        const wood = merge(mats.wood);
        for (const [dx, dz] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]]) wood.add(box(0.3, 3.4, 0.3), T(p.x + dx, gy + 1.7, p.z + dz));
        wood.add(new THREE.ConeGeometry(2.4, 1.2, 4), T(p.x, gy + 4.0, p.z, Math.PI / 4));
        merge(mats.bronze).add(new THREE.LatheGeometry([new THREE.Vector2(0.01, 0.9), new THREE.Vector2(0.35, 0.85), new THREE.Vector2(0.45, 0.4), new THREE.Vector2(0.7, 0)], 16), T(p.x, gy + 2.2, p.z));
      } else {
        merge(mats.stone).add(box(1.4, 1.1, 1.4), T(p.x, gy + 0.55, p.z));
        merge(mats.bronze).add(box(0.9, 0.6, 0.2), T(p.x, gy + 1.4, p.z));
      }
    } else if (p.t === 'totem_pole' && name === 'Reconciliation Pole') {
      const cols = ['#9b6b45', '#1f2326', '#8a3a26', '#2e7a72'].map((c) => merge(M(c, { flatShading: true })));
      for (let i = 0; i < 11; i++) cols[i % 4].add(new THREE.CylinderGeometry(0.5, 0.56, 1.5, 10), T(p.x, gy + 0.75 + i * 1.5, p.z));
      cols[1].add(box(4.2, 0.3, 0.6), T(p.x, gy + 15.6, p.z, 0.4));
      cols[2].add(new THREE.ConeGeometry(0.6, 1.2, 8), T(p.x, gy + 17, p.z));
    }
  }

  for (const [mat, m] of merges) mesh(m.geometry(), mat);

  return {
    update(dt, time, hour) { for (const u of updaters) u(dt, time, hour); },
    setGlow(v) { clockFace.emissiveIntensity = v * 1.4; },
  };
}
