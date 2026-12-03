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
