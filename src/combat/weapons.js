import * as THREE from 'three';

const GUN = '#2a2e35', OLIVE = '#56633f', OLIVE_DARK = '#434e31', BLADE = '#c7ccd4', EDGE = '#e6e9ee';
const GOLD = '#f2a900', NAVY = '#1f2a44', METAL = '#3a404c', STEEL = '#6b7482', TANK = '#9fb4c8', TEAL = '#2ec4b6', PINK = '#ff2d6f', BLUE = '#0055b7', ORANGE = '#ff7a00', BLACK = '#15181f', GRIP = '#2a3550';

export { WEAPONS, CLUB_WEAPONS, DEFAULT_WEAPON, weaponById } from './weapondata.js';

function kit() {
  const parts = [];
  const put = (g, hex, o) => { parts.push([g, hex, o.layer || 0]); return g; };
  const rot = (g, o) => g.rotateX(o.rx || 0).rotateY(o.ry || 0).rotateZ(o.rz || 0);
  return {
    parts,
    box: (w, h, d, x, y, z, hex, o = {}) => put(rot(new THREE.BoxGeometry(w, h, d), o).translate(x, y, z), hex, o),
    tube: (r0, r1, len, x, y, z, hex, o = {}) => put(rot(new THREE.CylinderGeometry(r0, r1, len, o.n || 10).rotateX(Math.PI / 2), o).translate(x, y, z), hex, o),
    post: (r0, r1, h, x, y, z, hex, o = {}) => put(rot(new THREE.CylinderGeometry(r0, r1, h, o.n || 8), o).translate(x, y, z), hex, o),
    ball: (r, x, y, z, hex, o = {}) => put(rot(new THREE.SphereGeometry(r, o.w || 8, o.h || 6).scale(o.sx || 1, o.sy || 1, o.sz || 1), o).translate(x, y, z), hex, o),
  };
}

function ring(k, z, w, h, t, y, hex = BLACK) {
  k.box(w, t, 0.01, 0, y + h / 2 - t / 2, z, hex);
  k.box(w, t, 0.01, 0, y - h / 2 + t / 2, z, hex);
  k.box(t, h, 0.01, -w / 2 + t / 2, y, z, hex);
  k.box(t, h, 0.01, w / 2 - t / 2, y, z, hex);
}

function trigger(k, z, y, guardBack = 0.035) {
  k.box(0.009, 0.006, 0.07, 0, y - 0.03, z - guardBack + 0.005, NAVY);
  k.box(0.009, 0.034, 0.007, 0, y - 0.015, z - guardBack - 0.03, NAVY);
  k.box(0.006, 0.026, 0.008, 0, y - 0.006, z, METAL, { rx: 0.35 });
}

