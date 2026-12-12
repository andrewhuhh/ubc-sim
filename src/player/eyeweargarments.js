// Eyewear builders (AGA-566, drop 3): frames cut from flat outlines, on the head bone in front of the eyes. A lens is
// the piece's second colour as an opaque tint (no transparency, so nothing to sort); a mirror lens adds the lens
// effect (a sheen at glancing angles only, so it stays dark head-on), and the sport wrap's visor takes the piece's own effect, so an iridescent piece shimmers across the lens.
import * as THREE from 'three';
import { WEAR_FX } from '../render/wear.js';

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const EX = 0.052, EZ = 0.152;
/** A flat outline facing forward, mirrored for the left eye so its outer corner stays outside. */
const flat = (pts, sx, k, x, y, z) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([px, py]) => new THREE.Vector2(px * sx * k, py * k)))).translate(x, y, z);
/** The two arms back along the head, each joined to the front by a short hinge piece from `out` (the front's outer edge). */
export const arms = ({ add, B, hy }, o = {}, y = 0.022, out = 0.09) => {
  for (const sx of [-1, 1]) {
    add(box(0.006, 0.008, 0.14, sx * 0.146, hy + y, 0.085), B.head, o);
    const dx = 0.149 - out, len = Math.hypot(dx, 0.012);
    add(box(len, 0.008, 0.006, 0, 0, 0).rotateY(sx * Math.atan2(0.012, dx)).translate(sx * (out + dx / 2), hy + y, EZ - 0.006), B.head, o);
  }
};
/** Two lenses of one outline in a frame of the first colour, a bridge and the arms. */
function pair(k, pts, o = {}) {
  const { add, B, hy } = k, s = o.s ?? 1.25, rim = o.rim ?? 1.24, y = hy + (o.y ?? 0.012);
  for (const sx of [-1, 1]) {
    add(flat(pts, sx, s * rim, sx * EX, y, EZ), B.head);
    add(flat(pts, sx, s, sx * EX, y, EZ + 0.003), B.head, { col: 'c2', fx: o.mirror ? WEAR_FX.lens : 0 });
  }
  add(box(0.034, 0.007, 0.007, 0, y + (o.bridge ?? 0.006), EZ), B.head);
  arms(k, {}, (o.y ?? 0.012) + (o.arm ?? 0.01), EX + Math.max(...pts.map(([px]) => px)) * s * rim - 0.006);
}
const CAT = [[-0.027, -0.013], [0.02, -0.015], [0.033, -0.002], [0.05, 0.03], [0.022, 0.017], [-0.027, 0.012]];
const OVAL = Array.from({ length: 10 }, (_, i) => [Math.cos((i / 10) * Math.PI * 2) * 0.029, Math.sin((i / 10) * Math.PI * 2) * 0.017]);
const DROP = [[-0.028, 0.018], [0.032, 0.018], [0.035, 0.002], [0.022, -0.022], [0, -0.028], [-0.022, -0.016], [-0.03, 0]];
const HEART = [[0, -0.028], [0.026, -0.004], [0.034, 0.012], [0.028, 0.024], [0.014, 0.027], [0, 0.016], [-0.014, 0.027], [-0.028, 0.024], [-0.034, 0.012], [-0.026, -0.004]];

export const EYEWEAR_EYES = {
  /** Cat-eye frames: an upswept outer corner. */
  cateye: (k) => pair(k, CAT, { arm: 0.018 }),
  /** Small oval shades, low on the nose. */
  ovalshades: (k) => pair(k, OVAL, { s: 1.1, rim: 1.22, y: 0.008, bridge: 0.002 }),
  /** Aviators: teardrop lenses in a thin frame with a double bridge. */
  aviators: (k) => {
    pair(k, DROP, { rim: 1.12, bridge: 0.012, arm: 0.014, mirror: true });
    k.add(box(0.05, 0.005, 0.006, 0, k.hy + 0.03, EZ), k.B.head);
  },
  /** Sport wraps: one visor curved round the face under a brow bar. */
  sportwraps: (k) => {
    const { add, B, hy } = k, arc = (r, h, y, o) => add(new THREE.CylinderGeometry(r, r * 0.97, h, 10, 1, true, -1.25, 2.5).scale(1, 1, 1.04).translate(0, y, 0.002), B.head, o);
    arc(0.153, 0.046, hy + 0.01, { col: 'c2', fx: k.st.fx || 0 });
    arc(0.155, 0.012, hy + 0.037, { fx: 0 });
    add(box(0.022, 0.016, 0.01, 0, hy - 0.012, 0.158), B.head, { fx: 0 });
  },
  /** Heart shades: two heart lenses. */
  heartshades: (k) => pair(k, HEART, { rim: 1.2, y: 0.01, bridge: 0.008, arm: 0.014 }),
};
