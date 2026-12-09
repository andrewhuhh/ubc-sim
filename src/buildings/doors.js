import { DOORS } from './doordata.js';
import { OPEN } from './opendoors.js';

// The real entrances of a building, from UBC GIS (doordata.js, baked by tools/doors-check.mjs --write): where the
// engine puts an interior's doors and the shell paints them. campus.json ids repeat and landmarks reorder and reshape
// the building list, so a building's row is found by id and name, and its doors must lie on that footprint.

/** Door opening for a UBC GIS entrance: width from its leaves (a bank of n doors is one wider opening), taller for a bank. */
export function doorSize(type, leaves) {
  const n = leaves || (type === 'S' ? 1 : 2);
  return { w: Math.min(6.2, 0.2 + n), h: n === 1 ? 2.3 : n === 2 ? 2.5 : 2.8 };
}

const index = (rows) => {
  const m = new Map();
  for (const row of rows) (m.get(row[0]) || m.set(row[0], []).get(row[0])).push(row);
  return m;
};
const BY_ID = index(DOORS), OPEN_BY_ID = index(OPEN);

const ringDist = (p, x, z) => {
  let d = Infinity;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], dx = p[2 * j] - ax, dz = p[2 * j + 1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return d;
};

const centre = (p) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [x / (p.length / 2), z / (p.length / 2)];
};

/** Building b's row of a table ([id, name, centroid x, z, ...doors]): the doors on its footprint ([] for a row with none at its centroid), or null. */
function rowOf(table, b) {
  const rows = table.get(b.id);
  if (!rows || !b.p) return null;
  for (const [, n, cx, cz, ...doors] of rows) {
    if (n !== (b.n || '')) continue;
    if (!doors.length) {
      const [x, z] = centre(b.p);
      if (Math.hypot(x - cx, z - cz) < 1) return [];
      continue;
    }
    const on = doors.filter(([x, z]) => ringDist(b.p, x, z) < 3);
    if (on.length) return on;
  }
  return null;
}

/**
 * The UBC GIS entrances of building record b, main ones first: [{ x, z, nx, nz, w, h, type: 'M' | 'A' | 'S', acc,
 * power, leaves }] (type A is a main accessible entrance; nx, nz face out), or null when UBC lists none for it.
 */
export function gisDoors(b) {
  const on = rowOf(BY_ID, b);
  return on?.length ? on.map(([x, z, yaw, type, leaves, acc, power]) => ({ x, z, nx: Math.sin(yaw), nz: Math.cos(yaw), ...doorSize(type, leaves), type, acc: !!acc, power: !!power, leaves })) : null;
}

/**
 * The doors the shell paints on building b, [{ x, z, nx, nz, w, h, leaves }]: the doors its interior opens (opendoors.js,
 * baked by tools/entrances-check.mjs --write), else its UBC GIS entrances, else null (the shell picks its own).
 */
export function paintedDoors(b) {
  const open = rowOf(OPEN_BY_ID, b);
  if (open) return open.map(([x, z, yaw, w, h, leaves]) => ({ x, z, nx: Math.sin(yaw), nz: Math.cos(yaw), w, h, leaves }));
  return gisDoors(b);
}
