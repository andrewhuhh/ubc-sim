import { BLUECHIP as B } from './venuedata.js';
import { Site, Cast, box, cyl, propMaterial, signMaterial, keyChip, npcLook, pick, vancouverHour } from '../kit/socialkit.js';
import { isTyping, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { earn, money } from '../../economy/wallet.js';
import { bindings as K } from '../../core/bindings.js';

const FIRST = ['Maya', 'Ethan', 'Sofia', 'Liam', 'Noah', 'Chloe', 'Arjun', 'Hannah', 'Kai', 'Lucas', 'Isla', 'Grace', 'Diego', 'Ben', 'Amara', 'Nadia', 'Sam', 'Yuna', 'Ava', 'Theo', 'Hiro', 'Ruby', 'Minh', 'Omar', 'Wren'];
const THANKS = ['Thank you!', 'Perfect, thanks!', 'You\'re a lifesaver.', 'Smells amazing, thanks!', 'Exactly what I needed before my midterm.'];
const ANGRY = ['Never mind, I\'ll be late for class.', 'Forget it, the line\'s too long.', 'I\'ll just grab a Tim\'s.'];
const SLOT = 1.05;
const SPEED = 1.35;
const join = (list) => (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0]);
const article = (s) => (/^[aeiou]/i.test(s) ? 'an ' : 'a ');

