import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';
import { colliders, ARCH, POST } from '../world/colliders.js';
import { pointInRing } from '../world/physics.js';
import { paintMaterial } from '../render/paint.js';
import { Garden, Frame, P, at, tint, STONE, WOOD, shoreline, pathGap, pathsNear, hash } from './gardenkit.js';

// Nitobe Memorial Garden, dressed after the garden's self-guided tour map (botanicalgarden.ubc.ca, nitobe_map.pdf),
// photographs on Wikimedia Commons (Category:Nitobe Memorial Garden) and the OSM survey of the garden. The OSM ways
// fix the gate (the fee entrance node), the five crossings (the 77-log earth bridge, the island bridge, the 11-plank
// flat bridge, the yatsuhashi by the iris bed and the stone slab by the falls), the stepping stones, the stream that
// feeds the pond, the waiting bench and Ichibo-an. The rest follows the map's numbered stops.

const CENTER = [-1100, -632];
const GATE = [-1071.9, -667.6], GATE_OUT = [-1069.2, -669.2];
const LOG_BRIDGE = [[-1115, -634], [-1103.1, -627.9]];
const ISLAND_BRIDGE = [[-1099.2, -663.5], [-1096.5, -666.8]];
const PLANK_BRIDGE = [[-1102, -600.5], [-1106.4, -602.8]];
const YATSUHASHI = [[-1101.4, -584.4], [-1103.5, -581.5]];
const SLAB = [[-1113.4, -683.9], [-1111.4, -685.6]];
const STEPPING = [[-1118.8, -686], [-1116.4, -688.3]];
const FALLS = [-1108.8, -681.2], FALLS_FROM = [-1113.5, -685.6];
const WAITING = [-1071.8, -611.2];
const ZEN = { x: -1081, z: -649.5, L: 7.5, W: 4.8 };
// Kept bare: the fishing sign (fishing.js places it on the nearest clear shore) and Lantern Stall, the fish buyer (shopdata.js).
const SIGN = [-1102, -630], STALL = [-1083, -621];

const MAPLE = [tint('#a8322a', '#b8402c', '#c0532f', '#93302b'), tint('#6e9a3c', '#7fa645', '#5f8a35'), tint('#d0782e', '#c86a28')];
const MOUND = tint('#4c7433', '#567f38', '#3f6a2e', '#5e8a3e');
const BLOOM = tint('#b8507a', '#c96a8e');
const BAMBOO = tint('#ab9862', '#9f8c58', '#b6a36d');
const LACQUER = tint('#6e3b26')[0], TILE = tint('#3d4043')[0], SHINGLE = tint('#4b4139')[0];

let plan = null;

function fit(p) {
  let best = null;
  for (let d = 0; d < 180; d += 2) {
    const a = (d * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      const u = p[i] * c + p[i + 1] * s, v = -p[i] * s + p[i + 1] * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    if (!best || (u1 - u0) * (v1 - v0) < best.area) {
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      best = { area: (u1 - u0) * (v1 - v0), x: um * c - vm * s, z: um * s + vm * c, a, L: u1 - u0, W: v1 - v0 };
    }
  }
  return best;
}

/** Swaps Ichibo-an's OSM block for the authored tea house: a smaller footprint, low walls, no generic facade. */
export function prepareNitobe(data) {
  plan = null;
  const rings = data.areas.filter((a) => a.t === 'water' && Math.hypot(a.p[0] - CENTER[0], a.p[1] - CENTER[1]) < 90).map((a) => a.p);
  data.trees = data.trees.filter((t) => !rings.some((ring) => pointInRing(ring, t[0], t[1])));
  const tea = data.buildings.find((b) => b.n === 'Ichibo-an, Tea House');
  if (!tea) return;
  const o = fit(tea.p), L = Math.min(o.L, 7.6), W = Math.min(o.W, 5.6), c = Math.cos(o.a), s = Math.sin(o.a);
  tea.p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([u, v]) => [o.x + (u * L) / 2 * c - (v * W) / 2 * s, o.z + (u * L) / 2 * s + (v * W) / 2 * c]);
  Object.assign(tea, { H: 2.5, skip: true, lh: 5 });
  plan = { tea: { x: o.x, z: o.z, a: o.a, L, W } };
}

