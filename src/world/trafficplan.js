// Plans the scheduled traffic (world/trafficdata.js) on the campus road graph: routes between the data's points,
// lane offsets, where each vehicle stops, gives way and signals, and a speed profile timed to the second. Every
// client builds the same plan from the same data with plain arithmetic (no trig), so a vehicle's pose is a pure
// function of the server's clock: no tick, no sync. Pure, like the registries, so tools can load it in Node.
import { FLEET, HUB, LINES, RUN, CARS, SIZE } from './trafficdata.js';
import { CYCLE, axisOf, controllers, reach2, untilGreen } from './signals.js';

const STEP = 1, SAMPLE = 0.5, STOP_REACH = 25, HUB_REACH = 2.5, SIGN_REACH = 5, CREEP = 2.5, CUSP = 1;
const ARC = [[1, 0], [0.9239, 0.3827], [0.7071, 0.7071], [0.3827, 0.9239], [0, 1], [-0.3827, 0.9239], [-0.7071, 0.7071], [-0.9239, 0.3827], [-1, 0]];

function hash(...v) {
  let h = 0x7a3f1c;
  for (const x of v) {
    h = Math.imul(h ^ (x | 0), 0x9e3779b1);
    h ^= h >>> 15;
  }
  return (h >>> 0) / 4294967296;
}

/** The drivable road graph: nodes where OSM ways meet, OSM one-ways (else rings anticlockwise and divided carriageways), lanes and limits. */
function roadGraph(roads) {
  const nodes = [], index = new Map(), segs = [];
  const node = (x, z) => {
    const k = Math.round(x * 10) + ',' + Math.round(z * 10);
    let i = index.get(k);
    if (i === undefined) {
      index.set(k, (i = nodes.length));
      nodes.push({ x, z, adj: [] });
    }
    return i;
  };
  roads.forEach((r, ri) => {
    if (r.t !== 'road') return;
    const p = r.p, n = p.length, ring = n > 6 && p[0] === p[n - 2] && p[1] === p[n - 1];
    let area = 0;
    if (ring) for (let i = 0; i + 3 < n; i += 2) area += p[i] * p[i + 3] - p[i + 2] * p[i + 1];
    for (let i = 0; i + 3 < n; i += 2) {
      const a = node(p[i], p[i + 1]), b = node(p[i + 2], p[i + 3]);
      if (a === b) continue;
      const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], len = Math.sqrt(dx * dx + dz * dz);
      const s = { a, b, len, ux: dx / len, uz: dz / len, mx: p[i] + dx / 2, mz: p[i + 1] + dz / 2, w: r.w, cw: r.cw || r.w, n: r.n || '', ri, one: r.o || (ring ? (area > 0 ? -1 : 1) : 0), osm: !!r.o, lanes: r.l || 0, limit: r.v ? r.v / 3.6 : 0, ring };
      segs.push(s);
      nodes[a].adj.push(s);
      nodes[b].adj.push(s);
    }
  });
  const byName = new Map();
  for (const s of segs) if (s.n && !s.ring && s.cw >= 9) (byName.get(s.n) || byName.set(s.n, []).get(s.n)).push(s);
  for (const list of byName.values()) {
    for (const s of list) {
      for (const o of list) {
        if (o.ri === s.ri) continue;
        const dot = s.ux * o.ux + s.uz * o.uz;
        if (dot < 0.9 && dot > -0.9) continue;
        const dx = o.mx - s.mx, dz = o.mz - s.mz, along = dx * s.ux + dz * s.uz, lat = dz * s.ux - dx * s.uz;
        if (Math.abs(along) > (s.len + o.len) / 2 + 5 || Math.abs(lat) < 4 || Math.abs(lat) > 35) continue;
        if (!s.osm) s.one = lat > 0 ? -1 : 1;
        s.twin = true;
        break;
      }
    }
  }
  return { nodes, segs };
}

const cost = (s, dir) => s.len * (s.one && s.one !== dir ? (s.osm ? 60 : 8) : 1) * (s.cw < 6 ? 3 : 1);

/** Offset of the lane a vehicle keeps right of a segment's centre line: the right lane of a one-way, else the inner lane of its half. */
function laneOffset(s) {
  if (s.ring) return 0;
  if (s.osm && s.lanes) return s.lanes < 2 ? 0 : s.w / 2 - s.w / (2 * s.lanes);
  if (s.twin) return Math.max(1.2, s.w / 2 - 1.8);
  if (s.osm) return s.w >= 9 ? s.w / 4 : 0;
  return Math.max(1.1, s.w / (4 * Math.max(1, Math.floor((s.lanes || 2) / 2))));
}

/** The road nodes a route point accepts: the nearest one, plus any within `r` metres (either carriageway of a divided road). */
function goal(G, [x, z], r = 0) {
  let best = -1, bd = Infinity;
  const near = new Set();
  G.nodes.forEach((n, i) => {
    if (!n.adj.some((s) => s.cw >= 6)) return;
    const d = (n.x - x) * (n.x - x) + (n.z - z) * (n.z - z);
    if (d < bd) { bd = d; best = i; }
    if (d < r * r) near.add(i);
  });
  near.add(best);
  return { x, z, r, nodes: near, node: best };
}

