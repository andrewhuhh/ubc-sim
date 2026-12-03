import { refresh as refreshKeys } from '../../core/bindings.js';
import { dateLabel } from '../../core/gametime.js';
import { serverClock } from '../../core/realtime.js';
import { balance, money, onWallet } from '../../economy/wallet.js';
import { items, onBag } from '../../economy/inventory.js';
import { TOUCH } from '../../core/quality.js';
import { nameError } from './namefield.js';
import { icon } from '../kit/icons.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const STEPS = 3;
const NOTES = 4;
const PAYS = {
  bluechip: ['coffee', 'Shift pay'],
  dance: ['zap', 'Dance pay'],
  cairn: ['trophy', 'Cairn prize'],
  hack: ['keyboard', 'Hackathon prize'],
  stormwall: ['trophy', 'Storm the Wall'],
  pong: ['trophy', 'Pong winnings'],
  trail6: ['footprints', 'Trail 6'],
  paintball: ['target', 'Paintball'],
  pvp: ['target', 'Paintball'],
  shop: ['store', 'Sale'],
};
const ago = (ms) => {
  const m = Math.floor(ms / 60000);
  return m < 1 ? 'Just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ago';
};

export class Phone {
  constructor(ctx) {
    this.ctx = ctx;
    this.root = ctx.root;
    this.apps = new Map();
    this.screen = null;
    this.app = null;
    this.step = 0;
    this.ready = false;
    this.status = 'Loading…';
    this.waiting = false;
    const views = [...this.root.querySelectorAll(':scope > [data-app]')];
    this.root.innerHTML = [
      '<div class="ph-device" role="dialog" aria-label="Phone">',
      '<div class="ph-bar"><b class="ph-time">--:--</b><i class="ph-island"></i><span class="ph-net" hidden aria-label="Players online">' + icon('users', 'sm') + '<span></span></span></div>',
      '<div class="ph-banner" hidden></div>',
      '<div class="ph-screen"><div class="ph-fade" aria-hidden="true"><i></i><i></i><i></i><i></i></div>',
      '<section class="ph-lock" data-screen="lock"><div class="ph-lock-top"><small class="ph-date"></small><b class="ph-clock">--:--</b><span class="ph-weather"></span><span class="ph-online"><i class="ui-dot"></i><span></span></span><p class="ph-note-card"><b>' + esc(ctx.place) + '</b><span>Welcome back.</span></p></div>',
      '<div class="ph-lock-foot"><button type="button" class="ph-go" data-go="play"></button><div class="ph-wait"><i></i></div><p class="ph-keys"><kbd data-act="forward">W</kbd><kbd data-act="left">A</kbd><kbd data-act="back">S</kbd><kbd data-act="right">D</kbd> move · <kbd data-act="map">M</kbd> map · <kbd data-act="phone">N</kbd> phone</p></div></section>',
      '<section class="ph-onboard" data-screen="onboard"></section>',
      '<section class="ph-home" data-screen="home"><div class="ph-widgets"><button type="button" class="ph-wid ph-bal"><small>' + icon('wallet', 'sm') + 'Meal plan</small><b></b><span></span><i></i></button><div class="ph-wid ph-wx"><small>' + esc(ctx.place) + '</small><b class="ph-wx-temp"></b><span class="ph-wx-label"></span></div></div>',
      '<div class="ph-recent" hidden><h3 class="ui-h">Recent activity</h3><ol class="ph-notes ui-group"></ol></div><div class="ph-grid"></div></section>',
      '<section class="ph-app" data-screen="app"><header class="ph-app-head"><button type="button" class="ph-back">' + icon('chevron-left') + 'Home</button><h2 class="ph-title"></h2></header><div class="ph-edge"><div class="ph-fade" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div><div class="ph-app-body"></div></section>',
      '</div>',
      '</div>',
    ].join('');
    const q = (s) => this.root.querySelector(s);
    this.device = q('.ph-device');
    this.grid = q('.ph-grid');
    this.body = q('.ph-app-body');
    this.title = q('.ph-app-head .ph-title');
    this.onboardEl = q('.ph-onboard');
    this.el = { time: q('.ph-time'), net: q('.ph-net'), date: q('.ph-date'), clock: q('.ph-clock'), weather: q('.ph-weather'), online: q('.ph-online span'), play: q('.ph-lock .ph-go'), temp: q('.ph-wx-temp'), sky2: q('.ph-wx-label'), bal: q('.ph-bal'), recent: q('.ph-recent'), notes: q('.ph-notes'), banner: q('.ph-banner'), home: q('.ph-home') };
    this.notes = [];
    this.unread = 0;
    this.el.bal.addEventListener('click', () => ctx.openBag?.());
    const sync = () => {
      this.el.bal.querySelector('b').textContent = money(balance());
      const n = items().length;
      this.el.bal.querySelector('span').textContent = n ? n.toLocaleString('en-US') + (n === 1 ? ' item' : ' items') : 'No items';
    };
    onWallet((cents, gain) => {
      sync();
      if (!gain) return;
      const d = this.el.bal.querySelector('i');
      d.textContent = (gain > 0 ? '+' : '−') + money(Math.abs(gain));
      d.className = gain > 0 ? 'up' : 'down';
      void d.offsetWidth;
      d.classList.add('on');
    });
    onBag(sync);
    sync();
    for (const v of views) this.body.append(v);
    q('.ph-back').addEventListener('click', () => this.home());
    this.grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-open]');
      if (b) this.openApp(b.dataset.open);
    });
    this.device.addEventListener('click', (e) => {
      e.target.closest('button')?.blur();
      const b = e.target.closest('[data-go]');
      if (b) return this.go(b.dataset.go);
      if (this.screen === 'lock') this.go('play');
    });
    this.device.addEventListener('scroll', () => this.scrolled(), true);
    this.device.addEventListener('change', (e) => { if (['SELECT'].includes(e.target.tagName) || ['checkbox', 'range'].includes(e.target.type)) e.target.blur(); });
    refreshKeys(this.root);
    this.setStatus(this.status, false);
    const vv = window.visualViewport;
    const fit = () => {
      this.root.style.setProperty('--vvh', vv.height + 'px');
      this.root.style.setProperty('--vvt', vv.offsetTop + 'px');
    };
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    if (vv) fit();
  }

  addApp(app) {
    const el = this.body.querySelector(':scope > [data-app="' + app.id + '"]') || document.createElement('div');
    el.dataset.app = app.id;
    el.classList.add('ph-view');
    el.hidden = true;
    this.body.append(el);
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.hidden = !!app.hidden;
    tile.className = 'ph-tile';
    tile.dataset.open = app.id;
    tile.innerHTML = '<i style="--c:' + app.color + '">' + app.icon + '</i><span>' + esc(app.name) + '</span>';
    this.grid.append(tile);
    this.apps.set(app.id, { ...app, el, tile });
    app.render?.(el, this);
  }

  show(screen) {
    this.screen = screen;
    this.device.dataset.screen = screen;
    for (const s of this.device.querySelectorAll('[data-screen]')) s.hidden = s.dataset.screen !== screen;
    if (screen === 'home') this.renderNotes();
    this.scrolled();
  }

  /** Shows the top blur while the current screen's content is scrolled under the status bar or app header. */
  scrolled() {
    const s = { home: this.el.home, onboard: this.onboardEl, app: this.body }[this.screen];
    this.device.classList.toggle('scrolled', !!s && s.scrollTop > 0);
  }

  openApp(id, topic) {
    const app = this.apps.get(id);
    if (!app) return;
    this.leave();
    this.app = id;
    this.title.textContent = app.name;
    this.device.dataset.app = id;
    app.el.hidden = false;
    this.show('app');
    this.body.scrollTop = 0;
    this.scrolled();
    app.onOpen?.(topic);
  }

  leave() {
    if (this.screen === 'onboard') this.lend(false);
    const app = this.apps.get(this.app);
    this.app = null;
    delete this.device.dataset.app;
    if (!app) return;
    app.el.hidden = true;
    app.onLeave?.();
  }

  home() {
    this.leave();
    this.show('home');
  }

  lockscreen() {
    this.leave();
    this.show('lock');
  }

  onboard() {
    this.leave();
    this.show('onboard');
    this.renderStep(0);
  }

  badge(id, on) {
    this.apps.get(id)?.tile.classList.toggle('badge', on);
  }

  onKey(e) {
    return !!this.apps.get(this.app)?.onKey?.(e);
  }

  back() {
    if (this.screen !== 'app') return false;
    if (!this.apps.get(this.app)?.back?.()) this.home();
    return true;
  }

  onClose() {
    this.leave();
  }

  setStatus(text, ready) {
    this.status = text;
    this.ready = ready;
    this.device.classList.toggle('loading', !ready);
    this.onboardEl.classList.toggle('waiting', this.waiting);
    for (const b of this.onboardEl.querySelectorAll('[data-go="play"]')) b.textContent = this.waiting && !ready ? 'Starting…' : b.dataset.label;
    this.el.play.textContent = ready ? (TOUCH ? 'Tap to play' : 'Click to play') : this.waiting ? 'Starting…' : text;
    if (!ready || !this.waiting) return;
    this.waiting = false;
    this.ctx.play();
  }

  setClock(time, sky, online) {
    const short = time.replace(/\s?[AP]M$/i, '');
    this.el.time.textContent = short;
    this.el.clock.textContent = short;
    this.el.date.textContent = dateLabel(serverClock.now());
    this.el.weather.textContent = sky.label;
    this.el.online.textContent = online ? online + ' online' : '';
    this.el.net.hidden = !online;
    this.el.net.lastChild.textContent = online ? Number(online).toLocaleString('en-US') : '';
    this.el.temp.textContent = sky.temp || '';
    this.el.sky2.textContent = sky.kind || sky.label;
    if (this.screen === 'home') this.renderNotes();
  }

  /** Adds a line to Recent activity and buzzes (or bounces a banner while the phone is away). note is text or { icon, label, gain }. */
  notify(note, buzz = true) {
    const n = typeof note === 'string' ? { icon: 'bell', label: note } : note;
    this.notes.unshift({ ...n, at: Date.now() });
    this.notes.length = Math.min(this.notes.length, NOTES);
    this.renderNotes();
    if (!buzz) return;
    if (this.ctx.isOut()) return this.flash(n);
    this.unread++;
    this.ctx.buzz(this.unread);
  }

  /** Records money paid in from `source` (an onWallet source) as a transaction; shop sales are listed without a buzz. */
  paid(gain, source) {
    const [ic, label] = PAYS[source] || ['coins', 'Payout'];
    this.notify({ icon: ic, label, gain }, source !== 'shop');
  }

  flash(n) {
    const b = this.el.banner;
    b.innerHTML = icon(n.icon, 'sm') + '<span>' + esc(n.label) + '</span>' + (n.gain ? '<b>+' + money(n.gain) + '</b>' : '');
    b.hidden = false;
    b.classList.remove('in');
    void b.offsetWidth;
    b.classList.add('in');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => { b.hidden = true; }, 2600);
  }

  seen() {
    this.unread = 0;
    this.ctx.buzz(0);
  }

  renderNotes() {
    const now = Date.now();
    this.el.recent.hidden = !this.notes.length;
    this.el.notes.innerHTML = this.notes.map((n) => '<li class="ui-row"><span class="ui-item-icon">' + icon(n.icon) + '</span><span><b>' + esc(n.label) + '</b><small>' + ago(now - n.at) + '</small></span>' + (n.gain ? '<em>+' + money(n.gain) + '</em>' : '') + '</li>').join('');
  }

  go(what) {
    if (what === 'next') return this.step === 0 ? this.commitName().then((ok) => ok && this.step === 0 && this.renderStep(1)) : this.renderStep(this.step + 1);
    if (what === 'roll') {
      this.onboardEl.querySelector('.ph-input').value = this.ctx.roll();
      return;
    }
    if (this.ready) return this.ctx.play();
    this.waiting = true;
    this.setStatus(this.status, false);
  }

  /** Commits the onboarding's name field (on blur and before Next); resolves false, with the reason in the hint, when it is refused. */
  commitName() {
    const input = this.onboardEl.querySelector('.ph-input'), hint = this.onboardEl.querySelector('.ph-hint');
    const v = input?.value.trim();
    if (!v || v === this.ctx.name()) {
      if (input) input.value = this.ctx.name();
      return Promise.resolve(true);
    }
    if (this.naming?.v !== v) {
      const p = this.ctx.rename(v).then((r) => {
        if (this.naming === p) this.naming = null;
        hint.textContent = r.ok ? hint.dataset.idle : nameError(r);
        hint.classList.toggle('bad', !r.ok);
        if (!r.ok) input.blur();
        return r.ok;
      });
      this.naming = Object.assign(p, { v });
    }
    return this.naming;
  }

  lend(on) {
    const look = this.apps.get('look');
    if (!look) return;
    if (on) {
      this.onboardEl.querySelector('.ph-look-slot').append(look.el);
      look.el.hidden = false;
      look.onOpen?.();
      return;
    }
    if (look.el.parentNode === this.body) return;
    look.el.hidden = true;
    this.body.append(look.el);
    look.onLeave?.();
  }

  renderStep(i) {
    this.lend(false);
    this.step = i = Math.min(i, STEPS - 1);
    const name = esc(this.ctx.name());
    const btn = (go, label, cls = 'ph-go') => '<button type="button" class="' + cls + '" data-go="' + go + '" data-label="' + esc(label) + '">' + esc(label) + '</button>';
    const next = (label) => '<button type="button" class="ph-go" data-go="next">' + esc(label) + icon('chevron-right') + '</button>';
    const wait = '<div class="ph-wait"><i></i></div>';
    const skip = i < STEPS - 1 ? btn('play', 'Skip setup', 'ph-link') + wait : '';
    const dots = '<div class="ph-dots">' + Array.from({ length: STEPS }, (_, k) => '<i' + (k === i ? ' class="on"' : '') + '></i>').join('') + '</div>';
    const hero = (small, h) => '<div class="ph-hero">' + (small ? '<small>' + small + '</small>' : '') + '<h2>' + h + '</h2></div>';
    const keys = [['Move', '<kbd data-act="forward">W</kbd><kbd data-act="left">A</kbd><kbd data-act="back">S</kbd><kbd data-act="right">D</kbd>'], ['Use', '<kbd data-act="interact">E</kbd>'], ['Map', '<kbd data-act="map">M</kbd>'], ['Chat', '<kbd data-act="chat">T</kbd>'], ['Journal', '<kbd data-act="handbook">J</kbd>'], ['Phone', '<kbd data-act="phone">N</kbd>'], ['Settings', '<kbd>Esc</kbd>']];
    const pencil = icon('pencil', 'ph-pencil');
    const steps = [
      () => hero('Welcome to ' + esc(this.ctx.place), 'What should people call you?') +
        '<div class="ph-form"><div class="ph-name"><label class="ph-field">' + pencil + '<input class="ph-input" maxlength="18" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="next" aria-label="Your name" value="' + name + '"></label><button type="button" class="ph-dice" data-go="roll" title="Random name" aria-label="Random name">' + icon('dices', 'lg') + '</button></div>' +
        '<p class="ph-hint" data-idle="' + (TOUCH ? 'Tap' : 'Click') + ' to change">' + (TOUCH ? 'Tap' : 'Click') + ' to change</p>' + next('Next: pick your look') + skip + dots + '</div>',
      () => hero('', 'Pick your look') +
        '<div class="ph-look-slot"></div><div class="ph-form">' + next('Next') + skip + dots + '</div>',
      () => hero('All set', 'See you on campus, ' + name + '.') +
        '<div class="ph-form">' + (TOUCH ? '' : '<ul class="ph-keylist">' + keys.map(([l, k]) => '<li><span>' + l + '</span><span>' + k + '</span></li>').join('') + '</ul>') + btn('play', "Let's go") + wait + dots + '</div>',
    ];
    this.onboardEl.innerHTML = steps[i]();
    this.onboardEl.dataset.step = i;
    this.onboardEl.scrollTop = 0;
    const input = this.onboardEl.querySelector('.ph-input');
    if (input) {
      let fresh = true, armed = false;
      const selectAll = () => input.setSelectionRange(0, input.value.length);
      input.addEventListener('blur', () => this.commitName());
      input.addEventListener('focus', () => {
        if (!fresh) return;
        fresh = false;
        armed = true;
        setTimeout(selectAll, 0);
        setTimeout(() => { armed = false; }, 600);
      });
      input.addEventListener('mouseup', (e) => {
        if (!armed) return;
        armed = false;
        e.preventDefault();
        selectAll();
      });
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        this.go('next');
      });
      if (!TOUCH) requestAnimationFrame(() => input.focus({ preventScroll: true }));
    }
    if (i === 1) this.lend(true);
    refreshKeys(this.onboardEl);
    this.setStatus(this.status, this.ready);
  }
}
