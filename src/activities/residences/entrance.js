import * as THREE from 'three';
import { merge } from '../kit/clubkit.js';

/** The entrance frame and canopy on the facade. */
const FRAME_OUT = '#e8e4da', CANOPY = '#002145';

/** A unit's facade entrance (units.js front), a door `fw` m wide: a frame, a canopy and a shut glass door, merged in vertex colours, its wall face at z 0, out along +z. */
export function entranceGeometry(fw) {
  const ft = 0.06;
  return merge([
    [new THREE.BoxGeometry(0.14, 2.4, 0.2).translate(-fw / 2 - 0.07, 1.2, ft), FRAME_OUT], [new THREE.BoxGeometry(0.14, 2.4, 0.2).translate(fw / 2 + 0.07, 1.2, ft), FRAME_OUT],
    [new THREE.BoxGeometry(fw + 0.28, 0.16, 0.2).translate(0, 2.32, ft), FRAME_OUT], [new THREE.BoxGeometry(fw + 0.9, 0.12, 0.9).translate(0, 2.5, ft + 0.35), CANOPY], [new THREE.BoxGeometry(fw + 0.92, 0.04, 0.04).translate(0, 2.46, ft + 0.8), '#f2a900'],
    [new THREE.BoxGeometry(fw, 2.24, 0.04).translate(0, 1.12, ft - 0.04), '#26313a'], [new THREE.BoxGeometry(0.04, 0.3, 0.05).translate(fw / 2 - 0.12, 1.05, ft), '#9aa0a6'],
  ]);
}
