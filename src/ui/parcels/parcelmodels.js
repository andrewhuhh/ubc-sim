// Models for Parcels: the wrapped parcel a box comes in (its paper flaps unfold and its string snaps),
// the taped carton held while browsing, the cards on the roll (with the gold ★ card that hides a Legendary) and the floating stand-in a piece
// shows as until the garment builder is wired in. Colours come from the box lineup and the catalog.
import * as THREE from 'three';
import { readable } from '../../render/paint.js';
import { BANDS, BOX } from '../../player/cosmeticdata.js';

const P = { w: 0.4, h: 0.24, d: 0.3 };
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, ...o });

/** A piece's two colours: its own, its chromatic variant's, or its outfit top's. */
export function pieceColors(p, c) {
  if (p.c) return p.c;
  if (p.chroma && Number.isInteger(c) && p.chroma[c]) return [p.chroma[c][1], p.chroma[c][2]];
  const top = p.parts?.top || Object.values(p.parts || {}).find(Array.isArray);
  return top ? [top[2], top[3]] : ['#cccccc', '#888888'];
}

/** Whether a piece shows as the hue-shifting Prismatic variant. */
export const prismatic = (p, c) => !!(p.chroma && p.chroma[c]?.[0] === 'Prismatic');

/** A wrapped parcel in a box's paper and string. set(open, snap) runs the unwrap from 0 to 1; dispose() frees its geometry and materials but keeps the cached label texture. */
export function makeParcel(boxId) {
  const box = BOX[boxId] || {}, paper = mat(box.paper || '#c8b89a'), inner = mat(new THREE.Color(box.paper || '#c8b89a').multiplyScalar(0.62)), cord = mat(box.string || '#5a3a22', { roughness: 0.7 });
  const g = new THREE.Group(), { w, h, d } = P, t = 0.008;
  const add = (parent, m, sx, sy, sz, x, y, z) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  add(g, paper, w, t, d, 0, -h / 2, 0);
  add(g, paper, w, h, t, 0, 0, d / 2);
  add(g, paper, w, h, t, 0, 0, -d / 2);
  add(g, paper, t, h, d, w / 2, 0, 0);
  add(g, paper, t, h, d, -w / 2, 0, 0);
  add(g, inner, w - 0.02, 0.004, d - 0.02, 0, -h / 2 + 0.01, 0);
  const flaps = [];
  const flap = (fw, fd, x, z, axis, sign, lift) => {
    const hinge = new THREE.Group();
    hinge.position.set(x, h / 2 + lift, z);
    const m = add(hinge, paper, fw, t, fd, axis === 'z' ? sign * fw / 2 : 0, 0, axis === 'x' ? sign * fd / 2 : 0);
    add(hinge, inner, fw - 0.01, 0.002, fd - 0.01, m.position.x, -t / 2 - 0.001, m.position.z);
    hinge.userData = { axis, sign };
    g.add(hinge);
    flaps.push(hinge);
  };
  flap(w / 2 + 0.004, d, -w / 2, 0, 'z', 1, 0);
  flap(w / 2 + 0.004, d, w / 2, 0, 'z', -1, 0.002);
  flap(w, d / 2 + 0.004, 0, -d / 2, 'x', 1, 0.009);
  flap(w, d / 2 + 0.004, 0, d / 2, 'x', -1, 0.011);
  const reserve = box.tier === 'reserve', twine = box.tier === 'cloth' || !box.tier, gold = mat('#d4a52a', { roughness: 0.3, metalness: 0.8 });
  const tie = reserve ? gold : cord, wax = mat('#a8322a', { roughness: 0.5 }), string = new THREE.Group(), s = twine ? 0.014 : 0.01, rw = twine ? s : 0.042, top = h / 2 + 0.012;
  add(string, tie, w + 0.02, s, rw, 0, top, 0);
  add(string, tie, rw, s, d + 0.02, 0, top, 0);
  for (const sx of [-1, 1]) add(string, tie, s, h + 0.03, rw, sx * (w / 2 + 0.008), 0, 0);
  for (const sz of [-1, 1]) add(string, tie, rw, h + 0.03, s, 0, 0, sz * (d / 2 + 0.008));
  for (const sx of twine ? [] : [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 5, 14), tie);
    loop.scale.set(1, 0.55, 1);
    loop.position.set(sx * 0.045, top + 0.03, 0);
    loop.rotation.set(Math.PI / 2 - 0.5, 0, sx * 0.25);
    string.add(loop);
  }
  if (reserve) {
    const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 16), wax);
    seal.position.set(0, top + 0.012, 0);
    string.add(seal);
    for (const y of [-h / 2, h / 2 - 0.006]) {
      for (const sz of [-1, 1]) add(g, gold, w + 0.012, 0.012, 0.012, 0, y, sz * (d / 2 + 0.002));
      for (const sx of [-1, 1]) add(g, gold, 0.012, 0.012, d + 0.012, sx * (w / 2 + 0.002), y, 0);
    }
  }
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), readable(new THREE.MeshStandardMaterial({ map: labelTexture(box), transparent: true, roughness: 0.8 })));
  label.position.set(w / 4 + 0.01, -0.01, d / 2 + t / 2 + 0.003);
  label.userData.shared = true;
  g.add(label);
  string.children.forEach((o) => { o.userData.home = o.position.clone(); });
  g.add(string);
  const materials = [paper, inner, cord, gold, wax, label.material];
  const dispose = () => {
    g.traverse((o) => o.geometry?.dispose());
    for (const m of materials) m.dispose();
  };
  g.userData.parcel = true;
  g.userData.dispose = dispose;
  const set = (open, snap) => {
    for (const [i, f] of flaps.entries()) {
      const k = THREE.MathUtils.smoothstep(open, i * 0.12, 0.55 + i * 0.12);
      const a = 3 * k * f.userData.sign;
      f.rotation.set(f.userData.axis === 'x' ? -a : 0, 0, f.userData.axis === 'z' ? a : 0);
    }
    string.visible = snap < 1;
    for (const o of string.children) {
      const home = o.userData.home;
      o.position.set(home.x * (1 + snap * 2.5), home.y + snap * 0.12 - snap * snap * 0.4, home.z * (1 + snap * 2.5));
      o.scale.setScalar(1 - snap * 0.6);
    }
  };
  set(0, 0);
  return { group: g, set, top: h / 2, materials, dispose };
}

