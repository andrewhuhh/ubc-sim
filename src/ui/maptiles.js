// The map (docs/STREAMING.md): a baked overview raster over MAP_RECT (ui/mapfeatures.js) at OVERVIEW px/m, cut into
// MAP_TILE px tiles, and the map's features as vectors; both are fetched and decoded at boot (loadMap), so nothing
// loads once play unlocks. Zoomed in past twice the overview's scale, the minimap and the Map app draw vector tiles:
// MAP_TILE px canvases rendered here from the features over the overview (land past the features' land is only there)
// at 0.7 * 2^k px/m (k 0..4), a few features at a time within
// PUMP_MS a frame, at most KEEP of them kept (the least recently drawn is repainted for the next). A tile shows the
// overview until it is done. A light boot (loadMap's overview false) decodes one LITE px/m raster instead of the
// overview: vector tiles then go down to k = -2 over it. Activity icons are drawn on top at map scale through mapIcon,
// so they zoom with the map.
import { fetchRelease } from '../core/loading.js';
import { MAP_RECT, prepFeatures, featureSteps } from './mapfeatures.js';

export const MAP_SCALE = 0.7, MAP_TILE = 256, OVERVIEW = 0.35, LITE = OVERVIEW / 4;
const SHARP_LEVELS = 5, KEEP = 56, PUMP_MS = 1;

export const tileKey = (k, i, j) => k + '/' + i + '_' + j;
const sharpScale = (k) => MAP_SCALE * 2 ** k;

/**
 * The district's baked map, the overview (or with overview false the LITE raster) decoded and the features prepared, or
 * null when it isn't baked (then the game draws the whole map at boot). Called at boot beside the world data, so it all
 * lands before play unlocks.
 */
