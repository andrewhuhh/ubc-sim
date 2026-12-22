import { override, typeOf } from '../templates.js';
import { RIM } from '../../world/colliders.js';
import { GROUND } from '../../world/terrain.js';
import { COLORS } from '../room.js';
import { shopUnits, kioskUnits } from '../shopunits.js';
import { fitShop, wallsOf } from '../shopfit.js';

// Walk-in shops: every building with a storefront opens as the floor behind each front, fitted out by its template
// (shopfit.js) and walled off from the rest of the building. The front's door bay is the way in. Buildings another
// layout owns (food halls, libraries, parkades, sports, the leasable residences) keep theirs; shops under apartments open.

const SITES = new Map();
const OWNED = new Set(['food', 'library', 'parkade', 'sports']);
const HOMES = /^(nootka house|brock commons|wesbrook tower)/i;
const H = 3.6, T = 0.14, CEIL = '#f4f2ee', HEADER = '#2f3438';

/** Hand the storefronts to the shop layout (main.js, once the world is built). */
export function useStorefronts(storefronts) {
  for (const f of storefronts.fronts) (SITES.get(f.b) || SITES.set(f.b, { fronts: [], units: null }).get(f.b)).fronts.push(f);
  for (const it of storefronts.indoor || []) (INSIDE.get(it.b) || INSIDE.set(it.b, []).get(it.b)).push(it);
}

/** The street fronts on building b, for a place layout that opens behind one. */
export function frontsOf(b) {
  return SITES.get(b)?.fronts || [];
}

/** The indoor shops ({ shop, kind, look, x, z }) whose counters belong inside building b, for a place layout to seat. */
export function indoorShops(b) {
  return INSIDE.get(b) || [];
}

const INSIDE = new Map();

// A building with indoor shops and no layout of its own opens as a hall: its own doors, perimeter walls and floor, a
// kiosk per shop, and any street units on its walls with their fronts left open to the street.
override({ test: (b) => !OWNED.has(typeOf(b)) && !HOMES.test(b.n || '') && (INSIDE.has(b) || (SITES.has(b) && !!units(b).length)) }, function* (room, entry) {
  const hall = INSIDE.has(entry.b) && room.roof - room.y >= H + 0.3, list = SITES.has(entry.b) ? units(entry.b) : [];
  if (!hall && !list.length) {
    room.doors = [];
    return;
  }
  if (!hall) {
    room.doors = [];
    room.y = Math.max(...list.map((u) => u.y)) + GROUND;
  }
  if (hall) room.doors = room.doors.filter((d) => !list.some(({ f, W }) => Math.abs((d.x - f.x) * f.ux + (d.z - f.z) * f.uz) < (W + d.w) / 2 + 0.3 && Math.abs((d.x - f.x) * f.nx + (d.z - f.z) * f.nz) < 1.5));
  const kiosks = hall ? yield* kioskUnits(INSIDE.get(entry.b), entry.b.p, room.doors, list) : [];
  const gaps = [], open = [];
  for (const u of [...list, ...kiosks]) {
    yield;
    const { f } = u, [ls, lt] = room.local(f.x + f.ux, f.z + f.uz), [os, ot] = room.local(f.x, f.z);
    const rot = Math.atan2(-(lt - ot), ls - os);
    const at = (a, d) => room.local(f.x + f.ux * a - f.nx * d, f.z + f.uz * a - f.nz * d);
    const box = (a, d, y, wa, h, dd, color, o = {}) => {
      const [s, t] = at(a, d);
      room.box(s, t, y, Math.max(wa, 0.01), Math.max(h, 0.01), Math.max(dd, 0.01), color, { rot, solid: !!o.solid, mat: o.mat || 'paint' });
    };
    let lights = 0;
    const staffLook = { shirt: f.kind.tier === 3 ? '#3a4046' : f.look.fascia, pants: '#24282c' };
    const put = {
      box,
      light(a, d, y, o = {}) {
        const [s, t] = at(a, d);
        if (lights++ < 3) room.light(s, t, 0, { color: o.color, power: 0.5, range: 6, w: 0.9, d: 0.3 });
        else box(a, d, H - 0.08, 0.9, 0.04, 0.3, o.color || '#fff6e0', { mat: 'glow' });
      },
      spot(kind, a, d) {
        if (kind !== 'counter') return;
        const [s, t] = at(a, d);
        room.spot(kind, s, t, 0, { heading: Math.atan2(f.nx, f.nz) + room.o.a, tag: staffLook });
      },
    };
    const { W, D } = u;
    const unit = { W, D, H, door: u.doorA, room: u.room, template: f.kind.template, look: { ...f.look, tier3: f.kind.tier === 3 }, brand: f.kind.brand, seed: (entry.seed + Math.round(Math.abs(f.x * 31 + f.z * 17))) >>> 0 };
    const { floor, side: wall, back } = wallsOf(unit);
    box(0, D / 2, -0.05, W, 0.05, D, floor);
    box(0, D / 2, H, W + 2 * T, 0.06, D + T, CEIL);
    box(-W / 2 - T / 2, D / 2, 0, T, H, D, wall, { solid: true });
    box(W / 2 + T / 2, D / 2, 0, T, H, D, wall, { solid: true });
    box(0, D + T / 2, 0, W + 2 * T, H, T, back, { solid: true });
    for (const s of [-1, 1]) box(s * (W / 2 - 0.01), D / 2, 2.55, 0.02, 0.12, D, f.look.accent);
    if (u.kiosk) box(0, 0.08, 2.95, W, H - 2.95, 0.12, f.look.fascia);
    else for (const [a, d, y, wa, h, dd, color, o] of innerFront(u, wall)) box(a, d, y, wa, h, dd, color, o);
    const [cs, ct] = at(0, D / 2);
    room.solid(cs, ct, -0.4, 0, W + 2 * T, D + T, rot, RIM);
    const [ds, dt] = at(u.doorA, 0);
    if (!u.kiosk) {
      const door = room.door(ds, dt, { w: u.doorW, h: 2.25, frame: false });
      if (door) gaps.push(door);
      const span = room.snap({ x: f.x, z: f.z, w: W });
      if (span) open.push({ edge: span.edge, u: span.u, w: W });
    }
    const xs = [], ts = [];
    for (const [a, d] of [[-W / 2, 0], [W / 2, 0], [W / 2, D], [-W / 2, D]]) { const [s, t] = at(a, d); xs.push(s); ts.push(t); }
    room.label(0, [Math.min(...xs), Math.max(...xs), Math.min(...ts), Math.max(...ts)], f.shop.n);
    yield;
    fitShop(put, unit);
  }
  yield;
  if (hall) {
    room.levels.length = Math.min(room.levels.length, 2);
    yield* room.shelling({ levels: [0], gaps: open });
    if (room.levels.length > 1) room.slab(1);
    yield;
    for (let s = -room.o.L / 2 + 3; s < room.o.L / 2 - 2; s += 6) for (let t = -room.o.W / 2 + 3; t < room.o.W / 2 - 2; t += 6) if (room.inside(s, t)) room.light(s, t, 0, { power: (Math.round(s / 6) + Math.round(t / 6)) % 2 ? 0 : 0.5 });
    return;
  }
  // Over the units' ceilings only where nothing above them is lent to a neighbour (Physics.lent).
  const r = room.ring, n = r.length / 2, top = entry.b.lent ? H : 6;
  for (let k = 0; k < n; k++) {
    if (k % 4 === 3) yield;
    const a = k * 2, b = ((k + 1) % n) * 2, len = Math.hypot(r[b] - r[a], r[b + 1] - r[a + 1]);
    if (len < 0.05) continue;
    const es = (r[b] - r[a]) / len, et = (r[b + 1] - r[a + 1]) / len, rot = Math.atan2(-et, es);
    let spans = [[0, len]];
    for (const d of gaps) if (d.edge === k) spans = spans.flatMap(([p, q]) => (d.u + d.w / 2 <= p || d.u - d.w / 2 >= q ? [[p, q]] : [[p, d.u - d.w / 2], [d.u + d.w / 2, q]]));
    const m = len / 2, inward = room.inside(r[a] + es * m - et * 0.2, r[a + 1] + et * m + es * 0.2) ? 1 : -1;
    const ns = -et * inward * 0.17, nt = es * inward * 0.17;
    for (const [p, q] of spans) if (q - p > 0.35) room.solid(r[a] + es * (p + q) / 2 + ns, r[a + 1] + et * (p + q) / 2 + nt, -1, top, q - p - 0.3, 0.3, rot);
  }
}, { grade: true });

