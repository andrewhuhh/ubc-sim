// Interiors walk check: floors, roofs and decks are solid from below, doors can be walked into, and outer walls hold
// from inside. The real world is built (buildings, landmarks, storefronts) and every walk-in interior is opened in
// turn. Under every floor that has another floor above it, a fun-mode jump plus double jump and a normal jump must land
// back on the same floor, and walking up and down every staircase and ramp must end where it did without the head
// check. Every door is walked into straight on at 3, 6.5 and 14 m/s, centred and a quarter of its width either side,
// and must not stall on its own steps or against a neighbouring building (a prop in the way is only noted with -v); a
// wing's portal is crossed on every floor it opens on instead and must not meet a building's wall.
// Raised buildings and overhead walkable tops (canopies, decks) get the same jump. Stepped like main.js: 60 fps,
// Physics.headroom before resolve, then the ground snap. Every outer wall is walked into from inside on every level and
// must hold, except across a door. Every street unit's inner front (shops.js innerFront) must stay inside the unit: across
// its width, behind the front line, above its floor and under its ceiling, with no box of zero or negative size.
// node tools/interiors-walk-check.mjs [-v]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './browserish.mjs';

const THREE = await import('three');
const { loadTerrain, heightAt, GROUND } = await import('../src/world/terrain.js');
const { addLandmarks } = await import('../src/landmarks/landmarks.js');
const { prepareNorthShore } = await import('../src/landmarks/northshore.js');
const { prepareMacInnes } = await import('../src/landmarks/macinnes.js');
const { addStorefronts } = await import('../src/buildings/storefronts.js');
const { initClearance } = await import('../src/world/clear.js');
const { planSupports } = await import('../src/buildings/supports.js');
const { indexLots } = await import('../src/world/lotdata.js');
const { addBuildings } = await import('../src/buildings/buildings.js');
const { Physics, STEP } = await import('../src/world/physics.js');
const { colliders, TOP, MESH } = await import('../src/world/colliders.js');
const { Interiors } = await import('../src/interiors/interiors.js');
const { inRing } = await import('../src/interiors/clip.js');
const { drawnColliders } = await import('../src/world/drawn.js');
const { useStorefronts, innerFront, SHOP_H } = await import('../src/interiors/types/shops.js');
const { shopUnits } = await import('../src/interiors/shopunits.js');
const { GRAVITY, JUMP, GAIT } = await import('../src/player/movedata.js');

const verbose = process.argv.includes('-v');
await loadTerrain('data/terrain.bin');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/campus.json'), 'utf8'));
data.lots = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/lots.json'), 'utf8'));
const special = addLandmarks.prepare(data);
prepareNorthShore(data);
prepareMacInnes(data);
initClearance(data);
planSupports(data);
addBuildings({ data, group: new THREE.Group(), renderer: { capabilities: { getMaxAnisotropy: () => 1 } }, special, lots: indexLots(data.lots, data.buildings) });
const marks = new THREE.Group(), fronts = new THREE.Group();
addLandmarks({ data, group: marks, paint: (m) => m });
const world = { group: new THREE.Group() };
world.storefronts = addStorefronts({ data, group: fronts });
useStorefronts(world.storefronts);
const physics = new Physics(data);
for (const run = drawnColliders([marks, fronts], physics); !run.next().done; );
const interiors = new Interiors(data, world, physics, new THREE.Scene());

const TALL = 1.7, R = 0.36, DT = 1 / 60;
const terrain = (x, z) => heightAt(x, z) + GROUND;
const snap = (pos, fromY) => {
  const g = physics.groundAt(pos.x, pos.z, Math.max(pos.y, fromY), terrain(pos.x, pos.z));
  if (pos.y <= g) { pos.y = g; return true; }
  return false;
};

