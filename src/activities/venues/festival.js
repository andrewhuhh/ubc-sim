import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { POST } from '../../world/colliders.js';
import { frame, merge, post, block, solid, canvasTex } from '../kit/clubkit.js';
import { mapIcon } from '../../ui/maptiles.js';
import { Cast, castLook, beachLook } from '../../npc/cast.js';
import { hourNow, sunsetHour } from '../kit/venuekit.js';
import { onWallet } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';
import { pushEsc, popEsc, unlockPointer } from '../../core/escape.js';
import { Blackjack } from '../casino/blackjack.js';
import { Roulette } from '../casino/roulette.js';
import { Dice } from '../casino/dice.js';
import { BigSix } from '../casino/bigsix.js';
import { Poker } from '../casino/poker.js';
import { Liars } from '../casino/liars.js';
import { Derby } from '../casino/derby.js';
import { cardMaterial, padAt, glow, lit } from '../casino/kit.js';
import { TableRail } from '../casino/rail.js';
import { FEST } from './venuedata.js';
import { addEmitter, addRun } from '../../render/emitters.js';

const BOOTHS = [
  { id: 'bj', x: -16, d: -2.75, game: Blackjack, fov: 48, sign: 'BLACKJACK', sub: '3:2 · soft 17 stands', roof: ['#c8102e', '#fbf7ee'], felt: '#1f6b45', dealer: ['Marcus', 4, '#1f1f24', '#26304a', ['Four decks, four seats. Take one.', 'Dealer stands on all seventeens.', 'Blackjack pays three to two at this table.']] },
  { id: 'rl', x: -7, d: -2.75, game: Roulette, fov: 50, sign: 'ROULETTE', sub: 'single zero', roof: ['#002145', '#f2a900'], felt: '#1f6b45', dealer: ['Sofia', 7, '#6b1d2a', '#1d2430', ['Single zero wheel, European style.', 'Place your bets, folks.', 'Thirty-five to one on a straight up number.']] },
  { id: 'dc', x: 2, d: -2.75, game: Dice, fov: 46, sign: 'CHUCK-A-LUCK', sub: 'three dice · up to 3:1', roof: ['#2e7d4f', '#fbf7ee'], felt: '#2a4a7a', dealer: ['Gus', 12, '#e86a33', '#3a3a40', ['Pick a face, any face.', 'Three dice, three chances.', 'Triples pay three to one!']] },
  { id: 'b6', x: 0.5, d: 4.6, turn: 180, open: true, game: BigSix, fov: 52, sign: 'BIG SIX', sub: 'joker pays 40:1', roof: ['#f2a900', '#002145'], felt: '#2a4a7a', dealer: ['Marisol', 36, '#c8102e', '#1d2430', ['Round and round she goes.', 'Joker and logo pay forty to one.', 'Pick a symbol, any symbol.']] },
  { id: 'hr', x: 60, d: -14, turn: 180, game: Derby, fov: 50, sign: 'TOTE', sub: 'win · place · show', roof: ['#c8102e', '#f2a900'], felt: '#1f6b45', dealer: ['Rosa', 31, '#002145', '#26304a', ['A race every two minutes. Odds are on the board.', 'Win is first, place is top two, show is top three.', 'The grey hates wet sand. Allegedly.']] },
];
const STALLS = [
  { x: -17.5, d: 4.6, sign: 'MINI DONUTS', sub: 'cinnamon sugar', roof: ['#d4587b', '#fbf7ee'], felt: '#e8d2b0', vendor: ['Ava', 21, '#d4587b', '#26304a', ['Mini donuts, hot out of the fryer!', 'Cinnamon sugar is the only correct topping.']] },
  { x: -8.5, d: 4.6, sign: 'BUBBLE TEA', sub: 'taro · brown sugar', roof: ['#6b4fa0', '#fbf7ee'], felt: '#e8d2b0', vendor: ['Jun', 23, '#6b4fa0', '#1d2430', ['Brown sugar milk tea, extra pearls?', 'Market night on the sand. Best sunset on campus.']] },
];
const POLES = [-22, -13, -4, 5, 14, 23];
/** The market's one stroller loops the sand on the sea side of the stalls and the light poles, clear of every counter. */
const WALK = [[-22, 9.5], [12, 9.5], [12, 12], [-22, 12]];
/** Sunbathers on the open sand between the market and the water (x along the market, d towards the sea, h from facing the sea): [x, d, h, act, name, seed, top, bottom, lines, towel]. Wreck Beach is clothing-optional; Ray and Lin keep their underwear on. */
const BEACH = [
  [-18, 20, 0, 'lie', 'Jade', 71, '#1f8a8a', '#1f8a8a', ['Wake me up for the sunset.', 'I came for one swim. That was three hours ago.'], '#e86a33'],
  [-15.5, 21.5, 0.4, 'sit', 'Marco', 72, null, '#c8102e', ['Water is cold. Like, really cold. Go in anyway.', 'Somebody always brings a guitar down here. Not tonight, thankfully.'], '#f2a900'],
  [-6, 24, -0.2, 'lie', 'Aiyana', 73, '#e86a5a', '#e86a5a', ['Best sunset on campus, and it is not close.'], '#0055b7'],
  [-3, 19.5, -0.3, 'sit', 'Ben', 74, null, '#26304a', ['Five hundred steps down. I am not thinking about the way back up.', 'Watching the freighters line up out there.'], '#2e7d4f'],
  [6.5, 22, 0.1, 'stretch', 'Lou', 75, null, '#f2a900', ['Beach yoga. Mostly just the lying down part.'], '#d4587b'],
  [10, 25.5, 0.3, 'sit', 'Hana', 76, '#6b4fa0', '#6b4fa0', ['The tide comes right up to the logs at high water.', 'Night market after this. Donuts first.'], '#fbf7ee'],
  [15, 21, 0, 'lie', 'Felix', 77, null, '#2e7d4f', ['Clouds look like poker chips from down here.'], '#6b4fa0'],
  [-24, 25.5, 0.2, 'lie', 'Ray', 78, null, '#f1ece2', ['Clothing optional. I opted for a little.', 'Sunscreen everywhere. Trust me on that one.'], '#9fb8d6'],
  [-22.5, 28, -0.4, 'sit', 'Lin', 79, '#2b2b30', '#2b2b30', ['First time at Wreck. Easing into it.', 'Nobody looks twice down here. That is the nice part.'], '#c8102e'],
];
/** How high a sitter's hips rest above the sand so the folded leg stays above the towel. */
const SAND_SEAT = 0.12;
const DETAIL_R = 70, FOCUS_TIME = 0.8, WANDER = 0.9;
const BULBS = ['#ffd58a', '#ffd58a', '#ffe7b0', '#ff9b6b', '#8fd0ff', '#ffd58a', '#b7ff9b'];

