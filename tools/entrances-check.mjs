// Entrances check: every door of every interior can be reached on foot from open ground and leads in to the floor it
// opens on; the named entrances in ENTRANCES stand where they should. The world is built as interiors-walk-check builds
// it (buildings, landmarks, storefronts and their colliders, no renderer) and each building's interior is opened (those
// in ENTRANCES first, matched by id and name). For every door it opens (a wing's portal
// aside): a walker flood-fills a 0.5 m grid from open ground 16 m out to the door's foot (1 m outside it), stepped like
// interiors-walk-check, then walks in straight on at 3 m/s and must arrive `reach` metres inside (1.2 m for a door that
// isn't named), standing on the door's own floor, and walk back out. A named entrance must also stand within 1.5 m of
// its spot on its level, so moving, dropping or re-levelling one fails. interiors-walk-check fails a door only when a
// walker stalls more than 0.2 m out, which a wall across the doorway (0.25 m in) never makes it do; this check fails it.
// Nor may drawn geometry close a doorway with no collider to stop the walker (a shut door a facade draws across it): see
// blocker below.
// A door in KNOWN fails for a documented reason and is listed, not failed; one that passes again must come off it.
// The doors each interior opens with a frame of its own are the doors the shell paints (src/buildings/opendoors.js):
// the table must be what this run opened, and --write rewrites it.
// node tools/entrances-check.mjs [-v] [--write] [building name ...]   (names: only those, without the opendoors.js test)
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
const { Physics } = await import('../src/world/physics.js');
const { Interiors, HOLE } = await import('../src/interiors/interiors.js');
const { drawnColliders } = await import('../src/world/drawn.js');
const { useStorefronts } = await import('../src/interiors/types/shops.js');
const { GRAVITY } = await import('../src/player/movedata.js');
const { paintMaterial } = await import('../src/render/paint.js');

/**
 * Buildings by campus id, with their named entrances: at [s, t] in the interior's frame, level (an index into its
 * levels) and reach (metres a walker must get in straight on, on that floor). Every other door of the building is
 * checked with a 1.2 m reach (past its threshold) on its own floor.
 */
const ENTRANCES = {
  2116: {
    name: 'Irving K. Barber Learning Centre',
    doors: [
      { name: 'East Mall (Level 1, at grade)', at: [10.5, -29.66], level: 0, reach: 3.5 },
      // Straight on through the heritage hall, between the twin stairs, to the Level 2 foyer.
      { name: 'Main Mall heritage steps (Level 2)', at: [10.8, 29.66], level: 1, reach: 33 },
      { name: 'Agricultural Road (Level 1, south-east stair)', at: [65.44, -25.4], level: 0, reach: 4 },
    ],
  },
  2114: { name: 'Walter C. Koerner Library', doors: [] },
  426: { name: 'AMS Student Nest', doors: [] },
};

/** Doors that fail for a documented reason, by building name and the door's world [x, z] (within 2 m). */
const DECK = 'a deck parkade: the walker stands on the ground deck 0.17 m under the door level the interior records';
const SHOP = 'a shop fitting stands 1.3 m inside the door; the walker goes round it';
const KNOWN = [
  { b: 'West Parkade', at: [-804.3, -266.4], why: DECK },
  { b: 'West Parkade', at: [-809.8, -254.2], why: DECK },
  { b: 'West Parkade', at: [-771.6, -182.6], why: DECK },
  { b: 'West Parkade', at: [-756.1, -281.9], why: DECK },
  { b: 'West Parkade', at: [-717.7, -210.7], why: DECK },
  { b: 'The Mews', at: [648.4, 645.2], why: SHOP },
  { b: 'The Mews', at: [657.1, 661.1], why: SHOP },
  { b: 'Tapestry at Wesbrook Village - Building 1', at: [727.3, 662.0], why: SHOP },
  { b: 'Building', at: [595.6, -552.6], why: SHOP },
];

