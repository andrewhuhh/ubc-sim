import { bindings as K, norm } from '../../core/bindings.js';
import { ownsEsc, WORLD_ESC } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { canShortcut, pressShortcut, setShortcut } from '../kit/shortcut.js';
import { phoneShortcutReserved } from './shortcuts.js';

const TILES = ['weapon1', 'weapon2', 'weapon3', '4', '5', '6', '7', '8', '9', 'BracketLeft', 'BracketRight'];
const DOCK = { settings: 'PageUp', people: 'PageDown' };
const LINK = { map: 'map', camera: 'camera', tips: 'tips' };
const RESERVED = phoneShortcutReserved('');
const PAGE_RESERVED = RESERVED.filter((id) => id !== 'left' && id !== 'right');
const physical = (action) => /^[1-9]$/.test(action) ? ['Digit' + action, 'Numpad' + action] : [action];
const pageFree = (code) => !PAGE_RESERVED.some((id) => K.is(code, id)) && !K.is(code, 'chat') && !K.is(code, 'command');

export class ShellKeys {
  constructor(phone) {
    this.phone = phone;
    this.targets = [];
    this.aliases = [];
    this.dirty = true;
    this.watch = new MutationObserver(() => { this.dirty = true; });
    K.on(() => { this.dirty = true; });
  }

  invalidate() {
    this.dirty = true;
  }

  clear() {
    this.watch.disconnect();
    for (const b of this.targets) setShortcut(b);
    for (const b of this.aliases) setShortcut(b);
    this.targets = [];
    this.aliases = [];
    this.reserved = [];
    this.dirty = false;
  }

  alias(button, action) {
    if (!button || button.disabled || !this.allowed(button)) return;
    this.aliases.push(button);
    if (action === 'Esc' || action === 'Enter') button.dataset.keycap = action;
    else setShortcut(button, action, RESERVED.filter((id) => id !== action));
  }

  bind(button, action) {
    if (!button || !action || button.disabled || !this.allowed(button)) return;
    const reserved = phoneShortcutReserved(action).filter((id) => id !== action);
    setShortcut(button, action, reserved.concat(this.reserved));
    this.targets.push(button);
    if (button.dataset.keycap) this.reserved.push(...physical(action));
  }

  allowed(button) {
    return !this.focus || this.focus === button;
  }

