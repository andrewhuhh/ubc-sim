import { bindings as K, keyHtml, norm } from '../../core/bindings.js';
import { ownsEsc } from '../../core/escape.js';
import { TOUCH } from '../../core/quality.js';
import { armedButton } from '../kit/arm.js';
import { canShortcut, pressShortcut, setShortcut } from '../kit/shortcut.js';

const ITEM = 'button:is([data-go], [data-quest], [data-finish])';
const available = (b) => !b.closest(':disabled, [inert], [hidden], [aria-disabled="true"], [aria-hidden="true"]') && b.checkVisibility({ visibilityProperty: true });
const key = (code) => '<kbd>' + keyHtml(code) + '</kbd>';
const free = (code) => !['Shift', 'Alt', 'Meta', 'Ctrl'].includes(code) && !K.is(code, 'chat') && !K.is(code, 'command');
const bound = (id) => K.live(id) ? K.bound(id) : [];
const legend = (keys, label) => keys ? '<span>' + keys + ' ' + label + '</span>' : '';

export function canUseBookKey(e, target, owner, selected, putAway = false) {
  if (!TOUCH && !putAway) return canShortcut(e, target, owner, selected);
  const focus = document.activeElement;
  return e.type === 'keydown' && (TOUCH || !e.touch) && !e.repeat && !e.defaultPrevented && !e.isComposing && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey
    && (e.target === window || e.target === focus) && (focus === document.body || focus === target || focus === selected)
    && ownsEsc(owner) && !armedButton() && document.hasFocus() && available(target);
}

export function restoreBookFocus(root, old) {
  if (!old?.matches(ITEM) || old.isConnected) return;
  const id = (b) => b.dataset.quest ? 'q:' + b.dataset.quest : b.dataset.finish ? 'f:' + b.dataset.finish : b.dataset.item || b.dataset.go;
  Array.from(root.querySelectorAll(ITEM)).find((b) => id(b) === id(old))?.focus({ preventScroll: true });
}

export class BookKeys {
  constructor(book, closeKey) {
    this.book = book;
    this.closeKey = closeKey;
    this.close = () => book.close();
    this.hint = book.root.querySelector('.nb-hint');
    this.tabs = [...book.root.querySelectorAll('[data-sec]')];
    this.prev = book.root.querySelector('.prev');
    this.next = book.root.querySelector('.next');
    this.chat = document.getElementById('chat');
    this.actions = new Map();
    K.on(() => this.refresh());
  }

  ownsKeys(focus) {
    return ownsEsc(this.book.esc) && document.hasFocus?.() && !this.chat?.classList.contains('open') && K.live(this.closeKey) && !focus.isContentEditable
      && (focus === document.body || this.book.book.contains(focus) && focus.matches('button'));
  }

  sync() {
    const focus = document.activeElement;
    if (this.ownsKeys(focus) !== this.active || focus !== this.focus) this.refresh();
  }

  refresh() {
    const book = this.book, focus = document.activeElement;
    if (!book.open) return;
    this.actions.clear();
    this.focus = focus;
    this.active = this.ownsKeys(focus);
    if (this.quest) setShortcut(this.quest, null);
    this.quest = null;
    if (!this.active) {
      this.hint.innerHTML = '';
      return;
    }
    const bind = (codes, action) => {
      const keys = codes.filter((c) => free(c) && !this.actions.has(c));
      for (const c of keys) this.actions.set(c, action);
      return !TOUCH && keys.length ? key(keys[0]) : '';
    };
    const close = bind(bound(this.closeKey), this.close);
    let html = '';
    if (!book.turning) {
      const left = bound('left'), right = bound('right');
      const turn = (button, codes, other, arrow) => {
        const keys = [...codes, arrow].filter((c) => !other.includes(c));
        return available(button) ? bind(keys, button) : '';
      };
      const prev = turn(this.prev, left, right, 'ArrowLeft'), next = turn(this.next, right, left, 'ArrowRight');
      html += legend(prev + next, prev && next ? 'flip' : prev ? 'back' : 'next');
      if (this.tabs.length) html += this.notebookKeys(bind);
    }
    if (!TOUCH) this.hint.innerHTML = html + legend(close, this.tabs.length ? 'put away' : 'close');
  }

  notebookKeys(bind) {
    const tabs = this.tabs.map((b, i) => available(b) ? bind(['Digit' + (i + 1), 'Numpad' + (i + 1)], b) : '');
    if (TOUCH) return '';
    const range = this.tabs.every((b, i) => this.actions.get('Digit' + (i + 1)) === b);
    let html = legend(range ? tabs[0] + '–' + tabs.at(-1) : tabs.join(''), 'tabs');
    const items = [...this.book.book.querySelectorAll(ITEM)].filter(available);
    if (!items.length) return html;
    const focus = this.focus, at = items.indexOf(focus);
    const select = (offset) => () => {
      const from = at < 0 && offset < 0 ? 0 : at;
      const item = items[(from + offset + items.length) % items.length];
      item.focus({ preventScroll: true });
      item.scrollIntoView({ block: 'nearest' });
      this.refresh();
    };
    html += legend(bind(['ArrowUp'], select(-1)) + bind(['ArrowDown'], select(1)), 'select');
    if (items.length > 10) html += legend(bind(['PageUp'], select(-10)) + bind(['PageDown'], select(10)), 'skip 10');
    if (at >= 0) {
      const label = focus.dataset.go ? 'open' : focus.dataset.quest ? focus.textContent : focus.classList.contains('on') ? 'remove finish' : 'rod finish';
      html += legend(bind(['Space'], focus) || bind(['KeyX'], focus), label);
    }
    const quests = items.filter((b) => b.dataset.quest);
    if (quests.length === 1) {
      this.quest = quests[0];
      setShortcut(this.quest, 'track', [...this.actions.keys()]);
    }
    return html;
  }

  onKey(e) {
    if (!this.book.open) return false;
    this.sync();
    if (e.repeat && pressShortcut(e, this.book.book, this.book.esc, this.focus)) return true;
    const code = norm(e.code), native = ['Space', 'Enter'].includes(code) && e.target?.matches?.('button') && this.book.book.contains(e.target);
    if (native && (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || this.book.turning || !this.active)) return true;
    if (e.repeat || e.defaultPrevented || e.isComposing) return false;
    const action = this.actions.get(code);
    if (!action) return !!this.quest && pressShortcut(e, this.quest, this.book.esc, this.focus);
    const target = typeof action === 'function' ? this.book.root : action;
    const putAway = action === this.close && this.closeKey === 'handbook';
    if (!canUseBookKey(e, target, this.book.esc, this.focus, putAway)) return native;
    if (target === this.book.root) action();
    else target.click();
    return true;
  }
}
