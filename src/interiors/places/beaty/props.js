import * as THREE from 'three';
import { registerProps } from '../../interior-props.js';

// The Beaty museum's furniture and its landmark: the blue whale ("Big Blue", 25 m as hung, 26 m in life) as the atrium
// shows her in public photos: honey-tan bones with paler jaws and white discs between the vertebrae, hung on cables
// with no frame, head south toward the admission platform, mouth open with the jaw tips joined. Heights are metres over
// the entry level (Patkau section BB, photos from the walkway and the south platform); +z is toward the head.

const BONE = '#b8975f', DEEP = '#a5844f', JAW = '#d8c69e', DISC = '#ece7dc';
const Z = new THREE.Vector3(0, 0, 1);
const UNITS = new Map();

/** A unit box (0) or round bone (its segment count) along z from -0.5 to 0.5, without an index, made once. */
function unit(round) {
  if (!UNITS.has(round)) {
    const g = (round ? new THREE.CylinderGeometry(0.5, 0.5, 1, round).rotateX(Math.PI / 2) : new THREE.BoxGeometry(1, 1, 1)).toNonIndexed();
    UNITS.set(round, { p: g.attributes.position.array, n: g.attributes.normal.array });
  }
  return UNITS.get(round);
}

/**
 * A bone from a to b ([x, y, z]): a box along it tapering from w x h at a to w1 x h1 at b, or a round one (round: its
 * segment count) tapering from h across at a to w at b. Written straight from a unit shape, so each costs little.
 */
