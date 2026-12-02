import { refresh as refreshKeys } from '../../core/bindings.js';
import { balance, money, onWallet } from '../../economy/wallet.js';
import { items, onBag } from '../../economy/inventory.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const dateFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Vancouver', weekday: 'long', month: 'long', day: 'numeric' });
const STEPS = 3;
const NOTES = 4;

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
    const views = [...this.root.querySelectorAll(':scope > [data-app]')];
    this.root.innerHTML = [
      '<div class="ph-device" role="dialog" aria-label="Phone">',
      '<div class="ph-bar"><b class="ph-time">--:--</b><i class="ph-island"></i><span class="ph-stat"><span class="ph-sky"></span><span class="ph-net" hidden><i class="ui-dot"></i><span></span></span></span></div>',
      '<div class="ph-banner" hidden></div>',
      '<div class="ph-screen">',
      '<section class="ph-lock" data-screen="lock"><div class="ph-lock-top"><small class="ph-date"></small><b class="ph-clock">--:--</b><span class="ph-weather"></span><span class="ph-online"><i class="ui-dot"></i><span></span></span><p class="ph-note-card"><b>' + esc(ctx.place) + '</b><span>Welcome back.</span></p></div>',
      '<div class="ph-lock-foot"><button type="button" class="ph-go" data-go="play"></button><p class="ph-keys"><kbd data-act="forward">W</kbd><kbd data-act="left">A</kbd><kbd data-act="back">S</kbd><kbd data-act="right">D</kbd> move · <kbd data-act="map">M</kbd> map · <kbd data-act="phone">N</kbd> phone</p></div></section>',
      '<section class="ph-onboard" data-screen="onboard"></section>',
      '<section class="ph-home" data-screen="home"><div class="ph-widgets"><div class="ph-wid ph-wx"><small>' + esc(ctx.place) + '</small><b class="ph-wx-temp"></b><span class="ph-wx-label"></span></div><button type="button" class="ph-wid ph-bal"><small>Meal plan</small><b></b><span></span><i></i></button></div><ol class="ph-notes"></ol><div class="ph-grid"></div></section>',
      '<section class="ph-app" data-screen="app"><header class="ph-app-head"><button type="button" class="ph-back">&lsaquo; Home</button><h2 class="ph-title"></h2></header><div class="ph-app-body"></div></section>',
      '</div>',
      '<div id="load-bar" class="ui-meter thin ph-load"><i></i></div>',
      '</div>',
    ].join('');
    const q = (s) => this.root.querySelector(s);
    this.device = q('.ph-device');
    this.grid = q('.ph-grid');
    this.body = q('.ph-app-body');
    this.title = q('.ph-app-head .ph-title');
    this.onboardEl = q('.ph-onboard');
    this.el = { time: q('.ph-time'), sky: q('.ph-sky'), net: q('.ph-net'), date: q('.ph-date'), clock: q('.ph-clock'), weather: q('.ph-weather'), online: q('.ph-online span'), play: q('.ph-lock .ph-go'), temp: q('.ph-wx-temp'), sky2: q('.ph-wx-label'), bal: q('.ph-bal'), notes: q('.ph-notes'), banner: q('.ph-banner') };
    this.notes = [];
    this.unread = 0;
    this.el.bal.addEventListener('click', () => ctx.openBag?.());
    const sync = () => {
      this.el.bal.querySelector('b').textContent = money(balance());
      const n = items().length;
      this.el.bal.querySelector('span').textContent = n ? n + (n === 1 ? ' item' : ' items') : '';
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
      if (this.screen === 'lock' && this.ready) this.ctx.play();
    });
    this.device.addEventListener('change', (e) => { if (['SELECT'].includes(e.target.tagName) || ['checkbox', 'range'].includes(e.target.type)) e.target.blur(); });
    refreshKeys(this.root);
    this.setStatus(this.status, false);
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
  }

  openApp(id) {
    const app = this.apps.get(id);
    if (!app) return;
    this.leave();
    this.app = id;
    this.title.textContent = app.name;
    this.device.dataset.app = id;
    app.el.hidden = false;
    this.show('app');
    this.body.scrollTop = 0;
    app.onOpen?.();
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
    this.notes.length = 0;
    this.renderNotes();
  }

  setStatus(text, ready) {
    this.status = text;
    this.ready = ready;
    for (const b of this.device.querySelectorAll('[data-go]')) {
      b.disabled = !ready;
      if (b.dataset.label && b.classList.contains('ph-go')) b.textContent = ready ? b.dataset.label : text;
    }
    this.el.play.textContent = ready ? 'Click to play' : text;
  }

  setClock(time, sky, online) {
    const short = time.replace(/\s?[AP]M$/i, '');
    this.el.time.textContent = short;
    this.el.sky.textContent = sky.short;
    this.el.clock.textContent = short;
    this.el.date.textContent = dateFmt.format(new Date());
    this.el.weather.textContent = sky.label;
    this.el.online.textContent = online ? online + ' online' : '';
    this.el.net.hidden = !online;
    this.el.net.lastChild.textContent = online || '';
    this.el.temp.textContent = sky.temp || short;
    this.el.sky2.textContent = sky.kind;
  }

  notify(text) {
    this.notes.unshift({ text, at: Date.now() });
    this.notes.length = Math.min(this.notes.length, NOTES);
    this.renderNotes();
    if (this.ctx.isOut()) return this.flash(text);
    this.unread++;
    this.ctx.buzz(this.unread);
  }

  flash(text) {
    const b = this.el.banner;
    b.textContent = text;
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
    this.el.notes.innerHTML = this.notes.map((n) => '<li>' + esc(n.text) + '</li>').join('');
  }

  go(what) {
    if (what === 'next') return this.renderStep(this.step + 1);
    if (what === 'roll') {
      this.onboardEl.querySelector('.ph-input').value = this.ctx.roll();
      return;
    }
    this.ctx.play();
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
    const skip = i < STEPS - 1 ? btn('play', 'Skip and start playing', 'ph-link') : '';
    const dots = '<div class="ph-dots">' + Array.from({ length: STEPS }, (_, k) => '<i' + (k === i ? ' class="on"' : '') + '></i>').join('') + '</div>';
    const hero = (small, h, p) => '<div class="ph-hero"><small>' + small + '</small><h2>' + h + '</h2>' + (p ? '<p>' + p + '</p>' : '') + '</div>';
    const keys = [['Move', '<kbd data-act="forward">W</kbd><kbd data-act="left">A</kbd><kbd data-act="back">S</kbd><kbd data-act="right">D</kbd>'], ['Use', '<kbd data-act="interact">E</kbd>'], ['Map', '<kbd data-act="map">M</kbd>'], ['Chat', '<kbd data-act="chat">T</kbd>'], ['Journal', '<kbd data-act="handbook">J</kbd>'], ['Phone', '<kbd data-act="phone">N</kbd>'], ['Settings', '<kbd>Esc</kbd>']];
    const steps = [
      () => hero('Welcome to ' + esc(this.ctx.place), 'What should people call you?', '') +
        '<div class="ph-form"><div class="ph-name"><input class="ph-input" maxlength="18" autocomplete="off" spellcheck="false" aria-label="Your name" value="' + name + '"><button type="button" class="ph-dice" data-go="roll" title="Random name" aria-label="Random name">&#x1F3B2;</button></div>' +
        btn('next', 'Next: pick your look ›') + skip + dots + '</div>',
      () => hero('Step 2 of 3', 'Pick your look', '') +
        '<div class="ph-look-slot"></div><div class="ph-form">' + btn('next', 'Next ›') + skip + dots + '</div>',
      () => hero('All set', 'See you on campus, ' + name + '.', '') +
        '<div class="ph-form"><ul class="ph-keylist">' + keys.map(([l, k]) => '<li><span>' + l + '</span><span>' + k + '</span></li>').join('') + '</ul>' + btn('play', "Let's go") + dots + '</div>',
    ];
    this.onboardEl.innerHTML = steps[i]();
    this.onboardEl.dataset.step = i;
    this.onboardEl.scrollTop = 0;
    this.onboardEl.querySelector('.ph-input')?.addEventListener('input', (e) => this.ctx.rename(e.target.value));
    if (i === 1) this.lend(true);
    refreshKeys(this.onboardEl);
    this.setStatus(this.status, this.ready);
  }
}
