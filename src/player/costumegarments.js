// Costume and effect pieces (AGA-566, drop 4): novelty headwear, the VR headset and the light-up wings. Builders in
// the shape player/garments.js uses. A part that lights up names the glow effect itself, so the piece's first colour
// can glow (a piece's own glow only lights its hems and second colour). All designs are our own.
import * as THREE from 'three';
import { WEAR_FX } from '../render/wear.js';

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** A flat blade along +x: narrow at the root, widest near the tip, with a slanted end. */
function blade(len, w) {
  const g = box(len, w, 0.012, len / 2, 0, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getX(i) / len;
    p.setY(i, p.getY(i) * (0.3 + 0.7 * t) + (p.getY(i) > 0 ? 0 : -w * 0.35 * t));
  }
  return g;
}
const GLOW = { fx: WEAR_FX.glow }, LIT = { col: 'c2', fx: WEAR_FX.glow }, OFF = { fx: 0 };

export const COSTUME_HEADS = {
  /** Cat ears: two upright ears with a second-colour inner on a thin band. Open: hair is untouched. */
  catears: ({ add, B, hy }) => {
    add(new THREE.TorusGeometry(0.15, 0.012, 4, 14, Math.PI).rotateY(Math.PI / 2).scale(1, 1.02, 1).translate(0, hy + 0.045, 0), B.head, OFF);
    for (const sx of [-1, 1]) {
      add(new THREE.ConeGeometry(0.058, 0.11, 4).scale(1, 1, 0.5).rotateZ(-sx * 0.32).translate(sx * 0.088, hy + 0.2, 0.005), B.head, OFF);
      add(new THREE.ConeGeometry(0.034, 0.07, 4).scale(1, 1, 0.5).rotateZ(-sx * 0.32).translate(sx * 0.085, hy + 0.19, 0.022), B.head, { col: 'c2', fx: 0 });
    }
  },
  /** Halo: a ring that floats above the head and glows. */
  halo: (k) => {
    const { add, B, hy } = k;
    k.lit = true;
    add(new THREE.TorusGeometry(0.105, 0.014, 5, 16).rotateX(Math.PI / 2 - 0.38).translate(0, hy + 0.3, -0.02), B.head, GLOW);
  },
  /** Horns: two tall horns that curve out and back in, the tips in the second colour, both glowing. */
  horns: (k) => {
    const { add, B, hy } = k;
    k.lit = true;
    for (const sx of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.02, 0.03, 0.08, 6).rotateZ(-sx * 0.75).translate(sx * 0.1, hy + 0.15, 0.03), B.head, GLOW);
      add(new THREE.CylinderGeometry(0.014, 0.02, 0.08, 6).rotateZ(-sx * 0.2).translate(sx * 0.134, hy + 0.212, 0.03), B.head, GLOW);
      add(new THREE.ConeGeometry(0.014, 0.08, 6).rotateZ(sx * 0.25).translate(sx * 0.132, hy + 0.288, 0.03), B.head, LIT);
    }
  },
};

export const COSTUME_EYES = {
  /** VR headset: a visor box across the eyes with a glowing strip, on a strap round the head. */
  vrheadset: (k) => {
    const { add, B, hy } = k;
    k.lit = true;
    add(box(0.21, 0.085, 0.07, 0, hy + 0.012, 0.165), B.head, OFF);
    add(box(0.17, 0.014, 0.006, 0, hy + 0.012, 0.202), B.head, LIT);
    add(new THREE.TorusGeometry(0.152, 0.014, 4, 16).rotateX(Math.PI / 2).scale(1, 1, 1.06).translate(0, hy + 0.02, 0.003), B.head, { col: 'dark', fx: 0 });
    add(new THREE.TorusGeometry(0.15, 0.012, 4, 10, Math.PI).rotateY(Math.PI / 2).scale(1, 1.04, 1.02).translate(0, hy + 0.02, 0), B.head, { col: 'dark', fx: 0 });
  },
};

export const COSTUME_BAGS = {
  /** Light-up wings: a small pack with three glowing blades each side, narrow at the pack and wide at the tip, the top one longest and swept up. */
  lightwings: (k) => {
    const { add, B, front } = k;
    k.lit = true;
    add(box(0.14, 0.2, 0.06, 0, 1.33, -0.175), B.chest, OFF);
    for (const sx of [-1, 1]) {
      add(box(0.03, 0.26, 0.018, sx * 0.07, 1.36, front), B.chest, { col: '#262b33', fx: 0 });
      for (const [len, w, a, y] of [[0.44, 0.13, 0.85, 1.4], [0.33, 0.12, 0.3, 1.36], [0.23, 0.1, -0.25, 1.32]]) add(blade(len, w).rotateZ(a).scale(sx, 1, 1).translate(sx * 0.05, y, -0.21), B.chest, LIT);
    }
  },
};

