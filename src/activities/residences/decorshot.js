// A decor piece (decordata.js) as a thumbnail shot for the baked sheets (tools/bake-thumbs.mjs): its boxes merged into one
// mesh, a wall piece on a patch of wall, bedding over a bed. Only the bake draws these; the game shows the baked cells.
import * as THREE from 'three';
import { DECOR_PIECE } from './decordata.js';
import { UNIT_PLANS } from './unitplan.js';
import { bedOf, pieceBoxes } from './decorfit.js';
import { merge } from '../kit/clubkit.js';

const WALL = '#e6e1d8';
/** Bedding's stand-in bed: Brock's, for its frame and pillow. */
const BED_PLAN = UNIT_PLANS.brock;
const VIEWS = { flat: { yaw: 0.45, elev: 0.75, pad: 1 }, wall: { yaw: 0.3, elev: 0.08 }, other: { yaw: 0.55, elev: 0.22 } };

const mesh = (boxes) => new THREE.Mesh(
  merge(boxes.map(([x, z, y, w, h, d, c]) => [new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, -z), c])),
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }),
);

/** The bed under bedding, and the bedding, about the bed's centre. */
function bedBoxes(piece) {
  const P = BED_PLAN, b = bedOf(P), near = ([s, t, y, w, h]) => Math.abs(s - b.s) < b.w / 2 + 0.05 && Math.abs(t - b.t) < b.d / 2 + 0.05 && y < 0.9 && h < 0.9;
  return [...P.boxes.filter(near), ...pieceBoxes(piece, P, { s: b.s, t: b.t, r: 0 })].map(([s, t, ...rest]) => [s - b.s, t - b.t, ...rest]);
}

/** { object, view } for render/dressroom.js Thumbs, or null for an unknown id. */
export function decorShot(id) {
  const p = DECOR_PIECE[id];
  if (!p) return null;
  if (p.kind === 'bed') return { object: mesh(bedBoxes(p)), view: VIEWS.other };
  const [w, d, h] = p.size, wall = p.kind === 'wall' ? [[0, d / 2 + 0.012, h / 2 - 0.25, w + 0.5, h + 0.5, 0.02, WALL]] : [];
  return { object: mesh([...p.boxes, ...wall]), view: VIEWS[p.kind] || VIEWS.other };
}
