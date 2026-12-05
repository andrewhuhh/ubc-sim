import * as THREE from 'three';
import { Avatar } from '../player/avatar.js';
import { DEFAULT_LOOK } from '../player/look.js';
import { HeldMarker } from './viewmodel.js';
import { weaponById } from './weapons.js';
import { bindings as K } from '../core/bindings.js';
import { card, meter, setMeter } from '../ui/ui.js';
import { TOUCH } from '../core/quality.js';
import { pushEsc, popEsc } from '../core/escape.js';
import { heightAt, GROUND, WATER_LEVEL } from '../world/terrain.js';
import { PAINTBALL } from './weapondata.js';

const HZ = 25, KEEP = 6, N = HZ * KEEP + 8, RANGE = 120, SHOTS = 48, PELLETS = 12;
/** A click within this many ms of the knockout is the trigger finger still firing, not a respawn. */
const CLICK_GUARD = 400;
const LEN = 5, SLOW = 0.6, RATE = 0.6, LINGER = 1, PRE = LEN - LINGER - SLOW / RATE;
const MODES = ['idle', 'walk', 'air', 'climb', 'ride', 'swim', 'sit', 'drive'];
const ME = 21, ACTOR = 8;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (t) => t * t * (3 - 2 * t);
const hex = (c, d) => (c?.getHexString ? '#' + c.getHexString() : d);
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const ring = (w) => ({ w, buf: new Float64Array(N * w), head: 0, n: 0 });

function push(r) {
  const o = r.head * r.w;
  r.head = (r.head + 1) % N;
  r.n = Math.min(N, r.n + 1);
  return o;
}

function sample(r, t, out) {
  if (!r.n) return false;
  const { buf, w } = r;
  let a = -1, b = -1;
  for (let i = 1; i <= r.n; i++) {
    const o = ((r.head - i + N) % N) * w;
    if (buf[o] <= t) { a = o; break; }
    b = o;
  }
  if (a < 0) a = b;
  if (b < 0) b = a;
  const k = b === a ? 0 : (t - buf[a]) / (buf[b] - buf[a]);
  for (let j = 1; j < w; j++) out[j] = buf[a + j] + (buf[b + j] - buf[a + j]) * k;
  out[4] = buf[a + 4] + wrap(buf[b + 4] - buf[a + 4]) * k;
  out[5] = buf[k < 0.5 ? a + 5 : b + 5];
  if (w === ME) for (const j of [16, 17]) out[j] = buf[a + j] + wrap(buf[b + j] - buf[a + j]) * k;
  return true;
}

export class Killcam {
  constructor(ctx) {
    this.ctx = ctx;
    this.me = ring(ME);
    this.actors = new Map();
    this.shots = Array.from({ length: SHOTS }, () => ({ t: -1e9, from: '', id: '', o: new THREE.Vector3(), v: new Float32Array((PELLETS + 1) * 3), n: 0, color: '', w: '' }));
    this.shotHead = 0;
    this.clock = 0;
    this.acc = 0;
    this.active = false;
    this.downAt = 0;
    this.esc = () => this.skip();
    this.w = 0;
    this.pool = [];
    this.cast = [];
    this.queue = [];
    this.s = new Float64Array(ME);
    this.s2 = new Float64Array(ME);
    this.dir = new THREE.Vector3();
    this.eye = new THREE.Vector3();
    this.at = new THREE.Vector3();
    this.pivot = new THREE.Vector3();
    this.e2 = new THREE.Vector3();
    this.p2 = new THREE.Vector3();
    this.fov = ctx.baseFov;
    this.buildHud();
    this.bindInput();
  }

  buildHud() {
    const root = document.createElement('div');
    root.id = 'kc';
    root.hidden = true;
    const info = card('<div class="kc-title"></div><small></small>', 'kc-card');
    const bar = meter('thin');
    info.append(bar);
    const skip = document.createElement('div');
    skip.className = 'ui-prompt kc-skip';
    root.append(info, skip);
    document.getElementById('hud').append(root);
    this.el = { root, title: info.firstElementChild, sub: info.querySelector('small'), bar, skip };
  }

  bindInput() {
    addEventListener('keydown', (e) => {
      if (!this.active || isTyping(e)) return;
      e.stopImmediatePropagation();
      if (!e.repeat && K.is(e, 'interact')) this.skip();
    }, true);
    addEventListener('pointerdown', () => { if (this.active && performance.now() - this.downAt > CLICK_GUARD) this.skip(); }, true);
  }

  /** Respawns now, from the knock screen or any moment of the replay. */
  skip() {
    if (this.active) this.finish();
  }