/** Cheapest node path from `from` to any node of `to`, never starting back towards `prev`. */
function astar(G, from, to, prev) {
  if (to.nodes.has(from)) return [from];
  const N = G.nodes.length, g = new Float64Array(N).fill(Infinity), came = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  const h = (i) => Math.max(0, Math.sqrt((G.nodes[i].x - to.x) ** 2 + (G.nodes[i].z - to.z) ** 2) - to.r);
  let end = -1;
  const heap = [[h(from), from]];
  const push = (e) => {
    heap.push(e);
    for (let i = heap.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  g[from] = 0;
  while (heap.length) {
    const [, i] = pop();
    if (done[i]) continue;
    done[i] = 1;
    if (to.nodes.has(i)) { end = i; break; }
    for (const s of G.nodes[i].adj) {
      const dir = s.a === i ? 1 : -1, j = dir > 0 ? s.b : s.a;
      if (i === from && j === prev) continue;
      const c = g[i] + cost(s, dir);
      if (c < g[j]) {
        g[j] = c;
        came[j] = i;
        push([c + h(j), j]);
      }
    }
  }
  if (end < 0) throw new Error('traffic: no road from ' + from + ' to ' + to.x + ',' + to.z);
  const out = [end];
  while (out[0] !== from) out.unshift(came[out[0]]);
  return out;
}

function link(G, a, b) {
  let best = null, bc = Infinity;
  for (const s of G.nodes[a].adj) {
    if ((s.a === a && s.b === b) || (s.a === b && s.b === a)) {
      const c = cost(s, s.a === a ? 1 : -1);
      if (c < bc) { bc = c; best = s; }
    }
  }
  return best;
}

/** Node paths for a route's points: one closed loop, or legs from edge to edge. Marks which vertex each point is. */
function paths(G, points) {
  const target = (p, arrive) => (p.edge ? goal(G, arrive ? p.edge[0] : p.edge.at(-1)) : p.park ? goal(G, p.park.slice(0, 2)) : goal(G, p.at, p.r ?? 30));
  const stop = (p) => p.edge || p.park, first = points.findIndex(stop), legs = [], n = points.length;
  let from = null;
  const walk = (start, ks, close) => {
    const path = [start], marks = [];
    let cur = start, prev = -1;
    for (const k of ks) {
      const p = points[k], to = close && k === ks.at(-1) ? { x: G.nodes[start].x, z: G.nodes[start].z, r: 0, nodes: new Set([start]) } : target(p, true);
      const part = astar(G, cur, to, prev);
      path.push(...part.slice(1));
      marks.push({ i: path.length - 1, p });
      prev = p.back ? -1 : path.length > 1 ? path[path.length - 2] : -1;
      cur = part.at(-1);
      if (stop(p) && !close) {
        legs.push({ nodes: path, marks, cyclic: false, parkIn: p.park && p, parkOut: from?.park && from });
        from = p;
        return target(p, false).node;
      }
    }
    legs.push({ nodes: path, marks, cyclic: true });
    return -1;
  };
  if (first < 0) {
    walk(target(points[0]).node, [...Array(n).keys()].slice(1).concat([0]), true);
    return legs;
  }
  let start = target(points[first], false).node, ks = [];
  from = points[first];
  for (let k = 1; k <= n; k++) {
    const idx = (first + k) % n;
    ks.push(idx);
    if (stop(points[idx])) {
      start = walk(start, ks, false);
      ks = [];
    }
  }
  return legs;
}

/** Points of a cubic from (ax, az) heading (ux, uz) to (bx, bz) heading (vx, vz), every metre or so, without either end. */
function curve(ax, az, ux, uz, bx, bz, vx, vz) {
  const c = Math.hypot(bx - ax, bz - az) * 0.4, n = Math.max(2, Math.ceil(c * 2.5)), out = [];
  for (let i = 1; i < n; i++) {
    const t = i / n, s = 1 - t, a = s * s * s, b = 3 * s * s * t, d = 3 * s * t * t, e = t * t * t;
    out.push([a * ax + b * (ax + ux * c) + d * (bx - vx * c) + e * bx, a * az + b * (az + uz * c) + d * (bz - vz * c) + e * bz]);
  }
  return out;
}

/** Where a car of length `len` parks on a driveway (kerb end first): the driveway up to its stall, the stall, and the way in. */
function stall(park, len) {
  const p = park.park, pts = [];
  for (let i = 0; i + 1 < p.length; i += 2) pts.push([p[i], p[i + 1]]);
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const want = Math.max(len / 2 + 1, total - len / 2 - 0.8), way = [pts[0]];
  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (s + l >= want) {
      const u = (want - s) / l;
      way.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u]);
      break;
    }
    way.push(pts[i]);
    s += l;
  }
  const [kx, kz] = way[0], [qx, qz] = way[1], gl = Math.hypot(qx - kx, qz - kz) || 1;
  return { way, gx: (qx - kx) / gl, gz: (qz - kz) / gl };
}

