import { TIER_COLORS, fmtKg } from './fishloot.js';
import { price, fabledBounty } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { icon } from '../../ui/kit/icons.js';
import { FIND_MS } from '../../ui/kit/findcard.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

/** The catch card's find (ui/kit/findcard.js FindCard.show): a landed catch, or a lost one (`snap`: the line snapped), named only when `named` (namedLoss). */
export function catchFind(c, ok, snap = false, named = true) {
  const it = c.item, shiny = ok && c.shiny, junk = it.kind === 'junk' && (ok || named);
  return {
    name: ok || named ? (shiny ? icon('sparkles', 'sm') + ' ' : '') + esc(it.name) : snap ? 'Line snapped' : 'It got away',
    size: ok ? [c.kg ? fmtKg(c.kg) : '', c.cm ? c.cm + ' cm' : ''].filter(Boolean).join(' · ') : named ? (snap ? 'Line snapped' : 'Got away') : '',
    price: !ok ? '' : it.fabled ? money(fabledBounty(it.id)) : it.release ? 'Photo ' + money(price({ k: 'photo', id: it.id, kg: c.kg, shiny: c.shiny })) : money(price({ k: 'catch', id: it.id, kg: c.kg, shiny: c.shiny })),
    tier: junk ? '#c8955c' : TIER_COLORS[it.tier],
    cls: (ok ? 'tier' + it.tier : 'lost') + (junk ? ' junk' : '') + (shiny ? ' shiny' : ''),
    id: ok || named ? it.id : '',
    ms: ok ? (shiny ? FIND_MS.special : FIND_MS.find) : FIND_MS.lost,
  };
}
