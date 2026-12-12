import * as THREE from 'three';
import { QUALITY } from '../core/quality.js';
import { reserve } from '../world/clear.js';
import { Acc, TRIM_ATTRS, UP, geometryFrom } from '../buildings/buildkit.js';
import { ARCH, colliders } from '../world/colliders.js';
import { artCanvas, uploadOnce } from '../render/canvasart.js';

// Street glazing and the courtyard door follow the retail plan, pp. 9–10:
// https://sitings.ca/wp-content/uploads/2024/09/sbme-ubc-brochure.pdf
// Only the public half is accessible. The counter, finishes and seating are illustrative.
const width = 4.85, depth = 7.95, glazed = 5.15, jamb = 3.04, end = 4.71, lintel = 2.44;
const groupId = 'landmark:shrum', high = 3.68;

export function shopPlan(b, front, walls, grade) {
  const i = walls.indexOf(front), side = walls[(i + walls.length - 1) % walls.length];
  const [x, , z] = side.P(side.len - (jamb + end) / 2, 0, 0);
  const floor = grade({ x, z, nx: side.nx, nz: side.nz }) + 0.22;
  const cos = side.ux * front.nx + side.uz * front.nz;
  if (cos < 0.9) throw new Error('SHRM courtyard angle changed');
  const rear = side.P(side.len - depth / cos, 0, 0);
  const left = front.along({ x: rear[0], z: rear[2] });
  // Cut back the collision prism just at grade. The two glazed walls, floor
  // and lintel below are solid separately, leaving one opening into the shop.
  const p = b.p.slice(), corner = front.P(0, 0, 0);
  const index = p.findIndex((v, j) => j % 2 === 0 && Math.hypot(v - corner[0], p[j + 1] - corner[2]) < 0.01);
  if (index < 0) throw new Error('SHRM storefront corner changed');
  const pt = (x, d) => { const [a, , b] = front.P(x, 0, -d); return [a, b]; };
  p.splice(index, 2, ...pt(left, depth), ...pt(width, depth), ...pt(width, 0));
  b.recess = { y: floor + high, p };
  return { side, floor, width, glazed, left, cos };
}

// One small atlas for the fascia, menu and wall tiles. The white patch tints
// the rest of the room so all opaque pieces can share a single draw.
function shopArt() {
  const { cv, g } = artCanvas(1024, 512);
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 1024, 512);
  g.fillStyle = '#153e39';
  g.fillRect(0, 0, 1024, 124);
  g.fillStyle = '#ffcd76';
  for (const y of [7, 114]) g.fillRect(10, y, 1004, 3);
  g.font = 'bold 84px Georgia, serif';
  g.textAlign = 'center';
  g.fillStyle = '#fff1d2';
  g.fillText('S A N D W I C H E S', 512, 91, 930);
  g.fillStyle = '#153e39';
  g.fillRect(0, 128, 768, 384);
  g.fillStyle = '#ffcd76';
  g.font = 'bold 34px Georgia, serif';
  g.fillText('Sandwiches', 208, 191);
  g.fillText('Sides & drinks', 571, 191);
  g.fillRect(35, 210, 697, 2);
  g.fillRect(394, 230, 2, 248);
  g.textAlign = 'left';
  g.font = 'bold 24px Arial, sans-serif';
  g.fillStyle = '#fff3dc';
  const items = ['Roast beef', 'Turkey club', 'Grilled cheese', 'Chicken pesto', 'Garden veggie', 'Tomato soup', 'Chips', 'Lemonade', 'Iced tea', 'Coffee'];
  items.forEach((name, i) => g.fillText(name, i < 5 ? 51 : 445, 262 + i % 5 * 49));
  g.fillStyle = '#c6bdb0';
  g.fillRect(780, 138, 242, 284);
  for (let i = 0; i < 14; i++) {
    for (let j = 0; j < 6; j++) {
      g.fillStyle = (i * 3 + j) % 4 ? '#f5eee0' : '#eae5dd';
      g.fillRect(780 + j * 48 - i % 2 * 24, 138 + i * 20, 46, 18);
    }
  }
  // Small sandwich print over the banquette.
  g.fillStyle = '#df643a';
  g.fillRect(783, 428, 120, 82);
  g.fillStyle = '#ffdd8a';
  g.beginPath();
  g.ellipse(843, 465, 44, 21, 0, Math.PI, Math.PI * 2);
  g.fill();
  g.fillRect(799, 480, 88, 10);
  for (const [y, ink] of [[466, '#fff1ca'], [473, '#24412d']]) {
    g.fillStyle = ink;
    g.fillRect(795, y, 96, 6);
  }
  const map = uploadOnce(new THREE.CanvasTexture(cv));
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

