// Contemporary fashion cuts (AGA-566, drop 2): new silhouettes in the shape player/garments.js builds with. Each
// takes the piece's kit (k.add, k.flesh for bare skin, k.B bones, k.D body dims, k.front) and draws in the piece's two
// colours, so every colourway, pattern and graphic works on them. Anyone can wear any of them.
import * as THREE from 'three';

const cyl = (rt, rb, h, seg, x, y, z, sz = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).scale(1, 1, sz).translate(x, y, z);
const ball = (r, ws, hs, x, y, z) => new THREE.SphereGeometry(r, ws, hs).translate(x, y, z);

/** Bare arms below a sleeve that ends at y (shoulder 1.42, wrist 0.89). */
function bareArm(k, i, ax, from) {
  const { B, flesh } = k;
  if (from > 1.16) flesh(cyl(0.047, 0.044, from - 1.14, 7, ax, (from + 1.14) / 2, 0), B.uppers[i]);
  flesh(ball(0.044, 6, 4, ax, 1.14, 0), B.elbows[i]);
  flesh(cyl(0.044, 0.038, 0.25, 7, ax, 1.015, 0), B.elbows[i]);
}

export const FASHION_TOPS = {
  /** Baby tee: fitted and cropped above the waist, with tight cap sleeves and a bare midriff. */
  babytee: (k) => {
    const { D, B, add, flesh } = k;
    k.sleeve = { kind: 'short' };
    add(cyl(D.chest - 0.006, D.waist + 0.004, 0.28, 8, 0, 1.35, 0, 0.66), B.chest);
    add(cyl(D.waist + 0.006, D.waist + 0.006, 0.022, 8, 0, 1.205, 0, 0.7, true), B.chest, { hem: true });
    flesh(cyl(D.waist - 0.002, D.waist - 0.008, 0.25, 8, 0, 1.1, 0, 0.7), B.spine);
    add(cyl(0.062, 0.07, 0.03, 8, 0, 1.5, 0, 0.95, true), B.chest, { hem: true });
    for (let i = 0; i < 2; i++) {
      const ax = (i ? 1 : -1) * D.sh;
      add(ball(0.063, 7, 5, ax, 1.42, 0), B.arms[i]);
      add(cyl(0.06, 0.056, 0.07, 7, ax, 1.385, 0), B.uppers[i]);
      add(cyl(0.057, 0.057, 0.02, 7, ax, 1.345, 0, 1, true), B.uppers[i], { hem: true });
      bareArm(k, i, ax, 1.35);
    }
  },
  /** Oversized boxy tee: wide dropped shoulders, sleeves to the elbow and a straight hem below the hip. */
  boxytee: (k) => {
    const { D, B, add } = k, w = D.chest + 0.028;
    k.sleeve = { kind: 'short' };
    k.grow = 0.03;
    k.deep = 0.71;
    add(cyl(w, w - 0.004, 0.28, 8, 0, 1.35, 0, 0.7), B.chest);
    add(cyl(w - 0.004, w - 0.006, 0.27, 8, 0, 1.085, 0, 0.72), B.spine);
    add(cyl(w - 0.004, w - 0.004, 0.025, 8, 0, 0.94, 0, 0.72, true), B.spine, { hem: true });
    add(cyl(0.07, 0.08, 0.03, 8, 0, 1.5, 0, 0.95, true), B.chest, { hem: true });
    for (let i = 0; i < 2; i++) {
      const ax = (i ? 1 : -1) * D.sh;
      add(ball(0.078, 7, 5, ax, 1.42, 0), B.arms[i]);
      add(cyl(0.078, 0.074, 0.24, 7, ax, 1.3, 0), B.uppers[i]);
      add(cyl(0.075, 0.075, 0.025, 7, ax, 1.175, 0, 1, true), B.uppers[i], { hem: true });
      bareArm(k, i, ax, 1.16);
    }
  },
};

/** Bare legs from the knee area down, for skirts. */
function bareLegs(k, top = 0.67) {
  const { D, B, flesh } = k;
  for (let i = 0; i < 2; i++) {
    const lx = (i ? 1 : -1) * D.hip;
    flesh(cyl(0.078, 0.064, 0.44, 8, lx, top, 0), B.legs[i]);
    flesh(ball(0.062, 6, 4, lx, 0.46, 0), B.shins[i]);
    flesh(cyl(0.06, 0.048, 0.38, 8, lx, 0.27, 0), B.shins[i]);
  }
}

