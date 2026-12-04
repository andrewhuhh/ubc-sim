import { box, cyl, rod, legs, blob, tilt, registerKit } from './parts.js';
import { rng } from '../../buildings/buildkit.js';

const MAPLE = '#c9a77c';
const OAK = '#6e4a2f';
const OAK_D = '#4e3321';
const STEEL = '#8d949b';
const CHAR = '#3a3f46';
const FELT = '#7d8790';
const BRASS = '#c9a24a';
const GREEN = '#2f6b4c';
const BOOKS = ['#8c2f2f', '#2f4f8c', '#3f7a4a', '#c9a24a', '#6b3f7a', '#d8d2c0', '#a0522d', '#2c6e7a', '#b8473a', '#44506b', '#e8e2d0', '#1f2a36'];

function shelfBooks(L, r, x0, x1, y, z, d) {
  let x = x0;
  while (x < x1 - 0.05) {
    const w = Math.min(x1 - x, 0.1 + r() * 0.12), h = 0.2 + r() * 0.12;
    if (r() < 0.1) { x += w * 2; continue; }
    box(L, w - 0.004, h, d, x + w / 2, y, z, BOOKS[Math.floor(r() * BOOKS.length)]);
    x += w;
  }
}

function lamp(L, x, y, z, shade = GREEN) {
  cyl(L, 0.07, 0.08, 0.02, x, y, z, BRASS, 8);
  cyl(L, 0.012, 0.012, 0.3, x, y, z, BRASS, 5);
  tilt(L, 0.34, 0.09, 0.14, x, y + 0.34, z, shade, 0.25);
}

