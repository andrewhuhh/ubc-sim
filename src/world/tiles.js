import { TILE } from './tiledata.js';

/** ?tiles=1: build the world's heavy meshes per 512 m tile around the player (docs/STREAMING.md). */
export const TILED = new URLSearchParams(location.search).get('tiles') === '1';

const BUDGET_MS = 3;

/**
 * One kind of per-tile content. build(i, j) makes tile (i, j)'s objects and returns { objects, dispose } (or null when
 * the tile has nothing). Tiles whose square comes within radius of the focus are built nearest first, a few ms a frame
 * (all at once on the first update, which runs while the game loads); tiles past radius + keep are disposed.
 */
export class TileLayer {
  constructor({ parent, keys, radius, keep = 128, build }) {
    this.parent = parent;
    this.keys = [...keys].map((k) => k.split('_').map(Number));
    this.radius = radius;
    this.keep = keep;
    this.build = build;
    this.live = new Map();
    this.first = true;
  }

  static dist(i, j, x, z) {
    const x0 = i * TILE, z0 = j * TILE;
    const dx = Math.max(x0 - x, 0, x - x0 - TILE), dz = Math.max(z0 - z, 0, z - z0 - TILE);
    return Math.hypot(dx, dz);
  }

  update(focus) {
    const { x, z } = focus;
    for (const [key, t] of this.live) {
      if (TileLayer.dist(t.i, t.j, x, z) <= this.radius + this.keep) continue;
      if (t.made) {
        for (const o of t.made.objects) this.parent.remove(o);
        t.made.dispose();
      }
      this.live.delete(key);
    }
    const todo = this.keys
      .filter(([i, j]) => !this.live.has(i + '_' + j) && TileLayer.dist(i, j, x, z) <= this.radius)
      .sort((a, b) => TileLayer.dist(a[0], a[1], x, z) - TileLayer.dist(b[0], b[1], x, z));
    const end = this.first ? Infinity : performance.now() + BUDGET_MS;
    this.first = false;
    for (const [i, j] of todo) {
      if (performance.now() > end) break;
      const made = this.build(i, j);
      if (made) for (const o of made.objects) this.parent.add(o);
      this.live.set(i + '_' + j, { i, j, made });
    }
  }
}