// A standing jump at (x, y, z): v0 off the ground, then the double jump at the apex when double is set. Returns where it lands.
function jump(x, y, z, v0, double) {
  const pos = new THREE.Vector3(x, y, z);
  let vy = v0, doubled = !double;
  for (let t = 0; t < 4; t += DT) {
    if (!doubled && vy <= 0) { vy = JUMP.double; doubled = true; }
    vy -= (vy < 0 ? GRAVITY * JUMP.fall : GRAVITY) * DT;
    const fromY = pos.y;
    pos.y += vy * DT;
    if (physics.headroom(pos, fromY, TALL) && vy > 0) vy = 0;
    physics.resolve(pos, R, TALL);
    if (snap(pos, fromY) && vy <= 0 && doubled && t > 0.1) break;
  }
  return { pos };
}

// Walk from (x0, z0) to (x1, z1) at 5.5 m/s from feet y, held to the ground like a grounded walker in main.js, with or
// without the head check. Returns where it ends.
function walk(x0, y, z0, x1, z1, head) {
  const pos = new THREE.Vector3(x0, y, z0), n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (5.5 * DT));
  for (let k = 0; k < n; k++) {
    const fromY = pos.y;
    pos.x += (x1 - x0) / n;
    pos.z += (z1 - z0) / n;
    if (head) physics.headroom(pos, fromY, TALL);
    physics.resolve(pos, R, TALL);
    pos.y = physics.groundAt(pos.x, pos.z, Math.max(pos.y, fromY), terrain(pos.x, pos.z));
  }
  return pos;
}

// Walk at velocity (vx, vz) from (x0, z0) for up to 3 s, stepped like main.js (sub-steps of at most 0.3 m, the ground
// snap once per step, gravity off a ledge). Returns where it stopped, or null once done(pos) holds.
function approach(x0, z0, vx, vz, done) {
  const pos = new THREE.Vector3(x0, 0, z0), sub = Math.min(8, Math.ceil((Math.hypot(vx, vz) * DT) / 0.3) || 1);
  pos.y = physics.groundAt(x0, z0, terrain(x0, z0) + STEP, terrain(x0, z0));
  let vy = 0;
  approach.hit = null;
  for (let t = 0; t < 3; t += DT) {
    const fromY = pos.y;
    vy -= GRAVITY * DT;
    for (let i = 0; i < sub; i++) {
      pos.x += (vx * DT) / sub;
      pos.z += (vz * DT) / sub;
      pos.y += (vy * DT) / sub;
      const h = physics.resolve(pos, R, TALL);
      if (h) approach.hit = h;
    }
    const g = physics.groundAt(pos.x, pos.z, Math.max(pos.y, fromY), terrain(pos.x, pos.z));
    if (pos.y <= g || pos.y - g < 0.25) { pos.y = g; vy = 0; }
    if (done(pos)) return null;
  }
  return pos;
}

// Walk at velocity (vx, vz) from inside rec for a second, stepped like approach. Returns how it got out, or null.
function leave(rec, x0, y0, z0, vx, vz) {
  const pos = new THREE.Vector3(x0, y0, z0), sub = Math.min(8, Math.ceil((Math.hypot(vx, vz) * DT) / 0.3) || 1);
  let vy = 0;
  for (let t = 0; t < 1; t += DT) {
    const fromY = pos.y;
    vy -= GRAVITY * DT;
    for (let i = 0; i < sub; i++) {
      const bx = pos.x, bz = pos.z;
      pos.x += (vx * DT) / sub;
      pos.z += (vz * DT) / sub;
      pos.y += (vy * DT) / sub;
      physics.resolve(pos, R, TALL);
      if (Math.hypot(pos.x - bx, pos.z - bz) > 1) return 'a step inside threw the walker over 1 m';
      if (!physics.contains(rec, pos.x, pos.z)) {
        const [cx, cz] = physics.closest(rec, pos.x, pos.z);
        return physics.doorway(rec, cx, cz, pos.y) ? null : 'walked out through an outer wall from inside';
      }
    }
    const g = physics.groundAt(pos.x, pos.z, Math.max(pos.y, fromY), terrain(pos.x, pos.z));
    if (pos.y <= g || pos.y - g < 0.25) { pos.y = g; vy = 0; }
  }
  return null;
}

// Whether a walker fits standing at (x, y, z).
const clear = (x, y, z) => {
  const p = new THREE.Vector3(x, y, z);
  physics.resolve(p, R, TALL);
  return Math.hypot(p.x - x, p.z - z) < 1e-6;
};

