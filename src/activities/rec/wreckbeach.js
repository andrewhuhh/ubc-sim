import * as THREE from 'three';
import { paintMaterial, readable } from '../../render/paint.js';
import { addEmitter } from '../../render/emitters.js';
import { TRAIL6 as T } from './recdata.js';
import { colliders } from '../../world/colliders.js';
import { merge, post, beam, frame, signTexture, canvasTex, ground, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { mapIcon } from '../../ui/maptiles.js';
import { POST } from '../../world/colliders.js';
import { earn } from '../../economy/wallet.js';
import { Crew, hourNow, sunsetHour, fmtClock } from '../kit/venuekit.js';
import { bindings as K } from '../../core/bindings.js';
import { clockLabel } from '../../core/gametime.js';

const START_R = 3.5, OFF_TRAIL = 7, WARM_R = 5, BONUS = 3, BONUS_MS = 120000, EMBERS = 28;
// Beach life: towels and umbrellas [x, z, yaw°, colours], and the volleyball court (centre, net yaw°).
const TOWELS = [[-1290, -46, 20, ['#e8573c', '#f4efe2']], [-1287.5, -42, 35, ['#2f7fb6', '#f2d24a']], [-1293, -23, -10, ['#7a4fa0', '#f4efe2']], [-1296, -27, 5, ['#2fa38a', '#f7b733']], [-1284, -33, 60, ['#d9435e', '#f4efe2']]];
const UMBRELLAS = [[-1289.5, -43.5, ['#e8573c', '#f4efe2']], [-1294.5, -25, ['#2f7fb6', '#f4efe2']]];
const COURT = [-1270, -250, 0];

const glowTexture = () => canvasTex(64, 64, (g, w, h) => {
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, 'rgba(255, 200, 120, 1)');
  r.addColorStop(0.35, 'rgba(255, 130, 40, 0.45)');
  r.addColorStop(1, 'rgba(255, 90, 20, 0)');
  g.fillStyle = r;
  g.fillRect(0, 0, w, h);
});

