import * as THREE from 'three';
import { paintMaterial } from '../../render/paint.js';
import { Splats } from '../../render/decals.js';
import { FOLIAGE } from '../../render/foliage.js';
import { Balls, WorldTrace, GRAVITY, traceTarget } from '../../combat/ballistics.js';
import { ChargeRing } from '../sports/chargering.js';
import { bindings as K } from '../../core/bindings.js';
import { stat } from '../../core/stats.js';
import { BALLFIGHT_OPEN } from '../../core/flags.js';
import { FIGHT, ROUND, CALL, ZONES, RANGE, zoneAt } from './fightdata.js';
import { FightFx, skinMaterial, lookAt, HELD_BALL } from './fightlook.js';
import { FightSfx } from './fightsfx.js';
import { FightHud, peerStack, setStack } from './fighthud.js';
import { FightRound } from './fightround.js';
import { Podium } from './podium.js';

// The seasonal ball fight, client side. Walk into a zone (fightdata.js) and the prompt offers the fight; P joins or
// leaves (the region, server/fight.js, decides). A fight is always seen in first person (the camera rig forces it
// while `active`, so the player's own view comes back on leaving). Left click throws at once, a fast nearly flat ball
// with a streak in the season's colour, at most one every FIGHT.cadence s; right click swings at arm's length. Five
// charges reload on their own; three pips of health come back after a lull. A hit never pushes you: movement stays
// fluid. A knockout shows the first-person knock screen (knockcam.js), then respawns at the zone point the region
// picked. Fighters wear a seasonal rim and show their pips in a stack beside them to anyone near the zone; everyone else sees
// the balls fly past and is never hit. Each zone runs deathmatch rounds (the region keeps them): fightround.js shows
// yours, and when one ends with a winner the podium (podium.js) takes the camera for the results.

/** What a refused Announce in Global says (server/fight.js call). */
const GO_LINES = { gone: 'That call has ended', global: 'Can’t post to Global yet', muted: 'You’re muted', room: 'That fight is in another room', going: 'Already on your way', full: 'Fight is full' };
const CALL_LINES = { cooldown: 'Announce again in {min} min', called: 'Already announced', global: 'Can’t post to Global yet', muted: 'You’re muted', live: 'Round in progress', full: 'Fight is full' };