export function addNitobe(data, group) {
  const park = data.areas.find((a) => a.n === 'Nitobe Memorial Garden');
  if (!park) return null;
  const G = new Garden(1960), r = G.r;
  const rings = data.areas.filter((a) => a.t === 'water' && Math.hypot(a.p[0] - CENTER[0], a.p[1] - CENTER[1]) < 90).map((a) => a.p);
  const paths = pathsNear(data, CENTER[0], CENTER[1], 140);
  const builds = data.buildings.filter((b) => Math.hypot(b.p[0] - CENTER[0], b.p[1] - CENTER[1]) < 160);
  const isWater = (x, z) => rings.some((ring) => pointInRing(ring, x, z));
  const inPark = (x, z) => pointInRing(park.p, x, z);
  const inBuilding = (x, z, m = 0) => builds.some((b) => pointInRing(b.p, x, z) || (m > 0 && [[m, 0], [-m, 0], [0, m], [0, -m]].some(([dx, dz]) => pointInRing(b.p, x + dx, z + dz))));
  const oldTrees = data.trees.filter((t) => Math.abs(t[0] - CENTER[0]) < 120 && Math.abs(t[1] - CENTER[1]) < 120);
  const nearTree = (x, z, d) => oldTrees.some((t) => Math.hypot(t[0] - x, t[1] - z) < d);
  const land = (x, z, rad, gap = 0.5) => !isWater(x, z) && pathGap(paths, x, z) > rad + gap && G.free(x, z, rad) && !inBuilding(x, z, rad);
  const spot = (x, z, rad, gap) => {
    for (let d = 0; d <= 4; d += 0.4) {
      for (let k = 0, n = Math.max(1, Math.ceil(d * 8)); k < n; k++) {
        const px = x + Math.cos((k / n) * 6.28) * d, pz = z + Math.sin((k / n) * 6.28) * d;
        if (land(px, pz, rad, gap)) return [px, pz];
      }
    }
    return null;
  };
  const toward = ([x, z], [tx, tz]) => Math.atan2(tx - x, tz - z);
  G.take(SIGN[0], SIGN[1], 3, false);
  G.take(STALL[0], STALL[1], 3.6, false);

  bridge(G, LOG_BRIDGE, { w: 2.5, rise: 0.95, logs: 77, rails: true, deck: tint('#a2967f')[0] });
  bridge(G, ISLAND_BRIDGE, { w: 1.5, rise: 0.22, planks: 6, deck: tint('#8a6a4a')[0] });
  bridge(G, PLANK_BRIDGE, { w: 2.2, rise: 0.08, planks: 11, deck: tint('#8d6d4c')[0] });
  yatsuhashi(G, YATSUHASHI);
  slab(G, SLAB);
  for (let i = 0; i < 4; i++) {
    const t = (i + 0.5) / 4, x = STEPPING[0][0] + (STEPPING[1][0] - STEPPING[0][0]) * t, z = STEPPING[0][1] + (STEPPING[1][1] - STEPPING[0][1]) * t, y = heightAt(x, z);
    G.still.add(P.rocks[i % 4], at(x, y - 0.05, z, r() * 6, 0.42, 0.18, 0.36), STONE[i % STONE.length], 0.1);
    colliders.cyl(x, z, 0.32, y - 0.4, y + 0.08, ARCH);
  }

  gate(G, park, paths, inBuilding);
  if (plan?.tea) teahouse(G, plan.tea);
  zen(G, group);
  waiting(G);
  const az = spot(-1133, -624, 1.9, 0.3);
  if (az) pavilion(G, az, toward(az, [-1110, -630]));

  const lantern = (kind, x, z, s, gap = 0.4) => {
    const p = spot(x, z, kind === 'yukimi' ? 0.8 : 0.5, gap);
    if (!p) return;
    const yaw = toward(p, CENTER);
    if (kind === 'kasuga') G.kasuga(p[0], p[1], yaw, s);
    else if (kind === 'yukimi') G.yukimi(p[0], p[1], yaw, s);
    else if (kind === 'oki') G.oki(p[0], p[1], yaw, s);
    else G.shizen(p[0], p[1], s);
  };
  lantern('kasuga', -1084, -671, 1.3);
  lantern('yukimi', -1104.8, -660.5, 1, 0.1);
  lantern('oki', -1110, -604, 0.9);
  lantern('shizen', -1124, -600, 1.1);
  lantern('kasuga', -1095, -606, 0.85);
  lantern('oki', WAITING[0] + 2.2, WAITING[1] + 1.2, 1);
  lantern('oki', -1118.5, -637.5, 0.8);
  lantern('yukimi', -1088.5, -640.5, 0.8, 0.2);
  lantern('oki', -1091, -674.5, 0.85);
  const pg = spot(-1119.5, -645, 0.8, 0.4);
  if (pg) G.pagoda(pg[0], pg[1], toward(pg, CENTER));
  const stone = (x, z, sx, sy, sz) => {
    const p = spot(x, z, Math.max(sx, sz), 0.3);
    if (!p) return;
    const y = heightAt(p[0], p[1]);
    G.still.add(P.rocks[1], at(p[0], y - 0.1, p[1], toward(p, CENTER), sx, sy, sz), STONE[4], 0.12);
    colliders.cyl(p[0], p[1], Math.min(sx, sz) * 0.9, y - 0.3, y + sy * 0.9, POST);
    G.take(p[0], p[1], Math.max(sx, sz) + 0.2);
  };
  stone(-1101, -620.5, 0.75, 1.15, 0.4);
  stone(-1077.5, -664.5, 0.5, 1.7, 0.45);

  falls(G, rings);
  for (const [x, z, s] of [[-1103.6, -650.4, 0.55], [-1106.9, -654.4, 0.45], [-1107.1, -662.6, 0.45], [-1097.6, -655.2, 0.4], [-1103.4, -667.4, 0.35]]) G.boulder(x, z, s, { sink: 0.35, moss: 0.6 });

  const shore = shoreline(rings, 1.4, r);
  for (const { x, z, nx, nz } of shore) {
    if (pathGap(paths, x, z) < 0.9 || !G.free(x, z, 0.4)) continue;
    if (hash(x / 9, z / 9) > 0.74) {
      for (let i = 0; i < 9; i++) {
        const d = (r() - 0.35) * 2, px = x + nx * d + nz * (r() - 0.5) * 1.6, pz = z + nz * d - nx * (r() - 0.5) * 1.6, s = 0.07 + r() * 0.08;
        G.low.add(P.rocks[i % 4], at(px, heightAt(px, pz) + 0.02, pz, r() * 6, s * 1.3, s * 0.45, s), tint('#b7b2a7', '#a29d93', '#c4bfb4')[i % 3], 0.1);
      }
      continue;
    }
    const s = r() < 0.15 ? 0.7 + r() * 0.35 : 0.3 + r() * 0.35;
    G.boulder(x - nx * 0.15, z - nz * 0.15, s, { sink: 0.35, moss: 0.45 });
  }

  const shoreDist = (x, z) => shore.reduce((d, p) => Math.min(d, Math.hypot(p.x - x, p.z - z)), Infinity);
  const isle = [[-1104.6, -655.4, 3.2], [-1102.6, -664.2, 2.6]];
  for (const [x, z, h] of isle) if (land(x, z, 0.6, 0.2)) G.pine(x, z, h, toward([x, z], [-1112, -658]));
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < park.p.length; i += 2) {
    x0 = Math.min(x0, park.p[i]); x1 = Math.max(x1, park.p[i]);
    z0 = Math.min(z0, park.p[i + 1]); z1 = Math.max(z1, park.p[i + 1]);
  }
  const cand = [];
  for (let z = z0; z <= z1; z += 2.4) for (let x = x0; x <= x1; x += 2.4) cand.push([x + (r() - 0.5) * 2.2, z + (r() - 0.5) * 2.2, r()]);
  let maples = 0, pines = 0;
  for (const [x, z, roll] of cand) {
    if (!inPark(x, z) || nearTree(x, z, 3)) continue;
    const d = shoreDist(x, z);
    if (pines < 9 && d > 1 && d < 4 && roll < 0.07 && land(x, z, 1, 0.6)) {
      pines++;
      const near = shore.reduce((b, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(b.x - x, b.z - z) ? p : b));
      G.pine(x, z, 2.6 + r() * 1.6, toward([x, z], [near.x, near.z]));
    } else if (maples < 24 && d > 1.5 && d < 11 && roll > 0.86 && land(x, z, 1.4, 0.8)) {
      maples++;
      const k = r(), set = MAPLE[k < 0.55 ? 0 : k < 0.85 ? 1 : 2];
      G.maple(x, z, 3.8 + r() * 1.8, set[Math.floor(r() * set.length)]);
      G.moss(x, z, 1.5);
    }
  }
  for (const [x, z, roll] of cand) {
    if (!inPark(x, z) || nearTree(x, z, 1.6)) continue;
    const d = shoreDist(x, z), g = pathGap(paths, x, z);
    if (d < 6 && roll > 0.55 && !isWater(x, z) && g > 0.6) G.moss(x, z, 0.9 + r() * 0.8);
    if (!((d > 0.8 && d < 9) || (g > 0.5 && g < 2.6)) || roll > (d < 4.5 ? 0.7 : 0.38) || !land(x, z, 0.7, 0.15)) continue;
    const s = 0.5 + r() * 0.6, color = r() < 0.14 ? BLOOM[Math.floor(r() * 2)] : MOUND[Math.floor(r() * MOUND.length)];
    G.mound(x, z, s, color);
    for (let k = r() < 0.5 ? 1 : 0; k > 0; k--) {
      const a = r() * 6.28, mx = x + Math.cos(a) * s * 1.4, mz = z + Math.sin(a) * s * 1.4;
      if (land(mx, mz, 0.4, 0.15)) G.mound(mx, mz, s * 0.65, color);
    }
    G.take(x, z, s * 0.9, false);
  }

  for (const { x, z, nx, nz } of shore) {
    const iris = z > -597 || Math.hypot(x - FALLS[0], z - FALLS[1]) < 7 || (x > -1100 && z < -646 && z > -672);
    if (!iris || r() > 0.55 || pathGap(paths, x, z) < 0.7) continue;
    const px = x + nx * 0.45, pz = z + nz * 0.45;
    G.reeds(px, pz, heightAt(px, pz) + 0.06, { n: 10, h: 0.75, w: 0.03, color: tint('#4f7a3a', '#5a8540')[Math.floor(r() * 2)], flower: tint('#5a3d99', '#6c4fb0', '#efe9f4')[Math.floor(r() * 3)] });
  }

  let koi = 0;
  for (let tries = 0; tries < 400 && koi < 26; tries++) {
    const cx = x0 + r() * (x1 - x0), cz = z0 + r() * (z1 - z0), rad = 1.2 + r() * 2.6;
    let ok = isWater(cx, cz), top = -Infinity;
    for (let i = 0; i < 16 && ok; i++) {
      const a = (i / 16) * 6.28, px = cx + Math.cos(a) * rad, pz = cz + Math.sin(a) * rad;
      ok = [0, 0.7].every((m) => isWater(cx + Math.cos(a) * (rad + m), cz + Math.sin(a) * (rad + m)));
      top = Math.max(top, heightAt(px, pz));
    }
    if (!ok) continue;
    const n = r() < 0.35 ? 2 : 1;
    for (let k = 0; k < n && koi < 26; k++, koi++) G.addKoi(cx, cz, (r() < 0.5 ? -1 : 1) * (rad - k * 0.3), top + 0.2, 1.5 + r() * 0.6, Math.floor(r() * 7));
  }

  const meshes = G.build(group);
  return {
    update(focus) {
      if (!focus) return;
      const on = Math.hypot(focus.x - CENTER[0], focus.z - CENTER[1]) < 320;
      for (const m of meshes) m.visible = on;
    },
  };
}

