import { RARITY } from './fungiloot.js';
import { TIER_COLORS, fmtKg } from '../fishing/fishloot.js';
import { price } from '../../economy/prices.js';
import { money } from '../../economy/format.js';
import { FIND_MS } from '../../ui/kit/findcard.js';

/** A picked mushroom's find (ui/kit/findcard.js FindCard.show), the same nudge as a landed catch; `best` is 'First find', 'Heaviest yet' or ''. */
export const fungiFind = (spec, kg, best) => ({
  name: spec.name.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'),
  size: fmtKg(kg),
  grade: [best && '<b>' + best + '</b>', spec.toxic && '<b class="toxic">Toxic</b>'].filter(Boolean).join(' · '),
  price: money(price({ k: 'fungi', id: spec.id, kg })),
  tier: TIER_COLORS[RARITY[spec.tier]],
  cls: 'tier' + spec.tier,
  id: spec.id,
  ms: spec.tier === 3 ? FIND_MS.special : FIND_MS.find,
});