const GLYPHS = {
  tidewater: (g) => {
    for (const y of [-22, 0, 22]) {
      g.beginPath();
      for (let x = -36; x <= 36; x += 2) g.lineTo(x, y + Math.sin(x / 7) * 7);
      g.stroke();
    }
  },
  harvest: (g) => {
    g.beginPath();
    g.moveTo(0, 40);
    g.lineTo(0, -38);
    g.stroke();
    for (let i = 0; i < 4; i++) for (const sx of [-1, 1]) {
      g.beginPath();
      g.ellipse(sx * 10, -26 + i * 15, 7, 13, sx * 0.6, 0, Math.PI * 2);
      g.fill();
    }
  },
  understory: (g) => {
    g.beginPath();
    g.arc(0, 4, 36, Math.PI, 0);
    g.closePath();
    g.fill();
    g.fillRect(-9, 4, 18, 34);
  },
  curio: (g) => {
    g.beginPath();
    g.arc(-20, 0, 15, 0, Math.PI * 2);
    g.moveTo(-5, 0);
    g.lineTo(38, 0);
    g.moveTo(26, 0);
    g.lineTo(26, 14);
    g.moveTo(36, 0);
    g.lineTo(36, 11);
    g.stroke();
  },
  tideline: (g) => {
    g.beginPath();
    g.arc(0, 12, 22, Math.PI, 0);
    g.fill();
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      g.beginPath();
      g.moveTo(Math.cos(a) * 30, 12 + Math.sin(a) * 30);
      g.lineTo(Math.cos(a) * 40, 12 + Math.sin(a) * 40);
      g.stroke();
    }
    g.fillRect(-42, 18, 84, 7);
  },
  kitchen: (g) => {
    g.beginPath();
    g.moveTo(0, -6);
    g.lineTo(0, 40);
    for (const x of [-14, 0, 14]) {
      g.moveTo(x, -38);
      g.lineTo(x, -14);
    }
    g.moveTo(-14, -14);
    g.quadraticCurveTo(0, 0, 14, -14);
    g.stroke();
  },
  thunderbird: (g) => {
    g.beginPath();
    for (const [x, y] of [[8, -42], [-22, 6], [-2, 6], [-10, 42], [22, -8], [2, -8], [8, -42]]) g.lineTo(x, y);
    g.fill();
  },
};

const labels = new Map();

/** The label on a parcel's front: its theme's mark in its string colour, ringed in gold on a Reserve box. Cached. */
export function labelTexture(box) {
  const key = (box.theme || '') + ':' + box.tier;
  if (labels.has(key)) return labels.get(key);
  const cv = canvas(128, 128), g = cv.getContext('2d'), ink = box.string || '#5a3a22';
  g.translate(64, 64);
  g.fillStyle = '#f6f0e2';
  g.strokeStyle = box.tier === 'reserve' ? '#d4a52a' : ink;
  g.lineWidth = box.tier === 'reserve' ? 10 : 5;
  g.beginPath();
  g.arc(0, 0, 58, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = g.strokeStyle = ink;
  g.lineWidth = 7;
  g.lineCap = g.lineJoin = 'round';
  const draw = GLYPHS[box.theme];
  if (draw) draw(g);
  else {
    g.font = '800 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText((box.name || '?')[0], 0, 4);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  labels.set(key, tex);
  return tex;
}

/** The taped cardboard carton held while no parcel is in hand. */
export function makeCarton() {
  const g = new THREE.Group(), card = mat('#b88a55'), tape = mat('#d9c08c', { roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.22), card);
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.164, 0.224), tape);
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.302, 0.002, 0.004), mat('#7a5530'));
  seam.position.y = 0.081;
  g.add(body, strip, seam);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