const cyl = (rt, rb, h, seg, x, y, z, sz = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).scale(1, 1, sz).translate(x, y, z);
const ball = (r, ws, hs, x, y, z) => new THREE.SphereGeometry(r, ws, hs).translate(x, y, z);
const C2 = { col: 'c2', plain: true };

/** The loose body and sleeves of a one-piece suit, with cuffs in the second colour. Returns the waist radius. */
function suit(k) {
    const { D, B, add } = k, w = D.waist + 0.024, c = D.chest + 0.02;
    add(cyl(w + 0.01, w + 0.006, 0.25, 8, 0, 1.1, 0, 0.78), B.spine);
    add(cyl(c, w + 0.01, 0.28, 8, 0, 1.35, 0, 0.72), B.chest);
    add(new THREE.TorusGeometry(0.1, 0.034, 4, 10).rotateX(Math.PI / 2).translate(0, 1.5, -0.01), B.chest);
    k.sleeve = { kind: 'long' };
    for (let i = 0; i < 2; i++) {
      const ax = (i ? 1 : -1) * D.sh;
      add(ball(0.074, 7, 5, ax, 1.42, 0), B.arms[i]);
      add(cyl(0.066, 0.06, 0.28, 7, ax, 1.28, 0), B.uppers[i]);
      add(ball(0.06, 6, 4, ax, 1.14, 0), B.elbows[i]);
      add(cyl(0.06, 0.056, 0.22, 7, ax, 1.03, 0), B.elbows[i]);
      add(cyl(0.054, 0.05, 0.04, 7, ax, 0.9, 0), B.elbows[i], C2);
    }
    return w;
}

/** Tops used only inside an outfit's parts. */
export const COSTUME_TOPS = {
  /** A onesie: one loose suit worn as an outfit's top and bottom, with a belly panel in the second colour. */
  onesie: (k) => {
    const w = suit(k);
    k.add(new THREE.SphereGeometry(0.12, 8, 5).scale(1, 1.4, 0.3).translate(0, 1.2, w * 0.78 - 0.005), k.B.spine, C2);
  },
  /** The Orbit Suit's body: the same loose suit with a small control box on the chest and a belt. */
  orbitsuit: (k) => {
    const w = suit(k);
    k.add(box(0.1, 0.07, 0.03, 0, 1.36, k.front + 0.06), k.B.chest, C2);
    k.add(box(0.03, 0.012, 0.034, -0.02, 1.37, k.front + 0.062), k.B.chest, { col: 'dark' });
    k.add(cyl(w + 0.014, w + 0.014, 0.04, 8, 0, 1.0, 0, 0.78, true), k.B.spine, C2);
  },
  /** Plume suit: a bird's body, with three rows of scalloped chest feathers in the second colour and a short forked tail. An original bird, not the Homecoming host's. */
  plumesuit: (k) => {
    const w = suit(k), { add, B, front } = k;
    for (let r = 0; r < 3; r++) for (let j = -1 + r * 0.5; j <= 1 - r * 0.5 + 1e-6; j += 1) add(new THREE.ConeGeometry(0.045, 0.075, 4).scale(1, 1, 0.3).rotateX(Math.PI).translate(j * 0.062, 1.42 - r * 0.075, front + 0.058 - r * 0.004), B.chest, C2);
    for (const sx of [-1, 1]) add(blade(0.26, 0.09).rotateZ(-Math.PI / 2).rotateX(-0.6).rotateY(sx * 0.3).translate(sx * 0.03, 0.97, -w * 0.72), B.hips, { col: 'dark' });
  },
};
export const COSTUME_BOTTOMS = {
  onesie: (k) => {
    const { D, B, add } = k;
    add(cyl(D.waist + 0.03, D.waist + 0.02, 0.2, 8, 0, 0.905, 0, 0.8), B.hips);
    for (let i = 0; i < 2; i++) {
      const lx = (i ? 1 : -1) * D.hip;
      add(cyl(0.098, 0.088, 0.44, 8, lx, 0.67, 0), B.legs[i]);
      add(ball(0.086, 6, 4, lx, 0.46, 0), B.shins[i]);
      add(cyl(0.086, 0.078, 0.33, 8, lx, 0.295, 0), B.shins[i]);
      add(cyl(0.07, 0.066, 0.05, 8, lx, 0.105, 0), B.shins[i], C2);
    }
  },
};

