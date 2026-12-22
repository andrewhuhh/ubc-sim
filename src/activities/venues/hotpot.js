import * as THREE from 'three';
import { Site, Cast, keyChip, npcLook, propMaterial, box, pick } from '../kit/socialkit.js';
import { Aim, off } from '../kit/aim.js';
import { isTyping, clamp, loadBest, saveBest, merge } from '../kit/clubkit.js';
import { weighBowl, holdWallet, balance, money } from '../../economy/wallet.js';
import { HOTPOT } from '../../economy/prices.js';
import { bindings as K } from '../../core/bindings.js';
import { INGREDIENTS, INGREDIENT, BROTHS, BROTH, roomFor } from './bigwaydata.js';
import { REGION, region, panels, sheetTexture, neonTexture, paperTexture, steamTexture, screenTexture, drawScreen } from './bigwayart.js';
import { Bowl, Bite } from './bowl.js';

// Big Way Hot Pot, on the spots its layout marks (interiors/places/bigway.js): take a bowl ('bowls'), fill it from the
// cooler ('pan', tagged with its ingredient) by eye, set it on the scale ('scale') and call its price before the display
// shows it, pick one of the pots behind the counter ('broth'), collect the cooked bowl ('pass') and eat it at a free
// 'seat'. The server weighs and charges the bowl (economy/actions.js `hotpot`). Indoors is first person only, so a
// carried bowl rides in the camera's view.
//
// Skill is judging a bowl's weight by eye; luck is what each tongful really weighs; the stake is the bill.

const NEAR = 1.25, REACH = 2.3, POT_REACH = 4.2, AIM = Math.tan(0.24), FIRST_CALL = 1500, STEP_MS = 60;
const WEIGH = 2.3, COOK = { over: 0.7, out: 3.8, done: 4.7 }, WALK = 1.5, BITES = 8, BITE = 0.55, FLY = 0.34;
/** Where a carried bowl sits in the view, clear of the prompt: metres ahead of, under and right of the eye, and its size there. */
const HELD = { ahead: 0.6, under: 0.29, right: 0.25, k: 0.85 };
const CALLS = { left: -10, right: 10, back: -100, forward: 100 };
const UP = new THREE.Vector3(0, 1, 0);
const ease = (k) => k * k * (3 - 2 * k);
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();

export class HotPot {
  constructor(ctx, ui, V) {
    this.ctx = ctx;
    this.ui = ui;
    this.V = V;
    this.site = new Site(ctx, V.place, V.id);
    this.site.onBind = () => this.bind();
    this.best = loadBest('ubcsim.' + V.id, (v) => { this.best = v; });
    this.aim = new Aim(ctx);
    this.run = null;
    this.focus = null;
    this.time = 0;
    this.stepAt = 0;
    const prop = propMaterial(), glow = (map, o = {}) => new THREE.MeshBasicMaterial({ map, ...o });
    this.screen = screenTexture();
    this.mats = {
      prop, sheet: glow(sheetTexture()), screen: glow(this.screen.tex), paper: glow(paperTexture(), { color: '#c9c4bc' }),
      neon: glow(neonTexture(), { transparent: true, depthWrite: false }), steam: glow(steamTexture(), { transparent: true, depthWrite: false, opacity: 0.8 }),
    };
    const g = this.site.group;
    this.bowl = new Bowl(prop);
    this.bite = new Bite(prop);
    this.served = new Bowl(prop);
    this.served.fill(V.served.picks, BROTH[V.served.broth], 0.7);
    this.frame = new THREE.Mesh(merge([[box(0.96, 0.012, 0.014, 0, 0, 0.2), '#ffffff'], [box(0.96, 0.012, 0.014, 0, 0, -0.2), '#ffffff'], [box(0.014, 0.012, 0.4, 0.474, 0, 0), '#ffffff'], [box(0.014, 0.012, 0.4, -0.474, 0, 0), '#ffffff']]), prop);
    this.frame.rotation.order = 'YXZ';
    this.hoop = new THREE.Mesh(merge([[new THREE.TorusGeometry(0.325, 0.014, 5, 24).rotateX(Math.PI / 2), '#ffffff']]), prop);
    this.frame.visible = this.hoop.visible = false;
    const puff = new THREE.PlaneGeometry(1, 1);
    this.steam = Array.from({ length: 6 }, () => Object.assign(new THREE.Mesh(puff, this.mats.steam), { visible: false, renderOrder: 3 }));
    this.plates = V.diners.map(() => new THREE.Mesh(this.served.mesh.geometry, prop));
    g.add(this.bowl.mesh, this.bite.mesh, this.frame, this.hoop, ...this.steam, ...this.plates);
    this.cast = new Cast(this.site, [], V.diners.length + 2);
    this.materials = [...Object.values(this.mats), ...this.cast.materials];
    addEventListener('keydown', (e) => this.key(e), true);
  }