const fails = [], counts = { fronts: 0, floors: 0, ramps: 0, doors: 0, walls: 0, raised: 0, overhead: 0 };
const at = (x, y, z) => [+x.toFixed(1), +y.toFixed(2), +z.toFixed(1)];
const fail = (what, name, p, got) => fails.push({ what, name, at: at(...p), got: +got.toFixed(2) });

for (const rec of physics.list) {
  const e = interiors.entry(rec);
  if (!e) continue;
  interiors.openEntry(e, true);
  const st = interiors.open.get(rec);
  if (!st) continue;
  const Rm = st.room, name = e.name || rec.name || 'building';
  const covers = (sl, s, t) => (sl.rect ? s >= sl.rect[0] && s <= sl.rect[1] && t >= sl.rect[2] && t <= sl.rect[3] : !sl.poly || inRing(sl.poly, s, t)) && !Rm.holes.some((o) => o.level === sl.level && s >= o.rect[0] && s <= o.rect[1] && t >= o.rect[2] && t <= o.rect[3]);
  let tried = 0;
  for (let x = rec.minx + 1.5; x < rec.maxx - 1 && tried < 40; x += 3.1) {
    for (let z = rec.minz + 1.5; z < rec.maxz - 1 && tried < 40; z += 3.1) {
      const [s, t] = Rm.local(x, z);
      if (!Rm.inside(s, t)) continue;
      const tops = [...new Set(Rm.slabs.filter((sl) => covers(sl, s, t)).map((sl) => st.y + sl.y))].sort((a, b) => a - b);
      for (let i = 0; i + 1 < tops.length && tried < 40; i++) {
        const y = physics.groundAt(x, z, tops[i] + 0.01, terrain(x, z));
        if (Math.abs(y - tops[i]) > 0.01 || tops[i + 1] - y < TALL + 0.3) continue;
        if (physics.groundAt(x, z, tops[i + 1] - STEP - 0.05, terrain(x, z)) !== y) continue;
        if (!clear(x, y, z)) continue;
        tried++;
        counts.floors++;
        for (const [v0, double, what] of [[GAIT.fun.jump, true, 'fun double jump'], [GAIT.normal.jump, false, 'jump']]) {
          const j = jump(x, y, z, v0, double);
          if (Math.abs(j.pos.y - y) > 0.05) fail(what + ' went through the floor above', name, [x, y, z], j.pos.y - y);
        }
      }
    }
  }
  for (const r of Rm.ramps) {
    const [s0, s1, t0, t1] = r.rect, along = r.dir[1] === 's', up = r.dir[0] === '+';
    const sm = (s0 + s1) / 2, tm = (t0 + t1) / 2;
    const lo = along ? [up ? s0 - 0.6 : s1 + 0.6, tm] : [sm, up ? t0 - 0.6 : t1 + 0.6];
    const hi = along ? [up ? s1 + 0.6 : s0 - 0.6, tm] : [sm, up ? t1 + 0.6 : t0 - 0.6];
    const [ax, az] = Rm.at(...lo), [bx, bz] = Rm.at(...hi);
    const y0 = physics.groundAt(ax, az, st.y + r.y0 + 0.01, terrain(ax, az));
    if (Math.abs(y0 - st.y - r.y0) > 0.05) continue;
    counts.ramps++;
    for (const [from, to, y, what] of [[[ax, az], [bx, bz], y0, 'up'], [[bx, bz], [ax, az], walk(ax, y0, az, bx, bz, false).y, 'down']]) {
      const free = walk(from[0], y, from[1], to[0], to[1], false), held = walk(from[0], y, from[1], to[0], to[1], true);
      if (held.distanceTo(free) > 0.05) fail('the head check changes a walk ' + what + ' stairs or a ramp', name, [from[0], y, from[1]], held.y - free.y);
    }
  }
  const own = new Set(colliders.groups.get(st.key) || []);
  for (const d of rec.doors || []) {
    if (d.portal) {
      // A wing's portal (Interiors.portals) is no entrance: crossing it on any floor must not meet either building's wall.
      for (const lv of Rm.levels) {
        for (let u = -d.w / 2 + 1; u < d.w / 2 - 1; u += 2) {
          const x0 = d.x + d.ex * u - d.nx, z0 = d.z + d.ez * u - d.nz, y = st.y + lv;
          if (y < d.y - 0.5) continue;
          if (Math.abs(physics.groundAt(x0, z0, y + 0.3, terrain(x0, z0)) - y) > 0.1 || !clear(x0, y, z0)) continue;
          const pos = new THREE.Vector3(x0, y, z0);
          for (let k = 1; k <= 20; k++) {
            pos.x += d.nx * 0.1;
            pos.z += d.nz * 0.1;
            const h = physics.resolve(pos, R, TALL);
            if (h?.b) { fail('a wall across a wing portal', name, [x0, y, z0], k * 0.1); break; }
          }
        }
      }
      continue;
    }
    counts.doors++;
    for (const v of [3, 6.5, 14]) {
      for (const off of [0, -0.25, 0.25]) {
        const x0 = d.x + d.nx * 5 - d.nz * off * d.w, z0 = d.z + d.nz * 5 + d.nx * off * d.w;
        const end = approach(x0, z0, -d.nx * v, -d.nz * v, (p) => (p.x - d.x) * d.nx + (p.z - d.z) * d.nz < -0.4);
        if (!end) continue;
        const out = (end.x - d.x) * d.nx + (end.z - d.z) * d.nz, h = approach.hit;
        if (out > 0.2 && h?.shape && own.has(h.shape)) fail('stuck on the steps up to a door', name, [d.x, d.y, d.z], out);
        else if (out > 0.2 && h?.b && h.b !== rec) fail('a neighbouring building blocks a door', name, [d.x, d.y, d.z], out);
        else if (verbose) console.log('  note: ' + name + ' door at ' + at(d.x, d.y, d.z).join(',') + ' blocked ' + out.toFixed(2) + ' m out by ' + (h?.b ? 'building ' + (h.b.name || h.b.src.id) : h?.shape ? 'a prop' : 'nothing'));
      }
    }
  }
  // Outer walls hold from inside: on every level, a walker 1.2 m in from every 2 m of wall walks straight into it at 3
  // and 6.5 m/s for a second (in a building of parts, only where a part stands at that level). It must end inside unless it crossed by a door, and no step may move it more than 1 m (a
  // wall or a neighbouring footprint throwing it elsewhere).
  for (const ring of rec.rings.slice(0, 1)) {
    for (let k = 0; k < ring.length; k += 2) {
      const ax = ring[k], az = ring[k + 1], bx = ring[(k + 2) % ring.length], bz = ring[(k + 3) % ring.length], len = Math.hypot(bx - ax, bz - az);
      for (let u = 1; u < len - 1; u += 2) {
        const px = ax + ((bx - ax) * u) / len, pz = az + ((bz - az) * u) / len;
        let nx = -(bz - az) / len, nz = (bx - ax) / len;
        if (!physics.contains(rec, px + nx * 0.5, pz + nz * 0.5)) { nx = -nx; nz = -nz; }
        if (physics.doorway(rec, px, pz, st.y + 1)) continue;
        const sx = px + nx * 1.2, sz = pz + nz * 1.2;
        const [ls, lt] = Rm.local(sx, sz);
        for (const lv of Rm.levels) {
          if (!Rm.within(ls, lt, lv + 1)) continue;
          const y = physics.groundAt(sx, sz, st.y + lv + 0.3, terrain(sx, sz));
          if (Math.abs(y - st.y - lv) > 0.1 || !clear(sx, y, sz)) continue;
          for (const v of [3, 6.5]) {
            counts.walls++;
            const out = leave(rec, sx, y, sz, -nx * v, -nz * v);
            if (out) fail(out, name, [px, y, pz], v);
          }
        }
      }
    }
  }
  interiors.close(st);
}