/** A bridge from a to b: an arch of the given rise over segments, with log ends, planks or an earth deck, and rails. */
function bridge(G, [[ax, az], [bx, bz]], { w, rise, logs = 0, planks = 0, rails = false, deck }) {
  let L = Math.hypot(bx - ax, bz - az);
  const ux = (bx - ax) / L, uz = (bz - az) / L, ext = 0.7;
  ax -= ux * ext; az -= uz * ext; bx += ux * ext; bz += uz * ext; L += ext * 2;
  const ya = heightAt(ax, az) + 0.05, yb = heightAt(bx, bz) + 0.05, ym = (ya + yb) / 2, g = (yb - ya) / L, k = (4 * rise) / (L * L);
  const yAt = (l) => ym + rise + g * l - k * l * l;
  const f = new Frame((ax + bx) / 2, (az + bz) / 2, Math.atan2(ux, uz), 0), r = G.r, N = Math.max(4, Math.ceil(L / 0.8));
  const dark = WOOD[1];
  for (let i = 0; i < N; i++) {
    const l0 = -L / 2 + (L * i) / N, l1 = l0 + L / N, y0 = yAt(l0), y1 = yAt(l1), pitch = -Math.atan2(y1 - y0, L / N), lm = (l0 + l1) / 2, yc = (y0 + y1) / 2;
    if (planks) {
      for (let p = 0; p < planks; p++) {
        const pw = w / planks, px = -w / 2 + pw * (p + 0.5);
        G.still.add(P.box, f.T(px, yc - 0.05, lm, 0, pw - 0.025, 0.08, L / N + 0.01, pitch), deck, 0.18);
      }
    } else G.still.add(P.box, f.T(0, yc - 0.07, lm, 0, w - 0.12, 0.14, L / N + 0.01, pitch), deck, 0.14);
    for (const side of [-1, 1]) G.still.add(P.box, f.T(side * (w / 2 - 0.08), yc - 0.22, lm, 0, 0.16, 0.24, L / N + 0.01, pitch), dark, 0.1);
  }
  for (let i = 0; i < logs; i++) {
    const l = -L / 2 + 0.25 + ((L - 0.5) * i) / Math.max(1, logs - 1);
    G.still.add(P.cyl, f.T(0, yAt(l) - 0.2, l, 0, 0.1, w + 0.2, 0.1, 0, Math.PI / 2), WOOD[i % 3], 0.2);
  }
  if (rails) {
    const n = Math.max(2, Math.round(L / 1.6));
    for (const side of [-1, 1]) {
      const x = side * (w / 2 - 0.06);
      for (let i = 0; i <= n; i++) {
        const l = -L / 2 + 0.3 + ((L - 0.6) * i) / n;
        G.still.add(P.box, f.T(x, yAt(l) + 0.38, l, 0, 0.08, 0.76, 0.08), dark, 0.08);
        if (i === n) continue;
        const l1 = -L / 2 + 0.3 + ((L - 0.6) * (i + 1)) / n, y0 = yAt(l) + 0.74, y1 = yAt(l1) + 0.74, seg = Math.hypot(l1 - l, y1 - y0);
        G.still.add(P.box, f.T(x, (y0 + y1) / 2, (l + l1) / 2, 0, 0.07, 0.07, seg, -Math.atan2(y1 - y0, l1 - l)), dark, 0.08);
        const [cx, cz] = f.w(x, (l + l1) / 2);
        colliders.obb(cx, cz, ux, uz, (l1 - l) / 2, 0.05, Math.min(y0, y1) - 0.9, Math.max(y0, y1) + 0.05, POST);
      }
    }
  }
  const planes = [];
  for (let i = 0; i < 7; i++) {
    const l = -L / 2 + (L * i) / 6;
    planes.push(g - 2 * k * l, 0, ym + rise + k * l * l);
  }
  colliders.roof(f.x, f.z, ux, uz, L / 2, w / 2, Math.min(ya, yb) - 1.2, planes);
  for (let l = -L / 2; l <= L / 2; l += 1.5) {
    const [x, z] = f.w(0, l);
    G.take(x, z, w / 2 + 0.6, false);
  }
  void r;
}

