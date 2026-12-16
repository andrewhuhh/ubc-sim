// The staff kick screen (net/kick.js): one line and Reconnect (or Enter), which reopens every socket at once.
import { onKick, reconnect } from '../net/kick.js';
import { dialog } from './kit/overlay.js';
import { unlockPointer } from '../core/escape.js';
import { TOUCH } from '../core/quality.js';

/** Shows the screen whenever a staff kick closes the sockets. */
export function watchKicks() {
  onKick(async () => {
    unlockPointer();
    const scrim = document.createElement('div');
    scrim.className = 'ui-scrim';
    scrim.innerHTML = '<div class="ui-dialog" role="alertdialog" aria-modal="true" aria-labelledby="kick-h">' +
      '<div class="ui-dialog-head"><h2 id="kick-h">Disconnected by a moderator</h2></div>' +
      '<div class="ui-dialog-foot"><button type="button" class="ui-btn primary" data-close="go">' + (TOUCH ? '' : '<kbd class="ui-key sm">Enter</kbd> ') + 'Reconnect</button></div></div>';
    document.body.append(scrim);
    const btn = scrim.querySelector('button');
    let held = false, closed = false;
    const enter = (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      if (closed && !e.repeat) return stop();
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || closed) return;
      held = true;
      btn.click();
    };
    const up = (e) => {
      if (e.key !== 'Enter') return;
      held = false;
      if (closed) stop();
    };
    const lost = () => {
      held = false;
      if (closed) stop();
    };
    function stop() {
      removeEventListener('keydown', enter, true);
      removeEventListener('keyup', up, true);
      removeEventListener('blur', lost);
    }
    addEventListener('keydown', enter, true);
    addEventListener('keyup', up, true);
    addEventListener('blur', lost);
    btn.focus();
    await dialog(scrim, { locked: true });
    closed = true;
    if (!held) stop();
    scrim.remove();
    reconnect();
  });
}
