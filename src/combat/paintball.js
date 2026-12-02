import * as THREE from 'three';
import { paintMaterial } from '../render/paint.js';
import { Splats, SPLAT_COLORS } from '../render/decals.js';
import { Balls, WorldTrace, traceTarget, GRAVITY } from './ballistics.js';
import { Viewmodel, HeldMarker } from './viewmodel.js';
import { Loadout } from './loadout.js';
import { WEAPONS, DEFAULT_WEAPON, weaponById } from './weapons.js';
import { PAINTBALL } from './weapondata.js';
import { GunSfx } from './gunsfx.js';
import { bindings as K } from '../core/bindings.js';
import { npcRay } from '../npc/npcbody.js';
import { packRest, unpackRest } from '../render/bodypaint.js';
import { hitTargets } from '../core/targets.js';
import { stat } from '../core/stats.js';
import { earn, collect } from '../economy/wallet.js';
import { PAINTBALL_OPEN } from '../core/flags.js';

const THROW = 21, VM_FOV = 65, SWAP = 0.28, HELD_FOR = 12;
const zoomFor = (fov) => Math.tan((fov * Math.PI) / 360) / Math.tan((VM_FOV * Math.PI) / 360);
export let ADS_ZOOM = zoomFor(DEFAULT_WEAPON.adsFov);
const DAMAGE = { player: 34, npc: 20 };
const MAX_HEALTH = PAINTBALL.health, HEADSHOT = PAINTBALL.headshot, HEAD = 1;
const BOUNTY_EVERY = PAINTBALL.bountyEvery, CUE_FOR = 1.6;
const UP = new THREE.Vector3(0, 1, 0);
const pick = () => SPLAT_COLORS[Math.floor(Math.random() * SPLAT_COLORS.length)];
const vec = (p) => (Array.isArray(p) ? new THREE.Vector3(p[0], p[1], p[2]) : new THREE.Vector3(p.x, p.y, p.z));
const arr = (v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
const finite = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);

export class Paintball {
  constructor(ctx) {
    this.ctx = ctx;
    this.camera = ctx.camera;
    this.active = false;
    this.splats = new Splats(ctx.scene);
    this.balls = new Balls(ctx.scene, paintMaterial);
    this.world = new WorldTrace(ctx);
    this.viewmodel = new Viewmodel(ctx.scene);
    this.held = new HeldMarker(ctx.avatar);
    this.held.showReadout(this.viewmodel.readout);
    this.sfx = new GunSfx(ctx.sound);
    this.net = null;
    this.players = null;
    this.selfId = 'local';
    this.self = { id: 'self', position: ctx.player.pos, radius: 0.4, height: 1.8, heading: 0 };
    this.peerTargets = new Map();
    this.remoteArms = new Map();
    this.candidates = [];
    this.hostiles = [];
    this.killcam = null;
    this.slot = 0;
    this.weapon = DEFAULT_WEAPON;
    this.stock = {};
    this.restock();
    this.reloading = 0;
    this.cooldown = 0;
    this.firing = false;
    this.stowed = false;
    this.queued = null;
    this.charging = false;
    this.charge = 0;
    this.ads = false;
    this.adsHeld = new Set();
    this.wheel = 0;
    this.wheelAt = 0;
    this.bloom = 0;
    this.shots = 0;
    this.counted = new Set();
    this.paid = new Map();
    this.cues = [];
    this.health = MAX_HEALTH;
    this.hurtAt = -1e9;
    this.invuln = 0;
    this.time = 0;
    this.lastYaw = ctx.cam.yaw;
    this.lastPitch = ctx.cam.pitch;
    this.hudKey = '';
    this.buildHud();
    this.bindInput();
  }

  get mag() { return this.stock[this.weapon.id].mag; }
  set mag(v) { this.stock[this.weapon.id].mag = v; }
  get reserve() { return this.stock[this.weapon.id].reserve; }
  set reserve(v) { this.stock[this.weapon.id].reserve = v; }

  get list() {
    return this.loan?.weapons || WEAPONS;
  }

  lend(loan) {
    if (this.loan) this.loan.leave();
    this.loan = loan;
    for (const w of loan.weapons) this.stock[w.id] = { mag: w.mag, reserve: w.mag * w.pods };
    this.slot = -1;
    this.select(0, true);
    this.el.root.classList.add('loan');
    if (!this.active) this.toggle(true);
  }

