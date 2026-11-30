import * as THREE from 'three';
import { NavGraph } from './navgraph.js';
import { Campus, makeRoster, planDay, whereAt, loadMemory, saveMemory } from './students.js';
import { makeBodies } from './npcbody.js';
import { NpcHud } from './npcui.js';
import { heightAt } from './terrain.js';
import { QUALITY } from './quality.js';

const POPULATION = 340;
const RADIUS = 170;
const ROUTE_RADIUS = 330;
const MAX_ACTIVE = QUALITY.crowd;
const H = 3600;
const DAY = 24 * H;
const SLICES = 20;
const GREET_RANGE = 3.6;
const DAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
const clock = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Vancouver', weekday: 'short', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
const YEARS = ['1st', '2nd', '3rd', '4th', '5th'];
const OUCH = ['Ow!', 'Hey!', 'Aah!', 'What was that?!'];
const ANGRY = ['Hey! Not cool.', 'Seriously?!', 'Watch it!', 'Oh, come on!'];
const HELLO = ['Hey, good to see you!', 'Oh hey!', 'Hi again!', 'Hey there!'];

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
  const parts = Object.fromEntries(clock.formatToParts(new Date()).map((p) => [p.type, p.value]));
  return { day: DAYS[parts.weekday] ?? 1, sec: (Number(parts.hour) % 24) * H + Number(parts.minute) * 60 + Number(parts.second) };
}

