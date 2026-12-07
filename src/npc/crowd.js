import * as THREE from 'three';
import { NavGraph } from './navgraph.js';
import { Campus, makeRoster, planDay, whereAt, loadMemory, saveMemory } from './students.js';
import { makeBodies } from './npcbody.js';
import { PaintMarks } from '../render/bodypaint.js';
import { NpcHud } from './npcui.js';
import { heightAt } from '../world/terrain.js';
import { QUALITY } from '../core/quality.js';
import { until, takeTurn } from '../core/framebudget.js';
import { REACH } from '../core/interact.js';
import { gameNow } from '../net/clock.js';
import { DAY_MS } from '../core/gametime.js';
import { makeFight, isCombat } from './npcfight.js';
import { studentLine } from './studentvoices.js';
import { hitTargets } from '../core/targets.js';
import { makeVisitors } from './visitors.js';
import { serverClock } from '../core/realtime.js';
import { controllers, controllerAt, axisOf, untilWalk } from '../world/signals.js';

const POPULATION = 340;
const RADIUS = 170;
const ROUTE_RADIUS = 330;
const MAX_ACTIVE = QUALITY.crowd;
const limit = () => Math.min(QUALITY.crowd, MAX_ACTIVE);
const H = 3600;
const DAY = 24 * H;
const RATE = DAY / (DAY_MS / 1000);
const EDGE = 25;
const WALK = 2 * H;
const RETARGETS = 3;
/**
 * Crowd placement and route building a frame (ms, within core/framebudget.js). After a jump every walker is placed
 * again, over as many frames as that takes, and walkers left waiting for a route get theirs in the next frames.
 */
const CROWD_MS = 1;
const SLICES = 20;
const YEARS = ['1st', '2nd', '3rd', '4th', '5th'];

const hash = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
};
const escape = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const angleDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function liveClock() {
  const g = gameNow();
  return { day: g.weekday, sec: g.hour * H };
}

function routeEnd(c, place) {
  if (place.kind === 'b') {
    const d = place.doors[Math.floor(hash(c.id, place.bi) * place.doors.length)];
    return { node: d.node, x: d.x, z: d.z, fade: true };
  }
  return { node: place.node, x: place.x, z: place.z, fade: !!place.vanish };
}

/** buildRoute() with the path search spread over calls (nav.routing); `start()` is read once the path is found. */
function* routeSteps(nav, c, leg, signals, start) {
  const a = routeEnd(c, leg.from), b = routeEnd(c, leg.to);
  const nodes = a.node >= 0 && b.node >= 0 ? (yield* nav.routing(a.node, b.node)) || [] : [];
  return buildRoute(nav, c, leg, signals, start(), nodes);
}