  endLoan() {
    if (!this.loan) return;
    this.loan = null;
    this.el.root.classList.remove('loan');
    this.slot = -1;
    this.select(0, true);
    this.toggle(false);
  }

  restock() {
    for (const w of WEAPONS) this.stock[w.id] = { mag: w.mag, reserve: Infinity };
  }

  buildHud() {
    const hud = document.getElementById('hud');
    const screen = document.createElement('div');
    screen.id = 'pb-screen';
    const root = document.createElement('div');
    root.id = 'pb';
    root.hidden = true;
    root.innerHTML = [
      '<div id="pb-cross"><i></i><i></i><i></i><i></i><b></b></div>',
      '<div id="pb-charge"></div>',
      '<div id="pb-hit"><i></i><i></i><i></i><i></i></div>',
      '<div id="pb-vitals"><b id="pb-hp"></b><div class="pb-health"><div id="pb-health"></div></div></div>',
    ].join('');
    hud.append(screen, root);
    this.loadout = new Loadout(root);
    const $ = (id) => document.getElementById(id);
    this.el = { root, screen, cross: $('pb-cross'), charge: $('pb-charge'), hit: $('pb-hit'), hp: $('pb-hp'), health: $('pb-health'), button: $('btn-paintball') };
    if (this.el.button) this.el.button.hidden = !PAINTBALL_OPEN;
  }

  get aiming() {
    return this.active && this.ads && this.ctx.state() === 'play';
  }

  get zoomed() {
    return this.aiming && this.reloading <= 0;
  }

  get toggleAim() {
    return this.ctx.aimMode?.() === 'toggle';
  }

  pressAds(src) {
    if (this.toggleAim) {
      this.ads = !this.ads;
      return;
    }
    this.adsHeld.add(src);
    this.ads = true;
  }

  releaseAds(src) {
    this.adsHeld.delete(src);
    if (!this.toggleAim) this.ads = this.adsHeld.size > 0;
  }

  pressFire() {
    this.firing = true;
    if (this.weapon.mode === 'semi') this.queued = this.time;
  }

  releaseFire() {
    this.firing = false;
    if (this.charging) this.release();
  }

