import * as THREE from 'three';
import { resolveFit, dressFit, topSleeve } from './garments.js';
import { mergeIndexed } from './meshmerge.js';
import { FACE } from './facedata.js';
import { SWATCHES } from './swatches.js';

export const DEFAULT_LOOK = {
  build: 'broad',
  top: 'hoodie',
  hair: 'short',
  bag: 'none',
  topColor: '#002145',
  pantsColor: '#2f3a4a',
  skin: '#e0b48f',
  hairColor: '#2b1d14',
  outfit: 'none',
};

export { SWATCHES };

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

/** A random look from the starter pieces every player owns: base garments and colours, no wardrobe outfit. */
export const starterLook = (name, rng) => ({ ...randomLook(rng), outfit: 'none', name });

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

const SUIT_RED = '#c4161c', WEB_BLUE = '#1f3f94', BOLT_GOLD = '#f5c518';
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** A square bar of thickness t from (x0, y0, z0) to (x1, y1, z1). */
function bar(x0, y0, z0, x1, y1, z1, t) {
  _a.set(x0, y0, z0);
  _b.set(x1, y1, z1).sub(_a);
  const g = new THREE.BoxGeometry(t, _b.length(), t * 0.5);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), _b.clone().normalize()));
  return g.translate(x0 + _b.x / 2, y0 + _b.y / 2, z0 + _b.z / 2);
}

function dress(L, F) {
  const O = F.outfit ? 'none' : L.outfit, suit = O === 'web' || O === 'bolt';
  const top = suit ? SUIT_RED : O === 'varsity' ? '#002145' : O === 'rain' ? '#f2c230' : L.topColor;
  return {
    O, suit, top,
    sleeve: O === 'varsity' ? '#efe6d2' : top,
    glove: suit ? SUIT_RED : L.skin,
    kind: suit ? 'suit' : O === 'track' || O === 'varsity' ? 'jacket' : O === 'rain' ? 'hoodie' : L.top,
    dark: '#' + new THREE.Color(top).multiplyScalar(0.72).getHexString(),
  };
}

/** What a look puts on the arms, for first-person hands: hand, skin, sleeve and cuff colours and sleeve length. */
export function armLook(L) {
  const F = resolveFit(L.fit), d = dress(L, F);
  if (F.top) return { hand: d.glove, skin: L.skin, ...topSleeve(F.top) };
  return { hand: d.glove, skin: L.skin, sleeve: d.sleeve, cuff: d.suit ? d.sleeve : d.O === 'varsity' ? '#002145' : d.dark, kind: d.kind === 'tee' ? 'short' : 'long' };
}

