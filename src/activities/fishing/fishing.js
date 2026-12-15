import * as THREE from 'three';
import { heightAt, WATER_LEVEL } from '../../world/terrain.js';
import { paintMaterial, readable } from '../../render/paint.js';
import { pointInRing } from '../../world/physics.js';
import { isClear } from '../../world/clear.js';
import { PHASES, BY_ID, LOOT, PREDATORS, TEMPERS, AMBUSH, catchOf, lengthOf, namedLoss, noCommons, seeded, newFight, stepFight, starsOf, TIER_COLORS } from './fishloot.js';
import { LootModels, CatchView } from './fishmodels.js';
import { ROD_LEN, rodGeometry, rodLook, lureGeometry } from './rodmodel.js';
import { ROD, RODS } from './roddata.js';
import { drawRank, masteryRequest } from './masteryclient.js';
import { drawWindow } from './mastery.js';
import { QuickSwap } from '../../ui/kit/quickswap.js';
import { FindCard } from '../../ui/kit/findcard.js';
import { catchFind, catchPrice, gradeLine } from './catchfind.js';
import { rodCard, rodPicker } from './rodcard.js';
import { dialog } from '../../ui/kit/overlay.js';
import { fishHud, paintTackle, paintReel, streakChip, paintStreak, RAIL_FISH } from './fishhud.js';
import { Studio } from '../../render/studio.js';
import { TOUCH } from '../../core/quality.js';
import { FishBook } from './fishbook.js';
import { Coast, isSea } from './coast.js';
import { PONDS, ZONES } from './fishzones.js';
import { SNAG, CAST_LEAD, castHeld, sitOf, snagAt, biteAt, rhythmOf, fullHand, freeMs } from './tackle.js';
import { FrenzyView } from './frenzyview.js';
import { BirdPiles } from './birdpile.js';
import { DEPTH, SPOOL, DROP_END, spoolOf, overrunAt, seaOf, bandLabel, dropAnswer, deepChip } from './depth.js';
import { SignBoard } from './signboard.js';
import { FAB, VEILED, FABLED_PHASES, newFabledFight, stepFabled, phaseOf, sweepTo, fabledHint, fabledNotice } from './fabled.js';
import { BOAT_FISH, boatOf, offshoreZone, coastDist, seaAt, rodWhy, deepSea, DEEP_SEA } from './offshore.js';
import { request, fishStreak, askStreak } from '../../net/ledger.js';
import { serverNow, account } from '../../net/account.js';
import { serverClock } from '../../core/realtime.js';
import { YOU } from '../../net/chat.js';
import { LINE } from '../../economy/actions.js';
import { items, room, FULL } from '../../economy/inventory.js';
import { store } from '../../core/store.js';
import { SAFE, within } from '../../world/bounddata.js';
import { money, owns } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc } from '../../core/escape.js';
import { armLook } from '../../player/look.js';
import { icon } from '../../ui/kit/icons.js';
import { PowerMeter, SpoolMeter, pingPong } from '../../ui/kit/meter.js';
import { mapIcon } from '../../ui/maptiles.js';
import { selfAngler, peerAngler, peerLine } from './anglerpose.js';

const GRIP = new THREE.Vector3(-0.17, 1.02, 0.4);
const FP_GRIP = new THREE.Vector3(0.24, -0.3, -0.42);
const HANG = 0.55;
const SHOW = new THREE.Vector3(0.48, 1.62, 0.18);
const PERFECT = 0.95;
const LINE_IN = 2;
/** How near (m) a fishing sign must be to read it. */
const SIGN_REACH = 2.5;
/** The first-time bird pile tip shows within this many m of a live deep-sea frenzy. */
const BIRDS_TIP = 200;
/** A snapped line comes in this many times as fast as a reeled one: nothing on the end drags. */
const SNAP_REEL = 3;
/** The cast's drop marker spans this share of the view's height, whatever the distance or field of view. */
const AIM_SIZE = 0.012;
/** How long a Fabled's breach lasts, and how long it lies at the surface after it is landed, in s. */
const LEAP_FULL = 1.5, RELEASE = 7;
const JUMP_SAID = 1500;
const BUSY = new Set(['charge', 'flight', 'wait', 'bite', 'reel', 'ambush', 'retrieve', 'snag']);
/** A press held longer than this (s) reels in instead of tapping a lure that is worked with taps. */
const TAP_HOLD = 0.2;
/** How fast (1/s) the drawn line's sag eases toward a new state's: slackening, then tightening. */
const SAG_EASE = [5, 10];
/** Working a snag free: sweeps of the view this far (rad) each way, or (braid) this long (s) in the red band. */
const SWEEP = { rad: 0.35, n: 4 }, RIP = 0.9;
const ALERTS = { warn: '!', run: 'Ease off!', breach: 'Let go!', clean: 'Nice!', phase: '', coil: 'Coiling!', unwind: 'Unwound!', tangle: 'Tangled!', ink: 'Ink!', thrash: 'Slack!', slack: 'Nice!', cut: 'Bitten through!', fray: 'Line fraying!' };
/** The alert style each Fabled move takes (fishing.css .fr-alert). */
const ALERT_KIND = { coil: 'warn', unwind: 'clean', tangle: 'run', ink: 'warn', thrash: 'run', slack: 'clean', cut: 'run', fray: 'warn' };
/** How long a reel alert stays (ms) before it shrinks and fades out over ALERT_FADE (--ui-dur-5); a run or breach alert holds until this long after the fish stops pulling. */
const ALERT_HOLD = { warn: 1100, run: 1000, breach: 1000, other: 1700 }, ALERT_FADE = 400;
/** Fight cues tied to a state of the fight: each shows while its state holds and clears ALERT_LIVE ms after it ends. */
const ALERT_WHILE = { warn: (m) => m.warn, run: (m) => m.run > 0, breach: (m) => m.run > 0, coil: (m) => !!m.coil, ink: (m) => m.ink > 0, thrash: (m) => m.thrash > 0 };
const ALERT_LIVE = 150;
/** A hook this soon after a nibble (ms) strikes at the nibble and loses the bait. */
const NIB_TELL = 450;
/** Each Fabled stage's call (fabledCue): the encounter, then Hooked, Sounding, the signature stage, Breach and Final pull, as [wave, notes (Hz), s between notes, volume]. */
const FABLED_CUES = [
  ['sawtooth', [110, 116.5, 110], 0.22, 0.05],
  ['triangle', [220, 330], 0.16, 0.1],
  ['triangle', [392, 293.7, 196], 0.18, 0.1],
  ['sawtooth', [233.1, 220, 311.1], 0.15, 0.06],
  ['triangle', [261.6, 392, 523.3], 0.12, 0.1],
  ['triangle', [392, 493.9, 587.3, 784], 0.11, 0.1],
];
/** The mouse button, plus the Cast / reel key when one is bound. */
const castKeys = () => '<kbd>LMB</kbd>' + (K.bound('cast')[0] ? ' or ' + K.hint('cast') : '');
const isTyping = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