export const STUDY = {
  carrel: {
    foot: [1.05, 0.75, 1.35],
    build(L) {
      box(L, 1.0, 0.04, 0.7, 0, 0.72, 0, MAPLE);
      for (const s of [-1, 1]) box(L, 0.04, 1.35, 0.72, s * 0.5, 0, 0, MAPLE);
      box(L, 1.04, 0.62, 0.04, 0, 0.73, -0.35, FELT);
      box(L, 1.04, 0.72, 0.04, 0, 0, -0.35, MAPLE);
      box(L, 0.96, 0.03, 0.22, 0, 1.12, -0.24, MAPLE);
      box(L, 0.12, 0.04, 0.08, 0.3, 0.76, -0.3, CHAR);
      box(L, 0.5, 0.03, 0.02, 0, 1.08, -0.33, '#fff3d0');
    },
  },
  carrelPair: {
    foot: [1.05, 1.5, 1.35],
    build(L) {
      for (const f of [-1, 1]) {
        box(L, 1.0, 0.04, 0.7, 0, 0.72, f * 0.38, MAPLE);
        box(L, 0.5, 0.03, 0.02, 0, 1.08, f * 0.05, '#fff3d0');
        box(L, 0.12, 0.04, 0.08, 0.3, 0.76, f * 0.08, CHAR);
      }
      for (const s of [-1, 1]) box(L, 0.04, 1.35, 1.48, s * 0.5, 0, 0, MAPLE);
      box(L, 1.04, 0.62, 0.05, 0, 0.73, 0, FELT);
      box(L, 1.04, 0.72, 0.05, 0, 0, 0, MAPLE);
    },
  },
  longTable: {
    foot: [3.6, 1.2, 0.76],
    build(L) {
      box(L, 3.6, 0.05, 1.2, 0, 0.72, 0, MAPLE);
      for (const s of [-1, 1]) {
        box(L, 0.06, 0.72, 0.9, s * 1.55, 0, 0, CHAR);
        box(L, 0.1, 0.03, 1.0, s * 1.55, 0, 0, CHAR);
      }
      box(L, 3.2, 0.06, 0.05, 0, 0.4, 0, CHAR);
      box(L, 3.0, 0.08, 0.12, 0, 0.77, 0, STEEL);
      for (const x of [-1.1, 0, 1.1]) lamp(L, x, 0.85, 0, '#e7e1d2');
    },
  },
  readingTable: {
    foot: [3.2, 1.3, 0.78],
    build(L) {
      box(L, 3.2, 0.07, 1.3, 0, 0.71, 0, OAK);
      box(L, 3.0, 0.12, 1.1, 0, 0.59, 0, OAK_D);
      for (const [x, z] of [[-1.42, -0.5], [1.42, -0.5], [-1.42, 0.5], [1.42, 0.5]]) box(L, 0.1, 0.6, 0.1, x, 0, z, OAK_D);
      for (const x of [-0.9, 0.9]) lamp(L, x, 0.78, 0, GREEN);
    },
  },
  shelfWall: {
    foot: [1.0, 0.36, 2.2],
    build(L) {
      const r = rng(9137);
      for (const s of [-1, 1]) box(L, 0.04, 2.2, 0.36, s * 0.48, 0, 0, OAK);
      box(L, 1.0, 0.05, 0.36, 0, 2.15, 0, OAK);
      box(L, 0.96, 2.15, 0.02, 0, 0, -0.17, OAK_D);
      box(L, 1.0, 0.1, 0.36, 0, 0, 0, OAK_D);
      for (let l = 0; l < 5; l++) {
        const y = 0.1 + l * 0.41;
        box(L, 0.92, 0.025, 0.33, 0, y, 0, OAK);
        shelfBooks(L, r, -0.46, 0.46, y + 0.025, 0.02, 0.24);
      }
    },
  },
  stackRange: {
    foot: [1.0, 0.62, 2.1],
    build(L) {
      const r = rng(5521);
      for (const s of [-1, 1]) box(L, 0.03, 2.1, 0.6, s * 0.485, 0, 0, '#b8bcc0');
      box(L, 1.0, 0.04, 0.62, 0, 2.06, 0, '#b8bcc0');
      box(L, 0.94, 2.0, 0.02, 0, 0.06, 0, '#a7acb1');
      box(L, 1.0, 0.08, 0.62, 0, 0, 0, '#7f858b');
      for (let l = 0; l < 6; l++) {
        const y = 0.08 + l * 0.33;
        box(L, 0.94, 0.02, 0.58, 0, y, 0, '#c3c7cb');
        for (const f of [-1, 1]) shelfBooks(L, r, -0.46, 0.46, y + 0.02, f * 0.15, 0.2);
      }
    },
  },
  stackEnd: {
    foot: [0.05, 0.64, 2.12],
    build(L) {
      box(L, 0.05, 2.12, 0.64, 0, 0, 0, '#3b5f7d');
      box(L, 0.012, 0.22, 0.4, 0.03, 1.55, 0, '#f2efe8');
      box(L, 0.012, 0.03, 0.3, 0.035, 1.6, 0, '#3a3f46');
      box(L, 0.012, 0.03, 0.22, 0.035, 1.68, -0.04, '#3a3f46');
    },
  },
  workstation: {
    foot: [1.2, 0.7, 1.2],
    build(L) {
      box(L, 1.2, 0.04, 0.7, 0, 0.72, 0, '#e6e2da');
      for (const s of [-1, 1]) box(L, 0.04, 0.72, 0.66, s * 0.58, 0, 0, CHAR);
      box(L, 0.08, 0.16, 0.08, 0, 0.76, -0.2, CHAR);
      box(L, 0.62, 0.38, 0.03, 0, 0.9, -0.2, '#1d2126');
      box(L, 0.57, 0.33, 0.01, 0, 0.925, -0.184, '#3d6a8e');
      box(L, 0.46, 0.02, 0.15, 0, 0.76, 0.06, '#2a2e33');
      box(L, 0.07, 0.02, 0.1, 0.34, 0.76, 0.08, '#2a2e33');
      box(L, 1.2, 0.46, 0.03, 0, 0.76, -0.35, FELT);
    },
  },
  barCounter: {
    foot: [2.4, 0.5, 1.05],
    build(L) {
      box(L, 2.4, 0.05, 0.5, 0, 1.0, 0, MAPLE);
      box(L, 2.3, 1.0, 0.06, 0, 0, -0.2, CHAR);
      box(L, 2.3, 0.04, 0.05, 0, 0.3, 0.1, STEEL);
      for (const x of [-0.8, 0, 0.8]) box(L, 0.16, 0.05, 0.03, x, 1.05, -0.22, '#e7e1d2');
    },
  },
  stool: {
    foot: [0.42, 0.42, 0],
    build(L) {
      cyl(L, 0.2, 0.2, 0.06, 0, 0.7, 0, '#d0703a', 10);
      cyl(L, 0.025, 0.025, 0.7, 0, 0, 0, CHAR, 6);
      cyl(L, 0.2, 0.22, 0.03, 0, 0, 0, CHAR, 10);
      rod(L, 0.012, 0.36, 0, 0.3, 0, STEEL, 'x', 5);
    },
  },
  pod: {
    foot: [0.9, 0.9, 1.3],
    build(L) {
      box(L, 0.78, 0.4, 0.72, 0, 0.06, 0.04, '#d0703a');
      box(L, 0.82, 1.24, 0.12, 0, 0.06, -0.36, '#b85f2f');
      for (const s of [-1, 1]) box(L, 0.1, 1.0, 0.7, s * 0.41, 0.06, 0, '#b85f2f');
      box(L, 0.62, 0.12, 0.58, 0, 0.46, 0.07, '#e08a52');
      for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) box(L, 0.04, 0.06, 0.04, x, 0, z, CHAR);
    },
  },
  bookCart: {
    foot: [0.9, 0.45, 1.0],
    build(L) {
      const r = rng(733);
      for (const y of [0.2, 0.55, 0.9]) {
        box(L, 0.86, 0.03, 0.42, 0, y, 0, STEEL);
        if (y < 0.9) shelfBooks(L, r, -0.4, 0.4, y + 0.03, 0, 0.18);
      }
      for (const s of [-1, 1]) box(L, 0.03, 0.85, 0.42, s * 0.43, 0.1, 0, STEEL);
      for (const [x, z] of [[-0.36, -0.15], [0.36, -0.15], [-0.36, 0.15], [0.36, 0.15]]) blob(L, 0.05, x, 0.05, z, CHAR);
    },
  },
  tableSet: {
    foot: [3.0, 2.2, 0.78],
    build(L) {
      box(L, 3.0, 0.07, 1.1, 0, 0.71, 0, '#8b5a2b');
      for (const s of [-1, 1]) box(L, 0.1, 0.71, 0.9, s * 1.3, 0, 0, '#5c3a1e');
      box(L, 0.4, 0.06, 0.1, 0, 0.78, 0, BRASS);
      for (const d of [-1, 1]) for (const x of [-0.95, 0, 0.95]) {
        box(L, 0.44, 0.05, 0.42, x, 0.44, d * 0.85, OAK);
        box(L, 0.42, 0.44, 0.04, x, 0.49, d * 1.04, OAK_D);
        box(L, 0.36, 0.44, 0.04, x, 0, d * 0.85, OAK_D);
      }
    },
  },
  pcDesk: {
    foot: [1.6, 0.8, 1.15],
    build(L) {
      box(L, 1.6, 0.05, 0.8, 0, 0.72, 0, '#5a3a28');
      for (const s of [-1, 1]) box(L, 0.06, 0.72, 0.74, s * 0.76, 0, 0, '#4a3022');
      box(L, 1.5, 0.4, 0.04, 0, 0.32, -0.36, '#4a3022');
      for (const s of [-1, 1]) {
        box(L, 0.07, 0.14, 0.07, s * 0.4, 0.77, -0.2, CHAR);
        box(L, 0.5, 0.32, 0.03, s * 0.4, 0.9, -0.2, '#1d2126');
        box(L, 0.45, 0.27, 0.01, s * 0.4, 0.925, -0.184, '#3d6a8e');
        box(L, 0.4, 0.02, 0.14, s * 0.4, 0.77, 0.08, '#2a2e33');
      }
    },
  },
  leatherChair: {
    foot: [0.75, 0.75, 0.85],
    build(L) {
      box(L, 0.68, 0.36, 0.66, 0, 0.1, 0.02, '#6b4a35');
      box(L, 0.68, 0.46, 0.14, 0, 0.38, -0.28, '#5c3f2d');
      for (const s of [-1, 1]) box(L, 0.12, 0.22, 0.66, s * 0.34, 0.38, 0.02, '#5c3f2d');
      box(L, 0.46, 0.1, 0.5, 0, 0.42, 0.06, '#7a5640');
      legs(L, 0.62, 0.6, 0.1, OAK_D, 0.035);
    },
  },
  slatChair: {
    foot: [0.48, 0.5, 0.9],
    build(L) {
      box(L, 0.46, 0.05, 0.44, 0, 0.44, 0.02, OAK);
      legs(L, 0.44, 0.42, 0.44, OAK_D, 0.035);
      for (const s of [-1, 1]) box(L, 0.035, 0.48, 0.035, s * 0.2, 0.46, -0.19, OAK_D);
      for (const x of [-0.07, 0.07]) box(L, 0.06, 0.4, 0.02, x, 0.5, -0.19, OAK);
      box(L, 0.44, 0.06, 0.03, 0, 0.88, -0.19, OAK_D);
    },
  },
  armchair: {
    foot: [0.8, 0.8, 0.85],
    build(L) {
      box(L, 0.72, 0.4, 0.68, 0, 0.1, 0.02, '#355a6e');
      box(L, 0.72, 0.42, 0.14, 0, 0.42, -0.3, '#2f4f61');
      for (const s of [-1, 1]) box(L, 0.1, 0.24, 0.68, s * 0.36, 0.42, 0.02, '#2f4f61');
      legs(L, 0.66, 0.62, 0.1, OAK_D, 0.035);
    },
  },
};


registerKit(STUDY);