// The street front seen from inside: the storefront (buildings/storefronts.js) faces the street only, so the unit draws
// its own inner face on the same lines: piers either side of the glazing, a kick plate, mullions on the bay lines, the
// glass, the door's jambs and transom, and the header above.
// Boxes as [across, depth from the front, base, width, height, depth, colour, opts], in the unit's frame.
export function innerFront(u, pier) {
  const out = [], box = (...b) => out.push(b);
  const { f, W } = u, kick = f.look.t.glaze === 'tall' ? 0.15 : 0.4, top = 2.9, d = 0.06;
  const d0 = u.doorA - u.doorW / 2, d1 = u.doorA + u.doorW / 2, g = f.w / 2;
  for (const s of [-1, 1]) box(s * (g + (W / 2 - g) / 2), d, 0, W / 2 - g, top, 0.12, pier);
  for (const [a, b] of [[-g, d0], [d1, g]]) {
    if (b - a < 0.02) continue;
    box((a + b) / 2, d, 0, b - a, kick, 0.1, HEADER);
    box((a + b) / 2, d, kick, b - a, top - kick, 0.02, COLORS.glass, { mat: 'glass' });
  }
  for (let k = 0; k <= f.bays; k++) {
    const a = -g + (k * f.w) / f.bays;
    if (a > d0 - 0.06 && a < d1 + 0.06) continue;
    box(a, d, kick, 0.06, top - kick, 0.08, HEADER);
  }
  for (const a of [d0, d1]) box(a, d, 0, 0.08, top, 0.1, HEADER);
  box(u.doorA, d, 2.25, u.doorW, 0.08, 0.1, HEADER);
  box(u.doorA, d, 2.33, u.doorW, top - 2.33, 0.02, COLORS.glass, { mat: 'glass' });
  box(0, 0.08, top, W, H - top, 0.12, HEADER);
  return out;
}

export const SHOP_H = H;

function units(b) {
  const site = SITES.get(b);
  return (site.units ||= shopUnits(site.fronts));
}
