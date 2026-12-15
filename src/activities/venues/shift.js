import { Site, Cast, signMaterial, keyChip, npcLook, pick, gameHour } from '../kit/socialkit.js';
import { isTyping, clamp, loadBest, saveBest } from '../kit/clubkit.js';
import { shiftPay, money } from '../../economy/wallet.js';
import { MENU, WAGE } from '../../economy/prices.js';
import { bindings as K } from '../../core/bindings.js';
import { icon } from '../../ui/kit/icons.js';

// A counter shift at a café whose fit-out marks the venue's spots (interiors/kits/shopbay.js with `venue`): the till
// the player works ('till'), where the customer at the front of the line orders ('queue', facing the counter), the way
// in ('door') and the menu board ('sign'). The line runs from the order point along the counter, away from the till.

const FIRST = ['Maya', 'Ethan', 'Sofia', 'Liam', 'Noah', 'Chloe', 'Arjun', 'Hannah', 'Kai', 'Lucas', 'Isla', 'Grace', 'Diego', 'Ben', 'Amara', 'Nadia', 'Sam', 'Yuna', 'Ava', 'Theo', 'Hiro', 'Ruby', 'Minh', 'Omar', 'Wren'];
const SLOT = 1.05, SPEED = 1.35, LINE = 6, STAND = 1.0;
const join = (list) => (list.length > 1 ? list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] : list[0]);
const article = (s) => (/^[aeiou]/i.test(s) ? 'an ' : 'a ');

export class Shift {
  constructor(ctx, ui, V) {
    this.ctx = ctx;
    this.ui = ui;
    this.V = V;
    this.prices = MENU[V.id];
    this.site = new Site(ctx, V.place, V.id);
    this.site.onBind = () => this.bind();
    this.best = loadBest('ubcsim.' + V.id, (v) => { this.best = v; });
    this.shift = null;
    this.queue = [];
    this.spawnIn = 2;
    this.serial = 0;
    this.time = 0;
    this.line = null;
    const S = V.sign;
    this.signMat = signMaterial(512, 192, (g, w, h) => {
      g.fillStyle = S.bg;
      g.fillRect(0, 0, w, h);
      g.textBaseline = 'middle';
      g.fillStyle = S.ink;
      g.font = '900 46px system-ui, sans-serif';
      g.fillText(S.title, 22, 40);
      g.fillStyle = S.accent;
      g.font = '800 24px system-ui, sans-serif';
      g.fillText(S.sub, 26, 82);
      g.font = '600 24px system-ui, sans-serif';
      V.menu.forEach((m, i) => {
        g.fillStyle = S.ink;
        g.fillText(m.name, 22, 120 + i * 28);
        g.fillStyle = S.accent;
        g.textAlign = 'right';
        g.fillText(money(this.prices[m.id]), w - 22, 120 + i * 28);
        g.textAlign = 'left';
      });
    });
    this.sign = this.site.sign(2.4, 0.9, this.signMat);
    this.cast = new Cast(this.site, []);
    this.materials = [this.signMat, ...this.cast.materials];
    addEventListener('keydown', (e) => this.key(e), true);
  }

  /** The interior opened: hang the menu board and lay the line out from the spots. */
  bind() {
    for (const c of [...this.cast.people]) this.cast.remove(c);
    this.queue = [];
    const S = this.site, q = S.spot('queue'), door = S.spot('door'), board = S.spot('sign');
    if (board) {
      this.sign.position.set(board.s, board.tag.y ?? 3, board.t);
      this.sign.rotation.y = S.yaw(board);
    }
    if (!q || !door) {
      this.line = null;
      return;
    }
    const [fs, ft] = S.dir(q);
    let L = [ft, -fs];
    if ((door.s - q.s) * L[0] + (door.t - q.t) * L[1] < 0) L = [-ft, fs];
    const k = Math.max(0, (door.s - q.s) * L[0] + (door.t - q.t) * L[1]);
    this.line = { o: [q.s, q.t], L, f: [fs, ft], yaw: S.yaw(q), door: [door.s, door.t], entry: [q.s + L[0] * k, q.t + L[1] * k] };
  }

  slotAt(i) {
    const { o, L } = this.line;
    return [o[0] + L[0] * i * SLOT, o[1] + L[1] * i * SLOT];
  }

  get rush() {
    const h = this.ctx.hour?.() ?? gameHour();
    return h >= this.V.rush[0] && h < this.V.rush[1];
  }

  get onStand() {
    return this.site.near(this.site.spot('till'), STAND);
  }

