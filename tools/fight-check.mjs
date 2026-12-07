// Checks the seasonal ball fight zones (activities/ballfight/fightdata.js): the baked file matches what
// tools/fight-zones.mjs makes from the current data, no zone touches a school, childcare, the hospital or a residence
// (with MARGIN m to spare) or another zone, and every respawn point sits inside its zone on open ground: off the
// beach, out of buildings and water, and clear of tree trunks; so does each zone's podium, with room around it.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ZONES, EXCLUDE, FIGHT, inZone, excluded } from '../src/activities/ballfight/fightdata.js';

const ROOT = new URL('../', import.meta.url);
const data = JSON.parse(readFileSync(new URL('data/campus.json', ROOT)));
const MARGIN = 10, TRUNK = 1.5, WATER = -1.1, PODIUM_R = 2.4;
const bad = [];

const baked = readFileSync(new URL('src/activities/ballfight/fightzones.js', ROOT), 'utf8');
const fresh = execFileSync(process.execPath, ['tools/fight-zones.mjs', '--print'], { cwd: ROOT, encoding: 'utf8' });
if (baked !== fresh) bad.push('src/activities/ballfight/fightzones.js is stale: run node tools/fight-zones.mjs');

const inRing = (p, x, z) => {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
const gap = (p, x, z) => {
  if (inRing(p, x, z)) return 0;
  let d = Infinity;
  for (let i = 0; i < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], bx = p[(i + 2) % p.length], bz = p[(i + 3) % p.length];
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return d;
};

if (!EXCLUDE.some((e) => e.kind === 'school') || !EXCLUDE.some((e) => e.kind === 'childcare') || !EXCLUDE.some((e) => e.kind === 'hospital') || !EXCLUDE.some((e) => e.kind === 'residence')) bad.push('EXCLUDE is missing a kind (school, childcare, hospital, residence)');
const water = data.areas.filter((a) => a.p?.length && (a.t === 'water' || a.t === 'pool'));
const trees = data.trees;
const ids = new Set();
for (const z of ZONES) {
  if (ids.has(z.id)) bad.push(z.id + ' is listed twice');
  ids.add(z.id);
  for (const e of EXCLUDE) if (gap(e.p, z.x, z.z) < z.r + MARGIN) bad.push(z.id + ' is within ' + MARGIN + ' m of ' + e.kind + ' ' + e.name);
  for (const o of ZONES) if (o !== z && Math.hypot(o.x - z.x, o.z - z.z) < o.r + z.r) bad.push(z.id + ' overlaps ' + o.id);
  const [px, py, pz, yaw] = z.podium || [];
  if (![px, py, pz, yaw].every(Number.isFinite)) bad.push(z.id + ' has no podium');
  else {
    for (let a = -PODIUM_R; a <= PODIUM_R; a += PODIUM_R / 2) for (let b = -PODIUM_R; b <= PODIUM_R; b += PODIUM_R / 2) {
      const x = px + a, sz = pz + b, at = z.id + ' podium ' + x + ',' + sz;
      if (!inZone(z, x, sz)) bad.push(at + ' is outside its zone');
      if (excluded(x, sz)) bad.push(at + ' is in an excluded area');
      if (data.buildings.some((b) => inRing(b.p, x, sz))) bad.push(at + ' is in a building');
      if (water.some((w) => inRing(w.p, x, sz))) bad.push(at + ' is in water');
    }
    if (trees.some((t) => Math.hypot(t[0] - px, t[1] - pz) < PODIUM_R + TRUNK)) bad.push(z.id + ' podium is on a tree');
    if (!(py > WATER + 0.5)) bad.push(z.id + ' podium is at sea level');
  }
  if (z.spawns.length < 3) bad.push(z.id + ' has ' + z.spawns.length + ' respawn points (3 or more)');
  for (const [x, y, sz] of z.spawns) {
    const at = z.id + ' respawn ' + x + ',' + sz;
    if (!inZone(z, x, sz)) bad.push(at + ' is outside its zone');
    if (excluded(x, sz)) bad.push(at + ' is in an excluded area');
    if (!(y > WATER + 0.5)) bad.push(at + ' is at sea level (' + y + ')');
    const b = data.buildings.find((b) => inRing(b.p, x, sz));
    if (b) bad.push(at + ' is inside ' + (b.n || 'building ' + b.id));
    if (water.some((a) => inRing(a.p, x, sz))) bad.push(at + ' is in water');
    if (trees.some((t) => Math.hypot(t[0] - x, t[1] - sz) < TRUNK)) bad.push(at + ' is on a tree');
  }
}
if (!(FIGHT.pips === 3 && FIGHT.charges === 5 && FIGHT.speed >= 100 && FIGHT.cadence > 0 && FIGHT.gravity > 0 && FIGHT.gravity < 1)) bad.push('FIGHT rules out of shape');

if (bad.length) {
  console.error(bad.join('\n'));
  process.exit(1);
}
console.log('fight zones ok: ' + ZONES.length + ' zones, ' + ZONES.reduce((n, z) => n + z.spawns.length, 0) + ' respawn points, ' + EXCLUDE.length + ' excluded areas');