/** A walker's rail along `leg`, setting off at server time `start` (s): signalled crossings wait for the walk light. */
function buildRoute(nav, c, leg, signals, start, nodes = null) {
  const a = routeEnd(c, leg.from), b = routeEnd(c, leg.to);
  nodes ??= a.node >= 0 && b.node >= 0 ? nav.route(a.node, b.node) || [] : [];
  const vx = [a.x], vz = [a.z], vn = [-1], st = [], sw = [];
  const add = (x, z, node, type, w) => {
    if (Math.hypot(x - vx[vx.length - 1], z - vz[vz.length - 1]) < 0.3) return;
    vx.push(x); vz.push(z); vn.push(node); st.push(type); sw.push(w);
  };
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    const e = i > 0 ? nav.edge(nodes[i - 1], n) : -1;
    add(nav.x[n], nav.z[n], n, e >= 0 ? nav.type[e] : 3, e >= 0 ? nav.width[e] : 0);
  }
  add(b.x, b.z, -1, 3, 0);
  if (vx.length < 2) { vx.push(b.x + 0.5); vz.push(b.z); vn.push(-1); st.push(3); sw.push(0); }
  const n = vx.length;
  const segOff = st.map((t, i) => (t === 3 ? 0 : t === 2 ? Math.max(0.6, sw[i] / 2 - 0.7) : c.lateral * Math.max(0, sw[i] / 2 - 0.3)));
  const nx = [], nz = [];
  for (let i = 0; i < n - 1; i++) {
    const dx = vx[i + 1] - vx[i], dz = vz[i + 1] - vz[i], l = Math.hypot(dx, dz) || 1;
    nx.push(-dz / l); nz.push(dx / l);
  }
  const pts = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    let ox = 0, oz = 0;
    if (i > 0 && i < n - 1) {
      const sx = nx[i - 1] + nx[i], sz = nz[i - 1] + nz[i], l = Math.hypot(sx, sz);
      if (l > 0.2) {
        const mx = sx / l, mz = sz / l;
        const k = ((segOff[i - 1] + segOff[i]) / 2) / Math.max(0.5, mx * nx[i - 1] + mz * nz[i - 1]);
        ox = mx * k; oz = mz * k;
      }
    }
    pts[i * 2] = vx[i] + ox;
    pts[i * 2 + 1] = vz[i] + oz;
  }
  const cum = new Float32Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
  const length = cum[n - 1];
  const kt = [0], ks = [0];
  let t = 0, s = 0;
  for (let i = 1; i < n - 1; i++) {
    const node = vn[i];
    if (node < 0 || !nav.crossing[node] || st[i - 1] === 2 || st[i] === 2) continue;
    let road = 0;
    for (let e = nav.start[node]; e < nav.start[node + 1]; e++) if (nav.type[e] === 2) road = Math.max(road, nav.width[e]);
    const at = Math.max(s, cum[i] - Math.min(road / 2 + 1, (cum[i] - cum[i - 1]) * 0.8));
    t += (at - s) / c.speed;
    s = at;
    const ph = hash(node, 7), J = controllerAt(signals, nav.x[node], nav.z[node], 12);
    let wait;
    if (J) {
      let rx = 0, rz = 1;
      for (let e = nav.start[node]; e < nav.start[node + 1]; e++) if (nav.type[e] === 2) { rx = nav.x[nav.adj[e]] - nav.x[node]; rz = nav.z[nav.adj[e]] - nav.z[node]; break; }
      const l = Math.hypot(rx, rz) || 1;
      wait = untilWalk(J, axisOf(J, rx / l, rz / l), start + t);
    } else if (nav.crossing[node] === 2) {
      const cyc = (leg.depart + t + ph * 50) % 50;
      wait = cyc < 18 ? 0 : 50 - cyc;
    } else wait = 0.6 + hash(node, c.id) * 2.4;
    if (wait < 0.3) continue;
    kt.push(t); ks.push(s);
    t += wait;
    kt.push(t); ks.push(s);
  }
  t += (length - s) / c.speed;
  kt.push(t); ks.push(length);
  return { pts, cum, kt, ks, length, duration: t, fadeStart: a.fade, fadeEnd: b.fade, n };
}

function railAt(route, tau, out) {
  const { kt, ks, cum, pts, n } = route;
  let s = ks[ks.length - 1];
  out.moving = false;
  if (tau <= 0) s = 0;
  else if (tau < kt[kt.length - 1]) {
    let j = 0;
    while (j < kt.length - 2 && kt[j + 1] <= tau) j++;
    const span = kt[j + 1] - kt[j];
    s = ks[j] + (span > 0 ? (ks[j + 1] - ks[j]) * (tau - kt[j]) / span : 0);
    out.moving = ks[j + 1] > ks[j];
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= s) lo = m; else hi = m;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const f = clamp((s - cum[lo]) / seg, 0, 1);
  const ax = pts[lo * 2], az = pts[lo * 2 + 1], bx = pts[hi * 2], bz = pts[hi * 2 + 1];
  out.x = ax + (bx - ax) * f;
  out.z = az + (bz - az) * f;
  const l = Math.hypot(bx - ax, bz - az) || 1;
  out.dx = (bx - ax) / l;
  out.dz = (bz - az) / l;
  out.s = s;
  return out;
}