  /** The interior opened: hang its signs once and stand its people on their spots. */
  bind() {
    const S = this.site, V = this.V, y = (sp) => sp.y - S.y;
    for (const c of [...this.cast.people]) this.cast.remove(c);
    this.quit();
    if (!this.signs) this.hang();
    const at = (sp) => ({ s: sp.s, t: sp.t, yaw: S.yaw(sp) }), till = S.spot('till'), cook = S.spot('cook');
    this.till = this.cast.add({ ...at(till), ...V.staff.till, look: npcLook(311, { shirt: '#26282b' }) });
    this.cook = this.cast.add({ ...at(cook), ...V.staff.cook, look: npcLook(97, { shirt: '#f1ece2' }), home: cook.s });
    this.seats = S.all('seat').map((sp) => ({ sp, taken: false }));
    V.diners.forEach(([name, i, lines], k) => {
      const seat = this.seats[i], [ds, dt] = S.dir(seat.sp);
      seat.taken = true;
      this.cast.add({ ...at(seat.sp), s: seat.sp.s + ds * 0.06, t: seat.sp.t + dt * 0.06, y: y(seat.sp) - 0.86, name, lines, look: npcLook(k * 57 + 19), diner: true, seed: k * 1.9, pose: [0, 0, 0, 1, 0, 0, 1] });
      this.plates[k].position.set(...this.setting(seat.sp));
    });
    this.pans = S.all('pan').map((sp) => ({ sp, id: sp.tag.id, at: [-0.3, 0, 0.3].map((u) => { const [ds, dt] = S.dir(sp); return S.pt(sp.s - dt * u, sp.t + ds * u, y(sp) + 0.04); }) }));
    this.pots = S.all('broth').map((sp) => ({ sp, id: sp.tag.id, at: [S.pt(sp.s, sp.t, y(sp))] }));
    this.show();
  }

  hang() {
    const S = this.site, list = [], put = (sp, uv, o = {}) => list.push({ s: sp.s, t: sp.t, y: sp.y - S.y, yaw: S.yaw(sp), w: sp.tag.w, h: sp.tag.h, uv, ...o });
    const add = (mat, items) => S.group.add(new THREE.Mesh(panels(items), mat)), lay = (sp, uv) => { list.length = 0; put(sp, uv); return list[0]; };
    put(S.spot('steps'), region(REGION.steps));
    for (const sp of S.all('menu')) put(sp, region(REGION['menu' + sp.tag.k]));
    put(S.spot('sauce'), region(REGION.sauce));
    for (const sp of S.all('pan')) {
      const [ds, dt] = S.dir(sp), out = sp.tag.d / 2 + 0.045;
      put(sp, region(REGION.label(INGREDIENTS.findIndex((it) => it.id === sp.tag.id))), { s: sp.s + ds * out, t: sp.t + dt * out, y: sp.y - S.y - 0.075, w: 0.5, h: 0.078, tilt: -0.3 });
    }
    add(this.mats.sheet, [...list]);
    add(this.mats.neon, [lay(S.spot('neon'), [0, 0, 1, 1])]);
    add(this.mats.screen, [lay(S.spot('display'), [0, 0, 1, 1])]);
    add(this.mats.paper, S.all('paper').map((sp) => lay(sp, [0, 0, sp.tag.w / 1.5, sp.tag.h / 1.5])));
    this.signs = true;
  }

