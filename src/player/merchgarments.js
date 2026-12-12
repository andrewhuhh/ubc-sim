// Campus merch garments (AGA-566): the Blue & Gold varsity jacket, the rowing half-zip, the pompom beanie and the
// convocation gown with its mortarboard. Builders in the shape player/garments.js uses: each takes the piece's kit
// (k.add(geometry, bone, { col, hem, plain }), k.B bones, k.D body dims, k.front, k.hy) and draws in the piece's two
// colours, so every colourway and pattern works on them. All lettering is our own block shapes: no crest, logo or
// mascot. player/garments.js adds them to its builders; tools/capture-garment.js draws them on an avatar.
import * as THREE from 'three';

const cyl = (rt, rb, h, seg, x, y, z, sz = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).scale(1, 1, sz).translate(x, y, z);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const ball = (r, ws, hs, x, y, z) => new THREE.SphereGeometry(r, ws, hs).translate(x, y, z);
const C2 = { col: 'c2', plain: true }, SNAP = '#ece8dc';

/** Long sleeves in one colour option, with a ribbed cuff: the cuff in the body colour's shade and `stripes` thin rings in the second colour. */
function arms(k, o, { r = 1, stripes = 0, cuff = 0.045 } = {}) {
  const { D, B, add } = k;
  k.sleeve = { kind: 'long', col: o.col === 'c2' ? k.st?.c2 : undefined };
  for (let i = 0; i < 2; i++) {
    const ax = (i ? 1 : -1) * D.sh;
    add(ball(0.068 * r, 7, 5, ax, 1.42, 0), B.arms[i], o);
    add(cyl(0.06 * r, 0.052 * r, 0.28, 7, ax, 1.28, 0), B.uppers[i], o);
    add(ball(0.052 * r, 6, 4, ax, 1.14, 0), B.elbows[i], o);
    add(cyl(0.052 * r, 0.046 * r, 0.25 - cuff, 7, ax, 1.015 + cuff / 2, 0), B.elbows[i], o);
    add(cyl(0.048, 0.046, cuff, 7, ax, 0.89 + cuff / 2, 0), B.elbows[i], { col: 'dark' });
    for (let s = 0; s < stripes; s++) add(cyl(0.0495, 0.0495, 0.008, 7, ax, 0.9 + (s + 0.5) * (cuff / (stripes + 0.5)), 0, 1, true), B.elbows[i], C2);
  }
}

/** The body of a top: waist and chest, and a ribbed hem band with `stripes` rings in the second colour. */
function body(k, { grow = 0, band = 0.06, stripes = 0 } = {}) {
  const { D, B, add } = k, w = D.waist + grow, c = D.chest + grow;
  add(cyl(w + 0.012, w + 0.004, 0.25 - band, 8, 0, 1.1 + band / 2, 0, 0.72), B.spine);
  add(cyl(c, w + 0.012, 0.28, 8, 0, 1.35, 0, 0.66), B.chest);
  add(cyl(w + 0.01, w + 0.006, band, 8, 0, 0.975 + band / 2, 0, 0.73), B.spine, { col: 'dark' });
  for (let s = 0; s < stripes; s++) add(cyl(w + 0.0125, w + 0.0115, 0.009, 8, 0, 0.985 + (s + 0.5) * (band / (stripes + 0.6)), 0, 0.73, true), B.spine, C2);
}

