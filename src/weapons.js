import * as THREE from 'three';

const GOLD = '#f2a900', NAVY = '#1f2a44', METAL = '#3a404c', STEEL = '#6b7482', TANK = '#9fb4c8', TEAL = '#2ec4b6', PINK = '#ff2d6f', BLUE = '#0055b7', ORANGE = '#ff7a00', BLACK = '#15181f', GRIP = '#2a3550';

export const WEAPONS = [
  {
    id: 'marker', name: 'Marker', mode: 'auto', rate: 0.105, mag: 40, pods: 5, reload: 1.6,
    speed: 150, gravity: 1, drag: 0.06, size: 1, range: 170, adsFov: 38, kick: 0.55,
    spread: { hip: 0.01, ads: 0.0025, move: 0.0022, air: 0.014, bloom: 0.0013 },
    damage: 34, value: 1,
    muzzle: [0, -0.045, -0.555], sight: 0.03, grip: [0, -0.13, 0.02], fore: [0, -0.12, -0.245], trigger: [0, -0.104, -0.026],
    hip: [0.1, -0.085, -0.24], adsZ: -0.335,
  },
  {
    id: 'pistol', name: 'Pistol', mode: 'semi', rate: 0.085, mag: 12, pods: 6, reload: 1.05,
    speed: 125, gravity: 1, drag: 0.06, size: 0.9, range: 130, adsFov: 50, kick: 0.45,
    spread: { hip: 0.008, ads: 0.003, move: 0.0014, air: 0.01, bloom: 0.0024 },
    damage: 26, value: 0.8, cycle: { delay: 0, dur: 0.07, dist: 0.035 },
    muzzle: [0, -0.03, -0.215], sight: 0.006, grip: [0, -0.105, 0.012], fore: [-0.024, -0.13, 0.0], trigger: [0, -0.072, -0.042], cup: true,
    hip: [0.08, -0.07, -0.31], adsZ: -0.34,
  },
  {
    id: 'scatter', name: 'Scatter', mode: 'semi', rate: 0.72, mag: 6, pods: 5, reload: 1.9,
    speed: 95, gravity: 1, drag: 0.25, size: 0.72, range: 80, adsFov: 52, kick: 1.1,
    spread: { hip: 0.004, ads: 0.003, move: 0.0016, air: 0.01, bloom: 0.002 },
    pellets: 7, cone: { hip: 0.05, ads: 0.036 }, damage: 15, value: 0.4, cycle: { delay: 0.2, dur: 0.32, dist: 0.075 }, foreMoves: true,
    muzzle: [0, -0.038, -0.53], sight: 0.018, grip: [0, -0.125, 0.045], fore: [0, -0.098, -0.27], trigger: [0, -0.1, 0.0],
    hip: [0.1, -0.09, -0.22], adsZ: -0.32,
  },
  {
    id: 'longshot', name: 'Longshot', mode: 'charge', rate: 0.9, mag: 5, pods: 6, reload: 2.1, charge: 0.75,
    speed: 150, speedMax: 320, gravity: 0.7, drag: 0.03, size: 1, range: 320, adsFov: 9, kick: 0.9,
    spread: { hip: 0.014, ads: 0.0008, move: 0.003, air: 0.02, bloom: 0.002 },
    damage: 40, damageMax: 100, value: 1.2, valueMax: 3, cycle: { dist: 0.05 },
    muzzle: [0, -0.045, -0.74], sight: 0.03, grip: [0, -0.128, 0.05], fore: [0, -0.104, -0.23], trigger: [0, -0.1, 0.004],
    hip: [0.1, -0.088, -0.22], adsZ: -0.3,
  },
];

export const CLUB_WEAPONS = {
  bow: {
    id: 'bow', name: 'Recurve bow', mode: 'charge', rate: 0.75, mag: 6, pods: 0, reload: 0.5, charge: 1.1, quiet: true,
    speed: 26, speedMax: 58, range: 120, adsFov: 30, kick: 0.25,
    spread: { hip: 0.012, ads: 0.0012, move: 0.004, air: 0.02, bloom: 0 },
    cycle: { dist: 0.09 },
    muzzle: [0, -0.04, -0.9], sight: 0.04, grip: [0.0, -0.06, -0.24], fore: [-0.01, -0.12, -0.46], trigger: [0, -0.06, -0.24],
    hip: [0.06, -0.06, -0.12], adsZ: -0.2,
  },
  club: {
    id: 'club', name: 'Club pistol', mode: 'semi', rate: 0.12, mag: 10, pods: 3, reload: 1.5,
    range: 140, adsFov: 48, kick: 0.8,
    spread: { hip: 0.006, ads: 0.0015, move: 0.002, air: 0.01, bloom: 0.003 },
    cycle: { delay: 0, dur: 0.06, dist: 0.03 },
    muzzle: [0, -0.03, -0.215], sight: 0.006, grip: [0, -0.105, 0.012], fore: [-0.024, -0.13, 0.0], trigger: [0, -0.072, -0.042], cup: true,
    hip: [0.08, -0.07, -0.31], adsZ: -0.34,
  },
};

