// The map as a baked tile pyramid (tools/bake-map.mjs, docs/STREAMING.md). Level 0 is the old whole-map image at
// MAP_SCALE px/m cut into MAP_TILE px tiles; each level up halves the scale. The minimap and the phone map load only
// the tiles they draw at their zoom and drop the rest; the coarsest level stays loaded as the fallback while tiles load.
// Activity icons are drawn on top at map scale through mapIcon, so they zoom with the map as before.
import { fetchRelease } from '../core/loading.js';

export const MAP_SCALE = 0.7, MAP_TILE = 256, MAP_LEVELS = 5, MAP_FAR_LEVEL = 2;

export const levelScale = (z) => MAP_SCALE / 2 ** z;
export const tileSpan = (z) => MAP_TILE / levelScale(z);
export const tileKey = (z, i, j) => z + '/' + i + '_' + j;

const KEEP_MS = 2000, KEEP_PAINTS = 8;

/** The district's baked pyramid index, or null when it isn't baked (then the game draws the whole map at boot). */
export function loadMapIndex(dir) {
  if (!dir) return Promise.resolve(null);
  return fetchRelease(dir + 'index.json', true).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((index) => {
    if (!index) console.warn('map: no tiles at ' + dir + ', drawing the whole map (node tools/bake-map.mjs bakes them)');
    return index;
  });
}

export class MapTiles {
  constructor(bounds, { index = null, dir = '', whole = null } = {}) {
    this.bounds = bounds;
    this.icons = [];
    this.index = index;
    this.dir = dir;
    this.whole = whole;
    this.tiles = new Map();
    this.paints = 0;
    if (index) for (const key of Object.keys(index.tiles)) if (key.startsWith(MAP_LEVELS - 1 + '/')) this.fetch(key, true);
  }

  fetch(key, keep = false) {
    const t = { bmp: null, used: performance.now(), at: this.paints, keep };
    this.tiles.set(key, t);
    fetchRelease(this.dir + this.index.tiles[key], true).then((r) => r.blob()).then(createImageBitmap).then((bmp) => {
      if (this.tiles.get(key) !== t) return bmp.close();
      t.bmp = bmp;
    }, (e) => { if (!e.gone) this.tiles.delete(key); });
  }

  loaded(z, i, j) {
    const t = this.tiles.get(tileKey(z, i, j));
    return t?.bmp ? t : null;
  }

  /** Paints the map under a world-space transform (1 unit = 1 m) over the rect it shows, at px device pixels per metre. */
  paint(g, x0, z0, x1, z1, px) {
    if (this.whole) {
      const w = this.whole, f = w.far;
      if (f) g.drawImage(f.canvas, f.minx, f.minz, f.w, f.h);
      g.drawImage(w.canvas, w.minx, w.minz, w.canvas.width / w.scale, w.canvas.height / w.scale);
    } else this.paintTiles(g, x0, z0, x1, z1, px);
    this.paintIcons(g, x0, z0, x1, z1);
  }

  paintTiles(g, x0, z0, x1, z1, px) {
    const { ox, oz, tiles } = this.index, now = performance.now(), n = ++this.paints, pad = 0.75 / px;
    const z = Math.max(0, Math.min(MAP_LEVELS - 1, Math.floor(Math.log2(MAP_SCALE / px))));
    const span = tileSpan(z);
    for (let j = Math.floor((z0 - oz) / span); j * span + oz < z1; j++) {
      for (let i = Math.floor((x0 - ox) / span); i * span + ox < x1; i++) {
        const key = tileKey(z, i, j), wx = ox + i * span, wz = oz + j * span;
        const t = this.tiles.get(key);
        if (!t && tiles[key]) this.fetch(key);
        if (t) Object.assign(t, { used: now, at: n });
        if (t?.bmp) {
          g.drawImage(t.bmp, wx, wz, span + pad, span + pad);
          continue;
        }
        for (let up = z + 1; up < MAP_LEVELS; up++) {
          const a = this.loaded(up, i >> (up - z), j >> (up - z));
          if (!a) continue;
          Object.assign(a, { used: now, at: n });
          const f = 2 ** (up - z), size = MAP_TILE / f;
          g.drawImage(a.bmp, (i - (i >> (up - z)) * f) * size, (j - (j >> (up - z)) * f) * size, size, size, wx, wz, span + pad, span + pad);
          break;
        }
      }
    }
    for (const [key, t] of this.tiles) {
      if (t.keep || !t.bmp || now - t.used < KEEP_MS || n - t.at < KEEP_PAINTS) continue;
      t.bmp?.close();
      this.tiles.delete(key);
    }
  }

  paintIcons(g, x0, z0, x1, z1) {
    const r = 12 / MAP_SCALE;
    for (const ic of this.icons) {
      if (ic.x < x0 - r || ic.x > x1 + r || ic.z < z0 - r || ic.z > z1 + r) continue;
      g.save();
      g.translate(ic.x, ic.z);
      g.scale(1 / MAP_SCALE, 1 / MAP_SCALE);
      if (ic.badge) {
        g.beginPath();
        g.arc(0, 0, 8, 0, Math.PI * 2);
        g.fillStyle = '#ffffff';
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = '#002145';
        g.stroke();
      }
      ic.draw(g, 0, 0);
      g.restore();
    }
  }
}

/** Adds an icon to the map at a world spot. draw(g, x, y) paints it in map pixels around (x, y); by default it sits on a white badge. */
export function mapIcon(map, x, z, draw, { badge = true } = {}) {
  map?.icons.push({ x, z, draw, badge });
}
