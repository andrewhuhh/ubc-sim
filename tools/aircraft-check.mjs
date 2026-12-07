// Checks the aircraft schedule and routes (src/world/aircraftdata.js, drawn by src/world/aircraft.js) against the
// terrain: the floatplane lane is open water deep enough to land on and its approach clears the land, every helicopter
// route clears the ground, the schedule is deterministic and lands near its intended rates, the jets in the air at once
// never outnumber the pool, and flights of one kind never overlap. Run: node tools/aircraft-check.mjs
import './browserish.mjs';

const T = await import('../src/world/terrain.js');
await T.loadTerrain('data/terrain.bin');
const A = await import('../src/world/aircraftdata.js');

const fails = [];
const fail = (msg) => fails.push(msg);
const ground = (x, z) => Math.max(T.heightAt(x, z), T.WATER_LEVEL);

if (A.WATER !== T.WATER_LEVEL) fail('aircraftdata WATER ' + A.WATER + ' differs from terrain WATER_LEVEL ' + T.WATER_LEVEL);

// The floatplane: water at least 4 m deep under the lane's water legs, 30 m either side of the track; land and
// shallows cleared by 60 m on approach; nothing but water at least 2 m deep under the flare.
const S = A.SEAPLANE, p = { x: 0, y: 0, z: 0, on: false, v: 0 }, touch = A.PHASES[0].s + A.PHASES[1].s;
const h = (S.heading * Math.PI) / 180, nx = Math.cos(h), nz = Math.sin(h);
for (let t = 0; t <= S.fly; t += 0.25) {
  A.seaplaneAt({ arrive: true, fly: S.fly }, t, p);
  if (p.on) {
    for (const off of [-30, 0, 30]) {
      const d = T.WATER_LEVEL - T.heightAt(p.x + nx * off, p.z + nz * off);
      if (d < 4) fail('floatplane lane only ' + d.toFixed(1) + ' m deep at ' + Math.round(p.x + nx * off) + ', ' + Math.round(p.z + nz * off) + ' (t ' + t + ' s)');
    }
    if (!A.inLane(p.x, p.z)) fail('floatplane on the water outside its lane at ' + Math.round(p.x) + ', ' + Math.round(p.z));
  } else {
    const clear = p.y - ground(p.x, p.z), dry = T.heightAt(p.x, p.z) > T.WATER_LEVEL - 2;
    if (dry && clear < 60) fail('floatplane approach ' + clear.toFixed(0) + ' m over land at ' + Math.round(p.x) + ', ' + Math.round(p.z) + ' (t ' + t + ' s)');
    if (dry && t >= touch - 14) fail('floatplane flare over land or shallows at ' + Math.round(p.x) + ', ' + Math.round(p.z));
  }
}
const lane = { arrive: false, fly: S.fly };
A.seaplaneAt(lane, S.fly, p);
const far = Math.hypot(p.x - S.at[0], p.z - S.at[1]);
if (far < 3000) fail('floatplane taxi ends only ' + Math.round(far) + ' m from touchdown: it would vanish in sight');

// Helicopters: 120 m over the ground along every route.
for (const r of A.ROUTES) {
  for (const back of [false, true]) {
    const rec = { route: r, back, fly: r.len / A.HELI.speed };
    for (let t = 0; t <= rec.fly; t += 0.5) {
      A.heliAt(rec, t, p);
      const clear = p.y - ground(p.x, p.z);
      if (clear < 120) fail('helicopter ' + r.name + ' ' + clear.toFixed(0) + ' m over the ground at ' + Math.round(p.x) + ', ' + Math.round(p.z));
    }
  }
}

// The schedule over a week from a fixed day: the same answer twice, rates in range, the jet pool never short, no two
// helicopters or floatplanes at once.
const DAY = 86400, t0 = 20000 * DAY, days = 7, J = A.JETS;
let jets = 0, low = 0, most = 0, mostLow = 0;
const recs = [];
for (let k = Math.floor(t0 / J.slot) - 4; k < (t0 + days * DAY) / J.slot; k++) {
  const a = A.jet(k, {}), b = A.jet(k, {});
  if (JSON.stringify(a) !== JSON.stringify(b)) fail('jet ' + k + ' differs between calls');
  if (!a) continue;
  recs.push(a);
  if (a.start >= t0) (jets++, (low += a.low));
}
for (let t = t0; t < t0 + days * DAY; t += 5) {
  const up = recs.filter((r) => t >= r.start && t <= r.end);
  most = Math.max(most, up.length);
  mostLow = Math.max(mostLow, up.filter((r) => r.low).length);
}
const perHour = jets / (days * 24), lowShare = low / jets;
if (perHour < 10 || perHour > 22) fail('jets per hour ' + perHour.toFixed(1) + ' (want 10 to 22, one every few minutes)');
if (lowShare < 0.35 || lowShare > 0.65) fail('share of jets on Low ' + lowShare.toFixed(2));
if (most > J.pool) fail(most + ' jets up at once, pool ' + J.pool);
const kinds = [['helicopter', A.heli, A.HELI.slot], ['floatplane', A.seaplane, S.slot]];
const rates = {};
for (const [name, make, slot] of kinds) {
  let n = 0, prevEnd = -Infinity;
  for (let k = Math.floor(t0 / slot); k < (t0 + days * DAY) / slot; k++) {
    const r = make(k, {});
    if (!r) continue;
    n++;
    if (r.start < prevEnd) fail(name + ' ' + k + ' starts before the last one ends');
    if (r.start < k * slot || r.end > (k + 1) * slot) fail(name + ' ' + k + ' leaves its slot');
    prevEnd = r.end;
  }
  rates[name] = n / days;
  if (n / days < 12 || n / days > 48) fail(name + 's per day ' + (n / days).toFixed(1) + ' (want 12 to 48: rare)');
}

if (fails.length) {
  console.error('aircraft-check: ' + fails.length + ' problem(s)\n  ' + [...new Set(fails)].slice(0, 30).join('\n  '));
  process.exit(1);
}
console.log('aircraft-check: ok (' + perHour.toFixed(1) + ' jets/h, ' + Math.round(lowShare * 100) + '% on Low, at most ' + most + ' up of ' + J.pool + ' (' + mostLow + ' on Low); ' + rates.helicopter.toFixed(1) + ' helicopters and ' + rates.floatplane.toFixed(1) + ' floatplanes a day)');