/** The yatsuhashi: three plank pairs set zigzag across the iris bed, so you turn at every joint. */
function yatsuhashi(G, [[ax, az], [bx, bz]]) {
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
  const pts = [[ax - ux * 0.6, az - uz * 0.6], [ax + ux * L * 0.33 + nx * 0.55, az + uz * L * 0.33 + nz * 0.55], [ax + ux * L * 0.67 - nx * 0.55, az + uz * L * 0.67 - nz * 0.55], [bx + ux * 0.6, bz + uz * 0.6]];
  const y = Math.max(...pts.map(([x, z]) => heightAt(x, z))) + 0.16;
  for (let i = 0; i < 3; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0) + 0.35, yaw = Math.atan2(x1 - x0, z1 - z0);
    const f = new Frame((x0 + x1) / 2, (z0 + z1) / 2, yaw, y);
    for (const s of [-1, 1]) G.still.add(P.box, f.T(s * 0.15, -0.04, 0, 0, 0.28, 0.08, len), WOOD[2], 0.15);
    for (const e of [-1, 1]) for (const s of [-1, 1]) G.still.add(P.box, f.T(s * 0.22, -0.3, e * (len / 2 - 0.15), 0, 0.08, 0.5, 0.08), WOOD[1], 0.1);
    colliders.obb(f.x, f.z, f.c, -f.s, 0.3, len / 2, y - 0.6, y, ARCH);
    G.take(f.x, f.z, len / 2 + 0.4, false);
  }
}

