import { TILE } from './tiledata.js';

const BUDGET_MS = 3;

/**
 * One kind of per-tile content, streamed by distance (docs/STREAMING.md). Tiles whose square comes within radius of
 * the focus are made nearest first and tiles past radius + keep are disposed. load(i, j), when set, reads a tile
 * (a baked chunk) and resolves to what it made, or null to have build(i, j) make it here instead; build runs a few ms
 * a frame. Both return { objects, dispose } (or null when the tile has nothing). Until the first window has landed
 * (`ready`, which the game waits for before Play) builds run unbudgeted.
 */
export class TileLayer {
  constructor({ parent, keys, radius, keep = 128, load = null, build }) {
    this.parent = parent;
    this.keys = [...keys].map((k) => k.split('_').map(Number));
    this.radius = radius;
    this.keep = keep;
    this.load = load;
    this.build = build;
    this.live = new Map();
    this.todo = [];
    this.loading = 0;
    this.booting = true;
    this.ready = new Promise((r) => { this.settle = r; });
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
      t.gone = true;
      this.live.delete(key);
    }
    for (const [i, j] of this.keys) {
      const key = i + '_' + j;
      if (this.live.has(key) || TileLayer.dist(i, j, x, z) > this.radius) continue;
      const t = { i, j, made: null, gone: false };
      this.live.set(key, t);
      if (!this.load) {
        this.todo.push(t);
        continue;
      }
      this.loading++;
      this.load(i, j).catch(() => null).then((made) => {
        this.loading--;
        if (made) this.land(t, made);
        else if (!t.gone) this.todo.push(t);
      });
    }
    this.todo = this.todo.filter((t) => !t.gone).sort((a, b) => TileLayer.dist(a.i, a.j, x, z) - TileLayer.dist(b.i, b.j, x, z));
    const end = this.booting ? Infinity : performance.now() + BUDGET_MS;
    while (this.todo.length && performance.now() <= end) {
      const t = this.todo.shift();
      this.land(t, this.build(t.i, t.j));
    }
    if (this.booting && !this.loading && !this.todo.length) {
      this.booting = false;
      this.settle();
    }
  }

  land(t, made) {
    if (!made) return;
    if (t.gone) return made.dispose();
    t.made = made;
    for (const o of made.objects) this.parent.add(o);
  }
}
