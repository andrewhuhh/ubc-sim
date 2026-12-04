// Item locks: a locked backpack item (`lk`) or closet piece can't be sold (actions.js sell and piecesell refuse it).
// Auto-lock rules, kept in the backpack as `auto`, lock what matches as it arrives and, when a rule is switched on,
// what already matches. Pure: it imports only the registries, so the Worker and the browser share it.
import { itemOf, category, CATEGORIES, KEPT } from './prices.js';
import { PIECE, BANDS } from '../player/cosmeticdata.js';
import { TIERS as FISH_TIERS } from '../activities/fishing/fishloot.js';
import { TIERS as GROWN_TIERS } from '../activities/farm/farmloot.js';

/** Rarities across bag items (fish, grown and foraged tiers, a Fabled's trophy) and pieces (cosmeticdata.js BANDS), lowest first. */
export const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'exotic', 'legendary', 'fabled'];
/** Categories a rule can name: every backpack category a shop buys, and clothing. */
export const LOCK_CATS = [...Object.keys(CATEGORIES).filter((c) => !KEPT.has(c)), 'clothing'];
/** Rules a new or migrated backpack starts with. */
export const AUTO_DEFAULT = ['r:fabled'];

const RULES = new Set([...RARITIES.map((r) => 'r:' + r), ...LOCK_CATS.map((c) => 'c:' + c), 'shiny']);

/** A list of auto-lock rules ('r:<rarity>', 'c:<category>', 'shiny') with unknown and repeated ones dropped. */
export const cleanRules = (v) => (Array.isArray(v) ? [...new Set(v.filter((r) => RULES.has(r)))] : null);

/** A bag item's rarity id, or null for what has none (junk, produce, baskets, boxes). */
export function rarityOf(e) {
  const it = itemOf(e);
  if (!it) return null;
  if (e.k === 'trophy') return 'fabled';
  const names = e.k === 'catch' || e.k === 'photo' ? (it.kind === 'junk' ? null : FISH_TIERS) : e.k === 'garden' || e.k === 'seed' || e.k === 'fungi' ? GROWN_TIERS : null;
  return names?.[it.tier]?.toLowerCase() ?? null;
}

/** A closet piece's rarity id. */
export const pieceRarity = (x) => BANDS[PIECE[x?.id]?.band]?.id ?? null;

/** Whether a rule matches a bag item, or a closet piece when `piece`. */
export function matches(rule, x, piece = false) {
  if (rule === 'shiny') return !piece && !!x.shiny;
  const [t, v] = rule.split(':');
  if (t === 'r') return (piece ? pieceRarity(x) : rarityOf(x)) === v;
  if (t === 'c') return piece ? v === 'clothing' : !!itemOf(x) && category(x) === v;
  return false;
}

/** Whether any of the rules matches. */
export const autoMatch = (rules, x, piece = false) => !!rules?.some((r) => matches(r, x, piece));
