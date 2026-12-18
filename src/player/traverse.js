import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from '../world/terrain.js';
import { SPECIES, treeSpec } from '../world/trees.js';
import { Splash } from '../render/splash.js';
import { dismissable, autoclose } from '../ui/ui.js';
import { STEP } from '../world/physics.js';
import { SOLID, colliders } from '../world/colliders.js';
import { ANCHORS } from '../world/anchors.js';
import { bindings as K, keyName } from '../core/bindings.js';
import { TOUCH } from '../core/quality.js';
import { store } from '../core/store.js';
import { saves } from '../net/saves.js';
import { Tumble } from './tumble.js';
import { GRAVITY, BOOST, DRAG, GAIT, RUN, SLIDE, WALLRUN, JUMP, INDOOR } from './movedata.js';
import { NO_PERK, perkOf } from './outfitdata.js';

const FLIP_SPEED = 2.5;
const HANG = 0.75;
const HANG_DAMP = 4;
const CLIMB = { up: 7, down: 4.5, side: 2.2, press: 2, lip: 1.75 };
const WALL_KICK = 8;
const WALL_UP = 12.5;
const ZIP = 14;
const REEL = 18;
const PULL = 10;
const PULL_MAX = 24;
const ROPE_SHORT = 0.6;
const ROPE_MIN = 7;
const SWING_TURN = { bottom: 7, side: 3 };
const SURGE_LAG = 5;
const taper = (v) => Math.max(0, Math.min(1, (BOOST.zero - v) / (BOOST.zero - BOOST.full)));
const FLING = 1.15;
const FLING_FWD = 3;
const FLING_UP = 5;
const LEDGE_REACH = 2;
export const STAND_H = 1.7;
export const CROUCH_H = 1.05;
export const CROUCH_SPEED = 2.5;
export const SWIM = { y: WATER_LEVEL - 1.1, accel: 4, drag: 2.5, spring: 3, plunge: 8, hop: 6, reach: 5.2, climb: 0.4, climbPerMetre: 0.12 };
const BUFFER = { before: 0.2, after: 0.1 };
const DOOR_REACH = 2.6;
const MANTLE = { base: 0.3, perMetre: 0.05, perReach: 0.1, clear: 0.08, lip: [0.1, 0.3, 0.5], land: [0.75, 1, 1.3, 1.6], drop: 1.3 };
const TURN = Math.PI * 2;
const SPIN = { roll: 10.5, bike: 11 };
const CLEAN = 0.75;
const REACH = 48;
const SLING_LESSONS = 3;
const CELL = 32;
const STAT = { key: 'funbest', v: 1, air: 1.2, speed: 15, hold: 1.8, settle: 0.3, warp: 30, wall: 0.03 };
const $ = (id) => document.getElementById(id);
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const loadBests = () => {
  const b = saves.get(STAT.key);
  if (b?.v === STAT.v) return b;
  return { v: STAT.v, speed: 0, air: 0, speedAt: 0, airAt: 0 };
};
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');

export class Traverse {
  constructor(ctx) {
    this.ctx = ctx;
    this.P = ctx.player;
    this.rope = null;
    this.target = -1;
    this.pickAt = 0;
    this.jumps = 1;
    this.free = false;
    this.hang = HANG;
    this.cut = false;
    this.mantle = null;
    this.lip = null;
    this.regrab = 0;
    this.kickT = 9;
    this.dblT = 9;
    this.indoor = false;
    this.safe = null;
    this.wallAt = 9;
    this.wallN = { x: 0, z: 0 };
    this.wasClimbing = false;
    this.run = null;
    this.runAgain = 0;
    this.lastRun = null;
    this.aimYaw = 0;
    this.aimUp = 0;
    this.rmb = false;
    this.touchSling = false;
    this.crouched = false;
    this.slide = null;
    this.sinceSlide = 9;
    this.held = false;
    this.buffer = 0;
    this.landT = 9;
    this.landV = null;
    this.soft = 0;
    this.scrapeClock = 0;
    this.trickQueued = false;
    this.flip = 0;
    this.goal = 0;
    this.kind = null;
    this.done = false;
    this.tuck = 0;
    this.tumble = new Tumble();
    this.fwdIn = 0;
    this.sideIn = 0;
    this.surge = 0;
    this.felt = null;
    this.stun = 0;
    this.groundT = 0;
    this.bests = loadBests();
    saves.onReplace(STAT.key, () => { this.bests = loadBests(); });
    this.fun = { air: 0, last: 0, hold: 0, speedHold: 0, airBest: false, riding: false, at: null, dirty: false, shown: '' };
    this.hintAt = 0;
    this.buildAnchors(ctx.data, ctx.physics);
    this.buildScene(ctx.scene);
    this.buildHud();
    this.bind();
  }

  /** Fun mode, held off on a charter's deck away from her anchorage (ctx.deck), where the hull's speed adds to the gait's. */
  get on() {
    return this.ctx.settings.fun && !this.ctx.deck?.();
  }

  /** The worn outfit's movement passive (outfitdata.js perk), none while a competitive mode is on. */
  get perk() {
    const id = this.ctx.statFree?.() ? null : this.ctx.outfit?.();
    return id ? perkOf(id) : NO_PERK;
  }

  /** The gait for the mode, its walk and sprint speeds times the perk's `top`; in your room (ctx.home), INDOOR's stroll with no sprint. */
  get gait() {
    const G = GAIT[this.on ? 'fun' : 'normal'], home = !!this.ctx.home?.(), k = this.perk.top * (home ? INDOOR.pace : 1);
    if (k === 1) return G;
    if (this.topGait?.G !== G || this.topGait.k !== k || this.topGait.home !== home) this.topGait = { G, k, home, gait: { ...G, walk: G.walk * k, sprint: (home ? G.walk : G.sprint) * k } };
    return this.topGait.gait;
  }

  get bikeFlip() {
    return this.P.riding ? this.flip : 0;
  }

  get bodyFlip() {
    return this.P.riding ? 0 : this.flip;
  }

  buildAnchors(data, physics) {
    const pts = [];
    const buried = (x, y, z) => {
      let hit = false;
      colliders.query(x, z, x, z, (s) => {
        if (s.k !== 2 && y > s.y0 && y < s.y1 && colliders.inside(s, x, z)) hit = true;
      }, SOLID);
      return hit;
    };
    for (const t of data.trees) {
      const { sp, sy } = treeSpec(t);
      const top = SPECIES[sp].H * sy;
      if (top > 8) pts.push(t[0], heightAt(t[0], t[1]) + top * 0.86, t[1]);
    }
    for (const b of physics.list) {
      const r = (b.tower || b).rings[0], n = r.length - (r[0] === r[r.length - 2] && r[1] === r[r.length - 1] ? 2 : 0);
      if (b.open || n < 6) continue;
      for (let i = 0; i < n; i += 2) {
        const x = r[i], z = r[i + 1];
        if (b.top - heightAt(x, z) < 6) continue;
        const px = r[(i - 2 + n) % n], pz = r[(i - 1 + n) % n], nx = r[(i + 2) % n], nz = r[(i + 3) % n];
        const ax = x - px, az = z - pz, bx = nx - x, bz = nz - z, la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
        if (la > 1e-3 && lb > 1e-3 && (ax * bx + az * bz) / (la * lb) < 0.9 && !buried(x, b.top, z)) pts.push(x, b.top, z);
        const seg = Math.floor(lb / 20);
        for (let k = 1; k <= seg && lb > 24; k++) {
          const f = k / (seg + 1), lx = x + bx * f, lz = z + bz * f;
          if (b.top - heightAt(lx, lz) >= 6 && !buried(lx, b.top, lz)) pts.push(lx, b.top, lz);
        }
      }
    }
    this.refs = new Map();
    for (const a of ANCHORS.values()) {
      if (buried(a.x, a.y, a.z)) continue;
      this.refs.set(pts.length, a);
      pts.push(a.x, a.y, a.z);
    }
    this.anchors = new Float32Array(pts);
    this.grid = new Map();
    for (let i = 0; i < this.anchors.length; i += 3) {
      const k = this.key(Math.floor(this.anchors[i] / CELL), Math.floor(this.anchors[i + 2] / CELL));
      if (!this.grid.has(k)) this.grid.set(k, []);
      this.grid.get(k).push(i);
    }
  }

