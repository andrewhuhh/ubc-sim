import * as THREE from 'three';
import { bake } from './furniture.js';
import { TILED } from './tiles.js';

const PREFETCH = 160;

/** Stands in for terrain drape(t): with ?tiles=1 it records the polygons so the tile is draped only when first shown. */
export const drapeLater = (t, drape) => (TILED ? { ops: [], poly(pts, normal, col) { this.ops.push(pts, normal, col); } } : drape(t));

/** Drape what drapeLater recorded onto t. */
export function drapeNow(t, drape) {
  const o = t.d.ops;
  if (!o) return;
  const d = drape(t);
  for (let i = 0; i < o.length; i += 3) d.poly(o[i], o[i + 1], o[i + 2]);
  t.d = d;
}

/**
 * One merged mesh per tile of ground paint (t.p/n/c from drape) and small parts (t.parts, baked), hidden until shown.
 * Returns show(near): near(at, pad) says whether a tile's anchors (t.at) are in range. With ?tiles=1 a tile is draped
 * and merged the first time it is shown, plus one tile a call within PREFETCH m of range.
 */
export function paintTiles(tiles, { mat, name, group, own, drape }) {
  const make = (t) => {
    drapeNow(t, drape);
    const props = t.parts.length ? bake(t.parts) : null;
    if (!t.p.length && !props) return null;
    const join = (arr, attr) => (props ? [...arr, ...props.attributes[attr].array] : arr);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(join(t.p, 'position'), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(join(t.n, 'normal'), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(join(t.c, 'color'), 3));
    g.computeBoundingSphere();
    props?.dispose();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.receiveShadow = true;
    m.visible = false;
    m.userData.at = t.at;
    group.add(m);
    own.objects.push(m);
    return m;
  };
  const list = [];
  for (const t of tiles.values()) {
    const m = TILED ? null : make(t);
    if (m || TILED) list.push({ t: TILED ? t : null, m, at: t.at });
  }
  if (TILED) group.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
  return (near) => {
    for (const e of list) {
      const show = near(e.at, 0);
      if (show && e.t) { e.m = make(e.t); e.t = null; }
      if (e.m) e.m.visible = show;
    }
    const soon = TILED && list.find((e) => e.t && near(e.at, PREFETCH));
    if (soon) { soon.m = make(soon.t); soon.t = null; }
  };
}
