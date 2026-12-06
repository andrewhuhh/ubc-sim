import * as THREE from 'three';
import { Splats } from '../../render/decals.js';
import { WorldTrace, traceTarget } from '../../combat/ballistics.js';
import { Viewmodel, HeldMarker } from './gearview.js';
import { CLUB_WEAPONS } from './gearmodels.js';
import { GunSfx } from './gearsfx.js';
import { bindings as K } from '../../core/bindings.js';
import { npcRay } from '../../npc/npcbody.js';
import { hitTargets } from '../../core/targets.js';

// The clubs' borrowed gear: a club lends the player its weapon (the archery bow, the cairn's paint marker) with
// lend({ weapons, empty, fire, leave }), and this holds it: the first-person viewmodel and the held model, aiming,
// charging, reloading and the crosshair. A shot goes to the club's own fire(), which traces it, scores it and draws
// it; endLoan() puts the gear away. Every club activity that hands the player something to shoot borrows it here.

const VM_FOV = 65, SWAP = 0.28;
const zoomFor = (fov) => Math.tan((fov * Math.PI) / 360) / Math.tan((VM_FOV * Math.PI) / 360);
export let ADS_ZOOM = zoomFor(CLUB_WEAPONS.bow.adsFov);
const UP = new THREE.Vector3(0, 1, 0);
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);

export class ClubGear {
  constructor(ctx) {
    this.ctx = ctx;
    this.camera = ctx.camera;
    this.active = false;
    this.loan = null;
    this.splats = new Splats(ctx.scene);
    this.world = new WorldTrace(ctx);
    this.viewmodel = new Viewmodel(ctx.scene);
    this.held = new HeldMarker(ctx.avatar);
    this.held.showReadout(this.viewmodel.readout);
    this.sfx = new GunSfx(ctx.sound);
    this.candidates = [];
    this.slot = -1;
    this.weapon = CLUB_WEAPONS.bow;
    this.stock = {};
    this.reloading = 0;
    this.cooldown = 0;
    this.firing = false;
    this.stowed = false;
    this.charging = false;
    this.charge = 0;
    this.ads = false;
    this.adsHeld = new Set();
    this.wheel = 0;
    this.wheelAt = 0;
    this.bloom = 0;
    this.time = 0;
    this.lastYaw = ctx.cam.yaw;
    this.lastPitch = ctx.cam.pitch;
    this.hudKey = '';
    this.buildHud();
    this.bindInput();
  }

  get mag() { return this.stock[this.weapon.id]?.mag ?? 0; }
  set mag(v) { if (this.stock[this.weapon.id]) this.stock[this.weapon.id].mag = v; }
  get reserve() { return this.stock[this.weapon.id]?.reserve ?? 0; }
  set reserve(v) { if (this.stock[this.weapon.id]) this.stock[this.weapon.id].reserve = v; }

  get list() {
    return this.loan?.weapons || [];
  }

  /** Lends the player a club's gear: { weapons, empty (the line when out), fire(shot), leave() }. */
  lend(loan) {
    if (this.loan) this.loan.leave();
    this.loan = loan;
    for (const w of loan.weapons) this.stock[w.id] = { mag: w.mag, reserve: w.mag * w.pods };
    this.slot = -1;
    this.select(0, true);
    if (!this.active) this.toggle(true);
  }

  endLoan() {
    if (!this.loan) return;
    this.loan = null;
    this.toggle(false);
  }

  buildHud() {
    const root = document.createElement('div');
    root.id = 'pb';
    root.hidden = true;
    root.innerHTML = '<div id="pb-cross"><i></i><i></i><i></i><i></i><b></b></div><div id="pb-charge"></div>';
    document.getElementById('hud').append(root);
    const $ = (id) => document.getElementById(id);
    this.el = { root, cross: $('pb-cross'), charge: $('pb-charge') };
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
  }

  releaseFire() {
    this.firing = false;
    if (this.charging) this.release();
  }