/** A hood up over the head: a dome on the head bone that hair tucks under (HEADWEAR, cut 0.045) and a drape round the back of the neck. Drawn with no body (a thumbnail), the hood is filled with a dark head shape so it does not read as a dome on a post. */
function hood(k, o = {}) {
  const { add, B, hy } = k;
  add(new THREE.SphereGeometry(0.176, 12, 5, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(1, 1.02, 1.08).translate(0, hy + 0.045, -0.005), B.head, o);
  add(new THREE.CylinderGeometry(0.2, 0.19, 0.27, 10, 1, true, Math.PI * 0.4, Math.PI * 1.2).scale(1, 1, 1.12).translate(0, hy - 0.085, -0.012), B.neck, o);
  add(new THREE.TorusGeometry(0.11, 0.035, 4, 10).rotateX(Math.PI / 2).translate(0, 1.51, -0.01), B.chest, o);
  if (k.solo) add(new THREE.SphereGeometry(0.15, 10, 7).scale(1, 1.08, 1.04).translate(0, hy, 0), B.head, { col: 'dark', fx: 0 });
}
/** A tail off the back of the hips: n segments from r0 to r1, dropping at `pitch`, coloured by `col(i)`. */
function tail(k, n, len, r0, r1, pitch, col) {
  const { add, B, D } = k, z0 = -(D.waist + 0.02) * 0.74;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, s = len / n;
    add(new THREE.CylinderGeometry(r0 + (r1 - r0) * t1, r0 + (r1 - r0) * t0, s * 1.04, 7).translate(0, s * (i + 0.5), 0).rotateX(-pitch).translate(0, 0.93, z0), B.hips, col(i));
  }
}

