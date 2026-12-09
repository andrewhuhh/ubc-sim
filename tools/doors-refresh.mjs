// Refreshes tools/data/ubc-entrances.json, the UBC GIS entrance snapshot the engine's door table is baked from
// (tools/doors-check.mjs --write). Downloads UBC's building entrance and building layers at a pinned commit of
// UBCGeodata/ubc-geospatial-opendata (PDDL 1.0) and keeps the Main, MainAccessible and Secondary entrances in use, each
// matched to the data/campus.json footprint it belongs to: the nearest footprint within MATCH m of the point that lies
// at least OVERLAP (30%) of its area inside the entrance's UBC building (a sub-building's parent). campus.json ids
// repeat, so a match names the building by id, name and centroid; the bake finds it by all three.
// node tools/doors-refresh.mjs [--commit <sha>] [--from <dir with the two .geojson files>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tools/data/ubc-entrances.json');
const REPO = 'UBCGeodata/ubc-geospatial-opendata', DIR = 'ubcv/locations/geojson/';
const FILES = { entrances: 'ubcv_building_entraces.geojson', buildings: 'ubcv_buildings.geojson', subs: 'ubcv_subbuildings.geojson' };
const TYPES = ['Main', 'MainAccessible', 'Secondary'];
const MATCH = 8, OVERLAP = 0.3;

const args = process.argv.slice(2), opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null);
const commit = opt('--commit') || JSON.parse(fs.readFileSync(OUT, 'utf8')).source.commit;
const load = async (f) => {
  if (opt('--from')) return JSON.parse(fs.readFileSync(path.join(opt('--from'), f), 'utf8'));
  const res = await fetch('https://raw.githubusercontent.com/' + REPO + '/' + commit + '/' + DIR + f);
  if (!res.ok) throw new Error(f + ': ' + res.status);
  return res.json();
};
const [E, B, S] = await Promise.all([load(FILES.entrances), load(FILES.buildings), load(FILES.subs)]);

const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
const o = data.origin, xz = ([lon, lat]) => [(lon - o.lon) * o.kx, -(lat - o.lat) * o.kz];
const inRing = (r, x, z) => {
  let c = false;
  for (let i = 0, n = r.length / 2, j = n - 1; i < n; j = i++) {
    const xi = r[2 * i], zi = r[2 * i + 1], xj = r[2 * j], zj = r[2 * j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const edgeDist = (r, x, z) => {
  let d = Infinity;
  for (let i = 0, n = r.length / 2; i < n; i++) {
    const j = (i + 1) % n, ax = r[2 * i], az = r[2 * i + 1], dx = r[2 * j] - ax, dz = r[2 * j + 1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return d;
};
const polys = new Map();
for (const f of B.features) {
  const g = f.geometry, parts = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  polys.set(f.properties.BLDG_UID, { name: f.properties.NAME, rings: parts.map((p) => p[0].flatMap((c) => xz(c))) });
}
const parent = new Map(S.features.map((f) => [f.properties.SBLDG_UID, f.properties.PARENT_ID]));
const box = (p) => {
  const b = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) b.splice(0, 4, Math.min(b[0], p[i]), Math.max(b[1], p[i]), Math.min(b[2], p[i + 1]), Math.max(b[3], p[i + 1]));
  return b;
};
const foot = data.buildings.map((b, i) => ({ b, i, box: box(b.p) }));
const share = new Map();
// The share of footprint f's area inside UBC building u, sampled on a grid of about 400 points.
const overlap = (f, u) => {
  const k = f.i + ':' + u;
  if (share.has(k)) return share.get(k);
  const [x0, x1, z0, z1] = f.box, st = Math.max(0.5, Math.sqrt(((x1 - x0) * (z1 - z0)) / 400)), poly = polys.get(u);
  let n = 0, inn = 0;
  for (let x = x0 + st / 2; x < x1; x += st) for (let z = z0 + st / 2; z < z1; z += st) {
    if (!inRing(f.b.p, x, z)) continue;
    n++;
    if (poly.rings.some((r) => inRing(r, x, z))) inn++;
  }
  share.set(k, n ? inn / n : 0);
  return share.get(k);
};
const centroid = (p) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [+(x / (p.length / 2)).toFixed(1), +(z / (p.length / 2)).toFixed(1)];
};

const rows = [];
for (const f of E.features) {
  const P = f.properties;
  if (P.STATUS !== 'Current' || !TYPES.includes(P.ENTRANCE_TYPE)) continue;
  const uid = polys.has(P.BLDG_UID) ? P.BLDG_UID : parent.get(P.BLDG_UID), [x, z] = xz(f.geometry.coordinates);
  const row = { uid: P.BLDG_UID, type: P.ENTRANCE_TYPE, acc: P.ACCESSIBLE ? 1 : 0, power: P.POWER_DOOR ? 1 : 0, leaves: P.NUM_DOORS || 0, lon: +f.geometry.coordinates[0].toFixed(7), lat: +f.geometry.coordinates[1].toFixed(7), gis: polys.get(uid)?.name ?? null };
  const near = uid ? foot.filter(({ b, box: [x0, x1, z0, z1] }) => (b.m || 0) < 0.5 && x > x0 - MATCH && x < x1 + MATCH && z > z0 - MATCH && z < z1 + MATCH) : [];
  const fits = near
    .map((c) => ({ c, d: inRing(c.b.p, x, z) ? 0 : edgeDist(c.b.p, x, z) }))
    .filter((q) => q.d <= MATCH && overlap(q.c, uid) >= OVERLAP)
    .sort((p, q) => p.d - q.d || overlap(q.c, uid) - overlap(p.c, uid) || p.c.i - q.c.i);
  const m = fits[0]?.c;
  rows.push(m ? { ...row, id: m.b.id, name: m.b.n || '', c: centroid(m.b.p) } : { ...row, why: !uid ? 'no UBC building' : near.length ? 'no footprint of this building within ' + MATCH + ' m' : 'no footprint near' });
}
rows.sort((a, b) => a.uid.localeCompare(b.uid) || a.lon - b.lon || a.lat - b.lat);
const out = {
  source: {
    repo: 'https://github.com/' + REPO, commit, files: Object.values(FILES).map((f) => DIR + f),
    licence: 'Open Data Commons Public Domain Dedication and License v1.0 (PDDL 1.0), https://opendatacommons.org/licenses/pddl/1-0/ (stated in ubcv/locations/README.md)',
    note: 'UBC Campus + Community Planning geospatial open data. Entrance points (Main, MainAccessible, Secondary; STATUS Current), matched to data/campus.json footprints by tools/doors-refresh.mjs.',
  },
  entrances: rows,
};
const text = '{\n  "source": ' + JSON.stringify(out.source) + ',\n  "entrances": [\n' + rows.map((r) => '    ' + JSON.stringify(r)).join(',\n') + '\n  ]\n}\n';
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, text);
console.log('doors-refresh: ' + rows.length + ' entrances, ' + rows.filter((r) => r.c).length + ' matched to ' + new Set(rows.filter((r) => r.c).map((r) => r.id + ' ' + r.c)).size + ' footprints; wrote ' + path.relative(ROOT, OUT));
