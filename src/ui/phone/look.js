import { ICONS } from './icons.js';
import { SWATCHES, DEFAULT_LOOK, randomLook } from '../../player/look.js';
import { OUTFITS } from '../../player/outfitdata.js';
import { randomName } from '../../core/names.js';

const LOCK = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

export function lookApp({ look, update, selfie, wardrobe }) {
  let el = null;
  const sync = () => {
    if (!el) return;
    const L = look();
    el.querySelector('.outfits').innerHTML = OUTFITS.map((o) => {
      if (wardrobe.owns(o.id)) return '<button type="button" data-v="' + o.id + '">' + o.name + '</button>';
      return '<button type="button" class="locked" disabled data-v="' + o.id + '" style="--p:' + wardrobe.progress(o).toFixed(3) + '">' + LOCK + ' ' + o.name + '<small>' + o.unlock.label + '</small></button>';
    }).join('');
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
      el.querySelector('#char-random').addEventListener('click', () => update({ ...randomLook(), outfit: 'none', name: look().name }));
      sync();
    },
    onOpen() {
      sync();
      selfie(true);
    },
    onLeave: () => selfie(false),
  };
}
