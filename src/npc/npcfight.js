import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from '../world/terrain.js';
import { GRAVITY } from '../combat/ballistics.js';
import { SPLAT_COLORS } from '../render/decals.js';
import { treeShape } from '../world/trees.js';

export const NPC_HP = 300;
const RESPAWN_MIN = 10, RESPAWN_SPREAD = 10;
const BAR_FOR = 4;
const THROW = 21;
const COVER_R = 30;
const TC = 16;
const COMBAT = new Set(['flinch', 'dodge', 'flee', 'hide', 'duck', 'dig', 'fight', 'confront', 'rejoin', 'ko', 'gone']);
const OUCH = ['Ow!', 'Hey!', 'Aah!', 'Ouch!'];
const SCARED = ['Eek!', 'Not again!', 'Stop it!', 'Leave me alone!'];
const ANGRY = ['Oh, it\'s on.', 'You asked for it!', 'Two can play that game!', 'Paint war!'];
const MAD = ['Hey! Not cool.', 'Seriously?!', 'Watch it!', 'Oh, come on!'];
const DUCK = ['Don\'t shoot!', 'Truce! Truce!', 'Okay, okay!', 'Please no!'];
const WHOA = ['Whoa!', 'Yikes!', 'Huh?!', 'Watch out!'];
const OUT = ['Ugh...', 'I\'m out...', 'Tell my TA...', 'Oof.'];
/** Students in a vehicle's way: they dodge DODGE.reach metres to the side, and a hit knocks them back at up to DODGE.knock m/s, slowing with DODGE.drag. */
const DODGE = { reach: 4, knock: 9, drag: 5 };
const CALM = ['Phew.', 'Is it over?', 'Okay... back to class.', 'That was wild.'];

const hash = (a, b) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
};
const line = (list) => list[Math.floor(Math.random() * list.length)];
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const isCombat = (mode) => COMBAT.has(mode);

