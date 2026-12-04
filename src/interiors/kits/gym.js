import { box, cyl, disc, rod, tilt, blob, registerKit } from './parts.js';

const BLACK = '#24272b';
const DARK = '#3a3f46';
const STEEL = '#a9b0b6';
const CHROME = '#cfd5da';
const PAD = '#1f2226';
const RED = '#b8352b';
const PLATE = '#2b2e33';
const BELT = '#30343a';
const SCREEN = '#5f8fb0';

const WHITE_F = '#e9ecee';
const BUMPERS = ['#2e9a4a', '#e8b820', '#c8312b', '#2f6fb0'];

function bumper(L, x, y, z, axis, c) {
  disc(L, 0.225, 0.07, x, y, z, c, axis, 10);
  disc(L, 0.06, 0.075, x, y, z, CHROME, axis, 6);
}

function plates(L, x, y, z, axis, n, gap = 0.05) {
  for (let i = 0; i < n; i++) disc(L, 0.22 - i * 0.02, 0.045, axis === 'x' ? x + i * gap : x, y, axis === 'z' ? z + i * gap : z, PLATE, axis, 14);
}

export const GYM = {
  treadmill: {
    foot: [0.85, 2.0, 1.45],
    build(L) {
      box(L, 0.8, 0.2, 1.9, 0, 0, 0.05, DARK);
      box(L, 0.56, 0.02, 1.6, 0, 0.2, 0.1, BELT);
      for (const s of [-1, 1]) {
        tilt(L, 0.06, 1.2, 0.08, s * 0.36, 0.75, -0.72, DARK, 0.15);
        rod(L, 0.025, 0.4, s * 0.36, 1.05, -0.55, CHROME, 'z');
      }
      tilt(L, 0.78, 0.36, 0.1, 0, 1.38, -0.86, BLACK, -0.5);
      tilt(L, 0.5, 0.26, 0.02, 0, 1.4, -0.82, SCREEN, -0.5);
      box(L, 0.82, 0.12, 0.25, 0, 0, -0.9, DARK);
    },
  },
  elliptical: {
    foot: [0.75, 1.8, 1.65],
    build(L) {
      box(L, 0.2, 0.12, 1.7, 0, 0, 0, DARK);
      box(L, 0.6, 0.08, 0.3, 0, 0, 0.7, DARK);
      disc(L, 0.3, 0.12, 0, 0.42, 0.62, BLACK, 'x', 16);
      tilt(L, 0.16, 1.2, 0.16, 0, 0.75, -0.62, DARK, 0.12);
      for (const s of [-1, 1]) {
        tilt(L, 0.14, 0.04, 0.4, s * 0.18, 0.34, 0.0, BLACK, -0.15);
        tilt(L, 0.04, 1.3, 0.04, s * 0.3, 1.0, -0.4, CHROME, -0.35);
      }
      tilt(L, 0.36, 0.24, 0.08, 0, 1.4, -0.72, BLACK, -0.45);
      tilt(L, 0.26, 0.16, 0.02, 0, 1.42, -0.69, SCREEN, -0.45);
    },
  },
  spinBike: {
    foot: [0.55, 1.25, 1.2],
    build(L) {
      for (const z of [-0.5, 0.5]) box(L, 0.55, 0.06, 0.08, 0, 0, z, BLACK);
      tilt(L, 0.08, 0.95, 0.08, 0, 0.48, 0.05, DARK, 0.25);
      tilt(L, 0.08, 0.95, 0.08, 0, 0.48, -0.25, DARK, -0.45);
      disc(L, 0.24, 0.06, 0, 0.36, -0.42, CHROME, 'x', 16);
      box(L, 0.18, 0.06, 0.3, 0, 0.92, 0.25, PAD);
      box(L, 0.5, 0.04, 0.06, 0, 1.05, -0.5, CHROME);
      box(L, 0.05, 0.25, 0.05, 0, 0.82, -0.47, DARK);
      for (const s of [-1, 1]) box(L, 0.1, 0.03, 0.06, s * 0.12, 0.3 + s * 0.08, -0.12, BLACK);
    },
  },
  rower: {
    foot: [0.6, 2.4, 0.95],
    build(L) {
      tilt(L, 0.12, 0.06, 2.3, 0, 0.32, 0.1, CHROME, 0.04);
      box(L, 0.5, 0.06, 0.08, 0, 0, 1.15, BLACK);
      box(L, 0.36, 0.28, 0.36, 0, 0.05, -0.95, BLACK);
      disc(L, 0.25, 0.1, 0, 0.5, -0.95, DARK, 'x', 16);
      box(L, 0.36, 0.06, 0.32, 0, 0.36, 0.3, PAD);
      for (const s of [-1, 1]) tilt(L, 0.12, 0.02, 0.26, s * 0.12, 0.28, -0.5, BLACK, -0.6);
      box(L, 0.5, 0.03, 0.03, 0, 0.6, -0.72, CHROME);
    },
  },
  powerRack: {
    foot: [1.3, 1.4, 2.3],
    build(L) {
      for (const x of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) box(L, 0.08, 2.3, 0.08, x, 0, z, BLACK);
      for (const z of [-0.6, 0.6]) box(L, 1.28, 0.08, 0.08, 0, 2.22, z, BLACK);
      for (const x of [-0.6, 0.6]) {
        box(L, 0.08, 0.08, 1.28, x, 2.22, 0, BLACK);
        box(L, 0.08, 0.06, 1.28, x, 0, 0, BLACK);
        box(L, 0.1, 0.06, 0.16, x, 1.35, 0.6, RED);
      }
      rod(L, 0.016, 2.1, 0, 1.43, 0.62, CHROME, 'x');
      plates(L, 0.78, 1.43, 0.62, 'x', 2);
      plates(L, -0.83, 1.43, 0.62, 'x', 2);
      box(L, 1.3, 0.02, 1.4, 0, 0, 0, '#3d3226');
    },
  },
  halfRack: {
    foot: [1.3, 1.5, 2.3],
    build(L) {
      for (const s of [-1, 1]) {
        box(L, 0.08, 2.3, 0.08, s * 0.55, 0, -0.5, WHITE_F);
        box(L, 0.08, 0.06, 1.3, s * 0.55, 0, -0.05, WHITE_F);
        tilt(L, 0.06, 0.06, 0.5, s * 0.55, 1.1, -0.25, WHITE_F, 0);
        box(L, 0.1, 0.05, 0.14, s * 0.55, 1.38, -0.42, BLACK);
        for (let i = 0; i < 3; i++) disc(L, 0.04, 0.24, s * 0.55, 0.45 + i * 0.3, -0.62, WHITE_F, 'x', 6);
        bumper(L, s * 0.75, 0.45, -0.62, 'x', BUMPERS[s > 0 ? 1 : 2]);
        bumper(L, s * 0.75, 0.75, -0.62, 'x', BUMPERS[s > 0 ? 2 : 0]);
      }
      box(L, 1.18, 0.08, 0.08, 0, 2.22, -0.5, WHITE_F);
      rod(L, 0.016, 2.1, 0, 1.45, -0.44, CHROME, 'x');
      bumper(L, 0.8, 1.45, -0.44, 'x', BUMPERS[0]);
      bumper(L, -0.8, 1.45, -0.44, 'x', BUMPERS[0]);
      box(L, 1.3, 0.02, 1.5, 0, 0, 0, '#2d2f33');
      box(L, 0.3, 0.08, 1.2, 0, 0.38, 0.15, PAD);
      for (const z of [-0.3, 0.6]) box(L, 0.07, 0.38, 0.07, 0, 0, z, WHITE_F);
      box(L, 0.4, 0.05, 0.08, 0, 0, 0.6, WHITE_F);
    },
  },
  bumperRack: {
    foot: [1.4, 0.5, 0.6],
    build(L) {
      box(L, 1.4, 0.06, 0.5, 0, 0, 0, BLACK);
      for (let i = 0; i < 6; i++) {
        box(L, 0.04, 0.3, 0.04, -0.6 + i * 0.24, 0.06, 0, WHITE_F);
        bumper(L, -0.6 + i * 0.24 + 0.08, 0.28, 0, 'x', BUMPERS[i % 4]);
      }
    },
  },
  benchWhite: {
    foot: [0.34, 1.3, 0.48],
    build(L) {
      box(L, 0.3, 0.09, 0.62, 0, 0.4, -0.3, PAD);
      tilt(L, 0.3, 0.09, 0.56, 0, 0.5, 0.3, PAD, -0.35);
      box(L, 0.08, 0.06, 1.2, 0, 0.1, 0, WHITE_F);
      for (const z of [-0.55, 0.55]) box(L, 0.5, 0.06, 0.08, 0, 0, z, WHITE_F);
      box(L, 0.06, 0.32, 0.06, 0, 0.1, -0.3, WHITE_F);
      tilt(L, 0.06, 0.4, 0.06, 0, 0.3, 0.2, WHITE_F, 0.5);
    },
  },
  bench: {
    foot: [0.32, 1.25, 0.46],
    build(L) {
      box(L, 0.3, 0.08, 1.2, 0, 0.38, 0, PAD);
      box(L, 0.06, 0.38, 0.06, 0, 0, -0.45, BLACK);
      box(L, 0.06, 0.38, 0.06, 0, 0, 0.45, BLACK);
      for (const z of [-0.45, 0.45]) box(L, 0.42, 0.05, 0.08, 0, 0, z, BLACK);
    },
  },
  benchPress: {
    foot: [1.6, 1.6, 1.25],
    build(L) {
      box(L, 0.3, 0.08, 1.2, 0, 0.38, 0.2, PAD);
      for (const z of [-0.25, 0.65]) box(L, 0.06, 0.38, 0.06, 0, 0, z, BLACK);
      for (const s of [-1, 1]) {
        box(L, 0.07, 1.2, 0.07, s * 0.55, 0, -0.45, BLACK);
        box(L, 0.07, 0.07, 0.5, s * 0.55, 0, -0.3, BLACK);
        box(L, 0.1, 0.05, 0.12, s * 0.55, 1.12, -0.38, RED);
      }
      rod(L, 0.016, 2.0, 0, 1.18, -0.4, CHROME, 'x');
      plates(L, 0.72, 1.18, -0.4, 'x', 1);
      plates(L, -0.77, 1.18, -0.4, 'x', 1);
    },
  },
  dumbbellRack: {
    foot: [2.4, 0.7, 0.9],
    build(L) {
      for (const x of [-1.1, 0, 1.1]) {
        tilt(L, 0.06, 0.85, 0.06, x, 0.42, -0.2, BLACK, 0);
        box(L, 0.08, 0.04, 0.66, x, 0, 0, BLACK);
      }
      for (const [y, z] of [[0.45, 0.12], [0.8, -0.14]]) {
        box(L, 2.3, 0.04, 0.24, 0, y, z, DARK);
        for (let i = 0; i < 9; i++) {
          const x = -1.0 + i * 0.25, r = 0.05 + i * 0.006;
          rod(L, 0.014, 0.22, x, y + 0.04 + r, z, CHROME, 'z');
          for (const e of [-1, 1]) disc(L, r, 0.06, x, y + 0.04 + r, z + e * 0.11, i < 5 ? BLACK : PLATE, 'z', 6);
        }
      }
    },
  },
  plateTree: {
    foot: [0.6, 0.6, 1.2],
    build(L) {
      box(L, 0.55, 0.05, 0.55, 0, 0, 0, BLACK);
      box(L, 0.06, 1.15, 0.06, 0, 0, 0, BLACK);
      for (const [y, ry] of [[0.35, 0], [0.7, Math.PI / 2], [1.0, 0]]) {
        rod(L, 0.02, 0.4, 0, y, 0, CHROME, ry ? 'z' : 'x');
        disc(L, 0.2, 0.04, ry ? 0 : 0.12, y, ry ? 0.12 : 0, PLATE, ry ? 'z' : 'x', 14);
        disc(L, 0.17, 0.04, ry ? 0 : -0.12, y, ry ? -0.12 : 0, PLATE, ry ? 'z' : 'x', 14);
      }
    },
  },
  cableTower: {
    foot: [1.4, 0.6, 2.3],
    build(L) {
      for (const s of [-1, 1]) {
        box(L, 0.14, 2.3, 0.14, s * 0.6, 0, 0, DARK);
        box(L, 0.22, 0.7, 0.2, s * 0.6, 0.05, 0.05, BLACK);
        box(L, 0.03, 1.4, 0.03, s * 0.6, 0.75, 0.1, CHROME);
      }
      box(L, 1.34, 0.12, 0.14, 0, 2.18, 0, DARK);
      box(L, 1.4, 0.05, 0.6, 0, 0, 0, BLACK);
      box(L, 0.9, 0.04, 0.04, 0, 2.0, 0.1, CHROME);
    },
  },
  kettlebells: {
    foot: [1.2, 0.4, 0.5],
    build(L) {
      box(L, 1.2, 0.04, 0.4, 0, 0.4, 0, BLACK);
      box(L, 1.2, 0.04, 0.4, 0, 0.0, 0, BLACK);
      for (const s of [-1, 1]) box(L, 0.04, 0.44, 0.4, s * 0.58, 0, 0, BLACK);
      const C = ['#2f6fb0', '#e0a23c', '#3f8a4a', '#b8352b', BLACK];
      for (let i = 0; i < 5; i++) {
        blob(L, 0.08 + i * 0.008, -0.44 + i * 0.22, 0.52, 0, C[i]);
        blob(L, 0.08 + i * 0.008, -0.44 + i * 0.22, 0.12, 0, C[i]);
      }
    },
  },
  mirror: {
    foot: [2.0, 0.05, 2.1],
    build(L) {
      box(L, 2.0, 1.9, 0.03, 0, 0.3, 0, '#9fb2bf');
      box(L, 2.04, 0.04, 0.05, 0, 0.28, 0.01, STEEL);
      box(L, 2.04, 0.04, 0.05, 0, 2.2, 0.01, STEEL);
      tilt(L, 0.6, 0.02, 0.005, -0.4, 1.4, 0.018, '#c8d6df', 0, 0);
    },
  },
  hoop: {
    foot: [1.8, 1.4, 3.95],
    build(L) {
      box(L, 1.8, 1.05, 0.05, 0, 2.9, 0, '#e6ecef');
      box(L, 0.59, 0.03, 0.06, 0, 3.05, 0.02, RED);
      box(L, 0.59, 0.03, 0.06, 0, 3.48, 0.02, RED);
      for (const s of [-1, 1]) box(L, 0.03, 0.45, 0.06, s * 0.28, 3.05, 0.02, RED);
      disc(L, 0.23, 0.02, 0, 3.05, 0.3, '#e0702a', 'y', 14);
      cyl(L, 0.2, 0.14, 0.38, 0, 2.66, 0.3, '#f2f2f0', 10);
      box(L, 0.16, 0.16, 0.6, 0, 3.3, -0.33, DARK);
    },
  },
  matStack: {
    foot: [1.9, 0.65, 0.5],
    build(L) {
      const C = ['#2f5f8f', '#4a7db0', '#2f5f8f', '#5c6b7a', '#2f5f8f', '#4a7db0'];
      for (let i = 0; i < 6; i++) box(L, 1.85, 0.07, 0.6, 0, i * 0.075, 0, C[i]);
    },
  },
  ballCart: {
    foot: [0.9, 0.6, 1.0],
    build(L) {
      for (const s of [-1, 1]) box(L, 0.03, 0.85, 0.55, s * 0.43, 0.1, 0, STEEL);
      box(L, 0.86, 0.03, 0.55, 0, 0.18, 0, STEEL);
      for (let i = 0; i < 8; i++) blob(L, 0.12, -0.3 + (i % 4) * 0.2, 0.33 + Math.floor(i / 4) * 0.2, (i % 2 ? -1 : 1) * 0.1, i % 3 ? '#d0661f' : '#f0ece2');
      for (const [x, z] of [[-0.38, -0.22], [0.38, -0.22], [-0.38, 0.22], [0.38, 0.22]]) blob(L, 0.05, x, 0.05, z, BLACK);
    },
  },
  holds: {
    foot: [4.0, 0.3, 6.0],
    build(L) {
      const C = ['#e0a23c', '#2f6fb0', '#b8352b', '#3f8a4a', '#7a3f8c', '#f0ece2', '#e0702a'];
      let s = 917;
      const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      box(L, 4.0, 6.0, 0.05, 0, 0, 0, '#c9c1b2');
      tilt(L, 1.6, 4.0, 0.06, -0.8, 3.2, 0.25, '#bdb4a3', -0.18);
      tilt(L, 1.2, 3.0, 0.06, 1.3, 2.0, 0.15, '#d3cbbd', 0.12, 0.2);
      for (let i = 0; i < 46; i++) {
        const x = -1.9 + r() * 3.8, y = 0.3 + r() * 5.4;
        blob(L, 0.05 + r() * 0.06, x, y, 0.08 + (x < 0 && y > 1.6 && y < 4.8 ? 0.3 * ((y - 1.6) / 3.2) : 0), C[Math.floor(r() * C.length)], 0.7);
      }
    },
  },
};


registerKit(GYM);
