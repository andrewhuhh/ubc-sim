import { ownsEsc, popEsc, pushEsc } from '../core/escape.js';
import { keyHtml } from '../core/bindings.js';

export const actionKeys = '<span><kbd>' + keyHtml('ArrowLeft') + '</kbd><kbd>' + keyHtml('ArrowRight') + '</kbd>Actions</span>';

export function chatHit(el) {
  if (!el.isConnected || el.matches(':disabled') || el.closest('[hidden], [inert], [aria-disabled="true"], [aria-hidden="true"]')) return false;
  if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  return [...el.getClientRects()].some((r) => el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)));
}

function action(chat, el) {
  const { code, go, v } = el.dataset;
  if (el.matches('.chat-new')) return 'New message';
  if (el.matches('.chat-shut')) return el.parentElement.dataset.scope === chat.scope && chat.dm() && 'Close DM';
  if (el.matches('.chat-tab.off[data-scope="party"]')) return !chat.inParty() && 'Party';
  if (chat.noParty.contains(el)) return !chat.inParty() && chat.party?.open && 'Party app';
  if (code && el.matches('.who')) return chat.onName && 'Player menu';
  if (!chat.onGo || !v) return;
  if (go === 'who') return 'Profile';
  if (go === 'at') return 'Track';
  if (go === 'rsvp' && chat.calls.get(v)?.btn === el) return 'On my way';
}

export function chatActions(chat) {
  const { root, input, tabs, noParty, log } = chat;
  input.dataset.escClose = '';
  const legend = document.createElement('div');
  legend.className = 'ui-legend chat-keys';
  legend.innerHTML = '<span><kbd class="chat-tabkey">Tab</kbd>Channel</span>' + actionKeys + '<span><kbd>Enter</kbd><b></b></span>';
  tabs.after(legend);
  const use = legend.querySelector('b');
  let selected = null;
  const clear = () => {
    if (!selected) return;
    selected.el.classList.remove('chat-picked');
    selected = null;
  };
  const close = () => chat.close();
  const identity = (el) => el.dataset.v || el.dataset.code || el.parentElement?.dataset.scope;
  const step = (dir) => {
    const items = [
      noParty.querySelector('button'), tabs.querySelector('.chat-new'), tabs.querySelector('.chat-tab.off:not(.on)'), tabs.querySelector('.chat-tab.on .chat-shut'),
      ...log.querySelectorAll('.who, [data-go]'),
    ].filter((el) => el && action(chat, el) && el.getClientRects().length && !el.disabled);
    const i = items.indexOf(selected?.el);
    clear();
    if (!items.length) return;
    const el = i < 0 ? items.at(dir > 0 ? 0 : -1) : items[(i + dir + items.length) % items.length];
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (!chatHit(el)) return;
    const label = action(chat, el);
    selected = { el, id: identity(el), label };
    el.classList.add('chat-picked');
    use.textContent = label;
  };
  for (const type of ['input', 'compositionstart', 'blur']) input.addEventListener(type, clear);
  root.addEventListener('pointerdown', clear);
  return {
    open: () => pushEsc(close),
    close: () => { clear(); popEsc(close); },
    clear,
    key(e) {
      const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      const enter = e.key === 'Enter';
      if ((!dir && !(selected && enter)) || input.value || chat.completing?.()) {
        clear();
        return false;
      }
      if (!ownsEsc(close) || !document.hasFocus() || document.activeElement !== input || e.target !== input || e.defaultPrevented || e.touch ||
        e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
        clear();
        return enter;
      }
      e.preventDefault();
      if (e.repeat) return true;
      if (dir) step(dir);
      else {
        const { el, id, label } = selected;
        clear();
        if (root.contains(el) && identity(el) === id && action(chat, el) === label && chatHit(el)) el.click();
      }
      return true;
    },
  };
}
