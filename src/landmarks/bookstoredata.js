// UBC Bookstore (6200 University Blvd): the plan its landmark and its interior share. OMB's 2012 development permit set
// (DP 12026: A002 site plan, A101 and A102 floor plans, A201 elevations, A301 and A302 sections, issued 10 Oct 2012) is
// registered on the OSM footprint by its north-east corner, where the glass box's upper floor meets the elevator core
// (sources in the Mapper drive, handoffs/UBCS-327/bookstore). Local metres (s, t) in the footprint's frame: s runs east
// along University Boulevard (grid letters, A- at the East Mall end), t south from the University Boulevard face (grid
// numbers, 1 on that face). Heights are metres over the Main Level (the 2014 glass box, EL 86.80), the door level.

export const BOOKSTORE = {
  name: 'UBC Bookstore',
  id: 5465,
  /** The footprint's frame (interiors' minimum-area rectangle), fixed so the plan stays put when the record is split. */
  frame: { x: -446.069, z: -499.9666, a: 5.7922717, L: 52.1351, W: 48.3327 },
  /** Grid lines as local coordinates: letters (s) and numbers (t). */
  s: { 'A-': 25.92, A: 24.12, B: 21.12, C: 15.12, D: 6.12, E: -2.88, F: -11.88, G: -20.88 },
  t: { 1: -24.17, 2: -21.17, 3: -15.17, 4: -9.17, 5: -2.57, 6: 6.43 },
  /** Heights over the Main Level (EL 86.80): the 1960s store floor (EL 85.30), the convenience store (EL 87.50), the
   *  mezzanine (EL 90.40) and the soffit under it, the glass box's parapet (EL 93.85); the office block's roof over the
   *  old store and the old north bay's roof are inferred (A301 shows them stepping from about EL 91.7 to 92.7). */
  h: { lower: -1.5, conv: 0.7, soffit: 3.3, mezz: 3.6, glass: 6.7, roof: 7.05, block: 10.2 },
  /** The upper floor's overhang over the set-back shopfront (OMB's as-built plans): about 3.2 m deep along University
   *  Boulevard from the East Mall corner to stair B by the Corner Store, and along the East Mall face to the lift block. */
  arcade: { west: -0.7, north: -21.0, east: 22.8, core: -5.5 },
  /** The Corner Store's box at the west end of the University Boulevard face, out to the footprint (A101: 14.2 m), and
   *  the old store's north wall behind the cafe and the Corner Store. */
  conv: { s0: -15.1, s1: -3.7, t1: -15.3 },
  wall: -15.05,
  /** Where the office block over the old store starts (grid line 5), and the main entry's two pairs of doors on the
   *  East Mall face (A002 "MAIN ENTRY EL 86.80"). */
  block: -2.57,
  main: { t: -8.3, w: 3.6 },
};

/** World (x, z) of local (s, t). */
export function at(s, t) {
  const { x, z, a } = BOOKSTORE.frame, c = Math.cos(a), n = Math.sin(a);
  return [x + c * s - n * t, z + n * s + c * t];
}

/** Local (s, t) of world (x, z). */
export function toLocal(x, z) {
  const { x: ox, z: oz, a } = BOOKSTORE.frame, c = Math.cos(a), n = Math.sin(a), dx = x - ox, dz = z - oz;
  return [dx * c + dz * n, -dx * n + dz * c];
}

/** The part of local ring r (flat [s, t, ...]) on the side of the line axis = v given by keep (+1 above, -1 below). */
export function clipRing(r, axis, v, keep) {
  const out = [], k = axis === 's' ? 0 : 1, n = r.length / 2;
  for (let i = 0; i < n; i++) {
    const a = [r[i * 2], r[i * 2 + 1]], b = [r[((i + 1) % n) * 2], r[((i + 1) % n) * 2 + 1]];
    const da = (a[k] - v) * keep, db = (b[k] - v) * keep;
    if (da >= 0) out.push(a[0], a[1]);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const f = da / (da - db);
      out.push(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f);
    }
  }
  return out;
}

/**
 * The OSM outline (flat world ring) split into the ground block and the overhang over the arcade, as local rings
 * sharing their edges: the overhang runs along the University Boulevard face from the convenience store to the East
 * Mall corner and down the East Mall face to the elevator core.
 */
export function splitOutline(p) {
  let r = [], area = 0;
  for (let i = 0; i < p.length; i += 2) r.push(...toLocal(p[i], p[i + 1]));
  for (let i = 0; i < r.length; i += 2) area += r[i] * r[(i + 3) % r.length] - r[(i + 2) % r.length] * r[i + 1];
  // One winding (OSM's, clockwise seen from above with t down the page), whichever the record comes in.
  if (area > 0) r = r.flatMap((_, i) => (i % 2 ? [] : [r[r.length - 2 - i], r[r.length - 1 - i]]));
  const { west, north, east, core } = BOOKSTORE.arcade, n = r.length / 2;
  let ne = 0, nn = 0;
  for (let i = 0; i < n; i++) {
    if (r[i * 2] - r[i * 2 + 1] > r[ne * 2] - r[ne * 2 + 1]) ne = i;
  }
  // The outline's north-east corner, the edge leaving it along the north face and the one arriving down the east face.
  const pt = (i) => [r[(((i % n) + n) % n) * 2], r[(((i % n) + n) % n) * 2 + 1]];
  const lerp = (a, b, k, v) => { const f = (v - a[k]) / (b[k] - a[k]); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };
  const [cx, cy] = pt(ne), prev = pt(ne - 1), next = pt(ne + 1);
  const toN = next[0] < cx ? next : prev, toE = toN === next ? prev : next;
  nn = toN === next ? 1 : -1;
  const pw = lerp([cx, cy], toN, 0, west), pc = lerp([cx, cy], toE, 1, core);
  const wing = [pc[0], pc[1], cx, cy, pw[0], pw[1], west, north, east, north, east, core];
  const main = [];
  for (let k = 1; k < n; k++) main.push(...pt(ne + nn * k));
  main.push(...(nn > 0 ? [pc[0], pc[1], east, core, east, north, west, north, pw[0], pw[1]] : [pw[0], pw[1], west, north, east, north, east, core, pc[0], pc[1]]));
  return { main, wing };
}