/** A single granite slab across the stream below the falls. */
function slab(G, [[ax, az], [bx, bz]]) {
  const L = Math.hypot(bx - ax, bz - az) + 1.2, x = (ax + bx) / 2, z = (az + bz) / 2, y = Math.max(heightAt(ax, az), heightAt(bx, bz)) + 0.1;
  const f = new Frame(x, z, Math.atan2(bx - ax, bz - az), y);
  G.still.add(P.box, f.T(0, -0.12, 0, 0, 1, 0.24, L), STONE[2], 0.08);
  colliders.obb(x, z, f.c, -f.s, 0.5, L / 2, y - 0.6, y, ARCH);
  G.take(x, z, L / 2 + 0.3, false);
}

/** The Nitobe Memorial Gate on the fee entrance, its ticket booth, a tile-capped wall either side and a bamboo fence round the rest. */
function gate(G, park, paths, inBuilding) {
  const [gx, gz] = GATE, dx = gx - GATE_OUT[0], dz = gz - GATE_OUT[1], f = new Frame(gx, gz, Math.atan2(dx, dz));
  const wood = (lx, ly, lz, sx, sy, sz, c = LACQUER) => G.still.add(P.box, f.T(lx, ly, lz, 0, sx, sy, sz), c, 0.06);
  for (const s of [-1, 1]) {
    wood(s * 1.6, 1.6, 0, 0.28, 3.2, 0.28);
    wood(s * 1.6, 1.15, -1.1, 0.18, 2.3, 0.18);
    wood(s * 1.6, 2.3, -0.55, 0.12, 0.16, 1.2);
    f.solid(s * 1.6, 0, 0.16, 0.16, -0.2, 3.2, POST);
    G.still.add(P.box, f.T(s * 0.82, 1.25, 0.82, s * 1.45, 1.5, 2.4, 0.07), tint('#5b3020')[0], 0.06);
    f.solid(s * 0.15, 0.82, 0.05, 0.75, 0, 2.4, POST);
  }
  wood(0, 2.62, 0, 4.1, 0.24, 0.26);
  wood(0, 3.06, 0, 3.9, 0.18, 0.22);
  wood(0, 3.06, -1.1, 3.9, 0.14, 0.18);
  for (const s of [-1, 1]) G.still.add(P.box, f.T(0, 3.42, s * 0.82, 0, 4.9, 0.12, 2.0, s * 0.48), TILE, 0.08);
  G.still.add(P.box, f.T(0, 3.82, 0, 0, 5.0, 0.2, 0.28), tint('#2f3133')[0], 0.05);
  G.still.add(P.box, f.T(0, 0.05, 0, 0, 3.4, 0.1, 0.7), STONE[0], 0.05);
  G.take(gx, gz, 2.6);
  const booth = new Frame(...f.w(-3.8, 1.8), f.yaw);
  booth.y = heightAt(booth.x, booth.z);
  booth.m.setPosition(booth.x, booth.y, booth.z);
  if (!inBuilding(booth.x, booth.z, 1.2) && pathGap(paths, booth.x, booth.z) > 1.3) {
    G.still.add(P.box, booth.T(0, 1.1, 0, 0, 1.8, 2.2, 1.5), tint('#b08a5f')[0], 0.08);
    G.paper.add(P.box, booth.T(0.4, 1.35, 0.76, 0, 0.8, 0.6, 0.04), tint('#ffffff')[0]);
    G.still.add(P.sqRoof, booth.T(0, 2.55, 0, 0, 1.4, 0.7, 1.25), SHINGLE, 0.06);
    booth.solid(0, 0, 0.9, 0.75, -0.2, 2.3, ARCH);
    G.take(booth.x, booth.z, 1.4);
  }
  const p = park.p;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const ax = p[j], az = p[j + 1], bx = p[i], bz = p[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.8));
    for (let s = 0; s < n; s++) {
      const x0 = ax + ((bx - ax) * s) / n, z0 = az + ((bz - az) * s) / n, x1 = ax + ((bx - ax) * (s + 1)) / n, z1 = az + ((bz - az) * (s + 1)) / n;
      const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, seg = len / n, dg = Math.hypot(mx - gx, mz - gz);
      if (dg < 2.3 || pathGap(paths, mx, mz) < 0.9 || inBuilding(mx, mz, 0.4)) continue;
      const w = new Frame(mx, mz, Math.atan2(x1 - x0, z1 - z0));
      if (dg < 12) {
        G.still.add(P.box, w.T(0, 0.18, 0, 0, 0.42, 0.36, seg + 0.02), STONE[3], 0.06);
        G.still.add(P.box, w.T(0, 1.15, 0, 0, 0.3, 1.6, seg + 0.02), tint('#ddd5c3')[0], 0.04);
        G.still.add(P.box, w.T(0, 2.0, 0, 0, 0.62, 0.12, seg + 0.04), TILE, 0.05);
        G.still.add(P.box, w.T(0, 2.1, 0, 0, 0.2, 0.12, seg + 0.04), tint('#2f3133')[0], 0.04);
        colliders.obb(mx, mz, w.s, w.c, seg / 2, 0.18, w.y - 0.3, w.y + 2.1, POST);
        continue;
      }
      const c = BAMBOO[s % 3];
      G.still.add(P.cyl, w.T(0, 0.68, -seg / 2, 0, 0.045, 1.36, 0.045), c, 0.08);
      for (const y of [0.42, 0.8, 1.18]) G.still.add(P.box, w.T(0.03, y, 0, 0, 0.035, 0.035, seg), c, 0.1);
      for (let k = 0; k < 5; k++) G.still.add(P.box, w.T(k % 2 ? 0.06 : -0.02, 0.62, -seg / 2 + (seg * (k + 0.5)) / 5, 0, 0.03, 1.2, 0.03), c, 0.12);
      colliders.obb(mx, mz, w.s, w.c, seg / 2, 0.08, w.y - 0.3, w.y + 1.3, POST);
    }
  }
}

