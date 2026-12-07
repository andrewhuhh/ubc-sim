// The staff kick screen (net/kick.js): one line and Reconnect (or Enter), which reopens every socket at once.
import { onKick, reconnect } from '../net/kick.js';
import { dialog } from './kit/overlay.js';
import { unlockPointer } from '../core/escape.js';

/** Shows the screen whenever a staff kick closes the sockets. */
export function watchKicks() {
  onKick(async () => {
    unlockPointer();
    const scrim = document.createElement('div');
    scrim.className = 'ui-scrim';
    scrim.innerHTML = '<div class="ui-dialog" role="alertdialog" aria-modal="true" aria-labelledby="kick-h">' +
      '<div class="ui-dialog-head"><h2 id="kick-h">Disconnected by a moderator</h2></div>' +
      '<div class="ui-dialog-foot"><button type="button" class="ui-btn primary" data-close="go">Reconnect</button></div></div>';
    document.body.append(scrim);
    const btn = scrim.querySelector('button');
    const enter = (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      e.stopPropagation();
      btn.click();
    };
    addEventListener('keydown', enter, true);
    btn.focus();
    await dialog(scrim, { locked: true });
    removeEventListener('keydown', enter, true);
    scrim.remove();
    reconnect();
  });
}