function buildRoute(nav, c, leg) {
  const end = (place) => {
    if (place.kind === 'b') {
      const d = place.doors[Math.floor(hash(c.id, place.bi) * place.doors.length)];
      return { node: d.node, x: d.x, z: d.z, fade: true };
    }
    return { node: place.node, x: place.x, z: place.z, fade: !!place.vanish };
  };
  const a = end(leg.from), b = end(leg.to);
  const nodes = a.node >= 0 && b.node >= 0 ? nav.route(a.node, b.node) || [] : [];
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
    const ph = hash(node, 7);
    let wait;
    if (nav.crossing[node] === 2) {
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
  const campus = new Campus(data, nav);
  const roster = makeRoster(campus, POPULATION);
  const memory = loadMemory();
  const bodies = makeBodies(paint, MAX_ACTIVE);
  group.add(bodies.people, bodies.umbrellas);
  let hud = null;
  const queue = [];
  const active = [];
  let slice = 0, wet = null, day = -1, anchor = null, now = 0, nowDay = 1, clockAt = -1e9, live = null, time = 0;
  let candidate = null;
  const focusPos = new THREE.Vector3();
  const lastFocus = new THREE.Vector3(1e9, 0, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qx = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(1, 0, 0);
  const rail = { x: 0, z: 0, dx: 0, dz: 1, s: 0, moving: false };
  const pose = [0, 0, 0, 0, 0, 0, 1];
  const save = () => saveMemory(memory);

  const remember = (c) => (memory[c.id] ??= { met: 0, mood: 0, hits: 0 });

  const planFor = (c) => {
    if (!c.plan || c.plan.day !== day || c.plan.wet !== wet) {
      c.plan = planDay(campus, c, day, wet);
      c.prev = planDay(campus, c, (day + 6) % 7, wet);
    }
  };

  const status = (c) => {
    planFor(c);
    const w = whereAt(c.plan, c.prev, now);
    const rt = c.rt;
    if (rt && rt.leg && !w.leg && w.plan === c.plan) {
      const tau = now - rt.leg.depart - rt.lag;
      if (rt.leg.route && tau >= 0 && tau < rt.leg.route.duration) return { ...w, leg: rt.leg, t: now, item: null };
    }
    return w;
  };

  const activate = (c) => {
    if (c.rt) return;
    const look = { ...c.look, shirt: c.look.shirt.clone() };
    const rt = {
      x: 0, y: 0, z: 0, heading: hash(c.id, 3) * 6.28, lag: 0, off: 0, phase: hash(c.id, 4) * 6.28, speed: 0, sit: 0, wave: 0, headYaw: 0,
      mode: 'rail', modeT: 0, fade: 0, leg: null, lean: 0, bubble: null, bubbleUntil: 0, waved: 0, look, fresh: true,
      fx: 0, fz: 0, shooter: null, flee: true,
    };
    rt.target = {
      id: 'npc-' + c.id,
      position: new THREE.Vector3(),
      radius: 0.32 * c.scale,
      height: 1.75 * c.scale,
      name: c.name,
      hit: (info) => hit(c, info),
    };
    c.rt = rt;
    active.push(c);
  };

  const deactivate = (c) => {
    const i = active.indexOf(c);
    if (i >= 0) active.splice(i, 1);
    if (candidate === c) candidate = null;
    c.rt = null;
  };

  const say = (c, line, ms = 3200) => {
    c.rt.bubble = line;
    c.rt.bubbleUntil = performance.now() + ms;
  };

  const shooterPos = (info) => {
    const s = info.shooter;
    const v = s?.isVector3 ? s : s?.position?.isVector3 ? s.position : s?.pos?.isVector3 ? s.pos : null;
    if (v) return { x: v.x, z: v.z };
    if (info.point && info.dir) return { x: info.point.x - info.dir.x * 10, z: info.point.z - info.dir.z * 10 };
    return { x: focusPos.x, z: focusPos.z };
  };

  function hit(c, info = {}) {
    const rt = c.rt;
    if (!rt) return;
    const mem = remember(c);
    mem.hits++;
    mem.mood = Math.max(-1, mem.mood - 0.35);
    save();
    if (info.color != null) {
      try { rt.look.shirt.lerp(new THREE.Color(info.color), 0.45); } catch {}
    }
    rt.shooter = shooterPos(info);
    rt.flee = c.bold + mem.mood * 0.4 < 0.6;
    rt.mode = 'flinch';
    rt.modeT = 0;
    rt.fx = rt.x;
    rt.fz = rt.z;
    say(c, (rt.flee ? OUCH : ANGRY)[Math.floor(Math.random() * 4)]);
    return rt.flee ? 'flee' : 'fight';
  }

  const greetLine = (c, mem) => {
    if (!mem.met) return 'Hi! I\'m ' + c.first + '.';
    if (mem.mood < -0.3) return 'Oh. It\'s you again.';
    return HELLO[(mem.greets || 0) % HELLO.length];
  };

  function greet() {
    const c = candidate;
    if (!c || !c.rt) return false;
    const mem = remember(c);
    const line = greetLine(c, mem);
    if (!mem.met) mem.met = 1;
    mem.greets = (mem.greets || 0) + 1;
    mem.mood = Math.min(1, mem.mood + 0.1);
    save();
    const rt = c.rt;
    if (rt.mode === 'rail') { rt.mode = 'greet'; rt.modeT = 0; }
    say(c, line, 3600);
    const w = status(c);
    const home = c.commuter ? 'Commutes by bus' : 'Lives in ' + c.res.name;
    hud?.showCard(
      '<b>' + escape(c.name) + '</b>' +
      '<span>' + YEARS[c.year - 1] + '-year ' + escape(c.major.name) + ' · ' + escape(home) + '</span>' +
      '<em>' + escape(w.leg ? w.leg.go : w.item?.text || 'Hanging around') + '</em>',
      6500,
    );
    return true;
  }

  const coarse = (c) => {
    const w = status(c);
    let x, z, ready = true;
    if (w.leg) {
      if (w.leg.route) {
        railAt(w.leg.route, w.t - w.leg.depart, rail);
        x = rail.x; z = rail.z;
      } else {
        const f = clamp((w.t - w.leg.depart) / w.leg.est, 0, 1);
        x = w.leg.from.x + (w.leg.to.x - w.leg.from.x) * f;
        z = w.leg.from.z + (w.leg.to.z - w.leg.from.z) * f;
        ready = false;
        if (Math.hypot(x - focusPos.x, z - focusPos.z) < ROUTE_RADIUS && !w.leg.queued) {
          w.leg.queued = true;
          queue.push([c, w.leg]);
        }
      }
    } else if (w.place.kind === 's' && !w.place.vanish) {
      x = w.place.x; z = w.place.z;
    } else return;
    if (ready && !c.rt && active.length < MAX_ACTIVE && Math.hypot(x - focusPos.x, z - focusPos.z) < RADIUS) activate(c);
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

  const stepActive = (c, dt, rain) => {
    const rt = c.rt;
    const w = status(c);
    let tx, tz, moving = false, fade = 1, dirx = Math.sin(rt.heading), dirz = Math.cos(rt.heading), sitTarget = 0, place = null;
    if (w.leg) {
      if (!w.leg.route) w.leg.route = buildRoute(nav, c, w.leg);
      if (rt.leg !== w.leg) {
        if (rt.leg && !rt.fresh) rt.lag = 0;
        rt.leg = w.leg;
      }
      const route = w.leg.route;
      const tau = Math.max(0, w.t - w.leg.depart - rt.lag);
      railAt(route, tau, rail);
      tx = rail.x; tz = rail.z; moving = rail.moving; dirx = rail.dx; dirz = rail.dz;
      if (route.fadeStart) fade = Math.min(fade, rail.s / 1.6);
      if (route.fadeEnd) fade = Math.min(fade, (route.length - rail.s) / 1.6);
      if (rt.fresh && fade < 0.05 && tau >= route.duration - 0.1) return deactivate(c);
    } else {
      rt.leg = null;
      rt.lag = 0;
      place = w.place;
      if (place.kind !== 's' || place.vanish) {
        if (rt.mode === 'rail' || rt.fade < 0.05) return deactivate(c);
        tx = rt.x; tz = rt.z; fade = 0;
      } else {
        tx = place.x; tz = place.z;
        sitTarget = place.sit ? 1 : 0;
      }
    }
    const d = Math.hypot(tx - focusPos.x, tz - focusPos.z);
    if (d > RADIUS + 15) return deactivate(c);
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
    rt.modeT += dt;
    let freeSpeed = 0, faceX = null, faceZ = null;
    if (rt.mode === 'rail') {
      if (moving) {
        const S = probeAt;
        S.tx = tx; S.tz = tz; S.dirx = dirx; S.dirz = dirz; S.rx = rx; S.rz = rz; S.off = rt.off; S.push = 0; S.blocked = false;
        for (const o of active) if (o !== c && o.rt && !o.rt.fresh && Math.abs(o.rt.x - tx) < 3.5 && Math.abs(o.rt.z - tz) < 3.5) probe(o.rt.x, o.rt.z, 0.55);
        if (pd < 4) probe(focusPos.x, focusPos.z, 0.8);
        const { push, blocked } = probeAt;
        rt.off += (clamp(push, -1.6, 1.6) - rt.off) * (1 - Math.exp(-2.5 * dt));
        rt.lag = blocked ? rt.lag + dt * 0.85 : Math.max(0, rt.lag - dt * (rt.lag > 20 ? 0.4 : 0.18));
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
      rt.lag += dt;
      if (rt.mode === 'greet') {
        faceX = focusPos.x; faceZ = focusPos.z;
        tx = rt.x; tz = rt.z;
        if (rt.modeT > 4) rt.mode = 'rail';
      } else if (rt.mode === 'wave') {
        if (rt.modeT > 1.4) rt.mode = 'rail';
        rt.lag -= dt;
      } else if (rt.mode === 'flinch') {
        tx = rt.fx; tz = rt.fz;
        if (rt.modeT > 0.45) { rt.mode = rt.flee ? 'flee' : 'confront'; rt.modeT = 0; }
      } else if (rt.mode === 'flee' || rt.mode === 'confront') {
        const sx = rt.shooter.x - rt.fx, sz = rt.shooter.z - rt.fz, sd = Math.hypot(sx, sz) || 1;
        let vx = 0, vz = 0;
        if (rt.mode === 'flee') {
          freeSpeed = 3.8;
          vx = -sx / sd; vz = -sz / sd;
          if (rt.modeT > 3.2) { rt.mode = 'rejoin'; rt.modeT = 0; }
        } else {
          faceX = rt.shooter.x; faceZ = rt.shooter.z;
          if (sd > 1.9 && rt.modeT < 4) { freeSpeed = 1.7; vx = sx / sd; vz = sz / sd; }
          if (rt.modeT > 6) { rt.mode = 'rejoin'; rt.modeT = 0; }
        }
        if (freeSpeed) {
          let nx = rt.fx + vx * freeSpeed * dt, nz = rt.fz + vz * freeSpeed * dt;
          if (nav.insideBuilding(nx, nz, 0.4)) {
            const ax = rt.fx + vz * freeSpeed * dt, az = rt.fz - vx * freeSpeed * dt;
            if (!nav.insideBuilding(ax, az, 0.4)) { nx = ax; nz = az; } else { nx = rt.fx; nz = rt.fz; }
          }
          rt.fx = nx; rt.fz = nz;
        }
        tx = rt.fx; tz = rt.fz;
      } else if (rt.mode === 'rejoin') {
        const gx = tx - rt.fx, gz = tz - rt.fz, gd = Math.hypot(gx, gz);
        if (gd < 0.35 || rt.modeT > 12) rt.mode = 'rail';
        else {
          const v = Math.min(gd, 1.9 * dt);
          rt.fx += (gx / gd) * v; rt.fz += (gz / gd) * v;
          tx = rt.fx; tz = rt.fz;
        }
        rt.lag -= dt;
      }
    }
    const free = rt.mode === 'flee' || rt.mode === 'confront' || rt.mode === 'rejoin' || rt.mode === 'flinch';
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
    if (pd < 7 && rt.mode !== 'flee') {
      const a = angleDiff(rt.heading, Math.atan2(px, pz));
      if (Math.abs(a) < 1.9) yaw = clamp(a, -1.1, 1.1);
    }
    rt.headYaw += (yaw - rt.headYaw) * (1 - Math.exp(-5 * dt));
    rt.lean = rt.mode === 'flinch' ? Math.sin(Math.min(1, rt.modeT / 0.45) * Math.PI) * 0.35 : rt.lean * Math.exp(-6 * dt);
    rt.y = heightAt(rt.x, rt.z) + ground;
    rt.target.position.set(rt.x, rt.y, rt.z);
    rt.target.height = (1.75 - rt.sit * 0.7) * c.scale;
    if (rt.fade < 0.02) return;
    const bob = Math.abs(Math.sin(rt.phase)) * Math.min(0.05, rt.speed * 0.03);
    q.setFromAxisAngle(up, rt.heading);
    if (rt.lean > 0.001) q.multiply(qx.setFromAxisAngle(side, -rt.lean));
    p.set(rt.x, rt.y + bob - rt.sit * 0.74 * c.scale, rt.z);
    sc.setScalar(c.scale);
    m4.compose(p, q, sc);
    pose[0] = rt.phase; pose[1] = legAmp; pose[2] = armAmp; pose[3] = rt.sit;
    pose[4] = rt.wave; pose[5] = rt.headYaw; pose[6] = rt.fade;
    bodies.add(m4, rt.look, pose, rain && rt.look.hasUmbrella && rt.sit < 0.3 && rt.fade > 0.5 && rt.mode !== 'flee');
  };

  return {
    update(dt, focus, weather, hour) {
      if (!focus) return;
      focusPos.copy(focus);
      const t0 = performance.now();
      if (t0 - clockAt > 1000 || !live) { live = liveClock(); clockAt = t0; }
      const before = now;
      const liveSec = live.sec + (t0 - clockAt) / 1000;
      nowDay = live.day;
      if (hour == null) {
        anchor = null;
        now = liveSec;
      } else {
        if (!anchor || anchor.hour !== hour) anchor = { hour, at: t0 };
        now = hour * H + (t0 - anchor.at) / 1000;
      }
      if (now >= DAY) { now -= DAY; nowDay = (nowDay + 1) % 7; }
      const isWet = weather === 'rain' || weather === 'snow';
      let full = Math.abs(focus.x - lastFocus.x) + Math.abs(focus.z - lastFocus.z) > 60;
      lastFocus.copy(focus);
      if (isWet !== wet || nowDay !== day || Math.abs(now - before) > 60) {
        if (isWet !== wet || nowDay !== day) {
          queue.length = 0;
          for (const c of roster) c.plan = null;
        }
        wet = isWet;
        day = nowDay;
        for (const c of [...active]) deactivate(c);
        full = true;
      }
      const per = full ? roster.length : Math.ceil(roster.length / SLICES);
      for (let i = 0; i < per; i++) coarse(roster[(slice + i) % roster.length]);
      slice = (slice + per) % roster.length;
      const t1 = performance.now();
      while (queue.length && (full || performance.now() - t1 < 2)) {
        const [c, leg] = queue.shift();
        leg.queued = false;
        if (leg.route || !(c.plan?.legs.includes(leg) || c.prev?.legs.includes(leg))) continue;
        leg.route = buildRoute(nav, c, leg);
        coarse(c);
      }
      const step = clamp(now - before, 0.001, 0.25);
      time += step;
      bodies.begin(time);
      stepping.length = 0;
      for (const c of active) stepping.push(c);
      for (const c of stepping) if (c.rt) stepActive(c, step, isWet);
      bodies.end();
      let best = GREET_RANGE;
      candidate = null;
      for (const c of active) {
        const rt = c.rt;
        if (!rt || rt.fade < 0.9 || rt.mode === 'flee' || rt.mode === 'flinch') continue;
        const d = Math.hypot(rt.x - focusPos.x, rt.z - focusPos.z);
        if (d < best && Math.abs(focusPos.y - rt.y) < 2.5) { best = d; candidate = c; }
      }
    },
    targets() {
      const out = [];
      for (const c of active) if (c.rt && c.rt.fade > 0.5) out.push(c.rt.target);
      return out;
    },
    greet,
    hud(camera, show) {
      hud ??= new NpcHud();
      const items = [];
      const t = performance.now();
      for (const c of active) {
        const rt = c.rt;
        if (!rt || rt.fade < 0.5) continue;
        const d = Math.hypot(rt.x - focusPos.x, rt.z - focusPos.z);
        const y = rt.y + (2.05 - rt.sit * 0.7) * c.scale + (wet && rt.look.hasUmbrella && rt.sit < 0.3 ? 0.35 : 0);
        if (rt.bubble && t < rt.bubbleUntil && d < 30) items.push({ x: rt.x, y: y + 0.32, z: rt.z, html: escape(rt.bubble), kind: 'say' });
        if (c === candidate) items.push({ x: rt.x, y, z: rt.z, html: '<kbd>G</kbd>' + (memory[c.id]?.met ? escape(c.first) : 'Say hi'), kind: 'prompt' });
        else if (memory[c.id]?.met && d < 14) items.push({ x: rt.x, y, z: rt.z, html: escape(c.first), kind: 'name', opacity: Math.max(0.3, 1 - d / 14) });
      }
      hud.render(items, camera, show);
    },
  };
}
