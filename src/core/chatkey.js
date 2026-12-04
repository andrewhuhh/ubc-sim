import { bindings as K } from './bindings.js';

const FIELDS = ['INPUT', 'SELECT', 'TEXTAREA'];

/**
 * Whether a keydown opens chat. In play the chat key works over bare gameplay, every held screen and the bus
 * board, which stay open underneath; never from a text field (chat's own input included), on a held key's
 * repeat, or as Enter on a focused button or link, which presses it instead.
 */
export function opensChat(e, playing) {
  if (!playing || e.repeat || !K.is(e, 'chat')) return false;
  const t = e.target;
  if (FIELDS.includes(t?.tagName) || t?.isContentEditable) return false;
  return !((e.code === 'Enter' || e.code === 'NumpadEnter') && t?.closest?.('button, summary, a'));
}