export function makeFight({ nav, trees, ground, active, focus, say, remember, save }) {
  let pb = null, physics = null, sound = null, shots = 0, idleSince = 0, now = 0;
  const clock = () => now;
  const grid = new Map();
  for (const t of trees) {
    const k = Math.floor(t[0] / TC) + ',' + Math.floor(t[1] / TC);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push({ x: t[0], z: t[1], r: treeShape(t, 0).trunk });
  }
  const treesNear = (x, z, r, fn) => {
    for (let ix = Math.floor((x - r) / TC); ix <= Math.floor((x + r) / TC); ix++) {
      for (let iz = Math.floor((z - r) / TC); iz <= Math.floor((z + r) / TC); iz++) {
        const cell = grid.get(ix + ',' + iz);
        if (cell) for (const t of cell) if (Math.abs(t.x - x) < r && Math.abs(t.z - z) < r) fn(t);
      }
    }
  };
  const A = new THREE.Vector3(), B = new THREE.Vector3();

  const walkable = (x, z, pad = 0.35, water = true) => {
    if (water && heightAt(x, z) < WATER_LEVEL + 0.25) return false;
    if (nav.insideBuilding(x, z, pad)) return false;
    let free = true;
    treesNear(x, z, 2, (t) => { if (free && Math.hypot(t.x - x, t.z - z) < t.r + 0.3) free = false; });
    return free;
  };
  const dry = (x, z) => heightAt(x, z) >= WATER_LEVEL + 0.25;
  const clearLine = (ax, az, bx, bz) => {
    const water = dry(ax, az);
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.9);
    for (let i = 1; i <= n; i++) {
      const f = i / n;
      if (!walkable(ax + (bx - ax) * f, az + (bz - az) * f, 0.35, water)) return false;
    }
    return true;
  };
  const trunkBetween = (ax, az, bx, bz) => {
    let hit = false;
    const dx = ax - bx, dz = az - bz, L = Math.hypot(dx, dz) || 1;
    treesNear(bx, bz, 3, (t) => {
      if (hit) return;
      const s = clamp(((t.x - bx) * dx + (t.z - bz) * dz) / L, 0, Math.min(3, L));
      if (Math.hypot(bx + (dx / L) * s - t.x, bz + (dz / L) * s - t.z) < t.r + 0.12) hit = true;
    });
    return hit;
  };
  const blocked = (a, b) => (physics ? physics.segmentBlocked(a, b) < 0.97 : false) || trunkBetween(a.x, a.z, b.x, b.z);
  const groundY = (x, z) => heightAt(x, z) + ground;

  const state = (c) => (c.fight ??= { hp: NPC_HP, hurtAt: -1e9, barUntil: 0, respawnAt: 0 });
  const persona = (c) => (c.bold > 0.85 ? 'fight' : c.bold < 0.2 ? 'duck' : 'flee');
  const shooterLive = (rt) => rt.shooter.local && pb?.active;

  function voice(c, kind) {
    const rt = c.rt;
    if (!rt || !sound?.live?.() || !sound.listener) return;
    const L = sound.listener.position;
    const d = Math.hypot(rt.x - L.x, rt.y + 1.5 - L.y, rt.z - L.z);
    if (d > 45) return;
    const vol = (1 - d / 45) ** 1.5;
    const ctx = sound.ctx, t = ctx.currentTime, out = sound.out(sound.panTo(rt.x, rt.z));
    if (kind === 'throw') {
      sound.grain(t, { f: 1500, sweep: 420, decay: 0.16, gain: 0.16 * vol, q: 0.9 }, out);
      return;
    }
    if (kind === 'gasp') sound.grain(t, { f: 1900, sweep: 1200, decay: 0.16, gain: 0.12 * vol, q: 1.6, attack: 0.03 }, out);
    const f0 = (130 + hash(c.id, 11) * 150) * (kind === 'gasp' ? 1.3 : 1);
    const dur = kind === 'ko' ? 0.75 : kind === 'gasp' ? 0.12 : kind === 'hey' ? 0.24 : 0.32;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0 * (kind === 'ko' ? 1.15 : 1), t);
    if (kind === 'ouch') {
      o.frequency.exponentialRampToValueAtTime(f0 * 1.4, t + 0.06);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + dur);
    } else if (kind === 'hey') {
      o.frequency.exponentialRampToValueAtTime(f0 * 1.25, t + 0.08);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.9, t + dur);
    } else o.frequency.exponentialRampToValueAtTime(f0 * (kind === 'ko' ? 0.55 : 1.1), t + dur);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime((kind === 'gasp' ? 0.25 : 0.55) * vol, t + 0.025);
    env.gain.setTargetAtTime(0, t + dur * 0.55, dur * 0.2);
    for (const [a, b, q, g] of kind === 'hey' ? [[520, 480, 7, 1], [1850, 1700, 9, 0.6]] : kind === 'ko' ? [[620, 380, 6, 1], [1050, 800, 8, 0.45]] : [[820, 430, 6, 1], [1250, 800, 8, 0.5]]) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = q;
      f.frequency.setValueAtTime(a, t);
      f.frequency.exponentialRampToValueAtTime(b, t + dur);
      const fg = ctx.createGain();
      fg.gain.value = g * 2.2;
      o.connect(f).connect(fg).connect(env);
    }
    env.connect(out);
    o.start(t);
    o.stop(t + dur + 0.4);
  }

  function planPath(x0, z0, x1, z1) {
    if (clearLine(x0, z0, x1, z1)) return [{ x: x1, z: z1 }];
    const a = nav.nearest(x0, z0, 40), b = nav.nearest(x1, z1, 40);
    if (a < 0 || b < 0) return null;
    const nodes = nav.route(a, b);
    if (!nodes || nodes.length > 80) return null;
    const pts = nodes.map((n) => ({ x: nav.x[n], z: nav.z[n] }));
    pts.push({ x: x1, z: z1 });
    if (!clearLine(x0, z0, pts[0].x, pts[0].z) || !clearLine(pts[pts.length - 2].x, pts[pts.length - 2].z, x1, z1)) return null;
    let len = Math.hypot(pts[0].x - x0, pts[0].z - z0);
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    return len > Math.hypot(x1 - x0, z1 - z0) * 3 + 25 ? null : pts;
  }

  function follow(rt, dt, speed) {
    const path = rt.path;
    if (!path || rt.pi >= path.length) return true;
    rt.pull -= dt;
    if (rt.pull <= 0) {
      rt.pull = 0.4;
      if (rt.pi < path.length - 1 && clearLine(rt.fx, rt.fz, path[rt.pi + 1].x, path[rt.pi + 1].z)) rt.pi++;
    }
    const w = path[rt.pi];
    let dx = w.x - rt.fx, dz = w.z - rt.fz;
    const d = Math.hypot(dx, dz);
    if (d < 0.35) {
      rt.pi++;
      return rt.pi >= path.length;
    }
    const s = Math.min(d, speed * dt);
    dx /= d; dz /= d;
    let nx = rt.fx + dx * s, nz = rt.fz + dz * s;
    const water = dry(rt.fx, rt.fz);
    if (!walkable(nx, nz, 0.3, water)) {
      const ax = rt.fx + dz * s, az = rt.fz - dx * s, bx = rt.fx - dz * s, bz = rt.fz + dx * s;
      if (walkable(ax, az, 0.3, water)) { nx = ax; nz = az; }
      else if (walkable(bx, bz, 0.3, water)) { nx = bx; nz = bz; }
      else { nx = rt.fx; nz = rt.fz; }
      rt.stuck += dt;
      if (rt.stuck > 1.5) {
        rt.stuck = 0;
        rt.pi++;
        if (rt.pi >= path.length) return true;
      }
    } else rt.stuck = Math.max(0, rt.stuck - dt);
    rt.fx = nx;
    rt.fz = nz;
    return false;
  }

  function go(rt, path) {
    rt.path = path;
    rt.pi = 0;
    rt.pull = 0;
    rt.stuck = 0;
  }

  function findCover(c) {
    const rt = c.rt, S = rt.shooter, x0 = rt.fx, z0 = rt.fz;
    const sd0 = Math.hypot(x0 - S.x, z0 - S.z);
    const cands = [];
    const add = (x, z, bonus) => {
      const d = Math.hypot(x - x0, z - z0);
      if (d > COVER_R || Math.hypot(x - S.x, z - S.z) < 6) return;
      for (const o of active) if (o !== c && o.rt?.coverX != null && Math.abs(o.rt.coverX - x) + Math.abs(o.rt.coverZ - z) < 1.3) return;
      cands.push({ x, z, score: d + bonus + Math.max(0, sd0 - Math.hypot(x - S.x, z - S.z)) * 1.5 });
    };
    for (const e of nav.buildings) {
      if (e.minx > x0 + COVER_R || e.maxx < x0 - COVER_R || e.minz > z0 + COVER_R || e.maxz < z0 - COVER_R || (e.b.H ?? 10) < 1.6) continue;
      const ring = e.b.p, n = ring.length / 2, cx = (e.minx + e.maxx) / 2, cz = (e.minz + e.maxz) / 2;
      const stride = Math.max(1, Math.floor(n / 24));
      for (let i = 0; i < n; i += stride) {
        const vx = ring[i * 2], vz = ring[i * 2 + 1];
        const ox = vx - cx, oz = vz - cz, ol = Math.hypot(ox, oz) || 1;
        add(vx + (ox / ol) * 0.9, vz + (oz / ol) * 0.9, 0);
        const j = (i + 1) % n, wx = ring[j * 2], wz = ring[j * 2 + 1], el = Math.hypot(wx - vx, wz - vz);
        if (el > 6) {
          const mx = (vx + wx) / 2, mz = (vz + wz) / 2, nx = -(wz - vz) / el, nz = (wx - vx) / el;
          add(mx + nx * 0.8, mz + nz * 0.8, 1);
          add(mx - nx * 0.8, mz - nz * 0.8, 1);
        }
      }
    }
    treesNear(x0, z0, 22, (t) => {
      const dx = t.x - S.x, dz = t.z - S.z, l = Math.hypot(dx, dz) || 1;
      add(t.x + (dx / l) * (t.r + 0.5), t.z + (dz / l) * (t.r + 0.5), 4);
    });
    cands.sort((a, b) => a.score - b.score);
    let tests = 0;
    for (const k of cands) {
      if (tests >= 14) break;
      if (!walkable(k.x, k.z)) continue;
      tests++;
      A.set(S.x, S.y, S.z);
      B.set(k.x, groundY(k.x, k.z) + 1.0, k.z);
      if (!blocked(A, B)) continue;
      const path = planPath(x0, z0, k.x, k.z);
      if (path) return { x: k.x, z: k.z, path };
    }
    return null;
  }

  function runAway(c, base = Math.atan2(c.rt.fx - c.rt.shooter.x, c.rt.fz - c.rt.shooter.z), reach = 12) {
    const rt = c.rt;
    for (const a of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
      const x = rt.fx + Math.sin(base + a) * reach, z = rt.fz + Math.cos(base + a) * reach;
      if (walkable(x, z) && clearLine(rt.fx, rt.fz, x, z)) return { x, z, path: [{ x, z }] };
    }
    return null;
  }

  function enter(c, mode) {
    const rt = c.rt;
    rt.mode = mode;
    rt.modeT = 0;
    rt.calm = 0;
    rt.seenT = 0;
    rt.losAt = 0;
    if (mode === 'flee' || mode === 'dig') {
      const spot = findCover(c) || (mode === 'flee' ? runAway(c) : null);
      rt.coverX = spot ? spot.x : null;
      rt.coverZ = spot ? spot.z : null;
      if (spot) go(rt, spot.path);
      else if (mode === 'dig') return enter(c, 'fight');
      else return enter(c, 'duck');
    }
    if (mode === 'fight') {
      rt.cx = rt.fx;
      rt.cz = rt.fz;
      rt.fs = 'wait';
      rt.nextShot = Math.max(rt.nextShot || 0, clock() + 0.6 + Math.random() * 0.8);
      rt.lost = 0;
    }
    if (mode === 'duck') rt.duckFor = 4 + Math.random() * 3;
    if (mode === 'rejoin') { rt.path = null; rt.coverX = rt.coverZ = null; }
  }

  function startle(c, point) {
    let gasped = false;
    for (const o of active) {
      const ort = o.rt;
      if (o === c || !ort || ort.fade < 0.5 || (ort.mode !== 'rail' && ort.mode !== 'greet' && ort.mode !== 'wave')) continue;
      const dx = point.x - ort.x, dz = point.z - ort.z, d = Math.hypot(dx, dz);
      if (d > 14) continue;
      if (d > 5 && Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - ort.heading), Math.cos(Math.atan2(dx, dz) - ort.heading))) > 1.6) continue;
      ort.startle = 1;
      ort.stX = d > 0.01 ? -dx / d : 0;
      ort.stZ = d > 0.01 ? -dz / d : 0;
      ort.stLook = Math.atan2(dx, dz);
      if (d < 8 && Math.random() < 0.35) say(o, line(WHOA), 1600);
      if (!gasped && d < 10) { gasped = true; voice(o, 'gasp'); }
    }
  }

  const calm = (mode) => mode === 'rail' || mode === 'greet' || mode === 'wave' || mode === 'rejoin';

  /** A vehicle at (x, z) heading along (dx, dz) is about to reach c: step out of its path, away from its centreline. */
  function dodge(c, x, z, dx, dz) {
    const rt = c.rt;
    if (!rt || !calm(rt.mode)) return;
    rt.fx = rt.x;
    rt.fz = rt.z;
    const side = (rt.x - x) * dz - (rt.z - z) * dx >= 0 ? 1 : -1;
    const spot = runAway(c, Math.atan2(dz * side, -dx * side), DODGE.reach);
    if (!spot) return;
    rt.mode = 'dodge';
    rt.modeT = 0;
    go(rt, spot.path);
    if (Math.random() < 0.5) say(c, line(WHOA), 1400);
    voice(c, 'gasp');
  }

  /** A vehicle or a running player struck c with velocity (vx, vz): stagger and slide back, then carry on. */
  function knock(c, vx, vz) {
    const rt = c.rt;
    if (!rt || rt.mode === 'ko' || rt.mode === 'gone') return;
    const s = Math.hypot(vx, vz), k = Math.min(1, DODGE.knock / Math.max(s, 1e-6));
    if (s < 0.5) return;
    if (rt.mode !== 'flinch') {
      if (calm(rt.mode)) { rt.fx = rt.x; rt.fz = rt.z; }
      rt.next = calm(rt.mode) || rt.mode === 'dodge' ? 'rejoin' : rt.mode;
      say(c, line(OUCH), 1600);
      voice(c, 'ouch');
    }
    rt.kx = vx * k;
    rt.kz = vz * k;
    rt.hitX = vx / s;
    rt.hitZ = vz / s;
    rt.stagger = clamp(s / 4, 1, 2.2);
    rt.mode = 'flinch';
    rt.modeT = 0;
  }

  /** Push c by (dx, dz) when it isn't walking its rail (a railed student steps around the player on its own). */
  function shove(c, dx, dz) {
    const rt = c.rt;
    if (!rt || calm(rt.mode) || rt.mode === 'ko' || rt.mode === 'gone') return;
    if (walkable(rt.fx + dx, rt.fz + dz, 0.3)) { rt.fx += dx; rt.fz += dz; }
  }

  function hit(c, info) {
    const rt = c.rt;
    if (!rt || rt.mode === 'ko' || rt.mode === 'gone') return;
    rt.stagger = 1;
    const f = state(c), t = clock();
    const mem = remember(c);
    if (!info.npc) {
      mem.hits++;
      mem.mood = Math.max(-1, mem.mood - 0.35);
      save();
    }
    const peer = !info.local && !info.npc ? pb?.peerTargets?.get(info.shooter)?.position : null;
    if (info.local) rt.shooter = { x: focus.x, y: focus.y + 1.5, z: focus.z, local: true };
    else if (peer) rt.shooter = { x: peer.x, y: peer.y + 1.5, z: peer.z, local: false };
    else {
      const x = info.point.x - info.dir.x * 10, z = info.point.z - info.dir.z * 10;
      rt.shooter = { x, y: groundY(x, z) + 1.5, z, local: false };
    }
    const hx = info.dir?.x ?? 0, hz = info.dir?.z ?? 0, hl = Math.hypot(hx, hz) || 1;
    rt.hitX = hx / hl;
    rt.hitZ = hz / hl;
    if (!info.npc) {
      f.hp -= Math.max(1, info.damage ?? 34);
      f.hurtAt = t;
      f.barUntil = t + BAR_FOR;
    }
    startle(c, info.point || rt.target.position);
    if (f.hp <= 0) {
      f.hp = 0;
      f.respawnAt = t + RESPAWN_MIN + Math.random() * RESPAWN_SPREAD;
      const side = Math.sign(rt.hitX * Math.cos(rt.heading) - rt.hitZ * Math.sin(rt.heading)) || 1;
      rt.koX = Math.cos(rt.heading) * side * 0.94 + rt.hitX * 0.34;
      rt.koZ = -Math.sin(rt.heading) * side * 0.94 + rt.hitZ * 0.34;
      const kl = Math.hypot(rt.koX, rt.koZ) || 1;
      rt.koX /= kl;
      rt.koZ /= kl;
      rt.coverX = rt.coverZ = null;
      rt.fx = rt.x;
      rt.fz = rt.z;
      rt.mode = 'ko';
      rt.modeT = 0;
      rt.cleaned = false;
      rt.look.shirt.lerp(new THREE.Color(info.color ?? SPLAT_COLORS[0]), 0.35);
      rt.look.pants.lerp(new THREE.Color(info.color ?? SPLAT_COLORS[0]), 0.25);
      say(c, line(OUT), 2600);
      voice(c, 'ko');
      return 'ko';
    }
    let next = persona(c);
    if (info.npc) next = next === 'duck' ? 'duck' : 'flee';
    else if (next === 'fight' && !shooterLive(rt)) next = 'confront';
    if (next === 'fight') next = rt.mode === 'fight' || rt.mode === 'dig' ? 'fight' : 'dig';
    const fresh = rt.mode === 'rail' || rt.mode === 'greet' || rt.mode === 'wave' || rt.mode === 'rejoin';
    if (fresh) {
      rt.fx = rt.x;
      rt.fz = rt.z;
    }
    rt.next = next;
    rt.mode = 'flinch';
    rt.modeT = 0;
    const lines = next === 'duck' ? DUCK : next === 'dig' || next === 'fight' ? ANGRY : next === 'confront' ? MAD : fresh ? OUCH : SCARED;
    if (fresh || Math.random() < 0.4) say(c, line(lines));
    voice(c, next === 'dig' || next === 'fight' || next === 'confront' ? 'hey' : 'ouch');
    return 'hit';
  }

  function respawnSpot(c, tx, tz) {
    const cam = pb?.camera;
    const eye = cam ? cam.position : A.set(focus.x, focus.y + 1.6, focus.z);
    const fwd = cam ? cam.getWorldDirection(new THREE.Vector3()) : null;
    const spots = [];
    for (let bi = 0; bi < nav.buildings.length; bi++) {
      const e = nav.buildings[bi];
      if (e.minx > tx + 60 || e.maxx < tx - 60 || e.minz > tz + 60 || e.maxz < tz - 60) continue;
      for (const d of nav.doors(bi)) spots.push({ x: d.x, z: d.z, door: true });
    }
    nav.around(tx, tz, 40, (i) => { if (nav.comp[i] === nav.main) spots.push({ x: nav.x[i], z: nav.z[i] }); });
    let best = null, bestScore = Infinity;
    for (const s of spots) {
      const d = Math.hypot(s.x - tx, s.z - tz);
      if (d < 8 || d > 60 || !walkable(s.x, s.z, 0.25)) continue;
      let score = d - (s.door ? 6 : 0);
      const ex = s.x - eye.x, ez = s.z - eye.z, ed = Math.hypot(ex, ez);
      if (ed < 12) score += 200;
      else if (fwd && (ex * fwd.x + ez * fwd.z) / ed > 0.35) {
        B.set(s.x, groundY(s.x, s.z) + 1.6, s.z);
        if (!physics || physics.segmentBlocked(eye, B) >= 0.97) score += 100;
      }
      if (score < bestScore) { bestScore = score; best = s; }
    }
    return best || { x: tx, z: tz };
  }

  function seen(c) {
    const rt = c.rt;
    if (rt.losAt > 0) return rt.wasSeen;
    rt.losAt = 0.3;
    A.set(focus.x, focus.y + 1.5, focus.z);
    B.set(rt.fx, groundY(rt.fx, rt.fz) + (1.75 - (rt.kneel || 0) * 0.6) * c.scale, rt.fz);
    rt.wasSeen = Math.hypot(rt.fx - focus.x, rt.fz - focus.z) < 60 && !blocked(A, B);
    if (rt.wasSeen && rt.shooter.local) { rt.shooter.x = focus.x; rt.shooter.y = focus.y + 1.5; rt.shooter.z = focus.z; }
    return rt.wasSeen;
  }

  function peekSpot(c) {
    const rt = c.rt;
    B.set(focus.x, focus.y + 1.2, focus.z);
    const sx = focus.x - rt.cx, sz = focus.z - rt.cz, sd = Math.hypot(sx, sz) || 1, nx = -sz / sd, nz = sx / sd;
    for (const o of [0, 1.3, -1.3, 2.3, -2.3]) {
      const x = rt.cx + nx * o, z = rt.cz + nz * o;
      if (o && (!walkable(x, z, 0.3) || !clearLine(rt.cx, rt.cz, x, z))) continue;
      A.set(x, groundY(x, z) + 1.6 * c.scale, z);
      if (!blocked(B, A) && physics?.segmentBlocked(A, B) >= 1) return { x, z };
    }
    return null;
  }

  function fire(c) {
    const rt = c.rt, s = c.scale;
    const ch = Math.cos(rt.heading), sh = Math.sin(rt.heading);
    const from = new THREE.Vector3(rt.x - ch * 0.22 * s + sh * 0.25, rt.y + 1.85 * s, rt.z + sh * 0.22 * s + ch * 0.25);
    const to = new THREE.Vector3(focus.x, focus.y + 1.2, focus.z);
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), rise = to.y - from.y;
    if (d > 48 || d < 2) return;
    const v = THROW * (0.96 + Math.random() * 0.08);
    const disc = v ** 4 - GRAVITY * (GRAVITY * d * d + 2 * rise * v * v);
    if (disc < 0) return;
    const ang = Math.atan((v * v - Math.sqrt(disc)) / (GRAVITY * d)) + gauss() * 0.03;
    const yaw = Math.atan2(dx, dz) + gauss() * 0.075;
    const vel = new THREE.Vector3(Math.sin(yaw) * Math.cos(ang) * v, Math.sin(ang) * v, Math.cos(yaw) * Math.cos(ang) * v);
    pb.balls.spawn({ id: rt.target.id + ':' + ++shots, shooter: rt.target.id, npc: true, pos: from, vel, color: SPLAT_COLORS[Math.floor(hash(c.id, 5) * SPLAT_COLORS.length)] });
    voice(c, 'throw');
  }


  function step(c, dt, tx, tz, out) {
    const rt = c.rt, f = state(c), t = clock();
    out.faceX = null;
    out.faceZ = null;
    out.fade = 1;
    rt.wk = 0;
    rt.wc = 0;
    rt.losAt -= dt;
    const S = rt.shooter;
    const faceShooter = () => { out.faceX = S.x; out.faceZ = S.z; };
    const calmDown = () => {
      if (rt.mode !== 'duck' && Math.random() < 0.5) say(c, line(CALM), 2400);
      enter(c, 'rejoin');
    };
    if (rt.kx || rt.kz) {
      const nx = rt.fx + rt.kx * dt, nz = rt.fz + rt.kz * dt;
      if (walkable(nx, nz, 0.3)) { rt.fx = nx; rt.fz = nz; }
      else rt.kx = rt.kz = 0;
      const k = Math.exp(-DODGE.drag * dt);
      rt.kx *= k;
      rt.kz *= k;
      if (Math.abs(rt.kx) + Math.abs(rt.kz) < 0.05) rt.kx = rt.kz = 0;
    }
    if (S?.local && pb && pb.invuln > 2 && (rt.mode === 'fight' || rt.mode === 'dig' || rt.mode === 'hide' || rt.mode === 'flee')) return calmDown();
    switch (rt.mode) {
      case 'flinch':
        if (rt.modeT > 0.45) enter(c, rt.next);
        break;
      case 'dodge':
        if (follow(rt, dt, 4.2) || rt.modeT > 2.5) enter(c, 'rejoin');
        break;
      case 'flee':
        if (follow(rt, dt, 4.2) || rt.modeT > 12) enter(c, 'hide');
        break;
      case 'hide':
        rt.wk = 0.6;
        faceShooter();
        if (seen(c)) { rt.calm = 0; rt.seenT += dt; }
        else { rt.calm += dt; rt.seenT = 0; }
        if (rt.seenT > 1.2 && rt.modeT > 2.5) enter(c, 'flee');
        else if (rt.calm > 5 || rt.modeT > 35) calmDown();
        break;
      case 'duck':
        rt.wk = 1;
        rt.wc = 1;
        faceShooter();
        if (rt.modeT > rt.duckFor) calmDown();
        break;
      case 'dig':
        if (follow(rt, dt, 3.8) || rt.modeT > 10) enter(c, 'fight');
        break;
      case 'fight': {
        faceShooter();
        if (!pb?.active) idleSince ||= t;
        else idleSince = 0;
        if (!S.local || (idleSince && t - idleSince > 3) || Math.hypot(rt.cx - focus.x, rt.cz - focus.z) > 55 || rt.modeT > 45 || rt.lost > 8) { calmDown(); break; }
        if (rt.fs === 'wait') {
          rt.wk = 0.85;
          rt.lost += dt;
          if (t >= rt.nextShot) {
            const spot = peekSpot(c);
            if (spot) { rt.peek = spot; rt.fs = 'peek'; rt.lost = 0; }
            else rt.nextShot = t + 1.2;
          }
        } else if (rt.fs === 'peek') {
          go(rt, [rt.peek]);
          if (follow(rt, dt, 2.6) || Math.hypot(rt.fx - rt.peek.x, rt.fz - rt.peek.z) < 0.4) { rt.fs = 'aim'; rt.aimT = 0; }
        } else if (rt.fs === 'aim') {
          rt.aimT += dt;
          out.faceX = focus.x;
          out.faceZ = focus.z;
          if (rt.aimT < 0.55) rt.thr = Math.min(1, rt.aimT / 0.45);
          else {
            if (rt.thr <= 1) fire(c);
            rt.thr = Math.min(2, 1 + (rt.aimT - 0.55) / 0.2);
            if (rt.aimT > 0.9) { rt.fs = 'back'; rt.nextShot = t + 2.6 + Math.random() * 1.6; }
          }
        } else {
          rt.thr = 0;
          go(rt, [{ x: rt.cx, z: rt.cz }]);
          if (follow(rt, dt, 2.6) || Math.hypot(rt.fx - rt.cx, rt.fz - rt.cz) < 0.4) rt.fs = 'wait';
        }
        break;
      }
      case 'confront': {
        out.faceX = S.x;
        out.faceZ = S.z;
        const sx = S.x - rt.fx, sz = S.z - rt.fz, sd = Math.hypot(sx, sz) || 1;
        if (sd > 1.9 && rt.modeT < 4) { go(rt, [{ x: rt.fx + (sx / sd) * 0.5, z: rt.fz + (sz / sd) * 0.5 }]); follow(rt, dt, 1.7); }
        if (rt.modeT > 6) enter(c, 'rejoin');
        break;
      }
      case 'ko': {
        const k = rt.modeT;
        rt.wk = 1;
        if (k > 4.5) out.fade = Math.max(0, 1 - (k - 4.5));
        if (k > 5.5) { rt.mode = 'gone'; rt.modeT = 0; }
        break;
      }
      case 'gone':
        out.fade = 0;
        if (t >= f.respawnAt) {
          const s = respawnSpot(c, tx, tz);
          rt.x = rt.fx = s.x;
          rt.z = rt.fz = s.z;
          rt.fade = 0;
          rt.look.shirt.copy(c.look.shirt);
          rt.look.pants.copy(c.look.pants);
          rt.tipX = rt.tipZ = rt.kneel = rt.cover = rt.thr = 0;
          f.hp = NPC_HP;
          f.barUntil = 0;
          enter(c, 'rejoin');
        }
        break;
      case 'rejoin': {
        if (!rt.path) go(rt, planPath(rt.fx, rt.fz, tx, tz) || [{ x: tx, z: tz }]);
        const end = rt.path[rt.path.length - 1];
        if (Math.hypot(end.x - tx, end.z - tz) > 2.5) go(rt, planPath(rt.fx, rt.fz, tx, tz) || [{ x: tx, z: tz }]);
        const far = rt.modeT > 20 || Math.hypot(rt.fx - tx, rt.fz - tz) > 60;
        if (far) out.fade = 0;
        if (follow(rt, dt, Math.max(1.7, c.speed * 1.25)) || Math.hypot(rt.fx - tx, rt.fz - tz) < 0.4 || (far && rt.fade < 0.05)) {
          if (far) { rt.fx = tx; rt.fz = tz; rt.x = tx; rt.z = tz; }
          rt.mode = 'rail';
          rt.path = null;
        }
        break;
      }
    }
    return out;
  }

  function pose(c, dt) {
    const rt = c.rt, f = c.fight;
    const combat = COMBAT.has(rt.mode);
    const k = 1 - Math.exp(-7 * dt);
    rt.kneel = (rt.kneel || 0) + ((combat ? rt.wk || 0 : 0) - (rt.kneel || 0)) * (rt.mode === 'ko' ? 1 - Math.exp(-5 * dt) : k);
    rt.cover = (rt.cover || 0) + ((combat ? rt.wc || 0 : 0) - (rt.cover || 0)) * k;
    if (rt.mode !== 'fight' || rt.fs !== 'aim') rt.thr = Math.max(0, (rt.thr || 0) - dt * 4);
    let tx = 0, tz = 0;
    if (rt.mode === 'flinch') {
      const a = Math.sin(Math.min(1, rt.modeT / 0.45) * Math.PI) * 0.3 * (rt.stagger || 1);
      tx = rt.hitX * a;
      tz = rt.hitZ * a;
    } else if (rt.mode === 'ko') {
      const e = clamp((rt.modeT - 0.45) / 0.6, 0, 1);
      const fall = e * e * 1.42 - Math.sin(clamp((rt.modeT - 1.05) / 0.3, 0, 1) * Math.PI) * 0.06;
      const pulse = Math.sin(Math.min(1, rt.modeT / 0.45) * Math.PI) * 0.25;
      tx = rt.koX * fall + rt.hitX * pulse;
      tz = rt.koZ * fall + rt.hitZ * pulse;
    } else if (rt.startle > 0) {
      const a = Math.sin(rt.startle * Math.PI) * 0.12;
      tx = rt.stX * a;
      tz = rt.stZ * a;
    }
    if (rt.startle > 0) rt.startle = Math.max(0, rt.startle - dt * 1.6);
    if (rt.mode === 'flinch' || rt.mode === 'ko' || rt.startle > 0) { rt.tipX = tx; rt.tipZ = tz; }
    else { rt.tipX = (rt.tipX || 0) * Math.exp(-8 * dt); rt.tipZ = (rt.tipZ || 0) * Math.exp(-8 * dt); }
    if (f && f.hp < NPC_HP && rt.mode !== 'ko' && rt.mode !== 'gone' && clock() - f.hurtAt > 12) f.hp = Math.min(NPC_HP, f.hp + 30 * dt);
  }

  return {
    attach(o) {
      pb = o.paintball || null;
      physics = o.physics || null;
      sound = o.sound || null;
    },
    get armed() { return !!pb?.active; },
    tick(dt) { now += dt; },
    hit,
    dodge,
    knock,
    shove,
    step,
    pose,
    away: (c) => c.fight && c.fight.respawnAt > clock() && !c.rt,
    targetable: (c) => c.rt.mode !== 'ko' && c.rt.mode !== 'gone',
    calmAll() {
      for (const c of active) {
        const rt = c.rt;
        if (rt && (rt.mode === 'flee' || rt.mode === 'hide' || rt.mode === 'dig' || rt.mode === 'fight' || rt.mode === 'duck' || rt.mode === 'confront')) enter(c, 'rejoin');
      }
    },
    bar(c, aimed) {
      const f = c.fight ?? { hp: NPC_HP, barUntil: 0 }, rt = c.rt;
      if (rt.mode === 'ko' || rt.mode === 'gone') return null;
      const vis = aimed && pb?.active ? 1 : clamp((f.barUntil - clock()) / 0.8, 0, 1);
      return vis > 0 ? { pct: f.hp / NPC_HP, opacity: vis } : null;
    },
  };
}
