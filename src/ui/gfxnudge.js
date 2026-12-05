import { icon } from './kit/icons.js';
import { autoclose, dismissable } from './ui.js';
import { TOUCH } from '../core/quality.js';

const SHOW_MS = 30000;

/** Shows the graphics nudge (#gfx-nudge) once Auto's first benchmark picks a tier other than the one this page runs. */
export function graphicsNudge(el, better, reload) {
  el.querySelector('.gn-icon').innerHTML = icon(better ? 'sparkles' : 'info', 'sm');
  el.querySelector('.gn-text').textContent = TOUCH ? (better ? 'Better graphics available' : 'Lower graphics run smoother') : better ? 'Your device can run better graphics' : 'Lower graphics will run smoother';
  el.querySelector('.gn-reload').onclick = reload;
  dismissable(el, undefined, false);
  el.hidden = false;
  autoclose(el, SHOW_MS, () => { el.hidden = true; });
}