export function buildBody(av, L) {
  const D = av.dims;
  const parts = [], pack = [];
  const add = (g, b, hex, list = parts) => list.push([g, av.bones.indexOf(b), hex]);
  const cyl = (rt, rb, h, seg, x, y, z, sz = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).scale(1, 1, sz).translate(x, y, z);
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const ball = (r, ws, hs, x, y, z) => new THREE.SphereGeometry(r, ws, hs).translate(x, y, z);
  const F = resolveFit(L.fit), T = !F.top, P = !F.bottom;
  const { O, suit, top, sleeve, glove, kind, dark } = dress(L, F);
  const pants = O === 'web' ? WEB_BLUE : O === 'bolt' ? SUIT_RED : O === 'track' ? top : L.pantsColor;
  const face = O === 'web' ? SUIT_RED : L.skin;
  const front = D.chest * 0.62;
  const hy = 1.68;
  const hair = suit ? 'none' : L.hair;
  const boot = O === 'web' ? SUIT_RED : O === 'bolt' ? BOLT_GOLD : '#f1f0ec';

  if (P) add(cyl(D.waist, D.waist + 0.006, 0.19, 8, 0, 0.905, 0, 0.74), av.hips, pants);
  if (T) {
    add(cyl(D.waist + 0.012, D.waist + 0.002, 0.25, 8, 0, 1.1, 0, 0.72), av.spine, top);
    add(cyl(D.chest, D.waist + 0.012, 0.28, 8, 0, 1.35, 0, 0.66), av.chest, top);
  }
  add(cyl(0.05, 0.056, 0.13, 6, 0, 1.52, 0, 1, true), av.neck, suit ? top : L.skin);
  add(new THREE.SphereGeometry(0.142, 10, 7).scale(1, 1.08, 1.02).translate(0, hy, 0.005), av.head, face);
  for (const sx of [-1, 1]) {
    if (O === 'web') {
      add(ball(0.04, 8, 6, 0, 0, 0).scale(1, 1.35, 0.4).rotateZ(sx * 0.55).translate(sx * 0.058, hy + 0.02, 0.13), av.head, '#141418');
      add(ball(0.031, 8, 6, 0, 0, 0).scale(1, 1.35, 0.4).rotateZ(sx * 0.55).translate(sx * 0.058, hy + 0.02, 0.136), av.head, '#f4f6fa');
    } else add(box(0.032, 0.048, 0.03, sx * 0.05, hy + 0.012, O === 'bolt' ? 0.15 : 0.134), av.eyes, '#18181c');
    add(box(0.032, 0.062, 0.045, sx * 0.142, hy - 0.005, 0), av.head, face);
  }
  add(box(0.03, 0.042, 0.03, 0, hy - 0.022, 0.145), av.head, face);
  if (!suit) {
    const B = FACE.brow, M = FACE.mouth, ink = L.hair === 'none' ? FACE.ink : '#' + new THREE.Color(L.hairColor).multiplyScalar(0.6).getHexString();
    for (const i of [0, 1]) add(box(B.w, B.h, B.d, (i ? 1 : -1) * B.at[0], B.at[1], B.at[2]), av.brows[i], ink);
    add(new THREE.TorusGeometry(M.r, M.tube, 3, 6, M.arc).rotateZ(-Math.PI / 2 - M.arc / 2).scale(1, 1, M.flat).translate(M.at[0], M.at[1] + M.r, M.at[2]), av.mouth, FACE.ink);
  }

  if (O === 'web') {
    const web = '#2a0a0c';
    for (const a of [0, Math.PI / 4, Math.PI / 2, (Math.PI * 3) / 4]) add(new THREE.TorusGeometry(0.146, 0.0035, 3, 24).rotateY(a).scale(1, 1.08, 1.03).translate(0, hy, 0.005), av.head, web);
    for (const y of [0.06, 0.11]) {
      const r = Math.sqrt(0.146 ** 2 - y * y);
      add(new THREE.TorusGeometry(r, 0.0035, 3, 20).rotateX(Math.PI / 2).translate(0, hy + y * 1.08, 0.005), av.head, web);
    }
    if (T) for (const [y, r, b] of [[1.25, D.chest * 0.85 + D.waist * 0.15, av.chest], [1.4, D.chest * 0.97, av.chest], [1.1, D.waist + 0.008, av.spine]]) add(new THREE.TorusGeometry(r + 0.004, 0.004, 3, 16).rotateX(Math.PI / 2).scale(1, 1, y < 1.2 ? 0.72 : 0.66).translate(0, y, 0), b, web);
    for (let k = 0; k < 10 && T; k++) {
      const a = (k / 10) * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
      if (Math.abs(sa) > 0.9) continue;
      add(bar(sa * (D.waist + 0.016), 1.22, ca * (D.waist + 0.016) * 0.66, sa * (D.chest + 0.004), 1.48, ca * (D.chest + 0.004) * 0.66, 0.007), av.chest, web);
    }
    for (const sx of T ? [-1, 1] : []) {
      add(box(0.008, 0.25, 0.1, sx * (D.chest * 0.9 + 0.01), 1.34, 0), av.chest, WEB_BLUE);
      add(box(0.008, 0.22, 0.09, sx * (D.waist + 0.012), 1.1, 0), av.spine, WEB_BLUE);
    }
  } else if (O === 'bolt') {
    add(new THREE.SphereGeometry(0.152, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.6).scale(1, 1.08, 1.04).rotateX(-0.45).translate(0, hy, 0.002), av.head, SUIT_RED);
    for (const sx of [-1, 1]) {
      add(bar(sx * 0.156, hy - 0.01, 0.02, sx * 0.162, hy + 0.05, -0.05, 0.016), av.head, BOLT_GOLD);
      add(bar(sx * 0.162, hy + 0.05, -0.05, sx * 0.158, hy + 0.04, -0.01, 0.016), av.head, BOLT_GOLD);
      add(bar(sx * 0.158, hy + 0.04, -0.01, sx * 0.168, hy + 0.11, -0.07, 0.016), av.head, BOLT_GOLD);
    }
    const z = front + 0.008;
    if (T) {
      add(bar(0.05, 1.46, z, -0.015, 1.37, z, 0.03), av.chest, BOLT_GOLD);
      add(bar(-0.02, 1.37, z, 0.03, 1.37, z, 0.026), av.chest, BOLT_GOLD);
      add(bar(0.025, 1.37, z, -0.045, 1.27, z, 0.03), av.chest, BOLT_GOLD);
      add(cyl(D.waist + 0.016, D.waist + 0.016, 0.045, 8, 0, 0.99, 0, 0.74, true), av.spine, BOLT_GOLD);
    }
  } else if (O === 'rain' && T) {
    add(cyl(D.waist + 0.03, D.waist + 0.06, 0.3, 8, 0, 0.84, 0, 0.78, true), av.hips, top);
  } else if (O === 'varsity' && T) {
    add(box(0.07, 0.085, 0.02, -0.09, 1.38, front + 0.002), av.chest, '#f2a900');
    add(box(0.04, 0.05, 0.022, -0.09, 1.38, front + 0.003), av.chest, '#002145');
  }

  if (hair === 'buzz') add(new THREE.SphereGeometry(0.147, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(1, 1.08, 1.05).rotateX(-0.45).translate(0, hy, 0), av.head, L.hairColor);
  if (hair === 'ponytail') {
    add(new THREE.SphereGeometry(0.151, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.08, 1.05).rotateX(-0.55).translate(0, hy, 0), av.head, L.hairColor);
    add(ball(0.04, 6, 4, 0, hy + 0.05, -0.15), av.head, L.hairColor);
    add(cyl(0.038, 0.015, 0.24, 6, 0, hy - 0.08, -0.17), av.head, L.hairColor);
  }
  if (hair === 'short' || hair === 'long' || hair === 'bun') {
    add(new THREE.SphereGeometry(0.151, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.08, 1.05).rotateX(-0.55).translate(0, hy, 0), av.head, L.hairColor);
  }
  if (hair === 'long') {
    add(box(0.29, 0.38, 0.07, 0, hy - 0.12, -0.11), av.head, L.hairColor);
    for (const sx of [-1, 1]) add(box(0.04, 0.27, 0.16, sx * 0.146, hy - 0.06, -0.025), av.head, L.hairColor);
  }
  if (hair === 'bun') add(ball(0.085, 8, 6, 0, hy + 0.16, -0.09), av.head, L.hairColor);
  if (hair === 'curly') {
    for (let k = 0; k < 14; k++) {
      const el = k < 8 ? 0.35 : k < 13 ? 0.95 : 1.5;
      const az = k < 8 ? 0.9 + (k / 7) * (Math.PI * 2 - 1.8) : k < 13 ? ((k - 8) / 5) * Math.PI * 2 + 0.3 : 0;
      const r = k < 8 ? 0.072 : 0.078;
      add(new THREE.IcosahedronGeometry(r, 0).translate(Math.sin(az) * Math.cos(el) * 0.137, hy + Math.sin(el) * 0.15, Math.cos(az) * Math.cos(el) * 0.137 - 0.01), av.head, L.hairColor);
    }
  }

  if (T && kind === 'hoodie') {
    add(new THREE.TorusGeometry(0.105, 0.045, 5, 9, Math.PI).rotateX(-Math.PI / 2).scale(1.05, 1, 0.95).translate(0, 1.475, -0.035), av.chest, dark);
    add(box(D.waist * 1.25, 0.1, 0.03, 0, 1.06, D.waist * 0.72), av.spine, dark);
    for (const sx of [-1, 1]) add(box(0.014, 0.12, 0.014, sx * 0.035, 1.39, front + 0.004), av.chest, '#f1f0ec');
  } else if (T && kind === 'jacket') {
    add(cyl(0.088, 0.072, 0.08, 8, 0, 1.5, 0, 0.95, true), av.chest, dark);
    add(box(0.022, 0.27, 0.02, 0, 1.35, front), av.chest, '#d9d6cf');
    add(box(0.022, 0.25, 0.02, 0, 1.1, D.waist * 0.72 + 0.006), av.spine, '#d9d6cf');
    for (const sx of [-1, 1]) add(box(0.06, 0.05, 0.02, sx * 0.08, 1.04, D.waist * 0.72), av.spine, dark);
  } else if (T && kind === 'tee') {
    add(box(0.12, 0.05, 0.02, 0, 1.38, front), av.chest, '#f2a900');
  }
  if (T && (kind === 'hoodie' || kind === 'jacket')) add(cyl(D.waist + 0.016, D.waist + 0.016, 0.05, 8, 0, 1.0, 0, 0.74, true), av.spine, dark);

  for (let i = 0; i < 2; i++) {
    const sx = i ? 1 : -1, ax = sx * D.sh, lx = sx * D.hip;
    if (T) add(ball(0.066, 7, 5, ax, 1.42, 0), av.arms[i], sleeve);
    if (T && kind !== 'tee') {
      add(cyl(0.058, 0.05, 0.28, 7, ax, 1.28, 0), av.uppers[i], sleeve);
      add(ball(0.05, 6, 4, ax, 1.14, 0), av.elbows[i], sleeve);
      add(cyl(0.05, 0.043, 0.25, 7, ax, 1.015, 0), av.elbows[i], sleeve);
      if (!suit) add(cyl(0.047, 0.047, 0.035, 7, ax, 0.905, 0, 1, true), av.elbows[i], O === 'varsity' ? '#002145' : dark);
      if (O === 'track') {
        add(box(0.012, 0.28, 0.02, ax + sx * 0.056, 1.28, 0), av.uppers[i], '#f4f2ec');
        add(box(0.012, 0.25, 0.02, ax + sx * 0.048, 1.015, 0), av.elbows[i], '#f4f2ec');
      }
    } else if (T) {
      add(cyl(0.064, 0.06, 0.14, 7, ax, 1.35, 0), av.uppers[i], top);
      add(cyl(0.047, 0.044, 0.16, 7, ax, 1.21, 0), av.uppers[i], L.skin);
      add(ball(0.044, 6, 4, ax, 1.14, 0), av.elbows[i], L.skin);
      add(cyl(0.044, 0.038, 0.25, 7, ax, 1.015, 0), av.elbows[i], L.skin);
    }
    add(box(0.042, 0.085, 0.075, ax, 0.845, 0.004), av.hands[i], glove);
    add(box(0.024, 0.05, 0.026, ax - sx * 0.012, 0.87, 0.046), av.hands[i], glove);
    if (P) {
      add(cyl(0.088, 0.07, 0.44, 8, lx, 0.67, 0), av.legs[i], pants);
      add(ball(0.068, 6, 4, lx, 0.46, 0), av.shins[i], pants);
      add(cyl(0.067, 0.054, 0.38, 8, lx, 0.27, 0), av.shins[i], suit ? boot : pants);
    }
    if (O === 'track' && P) {
      add(box(0.012, 0.44, 0.022, lx + sx * 0.084, 0.67, 0), av.legs[i], '#f4f2ec');
      add(box(0.012, 0.38, 0.022, lx + sx * 0.064, 0.27, 0), av.shins[i], '#f4f2ec');
    }
    if (F.shoes) continue;
    add(box(0.115, 0.08, 0.25, lx, 0.05, 0.045), av.feet[i], boot);
    add(box(0.12, 0.028, 0.262, lx, 0.014, 0.045), av.feet[i], '#3a3a42');
  }

  const hat = F.head || F.extra.some(([n]) => n === 'toque') ? null : L.hat;
  if (hat === 'cap' && !suit) {
    add(new THREE.SphereGeometry(0.158, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 0.9, 1.06).translate(0, hy + 0.03, -0.005), av.head, '#002145');
    add(box(0.2, 0.016, 0.13, 0, hy + 0.035, 0.19), av.head, '#002145');
    add(box(0.09, 0.07, 0.02, 0, hy + 0.09, 0.14), av.head, '#f2a900');
    add(ball(0.018, 5, 3, 0, hy + 0.175, 0), av.head, '#f2a900');
  } else if (hat === 'toque' && !suit) {
    add(new THREE.SphereGeometry(0.162, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.25, 1.06).translate(0, hy + 0.02, -0.005), av.head, '#0055b7');
    add(cyl(0.166, 0.166, 0.06, 10, 0, hy + 0.04, -0.005, 1.06, true), av.head, '#f2a900');
    add(ball(0.05, 7, 5, 0, hy + 0.23, -0.01), av.head, '#f2a900');
  }
  if (L.scarf === 'ubc' && !F.acc) {
    add(new THREE.TorusGeometry(0.085, 0.038, 5, 10).rotateX(Math.PI / 2).translate(0, 1.49, 0.005), av.chest, '#0055b7');
    for (let k = 0; k < 4; k++) add(box(0.075, 0.065, 0.03, 0.07, 1.39 - k * 0.065, front + 0.03), av.chest, k % 2 ? '#f2a900' : '#0055b7');
  }
  if (T && L.crest === 'ubc' && (kind === 'hoodie' || kind === 'jacket')) {
    add(box(0.085, 0.1, 0.02, -0.095, 1.38, front - 0.006), av.chest, '#f2a900');
    add(box(0.05, 0.055, 0.022, -0.095, 1.385, front - 0.005), av.chest, '#fbf7ee');
  }

  if (L.bag === 'backpack' && !F.bag) {
    add(box(0.27, 0.34, 0.13, 0, 1.25, -0.2), av.chest, '#3d4654', pack);
    add(cyl(0.065, 0.065, 0.27, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, 1.42, -0.2), av.chest, '#3d4654', pack);
    add(box(0.2, 0.13, 0.04, 0, 1.15, -0.285), av.chest, '#56627a', pack);
    for (const sx of [-1, 1]) {
      add(box(0.035, 0.3, 0.02, sx * 0.09, 1.33, front), av.chest, '#262b33', pack);
      add(box(0.035, 0.02, 0.3, sx * 0.09, 1.49, -0.05), av.chest, '#262b33', pack);
    }
  }
  dressFit(av, F, L.skin, parts, pack);
  return { geo: mergeIndexed(parts), pack: pack.length ? mergeIndexed(pack) : null };
}
