import { TEMPLATES, classify } from '../../buildings/storetypes.js';
import { fitShop, wallsOf } from '../shopfit.js';

// Shop counters for plan-based places (the Life Building's food bays, the Nest's outlets): a unit fitted out the way the
// shop system fits a storefront, seated on a front line the layout chooses.

/** The local heading that faces direction (ds, dt) in the room's frame. */
export function face(room, ds, dt) {
  const wx = room.c * ds - room.n * dt, wz = room.n * ds + room.c * dt;
  return Math.atan2(wx, wz) + room.o.a;
}

/**
 * A shop counter seated as the shop system fits a storefront unit (shopfit.js): the unit's template room in its brand's
 * colours, with an open front (no glazing) under a fascia in the brand colour, like the Life Building's food bays.
 * front: [s, t] of the front's centre, out: the outward normal along s or t ('+s', '-s', '+t', '-t'); y: a floor that
 * stands that far above the level (the Bookstore's Corner Store, half a flight up from the entrance level). venue: a
 * venue's id (activities/venues/venuedata.js) whose spots the fit-out marks ('venue' spots tagged { venue, role }).
 */
export function shopBay(room, level, front, out, W, D, it, { seed = 0, height = 3.6, walls = true, y = 0, venue = null } = {}) {
  const ax = out[1] === 's', sg = out[0] === '+' ? 1 : -1;
  const ns = ax ? sg : 0, nt = ax ? 0 : sg, us = ax ? 0 : sg, ut = ax ? -sg : 0, y0 = room.ly(level) + y;
  const rot = Math.atan2(-ut, us);
  const at = (a, d) => [front[0] + us * a - ns * d, front[1] + ut * a - nt * d];
  const box = (a, d, y, w, h, dd, color, o = {}) => {
    const [s, t] = at(a, d);
    room.box(s, t, y0 + y, Math.max(w, 0.01), Math.max(h, 0.01), Math.max(dd, 0.01), color, { rot, solid: !!o.solid, mat: o.mat || 'paint' });
  };
  const staff = { shirt: it.kind.tier === 3 ? '#3a4046' : it.look.fascia, pants: '#24282c', name: it.shop.n, room: TEMPLATES[it.kind.template].room }, out0 = face(room, ns, nt);
  let lights = 0;
  const put = {
    box,
    light(a, d, y, o = {}) {
      const [s, t] = at(a, d);
      if (lights++ < 2) room.light(s, t, level, { color: o.color, power: 0.45, range: 6, w: 0.9, d: 0.3 });
      else box(a, d, height - 0.08, 0.9, 0.04, 0.3, o.color || '#fff6e0', { mat: 'glow' });
    },
    spot(kind, a, d, o = {}) {
      const [s, t] = at(a, d);
      if (kind === 'counter') room.spot('counter', s, t, level, { heading: out0, tag: staff, y });
      else if (kind === 'queue' || kind === 'seat') room.spot(kind, s, t, level, { heading: out0 + (o.heading ?? 0), y });
      if (kind === 'seat' && o.sit != null) room.seat(s, t, level, { heading: out0 + (o.heading ?? 0), y: y + o.sit, table: o.table == null ? null : y + o.table });
      if (venue && o.role) room.spot('venue', s, t, level, { heading: out0 + (o.heading ?? 0), y, tag: { venue, role: o.role, y: o.y } });
    },
  };
  const unit = { W, D, H: height, door: 0, room: TEMPLATES[it.kind.template].room, template: it.kind.template, look: { ...it.look, tier3: it.kind.tier === 3 }, brand: it.kind.brand, seed, venue };
  const { floor, side, back } = wallsOf(unit);
  box(0, D / 2, -0.02, W, 0.045, D, floor);
  if (walls) {
    box(-W / 2 - 0.07, D / 2, 0, 0.14, height, D, side, { solid: true });
    box(W / 2 + 0.07, D / 2, 0, 0.14, height, D, side, { solid: true });
    box(0, D + 0.07, 0, W + 0.28, height, 0.14, back, { solid: true });
  }
  box(0, 0.08, 2.95, W + 0.28, height - 2.95, 0.14, it.look.fascia);
  box(0, -0.0, 3.12, Math.min(W - 0.6, it.shop.n.length * 0.24 + 0.4), 0.3, 0.04, it.look.ink, { mat: 'glow' });
  fitShop(put, unit);
  const [p, q] = [at(-W / 2, 0), at(W / 2, D)];
  room.label(level, [Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1])], it.shop.n);
}

/** An outlet UBC Food lists here that the shop data lacks: classified by the shop system, in the plain look of a shop
 * whose own colours are not sourced. */
export function listed(n, k, t, c) {
  const shop = { n, k, t, c }, kind = classify(shop), b = kind.brand;
  const look = b ? { fascia: b.fascia, ink: b.ink, accent: b.accent } : { fascia: '#3a4046', ink: '#f4efe4', accent: '#8d949b' };
  return { shop, kind: { ...kind, tier: b ? 1 : 3 }, look };
}
