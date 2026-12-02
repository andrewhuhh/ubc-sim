import * as THREE from 'three';

export const DEFAULT_LOOK = {
  build: 'broad',
  top: 'hoodie',
  hair: 'short',
  bag: 'none',
  topColor: '#002145',
  pantsColor: '#2f3a4a',
  skin: '#e0b48f',
  hairColor: '#2b1d14',
};

export const SWATCHES = {
  topColor: ['#002145', '#0055b7', '#f2a900', '#c8102e', '#2e7d4f', '#6b4fa0', '#e9e4da', '#1d1d1f'],
  pantsColor: ['#2f3a4a', '#1d1d1f', '#5b4a3a', '#7a8a99', '#3c5a40', '#c9b99a'],
  skin: ['#f3d2b8', '#e0b48f', '#c48d64', '#9c6a45', '#6e4a2f', '#4a3121'],
  hairColor: ['#1b1410', '#2b1d14', '#5a3a22', '#a0703f', '#d9b46c', '#b5452a', '#9aa3ad', '#e8e1d4'],
};

const OUTFITS = {
  '#002145': ['#c9b99a', '#7a8a99', '#1d1d1f', '#5b4a3a'],
  '#0055b7': ['#c9b99a', '#1d1d1f', '#2f3a4a', '#7a8a99'],
  '#f2a900': ['#2f3a4a', '#1d1d1f', '#5b4a3a'],
  '#c8102e': ['#1d1d1f', '#2f3a4a', '#c9b99a'],
  '#2e7d4f': ['#c9b99a', '#1d1d1f', '#5b4a3a', '#2f3a4a'],
  '#6b4fa0': ['#1d1d1f', '#2f3a4a', '#7a8a99'],
  '#e9e4da': ['#2f3a4a', '#3c5a40', '#5b4a3a', '#1d1d1f', '#7a8a99'],
  '#1d1d1f': ['#7a8a99', '#c9b99a', '#2f3a4a', '#3c5a40'],
};
const HAIR_BY_SKIN = [
  [3, 4, 4, 3, 3, 2, 0.4, 0.4],
  [4, 5, 4, 2, 1.5, 1, 0.4, 0.3],
  [5, 5, 3, 1, 0.5, 0.4, 0.3, 0.2],
  [6, 4, 2, 0.6, 0.2, 0.2, 0.3, 0.2],
  [7, 3, 1, 0.3, 0.1, 0.1, 0.3, 0.2],
  [7, 3, 1, 0.3, 0.1, 0.1, 0.3, 0.2],
];

const weighted = (rng, items, weights) => {
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) if ((r -= weights[i]) < 0) return items[i];
  return items[items.length - 1];
};

export function randomLook(rng = Math.random) {
  const skinIndex = Math.floor(rng() * SWATCHES.skin.length);
  const hairColor = weighted(rng, SWATCHES.hairColor, HAIR_BY_SKIN[skinIndex]);
  const tops = Object.keys(OUTFITS).filter((c) => !(hairColor === '#b5452a' && c === '#c8102e'));
  const topColor = tops[Math.floor(rng() * tops.length)];
  const pants = OUTFITS[topColor];
  return {
    build: rng() < 0.5 ? 'broad' : 'slim',
    top: weighted(rng, ['hoodie', 'tee', 'jacket'], [4, 4, 3]),
    hair: weighted(rng, ['short', 'long', 'bun', 'curly', 'none'], [4, 3, 2, 2, 0.6]),
    bag: rng() < 0.55 ? 'backpack' : 'none',
    topColor,
    pantsColor: pants[Math.floor(rng() * pants.length)],
    skin: SWATCHES.skin[skinIndex],
    hairColor,
  };
}

export function nameSprite(text) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = '600 34px system-ui, -apple-system, Segoe UI, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 40;
  cv.width = w;
  cv.height = 56;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.shadowColor = 'rgba(0, 14, 36, 0.6)';
  g.shadowBlur = 10;
  g.lineWidth = 6;
  g.strokeStyle = 'rgba(0, 14, 36, 0.9)';
  g.strokeText(text, w / 2, 29);
  g.shadowBlur = 0;
  g.fillStyle = '#fbf7ee';
  g.fillText(text, w / 2, 29);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set((w / 56) * 0.22, 0.22, 1);
  return s;
}

export const BONE_GROUP = [0, 0, 0, 0, 1, 4, 4, 4, 2, 2, 2, 2, 5, 5, 5, 3, 3, 3, 3];

export function mergeParts(parts) {
  const pos = [], nor = [], col = [], idx = [], wgt = [], part = [];
  const c = new THREE.Color();
  for (const [g0, bone, hex] of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    c.set(hex);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) {
      col.push(c.r, c.g, c.b);
      idx.push(bone, 0, 0, 0);
      wgt.push(1, 0, 0, 0);
      part.push(BONE_GROUP[bone]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wgt, 4));
  out.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return out;
}