export const MERCH_TOPS = {
  /** Varsity jacket: body in the first colour, sleeves in the second, striped rib collar, cuffs and hem, snaps, and a chenille block letter. */
  varsity: (k) => {
    const { B, add, front, D } = k;
    body(k, { grow: 0.006, stripes: 2 });
    arms(k, C2, { r: 1.04, stripes: 0 });
    for (let i = 0; i < 2; i++) for (let s = 0; s < 2; s++) add(cyl(0.0495, 0.0495, 0.008, 7, (i ? 1 : -1) * D.sh, 0.902 + s * 0.018, 0, 1, true), B.elbows[i], { col: 'dark' });
    add(cyl(0.07, 0.082, 0.045, 8, 0, 1.502, 0, 0.95, true), B.chest, { col: 'dark' });
    for (const y of [1.492, 1.512]) add(cyl(0.0765 + (1.502 - y) * 0.27, 0.0765 + (1.502 - y) * 0.27, 0.008, 8, 0, y, 0, 0.95, true), B.chest, C2);
    for (let j = 0; j < 5; j++) add(box(0.016, 0.016, 0.006, 0, 0, 0).translate(0, 1.45 - j * 0.1, (j < 3 ? front + (j === 2 ? -0.012 : 0) : D.waist * 0.72 + 0.012) + 0.012), j < 3 ? B.chest : B.spine, { col: SNAP });
    add(box(0.004, 0.5, 0.004, 0, 1.25, front + 0.001), B.chest, { col: 'dark' });
    const z = front + 0.01, x = -0.092, y = 1.375;
    for (const [w, h, dx, dy] of [[0.02, 0.07, -0.027, 0.008], [0.02, 0.07, 0.027, 0.008], [0.074, 0.02, 0, -0.035]]) {
      add(box(w, h, 0.014, x + dx, y + dy, z), B.chest, C2);
    }
    for (const sx of [-1, 1]) add(box(0.012, 0.075, 0.014, sx * 0.105, 1.09, D.waist * 0.7 + 0.004).rotateZ(sx * -0.0), B.spine, C2);
  },
  /** Rowing half-zip: a fleece pullover with a tall stand collar, a zip to mid-chest, second-colour shoulders and a chest pocket. */
  halfzip: (k) => {
    const { B, add, front, D } = k;
    body(k, { grow: 0.004, band: 0.045 });
    arms(k, {}, { r: 1.02 });
    add(cyl(0.074, 0.084, 0.075, 8, 0, 1.515, 0, 0.95, true), B.chest);
    add(cyl(0.0745, 0.0745, 0.012, 8, 0, 1.549, 0, 0.95, true), B.chest, C2);
    for (const sx of [-1, 1]) add(box(0.09, 0.012, 0.15, sx * (D.chest * 0.62), 1.488, 0).rotateZ(0), B.chest, C2);
    for (let i = 0; i < 2; i++) add(ball(0.0705, 7, 5, (i ? 1 : -1) * D.sh, 1.425, 0), B.arms[i], C2);
    add(box(0.014, 0.2, 0.012, 0, 1.44, front + 0.008), B.chest, { col: '#d9d6cf' });
    add(box(0.02, 0.03, 0.016, 0, 1.335, front + 0.004), B.chest, { col: '#d9d6cf' });
    add(box(0.075, 0.06, 0.01, 0.085, 1.345, front - 0.004), B.chest, C2);
    add(box(0.075, 0.008, 0.013, 0.085, 1.372, front - 0.003), B.chest, { col: '#d9d6cf' });
  },
  /** Convocation gown: a long open robe with bell sleeves, a yoke and a hood lined in the second colour falling down the back. */
  gown: (k) => {
    const { B, add, front, D } = k, w = D.waist + 0.022;
    add(cyl(w + 0.004, w + 0.012, 0.25, 8, 0, 1.1, 0, 0.74), B.spine);
    add(cyl(D.chest + 0.012, w + 0.004, 0.28, 8, 0, 1.35, 0, 0.68), B.chest);
    add(cyl(w + 0.012, w + 0.075, 0.6, 10, 0, 0.675, 0, 0.82, true), B.hips);
    add(cyl(w + 0.079, w + 0.079, 0.02, 10, 0, 0.375, 0, 0.82, true), B.hips, { col: 'dark' });
    k.sleeve = { kind: 'long' };
    for (let i = 0; i < 2; i++) {
      const ax = (i ? 1 : -1) * D.sh;
      add(ball(0.072, 7, 5, ax, 1.42, 0), B.arms[i]);
      add(cyl(0.064, 0.07, 0.28, 7, ax, 1.28, 0), B.uppers[i]);
      add(ball(0.07, 6, 4, ax, 1.14, 0), B.elbows[i]);
      add(cyl(0.07, 0.095, 0.2, 7, ax, 1.04, 0, 1, true), B.elbows[i]);
      add(cyl(0.097, 0.097, 0.014, 7, ax, 0.94, 0, 1, true), B.elbows[i], C2);
    }
    for (const sx of [-1, 1]) add(box(0.045, 0.32, 0.012, 0, 0, 0).rotateZ(sx * 0.2).translate(sx * 0.045, 1.37, front + 0.014), B.chest, C2);
    add(cyl(0.075, 0.1, 0.04, 8, 0, 1.495, 0, 0.9, true), B.chest, C2);
    add(new THREE.ConeGeometry(0.085, 0.3, 4, 1).scale(1, 1, 0.25).rotateX(Math.PI).translate(0, 1.33, -(D.chest * 0.68 + 0.012)), B.chest, C2);
    add(box(0.004, 0.86, 0.004, 0, 0.82, w * 0.74 + 0.05), B.hips, { col: 'dark' });
  },
};

