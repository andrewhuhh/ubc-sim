import * as THREE from 'three';
import { TILE } from './tiledata.js';
import { until } from '../core/framebudget.js';
import { liveCanvas } from '../render/canvasart.js';

const SPAN = 3;
/** Painting a frame (ms, within the frame budget, core/framebudget.js) and uploading a frame (bytes), once the texture is on the GPU. */
const PAINT_MS = 0.75, UPLOAD_BYTES = 256 << 10;
const slot = (i) => ((i % SPAN) + SPAN) % SPAN;

/** Several NearCovers (the ground cover and the grass mask) settled and asked together. */
export const nearCovers = (list) => ({
  settle: (focus) => list.forEach((c) => c.settle(focus)),
  holds: (x, z, r) => list.every((c) => c.holds(x, z, r)),
});

/**
 * A full-resolution map texture (ground cover) for the 3x3 tiles around the player. Each tile paints into slot (i mod 3,
 * j mod 3) of one canvas, so the texture repeats every 3 tiles and moving one tile repaints only the tiles that entered.
 * The shader samples it (uNearMap at world xz times uNearScale) inside uNearWin only, which shrinks to the tiles that
 * stay while the others repaint (to nothing on a teleport, where the whole-map cover shows). `draw(i, j)` returns tile
 * (i, j)'s paint steps, each `(g, tx, tz, scale)` drawing a little of it; set it before the first update. Once the
 * texture is on the GPU, steps run PAINT_MS a frame and a repainted slot goes up in strips of at most UPLOAD_BYTES
 * (texSubImage2D through renderer.copyTextureToTexture), the mipmaps rebuilt with the last strip, so the whole canvas
 * is never uploaded again. `tex` sets texture options.
 */
export class NearCover {
  constructor(scale, tex, renderer) {
    this.scale = scale;
    this.px = TILE * scale;
    this.renderer = renderer;
    const cv = Object.assign(document.createElement('canvas'), { width: this.px * SPAN, height: this.px * SPAN });
    this.g = cv.getContext('2d');
    const map = liveCanvas(new THREE.CanvasTexture(cv));
    Object.assign(map, { flipY: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }, tex);
    map.onUpdate = () => { this.live = true; };
    this.source = new THREE.Texture(cv);
    this.uniforms = { uNearMap: { value: map }, uNearWin: { value: new THREE.Vector4() }, uNearScale: { value: 1 / (TILE * SPAN) } };
    this.slots = new Array(SPAN * SPAN).fill(null);
    this.center = null;
    this.live = false;
    this.todo = [];
    this.tile = null;
    this.strips = [];
    this.draw = null;
  }

  update(focus) {
    const ci = Math.floor(focus.x / TILE), cj = Math.floor(focus.z / TILE);
    const win = this.uniforms.uNearWin.value;
    if (!this.center || this.center[0] !== ci || this.center[1] !== cj) {
      this.center = [ci, cj];
      this.end();
      const want = new Set();
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) want.add(i + '_' + j);
      this.strips = this.strips.filter((s) => want.has(s[3]));
      const going = new Set(this.strips.map((s) => s[3]));
      this.todo = [];
      for (const key of want) {
        const [i, j] = key.split('_').map(Number), k = slot(i) * SPAN + slot(j);
        if (this.slots[k] === key || going.has(key)) continue;
        this.slots[k] = null;
        this.todo.push([i, j]);
      }
      win.set(Math.max(win.x, (ci - 1) * TILE), Math.max(win.y, (cj - 1) * TILE), Math.min(win.z, (ci + 2) * TILE), Math.min(win.w, (cj + 2) * TILE));
      if (win.x >= win.z || win.y >= win.w) win.set(0, 0, 0, 0);
    } else if (!this.todo.length && !this.tile && !this.strips.length) return;
    if (!this.live) {
      while (this.todo.length || this.tile) this.paint(Infinity);
      this.uniforms.uNearMap.value.needsUpdate = true;
    } else {
      this.paint(until(PAINT_MS));
      if (this.todo.length || this.tile) return;
      if (this.strips.length) return this.upload();
    }
    win.set((ci - 1) * TILE, (cj - 1) * TILE, (ci + 2) * TILE, (cj + 2) * TILE);
  }

  /** Runs paint steps until `end` (a performance.now time), starting tiles from todo as they finish. */
  paint(end) {
    const { g, px, scale } = this;
    do {
      if (!this.tile) {
        if (!this.todo.length) return;
        const [i, j] = this.todo.pop(), x0 = slot(i) * px, z0 = slot(j) * px;
        g.save();
        g.clearRect(x0, z0, px, px);
        g.beginPath();
        g.rect(x0, z0, px, px);
        g.clip();
        this.tile = { i, j, x0, z0, steps: this.draw(i, j), k: 0, tx: (x) => (x - i * TILE) * scale + x0, tz: (z) => (z - j * TILE) * scale + z0 };
      }
      const t = this.tile;
      while (t.k < t.steps.length && performance.now() <= end) t.steps[t.k++](g, t.tx, t.tz, scale);
      if (t.k < t.steps.length) return;
      this.end();
      const key = t.i + '_' + t.j, rows = Math.max(1, Math.floor(UPLOAD_BYTES / (px * 4)));
      if (!this.live) this.slots[slot(t.i) * SPAN + slot(t.j)] = key;
      else for (let y = 0; y < px; y += rows) this.strips.push([t.x0, t.z0 + y, Math.min(rows, px - y), key, y + rows >= px]);
    } while (performance.now() <= end);
  }

  /**
   * Before unlock (main.js): centres on `focus` and finishes its painting and uploading now, so play starts there with
   * nothing to paint or upload. Pending tiles are painted whole and the texture goes up whole (initTexture), mipmaps
   * included; a cover already settled there does nothing.
   */
  settle(focus) {
    this.update(focus);
    if (this.live && !this.todo.length && !this.tile && !this.strips.length) return;
    while (this.todo.length || this.tile) this.paint(Infinity);
    for (const [, , , key, last] of this.strips) if (last) this.slots[slot(+key.split('_')[0]) * SPAN + slot(+key.split('_')[1])] = key;
    this.strips = [];
    const [ci, cj] = this.center, map = this.uniforms.uNearMap.value;
    this.uniforms.uNearWin.value.set((ci - 1) * TILE, (cj - 1) * TILE, (ci + 2) * TILE, (cj + 2) * TILE);
    map.needsUpdate = true;
    this.renderer.initTexture(map);
  }

  /** Whether the disc of radius `r` around (x, z) is all inside the full-resolution window. */
  holds(x, z, r) {
    const w = this.uniforms.uNearWin.value;
    return x - r >= w.x && x + r <= w.z && z - r >= w.y && z + r <= w.w;
  }

  /** Ends the tile being painted (its clip). */
  end() {
    if (!this.tile) return;
    this.g.restore();
    this.tile = null;
  }

  /** Uploads one strip of the repainted slots; a slot counts as painted once its last strip is up. */
  upload() {
    const [x, y, h, key, last] = this.strips.shift(), map = this.uniforms.uNearMap.value;
    if (last) this.slots[slot(+key.split('_')[0]) * SPAN + slot(+key.split('_')[1])] = key;
    map.mipmapsAutoUpdate = !this.strips.length;
    this.renderer.copyTextureToTexture(this.source, map, new THREE.Box2(new THREE.Vector2(x, y), new THREE.Vector2(x + this.px, y + h)), new THREE.Vector2(x, y));
    map.mipmapsAutoUpdate = true;
  }
}
