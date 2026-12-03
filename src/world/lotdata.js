/**
 * Residential lots from data/lots.json (built by tools/build_lots.py; the schema is in its docstring). Pure, so tools
 * can load it in Node.
 *
 * indexLots(lots, buildings) matches every lot to its campus.json building (lot.house is an OSM id mod 9973, so the
 * building must also sit in the lot's ring) and returns:
 * - list: every lot, as loaded (the records are not modified)
 * - byBuilding: Map from building object to its lot
 * - byLot: Map from lot to its building, for lots that matched one
 * - byRoad: Map from campus.json road index to the lots whose frontage faces it
 * - at(x, z): the lot containing a point, or null
 */
function inside(p, x, z) {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function bounds(p) {
  let minx = Infinity, minz = Infinity, maxx = -Infinity, maxz = -Infinity;
  for (let i = 0; i < p.length; i += 2) {
    minx = Math.min(minx, p[i]); maxx = Math.max(maxx, p[i]);
    minz = Math.min(minz, p[i + 1]); maxz = Math.max(maxz, p[i + 1]);
  }
  return { minx, minz, maxx, maxz };
}

const G = 50;

export function indexLots(lots, buildings) {
  const grid = new Map(), box = new Map(), list = lots?.lots || [];
  const cells = (e, fn) => {
    for (let ix = Math.floor(e.minx / G); ix <= Math.floor(e.maxx / G); ix++) for (let iz = Math.floor(e.minz / G); iz <= Math.floor(e.maxz / G); iz++) fn(ix + ',' + iz);
  };
  for (const lot of list) {
    box.set(lot, bounds(lot.ring));
    cells(box.get(lot), (k) => (grid.get(k) || grid.set(k, []).get(k)).push(lot));
  }
  const at = (x, z) => {
    for (const lot of grid.get(Math.floor(x / G) + ',' + Math.floor(z / G)) || []) {
      const e = box.get(lot);
      if (x >= e.minx && x <= e.maxx && z >= e.minz && z <= e.maxz && inside(lot.ring, x, z)) return lot;
    }
    return null;
  };
  const byBuilding = new Map(), byLot = new Map(), byRoad = new Map();
  for (const b of buildings) {
    let x = 0, z = 0;
    for (let i = 0; i < b.p.length; i += 2) { x += b.p[i]; z += b.p[i + 1]; }
    const lot = at(x / (b.p.length / 2), z / (b.p.length / 2));
    if (!lot || lot.house !== b.id || byLot.has(lot)) continue;
    byLot.set(lot, b);
    byBuilding.set(b, lot);
  }
  for (const lot of list) if (lot.road != null) (byRoad.get(lot.road) || byRoad.set(lot.road, []).get(lot.road)).push(lot);
  return { list, byBuilding, byLot, byRoad, at };
}
