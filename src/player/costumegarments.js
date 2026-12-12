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