/** Ichibo-an: a low tea house on a stone plinth, shoji on the pond side, a hipped shingle roof and an engawa. */
function teahouse(G, t) {
  const f = new Frame(t.x, t.z, -t.a + Math.PI / 2), L = t.L, W = t.W;
  const [px, pz] = [CENTER[0] - t.x, CENTER[1] - t.z], side = Math.sign((px * f.s + pz * f.c) || 1);
  const post = tint('#3d2b1f')[0], mud = tint('#b9a07a')[0];
  G.still.add(P.box, f.T(0, 0.22, 0, 0, W + 0.3, 0.45, L + 0.3), STONE[1], 0.05);
  G.still.add(P.box, f.T(0, 0.48, side * (L / 2 + 0.6), 0, W + 0.3, 0.08, 1.1), WOOD[2], 0.1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) G.still.add(P.box, f.T(sx * (W / 2 + 0.05), 0.24, side * (L / 2 + 0.95) + sz * 0, 0, 0.12, 0.48, 0.12), post, 0.05);
  const wall = (lx, lz, len, alongZ, shoji) => {
    const n = Math.max(1, Math.round(len / 1.8)), seg = len / n;
    for (let i = 0; i <= n; i++) {
      const o = -len / 2 + seg * i;
      G.still.add(P.box, f.T(alongZ ? lx : lx + o, 1.55, alongZ ? lz + o : lz, 0, 0.14, 2.1, 0.14), post, 0.05);
      if (i === n) continue;
      const cx = alongZ ? lx : lx + o + seg / 2, cz = alongZ ? lz + o + seg / 2 : lz, sx = alongZ ? 0.08 : seg - 0.1, sz = alongZ ? seg - 0.1 : 0.08;
      G.still.add(P.box, f.T(cx, 0.78, cz, 0, sx, 0.56, sz), mud, 0.06);
      if (shoji || i % 2) {
        G.paper.add(P.box, f.T(cx, 1.74, cz, 0, sx * 0.98, 1.36, sz * 0.98), tint('#ffffff')[0]);
        for (const y of [1.3, 1.74, 2.18]) G.still.add(P.box, f.T(cx, y, cz, 0, alongZ ? 0.1 : seg - 0.1, 0.03, alongZ ? seg - 0.1 : 0.1), post, 0.04);
        for (const k of [-0.25, 0, 0.25]) G.still.add(P.box, f.T(alongZ ? cx : cx + k * seg, 1.74, alongZ ? cz + k * seg : cz, 0, 0.1, 1.36, 0.1), post, 0.04);
      } else G.still.add(P.box, f.T(cx, 1.74, cz, 0, sx, 1.36, sz), tint('#cdb48a')[0], 0.06);
    }
  };
  wall(-W / 2, 0, L, true, false);
  G.lamp(t.x, f.y + 1.8, t.z, f.y + 0.5, 0.8);
  wall(W / 2, 0, L, true, false);
  wall(0, side * L / 2, W, false, true);
  wall(0, -side * L / 2, W, false, false);
  G.still.add(P.box, f.T(0, 0.86, -side * (L / 2 + 0.05), 0, 0.68, 0.7, 0.06), tint('#2c211a')[0], 0.04);
  G.still.add(P.box, f.T(0, 2.62, 0, 0, W + 0.2, 0.16, L + 0.2), post, 0.05);
  G.still.add(P.sqRoof, f.T(0, 3.45, 0, 0, W / 2 + 1.0, 1.65, L / 2 + 1.0), SHINGLE, 0.06);
  G.still.add(P.box, f.T(0, 4.28, 0, 0, 0.3, 0.2, L * 0.5), tint('#2f2925')[0], 0.04);
  const [bx, bz] = f.w(W / 2 + 1.2, -side * (L / 2 - 0.6));
  G.boulder(bx, bz, 0.42, { sink: 0.3, squash: 0.55, collide: true, moss: 1 });
  G.float.add(P.pad, at(bx, heightAt(bx, bz) - 0.105 + 0.42 * 0.55 * 0.7, bz, 0, 0.16, 1, 0.16), tint('#2c3c40')[0]);
  G.take(t.x, t.z, Math.max(L, W) / 2 + 1.2);
}