export class Festival {
  constructor(ctx) {
    this.ctx = ctx;
    this.scene = ctx.scene;
    this.loaned = false;
    this.f = frame(FEST.at, FEST.heading);
    this.time = 0;
    this.active = null;
    this.leave = () => this.close();
    this.dirty = false;
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, side: THREE.DoubleSide }));
    this.bulbMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    this.wireMat = new THREE.LineBasicMaterial({ color: '#2a2d33' });
    this.propMat.userData.plain = true;
    this.materials = [this.propMat, this.bulbMat, cardMaterial(null)];
    this.cast = new Cast(ctx, 32);
    this.materials.push(...this.cast.materials);
    this.props = new THREE.Group();
    this.scene.add(this.props);
    this.view = { eye: new THREE.Vector3(), at: new THREE.Vector3(), k: 0, fov: 0 };
    this.seatAt = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.railH = 0;
    [this.fwd, this.right, this.camUp, this.tmp] = [0, 0, 0, 0].map(() => new THREE.Vector3());
    this.up = new THREE.Vector3(0, 1, 0);
    this.hover = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f2d27a', transparent: true, opacity: 0.35, depthWrite: false }));
    this.hover.visible = false;
    this.props.add(this.hover);
    this.parts = [];
    this.lamps = [];
    this.booths = BOOTHS.map((d) => this.stand(d, FEST.heading + (d.turn || 0), true));
    for (const s of STALLS) this.stand(s, FEST.heading + 180, false);
    this.booths.push(this.pavilion(), this.liarsTable());
    this.dressing();
    this.towels();
    this.mesh = new THREE.Mesh(merge(this.parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.scene.add(this.mesh);
    this.parts = null;
    this.crowd();
    for (const b of this.booths) {
      b.game = new b.Game(this, b);
      this.materials.push(...(b.game.mats || b.game.materials || []), ...(b.game.chips?.materials || []));
    }
    this.rail = new TableRail((a, d) => {
      if (!this.active) return;
      this.active.game.act(a, d);
      this.render();
    }, () => this.close());
    addEventListener('pointerdown', (e) => { this.down = this.onFelt(e) ? { x: e.clientX, y: e.clientY } : null; });
    addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
      const hit = this.pick(e);
      if (!hit) return;
      this.active.game.act(hit.a, hit.d);
      this.render();
    });
    addEventListener('pointermove', (e) => {
      if (!this.active?.game.pads || e.pointerType === 'touch') return;
      const hit = this.onFelt(e) && this.pick(e);
      this.hover.visible = !!hit;
      e.target.style && (e.target.style.cursor = hit ? 'pointer' : '');
      if (!hit) return;
      const [u0, v0, u1, v1] = hit.rect, pad = hit.pad;
      this.hover.position.copy(padAt(pad, (u0 + u1) / 2, (v0 + v1) / 2, 0.003));
      this.hover.rotation.y = pad.rotation.y;
      this.hover.scale.set((u1 - u0) * pad.userData.w, 1, (v1 - v0) * pad.userData.h);
    });
    onWallet(() => { if (this.active) this.dirty = true; });
    mapIcon(ctx.mapTiles, FEST.at[0], FEST.at[1], (g, x, y) => {
      g.fillStyle = '#f2a900';
      g.strokeStyle = '#002145';
      g.lineWidth = 1;
      g.beginPath(); g.moveTo(x - 5.5, y + 4); g.lineTo(x, y - 5); g.lineTo(x + 5.5, y + 4); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#c8102e';
      g.fillRect(x - 1.2, y + 0.5, 2.4, 3.5);
    });
  }

  at(b, s, t, y) {
    const p = b.f.pt(s, t);
    p.y = b.y0 + y;
    return p;
  }

  sign(w, h, lines, bg, ink, accent) {
    const tex = canvasTex(Math.round(w * 160), Math.round(h * 160), (g, W, H) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.strokeStyle = accent;
      g.lineWidth = 8;
      g.strokeRect(5, 5, W - 10, H - 10);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      lines.forEach(([text, size, color], i) => {
        g.font = '900 ' + size + 'px system-ui, sans-serif';
        g.fillStyle = color || ink;
        g.fillText(text, W / 2, H * (lines.length === 1 ? 0.5 : 0.36 + i * 0.36));
      });
    });
    const mat = readable(paintMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })));
    this.materials.push(mat);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }

  stand(d, heading, game) {
    const P = this.f.pt(d.x, d.d), f = frame([P.x, P.z], heading), y0 = Math.max(f.pt(-1.8, -2.3).y, f.pt(1.8, -2.3).y, f.pt(0, 0.3).y);
    const parts = this.parts, c1 = d.roof[0], wood = '#7a5a3a';
    parts.push([block(f, 0, 0, 3.3, 1.13, 0.8, y0 - 0.15), wood], [block(f, 0, 0, 3.4, 0.05, 0.95, y0 + 0.98), d.felt]);
    if (game) parts.push([block(f, 0, 0.49, 3.5, 0.08, 0.09, y0 + 0.98), '#3a2418'], [block(f, 0, -0.49, 3.5, 0.04, 0.05, y0 + 0.98), '#3a2418']);
    const ridge = y0 + 3.15, sp = f.pt(0, d.open ? -1.9 : 0.55);
    if (!d.open) this.canopy(f, y0, ridge, d.roof);
    solid(f, 0, -0.95, 3.6, 2.9, y0 - 0.3, y0 + 2.6);
    const sg = this.sign(2.6, 0.62, [[d.sign, 52], [d.sub, 30, '#f2a900']], '#002145', '#fbf7ee', c1);
    sg.position.set(sp.x, d.open ? y0 + 3.55 : ridge - 0.25, sp.z);
    sg.rotation.y = f.h;
    sg.castShadow = true;
    this.scene.add(sg);
    const lp = f.pt(d.open ? -1.15 : 0, d.open ? -1.75 : -0.35), hang = d.open ? y0 + 3.24 : ridge - 0.3;
    lp.y = d.open ? y0 + 2.9 : y0 + 2.45;
    this.lamps.push(lp);
    parts.push([new THREE.CylinderGeometry(0.012, 0.012, hang - lp.y, 4).translate(lp.x, (lp.y + hang) / 2, lp.z), '#2a2d33']);
    addEmitter({ x: lp.x, y: lp.y - 0.1, z: lp.z, color: '#ffd59a', power: 1.1, range: 8, floor: y0, pool: 3, halo: d.open ? 0.4 : 0.9, rank: game ? 1.6 : 1.3 });
    const [name, seed, shirt, pants, lines] = d.dealer || d.vendor;
    const np = f.pt(d.open ? 1.25 : 0, -1.05);
    const npc = this.cast.add({ name: name + (game ? ' · ' + d.sign.toLowerCase() : ''), x: np.x, z: np.z, heading: f.h, look: castLook(seed, shirt, pants), lines });
    const fit = game ? [-1.58, 0, 1.58].flatMap((s) => [-0.48, 0.48].map((t) => this.at({ f, y0 }, s, t, 1.03))) : null;
    return { ...d, f, y0, npc, Game: d.game, label: d.sign, fit };
  }

  /** A booth's canvas back and sides and its striped roof. */
  canopy(f, y0, ridge, [c1, c2]) {
    const parts = this.parts, wood = '#7a5a3a', canvas = '#efe6d2';
    parts.push([block(f, 0, -2.3, 3.5, 2.35, 0.08, y0 - 0.15), canvas]);
    for (const s of [-1, 1]) {
      parts.push([block(f, s * 1.75, -1.15, 0.06, 1.15, 2.3, y0 - 0.15), canvas]);
      for (const t of [-2.3, 0.3]) parts.push([block(f, s * 1.75, t, 0.1, 2.65, 0.1, y0 - 0.15), wood]);
    }
    const half = 1.45, a = Math.atan2(0.65, half), L = Math.hypot(0.65, half) + 0.2, mid = -1;
    for (let k = 0; k < 6; k++) {
      const s = -1.8 + 0.3 + k * 0.6;
      for (const side of [-1, 1]) {
        const p = f.pt(s, mid + side * (L / 2) * Math.cos(a));
        parts.push([new THREE.BoxGeometry(0.6, 0.05, L).rotateX(side * a).rotateY(f.h).translate(p.x, ridge - (L / 2) * Math.sin(a), p.z), k % 2 ? c2 : c1]);
      }
    }
    for (let k = 0; k < 9; k++) {
      const p = f.pt(-1.8 + 0.2 + k * 0.4, 0.5);
      parts.push([new THREE.CircleGeometry(0.17, 3).rotateZ(-Math.PI / 2).rotateY(f.h).translate(p.x, ridge - 0.78, p.z), k % 2 ? c2 : c1]);
    }
  }

  pavilion() {
    const P = this.f.pt(14, 1), f = frame([P.x, P.z], FEST.heading), parts = this.parts;
    const y0 = Math.max(...[[-1.3, -1.3], [1.3, 1.3], [-1.3, 1.3], [1.3, -1.3], [0, 0]].map(([s, t]) => f.pt(s, t).y));
    const felt = '#1f6b45', wood = '#5a3a22', gold = '#f2a900', navy = '#002145';
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.06, 28).translate(P.x, y0 + 0.77, P.z), lit(paintMaterial(new THREE.MeshStandardMaterial({ color: felt, roughness: 0.9 })), 0.3, 0.7));
    top.castShadow = top.receiveShadow = true;
    this.scene.add(top);
    this.materials.push(top.material);
    parts.push([new THREE.TorusGeometry(1.27, 0.06, 6, 28).rotateX(Math.PI / 2).translate(P.x, y0 + 0.79, P.z), wood]);
    parts.push([new THREE.CylinderGeometry(0.16, 0.32, 0.8, 10).translate(P.x, y0 + 0.34, P.z), wood]);
    solid(f, 0, 0, 2.5, 2.5, y0 - 0.3, y0 + 0.8);
    for (const [s, t] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
      const p = f.pt(s, t);
      parts.push([post(p.x, p.y - 0.2, y0 + 2.75, p.z, 0.06), '#e9e4d8']);
      solid(f, s, t, 0.14, 0.14, p.y - 0.2, y0 + 2.75, POST);
    }
    const roof = new THREE.Mesh(merge([[new THREE.ConeGeometry(4.5, 1.4, 4, 1).rotateY(Math.PI / 4 + f.h).translate(P.x, y0 + 3.45, P.z), gold], [new THREE.ConeGeometry(0.12, 0.5, 6).translate(P.x, y0 + 4.35, P.z), navy]]), paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, side: THREE.DoubleSide })));
    roof.castShadow = roof.receiveShadow = true;
    this.scene.add(roof);
    this.materials.push(roof.material);
    for (let side = 0; side < 4; side++) for (let k = 0; k < 15; k++) {
      const u = -3 + 0.2 + k * 0.4, [s, t] = [[u, -3.05], [3.05, u], [-u, 3.05], [-3.05, -u]][side];
      const p = f.pt(s, t);
      parts.push([new THREE.CircleGeometry(0.17, 3).rotateZ(-Math.PI / 2).rotateY(f.h + Math.PI - (side * Math.PI) / 2).translate(p.x, y0 + 2.62, p.z), k % 2 ? '#fbf7ee' : navy]);
    }
    const lp = new THREE.Vector3(P.x, y0 + 2.55, P.z);
    this.lamps.push(lp);
    parts.push([new THREE.CylinderGeometry(0.012, 0.012, 0.6, 4).translate(lp.x, lp.y + 0.3, lp.z), '#2a2d33']);
    addEmitter({ x: lp.x, y: lp.y - 0.1, z: lp.z, color: '#ffd59a', power: 1.3, range: 9, floor: y0, pool: 3.6, halo: 1, rank: 1.6 });
    const b = { id: 'pk', label: 'POKER', f, y0, Game: Poker, fov: 54, x: 14, d: 1, canopy: roof, eave: y0 + 2.7, mid: P };
    b.fit = [...Array(16).keys()].map((k) => this.at(b, Math.sin(k * Math.PI / 8) * 1.15, Math.cos(k * Math.PI / 8) * 1.15, 0.8));
    b.seats = [...Array(6).keys()].map((k) => {
      const a = Math.PI + 0.75 + (k * (Math.PI * 2 - 1.5)) / 5;
      const st = f.pt(Math.sin(a) * 1.85, Math.cos(a) * 1.85);
      parts.push([new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12).translate(st.x, y0 + 0.47, st.z), '#c8102e'], [new THREE.CylinderGeometry(0.035, 0.05, 0.47, 6).translate(st.x, y0 + 0.235, st.z), '#2a2d33']);
      return { a };
    });
    b.places = b.seats.map(({ a }) => this.stool(f, y0, a, 1.85, 0.5));
    const dp = f.pt(0, -1.7);
    b.npc = this.cast.add({ name: 'Lena · poker dealer', x: dp.x, z: dp.z, heading: f.h, look: castLook(5, '#1f1f24', '#1d2024'), lines: ['Texas Hold\'em, blinds a quarter and fifty cents.', 'Sit down, buy in, and I will deal you in next hand.', 'No phones at the table. Okay, phones at the table.'] });
    return b;
  }

  /** Liar's dice: a round table under a cantilever beach umbrella (its mast off to the side, so the table's centre stays clear), six stools, a cup and five dice at each place. */
  liarsTable() {
    const P = this.f.pt(20.5, 1), f = frame([P.x, P.z], FEST.heading), parts = this.parts;
    const y0 = Math.max(...[[-1.2, -1.2], [1.2, 1.2], [-1.2, 1.2], [1.2, -1.2], [0, 0]].map(([s, t]) => f.pt(s, t).y));
    const wood = '#8a6a48', dark = '#4a3424';
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.07, 28).translate(P.x, y0 + 0.765, P.z), lit(paintMaterial(new THREE.MeshStandardMaterial({ color: '#2a4a3a', roughness: 0.9 })), 0.3, 0.7));
    top.castShadow = top.receiveShadow = true;
    this.scene.add(top);
    this.materials.push(top.material);
    parts.push([new THREE.TorusGeometry(1.17, 0.06, 6, 28).rotateX(Math.PI / 2).translate(P.x, y0 + 0.79, P.z), wood]);
    parts.push([new THREE.CylinderGeometry(0.14, 0.3, 0.76, 10).translate(P.x, y0 + 0.36, P.z), dark]);
    solid(f, 0, 0, 2.3, 2.3, y0 - 0.3, y0 + 0.8);
    const mast = f.pt(0, -2.5);
    parts.push([post(mast.x, mast.y - 0.2, y0 + 3.05, mast.z, 0.05), '#e9e4d8']);
    solid(f, 0, -2.5, 0.12, 0.12, mast.y - 0.2, y0 + 3.05, POST);
    parts.push([block(f, 0, -1.25, 0.06, 0.06, 2.5, y0 + 2.98), '#e9e4d8']);
    for (let k = 0; k < 8; k++) parts.push([new THREE.ConeGeometry(2.2, 0.55, 8, 1, true, (k * Math.PI) / 4, Math.PI / 4).translate(P.x, y0 + 2.85, P.z), k % 2 ? '#fbf7ee' : '#2e7d4f']);
    const lp = f.pt(0, -0.9);
    lp.y = y0 + 2.6;
    this.lamps.push(lp);
    parts.push([new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4).translate(lp.x, lp.y + 0.15, lp.z), '#2a2d33']);
    addEmitter({ x: lp.x, y: lp.y - 0.1, z: lp.z, color: '#ffd59a', power: 1.1, range: 8, floor: y0, pool: 3, halo: 0.9, rank: 1.6 });
    const b = { id: 'ld', label: "LIAR'S DICE", f, y0, Game: Liars, fov: 54, x: 20.5, d: 1 };
    b.fit = [...Array(16).keys()].map((k) => this.at(b, Math.sin(k * Math.PI / 8) * 1.05, Math.cos(k * Math.PI / 8) * 1.05, 0.8));
    b.seats = [...Array(6).keys()].map((k) => {
      const a = (k * Math.PI) / 3 + Math.PI / 6;
      const st = f.pt(Math.sin(a) * 1.75, Math.cos(a) * 1.75);
      parts.push([new THREE.CylinderGeometry(0.2, 0.18, 0.08, 12).translate(st.x, y0 + 0.47, st.z), wood], [new THREE.CylinderGeometry(0.05, 0.07, 0.47, 6).translate(st.x, y0 + 0.235, st.z), dark]);
      return { a };
    });
    b.places = b.seats.map(({ a }) => this.stool(f, y0, a, 1.75, 0.51));
    const hp = f.pt(-2.6, 0.6);
    b.npc = this.cast.add({ name: "Kai · liar's dice", x: hp.x, z: hp.z, heading: f.h + Math.PI / 2, look: castLook(33, '#2e7d4f', '#26304a'), lines: ['Five dice each, ones are wild.', 'Everyone lies. The trick is when.', 'Last one with dice takes the pot.'] });
    return b;
  }

  dressing() {
    const { f, parts } = this;
    const top = (x, d) => f.pt(x, d).y + 4.2;
    const rows = [-5.9, 7.2];
    for (const d of rows) for (const x of POLES) {
      const p = f.pt(x, d);
      parts.push([post(p.x, p.y - 0.2, p.y + 4.3, p.z, 0.06), '#3a3f47']);
      solid(f, x, d, 0.16, 0.16, p.y - 0.2, p.y + 4.3, POST);
    }
    const strands = [];
    for (let i = 0; i + 1 < POLES.length; i++) {
      for (const d of rows) strands.push([POLES[i], d, POLES[i + 1], d, 0.55]);
      strands.push([POLES[i], rows[0], POLES[i + 1], rows[1], 1.1], [POLES[i], rows[1], POLES[i + 1], rows[0], 1.1]);
    }
    const bulbs = [], wire = [];
    for (const [x0, d0, x1, d1, sag] of strands) {
      const len = Math.hypot(x1 - x0, d1 - d0), n = Math.round(len / 0.75), y0 = top(x0, d0), y1 = top(x1, d1);
      let prev = null;
      const run = [], floor = [];
      for (let k = 0; k <= n; k++) {
        const u = k / n, p = f.pt(x0 + (x1 - x0) * u, d0 + (d1 - d0) * u);
        floor.push(p.y);
        p.y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * sag;
        if (prev) wire.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        prev = p;
        run.push([p.x, p.y - 0.1, p.z]);
        if (k && k < n) bulbs.push(p.clone().setY(p.y - 0.08));
      }
      addRun(run, { color: '#ffd28a', power: 0.75, range: 10, floor: Math.min(...floor), pool: 2.8, rank: 0.9 }, 6);
    }
    bulbs.forEach((p, i) => addEmitter({ x: p.x, y: p.y, z: p.z, color: BULBS[i % BULBS.length], power: 0, halo: 0.45 }));
    bulbs.push(...this.lamps);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    this.scene.add(new THREE.LineSegments(lg, this.wireMat));
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.06, 6, 4), this.bulbMat, bulbs.length);
    const c = new THREE.Color(), m = new THREE.Matrix4();
    bulbs.forEach((p, i) => {
      this.bulbs.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z));
      this.bulbs.setColorAt(i, c.set(BULBS[i % BULBS.length]));
    });
    this.scene.add(this.bulbs);
    const arch = [-4.4, 5.6], x = -25.5, ay = Math.max(f.pt(x, arch[0]).y, f.pt(x, arch[1]).y);
    for (const d of arch) {
      const p = f.pt(x, d);
      parts.push([block(f, x, d, 0.22, ay + 4.6 - p.y + 0.2, 0.22, p.y - 0.2), '#002145']);
      solid(f, x, d, 0.24, 0.24, p.y - 0.2, ay + 4.6, POST);
    }
    parts.push([block(f, x, 0.6, 0.18, 0.18, 10.2, ay + 4.45), '#f2a900']);
    for (let k = 0; k < 24; k++) {
      const p = f.pt(x, -4.2 + k * 0.42);
      parts.push([new THREE.CircleGeometry(0.16, 3).rotateZ(-Math.PI / 2).rotateY(f.h + Math.PI / 2).translate(p.x, ay + 4.25, p.z), ['#c8102e', '#f2a900', '#0055b7', '#2e7d4f'][k % 4]]);
    }
    for (const flip of [0, Math.PI]) {
      const s = this.sign(8.8, 1.3, [['WRECK BEACH NIGHT MARKET & GAMES', 104], ['Blackjack · Roulette · Chuck-a-luck · Big Six · Hold\'em · Liar\'s dice · Races', 50, '#f2a900']], '#002145', '#fbf7ee', '#f2a900');
      const p = f.pt(x + (flip ? 0.05 : -0.05), 0.6);
      s.position.set(p.x, ay + 3.55, p.z);
      s.rotation.y = f.h - Math.PI / 2 + flip;
      s.castShadow = true;
      this.scene.add(s);
    }
  }

  crowd() {
    const { f, cast } = this;
    const at = (x, d, h, o) => { const p = f.pt(x, d); return cast.add({ x: p.x, z: p.z, heading: f.h + h, ...o }); };
    at(-21.5, -3, Math.PI / 2, { name: 'Grace', act: 'cheer', look: castLook(43, '#f2a900', '#1d2430'), lines: ['The wheel is so pretty under the lights.', 'Market nights down at Wreck are the best part of term.'] });
    at(8.5, 5.8, 2.31, { name: 'Priya', act: 'stand', look: castLook(47, '#e86a33', '#1d2430'), lines: ['Poker table fills up fast on market nights.', 'Lena deals a fast game.'] });
    this.walkers = [
      ['Theo', '#f1ece2', ['See how the bulbs line up from this end? I want that photo.', 'One more lap. Somebody blinked in the last shot.', 'Those little patches of light on the sand look like coins.']],
    ].map(([name, shirt, lines], k) => ({ n: at(0, 0, 0, { name, act: 'walk', speed: 1.2, look: castLook(50 + k, shirt, '#26304a'), lines }), u: k / 3 }));
    for (const [x, d, h, act, name, seed, top, bottom, lines] of BEACH) at(x, d, h, { name, act, seat: SAND_SEAT, look: beachLook(seed, top, bottom), lines });
  }

  /** Beach towels under the sunbathers: a lying body stretches back from its feet, a sitter's legs reach forward. */
  towels() {
    for (const [x, d, h, act, , , , , , towel] of BEACH) {
      const H = this.f.h + h, back = act === 'lie' ? -0.85 : 0.15, p = this.f.pt(x + Math.sin(h) * back, d + Math.cos(h) * back);
      this.parts.push([new THREE.BoxGeometry(0.9, 0.025, 1.9).rotateY(H).translate(p.x, p.y, p.z), towel]);
    }
  }

  walk(dt) {
    const pts = WALK, per = WALK.reduce((a, p, j) => a + Math.hypot(WALK[(j + 1) % 4][0] - p[0], WALK[(j + 1) % 4][1] - p[1]), 0);
    for (const w of this.walkers) {
      w.u = (w.u + (dt * 1.2) / per) % 1;
      let s = w.u * per, i = 0;
      const seg = (j) => Math.hypot(pts[(j + 1) % 4][0] - pts[j][0], pts[(j + 1) % 4][1] - pts[j][1]);
      while (s > seg(i)) s -= seg(i++);
      const a = pts[i], b = pts[(i + 1) % 4], k = s / seg(i);
      const p = this.f.pt(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k), q = this.f.pt(b[0], b[1]);
      this.cast.place(w.n, p.x, p.z, Math.atan2(q.x - p.x, q.z - p.z));
    }
  }

  dist(b) {
    const P = this.ctx.player.pos, o = b.f.o;
    return Math.hypot(P.x - o.x, P.z - o.z);
  }

  reach(b) {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming || Math.abs(P.pos.y - b.y0 - 1) > 2.2) return false;
    if (b.seats) return this.dist(b) < 3.4;
    const [s, t] = b.f.local(P.pos);
    return Math.abs(s) < 1.9 && t > 0.2 && t < 2.6;
  }

  get booth() {
    return this.booths.find((b) => this.reach(b)) || null;
  }

  /** Metres to the nearest booth. */
  get near() {
    return Math.min(...this.booths.map((b) => this.dist(b)));
  }

  get prompt() {
    if (this.active || this.near > 60) return '';
    const b = this.booth;
    if (b) return K.hint('interact') + ' ' + b.game.prompt;
    const n = this.cast.nearest;
    return n ? K.hint('interact') + ' Talk to ' + n.name : '';
  }

  get leaving() {
    return this.active ? { name: 'the table', go: this.leave, button: true } : null;
  }

  press() {
    if (this.active) {
      this.close();
      return true;
    }
    if (this.near > 60) return false;
    const b = this.booth;
    if (b) {
      this.open(b);
      return true;
    }
    const n = this.cast.nearest;
    if (!n) return false;
    this.cast.talk(n);
    return true;
  }

  open(b) {
    this.active = b;
    this.view.fov = b.fov;
    pushEsc(this.leave);
    this.seatAt.copy(this.ctx.player.pos);
    this.railH = 0;
    b.game.opened?.();
    this.cast.talk(b.npc);
    this.rail.show(b.game);
    if (b.id === 'ld') this.ctx.tips.show('liars', this.rail.el);
    unlockPointer();
  }

  close() {
    if (!this.active) return;
    this.ctx.tips.hide('liars');
    this.active = null;
    popEsc(this.leave);
    this.hover.visible = false;
    this.rail.hide();
    if (this.ctx.state() === 'play') this.ctx.lock?.();
  }

  get focus() {
    return this.view.k > 0 ? this.view : null;
  }

  /** At a table: its rail open, or holding a seat at a booth the player is still beside. Other players' avatars hide meanwhile. */
  get playing() {
    return !!this.active || this.booths.some((b) => b.game.seat >= 0 && this.dist(b) < 5);
  }

  /** A stool's place: sitting on it facing the table's centre, and the point behind it to stand up to. */
  stool(f, y0, a, r, top) {
    const st = f.pt(Math.sin(a) * r, Math.cos(a) * r), rise = f.pt(Math.sin(a) * (r + 0.65), Math.cos(a) * (r + 0.65));
    return { x: st.x, z: st.z, h: Math.atan2(f.o.x - st.x, f.o.z - st.z), y: y0 + top, ground: y0, rise: { x: rise.x, z: rise.z }, stool: true };
  }

  /** While the rail is open, puts the player at the place of the seat the server gave them (a stool, or a spot at the counter), so every client sees each player at their own seat; stands them up when the rail closes or the seat goes. */
  perch() {
    const seats = this.ctx.seats, b = this.active, i = b?.game.seat ?? -1, place = i >= 0 ? b.places?.[i] : null, key = place ? b.id + ':' + i : '';
    if (seats?.seat?.table && seats.seat.table !== key) seats.stand();
    if (key === this.perched) return;
    this.perched = key;
    if (!place) return;
    const P = this.ctx.player;
    if (place.stool) seats?.sit({ ...place, table: key });
    else {
      P.pos.set(place.x, place.ground, place.z);
      P.vel.set(0, 0, 0);
      P.heading = place.h;
    }
    this.seatAt.copy(P.pos);
  }

  frameTable(b) {
    const g = b.game, v = this.view;
    if (g.focus) {
      const p = g.focus(this.ctx.player.pos);
      v.eye.copy(p.eye);
      v.at.copy(p.at);
    } else {
      const { at, eye } = g.cam;
      v.at.copy(this.at(b, ...at));
      v.eye.copy(this.at(b, ...eye));
    }
    const cam = this.ctx.camera, rail = this.rail.el.offsetHeight;
    if (!cam || !b.fit) return;
    this.railH = Math.max(this.railH, rail ? rail + 24 : 0);
    const fwd = this.fwd.subVectors(v.at, v.eye).normalize(), right = this.right.crossVectors(fwd, this.up).normalize(), up = this.camUp.crossVectors(right, fwd);
    const ty = Math.tan(THREE.MathUtils.degToRad(v.fov) / 2), tx = (ty * innerWidth) / innerHeight, lo = -1 + (2 * this.railH) / innerHeight, hi = 0.86, side = 0.94;
    const pts = b.fit.map((p) => { const d = this.tmp.subVectors(p, v.eye); return [d.dot(right), d.dot(up), d.dot(fwd)]; });
    const shift = (back) => {
      let xl = -Infinity, xh = Infinity, yl = -Infinity, yh = Infinity;
      for (const [x, y, z] of pts) {
        const d = z + back;
        if (d < 0.1) return null;
        xl = Math.max(xl, x - side * tx * d);
        xh = Math.min(xh, x + side * tx * d);
        yl = Math.max(yl, y - hi * ty * d);
        yh = Math.min(yh, y - lo * ty * d);
      }
      return xl <= xh && yl <= yh ? [(xl + xh) / 2, (yl + yh) / 2] : null;
    };
    let a = 0, z = 12, fit = shift(0);
    if (!fit) {
      if (!shift(z)) return;
      for (let k = 0; k < 24; k++) {
        const m = (a + z) / 2;
        if (shift(m)) z = m;
        else a = m;
      }
      fit = shift(z);
      a = z;
    }
    this.tmp.copy(right).multiplyScalar(fit[0]).addScaledVector(up, fit[1]);
    v.at.add(this.tmp);
    v.eye.add(this.tmp).addScaledVector(fwd, -a);
  }

  onFelt(e) {
    return !!this.active?.game.pads && !document.pointerLockElement && this.ctx.state() === 'play' && !e.target?.closest?.('#table-rail, button, .ui-card, #phone, .t-stick, .t-pad, .t-top');
  }

  pick(e) {
    const cam = this.ctx.camera, g = this.active?.game;
    if (!cam || !g?.pads) return null;
    this.ray.setFromCamera({ x: (e.clientX / innerWidth) * 2 - 1, y: -(e.clientY / innerHeight) * 2 + 1 }, cam);
    const hit = this.ray.intersectObjects(g.pads, false)[0];
    const r = hit?.uv && g.pick(hit.uv.x, hit.uv.y);
    return r ? { ...r, pad: hit.object } : null;
  }

  render() {
    if (!this.active) return;
    this.dirty = false;
    this.rail.render();
  }

  refresh(game) {
    if (this.active?.game === game) this.dirty = true;
  }

  say(n, text, ms) {
    if (n) this.cast.say(n, text, ms);
  }

  tone(...a) {
    this.ctx.clubSound?.tone(...a);
  }

  noise(...a) {
    this.ctx.clubSound?.noise(...a);
  }

  hud() {
    return '';
  }

  update(dt) {
    this.time += dt;
    for (const b of this.booths) b.game.tick(dt);
    const near = this.near < 140, play = this.ctx.state() === 'play', P = this.ctx.player.pos;
    if (this.active && (!near || !play || Math.hypot(P.x - this.seatAt.x, P.z - this.seatAt.z) > WANDER || this.dist(this.active) > (this.active.seats ? 5 : 4.5))) this.close();
    this.perch();
    const v = this.view;
    if (this.active) this.frameTable(this.active);
    v.k = Math.max(0, Math.min(1, v.k + (this.active ? dt : -dt) / FOCUS_TIME));
    const eye = this.ctx.camera?.position;
    for (const b of this.booths) if (b.canopy) b.canopy.material.colorWrite = b.canopy.material.depthWrite = !(v.k > 0 && eye && eye.y > b.eave && Math.hypot(eye.x - b.mid.x, eye.z - b.mid.z) < 4.6);
    this.props.visible = !!this.active || Math.hypot(P.x - this.f.o.x, P.z - this.f.o.z) < DETAIL_R;
    if (near) {
      this.walk(dt);
      const h = hourNow(this.ctx), night = h >= sunsetHour() - 0.5 || h < 3;
      this.bulbMat.color.set(night ? '#ffffff' : '#9a8f78');
      this.lit = Math.max(0, Math.min(1, (this.lit || 0) + (night ? dt : -dt) / 4));
      glow(this.lit);
    }
    this.cast.update(dt, near);
    this.cast.hud(near && play);
    if (!this.active) return;
    if (this.dirty) this.render();
    this.active.game.live?.(this.rail.body);
    this.rail.tick();
  }
}
