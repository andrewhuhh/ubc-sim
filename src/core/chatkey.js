import { bindings as K } from './bindings.js';

const FIELDS = ['INPUT', 'SELECT', 'TEXTAREA'];

/**
 * Whether a keydown opens chat. In play the chat key (and the command key, which opens it with / typed) works over bare gameplay, every held screen and the bus
 * board, which stay open underneath; never from a text field (chat's own input included), on a held key's
 * repeat, or as Enter on a focused button or link, which presses it instead.
 */
export function opensChat(e, playing) {
  if (!playing || e.repeat || !(K.is(e, 'chat') || K.is(e, 'command'))) return false;
  const t = e.target;
  if (FIELDS.includes(t?.tagName) || t?.isContentEditable) return false;
  return !((e.code === 'Enter' || e.code === 'NumpadEnter') && t?.closest?.('button, summary, a'));
}

/** What a chat-opening keydown types into the input: / for the command key, else nothing. */
export const chatText = (e) => (K.is(e, 'command') ? '/' : '');

/** The chat tabs in order (scope ids, CHAT.scopes): Global first, the default; the `local` scope shows as Nearby. */
export const CHAT_TABS = ['global', 'party', 'local'];

/**
 * What Tab does in the open chat input: 'complete' while a slash command's suggestions or the @mention names
 * (completing 'mention') are showing (the command layer takes it), else +1 or -1 (Shift) to move to the next or
 * previous channel; null for any other key or a held repeat.
 */
export function chatTab(e, { value = '', completing = false } = {}) {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return null;
  if ((value.startsWith('/') && completing) || completing === 'mention') return 'complete';
  return e.repeat ? null : e.shiftKey ? -1 : 1;
}

/** The channel `dir` steps from `scope` in `scopes`, skipping Party while you are in none. */
export function stepScope(scopes, scope, dir, party) {
  const n = scopes.length, i = Math.max(0, scopes.indexOf(scope));
  for (let k = 1; k <= n; k++) {
    const s = scopes[(((i + dir * k) % n) + n) % n];
    if (s !== 'party' || party) return s;
  }
  return scope;
}
