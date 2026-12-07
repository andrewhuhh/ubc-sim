// Writes src/activities/ballfight/fightzones.js: the seasonal ball fight zones (activities/ballfight/fightdata.js),
// each with its respawn points snapped to the ground, its podium (where the round's top 3 stand) and the beach cut out, and the areas where no fight or zombie
// may happen: schools, childcare, the hospital and residences. Rerun after the terrain or campus data changes;
// tools/fight-check.mjs fails when the baked file no longer matches.
//   node tools/fight-zones.mjs           rewrite the file
//   node tools/fight-zones.mjs --print   print it instead (the check compares this)
import { readFileSync, writeFileSync } from 'node:fs';
import { ROOT } from './browserish.mjs';

const root = new URL('../', import.meta.url);
const T = await import('../src/world/terrain.js');
process.chdir(ROOT);
await T.loadTerrain('data/terrain.bin');
const { heightAt, WATER_LEVEL } = T;
const data = JSON.parse(readFileSync(new URL('data/campus.json', root)));

/**
 * The zones as placed for the v2 proposal (UBCS-281): centre, radius and 3 or 4 respawn points on open ground. A beach
 * (sand under BEACH m) inside a zone is cut out of it, so the Trail 6 bluffs stop at the top of the sand at Wreck Beach.
 */
const ZONES = [
  { id: 'trail6', name: 'Trail 6 bluffs', x: -1175, z: -235, r: 100, spawns: [[-1130.6, -204.9], [-1207.1, -190.6], [-1221.4, -267.1], [-1144.9, -281.4]], podium: [-1152, -287] },
  { id: 'rose', name: 'Rose Garden terraces', x: -905, z: -930, r: 105, spawns: [[-855.3, -892.4], [-935.6, -883.3], [-953.7, -963.6], [-873.4, -978.7]], podium: [-893, -918] },
  { id: 'buchanan', name: 'Buchanan & Main Mall', x: -690, z: -865, r: 105, spawns: [[-649.3, -836.4], [-723.6, -818.3], [-738.7, -898.6], [-658.4, -913.7]], podium: [-681, -856] },
  { id: 'nest', name: 'Nest rooftops', x: -430, z: -730, r: 100, spawns: [[-370.6, -705.9], [-462.1, -685.6], [-476.4, -762.1], [-360.9, -800.4]], podium: [-449, -710] },
  { id: 'spanish', name: 'Pacific Spirit: Spanish Trail', x: 620, z: -860, r: 140, spawns: [[685.6, -817.5], [575.5, -797.4], [555.4, -904.5], [662.5, -924.6]], podium: [591, -841] },
  { id: 'stadium', name: 'Thunderbird Stadium bowl', x: -90, z: 700, r: 125, spawns: [[-28.3, 764.8], [-132.8, 752.7], [-159.7, 660.2]], podium: [-89, 701] },
  { id: 'grandfir', name: 'Grand Fir cliffs', x: -400, z: 890, r: 120, spawns: [[-346.5, 926.3], [-438.3, 943.5], [-452.5, 851.7], [-363.7, 834.5]], podium: [-403, 887] },
];
const BEACH = 6;
/**
 * The podium's camera (activities/ballfight/podium.js PODIUM.cam): the shot sits `off` radians round from the front at
 * `far` to `near` m, `eye` m up. The podium faces the way, of `turns` tried, closest to the zone's centre where that
 * whole push-in stays clear: out of buildings, `trunk` m from trees and above the ground.
 */
/** Half the podium's footprint in metres (three 1.5 m steps side by side): it stands on the lowest ground under it. */
const PODIUM_R = 2.4;
const SHOT = { off: 0.52, far: 8.2, near: 5.6, eye: 0.7, turns: 32, trunk: 1.5, clear: 0.25 };
/** UBC Hospital's buildings (the campus data tags none of them). */
const HOSPITAL = ['Koerner Pavilion', 'Detwiller Pavilion', 'Purdy Pavilion'];