export const FASHION_BOTTOMS = {
  /** Pleated tennis skirt: a short flared skirt of sixteen pleats, alternate pleats set in and shaded, under a waistband. */
  pleatskirt: (k) => {
    const { D, B, add } = k, n = 16, y0 = 0.985, y1 = 0.7, r0 = D.waist + 0.008, r1 = D.waist + 0.105;
    add(cyl(D.waist, D.waist + 0.006, 0.19, 8, 0, 0.905, 0, 0.74), B.hips);
    add(cyl(r0 + 0.004, r0 + 0.004, 0.035, 10, 0, y0, 0, 0.76, true), B.hips, { hem: true });
    const P = [], I = [];
    for (let j = 0; j <= n * 2; j++) {
      const a = (j / (n * 2)) * Math.PI * 2, out = j % 2 ? 0.014 : -0.008;
      P.push(Math.sin(a) * r0, y0 - 0.015, Math.cos(a) * r0 * 0.78, Math.sin(a) * (r1 + out), y1, Math.cos(a) * (r1 + out) * 0.84);
    }
    for (let j = 0; j < n * 2; j++) I.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 2, j * 2 + 1, j * 2 + 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(I);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    add(flat, B.hips);
    bareLegs(k);
  },
  /** Wide-leg jeans: a high waist and legs that widen from the hip to a broad hem that covers the shoe. */
  wideleg: (k) => {
    const { D, B, add } = k;
    add(cyl(D.waist + 0.004, D.waist + 0.012, 0.21, 8, 0, 0.915, 0, 0.76), B.hips);
    add(cyl(D.waist + 0.01, D.waist + 0.01, 0.035, 8, 0, 1.0, 0, 0.76, true), B.hips, { col: 'dark' });
    for (let i = 0; i < 2; i++) {
      const lx = (i ? 1 : -1) * D.hip;
      add(cyl(0.094, 0.102, 0.44, 8, lx, 0.67, 0), B.legs[i]);
      add(ball(0.1, 6, 4, lx, 0.46, 0), B.shins[i]);
      add(cyl(0.102, 0.118, 0.39, 8, lx, 0.265, 0), B.shins[i]);
      add(cyl(0.12, 0.12, 0.03, 8, lx, 0.075, 0, 1, true), B.shins[i], { hem: true });
    }
  },
};

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const WHITE = '#f4f2ec', PLAIN = { plain: true };

/** Fitted torso from the collar to the waistband. */
function fitted(k, { grow = 0, hem = true } = {}) {
  const { D, B, add } = k;
  add(cyl(D.waist + 0.012 + grow, D.waist + 0.002 + grow, 0.25, 8, 0, 1.1, 0, 0.72), B.spine);
  add(cyl(D.chest + grow, D.waist + 0.012 + grow, 0.28, 8, 0, 1.35, 0, 0.66), B.chest);
  if (hem) add(cyl(D.waist + 0.016 + grow, D.waist + 0.016 + grow, 0.04, 8, 0, 1.0, 0, 0.74, true), B.spine, { hem: true });
}

/** Long sleeves, r times the usual width, in the piece's cloth or option o. */
function longArms(k, r = 1, o = {}) {
  const { D, B, add } = k;
  k.sleeve = { kind: 'long' };
  for (let i = 0; i < 2; i++) {
    const ax = (i ? 1 : -1) * D.sh;
    add(ball(0.066 * r, 7, 5, ax, 1.42, 0), B.arms[i], o);
    add(cyl(0.058 * r, 0.05 * r, 0.28, 7, ax, 1.28, 0), B.uppers[i], o);
    add(ball(0.05 * r, 6, 4, ax, 1.14, 0), B.elbows[i], o);
    add(cyl(0.05 * r, 0.043 * r, 0.25, 7, ax, 1.015, 0), B.elbows[i], o);
    add(cyl(0.047 * r, 0.047 * r, 0.035, 7, ax, 0.905, 0, 1, true), B.elbows[i], { hem: true });
  }
}

