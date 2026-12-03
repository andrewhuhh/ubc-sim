// Grapple anchors: the points the web sling (player/traverse.js) catches on tall structures. KINDS is the one table of
// what gets one: `h` is the structure's height above its base as its builder draws it, and `top(h)` where the anchor
// sits on it (default: at h). Builders draw with KINDS[kind].h and register each one they place with addAnchor, so the
// anchor and the mesh share one number. A kind whose anchor would sit below MIN_TOP never gets one. Trees and building roofs are added by traverse from data. Pure (imports only
// the ownership scope), so a builder registering inside own() has its anchors released with its tile.

import { currentOwner, owned } from './owner.js';

export const MIN_TOP = 6;
const LIFT = 0.15;

export const KINDS = {
  flagpole: { h: 12, top: (h) => h + 0.26 },
  pole: { h: 10.5 },
  tower: { h: 24 },
  mast: { h: 18, top: (h) => (h > 30 ? h + 4 : h + 0.81) },
  signal: { h: 6.5 },
  streetlight: { h: 7 },
  crane: { h: 42, top: (h) => h + 5.5 },
  jib: { h: 42, top: (h) => h + 2.05 },
  station: { h: 10 },
  clock: { h: 32.7 },
};

export const ANCHORS = new Map();

/** Register an anchor on a `kind` structure standing at (x, base, z), `h` tall if not the table's; returns its handle (set `on` false while the structure is knocked down), or null if it's too short. */
export function addAnchor(kind, x, base, z, h = KINDS[kind].h) {
  const k = KINDS[kind], up = k.top ? k.top(h) : h;
  if (up < MIN_TOP) return null;
  const key = Math.round(x * 2) + ',' + Math.round(z * 2) + ',' + kind;
  if (ANCHORS.has(key)) return ANCHORS.get(key);
  const a = { kind, x, y: base + up + LIFT, z, on: true, remove: () => ANCHORS.delete(key) };
  ANCHORS.set(key, a);
  const o = currentOwner();
  if (o) owned(o, 'anchors', a.remove);
  return a;
}
