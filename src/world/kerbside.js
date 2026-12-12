import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { Acc, geometryFrom, TRIM_ATTRS } from '../buildings/buildkit.js';
import { heightAt } from './terrain.js';
import { colliders, POST } from './colliders.js';
import { offRoad } from './clear.js';
import { tag } from './props.js';
import { trafficRoutes } from './trafficplan.js';
import { gameAt } from '../core/gametime.js';
import { serverClock } from '../core/realtime.js';
import { uploadUsed } from '../render/instanceupload.js';

const BIN = { w: 0.58, d: 0.72, h: 1.02, gap: 0.74 };
const CARTS = ['#2b2e31', '#2f7d3a', '#2a5fa8'];
const NEAR = 160, TILE = 512;
const CAR = { len: 4.8, drive: 0.6, second: 0.25, kerb: 0.3 };

const hash = (a, b, s = 0) => {
  const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

function segNear(p, x, z) {
  let best = Infinity, bx = 0, bz = 0, ux = 1, uz = 0;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], az = p[i + 1], dx = p[i + 2] - ax, dz = p[i + 3] - az, l2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(x - px, z - pz);
    if (d < best) { best = d; bx = px; bz = pz; const l = Math.sqrt(l2); ux = dx / l; uz = dz / l; }
  }
  return { d: best, x: bx, z: bz, ux, uz };
}

// One wheelie cart, its base at the origin, front (handle side away) toward +z.
function cart(acc, col) {
  const c = new THREE.Color(col), lid = c.clone().multiplyScalar(0.8), wheel = new THREE.Color('#1c1d1f');
  const box = (x0, x1, y0, y1, z0, z1, k) => {
    const P = [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
    acc.quad(...P, [0, 1, 0], k);
    acc.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], k);
    acc.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [0, 0, -1], k);
    acc.quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [1, 0, 0], k);
    acc.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], k);
  };
  const hw = BIN.w / 2, hd = BIN.d / 2;
  box(-hw * 0.9, hw * 0.9, 0.08, BIN.h - 0.06, -hd * 0.9, hd * 0.9, c);
  box(-hw, hw, BIN.h - 0.06, BIN.h, -hd - 0.03, hd, lid);
  box(-hw * 0.8, hw * 0.8, BIN.h - 0.2, BIN.h - 0.12, -hd - 0.07, -hd + 0.02, lid);
  for (const x of [-hw * 0.85, hw * 0.85]) box(x - 0.05, x + 0.05, 0, 0.18, -hd - 0.02, -hd + 0.18, wheel);
}

function mailbox(acc, x, z, ux, uz, y) {
  const body = new THREE.Color('#b9bcbf'), trim = new THREE.Color('#6d7378'), post = new THREE.Color('#4f5458');
  const at = (s, h, t) => [x + ux * s - uz * t, y + h, z + uz * s + ux * t];
  const box = (s0, s1, h0, h1, t0, t1, k) => {
    const n = [-uz, 0, ux];
    acc.quad(at(s0, h1, t0), at(s1, h1, t0), at(s1, h1, t1), at(s0, h1, t1), [0, 1, 0], k);
    acc.quad(at(s0, h0, t1), at(s1, h0, t1), at(s1, h1, t1), at(s0, h1, t1), n, k);
    acc.quad(at(s0, h0, t0), at(s1, h0, t0), at(s1, h1, t0), at(s0, h1, t0), n.map((v) => -v), k);
    acc.quad(at(s1, h0, t0), at(s1, h0, t1), at(s1, h1, t1), at(s1, h1, t0), [ux, 0, uz], k);
    acc.quad(at(s0, h0, t0), at(s0, h0, t1), at(s0, h1, t1), at(s0, h1, t0), [-ux, 0, -uz], k);
  };
  box(-0.06, 0.06, 0, 0.55, -0.06, 0.06, post);
  box(-0.55, 0.55, 0.55, 1.55, -0.28, 0.28, body);
  for (let r = 0; r < 4; r++) box(-0.5, 0.5, 0.65 + r * 0.22, 0.83 + r * 0.22, 0.28, 0.29, trim);
  box(-0.58, 0.58, 1.55, 1.6, -0.31, 0.31, trim);
}