export class BlueChip {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.site = new Site(ctx, (it) => it.spec?.title === B.nest, B.floor);
    this.best = loadBest('ubcsim.bluechip');
    this.shift = null;
    this.queue = [];
    this.spawnIn = 2;
    this.serial = 0;
    this.time = 0;
    this.propMat = propMaterial();
    this.signMat = signMaterial(512, 192, (g, w, h) => {
      g.fillStyle = '#0b3b78';
      g.fillRect(0, 0, w, h);
      g.textBaseline = 'middle';
      g.fillStyle = '#fbf7ee';
      g.font = '900 46px system-ui, sans-serif';
      g.fillText('Blue Chip', 22, 40);
      g.fillStyle = '#7fc3ff';
      g.font = '800 26px system-ui, sans-serif';
      g.fillText('COOKIES · COFFEE', 26, 84);
      g.font = '600 22px system-ui, sans-serif';
      B.menu.forEach((m, i) => {
        g.fillStyle = '#fbf7ee';
        g.fillText(m.name, 22 + (i % 2) * 250, 124 + Math.floor(i / 2) * 36);
        g.fillStyle = '#f2a900';
        g.fillText(money(m.price), 180 + (i % 2) * 250, 124 + Math.floor(i / 2) * 36);
      });
    });
    this.build();
    this.cast = new Cast(this.site, [
      { name: 'Jasmine', role: 'Blue Chip barista', s: 22.6, t: -21.7, yaw: Math.PI, seed: 3, look: npcLook(3, { shirt: '#0b3b78' }), barista: true, lines: ['Cookies come out of the oven warm all day. That smell is the job perk.', 'Lunch rush hits around noon. Keep your eyes on the ticket!', 'Blue Chip is AMS-run, so the money goes back to students.', 'Number keys hand over each item. Match the order exactly.'] },
      { name: 'Leila', role: 'Studying', s: 24.6, t: -14.3, yaw: Math.PI, seed: 41, lines: ['Best cookies on campus, no contest.', 'I have a CPSC 210 lab in twenty minutes...'] },
      { s: 24.6, t: -15.7, yaw: 0, seed: 42 },
    ]);
    this.materials = [this.propMat, this.signMat, ...this.cast.materials];
    addEventListener('keydown', (e) => this.key(e), true);
  }

  build() {
    const S = this.site, c = B.counter, mid = (c.s0 + c.s1) / 2, len = c.s1 - c.s0;
    const parts = [
      [box(len, 0.95, 0.8, mid, 0, c.t), '#0b3b78'],
      [box(len + 0.1, 0.07, 0.9, mid, 0.95, c.t), '#e8e2d6'],
      [box(len, 0.06, 0.05, mid, 0.55, c.t + 0.42), '#7fc3ff'],
      [box(len + 1, 0.9, 0.7, mid + 0.5, 0, -22.55), '#d9d2c3'],
      [box(len + 1.1, 0.05, 0.75, mid + 0.5, 0.9, -22.55), '#8a8f96'],
      [box(0.75, 0.5, 0.5, 22.6, 0.95, -22.6), '#b8bcc2'],
      [box(0.5, 0.1, 0.12, 22.6, 1.2, -22.3), '#3b3f46'],
      [box(0.22, 0.45, 0.22, 21.7, 0.95, -22.6), '#2a2e34'],
      [box(0.9, 0.7, 0.6, 14.2, 0.95, -22.6), '#3b3f46'],
      [box(0.7, 0.4, 0.02, 14.2, 1.1, -22.29), '#ffb347'],
      [box(0.34, 0.22, 0.3, B.stand[0], 1.02, c.t), '#2a2e34'],
      [box(0.3, 0.16, 0.02, B.stand[0], 1.12, c.t + 0.08), '#7fc3ff'],
      [box(5.5, 0.01, 1.6, mid, 0.005, -19.2), '#7a2b33'],
      [box(3.4, 0.02, 0.08, B.stand[0], 0.005, -11.2), '#f2a900'],
    ];
    for (let i = 0; i < 4; i++) {
      const m = B.menu[i], s = 13.2 + i * 1.25;
      parts.push([box(1, 0.04, 0.55, s, 1.02, c.t), '#f3ede2']);
      for (let k = 0; k < (i < 2 ? 6 : 0); k++) parts.push([cyl(0.075, 0.075, 0.025, s - 0.32 + (k % 3) * 0.32, 1.06 + Math.floor(k / 3) * 0.025, c.t - 0.12 + Math.floor(k / 3) * 0.24, 8), m.color]);
      if (i >= 2) for (let k = 0; k < 4; k++) parts.push([cyl(0.045, 0.04, 0.12, s - 0.3 + k * 0.2, 1.06, c.t, 7), k % 2 ? '#fbf7ee' : '#0b3b78']);
    }
    for (let k = 0; k < 6; k++) parts.push([cyl(0.045, 0.04, 0.12, 19.6 + (k % 3) * 0.12, 0.95 + Math.floor(k / 3) * 0.12, -22.7, 7), '#fbf7ee']);
    for (const [s, t] of [[24.6, -15], [24.6, -11.5]]) parts.push([cyl(0.05, 0.08, 1.02, s, 0, t, 7), '#3b3f46'], [cyl(0.42, 0.42, 0.04, s, 1.02, t, 12), '#d9d2c3']);
    S.mesh(parts, this.propMat);
    const sign = S.sign(3.2, 1.2, this.signMat);
    sign.position.set(18.5, 2.35, -22.88);
    S.solid(mid, c.t, len, 0.8, 1.05);
    S.solid(mid + 0.5, -22.55, len + 1, 0.7, 1.4);
    S.solid(24.6, -15, 0.8, 0.8, 1.05);
    S.solid(24.6, -11.5, 0.8, 0.8, 1.05);
  }

  get rush() {
    const h = this.ctx.hour?.() ?? vancouverHour();
    return h >= B.lunch[0] && h < B.lunch[1];
  }

  get onStand() {
    if (!this.site.here) return false;
    const [s, t] = this.site.local(this.ctx.player.pos);
    return Math.hypot(s - B.stand[0], t - B.stand[1]) < 1.3;
  }

  get loaned() {
    return !!this.shift;
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming) return '';
    if (this.shift) return K.hint('interact') + ' Hang up the apron';
    if (this.onStand) return K.hint('interact') + ' Work a counter shift' + (this.rush ? ' · lunch rush!' : '') + (this.best.tips ? ' · best ' + money(this.best.tips) : '');
    const c = this.cast.nearest();
    return c ? K.hint('interact') + ' Chat with ' + c.name : '';
  }

  press() {
    if (!this.prompt) return false;
    if (this.shift) this.finish();
    else if (this.onStand) this.start();
    else this.cast.chat(this.cast.nearest());
    return true;
  }

  start() {
    const rush = this.rush;
    this.shift = { left: B.shift, rush, tips: 0, pay: 0, served: 0, lost: 0, wrong: 0, streak: 0, tray: [] };
    this.spawnIn = 0.6;
    this.ctx.player.heading = this.site.heading(0, 1);
    if (this.ctx.cam) this.ctx.cam.yaw = this.ctx.player.heading + Math.PI;
    this.ui.hideCard();
    this.cast.speak(this.cast.people[0], rush ? 'Lunch rush! Here they come!' : 'Apron on? Let\'s go!', 2500);
    this.ctx.toast('Serve the customer at the counter: ' + B.menu.map((m, i) => K.text('weapon' + (i + 1)) + ' ' + m.short).join(', ') + '. Faster service, bigger tips.', 5200);
  }

  finish(text) {
    const sh = this.shift;
    if (!sh) return;
    this.shift = null;
    const total = sh.tips + sh.pay;
    if (total > 0) earn(total / 100, 'bluechip');
    const prev = this.best.tips || 0, record = sh.tips > prev;
    if (record) {
      this.best = { tips: sh.tips, served: sh.served };
      saveBest('ubcsim.bluechip', this.best);
    }
    const row = (k, v) => '<li><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Shift</span><b>' + B.name + (sh.rush ? ' · lunch rush' : '') + '</b></div>'
      + '<div class="cc-total"><b>' + money(sh.tips) + '</b><span>in tips · ' + sh.served + ' served</span></div>'
      + '<ul class="ui-list">' + row('Wages', money(sh.pay)) + row('Walked out', sh.lost) + row('Wrong items', sh.wrong) + row('Paid to your meal plan', money(total)) + '</ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'Best tips yet! Previous ' + money(prev) : 'First shift done!') : 'Best tips ' + money(prev)) + '</div>'
      + '<div class="cc-foot">Spend it at the UBC Bookstore · ' + K.hint('interact') + ' behind the till for another shift</div>', 16000);
    if (text) this.ctx.toast(text, 2400);
    this.ctx.sound?.chime?.([659, 784, 988]);
    this.ctx.net?.send('clubscore', { c: 'bluechip', s: sh.tips });
  }

  key(e) {
    const sh = this.shift;
    if (!sh || isTyping(e) || this.ctx.state() !== 'play') return;
    const i = B.menu.findIndex((_, k) => K.is(e, 'weapon' + (k + 1)));
    if (i < 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) this.serve(B.menu[i]);
  }

  serve(item) {
    const sh = this.shift, c = this.queue[0], at = this.site.pt(B.stand[0], B.counter.t, 1.4);
    if (!c || c.state !== 'order') {
      this.ui.popup(at, 'No one at the counter');
      return;
    }
    const need = c.order.filter((x) => x === item.id).length, have = sh.tray.filter((x) => x === item.id).length;
    if (have >= need) {
      sh.wrong++;
      sh.streak = 0;
      c.patience -= 2;
      this.ui.popup(at, 'Not ' + item.short + '!');
      this.ctx.clubSound?.tone('square', 220, 160, 0.18, 0.05);
      return;
    }
    sh.tray.push(item.id);
    this.ctx.clubSound?.tone('sine', 880 + sh.tray.length * 120, 880 + sh.tray.length * 120, 0.08, 0.05);
    if (sh.tray.length < c.order.length) return;
    const k = clamp(c.patience / c.max, 0, 1), price = c.order.reduce((s, id) => s + B.menu.find((m) => m.id === id).price, 0);
    const tip = Math.round((price * (0.05 + 0.2 * k) + Math.min(sh.streak, 5) * 10) * (sh.rush ? 1.5 : 1) / 5) * 5;
    sh.tips += tip;
    sh.pay += 50;
    sh.served++;
    sh.streak++;
    sh.tray = [];
    this.ui.popup(at, '+' + money(tip) + ' tip', k > 0.6);
    this.ctx.clubSound?.tone('triangle', 1320, 1760, 0.12, 0.05);
    this.leave(c, pick(THANKS));
  }

  spawn() {
    const id = this.serial++, n = 1 + (Math.random() < 0.55 ? 1 : 0) + (Math.random() < 0.2 ? 1 : 0);
    const order = Array.from({ length: n }, (_, i) => (i === 0 ? pick(B.menu) : pick(B.menu.slice(i === 1 ? 2 : 0))).id);
    const max = B.patience[this.shift?.rush ? 1 : 0] + n * 2;
    const c = this.cast.add({ s: B.door[0], t: B.door[1], seed: 100 + id, look: npcLook(500 + id * 13), name: pick(FIRST), state: 'walk', order, patience: max, max, path: [], phase: 0 });
    this.queue.push(c);
    this.slots();
  }

  slots() {
    this.queue.forEach((c, i) => {
      const t = -19.6 + i * SLOT;
      if (c.state === 'walk' || c.state === 'wait' || c.state === 'order') {
        if (Math.abs(c.t - t) > 0.05 || Math.abs(c.s - B.stand[0]) > 0.05) {
          c.path = [[B.stand[0], t]];
          if (c.state !== 'walk') c.state = 'walk';
        }
      }
    });
  }

  leave(c, text) {
    this.queue = this.queue.filter((x) => x !== c);
    c.state = 'leave';
    c.path = [[14, -18.4], [12, -14], B.exit];
    this.cast.speak(c, text, 2600);
    this.slots();
  }

  orderText(c) {
    const names = c.order.map((id) => B.menu.find((m) => m.id === id).short.toLowerCase());
    return 'Can I get ' + join(names.map((x) => article(x) + x)) + '?';
  }

  step(dt) {
    const sh = this.shift, rate = sh ? (sh.rush ? B.gap[1] : B.gap[0]) : 9;
    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.queue.length < (sh ? 7 : 3)) {
      this.spawn();
      this.spawnIn = rate * (0.7 + Math.random() * 0.6);
    }
    for (const c of [...this.cast.people]) {
      if (!c.path) continue;
      const tgt = c.path[0];
      if (tgt) {
        const ds = tgt[0] - c.s, dtt = tgt[1] - c.t, d = Math.hypot(ds, dtt), v = Math.min(d, SPEED * dt);
        c.s += (ds / (d || 1)) * v;
        c.t += (dtt / (d || 1)) * v;
        if (d > 0.02) c.yaw = Math.atan2(ds, dtt);
        c.phase += dt * 7;
        c.pose[0] = c.phase;
        c.pose[1] = 0.55;
        c.pose[2] = 0.45;
        if (d < 0.03) c.path.shift();
        continue;
      }
      c.pose[1] = 0;
      c.pose[2] = 0.1;
      if (c.state === 'leave') {
        this.cast.remove(c);
        continue;
      }
      c.yaw = Math.PI;
      const front = this.queue[0] === c;
      if (c.state === 'walk') {
        c.state = front ? 'order' : 'wait';
        if (front) this.cast.speak(c, this.orderText(c), 60000);
      }
      if (c.state === 'wait' && front) {
        c.state = 'order';
        this.cast.speak(c, this.orderText(c), 60000);
      }
      if (c.state === 'order') {
        c.pose[5] = Math.sin(this.time * 1.3 + c.seed) * 0.2;
        if (sh) {
          c.patience -= dt;
          if (c.patience <= 0) {
            sh.lost++;
            sh.streak = 0;
            sh.tray = [];
            this.leave(c, pick(ANGRY));
          }
        } else if ((c.wait = (c.wait || 0) + dt) > 3.5) {
          this.cast.speak(this.cast.people[0], 'Here you go!', 1600);
          this.leave(c, pick(THANKS));
        }
      }
    }
  }

  hud() {
    const sh = this.shift;
    if (!sh) return '';
    const c = this.queue[0], ready = c?.state === 'order';
    const tray = [...sh.tray];
    const ticket = ready ? c.order.map((id) => {
      const m = B.menu.find((x) => x.id === id), k = tray.indexOf(id);
      if (k >= 0) tray.splice(k, 1);
      return '<li class="' + (k >= 0 ? 'done' : '') + '"><span>' + m.name + '</span><b>' + (k >= 0 ? '✓' : money(m.price)) + '</b></li>';
    }).join('') : '<li><span>Waiting for the next customer…</span></li>';
    const pat = ready ? clamp(c.patience / c.max, 0, 1) : 0;
    return '<div class="ch-head"><span>' + B.name + (sh.rush ? ' · <em class="bc-rush">Lunch rush</em>' : '') + '</span><b class="ch-time">' + Math.ceil(sh.left) + 's</b></div>'
      + '<div class="ch-sub">' + (ready ? c.name + ' is ordering' : 'Queue') + ' · ' + this.queue.length + ' in line</div>'
      + '<ul class="ui-list bc-ticket">' + ticket + '</ul>'
      + (ready ? '<div class="ui-meter thin' + (pat < 0.3 ? ' bad' : pat > 0.6 ? ' good' : '') + '"><i style="width:' + Math.round(pat * 100) + '%"></i></div>' : '')
      + '<div class="vk-row">' + B.menu.map((m, i) => keyChip('weapon' + (i + 1), m.short)).join('') + '</div>'
      + '<div class="ch-stats"><span>Tips <b>' + money(sh.tips) + '</b></span><span>Served <b>' + sh.served + '</b></span><span>Streak <b>' + sh.streak + '</b></span></div>';
  }

  update(dt) {
    this.time += dt;
    const here = this.site.show();
    const sh = this.shift;
    if (sh) {
      sh.left -= dt;
      if (!this.onStand) this.finish('You stepped away from the till, so the shift ended');
      else if (sh.left <= 0) this.finish();
    }
    this.cast.tags(this.ctx.camera, here && this.ctx.state() === 'play');
    if (!here) return;
    this.step(dt);
    const b = this.cast.people[0];
    b.pose[2] = 0.6 + Math.sin(this.time * 2.2) * 0.3;
    b.yaw = Math.sin(this.time * 0.25) > 0.6 ? 0 : Math.PI;
    this.cast.people[1].pose[5] = Math.sin(this.time * 0.7) * 0.3;
    this.cast.people[2].pose[4] = Math.max(0, Math.sin(this.time * 0.9)) * 0.5;
    this.cast.greet();
    this.cast.render(this.time);
  }
}