function seg(L, part, a, b, w, h, color, round = 0, w1 = w, h1 = h) {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
  if (len < 0.01) return;
  const q = new THREE.Quaternion().setFromUnitVectors(Z, d.normalize());
  const [x0, x1, y0, y1] = round ? [h, w, h, w] : [w, w1, h, h1];
  L.push(() => {
    const u = unit(round), pos = new Float32Array(u.p.length), nrm = new Float32Array(u.n.length), v = new THREE.Vector3();
    for (let i = 0; i < pos.length; i += 3) {
      const f = u.p[i + 2] + 0.5;
      v.set(u.p[i] * (x0 + (x1 - x0) * f), u.p[i + 1] * (y0 + (y1 - y0) * f), u.p[i + 2] * len).applyQuaternion(q);
      pos[i] = v.x; pos[i + 1] = v.y; pos[i + 2] = v.z;
      v.set(u.n[i], u.n[i + 1], u.n[i + 2]).applyQuaternion(q);
      nrm[i] = v.x; nrm[i + 1] = v.y; nrm[i + 2] = v.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    return part.made(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  });
}

const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The spine's height over the entry level at z: the tail low at the north end, the shoulders highest, down to the skull. */
const spineY = (z) => (z < 2 ? 3.8 - 0.00675 * (z - 2) ** 2 - 0.45 * smooth(-8, -12.4, z) : 3.8 - 0.03 * (z - 2) ** 2);

/** The whale's parts, one prop each so no single merge is large: the vertebrae in three runs, the ribs, the head. */
export const WHALE = ['beatyWhaleTail', 'beatyWhaleLoin', 'beatyWhaleBack', 'beatyWhaleRibs', 'beatyWhaleHead'];
const RUNS = [-Infinity, -6.5, -0.5, Infinity];

function whale(L, part, piece) {
  const line = (pts, w, h, color, round = 0) => {
    for (let i = 0; i + 1 < pts.length; i++) seg(L, part, pts[i], pts[i + 1], w * (1 - (0.35 * i) / pts.length), h * (1 - (0.35 * i) / pts.length), color, round);
  };
  // Vertebrae from the tail tip to the skull: centrum, white disc, spinous and transverse processes.
  for (let z = -12.4; z < 6.3 && piece < 3; z += 0.4) {
    if (z < RUNS[piece] || z >= RUNS[piece + 1]) continue;
    const y = spineY(z), r = 0.06 + 0.2 * smooth(-12.4, -3, z), dy = (spineY(z + 0.2) - spineY(z - 0.2)) / 0.4;
    seg(L, part, [0, y - dy * 0.15, z - 0.15], [0, y + dy * 0.15, z + 0.15], r * 2, r * 2, BONE, 6);
    seg(L, part, [0, y + dy * 0.18, z + 0.18], [0, y + dy * 0.21, z + 0.21], r * 2.04, r * 2.04, DISC, 6);
    const sp = 0.6 * smooth(-10.5, -3, z) * (1 - 0.35 * smooth(2, 6, z));
    if (sp > 0.05) seg(L, part, [0, y + r * 0.8, z - 0.02], [0, y + r * 0.8 + sp, z - 0.18], 0.06, 0.2, BONE);
    const tp = 0.85 * smooth(-10, -5, z) * (1 - smooth(-1, 2, z));
    if (tp > 0.08) seg(L, part, [-tp, y - 0.04, z], [tp, y - 0.04, z], 0.05, 0.22, BONE);
  }
  // Fifteen pairs of ribs from the chest's vertebrae, the front ones longest.
  for (let k = 0; k < 15 && piece === 3; k++) {
    const z = 4.6 - k * 0.42, y = spineY(z), f = 1 - k / 18, bottom = 0.2 + (1 - f) * 2.6;
    for (const sx of [-1, 1]) {
      line([[sx * 0.3, y - 0.05, z], [sx * 1.25 * f, y - 0.45, z - 0.15], [sx * 1.6 * f, (y + bottom) / 2 - 0.2, z - 0.35], [sx * 1.3 * f, bottom, z - 0.6]], 0.1, 0.07, BONE);
    }
  }
  // The skull, seen from above a broad arrowhead: the cranium widest at the back with its occipital crest, the orbits'
  // wings, the rostrum tapering and tilting up to its tip.
  if (piece !== 4) return;
  seg(L, part, [0, 2.8, 6.2], [0, 2.95, 8.0], 3.0, 0.75, BONE, 0, 2.4, 0.5);
  seg(L, part, [0, 3.25, 6.3], [0, 3.05, 7.7], 1.8, 0.7, DEEP, 0, 0.9, 0.25);
  for (const sx of [-1, 1]) seg(L, part, [sx * 1.2, 2.6, 7.2], [sx * 1.7, 2.45, 7.9], 0.5, 0.45, BONE, 0, 0.35, 0.3);
  seg(L, part, [0, 2.95, 8.0], [0, 3.55, 12.4], 2.4, 0.5, BONE, 0, 0.4, 0.18);
  seg(L, part, [0, 3.22, 8.0], [0, 3.66, 11.8], 0.3, 0.14, DEEP, 0, 0.12, 0.08);
  // The lower jaws: bowed out, dropped open, their tips joined under the rostrum's.
  for (const sx of [-1, 1]) {
    line([[sx * 1.45, 2.3, 7.3], [sx * 1.95, 1.4, 8.8], [sx * 1.9, 0.35, 10.2], [sx * 1.2, -0.5, 11.4], [sx * 0.1, -1.0, 12.1]], 0.3, 0.36, JAW, 8);
  }
  // The flippers: shoulder blade, arm and hand hanging down by the chest.
  for (const sx of [-1, 1]) {
    seg(L, part, [sx * 1.15, 3.1, 4.0], [sx * 1.35, 2.2, 4.5], 1.1, 0.07, BONE);
    line([[sx * 1.4, 2.1, 4.5], [sx * 1.75, 1.2, 4.9], [sx * 1.95, 0.2, 5.5], [sx * 2.05, -0.7, 6.2]], 0.32, 0.18, BONE);
  }
}

registerProps(
  {
    ...Object.fromEntries(WHALE.map((kind, i) => [kind, (L, { part }) => whale(L, { made: (g, color, x, y, z) => partMade(part, g, color, x, y, z) }, i)])),
    // The gift shop's open black shelving, stocked.
    beatyShelf: (L, { box }) => {
      box(L, 1.6, 1.5, 0.45, 0, 0, 0, '#1d1e20');
      const stock = ['#3f6b8a', '#c8553d', '#e0b84a', '#5f8a4a', '#d9d2c0', '#7a4a8a'];
      for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) box(L, 0.32, 0.26, 0.3, -0.57 + i * 0.38, 0.2 + r * 0.45, 0.05, stock[(r * 4 + i) % stock.length]);
    },
    // The admission and shop counter: dark casework with a pale top.
    beatyCounter: (L, { box }) => {
      box(L, 3.0, 1.0, 0.7, 0, 0, 0, '#232427');
      box(L, 3.1, 0.05, 0.8, 0, 1.0, 0, '#d9d6cf');
      box(L, 0.45, 0.3, 0.05, 0.8, 1.05, -0.15, '#2a2d31');
    },
  },
  { ...Object.fromEntries(WHALE.map((kind) => [kind, [1, 1, 0]])), beatyShelf: [1.6, 0.45, 1.5], beatyCounter: [3.1, 0.8, 1.05] },
);

/** interior-props.js's part() pushes a maker; seg() needs the made geometry itself, so this runs one at once. */
function partMade(part, g, color, x, y, z) {
  const list = [];
  part(list, g, color, x, y, z);
  return list[0]();
}