const verbose = process.argv.includes('-v'), only = process.argv.slice(2).filter((a) => !a.startsWith('-'));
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
// Landmarks take the paint material as world.js gives it, so the door holes an open interior cuts (interiors.js
// cutMaterial) reach the same materials as in the game.
addLandmarks({ data, group: marks, paint: (m, o) => paintMaterial(m, { ...o, far: true }) });
const world = { group: new THREE.Group() };
world.storefronts = addStorefronts({ data, group: fronts });
useStorefronts(world.storefronts);
world.group.add(marks, fronts);
world.group.updateMatrixWorld(true);
const physics = new Physics(data);
for (const run = drawnColliders([marks, fronts], physics); !run.next().done; );
const interiors = new Interiors(data, world, physics, new THREE.Scene());

const TALL = 1.7, R = 0.36, DT = 1 / 60, H = 0.5, OUT = 16;
const terrain = (x, z) => heightAt(x, z) + GROUND;
const clear = (x, y, z) => {
  const p = new THREE.Vector3(x, y, z);
  physics.resolve(p, R, TALL);
  return Math.hypot(p.x - x, p.z - z) < 1e-6;
};

// Walk from (x0, y, z0) to (x1, z1) at 5.5 m/s, held to the ground; returns where it ends.
function walk(x0, y, z0, x1, z1) {
  const pos = new THREE.Vector3(x0, y, z0), n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / (5.5 * DT)));
  for (let k = 0; k < n; k++) {
    const fromY = pos.y;
    pos.x += (x1 - x0) / n;
    pos.z += (z1 - z0) / n;
    physics.headroom(pos, fromY, TALL);
    physics.resolve(pos, R, TALL);
    pos.y = physics.groundAt(pos.x, pos.z, Math.max(pos.y, fromY), terrain(pos.x, pos.z));
  }
  return pos;
}

// Walk at velocity (vx, vz) from (x0, y0, z0) for up to secs, stepped like main.js (sub-steps of at most 0.3 m, the
// ground snap once per step, gravity off a ledge). Returns where it stopped, or null once done(pos) holds.
function stride(x0, y0, z0, vx, vz, secs, done) {
  const pos = new THREE.Vector3(x0, y0, z0), sub = Math.min(8, Math.ceil((Math.hypot(vx, vz) * DT) / 0.3) || 1);
  let vy = 0;
  for (let t = 0; t < secs; t += DT) {
    const fromY = pos.y;
    vy -= GRAVITY * DT;
    for (let i = 0; i < sub; i++) {
      pos.x += (vx * DT) / sub;
      pos.z += (vz * DT) / sub;
      pos.y += (vy * DT) / sub;
      physics.resolve(pos, R, TALL);
    }
    const g = physics.groundAt(pos.x, pos.z, Math.max(pos.y, fromY), terrain(pos.x, pos.z));
    if (pos.y <= g || pos.y - g < 0.25) { pos.y = g; vy = 0; }
    if (done(pos)) return null;
  }
  return pos;
}

// Whether a walker gets on foot from open ground (OUT m out, outside every footprint, on the terrain) to within 0.75 m
// of (fx, fz): a flood fill over a 0.5 m grid round it, each move a walk to the next cell that must land on it.
function reachable(fx, fz) {
  const key = (i, j, y) => i + ',' + j + ',' + Math.round(y * 2), seen = new Set(), q = [], N = Math.ceil(OUT / H);
  for (let i = -N; i <= N; i++) {
    for (let j = -N; j <= N; j++) {
      const d = Math.hypot(i, j) * H;
      if (d < OUT - 0.75 || d > OUT) continue;
      const x = fx + i * H, z = fz + j * H, ty = terrain(x, z);
      if (physics.buildingAt(x, z)) continue;
      const y = physics.groundAt(x, z, ty + 0.3, ty);
      if (Math.abs(y - ty) > 0.3 || !clear(x, y, z)) continue;
      seen.add(key(i, j, y));
      q.push([i, j, y]);
    }
  }
  const seeds = q.length;
  for (let k = 0; k < q.length; k++) {
    const [i, j, y] = q[k];
    if (Math.hypot(i, j) * H <= 0.75) return { seeds, nodes: q.length };
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const ni = i + di, nj = j + dj;
      if (Math.hypot(ni, nj) * H > OUT) continue;
      const tx = fx + ni * H, tz = fz + nj * H, p = walk(fx + i * H, y, fz + j * H, tx, tz);
      if (Math.hypot(p.x - tx, p.z - tz) > 0.05) continue;
      const kk = key(ni, nj, p.y);
      if (seen.has(kk)) continue;
      seen.add(kk);
      q.push([ni, nj, p.y]);
    }
  }
  return { seeds, nodes: q.length, none: true };
}

