import { TILE } from './tiledata.js';

/** Boot makes tiles this many ms a frame, so the loader keeps drawing. */
const SLICE_MS = 40;

/**
 * One kind of per-tile content, resident for the whole session (docs/STREAMING.md): the first update makes every
 * tile, nearest the focus first, and `ready` (which the game waits for before Play, so the warm-up uploads them all)
 * settles once they have all landed. After that update only shows the tiles whose square is within radius of the
 * focus and hides the rest: nothing is read, decoded, built or uploaded in play. load(i, j), when set, reads a tile (a
 * baked chunk) and resolves to what it made, or null to have build(i, j) make it here instead. Both return
 * { objects } (or null when the tile has nothing).
 */
export class TileLayer {
  constructor({ parent, keys, radius, load = null, build }) {
    this.parent = parent;
    this.keys = [...keys].map((k) => k.split('_').map(Number));
    this.radius = radius;
    this.load = load;
    this.build = build;
    this.tiles = [];
    this.todo = null;
    this.loading = 0;
    this.ready = new Promise((r) => { this.settle = r; });
  }

  static dist(i, j, x, z) {
    const x0 = i * TILE, z0 = j * TILE;
    const dx = Math.max(x0 - x, 0, x - x0 - TILE), dz = Math.max(z0 - z, 0, z - z0 - TILE);
    return Math.hypot(dx, dz);
  }

  update(focus) {
    const { x, z } = focus;
    if (!this.todo) this.start(x, z);
    if (this.settle) this.boot();
    for (const t of this.tiles) {
      const on = TileLayer.dist(t.i, t.j, x, z) <= this.radius;
      if (t.on === on) continue;
      t.on = on;
      for (const o of t.made.objects) o.visible = on;
    }
  }

  start(x, z) {
    const keys = [...this.keys].sort((a, b) => TileLayer.dist(a[0], a[1], x, z) - TileLayer.dist(b[0], b[1], x, z));
    this.todo = [];
    for (const [i, j] of keys) {
      const t = { i, j };
      if (!this.load) {
        this.todo.push(t);
        continue;
      }
      this.loading++;
      this.load(i, j).catch(() => null).then((made) => {
        this.loading--;
        if (made) this.land(t, made);
        else this.todo.push(t);
      });
    }
  }

  boot() {
    const end = performance.now() + SLICE_MS;
    while (this.todo.length && performance.now() <= end) {
      const t = this.todo.shift();
      this.land(t, this.build(t.i, t.j));
    }
    if (this.loading || this.todo.length) return;
    this.settle();
    this.settle = null;
  }

  land(t, made) {
    if (!made) return;
    t.made = made;
    t.on = true;
    for (const o of made.objects) this.parent.add(o);
    this.tiles.push(t);
  }
}