const MODELS = {
  marker(k) {
    k.box(0.05, 0.058, 0.25, 0, -0.045, -0.04, BLACK);
    k.box(0.03, 0.012, 0.25, 0, -0.01, -0.05, GUN);
    for (let i = 0; i < 9; i++) k.box(0.034, 0.005, 0.01, 0, -0.003, -0.16 + i * 0.026, BLACK);
    k.box(0.034, 0.03, 0.032, 0, 0.012, 0.055, GUN);
    ring(k, 0.055, 0.024, 0.022, 0.006, 0.03, BLACK);
    k.box(0.03, 0.008, 0.03, 0, -0.012, 0.095, GUN);
    k.box(0.012, 0.022, 0.05, 0.03, -0.04, -0.02, GUN);
    k.post(0.01, 0.01, 0.022, 0.03, -0.03, 0.035, METAL, { rz: Math.PI / 2 });
    k.box(0.046, 0.05, 0.2, 0, -0.094, -0.03, GUN);
    k.box(0.034, 0.12, 0.062, 0, -0.165, -0.085, BLACK, { rx: 0.18 });
    k.box(0.032, 0.06, 0.058, 0, -0.245, -0.066, BLACK, { rx: 0.42 });
    k.box(0.038, 0.1, 0.046, 0, -0.145, 0.04, BLACK, { rx: -0.32 });
    trigger(k, -0.024, -0.098);
    k.tube(0.017, 0.017, 0.17, 0, -0.04, 0.17, GUN);
    k.box(0.042, 0.03, 0.16, 0, -0.03, 0.2, BLACK);
    k.box(0.04, 0.07, 0.04, 0, -0.07, 0.25, BLACK, { rx: -0.1 });
    k.box(0.044, 0.1, 0.02, 0, -0.07, 0.285, GUN);
    k.tube(0.031, 0.031, 0.25, 0, -0.045, -0.29, BLACK, { n: 8 });
    k.box(0.03, 0.012, 0.25, 0, -0.008, -0.29, GUN);
    for (let i = 0; i < 9; i++) k.box(0.034, 0.005, 0.01, 0, -0.002, -0.4 + i * 0.026, BLACK);
    for (const z of [-0.22, -0.29, -0.36]) for (const x of [-0.031, 0.031]) k.box(0.004, 0.012, 0.03, x, -0.045, z, GUN);
    k.tube(0.011, 0.011, 0.12, 0, -0.045, -0.47, METAL);
    k.box(0.018, 0.05, 0.022, 0, -0.012, -0.44, BLACK);
    k.box(0.004, 0.022, 0.004, 0, 0.02, -0.44, BLACK);
    for (const x of [-0.008, 0.008]) k.box(0.003, 0.02, 0.012, x, 0.015, -0.44, BLACK);
    k.tube(0.015, 0.015, 0.045, 0, -0.045, -0.555, BLACK, { n: 6 });
  },
  longshot(k) {
    k.box(0.054, 0.068, 0.36, 0, -0.08, -0.12, OLIVE);
    k.box(0.05, 0.02, 0.3, 0, -0.118, -0.14, OLIVE_DARK);
    k.box(0.044, 0.046, 0.21, 0, -0.04, -0.03, GUN);
    k.box(0.046, 0.05, 0.08, 0, -0.096, 0.08, OLIVE);
    k.box(0.04, 0.1, 0.045, 0, -0.14, 0.05, OLIVE, { rx: -0.15 });
    k.box(0.052, 0.03, 0.2, 0, -0.06, 0.2, OLIVE);
    k.box(0.052, 0.034, 0.22, 0, -0.145, 0.2, OLIVE, { rx: -0.08 });
    k.box(0.05, 0.11, 0.04, 0, -0.1, 0.29, OLIVE);
    k.box(0.054, 0.13, 0.022, 0, -0.1, 0.318, BLACK);
    k.box(0.054, 0.03, 0.12, 0, -0.033, 0.21, OLIVE_DARK);
    k.box(0.034, 0.07, 0.08, 0, -0.135, -0.05, BLACK);
    trigger(k, 0.004, -0.094);
    k.post(0.006, 0.006, 0.05, 0.035, -0.04, 0.05, METAL, { rz: Math.PI / 2, layer: 1 });
    k.ball(0.013, 0.063, -0.045, 0.05, BLACK, { layer: 1 });
    k.tube(0.015, 0.012, 0.44, 0, -0.045, -0.5, BLACK);
    k.tube(0.02, 0.02, 0.06, 0, -0.045, -0.73, BLACK, { n: 8 });
    for (const z of [-0.715, -0.735]) k.box(0.042, 0.006, 0.01, 0, -0.045, z, METAL);
    for (const x of [-0.016, 0.016]) k.tube(0.005, 0.005, 0.2, x, -0.122, -0.36, METAL, { n: 6 });
    k.tube(0.02, 0.02, 0.26, 0, 0.03, -0.02, BLACK, { n: 14 });
    k.tube(0.02, 0.032, 0.08, 0, 0.03, -0.19, BLACK, { n: 14 });
    k.tube(0.032, 0.032, 0.03, 0, 0.03, -0.245, BLACK, { n: 14 });
    k.tube(0.02, 0.026, 0.05, 0, 0.03, 0.135, BLACK, { n: 14 });
    k.tube(0.026, 0.026, 0.04, 0, 0.03, 0.175, GUN, { n: 14 });
    k.post(0.011, 0.011, 0.022, 0, 0.058, -0.03, GUN, { n: 10 });
    k.post(0.011, 0.011, 0.022, 0.028, 0.03, -0.03, GUN, { n: 10, rz: Math.PI / 2 });
    for (const z of [-0.1, 0.06]) {
      k.box(0.034, 0.05, 0.022, 0, -0.005, z, GUN);
      k.tube(0.025, 0.025, 0.022, 0, 0.03, z, GUN, { n: 14 });
    }
  },
  knife(k) {
    k.box(0.026, 0.032, 0.1, 0, -0.12, 0.02, BLACK, { rx: 0.12 });
    for (const z of [-0.01, 0.02, 0.05]) k.box(0.028, 0.034, 0.008, 0, -0.12, z, GUN, { rx: 0.12 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      k.box(0.026, 0.01, 0.016, 0, -0.112 + Math.cos(a) * 0.026, 0.1 + Math.sin(a) * 0.026, METAL, { rx: -a });
    }
    k.box(0.03, 0.04, 0.012, 0, -0.118, -0.034, METAL);
    for (let i = 0; i < 8; i++) {
      const t = i / 7, y = -0.108 + 0.07 * Math.sin(Math.PI * 0.8 * t) - 0.05 * t * t, z = -0.05 - 0.16 * t;
      const slope = 0.07 * Math.PI * 0.8 * Math.cos(Math.PI * 0.8 * t) - 0.1 * t;
      k.box(0.006 - t * 0.003, 0.032 - t * 0.022, 0.03, 0, y, z, i % 2 ? BLADE : EDGE, { rx: Math.atan2(slope, 0.16) });
    }
  },
  scatter(k) {
    k.box(0.06, 0.075, 0.22, 0, -0.05, -0.03, ORANGE);
    k.box(0.062, 0.014, 0.16, 0, -0.07, -0.03, NAVY);
    k.box(0.024, 0.01, 0.18, 0, -0.008, -0.03, NAVY);
    k.box(0.012, 0.012, 0.02, 0, -0.002, 0.04, BLACK);
    ring(k, 0.04, 0.036, 0.034, 0.006, 0.02);
    k.tube(0.026, 0.026, 0.36, 0, -0.038, -0.31, METAL, { n: 12 });
    k.tube(0.027, 0.034, 0.05, 0, -0.038, -0.505, NAVY, { n: 12 });
    k.box(0.006, 0.03, 0.008, 0, 0.0, -0.47, BLACK);
    k.ball(0.005, 0, 0.018, -0.47, GOLD, { w: 6, h: 4 });
    k.tube(0.017, 0.017, 0.3, 0, -0.082, -0.28, NAVY);
    k.tube(0.018, 0.018, 0.02, 0, -0.082, -0.43, ORANGE);
    k.box(0.064, 0.056, 0.14, 0, -0.076, -0.27, BLACK, { layer: 1 });
    for (let i = 0; i < 5; i++) k.box(0.068, 0.06, 0.01, 0, -0.076, -0.322 + i * 0.026, NAVY, { layer: 1 });
    k.box(0.044, 0.064, 0.15, 0, -0.1, 0.14, NAVY, { rx: 0.26 });
    k.box(0.048, 0.08, 0.02, 0, -0.122, 0.212, BLACK, { rx: 0.26 });
    k.box(0.042, 0.105, 0.052, 0, -0.125, 0.045, NAVY, { rx: -0.3 });
    k.box(0.046, 0.07, 0.036, 0, -0.13, 0.05, GRIP, { rx: -0.3 });
    trigger(k, 0.0, -0.094);
  },
  bow(k) {
    const WOOD = '#7a4a26', LIMB = '#1f2a44', STRING = '#e8e2d0';
    k.box(0.03, 0.2, 0.045, 0, -0.06, -0.46, WOOD);
    k.box(0.034, 0.07, 0.05, 0, -0.07, -0.455, GRIP);
    for (const s of [1, -1]) {
      k.box(0.022, 0.22, 0.012, 0, -0.06 + s * 0.2, -0.43, LIMB, { rx: s * 0.35 });
      k.box(0.02, 0.16, 0.01, 0, -0.06 + s * 0.38, -0.36, LIMB, { rx: s * 0.12 });
      k.box(0.024, 0.05, 0.012, 0, -0.06 + s * 0.47, -0.37, GOLD, { rx: -s * 0.5 });
      k.box(0.004, 0.5, 0.004, 0, -0.06 + s * 0.24, -0.3, STRING, { rx: -s * 0.12, layer: 1 });
    }
    k.tube(0.0045, 0.0045, 0.72, 0, -0.06, -0.62, '#d9cbb0', { layer: 1 });
    k.tube(0.001, 0.007, 0.03, 0, -0.06, -0.995, METAL, { layer: 1 });
    for (const r of [0, 2.1, 4.2]) k.box(0.002, 0.018, 0.05, 0, -0.06, -0.3, r ? TEAL : PINK, { rz: r, layer: 1 });
    k.box(0.012, 0.01, 0.012, 0, -0.06, -0.27, NAVY, { layer: 1 });
    k.box(0.004, 0.035, 0.004, -0.02, -0.02, -0.47, GOLD);
  },
};

export function weaponParts(spec) {
  const k = kit();
  MODELS[spec.id](k);
  return k.parts;
}
