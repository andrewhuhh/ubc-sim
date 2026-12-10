// The storey grid and window sizes of the generic campus buildings: buildings.js lays a building's floors out with
// storeyGrid and facade.js draws every window from WINDOWS through the same rule (WINDOW_GLSL is windowSpan in GLSL),
// so a window is the same real size on every building of a facade type whatever its storey height.
// Pure data, imported by tools/windows-check.mjs.

/** Building kinds laid out on residential storeys. */
export const RESIDENTIAL = new Set(['apartments', 'dormitory', 'residential', 'hotel', 'house', 'detached', 'terrace', 'semidetached_house']);

/** Typical floor-to-floor heights (m): a residence's and any other building's; a levels tag is trusted while its storeys
 * stay within [min, max], else the floors are counted from the height. A ground storey of a non-residential building
 * grows to at most `ground` while the floors above keep at least `upper`. */
export const STOREY = { res: 3.0, other: 3.9, min: 2.6, max: 5.2, ground: 5.2, upper: 2.8 };

/** A window's glazed height `h`, its sill over the floor and the wall left under the next floor (`head`), per facade
 * branch of facade.js; a storey too short for the sill keeps the window and lowers the sill to SILL_MIN. Every
 * h + head + SILL_MIN fits STOREY.min, so every window on a storey the grid allows is exactly h. */
export const WINDOWS = {
  standard: { h: 2.0, sill: 0.9, head: 0.3 },
  modern: { h: 1.9, sill: 0.95, head: 0.35 },
  modernAlt: { h: 1.95, sill: 0.75, head: 0.35 },
  glass: { h: 2.2, sill: 0.9, head: 0.08 },
  gothic: { h: 2.0, sill: 0.85, head: 0.3 },
  gothicGround: { h: 2.0, sill: 1.1, head: 0.3 },
  timber: { h: 2.0, sill: 0.6, head: 0.3 },
};
export const SILL_MIN = 0.3;

/** The glazed span [lo, hi] (m over the floor) of a window of type `w` in a storey `fH` tall. */
export function windowSpan(w, fH) {
  const lo = Math.min(w.sill, Math.max(SILL_MIN, fH - w.h - w.head));
  return [lo, Math.min(lo + w.h, fH - w.head)];
}

const f = (v) => v.toFixed(3);
export const WINDOW_GLSL = [
  ...Object.entries(WINDOWS).map(([k, w]) => 'const vec3 W_' + k.toUpperCase() + ' = vec3( ' + f(w.h) + ', ' + f(w.sill) + ', ' + f(w.head) + ' );'),
  'vec2 fWin( float fH, vec3 w ) {',
  '  float lo = min( w.y, max( ' + f(SILL_MIN) + ', fH - w.x - w.z ) );',
  '  return vec2( lo, min( lo + w.x, fH - w.z ) );',
  '}',
].join('\n');

/** A building's floors: the ground storey `gh` (or the raised part's underside, `m`), the storeys above `fh` and their count. */
export function storeyGrid(b, res) {
  const m = b.m || 0, span = b.H - m, typ = res ? STOREY.res : STOREY.other;
  const tag = b.l ? Math.max(1, Math.round(b.l)) : 0;
  const fits = tag && (tag === 1 || (span / tag >= STOREY.min && span / tag <= STOREY.max));
  const floors = fits ? tag : Math.max(1, Math.min(Math.round(span / typ), Math.floor(span / STOREY.min)));
  let gh, fh;
  if (m < 0.5 && floors > 1) {
    const avg = b.H / floors;
    gh = res ? avg : Math.min(STOREY.ground, Math.max(avg, Math.min(avg * 1.25, b.H - (floors - 1) * STOREY.upper)));
    fh = (b.H - gh) / (floors - 1);
  } else if (m < 0.5) {
    gh = fh = b.H;
  } else {
    gh = m;
    fh = span / floors;
  }
  return { floors, gh, fh };
}