  /** Where a bowl stands on the table a seat faces, in the store's frame. */
  setting(sp) {
    const [ds, dt] = this.site.dir(sp);
    return [sp.s + ds * 0.46, sp.tag.table, sp.t + dt * 0.46];
  }

  get loaned() {
    return !!this.run;
  }

  get leaving() {
    return this.run && this.run.state !== 'weigh' ? { name: 'your bowl', go: () => this.quit() } : null;
  }

  /** What E does here now, as [label, act], or null. */
  get choice() {
    const S = this.site, r = this.run, P = this.ctx.player;
    if (!S.here || P.riding || P.driving) return null;
    if (!r) {
      if (S.near(S.spot('bowls'), NEAR)) return ['Grab a bowl', () => this.take()];
      const c = this.cast.nearest();
      return c && ['Chat with ' + c.name, () => this.cast.chat(c)];
    }
    if (r.state === 'fill') {
      if (this.focus && roomFor(r.picks, this.focus.id)) return ['Add ' + INGREDIENT[this.focus.id].name, () => this.add(this.focus)];
      if (r.picks.length && S.near(S.spot('scale'), NEAR)) return ['Put it on the scale', () => this.call()];
      return !this.focus && S.near(S.spot('bowls'), NEAR) ? ['Put the bowl back', () => this.quit()] : null;
    }
    if (r.state === 'call') return [r.guess == null ? 'Weigh it' : 'Call ' + money(r.guess), () => this.weigh()];
    if (r.state === 'broth') return this.focus && [BROTH[this.focus.id].name.replace(/^./, (c) => c.toUpperCase()), () => this.simmer(this.focus)];
    if (r.state === 'ready') return S.near(S.spot('pass'), NEAR) ? ['Take your bowl', () => this.collect()] : null;
    if (r.state === 'carry') {
      const seat = this.freeSeat;
      return seat && ['Sit and eat', () => this.sit(seat.sp)];
    }
    return null;
  }

  get freeSeat() {
    const P = this.ctx.player.pos;
    let best = null, bd = 1.15;
    for (const seat of this.seats) {
      const d = Math.hypot(seat.sp.x - P.x, seat.sp.z - P.z);
      if (!seat.taken && d < bd) [best, bd] = [seat, d];
    }
    return best;
  }

  get prompt() {
    const c = this.choice;
    if (c) return K.hint('interact') + ' ' + c[0];
    return this.run?.state === 'fill' && this.focus ? 'Bowl is full' : '';
  }

  press() {
    const c = this.choice;
    c?.[1]();
    return !!c;
  }

  take() {
    this.run = { state: 'fill', picks: [], guess: null, result: null, broth: null, left: 1, t: 0 };
    this.bowl.fill([]);
    this.show();
    this.ctx.clubSound?.tone('triangle', 1450, 1180, 0.16, 0.05);
    this.ctx.tips?.show('hotpot');
  }

  add(pan) {
    const r = this.run;
    this.land();
    r.picks.push(pan.id);
    this.bite.load(pan.id, 5, 'tongs');
    const [s, t] = this.site.local(pan.at[1]);
    r.fly = { t: 0, from: [s, pan.at[1].y - this.site.y, t] };
    this.ctx.clubSound?.noise(0.05, 'highpass', 4200, 3000, 0.05);
  }

  /** The tongful in the air drops into the bowl. */
  land() {
    const r = this.run;
    if (!r?.fly) return;
    r.fly = null;
    this.bite.mesh.visible = false;
    this.bowl.fill(r.picks);
    const heavy = clamp(INGREDIENT[r.picks.at(-1)].g / 96, 0, 1);
    this.ctx.clubSound?.tone('sine', 300 - 150 * heavy, 110, 0.12, 0.05 + 0.05 * heavy);
  }

