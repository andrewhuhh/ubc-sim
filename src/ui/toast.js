import { icon } from './kit/icons.js';
import { markTerms } from './kit/terms.js';

// A toast message is a string or a list of parts. Plain strings stay neutral; hl(text, intent) or
// signed() from economy/format.js colours just that span. An intent on the whole toast adds a small
// leading icon. Intents: pos, neg, warn, info, prize (docs/UI-SYSTEM.md, Intent colours).
const ICON = { pos: 'plus', neg: 'minus', warn: 'triangle-alert', info: 'info', prize: 'sparkles' };

export const hl = (text, intent) => ({ text: String(text), intent });

export function fillToast(el, msg, intent) {
  el.classList.remove('ui-crit');
  el.replaceChildren(...[msg].flat().map((p) => {
    if (typeof p !== 'object') return document.createTextNode(String(p));
    const span = document.createElement('span');
    span.className = 'ui-int ' + p.intent;
    span.textContent = p.text;
    return span;
  }));
  markTerms(el);
  if (ICON[intent]) el.insertAdjacentHTML('afterbegin', '<span class="ui-int-icon ' + intent + '">' + icon(ICON[intent], 'sm') + '</span>');
}
