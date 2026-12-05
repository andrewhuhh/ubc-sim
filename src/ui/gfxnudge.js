import { icon } from './kit/icons.js';

/** Shows the graphics nudge (#gfx-nudge) once Auto's first benchmark picks a tier other than the one this page runs. */
export function graphicsNudge(el, better, reload) {
  el.querySelector('.gn-icon').innerHTML = icon(better ? 'sparkles' : 'info', 'sm');
  el.querySelector('.gn-text').textContent = better ? 'Your device can run better graphics' : 'Lower graphics will run smoother';
  el.querySelector('.gn-reload').onclick = reload;
  const x = el.querySelector('.ui-x');
  x.innerHTML = icon('x');
  x.onclick = () => { el.hidden = true; };
  el.hidden = false;
}
