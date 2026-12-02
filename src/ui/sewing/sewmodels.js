// Models for the sewing kit: the wrapped parcel a box comes in (its paper flaps unfold and its string snaps),
// the red sewing tin, thread spools, the cards on the roll, cloth swatches and the floating stand-in a piece
// shows as until the garment builder is wired in. Colours come from the box lineup and the catalog.
import * as THREE from 'three';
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

/** A wrapped parcel in a box's paper and string. set(open, snap) runs the unwrap from 0 to 1. */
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
  const string = new THREE.Group(), s = 0.014, top = h / 2 + 0.02;
  add(string, cord, w + 0.02, s, s, 0, top, 0);
  add(string, cord, s, s, d + 0.02, 0, top, 0);
  for (const sx of [-1, 1]) add(string, cord, s, h + 0.03, s, sx * (w / 2 + 0.008), 0, 0);
  for (const sz of [-1, 1]) add(string, cord, s, h + 0.03, s, 0, 0, sz * (d / 2 + 0.008));
  for (const sx of box.tier === 'cloth' ? [] : [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 5, 12), cord);
    loop.position.set(sx * 0.035, top + 0.018, 0);
    loop.rotation.set(Math.PI / 2, sx * 0.5, 0);
    string.add(loop);
  }
  if (box.tier === 'reserve') {
    const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.012, 16), mat('#d4a52a', { roughness: 0.3, metalness: 0.8 }));
    seal.position.set(0, top + 0.012, 0);
    string.add(seal);
  }
  string.children.forEach((o) => { o.userData.home = o.position.clone(); });
  g.add(string);
  g.userData.parcel = true;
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
  return { group: g, set, top: h / 2, materials: [paper, inner, cord] };
}

/** The red sewing tin the kit shows when no parcel is in hand. */
export function makeTin() {
  const g = new THREE.Group(), red = mat('#b8262e', { roughness: 0.45, metalness: 0.3 }), gold = mat('#e0b84a', { roughness: 0.35, metalness: 0.7 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 28), red);
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.025, 28), red);
  lid.position.y = 0.05;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.006, 5, 28), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.04;
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.004, 18), gold);
  badge.position.y = 0.064;
  g.add(body, lid, rim, badge);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/** A thread spool in a rarity band's colour. */
export function makeSpool(band) {
  const g = new THREE.Group(), wood = mat('#c49a62'), thread = mat(BANDS[band].color, { roughness: 0.6, emissive: BANDS[band].color, emissiveIntensity: band >= 4 ? 0.25 : 0.05 });
  for (const y of [-0.06, 0.06]) {
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.016, 18), wood);
    f.position.y = y;
    g.add(f);
  }
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.104, 18), thread));
  g.rotation.z = 0.25;
  return g;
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

/** A canvas texture with ragged edges, for cloth swatches (alpha test against it to fray them by wear). */
export function frayTexture() {
  const cv = canvas(64, 64), g = cv.getContext('2d'), img = g.createImageData(64, 64);
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const e = Math.min(x, y, 63 - x, 63 - y) / 12, v = Math.min(1, e * (0.6 + r() * 0.8)) * 255, o = (y * 64 + x) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = (x + y) % 4 < 2 ? 235 : 205;
    img.data[o + 3] = v;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