/** The Zen garden: raked gravel in a stone kerb, with three rocks on moss islands. */
function zen(G, group) {
  const { x, z, L, W } = ZEN, rocks = [[-2, -0.6, 0.55], [1.6, 0.8, 0.4], [2.6, -1.1, 0.28]];
  const tex = rakeTexture(L, W, rocks);
  const geo = new THREE.PlaneGeometry(L, W, 10, 6).rotateX(-Math.PI / 2), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(x + p.getX(i), z + p.getZ(i)) + 0.05);
  geo.translate(x, 0, z);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })));
  mesh.receiveShadow = true;
  group.add(mesh);
  const f = new Frame(x, z, 0);
  for (const [lx, lz, sx, sz] of [[0, -W / 2, L + 0.3, 0.16], [0, W / 2, L + 0.3, 0.16], [-L / 2, 0, 0.16, W], [L / 2, 0, 0.16, W]]) G.still.add(P.box, f.T(lx, 0.04, lz, 0, sx, 0.14, sz), STONE[4], 0.05);
  for (const [lx, lz, s] of rocks) {
    const [rx, rz] = f.w(lx, lz);
    G.still.add(P.ball, at(rx, heightAt(rx, rz) + 0.06, rz, 0, s * 1.5, 0.04, s * 1.3), tint('#55752f')[0], 0.2);
    G.boulder(rx, rz, s, { sink: 0.15, squash: 0.8, collide: true, moss: 0 });
  }
  G.take(x, z, Math.hypot(L, W) / 2);
}