  actor(id, name, look, npc) {
    let a = this.actors.get(id);
    if (!a) this.actors.set(id, (a = { id, name, look, npc, ring: ring(ACTOR), seen: 0 }));
    a.name = name;
    return a;
  }

  put(a, t, x, y, z, heading, mode, speed, pose) {
    const b = a.ring.buf, o = push(a.ring);
    b[o] = t; b[o + 1] = x; b[o + 2] = y; b[o + 3] = z; b[o + 4] = heading; b[o + 5] = mode; b[o + 6] = speed; b[o + 7] = pose;
    a.seen = t;
  }

  record() {
    const { player: P, cam, paintball: pb, net, trav } = this.ctx;
    const t = this.clock, hs = Math.hypot(P.vel.x, P.vel.z);
    const mode = P.riding ? 4 : P.climbing || trav.mantle ? 3 : P.swimming ? 5 : !P.grounded && P.air > 0.12 ? 2 : hs > 0.3 ? 1 : 0;
    const b = this.me.buf, o = push(this.me);
    b[o] = t; b[o + 1] = P.pos.x; b[o + 2] = P.pos.y + (P.vis || 0); b[o + 3] = P.pos.z; b[o + 4] = P.heading; b[o + 5] = mode; b[o + 6] = trav.slide ? 0 : hs;
    b[o + 7] = P.crouch || 0; b[o + 8] = P.slide || 0; b[o + 9] = trav.bodyFlip || 0; b[o + 10] = trav.tuck || 0;
    b[o + 11] = P.vel.x; b[o + 12] = P.vel.y; b[o + 13] = P.vel.z; b[o + 14] = pb.held.hold; b[o + 15] = cam.pitch;
    const T = trav.tumble;
    b[o + 16] = T.pitch; b[o + 17] = T.roll; b[o + 18] = T.tuck; b[o + 19] = T.dive; b[o + 20] = T.spread;
    const px = P.pos.x, pz = P.pos.z;
    for (const [id, peer] of net.peers) {
      const s = peer.state;
      if (!s || Math.abs(s.x - px) > RANGE || Math.abs(s.z - pz) > RANGE) continue;
      this.put(this.actor(id, peer.name, peer.look, false), t, s.x, s.y, s.z, s.heading, Math.max(0, MODES.indexOf(s.mode)), s.speed, s.pose || 0);
    }
    for (const h of pb.hostiles) {
      const n = h.t, a = this.actor(n.id, n.name, n.npc?.look, true), r = a.ring, p = n.position;
      const prev = r.n ? ((r.head - 1 + N) % N) * ACTOR : -1;
      const speed = prev < 0 ? 0 : Math.hypot(p.x - r.buf[prev + 1], p.z - r.buf[prev + 3]) / Math.max(1e-3, t - r.buf[prev]);
      this.put(a, t, p.x, p.y, p.z, n.heading || 0, speed > 0.3 ? 1 : 0, speed, 0);
    }
    for (const [id, a] of this.actors) if (t - a.seen > KEEP) this.actors.delete(id);
  }

  shot(from, id, o, v, p, color, w) {
    if (this.active || !this.ctx.paintball.active) return;
    const P = this.ctx.player.pos, ox = o.x ?? o[0], oy = o.y ?? o[1], oz = o.z ?? o[2];
    if (Math.abs(ox - P.x) > RANGE || Math.abs(oz - P.z) > RANGE) return;
    const s = this.shots[this.shotHead];
    this.shotHead = (this.shotHead + 1) % SHOTS;
    s.t = this.clock;
    s.from = from;
    s.id = id;
    s.o.set(ox, oy, oz);
    s.color = color;
    s.w = w;
    s.n = 0;
    if (v) this.vel(s, v);
    if (Array.isArray(p)) for (let i = 0; i < p.length && s.n <= PELLETS; i++) this.vel(s, p[i]);
  }

  vel(s, v) {
    const x = v.x ?? v[0], y = v.y ?? v[1], z = v.z ?? v[2];
    if (!Number.isFinite(x + y + z)) return;
    s.v[s.n * 3] = x;
    s.v[s.n * 3 + 1] = y;
    s.v[s.n * 3 + 2] = z;
    s.n++;
  }

  update(dt) {
    if (this.knocking) return this.knockStep(dt);
    if (this.active) return this.play(dt);
    this.clock += dt;
    if (!this.ctx.paintball.active) return;
    this.acc += dt;
    if (this.acc < 1 / HZ) return;
    this.acc = Math.min(1 / HZ, this.acc - 1 / HZ);
    this.record();
  }