/** Bare shoulders and arms. */
function bareArms(k) {
  const { D, B, flesh } = k;
  k.sleeve = { kind: 'none' };
  for (let i = 0; i < 2; i++) {
    const ax = (i ? 1 : -1) * D.sh;
    flesh(ball(0.064, 7, 5, ax, 1.42, 0), B.arms[i]);
    flesh(cyl(0.05, 0.044, 0.28, 7, ax, 1.28, 0), B.uppers[i]);
    bareArm(k, i, ax, 1.14);
  }
}

Object.assign(FASHION_TOPS, {
  /** Square-neck top: fitted, short puffed sleeves, and a wide square neckline that shows the collarbone. */
  squareneck: (k) => {
    const { D, B, add, flesh, front } = k;
    fitted(k);
    k.sleeve = { kind: 'short' };
    flesh(box(0.15, 0.075, 0.012, 0, 1.452, front + 0.004), B.chest);
    add(box(0.16, 0.012, 0.014, 0, 1.412, front + 0.005), B.chest, { hem: true });
    for (const sx of [-1, 1]) add(box(0.012, 0.085, 0.014, sx * 0.08, 1.452, front + 0.005), B.chest, { hem: true });
    for (let i = 0; i < 2; i++) {
      const ax = (i ? 1 : -1) * D.sh;
      add(ball(0.074, 7, 5, ax, 1.41, 0), B.arms[i]);
      add(cyl(0.058, 0.058, 0.02, 7, ax, 1.345, 0, 1, true), B.uppers[i], { hem: true });
      bareArm(k, i, ax, 1.35);
    }
  },
  /** Sweater vest: a sleeveless knit with a V neck and ribbed hem, over a white tee. */
  sweatervest: (k) => {
    const { D, B, add, front } = k;
    fitted(k, { grow: 0.006, hem: false });
    add(cyl(D.waist + 0.022, D.waist + 0.02, 0.05, 8, 0, 1.0, 0, 0.74), B.spine, { col: 'dark' });
    k.sleeve = { kind: 'short' };
    for (const sx of [-1, 1]) add(box(0.016, 0.11, 0.012, 0, 0, 0).rotateZ(sx * 0.42).translate(sx * 0.03, 1.45, front + 0.008), B.chest, { col: 'dark' });
    add(box(0.06, 0.06, 0.01, 0, 1.475, front + 0.004), B.chest, { col: WHITE });
    add(cyl(0.064, 0.072, 0.03, 8, 0, 1.5, 0, 0.95, true), B.chest, { col: WHITE });
    for (let i = 0; i < 2; i++) {
      const ax = (i ? 1 : -1) * D.sh;
      add(ball(0.066, 7, 5, ax, 1.42, 0), B.arms[i], { col: WHITE });
      add(cyl(0.064, 0.06, 0.14, 7, ax, 1.35, 0), B.uppers[i], { col: WHITE });
      bareArm(k, i, ax, 1.28);
    }
  },
  /** Cardigan: an open-front knit with ribbed edges and buttons, long loose sleeves, over a white tee. */
  cardigan: (k) => {
    const { D, B, add, front } = k, wz = D.waist * 0.72;
    fitted(k, { grow: 0.01 });
    longArms(k, 1.1);
    add(box(0.075, 0.27, 0.012, 0, 1.36, front + 0.012), B.chest, { col: WHITE });
    add(box(0.075, 0.25, 0.012, 0, 1.1, wz + 0.016), B.spine, { col: WHITE });
    for (const sx of [-1, 1]) {
      add(box(0.022, 0.28, 0.018, sx * 0.048, 1.36, front + 0.014), B.chest, { col: 'dark' });
      add(box(0.022, 0.26, 0.018, sx * 0.048, 1.1, wz + 0.018), B.spine, { col: 'dark' });
    }
    for (let j = 0; j < 3; j++) add(box(0.014, 0.014, 0.01, 0.048, 1.16 - j * 0.07, wz + 0.03), B.spine, { col: '#d9cfb8' });
  },
  /** Cropped puffer: a short padded jacket that ends above the waist: three baffles round the body with a rolled hem, a stand collar and baffled sleeves a size fatter than the arm, over a white tee. */
  puffercrop: (k) => {
    const { D, B, add } = k, c = D.chest;
    const tube = (pts, seg, x = 0, sz = 1) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg).scale(1, 1, sz).translate(x, 0, 0);
    k.sleeve = { kind: 'long' };
    add(cyl(D.waist + 0.008, D.waist + 0.002, 0.25, 8, 0, 1.1, 0, 0.72), B.spine, { col: WHITE });
    add(tube([[c - 0.01, 1.2], [c + 0.03, 1.212], [c + 0.042, 1.25], [c + 0.022, 1.3], [c + 0.04, 1.35], [c + 0.024, 1.4], [c + 0.038, 1.45], [c + 0.012, 1.5], [0.08, 1.52]], 8, 0, 0.72), B.chest);
    add(cyl(0.094, 0.09, 0.075, 8, 0, 1.545, 0, 0.95, true), B.chest);
    add(cyl(0.097, 0.097, 0.016, 8, 0, 1.585, 0, 0.95, true), B.chest, { hem: true });
    for (let i = 0; i < 2; i++) {
      const ax = (i ? 1 : -1) * D.sh;
      add(ball(0.08, 7, 5, ax, 1.42, 0), B.arms[i]);
      add(tube([[0.06, 1.14], [0.072, 1.19], [0.062, 1.24], [0.075, 1.29], [0.064, 1.34], [0.076, 1.39], [0.066, 1.43]], 7, ax), B.uppers[i]);
      add(ball(0.063, 6, 4, ax, 1.14, 0), B.elbows[i]);
      add(tube([[0.046, 0.9], [0.06, 0.93], [0.066, 0.98], [0.056, 1.03], [0.068, 1.085], [0.06, 1.14]], 7, ax), B.elbows[i]);
      add(cyl(0.05, 0.05, 0.03, 7, ax, 0.895, 0, 1, true), B.elbows[i], { hem: true });
    }
  },
  /** Belted trench: a long coat to the knee with lapels, a tied belt in the second colour and a back vent. */
  trench: (k) => {
    const { D, B, add, front } = k, w = D.waist + 0.02;
    fitted(k, { grow: 0.012, hem: false });
    longArms(k, 1.12);
    add(cyl(w + 0.012, w + 0.07, 0.5, 10, 0, 0.74, 0, 0.82, true), B.hips);
    add(cyl(w + 0.074, w + 0.074, 0.02, 10, 0, 0.49, 0, 0.82, true), B.hips, { hem: true });
    add(cyl(w + 0.016, w + 0.016, 0.045, 8, 0, 1.03, 0, 0.76), B.spine, { col: 'c2', plain: true });
    add(box(0.04, 0.055, 0.02, 0, 1.03, w * 0.76 + 0.016), B.spine, { col: 'dark' });
    add(box(0.028, 0.16, 0.014, 0.05, 0.94, w * 0.78 + 0.02), B.hips, { col: 'c2', plain: true });
    for (const sx of [-1, 1]) add(box(0.075, 0.15, 0.014, 0, 0, 0).rotateZ(sx * 0.32).translate(sx * 0.05, 1.42, front + 0.012), B.chest, { hem: true });
    add(cyl(0.082, 0.07, 0.05, 8, 0, 1.51, 0, 0.95, true), B.chest, { hem: true });
    for (let j = 0; j < 2; j++) for (const sx of [-1, 1]) add(box(0.016, 0.016, 0.01, sx * 0.045, 1.22 - j * 0.09, D.waist * 0.72 + 0.03), B.spine, { col: 'dark' });
    add(box(0.006, 0.3, 0.006, 0, 0.64, -(w + 0.05) * 0.82), B.hips, { col: 'dark' });
  },
  /** Slip dress: thin straps, a straight neckline and a bias-cut skirt to above the knee, with bare shoulders, arms and legs. */
  slipdress: (k) => {
    const { D, B, add, flesh, front } = k;
    add(cyl(D.waist + 0.008, D.waist + 0.002, 0.25, 8, 0, 1.1, 0, 0.72), B.spine);
    add(cyl(D.chest - 0.004, D.waist + 0.008, 0.2, 8, 0, 1.31, 0, 0.66), B.chest);
    flesh(cyl(D.chest - 0.008, D.chest - 0.004, 0.08, 8, 0, 1.45, 0, 0.66), B.chest);
    add(cyl(D.chest - 0.002, D.chest - 0.002, 0.014, 8, 0, 1.412, 0, 0.67, true), B.chest, { hem: true });
    for (const sx of [-1, 1]) {
      add(box(0.014, 0.1, 0.01, sx * 0.075, 1.46, front + 0.006), B.chest, { hem: true });
      add(box(0.014, 0.1, 0.01, sx * 0.075, 1.46, -D.chest * 0.66 - 0.002), B.chest, { hem: true });
    }
    add(cyl(D.waist + 0.004, D.waist + 0.012, 0.1, 8, 0, 0.94, 0, 0.76), B.hips);
    add(cyl(D.waist + 0.012, D.waist + 0.062, 0.36, 10, 0, 0.72, 0, 0.82, true), B.hips);
    add(cyl(D.waist + 0.064, D.waist + 0.064, 0.016, 10, 0, 0.54, 0, 0.82, true), B.hips, { hem: true });
    bareArms(k);
    bareLegs(k);
  },
});

