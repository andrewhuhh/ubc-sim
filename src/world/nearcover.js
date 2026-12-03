import * as THREE from 'three';
import { TILE } from './tiledata.js';

const SPAN = 3;
const slot = (i) => ((i % SPAN) + SPAN) % SPAN;

/**
 * ?tiles=1: full-resolution ground cover for the 3×3 tiles around the player. Each tile paints into slot (i mod 3,
 * j mod 3) of one canvas, so the texture repeats every 3 tiles and moving one tile repaints only the tiles that
 * entered. The shader samples it (uNearMap at world xz × uNearScale) inside uNearWin and the low-res whole-map cover
 * outside. Set `draw(g, tx, tz, scale, i, j)` to paint tile (i, j) before the first update.
 */
export class NearCover {
  constructor(scale) {
    this.scale = scale;
    this.px = TILE * scale;
    const cv = Object.assign(document.createElement('canvas'), { width: this.px * SPAN, height: this.px * SPAN });
    this.g = cv.getContext('2d');
    const map = new THREE.CanvasTexture(cv);
    Object.assign(map, { flipY: false, premultiplyAlpha: true, colorSpace: THREE.SRGBColorSpace, anisotropy: 4, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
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
      const first = !this.center;
      this.center = [ci, cj];
      this.todo = [];
      for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) if (this.slots[slot(i) * SPAN + slot(j)] !== i + '_' + j) this.todo.push([i, j]);
      win.set(Math.max(win.x, (ci - 1) * TILE), Math.max(win.y, (cj - 1) * TILE), Math.min(win.z, (ci + 2) * TILE), Math.min(win.w, (cj + 2) * TILE));
      if (first) while (this.todo.length) this.paint(...this.todo.pop());
    } else if (this.todo.length) this.paint(...this.todo.pop());
    else return;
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