export const MERCH_HEADS = {
  /** Pompom beanie: the beanie's crown (same cover as HEADWEAR.beanie), a deep folded cuff with two stripes, and a pompom. */
  pompom: ({ add, B, hy }) => {
    add(new THREE.SphereGeometry(0.162, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.3, 1.06).translate(0, hy + 0.02, -0.005), B.head);
    add(cyl(0.169, 0.169, 0.075, 10, 0, hy + 0.05, -0.005, 1.06, true), B.head, { hem: true });
    for (const y of [0.036, 0.064]) add(cyl(0.1705, 0.1705, 0.011, 10, 0, hy + y, -0.005, 1.06, true), B.head, C2);
    add(new THREE.IcosahedronGeometry(0.052, 1).scale(1, 0.95, 1).translate(0, hy + 0.255, -0.005), B.head, C2);
  },
};

export const MERCH_EXTRAS = {
  /** Mortarboard: a skull cap, the square board and a tassel in the second colour. Needs HEADWEAR['extra:mortarboard'] (cut 0.05, r 0.14). */
  mortarboard: ({ add, B, hy }) => {
    add(new THREE.SphereGeometry(0.156, 10, 4, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(1, 0.95, 1.05).translate(0, hy + 0.05, -0.005), B.head);
    add(cyl(0.157, 0.157, 0.03, 10, 0, hy + 0.065, -0.005, 1.05, true), B.head, { col: 'dark' });
    add(box(0.34, 0.012, 0.34, 0, 0, 0).rotateY(Math.PI / 4).translate(0, hy + 0.2, -0.005), B.head);
    add(cyl(0.012, 0.012, 0.01, 6, 0, hy + 0.21, -0.005), B.head, C2);
    add(box(0.006, 0.006, 0.17, 0.085, hy + 0.208, -0.005).rotateY(Math.PI / 2 - 0.3), B.head, C2);
    add(box(0.008, 0.1, 0.008, 0.166, hy + 0.155, 0.044), B.head, C2);
    add(cyl(0.012, 0.016, 0.04, 5, 0.166, hy + 0.09, 0.044), B.head, C2);
  },
};

/** Homecoming pieces (the quest's reward scarf and its host's costume). */
export const HOMECOMING_ACCS = {
  /** Homecoming scarf: wrapped once, one end down the front and one down the back, wide stripes and fringed ends. */
  hcscarf: ({ add, B, front, D }) => {
    add(new THREE.TorusGeometry(0.098, 0.04, 5, 10).rotateX(Math.PI / 2).scale(1, 1.1, 1).translate(0, 1.512, 0), B.chest);
    for (const [x, z, y0, len, back] of [[0.055, front + 0.03, 1.47, 0.34, 0], [-0.05, -(D.chest * 0.66 + 0.03), 1.47, 0.26, 1]]) {
      const n = Math.round(len / 0.048);
      for (let i = 0; i < n; i++) add(box(0.085, len / n, 0.022, x, y0 - (i + 0.5) * (len / n), z + (back ? 0.012 : -0.012) * (i / n)), B.chest, i % 2 ? C2 : {});
      for (const dx of [-0.026, 0, 0.026]) add(box(0.014, 0.035, 0.012, x + dx, y0 - len - 0.0175, z + (back ? 0.012 : -0.012)), B.chest, C2);
    }
  },
};

export const HOMECOMING_TOPS = {
  /** Campus bird suit: a round feathered body with a pale belly, wing sleeves stepping down to three feather tips at the wrist, and a wide fan tail. An original bird: no logo, not the mascot. */
  birdsuit: (k) => {
    const { B, add, D } = k, w = D.waist + 0.03;
    add(cyl(w + 0.012, w + 0.004, 0.25, 8, 0, 1.1, 0, 0.82), B.spine);
    add(cyl(D.chest + 0.02, w + 0.012, 0.28, 8, 0, 1.35, 0, 0.76), B.chest);
    add(cyl(w + 0.004, w - 0.03, 0.1, 8, 0, 0.93, 0, 0.82), B.hips);
    add(new THREE.SphereGeometry(0.13, 8, 6).scale(1, 1.45, 0.4).translate(0, 1.2, w * 0.8 - 0.012), B.spine, C2);
    k.sleeve = { kind: 'long' };
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, ax = sx * D.sh, x = ax + sx * 0.03;
      add(ball(0.072, 7, 5, ax, 1.42, 0), B.arms[i]);
      add(cyl(0.062, 0.056, 0.28, 7, ax, 1.28, 0), B.uppers[i]);
      add(ball(0.056, 6, 4, ax, 1.14, 0), B.elbows[i]);
      add(cyl(0.056, 0.05, 0.25, 7, ax, 1.015, 0), B.elbows[i]);
      for (const [h, d, y, z] of [[0.26, 0.07, 1.29, -0.075], [0.2, 0.07, 1.31, -0.14]]) add(box(0.016, h, d, x, y, z), B.uppers[i], { col: 'dark' });
      for (const [h, d, y, z, c] of [[0.27, 0.06, 1.0, -0.05, 0], [0.2, 0.06, 1.03, -0.105, 1], [0.13, 0.055, 1.06, -0.155, 0]]) add(box(0.016, h, d, x, y, z), B.elbows[i], c ? C2 : { col: 'dark' });
    }
    for (const [a, c] of [[-0.9, 0], [-0.45, 1], [0, 0], [0.45, 1], [0.9, 0]]) add(box(0.1, 0.014, 0.34, 0, 0, -0.17).rotateX(0.85).rotateY(a).translate(0, 0.99, -w * 0.68), B.hips, c ? C2 : { col: 'dark' });
  },
};