/** The neutral instance colour (the skin shader colours the ball). */
const WHITE = '#ffffff';
const BALL = 1.8, AIM = RANGE, HAND = new THREE.Vector3(-0.28, 1.45, 0.25), UP = new THREE.Vector3(0, 1, 0);
const AWAY = new Set(['ride', 'sit', 'drive', 'study']);
const vec = (p) => new THREE.Vector3(p[0], p[1], p[2]);
const arr = (v) => [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)];
const finite = (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const proj = new THREE.Vector3(), side = new THREE.Vector3();
/** Where a fighter's pip stack sits: metres to the left of their centre as you see them, and up from their feet. */
const STACK = { side: 0.5, up: 1.2 };

export class BallFight {
  /**
   * ctx: { scene, camera, canvas, cam, player, avatar, physics, buildings, sound, toast, tips, state(), busy(), inside(),
   * look(), teleport(x, z), track({ name, x, z }) (a waypoint), players (avatarOf, hidden), resume() }.
   */
  constructor(ctx) {
    this.ctx = ctx;
    this.camera = ctx.camera;
    this.zone = -1;
    this.near = -1;
    this.time = 0;
    this.selfId = 'local';
    this.net = null;
    this.knockcam = null;
    this.stowed = false;
    this.balls = new Balls(ctx.scene, (m) => skinMaterial(paintMaterial(m)));
    this.heldBall = HELD_BALL;
    this.fx = new FightFx(ctx.scene);
    this.sfx = new FightSfx(ctx.sound);
    this.world = new WorldTrace(ctx);
    this.splats = new Splats(ctx.scene);
    this.ring = new ChargeRing();
    this.charges = new Float64Array(FIGHT.charges);
    this.pips = FIGHT.pips;
    this.base = FIGHT.pips;
    this.hitAt = -1e9;
    this.shield = 0;
    this.hold = 0;
    this.spot = null;
    this.down = false;
    this.lock = 0;
    this.outAt = 0;
    this.inside = 0;
    this.thrownAt = -1e9;
    this.swingAt = -1e9;
    this.shots = 0;
    this.asked = 0;
    this.fighters = new Map();
    this.rimmed = new Set();
    ({ skin: this.skin, weights: this.weights } = lookAt(FOLIAGE.uFoliageYear.value));
    this.buildHud();
    this.round = new FightRound(document.getElementById('hud'), () => this.active && !this.stowed && this.ctx.state() === 'play');
    this.podium = new Podium({ scene: ctx.scene, camera: ctx.camera, avatar: ctx.avatar, selfId: () => this.selfId, look: (id) => (id === this.selfId ? ctx.avatar.look : this.net?.peers?.get(id)?.look) || null });
    this.bindInput();
  }

  /** Warmed in the loader: the podium's and the ball in hand's. */
  get materials() {
    return [...this.podium.materials, this.heldBall];
  }

  get active() {
    return this.zone >= 0;
  }

  /** The zone the player is fighting in, or null. */
  get area() {
    return this.zone >= 0 ? ZONES[this.zone] : null;
  }

  get locked() {
    return Math.max(0, this.lock - this.time);
  }

  /** Announce in Global as the prompt line: fighting, before a round, with room in the zone and not yet announced. */
  get call() {
    if (!BALLFIGHT_OPEN || !this.relay || this.zone < 0 || this.down || !this.round.canCall) return null;
    return { prompt: K.hint('interact') + ' Announce in Global', act: () => this.net.send('bfcall', {}) };
  }

  /** On my way to Global call `id` (net/chat.js openCall): answers why not, or '' once sent. */
  rsvp(id) {
    if (!BALLFIGHT_OPEN || !this.net || this.net.kind !== 'relay') return 'Offline';
    if (!id) return 'No fight call to answer';
    this.net.send('bfgo', { id });
    return '';
  }

  /** Throws held: before the go, through the results, or just back from a knockout. */
  get held() {
    return this.round.ph === 'count' || this.round.ph === 'done' || this.hold > this.time;
  }

  /** The join line while standing in a zone and not yet fighting. */
  get prompt() {
    if (!BALLFIGHT_OPEN || this.zone >= 0 || this.near < 0 || this.ctx.player.driving) return '';
    return K.hint('fight') + ' Join ' + this.skin.name + ' fight';
  }

  /** Every zone for the maps, tinted the season's rim; the one you fight in is left out (the maps grey around it instead). */
  zones() {
    if (!BALLFIGHT_OPEN) return [];
    const key = this.zone + this.skin.id;
    if (this.mapKey !== key) {
      this.mapKey = key;
      this.mapZones = ZONES.filter((z, i) => i !== this.zone).map((z) => ({ x: z.x, z: z.z, r: z.r, name: z.name, tint: this.skin.rim }));
    }
    return this.mapZones;
  }

  buildHud() {
    const edge = document.createElement('div');
    edge.id = 'bf-edge';
    const cross = document.createElement('div');
    cross.id = 'bf-cross';
    cross.hidden = true;
    const out = document.createElement('div');
    out.id = 'bf-out';
    out.className = 'ui-hudtext ui-count';
    out.hidden = true;
    out.innerHTML = '<span>Back to the fight</span><b></b>';
    const tags = document.createElement('div');
    tags.id = 'bf-tags';
    const hud = document.getElementById('hud');
    hud.append(edge, cross, out);
    this.hud = new FightHud(hud);
    document.body.insertBefore(tags, hud);
    this.el = { edge, cross, tags, out, count: out.querySelector('b'), pool: [] };
    this.hudKey = '';
  }

  bindInput() {
    if (!BALLFIGHT_OPEN) return;
    const canvas = this.ctx.canvas;
    const live = () => !this.stowed && this.ctx.state() === 'play' && !this.knockcam?.active;
    addEventListener('keydown', (e) => {
      if (isTyping(e) || e.repeat || !live()) return;
      if (K.is(e, 'fight')) this.toggle();
    });
    canvas.addEventListener('mousedown', (e) => {
      if (this.zone < 0 || !live()) return;
      if (e.button === 0) this.throw();
      if (e.button === 2) this.swing();
    });
    canvas.addEventListener('contextmenu', (e) => { if (this.zone >= 0) e.preventDefault(); });
  }

  /** P: joins the fight of the zone you stand in, or leaves (refused inside the exit lock). */
  toggle() {
    const { ctx } = this;
    if (this.zone >= 0) {
      if (this.down) return false;
      if (this.locked > 0) {
        ctx.toast('Leave in ' + Math.ceil(this.locked) + ' s', 1400);
        return false;
      }
      if (this.relay) this.net.send('bf', { on: 0 });
      else this.exit();
      return true;
    }
    if (this.near < 0 || ctx.player.driving || ctx.busy?.()) return false;
    if (this.relay) {
      this.net.send('bf', { on: 1 });
      this.asked = this.time;
    } else this.enter(this.near);
    return true;
  }

  get relay() {
    return this.net?.kind === 'relay';
  }

  enter(zone) {
    this.zone = zone;
    this.pips = this.base = FIGHT.pips;
    this.hitAt = -1e9;
    this.charges.fill(0);
    this.shield = this.hold = this.lock = this.outAt = 0;
    this.spot = null;
    this.down = false;
    this.inside = 0;
    this.el.cross.hidden = false;
    this.hud.show(true);
    this.ctx.avatar.rim(this.skin.rim, 0.55);
    stat('ballfight.join');
    this.ctx.tips?.show('fightzone');
  }

  exit(why) {
    this.zone = -1;
    this.el.cross.hidden = true;
    this.spot = null;
    this.hud.show(false);
    this.round.clear();
    this.el.out.hidden = true;
    this.ctx.avatar.rim(this.skin.rim, 0);
    if (why === 'out') this.ctx.toast('Out of the fight', 1800);
  }

  /** A charge ready now, or -1. */
  ready() {
    for (let i = 0; i < this.charges.length; i++) if (this.charges[i] <= this.time) return i;
    return -1;
  }

  /** Where the ball leaves the hand. */
  hand(out = new THREE.Vector3()) {
    const P = this.ctx.player, h = P.heading;
    out.copy(HAND).applyAxisAngle(UP, h).add(P.pos);
    return out;
  }

  /** Left click: throws one ready charge at once toward what the crosshair is over, compensating the small drop. */
  throw() {
    if (this.down || this.zone < 0 || this.time - this.thrownAt < FIGHT.cadence || this.held) return;
    const i = this.ready();
    if (i < 0) {
      this.hud.empty();
      return;
    }
    const { camera, player: P } = this.ctx;
    this.charges[i] = this.time + FIGHT.reload;
    this.thrownAt = this.time;
    this.shield = 0;
    this.lock = this.time + FIGHT.exitLock;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const chest = new THREE.Vector3(P.pos.x, P.pos.y + 1.4, P.pos.z);
    const eye = camera.position.clone().addScaledVector(dir, Math.max(0, chest.clone().sub(camera.position).dot(dir)));
    const hit = this.aimed(eye, eye.clone().addScaledVector(dir, AIM));
    const aim = hit ? hit.point : eye.clone().addScaledVector(dir, AIM);
    const from = this.hand();
    const speed = FIGHT.speed, g = FIGHT.gravity;
    const base = aim.clone().sub(from);
    const dist = base.length();
    base.divideScalar(dist || 1);
    const vel = base.multiplyScalar(speed);
    vel.y += 0.5 * GRAVITY * g * (dist / speed);
    const id = this.selfId + ':' + ++this.shots;
    this.balls.spawn({ id, shot: id, shooter: this.selfId, local: true, pos: from.clone(), vel, color: WHITE, tint: this.skin.ball, g, drag: 0, size: BALL, life: FIGHT.life });
    this.net?.send('shot', { id, o: arr(from), dir: arr(vel.clone().normalize()) });
    this.ctx.avatar.throwBall();
    this.whoosh(from, 1);
  }

  /** Right mouse: a bonk with the ball in hand at the first fighter within FIGHT.reach in front. */
  swing() {
    if (this.down || this.held || this.time - this.swingAt < 0.45) return;
    this.swingAt = this.time;
    const { camera, player: P } = this.ctx;
    const id = this.selfId + ':' + ++this.shots;
    this.net?.send('shot', { id, swing: 1 });
    this.ctx.avatar.throwBall('swing');
    this.lock = this.time + FIGHT.exitLock;
    this.shield = 0;
    const eye = new THREE.Vector3(P.pos.x, P.pos.y + 1.4, P.pos.z), dir = camera.getWorldDirection(new THREE.Vector3());
    let best = null, bd = Infinity;
    for (const [tid, f] of this.fighters) {
      if (f.zone !== this.zone || f.down || f.shield > this.time) continue;
      const a = this.players?.avatarOf?.(tid);
      if (!a) continue;
      const to = a.root.position.clone().add(new THREE.Vector3(0, 1.1, 0)).sub(eye);
      const d = to.length();
      if (d > FIGHT.reach + 0.4 || d > bd || to.normalize().dot(dir) < 0.35) continue;
      best = tid;
      bd = d;
    }
    if (!best) return;
    const a = this.players.avatarOf(best), point = a.root.position.clone().add(new THREE.Vector3(0, 1.2, 0));
    this.net?.send('hit', { target: best, shot: id, point: arr(point), dir: arr(dir) });
    this.sfx.hit(this.skin.id, 0.8, 0);
  }

  attachNet(net, players = null) {
    this.net = net;
    this.players = players;
    this.selfId = net.selfId;
    if (!BALLFIGHT_OPEN) return this;
    const vouched = (d) => this.net?.kind !== 'relay' || d?.v === 1;
    net.on('up', () => {
      this.fighters.clear();
      this.podium.hide();
      if (this.zone >= 0) this.exit();
    });
    net.on('bf', (d, from) => {
      if (!d || !vouched(d)) return;
      if (Array.isArray(d.list)) {
        for (const [id, zone, pips] of d.list) if (typeof id === 'string') this.fighters.set(id, this.fighter(zone, pips));
        return;
      }
      if (d.from) {
        if (d.on) this.fighters.set(d.from, this.fighter(d.zone, FIGHT.pips));
        else this.dropFighter(d.from);
        return;
      }
      if (from) return;
      if (d.lock > 0) this.lock = Math.max(this.lock, this.time + d.lock / 1000);
      if (d.on && this.zone < 0) this.enter(d.zone);
      else if (!d.on && this.zone >= 0) this.exit(d.why);
      else if (!d.on && d.why === 'cooldown') this.ctx.toast('Rejoin in ' + Math.ceil((d.wait || 0) / 1000) + ' s', 1400);
      else if (d.on && d.why === 'lock') this.ctx.toast('Leave in ' + Math.ceil(this.locked) + ' s', 1400);
    });
    net.on('bfr', (d, from) => {
      if (!d || from || !vouched(d) || !Number.isInteger(d.zone)) return;
      if (Number.isSafeInteger(d.paid)) return this.podium.paid(d.paid);
      this.onRound(d);
    });
    net.on('bfpos', (d, from) => {
      if (!d || from || !vouched(d) || d.zone !== this.zone || !finite(d.at)) return;
      this.takeSpot(d.at);
    });
    net.on('bfcall', (d, from) => {
      if (!d || from || !vouched(d)) return;
      if (d.ok || d.why === 'called') this.round.announced(d.ok ? CALL.zoneMs : d.wait || 0);
      const min = Math.max(1, Math.ceil((d.wait || 0) / 60000));
      const line = d.ok ? '' : CALL_LINES[d.why]?.replace('{min}', min) ?? 'Can’t announce now';
      if (line) this.ctx.toast(line, 1800);
    });
    net.on('bfgo', (d, from) => {
      if (!d || from || !vouched(d)) return;
      const place = ZONES[d.z];
      if (d.ok && place && this.zone !== d.z && this.near !== d.z) this.ctx.track?.({ name: place.name, x: place.x, z: place.z });
      const line = d.ok || d.why === 'wait' || d.why === 'self' ? '' : GO_LINES[d.why] ?? 'Can’t answer now';
      if (line) this.ctx.toast(line, 1800);
    });
    net.on('shot', (d) => {
      if (!d || d.from === this.selfId || !vouched(d)) return;
      if (d.swing) return this.players?.avatarOf?.(d.from)?.throwBall('swing');
      if (!finite(d.o) || !finite(d.dir)) return;
      const vel = vec(d.dir).normalize().multiplyScalar(FIGHT.speed);
      this.players?.avatarOf?.(d.from)?.throwBall();
      this.balls.spawn({ id: d.id, shot: d.id, shooter: d.from, pos: vec(d.o), vel, color: WHITE, tint: this.skin.ball, g: FIGHT.gravity, drag: 0, size: BALL, life: FIGHT.life });
      this.whoosh(vec(d.o), 0.7);
    });
    net.on('hit', (d) => {
      if (!d || !vouched(d) || typeof d.target !== 'string') return;
      this.balls.remove((b) => b.id === d.shot);
      const self = d.target === this.selfId;
      const avatar = self ? this.ctx.avatar : this.players?.avatarOf?.(d.target);
      if (avatar && finite(d.point) && finite(d.dir)) {
        const point = vec(d.point), dir = vec(d.dir).normalize();
        const rest = avatar.ray(point.clone().addScaledVector(dir, -0.6), point.clone().addScaledVector(dir, 0.6))?.rest;
        if (rest) avatar.paint(rest, this.skin.mark, BALL * 0.6, FIGHT.markLife);
        this.impactSound(point, 0.9);
        this.fx.burst(point, dir.clone().negate(), this.weights);
      }
      const pips = Number.isFinite(d.pips) ? d.pips : null;
      if (self) {
        if (pips != null) this.hurt(pips);
        return;
      }
      const f = this.fighters.get(d.target);
      if (f && pips != null) Object.assign(f, { pips, base: pips, hitAt: this.time });
      if (d.from === this.selfId) this.confirm();
    });
    net.on('out', (d) => {
      if (!d || !vouched(d)) return;
      if (d.from === this.selfId) {
        if (this.zone >= 0 && !this.down) this.knockOut(d.by, finite(d.at) ? d.at : null);
        return;
      }
      const f = this.fighters.get(d.from);
      if (f) Object.assign(f, { down: true, pips: 0 });
      this.players?.avatarOf?.(d.from)?.flop(null);
      if (d.by === this.selfId) {
        stat('ballfight.out');
        this.hud.ko(d.name);
        this.ring.tick(true);
      }
    });
    net.on('spawn', (d) => {
      if (!d || d.from === this.selfId || !vouched(d)) return;
      const f = this.fighters.get(d.from);
      if (f) Object.assign(f, { down: false, pips: FIGHT.pips, base: FIGHT.pips, hitAt: -1e9, shield: this.time + (Number(d.ms) || 0) / 1000 });
      const avatar = this.players?.avatarOf?.(d.from);
      if (avatar) this.fx.puff(avatar.root.position, this.weights);
      avatar?.unflop();
    });
    return this;
  }

  /** The region's word on a zone's round: a start refills everyone where they stand, and an end with a winner raises the podium. */
  onRound(d) {
    const prev = this.round.zone === d.zone ? this.round.ph : '';
    this.round.set(d, this.zone, this.selfId, this.time);
    if (d.ph === 'live' && prev === 'count' && d.zone === this.zone) {
      if (!this.down) {
        this.pips = this.base = FIGHT.pips;
        this.hitAt = -1e9;
        this.charges.fill(0);
        this.shield = this.time + ROUND.shield;
      }
      for (const f of this.fighters.values()) if (f.zone === d.zone && !f.down) Object.assign(f, { pips: FIGHT.pips, base: FIGHT.pips, hitAt: -1e9, shield: this.time + ROUND.shield });
    }
    if (d.ph !== 'done') return this.podium.hide();
    if (this.podium.active || d.why === 'empty') return;
    const top = (Array.isArray(d.board) ? d.board : []).filter((r) => Array.isArray(r) && r[4] > 0).sort((a, b) => a[4] - b[4]).map(([id, name, kos]) => ({ id, name: String(name).slice(0, 24), kos: kos | 0 }));
    this.podium.show(d.zone, this.skin.id, top, top.length >= 2, Number(d.left) || ROUND.results * 1000);
  }

  fighter(zone, pips) {
    return { zone: Number(zone), pips: Number.isFinite(pips) ? pips : FIGHT.pips, base: Number.isFinite(pips) ? pips : FIGHT.pips, hitAt: -1e9, shield: 0, down: false };
  }

  dropFighter(id) {
    const f = this.fighters.get(id);
    if (!f) return;
    this.fighters.delete(id);
    if (f.down) this.players?.avatarOf?.(id)?.unflop();
  }

  /** Pips as the region counts them, regenerating on the same clock: one FIGHT.regenAfter s after the last hit, then one every FIGHT.regenEvery s. */
  regen(f) {
    const since = this.time - f.hitAt;
    if (since < FIGHT.regenAfter || f.base >= FIGHT.pips) return f.base;
    return Math.min(FIGHT.pips, f.base + 1 + Math.floor((since - FIGHT.regenAfter) / FIGHT.regenEvery));
  }

  /** How far the next pip is on its way back (0 to 1): from the hit to the first regen, then one regen interval each. */
  regenShare(pips) {
    if (pips >= FIGHT.pips || this.down) return 0;
    const since = this.time - this.hitAt;
    if (since < FIGHT.regenAfter) return since / FIGHT.regenAfter;
    return ((since - FIGHT.regenAfter) % FIGHT.regenEvery) / FIGHT.regenEvery;
  }

  /** Hit: the region's pip count, a flash on the lost pip and the season's tint at the screen edge; no push, so movement stays fluid. */
  hurt(pips) {
    if (this.down) return;
    this.base = this.pips = pips;
    this.hitAt = this.time;
    this.lock = this.time + FIGHT.exitLock;
    this.hud.lost(pips);
    const e = this.el.edge;
    e.style.setProperty('--bf-tint', this.skin.rim);
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
    this.sfx.hit(this.skin.id, 1, 0);
  }

  /** Knocked out: the body flops and the knock screen runs, then comeBack() respawns at `at`. */
  knockOut(by, at) {
    this.down = true;
    this.spawnAt = at;
    this.ctx.avatar.flop(null);
    if (!this.knockcam?.knock(by)) this.comeBack();
  }

  comeBack() {
    if (!this.down) return;
    this.down = false;
    this.ctx.avatar.unflop();
    const at = this.spawnAt;
    if (at) this.ctx.teleport(at[0], at[2]);
    this.net?.send('spawn', {});
    this.shield = this.hold = this.time + FIGHT.shield;
    this.pips = this.base = FIGHT.pips;
    this.hitAt = -1e9;
    this.charges.fill(0);
  }

  /** The countdown: on your start spot facing the middle of the zone, held there until the go. */
  takeSpot(at) {
    const { player: P, cam } = this.ctx, z = this.area;
    this.spot = at;
    this.ctx.teleport?.(at[0], at[2]);
    if (!z) return;
    P.heading = Math.atan2(z.x - at[0], z.z - at[2]);
    if (cam) cam.yaw = P.heading + Math.PI;
  }

  /** Your ball landed: the ticks around the ring flash. */
  confirm() {
    this.sfx.hit(this.skin.id, 0.5, 0);
    this.ring.tick(false);
  }

  whoosh(at, k) {
    const d = at.distanceTo(this.camera.position);
    if (d < 40) this.sfx.whoosh(Math.max(0.05, 1 - d / 40), k);
  }

  impactSound(point, volume) {
    const cam = this.camera;
    const d = point.distanceTo(cam.position);
    if (d > 60) return;
    const to = point.clone().sub(cam.position).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    this.sfx.hit(this.skin.id, volume * Math.max(0.05, 1 - d / 60), Math.max(-1, Math.min(1, to.dot(right))));
  }

  /** Where a to b first meets a fighter's body: the mesh, or failing that FIGHT.body m around them, so a ball that grazes counts. */
  body(avatar, a, b) {
    const near = traceTarget(a, b, { position: avatar.root.position, radius: FIGHT.body, height: FIGHT.height });
    return near && (avatar.ray(a, b) || near);
  }

  /** What the crosshair is over, fighters in your zone included, so the ball from the hand converges on them and not on what stands behind. */
  aimed(a, b) {
    let best = this.world.trace(a, b);
    for (const [id, f] of this.fighters) {
      if (f.zone !== this.zone || f.down) continue;
      const avatar = this.players?.avatarOf?.(id);
      const h = avatar && this.body(avatar, a, b);
      if (h && (!best || h.t < best.t)) best = h;
    }
    return best;
  }

  /** A ball's path against the world and the fighters' bodies (a local ball skips the thrower and only meets fighters in its zone). */
  traceBall(ball, a, b) {
    let best = this.world.trace(a, b);
    const test = (avatar, id) => {
      const h = this.body(avatar, a, b);
      if (!h || (best && h.t >= best.t)) return;
      h.kind = 'target';
      h.id = id;
      best = h;
    };
    for (const [id, f] of this.fighters) {
      if (id === ball.shooter || f.down) continue;
      if (ball.local && (f.zone !== this.zone || f.shield > this.time)) continue;
      const avatar = this.players?.avatarOf?.(id);
      if (avatar) test(avatar, id);
    }
    if (!ball.local && this.zone >= 0 && !this.down && ball.shooter !== this.selfId) test(this.ctx.avatar, this.selfId);
    return best;
  }

  impact(ball, hit) {
    const { point, normal, kind } = hit;
    this.impactSound(point, kind === 'water' ? 0.5 : 0.9);
    this.fx.burst(point, normal || UP, this.weights);
    if (kind === 'water') return;
    if (kind !== 'target') {
      this.splats.add(point, normal, this.skin.mark, (0.7 + Math.random() * 0.4) * BALL * 0.6, { along: ball.vel, frame: hit.shape?.d?.frame, life: FIGHT.markLife });
      return;
    }
    if (!ball.local || hit.id === this.selfId) return;
    this.net?.send('hit', { target: hit.id, shot: ball.id, point: arr(point), dir: arr(ball.vel.clone().normalize()) });
  }

  /** Whether the player is somewhere that counts as outside the zone: off it, in an interior (unless FIGHT.interiorsInBounds), riding, seated or driving. */
  outside() {
    const P = this.ctx.player, z = this.area;
    return !z || (this.inside && !FIGHT.interiorsInBounds) || P.driving || P.riding || P.seat || zoneAt(P.pos.x, P.pos.z) !== this.zone;
  }

  update(dt, light = 1, alpha = 1) {
    this.time += dt;
    const { player: P, cam } = this.ctx;
    ({ skin: this.skin, weights: this.weights } = lookAt(FOLIAGE.uFoliageYear.value));
    this.fx.update(dt);
    this.near = BALLFIGHT_OPEN ? zoneAt(P.pos.x, P.pos.z) : -1;
    if (this.prompt && this.ctx.state() === 'play') this.ctx.tips?.show('fightjoin');
    if (this.zone >= 0) {
      const inside = this.ctx.inside?.() ? 1 : 0;
      if (inside !== this.inside) {
        this.inside = inside;
        this.net?.send('bf', { inside });
      }
      if (!this.relay && this.near !== this.zone && !this.down && this.outAt && this.time - this.outAt > FIGHT.outside) this.exit('out');
      const out = !this.down && this.outside();
      if (out && !this.outAt) this.outAt = this.time;
      else if (!out) this.outAt = 0;
      if (this.spot && this.round.ph !== 'count') this.spot = null;
      if (this.spot) {
        P.pos.x = this.spot[0];
        P.pos.z = this.spot[2];
        P.vel.x = P.vel.z = 0;
      }
      if (!this.relay) this.pips = this.regen(this);
      else this.pips = this.regen({ base: this.base, hitAt: this.hitAt });
      this.ctx.avatar.rim(this.skin.rim, this.shield > this.time ? 0.35 + 0.35 * Math.sin(this.time * Math.PI * 4) : 0.55);
      this.updateHud();
    }
    this.ctx.avatar.holdBall(this.zone >= 0 && !this.down ? this.heldBall : null, this.ready() >= 0);
    this.ring.update(dt);
    this.hud.update(dt);
    this.round.update(this.time);
    this.podium.update(dt);
    this.updatePeers();
    this.balls.draw(alpha);
    this.splats.update(0.35 + 0.65 * light);
    void cam;
  }

  updateHud() {
    const left = this.outAt ? Math.max(0, Math.ceil(FIGHT.outside - (this.time - this.outAt))) : 0;
    const shield = this.shield > this.time;
    this.el.cross.classList.toggle('held', this.held);
    this.hud.draw(this.pips, this.regenShare(this.pips), Array.from(this.charges, (t) => Math.min(1, Math.max(0, 1 - (t - this.time) / FIGHT.reload))), shield);
    const key = left + '|' + shield;
    if (key === this.hudKey) return;
    this.hudKey = key;
    this.el.out.hidden = !left;
    if (this.el.count.textContent === String(left || '')) return;
    this.el.count.textContent = left || '';
    if (!left) return;
    this.el.count.classList.remove('tick');
    void this.el.count.offsetWidth;
    this.el.count.classList.add('tick');
  }

  /** Fighters' rims and the vertical pip stack beside each one's chest, on their left as you see them, shown to anyone within their zone's radius plus FIGHT.labelReach. */
  updatePeers() {
    const P = this.ctx.player.pos, cam = this.camera, W = innerWidth, H = innerHeight, pool = this.el.pool;
    let used = 0;
    const seen = new Set();
    for (const [id, f] of this.fighters) {
      const z = ZONES[f.zone];
      const avatar = this.players?.avatarOf?.(id);
      if (!z || !avatar) continue;
      f.pips = f.down ? 0 : this.regen(f);
      const shielded = f.shield > this.time;
      avatar.rim(this.skin.rim, shielded ? 0.35 + 0.35 * Math.sin(this.time * Math.PI * 4) : 0.55);
      avatar.holdBall(f.down ? null : this.heldBall);
      seen.add(id);
      if (Math.hypot(P.x - z.x, P.z - z.z) > z.r + FIGHT.labelReach || f.down || this.ctx.state() !== 'play') continue;
      side.setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(-STACK.side);
      proj.copy(avatar.root.position).add(side).y += STACK.up;
      proj.project(cam);
      if (proj.z > 1 || Math.abs(proj.x) > 1.05 || Math.abs(proj.y) > 1.05) continue;
      if (used === pool.length) {
        const el = peerStack();
        this.el.tags.appendChild(el);
        pool.push({ el, key: '' });
      }
      const slot = pool[used++];
      const regen = f.pips < FIGHT.pips;
      const key = f.pips + (shielded ? 's' : '') + (regen ? 'r' : '');
      if (slot.key !== key) {
        slot.key = key;
        setStack(slot.el, f.pips, shielded, regen);
      }
      slot.el.style.display = 'flex';
      slot.el.style.transform = 'translate(' + (((proj.x + 1) / 2) * W).toFixed(1) + 'px,' + (((1 - proj.y) / 2) * H).toFixed(1) + 'px) translate(-100%,-50%)';
    }
    for (let i = used; i < pool.length; i++) pool[i].el.style.display = 'none';
    for (const id of this.rimmed) {
      if (seen.has(id)) continue;
      const avatar = this.players?.avatarOf?.(id);
      avatar?.rim(this.skin.rim, 0);
      avatar?.holdBall(null);
    }
    this.rimmed = seen;
  }

  /** One fixed physics step for the balls in flight. */
  physics(dt) {
    this.balls.step(dt, (ball, a, b) => this.traceBall(ball, a, b), (ball, hit) => this.impact(ball, hit));
  }
}
