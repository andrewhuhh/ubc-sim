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