/** The point of polyline (xs, zs) nearest (px, pz) within its first (`end` false) or last 60 m: its segment index and the fraction along it. */
function nearestOn(xs, zs, px, pz, end) {
  let best = { i: 0, u: 0, d: Infinity }, run = 0;
  for (let n = 0; n + 1 < xs.length && run < 60; n++) {
    const i = end ? xs.length - 2 - n : n;
    run += Math.hypot(xs[i + 1] - xs[i], zs[i + 1] - zs[i]);
    const dx = xs[i + 1] - xs[i], dz = zs[i + 1] - zs[i], l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((px - xs[i]) * dx + (pz - zs[i]) * dz) / l2));
    const d = (xs[i] + dx * u - px) ** 2 + (zs[i] + dz * u - pz) ** 2;
    if (d < best.d) best = { i, u, d };
  }
  return best;
}

/**
 * A park leg's driveway spurs on lane polyline (xs, zs), in place. In: the lane stops 5 m short of the driveway, then
 * curves in and up the driveway to the stall. Out: the car backs down the driveway and out into the lane until it is
 * 8 m short of the driveway's mouth, facing the way it leaves. Returns the points to put before the lane (driven in reverse) and after.
 */
function spurs(leg, xs, zs, len) {
  const pre = [], post = [];
  const point = (i, u) => [xs[i] + (xs[i + 1] - xs[i]) * u, zs[i] + (zs[i + 1] - zs[i]) * u];
  const dir = (i) => {
    const dx = xs[i + 1] - xs[i], dz = zs[i + 1] - zs[i], l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  if (leg.parkIn) {
    const { way, gx, gz } = stall(leg.parkIn, len), [kx, kz] = way[0], q = nearestOn(xs, zs, kx, kz, true);
    let s = 5, i = q.i, u = q.u;
    while (s > 0 && i >= 0) {
      const l = Math.hypot(xs[i + 1] - xs[i], zs[i + 1] - zs[i]) * u;
      if (l >= s) { u -= s / (Math.hypot(xs[i + 1] - xs[i], zs[i + 1] - zs[i]) || 1); s = 0; break; }
      s -= l;
      i--;
      u = 1;
    }
    if (i < 0) { i = 0; u = 0; }
    const a = point(i, Math.max(0, u)), [ux, uz] = dir(i);
    for (let k = i + 1; k < xs.length; k++) { xs[k] = a[0]; zs[k] = a[1]; }
    post.push(...curve(a[0], a[1], ux, uz, kx, kz, gx, gz), ...way);
  }
  if (leg.parkOut) {
    const { way, gx, gz } = stall(leg.parkOut, len), [kx, kz] = way[0], q = nearestOn(xs, zs, kx, kz, false);
    const [ux, uz] = dir(q.i), t = (kx - xs[q.i]) * ux + (kz - zs[q.i]) * uz, m = [xs[q.i] + ux * t, zs[q.i] + uz * t];
    const b = [m[0] - ux * 6, m[1] - uz * 6];
    if (t > 0) for (let k = 0; k <= q.i; k++) { xs[k] = m[0]; zs[k] = m[1]; }
    pre.push(...way.slice().reverse(), ...curve(kx, kz, -gx, -gz, b[0], b[1], -ux, -uz), b, [b[0] - ux * 2, b[1] - uz * 2]);
  }
  return { pre, post };
}

/** Offset a node path to the right-hand lane and resample it every STEP metres, with any driveway spurs (spurs). */
function lane(G, leg, vlen) {
  const pts = leg.nodes.map((i) => G.nodes[i]), n = pts.length, segs = [];
  for (let i = 0; i + 1 < n; i++) segs.push(link(G, leg.nodes[i], leg.nodes[i + 1]));
  const off = segs.map(laneOffset);
  const dirs = segs.map((_, i) => {
    const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z, l = Math.sqrt(dx * dx + dz * dz) || 1;
    return [dx / l, dz / l];
  });
  const xs = [], zs = [], index = [];
  const wrap = (k) => (leg.cyclic ? (k + n - 1) % (n - 1) : k);
  for (let i = 0; i < n; i++) {
    const p = i === 0 ? wrap(-1) : i - 1, q = i === n - 1 ? wrap(n - 1) : i;
    const a = dirs[p] || dirs[q], b = dirs[q] || dirs[p], o = ((off[p] ?? off[q]) + (off[q] ?? off[p])) / 2;
    if (a[0] * b[0] + a[1] * b[1] < -0.95) {
      const reach = Math.max(4, o * 2);
      for (const [c, s] of ARC) {
        xs.push(pts[i].x - a[1] * o * c + a[0] * reach * s);
        zs.push(pts[i].z + a[0] * o * c + a[1] * reach * s);
        if (c === 0) index[i] = xs.length - 1;
      }
      continue;
    }
    index[i] = xs.length;
    let mx = -a[1] - b[1], mz = a[0] + b[0];
    const ml = Math.sqrt(mx * mx + mz * mz);
    if (ml < 1e-3) { mx = -b[1]; mz = b[0]; } else { mx /= ml; mz /= ml; }
    const k = o / Math.max(0.5, mx * -b[1] + mz * b[0]);
    xs.push(pts[i].x + mx * k);
    zs.push(pts[i].z + mz * k);
  }
  const { pre, post } = spurs(leg, xs, zs, vlen);
  if (pre.length) {
    xs.unshift(...pre.map((p) => p[0]));
    zs.unshift(...pre.map((p) => p[1]));
    for (let i = 0; i < index.length; i++) index[i] += pre.length;
  }
  for (const [px, pz] of post) { xs.push(px); zs.push(pz); }
  const along = [0], K = xs.length;
  for (let i = 1; i < K; i++) along.push(along[i - 1] + Math.sqrt((xs[i] - xs[i - 1]) ** 2 + (zs[i] - zs[i - 1]) ** 2));
  const at = index.map((k) => along[k]);
  const len = along[K - 1], M = Math.max(1, Math.ceil(len / STEP)), ds = len / M, x = new Float64Array(M + 1), z = new Float64Array(M + 1), limit = new Float64Array(M + 1);
  for (let j = 0, i = 0, k = 0; j <= M; j++) {
    const s = j * ds;
    while (i < K - 2 && along[i + 1] < s) i++;
    while (k < segs.length - 1 && at[k + 1] <= s) k++;
    const u = along[i + 1] > along[i] ? Math.min(1, (s - along[i]) / (along[i + 1] - along[i])) : 0;
    x[j] = xs[i] + (xs[i + 1] - xs[i]) * u;
    z[j] = zs[i] + (zs[i + 1] - zs[i]) * u;
    limit[j] = segs[k] ? segs[k].limit : 0;
    if ((pre.length && s < along[pre.length]) || (post.length && s > along[K - post.length - 1])) limit[j] = CREEP;
  }
  const rev = pre.length ? along[pre.length - 1] : 0, mouth = post.length ? along[K - post.length - 1] : 0;
  return { x, z, limit, M, ds, len, at, deg: leg.nodes.map((i) => G.nodes[i].adj.length), raw: pts, cyclic: leg.cyclic, rev, mouth, park: leg.parkIn || null };
}

const BOXES = new WeakMap();
const boxOf = (L) => {
  let b = BOXES.get(L.x);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (let j = 0; j <= L.M; j++) {
      b[0] = Math.min(b[0], L.x[j]); b[1] = Math.min(b[1], L.z[j]);
      b[2] = Math.max(b[2], L.x[j]); b[3] = Math.max(b[3], L.z[j]);
    }
    BOXES.set(L.x, b);
  }
  return b;
};