Object.assign(FASHION_BOTTOMS, {
  /** Low-rise flares: slim through the thigh and opening from the knee into a wide bell over the shoe. */
  flares: (k) => {
    const { D, B, add } = k;
    add(cyl(D.waist, D.waist + 0.006, 0.17, 8, 0, 0.895, 0, 0.74), B.hips);
    add(cyl(D.waist + 0.006, D.waist + 0.006, 0.028, 8, 0, 0.972, 0, 0.75, true), B.hips, { col: 'dark' });
    for (let i = 0; i < 2; i++) {
      const lx = (i ? 1 : -1) * D.hip;
      add(cyl(0.084, 0.066, 0.44, 8, lx, 0.67, 0), B.legs[i]);
      add(ball(0.065, 6, 4, lx, 0.46, 0), B.shins[i]);
      add(cyl(0.064, 0.118, 0.39, 8, lx, 0.265, 0), B.shins[i]);
      add(cyl(0.12, 0.12, 0.025, 8, lx, 0.072, 0, 1, true), B.shins[i], { hem: true });
    }
  },
  /** Parachute pants: very loose legs gathered into a toggled cuff, with a drawcord waist and a thigh pocket. */
  parachute: (k) => {
    const { D, B, add } = k;
    add(cyl(D.waist + 0.006, D.waist + 0.016, 0.2, 8, 0, 0.91, 0, 0.78), B.hips);
    add(cyl(D.waist + 0.012, D.waist + 0.012, 0.035, 8, 0, 0.995, 0, 0.77, true), B.hips, { hem: true });
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, lx = sx * D.hip;
      add(cyl(0.104, 0.108, 0.44, 8, lx, 0.67, 0), B.legs[i]);
      add(ball(0.106, 6, 4, lx, 0.46, 0), B.shins[i]);
      add(cyl(0.106, 0.09, 0.3, 8, lx, 0.31, 0), B.shins[i]);
      add(cyl(0.09, 0.058, 0.07, 8, lx, 0.125, 0), B.shins[i]);
      add(cyl(0.06, 0.06, 0.03, 8, lx, 0.085, 0, 1, true), B.shins[i], { hem: true });
      add(box(0.02, 0.03, 0.02, lx + sx * 0.062, 0.1, 0.02), B.shins[i], { col: '#d9d6cf' });
      add(box(0.02, 0.13, 0.1, lx + sx * 0.108, 0.62, 0), B.legs[i], { col: 'dark' });
    }
    for (const sx of [-1, 1]) add(box(0.01, 0.07, 0.01, sx * 0.02, 0.96, (D.waist + 0.012) * 0.77 + 0.006), B.hips, { col: '#d9d6cf' });
  },
});