  call() {
    const scale = this.site.spot('scale'), { player: P, cam } = this.ctx;
    this.land();
    this.run.state = 'call';
    P.heading = scale.heading;
    if (cam) Object.assign(cam, { yaw: scale.heading + Math.PI, pitch: 0.12 });
    this.cast.speak(this.till, 'What\u2019s your call?', 4000);
    this.ctx.clubSound?.tone('triangle', 520, 380, 0.14, 0.07);
    this.show();
  }

  key(e) {
    const r = this.run;
    if (r?.state !== 'call' || isTyping(e) || this.ctx.state() !== 'play') return;
    const id = Object.keys(CALLS).find((k) => K.is(e, k));
    if (!id) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const now = performance.now();
    if (e.repeat && now - this.stepAt < STEP_MS * (Math.abs(CALLS[id]) > 10 ? 3 : 1)) return;
    this.stepAt = now;
    r.guess = r.guess == null ? FIRST_CALL : clamp(r.guess + CALLS[id], 10, 9990);
    this.ctx.clubSound?.tone('square', CALLS[id] > 0 ? 1200 : 1000, CALLS[id] > 0 ? 1200 : 1000, 0.03, 0.02);
    this.show();
  }

  /** Sends the bowl to be weighed and paid for; the display runs up to the answer, and the wallet shows the bill with it. */
  weigh() {
    const r = this.run;
    Object.assign(r, { state: 'weigh', t: 0, result: null, tick: 0, release: holdWallet(12000, { spending: true }) });
    weighBowl(r.picks, r.guess).then((res) => { r.result = res; });
  }

  reveal() {
    const r = this.run, x = r.result, V = this.V;
    r.release();
    if (!x.ok) {
      r.state = 'fill';
      const text = x.err === 'light' ? 'That\u2019s ' + x.g + ' g. We start at ' + HOTPOT.min + ' g.' : x.err === 'funds' ? 'That\u2019s ' + money(x.price) + ' and you have ' + money(balance()) + '.' : 'The scale\u2019s stuck. Try that again.';
      this.cast.speak(this.till, text, 4200);
      this.ctx.clubSound?.tone('square', 240, 170, 0.22, 0.05);
      return this.show();
    }
    r.state = 'broth';
    const miss = r.guess == null ? null : Math.abs(x.price - r.guess), closest = miss != null && !(miss >= this.best.off);
    this.best = { bowls: (this.best.bowls || 0) + 1, free: (this.best.free || 0) + (x.off === 1 ? 1 : 0), ...(closest || this.best.off != null ? { off: closest ? miss : this.best.off } : {}) };
    saveBest('ubcsim.' + V.id, this.best);
    this.cast.speak(this.till, miss == null ? 'Which broth?' : pick(V.verdict[x.off === 1 ? 'free' : x.off ? 'near' : 'miss']) + ' Which broth?', 5200);
    if (x.off === 1) {
      this.ctx.sound?.chime?.([523, 659, 784, 1047]);
      this.ctx.net?.send('clubscore', { c: V.id, s: 1 });
    } else this.ctx.clubSound?.tone('triangle', x.off ? 880 : 520, x.off ? 1320 : 440, 0.2, 0.06);
    this.show();
  }

  heard(name) {
    return name + ' guessed the pot at Big Way and got their bowl free';
  }

  simmer(pot) {
    const r = this.run;
    Object.assign(r, { state: 'cook', t: 0, broth: BROTH[pot.id], pot });
    this.cast.speak(this.cook, r.broth.name.replace(/^./, (c) => c.toUpperCase()) + ', coming up!', 2600);
    this.show();
  }

  collect() {
    Object.assign(this.run, { state: 'carry', t: 0 });
    this.ctx.clubSound?.tone('triangle', 420, 620, 0.12, 0.05);
  }

  sit(sp) {
    const { seats, player: P, cam } = this.ctx, r = this.run, S = this.site;
    Object.assign(r, { state: 'eat', t: BITE, seat: sp });
    seats.sit({ x: sp.x, z: sp.z, y: sp.y, h: sp.heading, ground: S.y, rise: { x: P.pos.x, z: P.pos.z }, shape: null, use: { prompt: () => (this.run === r && r.state === 'eat' ? 'Eat' : ''), press: () => this.eat(r) } });
    if (cam) Object.assign(cam, { yaw: sp.heading + Math.PI, pitch: 0.55 });
  }

