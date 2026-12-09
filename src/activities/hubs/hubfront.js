import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { HUBS } from '../../interiors/hubdata.js';

// The outside of a hub's doors while the hub opens as a realm (hubs.js): the building never opens in place, so its shell
// stays whole where the walk-in interior would hole it. Each door gets a stand-in on the shell's face: a dark metal frame
// round glass leaves, mullions and pulls. The leaves are the lobby seen through the glass, unlit and tinted by the hour
// (frontTint): slate by day, lit at night. Built once from HUBS, two merged meshes for every hub.

const C = { frame: '#2b2e31', lobby: '#f0dcb0', sheen: '#fff6e2', pull: '#b4bcc0' };
/** The leaves' tint by day; at night (glow 1) the lobby shows untinted. */
const DAY = new THREE.Color('#47596a'), NIGHT = new THREE.Color('#e2d8c4');
/** Door heights (m): the wide doors (over 3 m) and the rest. */
const TALL = 3.0, SHORT = 2.6;

function piece(list, color, w, h, d, x, y, z, ry, out) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(ry).setPosition(x + Math.sin(ry) * out, y, z + Math.cos(ry) * out));
  list.push(g);
}

function merge(list) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(list.reduce((t, g) => t + g.attributes[name].array.length, 0));
    let o = 0;
    for (const g of list) {
      arr.set(g.attributes[name].array, o);
      o += g.attributes[name].array.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  out.computeBoundingSphere();
  return out;
}

/** Tints the leaves for the hour: glow 0 (day) to 1 (night), as main.js's lighting gives it. */
export function frontTint(mats, glow) {
  mats.light.color.copy(DAY).lerp(NIGHT, Math.max(0, Math.min(1, glow)));
}

/** The stand-ins' materials: the frame (lit by the scene) and the leaves (unlit, tinted by frontTint). */
export function frontMaterials() {
  const light = new THREE.MeshBasicMaterial({ vertexColors: true });
  const body = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.3 }), { snow: false });
  body.userData.plain = light.userData.plain = true;
  return { body, light };
}

/** The door stand-ins of every hub in HUBS, in world space, as one group. */
export function hubFronts(mats) {
  const body = [], light = [];
  for (const hub of Object.values(HUBS)) {
    for (const d of hub.doors) {
      const H = d.w > 3 ? TALL : SHORT, y = hub.y, ry = Math.atan2(d.nx, d.nz), leaves = d.w > 3 ? 4 : 2;
      const at = (u) => [d.x + Math.cos(ry) * u, d.z - Math.sin(ry) * u];
      piece(light, C.lobby, d.w, H, 0.05, d.x, y + H / 2, d.z, ry, 0.04);
      piece(light, C.sheen, d.w - 0.1, 0.22, 0.02, d.x, y + H - 0.2, d.z, ry, 0.075);
      for (const side of [-1, 1]) {
        const [jx, jz] = at(side * (d.w / 2 + 0.06));
        piece(body, C.frame, 0.12, H + 0.12, 0.14, jx, y + (H + 0.12) / 2, jz, ry, 0.07);
      }
      piece(body, C.frame, d.w + 0.24, 0.12, 0.14, d.x, y + H + 0.06, d.z, ry, 0.07);
      piece(body, C.frame, d.w, 0.08, 0.1, d.x, y + H - 0.36, d.z, ry, 0.08);
      for (let k = 1; k < leaves; k++) {
        const u = -d.w / 2 + (k * d.w) / leaves, [mx, mz] = at(u);
        piece(body, C.frame, 0.06, H, 0.08, mx, y + H / 2, mz, ry, 0.06);
        if (k % 2) {
          for (const side of [-1, 1]) {
            const [px, pz] = at(u + side * 0.16);
            piece(body, C.pull, 0.03, 0.9, 0.03, px, y + 1.05, pz, ry, 0.12);
          }
        }
      }
    }
  }
  const group = new THREE.Group();
  group.name = 'hub fronts';
  if (body.length) group.add(new THREE.Mesh(merge(body), mats.body), new THREE.Mesh(merge(light), mats.light));
  return group;
}