let rare = null;

/** The gold ★ card that stands in for a Legendary on the roll and before its reveal. Cached. */
export function rareTexture() {
  if (rare) return rare;
  const cv = canvas(96, 128), g = cv.getContext('2d');
  const glow = g.createRadialGradient(48, 56, 4, 48, 56, 66);
  glow.addColorStop(0, '#fff2b0');
  glow.addColorStop(0.45, '#f2b81a');
  glow.addColorStop(1, '#7a4f08');
  g.fillStyle = glow;
  g.fillRect(0, 0, 96, 128);
  g.lineWidth = 6;
  g.strokeStyle = '#ffd75a';
  g.strokeRect(3, 3, 90, 122);
  g.fillStyle = '#fffbe8';
  g.font = '700 58px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('★', 48, 58);
  rare = new THREE.CanvasTexture(cv);
  rare.colorSpace = THREE.SRGBColorSpace;
  return rare;
}

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

function drawPattern(g, x, y, w, h, c1, c2, pattern, hue = null) {
  g.fillStyle = hue != null ? 'hsl(' + hue + ',80%,60%)' : c1;
  g.fillRect(x, y, w, h);
  g.fillStyle = c2;
  const n = 6, sw = w / n;
  if (hue != null) {
    for (let i = 0; i < n; i++) {
      g.fillStyle = 'hsl(' + ((hue + i * 60) % 360) + ',85%,62%)';
      g.fillRect(x + i * sw, y, sw, h);
    }
  } else if (pattern === 'stripe' || pattern === 'pinstripe' || pattern === 'ringer') {
    for (let i = 0; i < n; i += 2) g.fillRect(x, y + (i * h) / n, w, pattern === 'pinstripe' ? 2 : h / n);
  } else if (pattern === 'gingham' || pattern === 'plaid') {
    g.globalAlpha = 0.5;
    for (let i = 0; i < n; i += 2) {
      g.fillRect(x + i * sw, y, sw, h);
      g.fillRect(x, y + (i * h) / n, w, h / n);
    }
    g.globalAlpha = 1;
  } else if (pattern === 'dots') {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      g.beginPath();
      g.arc(x + (i + 0.5 + (j % 2) * 0.5) * (w / 4), y + (j + 0.5) * (h / 4), w / 18, 0, Math.PI * 2);
      g.fill();
    }
  } else if (pattern === 'block') g.fillRect(x, y + h / 2, w, h / 2);
  else if (pattern === 'camo' || pattern === 'tiedye') {
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.ellipse(x + ((i * 37) % w), y + ((i * 53) % h), w / 6, h / 9, i, 0, Math.PI * 2);
      g.fill();
    }
  } else g.fillRect(x, y + h * 0.82, w, h * 0.06);
}

const cards = new Map();

/** A roll card texture for a piece: its colours and pattern with its band's edge. Cached per piece and variant. */
export function cardTexture(p, c) {
  const key = p.id + ':' + (c ?? '');
  if (cards.has(key)) return cards.get(key);
  if (cards.size > 160) {
    for (const t of cards.values()) t.dispose();
    cards.clear();
  }
  const cv = canvas(96, 128), g = cv.getContext('2d'), band = BANDS[p.band], [c1, c2] = pieceColors(p, c);
  g.fillStyle = '#1b1f27';
  g.fillRect(0, 0, 96, 128);
  drawPattern(g, 10, 10, 76, 84, c1, c2, p.pattern || 'solid', prismatic(p, c) ? 200 : null);
  g.fillStyle = band.color;
  g.fillRect(0, 104, 96, 24);
  g.lineWidth = 6;
  g.strokeStyle = band.color;
  g.strokeRect(3, 3, 90, 122);
  if (p.band >= 3) {
    g.fillStyle = '#fff';
    g.font = '700 22px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText('✦', 48, 124);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  cards.set(key, t);
  return t;
}

/** The floating swatch card a piece shows as: its colours and pattern, edged in its band colour. */
export function standInModel(p, { c } = {}) {
  const cv = canvas(128, 128), g = cv.getContext('2d'), [c1, c2] = pieceColors(p, c);
  g.fillStyle = BANDS[p.band].color;
  g.fillRect(0, 0, 128, 128);
  drawPattern(g, 10, 10, 108, 108, c1, c2, p.pattern || (p.band === 5 ? 'block' : 'solid'), prismatic(p, c) ? 280 : null);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(0.36, 0.36, 8, 8), pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 9 + pos.getY(i) * 4) * 0.015);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.25 }));
  m.castShadow = true;
  const o = new THREE.Group();
  o.add(m);
  o.userData.dispose = () => { tex.dispose(); geo.dispose(); m.material.dispose(); };
  return o;
}
