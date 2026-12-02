import { ICONS } from './icons.js';
import { SWATCHES, DEFAULT_LOOK, randomLook } from '../../player/avatar.js';
import { randomName } from '../../core/names.js';

export function lookApp({ look, update, selfie }) {
  let el = null;
  const sync = () => {
    if (!el) return;
    const L = look();
    const name = el.querySelector('#char-name');
    if (document.activeElement !== name) name.value = L.name;
    for (const group of el.querySelectorAll('[data-key]')) {
      for (const b of group.querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === L[group.dataset.key]);
    }
  };
  return {
    id: 'look',
    name: 'Look',
    icon: ICONS.look,
    color: '#ff9f0a',
    sync,
    render(root) {
      el = root;
      for (const [key, colors] of Object.entries(SWATCHES)) {
        el.querySelector('.swatches[data-key="' + key + '"]').innerHTML = colors.map((c) => '<button type="button" data-v="' + c + '" style="--c:' + c + '" aria-label="' + c + '"></button>').join('');
      }
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-key] button');
        if (b) update({ [b.closest('[data-key]').dataset.key]: b.dataset.v });
      });
      el.querySelector('#char-name').addEventListener('input', (e) => update({ name: e.target.value.trim().slice(0, 18) || randomName() }));
      el.querySelector('#char-roll').addEventListener('click', () => update({ name: randomName() }));
      el.querySelector('#char-reset').addEventListener('click', () => update({ ...DEFAULT_LOOK, name: look().name }));
      el.querySelector('#char-random').addEventListener('click', () => update({ ...randomLook(), name: look().name }));
      sync();
    },
    onOpen() {
      sync();
      selfie(true);
    },
    onLeave: () => selfie(false),
  };
}