// What a walker sees through a doorway: sight lines straight in, every SIGHT_STEP m across the opening at knee, chest
// and head height (SIGHT_JAMB m in from the jambs, clear of frames and reveals), from SIGHT_OUT m outside to SIGHT_IN m inside (HOLE, the depth a door hole cuts), against the drawn landmarks, storefronts and the
// interior itself (its door panels aside). A hit inside one of the open interior's door holes on a material the hole
// cuts is not drawn; anything else is geometry across the opening, collider or not (a wall drawn without one, a
// decorative door shut across it). The doorway is closed when, at any of the three heights, no clear run of sight lines
// is SIGHT_CLEAR m wide (or three quarters of a narrower opening): a mullion or post leaves the run either side of it,
// a shut door or a wall leaves none. Fittings further in are the walk's to find.
const SIGHT_OUT = HOLE + 0.2, SIGHT_IN = HOLE, SIGHT_STEP = 0.15, SIGHT_CLEAR = 0.8, SIGHT_JAMB = 0.2;
const drawn = [];
world.group.traverse((o) => {
  if (!o.isMesh || !o.geometry?.attributes.position) return;
  if (o.isInstancedMesh) o.computeBoundingBox();
  else if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
  drawn.push({ o, box: (o.isInstancedMesh ? o.boundingBox : o.geometry.boundingBox).clone().applyMatrix4(o.matrixWorld) });
});
const caster = new THREE.Raycaster(), ORIGIN = new THREE.Vector3(), DIR = new THREE.Vector3();
const holed = (st, p) => [...st.doors.map((d) => ({ x: d.x, y: d.y + d.h / 2, z: d.z, ux: d.ex, uz: d.ez, hs: d.w / 2, hy: d.h / 2, ht: HOLE })), ...st.cuts].some((c) => {
  const dx = p.x - c.x, dz = p.z - c.z;
  return Math.abs(dx * c.ux + dz * c.uz) < c.hs && Math.abs(p.y - c.y) < c.hy && Math.abs(dz * c.ux - dx * c.uz) < c.ht;
});
/** The doorway's narrowest clear width over the three heights, and the nearest hit at it, or null when it is clear. */
function blocker(st, d) {
  const r = Math.max(d.w, 2) / 2 + 3, box = new THREE.Box3(new THREE.Vector3(d.x - r, d.y, d.z - r), new THREE.Vector3(d.x + r, d.y + d.h, d.z + r));
  const list = drawn.filter((m) => m.box.intersectsBox(box)).map((m) => m.o);
  st.group.updateMatrixWorld(true);
  st.group.traverse((o) => { if (o.isMesh && o !== st.panels) list.push(o); });
  const span = d.w - 2 * SIGHT_JAMB, n = Math.max(1, Math.round(span / SIGHT_STEP)), worst = { clear: Infinity };
  for (const v of [0.5, 1.2, Math.min(1.75, d.h - 0.3)]) {
    let run = 0, best = 0, first = null;
    for (let k = 0; k <= n; k++) {
      const u = -span / 2 + (k * span) / n;
      ORIGIN.set(d.x + d.ex * u + d.nx * SIGHT_OUT, d.y + v, d.z + d.ez * u + d.nz * SIGHT_OUT);
      caster.set(ORIGIN, DIR.set(-d.nx, 0, -d.nz));
      caster.far = SIGHT_OUT + SIGHT_IN;
      const hit = caster.intersectObjects(list, false).find((h) => {
        const m = Array.isArray(h.object.material) ? h.object.material[h.face?.materialIndex ?? 0] : h.object.material;
        return !(m?.customProgramCacheKey?.().endsWith('-cut') && holed(st, h.point));
      });
      if (hit) {
        run = 0;
        first ??= { at: hit.distance - SIGHT_OUT, inside: st.group.getObjectById(hit.object.id) === hit.object };
      } else best = Math.max(best, (run += 1) * (span / n));
    }
    if (first && best < worst.clear) Object.assign(worst, { clear: best, v, ...first });
  }
  return worst.clear < Math.min(SIGHT_CLEAR, 0.75 * span) - 1e-6 ? worst : null;
}

