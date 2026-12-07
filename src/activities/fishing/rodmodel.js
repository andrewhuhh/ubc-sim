import * as THREE from 'three';
import { merge } from '../kit/clubkit.js';

export const ROD_LEN = 2.4;

/** A rod as one vertex-coloured geometry, grip at the origin and tip at y = ROD_LEN. `fin` colours the blank and the winding: a species model (a mastered finish) or { back, fin }. */
export function rodGeometry(fin = null) {
  const cyl = (r0, r1, y0, y1, n = 7) => new THREE.CylinderGeometry(r1, r0, y1 - y0, n).translate(0, (y0 + y1) / 2, 0);
  return merge([
    [cyl(0.024, 0.024, -0.4, -0.36), '#1d1f23'],
    [cyl(0.021, 0.019, -0.36, 0.02), '#c79a62'],
    [cyl(0.016, 0.016, 0.02, 0.12), '#2b2f36'],
    [new THREE.BoxGeometry(0.012, 0.012, 0.06).translate(0, 0.06, 0.035), '#2b2f36'],
    [new THREE.CylinderGeometry(0.04, 0.04, 0.035, 10).rotateZ(Math.PI / 2).translate(0, 0.06, 0.075), '#9aa3ad'],
    [new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10).rotateZ(Math.PI / 2).translate(0.002, 0.06, 0.075), '#f2a900'],
    [cyl(0.013, 0.0035, 0.12, ROD_LEN, 6), fin?.back || '#1f3a5f'],
    [cyl(0.015, 0.015, 0.4, 0.43, 6), fin ? fin.fin || fin.spots || fin.belly || '#f2a900' : '#f2a900'],
    ...[0.55, 1.15, 1.75, 2.25].map((y, i) => [new THREE.BoxGeometry(0.006, 0.01, 0.03 - i * 0.005).translate(0, y, 0.018 - i * 0.002), '#9aa3ad']),
  ]);
}

/** A specialty rod's look (roddata.js colors). */
export const rodLook = (rod) => ({ back: rod.colors[0], fin: rod.colors[1] });

const hook = (y, x = 0, yaw = 0) => [new THREE.TorusGeometry(0.016, 0.0028, 4, 10, Math.PI * 1.3).rotateZ(Math.PI * 0.85).translate(0.006, 0, 0).rotateY(yaw).translate(x, y, 0), '#9aa3ad'];
const leader = (y0, y1, hex = '#c9ced3', x = 0) => [new THREE.CylinderGeometry(0.0025, 0.0025, y0 - y1, 4).translate(x, (y0 + y1) / 2, 0), hex];

/** A worm threaded on a hook whose bend is at `y`, the bait a missed bite or a thrown hook takes. */
const worm = (y, x = 0) => [new THREE.SphereGeometry(0.012, 6, 4).scale(1, 2.4, 1).translate(x + 0.012, y - 0.004, 0), '#c96f7a'];

/**
 * The end of a line, origin where the line ties on (a float's waterline): the starter's 'bobber' over a baited hook,
 * a specialty rod's tackle (roddata.js `tackle.lure`): a jig, the surf rod's pyramid 'sinker', the redline's bell 'lead'
 * on red braid, the glass rod's 'spoon', or the predator's 'livebait' (a baitfish free-lined on a bare leader).
 * `bait` false leaves the hook bare: the bait was stolen or thrown.
 */
export function lureGeometry(kind, bait = true) {
  const parts = lureParts(kind);
  return merge(bait ? [...parts.rig, ...parts.bait] : parts.rig);
}

