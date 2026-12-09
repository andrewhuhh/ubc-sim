// What the map draws (land, areas, site outlines, paths and roads, buildings) as one list, drawn two ways: baked into
// the tile pyramid at MAP_SCALE (tools/bake-map.mjs) and drawn as vectors by the Map app once it zooms past the tiles'
// resolution. MAP_RECT is HARD (world/bounddata.js), the hard wall's rect: the bake covers it and the Map app pans
// within it. MAP_SAFE is SAFE: the yellow line, past which land is drawn wild.
import { SAFE as MAP_SAFE, HARD as MAP_RECT } from '../world/bounddata.js';

export const MAP_WATER = '#9cc5dc', MAP_LAND = '#e3e8d6', MAP_WILD = '#b5cba4';
export const MAP_AREA = {
  farm: '#d8deb2', grass: '#c3daa4', park: '#b9d59a', garden: '#b0d292', scrub: '#a9c38e', wood: '#97b882',
  dirt: '#dccfb7', sand: '#f1e6c4', pitch: '#a9d78f', track: '#dc9e8a', parking: '#d6d6d4', plaza: '#eee9df',
  pool: '#94d5eb', water: '#90c3e0',
};
export { MAP_SAFE, MAP_RECT };

const SITE_OUTLINE = new Set(['college', 'residence', 'construction', 'research', 'school', 'campus']);
/** Below this size on screen (device px) a feature is left out of a vector draw. */
const MIN_PX = 1.5;
/** Features drawn between yields of featureSteps. */
const STEP = 4;

const dm = (p) => p.map((v) => Math.round(v * 10) / 10);
const shape = (f) => (f.h?.length ? { p: dm(f.p), h: f.h.map(dm) } : { p: dm(f.p) });

/** The features of the world data inside MAP_RECT, as plain data (the bake writes it beside the tiles). */
export function mapFeatures(data) {
  const [rx0, rz0, rx1, rz1] = MAP_RECT;
  const inside = (f) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < f.p.length; i += 2) {
      x0 = Math.min(x0, f.p[i]); x1 = Math.max(x1, f.p[i]);
      z0 = Math.min(z0, f.p[i + 1]); z1 = Math.max(z1, f.p[i + 1]);
    }
    return x1 >= rx0 && x0 <= rx1 && z1 >= rz0 && z0 <= rz1;
  };
  return {
    land: shape(data.land),
    areas: data.areas.filter(inside).map((a) => ({ t: a.t, ...shape(a) })),
    sites: (data.sites || []).filter((s) => SITE_OUTLINE.has(s.t) && s.r < 600 && inside(s)).map(shape),
    roads: data.roads.filter(inside).map((r) => ({ t: r.t, w: r.w, p: dm(r.p) })),
    buildings: data.buildings.filter(inside).map((b) => ({ n: b.n ? 1 : 0, ...shape(b) })),
  };
}

function item(f, closed) {
  const rings = [f.p, ...(f.h || [])], p = new Float32Array(rings.reduce((n, r) => n + r.length, 0)), ends = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, o = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 2) {
      p[o++] = ring[i];
      p[o++] = ring[i + 1];
      x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]);
      z0 = Math.min(z0, ring[i + 1]); z1 = Math.max(z1, ring[i + 1]);
    }
    ends.push(o);
  }
  const pad = (f.w || 0) / 2;
  return { p, ends, closed, x0: x0 - pad, z0: z0 - pad, x1: x1 + pad, z1: z1 + pad, t: f.t, w: f.w, n: f.n };
}

function trace(g, it) {
  g.beginPath();
  for (let r = 0, i = 0; r < it.ends.length; r++) {
    g.moveTo(it.p[i], it.p[i + 1]);
    for (i += 2; i < it.ends[r]; i += 2) g.lineTo(it.p[i], it.p[i + 1]);
    if (it.closed) g.closePath();
  }
}

/** The features as flat coordinate arrays with bounding boxes, built once (at boot) and drawn by drawFeatures. */
export function prepFeatures(f) {
  return {
    land: item(f.land, true),
    areas: f.areas.map((a) => item(a, true)),
    sites: f.sites.map((s) => item(s, true)),
    roads: f.roads.map((r) => item(r, false)),
    buildings: f.buildings.map((b) => item(b, true)),
  };
}

/**
 * Draws prepared features under a world-space transform (1 unit = 1 m) at px device pixels per metre, over what is
 * already there, yielding every few features so a caller can spread the work over frames. With a view rect
 * [x0, z0, x1, z1] only what overlaps it and spans MIN_PX or more is drawn. Outlines, dashes and road casings are line
 * device px wide per map px (the bake's 1; the game's device pixel ratio).
 */
export function* featureSteps(g, s, px, view = MAP_RECT, line = 1) {
  const [vx0, vz0, vx1, vz1] = view, min = MIN_PX / px, u = line / px;
  const seen = (it) => it.x1 >= vx0 && it.x0 <= vx1 && it.z1 >= vz0 && it.z0 <= vz1 && Math.max(it.x1 - it.x0, it.z1 - it.z0) >= min;
  const [bx0, bz0, bx1, bz1] = MAP_SAFE;
  g.save();
  trace(g, s.land);
  g.fillStyle = MAP_LAND;
  g.fill('evenodd');
  g.clip('evenodd');
  g.beginPath();
  g.rect(vx0, vz0, vx1 - vx0, vz1 - vz0);
  g.rect(bx0, bz0, bx1 - bx0, bz1 - bz0);
  g.fillStyle = MAP_WILD;
  g.fill('evenodd');
  g.restore();
  let n = 0;
  for (const a of s.areas) {
    if (!seen(a)) continue;
    g.fillStyle = MAP_AREA[a.t];
    trace(g, a);
    g.fill('evenodd');
    if (++n % STEP === 0) yield;
  }
  g.setLineDash([4 * u, 3 * u]);
  g.strokeStyle = 'rgba(96, 84, 72, 0.6)';
  g.lineWidth = 1.2 * u;
  for (const t of s.sites) {
    if (!seen(t)) continue;
    trace(g, t);
    g.stroke();
  }
  g.setLineDash([]);
  g.lineCap = g.lineJoin = 'round';
  const roads = s.roads.filter(seen);
  for (const [paint, color, extra] of [[(r) => r.t !== 'road', '#ffffff', 0], [(r) => r.t === 'road', '#b8b2a6', 2], [(r) => r.t === 'road', '#fdfbf6', 0]]) {
    g.strokeStyle = color;
    for (const r of roads) {
      if (!paint(r)) continue;
      g.lineWidth = Math.max(u, r.w + extra * u);
      trace(g, r);
      g.stroke();
      if (++n % STEP === 0) yield;
    }
  }
  g.strokeStyle = '#8b8277';
  g.lineWidth = 0.8 * u;
  for (const b of s.buildings) {
    if (!seen(b)) continue;
    g.fillStyle = b.n ? '#a79d90' : '#bdb6ab';
    trace(g, b);
    g.fill('evenodd');
    g.stroke();
    if (++n % STEP === 0) yield;
  }
}

/** featureSteps run to the end in one go (the bake). */
export function drawFeatures(g, s, px, view, line) {
  const steps = featureSteps(g, s, px, view, line);
  while (!steps.next().done);
}