const fails = [], excused = [], painted = [], used = new Set();
const r1 = (v) => Math.round(v * 10) / 10 || 0;
const centre = (p) => {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [x / (p.length / 2), z / (p.length / 2)];
};
let checked = 0;
const list = [];
for (const [id, spec] of Object.entries(ENTRANCES)) {
  const rec = physics.list.find((r) => String(r.src?.id) === id && (r.src.n || '') === spec.name);
  if (!rec || !interiors.entry(rec)) fails.push(spec.name + ': no building ' + id + ' with an interior');
  else list.push([rec, spec]);
}
// Every other building with an interior, every door: reached, walked 1.2 m in on its floor and back out.
for (const rec of physics.list) {
  const e = !list.some(([r]) => r === rec) && interiors.entry(rec);
  if (e) list.push([rec, { name: e.name + (e.b.id != null ? ' #' + e.b.id : ''), doors: [] }]);
}
for (const [rec, spec] of list) {
  if (only.length && !only.includes(rec.src.n || '')) continue;
  const e = interiors.entry(rec);
  interiors.openEntry(e, true);
  const st = interiors.open.get(rec), Rm = st.room, doors = (rec.doors || []).filter((d) => !d.portal), named = new Map();
  for (const n of spec.doors) {
    const y = st.y + Rm.ly(n.level), d = doors.find((d) => Math.hypot(d.s - n.at[0], d.t - n.at[1]) < 1.5 && Math.abs(d.y - y) < 0.05);
    if (d) named.set(d, n);
    else fails.push(spec.name + ', ' + n.name + ': no door within 1.5 m of ' + n.at.join(', ') + ' on ' + (Rm.names?.[n.level] || 'level ' + n.level));
  }
  for (const d of doors) {
    checked++;
    const n = named.get(d), what = spec.name + ', ' + (n ? n.name : 'door at ' + d.s.toFixed(1) + ', ' + d.t.toFixed(1) + ' (' + d.x.toFixed(1) + ', ' + d.z.toFixed(1) + ')'), reach = n?.reach ?? 1.2;
    const known = KNOWN.find((k) => k.b === (e.b.n || e.name) && Math.hypot(d.x - k.at[0], d.z - k.at[1]) < 2);
    const fail = (why) => (known ? (used.add(known), excused) : fails).push(what + ': ' + why + (known ? ' (known: ' + known.why + ')' : ''));
    const fx = d.x + d.nx, fz = d.z + d.nz, r = reachable(fx, fz);
    if (r.none) {
      fail('not reachable on foot from open ground ' + OUT + ' m out (' + r.seeds + ' starts, ' + r.nodes + ' places reached)');
      continue;
    }
    const fy = physics.groundAt(fx, fz, d.y + 0.3, terrain(fx, fz)), into = (p) => -((p.x - d.x) * d.nx + (p.z - d.z) * d.nz);
    let end = null;
    const stop = stride(fx, fy, fz, -d.nx * 3, -d.nz * 3, (reach + 1) / 3 + 1.5, (p) => into(p) >= reach && Boolean((end = p.clone())));
    if (stop) {
      fail('walking in stops ' + into(stop).toFixed(2) + ' m inside, short of ' + reach + ' m');
      continue;
    }
    if (Math.abs(end.y - d.y) > 0.1) {
      fail('arrives ' + (end.y - d.y).toFixed(2) + ' m off its floor');
      continue;
    }
    const back = stride(end.x, end.y, end.z, d.nx * 3, d.nz * 3, (reach + 4) / 3 + 1.5, (p) => into(p) <= -3);
    const seen = !back && blocker(st, d);
    if (back) fail('walking back out stops ' + into(back).toFixed(2) + ' m inside');
    else if (seen) fail('drawn geometry closes the doorway: ' + seen.clear.toFixed(1) + ' m clear at ' + seen.v + ' m up, ' + (seen.at < 0 ? (-seen.at).toFixed(2) + ' m outside' : seen.at.toFixed(2) + ' m inside') + (seen.inside ? ' (the interior)' : ''));
    else if (verbose) console.log('  ' + what + ': reached from ' + r.seeds + ' starts (' + r.nodes + ' places), in ' + reach + ' m and back out');
  }
  if (!rec.under && e.b.id != null) {
    const r2 = (v) => Math.round(v * 100) / 100 || 0, [cx, cz] = centre(e.b.p);
    painted.push([e.b.id, e.b.n || '', r1(cx), r1(cz), ...doors.filter((d) => d.frame !== false).map((d) => [r2(d.x), r2(d.z), Math.round(Math.atan2(d.nx, d.nz) * 1000) / 1000, d.w, d.h, d.leaves || 0])]);
  }
  interiors.close(st);
}

