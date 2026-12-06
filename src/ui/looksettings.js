// Settings, Controls, Look: the mouse or touch sensitivity slider (whichever this device looks with) and Invert Y.
import { SENS, sensitivity, sensLabel } from '../player/lookinput.js';

/** Binds the Look rows under root to settings; set(key, value) saves one. Returns sync() for when the menu opens. */
export function lookSettings(root, { settings, set, touch }) {
  const $ = (id) => root.querySelector('#' + id);
  const rows = [['lookSens', 'opt-look-sens', !touch], ['touchSens', 'opt-touch-sens', touch]];
  for (const [key, id, shown] of rows) {
    const input = $(id);
    input.closest('label').hidden = !shown;
    Object.assign(input, { min: SENS.min * 100, max: SENS.max * 100, step: SENS.step * 100 });
    input.addEventListener('input', () => set(key, sensitivity(input.value / 100)));
  }
  $('opt-invert-y').addEventListener('change', (e) => set('invertY', e.target.checked));
  const sync = () => {
    for (const [key, id] of rows) {
      $(id).value = Math.round(settings[key] * 100);
      $(id + '-val').textContent = sensLabel(settings[key]);
    }
    $('opt-invert-y').checked = settings.invertY;
  };
  sync();
  return sync;
}
