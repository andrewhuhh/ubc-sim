import { ICONS } from './icons.js';
import { SWATCHES, DEFAULT_LOOK, randomLook } from '../../player/look.js';
import { OUTFITS } from '../../player/outfitdata.js';
import { PIECE, SLOTS, BANDS, WEAR, wearBand, pieceName } from '../../player/cosmeticdata.js';
import { wearPiece, takeOff } from '../../economy/closet.js';
import { randomName } from '../../core/names.js';

const LOCK = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const SLOT_NAMES = { top: 'Top', bottom: 'Bottom', shoes: 'Shoes', head: 'Head', eyes: 'Eyes', bag: 'Bag', acc: 'Extras' };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const entryOf = (x) => [x.id, x.c ?? null, x.w, x.s];
const isWorn = (fit, slot, x) => fit?.[slot]?.[0] === x.id && (fit[slot][1] ?? null) === (x.c ?? null);

/** The worn piece covering a slot's free pickers: its own piece, or a legendary that fills it. */
function cover(fit, slot) {
  const e = fit?.[slot] || (PIECE[fit?.outfit?.[0]]?.parts[slot] ? fit.outfit : null);
  return e && PIECE[e[0]] ? { slot: fit[slot] ? slot : 'outfit', name: pieceName(PIECE[e[0]], e[1]) } : null;
}

function pieceButton(x, on) {
  const p = PIECE[x.id], name = esc(pieceName(p, x.c)), wear = WEAR[wearBand(x.w)].name;
  return '<button type="button" class="piece' + (on ? ' on' : '') + '" data-u="' + x.u + '" style="--band:' + BANDS[p.band].color + '" title="' + name + ' · ' + wear + '"><span>' + name + '</span><small>' + wear + '</small></button>';
}

export function lookApp({ look, update, selfie, wardrobe, closet }) {
  let el = null;
  const sync = () => {
    if (!el) return;
    const L = look(), fit = L.fit || {};
    const owned = closet()?.pieces?.filter((x) => PIECE[x.id]) || [];
    const sorted = (slot) => owned.filter((x) => PIECE[x.id].slot === slot).sort((a, b) => PIECE[b.id].band - PIECE[a.id].band || PIECE[a.id].name.localeCompare(PIECE[b.id].name));
    el.querySelector('.outfits').innerHTML = OUTFITS.map((o) => {
      if (wardrobe.owns(o.id)) return '<button type="button" data-v="' + o.id + '"' + (fit.outfit ? ' class="covered"' : '') + '>' + o.name + '</button>';
      return '<button type="button" class="locked" disabled data-v="' + o.id + '" style="--p:' + wardrobe.progress(o).toFixed(3) + '">' + LOCK + ' ' + o.name + '<small>' + o.unlock.label + '</small></button>';
    }).join('') + sorted('outfit').map((x) => pieceButton(x, isWorn(fit, 'outfit', x))).join('');
    const rows = SLOTS.filter((s) => sorted(s).length);
    const box = el.querySelector('.closet');
    box.hidden = !rows.length;
    box.querySelector('.ui-group').innerHTML = rows.map((s) => '<div class="ui-row stack"><span>' + SLOT_NAMES[s] + '</span><div class="pieces">' + sorted(s).map((x) => pieceButton(x, isWorn(fit, s, x))).join('') + '</div></div>').join('');
    for (const row of el.querySelectorAll('[data-covers]')) {
      const c = cover(fit, row.dataset.covers), chip = row.querySelector('.cover');
      row.classList.toggle('covered', !!c);
      chip.hidden = !c;
      chip.textContent = c ? c.name + ' ✕' : '';
      chip.dataset.off = c?.slot || '';
    }
    const name = el.querySelector('#char-name');
    if (document.activeElement !== name) name.value = L.name;
    for (const group of el.querySelectorAll('[data-key]')) {
      for (const b of group.querySelectorAll('button[data-v]')) b.classList.toggle('on', b.dataset.v === L[group.dataset.key] && !(group.dataset.key === 'outfit' && fit.outfit));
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
      for (const row of el.querySelectorAll('[data-covers]')) row.firstElementChild.insertAdjacentHTML('beforeend', '<button type="button" class="cover" hidden></button>');
      el.addEventListener('click', (e) => {
        const fit = look().fit || {};
        const off = e.target.closest('.cover');
        if (off) return update({ fit: takeOff(fit, off.dataset.off) });
        const piece = e.target.closest('[data-u]');
        if (piece) {
          const x = closet()?.pieces?.find((p) => p.u === Number(piece.dataset.u)), p = x && PIECE[x.id];
          if (p) update({ fit: isWorn(fit, p.slot, x) ? takeOff(fit, p.slot) : wearPiece(fit, entryOf(x)) });
          return;
        }
        const b = e.target.closest('[data-key] button[data-v]');
        if (!b) return;
        const key = b.closest('[data-key]').dataset.key;
        update(key === 'outfit' && fit.outfit ? { outfit: b.dataset.v, fit: takeOff(fit, 'outfit') } : { [key]: b.dataset.v });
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