  /** Takes a mouthful. Whether the press was one: the last of the bowl gone, E stands up again. */
  eat(r) {
    if (this.run !== r || r.state !== 'eat') return false;
    if (r.t < BITE) return true;
    r.t = 0;
    r.left = Math.max(0, r.left - 1 / BITES);
    this.bite.load(r.picks[Math.floor(r.left * r.picks.length)], 2, 'sticks');
    this.bowl.fill(r.picks, r.broth, r.left);
    this.ctx.clubSound?.noise(0.22, 'bandpass', 700, 2300, 0.07, 2.5, 0.12);
    return true;
  }

  /** Lets go of the bowl, wherever the run is. */
  quit(text) {
    const r = this.run;
    this.run = null;
    this.focus = null;
    this.bite.mesh.visible = false;
    if (!r) return;
    r.release?.();
    this.bowl.mesh.visible = false;
    this.ctx.tips?.hide('hotpot');
    if (text) this.ctx.toast(text, 2200);
    this.show();
  }

  /** Draws the scale's display for the state the bowl is in. */
  show() {
    const r = this.run, x = r?.result, dash = '– – –';
    let d = { top: 'BIG WAY', big: money(HOTPOT.per100), low: 'per 100 g' };
    if (r?.state === 'call') d = { top: 'YOUR CALL', big: r.guess == null ? dash : money(r.guess), low: 'GUESS THE POT', bg: '#a8331f' };
    else if (r?.state === 'weigh') d = { top: r.guess == null ? 'WEIGHING' : 'CALLED ' + money(r.guess), big: x?.ok ? Math.round(x.g * ease(clamp(r.t / WEIGH, 0, 1))) + ' g' : dash, low: '' };
    else if (r?.state === 'broth') {
      const free = x.off === 1, gap = r.guess == null ? null : Math.abs(x.price - r.guess), miss = gap == null ? '' : gap ? 'off by ' + money(gap) : 'to the cent';
      d = { top: x.g + ' g' + (r.guess == null ? '' : ' · called ' + money(r.guess)), big: free ? 'FREE' : money(x.c), low: x.off && !free ? miss + ' · ' + x.off * 100 + '% off' : miss, bg: free ? '#1d7a45' : x.off ? '#8a5a12' : '#14181c' };
    }
    const key = JSON.stringify(d);
    if (key === this.shown) return;
    this.shown = key;
    this.screen.redraw((g, w, h) => drawScreen(g, w, h, d));
  }

  hud() {
    const r = this.run;
    if (r?.state !== 'call') return '';
    const chip = (id) => keyChip(id, (CALLS[id] < 0 ? '−' : '+') + (Math.abs(CALLS[id]) < 100 ? Math.abs(CALLS[id]) + '¢' : '$' + Math.abs(CALLS[id]) / 100));
    return '<div class="ch-head"><span>Guess the Pot</span><b>' + (r.guess == null ? '–' : money(r.guess)) + '</b></div><div class="vk-row keys">' + Object.keys(CALLS).map(chip).join('') + '</div>';
  }