/**
 * The kerbside of residential lots (data/lots.json via world/lotdata.js): cars in driveways and along the kerb, added to
 * data.vehicles before addVehicles so they are ordinary parked cars; a garbage, green and blue cart beside each detached
 * house's driveway that go out to the kerb on their street's collection weekday (seeded per street name); and Canada
 * Post community mailboxes for townhouse and apartment lots. Kerb parking skips streets the traffic plan drives on, and driveways it parks in. Car
 * density is fixed, not scaled by QUALITY, because peers match driven cars by slot index. Cart and mailbox meshes and
 * collider groups are per 512 m tile; the cars stay in data.vehicles until the vehicles builder is tiled.
 * Call before addVehicles.
 */
export function addKerbside({ data, lots, group }) {
  const busy = new Set(), key = (x, z) => Math.floor(x / 8) + ',' + Math.floor(z / 8);
  const plan = trafficRoutes(data);
  for (const V of plan.fleet) for (const L of V.legs) for (let i = 0; i < L.x.length; i++) busy.add(key(L.x[i], L.z[i]));
  const nearTraffic = (x, z) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (busy.has(Math.floor(x / 8) + i + ',' + (Math.floor(z / 8) + j))) return true;
    return false;
  };
  const cars = data.vehicles.car, park = (x, z, fx, fz) => cars.push(Math.round(x * 100) / 100, Math.round(z * 100) / 100, Math.round((Math.atan2(fx, fz) * 180) / Math.PI));
  const kerbs = [], streets = data.roads.filter((r) => r.t === 'road');

  for (const lot of lots.list) {
    const d = lot.drive, seed = lot.ring[0] * 3.1 + lot.ring[1];
    if (d && d.p.length >= 4 && lot.zone !== 'apartment' && !plan.parks.some(([x, z]) => segNear(d.p, x, z).d < 3)) {
      const n = d.p.length, ex = d.p[n - 2], ez = d.p[n - 1], kx = d.p[0], kz = d.p[1];
      const L = Math.hypot(ex - kx, ez - kz), fx = (ex - kx) / (L || 1), fz = (ez - kz) / (L || 1);
      const last = L - CAR.len / 2 - 0.3;
      const [qx, qz, rx, rz] = lot.split || [0, 0, 1, 0], sl = Math.hypot(rx - qx, rz - qz) || 1;
      const ahead = (x, z) => ((rx - qx) * (z - qz) - (rz - qz) * (x - qx)) / sl, front = Math.sign(ahead(kx, kz));
      const free = (b) => {
        if (b > last || (lot.split && ahead(ex - fx * (b - CAR.len / 2), ez - fz * (b - CAR.len / 2)) * front < 0.6)) return false;
        return [-CAR.len / 2, 0, CAR.len / 2].every((o) => !lot.fence?.some((f) => segNear(f, ex - fx * (b + o), ez - fz * (b + o)).d < 1.1));
      };
      let b = CAR.len / 2 + 0.8;
      while (b < last && !free(b)) b += 0.5;
      if (free(b) && hash(seed, 1) < CAR.drive) {
        park(ex - fx * b, ez - fz * b, fx, fz);
        b += CAR.len + 0.6;
        if (free(b) && hash(seed, 2) < CAR.second) park(ex - fx * b, ez - fz * b, fx, fz);
      }
    }
    const road = lot.road != null && data.roads[lot.road];
    if (!lot.front || !road || road.t !== 'road' || (road.cw || road.w) < 6 || (road.cw || road.w) > 9) continue;
    const [ax, az, bx, bz] = lot.front, flen = Math.hypot(bx - ax, bz - az);
    if (flen < 7 || hash(seed, 3) > CAR.kerb) continue;
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, s = segNear(road.p, mx, mz);
    const nx = (mx - s.x) / (s.d || 1), nz = (mz - s.z) / (s.d || 1), off = road.w / 2 - 1.05, x = s.x + nx * off, z = s.z + nz * off;
    if (nearTraffic(x, z) || (d && Math.hypot(d.kerb[0] - x, d.kerb[1] - z) < CAR.len / 2 + 2)) continue;
    if (streets.some((r) => r !== road && segNear(r.p, x, z).d < r.w / 2 + 6)) continue;
    const right = -s.uz * nx + s.ux * nz > 0;
    kerbs.push([x, z, right ? s.ux : -s.ux, right ? s.uz : -s.uz]);
  }
  for (const [x, z, fx, fz] of kerbs) park(x, z, fx, fz);

  const binAcc = [], tiles = new Map();
  const tileOf = (x, z) => {
    const key = Math.floor(x / TILE) + ',' + Math.floor(z / TILE);
    if (!tiles.has(key)) tiles.set(key, { grp: 'kerb:' + key, sets: [], meshes: null, mail: null });
    return tiles.get(key);
  };
  const named = (ri) => {
    const n = data.roads[ri]?.n;
    if (!n) return ri;
    let h = 0;
    for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) | 0;
    return (h % 100003) / 7;
  };
  CARTS.forEach((c, i) => {
    const a = new Acc(TRIM_ATTRS);
    cart(a, c);
    binAcc[i] = a;
  });
  const mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
  const geos = CARTS.map((_, i) => geometryFrom(TRIM_ATTRS, [binAcc[i].arrays()]));
  const sets = [];
  for (const lot of lots.list) {
    const d = lot.drive;
    if (lot.zone !== 'detached' || !d || d.p.length < 4 || lot.road == null) continue;
    const n = d.p.length, ex = d.p[n - 2], ez = d.p[n - 1], kx = d.p[0], kz = d.p[1];
    const L = Math.hypot(ex - kx, ez - kz);
    if (L < 6) continue;
    const fx = (ex - kx) / L, fz = (ez - kz) / L, sx = -fz, sz = fx, first = hash(lot.ring[0], lot.ring[1], 4) < 0.5 ? 1 : -1, hw = d.w / 2;
    const clear = (x, z) => !lot.fence?.some((f) => segNear(f, x, z).d < 1.5) && !lot.gates?.some((g) => Math.hypot(g[0] - x, g[1] - z) < 2.5);
    let home = null, side = first;
    for (const back of [1.2, 3, 5, 7]) {
      if (home || back > L - 3) break;
      for (const s of [first, -first]) {
        const x = ex - fx * back + sx * s * (hw + 0.6), z = ez - fz * back + sz * s * (hw + 0.6);
        if (clear(x, z)) { home = { x, z, ux: fx, uz: fz, fx: -sx * s, fz: -sz * s }; side = s; break; }
      }
    }
    if (!home) continue;
    const out = offRoad(kx + fx * 0.9 + sx * side * (hw + 1.3), kz + fz * 0.9 + sz * side * (hw + 1.3), BIN.gap * 1.5, 3);
    const kerb = out ? { x: out[0], z: out[1], ux: sx * side, uz: sz * side, fx: -fx, fz: -fz } : home;
    const T = tileOf(home.x, home.z), S = { home, kerb, day: 1 + Math.floor(hash(named(lot.road), 7) * 5), at: null, shape: null, near: false, off: false, T };
    sets.push(S);
    T.sets.push(S);
  }
  for (const T of tiles.values()) {
    T.meshes = CARTS.map((_, i) => {
      const m = new THREE.InstancedMesh(geos[i], mat, Math.max(1, T.sets.length));
      m.castShadow = m.receiveShadow = true;
      m.count = 0;
      m.visible = false;
      m.name = 'bins';
      group.add(m);
      return m;
    });
  }
  const m4 = new THREE.Matrix4();
  const cartMatrix = (spot, k, out) => {
    const off = (k - 1) * BIN.gap, x = spot.x + spot.ux * off, z = spot.z + spot.uz * off;
    return out.set(spot.fz, 0, spot.fx, x, 0, 1, 0, heightAt(x, z), -spot.fx, 0, spot.fz, z, 0, 0, 0, 1);
  };
  const redraw = (T) => {
    let j = 0;
    for (const S of T.sets) {
      if (!S.near || S.off) continue;
      for (let k = 0; k < 3; k++) T.meshes[k].setMatrixAt(j, cartMatrix(S.at, k, m4));
      j++;
    }
    for (const m of T.meshes) {
      m.count = j;
      m.visible = j > 0;
      uploadUsed(m);
      m.computeBoundingSphere();
    }
  };
  const place = (S, spot) => {
    S.at = spot;
    const cx = spot.x, cz = spot.z, y = heightAt(cx, cz);
    if (!S.shape) S.shape = colliders.obb(cx, cz, spot.ux, spot.uz, BIN.gap * 1.5, BIN.d / 2, y, y + BIN.h, POST, S.T.grp);
    else colliders.move(S.shape, cx, cz, spot.ux, spot.uz, y, y + BIN.h);
    if (S.rec) Object.assign(S.rec, { x: cx, y, z: cz, m: new THREE.Matrix4().makeTranslation(cx, y, cz).multiply(new THREE.Matrix4().makeRotationY(Math.atan2(spot.fx, spot.fz))) });
  };
  const make = () => {
    const g = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const mesh = new THREE.Mesh(geos[k], mat);
      mesh.position.set((k - 1) * BIN.gap, 0, 0);
      g.add(mesh);
    }
    return g;
  };
  let weekday = gameAt(serverClock.now()).weekday;
  for (const S of sets) {
    place(S, S.day === weekday ? S.kerb : S.home);
    S.rec = tag([S.shape], 'bin', {
      x: S.at.x, y: heightAt(S.at.x, S.at.z), z: S.at.z, h: BIN.h, model: 'bins', make,
      m: new THREE.Matrix4().makeTranslation(S.at.x, heightAt(S.at.x, S.at.z), S.at.z).multiply(new THREE.Matrix4().makeRotationY(Math.atan2(S.at.fx, S.at.fz))),
      hide: () => { S.off = true; redraw(S.T); },
      show: () => { S.off = false; redraw(S.T); },
    });
  }

  const shared = lots.list.filter((l) => (l.zone === 'townhouse' || l.zone === 'apartment') && l.front && l.road != null);
  const byRoad = new Map();
  for (const l of shared) (byRoad.get(l.road) || byRoad.set(l.road, []).get(l.road)).push(l);
  let boxes = 0;
  for (const [ri, list] of byRoad) {
    const road = data.roads[ri];
    for (let i = Math.floor(Math.min(list.length - 1, 5) / 2); i < list.length; i += 12) {
      const [ax, az, bx, bz] = list[i].front, mx = (ax + bx) / 2, mz = (az + bz) / 2, s = segNear(road.p, mx, mz);
      const nx = (mx - s.x) / (s.d || 1), nz = (mz - s.z) / (s.d || 1), off = road.w / 2 + 1.0, at = offRoad(s.x + nx * off, s.z + nz * off, 0.66, 3);
      if (!at) continue;
      const [x, z] = at, y = heightAt(x, z);
      const T = tileOf(x, z);
      mailbox((T.mail ||= new Acc(TRIM_ATTRS)), x, z, s.ux, s.uz, y);
      colliders.obb(x, z, s.ux, s.uz, 0.58, 0.31, y, y + 1.6, POST, T.grp);
      boxes++;
    }
  }
  for (const T of tiles.values()) {
    if (!T.mail) continue;
    const m = new THREE.Mesh(geometryFrom(TRIM_ATTRS, [T.mail.arrays()]), mat);
    m.castShadow = m.receiveShadow = true;
    m.name = 'mailboxes';
    group.add(m);
    T.mail = m;
  }

  let check = 0, fx = Infinity, fz = Infinity;
  return {
    counts: { cars: cars.length, bins: sets.length, boxes },
    groups: [...tiles.values()].map((T) => T.grp),
    materials: [mat],
    update(time, focus) {
      if (time - check < 1) return;
      check = time;
      const now = gameAt(serverClock.now()).weekday, moved = focus && Math.abs(focus.x - fx) + Math.abs(focus.z - fz) > 20;
      if (now === weekday && !moved) return;
      if (moved) {
        fx = focus.x;
        fz = focus.z;
        for (const S of sets) S.near = Math.abs(S.home.x - fx) < NEAR && Math.abs(S.home.z - fz) < NEAR;
      }
      if (now !== weekday) {
        weekday = now;
        for (const S of sets) place(S, S.day === weekday ? S.kerb : S.home);
      }
      for (const T of tiles.values()) if (T.meshes) redraw(T);
    },
  };
}