const nearestS = (L, px, pz, reach) => {
  const out = [], b = boxOf(L);
  if (px < b[0] - reach || px > b[2] + reach || pz < b[1] - reach || pz > b[3] + reach) return out;
  let best = -1, bd = reach * reach;
  for (let j = 0; j <= L.M; j++) {
    const d = (L.x[j] - px) ** 2 + (L.z[j] - pz) ** 2;
    if (d < bd) { bd = d; best = j; }
    else if (best >= 0 && d > reach * reach) {
      out.push(best);
      best = -1;
      bd = reach * reach;
    }
  }
  if (best >= 0) out.push(best);
  return out;
};

/** Stops, give-way holds, turns and sign changes along one lane path, then its speed profile in time. */
function schedule(L, leg, v, opts) {
  const { spec, len: vlen, holds: wanted, seed } = opts, M = L.M, ds = L.ds;
  const dwell = new Float64Array(M + 1), turns = [], holds = [], signs = [];
  const hold = (j, secs, kind, name) => {
    j = Math.max(0, Math.min(M, j));
    if (L.cyclic && j > 0 && j * ds > L.len - 20) return;
    if (holds.some((h) => Math.abs(h.j - j) * ds < 20 && (h.kind !== 'give' || kind === 'give'))) return;
    for (let k = holds.length - 1; k >= 0; k--) if (holds[k].kind === 'give' && kind !== 'give' && Math.abs(holds[k].j - j) * ds < 20) { dwell[holds[k].j] = 0; holds.splice(k, 1); }
    holds.push({ j, secs, kind, name });
    dwell[j] = Math.max(dwell[j], secs);
  };
  if (L.rev) hold(Math.round(L.rev / ds), CUSP, 'cusp');
  if (L.mouth) {
    const m = Math.round(L.mouth / ds), b = Math.max(0, m - 5), ax = L.x[m] - L.x[b], az = L.z[m] - L.z[b], bx = L.x[M] - L.x[m], bz = L.z[M] - L.z[m];
    turns.push({ j: M, from: m - Math.round((vlen / 2 + FLEET.signal * spec.speed) / ds), side: ax * bz - az * bx > 0 ? 1 : -1 });
  }
  for (const w of wanted) for (const j of nearestS(L, w.x, w.z, w.reach)) hold(j, w.secs, w.kind, w.name);
  for (const s of opts.signs) {
    for (const j of nearestS(L, s.x, s.z, SIGN_REACH)) {
      const b = Math.max(0, j - 3), f = Math.min(M, j + 3), dx = L.x[f] - L.x[b], dz = L.z[f] - L.z[b], dl = Math.sqrt(dx * dx + dz * dz) || 1;
      if ((dx * s.hx + dz * s.hz) / dl < 0.7) continue;
      const at = j - Math.round((vlen / 2 + 0.5) / ds);
      if (s.stop) hold(at, FLEET.stopSign, 'sign');
      else hold(at, FLEET.giveWay[0] + (FLEET.giveWay[1] - FLEET.giveWay[0]) * hash(seed, j), 'give');
    }
  }
  for (let i = 1; i + 1 < L.raw.length; i++) {
    if (L.deg[i] < 3) continue;
    let b = i - 1, f = i + 1;
    while (b > 0 && L.at[i] - L.at[b] < 8) b--;
    while (f < L.raw.length - 1 && L.at[f] - L.at[i] < 8) f++;
    const p = L.raw, ax = p[i].x - p[b].x, az = p[i].z - p[b].z, bx = p[f].x - p[i].x, bz = p[f].z - p[i].z;
    const la = Math.sqrt(ax * ax + az * az) || 1, lb = Math.sqrt(bx * bx + bz * bz) || 1;
    const dot = (ax * bx + az * bz) / la / lb, cross = (ax * bz - az * bx) / la / lb;
    const j = Math.round(L.at[i] / ds), r = hash(seed, i, L.deg[i]);
    const wait = FLEET.giveWay[0] + (FLEET.giveWay[1] - FLEET.giveWay[0]) * r;
    if (dot < 0.82) {
      turns.push({ j, from: j - Math.round((vlen / 2 + FLEET.signal * spec.speed) / ds), side: cross > 0 ? 1 : -1 });
      hold(j - Math.round((vlen / 2 + 2) / ds), wait, 'give');
    } else if (L.deg[i] >= 4 && r < 0.35) hold(j - Math.round((vlen / 2 + 2) / ds), wait, 'give');
  }
  const lights = [];
  for (const J of opts.signals) {
    const r2 = J.r * J.r, d2 = (j) => reach2(J, L.x[j], L.z[j]);
    for (let j = 1; j <= M; j++) {
      if (d2(j) >= r2 || d2(j - 1) < r2) continue;
      let deep = false;
      for (let k = j; k <= Math.min(M, j + Math.round((2 * J.r) / ds)) && !deep; k++) deep = d2(k) < r2 * 0.6;
      if (!deep) continue;
      const b = Math.max(0, j - 4), dx = L.x[j] - L.x[b], dz = L.z[j] - L.z[b], dl = Math.sqrt(dx * dx + dz * dz) || 1;
      let at = Math.max(0, j - Math.round((vlen / 2 + 0.5) / ds));
      for (let k = j; k > at; k--) if (dwell[k]) { at = k; break; }
      for (let k = holds.length - 1; k >= 0; k--) if (holds[k].kind === 'give' && Math.abs(holds[k].j - at) * ds < 2 * J.r + 10) { dwell[holds[k].j] = 0; holds.splice(k, 1); }
      lights.push({ j: at, J, axis: axisOf(J, dx / dl, dz / dl) });
    }
  }
  for (const m of leg.marks) if (m.p.sign) signs.push({ j: Math.round(L.at[m.i] / ds), sign: m.p.sign });
  for (const h of holds) if (h.kind === 'hub') signs.push({ j: h.j, sign: 'out' });
  signs.sort((a, b) => a.j - b.j);
  for (const c of opts.calm) {
    for (const j of nearestS(L, c.x, c.z, c.w / 2 + 1)) {
      const b = Math.max(0, j - 3), f = Math.min(M, j + 3), dx = L.x[f] - L.x[b], dz = L.z[f] - L.z[b], dl = Math.sqrt(dx * dx + dz * dz) || 1;
      if (Math.abs(dx * c.ux + dz * c.uz) / dl < 0.7) continue;
      const v = FLEET.calm[c.kind - 1], reach = Math.round((vlen / 2 + 3) / ds);
      for (let k = Math.max(0, j - reach); k <= Math.min(M, j + reach); k++) L.limit[k] = L.limit[k] ? Math.min(L.limit[k], v) : v;
    }
  }
  let T = timing(L, dwell, spec);
  for (const s of lights.sort((a, b) => a.j - b.j)) {
    if (dwell[s.j]) {
      if (!untilGreen(s.J, s.axis, T.D[s.j], 1.5)) continue;
      dwell[s.j] += untilGreen(s.J, s.axis, T.D[s.j]);
      T = timing(L, dwell, spec);
      continue;
    }
    if (!untilGreen(s.J, s.axis, T.A[s.j], 1.5)) continue;
    dwell[s.j] = 0.05;
    T = timing(L, dwell, spec);
    dwell[s.j] = Math.max(0.05, untilGreen(s.J, s.axis, T.A[s.j]));
    holds.push({ j: s.j, secs: dwell[s.j], kind: 'signal' });
    T = timing(L, dwell, spec);
  }
  holds.sort((a, b) => a.j - b.j);
  return { ...L, ...T, dur: T.D[M], holds, turns, signs, lights: lights.map(({ j, J, axis }) => ({ j, J, axis })), v };
}