  /**
   * Knocked out: the knock screen over your own body falling where it was hit, for PAINTBALL.knock s, then the replay when
   * the killcam setting is on (else the respawn). Respawning is open from the first frame. False when this can't run now.
   */
  knock(by, shot) {
    const { ctx } = this;
    if (this.active || !ctx.allowed()) return false;
    this.active = true;
    this.knocking = true;
    this.downAt = performance.now();
    this.k = 0;
    this.by = by;
    this.shotId = shot;
    this.yaw = ctx.cam.yaw;
    const name = ctx.net.peers.get(by)?.name || this.actors.get(by)?.name || (by ? (by.startsWith('npc-') ? 'a student' : 'a player') : '');
    const el = this.el;
    el.root.classList.add('knock');
    el.title.innerHTML = name ? 'Knocked out by <b></b>' : 'Knocked out';
    if (name) el.title.firstElementChild.textContent = name;
    el.sub.textContent = '';
    el.skip.innerHTML = TOUCH ? 'Tap to respawn' : K.hint('interact') + ' Respawn';
    el.skip.hidden = false;
    setMeter(el.bar, 0);
    el.root.hidden = false;
    document.body.classList.add('killcam');
    const A = ctx.avatar;
    A.setVisible(true);
    A.hide(0);
    A.tag.visible = false;
    this.fov = ctx.baseFov;
    pushEsc(this.esc);
    this.knockStep(0);
    return true;
  }

  knockStep(dt) {
    const { ctx } = this, P = ctx.player.pos;
    this.k += dt;
    setMeter(this.el.bar, Math.min(1, this.k / PAINTBALL.knock));
    const ang = this.yaw + this.k * 0.25;
    this.at.set(P.x, P.y + 0.4, P.z);
    this.eye.set(P.x + Math.sin(ang) * 3, P.y + 2.6, P.z + Math.cos(ang) * 3);
    const t = ctx.physics.segmentBlocked(this.at, this.eye, 0);
    if (t < 1) this.eye.lerpVectors(this.at, this.eye, Math.max(0.15, t - 0.05));
    if (this.k < PAINTBALL.knock) return;
    this.knocking = false;
    this.el.root.classList.remove('knock');
    if (!this.start(this.by, this.shotId)) this.finish();
  }

  start(by, shot) {
    const { ctx, me, s, s2 } = this;
    if (!ctx.settings.killcam || !ctx.allowed() || me.n < 2) return false;
    const end = this.clock, match = (x) => !!shot && (x.id === shot || shot.startsWith(x.id + '/'));
    let fatal = null;
    this.queue.length = 0;
    for (let i = 1; i <= SHOTS; i++) {
      const x = this.shots[(this.shotHead - i + SHOTS) % SHOTS];
      if (end - x.t > KEEP) break;
      this.queue.push(x);
      if (x.from !== by || (fatal && match(fatal))) continue;
      if (!fatal || match(x)) fatal = x;
    }
    this.queue.reverse();
    const first = me.buf[((me.head - me.n + N) % N) * ME];
    this.r0 = Math.min(end - SLOW, Math.max(first, Math.min(end - SLOW - PRE, (fatal?.t ?? end) - 0.4)));
    this.next = 0;
    while (this.next < this.queue.length && this.queue[this.next].t < this.r0) this.next++;
    this.end = end;
    this.w = 0;
    this.r = this.r0;
    this.fatal = fatal;
    const killer = by ? this.actors.get(by) : null;
    this.killer = killer?.ring.n ? killer : null;
    ctx.paintball.balls.list = [];
    this.mine = this.standIn(0, ctx.avatar.look, ctx.paintball.selfId, ctx.paintball.weapon);
    this.kill = null;
    sample(me, end, s);
    const mx = s[1], my = s[2], mz = s[3];
    if (this.killer) {
      const L = this.killer.look;
      const look = this.killer.npc ? { ...DEFAULT_LOOK, topColor: hex(L?.shirt, DEFAULT_LOOK.topColor), pantsColor: hex(L?.pants, DEFAULT_LOOK.pantsColor), skin: hex(L?.skin, DEFAULT_LOOK.skin), hairColor: hex(L?.hair, DEFAULT_LOOK.hairColor) } : L;
      this.kill = this.standIn(1, look, by, fatal?.w ? weaponById(fatal.w) : null);
      sample(this.killer.ring, end, s2);
      if (fatal?.n) this.dir.set(fatal.v[0], fatal.v[1], fatal.v[2]).normalize();
      else this.dir.set(mx - s2[1], my - s2[2] - 0.4, mz - s2[3]).normalize();
      this.kill.pitch = -Math.asin(Math.max(-1, Math.min(1, this.dir.y)));
    }
    this.yaw = this.killer ? Math.atan2(s2[1] - mx, s2[3] - mz) + 0.6 : ctx.cam.yaw;
    ctx.avatar.root.visible = false;
    ctx.players.hidden = by || null;
    const name = this.killer?.name || ctx.net.peers.get(by)?.name || (by ? (by.startsWith('npc-') ? 'a student' : 'a player') : '');
    const dist = fatal ? Math.hypot(fatal.o.x - mx, fatal.o.y - my, fatal.o.z - mz) : this.killer ? Math.hypot(s2[1] - mx, s2[3] - mz) : 0;
    const el = this.el;
    el.title.innerHTML = name ? 'Splatted by <b></b>' : 'Splatted';
    if (name) el.title.firstElementChild.textContent = name;
    el.sub.textContent = [fatal ? (fatal.w ? weaponById(fatal.w).name : 'Thrown paintball') : '', dist ? Math.round(dist) + ' m' : ''].filter(Boolean).join(' · ');
    el.skip.innerHTML = TOUCH ? 'Tap to respawn' : K.hint('interact') + ' Respawn';
    el.skip.hidden = false;
    setMeter(el.bar, 0);
    this.fov = ctx.baseFov;
    this.play(0);
    return true;
  }