  key(ix, iz) {
    return (ix + 1000) * 4000 + (iz + 1000);
  }

  buildScene(scene) {
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.9, 28), new THREE.MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.8, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.material.userData.plain = true;
    this.ring.renderOrder = 4;
    this.ring.visible = false;
    this.ring.frustumCulled = false;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    this.line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#232836', transparent: true, opacity: 0.9 }));
    this.line.visible = false;
    this.line.frustumCulled = false;
    this.puff = new Splash(scene, 48);
    this.puff.points.material.color.set('#f6f1e4');
    this.puff.points.material.size = 0.26;
    this.puff.points.material.opacity = 0.75;
    scene.add(this.ring, this.line);
    this.materials = [this.ring.material, this.line.material, this.puff.points.material];
  }

  buildHud() {
    const hud = $('hud');
    this.toastEl = document.createElement('div');
    this.toastEl.id = 'trick';
    this.toastEl.className = 'ui-toast';
    this.toastEl.hidden = true;
    this.statEl = document.createElement('div');
    this.statEl.id = 'funstat';
    this.statEl.className = 'ui-hudtext';
    this.statEl.innerHTML = '<p><b></b><span></span></p><p class="best"><b></b><span>new top speed</span></p>';
    this.lipEl = document.createElement('div');
    this.lipEl.id = 'ledge-hint';
    this.lipEl.hidden = true;
    hud.append(dismissable(this.toastEl, undefined, false), this.lipEl);
    $('speedo').before(this.statEl);
    addEventListener('pagehide', () => this.saveBests());
  }

  bind() {
    const { ctx } = this;
    const ok = () => this.on && ctx.state() === 'play';
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'trick') || e.repeat || isTyping(e) || ctx.state() !== 'play') return;
      this.trickQueued = true;
    });
    ctx.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 2 && ok() && !ctx.clubGear.active && !ctx.fight?.active) this.rmb = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 2) this.rmb = false; });
    addEventListener('blur', () => { this.rmb = false; });
    ctx.canvas.addEventListener('contextmenu', (e) => { if (this.on) e.preventDefault(); });
  }

  slingHeld(playing) {
    return playing && !this.P.riding && !this.P.swimming && (K.held(this.ctx.keys, 'swing') || this.rmb || (this.touchSling && K.live('swing')));
  }

  /**
   * Grounded running toward target velocity (tx, tz). `walk` is walking pace on this ground, or null for plain grip
   * (climbing, steep ground); sprinting builds past it along RUN's curve, and speed over the target bleeds off.
   */
  groundStep(dt, tx, tz, grip, walk, sprinting) {
    const v = this.P.vel, top = Math.hypot(tx, tz), s0 = Math.hypot(v.x, v.z);
    const ux = top ? tx / top : 0, uz = top ? tz / top : 0, along = v.x * ux + v.z * uz;
    const a = 1 - Math.exp(-(top || walk === null ? grip : grip * RUN.stop) * dt);
    v.x += (tx - v.x) * a;
    v.z += (tz - v.z) * a;
    if (walk === null || !top) return;
    if (sprinting && top > walk) {
      const cap = Math.max(along + (walk - along) * a, along + (top - along) * (1 - Math.exp(-dt / this.gait.build)));
      const over = v.x * ux + v.z * uz - cap;
      if (over > 0) {
        v.x -= ux * over;
        v.z -= uz * over;
      }
    }
    if (s0 <= top || along < s0 * RUN.turn) return;
    const floor = Math.max(top, s0 - RUN.coast * (grip / RUN.grip) * dt), s1 = Math.hypot(v.x, v.z);
    if (s1 < 1e-6 || s1 >= floor) return;
    v.x *= floor / s1;
    v.z *= floor / s1;
  }

  /** The horizontal acceleration the player feels along their travel, m/s², for the camera's dolly zoom. */
  feel(dt) {
    const v = this.P.vel;
    if (!this.felt || this.P.riding || Math.hypot(v.x - this.felt.x, v.z - this.felt.z) > 20) {
      this.felt = { x: v.x, z: v.z };
      this.surge = 0;
      return;
    }
    const f = this.felt, dx = v.x - f.x, dz = v.z - f.z, s = Math.hypot(f.x, f.z);
    this.surge = SURGE_LAG * (s > 0.3 ? (dx * f.x + dz * f.z) / s : Math.hypot(dx, dz));
    const k = 1 - Math.exp(-SURGE_LAG * dt);
    f.x += dx * k;
    f.z += dz * k;
  }

  steer(dt, tx, tz, input) {
    const P = this.P;
    if (!input) return;
    const hs = Math.hypot(P.vel.x, P.vel.z), ts = Math.hypot(tx, tz) || 1, air = this.perk.air;
    const R = this.rope;
    if (R) {
      if (hs > 1) {
        const a = Math.atan2(P.vel.x, P.vel.z), d = Math.hypot(P.pos.x - R.x, P.pos.y + 1.2 - R.y, P.pos.z - R.z) || 1;
        const max = ((R.y - P.pos.y - 1.2) / d > 0.75 ? SWING_TURN.bottom : SWING_TURN.side) * dt;
        const turn = Math.max(-max, Math.min(max, Math.atan2(Math.sin(Math.atan2(tx, tz) - a), Math.cos(Math.atan2(tx, tz) - a))));
        P.vel.x = Math.sin(a + turn) * hs;
        P.vel.z = Math.cos(a + turn) * hs;
      }
      const pump = 22 * air * taper(P.vel.length()) * dt;
      P.vel.x += (tx / ts) * pump;
      P.vel.z += (tz / ts) * pump;
      return;
    }
    const acc = 16 * air * dt;
    P.vel.x += (tx / ts) * acc;
    P.vel.z += (tz / ts) * acc;
    const cap = Math.max(hs, ts), n = Math.hypot(P.vel.x, P.vel.z);
    if (n > cap) {
      P.vel.x *= cap / n;
      P.vel.z *= cap / n;
    }
  }

  move(dt, jumpPressed, jumpHeld, playing, fwdIn, sideIn) {
    const P = this.P;
    this.kickT += dt;
    this.dblT += dt;
    this.fwdIn = fwdIn;
    this.sideIn = sideIn;
    if (this.stun > 0) {
      this.stun -= dt;
      const d = Math.exp(-7 * dt);
      P.vel.x *= d;
      P.vel.z *= d;
      jumpPressed = false;
    }
    if (P.grounded || P.swimming) {
      this.jumps = 1;
      this.free = false;
      this.hang = HANG;
    }

    const sling = this.on && this.slingHeld(playing);
    if (sling && !this.rope && this.slingWas === false) this.attach();
    if (!sling && this.rope) this.release(true);
    this.slingWas = sling;

    if (jumpPressed && this.crouched && !this.slide && !this.canStand()) jumpPressed = false;
    if (jumpPressed && this.run) {
      this.runJump();
      jumpPressed = false;
    }
    if (jumpPressed && P.climbing && this.lip) {
      this.pullUp(this.lip);
      return;
    }
    if (jumpPressed && P.swimming) {
      if (P.pos.y > SWIM.y - 0.25 && !this.mantle) P.vel.y = SWIM.hop;
    } else if (jumpPressed) {
      if (this.rope) this.release(true);
      if (this.slide) this.endSlide();
      this.crouched = false;
      if ((P.climbing || (this.wallAt < 0.15 && !P.grounded)) && !P.riding) {
        this.wallJump();
      } else if (P.grounded || P.air < JUMP.coyote) {
        P.vel.y = Math.max(0, P.vel.y) + (P.riding ? JUMP.bike : this.gait.jump);
        P.grounded = false;
        P.air = 1;
        this.cut = !P.riding && !P.deck;
      } else if (this.free) {
        this.free = false;
        P.vel.y = Math.max(P.vel.y, P.riding ? JUMP.bike : this.gait.jump);
        this.cut = !P.riding;
      } else if (this.jumps > 0 && this.on) {
        this.jumps--;
        P.vel.y = Math.max(P.vel.y, JUMP.double);
        P.air = Math.max(P.air, 0.2);
        this.cut = !P.riding;
        this.doubled(P.pos);
        if (!P.riding && fwdIn > 0 && Math.hypot(P.vel.x, P.vel.z) > FLIP_SPEED && !this.kind) this.tumble.kick(1, 0);
      }
    }

    if (this.run) {
      this.runStep(dt);
    } else if (P.climbing) {
      this.climbStep(dt, fwdIn, sideIn);
    } else if (P.swimming && P.pos.y <= SWIM.y) {
      const w = SWIM.spring;
      if (!P.diving) P.vel.y += (-w * w * (P.pos.y - SWIM.y) - 2 * w * P.vel.y) * dt;
    } else if (this.hanging()) {
      this.hang -= dt;
      P.vel.y = Math.max(0, P.vel.y * Math.exp(-HANG_DAMP * dt));
    } else {
      let g = GRAVITY;
      if (P.vel.y < 0) g *= JUMP.fall;
      else if (this.cut && !jumpHeld) g *= 1.9;
      P.vel.y -= g * dt;
    }
    if (P.vel.y <= 0) this.cut = false;

    if (this.rope) this.swing(dt);
    const s = P.vel.length();
    if (s > DRAG.from) P.vel.multiplyScalar(Math.max(0, s - DRAG.k * (s - DRAG.from) ** 2 * dt) / s);
    if (this.rope && Math.hypot(P.vel.x, P.vel.z) > 1) P.heading = Math.atan2(P.vel.x, P.vel.z);
    this.feel(dt);
  }

  canStand() {
    const P = this.P, physics = this.ctx.physics;
    if (physics.ceilingAt(P.pos.x, P.pos.z, P.pos.y + CROUCH_H - 0.02) < P.pos.y + STAND_H) return false;
    _w.copy(P.pos);
    physics.resolve(_w, 0.36, STAND_H);
    return _w.distanceToSquared(P.pos) < 1e-8;
  }

  /** Stops a rising head at the ceiling it started below (fromY: the feet at the start of the step), so it bonks and falls back. */
  headroom(fromY) {
    const P = this.P;
    if (this.mantle || !this.ctx.physics.headroom(P.pos, fromY, P.riding ? STAND_H : this.height())) return;
    if (P.vel.y > 0) P.vel.y = 0;
    this.hang = 0;
  }

  height() {
    return this.crouched || this.slide ? CROUCH_H : STAND_H;
  }

  posture(dt, pressed, held) {
    const P = this.P;
    this.sinceSlide += dt;
    this.landT += dt;
    this.buffer = Math.max(0, this.buffer - dt);
    this.soft = Math.max(0, this.soft - dt);
    this.held = held;
    if (pressed && P.climbing) this.letGo();
    const free = !P.riding && !P.driving && !P.seat && !P.swimming && !P.climbing && !this.mantle && !this.rope;
    if (!free) this.buffer = 0;
    else if (pressed && !P.grounded && P.air >= 0.12) this.buffer = BUFFER.before;
    if (free && pressed && P.grounded && !this.slide && this.landT < BUFFER.after && this.landV) {
      const v = Math.hypot(this.landV.x, this.landV.z);
      if (v > Math.hypot(P.vel.x, P.vel.z)) {
        P.vel.x = this.landV.x;
        P.vel.z = this.landV.z;
      }
      this.landV = null;
    }
    if (!free) {
      if (this.slide) this.endSlide();
      if (this.crouched && (P.riding || P.driving || P.seat || P.climbing || this.canStand())) this.crouched = false;
    } else {
      const hs = Math.hypot(P.vel.x, P.vel.z);
      if (pressed && !this.slide && (P.grounded || P.air < 0.12) && hs > this.gait.slide && this.sinceSlide > SLIDE.rest) this.startSlide(hs);
      if (this.slide && !P.grounded && P.air > 0.15) this.endSlide();
      if (!this.slide) {
        if (held) this.crouched = true;
        else if (this.crouched && this.canStand()) this.crouched = false;
      }
    }
    const k = 1 - Math.exp(-12 * dt);
    P.crouch += ((this.crouched || this.slide ? 1 : 0) - P.crouch) * k;
    P.slide += ((this.slide ? 1 : 0) - P.slide) * k;
  }

  touchdown(n) {
    const P = this.P;
    this.landT = 0;
    this.landV = null;
    if (this.rope && (this.held || this.buffer > 0)) this.release(false);
    if (P.riding || P.driving || P.seat || P.swimming || P.climbing || this.mantle || this.rope) return false;
    const nx = n ? n.x : 0, ny = n ? n.y : 1, nz = n ? n.z : 0, d = Math.min(0, P.vel.x * nx + P.vel.y * ny + P.vel.z * nz);
    let vx = P.vel.x - d * nx, vz = P.vel.z - d * nz, hs = Math.hypot(vx, vz);
    if (hs > CROUCH_SPEED) {
      const k = (hs + Math.min(SLIDE.impact * Math.max(0, -P.vel.y), Math.max(0, SLIDE.cap - hs))) / hs;
      vx *= k;
      vz *= k;
      hs *= k;
    }
    this.landV = { x: vx, z: vz };
    const armed = this.held || this.buffer > 0;
    this.buffer = 0;
    if (!armed) {
      if (!this.fwdIn && !this.sideIn) {
        P.vel.x *= RUN.plant;
        P.vel.z *= RUN.plant;
      }
      return false;
    }
    P.vel.x = vx;
    P.vel.z = vz;
    this.crouched = true;
    this.soft = 0.15;
    if (hs > this.gait.slide) this.startSlide(hs, true);
    return true;
  }

  startSlide(hs, landing) {
    const P = this.P, fresh = Math.min(1, (this.sinceSlide - SLIDE.rest) / SLIDE.recover);
    const kick = Math.min(SLIDE.kick * fresh, Math.max(0, SLIDE.cap - hs)), ux = P.vel.x / hs, uz = P.vel.z / hs;
    P.vel.x += ux * kick;
    P.vel.z += uz * kick;
    this.slide = { t: 0, build: SLIDE.build * fresh };
    this.crouched = true;
    this.sinceSlide = 0;
    if (!landing) P.dipV += 1.6;
    this.playSlide();
  }

  endSlide() {
    this.slide = null;
    this.sinceSlide = 0;
  }

  slideStep(dt, wx, wz, input, n) {
    const P = this.P, S = this.slide;
    S.t += dt;
    let hs = Math.hypot(P.vel.x, P.vel.z);
    let a = Math.atan2(P.vel.x, P.vel.z);
    if (input) {
      const d = Math.atan2(Math.sin(Math.atan2(wx, wz) - a), Math.cos(Math.atan2(wx, wz) - a));
      a += Math.max(-SLIDE.turn * dt, Math.min(SLIDE.turn * dt, d));
    }
    const ux = Math.sin(a), uz = Math.cos(a);
    let acc = S.t < SLIDE.window ? (hs < SLIDE.cap ? S.build : 0) : -SLIDE.friction - SLIDE.drag * hs * hs;
    if (n) acc += SLIDE.slope * n.y * (n.x * ux + n.z * uz);
    hs = Math.max(0, hs + acc * dt);
    P.vel.x = ux * hs;
    P.vel.z = uz * hs;
    P.heading = a;
    this.scrapeClock -= dt;
    if (this.scrapeClock <= 0) {
      this.scrapeClock = 0.05;
      this.playScrape(Math.min(1, hs / 14));
    }
    if (hs < CROUCH_SPEED) this.endSlide();
  }

  hanging() {
    return this.hang > 0 && !this.P.grounded && ((this.kind === 'bike' && !this.done && this.flip < this.goal) || (!this.P.riding && this.tumble.kickT < 0.4));
  }

  attach() {
    const P = this.P;
    if (this.target < 0) return;
    const a = this.anchors, i = this.target;
    const dx = a[i] - P.pos.x, dy = a[i + 1] - P.pos.y - 1.2, dz = a[i + 2] - P.pos.z, L = Math.hypot(dx, dy, dz) || 1;
    this.rope = { i, x: a[i], y: a[i + 1], z: a[i + 2], L, min: Math.max(ROPE_MIN, Math.min(L * ROPE_SHORT, a[i + 1] - heightAt(a[i], a[i + 2]) - 3.5)) };
    if (this.slingUses < SLING_LESSONS) store.set('slingUses', ++this.slingUses);
    P.climbing = false;
    const ux = dx / L, uy = dy / L, uz = dz / L, away = -(P.vel.x * ux + P.vel.y * uy + P.vel.z * uz);
    if (away > 0) P.vel.addScaledVector(_v.set(ux, uy, uz), away);
    P.vel.addScaledVector(_v.set(ux, uy, uz), ZIP * taper(P.vel.length()));
    this.jumps = 1;
    this.free = true;
    this.hang = HANG;
    if (P.grounded) {
      P.vel.y = Math.max(P.vel.y, 8);
      P.grounded = false;
      P.air = 0.2;
    }
    this.cut = false;
    this.groundT = 0;
    this.playThwip();
  }

  release(fling) {
    const P = this.P;
    if (fling && !P.grounded) {
      const hs = Math.hypot(P.vel.x, P.vel.z) || 1, t = taper(P.vel.length()), k = 1 + (FLING - 1 + FLING_FWD / hs) * t;
      P.vel.x *= k;
      P.vel.z *= k;
      P.vel.y = Math.max(P.vel.y, 0) + FLING_UP * t;
      this.cut = false;
      this.playFling();
    }
    if (!P.grounded) this.tumble.release(P.vel.length());
    this.jumps = 1;
    this.free = true;
    this.rope = null;
  }

  swing(dt) {
    const P = this.P, R = this.rope;
    if (P.grounded) this.groundT += dt;
    else this.groundT = 0;
    if (this.groundT > 0.4 || Math.hypot(P.pos.x - R.x, P.pos.z - R.z) > R.L + 20) return this.release(false);
    R.L = Math.max(R.min, R.L - Math.max(REEL, (R.L - R.min) * 5) * dt);
    const dx = P.pos.x - R.x, dy = P.pos.y + 1.2 - R.y, dz = P.pos.z - R.z, d = Math.hypot(dx, dy, dz) || 1;
    const ux = dx / d, uy = dy / d, uz = dz / d, excess = d - R.L;
    if (excess > -0.05) {
      const out = P.vel.x * ux + P.vel.y * uy + P.vel.z * uz + Math.min(PULL_MAX, Math.max(0, excess) * PULL) * taper(P.vel.length());
      if (out > 0) {
        P.vel.x -= ux * out;
        P.vel.y -= uy * out;
        P.vel.z -= uz * out;
      }
    }
  }

  wallJump() {
    const P = this.P, n = this.wallN;
    P.vel.x = n.x * WALL_KICK;
    P.vel.z = n.z * WALL_KICK;
    P.vel.y = WALL_UP;
    P.climbing = false;
    P.grounded = false;
    P.air = 1;
    P.heading = Math.atan2(P.vel.x, P.vel.z);
    this.wallAt = 9;
    this.jumps = 1;
    this.cut = false;
    this.kickT = 0;
    this.puff.burst(P.pos.x - n.x * 0.3, P.pos.y + 0.6, P.pos.z - n.z * 0.3, 12, 0.6);
    this.playKick();
  }

  climbStep(dt, fwdIn, sideIn) {
    const P = this.P, n = this.wallN, L = this.lip;
    let vy = fwdIn > 0 ? CLIMB.up * fwdIn : CLIMB.down * fwdIn;
    if (L && vy > 0) vy = Math.max(0, Math.min(vy, (L.top - CLIMB.lip - P.pos.y) / dt));
    const side = L ? 0 : sideIn * CLIMB.side;
    P.climbSide = side;
    P.vel.set(n.z * side - n.x * CLIMB.press, vy, -n.x * side - n.z * CLIMB.press);
    P.heading = Math.atan2(-n.x, -n.z);
  }

  aim(yaw, up) {
    this.aimYaw = yaw;
    this.aimUp = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, up));
  }

  startRun(nx, nz) {
    const P = this.P, W = WALLRUN, vn = P.vel.x * nx + P.vel.z * nz;
    P.vel.set((P.vel.x - vn * nx) * W.carry, P.vel.y * W.carry, (P.vel.z - vn * nz) * W.carry);
    this.run = { nx, nz, low: 0, up: 0 };
    P.climbing = false;
    this.wasClimbing = false;
    this.lip = null;
    this.jumps = 1;
    this.free = false;
    this.hang = HANG;
    this.cut = false;
    this.facing(P.vel.x, P.vel.z);
    this.ctx.tips?.show('wallrun');
  }

  facing(dx, dz) {
    const P = this.P, R = this.run;
    if (Math.hypot(dx, dz) > 0.15) P.heading = Math.atan2(dx, dz);
    else {
      const along = Math.sin(P.heading) * -R.nz + Math.cos(P.heading) * R.nx;
      P.heading = Math.atan2(along >= 0 ? -R.nz : R.nz, along >= 0 ? R.nx : -R.nx);
    }
    P.wallrun = Math.cos(P.heading) * R.nx - Math.sin(P.heading) * R.nz > 0 ? 1 : -1;
  }

  runStep(dt) {
    const P = this.P, R = this.run, W = WALLRUN, nx = R.nx, nz = R.nz;
    const vn = P.vel.x * nx + P.vel.z * nz;
    let dx = P.vel.x - vn * nx, dy = P.vel.y, dz = P.vel.z - vn * nz, s = Math.hypot(dx, dy, dz);
    if (s > 1e-3) {
      dx /= s;
      dy /= s;
      dz /= s;
    } else {
      dx = Math.sin(P.heading);
      dy = 0;
      dz = Math.cos(P.heading);
    }
    const cu = Math.cos(this.aimUp);
    let ax = -Math.sin(this.aimYaw) * cu, az = -Math.cos(this.aimYaw) * cu;
    const an = ax * nx + az * nz, ay = Math.sin(this.aimUp);
    ax -= an * nx;
    az -= an * nz;
    const al = Math.hypot(ax, ay, az);
    if (al > 0.35) {
      const k = 1 - Math.exp(-W.turn * dt);
      dx += (ax / al - dx) * k;
      dy += (ay / al - dy) * k;
      dz += (az / al - dz) * k;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
    }
    s = Math.max(0, s - W.lift * dy * dt);
    s = s < W.cap ? Math.min(W.cap, s + W.build * dt) : Math.max(W.cap, s - W.over * dt);
    R.up = dy;
    if (s < W.min) {
      R.low += dt;
      if (R.low > W.hold) return this.endRun(1.5);
      P.vel.set(-nx * W.press, -W.slip, -nz * W.press);
      this.facing(0, 0);
      return;
    }
    R.low = 0;
    P.vel.set(dx * s - nx * W.press, dy * s, dz * s - nz * W.press);
    this.facing(dx, dz);
  }

  endRun(push = 0) {
    const P = this.P, R = this.run;
    if (!R) return;
    P.vel.x += R.nx * (WALLRUN.press + push);
    P.vel.z += R.nz * (WALLRUN.press + push);
    this.lastRun = { x: R.nx, z: R.nz };
    this.runAgain = WALLRUN.again;
    this.run = null;
    P.wallrun = 0;
  }

  runJump() {
    const P = this.P, R = this.run, W = WALLRUN;
    const vn = P.vel.x * R.nx + P.vel.z * R.nz, vx = P.vel.x - vn * R.nx, vy = P.vel.y, vz = P.vel.z - vn * R.nz;
    const s = Math.hypot(vx, vy, vz), k = s > 1e-3 ? (s + W.boost) / s : 0;
    this.endRun();
    P.vel.set(vx * k + R.nx * W.kick, vy * k + W.up, vz * k + R.nz * W.kick);
    P.grounded = false;
    P.air = 1;
    this.wallAt = 9;
    this.regrab = 0.4;
    this.jumps = 1;
    this.cut = false;
    this.kickT = 0;
    this.puff.burst(P.pos.x - R.nx * 0.3, P.pos.y + 0.6, P.pos.z - R.nz * 0.3, 12, 0.6);
    this.playKick();
  }

  swimStep(dt, wx, wz, push, sprint) {
    const P = this.P;
    if (this.mantle) return;
    if (push > 0 && P.pos.y > SWIM.y - 0.4 && !P.diving) {
      const L = this.findLip(wx, wz, SWIM.reach, true);
      if (L) {
        this.pullUp(L);
        this.mantle.dur = SWIM.climb + SWIM.climbPerMetre * (L.top - P.pos.y);
        return;
      }
    }
    const stroke = sprint && push > 0;
    const top = stroke ? this.gait.stroke : this.gait.swim, tx = wx * top * push, tz = wz * top * push;
    const a = 1 - Math.exp(-(Math.hypot(P.vel.x, P.vel.z) > top ? SWIM.drag : SWIM.accel) * dt);
    P.vel.x += (tx - P.vel.x) * a;
    P.vel.z += (tz - P.vel.z) * a;
  }

  letGo() {
    const P = this.P, n = this.wallN;
    P.climbing = false;
    this.wasClimbing = false;
    this.lip = null;
    this.regrab = 0.4;
    P.vel.set(n.x * 1.5, Math.min(0, P.vel.y), n.z * 1.5);
  }

  contact(dt, hit, fwdIn) {
    const P = this.P;
    const was = this.wasClimbing;
    P.climbing = false;
    this.lip = null;
    this.wallAt += dt;
    this.regrab = Math.max(0, this.regrab - dt);
    this.runAgain = Math.max(0, this.runAgain - dt);
    const wall = hit && (hit.b || (hit.shape && hit.shape.k !== 1 && hit.shape.y1 - hit.shape.y0 > 2.5));
    if (P.riding || P.swimming || this.rope || this.mantle || !wall || (was && P.grounded)) {
      if (was && !hit && fwdIn > 0) P.vel.y = Math.max(P.vel.y, 4);
      this.wasClimbing = false;
      this.endRun();
      return;
    }
    const nx = hit.nx, nz = hit.nz, tx = -nz, tz = nx;
    const R = this.run;
    if (R) {
      if (!P.grounded && fwdIn > 0 && nx * R.nx + nz * R.nz > 0.8) {
        R.nx = nx;
        R.nz = nz;
        this.wallN.x = nx;
        this.wallN.z = nz;
        this.wallAt = 0;
        return;
      }
      this.endRun();
    }
    this.wallN.x = nx;
    this.wallN.z = nz;
    this.wallAt = 0;
    const into = -(P.vel.x * nx + P.vel.z * nz), along = P.vel.x * tx + P.vel.z * tz;
    const W = WALLRUN, again = this.runAgain > 0 && this.lastRun && nx * this.lastRun.x + nz * this.lastRun.z > 0.9;
    if (!P.grounded && !was && !again && fwdIn > 0 && Math.hypot(P.vel.x, P.vel.z) > W.enter && into > -0.5 && into < Math.abs(along) * Math.tan(W.angle)) {
      this.startRun(nx, nz);
      return;
    }
    const grab = !P.grounded && !this.regrab && fwdIn > 0 && into > 1.2 && Math.abs(along) < into * 1.3;
    if (was || grab) {
      P.climbing = true;
      this.lip = this.findLip(-nx, -nz);
    } else if (!P.grounded && into > 0.5 && P.vel.y < -5) {
      P.vel.y = -5;
    }
    this.wasClimbing = P.climbing;
  }

  ledge(x, z, lo, hi, terrain) {
    const physics = this.ctx.physics, base = heightAt(x, z);
    const top = physics.groundAt(x, z, hi - STEP, base);
    if ((top === base && !terrain) || top < lo || top > hi) return null;
    let blocked = false;
    physics.query(x, z, x, z, (b) => {
      if (!blocked && b.top > top + STEP && b.m < top + 1.7 && physics.contains(b, x, z) && physics.topAt(b, x, z) > top + STEP) blocked = true;
    });
    const c = physics.colliders;
    c?.query(x, z, x, z, (s) => {
      if (!blocked && c.topAt(s, x, z) > top + STEP && s.y0 < top + 1.7 && c.inside(s, x, z)) blocked = true;
    }, SOLID);
    return blocked ? null : top;
  }

  findLip(dx, dz, reach = LEDGE_REACH, terrain = false) {
    const P = this.P;
    if (this.ctx.indoors()) return null;
    const y = P.pos.y, r = 0.36, nx = P.pos.x + dx * (r + MANTLE.lip[0]), nz = P.pos.z + dz * (r + MANTLE.lip[0]);
    if (this.ctx.physics.groundAt(nx, nz, y + 50, heightAt(nx, nz)) > y + reach) return null;
    let top = null;
    for (const d of MANTLE.lip) {
      const t = this.ledge(P.pos.x + dx * (r + d), P.pos.z + dz * (r + d), y + STEP + 0.05, y + reach, terrain);
      if (t != null && (top == null || t > top)) top = t;
    }
    if (top == null) return null;
    for (const d of MANTLE.land) {
      const x = P.pos.x + dx * (r + d), z = P.pos.z + dz * (r + d), y1 = this.ledge(x, z, top - MANTLE.drop, top + 0.6, terrain);
      if (y1 != null && this.clear(x, y1, z)) return { top, x: P.pos.x + dx * (r + 0.05), z: P.pos.z + dz * (r + 0.05), x1: x, y1, z1: z };
    }
    return null;
  }

  clear(x, y, z) {
    _w.set(x, y + 0.02, z);
    this.ctx.physics.resolve(_w, 0.36, STAND_H);
    return Math.hypot(_w.x - x, _w.z - z) < 1e-3;
  }

  pullUp(L) {
    const P = this.P;
    const apex = Math.max(L.top, L.y1) + MANTLE.clear, reach = Math.hypot(L.x1 - P.pos.x, L.z1 - P.pos.z);
    this.mantle = { t: 0, k: 0, dur: MANTLE.base + MANTLE.perMetre * Math.max(0, apex - P.pos.y) + MANTLE.perReach * Math.max(0, reach - 1), x0: P.pos.x, y0: P.pos.y, z0: P.pos.z, x1: L.x1, y1: L.y1, z1: L.z1, apex };
    P.climbing = false;
    this.wasClimbing = false;
    this.lip = null;
    P.vel.set(0, 0, 0);
    P.heading = Math.atan2(L.x1 - P.pos.x, L.z1 - P.pos.z);
    this.reset();
    this.playMantle();
  }

  hoist(x, y, z, dur) {
    const P = this.P;
    this.mantle = { t: 0, k: 0, dur, x0: P.pos.x, y0: P.pos.y, z0: P.pos.z, x1: x, y1: y, z1: z, apex: Math.max(y, P.pos.y) + MANTLE.clear };
    P.climbing = false;
    P.heading = Math.atan2(x - P.pos.x, z - P.pos.z);
    this.reset();
    this.playMantle();
  }

  mantleStep(dt) {
    const P = this.P, m = this.mantle;
    if (!m) return false;
    if (Math.hypot(P.pos.x - m.x0, P.pos.z - m.z0) > 4) {
      this.mantle = null;
      return false;
    }
    m.t += dt;
    m.k = Math.min(1, m.t / m.dur);
    P.grounded = false;
    P.climbing = false;
    P.air = 0.2;
    if (m.k >= 1) {
      this.mantle = null;
      P.pos.set(m.x1, m.y1 + 0.02, m.z1);
      P.vel.set(0, -1, 0);
      return true;
    }
    const ease = (a, b) => {
      const s = Math.min(1, Math.max(0, (m.k - a) / (b - a)));
      return s * s * (3 - 2 * s);
    };
    const up = ease(0, 0.6), f = ease(0.3, 0.85), dn = ease(0.7, 1);
    const x = m.x0 + (m.x1 - m.x0) * f, y = m.y0 + (m.apex - m.y0) * up + (m.y1 + 0.02 - m.apex) * dn, z = m.z0 + (m.z1 - m.z0) * f;
    P.vel.set((x - P.pos.x) / dt, (y - P.pos.y) / dt, (z - P.pos.z) / dt);
    return true;
  }

  shell(x, z, y) {
    const physics = this.ctx.physics;
    let found = null;
    physics.query(x, z, x, z, (b) => {
      if (!found && !b.open && y + 1.7 > b.m && physics.contains(b, x, z) && y < physics.surfaceAt(b, x, z) - 0.7) found = b;
    });
    return found;
  }

  doorAt(x, z, y) {
    for (const st of this.ctx.interiors.open.values()) {
      for (const d of st.doors) if (Math.hypot(d.x - x, d.z - z) < DOOR_REACH && Math.abs(y - d.y) < 1.5) return true;
    }
    return false;
  }

  exterior(b, x, z) {
    const physics = this.ctx.physics, [cx, cz] = physics.closest(b, x, z);
    const dx = cx - x, dz = cz - z, d = Math.hypot(dx, dz) || 1;
    return [cx + (dx / d) * 1.2, cz + (dz / d) * 1.2];
  }

  guard() {
    if (this.mantle) return;
    const P = this.P, b = this.shell(P.pos.x, P.pos.z, P.pos.y);
    if (!b) {
      if (!this.ctx.interiors.inside) {
        this.indoor = false;
        (this.safe ||= new THREE.Vector3()).copy(P.pos);
      }
      return;
    }
    if (this.indoor || this.ctx.interiors.inside || this.doorAt(P.pos.x, P.pos.z, P.pos.y)) {
      this.indoor = true;
      return;
    }
    if (this.safe && Math.hypot(this.safe.x - P.pos.x, this.safe.z - P.pos.z) < 6) P.pos.copy(this.safe);
    else {
      const [x, z] = this.exterior(b, P.pos.x, P.pos.z);
      P.pos.set(x, this.ctx.physics.groundAt(x, z, P.pos.y, heightAt(x, z)), z);
    }
    P.vel.x = 0;
    P.vel.z = 0;
    P.climbing = false;
    this.rope = null;
    this.mantle = null;
  }

  unstuck() {
    const P = this.P, I = this.ctx.interiors;
    const b = this.shell(P.pos.x, P.pos.z, P.pos.y) || I.inside?.rec;
    const [x, z] = b ? this.exterior(b, P.pos.x, P.pos.z) : [P.pos.x, P.pos.z];
    this.rope = null;
    this.mantle = null;
    this.indoor = false;
    this.reset();
    this.endRun();
    P.climbing = false;
    this.ctx.teleport(x, z);
  }

  trick() {
    const P = this.P;
    if (P.swimming || P.climbing || this.rope || this.stun > 0) return;
    if (P.riding) {
      if (P.grounded) {
        const now = performance.now();
        if (now - this.hintAt > 2500) {
          this.hintAt = now;
          this.say('Get some air first', false, 1100);
        }
        return;
      }
      this.queue('bike');
    } else if (P.grounded) {
      if (this.kind) return;
      this.queue('roll');
      this.rollFrom = Math.min(Math.hypot(P.vel.x, P.vel.z), this.gait.sprint);
      this.rollStep(0);
    } else if (this.tumble.kickT > 0.35) {
      this.tumble.kick(this.fwdIn, this.sideIn);
    }
  }

  rollStep() {
    const P = this.P, G = this.gait, t = this.goal ? Math.min(1, this.flip / this.goal) : 0;
    const s = Math.max(this.rollFrom || 0, G.roll + (G.rollEnd - G.roll) * t);
    P.vel.x = Math.sin(P.heading) * s;
    P.vel.z = Math.cos(P.heading) * s;
  }

  get rolling() {
    return this.kind === 'roll' && !this.done;
  }

  queue(kind) {
    if (!this.kind || this.done) {
      this.kind = kind;
      this.flip = 0;
      this.goal = 0;
      this.done = false;
    }
    if (this.goal - this.flip < TURN * 3) this.goal += TURN;
    this.whooshAt = 0;
  }

  spin(dt, wasGrounded) {
    const P = this.P;
    if (this.trickQueued) {
      this.trickQueued = false;
      this.trick();
    }
    if (this.kind) {
      if (this.kind === 'roll' && !P.grounded && P.air > 0.15) {
        this.tumble.carry(this.flip, SPIN.roll);
        this.reset();
      }
      if (this.kind === 'bike' && !P.riding) this.reset();
    }
    if (this.kind && !this.done) {
      const prev = this.flip;
      this.flip = Math.min(this.goal, this.flip + SPIN[this.kind] * dt);
      if (Math.floor(prev / TURN + 0.3) !== Math.floor(this.flip / TURN + 0.3)) this.playSwish(0.05);
      const landed = P.grounded && !wasGrounded;
      if (this.kind === 'roll') {
        if (this.flip >= this.goal) this.done = true;
      } else if (landed || P.swimming) {
        const rem = this.goal - this.flip;
        if (P.swimming) this.reset();
        else if (rem <= CLEAN) this.done = true;
        else this.bail();
      }
    } else if (this.kind && this.done) {
      this.flip = Math.min(this.goal, this.flip + 22 * dt);
      if (this.flip >= this.goal) this.reset();
    } else if (this.flip !== 0) {
      let f = this.flip % TURN;
      if (f > Math.PI) f -= TURN;
      this.flip = Math.abs(f) < 0.02 ? 0 : f * Math.exp(-14 * dt);
    }
    const want = this.kind && !this.done ? Math.min(1, (this.goal - this.flip) / 0.8) : 0;
    this.tuck += (want - this.tuck) * (1 - Math.exp(-14 * dt));
    if (this.tuck < 0.002) this.tuck = 0;
    this.orient(dt, P.grounded && !wasGrounded);
  }

  orient(dt, landed) {
    const P = this.P, T = this.tumble;
    if (P.riding || P.driving || P.seat || P.swimming || P.climbing || this.mantle) T.settle(dt);
    else if (this.rope) T.rope(dt, P, this.rope);
    else if (!P.grounded) T.air(dt, { vel: P.vel, tuck: this.held, fwdIn: this.fwdIn, sideIn: this.sideIn, impact: this.impact() });
    else {
      if (landed) this.landing(T.land(Math.hypot(P.vel.x, P.vel.z)));
      T.settle(dt);
    }
  }

  impact() {
    const P = this.P, a = GRAVITY * 1.2, vy = P.vel.y;
    const fall = (x, z) => {
      const d = P.pos.y - Math.max(this.ctx.physics.groundAt(x, z, P.pos.y, heightAt(x, z)), WATER_LEVEL);
      return d <= 0 ? 0 : (vy + Math.sqrt(vy * vy + 2 * a * d)) / a;
    };
    const t = fall(P.pos.x, P.pos.z), k = Math.min(t, 1);
    return Math.min(t, fall(P.pos.x + P.vel.x * k, P.pos.z + P.vel.z * k));
  }

  landing(how) {
    const P = this.P;
    if (how === 'clean' || how === 'trick' || this.slide || this.soft > 0) return;
    if (how === 'roll' && !this.kind) {
      this.queue('roll');
      this.rollFrom = Math.min(Math.hypot(P.vel.x, P.vel.z), this.gait.sprint);
      return;
    }
    this.ctx.avatar.land = 1;
    P.dipV += 1.5;
    this.stun = Math.max(this.stun, 0.3);
  }

  reset() {
    this.kind = null;
    this.done = false;
    this.goal = 0;
    this.flip = 0;
  }

  bail() {
    const P = this.P, ctx = this.ctx;
    this.kind = null;
    this.done = false;
    this.goal = 0;
    this.stun = this.soft > 0 ? 0 : 0.8;
    if (P.riding) {
      const vx = P.vel.x, vz = P.vel.z;
      ctx.dismount();
      P.vel.set(vx * 0.35, 3, vz * 0.35);
      this.flip = 0;
    }
    if (!this.soft) {
      ctx.avatar.land = 1;
      P.dipV += 2.5;
    }
    this.playBail();
  }

  stats(dt) {
    const P = this.P, F = this.fun, B = this.bests, live = this.on && !P.driving;
    const warp = F.at && P.pos.distanceTo(F.at) > STAT.warp, mount = P.riding && !F.riding;
    (F.at ||= new THREE.Vector3()).copy(P.pos);
    F.riding = P.riding;
    F.hold = Math.max(0, F.hold - dt);
    F.speedHold = Math.max(0, F.speedHold - dt);
    if (!live || warp || mount || P.grounded || P.swimming || P.climbing || this.mantle || this.wallAt < STAT.wall) {
      if (F.air >= STAT.air) {
        F.last = F.air;
        F.hold = STAT.hold;
      }
      F.air = 0;
    } else {
      if (!F.air) F.airBest = false;
      F.air += dt;
      if (F.air > B.air) {
        B.air = F.air;
        B.airAt = Date.now();
        F.dirty = true;
        if (F.air >= STAT.air) F.airBest = true;
      }
    }
    const v = live && !this.mantle ? P.vel.length() : 0;
    if (v > B.speed) {
      B.speed = v;
      B.speedAt = Date.now();
      F.dirty = true;
      if (v >= STAT.speed) F.speedHold = STAT.hold + STAT.settle;
    }
    if (F.dirty && !F.air && !F.speedHold) this.saveBests();
    const air = !this.on || !F.airBest ? 0 : F.air >= STAT.air ? F.air : F.hold > 0 ? F.last : 0, top = F.speedHold > 0 && F.speedHold <= STAT.hold;
    const shown = (air ? air.toFixed(1) + (F.airBest ? '+' : '') : '') + '|' + (top ? Math.round(B.speed * 3.6) : '');
    if (shown === F.shown) return;
    F.shown = shown;
    this.statEl.classList.toggle('on', shown !== '|');
    if (shown === '|') return;
    const [a, b] = this.statEl.children;
    a.hidden = !air;
    a.classList.toggle('best', F.airBest);
    a.firstChild.textContent = air.toFixed(1) + ' s';
    a.lastChild.textContent = F.airBest ? 'new best airtime' : 'airtime';
    b.hidden = !top;
    b.firstChild.textContent = Math.round(B.speed * 3.6) + ' km/h';
  }

  saveBests() {
    if (!this.fun.dirty) return;
    this.fun.dirty = false;
    saves.set(STAT.key, this.bests);
  }

  say(text, bad, ms) {
    const el = this.toastEl;
    el.textContent = text;
    el.classList.toggle('bad', !!bad);
    el.hidden = false;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    autoclose(el, ms, () => { el.hidden = true; });
  }

  pick(camera) {
    const P = this.P, a = this.anchors;
    this.target = -1;
    if (!this.on || P.riding || (P.driving && !P.driving.scoot) || P.swimming || this.ctx.indoors() || this.ctx.state() !== 'play') return;
    this.slingUses ??= store.get('slingUses', 0);
    camera.getWorldDirection(_v);
    let fx = _v.x, fz = _v.z;
    const hs = Math.hypot(P.vel.x, P.vel.z);
    if (hs > 4) {
      fx += (P.vel.x / hs) * 0.6;
      fz += (P.vel.z / hs) * 0.6;
    }
    const fl = Math.hypot(fx, fz) || 1;
    fx /= fl;
    fz /= fl;
    const px = P.pos.x, py = P.pos.y + 1.2, pz = P.pos.z;
    const cands = [];
    for (let ix = Math.floor((px - REACH) / CELL); ix <= Math.floor((px + REACH) / CELL); ix++) {
      for (let iz = Math.floor((pz - REACH) / CELL); iz <= Math.floor((pz + REACH) / CELL); iz++) {
        const cell = this.grid.get(this.key(ix, iz));
        if (!cell) continue;
        for (const i of cell) {
          if (this.refs.get(i)?.on === false) continue;
          const dx = a[i] - px, dy = a[i + 1] - py, dz = a[i + 2] - pz, h = Math.hypot(dx, dz), d = Math.hypot(h, dy);
          if (d < 7 || d > REACH || dy < 3) continue;
          const ahead = (dx * fx + dz * fz) / Math.max(h, 1e-3);
          if (ahead < 0.4) continue;
          cands.push([ahead * 1.6 + dy / d - Math.abs(d - 22) / 26, i]);
        }
      }
    }
    cands.sort((x, y) => y[0] - x[0]);
    _w.set(px, py, pz);
    for (let k = 0; k < Math.min(4, cands.length); k++) {
      const i = cands[k][1];
      if (this.ctx.physics.segmentBlocked(_w, _v.set(a[i], a[i + 1], a[i + 2])) > 0.9) {
        this.target = i;
        return;
      }
    }
  }

  /** The sling's target for a rope thrown from a Lyme scooter (player/scoot.js), as { i, x, y, z }, or null; counts toward the sling lessons. */
  anchor() {
    const a = this.anchors, i = this.target;
    if (i < 0) return null;
    if (this.slingUses < SLING_LESSONS) store.set('slingUses', ++this.slingUses);
    return { i, x: a[i], y: a[i + 1], z: a[i + 2] };
  }

  update(dt, camera) {
    const P = this.P, now = performance.now();
    if (!this.on && this.rope) this.release(false);
    if (P.driving) this.felt = null;
    const rope = this.rope || P.driving?.scoot?.rope;
    if (!rope && now - this.pickAt > 90) {
      this.pickAt = now;
      this.pick(camera);
    }
    this.puff.update(dt);
    this.stats(dt);
    this.lipHint(camera);
    const a = this.anchors, i = rope ? rope.i : this.target;
    this.ring.visible = i >= 0 && this.on;
    if (this.ring.visible) {
      this.ring.position.set(a[i], a[i + 1], a[i + 2]);
      this.ring.quaternion.copy(camera.quaternion);
      const d = camera.position.distanceTo(this.ring.position);
      this.ring.scale.setScalar(Math.max(0.6, d * 0.03) * (rope ? 0.6 : 1));
      this.ring.material.opacity = rope ? 0.95 : 0.55 + 0.2 * Math.sin(now / 180);
    }
    if (this.slingUses < SLING_LESSONS && this.ring.visible && !rope) this.slingHint(camera);
    else if (this.slingEl && !this.slingEl.hidden) this.slingEl.hidden = true;
    this.line.visible = !!rope;
    if (rope) {
      this.ctx.avatar.hands[1].getWorldPosition(_v);
      const pos = this.line.geometry.attributes.position;
      pos.setXYZ(0, _v.x, _v.y, _v.z);
      pos.setXYZ(1, rope.x, rope.y, rope.z);
      pos.needsUpdate = true;
    }
  }

  slingHint(camera) {
    camera.updateMatrixWorld();
    _v.copy(this.ring.position).applyMatrix4(camera.matrixWorldInverse);
    const side = _v.x < 0 ? 1 : -1;
    _w.copy(_v).applyMatrix4(camera.projectionMatrix);
    if (_w.z < -1 || _w.z > 1 || Math.abs(_w.x) > 1 || Math.abs(_w.y) > 1) {
      if (this.slingEl && !this.slingEl.hidden) this.slingEl.hidden = true;
      return;
    }
    if (!this.slingEl) {
      const el = this.slingEl = document.createElement('kbd');
      el.id = 'sling-hint';
      const label = () => { el.textContent = TOUCH ? 'Hold web' : [...K.bound('swing').map(keyName), 'RMB'].join(' / '); };
      label();
      if (!TOUCH) K.on(label);
      $('hud').append(el);
    }
    _v.x += side * 0.9 * this.ring.scale.x;
    _v.applyMatrix4(camera.projectionMatrix);
    const x = Math.round((_v.x + 1) * innerWidth / 2) + side * 4;
    const y = Math.round(THREE.MathUtils.clamp((1 - _v.y) * innerHeight / 2, 12, innerHeight - 12));
    this.slingEl.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(' + (side < 0 ? '-100%' : '0') + ', -50%)';
    if (this.slingEl.hidden) this.slingEl.hidden = false;
  }

  lipHint(camera) {
    const L = this.lip, el = this.lipEl;
    let show = !!L && this.P.climbing && this.ctx.state() === 'play';
    if (show) {
      _v.set(L.x, L.top + 0.12, L.z).project(camera);
      show = _v.z < 1 && Math.abs(_v.x) < 1 && Math.abs(_v.y) < 1;
    }
    if (el.hidden === show) el.hidden = !show;
    if (!show) return;
    const key = K.hint('jump');
    if (el.key !== key) el.innerHTML = el.key = key;
    el.style.transform = 'translate(' + Math.round(((_v.x + 1) / 2) * innerWidth) + 'px,' + Math.round(((1 - _v.y) / 2) * innerHeight) + 'px) translate(-50%, -100%)';
  }

  pivot(mesh) {
    if (!this.bikeFlip) return;
    _e.set(mesh.rotation.x, mesh.rotation.y, mesh.rotation.z, 'YXZ');
    _q.setFromEuler(_e);
    _v.set(0, 0.85, 0).applyQuaternion(_q);
    mesh.position.x -= _v.x;
    mesh.position.y += 0.85 - _v.y;
    mesh.position.z -= _v.z;
  }

  audio() {
    const s = this.ctx.sound;
    return s.live() ? s : null;
  }

  tone(s, at, f0, f1, gain, decay, type = 'sine', out) {
    const ctx = s.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(f1, at + decay * 0.7);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    o.connect(g).connect(out || s.sfx);
    o.start(at);
    o.stop(at + decay + 0.02);
  }

  /** The double jump's puff and sound at p, shared with the scooter's (player/driving.js hop). */
  doubled(p) {
    this.puff.burst(p.x, p.y, p.z, 16, 0.75);
    this.dblT = 0;
    this.playDouble();
  }

  playDouble() {
    const s = this.audio();
    if (!s) return;
    const t = s.ctx.currentTime, out = s.out(0);
    s.grain(t, { buffer: s.pink, f: 420, sweep: 2200, q: 0.9, gain: 0.2, attack: 0.02, decay: 0.2 }, out);
    this.tone(s, t, 330, 700, 0.05, 0.14, 'triangle', out);
    s.thump(t, 150, 0.06, 0.09, out);
  }

  playSlide() {
    const s = this.audio();
    if (!s) return;
    const t = s.ctx.currentTime, out = s.out(0);
    s.grain(t, { buffer: s.pink, f: 1800, sweep: 600, q: 0.8, gain: 0.16, attack: 0.01, decay: 0.24 }, out);
    s.thump(t, 110, 0.07, 0.1, out);
  }

  playScrape(v) {
    const s = this.audio();
    if (!s || v < 0.05) return;
    const soft = !['pave', 'indoor', 'rock'].includes(this.P.kind);
    s.grain(s.ctx.currentTime, { f: (soft ? 650 : 1500) * (0.85 + Math.random() * 0.3), q: soft ? 0.8 : 1.6, gain: (soft ? 0.05 : 0.04) * v, attack: 0.01, decay: 0.07 }, s.out((Math.random() - 0.5) * 0.2));
  }

  playThwip() {
    const s = this.audio();
    if (!s) return;
    const t = s.ctx.currentTime, out = s.out(0);
    s.grain(t, { f: 4200, sweep: 900, q: 2.2, gain: 0.16, attack: 0.003, decay: 0.13 }, out);
    s.grain(t + 0.01, { buffer: s.pink, f: 1400, sweep: 500, q: 0.8, gain: 0.08, attack: 0.01, decay: 0.16 }, out);
    this.tone(s, t, 1800, 900, 0.02, 0.06, 'sine', out);
  }

  playSwish(gain) {
    const s = this.audio();
    if (!s) return;
    s.grain(s.ctx.currentTime, { buffer: s.pink, f: 700, sweep: 1600, q: 0.7, gain, attack: 0.04, decay: 0.18 }, s.out(0));
  }

  playFling() {
    const s = this.audio();
    if (!s) return;
    const t = s.ctx.currentTime, out = s.out(0);
    s.grain(t, { buffer: s.pink, f: 600, sweep: 2600, q: 0.8, gain: 0.14, attack: 0.02, decay: 0.22 }, out);
    s.thump(t, 95, 0.05, 0.1, out);
  }

  playMantle() {
    const s = this.audio();
    if (!s) return;
    const t = s.ctx.currentTime, out = s.out(0);
    s.grain(t, { buffer: s.pink, type: 'lowpass', f: 1100, q: 0.6, gain: 0.12, attack: 0.006, decay: 0.09 }, out);
    s.thump(t + 0.02, 130, 0.06, 0.08, out);
    s.grain(t + 0.24, { buffer: s.pink, type: 'lowpass', f: 800, q: 0.6, gain: 0.1, attack: 0.01, decay: 0.12 }, out);
  }

  playKick() {
    const s = this.audio();
    if (!s) return;
    const t = s.ctx.currentTime, out = s.out(-this.wallN.x * 0.3);
    s.thump(t, 120, 0.12, 0.12, out);
    s.grain(t, { buffer: s.pink, f: 900, sweep: 2000, q: 0.7, gain: 0.12, attack: 0.01, decay: 0.16 }, out);
  }

  playClean() {
    const s = this.audio();
    if (!s) return;
    const t = s.ctx.currentTime, out = s.out(0);
    this.tone(s, t + 0.03, 784, 784, 0.05, 0.22, 'triangle', out);
    this.tone(s, t + 0.11, 1175, 1175, 0.05, 0.3, 'triangle', out);
  }

  playBail() {
    const s = this.audio();
    if (!s) return;
    const t = s.ctx.currentTime, out = s.out(0);
    s.thump(t, 70, 0.2, 0.3, out);
    s.grain(t, { buffer: s.pink, type: 'lowpass', f: 700, q: 0.5, gain: 0.25, attack: 0.005, decay: 0.25 }, out);
    s.grain(t + 0.12, { buffer: s.pink, type: 'lowpass', f: 500, q: 0.5, gain: 0.14, attack: 0.005, decay: 0.2 }, out);
  }
}