  /** What the player aims at now: a pan while filling, a pot while choosing the broth. */
  look() {
    const r = this.run, P = this.ctx.player.pos, playing = this.ctx.state() === 'play';
    const list = !playing || !r ? null : r.state === 'fill' ? this.pans : r.state === 'broth' ? this.pots : null, reach = list === this.pans ? REACH : POT_REACH;
    const near = list?.filter(({ sp }) => Math.hypot(sp.x - P.x, sp.z - P.z) < reach);
    const at = (ray, lim = AIM) => {
      let best = null, bd = Math.max(lim, AIM);
      for (const it of near) for (const p of it.at) { const d = off(ray, p); if (d < bd) [best, bd] = [it, d]; }
      return best;
    };
    // A finger's pick holds until the next tap: walking out of its reach, or up to the scale, lets go of it.
    const weighing = this.site.near(this.site.spot('scale'), NEAR);
    if ((weighing && !this.weighing) || (this.aim.held && !near?.includes(this.aim.held.t))) this.aim.held = null;
    this.weighing = weighing;
    this.focus = this.aim.focus(near?.length ? list : null, at);
    const pan = r?.state === 'fill' && this.focus, pot = r?.state === 'broth' && this.focus, S = this.site;
    this.frame.visible = !!pan;
    this.hoop.visible = !!pot;
    if (pan) {
      this.frame.position.set(pan.sp.s, pan.sp.y - S.y + 0.055, pan.sp.t);
      this.frame.rotation.set(0.3, S.yaw(pan.sp), 0);
      this.frame.scale.z = pan.sp.tag.d / 0.4;
    }
    if (pot) this.hoop.position.set(pot.sp.s, pot.sp.y - S.y - 0.02, pot.sp.t);
  }

  /** A point in the camera's view, in the store's frame. */
  inView(ahead, under, right = 0) {
    const cam = this.ctx.camera;
    _v.copy(cam.position).addScaledVector(cam.getWorldDirection(_d), ahead).addScaledVector(_d.set(0, 1, 0).applyQuaternion(cam.quaternion), -under).addScaledVector(_d.set(1, 0, 0).applyQuaternion(cam.quaternion), right);
    const [s, t] = this.site.local(_v);
    return [s, _v.y - this.site.y, t];
  }

  /** Puts the bowl where the run has it, and returns where its steam rises from (null for none). */
  place(dt) {
    const r = this.run, S = this.site, m = this.bowl.mesh, scale = S.spot('scale'), pass = S.spot('pass');
    const on = (sp) => [sp.tag.at[0], sp.y - S.y, sp.tag.at[1]], go = (a, b, k, lift) => { const e = ease(clamp(k, 0, 1)); return a.map((v, i) => v + (b[i] - v) * e + (i === 1 ? Math.sin(Math.PI * e) * lift : 0)); };
    let at, k = 1, hot = null;
    if (r.state === 'fill' || r.state === 'carry') {
      at = this.inView(HELD.ahead, HELD.under, HELD.right);
      k = HELD.k;
      if (r.state === 'carry') hot = at;
    } else if (r.state === 'cook') {
      const pot = [r.pot.sp.s, r.pot.sp.y - S.y - 0.03, r.pot.sp.t];
      at = r.t < COOK.out ? go(on(scale), pot, r.t / COOK.over, 0.35) : go(pot, on(pass), (r.t - COOK.out) / (COOK.done - COOK.out), 0.35);
      if (r.t > COOK.over && r.t < COOK.out) at[1] += 0.015 * Math.sin(r.t * 9);
      hot = r.t > COOK.over ? at : null;
    } else if (r.state === 'eat') hot = at = this.setting(r.seat);
    else at = on(r.state === 'ready' ? pass : scale);
    if (r.state === 'ready') hot = at;
    m.visible = true;
    m.position.set(...at);
    m.scale.setScalar(k);
    const b = this.bite.mesh;
    if (r.fly) {
      const q = (r.fly.t += dt) / FLY;
      if (q >= 1) this.land();
      else {
        const p = go(r.fly.from, [at[0], at[1] + 0.12, at[2]], q, 0.22);
        b.visible = true;
        b.position.set(...p);
        b.rotation.y = Math.atan2(at[0] - r.fly.from[0], at[2] - r.fly.from[2]) + Math.PI;
      }
    } else if (r.state === 'eat' && r.t < BITE) {
      b.visible = true;
      b.position.set(...go([at[0], at[1] + 0.07, at[2]], this.inView(0.16, 0.09), r.t / BITE, 0.05));
      b.rotation.y = S.yaw(r.seat) + Math.PI;
    } else b.visible = false;
    return hot;
  }