  standIn(i, look, id, weapon) {
    let c = this.pool[i];
    if (c) {
      c.avatar.setLook(look);
      c.avatar.unflop();
    }
    else {
      const avatar = new Avatar(look);
      c = this.pool[i] = { avatar, held: new HeldMarker(avatar), pos: new THREE.Vector3(), vel: new THREE.Vector3(), pitch: 0 };
    }
    c.id = id;
    c.down = false;
    c.armed = !!weapon;
    if (weapon) c.held.setWeapon(weapon);
    c.held.hold = 0;
    c.avatar.tag.visible = false;
    this.ctx.scene.add(c.avatar.root);
    this.cast.push(c);
    return c;
  }

  timeAt(w) {
    const hit = this.end - SLOW;
    if (w < PRE) return this.r0 + ((hit - this.r0) * w) / PRE;
    if (w < PRE + SLOW / RATE) return hit + (w - PRE) * RATE;
    return this.end + (w - PRE - SLOW / RATE) * RATE * 0.5;
  }

  play(dt) {
    const w = (this.w = Math.min(LEN, this.w + dt));
    const r = this.timeAt(w), dr = Math.max(0, r - this.r);
    this.r = r;
    while (this.next < this.queue.length && this.queue[this.next].t <= r) this.fire(this.queue[this.next++]);
    if (!this.mine.down && r >= this.end - 0.02) {
      this.mine.down = true;
      this.mine.avatar.flop(this.fatal?.n ? new THREE.Vector3(this.fatal.v[0], 0, this.fatal.v[2]) : null);
    }
    this.drive(this.mine, this.me, r, dr, true);
    if (this.kill) this.drive(this.kill, this.killer.ring, r, dr, false);
    this.ctx.paintball.balls.step(dr, (b, a, c) => this.trace(b, a, c), (b, h) => this.impact(b, h));
    this.ctx.paintball.balls.draw();
    this.frame(w, dt);
    setMeter(this.el.bar, w / LEN);
    if (w >= LEN) this.finish();
  }

  fire(s) {
    const spec = s.w ? weaponById(s.w) : null, pb = this.ctx.paintball;
    for (let i = 0; i < s.n; i++) {
      pb.balls.spawn({ id: i ? s.id + '/' + i : s.id, shooter: s.from, pos: s.o.clone(), vel: new THREE.Vector3(s.v[i * 3], s.v[i * 3 + 1], s.v[i * 3 + 2]), color: s.color, g: spec?.gravity, drag: spec?.drag, size: spec?.size });
    }
    if (spec) pb.sfx.shot(spec.id, { volume: s === this.fatal ? 0.9 : 0.5, local: false });
  }