export const DEFAULT_WEAPON = WEAPONS[0];
const BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));
export const weaponById = (id) => BY_ID.get(id) || DEFAULT_WEAPON;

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
    k.box(0.056, 0.074, 0.28, 0, -0.052, -0.07, GOLD);
    k.box(0.06, 0.012, 0.2, 0, -0.072, -0.085, PINK);
    k.box(0.05, 0.01, 0.24, 0, -0.093, -0.08, NAVY);
    k.box(0.028, 0.012, 0.25, 0, -0.01, -0.08, NAVY);
    for (let i = 0; i < 6; i++) k.box(0.032, 0.005, 0.012, 0, -0.002, -0.18 + i * 0.04, METAL);
    k.box(0.03, 0.014, 0.06, 0, 0.002, -0.03, NAVY);
    for (const z of [-0.012, -0.048]) ring(k, z, 0.05, 0.042, 0.007, 0.03, NAVY);
    k.box(0.006, 0.006, 0.003, 0, 0.03, -0.05, PINK);
    k.tube(0.017, 0.017, 0.34, 0, -0.045, -0.37, METAL);
    k.tube(0.025, 0.025, 0.05, 0, -0.045, -0.22, NAVY);
    for (const z of [-0.41, -0.45, -0.49]) k.tube(0.0195, 0.0195, 0.008, 0, -0.045, z, NAVY);
    k.tube(0.021, 0.024, 0.035, 0, -0.045, -0.535, GOLD);
    k.tube(0.027, 0.027, 0.14, 0, -0.09, 0.13, TANK, { n: 12 });
    k.tube(0.023, 0.028, 0.025, 0, -0.09, 0.205, GOLD, { n: 12 });
    k.tube(0.019, 0.019, 0.04, 0, -0.088, 0.045, NAVY);
    k.post(0.009, 0.009, 0.014, 0.022, -0.072, 0.1, BLACK, { rz: -1.2 });
    k.box(0.042, 0.115, 0.054, 0, -0.135, 0.02, NAVY, { rx: -0.28 });
    k.box(0.046, 0.075, 0.036, 0, -0.14, 0.024, GRIP, { rx: -0.28 });
    trigger(k, -0.026, -0.098);
    k.box(0.036, 0.078, 0.046, 0, -0.118, -0.245, NAVY, { rx: 0.15 });
    for (const y of [-0.1, -0.12, -0.14]) k.box(0.039, 0.008, 0.04, 0, y, -0.247, GRIP, { rx: 0.15 });
    k.post(0.018, 0.02, 0.06, 0.042, -0.036, -0.06, NAVY, { rz: -0.6 });
    k.ball(0.062, 0.09, -0.012, -0.07, TEAL, { w: 10, h: 8, sx: 1, sy: 0.85, sz: 1.35, rz: -0.55 });
    k.ball(0.063, 0.09, -0.012, -0.07, NAVY, { w: 10, h: 3, sx: 0.98, sy: 0.18, sz: 1.37, rz: -0.55 });
    k.post(0.04, 0.042, 0.016, 0.117, 0.034, -0.07, NAVY, { rz: -0.55, n: 10 });
    for (const [x, y, z] of [[0.072, 0.024, -0.03], [0.1, 0.004, -0.115], [0.064, -0.024, -0.125], [0.11, 0.016, -0.03]]) k.ball(0.017, x, y, z, PINK, { w: 6, h: 4 });
  },
  pistol(k) {
    k.box(0.044, 0.034, 0.215, 0, -0.022, -0.078, NAVY, { layer: 1 });
    for (let i = 0; i < 4; i++) k.box(0.046, 0.026, 0.005, 0, -0.022, 0.01 - i * 0.011, METAL, { layer: 1 });
    for (const x of [-0.009, 0.009]) k.box(0.006, 0.01, 0.01, x, -0.001, 0.018, BLACK, { layer: 1 });
    k.box(0.005, 0.012, 0.008, 0, 0.0, -0.176, GOLD, { layer: 1 });
    k.box(0.04, 0.03, 0.19, 0, -0.054, -0.075, TEAL);
    k.box(0.03, 0.01, 0.07, 0, -0.073, -0.13, NAVY);
    k.tube(0.012, 0.012, 0.04, 0, -0.03, -0.195, METAL);
    k.tube(0.014, 0.014, 0.008, 0, -0.03, -0.211, GOLD);
    k.box(0.038, 0.115, 0.052, 0, -0.11, 0.014, NAVY, { rx: -0.22 });
    k.box(0.042, 0.075, 0.036, 0, -0.107, 0.012, GRIP, { rx: -0.22 });
    k.box(0.044, 0.014, 0.058, 0, -0.171, 0.028, PINK, { rx: -0.22 });
    trigger(k, -0.042, -0.066, 0.025);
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
  club(k) {
    k.box(0.042, 0.036, 0.215, 0, -0.022, -0.078, BLACK, { layer: 1 });
    for (let i = 0; i < 5; i++) k.box(0.044, 0.028, 0.004, 0, -0.022, 0.01 - i * 0.009, METAL, { layer: 1 });
    for (const x of [-0.009, 0.009]) k.box(0.006, 0.01, 0.01, x, -0.001, 0.018, BLACK, { layer: 1 });
    k.box(0.005, 0.012, 0.008, 0, 0.0, -0.176, '#e2e2e2', { layer: 1 });
    k.box(0.006, 0.016, 0.07, 0, -0.022, -0.12, STEEL, { layer: 1 });
    k.box(0.038, 0.026, 0.19, 0, -0.054, -0.075, '#2b2f36');
    k.box(0.028, 0.012, 0.06, 0, -0.072, -0.14, BLACK);
    k.tube(0.011, 0.011, 0.03, 0, -0.03, -0.198, METAL);
    k.box(0.036, 0.118, 0.05, 0, -0.11, 0.014, '#2b2f36', { rx: -0.2 });
    k.box(0.04, 0.08, 0.034, 0, -0.107, 0.012, BLACK, { rx: -0.2 });
    k.box(0.04, 0.012, 0.054, 0, -0.172, 0.028, METAL, { rx: -0.2 });
    trigger(k, -0.042, -0.066, 0.025);
  },
  longshot(k) {
    k.box(0.05, 0.07, 0.32, 0, -0.052, -0.05, BLUE);
    for (const x of [-0.026, 0.026]) k.box(0.004, 0.012, 0.22, x, -0.04, -0.06, GOLD);
    k.box(0.022, 0.012, 0.28, 0, -0.012, -0.07, NAVY);
    k.tube(0.014, 0.014, 0.5, 0, -0.045, -0.46, METAL);
    k.tube(0.022, 0.022, 0.2, 0, -0.045, -0.31, NAVY, { n: 8 });
    for (const z of [-0.23, -0.27, -0.31, -0.35, -0.39]) k.tube(0.0235, 0.0235, 0.008, 0, -0.045, z, GOLD, { n: 8 });
    k.tube(0.02, 0.02, 0.04, 0, -0.045, -0.72, GOLD);
    ring(k, 0.04, 0.064, 0.064, 0.01, 0.03);
    k.box(0.016, 0.02, 0.03, 0, -0.002, 0.04, NAVY);
    ring(k, -0.19, 0.05, 0.05, 0.006, 0.03);
    k.box(0.012, 0.02, 0.03, 0, -0.002, -0.19, NAVY);
    k.box(0.003, 0.016, 0.004, 0, 0.022, -0.19, GOLD);
    k.box(0.03, 0.01, 0.012, 0.038, -0.03, 0.03, METAL, { layer: 1 });
    k.ball(0.011, 0.056, -0.03, 0.03, GOLD, { layer: 1 });
    k.box(0.04, 0.055, 0.17, 0, -0.092, -0.215, NAVY);
    k.box(0.04, 0.07, 0.15, 0, -0.1, 0.15, NAVY, { rx: 0.2 });
    k.tube(0.02, 0.02, 0.1, 0.0, -0.088, 0.13, TANK, { n: 10, rx: 0.2 });
    k.box(0.044, 0.08, 0.02, 0, -0.118, 0.225, BLACK, { rx: 0.2 });
    k.box(0.042, 0.105, 0.052, 0, -0.128, 0.05, NAVY, { rx: -0.3 });
    k.box(0.046, 0.07, 0.036, 0, -0.133, 0.055, GRIP, { rx: -0.3 });
    trigger(k, 0.004, -0.094);
  },
};

export function weaponParts(spec) {
  const k = kit();
  MODELS[spec.id](k);
  return k.parts;
}
