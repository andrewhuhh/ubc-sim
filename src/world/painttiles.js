import * as THREE from 'three';
import { bake } from './furniture.js';
import { TILED } from './tiles.js';

const PREFETCH = 240, BUDGET_MS = 2, CHUNK = 64;

/** Stands in for terrain drape(t): with ?tiles=1 it records the polygons so the tile is draped later, a slice at a time. */
export const drapeLater = (t, drape) => (TILED ? { ops: [], poly(pts, normal, col) { this.ops.push(pts, normal, col); } } : drape(t));

const queue = [];
let booting = true;

/**
 * One merged mesh per tile of ground paint (t.p/n/c from drape) and small parts (t.parts, baked), hidden until shown.
 * Returns show(near): near(at, pad) says whether a tile's anchors (t.at) are in range, pad metres further out.
 * With ?tiles=1 a tile is built only once it comes within PREFETCH m of range, by pumpPaint at most BUDGET_MS a frame,
 * so it is normally ready before it shows; one reached faster than that (a teleport) appears a few frames late.
 */
export function paintTiles(tiles, { mat, name, group, own, drape }) {
  function* build(e) {
    const t = e.t, o = t.d.ops;
    if (o) {
      const d = drape(t);
      for (let i = 0; i < o.length; i += 3) {
        d.poly(o[i], o[i + 1], o[i + 2]);
        if (i % (CHUNK * 3) === 0) yield;
      }
      t.d = d;
    }
    yield;
    const props = t.parts?.length ? bake(t.parts) : null;
    e.t = null;
    if (!t.p.length && !props) return;
    yield;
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
    m.visible = e.show;
    m.userData.at = t.at;
    group.add(m);
    own?.objects.push(m);
    e.m = m;
  }
  const finish = (e) => {
    if (!e.job) e.job = build(e);
    while (!e.job.next().done);
  };
  const list = [];
  for (const t of tiles.values()) {
    const e = { t, m: null, at: t.at, job: null, show: false };
    if (!TILED) finish(e);
    if (e.m || TILED) list.push(e);
  }
  if (TILED) group.add(new THREE.Mesh(new THREE.BufferGeometry(), mat));
  return (near) => {
    for (const e of list) {
      e.show = near(e.at, 0);
      if (e.t && (e.show || near(e.at, PREFETCH)) && !e.job) {
        e.job = build(e);
        queue.push(e);
      }
      if (e.show && e.t && booting) finish(e);
      if (e.m) e.m.visible = e.show;
    }
  };
}

/**
 * Advance queued tile builds for up to BUDGET_MS, tiles already in range before those coming up. Call once a frame.
 * Until paintReady() every tile in range is built at once, since the game is still loading.
 */
export function pumpPaint() {
  if (!queue.length) return;
  const end = performance.now() + BUDGET_MS;
  queue.sort((a, b) => b.show - a.show);
  while (queue.length && performance.now() < end) if (queue[0].job.next().done) queue.shift();
}

/** The game is playable: from now on builds are sliced across frames. */
export function paintReady() {
  booting = false;
}