/** The stop and give-way signs in campus.json's `ctl`: where, the direction of the traffic they hold, and whether it must stop. */
/** The traffic calming in `data.ctl.calm`: [x, z, ux, uz, w, kind] with kind 1 hump or bump, 2 table (a raised crosswalk). */
export function calmingList(ctl) {
  const out = [], C = ctl?.calm || [];
  for (let i = 0; i + 5 < C.length; i += 6) out.push({ x: C[i], z: C[i + 1], ux: C[i + 2], uz: C[i + 3], w: C[i + 4], kind: C[i + 5] });
  return out;
}

function roadSigns(ctl) {
  const out = [], S = ctl?.stop || [], G = ctl?.give || [];
  for (let i = 0; i + 4 < S.length; i += 5) out.push({ x: S[i], z: S[i + 1], hx: S[i + 2], hz: S[i + 3], stop: true });
  for (let i = 0; i + 3 < G.length; i += 4) out.push({ x: G[i], z: G[i + 1], hx: G[i + 2], hz: G[i + 3], stop: false });
  return out;
}

/** Speed profile (m/s per sample, braking to every dwell) and arrival and departure times at each sample. */
function timing(L, dwell, spec) {
  const M = L.M, ds = L.ds, speed = new Float64Array(M + 1);
  for (let j = 0; j <= M; j++) {
    const a = Math.max(0, j - 4), b = Math.min(M, j + 4);
    const ux = L.x[j] - L.x[a], uz = L.z[j] - L.z[a], wx = L.x[b] - L.x[j], wz = L.z[b] - L.z[j];
    const lu = Math.sqrt(ux * ux + uz * uz), lw = Math.sqrt(wx * wx + wz * wz);
    let cap = L.limit[j] ? Math.min(spec.speed, L.limit[j]) : spec.speed;
    if (lu > 1e-6 && lw > 1e-6) {
      const turn = Math.sqrt(Math.max(0, 2 * (1 - (ux * wx + uz * wz) / lu / lw))), k = turn / ((lu + lw) / 2 || 1);
      if (k > 1e-5) cap = Math.min(cap, Math.sqrt(spec.lat / k));
    }
    speed[j] = dwell[j] > 0 ? 0 : Math.max(1.5, cap);
  }
  speed[0] = speed[M] = 0;
  for (let j = 1; j <= M; j++) speed[j] = Math.min(speed[j], Math.sqrt(speed[j - 1] ** 2 + 2 * spec.acc * ds));
  for (let j = M - 1; j >= 0; j--) speed[j] = Math.min(speed[j], Math.sqrt(speed[j + 1] ** 2 + 2 * spec.acc * 1.2 * ds));
  const A = new Float64Array(M + 1), D = new Float64Array(M + 1);
  D[0] = dwell[0];
  for (let j = 0; j < M; j++) {
    A[j + 1] = D[j] + (2 * ds) / Math.max(0.05, speed[j] + speed[j + 1]);
    D[j + 1] = A[j + 1] + dwell[j + 1];
  }
  return { speed, A, D };
}

