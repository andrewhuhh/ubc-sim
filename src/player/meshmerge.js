// Merges an avatar's parts into one skinned geometry that keeps each primitive's index, so a vertex a primitive
// shares between triangles is stored once. Same attributes as garments.js mergeParts (which pieceModel and the baked
// thumbnails use, unindexed); buildBody (player/look.js) merges the body an avatar wears in the world with this one.
import * as THREE from 'three';
import { BONE_GROUP } from './garments.js';

/** The first face bone (player/avatar.js rig): bones from here on ride the head and take its paint group. */
export const FACE_BONE = BONE_GROUP.length;
const HEAD_GROUP = BONE_GROUP[4];

/** [geometry, bone index, colour, style?] parts as one indexed geometry; style is mergeParts' ({ c2, pat, sc, w, s, hem, fx }). */
export function mergeIndexed(parts) {
  let nv = 0, ni = 0;
  for (const [g] of parts) {
    nv += g.attributes.position.count;
    ni += g.index ? g.index.count : g.attributes.position.count;
  }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), col2 = new Float32Array(nv * 3);
  const idx = new Uint16Array(nv * 4), wgt = new Float32Array(nv * 4), part = new Float32Array(nv), pat = new Float32Array(nv * 2), wear = new Float32Array(nv * 4);
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const c = new THREE.Color(), c2 = new THREE.Color();
  let v = 0, k = 0;
  for (const [g, bone, hex, st] of parts) {
    const n = g.attributes.position.count, group = BONE_GROUP[bone] ?? HEAD_GROUP;
    c.set(hex);
    c2.set(st?.c2 ?? 0);
    pos.set(g.attributes.position.array, v * 3);
    nor.set(g.attributes.normal.array, v * 3);
    const cell = st?.gfx ?? -1, uv = cell >= 0 ? g.attributes.uv : null;
    for (let i = v; i < v + n; i++) {
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      col2[i * 3] = c2.r; col2[i * 3 + 1] = c2.g; col2[i * 3 + 2] = c2.b;
      idx[i * 4] = bone;
      wgt[i * 4] = 1;
      part[i] = group;
      if (uv) { pat[i * 2] = uv.getX(i - v); pat[i * 2 + 1] = 1 - uv.getY(i - v); } else { pat[i * 2] = st?.pat ?? 0; pat[i * 2 + 1] = st?.sc ?? 1; }
      wear[i * 4] = uv ? cell + 1 : 0; wear[i * 4 + 1] = st?.s ?? 0; wear[i * 4 + 2] = st?.hem ? 1 : 0; wear[i * 4 + 3] = st?.fx ?? 0;
    }
    if (g.index) for (let i = 0, a = g.index.array; i < a.length; i++) index[k++] = a[i] + v;
    else for (let i = 0; i < n; i++) index[k++] = v + i;
    v += n;
  }
  const out = new THREE.BufferGeometry();
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(wgt, 4));
  out.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
  out.setAttribute('aCol2', new THREE.BufferAttribute(col2, 3));
  out.setAttribute('aPat', new THREE.BufferAttribute(pat, 2));
  out.setAttribute('aWear', new THREE.BufferAttribute(wear, 4));
  return out;
}