function rakeTexture(L, W, rocks) {
  const k = 64, cv = document.createElement('canvas');
  cv.width = Math.round(L * k);
  cv.height = Math.round(W * k);
  const g = cv.getContext('2d');
  g.fillStyle = '#d8d2c3';
  g.fillRect(0, 0, cv.width, cv.height);
  const groove = (draw) => {
    g.strokeStyle = 'rgba(120,110,95,0.45)'; g.lineWidth = 5; g.beginPath(); draw(); g.stroke();
    g.strokeStyle = 'rgba(255,252,244,0.55)'; g.lineWidth = 2; g.beginPath(); draw(1.5); g.stroke();
  };
  for (let y = 10; y < cv.height; y += 16) groove((o = 0) => { g.moveTo(0, y + o); g.lineTo(cv.width, y + o); });
  for (const [lx, lz, s] of rocks) {
    const cx = (lx + L / 2) * k, cy = (lz + W / 2) * k;
    g.fillStyle = '#d8d2c3';
    g.beginPath(); g.ellipse(cx, cy, s * 2.6 * k, s * 2.3 * k, 0, 0, 7); g.fill();
    for (let i = 0; i < 5; i++) groove((o = 0) => g.ellipse(cx, cy, s * (1.2 + i * 0.32) * k + o, s * (1.05 + i * 0.3) * k + o, 0, 0, 7));
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The waiting pavilion (koshikake machiai): a lean-to roof and back screen over the covered bench by the tea house. */
function waiting(G) {
  const [x, z] = WAITING, f = new Frame(x, z, Math.atan2(plan?.tea ? plan.tea.x - x : 1, plan?.tea ? plan.tea.z - z : 0)), post = WOOD[1];
  for (const sx of [-1.4, 1.4]) for (const sz of [-0.75, 0.45]) G.still.add(P.box, f.T(sx, sz < 0 ? 1.15 : 1.0, sz, 0, 0.1, sz < 0 ? 2.3 : 2.0, 0.1), post, 0.05);
  G.still.add(P.box, f.T(0, 1.2, -0.8, 0, 2.9, 1.9, 0.06), BAMBOO[0], 0.1);
  G.still.add(P.box, f.T(0, 2.25, -0.15, 0, 3.4, 0.1, 1.8, 0.2), SHINGLE, 0.06);
  for (const sx of [-1.4, 1.4]) f.solid(sx, -0.15, 0.08, 0.7, -0.2, 2.2, POST);
  f.solid(0, -0.8, 1.45, 0.06, -0.2, 2.0, POST);
  G.take(x, z, 2);
}

/** The family viewing pavilion (azumaya): four posts, lattice rails on three sides, benches, a hipped shingle roof. */
function pavilion(G, [x, z], yaw) {
  const f = new Frame(x, z, yaw), h = 2.3, s = 1.5, post = WOOD[1];
  G.still.add(P.box, f.T(0, 0.06, 0, 0, 3.4, 0.14, 3.4), STONE[0], 0.05);
  for (const px of [-s, s]) for (const pz of [-s, s]) {
    G.still.add(P.cyl, f.T(px, h / 2, pz, 0, 0.09, h, 0.09), post, 0.05);
    f.solid(px, pz, 0.1, 0.1, -0.2, h, POST);
  }
  for (const [lx, lz, along] of [[-s, 0, true], [s, 0, true], [0, -s, false]]) {
    const len = 2 * s - 0.15;
    G.still.add(P.box, f.T(lx, 0.88, lz, 0, along ? 0.06 : len, 0.06, along ? len : 0.06), post, 0.05);
    for (let k = 0; k < 9; k++) {
      const o = -len / 2 + (len * (k + 0.5)) / 9;
      G.still.add(P.box, f.T(along ? lx : o, 0.5, along ? o : lz, 0, 0.04, 0.74, 0.04), WOOD[2], 0.08);
    }
    G.still.add(P.box, f.T(along ? lx * 0.8 : 0, 0.45, along ? 0 : lz * 0.8, 0, along ? 0.4 : len, 0.06, along ? len : 0.4), WOOD[2], 0.08);
    f.solid(lx, lz, along ? 0.05 : len / 2, along ? len / 2 : 0.05, -0.2, 0.9, POST);
  }
  G.still.add(P.box, f.T(0, h + 0.05, 0, 0, 3.3, 0.1, 3.3), post, 0.05);
  G.still.add(P.sqRoof, f.T(0, h + 0.7, 0, 0, 2.25, 1.25, 2.25), SHINGLE, 0.06);
  G.still.add(P.ball, f.T(0, h + 1.38, 0, 0, 0.12, 0.16, 0.12), tint('#2f2925')[0], 0.04);
  G.take(x, z, 2.4);
}

/** The waterfall where the stream drops into the north end of the pond: stacked boulders, a sheet of water and foam. */
function falls(G, rings) {
  const [fx, fz] = FALLS, ux = fx - FALLS_FROM[0], uz = fz - FALLS_FROM[1], l = Math.hypot(ux, uz), dx = ux / l, dz = uz / l, nx = -dz, nz = dx;
  const water = heightAt(fx, fz) + 0.09, lip = water + 1.15;
  for (const [a, b, s, q] of [[-1.3, -1.1, 0.9, 0.95], [-1.4, 1.1, 0.85, 1.0], [-2.3, 0, 0.8, 1.25], [-0.6, -1.8, 0.7, 0.7], [-0.7, 1.9, 0.65, 0.75], [-3.0, -1.2, 0.6, 1.1], [-2.9, 1.3, 0.7, 1.15]]) {
    const x = fx + dx * a + nx * b, z = fz + dz * a + nz * b;
    G.boulder(x, z, s, { sink: 0.15, squash: q, collide: true, moss: 0.7 });
  }
  const f = new Frame(fx - dx * 1.25, fz - dz * 1.25, Math.atan2(dx, dz), water);
  G.still.add(P.box, f.T(0, 1.08, -0.5, 0, 1.1, 0.16, 0.9), STONE[2], 0.06);
  G.falls.add(P.box, f.T(0, 0.55, 0.0, 0, 0.8, 1.15, 0.05, -0.12), tint('#ffffff')[0]);
  G.falls.add(P.box, f.T(0, 1.17, -0.5, 0, 0.75, 0.03, 0.9), tint('#ffffff')[0]);
  for (let i = 0; i < 6; i++) G.float.add(P.ball, f.T((G.r() - 0.5) * 1.1, 0.0, 0.25 + G.r() * 0.6, 0, 0.18 + G.r() * 0.12, 0.05, 0.16), tint('#eef4f3')[0], 0.05);
  void lip; void rings;
  G.take(fx, fz, 2.2);
}
