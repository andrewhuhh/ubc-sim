// Net worth: the wallet plus what everything the player owns would fetch from a shop, in cents. The server keeps it
// with every save write (server/save.js writeSave) and holds the highest it has been (saves.worth_peak).
import { SHOPS } from '../activities/shops/shopdata.js';
import { PIECE } from '../player/cosmeticdata.js';
import { quote } from './actions.js';
import { itemOf, category, piecePrice, pieceBound, homeResale } from './prices.js';

/** Per item category, the shop that pays the most for it. Categories no shop buys (boxes) are absent. */
const BUYER = {};
for (const shop of SHOPS) for (const [cat, mult] of Object.entries(shop.buys)) if (mult > (BUYER[cat]?.buys[cat] ?? 0)) BUYER[cat] = shop;

/**
 * What the best-paying shop gives for a backpack or locker item, in cents, at its base rate: no time of day, weather,
 * glut, worn gear or visiting researcher. 0 for what no shop buys (boxes). Locked items still count.
 */
export const itemWorth = (e) => {
  const shop = itemOf(e) && BUYER[category(e)];
  return shop ? quote(shop, e, 1, 0) : 0;
};

/**
 * An economy's net worth in cents (actions.js cleanState shape): wallet, backpack and locker items at itemWorth,
 * closet pieces at piecePrice, and a bought home at homeResale. Rods, merch, posters, bag upgrades, a lease, plants
 * and unopened boxes have no sell price and are left out.
 */
export function netWorth(s) {
  let c = s.wallet?.cents || 0;
  for (const e of s.backpack?.items || []) c += itemWorth(e);
  for (const e of s.home?.items || []) c += itemWorth(e);
  for (const p of s.closet?.pieces || []) if (PIECE[p.id] && !pieceBound(PIECE[p.id])) c += piecePrice(PIECE[p.id], p.c);
  if (s.home?.own) c += homeResale(s.home.unit);
  return c;
}