  bindInput() {
    const canvas = this.ctx.canvas;
    addEventListener('keydown', (e) => {
      if (isTyping(e) || this.stowed || !this.active || this.ctx.state() !== 'play') return;
      if (K.is(e, 'aim')) {
        if (!e.repeat) this.pressAds('key');
        return;
      }
      if (e.repeat) return;
      const slot = this.list.findIndex((_, i) => K.is(e, 'weapon' + (i + 1)));
      if (slot >= 0) this.select(slot);
      else if (K.is(e, 'reload')) this.reload();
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
      if (!this.active || this.stowed || this.list.length < 2 || this.ctx.state() !== 'play') return;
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
  }

  select(i, quiet = false) {
    const n = this.list.length;
    if (!n) return;
    const slot = ((i % n) + n) % n;
    if (slot === this.slot) return;
    this.slot = slot;
    this.weapon = this.list[slot];
    this.reloading = 0;
    this.cancelCharge();
    this.cooldown = Math.max(this.cooldown, SWAP);
    this.viewmodel.setWeapon(this.weapon);
    this.held.setWeapon(this.weapon);
    if (!quiet) this.sfx.swap();
  }

  /** Takes the gear out (only with a loan) or puts it away; putting it away hands back the loan. */
  toggle(on = !this.active) {
    if (on === this.active) return;
    if (on && (!this.loan || this.ctx.player.driving)) return;
    if (!on && this.loan) return this.loan.leave();
    this.active = on;
    this.el.root.hidden = !on;
    this.firing = this.ads = false;
    this.adsHeld.clear();
    this.cancelCharge();
    if (on) {
      this.viewmodel.setLook(this.ctx.look());
      this.lastYaw = this.ctx.cam.yaw;
      this.lastPitch = this.ctx.cam.pitch;
    } else {
      this.viewmodel.root.visible = false;
      this.ctx.cam.pitch = Math.max(-0.45, this.ctx.cam.pitch);
    }
  }

  reload() {
    if (this.reloading > 0 || this.mag >= this.weapon.mag || this.reserve <= 0) return;
    this.cancelCharge();
    this.reloading = this.weapon.reload;
    this.sfx.reload(false);
  }

  empty() {
    this.firing = false;
    this.sfx.dry();
    if (this.reserve > 0) this.reload();
    else this.ctx.toast(this.loan?.empty || 'Empty', 1800);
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

  /** One shot of the lent weapon, traced from the eye with its spread; the club's fire() takes it from there. */
  fire(charge = 1) {
    const w = this.weapon;
    if (this.reloading > 0 || !this.loan) return;
    if (this.mag <= 0) return this.empty();
    const { camera, cam, player: P } = this.ctx;
    this.mag--;
    this.cooldown = w.rate;
    const ch = w.mode === 'charge' ? charge : 1;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir);
    const ang = Math.random() * Math.PI * 2, rad = this.spreadAngle(this.zoomed, ch) * Math.sqrt(Math.random());
    dir.addScaledVector(right, Math.cos(ang) * rad).addScaledVector(up, Math.sin(ang) * rad).normalize();
    const chest = new THREE.Vector3(P.pos.x, P.pos.y + 1.4, P.pos.z);
    const eye = camera.position.clone().addScaledVector(dir, Math.max(0, chest.clone().sub(camera.position).dot(dir)));
    const far = eye.clone().addScaledVector(dir, w.range);
    let hit = this.world.trace(eye, far);
    for (const t of this.candidates) {
      const h = this.traceBody(t, eye, far);
      if (h && (!hit || h.t < hit.t)) hit = h;
    }
    const muzzle = cam.fpView ? this.viewmodel.muzzleWorld(new THREE.Vector3()) : this.held.muzzleWorld(new THREE.Vector3());
    this.loan.fire({ eye, dir, far, hit, muzzle, charge: ch, weapon: w });
    this.bloom = Math.min(3, this.bloom + 1);
    this.viewmodel.fire(w.kick);
    this.sfx.shot(w.id, { charge: ch });
  }

  gather() {
    const list = this.candidates;
    list.length = 0;
    const p = this.ctx.player.pos;
    const R = Math.max(160, this.weapon.range);
    hitTargets.each((t) => {
      if (Math.abs(t.position.x - p.x) < R && Math.abs(t.position.z - p.z) < R) list.push(t);
    });
  }

  traceBody(t, a, b) {
    const c = t.position, H = t.height || 1.8, R = H * 0.6 + 0.4;
    if (c.y < -1000) return null;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, fx = a.x - c.x, fy = a.y - c.y - H * 0.5, fz = a.z - c.z;
    const L = dx * dx + dy * dy + dz * dz, s = L > 1e-12 ? Math.max(0, Math.min(1, -(fx * dx + fy * dy + fz * dz) / L)) : 0;
    if ((fx + dx * s) ** 2 + (fy + dy * s) ** 2 + (fz + dz * s) ** 2 > R * R) return null;
    const h = t.matrix ? npcRay(t, a, b) : traceTarget(a, b, t);
    if (!h) return null;
    h.kind = 'target';
    h.target = t;
    return h;
  }

  updateHud() {
    const key = [Math.round(this.charge * 40), this.ads].join('|');
    if (key === this.hudKey) return;
    this.hudKey = key;
    const el = this.el;
    el.charge.style.setProperty('--c', this.charge.toFixed(3));
    el.charge.classList.toggle('on', this.charging);
    el.charge.classList.toggle('full', this.charge >= 1);
    el.root.classList.toggle('ads', this.ads);
  }

  update(dt, light = 1) {
    this.time += dt;
    const { camera, cam, player: P } = this.ctx;
    const playing = this.ctx.state() === 'play' && !this.stowed;
    const w = this.weapon;
    ADS_ZOOM += (zoomFor(w.adsFov || VM_FOV) - ADS_ZOOM) * (1 - Math.exp(-10 * dt));
    if (this.active) {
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
      this.held.update(dt, !this.stowed && !P.riding && !P.swimming && !P.climbing && !P.wallrun, !this.stowed && !cam.fpView, cam.pitch);
      const zoom = Math.tan((VM_FOV * Math.PI) / 360) / Math.tan((camera.fov * Math.PI) / 360);
      this.viewmodel.update(dt, camera, { ads, zoom, speed, grounded: P.grounded, sprint, dyaw, dpitch, charge: this.charge, reload: this.reloading > 0 ? 1 - this.reloading / w.reload : 0 });
      const px = w.spread ? Math.round(Math.max(3, Math.min(70, (this.spreadAngle(false, this.charge) * innerHeight) / 2 / Math.tan((camera.fov * Math.PI) / 360)))) : 3;
      if (px !== this.spread) {
        this.spread = px;
        this.el.cross.style.setProperty('--s', px + 'px');
      }
      this.updateHud();
      this.gather();
    } else {
      this.held.update(dt, false, false, cam.pitch);
    }
    this.splats.update(0.35 + 0.65 * light);
  }
}