  reserve(root) {
    for (const el of Array.isArray(root) ? root : [root]) {
      if (!el?.isConnected) continue;
      this.watch.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'disabled', 'aria-disabled', 'data-shortcut'] });
      for (const b of el.matches('button') ? [el] : el.querySelectorAll('button[data-shortcut]')) {
        if (!b.dataset.shortcut || b.matches(':disabled') || b.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]')) continue;
        this.reserved.push(...physical(b.dataset.shortcut.split(' ')[0]));
      }
    }
  }

  home() {
    const p = this.phone, page = p.pager.children[p.page];
    if (!page) return;
    let i = 0;
    for (const b of [...page.querySelectorAll('.ph-tile'), ...p.dock.children]) {
      const id = b.dataset.open;
      if (b.hidden || !p.shown(id)) continue;
      if (LINK[id]) this.alias(b, LINK[id]);
      else this.bind(b, DOCK[id] || TILES[i++]);
    }
    if (page.contains(p.el.bal) && p.shown('bank')) this.bind(p.el.bal, 'track');
    if (p.pager.children.length > 1 && !this.focus) {
      p.dots.classList.toggle('prev', pageFree('ArrowLeft'));
      p.dots.classList.toggle('next', pageFree('ArrowRight'));
    }
  }

  app(app) {
    const p = this.phone;
    if (app.shortcutRoot) this.reserve(app.shortcutRoot());
    if (!p.escGoesUp) this.bind(p.upLabel.parentElement, 'BracketLeft');
    if (p.direct) this.alias(p.homebar, 'phone');
    else if (!p.escGoesUp || app.back) this.bind(p.homebar, 'BracketRight');
    else this.alias(p.homebar, 'Esc');
    if (p.tabs.hidden) return;
    for (const b of p.tabs.children) {
      if (b.dataset.tab === p.app) continue;
      if (b.dataset.tab === 'near') this.alias(b, 'players');
      else this.bind(b, b.dataset.tab === 'friends' ? 'PageUp' : 'PageDown');
    }
  }

  tray() {
    const p = this.phone;
    this.alias(p.el.inbox, 'Esc');
    this.alias(p.grip, 'Esc');
    const rows = [...p.el.notes.querySelectorAll('[data-note]')].filter((row) => {
      const note = p.notes[row.dataset.note];
      return !note.done && !note.stale?.() && row.querySelector('button');
    });
    const current = rows.find((row) => p.notes[row.dataset.note] === this.pick) || rows[0];
    const pick = current && p.notes[current.dataset.note];
    if (this.pick !== pick) this.pickedAt = performance.now();
    this.pick = pick;
    this.rows = rows;
    p.trayNav.hidden = rows.length < 2;
    if (!p.trayNav.hidden) {
      this.bind(p.trayNav.firstElementChild, 'BracketLeft');
      this.bind(p.trayNav.lastElementChild, 'BracketRight');
    }
    for (const row of p.el.notes.children) row.classList.toggle('key-row', row === current && rows.length > 1);
    if (!current) return;
    this.bind(current.querySelector('.ph-note-open'), 'track');
    for (const [i, b] of current.querySelectorAll('[data-i]').entries()) this.bind(b, TILES[i]);
  }

  move(delta) {
    const p = this.phone, rows = this.rows;
    if (!rows?.length) return;
    const index = rows.findIndex((row) => p.notes[row.dataset.note] === this.pick);
    const next = rows[(index + delta + rows.length) % rows.length];
    this.pick = p.notes[next.dataset.note];
    this.pickedAt = performance.now();
    this.dirty = true;
    next.scrollIntoView({ block: 'nearest' });
  }

  banner(available) {
    const p = this.phone, note = p.bannerNote;
    if (!note || p.el.banner.hidden) return null;
    const eligible = available && !p.trayOn && !note.done && !note.stale?.();
    const box = p.ctx.bannerActs?.(note, eligible ? this.reserved : null);
    const open = p.el.banner.querySelector('.ph-banner-open');
    if (open && eligible && this.allowed(open)) {
      const reserved = RESERVED.concat(this.reserved);
      if (open.dataset.shortcut !== ['9', ...reserved].join(' ')) setShortcut(open, '9', reserved);
    } else if (open?.dataset.shortcut) setShortcut(open);
    return eligible ? [box, open] : null;
  }

  sync(owner, mode, selected) {
    const p = this.phone, focus = document.activeElement;
    const free = focus === document.body || focus === selected;
    const available = (mode === 'app' || mode === 'focus') && !p.swiping && !p.swiped;
    const current = free ? null : focus;
    const lobby = K.live('ready');
    if (this.dirty || this.focus !== current || this.available !== available || this.lobby !== lobby || this.watch.takeRecords().length || (p.trayOn && this.pick?.stale?.())) {
      this.clear();
      this.focus = current;
      this.lobby = lobby;
      this.available = available;
      p.dots.classList.remove('prev', 'next');
      if (available) {
        if (p.trayOn) this.tray();
        else {
          if (p.screen === 'home') this.home();
          else this.app(p.apps.get(p.app));
          this.bind(p.el.inbox, 'dismiss');
        }
        if (!p.el.net.hidden && p.app !== 'near' && !(p.app === 'tips' && K.bound('players').includes('Tab'))) this.alias(p.el.net, 'players');
      }
    }
    this.bannerRoots = this.banner(available && ownsEsc(owner));
  }

  key(e, owner, selected) {
    const p = this.phone;
    if (!this.available || (p.trayOn && e.timeStamp < this.pickedAt)) return false;
    if (p.screen === 'home' && !p.trayOn && p.pager.children.length > 1 && ['ArrowLeft', 'ArrowRight'].includes(e.code) && pageFree(e.code) && canShortcut(e, p.pager, owner)) {
      p.turn(p.page + (e.code === 'ArrowRight' ? 1 : -1));
      return true;
    }
    return pressShortcut(e, this.targets, owner, selected) || !!this.bannerRoots && e.timeStamp >= p.bannerAt && pressShortcut(e, this.bannerRoots, owner, selected);
  }

  syncIntro(owner) {
    const p = this.phone;
    const focus = document.activeElement;
    const live = p.risen && !p.waiting && document.hasFocus() && ownsEsc(owner);
    if (!this.dirty && this.introLive === live && this.introFocus === focus) return;
    this.clear();
    this.introLive = live;
    this.introFocus = focus;
    this.focus = focus === document.body ? null : focus;
    if (!live) return;
    if (p.screen === 'lock') {
      if (p.ready) this.alias(p.el.play, 'Enter');
      return;
    }
    const nav = p.onboardEl.querySelector('.ph-nav');
    const next = nav.querySelector('.ph-go');
    if (!next.disabled && this.focus?.matches('.ph-input')) {
      this.aliases.push(next);
      next.dataset.keycap = 'Enter';
    } else this.alias(next, 'Enter');
    this.alias(nav.querySelector('[data-go="back"]'), 'Esc');
    if (nav.querySelector('[data-go="quick"]')) this.bind(nav.querySelector('[data-go="next"]'), 'weapon1');
    for (const [i, b] of p.onboardEl.querySelectorAll('[data-fp]').entries()) this.bind(b, TILES[i]);
  }
}

export function introKey(p, e) {
  if (!p.risen || p.root.hidden || p.root.inert || !['lock', 'onboard'].includes(p.screen) || e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || p.waiting) return;
  const owner = p.ctx.escOwner?.() || WORLD_ESC;
  if (!ownsEsc(owner) || !document.hasFocus()) return;
  if (!TOUCH) {
    p.shellKeys.syncIntro(owner);
    if (pressShortcut(e, p.shellKeys.targets, owner)) return;
  }
  if (norm(e.code) !== 'Enter' && e.key !== 'Enter') return;
  if (e.target !== document.activeElement || (e.target !== document.body && !(p.screen === 'onboard' && e.target === p.onboardEl.querySelector('.ph-input')))) return;
  const button = p.screen === 'lock' ? p.ready && !TOUCH && p.el.play : p.onboardEl.querySelector('.ph-nav .ph-go');
  if (!button || button.disabled) return;
  e.preventDefault();
  button.click();
}