export const FASHION_SHOES = {
  /** Platform sneakers: a sneaker on a sole three times as thick. */
  platforms: (k, f, i) => {
    const { add, B } = k;
    add(box(0.118, 0.075, 0.25, f, 0.092, 0.045), B.feet[i]);
    add(box(0.126, 0.066, 0.268, f, 0.033, 0.045), B.feet[i], { col: WHITE });
    add(box(0.128, 0.012, 0.27, f, 0.03, 0.045), B.feet[i], { col: 'c2' });
    add(box(0.112, 0.045, 0.06, f, 0.085, 0.16), B.feet[i], { col: WHITE });
    add(box(0.045, 0.012, 0.1, f, 0.133, 0.06), B.feet[i], { col: WHITE });
  },
  /** Mary Janes: a low round-toed shoe with one strap over the instep and a small block heel, over a white sock. */
  maryjanes: (k, f, i) => {
    const { add, B } = k;
    add(box(0.112, 0.05, 0.245, f, 0.047, 0.045), B.feet[i]);
    add(box(0.116, 0.022, 0.25, f, 0.011, 0.045), B.feet[i], { col: 'dark' });
    add(box(0.09, 0.03, 0.09, f, 0.088, 0.0), B.feet[i], { col: WHITE });
    add(cyl(0.05, 0.048, 0.07, 8, f, 0.125, 0), B.shins[i], { col: WHITE });
    add(box(0.118, 0.02, 0.03, f, 0.082, 0.045), B.feet[i]);
    add(box(0.014, 0.014, 0.012, f + (i ? 1 : -1) * 0.06, 0.082, 0.045), B.feet[i], { col: '#d9d6cf' });
  },
  /** Chunky loafers: a low slip-on with a saddle strap, on a thick lug sole. */
  loafers: (k, f, i) => {
    const { add, B } = k;
    add(box(0.116, 0.055, 0.25, f, 0.078, 0.045), B.feet[i]);
    add(box(0.126, 0.05, 0.268, f, 0.025, 0.045), B.feet[i], { col: '#1d1d1f' });
    add(box(0.12, 0.02, 0.05, f, 0.108, 0.09), B.feet[i], { col: 'dark' });
    add(box(0.1, 0.012, 0.09, f, 0.106, 0.14), B.feet[i], { col: 'dark' });
  },
  /** Knee-high boots: a fitted shaft to just under the knee on a low block heel. */
  kneeboots: (k, f, i) => {
    const { add, B } = k;
    add(box(0.116, 0.09, 0.255, f, 0.06, 0.045), B.feet[i]);
    add(box(0.122, 0.03, 0.262, f, 0.015, 0.045), B.feet[i], { col: 'dark' });
    add(cyl(0.066, 0.058, 0.36, 8, f, 0.27, 0), B.shins[i]);
    add(cyl(0.068, 0.068, 0.02, 8, f, 0.445, 0, 1, true), B.shins[i], { hem: true });
  },
};