  bindInput() {
    const canvas = this.ctx.canvas;
    addEventListener('keydown', (e) => {
      if (isTyping(e) || this.stowed || this.ctx.state() !== 'play') return;
      if (K.is(e, 'aim')) {
        if (!e.repeat && this.active) this.pressAds('key');
        return;
      }
      if (e.repeat) return;
      const slot = this.list.findIndex((_, i) => K.is(e, 'weapon' + (i + 1)));
      if (slot >= 0) this.equip(slot);
      else if (K.is(e, 'paintball')) this.toggle();
      else if (K.is(e, 'reload') && this.active) this.reload();
    });
    addEventListener('keyup', (e) => { if (K.is(e, 'aim')) this.releaseAds('key'); });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active || this.stowed || this.ctx.state() !== 'play') return;
      if (e.button === 0) this.pressFire();
      if (e.button === 2) this.pressAds('mouse');
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.releaseFire();
      if (e.button === 2) this.releaseAds('mouse');
    });
    canvas.addEventListener('wheel', (e) => {
      if (!this.active || this.stowed || this.ctx.state() !== 'play') return;
      e.preventDefault();
      const now = performance.now();
      if (now - this.wheelAt > 300) this.wheel = 0;
      this.wheelAt = now;
      if (now < (this.wheelLock || 0)) return;
      this.wheel += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY;
      if (Math.abs(this.wheel) < 50) return;
      this.select(this.slot + Math.sign(this.wheel));
      this.wheel = 0;
      this.wheelLock = now + 140;
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    addEventListener('blur', () => {
      this.firing = this.ads = false;
      this.adsHeld.clear();
      this.cancelCharge();
    });
    this.el.button?.addEventListener('click', () => {
      this.toggle();
      this.ctx.resume();
    });
  }

  equip(i) {
    if (this.active) return this.select(i);
    this.select(i, true);
    this.toggle(true);
  }

  select(i, quiet = false) {
    const n = this.list.length;
    const slot = ((i % n) + n) % n;
    if (slot === this.slot) return;
    this.slot = slot;
    this.weapon = this.list[slot];
    this.reloading = 0;
    this.queued = null;
    this.cancelCharge();
    this.cooldown = Math.max(this.cooldown, SWAP);
    this.viewmodel.setWeapon(this.weapon);
    this.held.setWeapon(this.weapon);
    if (this.active && !this.loan) this.showLoadout();
    if (!quiet) this.sfx.swap();
  }

  toggle(on = !this.active) {
    if (on === this.active) return;
    if (on && (this.ctx.player.driving || (!this.loan && !PAINTBALL_OPEN))) return;
    if (!on && this.loan) return this.loan.leave();
    this.active = on;
    this.el.root.hidden = !on;
    this.firing = this.ads = false;
    this.adsHeld.clear();
    this.cancelCharge();
    if (this.el.button) this.el.button.textContent = on ? 'Leave paintball' : 'Paintball mode';
    if (on) {
      this.viewmodel.setLook(this.ctx.look());
      this.lastYaw = this.ctx.cam.yaw;
      this.lastPitch = this.ctx.cam.pitch;
      if (this.loan) return;
      this.showLoadout();
      stat('paintball.on');
      this.ctx.tip?.('paintball', { vars: { aim: '<kbd>RMB</kbd> or ' + K.hint('aim'), last: 'weapon' + WEAPONS.length } });
    } else {
      this.loadout.hide();
      this.viewmodel.root.visible = false;
      this.ctx.cam.pitch = Math.max(-0.45, this.ctx.cam.pitch);
      this.hostiles.length = 0;
    }
  }

  showLoadout() {
    this.loadout.show(this.list, this.slot, (i) => K.text('weapon' + (i + 1)), this.time);
  }

  reload() {
    if (this.reloading > 0 || this.mag >= this.weapon.mag || this.reserve <= 0) return;
    this.cancelCharge();
    this.reloading = this.weapon.reload;
    this.sfx.reload(false);
  }

  empty() {
    this.firing = false;
    this.queued = null;
    this.sfx.dry();
    if (this.reserve > 0) this.reload();
    else this.ctx.toast(this.loan?.empty || 'Out of ammo', 1800);
  }

  cancelCharge() {
    this.charging = false;
    this.charge = 0;
    this.sfx.charge(0);
  }

  release() {
    const c = this.charge;
    this.cancelCharge();
    if (this.ctx.state() === 'play') this.fire(c);
  }

  spreadAngle(zoomed, charge = 0) {
    const w = this.weapon, s = w.spread, P = this.ctx.player;
    let a = zoomed ? s.ads : s.hip;
    if (w.mode === 'charge') a *= 1 - 0.6 * charge;
    return a + Math.min(s.move * 9, Math.hypot(P.vel.x, P.vel.z) * s.move) + (P.grounded ? 0 : s.air) + this.bloom * s.bloom;
  }

  fire(charge = 1) {
    const w = this.weapon;
    if (this.reloading > 0) return;
    if (this.mag <= 0) return this.empty();
    const { camera, cam, player: P } = this.ctx;
    this.mag--;
    this.cooldown = w.rate;
    const ch = w.mode === 'charge' ? charge : 1;
    const zoomed = this.zoomed;
    const speed = w.speedMax ? w.speed + (w.speedMax - w.speed) * ch : w.speed;
    const damage = Math.round(w.damageMax ? w.damage + (w.damageMax - w.damage) * ch : w.damage);
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir);
    const ang = Math.random() * Math.PI * 2, rad = this.spreadAngle(zoomed, ch) * Math.sqrt(Math.random());
    dir.addScaledVector(right, Math.cos(ang) * rad).addScaledVector(up, Math.sin(ang) * rad).normalize();
    const chest = new THREE.Vector3(P.pos.x, P.pos.y + 1.4, P.pos.z);
    const eye = camera.position.clone().addScaledVector(dir, Math.max(0, chest.clone().sub(camera.position).dot(dir)));
    const far = eye.clone().addScaledVector(dir, w.range);
    let hit = this.world.trace(eye, far);
    for (const t of this.candidates) {
      if (t === this.self) continue;
      const h = this.traceBody(t, eye, far);
      if (h && (!hit || h.t < hit.t)) hit = h;
    }
    const muzzle = cam.fpView ? this.viewmodel.muzzleWorld(new THREE.Vector3()) : this.held.muzzleWorld(new THREE.Vector3());
    if (this.loan) {
      this.loan.fire({ eye, dir, far, hit, muzzle, charge: ch, weapon: w });
      this.bloom = Math.min(3, this.bloom + 1);
      this.viewmodel.fire(w.kick);
      this.sfx.shot(w.id, { charge: ch });
      return;
    }
    const aim = hit ? hit.point : eye.clone().addScaledVector(dir, Math.min(80, w.range));
    const base = aim.clone().sub(muzzle);
    const dist = base.length();
    base.divideScalar(dist || 1);
    const k = w.drag * dist / speed;
    const tof = k < 0.9 ? -Math.log(1 - k) / w.drag : dist / speed;
    const lift = 0.5 * GRAVITY * w.gravity * tof;
    const n = w.pellets || 1;
    const cone = n > 1 ? (zoomed ? w.cone.ads : w.cone.hip) : 0;
    const r2 = new THREE.Vector3().crossVectors(base, UP).normalize(), u2 = new THREE.Vector3().crossVectors(r2, base);
    const id = this.selfId + ':' + ++this.shots, color = pick();
    const from = cam.fpView ? camera.position.clone() : chest;
    const vels = [];
    for (let i = 0; i < n; i++) {
      const d = base.clone();
      if (n > 1) {
        const a = i ? (i / (n - 1)) * Math.PI * 2 + Math.random() * 0.6 : Math.random() * Math.PI * 2;
        const r = cone * (i ? 0.55 + 0.45 * Math.random() : 0.15 * Math.random());
        d.addScaledVector(r2, Math.cos(a) * r).addScaledVector(u2, Math.sin(a) * r).normalize();
      }
      const vel = d.multiplyScalar(speed * (n > 1 ? 0.96 + Math.random() * 0.08 : 1));
      vel.y += lift;
      vels.push(vel);
      this.balls.spawn({ id: i ? id + '/' + i : id, shot: id, shooter: this.selfId, local: true, pos: muzzle.clone(), from: from.clone(), vel, color, g: w.gravity, drag: w.drag, size: w.size, damage });
    }
    const msg = { from: this.selfId, id, o: arr(muzzle), v: arr(vels[0]), c: color, w: w.id };
    if (n > 1) msg.p = vels.slice(1).map(arr);
    if (w.mode === 'charge') msg.k = +ch.toFixed(2);
    this.net?.send('shot', msg);
    this.killcam?.shot(this.selfId, id, msg.o, msg.v, msg.p, color, w.id);
    this.bloom = Math.min(3, this.bloom + 1);
    this.viewmodel.fire(w.kick * (w.mode === 'charge' ? 0.5 + 0.5 * ch : 1));
    this.sfx.shot(w.id, { charge: ch });
  }

  attachNet(net, players = null) {
    this.net = net;
    this.players = players;
    this.selfId = net.selfId;
    if (!PAINTBALL_OPEN) return this;
    net.on('shot', (d) => {
      if (!d || d.from === this.selfId || !finite(d.o) || !finite(d.v)) return;
      const w = weaponById(d.w);
      const o = vec(d.o), color = d.c || pick();
      this.killcam?.shot(d.from, d.id, d.o, d.v, d.p, color, w.id);
      if (this.killcam?.active) return;
      const spawn = (id, v) => this.balls.spawn({ id, shot: d.id, shooter: d.from, pos: o.clone(), vel: vec(v), color, g: w.gravity, drag: w.drag, size: w.size });
      spawn(d.id, d.v);
      if (Array.isArray(d.p)) d.p.slice(0, 12).forEach((v, i) => { if (finite(v)) spawn(d.id + '/' + (i + 1), v); });
      this.remoteShot(d.from, w, o, Number.isFinite(d.k) ? d.k : 1);
    });
    net.on('hit', (d) => {
      if (!d || d.from === this.selfId || !this.vouched(d)) return;
      this.balls.remove((b) => b.id === d.shot);
      const self = d.target === this.selfId;
      const avatar = self ? this.ctx.avatar : this.players?.avatarOf?.(d.target);
      if (avatar && finite(d.point) && finite(d.dir)) {
        const point = vec(d.point), dir = vec(d.dir).normalize();
        const rest = unpackRest(d.b) || avatar.ray(point.clone().addScaledVector(dir, -0.6), point.clone().addScaledVector(dir, 0.6))?.rest;
        if (rest) avatar.paint(rest, d.color || pick());
        if (!self) this.impactSound(point, 0.8);
      }
      if (self) this.hurt(d.damage ?? DAMAGE.player, d.color, d.from, d.shot);
    });
    net.on('out', (d) => {
      if (!d || d.from === this.selfId || d.by !== this.selfId || !this.vouched(d)) return;
      stat('paintball.out');
      this.confirm(true);
      this.ctx.toast('Tagged ' + (d.name || 'a player'), 1600);
    });
    net.on('paid', (d, from) => {
      if (!d?.v || !(d.c > 0) || this.net?.kind !== 'relay') return;
      collect();
      const t = this.peerTargets.get(from);
      this.cue(d.c / 100, t?.position, t?.height);
    });
    return this;
  }

  /** On the server relay only hits and knockouts the region checked count (it marks them v). */
  vouched(d) {
    return this.net?.kind !== 'relay' || d.v === 1;
  }

  remoteShot(id, w, o, charge) {
    const cam = this.camera;
    const d = o.distanceTo(cam.position);
    if (d < 90) {
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
      const pan = Math.max(-1, Math.min(1, o.clone().sub(cam.position).normalize().dot(right)));
      this.sfx.shot(w.id, { volume: 0.75 * Math.max(0.05, 1 - d / 90), pan, far: Math.min(1, d / 90), charge, local: false });
    }
    const r = this.remoteArms.get(id);
    if (r) {
      r.w = w;
      r.until = this.time + HELD_FOR;
    } else this.remoteArms.set(id, { w, until: this.time + HELD_FOR, held: null });
  }

  updateRemoteArms(dt) {
    for (const [id, r] of this.remoteArms) {
      const peer = this.net?.peers?.get(id);
      const avatar = this.players?.avatarOf?.(id) || null;
      const live = !!peer && this.time < r.until;
      if (r.held && r.held.avatar !== avatar) {
        r.held.detach();
        r.held = null;
      }
      if (!avatar || (!r.held && !live)) {
        if (!live) this.remoteArms.delete(id);
        continue;
      }
      r.held ??= new HeldMarker(avatar);
      r.held.setWeapon(r.w);
      const mode = peer?.state?.mode;
      r.held.update(dt, live && mode !== 'ride' && mode !== 'swim' && mode !== 'climb', true, 0);
      if (!live && r.held.hold === 0) {
        r.held.detach();
        this.remoteArms.delete(id);
      }
    }
  }

  syncPeers() {
    const peers = this.net?.peers;
    if (!peers) return;
    for (const [id, peer] of peers) {
      const s = peer?.state;
      if (!s || id === this.selfId) continue;
      let t = this.peerTargets.get(id);
      if (!t) {
        t = { id, remote: true, position: new THREE.Vector3(), radius: 0.42, height: 1.85, heading: 0 };
        this.peerTargets.set(id, t);
      }
      if (s.position) t.position.copy(vec(s.position));
      else t.position.set(s.x, s.y, s.z);
      t.heading = s.heading || 0;
    }
    for (const id of this.peerTargets.keys()) if (!peers.has(id)) this.peerTargets.delete(id);
  }

  gather() {
    const list = this.candidates;
    list.length = 0;
    const p = this.ctx.player.pos;
    const R = Math.max(160, this.weapon.range);
    hitTargets.each((t) => {
      if (Math.abs(t.position.x - p.x) < R && Math.abs(t.position.z - p.z) < R) list.push(t);
    });
    for (const t of this.peerTargets.values()) list.push(t);
    list.push(this.self);
  }

  traceBall(ball, a, b) {
    let best = this.world.trace(a, b);
    for (const t of this.candidates) {
      if (t.id === ball.shooter) continue;
      if (t === this.self ? !ball.npc : t.remote && !ball.local) continue;
      const h = this.traceBody(t, a, b);
      if (h && (!best || h.t < best.t)) best = h;
    }
    return best;
  }

  traceBody(t, a, b) {
    const c = t.position, H = t.height || 1.8, R = H * 0.6 + 0.4;
    if (c.y < -1000) return null;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, fx = a.x - c.x, fy = a.y - c.y - H * 0.5, fz = a.z - c.z;
    const L = dx * dx + dy * dy + dz * dz, s = L > 1e-12 ? Math.max(0, Math.min(1, -(fx * dx + fy * dy + fz * dz) / L)) : 0;
    if ((fx + dx * s) ** 2 + (fy + dy * s) ** 2 + (fz + dz * s) ** 2 > R * R) return null;
    const avatar = t === this.self ? this.ctx.avatar : t.remote ? this.players?.avatarOf?.(t.id) : null;
    const h = t.matrix ? npcRay(t, a, b) : avatar ? avatar.ray(a, b) : traceTarget(a, b, t);
    if (!h) return null;
    h.kind = 'target';
    h.target = t;
    return h;
  }

  paintBody(t, rest, color, size) {
    if (!rest) return;
    if (t.paint) t.paint.add(rest, color, size);
    else (t === this.self ? this.ctx.avatar : this.players?.avatarOf?.(t.id))?.paint(rest, color, size);
  }

  impactSound(point, volume) {
    const cam = this.camera;
    const d = point.distanceTo(cam.position);
    if (d > 70) return;
    const to = point.clone().sub(cam.position).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    this.ctx.sound.splat?.(volume * Math.max(0.05, 1 - d / 70), Math.max(-1, Math.min(1, to.dot(right))));
  }

  impact(ball, hit) {
    const { point, normal, kind } = hit;
    const size = ball.size ?? 1;
    this.impactSound(point, (kind === 'water' ? 0.5 : 1) * (size < 1 ? 0.6 : 1));
    if (kind !== 'target') hitTargets.near(point);
    if (kind === 'water') return;
    if (kind !== 'target') {
      this.splats.add(point, normal, ball.color, (0.6 + Math.random() * 0.5) * size, { along: ball.vel, frame: hit.shape?.d?.frame });
      return;
    }
    const t = hit.target;
    const head = hit.rest?.group === HEAD;
    this.paintBody(t, hit.rest, ball.color, size);
    if (t === this.self) return this.hurt(DAMAGE.npc * (head ? HEADSHOT : 1), ball.color, ball.shooter, ball.id);
    const damage = Math.round((ball.damage ?? DAMAGE.player) * (head ? HEADSHOT : 1));
    if (t.remote) {
      const msg = { from: this.selfId, target: t.id, shot: ball.id, point: arr(point), dir: arr(ball.vel.clone().normalize()), color: ball.color, damage };
      if (hit.rest) msg.b = packRest(hit.rest);
      this.net?.send('hit', msg);
      this.credit(ball, t, head);
      return;
    }
    const info = { target: t, point: point.clone(), dir: ball.vel.clone().normalize(), color: ball.color, shooter: ball.shooter, damage, local: !!ball.local, npc: !!ball.npc, shot: ball.shot };
    const reaction = t.hit?.(info);
    if (!ball.local) return;
    this.credit(ball, t, head);
    if (reaction === 'fight') this.provoke(t);
    if (reaction === 'ko') {
      this.confirm(true);
      this.ctx.toast('Knocked out ' + (t.name || 'them'), 1600);
      if (this.loan) return;
      stat('paintball.ko');
      this.bounty(t.id, t.position, t.height);
    }
  }

  /** A student knocked out: the client simulates the fight, so this is a small earn the server caps (PAYOUTS.paintball). Player knockouts are paid by the server. */
  bounty(victim, pos, height) {
    if (victim == null || this.time - (this.paid.get(victim) ?? -Infinity) < BOUNTY_EVERY) return;
    this.paid.set(victim, this.time);
    if (this.paid.size > 64) for (const [id, at] of this.paid) if (this.time - at >= BOUNTY_EVERY) this.paid.delete(id);
    const dollars = PAINTBALL.bounty.npc / 100;
    earn(dollars, 'paintball');
    this.cue(dollars, pos, height);
  }

  cue(dollars, pos, height = 1.8) {
    if (!pos) return;
    const el = document.createElement('div');
    el.className = 'pb-cash';
    el.textContent = '+$' + dollars;
    el.style.opacity = '0';
    this.el.screen.append(el);
    this.cues.push({ el, at: new THREE.Vector3(pos.x, pos.y + height + 0.3, pos.z), t: 0 });
  }

  updateCues(dt) {
    const v = new THREE.Vector3();
    this.cues = this.cues.filter((c) => {
      c.t += dt;
      if (c.t > CUE_FOR) {
        c.el.remove();
        return false;
      }
      v.copy(c.at).y += c.t * 0.5;
      v.project(this.camera);
      const k = c.t / CUE_FOR;
      c.el.style.display = v.z > 1 ? 'none' : '';
      c.el.style.transform = 'translate(' + ((v.x + 1) * 50).toFixed(2) + 'vw, ' + ((1 - v.y) * 50).toFixed(2) + 'vh) translate(-50%, -100%) scale(' + (1 + 0.25 * Math.max(0, 1 - k * 6)).toFixed(3) + ')';
      c.el.style.opacity = String(Math.min(1, (1 - k) * 3));
      return true;
    });
  }

  credit(ball, t, head) {
    const key = ball.shot + '>' + t.id;
    if (this.counted.has(key)) return;
    this.counted.add(key);
    if (this.counted.size > 64) this.counted.delete(this.counted.values().next().value);
    this.confirm(false, head);
  }

  confirm(out, head = false) {
    const el = this.el.hit;
    el.classList.remove('on', 'out', 'head');
    void el.offsetWidth;
    el.classList.add('on');
    if (out) el.classList.add('out');
    else if (head) el.classList.add('head');
    this.sfx.hit(out);
  }

  hurt(damage, color, by, shot) {
    if (this.killcam?.active) return;
    this.screenSplat(color || pick());
    this.ctx.sound.splat?.(1, 0);
    if (!this.active || this.invuln > 0) return;
    this.health -= damage;
    this.hurtAt = this.time;
    if (this.health > 0) return;
    this.health = MAX_HEALTH;
    this.restock();
    this.reloading = 0;
    this.cancelCharge();
    this.firing = this.ads = false;
    this.adsHeld.clear();
    if (this.net && by && this.net.peers?.has?.(by)) this.net.send('out', { from: this.selfId, by, name: this.ctx.look().name });
    if (!this.killcam?.start(by, shot)) this.comeBack();
    this.hostiles.length = 0;
  }

  comeBack() {
    this.invuln = 2.5;
    const where = this.ctx.respawn();
    this.ctx.toast('Out · back to ' + (where || 'campus'), 2200);
  }

  screenSplat(color) {
    const el = document.createElement('div');
    el.className = 'pb-splat';
    const blobs = [];
    const x = 20 + Math.random() * 60, y = 20 + Math.random() * 55;
    for (let i = 0; i < 7; i++) {
      const bx = x + (Math.random() - 0.5) * (i ? 22 : 0), by = y + (Math.random() - 0.5) * (i ? 22 : 0), r = i ? 2 + Math.random() * 5 : 11 + Math.random() * 6;
      blobs.push('radial-gradient(circle at ' + bx.toFixed(1) + '% ' + by.toFixed(1) + '%, ' + color + ' ' + (r * 0.8).toFixed(1) + 'vmin, transparent ' + r.toFixed(1) + 'vmin)');
    }
    el.style.background = blobs.join(',');
    this.el.screen.append(el);
    requestAnimationFrame(() => el.classList.add('fade'));
    setTimeout(() => el.remove(), 2600);
  }

  provoke(t) {
    const h = this.hostiles.find((x) => x.t === t);
    if (h) { h.until = this.time + 8; return; }
    if (this.hostiles.length >= 4) return;
    this.hostiles.push({ t, until: this.time + 8, next: this.time + 0.8 + Math.random() * 0.6 });
  }

  updateHostiles() {
    if (!this.active) { this.hostiles.length = 0; return; }
    const P = this.ctx.player;
    this.hostiles = this.hostiles.filter((h) => {
      if (this.time > h.until || h.t.position.y < -1000) return false;
      if (this.time < h.next) return true;
      h.next = this.time + 1.1 + Math.random() * 0.9;
      const from = h.t.position.clone();
      from.y += (h.t.height || 1.7) * 0.85;
      const to = P.pos.clone();
      to.y += 1.2;
      const flat = Math.hypot(to.x - from.x, to.z - from.z);
      if (flat > 45 || flat < 1.5 || this.ctx.physics.segmentBlocked(from, to) < 1) return true;
      to.addScaledVector(P.vel, (flat / THROW) * 0.5);
      const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), rise = to.y - from.y;
      const v = THROW * (0.97 + Math.random() * 0.06);
      const disc = v ** 4 - GRAVITY * (GRAVITY * d * d + 2 * rise * v * v);
      if (disc < 0) return true;
      const ang = Math.atan((v * v - Math.sqrt(disc)) / (GRAVITY * d)) + (Math.random() - 0.5) * 0.05;
      const yaw = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.07;
      const vel = new THREE.Vector3(Math.sin(yaw) * Math.cos(ang) * v, Math.sin(ang) * v, Math.cos(yaw) * Math.cos(ang) * v);
      const id = h.t.id + ':' + Math.random().toString(36).slice(2, 7), color = pick();
      this.killcam?.shot(h.t.id, id, from, vel, null, color, '');
      this.balls.spawn({ id, shooter: h.t.id, npc: true, pos: from, vel, color });
      return true;
    });
  }

  updateHud() {
    this.viewmodel.readout.draw(this.mag, this.weapon.mag, this.reloading > 0 ? 1 - this.reloading / this.weapon.reload : -1);
    this.loadout.update(this.time);
    const key = [Math.ceil(this.health), Math.round(this.charge * 40), this.ads].join('|');
    if (key === this.hudKey) return;
    this.hudKey = key;
    const el = this.el;
    el.hp.textContent = Math.max(0, Math.ceil(this.health));
    el.health.style.width = (Math.max(0, this.health) / MAX_HEALTH) * 100 + '%';
    el.root.classList.toggle('low', this.health < MAX_HEALTH * 0.4);
    el.charge.style.setProperty('--c', this.charge.toFixed(3));
    el.charge.classList.toggle('on', this.charging);
    el.charge.classList.toggle('full', this.charge >= 1);
    el.root.classList.toggle('ads', this.ads);
  }

  update(dt, light = 1, alpha = 1) {
    this.time += dt;
    const { camera, cam, player: P } = this.ctx;
    const state = this.ctx.state();
    const playing = state === 'play' && !this.stowed && !this.killcam?.active;
    const w = this.weapon;
    ADS_ZOOM += (zoomFor(w.adsFov) - ADS_ZOOM) * (1 - Math.exp(-10 * dt));
    this.syncPeers();
    if (this.active) {
      this.invuln = Math.max(0, this.invuln - dt);
      if (this.time - this.hurtAt > 4) this.health = Math.min(MAX_HEALTH, this.health + 25 * dt);
      if (this.reloading > 0) {
        this.reloading -= dt;
        if (this.reloading <= 0) {
          const n = Math.min(w.mag - this.mag, this.reserve);
          this.mag += n;
          this.reserve -= n;
          this.reloading = 0;
          this.sfx.reload(true);
        }
      }
      const ads = this.zoomed;
      this.bloom *= Math.exp(-9 * dt);
      const dyaw = Math.atan2(Math.sin(cam.yaw - this.lastYaw), Math.cos(cam.yaw - this.lastYaw)), dpitch = cam.pitch - this.lastPitch;
      this.lastYaw = cam.yaw;
      this.lastPitch = cam.pitch;
      const speed = Math.hypot(P.vel.x, P.vel.z);
      const sprint = P.sprinting && speed > 2 && P.grounded && !ads && !this.firing && !this.charging;
      this.cooldown -= dt;
      const ready = playing && this.cooldown <= 0 && this.reloading <= 0;
      if (w.mode === 'auto' && this.firing && ready) this.fire();
      if (w.mode === 'semi' && this.queued != null) {
        if (this.time - this.queued > 0.25 || !playing) this.queued = null;
        else if (ready) {
          this.queued = null;
          this.fire();
        }
      }
      if (w.mode === 'charge') {
        if (this.charging && (!playing || this.reloading > 0)) this.cancelCharge();
        else if (this.charging) {
          this.charge = Math.min(1, this.charge + dt / w.charge);
          if (!w.quiet) this.sfx.charge(this.charge);
        } else if (this.firing && ready) {
          if (this.mag <= 0) this.empty();
          else this.charging = true;
        }
      }
      this.viewmodel.setLook(this.ctx.look());
      this.viewmodel.root.visible = !this.stowed && cam.fpView;
      this.held.update(dt, !this.stowed && !P.riding && !P.swimming && !P.climbing, !this.stowed && !cam.fpView, cam.pitch);
      const zoom = Math.tan((VM_FOV * Math.PI) / 360) / Math.tan((camera.fov * Math.PI) / 360);
      this.viewmodel.update(dt, camera, { ads, zoom, speed, grounded: P.grounded, sprint, dyaw, dpitch, charge: this.charge, reload: this.reloading > 0 ? 1 - this.reloading / w.reload : 0 });
      const px = Math.round(Math.max(3, Math.min(70, ((this.spreadAngle(false, this.charge) + (w.cone?.hip || 0)) * innerHeight) / 2 / Math.tan((camera.fov * Math.PI) / 360))));
      if (px !== this.spread) {
        this.spread = px;
        this.el.cross.style.setProperty('--s', px + 'px');
      }
      this.updateHud();
    } else {
      this.held.update(dt, false, false, cam.pitch);
    }
    this.updateRemoteArms(dt);
    this.updateCues(dt);
    this.updateHostiles();
    this.gather();
    if (!this.killcam?.active) this.balls.draw(alpha);
    this.splats.update(0.35 + 0.65 * light);
  }

  /** One fixed physics step for the balls in flight; the killcam replays its own. */
  physics(dt) {
    if (!this.killcam?.active) this.balls.step(dt, (ball, a, b) => this.traceBall(ball, a, b), (ball, hit) => this.impact(ball, hit));
  }
}
