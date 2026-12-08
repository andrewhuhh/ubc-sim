import * as THREE from 'three';
import { RELIEF } from '../core/relief.js';
import { QUALITY } from '../core/quality.js';
import { withGlass } from '../render/glass.js';
import { artCanvas, uploadOnce } from '../render/canvasart.js';
import { T } from './shapes.js';

// The 2009 and 2011 Main Mall views show dark glass screens, projecting
// steel connections, a vaulted central bay and a deeply coursed stone plinth.
// Preserve the original walkable roof setbacks and the Level 3 door.
export function addKoernerRelief(o, { M, mats, merge, box, frameM, group }) {
  if (!RELIEF) return;
  const F = frameM(o), { L, W, P } = o, front = W / 2, ft = front - 0.5;
  const metal = merge(mats.metal), edge = merge(mats.darkMetal), pane = merge(mats.darkGlass);
  const stone = merge(mats.darkConcrete), zinc = merge(mats.zinc), white = merge(mats.white);
  const screen = merge(withGlass(M('#304957', { roughness: 0.23, metalness: 0.12 }), 0.56));
  const fine = QUALITY.level >= 2;
  const place = (s, y, t, roll = 0) => F.clone().multiply(T(s, y, t, 0, 0, roll));
  const face = (batch, s, y, t, w, h) => batch.add(new THREE.PlaneGeometry(w, h), place(s, y, t));
  const bar = (batch, s, y, t, w, h, d) => batch.add(box(w, h, d), place(s, y, t));
  const span = (batch, x0, y0, x1, y1, t, w, d) => {
    const a = Math.atan2(y1 - y0, x1 - x0);
    batch.add(box(Math.hypot(x1 - x0, y1 - y0) + 0.03, w, d), place((x0+x1)/2, (y0+y1)/2, t, a));
  };

  // Tie the horizontal podium courses and the narrow slot windows to the
  // existing entrance level. The dark gap above each course reads at distance.
  const entrance = 5.55, outside = L / 2 - 0.12, band = outside - entrance;
  for (const side of [-1, 1]) {
    const c = side * (entrance + band / 2);
    face(edge, c, P - 2.78, front + 0.17, band, 5.5);
    for (let j = 0; j < 6; j++) {
      const h = P - 2.14 - 0.59 * j;
      bar(stone, c, h, front + 0.23, band, 0.535, 0.27 + j * 0.042);
      if (fine) for (let k = 1; k < 8; k++) {
        const x = side * (entrance + band * (k - 0.45 * (j % 2)) / 8);
        face(edge, x, h, front + 0.375 + j * 0.021, 0.033, 0.515);
      }
    }
    face(screen, c, P - 1.06, front + 0.205, band, 1.32);
    const n = Math.round(band / 0.83);
    for (let i = 0; i <= n; i++) {
      const x = side * (entrance + band * i / n);
      if (fine || i % 2 === 0) bar(metal, x, P - 1.03, front + 0.31, 0.093, 1.36, 0.22);
    }
    bar(edge, c, P - 0.23, front + 0.31, band, 0.32, 0.68);
    bar(zinc, c, P - 1.79, front + 0.24, band, 0.13, 0.52);
    // The folded metal reveals flank the atrium. Each ends before the cap.
    bar(zinc, side * 6.2, (P + 18.9) / 2, ft + 0.23, 1.6, 18.9 - P, 0.34);
    if (fine) for (let j = 0; j < 8; j++)
      face(edge, side * (5.48 + j * 0.2), (P + 18.9) / 2, ft + 0.411, 0.037, 18.9 - P);
    const inner = 7.08, outer = L / 2 - 3.15, w = outer - inner;
    const centre = side * (inner + outer) / 2;
    for (const [bottom, top, inset] of [[P, 10, 1.5], [10.35, 14, 5.5], [14.35, 18, 9.5]]) {
      const t = front - inset + 0.32, y = (bottom + top) / 2, h = top - bottom;
      face(screen, centre, y, t, w, h);
      face(pane, centre, top - 0.42, t + 0.019, w, 0.72);
      face(edge, centre, bottom + 0.2, t + 0.023, w, 0.13);
      bar(zinc, centre, top - 0.055, t + 0.18, w + 0.18, 0.11, 0.43);
      for (let j = 0; j <= 4; j++) {
        const s = side * (inner + w * j / 4);
        bar(edge, s, y, t + 0.24, 0.155, h, 0.48);
        bar(metal, s, y, t + 0.48, 0.068, h, 0.045);
        if (fine) {
          bar(edge, s, top - 0.23, t + 0.54, 0.29, 0.29, 0.27);
          white.add(new THREE.CircleGeometry(0.083, 8), place(s, top - 0.23, t + 0.69));
        }
        if (j === 4) continue;
        const half = s + side * w / 8;
        face(edge, half, y, t + 0.04, 0.067, h);
        if (fine) {
          face(zinc, half, top - 0.42, t + 0.056, 0.71, 0.25);
          face(edge, half, top - 0.42, t + 0.062, 0.64, 0.18);
        }
      }
    }
  }

  // The arch follows the same cubic as the translucent canopy in landmarks.js.
  // Let the existing canopy show through the ribs, retaining the open sky.
  face(screen, 0, (P + 19) / 2, ft + 0.10, 10.85, 19 - P);
  for (let i = -4; i <= 4; i++) face(edge, i * 1.09, (P + 19) / 2, ft + 0.22, 0.067, 19 - P);
  for (const h of [10.6, 13.7, 16.8]) face(edge, 0, h, ft + 0.23, 10.8, 0.09);
  let prev = [-7, 19];
  for (let i = 1; i <= 16; i++) {
    const v = i / 16, s = -7 + 14 * v * v * (3 - 2 * v), y = 19 + 18 * v * (1 - v);
    span(metal, ...prev, s, y, ft + 0.08, 0.16, 0.22);
    if (fine || i % 2 === 0) bar(zinc, s, y, ft - 5.2, 0.095, 0.13, 11.4);
    if (i % 2 === 0 && i < 16) span(edge, s, y, s * 0.69, 19.08, ft + 0.14, 0.095, 0.16);
    prev = [s, y];
  }
  // A thin, raised name band spans the portal, without adding a barrier to
  // the active entrance. The lettering is drawn once at the selected art tier.
  const y = P - 1.79;
  bar(edge, 0, y - 0.18, front + 0.49, 11.5, 0.28, 1.16);
  bar(white, 0, y, front + 0.64, 11.68, 0.5, 1.17);
  if (group) {
    const { cv, g } = artCanvas(1024, 64);
    g.fillStyle = '#263039';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = 'bold 42px Arial, sans-serif';
    g.fillText('THE WALTER C. KOERNER LIBRARY', 512, 34);
    const map = uploadOnce(new THREE.CanvasTexture(cv));
    map.colorSpace = THREE.SRGBColorSpace;
    const text = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 0.45), M('#ffffff', { map, alphaTest: 0.34 }));
    text.applyMatrix4(place(0, y, front + 1.24));
    text.receiveShadow = true;
    group.add(text);
  }
}