export function addCrowd(data, group, paint, ground) {
  const nav = new NavGraph(data);
  const signals = controllers(data.ctl);
  const realNow = () => serverClock.now() / 1000;
  const campus = new Campus(data, nav);
  const roster = makeRoster(campus, POPULATION);
  const memory = loadMemory();
  const bodies = makeBodies(paint, MAX_ACTIVE + QUALITY.visitors);
  const visitors = makeVisitors({ nav, campus, group, paint, ground });
  group.add(bodies.people, bodies.umbrellas);
  let hud = null;
  const queue = [];
  let routing = null;
  const active = [];
  let slice = 0, placing = 0, wet = null, day = -1, anchor = null, now = 0, nowDay = 1, clockAt = -1e9, live = null, time = 0, rate = RATE;
  const focusPos = new THREE.Vector3();
  const lastFocus = new THREE.Vector3(1e9, 0, 0);
  let moved = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), lift = new THREE.Vector3(), qt = new THREE.Quaternion(), aimDir = new THREE.Vector3();
  const rail = { x: 0, z: 0, dx: 0, dz: 1, s: 0, moving: false };
  const pose = [0, 0, 0, 0, 0, 0, 1];
  const save = () => saveMemory(memory);

  const remember = (c) => (memory[c.id] ??= { met: 0, mood: 0, hits: 0 });

  const planFor = (c) => {
    if (!c.plan || c.plan.day !== day || c.plan.wet !== wet) {
      const yesterday = (day + 6) % 7;
      c.prev = c.plan?.day === yesterday && c.plan.wet === wet ? c.plan : planDay(campus, c, yesterday, wet);
      c.plan = planDay(campus, c, day, wet);
    }
  };

  const status = (c) => {
    planFor(c);
    return whereAt(c.plan, c.prev, now);
  };

  const lastLeg = (c) => {
    const legs = c.plan.legs;
    let k = -1;
    for (let j = 0; j < legs.length && legs[j].depart <= now; j++) k = j;
    if (k >= 0) return [legs[k], now - legs[k].depart];
    const y = c.prev.legs[c.prev.legs.length - 1];
    return y ? [y, now + DAY - y.depart] : [null, 0];
  };

  const view = { on: false, x: 0, z: 0, fx: 0, fz: 1, cos: 0 };
  const inView = (x, z) => {
    if (!view.on) return true;
    const dx = x - view.x, dz = z - view.z, d = Math.hypot(dx, dz);
    return d < 4 || (dx * view.fx + dz * view.fz) / d > view.cos;
  };

  const activate = (c, dest, route, tau, go) => {
    if (c.rt) return;
    const look = { ...c.look, shirt: c.look.shirt.clone() };
    const rt = {
      x: 0, y: 0, z: 0, heading: hash(c.id, 3) * 6.28, off: 0, phase: hash(c.id, 4) * 6.28, speed: 0, sit: 0, wave: 0, headYaw: 0,
      mode: 'rail', modeT: 0, fade: 0, dest, route, tau, go, rejoin: false, bubble: null, bubbleUntil: 0, waved: 0, look, fresh: true,
      fx: 0, fz: 0, shooter: null, startle: 0, tipX: 0, tipZ: 0, kneel: 0, cover: 0, thr: 0,
    };
    rt.target = {
      id: 'npc-' + c.id,
      position: new THREE.Vector3(),
      radius: 0.32 * c.scale,
      height: 1.75 * c.scale,
      name: c.name,
      heading: 0,
      npc: c,
      matrix: new THREE.Matrix4(),
      pose: new Float32Array(7),
      st: 0,
      paint: new PaintMarks(),
      hit: (info) => (c.rt === rt ? fight.hit(c, info) : undefined),
    };
    c.rt = rt;
    c.fight = null;
    active.push(c);
  };

  const deactivate = (c) => {
    const i = active.indexOf(c);
    if (i >= 0) active.splice(i, 1);
    c.rt = null;
  };

  const say = (c, line, ms = 3200) => {
    c.rt.bubble = line;
    c.rt.bubbleUntil = performance.now() + ms;
  };

  const fight = makeFight({ nav, trees: data.trees, ground, active, focus: focusPos, say, remember, save });

  function talk(c) {
    const rt = c.rt;
    if (!rt || rt.fade < 0.9 || isCombat(rt.mode)) return false;
    const mem = remember(c);
    const w = status(c);
    const item = w.leg ? w.plan.items[w.leg.k] : w.item;
    const walking = rt.route && rt.tau < rt.route.duration;
    const line = studentLine(c, mem, item?.place === rt.dest ? item : null, walking);
    if (!mem.met) mem.met = 1;
    mem.greets = (mem.greets || 0) + 1;
    mem.mood = Math.min(1, mem.mood + 0.1);
    save();
    if (rt.mode === 'rail') { rt.mode = 'greet'; rt.modeT = 0; }
    say(c, line, 5500);
    const home = c.commuter ? 'Commutes by bus' : 'Lives in ' + c.res.name;
    hud?.showCard(
      '<b>' + escape(c.name) + '</b>' +
      '<span>' + escape(c.voice.label) + '</span>' +
      '<span>' + YEARS[c.year - 1] + '-year ' + escape(c.major.name) + ' · ' + escape(home) + '</span>' +
      '<em>' + escape((walking ? rt.go : w.item?.text) || 'Hanging around') + '</em>',
      6500,
    );
    return true;
  }

  const coarse = (c, full) => {
    if (c.rt) return;
    const w = status(c);
    if (!w.leg && w.place.kind === 's' && !w.place.vanish) {
      const d = Math.hypot(w.place.x - focusPos.x, w.place.z - focusPos.z);
      if (d < RADIUS && (full || d > RADIUS - EDGE || !inView(w.place.x, w.place.z)) && active.length < limit() && !fight.away(c)) activate(c, w.place, null, 0, null);
      return;
    }
    const [leg, ago] = lastLeg(c);
    if (!leg || ago > WALK) return;
    const tau = ago / rate;
    if (!leg.route) {
      const est = Math.hypot(leg.to.x - leg.from.x, leg.to.z - leg.from.z) * 1.45 / c.speed + 10;
      if (tau >= est) return;
      const f = tau / est;
      const x = leg.from.x + (leg.to.x - leg.from.x) * f, z = leg.from.z + (leg.to.z - leg.from.z) * f;
      if (Math.hypot(x - focusPos.x, z - focusPos.z) < ROUTE_RADIUS && !leg.queued) {
        leg.queued = true;
        queue.push([c, leg]);
      }
      return;
    }
    if (tau >= leg.route.duration) return;
    railAt(leg.route, tau, rail);
    const d = Math.hypot(rail.x - focusPos.x, rail.z - focusPos.z);
    const door = leg.route.fadeStart && rail.s < 1.6;
    if (d < RADIUS && (full || door || d > RADIUS - EDGE || !inView(rail.x, rail.z)) && active.length < limit() && !fight.away(c)) activate(c, leg.to, leg.route, tau, leg.go);
  };

  let retargets = 0;
  const retarget = (c, w) => {
    const rt = c.rt, dest = w.leg ? w.leg.to : w.place;
    const go = (w.leg || lastLeg(c)[0])?.go;
    const still = !rt.route || rt.tau >= rt.route.duration;
    if (w.leg && still && Math.hypot(rt.x - w.leg.from.x, rt.z - w.leg.from.z) < 3) {
      w.leg.route ??= buildRoute(nav, c, w.leg, signals, realNow());
      Object.assign(rt, { dest, route: w.leg.route, tau: 0, go });
      return;
    }
    const from = { kind: 's', x: rt.x, z: rt.z, node: nav.nearest(rt.x, rt.z, 80) };
    Object.assign(rt, { dest, route: buildRoute(nav, c, { from, to: dest, depart: now }, signals, realNow()), tau: 0, go });
  };

  const probeAt = { tx: 0, tz: 0, dirx: 0, dirz: 0, rx: 0, rz: 0, off: 0, push: 0, blocked: false };
  const probe = (ox, oz, rad) => {
    const S = probeAt, ax = ox - S.tx, az = oz - S.tz;
    const along = ax * S.dirx + az * S.dirz, lat = ax * S.rx + az * S.rz;
    if (along < -0.8 || along > 3 || Math.abs(lat) > rad + 0.4) return;
    const k = (rad + 0.4 - Math.abs(lat)) * (1 - Math.max(0, along) / 3.2);
    S.push -= (lat >= 0 ? 1 : -1) * k;
    if (along > 0.15 && along < 1.1 && Math.abs(lat - S.off) < rad) S.blocked = true;
  };
  const stepping = [];
  const combat = { faceX: null, faceZ: null, fade: 1 };

  const stepActive = (c, dt, rain) => {
    const rt = c.rt;
    if (rt.mode === 'rejoin' && !rt.rejoin) { rt.rejoin = true; rt.dest = null; }
    else if (rt.mode === 'rail') rt.rejoin = false;
    const w = status(c);
    if (rt.dest !== (w.leg ? w.leg.to : w.place) && retargets > 0 && (!isCombat(rt.mode) || rt.mode === 'rejoin')) {
      retargets--;
      retarget(c, w);
    }
    let tx, tz, moving = false, fade = 1, dirx = Math.sin(rt.heading), dirz = Math.cos(rt.heading), sitTarget = 0, place = null;
    const route = rt.route;
    if (route && rt.tau < route.duration) {
      railAt(route, rt.tau, rail);
      tx = rail.x; tz = rail.z; moving = rail.moving; dirx = rail.dx; dirz = rail.dz;
      if (route.fadeStart) fade = Math.min(fade, rail.s / 1.6);
      if (route.fadeEnd) fade = Math.min(fade, (route.length - rail.s) / 1.6);
    } else if (rt.dest && rt.dest.kind === 's' && !rt.dest.vanish) {
      place = rt.dest;
      tx = place.x; tz = place.z;
      sitTarget = place.sit ? 1 : 0;
    } else if (!rt.dest) {
      tx = rt.x; tz = rt.z;
    } else {
      if (rt.mode === 'rail' || rt.fade < 0.05) return deactivate(c);
      tx = rt.x; tz = rt.z; fade = 0;
    }
    let pace = 1;
    const d = Math.hypot(tx - focusPos.x, tz - focusPos.z);
    if (d > RADIUS + 15) return deactivate(c);
    if (isCombat(rt.mode)) fade = rt.mode === 'rejoin' ? Math.max(fade, clamp(Math.hypot(rt.fx - tx, rt.fz - tz) / 3 - 0.3, 0, 1)) : 1;
    fade = Math.min(fade, clamp((RADIUS - d) / 25, 0, 1));
    if (rt.fresh) {
      rt.x = tx; rt.z = tz;
      rt.fresh = false;
      if (moving) rt.heading = Math.atan2(dirx, dirz);
      else if (place?.face) rt.heading = Math.atan2(place.face.x - tx, place.face.z - tz);
      else if (place?.heading != null) rt.heading = place.heading;
    }
    const rx = -dirz, rz = dirx;
    const px = focusPos.x - rt.x, pz = focusPos.z - rt.z, pd = Math.hypot(px, pz);
    if (rt.mode === 'rail' && route && rt.tau < route.duration && pd > 40 && !inView(rt.x, rt.z) && lastLeg(c)[1] > WALK) return deactivate(c);
    rt.modeT += dt;
    let faceX = null, faceZ = null;
    if (rt.mode === 'rail') {
      if (rt.startle > 0.45) pace = 0;
      if (moving) {
        const S = probeAt;
        S.tx = tx; S.tz = tz; S.dirx = dirx; S.dirz = dirz; S.rx = rx; S.rz = rz; S.off = rt.off; S.push = 0; S.blocked = false;
        for (const o of active) if (o !== c && o.rt && !o.rt.fresh && Math.abs(o.rt.x - tx) < 3.5 && Math.abs(o.rt.z - tz) < 3.5) probe(o.rt.x, o.rt.z, 0.55);
        if (pd < 4) probe(focusPos.x, focusPos.z, 0.8);
        const { push, blocked } = probeAt;
        rt.off += (clamp(push, -1.6, 1.6) - rt.off) * (1 - Math.exp(-2.5 * dt));
        if (blocked) pace = Math.min(pace, 0.15);
        tx += rx * rt.off; tz += rz * rt.off;
      } else {
        rt.off *= Math.exp(-2 * dt);
        if (!place?.sit && pd < 0.75 && pd > 0.01) { tx -= (px / pd) * (0.8 - pd); tz -= (pz / pd) * (0.8 - pd); }
      }
      if (memory[c.id]?.met && pd < 5 && performance.now() - rt.waved > 60000 && rt.fade > 0.9) {
        rt.waved = performance.now();
        rt.mode = 'wave';
        rt.modeT = 0;
      }
    } else {
      if (rt.mode !== 'wave') pace = 0;
      if (rt.mode === 'greet') {
        faceX = focusPos.x; faceZ = focusPos.z;
        tx = rt.x; tz = rt.z;
        if (rt.modeT > 4) rt.mode = 'rail';
      } else if (rt.mode === 'wave') {
        if (rt.modeT > 1.4) rt.mode = 'rail';
      } else {
        fight.step(c, dt, tx, tz, combat);
        tx = rt.fx; tz = rt.fz;
        faceX = combat.faceX; faceZ = combat.faceZ;
        fade = Math.min(fade, combat.fade);
      }
    }
    if (route) rt.tau += dt * pace;
    const free = isCombat(rt.mode);
    const k = free ? 1 : 1 - Math.exp(-10 * dt);
    const ox = rt.x, oz = rt.z;
    rt.x += (tx - rt.x) * k;
    rt.z += (tz - rt.z) * k;
    if (!free) { rt.fx = rt.x; rt.fz = rt.z; }
    const vx = (rt.x - ox) / Math.max(dt, 1e-4), vz = (rt.z - oz) / Math.max(dt, 1e-4);
    const spd = Math.hypot(vx, vz);
    rt.speed += (spd - rt.speed) * (1 - Math.exp(-8 * dt));
    if (faceX == null && rt.mode === 'rail' && rt.speed < 0.25) {
      if (place?.face) { faceX = place.face.x; faceZ = place.face.z; }
      else if (place?.heading != null) rt.heading += angleDiff(rt.heading, place.heading) * (1 - Math.exp(-2 * dt));
    }
    if (rt.speed > 0.25 && spd > 0.1) rt.heading += angleDiff(rt.heading, Math.atan2(vx, vz)) * (1 - Math.exp(-8 * dt));
    else if (faceX != null) rt.heading += angleDiff(rt.heading, Math.atan2(faceX - rt.x, faceZ - rt.z)) * (1 - Math.exp(-5 * dt));
    rt.fade += (fade - rt.fade) * (1 - Math.exp(-6 * dt));
    rt.sit += (((rt.mode === 'rail' || rt.mode === 'greet') && rt.speed < 0.3 ? sitTarget : 0) - rt.sit) * (1 - Math.exp(-3 * dt));
    const talking = place?.chat && rt.speed < 0.3 && rt.mode === 'rail';
    rt.phase += talking ? dt * 2.2 : rt.speed * dt * 4.2;
    let legAmp = Math.min(1, rt.speed / 1.4) * (rt.speed > 2.5 ? 0.85 : 0.55);
    let armAmp = legAmp * 0.8;
    if (talking) { legAmp = 0; armAmp = 0.08 + 0.12 * Math.max(0, Math.sin(time * 0.6 + c.id)); }
    const waving = rt.mode === 'wave' || (rt.mode === 'greet' && rt.modeT < 1.8) || (rt.mode === 'confront' && rt.modeT > 1 && Math.sin(rt.modeT * 2) > 0);
    rt.wave += ((waving ? 1 : 0) - rt.wave) * (1 - Math.exp(-8 * dt));
    let yaw = 0;
    if (rt.startle > 0) yaw = clamp(angleDiff(rt.heading, rt.stLook), -1.1, 1.1);
    else if (pd < 7 && rt.mode !== 'flee' && rt.mode !== 'ko') {
      const a = angleDiff(rt.heading, Math.atan2(px, pz));
      if (Math.abs(a) < 1.9) yaw = clamp(a, -1.1, 1.1);
    }
    rt.headYaw += (yaw - rt.headYaw) * (1 - Math.exp(-5 * dt));
    fight.pose(c, dt);
    const drop = rt.kneel * 0.42 * c.scale;
    rt.y = heightAt(rt.x, rt.z) + ground;
    rt.target.position.set(rt.x, rt.y - drop, rt.z);
    rt.target.height = (1.75 - rt.sit * 0.7 - rt.cover * 0.3) * c.scale;
    rt.target.heading = rt.heading;
    if (rt.fade < 0.02) return;
    const bob = Math.abs(Math.sin(rt.phase)) * Math.min(0.05, rt.speed * 0.03);
    const tip = Math.hypot(rt.tipX, rt.tipZ);
    q.setFromAxisAngle(up, rt.heading);
    lift.set(0, bob - rt.sit * 0.74 * c.scale - drop, 0);
    if (tip > 1e-3) {
      qt.setFromAxisAngle(axis.set(rt.tipZ / tip, 0, -rt.tipX / tip), tip);
      q.premultiply(qt);
      lift.applyQuaternion(qt);
    }
    p.set(rt.x, rt.y, rt.z).add(lift);
    sc.setScalar(c.scale);
    m4.compose(p, q, sc);
    pose[0] = rt.phase; pose[1] = legAmp; pose[2] = rt.cover > 0.01 ? -rt.cover : armAmp; pose[3] = rt.kneel > 0.01 ? -rt.kneel : rt.sit;
    pose[4] = rt.thr > 0.01 ? -rt.thr : rt.wave; pose[5] = rt.headYaw; pose[6] = rt.fade;
    const umbrella = rain && rt.look.hasUmbrella && rt.sit < 0.3 && rt.fade > 0.5 && !isCombat(rt.mode);
    bodies.add(m4, rt.look, pose, umbrella, rt.target.paint);
    rt.target.matrix.copy(m4);
    rt.target.pose.set(pose);
    rt.target.st = rt.look.style | (umbrella ? 32 : 0);
  };

  const crowd = {
    update(dt, focus, weather, hour) {
      if (!focus) return;
      focusPos.copy(focus);
      const t0 = performance.now();
      if (t0 - clockAt > 1000 || !live) { live = liveClock(); clockAt = t0; }
      const before = now;
      const liveSec = live.sec + ((t0 - clockAt) / 1000) * RATE;
      nowDay = live.day;
      rate = RATE;
      if (hour == null) {
        anchor = null;
        now = liveSec;
      } else {
        if (!anchor || anchor.hour !== hour) anchor = { hour, at: t0 };
        now = hour * H + (t0 - anchor.at) / 1000;
        if (t0 - anchor.at > 250) rate = 1;
      }
      if (now >= DAY) { now -= DAY; nowDay = (nowDay + 1) % 7; }
      const isWet = weather === 'rain' || weather === 'snow';
      const jumped = Math.abs(focus.x - lastFocus.x) + Math.abs(focus.z - lastFocus.z) > 60;
      if (jumped) fight.calmAll();
      lastFocus.copy(focus);
      let full = moved || jumped;
      if (Math.abs(now - before) > 30 * 60 && Math.abs(now - before) < DAY - 30 * 60) {
        for (const c of [...active]) deactivate(c);
        full = true;
      }
      if (wet == null) full = true;
      moved = full && !takeTurn();
      if (moved) full = false;
      wet = isWet;
      day = nowDay;
      retargets = RETARGETS;
      if (full) placing = roster.length;
      const end = until(CROWD_MS);
      if (placing) {
        do {
          coarse(roster[slice], true);
          slice = (slice + 1) % roster.length;
        } while (--placing && performance.now() < end);
      } else {
        const per = Math.ceil(roster.length / SLICES);
        for (let i = 0; i < per; i++) coarse(roster[(slice + i) % roster.length], false);
        slice = (slice + per) % roster.length;
      }
      while ((routing || queue.length) && performance.now() < end) {
        if (!routing) {
          const [c, leg] = queue.shift();
          if (leg.route || !(c.plan?.legs.includes(leg) || c.prev?.legs.includes(leg))) {
            leg.queued = false;
            continue;
          }
          routing = { c, leg, it: routeSteps(nav, c, leg, signals, () => realNow() - (((now - leg.depart) % DAY) + DAY) % DAY / rate) };
        }
        const r = routing.it.next();
        if (!r.done) continue;
        const { c, leg } = routing;
        routing = null;
        leg.queued = false;
        leg.route = r.value;
        coarse(c, placing > 0);
      }
      const step = clamp(dt, 0.001, 0.1);
      time += step;
      fight.tick(step);
      bodies.begin(time);
      stepping.length = 0;
      for (const c of active) stepping.push(c);
      for (const c of stepping) if (c.rt) stepActive(c, step, isWet);
      visitors.update(step, focusPos, now / H, isWet, bodies, isWet);
      bodies.end();
    },
    get count() {
      return active.length;
    },
    visitors,
    /** fn(x, y, z, c, vx, vz, r) for every visible student and visitor: position, the person, knock-back velocity and body radius. */
    each(fn) {
      for (const c of active) {
        const rt = c.rt;
        if (rt && rt.fade > 0.5 && rt.mode !== 'ko' && rt.mode !== 'gone') fn(rt.x, rt.y, rt.z, c, rt.kx || 0, rt.kz || 0, rt.target.radius);
      }
      visitors.each(fn);
    },
    knock: (c, vx, vz) => (c.visitor ? undefined : fight.knock(c, vx, vz)),
    shove: (c, dx, dz) => (c.visitor ? visitors.shove(c, dx, dz) : fight.shove(c, dx, dz)),
    targets() {
      const out = [];
      for (const c of active) if (c.rt && c.rt.fade > 0.5 && fight.targetable(c)) out.push(c.rt.target);
      return out;
    },
    talkTargets(pos) {
      const out = visitors.targets(pos);
      for (const c of active) {
        const rt = c.rt;
        if (!rt || rt.fade < 0.9 || isCombat(rt.mode) || Math.abs(pos.y - rt.y) > 2 || Math.hypot(rt.x - pos.x, rt.z - pos.z) > REACH) continue;
        out.push({ key: 's:' + c.id, x: rt.x, z: rt.z, label: 'Talk to ' + (memory[c.id]?.met ? escape(c.first) : 'student'), act: () => talk(c), hl: { person: { x: rt.x, y: rt.y, z: rt.z, scale: c.scale, height: 1.75 - rt.sit * 0.7 } } });
      }
      return out;
    },
    attach: (o) => fight.attach(o),
    hud(camera, show) {
      hud ??= new NpcHud();
      camera.getWorldDirection(aimDir);
      const flat = Math.hypot(aimDir.x, aimDir.z) || 1;
      Object.assign(view, { on: true, x: camera.position.x, z: camera.position.z, fx: aimDir.x / flat, fz: aimDir.z / flat, cos: Math.cos(Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.25) });
      const items = [];
      const t = performance.now();
      const aim = fight.armed ? camera.getWorldDirection(aimDir) : null, eye = camera.position;
      for (const c of active) {
        const rt = c.rt;
        if (!rt || rt.fade < 0.5) continue;
        const d = Math.hypot(rt.x - focusPos.x, rt.z - focusPos.z);
        const y = rt.target.position.y + (2.05 - rt.sit * 0.7 - rt.cover * 0.3) * c.scale + (wet && rt.look.hasUmbrella && rt.sit < 0.3 && !isCombat(rt.mode) ? 0.35 : 0);
        let aimed = false;
        if (aim) {
          const vx = rt.x - eye.x, vy = rt.target.position.y + rt.target.height * 0.6 - eye.y, vz = rt.z - eye.z;
          const along = vx * aim.x + vy * aim.y + vz * aim.z;
          aimed = along > 0 && along < 30 && Math.hypot(vx - aim.x * along, vy - aim.y * along, vz - aim.z * along) < 0.7 * c.scale;
        }
        const bar = fight.bar(c, aimed);
        const named = memory[c.id]?.met && d < 14;
        if (rt.bubble && t < rt.bubbleUntil && d < 30) items.push({ x: rt.x, y: y + (bar ? 0.44 : 0.32), z: rt.z, html: escape(rt.bubble), kind: 'say' });
        if (bar) items.push({ x: rt.x, y, z: rt.z, html: (named ? '<span class="npc-name">' + escape(c.first) + '</span>' : '') + '<div class="ui-meter thin' + (bar.pct < 0.3 ? ' bad' : bar.pct > 0.6 ? ' good' : '') + '"><i style="width:' + Math.round(bar.pct * 100) + '%"></i></div>', kind: 'hp', opacity: bar.opacity });
        if (named && !bar) items.push({ x: rt.x, y, z: rt.z, html: escape(c.first), kind: 'name', opacity: Math.max(0.3, 1 - d / 14) });
      }
      visitors.hud(items);
      hud.render(items, camera, show);
    },
  };
  hitTargets.add(crowd);
  return crowd;
}
