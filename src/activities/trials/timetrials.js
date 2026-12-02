import * as THREE from 'three';
import { heightAt, GROUND } from '../../world/terrain.js';
import { paintMaterial, readable } from '../../render/paint.js';
import { TRIALS, TRIAL, VEHICLES, MODES, presets } from './trialroutes.js';
import { bindings as K } from '../../core/bindings.js';
import { saves } from '../../net/saves.js';
import { crossing } from './racerules.js';
import { Racing } from './racing.js';

const $ = (id) => document.getElementById(id);
const ground = (x, z) => heightAt(x, z) + GROUND;
const fmtTime = (ms) => {
  const s = ms / 1000, m = Math.floor(s / 60);
  return m + ':' + (s - m * 60).toFixed(1).padStart(4, '0');
};
const fmtClock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ORD = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const fmtDelta = (ms) => (ms < 0 ? '−' : '+') + (Math.abs(ms) / 1000).toFixed(1);
const COLORS = { idle: '#002145', next: '#f2a900', later: '#fbf7ee', finish: '#c8102e', wood: '#6b4a2f' };
const ICON = { bike: '#002145', foot: '#1f7a3d', car: '#c8102e', bus: '#c8102e', any: '#002145' };
const GO = { hop: 'Hop', bike: 'Ride', foot: 'Run', car: 'Drive', bus: 'Drive', any: 'Go' };
const THE = { bike: 'the bike', car: 'the car', bus: 'the bus', moto: 'the motorcycle', scooter: 'the scooter', boat: 'the boat' };
const MANY = { bike: 'Bikes', car: 'Cars', bus: 'Buses', moto: 'Motorcycles', scooter: 'Scooters', boat: 'Boats' };