  drive(c, rg, r, dr, mine) {
    const s = this.s, A = c.avatar;
    if (!sample(rg, r, s)) return;
    c.pos.set(s[1], s[2], s[3]);
    A.root.position.copy(c.pos);
    A.root.rotation.set(0, s[4], 0);
    const mode = MODES[s[5]] || 'idle';
    if (mine) {
      c.vel.set(s[11], s[12], s[13]);
      A.animate(dr, mode, s[6], { crouch: s[7], slide: s[8], flip: s[9], tuck: s[10], tumble: { pitch: s[16], roll: s[17], tuck: s[18], dive: s[19], spread: s[20] }, vy: s[12], vel: c.vel, hold: c.held.hold });
      c.held.update(dr, s[14] > 0.5 && !c.down, true, s[15]);
      return;
    }
    const s2 = this.s2;
    sample(rg, r - 0.1, s2);
    c.vel.set(s[1] - s2[1], s[2] - s2[2], s[3] - s2[3]).multiplyScalar(10);
    A.animate(dr, mode === 'drive' ? 'sit' : mode, s[7] > 1.5 ? 0 : s[6], { crouch: Math.min(1, s[7]), slide: Math.max(0, s[7] - 1), vy: c.vel.y, vel: c.vel, hold: c.held.hold });
    c.held.update(dr, c.armed, true, c.pitch);
  }

  trace(ball, a, b) {
    let best = this.ctx.paintball.world.trace(a, b);
    for (const c of this.cast) {
      if (c.id === ball.shooter) continue;
      const p = c.pos, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, fx = a.x - p.x, fy = a.y - p.y - 0.9, fz = a.z - p.z;
      const L = dx * dx + dy * dy + dz * dz, k = L > 1e-12 ? clamp01(-(fx * dx + fy * dy + fz * dz) / L) : 0;
      if ((fx + dx * k) ** 2 + (fy + dy * k) ** 2 + (fz + dz * k) ** 2 > 2.2) continue;
      const h = c.avatar.ray(a, b);
      if (!h || (best && h.t >= best.t)) continue;
      h.kind = 'target';
      h.cast = c;
      best = h;
    }
    return best;
  }

  impact(ball, hit) {
    this.ctx.paintball.impactSound(hit.point, 1);
    if (hit.kind === 'target' && hit.rest) hit.cast.avatar.paint(hit.rest, ball.color, ball.size ?? 1);
  }

  frame(w, dt) {
    const { eye, at, pivot, e2, p2 } = this;
    const m = this.mine.pos, ang = this.yaw + w * 0.3;
    e2.set(m.x + Math.sin(ang) * 3.6, m.y + 1.7, m.z + Math.cos(ang) * 3.6);
    p2.set(m.x, m.y + 1.1, m.z);
    const k = this.kill ? smooth(clamp01((w - PRE - SLOW / RATE / 2) / 0.9)) : 1;
    eye.copy(e2);
    at.copy(p2);
    pivot.copy(p2);
    if (k < 1) {
      const kp = this.kill.pos, D = this.dir, h = Math.hypot(D.x, D.z) || 1;
      pivot.set(kp.x, kp.y + 1.65, kp.z);
      eye.set(pivot.x - (D.x / h) * 2.2 - (D.z / h) * 0.6, pivot.y + 0.3, pivot.z - (D.z / h) * 2.2 + (D.x / h) * 0.6);
      at.copy(eye).addScaledVector(D, 12).lerp(p2, k);
      eye.lerp(e2, k);
      pivot.lerp(p2, k);
    }
    const t = this.ctx.physics.segmentBlocked(pivot, eye, 0);
    if (t < 1) eye.lerpVectors(pivot, eye, Math.max(0.1, t - 0.05));
    eye.y = Math.max(eye.y, Math.max(heightAt(eye.x, eye.z) + GROUND, WATER_LEVEL) + 0.3);
    const slow = w > PRE && w < PRE + SLOW / RATE + 0.3 ? 1 : 0;
    this.fov += (this.ctx.baseFov - 9 * slow - this.fov) * (1 - Math.exp(-5 * dt));
  }

  aim(camera) {
    camera.position.copy(this.eye);
    if (Math.abs(camera.fov - this.fov) > 0.001) {
      camera.fov = this.fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(this.at);
  }

  finish() {
    const { ctx } = this;
    this.active = false;
    this.knocking = false;
    this.el.root.classList.remove('knock');
    popEsc(this.esc);
    for (const c of this.cast) {
      c.avatar.unflop();
      c.avatar.root.removeFromParent();
    }
    this.cast.length = 0;
    this.queue.length = 0;
    ctx.paintball.balls.list = [];
    ctx.players.hidden = null;
    ctx.avatar.root.visible = true;
    this.el.root.hidden = true;
    document.body.classList.remove('killcam');
    this.me.n = 0;
    this.actors.clear();
    for (const s of this.shots) s.t = -1e9;
    ctx.done();
  }
}