  puff(at) {
    _q.setFromAxisAngle(UP, -this.site.group.rotation.y).multiply(this.ctx.camera.quaternion);
    this.steam.forEach((m, i) => {
      m.visible = !!at;
      if (!at) return;
      const k = (this.time * 0.45 + i / this.steam.length) % 1;
      m.position.set(at[0] + Math.sin(i * 2.4 + k * 2) * 0.06, at[1] + 0.1 + k * 0.42, at[2] + Math.cos(i * 2.4 + k * 2) * 0.06);
      m.quaternion.copy(_q);
      m.scale.setScalar(0.05 + 0.24 * Math.sin(Math.PI * k));
    });
  }

  step(dt) {
    const r = this.run, S = this.site, { player: P, seats } = this.ctx;
    r.t += dt;
    if (r.state === 'call' || r.state === 'weigh') {
      const at = S.spot('scale'), k = Math.min(1, dt * 8);
      P.pos.x += (at.x - P.pos.x) * k;
      P.pos.z += (at.z - P.pos.z) * k;
      P.vel?.set(0, 0, 0);
    }
    if (r.state === 'weigh') {
      if (r.result?.ok && r.t < WEIGH && r.t > r.tick) {
        r.tick = r.t + 0.09;
        this.ctx.clubSound?.tone('square', 700 + 500 * (r.t / WEIGH), 700 + 500 * (r.t / WEIGH), 0.025, 0.018);
      }
      this.show();
      if (r.result && r.t >= WEIGH) this.reveal();
    } else if (r.state === 'cook') {
      if (r.t > COOK.over && !r.dunked) {
        r.dunked = true;
        this.bowl.fill(r.picks, r.broth);
        this.ctx.clubSound?.noise(2.6, 'bandpass', 900, 500, 0.05, 0.7);
      }
      if (r.t >= COOK.done) {
        r.state = 'ready';
        this.cast.speak(this.cook, 'Careful, it\u2019s hot.', 3200);
        this.ctx.clubSound?.tone('sine', 1568, 1568, 0.5, 0.06);
      }
    } else if (r.state === 'eat') {
      if (!seats.sitting) Object.assign(r, { state: 'carry', seat: null });
      else if (r.left <= 1e-6 && r.t >= BITE) {
        this.run = null;
        this.bite.mesh.visible = false;
        this.puff(null);
        this.cast.speak(this.cook, pick(this.V.thanks), 3200);
        this.ctx.sound?.chime?.([659, 784, 988]);
      }
    }
  }

  /** The cook walks to the pot in use and to the pass, and back to their place. */
  tend(dt) {
    const r = this.run, c = this.cook, goal = r?.state === 'cook' ? (r.t < COOK.out - 0.4 ? r.pot.sp.s : this.site.spot('pass').tag.at[0]) : r?.state === 'ready' ? this.site.spot('pass').tag.at[0] : c.home;
    const d = goal - c.s, v = Math.min(Math.abs(d), WALK * dt);
    c.s += Math.sign(d) * v;
    const walking = Math.abs(d) > 0.02, cooking = !walking && r?.state === 'cook' && r.t < COOK.out;
    c.yaw = walking ? Math.sign(d) * Math.PI / 2 : r?.state === 'ready' || r?.state === 'broth' ? Math.PI : 0;
    c.pose[0] += walking ? dt * 7 : 0;
    c.pose[1] = walking ? 0.5 : 0;
    c.pose[2] = cooking ? 0.6 + 0.3 * Math.sin(this.time * 6) : 0.35;
  }

  update(dt) {
    this.time += dt;
    const S = this.site, here = S.show() && !!this.till;
    if (this.run && !S.within(S.spot('area')?.tag.rect ?? [0, 0, 0, 0])) this.quit('You left your bowl at Big Way');
    this.cast.tags(this.ctx.camera, here && this.ctx.state() === 'play');
    if (!here) return;
    if (this.run) this.step(dt);
    this.look();
    this.puff(this.run ? this.place(dt) : null);
    this.tend(dt);
    this.till.pose[5] = Math.sin(this.time * 0.5) * 0.3;
    for (const c of this.cast.people) if (c.diner) c.pose[5] = Math.sin(this.time * 0.4 + c.seed) * 0.35;
    this.cast.greet();
    this.cast.render(this.time);
  }
}