/** Rotate a closed loop's samples so it starts (and ends) at sample j. */
function rotate(L, j) {
  const M = L.M, x = new Float64Array(M + 1), z = new Float64Array(M + 1), limit = new Float64Array(M + 1);
  for (let k = 0; k <= M; k++) { x[k] = L.x[(j + k) % M]; z[k] = L.z[(j + k) % M]; limit[k] = L.limit[(j + k) % M]; }
  return { ...L, x, z, limit };
}

function vehicle(G, v, points, timed, opts) {
  const legs = paths(G, points).map((leg) => {
    let L = lane(G, leg, opts.len);
    if (leg.cyclic) {
      const hub = opts.holds.find((h) => h.kind === 'hub'), j = hub ? nearestS(L, hub.x, hub.z, hub.reach)[0] ?? 0 : 0;
      const R = rotate(L, j);
      L = { ...R, at: L.at.map((s) => ((s - j * L.ds) % L.len + L.len) % L.len) };
    }
    return timed ? schedule(L, leg, v, opts) : L;
  });
  if (!timed) return { legs };
  const cyclic = !points.some((p) => p.edge);
  const rest = legs.map((L) => Math.ceil((L.dur + (cyclic ? 0 : L.park ? L.park.dwell : FLEET.layover)) / CYCLE) * CYCLE - L.dur);
  return { ...opts.info, len: opts.len, wide: opts.wide, legs, cyclic, rest, points, opts };
}

