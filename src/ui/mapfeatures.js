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

/** A list of features packed into flat typed arrays: every ring's points in p, ring ends in ends, item i's rings from ring[i] to ring[i + 1], its bounds (padded by half its width) in box. */
function pack(list, closed) {
  let pts = 0, rings = 0;
  for (const f of list) {
    rings += 1 + (f.h?.length || 0);
    pts += f.p.length + (f.h || []).reduce((n, h) => n + h.length, 0);
  }
  const n = list.length, L = { n, closed, p: new Float32Array(pts), ends: new Uint32Array(rings), ring: new Uint32Array(n + 1), box: new Float32Array(4 * n), t: list.map((f) => f.t), w: new Float32Array(n), nb: new Uint8Array(n) };
  let o = 0, r = 0;
  list.forEach((f, i) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    L.ring[i] = r;
    for (const ring of [f.p, ...(f.h || [])]) {
      for (let k = 0; k < ring.length; k += 2) {
        L.p[o++] = ring[k];
        L.p[o++] = ring[k + 1];
        x0 = Math.min(x0, ring[k]); x1 = Math.max(x1, ring[k]);
        z0 = Math.min(z0, ring[k + 1]); z1 = Math.max(z1, ring[k + 1]);
      }
      L.ends[r++] = o;
    }
    const pad = (f.w || 0) / 2;
    L.box.set([x0 - pad, z0 - pad, x1 + pad, z1 + pad], 4 * i);
    L.w[i] = f.w || 0;
    L.nb[i] = f.n ? 1 : 0;
  });
  L.ring[n] = r;
  return L;
}

function trace(g, L, i) {
  g.beginPath();
  for (let r = L.ring[i], k = r ? L.ends[r - 1] : 0; r < L.ring[i + 1]; r++) {
    g.moveTo(L.p[k], L.p[k + 1]);
    for (k += 2; k < L.ends[r]; k += 2) g.lineTo(L.p[k], L.p[k + 1]);
    if (L.closed) g.closePath();
  }
}

/** The features packed into flat arrays per kind (pack), built once (at boot) and drawn by drawFeatures. */
export function prepFeatures(f) {
  return {
    land: pack([f.land], true),
    areas: pack(f.areas, true),
    sites: pack(f.sites, true),
    roads: pack(f.roads, false),
    buildings: pack(f.buildings, true),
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
  const seen = (L, i) => {
    const b = L.box, k = 4 * i;
    return b[k + 2] >= vx0 && b[k] <= vx1 && b[k + 3] >= vz0 && b[k + 1] <= vz1 && Math.max(b[k + 2] - b[k], b[k + 3] - b[k + 1]) >= min;
  };
  const [bx0, bz0, bx1, bz1] = MAP_SAFE;
  g.save();
  trace(g, s.land, 0);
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
  const { areas, sites, roads, buildings } = s;
  for (let i = 0; i < areas.n; i++) {
    if (!seen(areas, i)) continue;
    g.fillStyle = MAP_AREA[areas.t[i]];
    trace(g, areas, i);
    g.fill('evenodd');
    if (++n % STEP === 0) yield;
  }
  g.setLineDash([4 * u, 3 * u]);
  g.strokeStyle = 'rgba(96, 84, 72, 0.6)';
  g.lineWidth = 1.2 * u;
  for (let i = 0; i < sites.n; i++) {
    if (!seen(sites, i)) continue;
    trace(g, sites, i);
    g.stroke();
  }
  g.setLineDash([]);
  g.lineCap = g.lineJoin = 'round';
  const shown = [];
  for (let i = 0; i < roads.n; i++) if (seen(roads, i)) shown.push(i);
  for (const [road, color, extra] of [[false, '#ffffff', 0], [true, '#b8b2a6', 2], [true, '#fdfbf6', 0]]) {
    g.strokeStyle = color;
    for (const i of shown) {
      if ((roads.t[i] === 'road') !== road) continue;
      g.lineWidth = Math.max(u, roads.w[i] + extra * u);
      trace(g, roads, i);
      g.stroke();
      if (++n % STEP === 0) yield;
    }
  }
  g.strokeStyle = '#8b8277';
  g.lineWidth = 0.8 * u;
  for (let i = 0; i < buildings.n; i++) {
    if (!seen(buildings, i)) continue;
    g.fillStyle = buildings.nb[i] ? '#a79d90' : '#bdb6ab';
    trace(g, buildings, i);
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