function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const checkerTexture = () => canvasTex(416, 32, (g, w, h) => {
  for (let x = 0; x < w / 16; x++) for (let y = 0; y < 2; y++) {
    g.fillStyle = (x + y) % 2 ? '#1b2330' : '#fbf7ee';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
});

const fitFont = (g, texts, max, size, weight) => {
  let s = size;
  for (;;) {
    g.font = weight + ' ' + s + 'px system-ui, sans-serif';
    if (s <= 10 || texts.every((t) => g.measureText(t).width <= max)) return s;
    s--;
  }
};

const signTexture = (t, gates) => canvasTex(320, 240, (g, w, h) => {
  g.fillStyle = '#002145';
  g.fillRect(0, 0, w, h);
  for (let x = 0; x < w / 16; x++) for (let y = 0; y < 2; y++) {
    g.fillStyle = (x + y) % 2 ? '#1b2330' : '#fbf7ee';
    g.fillRect(x * 16, y * 16, 16, 16);
  }
  g.strokeStyle = '#f2a900';
  g.lineWidth = 6;
  g.strokeRect(3, 3, w - 6, h - 6);
  g.textBaseline = 'middle';
  const x = 22, max = w - x * 2;
  g.fillStyle = '#f2a900';
  fitFont(g, [VEHICLES[t.vehicle || 'bike'].kind.toUpperCase()], max, 22, 800);
  g.fillText(VEHICLES[t.vehicle || 'bike'].kind.toUpperCase(), x, 56);
  g.fillStyle = '#fbf7ee';
  const name = t.name.toUpperCase(), words = name.split(' ');
  if (fitFont(g, [name], max, 34, 800) >= 30 || words.length < 2) g.fillText(name, x, 112);
  else {
    let lines = null;
    for (let i = 1; i < words.length; i++) {
      const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      if (!lines || Math.max(...pair.map((l) => l.length)) < Math.max(...lines.map((l) => l.length))) lines = pair;
    }
    fitFont(g, lines, max, 34, 800);
    lines.forEach((l, i) => g.fillText(l, x, 94 + i * 36));
  }
  const rule = VEHICLES[t.vehicle || 'bike'].rule, mode = MODES[t.mode || 'any'];
  fitFont(g, [rule, mode], max, 18, 700);
  g.fillStyle = '#f2a900';
  g.fillText(rule, x, 160);
  g.fillStyle = t.mode === 'fun' ? '#7ee0a1' : t.mode === 'normal' ? '#ffb3ba' : '#c9d3df';
  g.fillText(mode, x, 184);
  const info = t.km + ' km · start + ' + gates + ' gates' + (t.loop ? ', back to the start' : '');
  g.fillStyle = '#c9d3df';
  fitFont(g, [info], max, 17, 600);
  g.fillText(info, x, 212);
});

export class TimeTrials {
  constructor(ctx) {
    this.ctx = ctx;
    this.run = null;
    this.result = null;
    this.near = null;
    this.holdStart = null;
    this.last = new THREE.Vector3();
    this.best = this.load();
    saves.onReplace('trials', () => { this.best = this.load(); });
    this.heard = new Map();
    this.dirty = true;
    this.postMat = paintMaterial(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, flatShading: true }));
    this.bannerMat = paintMaterial(new THREE.MeshStandardMaterial({ map: checkerTexture(), roughness: 0.8 }));
    this.beaconMat = new THREE.MeshBasicMaterial({ color: '#f2a900', transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
    this.routes = TRIALS.map((t) => this.layout(t));
    const hop = ctx.hop || [];
    this.hop = hop.length ? { def: { vehicle: 'hop', mode: 'any' }, id: 'hop', name: 'Fountain hop', gates: [], seq: hop.map((_, i) => i), free: true, targets: hop, radius: 16 } : null;
    if (this.hop && ctx.hopBest != null && !this.best.hop) {
      this.best.hop = { t: Math.round(ctx.hopBest), splits: [] };
      this.save();
    }
    this.hopBeacons = hop.map((c) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 90, 20, 1, true), this.beaconMat);
      m.position.set(c.x, ground(c.x, c.z) + 45, c.z);
      m.visible = false;
      ctx.scene.add(m);
      return m;
    });
    const gates = this.routes.flatMap((r) => r.gates);
    this.posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 1, 0.24).translate(0, 0.5, 0), this.postMat, gates.length * 2 + this.routes.length * 2);
    this.banners = new THREE.InstancedMesh(new THREE.BoxGeometry(TRIAL.gateWidth + 0.3, 0.7, 0.1), this.bannerMat, gates.length);
    this.beacon = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 90, 20, 1, true), this.beaconMat);
    this.beacon.visible = false;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    let pi = 0, bi = 0;
    for (const r of this.routes) {
      for (const g of r.gates) {
        q.setFromAxisAngle(Y, g.h);
        g.posts = [];
        for (const side of [-1, 1]) {
          const x = g.p.x + g.R.x * side * TRIAL.gateWidth / 2, z = g.p.z + g.R.z * side * TRIAL.gateWidth / 2, y0 = ground(x, z) - 1;
          g.posts.push({ i: pi, m: new THREE.Matrix4().compose(p.set(x, y0, z), q, s.set(1, g.p.y + TRIAL.gateHeight - y0, 1)) });
          pi++;
        }
        g.banner = { i: bi++, m: new THREE.Matrix4().compose(p.set(g.p.x, g.p.y + TRIAL.gateHeight - 0.25, g.p.z), q, s.set(1, 1, 1)) };
      }
      const g0 = r.gates[0], sx = g0.p.x + g0.R.x * (TRIAL.gateWidth / 2 + 2.2) - g0.F.x * 1.5, sz = g0.p.z + g0.R.z * (TRIAL.gateWidth / 2 + 2.2) - g0.F.z * 1.5, sy = ground(sx, sz);
      q.setFromAxisAngle(Y, g0.h + Math.PI);
      for (const side of [-0.68, 0.68]) {
        const x = sx + g0.R.x * side + g0.F.x * 0.26, z = sz + g0.R.z * side + g0.F.z * 0.26;
        m.compose(p.set(x, ground(x, z) - 0.5, z), q, s.set(0.4, sy + 2.6 - ground(x, z), 0.4));
        this.posts.setMatrixAt(pi, m);
        this.posts.setColorAt(pi++, new THREE.Color(COLORS.wood));
      }
      r.mat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture(r.def, r.seq.length - (r.def.loop ? 1 : 0)), roughness: 0.8 })));
      r.sign = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 0.08), r.mat);
      r.sign.position.set(sx, sy + 1.95, sz);
      r.sign.quaternion.copy(q);
      r.sign.castShadow = true;
      ctx.scene.add(r.sign);
    }
    for (const o of [this.posts, this.banners]) {
      o.frustumCulled = false;
      o.castShadow = true;
      o.receiveShadow = true;
      ctx.scene.add(o);
    }
    ctx.scene.add(this.beacon);
    this.materials = [this.postMat, this.bannerMat, this.beaconMat, ...this.routes.map((r) => r.mat)];
    this.paint();
    this.drawMapIcons();
    ctx.net?.on('trialtime', (d, id, peer) => this.remoteTime(d, id, peer));
    this.racing = new Racing({
      net: ctx.net,
      onGo: (route, at) => this.start(route, { at }),
      onFinish: (ms) => this.netFinish(ms),
      onResults: (route, list) => this.netResults(route, list),
      onDrop: (route, why) => this.netDrop(route, why),
    });
  }

  /** The lobby the player is in, or null. */
  get lobby() {
    return this.racing.lobby;
  }

  layout(def) {
    const gates = def.gates.map(([x, z, deg]) => {
      const h = (deg * Math.PI) / 180;
      return { p: new THREE.Vector3(x, ground(x, z), z), h, F: new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), R: new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)) };
    });
    const seq = gates.map((_, i) => i).slice(1);
    if (def.loop) seq.push(0);
    return { def, id: def.id, name: def.name, gates, seq };
  }

  drawMapIcons() {
    const img = this.ctx.mapImage;
    if (!img) return;
    const g = img.canvas.getContext('2d');
    for (const r of this.routes) {
      const x = (r.gates[0].p.x - img.minx) * img.scale, y = (r.gates[0].p.z - img.minz) * img.scale, ink = ICON[r.def.vehicle || 'bike'];
      g.save();
      g.beginPath();
      g.arc(x, y, 7.5, 0, Math.PI * 2);
      g.fillStyle = '#ffffff';
      g.fill();
      g.clip();
      for (let i = -3; i < 3; i++) for (let j = -3; j < 3; j++) {
        if ((i + j) % 2) continue;
        g.fillStyle = ink;
        g.fillRect(x + i * 2.6, y + j * 2.6, 2.6, 2.6);
      }
      g.restore();
      g.beginPath();
      g.arc(x, y, 7.5, 0, Math.PI * 2);
      g.lineWidth = 1.5;
      g.strokeStyle = ink;
      g.stroke();
    }
  }

  get mount() {
    return this.ctx.driving?.() || (this.ctx.player.riding ? 'bike' : 'foot');
  }

  refusal(r, during) {
    const need = r.def.vehicle || 'bike', have = this.mount;
    if (need === 'any' || need === have || (need === 'hop' && (have === 'foot' || have === 'bike'))) return '';
    if (during) {
      if (have === 'foot') return (need === 'bike' ? 'You got off the bike' : 'You left ' + THE[need]) + ' · ' + r.name + ' cancelled';
      return MANY[have] + ' aren\'t allowed on the ' + r.name + ' · run cancelled';
    }
    const head = 'The ' + r.name + ' is ' + VEHICLES[need].rule.toLowerCase() + ' · ';
    if (need === 'hop') return head + 'leave ' + THE[have] + ' to start';
    if (need === 'foot') return head + (have === 'bike' ? 'get off the bike' : 'leave ' + THE[have]) + ' to start';
    if (need === 'bike') return head + (have === 'foot' ? '' : 'leave ' + THE[have] + ' and ') + 'press ' + K.text('bike') + ' to call your bike';
    return head + (have === 'foot' ? 'get in a ' + need : 'swap ' + THE[have] + ' for a ' + need) + ' and drive up to the start gate';
  }

  get prompt() {
    const r = this.near;
    if (this.run || this.lobby || !r) return '';
    const best = this.best[r.id]?.t, need = r.def.vehicle || 'bike', have = this.mount;
    if (!this.refusal(r)) return K.hint('race') + (r.free ? ' Start the fountain hopping speedrun' : (this.racing.online ? ' Race the ' : ' Start the ') + r.name + ' · ' + presets(r.def)) + (best ? ' · best ' + fmtTime(best) : '');
    if (need === 'bike' && have === 'foot') return K.hint('bike') + ' Call your bike to ride the ' + r.name;
    if (need === 'foot' && have === 'bike') return K.hint('interact') + ' Get off the bike to run the ' + r.name + ' (foot race)';
    return this.refusal(r);
  }

  press() {
    if (this.run) {
      if (this.armed && this.holdStart == null) this.holdStart = performance.now();
      return true;
    }
    if (this.lobby) return true;
    if (!this.near) return false;
    const no = this.refusal(this.near);
    if (no) {
      this.ctx.toast(no, 2600);
      return true;
    }
    if (!this.near.free && this.racing.online) {
      this.racing.join(this.near);
      this.ctx.tip?.('race');
    } else this.start(this.near);
    return true;
  }

  /** The ready key in a lobby: ready up, or stop being ready. */
  toggleReady() {
    return this.racing.toggleReady();
  }

  release() {
    this.holdStart = null;
    this.armed = true;
  }

  /** Starts a run on route: a local one now, or the server's race (`at` is its go on the server's clock). */
  start(route, { at = null } = {}) {
    const mode = route.def.mode || 'any', fun = this.ctx.fun;
    this.run = { route, phase: 'count', t: 0, time: 0, k: 0, splits: [], beep: -1, hold: this.ctx.player.pos.clone(), done: new Set(), want: mode === 'any' || !fun ? null : mode === 'fun', funWas: fun?.get(), net: at != null, go: at };
    this.result = null;
    this.holdStart = null;
    this.armed = false;
    this.last.copy(this.ctx.player.pos);
    this.dirty = true;
    const forced = this.run.want != null && this.run.want !== this.run.funWas;
    if (this.run.want != null) fun.force(this.run.want);
    if (route.free) this.ctx.toast('Touch all ' + route.seq.length + ' fountains', 2400);
    else this.ctx.toast(route.name + ' · ' + route.def.km + ' km, ' + route.seq.length + ' gates. ' + GO[route.def.vehicle || 'bike'] + ' through each gold gate in order.' + (forced ? ' ' + MODES[mode] + ' for this race.' : ''), 3400);
  }

  restoreMode(run) {
    if (run.want != null && this.ctx.fun.get() !== run.funWas) this.ctx.fun.restore(run.funWas);
  }

  stop(text) {
    if (this.run.net) this.racing.leave();
    this.restoreMode(this.run);
    this.run = null;
    this.holdStart = null;
    this.dirty = true;
    this.beacon.visible = false;
    this.ctx.toast(text, 2600);
    this.tone('square', 220, 110, 0.35, 0.06);
  }

  pass(run) {
    const { route } = run;
    run.splits.push(run.time);
    run.k++;
    this.dirty = true;
    if (run.k >= route.seq.length) return this.finish(run);
    this.ctx.sound?.chime?.([659, 784, 988]);
  }

  finish(run) {
    if (run.net) {
      if (run.phase !== 'wait') this.ctx.sound?.chime?.([523, 659, 784, 1047]);
      run.phase = 'wait';
      this.beacon.visible = false;
      this.dirty = true;
      return;
    }
    const { route, time } = run, prev = this.best[route.id]?.t;
    const record = prev == null || time < prev;
    this.restoreMode(run);
    if (record) {
      this.best[route.id] = { t: Math.round(time), splits: run.splits.map(Math.round) };
      this.save();
    }
    this.run = null;
    this.holdStart = null;
    this.beacon.visible = false;
    this.result = { route, time, record, prev, until: performance.now() + TRIAL.resultMs };
    this.ctx.sound?.chime?.([523, 659, 784, 1047]);
    if (record && prev != null) setTimeout(() => this.ctx.sound?.chime?.([1047, 1319, 1568]), 420);
    this.ctx.toast((route.free ? 'Fountain hop done in ' : route.name + ' in ') + fmtTime(time) + (record ? (prev != null ? ' · new best by ' + fmtDelta(time - prev).slice(1) + ' s!' : ' · first finish!') : ' · best ' + fmtTime(prev)), 5000);
    if (!route.free) this.ctx.net?.send('trialtime', { r: route.id, t: Math.round(time) });
  }

  /** The server's time for this player's finish: the one that counts for the record. */
  netFinish(ms) {
    const run = this.run;
    if (!run?.net) return;
    if (run.phase === 'go') this.finish(run);
    const prev = this.best[run.route.id]?.t;
    run.time = ms;
    run.prev = prev;
    run.record = prev == null || ms < prev;
    if (run.record) {
      this.best[run.route.id] = { t: Math.round(ms), splits: run.splits.map(Math.round) };
      this.save();
    }
  }

  /** The race's results, in finish order ({ name, ms or null, me }). */
  netResults(route, list) {
    const run = this.run?.net && this.run.route === route ? this.run : null;
    if (run) this.restoreMode(run);
    const mine = list.find((r) => r.me), place = list.indexOf(mine) + 1, time = mine?.ms ?? null;
    this.run = null;
    this.holdStart = null;
    this.beacon.visible = false;
    this.dirty = true;
    this.left = route;
    this.result = { route, time, record: !!run?.record, prev: run?.prev, standings: list, until: performance.now() + TRIAL.resultMs };
    if (time == null) this.ctx.toast(route.name + ' · did not finish', 3000);
    else if (list.length > 1) this.ctx.toast(route.name + ' · ' + ORD(place) + ' of ' + list.length + ' in ' + fmtTime(time) + (run?.record ? ' · new best!' : ''), 5000);
    else this.ctx.toast(route.name + ' in ' + fmtTime(time) + (run?.record ? (run.prev != null ? ' · new best by ' + fmtDelta(time - run.prev).slice(1) + ' s!' : ' · first finish!') : ' · best ' + fmtTime(run?.prev ?? time)), 5000);
    if (time != null) {
      this.ctx.sound?.chime?.(place === 1 ? [1047, 1319, 1568] : [523, 659, 784]);
      if (list.length === 1) this.ctx.net?.send('trialtime', { r: route.id, t: Math.round(time) });
    }
  }

  /** The race socket closed early: a lobby ends, and a race carries on as a local run. */
  netDrop(route, why) {
    const run = this.run;
    if (run?.net) {
      run.net = false;
      this.ctx.toast('Lost the race server · finishing solo', 2600);
      if (run.phase === 'wait') this.finish(run);
      return;
    }
    this.ctx.toast(why === 'full' ? 'The ' + route.name + ' lobby is full' : 'The ' + route.name + ' lobby closed', 2400);
  }

  remoteTime(d, id, peer) {
    const route = this.routes.find((r) => r.id === d?.r);
    const t = Number(d?.t);
    if (!route || !peer || !Number.isFinite(t) || t < 5000 || t > 3600000) return;
    const now = performance.now();
    if (now - (this.heard.get(id) || 0) < 5000) return;
    this.heard.set(id, now);
    this.ctx.chat?.system(peer.name + ' ' + VEHICLES[route.def.vehicle || 'bike'].verb + ' the ' + route.name + ' in ' + fmtTime(t));
  }

  checkpoints() {
    const run = this.run;
    if (!run) return null;
    if (run.route.free) return run.route.targets.map((c, i) => ({ x: c.x, z: c.z, done: run.done.has(i) }));
    return run.route.seq.map((gi, k) => ({ x: run.route.gates[gi].p.x, z: run.route.gates[gi].p.z, done: k < run.k }));
  }

  hopPoints() {
    return (this.hop?.targets || []).map((c) => ({ x: c.x, z: c.z, done: false }));
  }

  panel() {
    return !!this.run || !!this.lobby || (!!this.result && performance.now() < this.result.until);
  }

  update(dt) {
    const { player: P, state } = this.ctx;
    const run = this.run, lob = this.lobby;
    if (lob && !run) {
      const g = lob.route.gates[0].p, no = this.refusal(lob.route);
      if (no || state() !== 'play' || Math.hypot(g.x - P.pos.x, g.z - P.pos.z) > TRIAL.startRadius + 6) {
        this.racing.leave();
        this.ctx.toast(no || 'Left the ' + lob.route.name + ' lobby', 2200);
      }
    }
    if (run?.net) this.racing.update(P);
    if (run && run.phase !== 'wait') {
      const no = this.refusal(run.route, true);
      if (run.want != null && this.ctx.fun.get() !== run.want) {
        this.ctx.fun.force(run.want);
        this.ctx.toast(MODES[run.route.def.mode] + ' until the ' + run.route.name + ' ends', 2200);
      }
      if (no) this.stop(no);
      else if (Math.hypot(P.pos.x - this.last.x, P.pos.z - this.last.z) > 30) this.stop(run.route.name + ' cancelled');
      else if (this.holdStart != null && (performance.now() - this.holdStart) / 1000 >= TRIAL.giveUp) this.stop(run.route.name + ' abandoned');
      else if (this.ctx.active()) this.step(run, dt);
    }
    this.last.copy(P.pos);
    this.near = null;
    if (this.left && Math.hypot(this.left.gates[0].p.x - P.pos.x, this.left.gates[0].p.z - P.pos.z) > TRIAL.startRadius + 6) this.left = null;
    if (!this.run && state() === 'play') {
      for (const r of this.routes) {
        const g = r.gates[0].p;
        if (r !== this.left && Math.hypot(g.x - P.pos.x, g.z - P.pos.z) < TRIAL.startRadius && Math.abs(g.y - P.pos.y) < 4) { this.near = r; break; }
      }
      const h = this.hop?.targets[0];
      if (!this.near && h && Math.hypot(h.x - P.pos.x, h.z - P.pos.z) < this.hop.radius) this.near = this.hop;
    }
    if (this.dirty) this.paint();
    const free = this.run?.route.free;
    this.hopBeacons.forEach((b, i) => { b.visible = !!free && !this.run.done.has(i); });
    if (this.run && !free && this.run.phase !== 'wait') {
      const g = this.run.route.gates[this.run.route.seq[this.run.k]].p;
      this.beacon.position.set(g.x, g.y + 45, g.z);
      this.beacon.visible = this.run.phase === 'go';
    }
    this.hud();
  }

  step(run, dt) {
    const { player: P, bike } = this.ctx;
    if (run.phase === 'wait') return;
    if (run.phase === 'count') {
      run.t = run.net ? TRIAL.countdown - (run.go - this.racing.now()) / 1000 : run.t + dt;
      bike.speed = 0;
      if (P.driving) P.driving.vx = P.driving.vz = P.driving.speed = 0;
      else if (!P.riding) {
        P.pos.x = run.hold.x;
        P.pos.z = run.hold.z;
        P.vel.x = P.vel.z = 0;
      }
      const n = Math.ceil(TRIAL.countdown - run.t);
      if (n !== run.beep && n > 0) {
        run.beep = n;
        this.tone('sine', 660, 660, 0.16, 0.12);
      }
      if (run.t >= TRIAL.countdown) {
        run.phase = 'go';
        this.dirty = true;
        this.tone('sine', 1320, 1320, 0.4, 0.14);
      }
      return;
    }
    run.time = run.net ? Math.max(0, this.racing.now() - run.go) : run.time + dt * 1000;
    if (run.route.free) return this.touch(run);
    const g = run.route.gates[run.route.seq[run.k]].p;
    if (crossing(this.last, P.pos, g) >= 0 && Math.abs(P.pos.y - g.y) < 6) this.pass(run);
  }

  touch(run) {
    const P = this.ctx.player.pos, { targets } = run.route;
    targets.forEach((c, i) => {
      if (run.done.has(i) || Math.hypot(c.x - P.x, c.z - P.z) >= 9 || P.y >= ground(c.x, c.z) + 15) return;
      run.done.add(i);
      run.splits.push(run.time);
      run.k = run.done.size;
      this.dirty = true;
      if (run.k >= targets.length) return this.finish(run);
      this.ctx.sound?.chime?.([659, 784, 988]);
    });
  }

  paint() {
    this.dirty = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0), c = new THREE.Color();
    const run = this.run, live = run?.phase === 'go';
    for (const r of this.routes) {
      r.gates.forEach((g, gi) => {
        let color = null;
        if (!run) color = gi === 0 ? COLORS.idle : null;
        else if (run.route === r) {
          const k = r.seq.indexOf(gi), end = k === r.seq.length - 1;
          if (!live) color = gi === 0 ? COLORS.idle : end ? COLORS.finish : COLORS.later;
          else if (k === run.k) color = COLORS.next;
          else if (k > run.k) color = end ? COLORS.finish : COLORS.later;
        }
        for (const p of g.posts) {
          this.posts.setMatrixAt(p.i, color ? p.m : zero);
          this.posts.setColorAt(p.i, c.set(color || '#ffffff'));
        }
        this.banners.setMatrixAt(g.banner.i, color ? g.banner.m : zero);
        this.banners.setColorAt(g.banner.i, c.set(color === COLORS.next ? '#ffe39a' : '#ffffff'));
      });
    }
    for (const o of [this.posts, this.banners]) {
      o.instanceMatrix.needsUpdate = true;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }
  }

  hud() {
    const el = $('run');
    if (!this.panel()) {
      if (el.dataset.lobby) {
        delete el.dataset.lobby;
        el.removeAttribute('data-live');
        el.hidden = true;
      }
      return;
    }
    const run = this.run, res = this.result, lob = !run && this.lobby;
    if (lob) return this.lobbyHud(lob);
    delete el.dataset.lobby;
    const route = run?.route || res.route;
    const best = this.best[route.id];
    el.hidden = false;
    el.toggleAttribute('data-live', !!run);
    $('run-name').textContent = route.name;
    $('run-time').textContent = run || res.time != null ? fmtTime(run ? run.time : res.time) : 'DNF';
    let rows = '';
    if (run && route.free) {
      if (run.phase === 'count') rows += '<li>Get ready · ' + Math.max(1, Math.ceil(TRIAL.countdown - run.t)) + '</li>';
      rows += route.targets.map((c, i) => '<li class="' + (run.done.has(i) ? 'done' : '') + '">' + c.label + '</li>').join('');
    } else if (run?.phase === 'wait') {
      rows = '<li class="done">' + route.seq.length + ' gates</li><li>Waiting for the others</li>';
    } else if (run) {
      const n = route.seq.length;
      if (run.k > 0) {
        const ref = best?.splits?.[run.k - 1];
        rows += '<li class="done">Gate ' + run.k + ' · ' + fmtTime(run.splits[run.k - 1]) + (ref != null ? ' ' + fmtDelta(run.splits[run.k - 1] - ref) : '') + '</li>';
      }
      if (run.phase === 'count') rows += '<li>Get ready · ' + Math.max(1, Math.ceil(TRIAL.countdown - run.t)) + '</li>';
      else {
        const g = route.gates[route.seq[run.k]].p, P = this.ctx.player.pos;
        rows += '<li>' + (run.k === n - 1 ? 'Finish' : 'Gate ' + (run.k + 1) + ' of ' + n) + ' · ' + Math.round(Math.hypot(g.x - P.x, g.z - P.z)) + ' m</li>';
      }
      if (run.k < n - 1) rows += '<li>Finish</li>';
    } else if (res.standings?.length > 1) {
      rows = res.standings.map((r, i) => '<li class="place' + (r.me ? ' me' : '') + '"><b>' + (r.ms != null ? i + 1 : '–') + '</b>' + esc(r.name) + '<span>' + (r.ms != null ? fmtTime(r.ms) : 'DNF') + '</span></li>').join('');
    } else {
      rows = route.free ? route.targets.map((c) => '<li class="done">' + c.label + '</li>').join('') : '<li>' + route.seq.length + ' gates · ' + route.def.km + ' km</li>';
    }
    if (run?.net && run.phase !== 'count') {
      const f = this.racing.field();
      if (f.n > 1) rows += '<li class="field">' + f.done + ' of ' + f.n + ' in</li>';
    }
    if ($('run-list').innerHTML !== rows) $('run-list').innerHTML = rows;
    $('run-foot').textContent = run ? 'Hold ' + K.text('race') + ' to give up' : res.record ? (res.prev != null ? 'New best! Previous ' + fmtTime(res.prev) : 'First finish on this route!') : best?.t != null || res.prev != null ? 'Best ' + fmtTime(best?.t ?? res.prev) : '';
    $('giveup-bar').style.width = run && this.holdStart != null ? Math.min(100, ((performance.now() - this.holdStart) / 1000 / TRIAL.giveUp) * 100) + '%' : '0%';
  }

  /** The lobby panel: who is in, who is ready, and the time to the start. */
  lobbyHud(lob) {
    const el = $('run'), ready = this.racing.ready;
    el.hidden = false;
    el.toggleAttribute('data-live', true);
    el.dataset.lobby = lob.busy ? 'busy' : ready ? 'ready' : 'wait';
    $('run-name').textContent = lob.route.name;
    $('run-time').textContent = lob.wait || lob.busy ? '' : fmtClock(lob.ends - this.racing.now());
    const rows = lob.wait ? '<li>Connecting</li>' : lob.busy ? '<li>Race on · ' + lob.busy + ' racing</li><li>Next lobby opens after</li>' : lob.members.map((m) => '<li class="' + (m.ready ? 'ready' : '') + (m.me ? ' me' : '') + '">' + esc(m.name) + '<span>' + (m.ready ? 'Ready' : '') + '</span></li>').join('');
    if ($('run-list').innerHTML !== rows) $('run-list').innerHTML = rows;
    $('run-foot').textContent = lob.wait || lob.busy ? '' : ready ? K.text('ready') + ' to cancel ready' : K.text('ready') + ' to ready up';
    $('giveup-bar').style.width = '0%';
  }

  tone(type, f0, f1, dur, vol) {
    const s = this.ctx.sound;
    if (!s?.live?.() || !s.sfx) return;
    const ctx = s.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.8);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(s.sfx);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  load() {
    const v = saves.get('trials');
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, b]) => Number.isFinite(b?.t))) : {};
  }

  save() {
    saves.set('trials', this.best);
  }
}