export class WreckBeach {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.loaned = false;
    this.best = loadBest('ubcsim.trail6', (v) => { this.best = v; });
    this.best.times ??= [];
    this.run = null;
    this.warmAt = -Infinity;
    this.time = 0;
    this.pts = T.path.map(([x, z]) => new THREE.Vector3(x, ground(x, z), z));
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].z - this.pts[i - 1].z));
    this.total = this.cum[this.cum.length - 1];
    this.rise = this.pts[this.pts.length - 1].y - this.pts[0].y;
    this.mid = new THREE.Vector3().lerpVectors(this.pts[0], this.pts[this.pts.length - 1], 0.5);
    this.fire = new THREE.Vector3(T.fire[0], ground(T.fire[0], T.fire[1]), T.fire[1]);
    this.light = addEmitter({ x: this.fire.x, y: this.fire.y + 0.9, z: this.fire.z, color: '#ff9a4a', power: 1.6, range: 11, flicker: 1, rank: 2 });
    this.propMat = paintMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
    this.flameMat = new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    this.glowMat = new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const sign = (lines) => readable(paintMaterial(new THREE.MeshStandardMaterial({ map: signTexture('#4a3a2a', '#f3ead8', '#c9a36b', lines), roughness: 0.85 })));
    this.bottomMat = sign([['TRAIL 6', 34], ['Wreck Beach', 24, '#ffd9a0'], [T.steps + ' steps up', 20], [K.text('interact') + ' to start the climb', 18, '#c9d3df']]);
    this.topMat = sign([['TRAIL 6', 34], ['to Wreck Beach', 24, '#ffd9a0'], ['SW Marine Drive', 20], ['Steep stairs', 18, '#c9d3df']]);
    this.discMat = paintMaterial(new THREE.MeshStandardMaterial({ color: '#f05a3a', roughness: 0.5 }));
    for (const m of [this.propMat, this.flameMat, this.bottomMat, this.topMat, this.discMat]) m.userData.plain = true;
    this.materials = [this.propMat, this.flameMat, this.glowMat, this.bottomMat, this.topMat, this.discMat];
    this.build();
    this.crew = new Crew(ctx, this.people());
    this.materials.push(...this.crew.materials);
  }

  build() {
    const { scene } = this.ctx;
    const parts = [];
    const drift = '#9c8a74', drift2 = '#b3a28a', stone = '#6f6a62', char = '#2a221c', wood = '#6b4b2e';
    const f = frame(T.fire, 20);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, p = f.pt(Math.cos(a) * 0.85, Math.sin(a) * 0.85);
      parts.push([new THREE.DodecahedronGeometry(0.17, 0).translate(p.x, p.y + 0.06, p.z), stone]);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4, p = f.pt(Math.cos(a) * 0.25, Math.sin(a) * 0.25);
      parts.push([new THREE.CylinderGeometry(0.06, 0.07, 0.9, 5).rotateZ(1.1).rotateY(a).translate(p.x, p.y + 0.22, p.z), char]);
    }
    this.logs = [[0, 3.1, 0], [-2.9, 0.4, 1.35], [2.8, -0.9, 1.9], [0.4, -3, 0.15]];
    this.logs.forEach(([x, d, yaw], i) => {
      const p = f.pt(x, d), len = 2.6;
      parts.push([new THREE.CylinderGeometry(0.24, 0.28, len, 8).rotateZ(Math.PI / 2).rotateY(f.h + yaw).translate(p.x, p.y + 0.2, p.z), yaw > 1 ? drift2 : drift]);
      const c = Math.cos(f.h + yaw), s = -Math.sin(f.h + yaw);
      const shape = colliders.obb(p.x, p.z, c, s, len / 2, 0.26, p.y - 0.2, p.y + 0.44);
      if (i < 2) return;
      const side = -s * (this.fire.x - p.x) + c * (this.fire.z - p.z) > 0 ? 1 : -1;
      shape.d = { seat: { x: p.x, z: p.z, ux: c, uz: s, half: 0.9, h: Math.atan2(-s * side, c * side), y: p.y + 0.46, ground: p.y } };
    });
    this.beachLife(parts);
    this.stairs(parts);
    const signAt = (a, b, mat, side) => {
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), nx = -dz / l * side, nz = dx / l * side;
      const x = a.x + nx * 2.4, z = a.z + nz * 2.4, y = ground(x, z);
      for (const s of [-0.6, 0.6]) parts.push([post(x + (dx / l) * s, y, y + 1.7, z + (dz / l) * s, 0.05), wood]);
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 0.06), mat);
      m.position.set(x, y + 1.85, z);
      m.rotation.y = Math.atan2(dx, dz) + Math.PI / 2 * side;
      m.castShadow = true;
      scene.add(m);
    };
    const n = this.pts.length;
    signAt(this.pts[0], this.pts[1], this.bottomMat, 1);
    signAt(this.pts[n - 1], this.pts[n - 2], this.topMat, -1);
    const start = this.pts[0];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, x = start.x + Math.cos(a) * START_R, z = start.z + Math.sin(a) * START_R;
      parts.push([new THREE.CylinderGeometry(0.09, 0.11, 0.1, 6).translate(x, ground(x, z) + 0.05, z), '#e8e2d2']);
    }
    this.mesh = new THREE.Mesh(merge(parts), this.propMat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    scene.add(this.mesh);
    this.flames = [0, 1, 2].map((i) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.32 - i * 0.07, 1.1 - i * 0.2, 7, 1, true), this.flameMat);
      m.position.set(this.fire.x + (i - 1) * 0.12, this.fire.y + 0.5, this.fire.z + (i === 1 ? 0.1 : -0.05));
      scene.add(m);
      return m;
    });
    this.glow = new THREE.Sprite(this.glowMat);
    this.glow.position.set(this.fire.x, this.fire.y + 0.7, this.fire.z);
    this.glow.scale.setScalar(3.2);
    scene.add(this.glow);
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.glowMat.map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.pool.position.set(this.fire.x, this.fire.y + 0.03, this.fire.z);
    scene.add(this.pool);
    this.embers = new Float32Array(EMBERS * 4).map(() => Math.random());
    const emberGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(EMBERS * 3), 3));
    this.sparks = new THREE.Points(emberGeo, new THREE.PointsMaterial({ color: '#ffb347', size: 0.06, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.sparks.frustumCulled = false;
    scene.add(this.sparks);
    this.materials.push(this.pool.material, this.sparks.material);
    this.disc = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.025, 12), this.discMat);
    scene.add(this.disc);
    mapIcon(this.ctx.mapTiles, start.x, start.z, (g, x, y) => {
      g.strokeStyle = '#8a5a2a';
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x - 5, y + 4); g.lineTo(x - 5, y + 1); g.lineTo(x - 1, y + 1); g.lineTo(x - 1, y - 2); g.lineTo(x + 3, y - 2); g.lineTo(x + 3, y - 5); g.lineTo(x + 6, y - 5);
      g.stroke();
    });
  }

  beachLife(parts) {
    const stand = (x, z) => new THREE.Vector3(x, ground(x, z), z);
    for (const [x, z, deg, [a, b]] of TOWELS) {
      const y = ground(x, z) - 0.1, yaw = deg * Math.PI / 180;
      for (let i = 0; i < 5; i++) parts.push([new THREE.BoxGeometry(0.9, 0.02, 0.36).translate(0, 0, (i - 2) * 0.36).rotateY(yaw).translate(x, y + 0.01, z), i % 2 ? b : a]);
    }
    for (const [x, z, [a, b]] of UMBRELLAS) {
      const y = ground(x, z) - 0.1;
      parts.push([post(x, y - 0.3, y + 2.2, z, 0.025), '#e6e1d6']);
      for (let i = 0; i < 8; i++) parts.push([new THREE.ConeGeometry(1.15, 0.45, 2, 1, false, (i / 8) * Math.PI * 2, Math.PI / 4).translate(x, y + 2.25, z), i % 2 ? b : a]);
      colliders.cyl(x, z, 0.08, y - 0.3, y + 2.2, POST);
    }
    const cooler = stand(-1291.5, -40.5);
    parts.push([new THREE.BoxGeometry(0.55, 0.36, 0.36).rotateY(0.4).translate(cooler.x, cooler.y + 0.08, cooler.z), '#2f7fb6']);
    parts.push([new THREE.BoxGeometry(0.58, 0.06, 0.39).rotateY(0.4).translate(cooler.x, cooler.y + 0.29, cooler.z), '#f4efe2']);
    const [cx, cz, deg] = COURT, h = deg * Math.PI / 180, ax = Math.cos(h), az = -Math.sin(h), half = 4.3;
    const ends = [-1, 1].map((k) => stand(cx + ax * half * k, cz + az * half * k));
    const y0 = Math.min(...ends.map((e) => e.y)) - 0.1;
    for (const e of ends) {
      parts.push([post(e.x, e.y - 0.4, y0 + 2.55, e.z, 0.05), '#d8d2c4']);
      colliders.cyl(e.x, e.z, 0.08, e.y - 0.4, y0 + 2.55, POST);
    }
    const at = (k, y) => new THREE.Vector3(cx + ax * half * k, y, cz + az * half * k);
    parts.push([beam(at(-1, y0 + 2.43), at(1, y0 + 2.43), 0.03, 0.07), '#f4efe2']);
    for (let i = 0; i < 4; i++) parts.push([beam(at(-1, y0 + 1.6 + i * 0.25), at(1, y0 + 1.6 + i * 0.25), 0.01, 0.01), '#2a2a2a']);
    for (let k = -0.95; k <= 0.95; k += 0.1) parts.push([beam(at(k, y0 + 1.58), at(k, y0 + 2.4), 0.01, 0.01), '#2a2a2a']);
    for (const s of [-1, 1]) for (const k of [-1, 1]) {
      const a = stand(cx + ax * 4 * k + az * 8 * s, cz + az * 4 * k - ax * 8 * s), b = stand(cx + ax * 4 * k, cz + az * 4 * k);
      parts.push([beam(a.setY(a.y - 0.1), b.setY(b.y - 0.1), 0.05, 0.015), '#3b7fc2']);
    }
    for (const s of [-1, 1]) {
      const a = stand(cx - ax * 4 + az * 8 * s, cz - az * 4 - ax * 8 * s), b = stand(cx + ax * 4 + az * 8 * s, cz + az * 4 - ax * 8 * s);
      parts.push([beam(a.setY(a.y - 0.1), b.setY(b.y - 0.1), 0.05, 0.015), '#3b7fc2']);
    }
    const ball = stand(cx + az * 3 + ax, cz - ax * 3 + az);
    parts.push([new THREE.IcosahedronGeometry(0.11, 1).translate(ball.x, ball.y + 0.0, ball.z), '#f2d24a']);
  }

  // Wooden treads and a handrail where Trail 6 climbs the cliff (visual: the path's own surface still carries the player).
  stairs(parts) {
    let last = -Infinity, k = 0;
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i], len = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      for (let t = 0; t < len; t += 0.3) {
        const x = a.x + (b.x - a.x) * t / len, z = a.z + (b.z - a.z) * t / len, y = ground(x, z);
        if (Math.abs(y - last) < 0.17) continue;
        last = y;
        parts.push([new THREE.BoxGeometry(1.5, 0.07, 0.32).rotateY(yaw).translate(x, y + 0.05, z), k++ % 2 ? '#7a5a3a' : '#6e5034']);
        if (k % 14 === 0) {
          const px = x + rx * 0.9, pz = z + rz * 0.9, py = ground(px, pz);
          parts.push([post(px, py - 0.2, py + 1.0, pz, 0.045), '#5c4430']);
          if (this.rail) parts.push([beam(this.rail, new THREE.Vector3(px, py + 0.95, pz), 0.05, 0.05), '#6b4b2e']);
          this.rail = new THREE.Vector3(px, py + 0.95, pz);
        }
      }
    }
  }

  people() {
    const f = frame(T.fire, 20), at = (x, d) => { const p = f.pt(x, d); return [p.x, p.z]; };
    const fire = [this.fire.x, this.fire.z], top = T.path[T.path.length - 1];
    return [
      { name: 'Sky', act: 'sit', lift: 0.3, at: at(0, 3.1), face: fire, lines: ['Golden hour hits different down here.', 'Sunset is around ' + this.sunsetText() + ' today. Grab a log.', 'Keep the fire small, below the tide line, and leave no trace.', 'This is Musqueam land. Treat it well.'] },
      { name: 'Marco', act: 'sit', lift: 0.3, at: at(-2.9, 0.4), face: fire, lines: ['Four hundred and seventy-three steps. I counted. Twice.', 'Going up is the real workout. Coming down is a victory lap.', 'Bring a headlamp if you stay past sunset. The stairs get dark fast.'] },
      { name: 'Tess', act: 'disc', at: [-1263, -195], face: [-1267, -178], lines: ['Heads up!', 'Tide is coming in. We are running out of beach.', 'Frisbee at Wreck is a contact sport with driftwood.'] },
      { name: 'Ollie', act: 'disc', at: [-1267, -178], face: [-1263, -195], lines: ['Nice throw!', 'My calves still hate me from Tuesday\'s climb.', 'Stay for the sunset. Trust me.'] },
      { name: 'Rae', act: 'stretch', at: [-1240.5, -185.5], face: [-1230, -194], lines: ['Racing the stairs? Pace yourself, the middle flights are brutal.', 'Locals do it in under thirty. Allegedly.', 'Step into the ring at the bottom post and press ' + K.text('interact') + '. I\'ll time you.'] },
      { name: 'Gus', act: 'kneel', at: [-1249, -197], face: [-1255, -205], lines: ['Pack it in, pack it out.', 'Found three bottle caps and a sandal. Classic.', 'The Wreck Beach Preservation Society does cleanups like this all the time.'] },
      { name: 'Ana', act: 'stand', at: [top[0] + 2.5, top[1] - 3], face: T.path[T.path.length - 3], lines: ['Welcome to the top! Legs okay?', 'The bus loop is back that way if you\'re done for the day.', 'Worth every step. Every single one.'] },
    ];
  }

  sunsetText() {
    return clockLabel(sunsetHour()).toLowerCase();
  }

  get sunset() {
    const h = hourNow(this.ctx), s = sunsetHour();
    return h >= s - 1.25 && h <= s + 0.75;
  }

  near(p, r) {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - p.x, P.z - p.z) < r && Math.abs(P.y - p.y) < 3;
  }

  project(p) {
    let best = Infinity, s = 0;
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
      const k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / l2, 0, 1);
      const d = Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k);
      if (d < best) { best = d; s = this.cum[i - 1] + Math.sqrt(l2) * k; }
    }
    return { s, d: best };
  }

  get competitive() {
    return !!this.run && this.run.phase !== 'done';
  }

  get free() {
    const P = this.ctx.player;
    return !P.riding && !P.driving && !P.swimming;
  }

  get prompt() {
    if (!this.free || this.dist > T.area) return '';
    const r = this.run;
    if (r && r.phase !== 'done') return r.phase === 'live' ? K.hint('interact') + ' Give up the climb' : '';
    if (this.near(this.pts[0], START_R)) return K.hint('interact') + ' Start the Trail 6 climb' + (this.best.times[0] ? ' · best ' + fmtClock(this.best.times[0].t) : '');
    if (this.near(this.fire, WARM_R)) return K.hint('interact') + ' Warm up by the bonfire';
    return this.crew.prompt;
  }

  get leaving() {
    const r = this.run;
    return r && r.phase !== 'done' ? { name: 'the climb', go: () => this.stop('Climb abandoned. The stairs win this round.') } : null;
  }

  press() {
    if (!this.prompt) return false;
    const r = this.run;
    if (r && r.phase === 'live') this.stop('Climb abandoned. The stairs win this round.');
    else if (this.near(this.pts[0], START_R)) this.start();
    else if (this.near(this.fire, WARM_R)) this.warm();
    else this.crew.talk();
    return true;
  }

  warm() {
    const { toast, clubSound } = this.ctx;
    clubSound.noise(0.5, 'bandpass', 900, 400, 0.08, 0.6);
    if (this.sunset) {
      this.warmAt = performance.now();
      toast('Sunset · climb within 2 min for −' + BONUS + ' s', 3000);
      this.crew.say(this.crew.npcs[0], 'Now that is a sunset.');
    } else {
      toast('Sunset bonus at ' + this.sunsetText(), 2400);
    }
  }

  start() {
    this.ui.hideCard();
    this.run = { phase: 'count', t: 0, s: 0, top: 0, bonus: performance.now() - this.warmAt < BONUS_MS, last: 3 };
    this.ui.flash('3', 900);
    this.ctx.clubSound.beep(880, 0.15);
    this.crew.say(this.crew.npcs[4], 'On your marks...');
  }

  stop(text) {
    this.run = null;
    this.ctx.toast(text, 2400);
  }

  finish() {
    const r = this.run;
    const total = Math.max(0, r.t - (r.bonus ? BONUS : 0));
    earn(20, 'trail6');
    const prev = this.best.times[0]?.t;
    this.best.times = [...this.best.times, { t: total, sunset: r.bonus }].sort((a, b) => a.t - b.t).slice(0, 5);
    saveBest('ubcsim.trail6', this.best);
    const record = prev == null || total < prev;
    r.phase = 'done';
    r.done = this.time;
    r.total = total;
    this.ctx.sound.chime?.([660, 880, 1320]);
    this.crew.say(this.crew.npcs[6], record ? 'New personal best! Look at you!' : 'Made it! Catch your breath.');
    const board = [...T.locals.map(([name, t]) => ({ name, t })), ...this.best.times.map((x) => ({ name: 'You' + (x.sunset ? ' · sunset' : ''), t: x.t, you: x.t === total }))].sort((a, b) => a.t - b.t).slice(0, 7);
    const row = (k, v, on) => '<li class="ui-row' + (on ? ' on' : '') + '"><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Wreck Beach</span><b>Trail 6 climb</b></div>'
      + '<div class="cc-total"><b>' + fmtClock(total) + '</b><span>' + T.steps + ' steps · ' + Math.round(this.rise) + ' m up</span></div>'
      + '<ul class="ui-list">' + (r.bonus ? row('Sunset bonus', '−' + BONUS.toFixed(1) + ' s') : '') + board.map((b, i) => row((i + 1) + '. ' + b.name, fmtClock(b.t), b.you)).join('') + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev != null ? 'New best! Previous ' + fmtClock(prev) : 'First climb logged!') : 'Best ' + fmtClock(prev)) + '</div>'
      + '<div class="cc-foot">Head back down and press ' + K.hint('interact') + ' at the bottom post to go again</div>', 20000);
  }

  step(dt) {
    const r = this.run;
    if (!r || r.phase === 'done') return;
    const P = this.ctx.player.pos;
    if (r.phase === 'count') {
      r.t += dt;
      if (!this.near(this.pts[0], START_R + 1.5)) return this.stop('False start. Wait for the go in the ring.');
      const left = 3 - Math.floor(r.t);
      if (left !== r.last && left > 0) { r.last = left; this.ui.flash(String(left), 900); this.ctx.clubSound.beep(880, 0.15); }
      if (r.t >= 3) {
        Object.assign(r, { phase: 'live', t: 0 });
        this.ui.flash('Go!', 700);
        this.ctx.clubSound.beep(1760, 0.3);
      }
      return;
    }
    r.t += dt;
    if (!this.free) return this.stop('Run voided. Trail 6 is legs only.');
    const { s, d } = this.project(P);
    if (d > OFF_TRAIL) return this.stop('Run voided. Stay on the stairs.');
    r.s = s;
    r.top = Math.max(r.top, s);
    if (s >= this.total - 2.5) this.finish();
    else if (r.t > 600) this.stop('Ten minutes? Take a breather and try again.');
  }

  hud() {
    const r = this.run;
    if (!r || (r.phase === 'done' && this.time - r.done > 8)) return '';
    const frac = r.phase === 'done' ? 1 : r.top / this.total;
    const step = Math.round(frac * T.steps);
    const best = this.best.times[0]?.t;
    return '<div class="ch-head"><span>Trail 6 climb' + (r.bonus ? ' · sunset' : '') + '</span><b class="ch-time">' + fmtClock(r.phase === 'done' ? r.total : r.phase === 'live' ? r.t : 0) + '</b></div>'
      + '<div class="ch-sub">' + (r.phase === 'count' ? 'Get ready…' : 'Step ' + step + ' of ' + T.steps + ' · ' + Math.round(frac * this.rise) + ' m up') + '</div>'
      + '<div class="ui-meter"><i style="width:' + Math.round(frac * 100) + '%"></i></div>'
      + '<div class="ch-stats"><span>Best <b>' + (best != null ? fmtClock(best) : '—') + '</b></span><span>' + (r.phase === 'live' ? 'Stay on the stairs' : r.phase === 'done' ? 'Top of Trail 6' : 'Ready') + '</span></div>';
  }

  animate(dt) {
    const h = hourNow(this.ctx), s = sunsetHour();
    const dark = clamp((h - (s - 1.5)) / 1.5, 0, 1) * (h > 7 ? 1 : 0) + (h < 6.5 ? 1 : 0);
    const night = clamp(dark, 0, 1), k = night > 0.02 ? 0.55 + 0.45 * night : 0.28;
    this.flames.forEach((m, i) => {
      const w = 1 + 0.18 * Math.sin(this.time * (9 + i * 3.1)) + 0.1 * Math.sin(this.time * 23 + i);
      m.scale.set(w * k, (1.1 - 0.22 * Math.sin(this.time * (7 + i * 2.3))) * k, w * k);
      m.rotation.y = this.time * (0.6 + i * 0.4);
    });
    this.flameMat.color.setHSL(0.07 + 0.02 * Math.sin(this.time * 5), 1, 0.55);
    const flick = 0.85 + 0.1 * Math.sin(this.time * 11) + 0.05 * Math.sin(this.time * 27.3);
    this.glow.material.opacity = (0.08 + 0.8 * night) * flick;
    this.pool.material.opacity = 0.55 * night * flick;
    this.pool.visible = night > 0.02;
    this.sparks.visible = night > 0.1;
    if (this.sparks.visible) {
      const pos = this.sparks.geometry.attributes.position, e = this.embers;
      for (let i = 0; i < EMBERS; i++) {
        e[i * 4] = (e[i * 4] + dt * (0.25 + 0.3 * e[i * 4 + 1])) % 1;
        const t = e[i * 4], a = e[i * 4 + 2] * 6.28 + this.time * (0.5 + e[i * 4 + 3]), r = 0.15 + t * 0.5;
        pos.setXYZ(i, this.fire.x + Math.cos(a) * r, this.fire.y + 0.4 + t * 3.2, this.fire.z + Math.sin(a) * r);
      }
      pos.needsUpdate = true;
      this.sparks.material.opacity = 0.9 * night;
    }
    if (this.near(this.fire, 10) && Math.random() < dt * 3) this.ctx.clubSound.noise(0.05 + Math.random() * 0.08, 'highpass', 2500, 1800, 0.03, 0.7, 0, this.fire);
    const [tess, ollie] = [this.crew.npcs[2], this.crew.npcs[3]];
    const cyc = (this.time % 4.8) / 2.4, fwd = cyc < 1, k2 = fwd ? cyc : cyc - 1;
    const a = fwd ? tess : ollie, b = fwd ? ollie : tess;
    const e = k2 * k2 * (3 - 2 * k2);
    this.disc.position.set(a.x + (b.x - a.x) * e, a.y + 1.3 + Math.sin(k2 * Math.PI) * 1.4, a.z + (b.z - a.z) * e);
    this.disc.rotation.set(0.25, this.time * 14, 0);
    a.thr = k2 < 0.15 ? 2 * (1 - k2 / 0.15) : 0;
    b.thr = k2 > 0.8 ? (k2 - 0.8) * 5 : 0;
  }

  get dist() {
    const P = this.ctx.player.pos;
    return Math.hypot(P.x - this.mid.x, P.z - this.mid.z);
  }

  update(dt) {
    this.time += dt;
    this.step(dt);
    const on = this.dist < T.area;
    if (!on) {
      if (this.shown) { this.crew.hide(); this.shown = false; }
      return;
    }
    this.shown = true;
    this.animate(dt);
    this.crew.update(dt, this.ctx.camera, this.ctx.state() === 'play');
  }
}