/** Where vehicle V is at cycle time t (s): x, z, unit direction, speed and acceleration, or null while it is off the map. */
export function poseAt(V, t, out = {}) {
  t = ((t % V.period) + V.period) % V.period;
  for (let k = 0; k < V.legs.length; k++) {
    const L = V.legs[k];
    if (t >= L.dur) {
      t -= L.dur;
      if (t < V.rest[k]) {
        if (!V.cyclic && !L.park) return null;
        sample(V, L, L.len, 0, 0, out, L.M);
        out.parked = !!L.park;
        return out;
      }
      t -= V.rest[k];
      continue;
    }
    let lo = 0, hi = L.M;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (L.A[m] <= t) lo = m; else hi = m - 1;
    }
    if (t < L.D[lo] || lo === L.M) return sample(V, L, lo * L.ds, 0, 0, out, lo);
    const u = t - L.D[lo], dt = L.A[lo + 1] - L.D[lo], acc = (L.speed[lo + 1] - L.speed[lo]) / dt;
    return sample(V, L, lo * L.ds + Math.min(L.ds, L.speed[lo] * u + 0.5 * acc * u * u), L.speed[lo] + acc * u, acc, out, lo);
  }
  return null;
}

const at = (L, s, k) => {
  s = Math.max(0, Math.min(L.len, s));
  const f = s / L.ds, j = Math.min(L.M - 1, Math.floor(f)), u = f - j;
  return k ? L.z[j] + (L.z[j + 1] - L.z[j]) * u : L.x[j] + (L.x[j + 1] - L.x[j]) * u;
};

function sample(V, L, s, speed, acc, out, j) {
  const r = V.len * 0.3, back = s < L.rev, hi = back ? Math.min(s + r, L.rev) : s + r, lo = back ? s - r : Math.max(s - r, L.rev);
  const fx = at(L, hi, 0), fz = at(L, hi, 1), bx = at(L, lo, 0), bz = at(L, lo, 1), dl = Math.sqrt((fx - bx) ** 2 + (fz - bz) ** 2) || 1;
  out.x = at(L, s, 0);
  out.z = at(L, s, 1);
  out.dx = ((back ? bx - fx : fx - bx) / dl);
  out.dz = ((back ? bz - fz : fz - bz) / dl);
  out.back = back;
  out.parked = false;
  out.speed = speed;
  out.leg = L;
  out.s = s;
  out.braking = speed < 0.3 || acc < -0.3;
  out.signal = 0;
  for (const tr of L.turns) if (j >= tr.from && j <= tr.j + 6) { out.signal = tr.side; break; }
  out.sign = 'in';
  for (const m of L.signs) if (m.j <= j) out.sign = m.sign;
  return out;
}

function overlap(a, b, A, B) {
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz > ((A[0] + B[0]) / 2 + 3) ** 2) return false;
  for (const [ax, az] of [[a.dx, a.dz], [-a.dz, a.dx], [b.dx, b.dz], [-b.dz, b.dx]]) {
    const ra = (A[0] / 2 + 0.3) * Math.abs(a.dx * ax + a.dz * az) + (A[1] / 2 + 0.2) * Math.abs(-a.dz * ax + a.dx * az);
    const rb = (B[0] / 2 + 0.3) * Math.abs(b.dx * ax + b.dz * az) + (B[1] / 2 + 0.2) * Math.abs(-b.dz * ax + b.dx * az);
    if (Math.abs(dx * ax + dz * az) >= ra + rb) return false;
  }
  return true;
}

/** The fleet's routes on the roads of `data`: each vehicle's lane paths, scheduled in time when `timed`. */
function fleetOf(data, opts, timed) {
  const { buses = FLEET.buses, cars = FLEET.cars } = opts || {};
  const G = roadGraph(data.roads), stops = new Map((data.stops || []).map((s) => [s.n, s])), signals = controllers(data.ctl), signs = roadSigns(data.ctl), calm = calmingList(data.ctl);
  const fleet = [];
  RUN.slice(0, buses).forEach((line, i) => {
    const L = LINES[line], size = SIZE[FLEET.bus.kind];
    const holds = [{ x: HUB.hold[0], z: HUB.hold[1], reach: HUB_REACH, secs: FLEET.bus.hub, kind: 'hub', name: HUB.stop }];
    for (const n of L.stops) {
      const s = stops.get(n);
      if (s) holds.push({ x: s.x, z: s.z, reach: STOP_REACH, secs: FLEET.bus.dwell, kind: 'stop', name: n });
    }
    const points = [...HUB.route, ...L.route.map((p) => (p === L.turn ? { ...p, sign: 'in' } : p.edge ? { ...p, sign: 'in' } : p))];
    fleet.push(vehicle(G, fleet.length, points, timed, { spec: FLEET.bus, len: size[0], wide: size[1], holds, signals, signs, calm, seed: 100 + i, info: { bus: true, line, kind: FLEET.bus.kind, to: L.to } }));
  });
  CARS.slice(0, cars).forEach((c, i) => {
    const size = SIZE[c.kind];
    fleet.push(vehicle(G, fleet.length, c.route, timed, { spec: FLEET.car, len: size[0], wide: size[1], holds: [], signals, signs, calm, seed: 200 + i, info: { bus: false, kind: c.kind, paint: i } }));
  });
  return { G, fleet };
}