export async function loadMap(dir, { overview = true } = {}) {
  const get = (file) => fetchRelease(dir + file, true);
  const index = dir ? await get('index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
  if (index?.v !== 4) {
    console.warn('map: no tiles at ' + dir + ', drawing the whole map (node tools/bake-map.mjs bakes them)');
    return null;
  }
  const tiles = new Map();
  return Promise.all([
    get(index.vector).then((r) => r.json()),
    ...(overview ? Object.entries(index.tiles) : [['lite', index.lite]]).map(([key, file]) => get(file).then((r) => r.blob()).then(createImageBitmap).then((bmp) => tiles.set(key, bmp))),
  ]).then(([features]) => ({ index, tiles, shapes: prepFeatures(features) }), (e) => {
    console.warn('map: tiles failed to load, drawing the whole map', e);
    for (const bmp of tiles.values()) bmp.close();
    return null;
  });
}

export class MapTiles {
  constructor({ baked = null, whole = null } = {}) {
    this.icons = [];
    this.index = baked?.index || { ox: MAP_RECT[0], oz: MAP_RECT[1] };
    this.tiles = baked?.tiles || new Map();
    this.whole = whole;
    this.shapes = whole?.shapes || baked.shapes;
    this.lite = this.tiles.get('lite') || null;
    this.low = this.lite ? -2 : 0;
    this.line = Math.min(globalThis.devicePixelRatio || 1, 2);
    this.sharp = new Map();
    this.free = [];
    this.wanted = [];
    this.version = 0;
    this.pumping = 0;
    this.flush = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d');
  }

  /** Paints the map under a world-space transform (1 unit = 1 m) over the rect it shows, at px device pixels per metre; ahead (m) asks for the tiles that far around it too. */
  paint(g, x0, z0, x1, z1, px, ahead = 0) {
    if (px <= 2 * (this.lite ? LITE : OVERVIEW)) this.overview(g, x0, z0, x1, z1);
    else this.paintSharp(g, x0, z0, x1, z1, px, ahead);
    this.paintIcons(g, x0, z0, x1, z1);
  }

  paintSharp(g, x0, z0, x1, z1, px, ahead) {
    const k = Math.max(this.low, Math.min(SHARP_LEVELS - 1, Math.ceil(Math.log2(px / (MAP_SCALE * Math.SQRT2))))), span = MAP_TILE / sharpScale(k);
    const { ox, oz } = this.index, now = performance.now(), pad = 0.75 / px;
    const range = (a, b, o, end) => [Math.max(0, Math.floor((a - o) / span)), Math.min(Math.ceil((end - o) / span), Math.ceil((b - o) / span)) - 1];
    const [i0, i1] = range(x0, x1, ox, MAP_RECT[2]), [j0, j1] = range(z0, z1, oz, MAP_RECT[3]);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const t = this.want(k, i, j, now), x = ox + i * span, z = oz + j * span;
        if (t?.done) g.drawImage(t.cv, x, z, span + pad, span + pad);
        else this.overview(g, x, z, x + span, z + span);
      }
    }
    if (!ahead) return;
    const [a0, a1] = range(x0 - ahead, x1 + ahead, ox, MAP_RECT[2]), [b0, b1] = range(z0 - ahead, z1 + ahead, oz, MAP_RECT[3]);
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) if (i < i0 || i > i1 || j < j0 || j > j1) this.want(k, i, j, now);
  }

  /** The sharp tile k/i/j, queued for painting when it isn't kept; null when every kept tile is in use. */
  want(k, i, j, now) {
    const key = tileKey(k, i, j);
    let t = this.sharp.get(key);
    if (!t) {
      let cv = this.free.pop();
      if (!cv && this.sharp.size < KEEP) cv = Object.assign(document.createElement('canvas'), { width: MAP_TILE, height: MAP_TILE });
      if (!cv) {
        let old = null;
        for (const s of this.sharp.values()) if (now - s.used > 500 && (!old || s.used < old.used)) old = s;
        if (!old) return null;
        this.sharp.delete(old.key);
        cv = old.cv;
      }
      t = { key, k, i, j, cv, done: false, steps: null, used: now };
      this.sharp.set(key, t);
    }
    t.used = now;
    if (!t.done && !this.wanted.includes(t)) this.wanted.push(t);
    this.pumping ||= requestAnimationFrame(() => this.pump());
    return t;
  }

  /** Paints queued sharp tiles, nearest the front of the queue first, for up to PUMP_MS. */
  pump() {
    this.pumping = 0;
    const end = performance.now() + PUMP_MS;
    while (this.wanted.length && performance.now() < end) {
      const t = this.wanted[0];
      if (this.sharp.get(t.key) !== t) {
        this.wanted.shift();
        continue;
      }
      t.steps ||= this.steps(t);
      if (t.steps.next().done) {
        t.done = true;
        t.steps = null;
        this.version++;
        this.wanted.shift();
      }
      this.flush.drawImage(t.cv, 0, 0, 1, 1);
    }
    this.wanted = this.wanted.filter((t) => !t.done && this.sharp.get(t.key) === t && performance.now() - t.used < 1000);
    if (this.wanted.length) this.pumping = requestAnimationFrame(() => this.pump());
  }

  *steps(t) {
    const g = t.cv.getContext('2d'), s = sharpScale(t.k), span = MAP_TILE / s, x0 = this.index.ox + t.i * span, z0 = this.index.oz + t.j * span;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'copy';
    g.fillStyle = '#9cc5dc';
    g.fillRect(0, 0, MAP_TILE, MAP_TILE);
    g.globalCompositeOperation = 'source-over';
    g.setTransform(s, 0, 0, s, -x0 * s, -z0 * s);
    g.imageSmoothingQuality = 'high';
    this.overview(g, x0, z0, x0 + span, z0 + span);
    yield* featureSteps(g, this.shapes, s, [x0, z0, x0 + span, z0 + span], this.line);
  }

  /** The overview raster over a world rect. */
  overview(g, x0, z0, x1, z1) {
    if (this.whole) return blit(g, this.whole.canvas, this.whole.scale, this.whole.minx, this.whole.minz, x0, z0, x1, z1);
    if (this.lite) return blit(g, this.lite, LITE, this.index.ox, this.index.oz, x0, z0, x1, z1);
    const { ox, oz } = this.index, span = MAP_TILE / OVERVIEW;
    for (let j = Math.max(0, Math.floor((z0 - oz) / span)); j * span + oz < z1; j++) {
      for (let i = Math.max(0, Math.floor((x0 - ox) / span)); i * span + ox < x1; i++) {
        const bmp = this.tiles.get(tileKey(0, i, j));
        if (!bmp) continue;
        const tx = ox + i * span, tz = oz + j * span, ax = Math.max(x0, tx), az = Math.max(z0, tz), bx = Math.min(x1, tx + span), bz = Math.min(z1, tz + span);
        g.drawImage(bmp, (ax - tx) * OVERVIEW, (az - tz) * OVERVIEW, (bx - ax) * OVERVIEW, (bz - az) * OVERVIEW, ax, az, bx - ax, bz - az);
      }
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

/** Draws the world rect x0..x1, z0..z1 of an image at s px/m with its corner at (ox, oz). */
function blit(g, img, s, ox, oz, x0, z0, x1, z1) {
  const sx = Math.max(0, (x0 - ox) * s), sz = Math.max(0, (z0 - oz) * s), ex = Math.min(img.width, (x1 - ox) * s), ez = Math.min(img.height, (z1 - oz) * s);
  if (ex > sx && ez > sz) g.drawImage(img, sx, sz, ex - sx, ez - sz, ox + sx / s, oz + sz / s, (ex - sx) / s, (ez - sz) / s);
}

/** Adds an icon to the map at a world spot. draw(g, x, y) paints it in map pixels around (x, y); by default it sits on a white badge. */
export function mapIcon(map, x, z, draw, { badge = true } = {}) {
  map?.icons.push({ x, z, draw, badge });
}