const green = 0x215448, dark = 0x203233, brass = 0xc68c43, oak = 0xc58b56, honey = 0xe6ad73;
const milk = 0xfff0da, frame = 0x94a2a5, sun = 0xf9bc29, black = 0x182423;
const sign = [3, 3, 1021, 121], menu = [5, 133, 749, 507], tile = [784, 140, 1017, 414];

export function addSandwichShop(group, { front, shop }, glass, canopy) {
  const { side, floor, left, cos } = shop, fine = QUALITY.level >= 2;
  for (const s of [1, 3.8, 6, 8]) {
    const [x, , z] = side.P(side.len - s, 0, 0.95);
    reserve(x, z, 1.75);
  }
  const batch = new Acc({ ...TRIM_ATTRS, uv: 2 });
  batch.ex = [0.95, 0.08];
  const tint = (c, k = 1) => new THREE.Color(c).multiplyScalar(k);
  // x along each frontage from the corner, d inward, y above the shop floor.
  const F = (x, y, d) => front.P(x, floor + y, -d);
  const S = (x, y, d) => side.P(side.len - x, floor + y, -d);
  function quad(a, b, c, d, color, k = 1, uv) {
    const shade = tint(color, k);
    if (!uv) return batch.quad(a, b, c, d, UP, shade);
    const [l, t, r, bottom] = uv, at = (x, y) => [x / 1024, 1 - y / 512];
    batch.quad(a, b, c, d, UP, shade, at(l, bottom), at(r, bottom), at(r, t), at(l, t));
  }
  function solid(P, a, b, lo, hi, near, far) {
    const [x, y, z] = P((a + b) / 2, lo, (near + far) / 2), w = P === F ? front : side;
    colliders.obb(x, z, w.ux, w.uz, (b - a) / 2, (far - near) / 2, y, y + hi - lo, ARCH, groupId);
  }
  function panel(P, a, b, lo, hi, d, c, k, uv) {
    quad(P(a, lo, d), P(b, lo, d), P(b, hi, d), P(a, hi, d), c, k, uv);
  }
  function box(P, c, a, b, lo, hi, near, far, hard = false) {
    panel(P, a, b, lo, hi, near, c, 0.87);
    panel(P, a, b, lo, hi, far, c, 0.7);
    for (const x of [a, b]) quad(P(x, lo, near), P(x, lo, far), P(x, hi, far), P(x, hi, near), c, 0.56);
    for (const y of [lo, hi]) quad(P(a, y, near), P(b, y, near), P(b, y, far), P(a, y, far), c, y === hi ? 1.13 : 0.44);
    if (hard) solid(P, a, b, lo, hi, near, far);
  }
  function pane(P, a, b, lo, hi) {
    glass.quad(P(a, lo, 0), P(b, lo, 0), P(b, hi, 0), P(a, hi, 0), (P === F ? front : side).normal, tint(0x315161));
    solid(P, a, b, lo - 0.05, hi, -0.035, 0.035);
  }
  // Flooring and soffit, including the triangular strip along the angled return.
  for (const y of [0, high]) {
    quad(F(0, y, 0), F(width, y, 0), F(width, y, depth), F(left, y, depth), y ? 0x968374 : 0xbaab99);
    const h = y ? 0.12 : 0;
    solid(F, 0, width, y + h - 0.12, y + h, 0, depth);
    solid(S, 0, depth / cos, y + h - 0.12, y + h, 0, 1.9);
  }
  for (let i = 0; i < 10; i++) {
    const d = i * 0.8;
    quad(F(left * d / depth, 0.003, d), F(width, 0.003, d), F(width, 0.003, d + 0.012), F(left * d / depth, 0.003, d + 0.012), 0x978977);
  }
  for (const [P, len, divisions] of [[F, width, [0, 1.26, 2.57, 3.54, width]], [S, glazed, [0, 1.52, jamb, end, glazed]]]) {
    for (const x of divisions) box(P, frame, x - 0.04, x + 0.04, -0.12, high, -0.05, 0.055);
    for (const y of [lintel, high - 0.08]) box(P, frame, 0, len, y, y + 0.068, -0.06, 0.06);
    panel(P, 0, len, high, canopy - floor, 0, 0x33404a);
    for (const [a, b] of P === F ? [[0, len]] : [[0, jamb], [end, len]]) {
      box(P, dark, a, b, -1, 0.08, -0.025, 0.08);
    }
    pane(P, 0, len, lintel, high);
  }
  pane(F, 0, width, 0, lintel);
  pane(S, 0, jamb, 0, lintel);
  pane(S, end, glazed, 0, lintel);
  solid(F, 2.58, 3.52, -0.1, high, -0.27, 1.5);
  // Keep the courtyard doorway clear, with the pull beside the opening.
  box(S, 0xbbbab1, jamb - 0.08, end + 0.08, -0.5, 0, -0.49, 0.04, true);
  box(S, dark, jamb, end, 0.005, 0.017, -0.035, 0.87);
  for (const x of [jamb, end]) box(S, milk, x - 0.065, x + 0.065, 0, lintel, -0.09, 0.12);
  box(S, brass, jamb - 0.16, jamb - 0.12, 0.82, 1.46, -0.16, -0.07);
  box(S, green, 0.08, glazed, 2.56, 3.23, -0.145, 0.03);
  panel(S, glazed - 0.04, 0.12, 2.59, 3.2, -0.15, 0xffffff, 1.24, sign);
  box(F, frame, 0, width, 3.15, 3.195, -0.045, 0.065);
  box(S, 0xe0e4de, -0.2, 5.4, 3.36, 3.53, -1.72, 0.08, true);
  for (let j = 0; j < 19; j++) box(S, milk, j * 0.3 - 0.19, j * 0.3 - 0.135, 3.29, 3.36, -1.71, -0.06);

  // Tiled walls, oak panelling and a long counter facing the window.
  for (let j = 0; j < 2; j++) {
    const x = left + (width - left) * j / 2;
    panel(F, x, x + (width - left) / 2, 0, high, depth, milk, 0.93, tile);
    const d = j * depth / 2;
    quad(F(width, 0, d), F(width, 0, d + depth / 2), F(width, high, d + depth / 2), F(width, high, d), milk, 0.75, tile);
  }
  panel(S, glazed, depth / cos, 0, high, 0.16, milk, 0.83, tile);
  solid(S, glazed, depth / cos, 0, high, 0, 0.16);
  panel(F, left, width, 0, 1.22, depth - 0.02, green);
  box(F, dark, -0.43, 4.16, 0.02, 1.04, 5.62, 6.53, true);
  const slats = fine ? 39 : 21;
  for (let j = 0; j < slats; j++) {
    const x = -0.43 + j * 4.59 / slats;
    panel(F, x, x + 4.59 / slats - 0.012, 0.09, 1.02, 5.61, [oak, honey, 0xb57546][j % 3]);
  }
  box(F, milk, -0.51, 4.22, 1.01, 1.1, 5.53, 6.57);
  box(F, green, -0.64, 3.48, 1.56, 3.17, 7.75, 7.93);
  panel(F, -0.59, 3.43, 1.61, 3.12, 7.742, 0xffffff, 1.32, menu);
  box(F, dark, 0.22, 0.34, 1.1, 1.31, 5.96, 6.09);
  box(F, dark, 0.035, 0.535, 1.23, 1.55, 5.91, 5.99);
  panel(F, 0.06, 0.51, 1.26, 1.52, 5.90, 0x789b91);
  // Display case with rolls, layered fillings and bottled drinks.
  for (const x of [1.12, 2.83]) box(F, dark, x, x + 0.046, 1.1, 1.7, 5.74, 6.28);
  for (const y of [1.1, 1.39, 1.67]) box(F, frame, 1.1, 2.9, y, y + 0.038, 5.71, 6.31);
  for (let i = 0; i < 4; i++) {
    const x = 1.23 + i * 0.395;
    for (const y of [1.14, 1.43]) {
      box(F, honey, x, x + 0.32, y, y + 0.12, 5.78, 6.13);
      panel(F, x - 0.01, x + 0.33, y + 0.04, y + 0.074, 5.774, i % 2 ? 0x58824a : 0xc04f38);
    }
  }
  box(F, dark, 3.63, 4.69, 0, 2.19, 7.14, 7.9, true);
  panel(F, 3.7, 4.62, 0.24, 2.07, 7.13, 0x526563);
  for (let i = 0; i < 4; i++) {
    const y = 0.33 + i * 0.42;
    box(F, milk, 3.7, 4.62, y, y + 0.031, 7.0, 7.14);
    for (let j = 0; j < 6; j++) {
      const x = 3.74 + j * 0.145;
      box(F, [0xe69735, 0xa0b85e, 0xb74135, 0x8bc5cc][i], x, x + 0.104, y + 0.035, y + 0.27, 7.02, 7.12);
      if (fine) panel(F, x, x + 0.104, y + 0.115, y + 0.175, 7.01, milk);
    }
  }
  quad(F(4.82, 1.61, 1.39), F(4.82, 1.61, 3.6), F(4.82, 3.06, 3.6), F(4.82, 3.06, 1.39), green);
  quad(F(4.8, 1.69, 1.47), F(4.8, 1.69, 3.52), F(4.8, 2.98, 3.52), F(4.8, 2.98, 1.47), 0xffffff, 1, [786, 431, 900, 507]);
  // Soft contact shading strongest at the counter and beneath the seats.
  function shade(P, a, b, y, near, far) {
    const lit = tint(0xaca091), deep = tint(0x796f64);
    const pts = [P(a, y, near), P(b, y, near), P(b, y, far), P(a, y, far)];
    for (const i of [0, 1, 2, 2, 3, 0]) batch.vert(pts[i], UP, i < 2 ? lit : deep);
  }
  shade(F, -0.47, 4.21, 0.006, 5.13, 5.7);
  shade(F, 0.18, 2.54, 0.006, 0.08, 0.87);
  for (const x of [0.56, 1.35, 2.12]) shade(F, x - 0.24, x + 0.24, 0.006, 0.86, 1.33);
  // Window bar and an upholstered bench with two small tables.
  box(F, oak, 0.18, 2.55, 0.94, 1.03, 0.16, 0.69, true);
  for (const x of [0.29, 2.42]) box(F, dark, x, x + 0.06, 0, 0.96, 0.3, 0.58);
  for (const x of [0.56, 1.35, 2.12]) {
    box(F, dark, x - 0.17, x + 0.17, 0.01, 0.05, 0.91, 1.25);
    box(F, dark, x - 0.035, x + 0.035, 0, 0.7, 1.04, 1.12);
    box(F, honey, x - 0.2, x + 0.2, 0.67, 0.74, 0.88, 1.28);
    solid(F, x - 0.18, x + 0.18, 0, 0.74, 0.9, 1.26);
  }
  box(F, green, 4.17, width, 0, 0.48, 0.12, 4.2, true);
  box(F, green, 4.67, width, 0.46, 1.23, 0.12, 4.2, true);
  for (const d of [2.1, 3.53]) {
    box(F, dark, 3.69, 3.82, 0, 0.76, d - 0.08, d + 0.08);
    box(F, honey, 3.37, 4.15, 0.72, 0.79, d - 0.41, d + 0.41, true);
    box(F, milk, 3.89, 4.02, 0.79, 0.97, d - 0.06, d + 0.06);
  }
  // Brass pendants with opal diffusers.
  for (const [x, d] of [[0.64, 0.5], [1.98, 0.5], [0.43, 5.2], [1.9, 5.2], [3.37, 5.2], [3.94, 2.8]]) {
    box(F, black, x - 0.015, x + 0.015, 2.69, high, d - 0.015, d + 0.015);
    const at = (i, r, y) => F(x + r * Math.cos(i * Math.PI / 5), y, d + r * Math.sin(i * Math.PI / 5));
    for (let i = 0; i < 10; i++) {
      quad(at(i, 0.23, 2.5), at(i + 1, 0.23, 2.5), at(i + 1, 0.064, 2.72), at(i, 0.064, 2.72), brass, 1 + 0.48 * Math.cos(i * 0.63));
      quad(at(i, 0.226, 2.5), at(i + 1, 0.226, 2.5), at(i + 1, 0.08, 2.434), at(i, 0.08, 2.434), 0xffdf9e, 2.15);
    }
  }

  // Yellow bistro set on a level landing, clear of the threshold.
  box(S, 0xb1a496, 5.15, 8.52, -0.65, -0.09, -1.68, 0, true);
  for (let i = 0; i < 14; i++) {
    const x = 5.17 + i * 0.24;
    box(S, 0xc2b5a8, x, x + 0.227, -0.09, -0.074, -1.66, 0);
  }
  box(S, sun, 6.32, 7.06, 0.62, 0.67, -1.23, -0.49, true);
  box(S, dark, 6.63, 6.75, -0.074, 0.62, -0.92, -0.8);
  box(S, dark, 6.44, 6.94, -0.074, -0.04, -1.11, -0.61);
  for (const dir of [-1, 1]) {
    const x = 6.69 + dir * 0.78, back = x + dir * 0.21;
    box(S, sun, x - 0.22, x + 0.22, 0.336, 0.40, -1.1, -0.62, true);
    for (const z of [-1.06, -0.69]) {
      for (const s of [-1, 1]) {
        const p = x + s * 0.2;
        box(S, sun, p - 0.018, p + 0.018, -0.08, s === dir ? 0.83 : 0.36, z, z + 0.034);
      }
    }
    for (const y of [0.55, 0.72]) box(S, sun, back - 0.025, back + 0.025, y, y + 0.12, -1.09, -0.64);
    solid(S, back - 0.025, back + 0.025, 0.35, 0.84, -1.09, -0.64);
  }
  shade(S, 5.59, 7.81, -0.069, -1.25, -0.48);
  // Planter and foliage at the outer end of the terrace.
  box(S, dark, 7.98, 8.49, -0.08, 0.51, -1.56, -0.12, true);
  for (let j = 0; j < (fine ? 52 : 22); j++) {
    const z = -1.41 + (j * 17 % 31) * 0.039, x = 8.24 + Math.cos(7 * j) * 0.19;
    const a = x + 0.17 * Math.sin(j), h = 0.89 + 0.2 * Math.sin(12 * j);
    quad(S(x, 0.46, z), S(a - 0.1, h - 0.15, z + 0.11), S(a, h, z), S(a + 0.09, h - 0.19, z - 0.11), [0x467243, 0x779146, 0x315637][j % 3]);
  }
  const mesh = new THREE.Mesh(geometryFrom(batch.spec, [batch.arrays()]),
    new THREE.MeshBasicMaterial({ map: shopArt(), vertexColors: true, side: THREE.DoubleSide }));
  group.add(mesh);
}