function lureParts(kind) {
  switch (kind) {
    case 'jig':
      return {
        rig: [
          [new THREE.SphereGeometry(0.03, 10, 6).translate(0, -0.03, 0), '#f2a900'],
          [new THREE.SphereGeometry(0.008, 6, 4).translate(0.024, -0.024, 0.012), '#1d1f23'],
          [new THREE.ConeGeometry(0.032, 0.09, 10, 1, true).rotateX(Math.PI).translate(0, -0.095, 0), '#d8352a'],
          [new THREE.ConeGeometry(0.022, 0.07, 8, 1, true).rotateX(Math.PI).translate(0, -0.1, 0), '#2b2f36'],
          hook(-0.125),
        ],
        bait: [worm(-0.125)],
      };
    case 'sinker':
      return {
        rig: [
          leader(0, -0.05),
          [new THREE.TorusGeometry(0.008, 0.002, 4, 8).translate(0, -0.055, 0), '#c9ced3'],
          [new THREE.ConeGeometry(0.05, 0.08, 4).translate(0, -0.1, 0), '#7d858c'],
          [new THREE.CylinderGeometry(0.036, 0.036, 0.006, 4).translate(0, -0.143, 0), '#5d646b'],
          leader(-0.06, -0.2, '#e8e2d2'),
          hook(-0.215),
        ],
        bait: [worm(-0.215)],
      };
    case 'lead':
      return {
        rig: [
          leader(0, -0.12, '#b3202a'),
          [new THREE.CylinderGeometry(0.012, 0.032, 0.07, 10).translate(0, -0.155, 0), '#4f565d'],
          [new THREE.SphereGeometry(0.032, 10, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(0, -0.19, 0), '#4f565d'],
          [new THREE.BoxGeometry(0.04, 0.003, 0.003).translate(0.02, -0.06, 0), '#b3202a'],
          leader(-0.06, -0.12, '#b3202a', 0.04),
          hook(-0.125, 0.04),
        ],
        bait: [worm(-0.125, 0.04)],
      };
    case 'spoon':
      return {
        rig: [
          leader(0, -0.03),
          [new THREE.TorusGeometry(0.009, 0.0025, 4, 8).translate(0, -0.038, 0), '#c9ced3'],
          [new THREE.SphereGeometry(0.03, 10, 6).scale(0.85, 2, 0.25).translate(0, -0.1, 0), '#e3e7ea'],
          [new THREE.BoxGeometry(0.03, 0.05, 0.004).translate(0, -0.1, 0.008), '#c8102e'],
          [new THREE.SphereGeometry(0.006, 6, 4).translate(0, -0.075, 0.009), '#f2a900'],
          hook(-0.175),
          hook(-0.175, 0, Math.PI),
        ],
        bait: [worm(-0.175)],
      };
    case 'twin':
      return {
        rig: [
          leader(0, -0.06),
          [new THREE.SphereGeometry(0.014, 8, 6).translate(0, -0.07, 0), '#5d646b'],
          [new THREE.BoxGeometry(0.09, 0.004, 0.004).translate(0, -0.085, 0), '#c9ced3'],
          leader(-0.085, -0.17, '#e8e2d2', -0.045),
          leader(-0.085, -0.17, '#e8e2d2', 0.045),
          hook(-0.185, -0.045),
          hook(-0.185, 0.045, Math.PI),
        ],
        bait: [worm(-0.185, -0.045), worm(-0.185, 0.045)],
      };
    case 'grapnel':
      return {
        rig: [
          leader(0, -0.06, '#8a8f94'),
          [new THREE.TorusGeometry(0.01, 0.003, 4, 8).translate(0, -0.068, 0), '#6d747b'],
          [new THREE.CylinderGeometry(0.006, 0.006, 0.1, 6).translate(0, -0.125, 0), '#6d747b'],
          ...[0, 1, 2, 3].map((i) => [new THREE.TorusGeometry(0.026, 0.004, 4, 8, Math.PI * 0.6).rotateZ(Math.PI * 1.2).translate(0.022, -0.165, 0).rotateY((i * Math.PI) / 2), '#7d858c']),
        ],
        bait: [],
      };
    case 'livebait': {
      const fish = (g) => g.translate(0, 0.46 - 0.15, -0.075);
      return {
        rig: [leader(0, -0.1, '#e8e2d2'), hook(-0.115)],
        bait: [
          [fish(new THREE.SphereGeometry(0.05, 10, 6).scale(0.55, 0.65, 1.9).translate(0, -0.46, 0)), '#7f9aa3'],
          [fish(new THREE.SphereGeometry(0.05, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.5, 0.45, 1.8).translate(0, -0.465, 0)), '#e9ecef'],
          [fish(new THREE.ConeGeometry(0.035, 0.06, 4).rotateX(-Math.PI / 2).scale(0.3, 1, 1).translate(0, -0.46, -0.11)), '#5f7a80'],
          [fish(new THREE.SphereGeometry(0.008, 6, 4).translate(0.022, -0.45, 0.06)), '#1d1f23'],
        ],
      };
    }
    default:
      return {
        rig: [
          [new THREE.SphereGeometry(0.06, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), '#d8352a'],
          [new THREE.SphereGeometry(0.06, 10, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#f7f5ef'],
          [new THREE.CylinderGeometry(0.008, 0.008, 0.09, 5).translate(0, 0.09, 0), '#d8352a'],
          leader(-0.06, -0.3),
          hook(-0.315),
        ],
        bait: [worm(-0.315)],
      };
  }
}