const r1 = (v) => Math.round(v * 10) / 10;
const ring = (p) => p.map(r1);
const touches = (p, x, z, r) => {
  for (let i = 0; i < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], bx = p[(i + 2) % p.length], bz = p[(i + 3) % p.length];
    const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(ax + dx * t - x, az + dz * t - z) < r) return true;
  }
  return false;
};
const lowest = (p) => {
  let h = Infinity;
  for (let i = 0; i < p.length; i += 2) h = Math.min(h, heightAt(p[i], p[i + 1]));
  return h;
};

const exclude = [
  ...data.sites.filter((s) => s.p?.length && (s.t === 'school' || s.t === 'residence')).map((s) => ({ kind: s.k === 'amenity=childcare' ? 'childcare' : s.t, name: s.n, p: ring(s.p) })),
  ...data.buildings.filter((b) => b.a === 'childcare' || /child care/i.test(b.n || '')).map((b) => ({ kind: 'childcare', name: b.n || 'Child care', p: ring(b.p) })),
  ...data.buildings.filter((b) => HOSPITAL.includes(b.n)).map((b) => ({ kind: 'hospital', name: b.n, p: ring(b.p) })),
];

const inRing = (p, x, z) => {
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const xi = p[i], zi = p[i + 1], xj = p[j], zj = p[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
/** Whether the camera's whole push-in toward a podium at (x, y, z) facing `yaw` stays clear. */
const clearShot = (x, y, z, yaw) => {
  const a = yaw + SHOT.off;
  for (let d = SHOT.near; d <= SHOT.far + 1e-6; d += 0.65) {
    const cx = x + Math.sin(a) * d, cz = z + Math.cos(a) * d;
    if (T.heightAt(cx, cz) > y + SHOT.eye - SHOT.clear) return false;
    if (data.buildings.some((b) => inRing(b.p, cx, cz))) return false;
    if (data.trees.some((t) => Math.hypot(t[0] - cx, t[1] - cz) < SHOT.trunk)) return false;
  }
  return true;
};
const facing = (z, x, sz, y) => {
  const toward = Math.atan2(z.x - x, z.z - sz);
  for (let i = 0; i < SHOT.turns; i++) {
    const yaw = toward + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((2 * Math.PI) / SHOT.turns);
    if (clearShot(x, y, sz, yaw)) return Math.round(Math.atan2(Math.sin(yaw), Math.cos(yaw)) * 1000) / 1000;
  }
  throw new Error(z.id + ': no clear shot of the podium');
};

const zones = ZONES.map((z) => {
  const cut = data.areas.filter((a) => a.t === 'sand' && a.p?.length && lowest(a.p) < BEACH && touches(a.p, z.x, z.z, z.r)).map((a) => ring(a.p));
  const [px, pz] = z.podium;
  let low = Infinity;
  for (let a = -PODIUM_R; a <= PODIUM_R; a += PODIUM_R / 2) for (let b = -PODIUM_R; b <= PODIUM_R; b += PODIUM_R / 2) low = Math.min(low, heightAt(px + a, pz + b));
  const py = r1(Math.max(low, WATER_LEVEL));
  return { id: z.id, name: z.name, x: z.x, z: z.z, r: z.r, podium: [px, py, pz, facing(z, px, pz, py)], spawns: z.spawns.map(([x, sz]) => [x, r1(Math.max(heightAt(x, sz), WATER_LEVEL)), sz]), cut };
});

const out = `// Generated by tools/fight-zones.mjs from data/terrain.bin and data/campus.json; don't edit by hand.
// ZONES: the ball fight zones, a circle (x, z, r) less its cut polygons (a beach), with the podium [x, y, z, facing] and respawn points [x, y, z].
// EXCLUDE: schools, childcare, the hospital and residences, where no fight or Zombie Night happens.
export const ZONES = [
${zones.map((z) => '  ' + JSON.stringify(z) + ',').join('\n')}
];

export const EXCLUDE = [
${exclude.map((e) => '  ' + JSON.stringify(e) + ',').join('\n')}
];
`;
if (process.argv.includes('--print')) process.stdout.write(out);
else {
  writeFileSync(new URL('src/activities/ballfight/fightzones.js', root), out);
  console.log('zones', zones.length, 'cuts', zones.reduce((n, z) => n + z.cut.length, 0), 'exclusions', exclude.length);
}
