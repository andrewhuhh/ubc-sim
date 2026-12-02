import { ACTIONS, FIXED, bindings as K, keyName, norm } from '../core/bindings.js';
import { pushEsc, popEsc } from '../core/escape.js';

const BLOCKED = new Set(['Ctrl', 'Meta']);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

export class ControlsPanel {
  constructor(root) {
    this.root = root;
    this.listen = null;
    this.cancel = () => {
      this.listen = this.pending = null;
      this.render();
    };
    this.render();
    K.on(() => this.render());
    root.addEventListener('click', (e) => this.click(e));
    addEventListener('keydown', (e) => this.key(e), true);
    addEventListener('pointerdown', (e) => { if (this.listen && !this.root.contains(e.target)) this.cancel(); }, true);
  }

  render() {
    const slot = (a, i) => {
      const code = K.keys(a.id)[i], on = this.listen?.id === a.id && this.listen.slot === i;
      return '<button type="button" class="ui-btn sm kb-slot' + (on ? ' on' : '') + (code ? '' : ' empty') + '" data-id="' + a.id + '" data-slot="' + i + '" title="Click, then press a key. Esc cancels, Backspace clears.">' + (on ? 'Press a key' : code ? esc(keyName(code)) : 'None') + '</button>';
    };
    const groups = [...new Set(ACTIONS.map((a) => a.group))];
    this.root.innerHTML = [
      '<p class="kb-help">Click a slot and press a key. <kbd>Esc</kbd> cancels, <kbd>Bksp</kbd> clears. Each action takes two keys.</p>',
      '<div class="kb-warn ui-card" hidden></div>',
      ...groups.map((g) => '<h3 class="ui-h">' + g + '</h3><ul class="ui-group keys">' + ACTIONS.filter((a) => a.group === g).map((a) => '<li class="ui-row"><span>' + esc(a.label) + '</span><span class="kb-slots">' + slot(a, 0) + slot(a, 1) + '</span></li>').join('') + '</ul>'),
      '<h3 class="ui-h">Fixed</h3><ul class="ui-group keys">' + FIXED.map(([l, k]) => '<li class="ui-row"><span>' + l + '</span><span><kbd>' + k + '</kbd></span></li>').join('') + '</ul>',
      '<div class="ui-btns kb-foot"><button type="button" class="ui-btn" data-reset>Reset to defaults</button></div>',
    ].join('');
    this.warn = this.root.querySelector('.kb-warn');
    if (this.listen || this.pending) pushEsc(this.cancel);
    else popEsc(this.cancel);
  }

  click(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.reset != null) {
      this.listen = null;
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
    this.listen = { id: b.dataset.id, slot: Number(b.dataset.slot) };
    this.pending = null;
    this.render();
  }

  key(e) {
    if (!this.listen) return;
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
    this.listen = null;
    if (BLOCKED.has(code)) {
      this.render();
      return this.say('Ctrl and Cmd cannot be bound, because browser shortcuts like Ctrl+W would close the tab.');
    }
    const users = K.users(code, id);
    if (!users.length) return K.set(id, slot, code);
    this.pending = { id, slot, code };
    this.render();
    this.say('<kbd>' + esc(keyName(code)) + '</kbd> is already used by ' + users.map((u) => '<b>' + esc(K.label(u)) + '</b>').join(', ') + '.', true);
  }

  say(html, choice) {
    this.warn.innerHTML = '<p>' + html + '</p>' + (choice ? '<div class="ui-btns"><button type="button" class="ui-btn sm primary" data-swap>Swap</button><button type="button" class="ui-btn sm" data-both>Use for both</button><button type="button" class="ui-btn sm ghost" data-cancel>Cancel</button></div>' : '');
    this.warn.hidden = false;
  }
}
