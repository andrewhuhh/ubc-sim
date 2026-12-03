import * as THREE from 'three';
import { TILE } from './tiledata.js';

const SPAN = 3;
const BUDGET_MS = 3;
const slot = (i) => ((i % SPAN) + SPAN) % SPAN;

/**
 * ?tiles=1: a full-resolution map texture (ground cover, grass mask) for the 3x3 tiles around the player. Each tile paints into slot (i mod 3,
 * j mod 3) of one canvas, so the texture repeats every 3 tiles and moving one tile repaints only the tiles that
 * entered, a few ms a frame (all at once when the new window doesn't overlap the old one, as on a teleport). The shader samples it (uNearMap at world xz times uNearScale) inside uNearWin only. `tex` sets texture options.
 * Set `draw(g, tx, tz, scale, i, j)` to paint tile (i, j) before the first update.
 */
export class NearCover {
  constructor(scale, tex) {
    this.scale = scale;
    this.px = TILE * scale;
    const cv = Object.assign(document.createElement('canvas'), { width: this.px * SPAN, height: this.px * SPAN });
    this.g = cv.getContext('2d');
    const map = new THREE.CanvasTexture(cv);
    Object.assign(map, { flipY: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }, tex);
    this.uniforms = { uNearMap: { value: map }, uNearWin: { value: new THREE.Vector4() }, uNearScale: { value: 1 / (TILE * SPAN) } };
    this.slots = new Array(SPAN * SPAN).fill(null);
    this.center = null;
    this.todo = [];
    this.draw = null;
  }

  update(focus) {
    const ci = Math.floor(focus.x / TILE), cj = Math.floor(focus.z / TILE);
    const win = this.uniforms.uNearWin.value;
    if (!this.center || this.center[0] !== ci || this.center[1] !== cj) {
      this.center = [ci, cj];
      this.todo = [];
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) if (this.slots[slot(i) * SPAN + slot(j)] !== i + '_' + j) this.todo.push([i, j]);
      win.set(Math.max(win.x, (ci - 1) * TILE), Math.max(win.y, (cj - 1) * TILE), Math.min(win.z, (ci + 2) * TILE), Math.min(win.w, (cj + 2) * TILE));
      if (win.x >= win.z || win.y >= win.w) while (this.todo.length) this.paint(...this.todo.pop());
    } else if (!this.todo.length) return;
    const end = performance.now() + BUDGET_MS;
    while (this.todo.length && performance.now() < end) this.paint(...this.todo.pop());
    if (this.todo.length) return;
    this.uniforms.uNearMap.value.needsUpdate = true;
    win.set((ci - 1) * TILE, (cj - 1) * TILE, (ci + 2) * TILE, (cj + 2) * TILE);
  }

  paint(i, j) {
    const { g, px, scale } = this, x0 = slot(i) * px, z0 = slot(j) * px;
    g.save();
    g.clearRect(x0, z0, px, px);
    g.beginPath();
    g.rect(x0, z0, px, px);
    g.clip();
    this.draw(g, (x) => (x - i * TILE) * scale + x0, (z) => (z - j * TILE) * scale + z0, scale, i, j);
    g.restore();
    this.slots[slot(i) * SPAN + slot(j)] = i + '_' + j;
  }
}