function segDist(x, z, [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

function merge(parts) {
  const pos = [], nor = [], uv = [], col = [];
  for (const [geo, hex] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const c = new THREE.Color(hex || '#ffffff');
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    if (g.attributes.uv) uv.push(...g.attributes.uv.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (uv.length === (pos.length / 3) * 2) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/** An open field guide, as it lies on the sign post's lectern: two pages, a fish sketch on the left, notes on the right. */
function bookTexture() {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 184;
  const g = cv.getContext('2d');
  g.fillStyle = '#4a3020';
  g.fillRect(0, 0, 256, 184);
  g.fillStyle = '#f3ead8';
  g.fillRect(10, 10, 116, 164);
  g.fillRect(130, 10, 116, 164);
  g.fillStyle = 'rgba(59, 42, 26, 0.25)';
  g.fillRect(120, 10, 16, 164);
  g.strokeStyle = '#26304a';
  g.lineWidth = 4;
  g.beginPath();
  g.ellipse(62, 70, 30, 14, 0, 0, Math.PI * 2);
  g.moveTo(92, 70);
  g.lineTo(110, 56);
  g.lineTo(110, 84);
  g.closePath();
  g.stroke();
  g.fillStyle = '#26304a';
  g.beginPath();
  g.arc(44, 66, 3, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#a3a9b6';
  for (let y = 112; y < 164; y += 14) g.fillRect(26, y, y === 154 ? 50 : 84, 3);
  for (let y = 30; y < 164; y += 14) g.fillRect(146, y, (y * 7) % 30 > 15 ? 70 : 88, 3);
  g.fillStyle = '#c8102e';
  g.fillRect(226, 4, 10, 40);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


export class Fishing {
  constructor(ctx) {
    this.ctx = ctx;
    this.equipped = false;
    this.stowed = false;
    this.plant = null;
    this.state = 'off';
    this.zone = null;
    this.t = 0;
    this.time = 0;
    this.power = 0;
    this.tilt = 0.9;
    this.dip = 0;
    this.mouseHeld = false;
    this.keyHeld = false;
    this.touchHeld = false;
    this.sweepKeys = { left: false, right: false };
    this.touchSweep = 0;
    this.pressed = false;
    this.esc = () => this.toggle(false);
    this.held = store.get('fishHeld', 0);
    this.catch = null;
    this.mg = null;
    this.clickClock = 0;
    this.bob = new THREE.Vector3();
    this.land = new THREE.Vector3();
    this.from = new THREE.Vector3();
    this.tip = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.local = new THREE.Object3D();
    this.remote = new Map();
    this.rand = Math.random;
    const seed = new URLSearchParams(location.search).get('fishseed');
    if (seed) this.seed(Number(seed));
    for (const z of PONDS) z.pond = this.findPond(ctx.areas || [], z);
    this.coast = ctx.coast ? new Coast(ctx.coast, ctx.areas || []) : null;
    this.models = new LootModels(ctx.renderer, BY_ID);
    this.models.prime([...LOOT.filter((it) => it.tier === 4 || it.band || PREDATORS.has(it.id)), ...Object.values(FAB)]);
    this.view = new CatchView(this.models, ctx.scene);
    this.book = new FishBook();
    this.frenzies = this.coast ? new FrenzyView({ scene: ctx.scene, models: this.models, player: ctx.player, now: serverNow }) : null;
    this.piles = this.coast ? new BirdPiles({ scene: ctx.scene, player: ctx.player, now: serverNow }) : null;
    this.showUntil = 0;
    this.leap = null;
    this.starterGeo = rodGeometry();
    this.finishes = new Map();
    this.lures = new Map();
    for (const r of RODS) {
      this.rodGeo(r.id);
      this.lureGeo(r.tackle?.lure);
      this.lureGeo(r.tackle?.lure, false);
    }
    this.gear = 'bait';
    this.lines = new Map();
    this.mat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, flatShading: true }));
    this.lineMat = new THREE.LineBasicMaterial({ color: '#23272e', transparent: true, opacity: 0.8 });
    this.rig = this.makeRig(ctx.scene);
    this.rig.line.material = this.myLine = this.lineMat.clone();
    this.fp = new THREE.Group();
    this.fpRod = new THREE.Mesh(this.starterGeo, this.mat);
    this.fpRod.frustumCulled = false;
    this.handMat = new THREE.MeshStandardMaterial({ color: '#e0b48f', roughness: 0.7 });
    this.sleeveMat = new THREE.MeshStandardMaterial({ color: '#002145', roughness: 0.8 });
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.08), this.handMat);
    this.fpRod.add(hand);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.4).translate(0, 0, 0.2), this.sleeveMat);
    sleeve.position.set(0.01, -0.05, 0.03);
    sleeve.rotation.x = 0.35;
    this.fp.add(this.fpRod, sleeve);
    this.fp.visible = false;
    ctx.scene.add(this.fp);
    this.rings = Array.from({ length: 4 }, () => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
      m.visible = false;
      m.userData.life = 0;
      ctx.scene.add(m);
      return m;
    });
    this.aim = new THREE.Mesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }));
    const edge = new THREE.Mesh(new THREE.CircleGeometry(1.35, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#04101a', transparent: true, opacity: 0.45, depthWrite: false, depthTest: false }));
    this.aim.renderOrder = 11;
    edge.renderOrder = 10;
    this.aim.add(edge);
    this.aim.visible = false;
    ctx.scene.add(this.aim);
    this.shade = new THREE.Mesh(new THREE.CircleGeometry(1, 24).scale(1, 0.4, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#04101a', transparent: true, opacity: 0, depthWrite: false }));
    this.shade.visible = false;
    ctx.scene.add(this.shade);
    this.placeSpots();
    this.board = new SignBoard({ player: ctx.player, weather: ctx.weather, book: () => this.book.data, resume: ctx.resume, sound: ctx.sound });
    this.buildHud();
    this.bindInput();
    this.attachNet(ctx.net);
    this.materials = [this.mat, this.signs[1].material, this.lineMat, ...this.models.materials, ...(this.piles?.materials ?? [])];
  }

  seed(n) {
    this.rand = Number.isFinite(n) ? seeded(n) : Math.random;
  }

  makeRig(scene) {
    const rod = new THREE.Mesh(this.starterGeo, this.mat);
    const bobber = new THREE.Mesh(this.lureGeo(null), this.mat);
    const N = 24;
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const line = new THREE.Line(lineGeo, this.lineMat);
    rod.matrixAutoUpdate = false;
    rod.castShadow = true;
    for (const o of [rod, bobber, line]) {
      o.visible = false;
      o.frustumCulled = false;
      scene.add(o);
    }
    return { rod, bobber, line, N, sag: 0.05 };
  }

  findPond(areas, zone) {
    const rings = [], mx = (zone.a[0] + zone.b[0]) / 2, mz = (zone.a[1] + zone.b[1]) / 2;
    for (const a of areas) {
      if (a.t !== 'water') continue;
      let sx = 0, sz = 0;
      for (let i = 0; i < a.p.length; i += 2) { sx += a.p[i]; sz += a.p[i + 1]; }
      const n = a.p.length / 2;
      if (Math.hypot(sx / n - mx, sz / n - mz) < zone.r * 2 + 10) rings.push(a.p);
    }
    return rings;
  }

  isWater(zone, x, z) {
    if (zone.fresh) return zone.pond.some((r) => pointInRing(r, x, z));
    return heightAt(x, z) < WATER_LEVEL - 0.15;
  }

  surface(zone, x, z) {
    return zone.fresh ? heightAt(x, z) + 0.09 : WATER_LEVEL;
  }

  placeSpots() {
    const posts = [], boards = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    for (const zone of PONDS) {
      const mx = (zone.a[0] + zone.b[0]) / 2, mz = (zone.a[1] + zone.b[1]) / 2;
      let best = null;
      for (let x = mx - zone.r * 2; x <= mx + zone.r * 2; x += 2) {
        for (let z = mz - zone.r * 2; z <= mz + zone.r * 2; z += 2) {
          if (segDist(x, z, zone.a, zone.b) > zone.r * 0.8 || this.isWater(zone, x, z) || !isClear(x, z, 0.4)) continue;
          let wx = 0, wz = 0;
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
            if (this.isWater(zone, x + dx * 9, z + dz * 9)) { wx += dx; wz += dz; }
          }
          if (!wx && !wz) continue;
          const d = Math.hypot(x - mx, z - mz);
          if (!best || d < best.d) best = { x, z, d, face: Math.atan2(-wx, -wz) };
        }
      }
      zone.sign = best || { x: mx, z: mz, face: 0 };
    }
    const signs = [...PONDS.map((zone) => ({ ...zone.sign, zone })), ...(this.coast?.spots || []).map((s) => ({ ...s, zone: s.section }))];
    this.spotSigns = signs.filter((s) => s.zone);
    for (const { x, z, face } of signs) {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), face);
      m.compose(p.set(x, heightAt(x, z), z), q, s);
      posts.push([new THREE.BoxGeometry(0.09, 1.02, 0.09).translate(0, 0.51, 0).applyMatrix4(m), '#6b4a2f']);
      posts.push([new THREE.BoxGeometry(0.58, 0.44, 0.05).rotateX(-1).translate(0, 1.06, 0.04).applyMatrix4(m), '#6b4a2f']);
      boards.push([new THREE.PlaneGeometry(0.52, 0.37).rotateX(-1).translate(0, 1.06 + 0.03 * Math.sin(1), 0.04 + 0.03 * Math.cos(1)).applyMatrix4(m), '#ffffff']);
    }
    const post = new THREE.Mesh(merge(posts), this.mat);
    const board = new THREE.Mesh(merge(boards), readable(paintMaterial(new THREE.MeshStandardMaterial({ map: bookTexture(), roughness: 0.8 }))));
    for (const o of [post, board]) {
      o.castShadow = true;
      this.ctx.scene.add(o);
    }
    this.signs = [post, board];
    for (const sign of signs) mapIcon(this.ctx.mapTiles, sign.x, sign.z, (g, x, y) => {
      g.beginPath();
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = '#1e6f86';
      g.stroke();
      g.fillStyle = '#1e6f86';
      g.beginPath();
      g.ellipse(x - 1, y, 3.6, 2, 0, 0, Math.PI * 2);
      g.fill();
      g.beginPath();
      g.moveTo(x + 2, y);
      g.lineTo(x + 5, y - 2.4);
      g.lineTo(x + 5, y + 2.4);
      g.fill();
    }, { badge: false });
  }

  buildHud() {
    const hud = document.getElementById('hud');
    this.meter = new PowerMeter(hud, 'fish-power', 'Cast');
    this.spool = new SpoolMeter(hud, 'fish-drop', 'Drop');
    this.swap = new QuickSwap({ hud, id: 'rod-swap', verb: 'Equip' });
    this.card = new FindCard(hud, 'fish-card');
    this.el = { ...fishHud(hud, document.getElementById('corner') || hud), card: this.card.el };
  }

  bindInput() {
    const playing = () => this.ctx.state() === 'play';
    addEventListener('keydown', (e) => {
      if (isTyping(e) || this.stowed || !playing()) return;
      if (K.is(e, 'rod') && (this.equipped || !this.ctx.clubGear?.active) && (this.equipped || !(K.is(e, 'flashlight') || K.is(e, 'horn')) || this.findZone())) {
        e.stopImmediatePropagation();
        if (!e.repeat) {
          if (this.equipped && this.state === 'snag') this.unsnag('cut');
          else if (e.touch && this.equipped) this.pickRod();
          else if (!this.busy && this.rodChoices().length > 1) this.swap.press(() => this.openSwap());
          else this.toggle();
        }
        return;
      }
      if (!this.equipped) return;
      if (this.ctx.clubGear?.active) this.toggle(false);
      if (K.is(e, 'cast')) {
        e.preventDefault();
        if (!e.repeat) this.pressed = true;
        this.keyHeld = true;
      }
    });
    addEventListener('keydown', (e) => {
      if (isTyping(e) || !this.mg?.fab) return;
      if (K.is(e, 'left')) this.sweepKeys.left = true;
      if (K.is(e, 'right')) this.sweepKeys.right = true;
    });
    addEventListener('keyup', (e) => {
      if (K.is(e, 'rod')) this.swap.release(() => this.toggle());
      if (K.is(e, 'cast')) this.keyHeld = false;
      if (K.is(e, 'left')) this.sweepKeys.left = false;
      if (K.is(e, 'right')) this.sweepKeys.right = false;
    });
    this.ctx.canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !this.equipped || this.stowed || !playing()) return;
      this.pressed = true;
      this.mouseHeld = true;
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseHeld = false; });
    addEventListener('blur', () => { this.mouseHeld = this.keyHeld = this.sweepKeys.left = this.sweepKeys.right = false; });
  }

  touchRod(on, cancel = false) {
    if (on) {
      if (this.equipped && !this.stowed && this.ctx.state() === 'play') this.pressed = this.touchHeld = true;
      return;
    }
    if (this.touchHeld && cancel && !this.mouseHeld && !this.keyHeld) {
      this.pressed = false;
      if (this.state === 'charge') this.setState('idle');
    }
    this.touchHeld = false;
  }

  /** The nearest fishing sign within reach as an E candidate (main.js resolveTarget), or null with the rod out. */
  signTarget(hint) {
    if (this.equipped || this.board.open) return null;
    const P = this.ctx.player.pos;
    let best = null, bd = SIGN_REACH;
    for (const s of this.spotSigns) {
      const d = Math.hypot(s.x - P.x, s.z - P.z);
      if (d < bd) { bd = d; best = s; }
    }
    return best && { key: best, x: best.x, z: best.z, prompt: [hint + ' Read guide', this.prompt].filter(Boolean).join(' · '), act: () => this.board.show(best) };
  }

  /** Live frenzies and deep-sea frenzies for the map and minimap. */
  markers() {
    return { frenzies: [...(this.frenzies?.markers() ?? []), ...(this.piles?.markers() ?? [])] };
  }

  get busy() {
    return this.equipped && BUSY.has(this.state);
  }

  get prompt() {
    if (!this.equipped) return this.zone ? K.hint('rod') + ' Fish' : '';
    switch (this.state) {
      case 'idle':
        if (TOUCH) return !this.stowed && RODS.some((r) => owns(r.id)) ? K.hint('rod') + ' ' + (this.rod?.short ?? 'Starter Rod') + ' · Switch' : '';
        return (this.rod?.deep ? 'Press ' : 'Hold ') + castKeys() + ' to cast';
      case 'charge': return this.redirect ? 'Turn to aim · Tap to cast' : 'Release to cast';
      case 'wait': {
        const tk = this.bait && this.castRod?.tackle, work = tk?.beat ? ' in a steady beat' : tk?.drop ? ' to hop the jig' : tk?.sit ? ' to keep the line tight' : '';
        if (TOUCH) return '';
        if (this.dropping) return 'Hold ' + castKeys() + ' to let line run';
        if (work) return 'Tap ' + castKeys() + work + ' · hold to reel in';
        return 'Hold ' + castKeys() + ' to reel in';
      }
      case 'snag': if (TOUCH) return K.hint('rod') + ' Cut line';
        return (this.castRod?.tackle?.rip ? 'Hold ' + castKeys() + ' in the red to rip free' : 'Sweep the view side to side to pull free') + ' · ' + K.hint('rod') + ' Cut line';
      case 'bite': return TOUCH ? '' : castKeys();
      case 'reel': return '';
      default: return '';
    }
  }

  /** A jump pressed with the line out (busy), which holds the player still: says so, at most every JUMP_SAID ms. */
  refuseJump() {
    if (this.state === 'charge' || performance.now() < (this.jumpSaid ?? 0)) return;
    this.jumpSaid = performance.now() + JUMP_SAID;
    this.ctx.toast(this.state === 'snag' ? 'Free the line first' : 'Reel in first', 1400);
  }

  /** Why the rod in hand can't cast here, or '': the deep-sea rod only from a boat far enough out (roddata.js deep), a rod with no deep-sea reach (depth.js seaOf) never in the deep sea. */
  shallow() {
    const D = this.rod?.deep, P = this.ctx.player.pos;
    if (this.deep && !seaOf(this.rod)) return this.rod.short + ' finds no bottom out here';
    if (!D) return '';
    if (!this.boat()) return this.rod.short + ' casts from a boat';
    return coastDist(P.x, P.z, D.off) < D.off ? 'Head out past ' + D.off + ' m from shore' : '';
  }

  /** Checks for the deep sea (offshore.js deepSea) twice a second and gives a heads-up on the way in. */
  watchDeep(dt) {
    if ((this.deepT = (this.deepT ?? 0) - dt) > 0) return;
    this.deepT = 0.5;
    const { x, z } = this.ctx.player.pos, was = this.deep;
    this.deep = !this.ctx.interiors?.inside && deepSea(x, z);
    if (this.deep && !was && performance.now() - (this.deepSaid ?? -Infinity) > 30000) {
      this.deepSaid = performance.now();
      this.ctx.toast(DEEP_SEA.note, 2400);
    }
    if (this.piles?.near(x, z, BIRDS_TIP)) this.ctx.tips.show('birds');
  }

  /** The boat the player is in, as its driver or a passenger, or the charter whose deck they stand on ({ speed }, under way or at anchor), or null. */
  boat() {
    return boatOf(this.ctx.player.driving, this.ctx.deck?.());
  }

  /** The coast zone open water at (x, z) fishes as: the nearest named coast spot's (offshore.js offshoreZone). */
  offshore(x, z) {
    return this.coast?.sections.find((s) => s.id === offshoreZone(x, z)) ?? null;
  }

  /** Where the rod fishes from here: a pond, the shore, or open water from a stopped boat or anything standing over the sea (a deck, the jetty, a rock), never outside the play area (world/bounddata.js SAFE); swimming puts it away. */
  findZone() {
    const { player: P, interiors } = this.ctx, { x, z } = P.pos;
    if (!within(SAFE, x, z)) return null;
    const boat = this.boat();
    if (boat) return Math.abs(boat.speed) <= BOAT_FISH.drift ? this.offshore(x, z) : null;
    if (P.riding || P.driving || P.swimming || interiors?.inside) return null;
    return PONDS.find((p) => segDist(x, z, p.a, p.b) <= p.r) || this.coast?.at(x, z) || (isSea(x, z) && seaAt(x, z) ? this.offshore(x, z) : null);
  }

  /** Why a rod can't come out or change hands now (offshore.js rodWhy), or ''. */
  rodWhy() {
    const P = this.ctx.player, boat = this.boat();
    return rodWhy({ line: this.busy, boat: !!boat, speed: boat?.speed ?? 0, driving: !!P.driving, riding: !!P.riding, swimming: !!P.swimming });
  }

  toggle(on = !this.equipped) {
    const { toast, clubGear, look } = this.ctx;
    if (on === this.equipped) return;
    if (on) {
      const zone = this.findZone();
      if (!zone) {
        toast(this.rodWhy() || 'No water to fish here', 1800);
        return;
      }
      if (clubGear?.active && clubGear.toggle(false) === false) return;
      this.zone = zone;
      this.equipped = true;
      if (this.rod?.id === 'predator') masteryRequest?.('read');
      pushEsc(this.esc);
      this.setState('idle');
      const L = look();
      this.handMat.color.set(L.skin);
      this.sleeveMat.color.set(L.topColor);
      this.tilt = 0.9;
      this.bob.copy(this.ctx.player.pos);
      this.gear = 'bait';
      this.dressRig();
      this.ctx.tips.show('cast');
      if (!TOUCH && this.rodChoices().length > 1) this.ctx.tips.show('rodswap');
      if (this.rod) this.ctx.tips.show(this.rod.id);
      this.sendRod();
      return;
    }
    if (this.mg?.fab) this.telegraph('lost', this.mg.fab, this.mg.seen);
    if (this.state === 'snag') this.unsnag('cut');
    else if ((this.state === 'wait' && this.bait) || this.state === 'bite' || this.state === 'reel') this.reelIn(this.out());
    this.equipped = false;
    this.ctx.avatar.angler.on = false;
    this.touchRod(false, true);
    popEsc(this.esc);
    this.setState('off');
    this.catch = null;
    this.mg = null;
    this.leap = null;
    this.taken = null;
    this.release = null;
    this.shade.visible = false;
    this.aim.visible = false;
    this.meter.hide();
    this.spool.hide();
    this.view.hide();
    for (const k of ['bite', 'reel', 'tackle', 'dead', 'streak']) this.el[k].hidden = true;
    this.skKey = null;
    const r = this.rig;
    r.rod.visible = r.bobber.visible = r.line.visible = false;
    this.fp.visible = false;
    this.sendRod();
  }

  setState(s) {
    if (this.state === 'idle' && s !== 'idle') this.ctx.tips.hide('cast');
    this.state = s;
    this.t = 0;
    if (TOUCH && s === 'wait' && this.castRod) this.ctx.tips.show(this.castRod.id);
  }

  redirectCast(wet, flying) {
    if (this.redirect || this.rod?.id !== 'predator') return false;
    const duration = drawWindow(drawRank(), wet, flying);
    if (!duration) return false;
    this.redirect = flying ? 'flight' : 'shore';
    this.setState('charge');
    this.aimUntil = duration;
    return true;
  }

  cast() {
    const { cam, player: P } = this.ctx, rod = (this.castRod = this.rod);
    this.perfect = !rod?.deep && this.power >= (rod?.cast?.perfect ?? PERFECT);
    this.spoolOn = !!rod?.deep;
    this.reelK = !this.perfect && rod?.cast ? rod.cast.miss : 1;
    const d = (this.d = (this.perfect ? rod?.cast?.far ?? LINE.far : LINE.near + this.power * LINE.bar) * (rod?.reach ?? 1));
    this.thrownFrom = [P.pos.x, P.pos.z];
    this.myLine.color.copy(this.lineOf(rod?.id).color);
    this.land.set(P.pos.x - Math.sin(cam.yaw) * d, 0, P.pos.z - Math.cos(cam.yaw) * d);
    this.from.copy(this.tip);
    this.wet = this.isWater(this.zone, this.land.x, this.land.z);
    this.land.y = this.wet ? this.surface(this.zone, this.land.x, this.land.z) : heightAt(this.land.x, this.land.z) + 0.05;
    this.flight = CAST_LEAD / 1000 + d * 0.018;
    this.arc = 1 + d * 0.22;
    this.whoosh(this.power);
    this.noise(this.flight, 'bandpass', 4200, 2400, 0.035 + 0.02 * this.power, 3, 0.08);
    this.setState('flight');
  }

  landed() {
    this.windUntil = performance.now() + (this.d / (LINE.reel * this.reelK)) * 1000 * LINE.slack;
    if (!this.wet) {
      this.plop(0.4);
      this.ctx.toast('Cast toward the water', 1400);
      this.lineOut();
      return;
    }
    this.landT = this.time;
    this.plop(1);
    this.ring(this.land, 0.5);
    if (this.perfect) {
      this.ctx.tips.show('perfect');
      this.ring(this.land, 1.4);
      this.tone('triangle', 1318.5, 1318.5, 0.3, 0.07, 0);
      this.tone('triangle', 1975.5, 1975.5, 0.4, 0.06, 0.08);
    }
    const cast = (this.bait = { line: null }), boat = !!this.boat();
    const xz = (x, z) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
    request({ t: 'cast', zone: this.zone.id, perfect: this.perfect, d: Math.round(this.d * 10) / 10, at: xz(this.land.x, this.land.z), p: xz(...this.thrownFrom), ...(this.castRod ? { rod: this.castRod.id } : {}), ...(this.redirect ? { redirect: this.redirect } : {}), ...(boat ? { boat: 1 } : {}), dr: 1, ...(this.ctx.ambush ? { amb: 1 } : {}), ...(this.ctx.fabled ? { fab: 1 } : {}) }).then((r) => {
      if (this.bait !== cast) return;
      if (!r.ok) {
        this.bait = null;
        if (r.err === 'too_fast' && this.hold(r)) this.ctx.toast('Line still coming in', 1400);
        else if (r.err === 'no_fix') this.ctx.toast('Fishing from a boat needs multiplayer on', 2200);
        else if (r.err === 'bad_spot' && boat) this.ctx.toast('Slow down to fish', 2200);
        else if (r.err === 'shallow') this.ctx.toast(this.shallow() || 'Head further out', 2200);
        else if (r.err === 'deep_sea') this.ctx.toast(this.shallow() || 'No bottom out here', 2200);
        else if (r.err === 'full') this.ctx.toast(FULL, 2200);
        if (r.err === 'snagged') {
          request({ t: 'reelin', how: 'cut' });
          this.tieUntil = performance.now() + SNAG.cut;
          this.ctx.toast('Your last line was snagged · cut it', 2200);
        }
      } else {
        cast.line = r.line;
        for (const p of this.holds) for (const i of [0, 1]) if (p[i] != null) p[i] += Math.round(this.castAt - r.line.at);
        this.castAt = r.line.at;
        this.noCommons(r.line);
      }
    });
    this.nibI = 0;
    this.nibAt = -Infinity;
    this.work = [];
    this.holds = this.castRod?.deep && this.reeling ? [[0, null]] : [];
    this.castAt = serverNow();
    this.dropSet = null;
    this.dropBand = null;
    this.dropStop = 0;
    this.hop = 0;
    this.setState('wait');
    this.sendRod();
  }

  /** The one-time 'nocommons' tip, when `line`'s tags keep Commons off it (fishloot.js noCommons). */
  noCommons(line) {
    if (noCommons(this.castRod, new Set(line.tags))) this.ctx.tips.show('nocommons');
  }

  /** Whether a Deep-Sea drop is still running on the line out: its holds count until it sets. */
  get dropping() {
    return this.state === 'wait' && !!this.castRod?.deep && !!this.bait && !this.dropSet && !this.bait.line?.b;
  }

  /** Keeps the drop's holds ([down, up], ms after the cast) from presses made while it runs. */
  spoolHolds(pressed, hold) {
    const last = this.holds.at(-1), now = Math.round(serverNow() - (this.bait.line?.at ?? this.castAt));
    if (pressed && (!last || last[1] != null) && this.holds.length < SPOOL.holds) this.holds.push([now, null]);
    else if (!hold && last && last[1] == null) last[1] = Math.max(now, last[0] + 1);
  }


  /**
   * Plays a Deep-Sea drop (depth.js spoolOf): holds let the spool run, an overrun tangles it and sets the drop shallower,
   * and the drift sets it; then the server rolls the catch at that depth from the holds.
   */
  dropStep() {
    const line = this.bait.line, since = serverNow() - line.at;
    if (this.dropSet) return;
    if (!line.tipped && since >= DEPTH.splash) this.ctx.tips.show('drop'), (line.tipped = 1);
    const sp = spoolOf(this.holds, since);
    if (!sp.tangle && since < DROP_END) return;
    const last = this.holds.at(-1);
    if (last && last[1] == null) last[1] = Math.max(Math.round(since), Math.ceil(sp.stop) + 1);
    this.dropSet = sp;
    this.dropBand = sp.band;
    this.dropStop = sp.stop;
    this.ctx.tips.hide('drop');
    if (sp.tangle) {
      this.ctx.toast('Overrun · still fishing', 1600);
      this.tone('square', 220, 140, 0.2, 0.05);
    } else if (sp.band >= SPOOL.perfect) {
      this.ring(this.land, 1.4);
      this.tone('triangle', 1318.5, 1318.5, 0.3, 0.07, 0);
      this.tone('triangle', 1975.5, 1975.5, 0.4, 0.06, 0.08);
    } else this.tone('triangle', 660, 660, 0.08, 0.04);
    this.sendDrop(line, 0);
  }

  /** Sends the drop's holds for `line`; a drop the server reads as still running (clock skew) renews the clock and goes again, through the drift (depth.js DROP_RETRY). */
  sendDrop(line, tries) {
    const h = this.holds.filter(([, u]) => u != null).map((p) => p.slice());
    request({ t: 'drop', h }).then((r) => {
      const a = dropAnswer(r, tries, line, this.bait?.line, this.dropBand);
      if (a.stale) return;
      if (r.ok) {
        this.bait.line = r.line ?? line;
        this.dropBand = a.band;
        if (r.line?.tags?.includes('perfect')) this.ctx.tips.show('perfect'), this.noCommons(r.line);
      } else if (a.retry != null) {
        if (!tries) serverClock.renew();
        setTimeout(() => this.bait?.line === line && this.sendDrop(line, tries + 1), a.retry);
      } else {
        if (a.cut) this.reelIn(this.out());
        this.lineOut();
      }
    });
  }

  /**
   * The drop meter (ui/kit/meter.js SpoolMeter) while a Deep-Sea drop runs and once it sets: the depth out, the overrun
   * tick for this hold (or the next), how deep the drift still lets the line go, and the band-4 mark.
   */
  spoolHud() {
    if (this.state !== 'wait' || !this.castRod?.deep || !this.bait || !this.wet) return null;
    const since = serverNow() - (this.bait.line?.at ?? this.castAt), h = this.holds;
    const sp = this.dropSet ?? spoolOf(h, since), scale = (m) => Math.min(1, m / SPOOL.max);
    const mark = { at: (DEPTH.m[SPOOL.perfect] + SPOOL.max) / 2 / SPOOL.max, tol: (SPOOL.max - DEPTH.m[SPOOL.perfect]) / 2 / SPOOL.max };
    const label = sp.depth < 1 && !this.dropSet ? 'Drop' : Math.round(sp.depth) + ' m';
    if (this.dropSet) {
      const band = this.dropBand ?? sp.band;
      return { v: scale(DEPTH.m[band]), mark, label: bandLabel(band), state: band >= SPOOL.perfect ? 'set' : '' };
    }
    const from = sp.on != null ? spoolOf(h.slice(0, -1), since).depth : sp.depth, lim = overrunAt(from), start = sp.on ?? Math.max(since, DEPTH.splash);
    const left = Math.max(0, DROP_END - start), tick = from + SPOOL.gain * lim * lim, reach = from + SPOOL.gain * Math.min(lim, left) ** 2;
    const hot = sp.on != null && start + lim - since < 120;
    return { v: scale(sp.depth), tick: scale(tick), reach: scale(reach), mark, label, state: hot ? 'hot' : '' };
  }

  /** Plays the bite the server rolled for the line: its nibbles, then the bite itself, unless the lure snags first (tackle.js). */
  waitBite(pressed) {
    const line = this.bait.line, b = line.b, since = serverNow() - line.at, rod = this.castRod, tk = rod?.tackle;
    const T = TEMPERS[b.k] || TEMPERS.nibbler;
    if (pressed && !tk?.beat && !tk?.drop && since - this.nibAt < NIB_TELL && !(line.dp && since < this.dropStop + DEPTH.settle)) {
      this.missed(true);
      this.lineOut();
      return;
    }
    if (pressed && (tk?.sit || tk?.beat)) this.tap(tk, since);
    const at = biteAt(line, rod, this.work), sn = snagAt(line, rod, ZONES[line.zone], this.work);
    if (sn < at && since >= sn) return this.snag();
    while (this.nibI < b.nib.length && since - b.nib[this.nibI] > NIB_TELL) this.nibI++;
    if (this.nibI < b.nib.length && since >= b.nib[this.nibI]) {
      this.nibAt = b.nib[this.nibI++];
      this.dip = T.tell[0];
      this.plop(0.15 + T.tell[0] * 0.4);
      this.tone('triangle', 1760, 1480, 0.04, 0.025 + T.tell[0] * 0.02);
      this.ring(this.land, 0.15 + T.tell[0] * 0.3);
    }
    if (since >= at) this.bite(at);
  }

  /** The fish takes the lure `at` ms after the cast. */
  bite(at) {
    const line = this.bait.line, b = line.b;
    this.catch = catchOf(line.id, line.kg, line.shiny);
    this.catch.line = line;
    this.temper = TEMPERS[b.k] || TEMPERS.nibbler;
    this.biteAt = line.at + at;
    this.biteEnd = this.biteAt + b.win;
    this.dip = this.temper.tell[1];
    const hard = this.temper.tell[1] >= 1;
    if (hard) this.splash(this.catch.item.tier);
    else this.plop(0.5 + this.temper.tell[1]);
    this.ring(this.land, (hard ? 0.8 : 0.4) + this.catch.item.tier * 0.25);
    this.tone('triangle', 1480, 1980, 0.06, 0.04);
    this.tone('triangle', 1480, 1980, 0.06, 0.035, 0.09);
    this.setState('bite');
  }

  /** Gives up a line whose bite was missed (`nib`: a nibble was struck); a strict rod's streak may go with it. */
  missed(nib) {
    this.strip('bare');
    if (!this.bait?.line) return;
    request({ t: 'miss', left: this.out(), ...(nib ? { nib: 1 } : {}) }).then((r) => {
      this.hold(r);
      if (!Number.isInteger(r?.sk)) return;
      this.sk = r.sk;
    });
  }

  hook() {
    const c = this.catch, r = Math.round(Math.max(0, serverNow() - this.biteAt)), rod = this.castRod, hot = fullHand(rod, ZONES[c.line.zone], this.work, this.biteAt - c.line.at);
    let m = null;
    request({ t: 'hook', r, left: this.out(), ...(rod?.tackle ? { w: this.work } : {}) }).then((res) => {
      this.hold(res);
      if (!res.ok && this.catch === c) this.spat(res.err === 'early' ? 'Too early' : 'It got off', res.err === 'early' ? 2200 : 1400);
      else if (res.ok) {
        if (Number.isFinite(res.ls)) {
          c.line.ls = res.ls;
          this.ctx.tips.show('seasnap');
        }
        this.settleHot(m, c, !!res.hh);
      }
    });
    if (hot) c.line.hh = 1;
    this.fight(c, r, { rod, fast: !!rod?.fast && r <= rod.fast.ms, hot, depth: c.line.dd || 0 });
    m = this.mg;
  }

  /** Settles fight `m`'s hot-hand head start with the server's word on the hook (`hh`, economy/actions.js) while its first round lasts. */
  settleHot(m, c, hh) {
    if (!m || this.mg !== m || m.hot === hh) return;
    if (hh) c.line.hh = 1;
    else delete c.line.hh;
    if ((m.phase || 1) > 1) return;
    m.prog = Math.min(0.999, Math.max(0, m.prog + (hh ? m.hs : -m.hs)));
    m.hot = hh;
  }

  /** Starts the fight for the hooked catch `c`, hooked `r` ms after its bite; `opts` as newFight's (fishloot.js). A Fabled gets its own fight (fabled.js). */
  fight(c, r, opts = {}) {
    const fab = c.item.tier === 5, m = (this.mg = fab ? newFabledFight(c, this.rand, opts.hot) : newFight(c, this.rand, opts));
    this.q = { r, in: 0, run: 0, s: 0, l: 0, out: 0, hi: false };
    this.el.reel.style.setProperty('--tier', TIER_COLORS[m.tier]);
    this.el.fishEl.innerHTML = RAIL_FISH[c.item.kind === 'junk' ? 0 : m.tier];
    this.el.reel.className = 'tier' + m.tier + (m.F.runs ? ' fight' : '') + (m.phase ? ' legend' : '') + (m.R?.red ? ' redline' : '') + (fab ? ' fabled' : '');
    this.sweepKeys.left = this.sweepKeys.right = false;
    this.release = null;
    if (!fab) this.ctx.tips.show(m.tier === 4 && c.item.kind !== 'junk' ? 'legend' : 'reel');
    if (fab) {
      this.ctx.tips.show('fabled');
      this.telegraph('on', c.item.id);
      this.sendClock = 0;
    }
    this.el.alert.textContent = '';
    this.el.reel.hidden = false;
    this.tone('triangle', 320, 760, 0.1, 0.07);
    this.tone('sine', 120, 55, 0.22, 0.12);
    this.noise(0.18, 'lowpass', 900, 250, 0.08, 0.7, 0, this.land);
    if (fab) {
      this.fabledCue(1);
      this.alert(FABLED_PHASES[1] + '!', 'phase', 'phase', fabledHint('phase', m, TOUCH));
    }
    this.ring(this.land, 0.9);
    if (opts.fast) {
      this.alert('Fast hook!', 'clean');
      this.tone('triangle', 1046.5, 1568, 0.16, 0.06, 0.08);
    }
    this.setState('reel');
  }

  /** Where the player points the rod in a Fabled fight: -1 left to 1 right, from the strafe keys or the touch stick. */
  get sweep() {
    return clamp((this.sweepKeys.right ? 1 : 0) - (this.sweepKeys.left ? 1 : 0) + this.touchSweep, -1, 1);
  }

  stepReel(dt, hold) {
    const m = this.mg, q = this.q;
    for (const ev of m.fab ? stepFabled(m, dt, hold, this.sweep) : stepFight(m, dt, hold)) this.onFight(ev, m);
    if (m.fab && (this.sendClock -= dt) <= 0) {
      this.sendClock = 0.25;
      this.sendRod();
    }
    if (m.fab && Math.abs(m.pull) > 0.3 && (this.humClock = (this.humClock || 0) - dt) <= 0) {
      const P = this.ctx.player.pos, yaw = this.ctx.cam.yaw, side = Math.sign(m.pull) * 5;
      this.humClock = 0.35;
      this.tone('sine', 140 + Math.abs(m.pull) * 90, 150 + Math.abs(m.pull) * 110, 0.3, 0.03 + m.tension * 0.03, 0, this.tmp.set(P.x + Math.cos(yaw) * side, P.y, P.z - Math.sin(yaw) * side));
    }
    if (m.run > 0) q.run += dt;
    else if (m.inside) { q.in += dt; q.out = 0; }
    else if ((q.out += dt) > 1 && q.out - dt <= 1) q.l++;
    if (m.tension >= 0.85 && !q.hi) { q.s++; q.hi = true; }
    else if (m.tension < 0.6) q.hi = false;
    if (hold) {
      this.clickClock -= dt;
      if (this.clickClock <= 0) {
        this.clickClock = m.run > 0 ? 0.05 : 0.085;
        this.click();
      }
    }
    if (m.tension > 0.55) {
      this.creakClock = (this.creakClock || 0) - dt;
      if (this.creakClock <= 0) {
        this.creakClock = 0.16 - m.tension * 0.08;
        this.tone('sawtooth', 150 + m.tension * 220, 120 + m.tension * 160, 0.09, 0.025 + m.tension * 0.03);
      }
    }
    if (this.leap) {
      this.leap.t += dt;
      if (this.leap.t > (this.leap.full ? LEAP_FULL : 0.85)) {
        this.leap = null;
        this.view.hide();
        this.splash(this.mg?.fab ? 5 : 2);
        this.ring(this.land, this.mg?.fab ? 3 : 1.4);
      }
    }
    if (!m.result && this.catch?.line.ls != null && m.t * 1000 >= this.catch.line.ls) m.result = 'snap';
    if (m.result) this.finish(m.result);
  }

  onFight(ev, m) {
    const named = !m.fab || namedLoss(this.book.data, m.fab, m.seen);
    if (ev in ALERTS) this.alert(ev === 'phase' ? (m.fab ? phaseOf(m, named) : PHASES[m.phase]) + '!' : (!named && VEILED[ev]) || ALERTS[ev], ALERT_KIND[ev] || ev, ev, m.fab ? fabledHint(ev, m, TOUCH) : '');
    switch (ev) {
      case 'coil':
      case 'thrash':
        this.noise(0.5, 'bandpass', 500, 1400, 0.09, 2);
        this.tone('sawtooth', 140, 90, 0.35, 0.06);
        this.ring(this.land, 2.2);
        break;
      case 'ink':
        this.noise(0.8, 'lowpass', 600, 200, 0.08, 0.7);
        break;
      case 'unwind':
      case 'slack':
        this.tone('triangle', 1046.5, 1318.5, 0.18, 0.06);
        break;
      case 'tangle':
        this.tone('sawtooth', 300, 120, 0.3, 0.06);
        break;
      case 'pull':
        if (m.fab) this.tone('sawtooth', 110, 150, 0.25, 0.03);
        break;
      case 'warn':
        this.tone('square', 880, 880, 0.06, 0.035);
        this.tone('square', 880, 880, 0.06, 0.035, 0.11);
        break;
      case 'run':
        this.noise(1.1, 'bandpass', 2600, 1100, 0.07, 3);
        this.ring(this.land, 1);
        break;
      case 'breach':
        this.splash(m.fab ? 6 : 3);
        this.ring(this.land, m.fab ? 3.2 : 1.6);
        this.leap = { t: 0, full: !!m.fab, side: Math.sign(m.pull) || 1 };
        if (m.fab) this.view.showFull(this.catch.item, this.catch.cm);
        else this.view.show(this.catch.item, this.catch.cm, this.catch.shiny);
        if (m.fab) this.sendRod();
        break;
      case 'clean':
        this.tone('triangle', 1046.5, 1318.5, 0.18, 0.06);
        break;
      case 'phase':
        this.splash(m.fab && m.phase === 4 ? 6 : 3);
        this.ring(this.land, m.fab && m.phase === 4 ? 3.2 : 1.8);
        if (m.fab && m.phase === 4) this.ring(this.land, 1.6);
        if (m.fab) this.fabledCue(m.phase);
        else this.tone('triangle', 392, 784, 0.3, 0.08);
        break;
      case 'turn':
        this.ring(this.land, 0.5);
        break;
    }
  }

  /** Shows a fight cue, with `hint` (what to do) under it. One tied to a state (`ev` in ALERT_WHILE) lasts as long as that state; any other holds ALERT_HOLD. */
  alert(text, kind, ev = null, hint = '') {
    const el = this.el.alert, live = ALERT_WHILE[ev] || null;
    el.textContent = text;
    if (hint) el.append(Object.assign(document.createElement('small'), { textContent: hint }));
    el.className = 'fr-alert ' + kind + (live ? ' live' : '');
    void el.offsetWidth;
    el.classList.add('pop');
    this.alertKind = kind;
    this.alertLive = live;
    this.alertUntil = performance.now() + (live ? ALERT_LIVE : ALERT_HOLD[kind] ?? ALERT_HOLD.other);
  }

  finish(result) {
    const c = this.catch, it = c.item, ok = result === 'won', m = this.mg, q = this.q;
    this.el.reel.hidden = true;
    this.mg = null;
    this.leap = null;
    this.view.hide();
    this.myLine.color.copy(this.lineMat.color);
    const prev = this.book.data.species[it.id];
    const fight = { r: q.r, f: Math.round((q.in / Math.max(0.01, m.t - q.run)) * 100) / 100, s: q.s, l: q.l, t: Math.round(m.t * 1000), ...(m.fab ? { u: m.misses } : {}), ...(m.strain ? { w: m.strain } : {}) };
    if (ok && c.line.am) return this.ambush(c, fight);
    request({ t: 'land', won: ok, line: c.line, ...(ok ? { q: fight } : m.seen ? { seen: 1 } : {}) }).then((r) => this.graded(r, c, prev?.x || 0));
    if (m.fab) this.telegraph(ok ? 'won' : 'lost', it.id, m.seen);
    if (ok) {
      if (it.msgs) c.msg = c.line.m ?? Math.floor(Math.random() * it.msgs.length);
      this.showCard(c, true);
      if (c.shiny) this.sting();
      else this.jingle(it.kind === 'junk' ? -1 : it.tier);
      if (m.fab) {
        this.view.showFull(it, c.cm);
        this.release = { t: 0, at: this.land.clone(), yaw: this.ctx.cam.yaw + Math.PI / 2 };
        this.splash(6);
        this.ring(this.land, 3.4);
      } else this.view.show(it, c.cm, c.shiny);
      this.showUntil = performance.now() + (m.fab ? RELEASE * 1000 : 6000);
      this.ctx.net?.send('fishcatch', c.shiny ? { id: it.id, kg: c.kg, s: 1 } : { id: it.id, kg: c.kg });
    } else {
      const snap = result === 'snap';
      this.showCard(c, false, snap, namedLoss(this.book.data, it.id, m.seen));
      if (snap) {
        this.noise(0.05, 'highpass', 5000, 7000, 0.14, 0.7);
        this.tone('sawtooth', 900, 70, 0.28, 0.07);
        this.noise(0.12, 'highpass', 3000, 5000, 0.08, 0.7);
        this.noise(0.35, 'bandpass', 2400, 600, 0.05, 1.4, 0.05);
      }
      this.strip(snap ? 'gone' : 'bare');
      this.tone('triangle', 440, 440, 0.3, 0.06, snap ? 0.2 : 0);
      this.tone('triangle', 349, 349, 0.4, 0.06, snap ? 0.34 : 0.14);
    }
    this.catch = null;
    if (ok) {
      this.windUntil = 0;
      this.setState('retrieve');
      this.sendRod();
    } else {
      this.land.copy(this.bob);
      this.lineOut();
    }
  }

  /** A Legendary takes the fish just won: the jerk and the shadow, then a second fight once the server puts it on the line. */
  ambush(c, q) {
    const take = (this.taken = { line: null });
    request({ t: 'land', won: true, line: c.line, q }).then((r) => {
      if (this.taken !== take) return;
      if (r?.ok && r.ambush) take.line = r.ambush;
      else this.spat('It got off');
    });
    this.catch = null;
    this.splash(4);
    this.ring(this.land, 2.4);
    this.ring(this.land, 1.2);
    this.tone('sawtooth', 110, 45, 0.5, 0.1);
    this.noise(0.3, 'highpass', 2600, 4200, 0.06, 0.6);
    const fab = FAB[c.line.am.id];
    if (fab) this.fabledCue(0);
    this.ctx.toast(fab ? 'Something enormous took it!' : 'Something took your catch!', AMBUSH.beat + 600);
    this.shadeK = fab ? fab.cm[0] / 100 / 8.4 : 1;
    this.shade.rotation.y = this.ctx.cam.yaw;
    this.setState('ambush');
  }

  ambushFight() {
    const line = this.taken.line;
    this.taken = null;
    this.shade.visible = false;
    this.shadeK = 1;
    this.catch = catchOf(line.id, line.kg, line.shiny);
    this.catch.line = line;
    this.fight(this.catch, 0, { rod: this.castRod, ambush: true, hot: !!line.hh, depth: line.dd || 0 });
  }

  /** The server turned down the hook: the fish is gone. */
  spat(text, ms = 1400) {
    if (this.mg?.fab) this.telegraph('lost', this.mg.fab, this.mg.seen);
    this.el.reel.hidden = true;
    this.mg = null;
    this.catch = null;
    this.leap = null;
    this.taken = null;
    this.shade.visible = false;
    this.view.hide();
    this.myLine.color.copy(this.lineMat.color);
    this.ctx.toast(text, ms);
    this.strip('bare');
    this.land.copy(this.bob);
    this.lineOut();
  }

  /** Tells the room about this player's Fabled fight when no region will (offline, or no account); the region announces it otherwise (server/news.js). */
  telegraph(st, id, seen) {
    if (account.online && this.ctx.net?.kind === 'relay') return;
    const parts = fabledNotice(st, YOU, st === 'lost' && !namedLoss(this.book.data, id, seen) ? null : id, this.zone?.name);
    if (parts) this.ctx.chat?.notice(parts, 'system fabled');
  }

  /** Shows the server's grade for a landed catch `c`, and its graded price. `x` is the species' Excellent count before. */
  graded(r, c, x) {
    const it = c.item;
    if (!r?.ok) return;
    if (r.twin) this.ctx.toast('Double catch', 1800);
    if (Number.isInteger(r.sk)) this.sk = r.sk;
    if (it.fabled && Number.isInteger(r.c) && this.el.card.dataset.id === it.id) this.el.card.querySelector('.fc-price').textContent = money(r.c);
    if (!r.g) return;
    const el = this.el.card, g = el.querySelector('.fc-grade'), star = starsOf({ x: x + (r.g === 3 ? 1 : 0) }) - starsOf({ x });
    if (el.hidden || el.dataset.id !== it.id) return;
    g.className = 'fc-grade g' + r.g;
    if (!it.fabled) el.querySelector('.fc-price').textContent = catchPrice(c, r.g);
    g.innerHTML = gradeLine(r.g) + (star ? ' <i>' + icon('star', 'sm') + (starsOf({ x: x + 1 }) === 2 ? icon('star', 'sm') : '') + '</i>' : '') + (this.castRod?.streak && this.sk ? ' · ' + this.sk + ' in a row' : '');
    g.classList.add('pop');
    this.card.hold(3500);
    this.ctx.tips.hide('reel');
    this.ctx.tips.hide('legend');
    this.ctx.tips.show('grade');
  }

  /** The rod finish picked in the notebook, while its species is mastered. */
  myFinish() {
    const id = store.get('rodFinish', null);
    return Object.hasOwn(BY_ID, id) && starsOf(this.book.data.species[id]) === 2 ? id : null;
  }

  /** A rod's model: specialty rod `rodId` in its own colours, else the starter rod with the mastered finish `finish`. */
  rodGeo(rodId, finish) {
    const key = Object.hasOwn(ROD, rodId) ? 'rod:' + rodId : typeof finish === 'string' && Object.hasOwn(BY_ID, finish) ? finish : null;
    if (!key) return this.starterGeo;
    if (!this.finishes.has(key)) this.finishes.set(key, rodGeometry(key === finish ? BY_ID[finish].model : rodLook(ROD[rodId])));
    return this.finishes.get(key);
  }

  /** A lure's model (rodmodel.js lureGeometry): `kind` from a rod's tackle, the bobber for none. */
  lureGeo(kind, bait = true) {
    const k = (kind || 'bobber') + (bait ? '' : ':bare');
    if (!this.lures.has(k)) this.lures.set(k, lureGeometry(kind, bait));
    return this.lures.get(k);
  }

  /** What the line comes back with after a loss: 'bare' (the bait is gone) or 'gone' (snapped or cut, nothing on the end, reeling in fast). */
  strip(gear) {
    if (gear === 'gone') this.reelK = SNAP_REEL;
    if (this.gear === 'gone') return;
    this.gear = gear;
    this.dressRig();
  }

  /** The line for rod `rodId`: its tackle's colour (the redline's braid), else the plain line. */
  lineOf(rodId) {
    const hex = Object.hasOwn(ROD, rodId) && ROD[rodId].tackle?.line;
    if (!hex) return this.lineMat;
    if (!this.lines.has(hex)) {
      const m = this.lineMat.clone();
      m.color.set(hex);
      this.lines.set(hex, m);
    }
    return this.lines.get(hex);
  }

  /** Puts the picked rod, its lure and its line on the local rig. */
  dressRig() {
    const rod = this.rod;
    this.rig.rod.geometry = this.fpRod.geometry = this.rodGeo(rod?.id, this.myFinish());
    this.rig.bobber.geometry = this.lureGeo(rod?.tackle?.lure, this.gear === 'bait');
    this.myLine.color.copy(this.lineOf(rod?.id).color);
  }

  /** The specialty rod picked for fishing (roddata.js), while it's owned; null for the starter rod. */
  get rod() {
    const id = store.get('fishRod', null);
    return Object.hasOwn(ROD, id) && owns(id) ? ROD[id] : null;
  }

  /** The starter rod and every owned specialty rod, in quickswap order. */
  rodChoices() {
    return [{ id: null, name: 'Starter Rod' }, ...RODS.filter((r) => owns(r.id)).map((r) => ({ id: r.id, name: r.short }))];
  }

  /** A rod posed for a thumbnail (a specialty rod id, or null for the starter rod in its mastered finish): the whole rod rising to the right and away from the camera, the reel's face turned to it, and a short line from the tip to the baited lure. Thickened so the blank and reel read at icon size; seen from +z. */
  rodModel(id) {
    const len = 0.85, tip = ROD_LEN * len * Math.SQRT1_2, drop = tip * 0.4;
    const rod = new THREE.Mesh(this.rodGeo(id, this.myFinish()), this.mat);
    rod.scale.set(2.6, len, 2.6);
    rod.rotation.y = Math.PI / 2;
    const tilt = new THREE.Group();
    tilt.rotation.z = -Math.PI / 4;
    tilt.add(rod);
    this.thumbLine ??= new THREE.CylinderGeometry(1, 1, 1, 5);
    this.thumbLines ??= new Map();
    const hex = '#' + this.lineOf(id).color.getHexString();
    if (!this.thumbLines.has(hex)) this.thumbLines.set(hex, new THREE.MeshBasicMaterial({ color: hex }));
    const line = new THREE.Mesh(this.thumbLine, this.thumbLines.get(hex));
    line.scale.set(0.007, drop, 0.007);
    line.position.set(tip, tip - drop / 2, 0);
    const lure = new THREE.Mesh(this.lureGeo(ROD[id]?.tackle?.lure, true), this.mat);
    lure.scale.setScalar(2.2);
    lure.position.set(tip, tip - drop, 0);
    const pose = new THREE.Group();
    pose.rotation.y = 0.6;
    pose.add(tilt, line, lure);
    const model = new THREE.Group();
    model.add(pose);
    return model;
  }

  /** A rod's quickswap thumbnail. */
  rodIcon(id) {
    const key = id ?? 'starter:' + (this.myFinish() || '');
    this.rodIcons ??= new Map();
    if (!this.rodIcons.has(key)) {
      this.studio ??= new Studio(this.ctx.renderer);
      const model = this.rodModel(id);
      model.rotation.y = Math.PI;
      this.rodIcons.set(key, this.studio.shoot(model, { elev: 0 }).toDataURL());
    }
    return this.rodIcons.get(key);
  }

  /** Opens the quickswap on the rods owned, picking the one in hand. */
  openSwap() {
    if (this.busy || this.ctx.state() !== 'play') return;
    const list = this.rodChoices().map((r) => ({ ...r, img: this.rodIcon(r.id), card: rodCard(ROD[r.id] ?? null) }));
    const at = Math.max(0, list.findIndex((r) => r.id === (this.rod?.id ?? null)));
    this.swap.show(list, at, (id) => { if (!this.equipped || id !== (this.rod?.id ?? null)) this.useRod(id); });
  }

  async pickRod() {
    if (this.picker || this.state !== 'idle' || this.pressed || this.swap.open) return;
    const rods = this.rodChoices(), current = this.rod?.id ?? null;
    if (rods.length < 2) return;
    const picker = this.picker = rodPicker(rods, current);
    document.body.append(picker);
    const choice = await dialog(picker);
    picker.remove();
    if (this.picker !== picker) return;
    this.picker = null;
    if (choice == null || this.state !== 'idle' || this.stowed || this.ctx.state() !== 'play') return;
    const { id } = rods[choice];
    if (id !== current && (!id || owns(id))) this.useRod(id);
  }

  /** A specialty rod was just bought: it becomes the rod R takes out. */
  bought(rod) {
    store.set('fishRod', rod.id);
  }

  /** Picks a rod (a specialty rod id, or null for the starter rod) and takes it out, or swaps it in between casts. */
  useRod(id) {
    const why = this.rodWhy();
    if (why) return this.ctx.toast(why, 1200);
    store.set('fishRod', Object.hasOwn(ROD, id) ? id : null);
    if (!this.equipped) return this.toggle(true);
    if (id === 'predator') masteryRequest?.('read');
    this.dressRig();
    if (this.rod) this.ctx.tips.show(this.rod.id);
    this.sendRod();
  }

  /** A tap on the reel works the lure: it hops `hop` m back and, on a spoon, keeps the beat. */
  tap(tk, since) {
    const zone = ZONES[this.bait.line.zone], before = tk.beat ? rhythmOf(this.castRod, zone, this.work).hot : 0;
    if (this.work.length < SNAG.taps && !(since - (this.work.at(-1) ?? -Infinity) < SNAG.gap)) this.work.push(Math.round(since));
    this.pull(tk.hop);
    this.hop = 1;
    if (!tk.beat) return this.click();
    const hot = rhythmOf(this.castRod, zone, this.work).hot;
    if (hot > before) this.tone('triangle', 1046.5 + hot * 90, 1046.5 + hot * 90, 0.06, 0.04);
    else if (before) {
      this.tone('square', 220, 160, 0.12, 0.04);
      this.jerkUntil = performance.now() + 350;
    } else this.click();
  }

  /** Gives the server back a line that had no bite, with the lure's work. */
  reelIn(left) {
    request({ t: 'reelin', left, ...(this.castRod?.tackle ? { w: this.work } : {}) }).then((r) => this.hold(r));
  }

  /** Metres of line still out to the lure. */
  out() {
    const P = this.ctx.player.pos;
    return Math.round(Math.hypot(P.x - this.land.x, P.z - this.land.z) * 10) / 10;
  }

  /** Keeps the next cast back until the server's `free` (server ms) for a line given up, across a reload too; true when it holds. */
  hold(r) {
    if (r?.free > this.held) store.set('fishHeld', (this.held = r.free));
    return serverNow() < this.held;
  }

  /** The lure caught the bottom: fishing stops until it is worked free or the line is cut. */
  snag() {
    this.snagged = { yaw: this.ctx.cam.yaw, dir: 0, run: 0, done: false, sweeps: 0, ten: 0, rip: 0, red: this.castRod.fight?.red ?? [0.7, 0.95], prog: 0 };
    this.tone('sawtooth', 190, 80, 0.3, 0.06);
    this.noise(0.2, 'lowpass', 900, 300, 0.06, 0.8, 0, this.land);
    this.ctx.tips.show(TOUCH && this.castRod?.tackle?.rip ? 'redline' : 'snag');
    this.setState('snag');
    this.sendRod();
  }

  /** Works the snag free each frame: sweeps of the view, or on braid, tension held in the red band. */
  stepSnag(dt, hold) {
    const S = this.snagged, yaw = this.ctx.cam.yaw, d = Math.atan2(Math.sin(yaw - S.yaw), Math.cos(yaw - S.yaw));
    S.yaw = yaw;
    if (Math.abs(d) > 1e-4) {
      if (Math.sign(d) !== S.dir) Object.assign(S, { dir: Math.sign(d), run: 0, done: false });
      S.run += Math.abs(d);
      if (!S.done && S.run >= SWEEP.rad) {
        S.done = true;
        S.sweeps++;
        this.dip = 0.6;
        this.tone('sawtooth', 160 + S.sweeps * 40, 120 + S.sweeps * 40, 0.12, 0.05);
      }
    }
    if (this.castRod.tackle.rip) {
      S.ten = clamp(S.ten + (hold ? 1.1 : -1.4) * dt, 0, 1);
      S.rip = clamp(S.rip + (S.ten >= S.red[0] && S.ten < S.red[1] ? dt : -dt * 0.5), 0, RIP);
    }
    S.prog = Math.min(1, Math.max(S.sweeps / SWEEP.n, S.rip / RIP));
    if (S.prog >= 1 && this.t * 1000 >= freeMs(this.castRod)) this.unsnag('free');
  }

  /** Ends a snag: 'free' (worked free, the lure comes back) or 'cut' (the lure is lost and a new one takes SNAG.cut to tie on). */
  unsnag(how) {
    request({ t: 'reelin', how, left: this.out(), w: this.work }).then((r) => this.hold(r));
    this.snagged = null;
    if (how === 'free') {
      this.tone('triangle', 660, 990, 0.18, 0.06);
      this.ring(this.land, 0.6);
      return this.lineOut();
    }
    this.tone('sawtooth', 900, 70, 0.2, 0.05);
    this.strip('gone');
    this.tieUntil = performance.now() + SNAG.cut;
    this.bait = null;
    this.setState('retrieve');
    this.sendRod();
  }

  /** Brings the lure `m` m toward the player. */
  pull(m) {
    const P = this.ctx.player.pos, dx = P.x - this.land.x, dz = P.z - this.land.z, dist = Math.hypot(dx, dz);
    if (!m || dist - m <= LINE_IN) return;
    this.land.x += (dx / dist) * m;
    this.land.z += (dz / dist) * m;
    this.wet = this.isWater(this.zone, this.land.x, this.land.z);
    this.land.y = this.wet ? this.surface(this.zone, this.land.x, this.land.z) : heightAt(this.land.x, this.land.z) + 0.05;
  }

  /** The tackle meter: how deep a jig has sunk or how slack a surf line is (both snag at full), a spoon's hot hand, or the snag. */
  tackleHud() {
    if (this.state === 'snag' && this.snagged) return { k: this.castRod.tackle.rip ? 'snag rip' : 'snag', name: 'Snagged', v: this.snagged.prog, ten: this.snagged.ten };
    const line = this.bait?.line, rod = this.castRod, tk = rod?.tackle;
    if (this.state !== 'wait' || !line || !this.wet || !(tk?.sit || tk?.beat)) return null;
    if (tk.beat) {
      const hot = rhythmOf(rod, ZONES[line.zone], this.work).hot;
      return { k: 'hot' + (hot >= tk.full ? ' full' : '') + (performance.now() < (this.jerkUntil || 0) ? ' jerk' : ''), name: 'Hot hand', v: hot / tk.full };
    }
    const v = this.sunk(line);
    if (tk.drop) {
      const since = serverNow() - line.at, g = Math.min(1, tk.drop / sitOf(rod, ZONES[line.zone], line.at));
      return { k: 'jig' + (v < g ? ' drop' : v > 0.7 ? ' warn' : '') + (since - this.nibAt < NIB_TELL ? ' nib' : ''), name: 'Jig', v, g };
    }
    return { k: 'slack' + (v > 0.7 ? ' warn' : ''), name: 'Slack', v };
  }

  /** What a line out with nothing on it shows (the bait taken or the fish gone): the dead-line chip's text, or ''; a Deep-Sea line's is depth.js deepChip. */
  deadLine() {
    if (!this.equipped || this.state !== 'wait' || !this.wet) return '';
    if (this.castRod?.deep) return deepChip(!!this.bait, this.gear);
    if (this.bait) return '';
    return this.gear === 'gone' ? 'Line gone' : 'No bait';
  }

  /** How far (0 to 1) a sinking or dragging lure has gone toward a snag since it was last worked. */
  sunk(line) {
    return Math.min(1, Math.max(0, serverNow() - line.at - (this.work.at(-1) ?? 0)) / sitOf(this.castRod, ZONES[line.zone], line.at));
  }

  lineOut() {
    this.bait = null;
    this.wet = this.isWater(this.zone, this.land.x, this.land.z);
    this.land.y = this.wet ? this.surface(this.zone, this.land.x, this.land.z) : heightAt(this.land.x, this.land.z) + 0.05;
    this.setState('wait');
    this.sendRod();
  }

  wind(dt) {
    const P = this.ctx.player.pos, dx = P.x - this.land.x, dz = P.z - this.land.z, dist = Math.hypot(dx, dz);
    const step = Math.min(dist, LINE.reel * (this.reelK ?? 1) * dt);
    if (dist - step <= LINE_IN) {
      if (this.bait) this.reelIn(Math.max(0, dist - step));
      this.bait = null;
      this.setState('retrieve');
      this.sendRod();
      return;
    }
    this.land.x += (dx / dist) * step;
    this.land.z += (dz / dist) * step;
    this.wet = this.isWater(this.zone, this.land.x, this.land.z);
    this.land.y = this.wet ? this.surface(this.zone, this.land.x, this.land.z) : heightAt(this.land.x, this.land.z) + 0.05;
    this.clickClock -= dt;
    if (this.clickClock <= 0) {
      this.clickClock = 0.06;
      this.click();
    }
    this.sendClock = (this.sendClock || 0) - dt;
    if (this.sendClock <= 0) {
      this.sendClock = 0.25;
      this.sendRod();
    }
  }


  /** The catch card: a landed catch, or a lost one (`snap`: the line snapped), named only when `named` (namedLoss). */
  showCard(c, ok, snap = false, named = true) {
    this.card.show(catchFind(c, ok, snap, named));
  }


  update(dt) {
    const { player: P, state, cam, avatar, camera } = this.ctx;
    const playing = state() === 'play';
    if (this.picker && (!playing || this.stowed || this.state !== 'idle')) {
      this.picker.click();
      this.picker = null;
    }
    this.time += dt;
    this.updateRings(dt);
    this.updateRemote(dt);
    this.frenzies?.update(dt);
    this.piles?.update(dt);
    this.card.update();
    this.board.update();
    if (playing) this.watchDeep(dt);
    if (!this.equipped) {
      this.zone = playing ? this.findZone() : null;
      return;
    }
    const zone = this.findZone();
    if (zone && zone !== this.zone && !zone.fresh && !this.zone.fresh && !BUSY.has(this.state)) {
      this.zone = zone;
    }
    if (!zone || zone !== this.zone || this.ctx.clubGear?.active) {
      this.toggle(false);
      return;
    }
    const hold = playing && !this.stowed && (this.mouseHeld || this.keyHeld || this.touchHeld);
    this.reeling = hold;
    const pressed = playing && !this.stowed && this.pressed;
    this.pressed = false;
    if (pressed && !this.el.card.hidden && this.state === 'idle' && performance.now() > this.card.until - 4400) this.el.card.hidden = true;
    const run = playing ? dt : 0;
    this.t += run;
    const t = this.t;
    let tilt = 0.9, rate = 8;
    this.aim.visible = false;
    switch (this.state) {
      case 'idle':
        if (this.view.item) tilt = 0.55;
        if (pressed && performance.now() < (this.tieUntil || 0)) this.ctx.toast('Tying on a new lure', 1000);
        else if (pressed && (performance.now() < (this.windUntil || 0) || castHeld(serverNow(), this.held))) this.ctx.toast('Line still coming in', 1000);
        else if (pressed && this.rod?.salt && this.zone.fresh) this.ctx.toast(this.rod.short + ' needs salt water', 1400);
        else if (pressed && this.shallow()) this.ctx.toast(this.shallow(), 2200);
        else if (pressed && items().length >= room()) this.ctx.toast(FULL, 2200);
        else if (pressed) {
          this.redirect = null;
          if (this.gear !== 'bait') {
            this.gear = 'bait';
            this.dressRig();
            this.tone('triangle', 2400, 2400, 0.03, 0.025);
            this.tone('triangle', 2000, 2000, 0.03, 0.025, 0.06);
            this.sendRod();
          }
          if (this.rod?.deep) {
            this.power = 1;
            this.cast();
          } else this.setState('charge');
        }
        break;
      case 'charge':
        if (!this.redirect) this.power = pingPong(t * (this.rod?.cast?.speed ?? 1), 0.9);
        tilt = 0.9 - 1.35 * Math.min(1, t / 0.35);
        rate = 14;
        {
          const hot = this.power >= (this.rod?.cast?.perfect ?? PERFECT), d = (hot ? this.rod?.cast?.far ?? LINE.far : LINE.near + this.power * LINE.bar) * (this.rod?.reach ?? 1);
          const ax = P.pos.x - Math.sin(cam.yaw) * d, az = P.pos.z - Math.cos(cam.yaw) * d, wet = this.isWater(this.zone, ax, az);
          this.aim.position.set(ax, (wet ? this.surface(this.zone, ax, az) : heightAt(ax, az)) + 0.04, az);
          this.aim.scale.setScalar(camera.position.distanceTo(this.aim.position) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * AIM_SIZE * (1 + (hot ? Math.sin(this.time * 18) * 0.15 : 0)));
          this.aim.material.color.set(hot ? '#f2a900' : '#ffffff');
          this.aim.visible = true;
          if (hot && !this.aimHot) this.tone('triangle', 1318.5, 1318.5, 0.12, 0.05);
          this.aimHot = hot;
          if (playing && (this.redirect ? pressed || t >= this.aimUntil : !hold && !this.redirectCast(wet, false))) this.cast();
        }
        break;
      case 'flight': {
        if (pressed && t < this.flight && this.redirectCast(this.wet, true)) break;
        tilt = t < 0.15 ? 1.5 : 1.1;
        rate = 20;
        const u = Math.min(1, t / this.flight);
        this.bob.lerpVectors(this.from, this.land, u);
        this.bob.y += this.arc * 4 * u * (1 - u);
        if (u >= 1) this.landed();
        break;
      }
      case 'wait': {
        const tk = this.bait && this.castRod?.tackle, taps = !!(tk?.sit || tk?.beat);
        tilt = 1.1 + Math.sin(this.time * 0.8) * 0.03 - (this.hop || 0) * 0.25;
        if (this.dropping) {
          if (pressed) this.spoolOn = true;
          this.spoolHolds(pressed, hold);
        }
        if (!hold) this.spoolOn = false;
        this.holdT = hold ? (this.holdT || 0) + run : 0;
        this.winding = hold && run > 0 && !this.spoolOn && (!taps || this.holdT > TAP_HOLD);
        if (this.winding) {
          tilt = 0.95;
          rate = 12;
          this.wind(run);
          if (this.state !== 'wait') break;
          if (tk?.sit && this.bait?.line && (this.workClock = (this.workClock || 0) - run) <= 0) {
            this.workClock = 0.4;
            if (this.work.length < SNAG.taps) this.work.push(Math.round(serverNow() - this.bait.line.at));
          }
        }
        this.hop = Math.max(0, (this.hop || 0) - run * 2.5);
        if (!this.bait?.line || !this.wet || !playing) break;
        if (this.bait.line.dp && !this.bait.line.b) {
          this.dropStep();
          break;
        }
        this.waitBite(pressed);
        break;
      }
      case 'snag':
        tilt = 1.35 + Math.sin(this.time * 24) * 0.02;
        rate = 14;
        if (run) this.stepSnag(run, hold);
        break;
      case 'bite':
        tilt = 1.2 + Math.sin(this.time * 30) * 0.04 * this.temper.tell[1];
        this.dip = Math.max(this.dip, this.temper.tell[1] * 0.8);
        if ((this.biteRing = (this.biteRing || 0) - dt) <= 0) {
          this.biteRing = 0.45;
          this.ring(this.bob, 0.7);
        }
        if (pressed) this.hook();
        else if (playing && serverNow() > this.biteEnd) {
          this.missed(false);
          this.catch = null;
          this.lineOut();
        }
        break;
      case 'reel':
        if (run) this.stepReel(run, hold);
        if (this.mg?.fab) tilt = 0.42 - (hold ? 0.18 : 0) + Math.sin(this.time * 31) * 0.05 * (0.4 + this.mg.tension);
        else if (this.mg) tilt = 0.7 - (hold ? 0.2 : 0) + Math.sin(this.time * 23) * 0.03 * (0.3 + this.mg.d);
        rate = 12;
        break;
      case 'ambush': {
        const u = Math.min(1, t / (AMBUSH.beat / 1000)), k = Math.min(1, t / 0.3), side = 3.5 * (1 - k) * (1 - k);
        tilt = t < 0.45 ? 1.5 + Math.sin(this.time * 40) * 0.12 : 1.15 + Math.sin(this.time * 17) * 0.05;
        rate = 22;
        this.shade.visible = true;
        this.shade.position.set(this.land.x + Math.cos(this.ctx.cam.yaw) * side, this.land.y + 0.02, this.land.z - Math.sin(this.ctx.cam.yaw) * side);
        this.shade.scale.setScalar((2.6 + u * 1.6) * (this.shadeK || 1));
        this.shade.material.opacity = 0.75 * Math.min(1, t / 0.2) * (1 - Math.max(0, u - 0.75) / 0.25);
        if (u >= 1 && this.taken?.line) this.ambushFight();
        break;
      }
      case 'retrieve':
        tilt = this.view.item ? 0.6 : 0.8;
        this.clickClock -= run;
        if (this.clickClock <= 0) {
          this.clickClock = 0.07;
          this.click();
        }
        if (t > 0.6 && performance.now() >= (this.windUntil || 0)) this.setState('idle');
        break;
    }
    this.tilt += (tilt - this.tilt) * (1 - Math.exp(-rate * dt));
    this.dip *= Math.exp(-(this.state === 'bite' ? 2 : 6) * dt);
    this.updateRig(dt, cam, avatar, camera, P);
    this.updateHud(camera);
  }

  updateRig(dt, cam, avatar, camera, P) {
    const r = this.rig, fp = cam.fpView;
    const m = this.state === 'reel' ? this.mg : null;
    const roll = m?.fab ? -m.rod * 0.45 - Math.max(0, Math.sin(this.time * 17)) * 0.1 * m.pull : m ? Math.sin(this.time * 9) * 0.06 * (0.4 + m.d) : this.state === 'wait' && this.winding ? Math.sin(this.time * 14) * 0.05 : this.state === 'snag' ? Math.sin(this.time * 31) * 0.03 + this.dip * 0.08 * (this.snagged?.dir || 0) : 0;
    const planted = this.stowed && !P.driving;
    selfAngler(this, avatar.angler, { fp, roll, held: this.reeling });
    if (!planted) this.plant = null;
    else if (!this.plant || this.ctx.deck?.()) {
      avatar.root.updateWorldMatrix(true, false);
      this.local.rotation.set(0.6, 0, 0.12);
      this.local.position.set(-0.45, -0.3, 0.6);
      this.local.updateMatrix();
      this.plant = (this.plant ?? new THREE.Matrix4()).multiplyMatrices(avatar.root.matrixWorld, this.local.matrix);
    }
    r.rod.visible = planted || (!fp && !this.stowed);
    this.fp.visible = fp && !this.stowed;
    if (planted) {
      r.rod.matrix.copy(this.plant);
      r.rod.matrixWorld.copy(this.plant);
      r.rod.matrixWorldNeedsUpdate = false;
      this.tip.set(0, ROD_LEN, 0).applyMatrix4(this.plant);
    } else if (fp) {
      this.dressFp();
      this.fp.position.copy(FP_GRIP).applyQuaternion(camera.quaternion).add(camera.position);
      this.fp.quaternion.copy(camera.quaternion);
      this.fpRod.rotation.set(-this.tilt, 0.08 + roll, -0.12);
      this.fp.updateMatrixWorld(true);
      this.tip.set(0, ROD_LEN, 0).applyMatrix4(this.fpRod.matrixWorld);
    } else {
      this.tip.copy(this.poseRod(r.rod, avatar, this.tilt, roll));
    }
    this.placeBobber(dt, r, P);
    this.placeShade();
    this.placeCatch(dt);
  }

  /** A Fabled's shadow under the water past the bobber, as long as the creature, drifting with its pull. */
  placeShade() {
    const m = this.mg;
    if (this.state === 'ambush') return;
    if (!m?.fab || this.state !== 'reel' || this.leap?.full) {
      this.shade.visible = false;
      return;
    }
    const yaw = this.ctx.cam.yaw, k = this.catch.cm / 100, off = m.pull * k * 0.25, out = k * 0.3;
    this.shade.visible = true;
    this.shade.position.set(this.bob.x + Math.cos(yaw) * off - Math.sin(yaw) * out, this.land.y + 0.02, this.bob.z - Math.sin(yaw) * off - Math.cos(yaw) * out);
    this.shade.rotation.y = yaw + m.pull * 0.4;
    this.shade.scale.setScalar(k * 0.5);
    this.shade.material.opacity = (m.phase === 2 ? 0.3 : 0.62) + Math.sin(this.time * 1.7) * 0.06;
  }

  dressFp() {
    const look = this.ctx.look();
    if (look === this.fpLook) return;
    this.fpLook = look;
    const arm = armLook(look);
    this.handMat.color.set(arm.hand);
    this.sleeveMat.color.set(arm.kind === 'long' ? arm.sleeve : arm.skin);
  }

  placeCatch(dt) {
    const v = this.view;
    if (!v.item) return;
    const yaw0 = this.ctx.cam.yaw;
    if (this.leap?.full) {
      const u = Math.min(1, this.leap.t / LEAP_FULL), k = v.k, s = this.leap.side;
      this.tmp.set(this.bob.x + Math.cos(yaw0) * (u - 0.5) * k * 0.6 * s - Math.sin(yaw0) * k * 0.3, this.land.y + Math.sin(Math.PI * u) * k * 0.32 - k * 0.06, this.bob.z - Math.sin(yaw0) * (u - 0.5) * k * 0.6 * s - Math.cos(yaw0) * k * 0.3);
      v.pose(this.tmp, yaw0 + (s > 0 ? 0 : Math.PI), (0.5 - u) * 1.5, Math.sin(u * Math.PI) * 0.4);
      return;
    }
    if (this.release && v.full) {
      const r = this.release, sink = Math.max(0, r.t - (RELEASE - 2)) * v.k * 0.08;
      r.t += dt;
      if (r.t > RELEASE) {
        this.release = null;
        return v.hide();
      }
      this.tmp.copy(r.at).setY(this.surface(this.zone, r.at.x, r.at.z) - v.k * 0.03 - sink);
      v.pose(this.tmp, r.yaw + Math.sin(r.t * 0.35) * 0.25, Math.sin(r.t * 0.8) * 0.04, Math.sin(r.t * 0.9) * 0.12);
      return;
    }
    if (this.leap) {
      const u = Math.min(1, this.leap.t / 0.85), yaw = this.ctx.cam.yaw;
      this.tmp.set(this.land.x + Math.cos(yaw) * (u - 0.5) * 2.2, this.land.y + Math.sin(Math.PI * u) * 1.9 - 0.4 + v.k * 0.5, this.land.z - Math.sin(yaw) * (u - 0.5) * 2.2);
      v.place(this.tmp, this.time, 1, (0.5 - u) * 2.6);
      return;
    }
    if (!['retrieve', 'idle'].includes(this.state) || performance.now() > this.showUntil) return v.hide();
    const { cam, camera, avatar } = this.ctx;
    if (cam.fpView) this.tmp.set(0.2, 0.1, -1).applyQuaternion(camera.quaternion).add(camera.position);
    else this.tmp.copy(SHOW).applyMatrix4(avatar.root.matrixWorld);
    v.place(this.tmp, this.time, v.item.kind === 'fish' ? 1 : 0.3);
  }

  poseRod(rod, avatar, tilt, roll) {
    const root = avatar.root, hand = avatar.hand?.isObject3D ? avatar.hand : null;
    if (avatar.rodW > 0.01) {
      avatar.body.updateWorldMatrix(true, false);
      rod.matrix.multiplyMatrices(avatar.body.matrixWorld, avatar.rodM);
      rod.matrixWorld.copy(rod.matrix);
      rod.matrixWorldNeedsUpdate = false;
      return new THREE.Vector3(0, ROD_LEN, 0).applyMatrix4(rod.matrixWorld);
    }
    root.updateWorldMatrix(true, false);
    this.local.rotation.set(tilt, roll, 0.3);
    this.local.position.copy(GRIP);
    this.local.updateMatrix();
    rod.matrix.multiplyMatrices(root.matrixWorld, this.local.matrix);
    if (hand) {
      hand.updateWorldMatrix(true, false);
      rod.matrix.setPosition(this.tmp.setFromMatrixPosition(hand.matrixWorld));
    }
    rod.matrixWorld.copy(rod.matrix);
    rod.matrixWorldNeedsUpdate = false;
    return new THREE.Vector3(0, ROD_LEN, 0).applyMatrix4(rod.matrixWorld);
  }

  placeBobber(dt, r, P) {
    const s = this.state, tip = this.tip;
    let sag = 0.05;
    if (s === 'idle' || s === 'charge' || s === 'off') {
      this.bob.set(tip.x + Math.sin(this.time * 1.7) * 0.04, tip.y - HANG, tip.z + Math.cos(this.time * 1.3) * 0.03);
    } else if (s === 'wait' || s === 'bite') {
      let x = this.land.x, z = this.land.z;
      if (s === 'bite' && this.temper.drag) {
        const dx = x - P.pos.x, dz = z - P.pos.z, len = Math.hypot(dx, dz) || 1, u = Math.min(1, this.t / 0.45) * 0.9 + Math.sin(this.time * 11) * 0.05;
        x += (dz / len) * u;
        z -= (dx / len) * u;
      } else if (s === 'bite') x += Math.sin(this.time * 17) * 0.04 * this.temper.tell[1];
      const tk = this.castRod?.tackle, line = this.bait?.line;
      let y = this.land.y + 0.02 + Math.sin(this.time * 2.1) * 0.015 - this.dip * 0.12;
      sag = s === 'wait' ? 0.12 : 0.03;
      if (tk?.wander) {
        const e = Math.min(1, (this.time - (this.landT ?? -Infinity)) / 3);
        x += (Math.sin(this.time * 0.37) * tk.wander + Math.sin(this.time * 1.3) * 0.15) * e;
        z += Math.cos(this.time * 0.29 + 1) * tk.wander * e;
        y = this.land.y - 0.03 - this.dip * 0.1;
        if (s === 'wait' && line && this.gear === 'bait' && (this.wakeClock = (this.wakeClock || 0) - dt) <= 0) {
          this.wakeClock = 1.1;
          this.ring(this.tmp.set(x, this.land.y, z), 0.35);
        }
      } else if (tk?.drop) {
        y = this.land.y - 0.15 - (line ? this.sunk(line) : 0) * 0.5 + this.hop * 0.3 - this.dip * 0.1;
      } else if (tk?.sit) {
        const k = s === 'wait' && line ? this.sunk(line) : 0, dx = x - P.pos.x, dz = z - P.pos.z, len = Math.hypot(dx, dz) || 1;
        x += (dz / len) * k * 1.6;
        z -= (dx / len) * k * 1.6;
        y = this.land.y - 0.25 - this.dip * 0.1;
        sag = 0.02 + k * 0.22;
      } else if (tk?.beat) {
        y = this.land.y - 0.08 - this.dip * 0.1;
        r.bobber.rotation.y = this.time * 14;
      } else if (tk) y = this.land.y - 0.2 - this.dip * 0.1;
      if (s === 'wait' && !line) {
        y = this.land.y + (tk ? -0.05 : 0.03);
        sag = 0.35;
      }
      r.bobber.rotation.z = s === 'wait' && !line && !tk ? 1.35 : 0;
      this.bob.set(x, y, z);
    } else if (s === 'reel' && this.mg) {
      const fab = this.mg.fab, k = fab ? 0 : this.mg.prog * 0.6;
      const side = fab ? this.mg.show * 7 : (this.mg.fish - 0.5) * 3;
      const x = this.land.x + (P.pos.x - this.land.x) * k + Math.cos(this.ctx.cam.yaw) * side;
      const z = this.land.z + (P.pos.z - this.land.z) * k - Math.sin(this.ctx.cam.yaw) * side;
      this.bob.set(x, this.land.y - (fab && this.mg.phase === 2 ? 0.35 : 0.04) + Math.sin(this.time * 11) * 0.02, z);
      sag = fab ? 0 : 0.01;
    } else if (s === 'ambush') {
      const k = Math.min(1, this.t / 0.2), shake = 0.14 * (1 - Math.min(1, this.t / 1.2));
      this.bob.set(this.land.x + Math.sin(this.time * 31) * shake, this.land.y - 0.4 * k, this.land.z + Math.cos(this.time * 27) * shake);
      sag = 0;
    } else if (s === 'retrieve') {
      const u = Math.min(1, this.t / 0.6);
      this.bob.lerp(this.tmp.set(tip.x, tip.y - HANG, tip.z), 1 - Math.exp(-dt * 6 / Math.max(0.05, 1 - u)));
      sag = 0.04;
    } else if (s === 'snag') {
      this.bob.set(this.land.x, this.land.y - 0.3, this.land.z);
      sag = 0;
    } else if (s === 'flight') {
      sag = 0.02;
    }
    if (!(s === 'wait' || s === 'bite') || !this.castRod?.tackle?.beat) r.bobber.rotation.y = 0;
    if (s !== 'wait') r.bobber.rotation.z = 0;
    r.line.visible = true;
    r.bobber.visible = this.gear !== 'gone';
    r.bobber.position.copy(this.bob);
    this.drawLine(r, tip, this.bob, sag, this.wet && (s === 'wait' || s === 'bite' || s === 'snag') ? this.land.y : null, this.gear === 'gone' ? 0 : 0.12, dt);
  }

  /** Sags the line from the rod tip `a` to the lure `b`, easing the rig's sag toward `sag` over `dt` so a change of state (a landing, the server's line) never snaps it. With the water's `surf` height over a sunk lure, the line meets the water straight above it and drops to it, so it enters where the lure landed. */
  drawLine(r, a, b, sag, surf = null, tie = 0.12, dt = 0) {
    r.sag += (sag - r.sag) * (1 - Math.exp(-SAG_EASE[sag > r.sag ? 0 : 1] * dt));
    const arr = r.line.geometry.attributes.position.array, N = r.N, sub = surf !== null && b.y < surf - 0.02, M = sub ? N - 1 : N;
    const ey = sub ? surf : b.y + tie, d = a.distanceTo(b);
    const mx = (a.x + b.x) / 2, my = (a.y + ey) / 2 + 0.06 - d * r.sag, mz = (a.z + b.z) / 2;
    for (let i = 0; i < M; i++) {
      const u = i / (M - 1), w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
      arr[i * 3] = w0 * a.x + w1 * mx + w2 * b.x;
      arr[i * 3 + 1] = w0 * a.y + w1 * my + w2 * ey;
      arr[i * 3 + 2] = w0 * a.z + w1 * mz + w2 * b.z;
    }
    if (sub) arr.set([b.x, b.y, b.z], (N - 1) * 3);
    r.line.geometry.attributes.position.needsUpdate = true;
  }

  /** Shows the catch streak while a rod it counts on is out, as the server last told it (net/ledger.js fishStreak). */
  streakHud() {
    const sk = fishStreak(), c = streakChip(this.rod, sk), key = c && c.n + '/' + c.max + '/' + c.from;
    if (sk === null) askStreak();
    if (c) this.ctx.tips.show('streak');
    if (key === this.skKey) return;
    this.skKey = key;
    this.el.streak.hidden = !c;
    if (c) paintStreak(this.el, c);
  }

  updateHud(camera) {
    this.streakHud();
    const perfect = this.rod?.cast?.perfect ?? PERFECT;
    if (this.state === 'charge') this.meter.show(this.power, { at: (perfect + 1) / 2, tol: (1 - perfect) / 2 });
    else this.meter.hide();
    const sp = this.spoolHud();
    if (sp) this.spool.paint(sp);
    else this.spool.hide();
    const el = this.el, tk = this.tackleHud(), biting = this.state === 'bite', m = this.mg, dead = this.deadLine();
    const at = tk || biting || m || dead ? this.anchor(camera) : null;
    el.tackle.hidden = !tk || !at;
    el.bite.hidden = !biting || !at;
    el.reel.hidden = !m || !at;
    el.dead.hidden = !dead || !at;
    if (!at) return;
    for (const e of [el.tackle, el.bite, el.reel, el.dead]) if (!e.hidden) e.style.transform = at;
    if (dead && el.deadName.textContent !== dead) el.deadName.textContent = dead;
    if (tk) paintTackle(el, tk);
    if (!m) return;
    if (el.alert.textContent) {
      const now = performance.now();
      if (this.alertLive?.(m)) this.alertUntil = now + ALERT_LIVE;
      if (now > this.alertUntil + (this.alertLive ? ALERT_LIVE : ALERT_FADE)) el.alert.textContent = '';
      else el.alert.classList.toggle('out', now > this.alertUntil);
    }
    paintReel(el, m, m.phase ? (m.fab ? phaseOf(m, namedLoss(this.book.data, m.fab, m.seen)) : PHASES[m.phase]) : '', m.fab ? sweepTo(m) : undefined);
    this.myLine.color.setRGB(0.14 + m.tension * 0.75, 0.15 - m.tension * 0.1, 0.18 - m.tension * 0.1);
  }

  /** The bobber's place on screen as a CSS transform, kept clear of the edges, or null while it is behind the camera. */
  anchor(camera) {
    this.tmp.copy(this.bob).project(camera);
    if (this.tmp.z >= 1) return null;
    const x = clamp((this.tmp.x + 1) / 2 * innerWidth, 60, innerWidth - 140), y = clamp((1 - this.tmp.y) / 2 * innerHeight, 170, innerHeight - 70);
    return 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
  }

  ring(at, size) {
    const m = this.rings.find((x) => x.userData.life <= 0) || this.rings[0];
    m.position.set(at.x, at.y + 0.03, at.z);
    m.userData.life = 1;
    m.userData.size = size;
    m.visible = true;
  }

  updateRings(dt) {
    for (const m of this.rings) {
      if (m.userData.life <= 0) continue;
      m.userData.life -= dt * 0.9;
      const k = 1 - Math.max(0, m.userData.life);
      m.scale.setScalar(0.1 + k * m.userData.size);
      m.material.opacity = Math.max(0, m.userData.life) * 0.7;
      if (m.userData.life <= 0) m.visible = false;
    }
  }

  sendRod(to) {
    const wet = this.equipped && ['wait', 'bite', 'reel', 'ambush', 'snag'].includes(this.state);
    const f = this.equipped && this.myFinish(), rod = this.equipped && this.rod, m = this.state === 'reel' && this.mg?.fab ? this.mg : null;
    const fb = m && [m.fab, m.phase, +m.show.toFixed(2), +m.tension.toFixed(2), this.leap?.full ? 1 : 0, Math.round(this.catch.cm)];
    this.ctx.net?.send('fishrod', { on: this.equipped ? 1 : 0, b: wet ? [+this.land.x.toFixed(2), +this.land.y.toFixed(2), +this.land.z.toFixed(2)] : null, ...(f ? { f } : {}), ...(rod ? { r: rod.id } : {}), ...(fb ? { fb } : {}), ...(this.equipped && this.state === 'snag' ? { s: 1 } : {}), ...(this.equipped && this.state === 'bite' ? { k: 1 } : {}), ...(m === null && this.state === 'reel' && this.mg ? { g: +this.mg.tension.toFixed(2) } : {}), ...(this.equipped && this.gear !== 'bait' ? { l: this.gear === 'gone' ? 2 : 1 } : {}) }, to);
  }

  /** A remote player's Fabled fight from their 'fishrod' message: [id, phase, pull, tension, breaching, cm], checked, or null. */
  remoteFight(fb) {
    const f = Array.isArray(fb) && FAB[fb[0]];
    if (!f) return null;
    const n = (v, lo, hi) => clamp(Number.isFinite(v) ? v : lo, lo, hi);
    return { id: f.id, item: f, phase: n(fb[1], 1, 5), pull: n(fb[2], -1, 1), tension: n(fb[3], 0, 1), breach: fb[4] === 1, cm: n(fb[5], f.cm[0], f.cm[1]) };
  }

  attachNet(net) {
    if (!net) return;
    net.on('join', (peer) => { if (this.equipped) this.sendRod(peer.id); });
    net.on('leave', (peer) => this.dropRemote(peer.id));
    this.remoteView = (e) => e.view || (e.view = new CatchView(this.models, this.ctx.scene));
    net.on('fishrod', (d, id) => {
      if (!d || typeof d !== 'object') return;
      if (!d.on) return this.dropRemote(id);
      const b = Array.isArray(d.b) && d.b.length === 3 && d.b.every(Number.isFinite) ? new THREE.Vector3(d.b[0], d.b[1], d.b[2]) : null;
      let e = this.remote.get(id);
      const fresh = !e;
      if (!e) this.remote.set(id, (e = { rig: this.makeRig(this.ctx.scene), lastCatch: 0, seed: Math.random() * 6 }));
      const fb = b && this.remoteFight(d.fb);
      peerLine(e, b, fb, fresh);
      e.b = b;
      e.snag = d.s === 1;
      e.bite = d.k === 1;
      e.fight = Number.isFinite(d.g) ? clamp(d.g, 0, 1) : null;
      e.tackle = Object.hasOwn(ROD, d.r) ? ROD[d.r].tackle ?? null : null;
      e.fb = fb;
      if (e.fb?.breach && !e.leap) {
        e.leap = { t: 0, side: Math.sign(e.fb.pull) || 1 };
        e.release = null;
        this.remoteView(e).showFull(e.fb.item, e.fb.cm);
      }
      e.rig.rod.geometry = this.rodGeo(d.r, d.f);
      e.gear = d.l === 2 ? 'gone' : d.l === 1 ? 'bare' : 'bait';
      e.rig.bobber.geometry = this.lureGeo(e.tackle?.lure, e.gear === 'bait');
      e.rig.line.material = this.lineOf(d.r);
    });
    net.on('fishcatch', (d, id, peer) => {
      const it = BY_ID[d?.id];
      if (!it || !peer) return;
      const now = performance.now();
      const e = this.remote.get(id);
      if (e && now - e.lastCatch < 4000) return;
      if (e) e.lastCatch = now;
      const kg = clamp(Number(d.kg) || it.kg[0], it.kg[0], it.kg[1] * 1.5);
      if (it.fabled) {
        if (e?.p) {
          this.remoteView(e).showFull(it, lengthOf(it, kg));
          e.release = { t: 0, at: e.p.clone() };
          e.leap = null;
        }
        return;
      }
      const shiny = d.s === 1 && !!it.shiny;
      if (e) {
        this.remoteView(e).show(it, lengthOf(it, kg), shiny);
        e.showUntil = now + 6000;
      }
    });
  }

  dropRemote(id) {
    const e = this.remote.get(id);
    if (!e) return;
    for (const o of [e.rig.rod, e.rig.bobber, e.rig.line, e.view?.root, e.shade]) o?.removeFromParent();
    const avatar = this.ctx.players?.entries?.get(id)?.avatar;
    if (avatar) avatar.angler.on = false;
    e.shade?.material.dispose();
    e.rig.line.geometry.dispose();
    this.remote.delete(id);
  }

  updateRemote(dt) {
    if (!this.remote.size) return;
    const entries = this.ctx.players?.entries;
    for (const [id, e] of this.remote) {
      const p = entries?.get(id);
      const root = p?.avatar?.root;
      const show = !!root && root.visible && root.parent === this.ctx.scene;
      const r = e.rig, fb = e.fb;
      r.rod.visible = r.line.visible = show;
      if (p?.avatar) peerAngler(e, dt, this.time, p.avatar.angler, { show, tilt: fb || e.fight !== null ? 0.45 : e.snag ? 1.35 + Math.sin(this.time * 24) * 0.02 : e.bite ? 1.2 + Math.sin(this.time * 30) * 0.04 : e.b ? 1.1 : 0.9, roll: fb ? -Math.max(0, Math.sin(this.time * 17)) * 0.1 * fb.pull : e.fight !== null ? -Math.max(0, Math.sin(this.time * 13)) * 0.1 * (0.4 + e.fight) : 0 });
      r.bobber.visible = show && e.gear !== 'gone';
      if (e.view?.item && !e.view.full && (!show || e.b || performance.now() > e.showUntil)) e.view.hide();
      if (!show) {
        if (e.view?.full) e.view.hide();
        e.leap = e.release = null;
        if (e.shade) e.shade.visible = false;
        continue;
      }
      const fg = e.fight, A = p.avatar.angler, tip = this.poseRod(r.rod, p.avatar, A.tilt, A.roll), tk = e.tackle;
      if (e.b) {
        e.p = e.p ? e.p.lerp(e.b, 1 - Math.exp(-dt * 6)) : e.b.clone();
        e.side = (e.side || 0) + ((fb ? fb.pull * 7 : fg !== null ? Math.sin(this.time * 2.3 + id.length) * 2.5 : 0) - (e.side || 0)) * (1 - Math.exp(-dt * 4));
        const dx = e.p.x - root.position.x, dz = e.p.z - root.position.z, len = Math.hypot(dx, dz) || 1, k = this.time + id.length, w = !e.snag && !fb && tk?.wander;
        const y = e.snag ? -0.3 : e.bite ? -0.12 : w ? -0.03 : tk && !fb ? (tk.beat ? -0.08 : -0.2) : 0.02 + Math.sin(k * 2.1) * 0.015 - (fb?.phase === 2 ? 0.35 : 0);
        r.bobber.position.set(e.p.x - (dz / len) * e.side + (w ? Math.sin(k * 0.37) * w : 0), e.p.y + y, e.p.z + (dx / len) * e.side + (w ? Math.cos(k * 0.29 + 1) * w : 0));
        r.bobber.rotation.y = tk?.beat && !e.snag && !fb ? this.time * 14 : 0;
      } else {
        e.p = null;
        e.side = 0;
        r.bobber.position.set(tip.x, tip.y - HANG, tip.z);
        r.bobber.rotation.y = 0;
      }
      this.drawLine(r, tip, r.bobber.position, fb || fg !== null || e.snag ? 0 : e.b ? 0.12 : 0.05, e.p ? e.p.y : null, e.gear === 'gone' ? 0 : 0.12, dt);
      if ((fg !== null || e.bite) && e.p && (e.ringAt = (e.ringAt || 0) - dt) <= 0) {
        e.ringAt = e.bite ? 0.45 : 0.9 - (fg ?? 0) * 0.5;
        this.ring(r.bobber.position, e.bite ? 0.7 : 0.9);
      }
      this.remoteFabled(e, dt, root);
      if (e.view?.item && !e.view.full) e.view.place(this.tmp.copy(SHOW).applyMatrix4(p.avatar.root.matrixWorld), this.time, e.view.item.kind === 'fish' ? 1 : 0.3);
    }
  }

  /** A remote player's Fabled, as their line shows it: its shadow past the bobber, its breaches and its release, full size. */
  remoteFabled(e, dt, root) {
    const fb = e.fb, v = e.view, bob = e.rig.bobber.position;
    const dx = bob.x - root.position.x, dz = bob.z - root.position.z, len = Math.hypot(dx, dz) || 1, fx = dx / len, fz = dz / len;
    if (fb && e.b && !e.leap) {
      if (!e.shade) this.ctx.scene.add((e.shade = new THREE.Mesh(this.shade.geometry, this.shade.material.clone())));
      const k = fb.cm / 100;
      e.shade.visible = true;
      e.shade.position.set(bob.x + fx * k * 0.3, e.p.y + 0.02, bob.z + fz * k * 0.3);
      e.shade.rotation.y = Math.atan2(-fx, -fz);
      e.shade.scale.setScalar(k * 0.5);
      e.shade.material.opacity = fb.phase === 2 ? 0.3 : 0.6;
    } else if (e.shade) e.shade.visible = false;
    if (!v?.full) return;
    if (e.leap) {
      const u = Math.min(1, (e.leap.t += dt) / LEAP_FULL), k = v.k, s = e.leap.side, a = (u - 0.5) * k * 0.6 * s;
      v.pose(this.tmp.set(bob.x - fz * a + fx * k * 0.3, (e.p?.y ?? bob.y) + Math.sin(Math.PI * u) * k * 0.32 - k * 0.06, bob.z + fx * a + fz * k * 0.3), Math.atan2(-s * fx, -s * fz), (0.5 - u) * 1.5, Math.sin(u * Math.PI) * 0.4);
      if (u >= 1) {
        e.leap = null;
        v.hide();
      }
    } else if (e.release) {
      const rl = e.release, sink = Math.max(0, rl.t - (RELEASE - 2)) * v.k * 0.08;
      if ((rl.t += dt) > RELEASE) {
        e.release = null;
        return v.hide();
      }
      v.pose(this.tmp.copy(rl.at).setY(rl.at.y - v.k * 0.03 - sink), Math.atan2(-fx, -fz) + Math.sin(rl.t * 0.35) * 0.25, Math.sin(rl.t * 0.8) * 0.04, Math.sin(rl.t * 0.9) * 0.12);
    } else v.hide();
  }

  audio() {
    const s = this.ctx.sound;
    return s?.live?.() && s.sfx ? s.ctx : null;
  }

  bus(at) {
    const s = this.ctx.sound;
    return at && s.panTo ? s.out(s.panTo(at.x, at.z)) : s.sfx;
  }

  tone(type, f0, f1, dur, vol, delay = 0, at = null) {
    const ctx = this.audio();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.bus(at));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, type, f0, f1, vol, q = 0.8, delay = 0, at = null) {
    const ctx = this.audio(), buf = this.ctx.sound.white;
    if (!ctx || !buf) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.bus(at));
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  whoosh(p) {
    this.noise(0.38, 'bandpass', 450, 1900, 0.07 + 0.06 * p, 1.1);
  }

  plop(v) {
    this.tone('sine', 540, 170, 0.14, 0.14 * v, 0, this.land);
    this.noise(0.12, 'lowpass', 1200, 400, 0.05 * v, 0.7, 0.01, this.land);
  }

  splash(tier) {
    this.noise(0.45, 'lowpass', 1600, 450, 0.16 + tier * 0.03, 0.6, 0, this.land);
    this.tone('sine', 300, 110, 0.22, 0.13, 0, this.land);
    this.tone('sine', 420, 160, 0.16, 0.08, 0.12, this.land);
  }

  click() {
    this.tone('triangle', 2100, 2100, 0.03, 0.03);
  }

  /** A Fabled fight's cue: the encounter (0) under a deep swell, then each stage's own call, so a stage is heard as it starts. */
  fabledCue(stage) {
    this.tone('sine', 62, 44, 1.1, 0.16);
    const [type, notes, step, vol] = FABLED_CUES[stage];
    notes.forEach((f, i) => {
      this.tone(type, f, f, 0.55, vol, 0.05 + i * step);
      this.tone('sine', f / 2, f / 2, 0.6, vol * 0.6, 0.05 + i * step);
    });
    if (stage === 2) this.noise(0.9, 'lowpass', 900, 160, 0.08, 0.7, 0.1);
    if (stage === 4) this.noise(0.6, 'bandpass', 700, 2600, 0.07, 1.2, 0.05);
  }

  sting() {
    [1568, 2093, 2637, 3136, 4186, 3136, 4186, 5274].forEach((f, i) => {
      this.tone('sine', f, f * 1.003, 0.7, 0.05, i * 0.07);
      this.tone('sine', f * 1.5, f * 1.5, 0.35, 0.018, i * 0.07 + 0.02);
    });
    this.noise(1.4, 'highpass', 6000, 9000, 0.05, 0.5, 0.1);
    this.jingle(4, 0.55);
  }

  jingle(tier, delay = 0) {
    if (tier === 5) {
      this.noise(1.6, 'lowpass', 900, 200, 0.12, 0.6, delay);
      [196, 261.63, 392, 523.25, 783.99, 1046.5, 1567.98, 2093].forEach((f, i) => {
        this.tone('triangle', f, f, 0.9, 0.09, delay + 0.2 + i * 0.12);
        this.tone('sine', f / 2, f / 2, 1.1, 0.05, delay + 0.2 + i * 0.12);
      });
      return;
    }
    const notes = tier < 0 ? [523.25, 493.88] : tier === 0 ? [523.25, 659.25, 783.99] : tier === 1 ? [523.25, 659.25, 783.99, 1046.5] : tier === 2 ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : tier === 3 ? [440, 554.37, 659.25, 880, 1108.73, 1318.5] : [392, 523.25, 659.25, 783.99, 1046.5, 1318.5, 1568, 2093];
    notes.forEach((f, i) => {
      this.tone('triangle', f, f, 0.5, 0.1, delay + i * 0.09);
      this.tone('sine', f / 2, f / 2, 0.45, 0.04, delay + i * 0.09);
    });
  }
}
