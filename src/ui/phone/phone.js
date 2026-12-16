import { bindings as K, norm, refresh as refreshKeys } from '../../core/bindings.js';
import { ownsEsc } from '../../core/escape.js';
import { dateLabel, gameAt, tideState, weatherAt, DAY_MS } from '../../core/gametime.js';
import { serverClock } from '../../core/realtime.js';
import { shownBalance, onBalance, money } from '../../economy/wallet.js';
import { TOUCH } from '../../core/quality.js';
import { nameError } from './namefield.js';
import { placeholderName } from '../../net/protocol.js';
import { icon } from '../kit/icons.js';
import { armedButton, armEsc } from '../kit/arm.js';
import { pressShortcut, refreshShortcuts } from '../kit/shortcut.js';
import { autoclose } from '../ui.js';
import { hand, dressHand } from '../kit/hand.js';
import { ICONS } from './icons.js';
import { identityFields } from './campusidentity.js';
import { mountProgramPicker } from './programpicker.js';
import { campusIdentity } from '../../net/campusidentity.js';
import { DOCK, HOME, HOSTS, PARENT, NO_TILE, EARNED } from './homeplan.js';
import { ShellKeys, introKey } from './shellkeys.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const STEPS = 5;
const FUN_STEP = 3;
const NOTES = 4;
const FOLLOW_MS = 120000;
const BANNER_MS = 2600;
const BANNER_ACT_MS = 6000;
const TREND = 12;
const COLS = 4;
const MIN_SCALE = 0.85;
const SKY = { clear: 'sun', cloudy: 'cloud', rain: 'cloud-rain', storm: 'cloud-lightning', snow: 'cloud-snow', fog: 'cloud-fog' };
const PAYS = {
  bluechip: ['coffee', 'Shift pay'],
  dance: ['zap', 'Dance pay'],
  dabao: ['coffee', 'Shift pay'],
  spin: ['zap', 'Instructor pay'],
  choir: ['zap', 'Honorarium'],
  cairn: ['trophy', 'Cairn prize'],
  hack: ['keyboard', 'Hackathon prize'],
  stormwall: ['trophy', 'Storm the Wall'],
  pong: ['trophy', 'Pong winnings'],
  trail6: ['footprints', 'Trail 6'],
  paintball: ['target', 'Paintball'],
  pvp: ['target', 'Paintball'],
  shop: ['store', 'Sale'],
};
const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const glyphInk = (hex) => (/^#[0-9a-f]{6}$/i.test(hex) && 1.05 / (lum(hex) + 0.05) < 3 ? 'var(--ui-on-gold)' : 'var(--ui-white)');
const ago = (ms) => {
  const m = Math.floor(ms / 60000);
  return m < 1 ? 'Just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ago';
};

export class Phone {
  constructor(ctx) {
    this.ctx = ctx;
    this.root = ctx.root;
    this.apps = new Map();
    this.order = [];
    this.screen = null;
    this.app = null;
    this.step = 0;
    this.ready = false;
    this.status = 'Loading…';
    this.waiting = false;
    this.fun = true;
    this.direct = false;
    this.fp = null;
    this.named = false;
    this.given = false;
    this.nameOnly = false;
    this.page = 0;
    this.trayOn = false;
    const views = [...this.root.querySelectorAll(':scope > [data-app]')];
    const fade = '<div class="ph-fade" aria-hidden="true"><i></i><i></i><i></i><i></i></div>';
    this.root.innerHTML = [
      '<div class="ph-device" role="dialog" aria-label="Phone">',
      '<div class="ph-bar"><span class="ph-left"><b class="ph-time">--:--</b><span class="ph-tide" hidden></span></span><i class="ph-island"></i><span class="ph-stat"><button type="button" class="ph-inbox" aria-label="Notifications">' + icon('inbox', 'sm') + '</button><button type="button" class="ph-net" hidden aria-label="Players online" title="Nearby">' + icon('users', 'sm') + '<span></span></button></span></div>',
      '<div class="ph-banner" hidden></div>',
      '<div class="ph-screen">' + fade,
      '<section class="ph-lock" data-screen="lock"><div class="ph-lock-top"><small class="ph-date"></small><b class="ph-clock">--:--</b><span class="ph-weather"></span><span class="ph-online"><i class="ui-dot"></i><span></span></span><p class="ph-note-card"><b>' + esc(ctx.place) + '</b><span>Welcome back.</span></p></div>',
      '<div class="ph-lock-foot"><button type="button" class="ph-go" data-go="play"></button><div class="ph-wait"><i></i></div><p class="ph-keys"><kbd data-act="forward">W</kbd><kbd data-act="left">A</kbd><kbd data-act="back">S</kbd><kbd data-act="right">D</kbd> move · <kbd data-act="map">M</kbd> map · <kbd data-act="phone">N</kbd> phone</p></div></section>',
      '<section class="ph-onboard" data-screen="onboard"></section>',
      '<section class="ph-home" data-screen="home"><div class="ph-pages"></div><div class="ph-pagedots" aria-hidden="true"></div><div class="ph-dock"></div></section>',
      '<section class="ph-app" data-screen="app"><header class="ph-app-head"><button type="button" class="ph-up">' + icon('chevron-left') + '<span>Home</span> <kbd class="ui-key sm" hidden>Esc</kbd></button><h2 class="ph-title"></h2><div class="ph-tabs ui-tabs" role="tablist" hidden></div></header><div class="ph-edge">' + fade + '</div><div class="ph-app-body"></div><button type="button" class="ph-homebar" aria-label="Home"><i></i></button></section>',
      '<div class="ph-tray" aria-label="Notifications"><div class="ph-tray-body"><h3 class="ui-h">Recent activity</h3><ol class="ph-notes ui-group"></ol><p class="ph-empty">Nothing new</p></div><button type="button" class="ph-grip" aria-label="Close notifications"><i></i></button></div>',
      '</div>',
      hand('ph-hand'),
      '</div>',
    ].join('');
    const q = (s) => this.root.querySelector(s);
    this.device = q('.ph-device');
    this.pager = q('.ph-pages');
    this.dock = q('.ph-dock');
    this.dots = q('.ph-pagedots');
    this.tray = q('.ph-tray');
    this.body = q('.ph-app-body');
    this.title = q('.ph-app-head .ph-title');
    this.upLabel = q('.ph-up span');
    this.upEsc = q('.ph-up kbd');
    this.homebar = q('.ph-homebar');
    this.grip = q('.ph-grip');
    this.onboardEl = q('.ph-onboard');
    this.widgets = document.createElement('div');
    this.widgets.className = 'ph-widgets';
    this.widgets.innerHTML = '<button type="button" class="ph-wid ph-bal"><small>' + icon('wallet', 'sm') + 'Bank</small><b></b><svg class="ph-spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><path class="area"/><path class="line"/></svg><span></span><i></i></button>'
      + '<div class="ph-wid ph-wx"><small>' + esc(ctx.place) + '</small><span class="ph-wx-icon"></span><b class="ph-wx-temp"></b><span class="ph-wx-label"></span><span class="ph-wx-range"></span></div>';
    this.el = { time: q('.ph-time'), net: q('.ph-net'), tide: q('.ph-tide'), inbox: q('.ph-inbox'), date: q('.ph-date'), clock: q('.ph-clock'), weather: q('.ph-weather'), online: q('.ph-online span'), play: q('.ph-lock .ph-go'), wx: this.widgets.querySelector('.ph-wx'), bal: this.widgets.querySelector('.ph-bal'), notes: q('.ph-notes'), empty: q('.ph-empty'), banner: q('.ph-banner') };
    this.notes = [];
    this.unread = 0;
    this.trend = [shownBalance()];
    this.el.bal.addEventListener('click', () => this.openApp('bank'));
    this.tabs = q('.ph-tabs');
    if (!TOUCH) {
      this.shellKeys = new ShellKeys(this);
      const nav = this.trayNav = document.createElement('span');
      nav.hidden = true;
      nav.className = 'ph-note-nav';
      nav.innerHTML = '<button type="button" aria-label="Previous notification">' + icon('chevron-left', 'sm') + '</button><button type="button" aria-label="Next notification">' + icon('chevron-right', 'sm') + '</button>';
      q('.ph-tray-body .ui-h').append(nav);
      nav.firstElementChild.onclick = () => this.shellKeys.move(-1);
      nav.lastElementChild.onclick = () => this.shellKeys.move(1);
    }
    this.tabs.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]');
      if (t && t.dataset.tab !== this.app) this.openApp(t.dataset.tab);
    });
    const sync = () => {
      this.el.bal.querySelector('b').textContent = money(shownBalance());
      this.spark();
    };
    onBalance((cents, was) => {
      this.trend = [...this.trend, cents].slice(-TREND);
      sync();
      const gain = cents - was;
      const d = this.el.bal.querySelector('i');
      d.textContent = (gain > 0 ? '+' : '−') + money(Math.abs(gain));
      d.className = gain > 0 ? 'up' : 'down';
      void d.offsetWidth;
      d.classList.add('on');
    });
    sync();
    for (const v of views) this.body.append(v);
    this.homebar.addEventListener('click', () => (this.direct ? this.ctx.putAway() : this.home()));
    q('.ph-up').addEventListener('click', () => this.up());
    new MutationObserver(() => this.crumb()).observe(this.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    this.el.inbox.addEventListener('click', () => this.drag.moved || this.openTray(!this.trayOn));
    this.el.net.addEventListener('click', () => {
      if (this.drag.moved || !['home', 'app'].includes(this.screen) || this.app === 'near') return;
      if (this.trayOn) this.openTray(false);
      this.openApp('near');
    });
    this.el.notes.addEventListener('click', (e) => {
      const n = this.notes[e.target.closest('[data-note]')?.dataset.note], act = e.target.closest('[data-i]');
      if (!n || this.drag.moved) return;
      this.pending = null;
      if (act) this.ctx.answer?.(n, +act.dataset.i);
      else if (n.open) this.openApp(...n.open);
    });
    this.el.banner.addEventListener('click', (e) => {
      const n = this.bannerNote;
      if (!n?.open || this.drag.moved || e.target.closest('.note-acts')) return;
      this.pending = null;
      this.el.banner.hidden = true;
      this.openApp(...n.open);
    });
    this.grip.addEventListener('click', () => this.drag.moved || this.openTray(false));
    this.drag = {};
    for (const el of [q('.ph-bar'), this.tray]) el.addEventListener('pointerdown', (e) => this.pull(e));
    q('.ph-home').addEventListener('click', (e) => {
      const b = e.target.closest('[data-open]');
      if (b && !this.swiped) this.openApp(b.dataset.open);
    });
    this.pager.addEventListener('scroll', () => this.dotsAt());
    this.pager.addEventListener('pointerdown', (e) => this.swipe(e));
    new ResizeObserver(() => this.screen === 'home' && this.layout()).observe(this.pager);
    this.device.addEventListener('click', (e) => {
      e.target.closest('button')?.blur();
      const b = e.target.closest('[data-go]');
      if (b) return this.go(b.dataset.go);
      if (this.screen === 'lock') this.go('play');
    });
    this.device.addEventListener('scroll', () => this.scrolled(), true);
    addEventListener('keydown', (e) => this.onboardKey(e));
    this.device.addEventListener('change', (e) => { if (['SELECT'].includes(e.target.tagName) || ['checkbox', 'range'].includes(e.target.type)) e.target.blur(); });
    refreshKeys(this.root);
    this.setStatus(this.status, false);
    this.renderNotes();
    const vv = window.visualViewport;
    const fit = () => {
      this.root.style.setProperty('--vvh', vv.height + 'px');
      this.root.style.setProperty('--vvt', vv.offsetTop + 'px');
    };
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    if (vv) fit();
    this.k = 1;
    const css = getComputedStyle(document.documentElement), px = (v) => parseFloat(css.getPropertyValue(v));
    const [w, h, gap, edge] = ['--ui-phone-w', '--ui-phone-h', '--ui-s7', '--ui-s4'].map(px);
    const scale = () => {
      this.k = Math.min(1, Math.max(MIN_SCALE, (innerHeight - gap) / h), (innerWidth - edge) / w);
      this.root.style.setProperty('--ph-k', this.k.toFixed(3));
    };
    addEventListener('resize', scale);
    scale();
    for (const [id, h] of Object.entries(HOSTS)) this.addApp({ id, name: h.name, icon: ICONS[id], tabs: h.tabs });
  }

  /** The top-left back: up one level inside an app that has sub-pages (its up() names the parent), else home. */
  up() {
    if (this.screen !== 'app') return;
    const app = this.apps.get(this.app);
    if (app?.back?.()) return this.crumb();
    if (this.apps.has(PARENT[this.app])) return this.openApp(PARENT[this.app]);
    this.home();
  }

  crumb() {
    const app = this.screen === 'app' && this.apps.get(this.app);
    const inner = app && app.up?.(), parent = this.apps.get(PARENT[this.app]);
    const label = inner || parent?.name || 'Home';
    this.escGoesUp = !!(inner && app.back) || (!this.direct && !parent);
    if (this.upLabel.textContent !== label) {
      this.upLabel.textContent = label;
      this.shellKeys?.invalidate();
    }
  }

  addApp(app) {
    const el = this.body.querySelector(':scope > [data-app="' + app.id + '"]') || document.createElement('div');
    el.dataset.app = app.id;
    el.classList.add('ph-view');
    el.hidden = true;
    this.body.append(el);
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.hidden = true;
    tile.className = 'ph-tile';
    tile.dataset.open = app.id;
    tile.title = app.name;
    tile.innerHTML = '<i style="' + (app.color ? '--c:' + app.color + ';color:' + glyphInk(app.color) : '--c:var(--ui-app-' + app.id + ');color:var(--ui-app-' + app.id + '-ink, var(--ui-white))') + '">' + app.icon + '</i><span>' + esc(app.name) + '</span>';
    this.order.push(app.id);
    this.apps.set(app.id, { ...app, el, tile, shown: !app.hidden && !EARNED.includes(app.id) });
    this.tileAll();
    app.render?.(el, this);
    if (this.screen === 'home') this.layout();
  }

  /** Makes an app available to this account or not (an app only some accounts get), leaving it if it was open. Its tile follows homeplan.js. */
  showApp(id, on) {
    const app = this.apps.get(id);
    if (!app || app.shown === !!on) return;
    app.shown = !!on;
    this.tileAll();
    this.apps.get(PARENT[id])?.children?.();
    if (!on && this.app === id) this.home();
    if (this.screen === 'home') this.layout();
  }

  /** Whether an app is available to this account now, wherever its entry point lives. */
  shown(id) {
    return !!this.apps.get(id)?.shown;
  }

  /** The registered app whose tabs hold id (People holds Friends, Nearby and Party), or null. */
  hostOf(id) {
    for (const [h, { tabs }] of Object.entries(HOSTS)) if (tabs.includes(id)) return this.apps.get(h) || null;
    return null;
  }

  tileAll() {
    for (const [id, a] of this.apps) a.tile.hidden = !a.shown || NO_TILE.includes(id) || id in PARENT || !!this.hostOf(id);
  }

  /** The balance widget's line under the amount (the Bank's waiting or latest transfer). */
  balanceNote(text) {
    const s = this.el.bal.querySelector('span');
    if (s.textContent !== text) s.textContent = text;
  }

  /** Moves an app's tile to the end of the home screen order. */
  moveApp(id) {
    this.order = [...this.order.filter((x) => x !== id), id];
    if (this.screen === 'home') this.layout();
  }

  /** Keep a full app row on page one; the widgets get their own page if they can't share it. */
  layout() {
    for (const id of DOCK) {
      const t = this.apps.get(id)?.tile;
      if (t) this.dock.append(t);
    }
    const rank = (id) => (HOME.includes(id) ? HOME.indexOf(id) : HOME.length);
    const tiles = this.order.filter((id) => !DOCK.includes(id)).sort((a, b) => rank(a) - rank(b)).map((id) => this.apps.get(id).tile).filter((t) => !t.hidden);
    const page = (...items) => {
      const p = document.createElement('div');
      p.className = 'ph-page';
      p.append(...items);
      this.pager.append(p);
    };
    const grid = (items) => {
      const g = document.createElement('div');
      g.className = 'ph-grid';
      g.append(...items);
      return g;
    };
    const keep = this.page;
    this.pager.replaceChildren();
    const first = grid(tiles.slice(0, 1));
    page(this.widgets, first);
    if (tiles.length) {
      const h = this.pager.clientHeight;
      const gap = parseFloat(getComputedStyle(first).rowGap) || 0, row = tiles[0].offsetHeight;
      const fits = (top) => COLS * Math.floor((h - top + gap) / (row + gap));
      const full = h ? Math.max(COLS, fits(0)) : 20;
      const shared = h ? Math.max(0, fits(first.offsetTop)) : 8;
      const count = shared || full;
      first.append(...tiles.slice(1, count));
      for (let i = count; i < tiles.length; i += full) page(grid(tiles.slice(i, i + full)));
      if (!shared) page(this.widgets);
    }
    const n = this.pager.children.length;
    this.dots.innerHTML = n > 1 ? '<i></i>'.repeat(n) : '';
    this.turn(Math.min(keep, n - 1), true);
  }

  /** Shows home page i. */
  turn(i, instant) {
    const n = this.pager.children.length;
    this.page = Math.max(0, Math.min(n - 1, i));
    this.pager.scrollTo({ left: this.page * this.pager.clientWidth, behavior: instant ? 'instant' : 'smooth' });
    this.dotsAt(this.page);
  }

  dotsAt(i = Math.round(this.pager.scrollLeft / (this.pager.clientWidth || 1))) {
    if (this.swiping) return;
    this.page = i;
    this.shellKeys?.invalidate();
    [...this.dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
  }

  /** Mouse drag between home pages (touch swipes natively, with scroll snap). */
  swipe(e) {
    if (e.pointerType !== 'mouse' || e.button || this.pager.children.length < 2) return;
    const x0 = e.clientX, left = this.pager.scrollLeft, w = this.pager.clientWidth;
    let dx = 0;
    this.swiped = false;
    const move = (ev) => {
      dx = (ev.clientX - x0) / this.k;
      if (!this.swiping && Math.abs(dx) < 6) return;
      this.swiping = this.swiped = true;
      this.pager.classList.add('drag');
      this.pager.scrollLeft = left - dx;
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      if (!this.swiping) return;
      this.swiping = false;
      this.pager.classList.remove('drag');
      this.turn(Math.round(left / w) + (Math.abs(dx) > w / 5 ? -Math.sign(dx) : 0));
      setTimeout(() => { this.swiped = false; });
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }

  /** Drags the notification tray down from the status bar, or back up. */
  pull(e) {
    if (!['home', 'app'].includes(this.screen) || e.button) return;
    const h = this.tray.offsetHeight || 1, y0 = e.clientY, base = this.trayOn ? h : 0;
    let y = base;
    this.drag = { moved: false };
    const move = (ev) => {
      const dy = (ev.clientY - y0) / this.k;
      if (!this.drag.moved && Math.abs(dy) < 6) return;
      this.drag.moved = true;
      y = Math.max(0, Math.min(h, base + dy));
      this.tray.classList.add('drag');
      this.tray.style.transform = 'translateY(' + (y - h) + 'px)';
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      if (!this.drag.moved) return;
      this.tray.classList.remove('drag');
      this.tray.style.transform = '';
      this.openTray(this.trayOn ? y > h * 0.75 : y > h * 0.25);
      setTimeout(() => { this.drag = {}; });
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  /** Opens or closes the notification tray; opening it reads everything in it. */
  openTray(on) {
    this.trayOn = on;
    this.shellKeys?.invalidate();
    this.tray.classList.toggle('open', on);
    this.device.classList.toggle('tray', on);
    if (!on) return;
    this.fresh = false;
    this.el.inbox.classList.remove('unread');
    this.renderNotes();
    this.seen();
  }

  show(screen) {
    this.screen = screen;
    this.device.dataset.screen = screen;
    for (const s of this.device.querySelectorAll('[data-screen]')) s.hidden = s.dataset.screen !== screen;
    if (screen === 'home') this.layout();
    this.scrolled();
  }

  /** Shows the top blur while the current screen's content is scrolled under the status bar or app header. */
  scrolled() {
    const s = { onboard: this.onboardEl, app: this.body }[this.screen];
    this.device.classList.toggle('scrolled', !!s && s.scrollTop > 0);
  }

  /** direct: opened straight from the game (Esc opens Settings this way), so Esc and the home bar put the phone away instead of going home. */
  openApp(id, topic, direct = false) {
    let app = this.apps.get(id);
    if (app?.tabs) {
      id = app.tabs.includes(topic) && this.apps.has(topic) ? topic : [app.last, ...app.tabs].find((t) => this.apps.has(t));
      topic = undefined;
      app = this.apps.get(id);
    }
    if (!app) return;
    const host = this.hostOf(id);
    this.leave();
    this.app = id;
    this.direct = direct;
    this.title.textContent = host ? host.name : app.name;
    this.tabs.hidden = !host;
    if (host) {
      host.last = id;
      this.drawTabs();
    }
    this.device.dataset.app = id;
    app.el.hidden = false;
    this.show('app');
    this.body.scrollTop = 0;
    this.scrolled();
    app.onOpen?.(topic);
    this.crumb();
  }

  leave() {
    this.shellKeys?.invalidate();
    if (this.trayOn) this.openTray(false);
    if (this.screen === 'onboard') this.lend(false);
    const app = this.apps.get(this.app);
    this.app = null;
    this.direct = false;
    this.shortcutMode = null;
    delete document.body.dataset.phoneKeys;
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

  /** named: the shell already took the name, so the first step only offers Customize or Quick start. */
  onboard(named = false) {
    this.nameOnly = false;
    this.identityDraft = { standing: null, program: null };
    this.named = this.given = named;
    this.leave();
    this.show('onboard');
    this.renderStep(0);
  }

  /** Asks a returning player who has no name of their own for one, then goes back to the lock screen. */
  askName() {
    this.nameOnly = true;
    this.given = false;
    this.leave();
    this.show('onboard');
    this.renderStep(0);
  }

  get risen() {
    return this.root.classList.contains('risen');
  }

  /** Brings the phone up in the player's hand: for a new player's onboarding while the warm-up still runs, else once the game is ready to play. */
  rise() {
    this.dress();
    this.root.classList.add('risen');
    if (this.screen === 'onboard') this.renderStep(this.step);
  }

  dress() {
    const look = this.ctx.look?.();
    if (look) dressHand(this.root, look);
  }

  badge(id, on) {
    const app = this.apps.get(id);
    if (!app) return;
    app.tile.classList.toggle('badge', on);
    const host = this.hostOf(id);
    if (host) {
      host.tile.classList.toggle('badge', host.tabs.some((t) => this.apps.get(t)?.tile.classList.contains('badge')));
      if (this.hostOf(this.app) === host) this.drawTabs();
    }
    if (id === 'bank') this.el.bal.classList.toggle('badge', on);
  }

  /** The open host's tab strip: one tab per registered member, the open one on, a dot on any with a badge. */
  drawTabs() {
    const host = this.hostOf(this.app);
    if (!host) return;
    this.shellKeys?.invalidate();
    this.tabs.innerHTML = host.tabs.filter((t) => this.apps.has(t)).map((t) => {
      const a = this.apps.get(t);
      return '<button type="button" role="tab" data-tab="' + t + '" aria-selected="' + (t === this.app) + '"' + (t === this.app ? ' class="on"' : '') + '>' + esc(a.name) + (a.tile.classList.contains('badge') ? '<i class="ph-tab-dot" aria-label="New"></i>' : '') + '</button>';
    }).join('');
  }

  shortcutsAvailable() {
    return !this.drag.moved && K.live('weapon1') && !this.ctx.shortcutBusy?.();
  }

  syncShortcuts(escOwner) {
    if (TOUCH) return;
    if (this.screen === 'onboard' || this.screen === 'lock') return this.shellKeys.syncIntro(escOwner);
    if (this.screen !== 'app' && this.screen !== 'home') return;
    const focus = document.activeElement;
    const foreground = document.hasFocus() && !focus?.isContentEditable && !focus?.matches('input, textarea, select');
    const up = foreground && this.escGoesUp && !this.trayOn && !this.drag.moved && ownsEsc(escOwner);
    if (this.upEsc.hidden === up) this.upEsc.hidden = !up;
    const app = this.apps.get(this.app);
    const selected = !this.trayOn && app?.shortcutSelection?.();
    const armed = armedButton();
    let mode = 'off';
    if (foreground && this.shortcutsAvailable() && ownsEsc(escOwner, armed && armEsc)) {
      const free = focus === document.body || focus === selected;
      if (!armed) mode = free ? 'app' : 'focus';
      else if (free || focus === armed) mode = 'armed';
    }
    this.shellKeys.sync(escOwner, mode, selected);
    if (this.trayOn) mode = 'off';
    if (this.shortcutMode === mode) return;
    this.shortcutMode = document.body.dataset.phoneKeys = mode;
    if (mode !== 'off' && app?.shortcutRoot) refreshShortcuts(app.shortcutRoot());
  }

  preventButtonRepeat(e) {
    if (!e.repeat || norm(e.code) !== 'Enter' || !this.root.contains(e.target.closest?.('button'))) return false;
    e.preventDefault();
    return true;
  }

  onKey(e, escOwner) {
    if (this.preventButtonRepeat(e)) return true;
    if (TOUCH && this.screen === 'home' && !this.trayOn && ['ArrowLeft', 'ArrowRight'].includes(e.code) && this.pager.children.length > 1) {
      this.turn(this.page + (e.code === 'ArrowRight' ? 1 : -1));
      return true;
    }
    const app = this.apps.get(this.app);
    if ((!this.trayOn || TOUCH) && app?.onKey?.(e)) return true;
    if (!escOwner || TOUCH || !['app', 'home'].includes(this.screen) || !this.shortcutsAvailable()) return false;
    this.syncShortcuts(escOwner);
    const selected = !this.trayOn && app?.shortcutSelection?.();
    if (!this.trayOn && app?.shortcutRoot) {
      const root = app.shortcutRoot(e);
      if (!root) return false;
      if (app.onShortcut?.(e, escOwner, selected) || pressShortcut(e, root, escOwner, selected)) return true;
    }
    return this.shellKeys.key(e, escOwner, selected);
  }

  back() {
    if (this.trayOn) {
      this.openTray(false);
      return true;
    }
    if (this.screen === 'onboard') {
      if (this.step && this.root.classList.contains('risen')) this.go('back');
      return true;
    }
    if (this.screen !== 'app') return false;
    if (this.apps.get(this.app)?.back?.()) {
      this.crumb();
      return true;
    }
    if (this.direct) return false;
    this.home();
    return true;
  }

  onClose() {
    this.leave();
  }

  setStatus(text, ready) {
    this.shellKeys?.invalidate();
    this.status = text;
    this.ready = ready;
    this.device.classList.toggle('loading', !ready);
    this.el.play.textContent = ready ? (TOUCH ? 'Tap to play' : 'Click to play') : this.waiting ? 'Starting…' : text;
    if (!ready || !this.waiting) return;
    this.waiting = false;
    this.ctx.play();
  }

  /** time: the clock label; w: weatherAt() now; online: players online or ''; hour: the game hour shown. */
  setClock(time, w, online, hour) {
    const short = time.replace(/\s?[AP]M$/i, ''), now = serverClock.now();
    this.el.time.textContent = short;
    this.el.clock.textContent = short;
    this.el.date.textContent = dateLabel(now);
    this.el.weather.textContent = w.label + ' · ' + w.temp + '°C';
    this.el.online.textContent = online ? online + ' online' : '';
    if (this.el.net.hidden !== !online) this.shellKeys?.invalidate();
    this.el.net.hidden = !online;
    const tide = tideState(now);
    if (this.tideKey !== tide) {
      this.tideKey = tide;
      this.el.tide.hidden = !tide;
      this.el.tide.title = tide ? (tide === 'high' ? 'High tide' : 'Low tide') : '';
      this.el.tide.innerHTML = tide ? icon('waves', 'sm') + icon(tide === 'high' ? 'arrow-up' : 'arrow-down', 'sm') : '';
    }
    this.el.net.lastChild.textContent = online ? Number(online).toLocaleString('en-US') : '';
    const night = hour < 6 || hour >= 20, sky = night && ['clear', 'cloudy'].includes(w.kind) ? 'night' : w.event === 'storm' ? 'storm' : w.kind;
    const wx = this.el.wx, key = sky + '|' + w.temp + '|' + w.label + '|' + gameAt(now).day;
    if (this.wxKey !== key) {
      this.wxKey = key;
      const start = now - (gameAt(now).hour / 24) * DAY_MS, temps = Array.from({ length: 24 }, (_, h) => weatherAt(start + (h * DAY_MS) / 24).temp);
      wx.dataset.sky = sky;
      wx.querySelector('.ph-wx-icon').innerHTML = icon(sky === 'night' ? (w.kind === 'clear' ? 'moon-star' : 'cloud-moon') : SKY[sky] || 'cloud', 'xxl');
      wx.querySelector('.ph-wx-temp').textContent = w.temp + '°';
      wx.querySelector('.ph-wx-label').textContent = w.label;
      wx.querySelector('.ph-wx-range').textContent = 'H:' + Math.max(...temps) + '° L:' + Math.min(...temps) + '°';
    }
    if (this.trayOn) this.renderNotes();
  }

  /** Draws the wallet widget's sparkline of the balance over its last few changes. */
  spark() {
    const v = this.trend.length > 1 ? this.trend : [this.trend[0], this.trend[0]];
    const lo = Math.min(...v), span = Math.max(...v) - lo;
    const pts = v.map((c, i) => ((i / (v.length - 1)) * 100).toFixed(1) + ' ' + (span ? 30 - ((c - lo) / span) * 26 : 18).toFixed(1));
    const svg = this.el.bal.querySelector('.ph-spark');
    svg.querySelector('.line').setAttribute('d', 'M' + pts.join('L'));
    svg.querySelector('.area').setAttribute('d', 'M' + pts.join('L') + 'L100 32L0 32Z');
  }

  /**
   * Adds a line to the notification tray and buzzes (or bounces a banner while the phone is out). note is text or
   * { icon, label, gain }, or { icon, from, text, open: [app, topic] } for a message the player can tap to open that
   * app; one that arrives while the phone is away also opens on the next plain phone open within FOLLOW_MS. A note
   * with acts (ui/notices.js) shows them as buttons on its tray row and banner until it is answered or stale.
   */
  notify(note, buzz = true) {
    const n = typeof note === 'string' ? { icon: 'bell', label: note } : note;
    n.at = Date.now();
    this.notes.unshift(n);
    if (n.open && !this.ctx.isOut()) this.pending = { open: n.open, until: Date.now() + FOLLOW_MS };
    this.notes.length = Math.min(this.notes.length, NOTES);
    this.renderNotes();
    if (!buzz) return;
    if (n.social) this.ctx.noted?.();
    if (this.trayOn) return;
    this.el.inbox.classList.add('unread');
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
    const b = this.el.banner, hide = () => { b.hidden = true; };
    const text = esc(n.label ?? n.from + ': ' + n.text);
    b.innerHTML = icon(n.icon, 'sm') + (!TOUCH && n.open ? '<button type="button" class="ph-banner-open">' + text + '</button>' : '<span>' + text + '</span>') + (n.gain ? '<b>+' + money(n.gain) + '</b>' : '');
    const acts = !!n.acts && !!this.ctx.attach;
    if (acts) this.ctx.attach(b, n, hide);
    this.bannerNote = n;
    this.bannerAt = performance.now();
    b.hidden = false;
    b.classList.remove('in');
    b.classList.toggle('act', acts);
    void b.offsetWidth;
    b.classList.add('in');
    autoclose(b, acts ? BANNER_ACT_MS : BANNER_MS, hide);
  }

  seen() {
    this.unread = 0;
    this.ctx.buzz(0);
  }

  renderNotes() {
    this.shellKeys?.invalidate();
    const now = Date.now();
    this.el.empty.hidden = this.notes.length > 0;
    this.el.notes.hidden = !this.notes.length;
    const acts = (n) => (!n.acts || n.done || n.stale?.() ? '' : '<span class="note-acts' + (n.ask ? ' ask' : '') + '">' + n.acts.map((a, i) => '<button type="button" class="ui-btn sm note-act ' + (i || n.ask ? 'ghost' : 'primary') + '" data-i="' + i + '">' + esc(a.label) + '</button>').join('') + '</span>');
    this.el.notes.innerHTML = this.notes.map((n, i) => {
      const label = '<b>' + esc(n.label ?? n.from) + '</b>' + (n.text ? '<p>' + esc(n.text) + '</p>' : '') + '<small>' + ago(now - n.at) + '</small>';
      const body = !TOUCH && n.open ? '<button type="button" class="ph-note-open">' + label + '</button>' : '<span>' + label + '</span>';
      return '<li class="ui-row' + (n.ask && !n.done ? ' ask' : '') + '"' + (n.open || n.acts ? ' data-note="' + i + '"' : '') + '><span class="ui-item-icon">' + icon(n.icon) + '</span>' + body + (n.gain ? '<em>+' + money(n.gain) + '</em>' : '') + acts(n) + '</li>';
    }).join('');
  }

  /** Opens a pending tappable notification (notify) if one is still fresh; true when it did. */
  follow() {
    const p = this.pending;
    this.pending = null;
    if (!p || Date.now() > p.until) return false;
    this.openApp(...p.open);
    return true;
  }

  go(what) {
    if (what === 'next') return this.next();
    if (what === 'quick') return this.quick();
    if (what === 'back') return this.renderStep(this.step - 1);
    if (this.ready) return this.ctx.play();
    this.waiting = true;
    this.setStatus(this.status, false);
    if (this.screen !== 'onboard') return;
    for (const b of this.onboardEl.querySelectorAll('.ph-go')) b.textContent = 'Starting…';
    if (!this.onboardEl.querySelector('.ph-wait')) this.onboardEl.querySelector('.ph-form')?.insertAdjacentHTML('beforeend', '<div class="ph-wait"><i></i></div>');
  }

  /** Leaves the current onboarding step forward once its pick is kept: the name must be typed and accepted, and fun mode is saved. */
  async next() {
    const at = this.step;
    if (at === 0 && !(await this.commitName(true))) return;
    if (this.step !== at || this.screen !== 'onboard') return;
    if (at === 0 && this.nameOnly) {
      this.nameOnly = false;
      return this.lockscreen();
    }
    if (at === FUN_STEP) {
      this.ctx.setFun(this.fun);
      if (this.fp !== null) this.ctx.setPov(this.fp);
    }
    if (at === STEPS - 1) {
      this.ctx.onboardPath?.('custom');
      return this.go('play');
    }
    this.renderStep(at + 1);
  }

  /** Quick start: keeps the name, wears a random starter look and the default movement settings, and spawns; pressed again while the game still loads, it keeps the first look. */
  async quick() {
    if (this.waiting || this.step !== 0 || this.nameOnly || !(await this.commitName(true)) || this.waiting || this.step !== 0 || this.screen !== 'onboard') return;
    this.identityDraft = { standing: null, program: null };
    this.ctx.dressRandom();
    this.ctx.setFun(this.fun);
    this.ctx.onboardPath?.('quick');
    this.go('play');
  }

  async saveStarterIdentity() {
    const draft = this.identityDraft;
    this.identityDraft = null;
    if (!draft?.standing && !draft?.program && !draft?.pronouns) return;
    const r = await campusIdentity({ ...draft, revision: 0 });
    if (!r?.ok) this.notify({ icon: 'pencil', label: 'Campus identity not saved', text: 'Choose your tags in My profile.', open: ['me'] });
  }

  /** Commits the onboarding's name field (on blur and before Next); resolves false, with the reason in the hint, when it is refused or, with required, empty. */
  commitName(required = false) {
    const input = this.onboardEl.querySelector('.ph-input'), hint = this.onboardEl.querySelector('.ph-hint');
    const v = input?.value.trim();
    if (!input) return Promise.resolve(true);
    if (!v || placeholderName(v)) {
      hint.textContent = v ? nameError({ error: 'name_blocked' }) : required ? 'Type a name to continue' : '';
      hint.classList.toggle('bad', !!v || required);
      if (required && !TOUCH) input.focus();
      return Promise.resolve(false);
    }
    if (this.named && v === this.ctx.name()) return Promise.resolve(true);
    if (this.naming?.v !== v) {
      const p = this.ctx.rename(v).then((r) => {
        if (this.naming === p) this.naming = null;
        if (r.ok) this.named = true;
        hint.textContent = r.ok ? '' : nameError(r);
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
    this.dress();
  }

  /** Enter goes forward and Esc goes back through the onboarding, once the phone is up. */
  onboardKey(e) {
    if (this.preventButtonRepeat(e)) return;
    introKey(this, e);
  }

  renderStep(i) {
    this.lend(false);
    this.step = i = Math.max(0, Math.min(i, STEPS - 1));
    const name = esc(this.ctx.name());
    const hero = (small, h) => '<div class="ph-hero">' + (small ? '<small>' + small + '</small>' : '') + '<h2>' + h + '</h2></div>';
    const last = i === STEPS - 1, label = last ? 'Join' : 'Next';
    const nav = '<div class="ph-nav"><button type="button" class="ph-back" data-go="back">' + icon('chevron-left') + 'Back</button>'
      + '<button type="button" class="ph-go" data-go="next">' + label + (last ? '' : icon('chevron-right')) + '</button></div>'
      + '<div class="ph-dots">' + Array.from({ length: STEPS - 1 }, (_, k) => '<i' + (k === i - 1 ? ' class="on"' : '') + '></i>').join('') + '</div>';
    const choose = this.nameOnly
      ? '<div class="ph-nav"><button type="button" class="ph-go" data-go="next">Continue</button></div>'
      : '<div class="ph-nav ph-choose"><button type="button" class="ph-back" data-go="next">Customize</button><button type="button" class="ph-go" data-go="quick">Quick start</button></div>';
    const list = (rows) => '<ul class="ph-keylist">' + rows.map(([l, k]) => '<li><span>' + l + '</span><span>' + k + '</span></li>').join('') + '</ul>';
    const kbd = (...acts) => acts.map((a) => '<kbd data-act="' + a + '"></kbd>').join('');
    const controls = TOUCH
      ? [['Move', 'Left stick'], ['Look', 'Drag on the right'], ['Jump', 'Jump button'], ['Use', 'Action button']]
      : [['Move', kbd('forward', 'left', 'back', 'right')], ['Look', 'Mouse'], ['Jump', kbd('jump')], ['Use', kbd('interact')], ['Phone', kbd('phone')], ['Map', kbd('map')]];
    const steps = [
      () => this.given ? hero('Welcome to ' + esc(this.ctx.place), name) + '<div class="ph-form">' + choose + '</div>' : hero(this.nameOnly ? 'Welcome back' : 'Welcome to ' + esc(this.ctx.place), 'What should people call you?') +
        '<div class="ph-form"><label class="ph-field">' + icon('pencil', 'ph-pencil') + '<input class="ph-input" maxlength="18" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" placeholder="Your name" aria-label="Your name" value="' + (this.named ? name : '') + '"></label>' +
        '<p class="ph-hint" aria-live="polite"></p>' + choose + '</div>',
      () => hero('', 'Pick your look') + '<div class="ph-look-slot"></div><div class="ph-form">' + nav + '</div>',
      () => hero(TOUCH ? 'Touch' : 'Keyboard and mouse', 'Controls') + '<div class="ph-form">' + list(controls) + nav + '</div>',
      () => hero('Movement', 'Fun mode and view') + '<div class="ph-form"><div class="ph-keylist"><label class="ph-switch"><span>Web sling and double jump</span>' + (TOUCH ? '' : '<kbd class="ui-key sm">Space</kbd>') + '<input type="checkbox" class="ui-switch"' + (this.fun ? ' checked' : '') + '></label>'
        + '<div class="ph-switch"><span>View</span><div class="ui-seg ph-pov" role="group" aria-label="Default view">' + [[false, 'Third person'], [true, 'First person']].map(([v, l]) => '<button type="button" data-fp="' + v + '"' + (v === (this.fp ?? this.ctx.pov()) ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</div></div></div>' +
        '<p class="ph-note">' + (TOUCH ? 'Turn fun mode on or off later in Settings.' : 'Switch later with ' + kbd('fun') + ' and ' + kbd('view') + '.') + '</p>' + nav + '</div>',
      () => hero('All set', 'See you on campus, ' + name + '.') + '<div class="ph-form">' + identityFields(this.identityDraft || {}) + nav + '</div>',
    ];
    this.onboardEl.innerHTML = steps[i]();
    this.onboardEl.dataset.step = i;
    this.onboardEl.scrollTop = 0;
    mountProgramPicker(this.onboardEl);
    for (const field of this.onboardEl.querySelectorAll('[data-identity]')) field.addEventListener('change', () => {
      this.identityDraft[field.dataset.identity] = (field.dataset.value ?? field.value) || null;
    });
    this.onboardEl.querySelector('.ph-switch input')?.addEventListener('change', (e) => { this.fun = e.target.checked; });
    this.onboardEl.querySelector('.ph-pov')?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.fp = b.dataset.fp === 'true';
      for (const x of b.parentElement.children) x.classList.toggle('on', x === b);
    });
    const input = this.onboardEl.querySelector('.ph-input');
    if (input) {
      input.addEventListener('blur', () => this.commitName());
      const gate = () => { const off = !input.value.trim(); for (const b of this.onboardEl.querySelectorAll('.ph-nav button[data-go="next"], .ph-nav button[data-go="quick"]')) b.disabled = off; };
      gate();
      input.addEventListener('input', () => {
        gate();
        this.shellKeys?.invalidate();
        const hint = this.onboardEl.querySelector('.ph-hint');
        hint.classList.remove('bad');
        hint.textContent = '';
      });
      if (!TOUCH && this.root.classList.contains('risen')) requestAnimationFrame(() => input.focus({ preventScroll: true }));
    }
    if (i === 1) this.lend(true);
    refreshKeys(this.onboardEl);
    this.setStatus(this.status, this.ready);
  }
}
