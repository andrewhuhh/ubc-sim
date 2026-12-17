import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { WALL as W } from './recdata.js';
import { LEGS, LEG_NAME, TEAM_NAMES, teamOf, teamsOf, legGates, passes, Swim } from './stormrules.js';
import { colliders, POST } from '../../world/colliders.js';
import { frame, merge, post, beam, block, solid, canvasTex, ground, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { mapIcon } from '../../ui/maptiles.js';
import { Crew, fmtClock } from '../kit/venuekit.js';
import { earn } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';
import { Racing } from '../races/racing.js';
import { icon } from '../../ui/kit/icons.js';
import { account } from '../../net/account.js';
import { raceCue } from '../../audio/racecues.js';
import { Beam } from '../races/beam.js';

const ROUTES = { team: { id: 'stormwall', name: 'Storm the Wall' }, iron: { id: 'stormiron', name: 'Storm the Wall, Iron Person' } };
const SIGN_R = 2.4, POOL_R = 3.5, STATION_R = 8, HAUL = { team: 1.1, iron: 1.6 };
const HIVIS = '#c9e83a';
const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);

const wallTexture = () => canvasTex(512, 320, (g, w, h) => {
  g.fillStyle = '#c9a36b';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(90, 60, 30, 0.35)';
  g.lineWidth = 3;
  for (const x of [w / 3, (2 * w) / 3]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  g.fillStyle = '#002145';
  g.fillRect(0, 18, w, 92);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f2a900';
  g.font = '900 64px system-ui, sans-serif';
  g.fillText('STORM THE WALL', w / 2, 66);
  g.fillStyle = '#002145';
  g.font = '800 30px system-ui, sans-serif';
  g.fillText('UBC REC · SINCE 1979', w / 2, 150);
  g.font = '700 22px system-ui, sans-serif';
  g.fillText('12 FT · NO LADDERS · TEAMWORK ONLY', w / 2, 190);
});

const bannerTexture = () => canvasTex(512, 96, (g, w, h) => {
  g.fillStyle = '#002145';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#f2a900';
  g.fillRect(0, h - 10, w, 10);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.font = '900 46px system-ui, sans-serif';
  g.fillText('STORM THE WALL', w / 2, h / 2 - 4);
});

export class StormWall {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.loaned = false;
    this.f = frame(W.at, W.heading);
    this.best = { iron: loadBest('ubcsim.stormiron', (v) => { this.best.iron = v; }), team: loadBest('ubcsim.stormteam', (v) => { this.best.team = v; }) };
    this.run = null;
    this.mode = null;
    this.time = 0;
    this.top = this.f.o.y + W.height;
    this.tent = frame(W.tent, W.heading);
    this.signs = { team: this.tent.pt(-1.1, -1.3), iron: this.tent.pt(1.1, -1.3) };
    this.pool = new THREE.Vector3(W.pool.stand[0], ground(...W.pool.stand), W.pool.stand[1]);
    this.tz = new THREE.Vector3(W.tz[0], ground(...W.tz), W.tz[1]);
    this.anchors = [W.at, W.pool.stand, W.tz, [-310, -700], W.gates.run[2]];
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true }));
    this.faceMat = paintMaterial(new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.9 }));
    this.bannerMat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: bannerTexture(), roughness: 0.8, side: THREE.DoubleSide })));
    this.beam = new Beam(ctx.scene, { race: true });
    this.propMat.userData.plain = this.faceMat.userData.plain = this.bannerMat.userData.plain = true;
    this.materials = [this.propMat, this.faceMat, this.bannerMat, this.beam.mat];
    this.build();
    this.crew = new Crew(ctx, this.people());
    this.materials.push(...this.crew.materials);
    const n = this.crew.npcs;
    this.team = { base: n.find((c) => c.name === 'Gabe'), pull: n.filter((c) => c.name === 'Tariq' || c.name === 'Bea') };
    this.racing = new Racing({
      net: ctx.net,
      mode: ctx.raceMode,
      name: () => account.name || 'You',
      onGo: (route, at) => this.go(route, at),
      onFinish: (ms) => this.finish(ms / 1000),
      onResults: (route, list) => this.results(list),
      onDrop: (route, why) => this.dropped(why),
    });
    ctx.net?.on('stormleg', (d, id) => this.heard(d, id));
  }

  build() {
    const { f } = this;
    const { scene } = this.ctx;
    const parts = [];
    const y0 = f.o.y, H = W.height, hw = W.width / 2;
    const frameC = '#6b4b2e', ply = '#b48c5a', steel = '#4a515c', chalk = '#f3f1ea', navy = '#002145', gold = '#f2a900', cone = '#ec6b1e', grey = '#9aa1a8';
    parts.push([block(f, 0, 0, W.width, H, 0.3, y0 - 0.2), ply]);
    solid(f, 0, 0, W.width, 0.3, y0 - 0.2, this.top);
    parts.push([block(f, 0, 0.15 + W.deck / 2, W.width, 0.2, W.deck, this.top - 0.2), frameC]);
    solid(f, 0, 0.15 + W.deck / 2, W.width, W.deck, this.top - 0.2, this.top);
    for (const x of [-hw + 0.1, hw - 0.1]) {
      parts.push([block(f, x, 0.15 + W.deck - 0.1, 0.16, H, 0.16, y0), frameC]);
      solid(f, x, 0.15 + W.deck - 0.1, 0.18, 0.18, y0 - 0.2, this.top - 0.2, POST);
      const a = f.pt(x, 0.15 + W.deck), b = f.pt(x, 0.15 + W.deck);
      a.y = this.top + 1.0;
      b.y = this.top;
      parts.push([beam(b, a, 0.06, 0.06), steel]);
    }
    const ra = f.pt(-hw + 0.1, 0.15 + W.deck), rb = f.pt(hw - 0.1, 0.15 + W.deck);
    ra.y = rb.y = this.top + 1.0;
    parts.push([beam(ra, rb, 0.06, 0.06), steel]);
    const steps = 12, rise = H / steps, run = 0.42, sx = hw - 0.8;
    for (let i = 0; i < steps; i++) {
      const d = 0.15 + W.deck + run * (i + 0.5), top = this.top - rise * (i + 1);
      parts.push([block(f, sx, d, 1.4, rise, run, top), frameC]);
      solid(f, sx, d, 1.4, run, top - 0.1, top + rise);
    }
    for (const s of [-1, 1]) {
      for (let d = -22; d < -0.6; d += 2) {
        const a = f.pt(s * (hw - 0.2), d), b = f.pt(s * (hw - 0.2), d + 1.2);
        a.y += 0.03;
        b.y += 0.03;
        parts.push([beam(a, b, 0.08, 0.02), chalk]);
      }
    }
    for (let x = -hw; x < hw; x += 0.6) {
      const a = f.pt(x, -22), b = f.pt(x + 0.3, -22);
      a.y += 0.03;
      b.y += 0.03;
      parts.push([beam(a, b, 0.12, 0.02), gold]);
    }
    this.banners = [];
    const barrier = (a, b, banner) => {
      const ga = new THREE.Vector3(a.x, ground(a.x, a.z), a.z), gb = new THREE.Vector3(b.x, ground(b.x, b.z), b.z);
      for (const e of [ga, gb]) {
        parts.push([post(e.x, e.y, e.y + 1.05, e.z, 0.025), grey]);
        parts.push([beam(e.clone().add(new THREE.Vector3(0, 0.02, 0)), e.clone().add(new THREE.Vector3(0, 0.02, 0)).lerp(ga.clone().add(gb).multiplyScalar(0.5), 0.3), 0.05, 0.04), grey]);
      }
      for (const h of [0.15, 1.05]) parts.push([beam(ga.clone().setY(ga.y + h), gb.clone().setY(gb.y + h), 0.04, 0.04), grey]);
      for (let k = 0.1; k < 1; k += 0.1) { const p = ga.clone().lerp(gb, k); parts.push([post(p.x, p.y + 0.15, p.y + 1.05, p.z, 0.012, 4), grey]); }
      const l = Math.hypot(gb.x - ga.x, gb.z - ga.z);
      colliders.obb((ga.x + gb.x) / 2, (ga.z + gb.z) / 2, (gb.x - ga.x) / l, (gb.z - ga.z) / l, l / 2, 0.06, Math.min(ga.y, gb.y) - 0.2, Math.max(ga.y, gb.y) + 1.05, POST);
      if (!banner) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(l - 0.1, 0.5), this.bannerMat);
      m.position.set((ga.x + gb.x) / 2, (ga.y + gb.y) / 2 + 0.72, (ga.z + gb.z) / 2);
      m.rotation.y = Math.atan2(gb.x - ga.x, gb.z - ga.z) + Math.PI / 2;
      scene.add(m);
      this.banners.push(m);
    };
    for (const s of [-1, 1]) for (let d = -20; d < -1; d += 2.4) barrier(f.pt(s * 4.5, d), f.pt(s * 4.5, Math.min(-1, d + 2.3)), true);
    const tzF = frame(W.tz, W.heading);
    barrier(tzF.pt(-2.6, -2.2), tzF.pt(-2.6, 2.2), true);
    barrier(tzF.pt(2.6, -2.2), tzF.pt(2.6, 0.2), false);
    for (let i = -1; i <= 1; i++) {
      const c = tzF.pt(-1.6, i * 1.1);
      for (const s of [-0.35, 0.35]) {
        const p = tzF.pt(-1.6 + s, i * 1.1);
        parts.push([post(p.x, c.y, c.y + 0.8, p.z, 0.03), steel]);
        colliders.box(p.x, p.z, 0.04, 0.04, c.y - 0.2, c.y + 0.8, POST);
      }
      const a = tzF.pt(-1.95, i * 1.1), b = tzF.pt(-1.25, i * 1.1);
      a.y = b.y = c.y + 0.8;
      parts.push([beam(a, b, 0.06, 0.06), steel]);
    }
    const T = this.tent, ty = T.o.y;
    for (const [x, d] of [[-2, -1.5], [2, -1.5], [-2, 1.5], [2, 1.5]]) {
      const p = T.pt(x, d);
      parts.push([post(p.x, ty, ty + 2.4, p.z, 0.035), steel]);
      colliders.box(p.x, p.z, 0.05, 0.05, ty - 0.2, ty + 2.4, POST);
    }
    parts.push([block(T, 0, 0, 4.2, 0.12, 3.2, ty + 2.4), navy]);
    parts.push([block(T, 0, -1.6, 4.2, 0.3, 0.04, ty + 2.1), gold]);
    parts.push([block(T, 0, -0.6, 3, 0.05, 0.8, ty + 0.74), '#f1ece2']);
    for (const x of [-1.3, 1.3]) parts.push([block(T, x, -0.6, 0.06, 0.74, 0.7, ty), steel]);
    for (const x of [-1.1, 1.1]) parts.push([block(T, x, -0.75, 0.3, 0.01, 0.4, ty + 0.79), '#ffffff']);
    solid(T, 0, -0.6, 3, 0.8, ty - 0.2, ty + 0.79);
    const tb = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.6), this.bannerMat);
    const tp = T.pt(0, -1.64);
    tb.position.set(tp.x, ty + 2.2, tp.z);
    tb.rotation.y = T.h + Math.PI;
    scene.add(tb);
    const coneAt = (x, z) => {
      const y = ground(x, z);
      parts.push([new THREE.ConeGeometry(0.17, 0.5, 8).translate(x, y + 0.27, z), cone]);
      parts.push([new THREE.BoxGeometry(0.36, 0.03, 0.36).translate(x, y + 0.015, z), cone]);
      parts.push([new THREE.CylinderGeometry(0.1, 0.12, 0.08, 8).translate(x, y + 0.3, z), chalk]);
    };
    for (const [mx, mz, gx, gz] of W.marshals) {
      const dx = gx - mx, dz = gz - mz, l = Math.hypot(dx, dz);
      for (const k of [0.45, 0.7]) coneAt(mx + (dx / l) * l * k, mz + (dz / l) * l * k);
    }
    const sp = this.pool;
    const pf = frame(W.pool.stand, Math.atan2(W.pool.door[0] - sp.x, W.pool.door[1] - sp.z) * (180 / Math.PI));
    parts.push([block(pf, -2.4, 0.2, 1.2, 0.05, 0.6, sp.y + 0.74), '#f1ece2']);
    for (const x of [-2.9, -1.9]) parts.push([block(pf, x, 0.2, 0.05, 0.74, 0.5, sp.y), steel]);
    solid(pf, -2.4, 0.2, 1.2, 0.6, sp.y - 0.2, sp.y + 0.79);
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(W.width - 0.1, H - 0.1), this.faceMat);
    const fp = f.pt(0, -0.16);
    face.position.set(fp.x, y0 + H / 2 - 0.15, fp.z);
    face.rotation.y = f.h + Math.PI;
    scene.add(face);
    mapIcon(this.ctx.mapTiles, W.at[0], W.at[1], (g, x, y) => {
      g.fillStyle = '#002145';
      g.fillRect(x - 5, y - 4, 10, 8);
      g.fillStyle = '#f2a900';
      g.fillRect(x - 5, y - 4, 10, 2.5);
    });
  }

  people() {
    const { f } = this;
    const at = (x, d) => { const p = f.pt(x, d); return [p.x, p.z]; };
    const T = (x, d) => { const p = this.tent.pt(x, d); return [p.x, p.z]; };
    const tentFront = T(0, -4);
    const marshalLines = [
      ['Keep right, bikes are on the loop.', 'Nice pace!'],
      ['Left here!', 'Stay on the path, the field is for spectators.'],
      ['This way!', 'Water at the transition zone.'],
      ['Turn at the cone and head back!', 'Halfway. Back the way you came.'],
    ];
    const marshals = W.marshals.map(([x, z, gx, gz], i) => ({ name: 'Marshal', act: 'stand', at: [x, z], face: [gx, gz], shirt: HIVIS, lines: marshalLines[i === W.marshals.length - 1 ? 3 : i % 3] }));
    return [
      { name: 'Coach Rita', act: 'stand', at: T(-1.1, 0.3), face: tentFront, shirt: '#f2a900', lines: ['Storm the Wall has been a UBC Rec tradition since 1979!', 'Teams of five: swim, sprint, bike, run, then everyone over the wall.', 'Sign the team sheet and we will put you in the next heat.'] },
      { name: 'Sam', act: 'stand', at: T(1.1, 0.3), face: tentFront, shirt: '#0055b7', lines: ['Iron Person does every leg alone. One spotter at the wall, that is it.', 'Sign the Iron Person sheet if you want the whole course.'] },
      { name: 'Dev', act: 'cheer', at: [this.pool.x - 2.6, this.pool.z + 1.6], face: W.pool.door, shirt: HIVIS, lines: ['Seven lengths, twenty-five metres each.', 'Time your strokes. Flailing does not count.'] },
      { name: 'Mina', act: 'stand', at: [W.tz[0] - 1.5, W.tz[1] - 3.4], face: W.tz, shirt: HIVIS, lines: ['Transition zone. Tag your teammate in here.', 'Bikes rack on the left. Helmets on.'] },
      ...marshals,
      { name: 'Jas', act: 'cheer', at: at(-6, -18), face: at(0, -18), lines: ['Go go go!', 'My team did this last year. My arms still remember.'] },
      { name: 'Omar', act: 'cheer', at: at(-6.2, -10), face: at(0, -10), lines: ['Hit that wall!', 'There is a costume category. Somebody came as a banana.'] },
      { name: 'Lena', act: 'cheer', at: at(6, -14), face: at(0, -14), lines: ['You got this!', 'Eight thousand students do intramurals here every year.'] },
      { name: 'Felix', act: 'cheer', at: at(6.2, -5), face: at(0, -4), lines: ['Up and over!', 'The record teams take this wall in seconds.'] },
      { name: 'Gabe', act: 'kneel', at: at(0.9, -0.9), face: at(0.9, -6), lines: ['Step on my hands and go!', 'Run at the wall and press ' + K.text('interact') + '. We will get you up.'] },
      { name: 'Tariq', act: 'kneel', lift: W.height, at: at(-1.1, 0.75), face: at(-1.1, -4), lines: ['Grab my hands!', 'Twelve feet of plywood. You have got this.'] },
      { name: 'Bea', act: 'kneel', lift: W.height, at: at(1.3, 0.75), face: at(1.3, -4), lines: ['Our team name is Wall-E and the Climbers. Do not ask.', 'Iron People get one spotter. Absolute legends.'] },
    ];
  }

  get competitive() {
    return !!this.racing.lobby || (!!this.run && !this.run.over);
  }

  get dist() {
    const P = this.ctx.player.pos;
    return Math.min(...this.anchors.map(([x, z]) => Math.hypot(P.x - x, P.z - z)));
  }

  near(v, r) {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - v.x, P.z - v.z) < r && Math.abs(P.y - v.y) < 2;
  }

  get atWall() {
    const [x, d] = this.f.local(this.ctx.player.pos);
    return Math.abs(x) < W.width / 2 - 0.2 && d > -2.8 && d < -0.1 && this.ctx.player.pos.y < this.f.o.y + 1.5;
  }

  get onDeck() {
    const [x, d] = this.f.local(this.ctx.player.pos);
    return Math.abs(x) < W.width / 2 + 0.2 && d > -0.2 && d < 0.4 + W.deck && this.ctx.player.pos.y > this.top - 0.4;
  }

  get atStation() {
    return [this.tent.o, this.pool, this.tz, this.f.o].some((v) => this.near(v, STATION_R));
  }

  get swimming() {
    const r = this.run;
    return !!r && r.leg === 'swim' && r.live && this.near(this.pool, POOL_R);
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.driving || this.dist > W.area) return '';
    const r = this.run, lob = this.racing.lobby;
    if (r && !r.over) {
      if (this.swimming) return '';
      if (this.atWall && r.wall && !r.over && !this.ctx.trav?.mantle) return K.hint('interact') + ' Get over the wall';
      return this.crew.prompt;
    }
    if (lob) {
      if (lob.wait || lob.busy || !this.atStation) return this.crew.prompt;
      return K.hint('interact') + (this.racing.ready ? ' Not ready' : ' Ready');
    }
    if (P.riding || P.swimming) return '';
    if (this.near(this.signs.team, SIGN_R)) return K.hint('interact') + ' Sign up a team' + (this.best.team.t ? ' · best ' + fmtClock(this.best.team.t) : '');
    if (this.near(this.signs.iron, SIGN_R)) return K.hint('interact') + ' Sign up as Iron Person' + (this.best.iron.t ? ' · best ' + fmtClock(this.best.iron.t) : '');
    return this.crew.prompt;
  }

  press() {
    if (this.swimming) {
      this.stroke();
      return true;
    }
    const p = this.prompt;
    if (!p) return false;
    if (this.run && this.atWall && this.run.wall) this.haul();
    else if (this.racing.lobby && this.atStation && !this.racing.lobby.wait && !this.racing.lobby.busy) {
      const was = this.racing.ready;
      if (this.racing.toggleReady()) raceCue(this.ctx.sound, was ? 'unready' : 'ready');
    }
    else if (!this.run && !this.racing.lobby && this.near(this.signs.team, SIGN_R)) this.join('team');
    else if (!this.run && !this.racing.lobby && this.near(this.signs.iron, SIGN_R)) this.join('iron');
    else this.crew.talk();
    return true;
  }

  join(mode) {
    this.ui.hideCard();
    this.mode = mode;
    this.racing.join(ROUTES[mode]);
    raceCue(this.ctx.sound, 'join');
  }

  haul() {
    const trav = this.ctx.trav;
    if (!trav) return;
    const [x] = this.f.local(this.ctx.player.pos);
    const p = this.f.pt(clamp(x, -W.width / 2 + 0.6, W.width / 2 - 0.6), 0.15 + W.deck * 0.45);
    trav.hoist(p.x, this.top, p.z, HAUL[this.run.mode]);
    this.team.base.thr = 2;
    if (this.run.mode === 'team') for (const n of this.team.pull) n.thr = 2;
    this.crew.say(this.run.mode === 'team' ? this.team.pull[0] : this.team.base, 'Heave!', 1400);
    this.ctx.clubSound.noise(0.25, 'lowpass', 700, 300, 0.08, 0.7);
  }

  /** The heat started: works out this player's team and legs from the server's racer order. */
  go(route, at) {
    const mode = route.id === ROUTES.iron.id ? 'iron' : 'team';
    const racers = this.racing.race?.racers || new Map();
    const me = this.racing.me, ids = [...racers.keys()];
    const team = mode === 'team' ? teamOf(ids, me) : null;
    this.mode = mode;
    this.run = {
      mode, at, racers, me, team, done: new Set(), splits: [], legAt: 0, last: 4, leg: null, gates: [], gi: 0, prev: null, live: false,
      mine: team ? [...(team.legs.get(me) || [])] : ['swim', 'sprint', 'bike', 'run'],
      swim: new Swim(), wall: false, over: false, t: 0,
    };
    this.ui.hideCard();
  }

  /** A teammate finished a leg. */
  heard(d, id) {
    const r = this.run;
    if (!r?.team || d?.at !== r.at || !LEGS.includes(d.leg)) return;
    const from = [...r.racers].find(([, v]) => v.pid === id);
    if (!from || !r.team.ids.includes(from[0])) return;
    r.done.add(d.leg);
  }

  /** Takes over the legs of teammates who left, if this player is next in line. */
  cover() {
    const r = this.run;
    if (!r.team) return;
    const live = r.team.ids.filter((id) => !r.racers.get(id)?.out);
    if (!live.includes(r.me)) return;
    for (const id of r.team.ids) {
      if (!r.racers.get(id)?.out) continue;
      const i = r.team.ids.indexOf(id), heir = [...r.team.ids.slice(i + 1), ...r.team.ids.slice(0, i)].find((x) => live.includes(x));
      if (heir !== r.me) continue;
      for (const leg of r.team.legs.get(id) || []) if (!r.done.has(leg) && !r.mine.includes(leg)) {
        r.mine.push(leg);
        r.mine.sort((a, b) => LEGS.indexOf(a) - LEGS.indexOf(b));
        this.ctx.toast((r.racers.get(id)?.name || 'A teammate') + ' left · ' + LEG_NAME[leg] + ' is yours', 2600);
      }
    }
  }

  legDone(leg) {
    const r = this.run;
    r.done.add(leg);
    r.splits.push([LEG_NAME[leg], r.t - r.legAt]);
    r.legAt = r.t;
    r.leg = null;
    for (const id of r.team?.ids || []) {
      const pid = r.racers.get(id)?.pid;
      if (id !== r.me && pid) this.ctx.net?.send('stormleg', { at: r.at, leg }, pid);
    }
    raceCue(this.ctx.sound, leg === 'run' ? 'last' : 'gate');
  }

  stroke() {
    const r = this.run, q = r.swim.stroke();
    this.ctx.clubSound.noise(0.18, 'bandpass', 900 + q * 700, 500, 0.05 + q * 0.04, 0.4);
  }

  /** Advances this player's legs: waits for the tag, then the swim or the checkpoints. */
  step(dt) {
    const r = this.run;
    if (!r || r.over) return;
    const P = this.ctx.player;
    const now = this.racing.now();
    r.t = Math.max(0, (now - r.at) / 1000);
    if (now < r.at) {
      const left = Math.ceil((r.at - now) / 1000);
      if (left !== r.last && left > 0 && left <= 3) { r.last = left; this.ctx.raceHud.count(String(left)); raceCue(this.ctx.sound, 'beep'); }
      return;
    }
    if (!r.started) {
      r.started = true;
      this.ctx.raceHud.count('GO');
      raceCue(this.ctx.sound, 'whistle');
      this.crew.say(this.crew.npcs[0], 'Go!', 1500);
    }
    this.cover();
    if (!r.leg) {
      const next = r.mine.find((l) => !r.done.has(l));
      const prev = next && LEGS[LEGS.indexOf(next) - 1];
      if (next === 'wall') r.done.add('wall');
      else if (next && (!prev || r.done.has(prev))) {
        r.leg = next;
        r.legAt = r.t;
        r.gates = legGates(next);
        r.gi = 0;
        r.prev = null;
        r.live = true;
        if (r.mine[0] !== next || r.team) this.ui.flash(LEG_NAME[next] + '!', 900);
        if (next === 'bike') this.rack();
      }
    }
    r.wall = r.done.has('run');
    this.loaned = this.swimming;
    if (r.leg === 'swim') {
      if (!this.near(this.pool, POOL_R)) return;
      const k = r.swim.step(dt);
      if (k === 'turn') this.ctx.clubSound.tone('sine', 660, 880, 0.08, 0.04);
      else if (k === 'open') this.ctx.clubSound.tone('sine', 440, 330, 0.12, 0.04);
      else if (k === 'done') this.legDone('swim');
      return;
    }
    if (!r.leg) return;
    const pos = { x: P.pos.x, z: P.pos.z };
    const ok = !P.driving && (r.leg === 'bike' ? P.riding : !P.riding);
    if (r.prev && ok) {
      while (r.gi < r.gates.length && passes(r.prev, pos, r.gates[r.gi])) {
        r.gi++;
        if (r.gi < r.gates.length) this.ctx.clubSound.tone('square', 990, 990, 0.06, 0.03);
        this.beam.flash();
      }
    } else if (r.prev && !ok && Math.hypot(pos.x - r.prev.x, pos.z - r.prev.z) > 0.05) this.warn(r.leg === 'bike' ? 'Ride the bike leg · ' + K.text('bike') + ' at the rack' : 'On foot for the ' + LEG_NAME[r.leg].toLowerCase());
    r.prev = pos;
    if (r.gi >= r.gates.length) this.legDone(r.leg);
  }

  rack() {
    const { bike } = this.ctx;
    if (!bike || this.ctx.player.riding) return;
    const tzF = frame(W.tz, W.heading), p = tzF.pt(-0.6, 0);
    bike.out = true;
    bike.pos.set(p.x, ground(p.x, p.z), p.z);
    bike.heading = tzF.h + Math.PI;
    bike.speed = 0;
  }

  warn(text) {
    if (this.time - (this.warned || 0) < 3) return;
    this.warned = this.time;
    this.ctx.toast(text, 1600);
  }

  /** This player is over the wall (the server's time when racing online). */
  finish(t) {
    const r = this.run;
    if (!r || r.mine.some((l) => !r.done.has(l)) || r.fin != null) return;
    r.fin = t;
    r.splits.push([LEG_NAME.wall, t - r.legAt]);
    raceCue(this.ctx.sound, 'finish');
    this.crew.say(this.team.pull[1], r.mode === 'iron' ? 'Iron Person over the wall!' : 'Over! Who is still down there?', 3200);
  }

  /** Offline the race runs here: this player's climb ends it. */
  soloFinish() {
    const r = this.run, me = r.racers.get(r.me);
    this.finish(r.t);
    if (me) me.ms = Math.round(r.t * 1000);
    const list = [...r.racers.values()].map((x) => ({ name: x.name, ms: x.ms, me: x === me }));
    this.racing.leave();
    this.results(list);
  }

  teamTime(ids) {
    const r = this.run, ms = ids.map((id) => r.racers.get(id)?.ms);
    return ms.every((v) => v != null) ? Math.max(...ms) / 1000 : null;
  }

  results(list) {
    const r = this.run;
    if (!r) return;
    r.over = true;
    this.loaned = false;
    const row = (k, v, on) => '<li class="ui-row' + (on ? ' on' : '') + '"><span>' + esc(k) + '</span><b>' + v + '</b></li>';
    let mine, board;
    if (r.mode === 'team') {
      const teams = teamsOf([...r.racers.keys()]);
      board = [...W.rivals.map(([name, t]) => ({ name, t })), ...teams.map((ids, i) => ({ name: TEAM_NAMES[i % TEAM_NAMES.length], t: this.teamTime(ids), you: i === r.team?.index }))];
      mine = r.team ? this.teamTime(r.team.ids) : null;
    } else {
      board = [...W.irons.map(([name, t]) => ({ name, t })), ...list.map((x) => ({ name: x.name, t: x.ms != null ? x.ms / 1000 : null, you: x.me }))];
      mine = list.find((x) => x.me)?.ms;
      mine = mine != null ? mine / 1000 : null;
    }
    board.sort((a, b) => (a.t ?? Infinity) - (b.t ?? Infinity));
    const key = r.mode === 'iron' ? 'iron' : 'team', prev = this.best[key].t, record = mine != null && (prev == null || mine < prev);
    if (mine != null) earn(18, 'stormwall');
    if (record) {
      this.best[key] = { t: mine, splits: r.splits };
      saveBest(key === 'iron' ? 'ubcsim.stormiron' : 'ubcsim.stormteam', this.best[key]);
      if (prev != null) raceCue(this.ctx.sound, 'best');
    }
    const place = board.findIndex((b) => b.you) + 1;
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">UBC Rec</span><b>' + (r.mode === 'iron' ? 'Iron Person' : esc(r.team?.name || 'Storm the Wall')) + '</b></div>'
      + '<div class="cc-total"><b>' + (mine != null ? fmtClock(mine) : 'DNF') + '</b><span>' + (mine != null ? 'place ' + place + ' of ' + board.length : 'not everyone made it over') + '</span></div>'
      + '<ul class="ui-list">' + r.splits.map(([k, v]) => row(k, fmtClock(v))).join('') + '</ul>'
      + '<ul class="ui-list">' + board.map((b, i) => row((i + 1) + '. ' + b.name, b.t != null ? fmtClock(b.t) : 'DNF', b.you)).join('') + '</ul>'
      + (mine != null ? '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev != null ? 'New best! Previous ' + fmtClock(prev) : 'First wall stormed!') : 'Best ' + fmtClock(prev)) + '</div>' : ''), 20000);
    this.run = null;
    this.mode = null;
  }

  dropped(why) {
    const r = this.run;
    this.run = null;
    this.mode = null;
    this.loaned = false;
    this.ctx.toast(why === 'full' ? 'That heat is full' : r ? 'Lost the race connection' : 'Left the heat', 2200);
  }

  quit(text) {
    this.racing.leave();
    this.run = null;
    this.mode = null;
    this.loaned = false;
    raceCue(this.ctx.sound, 'quit');
    this.ctx.toast(text, 2400);
  }

  next() {
    const r = this.run;
    if (!r?.leg || r.leg === 'swim') return r?.leg === 'swim' ? this.pool : null;
    const g = r.gates[r.gi];
    return g ? { x: g.x, z: g.z } : null;
  }

  arrow(t) {
    if (!t) return '';
    const P = this.ctx.player.pos, v = this.ctx.camera.getWorldDirection(new THREE.Vector3());
    const a = Math.atan2(t.x - P.x, t.z - P.z) - Math.atan2(v.x, v.z);
    return '<span style="display:inline-block;transform:rotate(' + Math.round((-a * 180) / Math.PI) + 'deg)">' + icon('arrow-up') + '</span> ' + Math.round(Math.hypot(t.x - P.x, t.z - P.z)) + ' m';
  }

  hud() {
    return '';
  }

  /** The race HUD: the heat's lobby card, or this player's legs during the heat (the result is the club card). */
  view() {
    const H = this.ctx.raceHud, lob = this.racing.lobby, r = this.run && !this.run.over ? this.run : null;
    if (!lob && !r) return H.clear('storm');
    const title = this.mode === 'iron' ? 'Iron Person' : 'Storm the Wall';
    const quit = lob || r.fin == null ? () => this.quit(r ? 'Quit the heat' : 'Left the heat') : null;
    if (lob) {
      if (lob.wait || lob.busy) return H.show('storm', { card: { name: title, lobby: 'heat', rows: [{ text: lob.wait ? 'Connecting' : 'Heat on · ' + lob.busy + ' out', cls: 'note' }] }, quit });
      const left = Math.max(0, Math.ceil((lob.ends - this.racing.now()) / 1000));
      const ids = lob.members.map((m) => m.id), me = lob.members.find((m) => m.me)?.id;
      const team = this.mode === 'team' ? teamOf(ids, me) : null;
      const legs = team ? team.legs.get(me) || [] : ['swim', 'sprint', 'bike', 'run'];
      const where = legs[0] === 'swim' ? 'pool door' : legs[0] === 'wall' ? 'wall' : 'transition zone';
      const list = (team ? team.ids.map((id) => lob.members.find((m) => m.id === id)) : lob.members).filter(Boolean);
      return H.show('storm', { card: {
        name: team ? team.name : title, lobby: 'heat', time: fmtClock(left).replace(/\.\d$/, ''),
        rows: list.map((m) => ({ text: m.name + (team ? ' · ' + (team.legs.get(m.id) || []).map((l) => LEG_NAME[l]).join(', ') : ''), value: m.ready ? 'Ready' : null, cls: (m.ready ? 'ready' : '') + (m.me ? ' me' : '') })),
        foot: '<span>' + legs.map((l) => LEG_NAME[l]).join(' · ') + '</span><span>Wait at the ' + where + '</span>',
      }, quit });
    }
    const legs = r.mine, idx = legs.filter((l) => r.done.has(l)).length;
    let sub;
    if (this.racing.now() < r.at) sub = 'On the whistle';
    else if (r.leg === 'swim') sub = this.near(this.pool, POOL_R) ? 'Length ' + Math.min(W.pool.lengths, r.swim.length + 1) + '/' + W.pool.lengths + ' · ' + K.hint('interact') + ' in the green' : 'Pool door · ' + this.arrow(this.pool);
    else if (r.leg === 'bike') sub = 'Lap ' + Math.min(W.laps, Math.floor(r.gi / W.gates.lap.length) + 1) + '/' + W.laps + ' · ' + this.arrow(this.next());
    else if (r.leg) sub = this.arrow(this.next());
    else if (r.fin != null) sub = 'Over the wall';
    else if (r.wall) sub = 'The wall · ' + this.arrow(this.f.pt(0, -2));
    else sub = 'Waiting for the ' + LEG_NAME[LEGS[LEGS.indexOf(legs.find((l) => !r.done.has(l)) || 'wall') - 1]].toLowerCase();
    const swim = r.leg === 'swim' && this.near(this.pool, POOL_R);
    const over = r.team ? r.team.ids.filter((id) => r.racers.get(id)?.ms != null).length : r.fin != null ? 1 : 0;
    const rows = [{ html: sub, cls: 'next' }];
    if (swim) rows.push({ html: '<div class="ui-meter' + (r.swim.inCatch ? ' good' : '') + '"><i style="width:' + Math.round(r.swim.ph * 100) + '%"></i></div>' });
    rows.push(r.team ? { text: 'Over', value: over + '/' + r.team.ids.length } : { text: 'Leg', value: Math.min(legs.length, idx + 1) + '/' + legs.length });
    for (const [k, v] of r.splits.slice(-2).reverse()) rows.push({ text: k, value: fmtClock(v), cls: 'split' });
    if (this.best[r.mode].t) rows.push({ text: 'Best', value: fmtClock(this.best[r.mode].t), cls: 'split' });
    H.show('storm', { run: { name: r.leg ? LEG_NAME[r.leg] : r.team ? r.team.name : title, time: fmtClock(r.t), rows }, quit });
  }

  update(dt) {
    this.time += dt;
    this.step(dt);
    this.view();
    const r0 = this.run, t = r0 && !r0.over && r0.fin == null && this.racing.now() >= r0.at ? (r0.leg ? this.next() : r0.wall ? this.f.pt(0, -2) : null) : null;
    if (t) this.beam.at(t, ground(t.x, t.z), '#f2a900');
    else this.beam.hide();
    this.beam.update(dt);
    const r = this.run, P = this.ctx.player;
    if (r && r.fin == null && this.onDeck && r.wall && this.racing.local) this.soloFinish();
    if (this.racing.lobby && !this.racing.race && this.dist > W.area) this.quit('Left the heat');
    this.racing.update(P);
    if (this.dist > W.area && !r) {
      if (this.shown) { this.crew.hide(); this.shown = false; }
      return;
    }
    this.shown = true;
    for (const n of [this.team.base, ...this.team.pull]) n.thr = Math.max(0, n.thr - dt * 1.6);
    this.crew.update(dt, this.ctx.camera, this.ctx.state() === 'play');
  }
}
