// The report picker: one reason from REPORT.reasons and an optional note, required for Other. `reportForm()` draws it
// inside another surface (the chat-name menu), whose click handler passes reason presses to `pickReason`;
// `reportDialog()` shows it in a dialog over the phone (Profile, Nearby, Messages).
import { REPORT } from '../../net/protocol.js';
import { dialog } from '../kit/overlay.js';
import { icon } from '../kit/icons.js';
import { TOUCH } from '../../core/quality.js';

const styles = document.createElement('link');
styles.rel = 'stylesheet';
styles.href = new URL('src/ui/phone/reportpick.css', document.baseURI).href;
document.head.append(styles);

export const reportForm = () => '<div class="rp" data-esc-close><div class="rp-reasons" role="radiogroup" aria-label="Reason">' +
  Object.entries(REPORT.reasons).map(([id, label]) => '<button type="button" class="ui-btn sm ghost" role="radio" aria-checked="false" data-reason="' + id + '">' + label + '</button>').join('') +
  '</div><input class="ui-input rp-note" maxlength="' + REPORT.noteMax + '" placeholder="Note (optional)" autocomplete="off" aria-label="Note"><small class="rp-hint" aria-live="polite"></small></div>';

/** Selects the pressed reason button inside `root`. */
export function pickReason(root, b) {
  for (const x of root.querySelectorAll('[data-reason]')) {
    x.classList.toggle('on', x === b);
    x.setAttribute('aria-checked', String(x === b));
  }
  root.querySelector('.rp-note').placeholder = b.dataset.reason === 'other' ? 'Note (required)' : 'Note (optional)';
  say(root, '');
}

const say = (root, text) => { root.querySelector('.rp-hint').textContent = text; };

/** { reason, note } from the form in `root`, or null after showing what is missing. */
export function readReport(root) {
  const reason = root.querySelector('[data-reason].on')?.dataset.reason;
  const input = root.querySelector('.rp-note'), note = input.value.trim();
  if (!reason) return say(root, 'Pick a reason'), null;
  if (reason === 'other' && !note) return say(root, 'Add a note'), input.focus(), null;
  return { reason, note };
}

/** Asks for a reason in a dialog. Resolves with { reason, note }, or null when closed. */
export async function reportDialog(name) {
  const scrim = document.createElement('div');
  scrim.className = 'ui-scrim rp-dialog';
  scrim.innerHTML = '<div class="ui-dialog" role="dialog" aria-modal="true" aria-labelledby="rp-h">' +
    '<div class="ui-dialog-head"><h2 id="rp-h"></h2>' + (TOUCH ? '' : '<kbd class="ui-key sm rp-esc">Esc</kbd>') + '<button type="button" class="ui-x in" data-close="x" aria-label="Close">' + icon('x') + '</button></div>' +
    '<div class="ui-dialog-body">' + reportForm() + '</div>' +
    '<div class="ui-dialog-foot"><button type="button" class="ui-btn primary" data-close="send">Send</button></div></div>';
  scrim.querySelector('h2').textContent = 'Report ' + (name || 'player');
  document.body.append(scrim);
  let got = null;
  scrim.addEventListener('click', (e) => {
    const b = e.target.closest('[data-reason]');
    if (b) pickReason(scrim, b);
  });
  const value = await dialog(scrim, { confirm: async (v) => v !== 'send' || !!(got = readReport(scrim)) });
  scrim.remove();
  return value === 'send' ? got : null;
}

