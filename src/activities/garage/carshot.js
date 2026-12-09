// A personal vehicle as a thumbnail shot for the baked sheets (tools/bake-thumbs.mjs): its body and glass in one paint,
// three-quarter front. Only the bake draws these; the Marketplace and the B picker show the baked cells.
import * as THREE from 'three';
import { TYPES, vehicleGeometry } from '../../world/vehicles.js';

const VIEW = { yaw: 0.7, elev: 0.2, pad: 0.62 };

/** { object, view } for render/dressroom.js Thumbs from a 'kind:paint' key, or null for an unknown kind. */
export function carShot(key) {
  const [kind, p] = key.split(':'), T = TYPES.find((t) => t.kind === kind);
  if (!T) return null;
  const { geo, glass } = vehicleGeometry(T, T.paints[+p || 0]), object = new THREE.Group();
  object.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 })));
  if (glass) object.add(new THREE.Mesh(glass, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.5, transparent: true, opacity: 0.5 })));
  return { object, view: VIEW };
}