// Hub doors (interiors/hubdata.js): while the hubs are on the building stays shut and its doors are stand-ins with
// steps of their own down to the ground (activities/hubs/hubfront.js frontSteps). Each must be reached on foot from
// open ground and walked up to its floor at its plane, where E asks into the hub.
if (!only.length) {
  const [{ HUBS }, { frontSteps, stepColliders }] = await Promise.all([import('../src/interiors/hubdata.js'), import('../src/activities/hubs/hubfront.js')]);
  stepColliders(frontSteps(terrain), true);
  for (const [key, hub] of Object.entries(HUBS)) {
    hub.doors.forEach((d, i) => {
      checked++;
      const what = 'hub ' + key + ' door ' + i + ' (' + d.x.toFixed(1) + ', ' + d.z.toFixed(1) + ')', fx = d.x + d.nx * 1.5, fz = d.z + d.nz * 1.5, r = reachable(fx, fz);
      if (r.none) return fails.push(what + ': not reachable on foot from open ground ' + OUT + ' m out');
      const fy = physics.groundAt(fx, fz, terrain(fx, fz) + 0.3, terrain(fx, fz)), into = (p) => -((p.x - d.x) * d.nx + (p.z - d.z) * d.nz);
      const end = stride(fx, fy, fz, -d.nx * 3, -d.nz * 3, 2, () => false);
      if (into(end) < -0.6 || Math.abs(end.y - hub.y) > 0.1) fails.push(what + ': walking in stops ' + (-into(end)).toFixed(2) + ' m out, ' + (end.y - hub.y).toFixed(2) + ' m off its floor');
      else if (verbose) console.log('  ' + what + ': reached from ' + r.seeds + ' starts, walked up to its floor');
    });
  }
  stepColliders([], false);
}

// The shell paints the doors each interior opens (src/buildings/opendoors.js, read by paintedDoors in doors.js), so
// what a building shows is what it opens: the table must be what this run opened.
painted.sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[3] - b[3]);
const table = '// Generated by node tools/entrances-check.mjs --write: the doors each interior opens (with a frame of its own), which\n'
  + '// the building shell paints. [campus id, name, centroid x, z, ...doors]; a door is [x, z, yaw facing out, w, h, leaves].\n'
  + 'export const OPEN = [\n' + painted.map((r) => '  ' + JSON.stringify(r) + ',').join('\n') + '\n];\n';
const OPEN_FILE = path.join(ROOT, 'src/buildings/opendoors.js');
if (process.argv.includes('--write')) {
  fs.writeFileSync(OPEN_FILE, table);
  console.log('wrote src/buildings/opendoors.js (' + painted.length + ' buildings)');
} else if (!only.length && fs.readFileSync(OPEN_FILE, 'utf8') !== table) fails.push('src/buildings/opendoors.js is not the doors the interiors open: run node tools/entrances-check.mjs --write');

console.log('entrances check: ' + checked + ' doors of ' + list.length + ' buildings');
for (const k of KNOWN) if (!used.has(k) && (!only.length || only.includes(k.b))) fails.push(k.b + ' at ' + k.at.join(', ') + ' passes now: take it off KNOWN');
for (const f of excused) console.log('known ' + f);
for (const f of fails) console.log('FAIL ' + f);
if (fails.length) process.exit(1);
console.log('ok');