export function buildBody(av, L) {
  const D = av.dims;
  const parts = [], pack = [];
  const add = (g, b, hex, list = parts) => list.push([g, av.bones.indexOf(b), hex]);
  const cyl = (rt, rb, h, seg, x, y, z, sz = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).scale(1, 1, sz).translate(x, y, z);
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const ball = (r, ws, hs, x, y, z) => new THREE.SphereGeometry(r, ws, hs).translate(x, y, z);
  const top = L.topColor;
  const dark = '#' + new THREE.Color(top).multiplyScalar(0.72).getHexString();
  const front = D.chest * 0.62;
  const hy = 1.68;

  add(cyl(D.waist, D.waist + 0.006, 0.19, 8, 0, 0.905, 0, 0.74), av.hips, L.pantsColor);
  add(cyl(D.waist + 0.012, D.waist + 0.002, 0.25, 8, 0, 1.1, 0, 0.72), av.spine, top);
  add(cyl(D.chest, D.waist + 0.012, 0.28, 8, 0, 1.35, 0, 0.66), av.chest, top);
  add(cyl(0.05, 0.056, 0.13, 6, 0, 1.52, 0, 1, true), av.neck, L.skin);
  add(new THREE.SphereGeometry(0.142, 10, 7).scale(1, 1.08, 1.02).translate(0, hy, 0.005), av.head, L.skin);
  for (const sx of [-1, 1]) {
    add(box(0.032, 0.048, 0.03, sx * 0.05, hy + 0.012, 0.134), av.head, '#18181c');
    add(box(0.032, 0.062, 0.045, sx * 0.142, hy - 0.005, 0), av.head, L.skin);
  }
  add(box(0.03, 0.042, 0.03, 0, hy - 0.022, 0.145), av.head, L.skin);

  if (L.hair === 'short' || L.hair === 'long' || L.hair === 'bun') {
    add(new THREE.SphereGeometry(0.151, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.08, 1.05).rotateX(-0.55).translate(0, hy, 0), av.head, L.hairColor);
  }
  if (L.hair === 'long') {
    add(box(0.29, 0.38, 0.07, 0, hy - 0.12, -0.11), av.head, L.hairColor);
    for (const sx of [-1, 1]) add(box(0.04, 0.27, 0.16, sx * 0.146, hy - 0.06, -0.025), av.head, L.hairColor);
  }
  if (L.hair === 'bun') add(ball(0.085, 8, 6, 0, hy + 0.16, -0.09), av.head, L.hairColor);
  if (L.hair === 'curly') {
    for (let k = 0; k < 14; k++) {
      const el = k < 8 ? 0.35 : k < 13 ? 0.95 : 1.5;
      const az = k < 8 ? 0.9 + (k / 7) * (Math.PI * 2 - 1.8) : k < 13 ? ((k - 8) / 5) * Math.PI * 2 + 0.3 : 0;
      const r = k < 8 ? 0.072 : 0.078;
      add(new THREE.IcosahedronGeometry(r, 0).translate(Math.sin(az) * Math.cos(el) * 0.137, hy + Math.sin(el) * 0.15, Math.cos(az) * Math.cos(el) * 0.137 - 0.01), av.head, L.hairColor);
    }
  }

  if (L.top === 'hoodie') {
    add(new THREE.TorusGeometry(0.105, 0.045, 5, 9, Math.PI).rotateX(-Math.PI / 2).scale(1.05, 1, 0.95).translate(0, 1.475, -0.035), av.chest, dark);
    add(box(D.waist * 1.25, 0.1, 0.03, 0, 1.06, D.waist * 0.72), av.spine, dark);
    for (const sx of [-1, 1]) add(box(0.014, 0.12, 0.014, sx * 0.035, 1.39, front + 0.004), av.chest, '#f1f0ec');
  } else if (L.top === 'jacket') {
    add(cyl(0.088, 0.072, 0.08, 8, 0, 1.5, 0, 0.95, true), av.chest, dark);
    add(box(0.022, 0.27, 0.02, 0, 1.35, front), av.chest, '#d9d6cf');
    add(box(0.022, 0.25, 0.02, 0, 1.1, D.waist * 0.72 + 0.006), av.spine, '#d9d6cf');
    for (const sx of [-1, 1]) add(box(0.06, 0.05, 0.02, sx * 0.08, 1.04, D.waist * 0.72), av.spine, dark);
  } else {
    add(box(0.12, 0.05, 0.02, 0, 1.38, front), av.chest, '#f2a900');
  }
  if (L.top !== 'tee') add(cyl(D.waist + 0.016, D.waist + 0.016, 0.05, 8, 0, 1.0, 0, 0.74, true), av.spine, dark);

  for (let i = 0; i < 2; i++) {
    const sx = i ? 1 : -1, ax = sx * D.sh, lx = sx * D.hip;
    add(ball(0.066, 7, 5, ax, 1.42, 0), av.arms[i], top);
    if (L.top !== 'tee') {
      add(cyl(0.058, 0.05, 0.28, 7, ax, 1.28, 0), av.uppers[i], top);
      add(ball(0.05, 6, 4, ax, 1.14, 0), av.elbows[i], top);
      add(cyl(0.05, 0.043, 0.25, 7, ax, 1.015, 0), av.elbows[i], top);
      add(cyl(0.047, 0.047, 0.035, 7, ax, 0.905, 0, 1, true), av.elbows[i], dark);
    } else {
      add(cyl(0.064, 0.06, 0.14, 7, ax, 1.35, 0), av.uppers[i], top);
      add(cyl(0.047, 0.044, 0.16, 7, ax, 1.21, 0), av.uppers[i], L.skin);
      add(ball(0.044, 6, 4, ax, 1.14, 0), av.elbows[i], L.skin);
      add(cyl(0.044, 0.038, 0.25, 7, ax, 1.015, 0), av.elbows[i], L.skin);
    }
    add(box(0.042, 0.085, 0.075, ax, 0.845, 0.004), av.hands[i], L.skin);
    add(box(0.024, 0.05, 0.026, ax - sx * 0.012, 0.87, 0.046), av.hands[i], L.skin);
    add(cyl(0.088, 0.07, 0.44, 8, lx, 0.67, 0), av.legs[i], L.pantsColor);
    add(ball(0.068, 6, 4, lx, 0.46, 0), av.shins[i], L.pantsColor);
    add(cyl(0.067, 0.054, 0.38, 8, lx, 0.27, 0), av.shins[i], L.pantsColor);
    add(box(0.115, 0.08, 0.25, lx, 0.05, 0.045), av.feet[i], '#f1f0ec');
    add(box(0.12, 0.028, 0.262, lx, 0.014, 0.045), av.feet[i], '#3a3a42');
  }

  if (L.hat === 'cap') {
    add(new THREE.SphereGeometry(0.158, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.9, 1.06).translate(0, hy + 0.03, -0.005), av.head, '#002145');
    add(box(0.2, 0.016, 0.13, 0, hy + 0.035, 0.19), av.head, '#002145');
    add(box(0.09, 0.07, 0.02, 0, hy + 0.09, 0.14), av.head, '#f2a900');
    add(ball(0.018, 5, 3, 0, hy + 0.175, 0), av.head, '#f2a900');
  } else if (L.hat === 'toque') {
    add(new THREE.SphereGeometry(0.162, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.25, 1.06).translate(0, hy + 0.02, -0.005), av.head, '#0055b7');
    add(cyl(0.166, 0.166, 0.06, 10, 0, hy + 0.04, -0.005, 1.06, true), av.head, '#f2a900');
    add(ball(0.05, 7, 5, 0, hy + 0.23, -0.01), av.head, '#f2a900');
  }
  if (L.scarf === 'ubc') {
    add(new THREE.TorusGeometry(0.085, 0.038, 5, 10).rotateX(Math.PI / 2).translate(0, 1.49, 0.005), av.chest, '#0055b7');
    for (let k = 0; k < 4; k++) add(box(0.075, 0.065, 0.03, 0.07, 1.39 - k * 0.065, front + 0.03), av.chest, k % 2 ? '#f2a900' : '#0055b7');
  }
  if (L.crest === 'ubc' && L.top !== 'tee') {
    add(box(0.085, 0.1, 0.02, -0.095, 1.38, front - 0.006), av.chest, '#f2a900');
    add(box(0.05, 0.055, 0.022, -0.095, 1.385, front - 0.005), av.chest, '#fbf7ee');
  }

  if (L.bag === 'backpack') {
    add(box(0.27, 0.34, 0.13, 0, 1.25, -0.2), av.chest, '#3d4654', pack);
    add(cyl(0.065, 0.065, 0.27, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, 1.42, -0.2), av.chest, '#3d4654', pack);
    add(box(0.2, 0.13, 0.04, 0, 1.15, -0.285), av.chest, '#56627a', pack);
    for (const sx of [-1, 1]) {
      add(box(0.035, 0.3, 0.02, sx * 0.09, 1.33, front), av.chest, '#262b33', pack);
      add(box(0.035, 0.02, 0.3, sx * 0.09, 1.49, -0.05), av.chest, '#262b33', pack);
    }
  }
  return { geo: mergeParts(parts), pack: pack.length ? mergeParts(pack) : null };
}