export const HOMECOMING_EXTRAS = {
  /** Campus bird hood: a feathered hood round the face, a big gold beak out over the brow, two large costume eyes above the face, and a tall three-feather crest. Covers hair like a toque. */
  birdhood: ({ add, B, hy }) => {
    add(new THREE.SphereGeometry(0.172, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(1, 1.14, 1.08).rotateX(-0.5).translate(0, hy + 0.01, -0.004), B.head);
    add(new THREE.ConeGeometry(0.085, 0.24, 4, 1).scale(1.25, 1, 0.55).rotateX(Math.PI / 2 + 0.12).translate(0, hy + 0.125, 0.235), B.head, { col: '#f2a900' });
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.05, 8, 6).scale(1, 1.1, 0.6).translate(sx * 0.082, hy + 0.185, 0.118), B.head, { col: '#f6f1e3' });
      add(new THREE.SphereGeometry(0.024, 6, 5).scale(1, 1.1, 0.6).translate(sx * 0.078, hy + 0.18, 0.146), B.head, { col: '#16171c' });
    }
    for (const [dx, h, rz] of [[0, 0.24, 0], [-0.07, 0.19, 0.38], [0.07, 0.19, -0.38]]) add(box(0.075, h, 0.03, 0, h / 2, 0).rotateZ(rz).rotateX(-0.25).translate(dx, hy + 0.17, -0.03), B.head, { col: 'dark' });
    add(new THREE.TorusGeometry(0.105, 0.03, 4, 10, Math.PI).rotateX(-Math.PI / 2).translate(0, 1.5, -0.02), B.chest, { col: 'dark' });
  },
};