  get loaned() {
    return !!this.shift;
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming || !this.line) return '';
    if (this.shift) return K.hint('interact') + ' Hang up the apron';
    if (this.onStand) return K.hint('interact') + ' Work a counter shift' + (this.rush ? ' · ' + this.V.rushName.toLowerCase() + '!' : '') + (this.best.tips ? ' · best ' + money(this.best.tips) : '');
    return '';
  }

  get leaving() {
    return this.shift ? { name: 'the shift', go: () => this.finish() } : null;
  }

  press() {
    if (!this.prompt) return false;
    if (this.shift) this.finish();
    else this.start();
    return true;
  }

  start() {
    const rush = this.rush, till = this.site.spot('till');
    this.shift = { left: this.V.shift, rush, tips: 0, pay: 0, served: 0, lost: 0, wrong: 0, streak: 0, tray: [] };
    this.spawnIn = 0.6;
    this.ctx.player.heading = till.heading;
    if (this.ctx.cam) this.ctx.cam.yaw = till.heading + Math.PI;
    this.ui.hideCard();
    this.ctx.tips?.show('shift');
    this.ctx.toast(rush ? this.V.rushName + '! Here they come.' : 'Apron on. Customers are coming.', 2200);
  }

  finish(text) {
    const sh = this.shift, V = this.V;
    if (!sh) return;
    this.shift = null;
    this.ctx.tips?.hide('shift');
    const total = sh.tips + sh.pay;
    const prev = this.best.tips || 0, record = sh.tips > prev;
    if (record) {
      this.best = { tips: sh.tips, served: sh.served };
      saveBest('ubcsim.' + V.id, this.best);
    }
    const row = (k, v) => '<li><span>' + k + '</span><b>' + v + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Shift</span><b>' + V.name + (sh.rush ? ' · ' + V.rushName.toLowerCase() : '') + '</b></div>'
      + '<div class="cc-total"><b>' + sh.served + '</b><span>served</span></div>'
      + '<ul class="ui-list">' + row('Tip score', money(sh.tips)) + row('Walked out', sh.lost) + row('Wrong items', sh.wrong)
      + '<li><span>Meal plan credit</span><b data-credit>' + (total ? 'Pending' : money(0)) + '</b></li></ul>'
      + '<div class="cc-best' + (record ? ' new' : '') + '">' + (record ? (prev ? 'Best tips yet! Previous ' + money(prev) : 'First shift done!') : 'Best tips ' + money(prev)) + '</div>'
      + '<div class="cc-foot">' + K.hint('interact') + ' at the till for another shift</div>', 16000);
    if (total > 0) {
      const credit = this.ui.card.querySelector('[data-credit]');
      shiftPay(total, V.id).then((r) => {
        credit.textContent = r?.ok === false ? 'Refused' : r?.ok && Number.isInteger(r.c) ? money(r.c) : 'Unconfirmed';
      });
    }
    if (text) this.ctx.toast(text, 2400);
    this.ctx.sound?.chime?.([659, 784, 988]);
    this.ctx.net?.send('clubscore', { c: V.id, s: sh.tips });
  }

  heard(name, s) {
    return name + ' made ' + money(s) + ' in tips at ' + this.V.name;
  }

  key(e) {
    const sh = this.shift;
    if (!sh || isTyping(e) || this.ctx.state() !== 'play') return;
    const i = this.V.menu.findIndex((_, k) => K.is(e, 'weapon' + (k + 1)));
    if (i < 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) this.serve(this.V.menu[i]);
  }

  serve(item) {
    const sh = this.shift, c = this.queue[0], till = this.site.spot('till'), at = this.site.pt(till.s, till.t, 1.9);
    if (!c || c.state !== 'order') {
      this.ui.popup(at, 'No one at the counter');
      return;
    }
    const need = c.order.filter((x) => x === item.id).length, have = sh.tray.filter((x) => x === item.id).length;
    if (have >= need) {
      sh.wrong++;
      sh.streak = 0;
      c.patience -= 2;
      this.ui.popup(at, 'Not ' + item.short.toLowerCase() + '!');
      this.ctx.clubSound?.tone('square', 220, 160, 0.18, 0.05);
      return;
    }
    sh.tray.push(item.id);
    this.ctx.clubSound?.tone('sine', 880 + sh.tray.length * 120, 880 + sh.tray.length * 120, 0.08, 0.05);
    if (sh.tray.length < c.order.length) return;
    const k = clamp(c.patience / c.max, 0, 1), price = c.order.reduce((s, id) => s + this.prices[id], 0);
    const tip = Math.round(((price * (0.05 + 0.2 * k) + Math.min(sh.streak, 5) * 10) * (sh.rush ? 1.5 : 1)) / 5) * 5;
    sh.tips += tip;
    sh.pay += WAGE;
    sh.served++;
    sh.streak++;
    sh.tray = [];
    this.ui.popup(at, '+' + money(tip) + ' tip', k > 0.6);
    this.ctx.clubSound?.tone('triangle', 1320, 1760, 0.12, 0.05);
    this.leave(c, pick(this.V.thanks));
  }

  spawn() {
    const V = this.V, id = this.serial++, n = 1 + (Math.random() < 0.55 ? 1 : 0) + (Math.random() < 0.2 ? 1 : 0);
    const order = Array.from({ length: n }, () => pick(V.menu).id);
    const max = V.patience[this.shift?.rush ? 1 : 0] + n * 2;
    const [s, t] = this.line.door;
    const c = this.cast.add({ s, t, seed: 100 + id, look: npcLook(500 + id * 13), name: pick(FIRST), state: 'walk', order, patience: max, max, path: [], phase: 0 });
    c.path = [this.line.entry];
    this.queue.push(c);
    this.slots();
  }

  slots() {
    this.queue.forEach((c, i) => {
      const [s, t] = this.slotAt(i), last = c.path.at(-1);
      if (c.state === 'leave' || (last && Math.hypot(last[0] - s, last[1] - t) < 0.05)) return;
      if (!c.path.length && Math.hypot(c.s - s, c.t - t) < 0.05) return;
      c.path = c.state === 'walk' && c.path.length ? [c.path[0], [s, t]] : [[s, t]];
      c.state = 'walk';
    });
  }

  leave(c, text) {
    const { f, entry, door } = this.line, back = (p) => [p[0] - f[0] * 0.9, p[1] - f[1] * 0.9];
    this.queue = this.queue.filter((x) => x !== c);
    c.state = 'leave';
    c.path = [back([c.s, c.t]), back(entry), door];
    this.cast.speak(c, text, 2600);
    this.slots();
  }

  orderText(c) {
    const names = c.order.map((id) => this.V.menu.find((m) => m.id === id).short.toLowerCase());
    return 'Can I get ' + join(names.map((x) => article(x) + x)) + '?';
  }

  step(dt) {
    const sh = this.shift, rate = sh ? this.V.gap[sh.rush ? 1 : 0] : 9;
    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.queue.length < (sh ? LINE : 3)) {
      this.spawn();
      this.spawnIn = rate * (0.7 + Math.random() * 0.6);
    }
    for (const c of [...this.cast.people]) {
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
      c.yaw = this.line.yaw;
      const front = this.queue[0] === c;
      if ((c.state === 'walk' || c.state === 'wait') && front) {
        c.state = 'order';
        this.cast.speak(c, this.orderText(c), 60000);
      } else if (c.state === 'walk') c.state = 'wait';
      if (c.state !== 'order') continue;
      c.pose[5] = Math.sin(this.time * 1.3 + c.seed) * 0.2;
      if (sh) {
        c.patience -= dt;
        if (c.patience <= 0) {
          sh.lost++;
          sh.streak = 0;
          sh.tray = [];
          this.leave(c, pick(this.V.angry));
        }
      } else if ((c.wait = (c.wait || 0) + dt) > 3.5) this.leave(c, pick(this.V.thanks));
    }
  }

  hud() {
    const sh = this.shift, V = this.V;
    if (!sh) return '';
    const c = this.queue[0], ready = c?.state === 'order';
    const tray = [...sh.tray];
    const ticket = ready ? c.order.map((id) => {
      const m = V.menu.find((x) => x.id === id), k = tray.indexOf(id);
      if (k >= 0) tray.splice(k, 1);
      return '<li class="' + (k >= 0 ? 'done' : '') + '"><span>' + m.name + '</span><b>' + (k >= 0 ? icon('check', 'sm') : money(this.prices[id])) + '</b></li>';
    }).join('') : '<li><span>Waiting for the next customer…</span></li>';
    const pat = ready ? clamp(c.patience / c.max, 0, 1) : 0;
    return '<div class="ch-head"><span>' + V.name + (sh.rush ? ' · <em class="bc-rush">' + V.rushName + '</em>' : '') + '</span><b class="ch-time">' + Math.ceil(sh.left) + 's</b></div>'
      + '<div class="ch-sub">' + (ready ? c.name + ' is ordering' : 'Queue') + ' · ' + this.queue.length + ' in line</div>'
      + '<ul class="ui-list bc-ticket">' + ticket + '</ul>'
      + (ready ? '<div class="ui-meter thin' + (pat < 0.3 ? ' bad' : pat > 0.6 ? ' good' : '') + '"><i style="width:' + Math.round(pat * 100) + '%"></i></div>' : '')
      + '<div class="vk-row">' + V.menu.map((m, i) => keyChip('weapon' + (i + 1), m.short)).join('') + '</div>'
      + '<div class="ch-stats"><span>Tips <b>' + money(sh.tips) + '</b></span><span>Served <b>' + sh.served + '</b></span><span>Streak <b>' + sh.streak + '</b></span></div>';
  }

  update(dt) {
    this.time += dt;
    const here = this.site.show() && !!this.line, sh = this.shift;
    if (sh) {
      sh.left -= dt;
      if (!this.onStand) this.finish('You stepped away from the till, so the shift ended');
      else if (sh.left <= 0) this.finish();
    }
    this.cast.tags(this.ctx.camera, here && this.ctx.state() === 'play');
    if (!here) return;
    this.step(dt);
    this.cast.render(this.time);
  }
}