export const FASHION_BAGS = {
  /** Baguette bag: a small flat bag tucked under the arm on a short strap, with a flap and a clasp in the second colour. */
  baguette: ({ add, B, D }) => {
    const x = D.chest + 0.05;
    add(box(0.07, 0.11, 0.22, x, 1.2, 0.0), B.chest);
    add(box(0.074, 0.05, 0.224, x, 1.235, 0.0), B.chest, { col: 'dark' });
    add(box(0.012, 0.03, 0.04, x + 0.04, 1.215, 0.0), B.chest, { col: 'c2' });
    for (const z of [-0.09, 0.09]) add(box(0.014, 0.24, 0.014, 0, 0.12, 0).rotateZ(0.28).translate(x - 0.005, 1.25, z), B.chest, { col: 'c2' });
  },
};

export const FASHION_ACCS = {
  /** Hoops and a layered chain: a hoop at each ear and two chains of different lengths at the neck, all in the piece's metal. */
  hoopchain: ({ add, B, hy }) => {
    for (const sx of [-1, 1]) add(new THREE.TorusGeometry(0.028, 0.006, 3, 8).rotateY(Math.PI / 2).translate(sx * 0.15, hy - 0.06, 0.0), B.head, PLAIN);
    add(new THREE.TorusGeometry(0.078, 0.005, 3, 12).rotateX(Math.PI / 2 - 0.5).translate(0, 1.48, 0.016), B.chest, PLAIN);
    add(new THREE.TorusGeometry(0.094, 0.006, 3, 12).rotateX(Math.PI / 2 - 0.62).translate(0, 1.455, 0.026), B.chest, PLAIN);
  },
};