/** Where the default fleet drives and parks, without its timetable: each vehicle's lane samples (`legs[k].x`, `.z`) and the driveway ends it parks at. */
export function trafficRoutes(data) {
  const { fleet } = fleetOf(data, null, false);
  return { fleet, parks: fleet.flatMap((V) => V.legs.filter((L) => L.park).map((L) => [L.x[L.M], L.z[L.M]])) };
}

/** Adopt a default plan computed elsewhere (the boot worker) for this data object. */
export function adoptTraffic(data, plan) {
  PLANS.set(data, plan);
}

/**
 * The whole fleet: `buses` lines from RUN and `cars` trips from CARS on the roads of `data` (campus.json), all on
 * one shared cycle (`period` s) and spread over it so no two vehicles meet. Each vehicle has `offset` s.
 */
const PLANS = new WeakMap();

/** The fleet's schedule for this district; the default plan is computed once per data object (kerbside parking reads it too). */
export function planTraffic(data, opts) {
  if (!opts && PLANS.has(data)) return PLANS.get(data);
  const { G, fleet } = fleetOf(data, opts, true);
  const natural = fleet.map((V) => V.legs.reduce((s, L, k) => s + L.dur + V.rest[k], 0));
  const period = Math.ceil(Math.max(60, ...natural) / CYCLE) * CYCLE;
  fleet.forEach((V, i) => {
    const reps = Math.max(1, Math.floor(period / natural[i]));
    V.legs = Array.from({ length: reps }, () => V.legs).flat();
    V.rest = Array.from({ length: reps }, () => V.rest).flat();
    for (let k = 0, extra = Math.round((period - natural[i] * reps) / CYCLE); k < extra; k++) V.rest[k % V.rest.length] += CYCLE;
    V.period = period;
  });
  const N = Math.round(period / SAMPLE), track = fleet.map((V) => Array.from({ length: N }, (_, k) => {
    const p = poseAt(V, k * SAMPLE, {});
    return p && { x: p.x, z: p.z, dx: p.dx, dz: p.dz };
  }));
  const shifts = [];
  fleet.forEach((V, i) => {
    const mine = track[i], A = [V.len, V.wide];
    let best = 0, worst = Infinity;
    const step = Math.round(CYCLE / SAMPLE), tries = Array.from({ length: N / step }, (_, c) => c * step).sort((a, b) => hash(i, a) - hash(i, b));
    for (const shift of tries) {
      if (!worst) break;
      let hits = 0;
      for (let q = 0; q < i && hits < worst; q++) {
        const theirs = track[q], B = [fleet[q].len, fleet[q].wide], sq = shifts[q];
        for (let k = 0; k < N; k++) {
          const a = mine[(k + shift) % N], b = theirs[(k + sq) % N];
          if (a && b && overlap(a, b, A, B)) hits++;
        }
      }
      if (hits < worst) { worst = hits; best = shift; }
    }
    shifts.push(best);
    V.offset = best * SAMPLE;
    V.clash = worst;
  });
  const plan = { fleet, period, graph: G, parks: fleet.flatMap((V) => V.legs.filter((L) => L.park).map((L) => [L.x[L.M], L.z[L.M]])) };
  if (!opts) PLANS.set(data, plan);
  return plan;
}

/** Pose of V at server time `ms`, or null while it is off the map. */
export const poseNow = (V, ms, out) => poseAt(V, ms / 1000 + V.offset, out);

/** V's stops in its cycle: where, which stop, and when it pulls in and leaves (cycle seconds, offset applied). */
export function stopsOf(V) {
  const out = [];
  let t0 = 0;
  V.legs.forEach((L, k) => {
    for (const h of L.holds) {
      if (h.kind !== 'stop' && h.kind !== 'hub') continue;
      let sign = 'in';
      for (const m of L.signs) if (m.j <= h.j) sign = m.sign;
      out.push({ x: L.x[h.j], z: L.z[h.j], name: h.name, sign, at: t0 + L.A[h.j] - V.offset, until: t0 + L.D[h.j] - V.offset });
    }
    t0 += L.dur + V.rest[k];
  });
  return out;
}

/**
 * Whether car V is out on the roads at server time `ms`, given `busy(ms)`, how busy the roads are then (0 to 1,
 * world/trafficdensity.js on the game clock): rolled again every FLEET.window s, staggered per car, so the share of
 * cars driving follows the hour. world/traffic.js only applies a change while the car is out of the player's range.
 * Buses always run.
 */
export function running(V, ms, busy) {
  if (V.bus) return true;
  const W = FLEET.window, lag = hash(V.opts.seed) * W, w = Math.floor((ms / 1000 + lag) / W);
  return hash(V.opts.seed, w) < busy(((w + 0.5) * W - lag) * 1000);
}