// Raised buildings (walkways and bridges over a path): a jump under one stays under it.
for (const b of physics.list) {
  if (b.open || b.m - terrain((b.minx + b.maxx) / 2, (b.minz + b.maxz) / 2) < TALL + 0.3) continue;
  const x = (b.minx + b.maxx) / 2, z = (b.minz + b.maxz) / 2;
  if (!physics.contains(b, x, z)) continue;
  const y = physics.groundAt(x, z, terrain(x, z) + 0.01, terrain(x, z));
  if (b.m - y < TALL + 0.3 || b.top - y > 12 || !clear(x, y, z)) continue;
  counts.raised++;
  const j = jump(x, y, z, GAIT.fun.jump, true);
  if (Math.abs(j.pos.y - y) > 0.05 || Math.hypot(j.pos.x - x, j.pos.z - z) > 0.01) fail('fun double jump went through a raised building', b.name || 'building', [x, y, z], j.pos.y - y);
}

// Overhead walkable tops (canopies, decks, roofs over open ground) within a double jump.
const seen = new Set();
for (const cell of colliders.cells.values()) {
  for (const s of cell) {
    if (seen.has(s) || !(s.f & TOP) || s.k === 1 || (s.k === 2 && Math.min(s.hx, s.hz) < 0.5)) continue;
    seen.add(s);
    for (const [u, v] of [[0, 0], [0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) {
      const x = s.x + (u * s.hx * s.ux - v * s.hz * s.uz), z = s.z + (u * s.hx * s.uz + v * s.hz * s.ux);
      if (!colliders.inside(s, x, z) || colliders.topAt(s, x, z) <= s.y0 || physics.buildingAt(x, z)) continue;
      const y = physics.groundAt(x, z, terrain(x, z) + 0.01, terrain(x, z));
      if (s.y0 - y < TALL + 0.3 || s.y1 - y > 7 || !clear(x, y, z)) continue;
      counts.overhead++;
      const j = jump(x, y, z, GAIT.fun.jump, true);
      // A top drawn from a mesh (world/drawn.js) may hang a fascia that nudges the jump aside; it must still stay under.
      const moved = s.f & MESH ? j.pos.y > s.y0 - TALL : Math.abs(j.pos.y - y) > 0.05 || Math.hypot(j.pos.x - x, j.pos.z - z) > 0.01;
      if (moved) fail('fun double jump went through an overhead top', 'collider', [x, y, z], j.pos.y - y);
      break;
    }
  }
}

const sites = new Map();
for (const f of world.storefronts.fronts) (sites.get(f.b) || sites.set(f.b, []).get(f.b)).push(f);
for (const fronts of sites.values()) {
  for (const u of shopUnits(fronts)) {
    if (u.kiosk) continue;
    counts.fronts++;
    for (const [a, d, y, w, h, dd] of innerFront(u, '#000')) {
      const off = Math.max(Math.abs(a) + w / 2 - u.W / 2, dd / 2 - d, d + dd / 2 - u.D, -y, y + h - SHOP_H);
      if (w <= 0 || h <= 0 || dd <= 0) fail('an inner front box has no size', u.f.shop.n, [u.f.x, 0, u.f.z], Math.min(w, h, dd));
      else if (off > 0.005) fail('an inner front box leaves its unit or sits below its floor', u.f.shop.n, [u.f.x, 0, u.f.z], off);
    }
  }
}

console.log('interiors walk check: ' + counts.fronts + ' inner fronts, ' + counts.floors + ' floors under a floor, ' + counts.ramps + ' stairs and ramps, ' + counts.doors + ' doors, ' + counts.walls + ' walks into outer walls from inside, ' + counts.raised + ' raised buildings, ' + counts.overhead + ' overhead tops');
const groups = new Map();
for (const f of fails) (groups.get(f.what) || groups.set(f.what, []).get(f.what)).push(f);
for (const [what, list] of groups) {
  console.log('FAIL ' + what + ': ' + list.length);
  for (const f of list.slice(0, verbose ? Infinity : 5)) console.log('  ' + f.name + ' at ' + f.at.join(',') + ' (' + f.got + ')');
}
if (fails.length) process.exit(1);
console.log('ok');
