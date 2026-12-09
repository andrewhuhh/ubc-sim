import { DOORS } from './doordata.js';

// The real entrances of a building, from UBC GIS (doordata.js, baked by tools/doors-check.mjs --write): where the
// engine puts an interior's doors and the shell paints them. campus.json ids repeat and landmarks reorder and reshape
// the building list, so a building's row is found by id and name, and its doors must lie on that footprint.

/** Door opening for a UBC GIS entrance: width from its leaves (a bank of n doors is one wider opening), taller for a bank. */
export function doorSize(type, leaves) {
  const n = leaves || (type === 'S' ? 1 : 2);
  return { w: Math.min(6.2, 0.2 + n), h: n === 1 ? 2.3 : n === 2 ? 2.5 : 2.8 };
}

const BY_ID = new Map();
for (const row of DOORS) (BY_ID.get(row[0]) || BY_ID.set(row[0], []).get(row[0])).push(row);

const ringDist = (p, x, z) => {
  let d = Infinity;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], dx = p[2 * j] - ax, dz = p[2 * j + 1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return d;
};

/**
 * The UBC GIS entrances of building record b, main ones first: [{ x, z, nx, nz, w, h, type: 'M' | 'A' | 'S', acc,
 * power, leaves }] (type A is a main accessible entrance; nx, nz face out), or null when UBC lists none for it.
 */
export function gisDoors(b) {
  const rows = BY_ID.get(b.id);
  if (!rows || !b.p) return null;
  const name = b.n || '';
  for (const [, n, , , ...doors] of rows) {
    const on = n === name ? doors.filter(([x, z]) => ringDist(b.p, x, z) < 3) : [];
    if (!on.length) continue;
    return on.map(([x, z, yaw, type, leaves, acc, power]) => ({ x, z, nx: Math.sin(yaw), nz: Math.cos(yaw), ...doorSize(type, leaves), type, acc: !!acc, power: !!power, leaves }));
  }
  return null;
}