export const COSTUME_EXTRAS = {
  /** Raccoon hood: round ears with dark tips and a dark mask band over the brow. */
  raccoonhood: (k) => {
    const { add, B, hy } = k;
    hood(k);
    add(new THREE.CylinderGeometry(0.181, 0.181, 0.05, 12, 1, true, -1.15, 2.3).scale(1, 1, 1.08).translate(0, hy + 0.075, -0.005), B.head, C2);
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.05, 7, 5).scale(1, 1, 0.45).translate(sx * 0.1, hy + 0.215, 0), B.head);
      add(new THREE.SphereGeometry(0.03, 6, 4).scale(1, 1, 0.45).translate(sx * 0.1, hy + 0.22, 0.016), B.head, C2);
    }
  },
  /** Raccoon tail: a thick ringed tail. */
  raccoontail: (k) => tail(k, 6, 0.42, 0.05, 0.062, 2.2, (i) => (i % 2 ? C2 : {})),
  /** Bunny hood: two tall ears with a second-colour inner, one tipped over. */
  bunnyhood: (k) => {
    const { add, B, hy } = k;
    hood(k);
    for (const sx of [-1, 1]) {
      const lean = sx > 0 ? -0.5 : 0.12;
      add(new THREE.SphereGeometry(0.045, 6, 6).scale(1, 3.1, 0.5).translate(0, 0.13, 0).rotateZ(lean).translate(sx * 0.075, hy + 0.19, -0.01), B.head);
      add(new THREE.SphereGeometry(0.026, 5, 5).scale(1, 3.4, 0.4).translate(0, 0.13, 0.016).rotateZ(lean).translate(sx * 0.075, hy + 0.19, -0.01), B.head, C2);
    }
  },
  /** Bunny tail: a round pom. */
  bunnytail: ({ add, B, D }) => add(ball(0.065, 7, 5, 0, 0.94, -(D.waist + 0.02) * 0.74 - 0.045), B.hips, C2),
  /** Dino hood: the upper jaw juts out over the brow with a row of teeth, eyes on top, and plates down the crown. The face shows in the mouth. */
  dinohood: (k) => {
    const { add, B, hy } = k;
    hood(k);
    add(box(0.26, 0.12, 0.2, 0, hy + 0.15, 0.17), B.head);
    add(box(0.22, 0.085, 0.07, 0, hy + 0.165, 0.29), B.head);
    for (let i = 0; i < 5; i++) add(new THREE.ConeGeometry(0.018, 0.045, 4).rotateX(Math.PI).translate((i - 2) * 0.048, hy + 0.07, 0.25), B.head, { col: '#f6f1e3' });
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.036, 6, 5).translate(sx * 0.1, hy + 0.21, 0.13), B.head, { col: '#f6f1e3' });
      add(new THREE.SphereGeometry(0.018, 5, 4).translate(sx * 0.105, hy + 0.215, 0.158), B.head, { col: '#16171c' });
      add(new THREE.SphereGeometry(0.012, 4, 3).translate(sx * 0.045, hy + 0.21, 0.318), B.head, { col: 'dark' });
    }
    for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(0.035, 0.08, 4).scale(0.5, 1, 1).translate(0, 0.21, 0).rotateX(-0.2 - i * 0.42).translate(0, hy + 0.04, -0.005), B.head, C2);
  },
  /** Dino arms: two tiny arms held out from the chest. */
  dinoarms: ({ add, B, front }) => {
    for (const sx of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.026, 0.032, 0.1, 6).rotateX(Math.PI / 2 - 0.4).translate(sx * 0.085, 1.31, front + 0.055), B.chest);
      for (const dx of [-0.014, 0.014]) add(new THREE.ConeGeometry(0.01, 0.035, 4).rotateX(Math.PI / 2 - 0.4).translate(sx * 0.085 + dx, 1.335, front + 0.115), B.chest, { col: '#f6f1e3' });
    }
  },
  /** Dino tail: a thick tail that tapers to a point, with plates along the top. */
  dinotail: (k) => {
    const { add, B, D } = k, z0 = -(D.waist + 0.02) * 0.74;
    tail(k, 4, 0.42, 0.1, 0.012, 1.95, () => ({}));
    for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(0.035, 0.08, 4).scale(0.5, 1, 1).translate(0, 0.05 + 0.09 - i * 0.03, 0).rotateX(-0.4).translate(0, 0.9 - i * 0.04, z0 - 0.08 - i * 0.095), B.hips, C2);
  },
  /** Orbit helmet: a round helmet with a wide dark visor and a collar ring. */
  orbithelmet: (k) => {
    const { add, B, hy } = k;
    add(new THREE.SphereGeometry(0.215, 12, 7, 0, Math.PI * 2, 0, 2.05).scale(1, 1, 1.02).translate(0, hy + 0.02, 0), B.head, C2);
    add(new THREE.SphereGeometry(0.218, 10, 5, Math.PI / 2 - 0.95, 1.9, Math.PI * 0.3, Math.PI * 0.33).scale(1, 1, 1.03).translate(0, hy + 0.02, 0), B.head, { col: '#1c2433', fx: WEAR_FX.lens });
    add(new THREE.CylinderGeometry(0.19, 0.16, 0.09, 12, 1, true).translate(0, 1.545, 0), B.chest, C2);
    add(new THREE.TorusGeometry(0.16, 0.03, 4, 12).rotateX(Math.PI / 2).translate(0, 1.5, 0), B.chest);
  },
  /** Crested hood: a hood with one tall pointed crest swept back, a short second-colour beak over the brow and a dark mask round the face opening. */
  crestedhood: (k) => {
    const { add, B, hy } = k;
    hood(k);
    add(new THREE.ConeGeometry(0.075, 0.3, 4).scale(0.45, 1, 1).translate(0, 0.15, 0).rotateX(-0.7).translate(0, hy + 0.17, -0.02), B.head);
    add(new THREE.ConeGeometry(0.05, 0.2, 4).scale(0.45, 1, 1).translate(0, 0.1, 0).rotateX(-1.15).translate(0, hy + 0.14, -0.08), B.head, { col: 'dark' });
    add(new THREE.ConeGeometry(0.04, 0.09, 4).scale(1.1, 1, 0.7).rotateX(Math.PI / 2 + 0.5).translate(0, hy + 0.085, 0.2), B.head, C2);
    add(new THREE.CylinderGeometry(0.182, 0.182, 0.034, 12, 1, true, -1.0, 2.0).scale(1, 1, 1.08).translate(0, hy + 0.062, -0.005), B.head, { col: '#16171c' });
  },
  /** Wing cape: long feathers hanging off each arm from shoulder to wrist, longest at the elbow, tipped in the second colour. */
  wingcape: ({ add, B, D }) => {
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, ax = sx * D.sh;
      for (const [y, len, bone, c] of [[1.38, 0.2, B.uppers[i], 0], [1.29, 0.27, B.uppers[i], 1], [1.2, 0.32, B.uppers[i], 0], [1.09, 0.3, B.elbows[i], 1], [1.0, 0.24, B.elbows[i], 0], [0.93, 0.17, B.elbows[i], 1]]) add(blade(len, 0.085).rotateY(Math.PI / 2).scale(sx, 1, 1).rotateX(-0.25).translate(ax + sx * 0.035, y, -0.04), bone, c ? C2 : {});
    }
  },
  /** Orbit pack: a life-support pack with two tanks. */
  orbitpack: ({ add, B }) => {
    add(box(0.24, 0.3, 0.1, 0, 1.3, -0.2), B.chest, C2);
    for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.24, 6).translate(sx * 0.07, 1.3, -0.265), B.chest);
  },
};
