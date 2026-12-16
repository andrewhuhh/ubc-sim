import { ACTIONS, FIXED, LAYERS, bindings as K, keyName, keyHtml, norm, mouseCode } from '../core/bindings.js';
import { pushEsc, popEsc } from '../core/escape.js';
import { TOUCH } from '../core/quality.js';
import { armedButton, disarm } from './kit/arm.js';
import { icon } from './kit/icons.js';
import { pressShortcut, refreshShortcuts, shortcutAttr } from './kit/shortcut.js';
import { menuKeyAttr } from './phone/menukeys.js';
import { phoneShortcutReserved } from './phone/shortcuts.js';

const BLOCKED = new Set(['Meta']);
const CHOICES = ['weapon1', 'weapon2', 'weapon3', '4', '5', '6'];
const ESC_CAP = TOUCH ? '' : ' data-keycap="Esc"';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

export class ControlsPanel {
  constructor(root) {
    this.root = root;
    this.listen = this.pending = null;
    this.pop = document.createElement('div');
    this.pop.className = 'kb-dim';
    this.pop.hidden = true;
    this.cancel = () => {
      this.listen = this.pending = null;
      this.render();
    };
    this.render();
    K.on(() => this.render());
    root.addEventListener('click', (e) => this.click(e));
    root.addEventListener('pointerdown', () => { this.keyboard = false; });
    this.pop.addEventListener('click', (e) => (e.target === this.pop ? this.cancel() : this.click(e)));
    addEventListener('keydown', (e) => this.key(e), true);
    addEventListener('pointerdown', (e) => {
      if (!this.listen) return;
      const code = mouseCode(e.button);
      if (code) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return this.take(code);
      }
      if (!this.root.contains(e.target)) this.cancel();
    }, true);
  }

  slotEl(at) {
    return at && this.root.querySelector('.kb-slot[data-id="' + at.id + '"][data-slot="' + at.slot + '"]');
  }

  render() {
    if ((this.listen || this.pending) && this.root.contains(armedButton())) disarm();
    const focus = document.activeElement;
    const keep = this.keyboard && focus?.matches('.kb-slot') && this.root.contains(focus) ? { id: focus.dataset.id, slot: focus.dataset.slot } : null;
    const slot = (a, i) => {
      const at = (p) => p?.id === a.id && p.slot === i;
      const code = at(this.pending) ? this.pending.code : K.keys(a.id)[i], on = at(this.listen) || at(this.pending);
      return '<button type="button" class="ui-btn sm kb-slot' + (on ? ' on' : '') + (code ? '' : ' empty') + '" data-id="' + a.id + '" data-slot="' + i + '" title="Click, then press a key or a mouse button. Esc cancels, Backspace clears.">' + (at(this.listen) ? 'Press a key' : code ? keyHtml(code) : 'None') + '</button>';
    };
    this.root.innerHTML = [
      '<p class="kb-help">Click a slot, then press a key. <kbd>Esc</kbd> cancels, <kbd>Bksp</kbd> clears.</p>',
      ...LAYERS.filter((l) => ACTIONS.some((a) => a.layer === l.id)).map((l) => '<h3 class="ui-h" data-layer="' + l.id + '">' + l.label + '</h3><ul class="ui-group keys">' + ACTIONS.filter((a) => a.layer === l.id).map((a) => '<li class="ui-row"><span>' + esc(a.label) + '</span><span class="kb-slots">' + slot(a, 0) + slot(a, 1) + '</span></li>').join('') + '</ul>'),
      '<h3 class="ui-h">Fixed</h3><ul class="ui-group keys">' + FIXED.map(([l, k]) => '<li class="ui-row"><span>' + l + '</span><span><kbd>' + k + '</kbd></span></li>').join('') + '</ul>',
      '<div class="ui-btns kb-foot"><button type="button" class="ui-btn" data-reset' + menuKeyAttr('9') + '>Reset to defaults</button></div>',
      TOUCH ? '' : '<div class="kb-nav"><button type="button" class="ui-btn sm ghost" data-step="-1" aria-label="Previous key"' + menuKeyAttr('BracketLeft') + '>' + icon('arrow-up', 'sm') + '</button>' +
        '<button type="button" class="ui-btn sm ghost" data-step="1" aria-label="Next key"' + menuKeyAttr('BracketRight') + '>' + icon('arrow-down', 'sm') + '</button><span><kbd class="ui-key sm">Enter</kbd>Change</span></div>',
    ].join('');
    this.slotEl(keep)?.focus({ preventScroll: true });
    if (this.listen || this.pending) pushEsc(this.cancel);
    else popEsc(this.cancel);
    this.place();
    if (document.body.dataset.phoneKeys) refreshShortcuts(this.root);
  }

  /** Moves the keyboard selection (focus) to the previous or next slot; Enter then changes it natively. */
  move(delta) {
    if (this.listen || this.pending) return;
    const slots = [...this.root.querySelectorAll('.kb-slot')];
    const at = slots.indexOf(document.activeElement);
    const next = slots[at < 0 ? (delta > 0 ? 0 : slots.length - 1) : (at + delta + slots.length) % slots.length];
    this.keyboard = true;
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
  }

  /** The conflict prompt's own keys: the next free choices for Swap and Use both, never the key being bound. */
  choices(code) {
    return CHOICES.map((a) => shortcutAttr(a, phoneShortcutReserved(a).concat(code))).filter((attr) => attr.includes(' data-keycap=')).slice(0, 2);
  }

  place() {
    const host = this.root.closest('.ph-screen') || document.body, p = this.pending;
    if (this.pop.parentNode !== host) host.append(this.pop);
    this.pop.hidden = !p;
    if (!p) return;
    const layer = ACTIONS.find((a) => a.id === p.id)?.layer;
    const name = (u) => {
      const a = ACTIONS.find((x) => x.id === u);
      return '<b>' + esc(K.label(u).replace(/ \(.*\)$/, '')) + '</b>' + (a.layer === layer ? '' : ' <small>' + esc(LAYERS.find((l) => l.id === a.layer).label) + '</small>');
    };
    const key = '<kbd>' + keyHtml(p.code) + '</kbd>';
    const [swap = '', both = ''] = p.users ? this.choices(p.code) : [];
    this.pop.innerHTML = '<div class="ui-pop" role="dialog">' + (p.users
      ? '<p>' + key + ' is used by ' + p.users.map(name).join(', ') + '</p><div class="ui-btns"><button type="button" class="ui-btn sm primary" data-swap' + swap + '>Swap</button><button type="button" class="ui-btn sm" data-both' + both + '>Use both</button><button type="button" class="ui-btn sm ghost" data-cancel' + ESC_CAP + '>Cancel</button></div>'
      : '<p>' + key + ' can\'t be bound.</p><div class="ui-btns"><button type="button" class="ui-btn sm primary" data-cancel' + ESC_CAP + '>OK</button></div>') + '</div>';
    const card = this.pop.firstChild, slot = this.slotEl(p);
    slot.scrollIntoView({ block: 'nearest' });
    const h = host.getBoundingClientRect(), k = h.width / host.offsetWidth || 1, r = slot.getBoundingClientRect();
    const below = (r.bottom - h.top) / k + 10 + card.offsetHeight < host.clientHeight - 12;
    card.dataset.side = below ? 'bottom' : 'top';
    card.style.top = (below ? (r.bottom - h.top) / k + 10 : (r.top - h.top) / k - 10 - card.offsetHeight) + 'px';
    card.style.setProperty('--x', (r.left + r.width / 2 - h.left) / k - card.offsetLeft + 'px');
  }

  click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.step) return this.move(Number(b.dataset.step));
    if (b.dataset.reset != null) {
      this.listen = this.pending = null;
      K.reset();
      return;
    }
    if (b.dataset.swap != null || b.dataset.both != null) {
      const p = this.pending;
      this.pending = null;
      if (b.dataset.swap != null) K.swap(p.id, p.slot, p.code);
      else K.set(p.id, p.slot, p.code);
      return;
    }
    if (b.dataset.cancel != null) return this.cancel();
    if (!b.dataset.id) return;
    if (this.pending) return;
    this.listen = { id: b.dataset.id, slot: Number(b.dataset.slot) };
    this.pending = null;
    this.render();
  }

  key(e) {
    if (!this.listen) return this.pendingKey(e);
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    const { id, slot } = this.listen;
    if (e.code === 'Backspace') {
      this.listen = null;
      return K.set(id, slot, null);
    }
    const code = norm(e.code);
    if (!code || code === 'Unidentified') return;
    this.take(code);
  }

  pendingKey(e) {
    if (this.pending && !TOUCH && pressShortcut(e, this.pop, this.cancel, this.slotEl(this.pending))) e.stopImmediatePropagation();
  }

  take(code) {
    const { id, slot } = this.listen;
    this.listen = null;
    const users = BLOCKED.has(code) ? null : K.users(code, id);
    if (users && !users.length) return K.set(id, slot, code);
    this.pending = { id, slot, code, users };
    this.render();
  }
}
