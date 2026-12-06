// Chan Centre for the Performing Arts (Bing Thom Architects, 1997): the plan both its landmark and its interior are
// laid out on. Positions come from UBC Campus + Community Planning's 1997 Level 1 and Level 2 keyplans (1:300),
// registered on the OSM footprint by the Rotunda and the Royal Bank Cinema's end wall (Mapper drive, handoffs/UBCS-316).
// Plan metres (u, v): from the concert hall drum's centre, u down the hall toward the stage (bearing 42 degrees, NE),
// v across it toward Crescent Road (SE). Heights are metres over Level 2, the Crescent Road door level; Level 1 is the
// lobby, the concert hall's main floor and the Royal Bank Cinema plaza side's lower ground.

export const CHAN = {
  name: 'Chan Centre for the Performing Arts',
  /** The hall drum's centre (x, z) and the plan's +u axis in the world. */
  o: [-768.82, -1019.79],
  u: [0.66969, -0.74264],
  /** The drum and the room inside it (the house and stage), as superellipses [half length, half width, exponent]. The
   *  drum is the keyplans' outer wall (about 51 x 31 m) pulled in where it meets the OSM outline on the Crescent Road side. */
  drum: [25.5, 15, 2.6],
  house: [21.5, 12.6, 3],
  /** The Rotunda, the entrance drum at the south-west end (the OSM outline's round bulb). */
  rotunda: { u: -43.5, v: 0.1, r: 8.6 },
  /** The Telus Studio Theatre's block: a rectangle along `ang` (radians from +u toward +v) from d0 to d1, n0 to n1 across,
   *  with a half-round apse on its d0 end. */
  telus: { ang: 0.611, d: [-7, 10], n: [-43, -23.2] },
  /** Heights over Level 2: Level 1; the low roof over the lobby, back of house and cinema; the Rotunda's and the Telus
   *  block's parapets; the hall's ceiling and the drum's parapet. Inferred from the keyplans' elevations (L1 about 80.6-81.3,
   *  L2 84.05-85.0, Telus tiers 82.9 and 85.2), the 6 m lobby glass and "eight storeys"; no sections were found. */
  h: { l1: -3.2, low: 4.2, rotunda: 9.6, telus: 7, ceiling: 17.5, drum: 21 },
};

/** World (x, z) of plan (u, v). */
export function plan(u, v) {
  const [ux, uz] = CHAN.u;
  return [CHAN.o[0] + ux * u - uz * v, CHAN.o[1] + uz * u + ux * v];
}

/** Plan (u, v) of world (x, z). */
export function toPlan(x, z) {
  const [ux, uz] = CHAN.u, dx = x - CHAN.o[0], dz = z - CHAN.o[1];
  return [dx * ux + dz * uz, -dx * uz + dz * ux];
}

/** A superellipse [a, b, n] grown by d, as k plan points counter-clockwise from +u. */
export function oval([a, b, n], k = 72, d = 0) {
  const out = [];
  for (let i = 0; i < k; i++) {
    const q = (i / k) * Math.PI * 2, c = Math.cos(q), s = Math.sin(q);
    out.push([Math.sign(c) * (a + d) * Math.abs(c) ** (2 / n), Math.sign(s) * (b + d) * Math.abs(s) ** (2 / n)]);
  }
  return out;
}

/** Half width of the superellipse [a, b, n] at u (0 past its ends). */
export function ovalHalf([a, b, n], u) {
  const f = 1 - Math.abs(u / a) ** n;
  return f > 0 ? b * f ** (1 / n) : 0;
}

/** Plan point of the Telus block's own frame (d along it, n across it). */
export function telusAt(d, n) {
  const { ang } = CHAN.telus, c = Math.cos(ang), s = Math.sin(ang);
  return [d * c - n * s, d * s + n * c];
}

/** The Telus block's outline in plan points: the rectangle and its apse. */
export function telusRing(k = 16) {
  const { d: [d0, d1], n: [n0, n1] } = CHAN.telus, r = (n1 - n0) / 2, nc = (n0 + n1) / 2, out = [telusAt(d1, n0), telusAt(d1, n1)];
  for (let i = 0; i <= k; i++) {
    const q = Math.PI / 2 + (i / k) * Math.PI;
    out.push(telusAt(d0 + Math.cos(q) * r, nc + Math.sin(q) * r));
  }
  return out;
}
