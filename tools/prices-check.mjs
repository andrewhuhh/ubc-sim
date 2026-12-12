import { LOOT } from '../src/activities/fishing/fishloot.js';
import { CROPS } from '../src/activities/farm/farmloot.js';
import { FUNGI } from '../src/activities/foraging/fungiloot.js';
import { PRODUCE } from '../src/activities/farm/farmproduce.js';
import { CATEGORIES, KEPT, REGISTRY, OVERRIDES, SPECIES, GRADE_PAY, PHOTO, POSTER, MENU, WAGE, MERCH, price, category, piecePrice, PIECE_BAND, photoRarity, researchPrice, SHOP_BAND, pieceShopPrice, DECOR, MARKET_DECOR, VEHICLES, CAR_PAINTS, decorPrice, BOUND, sellable, MARKET, marketBand, isCompass } from '../src/economy/prices.js';
import { DRIVE, PAINTS } from '../src/world/vehicledata.js';
import { DECOR_PIECES, DECOR_PIECE, PRINT_PIECE } from '../src/activities/residences/decordata.js';
import { BANDS, BOXES, THEMES, CATALOG, POOLS, PIECE } from '../src/player/cosmeticdata.js';
import { BUNDLES, OUTFIT_SHARE } from '../src/economy/bundledata.js';
import { SHOPS, CARTS, TIMES } from '../src/activities/shops/shopdata.js';
import { VENUES } from '../src/activities/venues/venuedata.js';

const bad = [];
const ok = (e) => {
  const c = price(e), cat = REGISTRY[e.k] && category(e);
  if (!(Number.isInteger(c) && c > 0)) bad.push(e.k + ':' + e.id + ' has no price (' + c + ')');
  else if (!CATEGORIES[cat]) bad.push(e.k + ':' + e.id + ' has unknown category ' + cat);
  return c;
};
const produce = Object.values(PRODUCE).flat().map(([id]) => id);
const sizes = (k, it, field, [lo, hi]) => [{ k, id: it.id, [field]: lo }, { k, id: it.id, [field]: hi }, { k, id: it.id }];
for (const it of LOOT.filter((it) => !it.release)) for (const e of sizes('catch', it, 'kg', it.kg)) { ok(e); if (it.shiny) ok({ ...e, shiny: true }); }
for (const it of LOOT.filter((it) => !it.release && it.kind !== 'junk' && it.kind !== 'treasure')) {
  const e = { k: 'catch', id: it.id, kg: it.kg[1] }, base = ok(e);
  for (let q = 1; q < GRADE_PAY.length; q++) if (Math.abs(ok({ ...e, q }) - base * GRADE_PAY[q]) > 1 + base * 0.005) bad.push('catch:' + it.id + ' at grade ' + q + ' is not worth ' + CONDITION[q] + '×');
}
for (const it of LOOT.filter((it) => it.release)) {
  for (const e of sizes('photo', it, 'kg', it.kg)) {
    const c = ok(e), r = researchPrice(e), k = photoRarity(it.id);
    if (!(k >= 0 && k <= 1)) bad.push('photo:' + it.id + ' has rarity ' + k);
    if ((it.tier >= PHOTO.researchTier) !== r > 0) bad.push('photo:' + it.id + ' research price ' + r + ' does not match its tier');
    if (r && Math.abs(r / c - (PHOTO.research[0] + (PHOTO.research[1] - PHOTO.research[0]) * k) / (PHOTO.shop[0] + (PHOTO.shop[1] - PHOTO.shop[0]) * k)) > 0.02) bad.push('photo:' + it.id + ' research and shop prices are out of step');
  }
}
for (const it of CROPS) for (const e of sizes('garden', it, 'v', it.range)) ok(e);
for (const it of FUNGI) for (const e of sizes('fungi', it, 'kg', it.kg)) ok(e);
for (const id of produce) ok({ k: 'produce', id });
ok({ k: 'basket', id: 'farm', items: produce });
for (const [k, r] of Object.entries(REGISTRY)) if (!r.list.length) bad.push('registry ' + k + ' is empty');
for (const key of [...Object.keys(OVERRIDES), ...Object.keys(SPECIES)]) {
  const [k, id] = key.split(':');
  if (!REGISTRY[k]?.list.some((it) => it.id === id)) bad.push('price entry ' + key + ' matches nothing');
}
const bought = new Set(SHOPS.flatMap((s) => Object.keys(s.buys)));
for (const cat of Object.keys(CATEGORIES)) if (!bought.has(cat) && !KEPT.has(cat)) bad.push('no shop buys ' + cat);
const sellers = new Set([...SHOPS.map((s) => s.id), 'bookstore']);
for (const b of BOXES) {
  ok({ k: 'box', id: b.id });
  if (!sellers.has(b.shop)) bad.push('box ' + b.id + ' has unknown seller ' + b.shop);
  if (b.rates.length !== BANDS.length || !(b.rates.reduce((x, y) => x + y, 0) > 0) || b.rates.some((r) => !(r >= 0))) bad.push('box ' + b.id + ' has bad rates');
  b.rates.forEach((r, i) => { if (r > 0 && !POOLS[b.theme][i].length) bad.push('box ' + b.id + ' has no ' + BANDS[i].name + ' pieces'); });
}
if (new Set(BOXES.map((b) => b.id)).size !== BOXES.length) bad.push('duplicate box ids');
for (const t of THEMES) if (!BOXES.some((b) => b.theme === t.id)) bad.push('theme ' + t.id + ' is not sold');
if (Math.abs(BANDS.reduce((s, b) => s + b.rate, 0) - 1) > 1e-9) bad.push('band rates do not add up to 1');
if (new Set(CATALOG.map((p) => p.id)).size !== CATALOG.length) bad.push('duplicate cosmetic ids');
for (const b of BOXES) {
  const sum = b.rates.reduce((x, y) => x + y, 0);
  const top = b.rates.reduce((s, r, i) => s + (r / sum) * POOLS[b.theme][i].reduce((m, p) => Math.max(m, piecePrice(p, p.chroma ? 0 : undefined)), 0), 0);
  if (!(top < b.price / 2)) bad.push('box ' + b.id + ' can resell for ' + top + ' cents on average, not well under its price');
  if (!(Number.isInteger(b.intro) && b.intro > 0 && b.intro <= b.price)) bad.push('box ' + b.id + ' has a bad intro price');
  const mean = b.rates.reduce((s, r, i) => s + (r / sum) * (POOLS[b.theme][i].reduce((m, p) => m + PIECE_BAND[i] * (p.chroma ? 1.5 : 1), 0) / (POOLS[b.theme][i].length || 1)) * 100, 0);
  if (!(mean < b.intro)) bad.push('box ' + b.id + ' resells for ' + Math.round(mean) + ' cents on average, not under its intro price');
  const p = b.pity;
  if (p && !(Number.isInteger(p.epic) && p.epic > 1 && Number.isInteger(p.soft) && Number.isInteger(p.hard) && p.soft > 0 && p.soft < p.hard && b.rates[5] > 0)) bad.push('box ' + b.id + ' has a bad pity rule');
}
if (SHOP_BAND.length !== BANDS.length || SHOP_BAND.some((d, i) => !(d > PIECE_BAND[i]))) bad.push('SHOP_BAND must cover every band and stay above PIECE_BAND');
for (const p of CATALOG) if ((p.src === 'shop' || p.src === 'vault') && !(pieceShopPrice(p) > Math.max(...(p.chroma ? p.chroma.map((_, i) => i) : [undefined]).map((c) => piecePrice(p, c))))) bad.push(p.id + ' sells in the Shop for no more than a shopkeeper pays');
for (const p of CATALOG) for (const c of p.chroma ? p.chroma.map((_, i) => i) : [undefined]) if (!(piecePrice(p, c) > 0)) bad.push(p.id + ' has no worth');
if (!(OUTFIT_SHARE > 0 && OUTFIT_SHARE <= 1)) bad.push('OUTFIT_SHARE must be in (0, 1]');
for (const b of BUNDLES) {
  if (b.pieces.length < 2 || new Set(b.pieces.map(([id]) => id)).size < b.pieces.length) bad.push('outfit ' + b.id + ' needs two or more different pieces');
  for (const [id, c] of b.pieces) {
    const p = PIECE[id], n = p?.ways?.length || 0;
    if (!p) bad.push('outfit ' + b.id + ' names unknown piece ' + id);
    else if (n ? !(Number.isInteger(c) && c >= 0 && c < n) : c !== undefined) bad.push('outfit ' + b.id + ' has a bad colourway for ' + id);
  }
}
if (new Set(BUNDLES.map((b) => b.id)).size !== BUNDLES.length) bad.push('duplicate outfit ids');
for (const s of SHOPS) {
  for (const cat of Object.keys(s.buys)) if (!CATEGORIES[cat]) bad.push(s.id + ' buys unknown category ' + cat);
  for (const t of Object.keys(s.mod)) if (!TIMES[t]) bad.push(s.id + ' has unknown modifier ' + t);
}
if (!(Number.isInteger(POSTER.cents) && POSTER.cents > 0 && Number.isInteger(POSTER.start) && POSTER.start >= 0 && POSTER.max >= POSTER.start)) bad.push('POSTER has a bad price or stock');
if (![...SHOPS, ...CARTS].some((s) => s.id === POSTER.shop)) bad.push('POSTER is sold at unknown shop ' + POSTER.shop);
for (const p of [...DECOR_PIECES, PRINT_PIECE]) {
  const c = decorPrice(p.id), [lo, hi] = p.store ? [2500, 50000] : [100, 12000];
  if (!(Number.isInteger(c) && c >= lo && c <= hi)) bad.push('decor ' + p.id + ' has no price between $' + lo / 100 + ' and $' + hi / 100 + ' (' + c + ')');
  if (p.store && p.store !== 'market') bad.push('decor ' + p.id + ' is sold by unknown store ' + p.store);
  if (Object.hasOwn(DECOR, p.id) === !!p.store) bad.push('decor ' + p.id + (p.store ? ' is Marketplace-only but priced in DECOR' : ' has no price in DECOR'));
  if (Object.hasOwn(MARKET_DECOR, p.id) !== !!p.store) bad.push('decor ' + p.id + (p.store ? ' has no price in MARKET_DECOR' : ' is priced in MARKET_DECOR but sold in the Decor app'));
}
for (const id of [...Object.keys(DECOR), ...Object.keys(MARKET_DECOR)]) if (!DECOR_PIECE[id]) bad.push('decor price ' + id + ' matches no piece');
for (const [id, c] of Object.entries(VEHICLES)) {
  if (!DRIVE[id]) bad.push('vehicle ' + id + ' is no DRIVE kind');
  if (!((PAINTS[id]?.length ?? 0) >= CAR_PAINTS)) bad.push('vehicle ' + id + ' comes in fewer than ' + CAR_PAINTS + ' paints');
  if (!(Number.isInteger(c) && c > 0)) bad.push('vehicle ' + id + ' has a bad price');
}
if (new Set(DECOR_PIECES.map((p) => p.id)).size !== DECOR_PIECES.length) bad.push('duplicate decor ids');
for (const k of BOUND) for (const it of REGISTRY[k]?.list || []) {
  const e = { k, id: it.id };
  if (price(e) !== 0 || sellable(e)) bad.push(k + ':' + it.id + ' is bound but has a price');
  if (SHOPS.some((s) => s.buys[category(e)])) bad.push(k + ':' + it.id + ' is bound but a shop buys ' + category(e));
}
for (const V of VENUES.filter((v) => v.kind === 'shift')) {
  const ids = V.menu.map((m) => m.id);
  for (const id of ids) if (!(Number.isInteger(MENU[V.id]?.[id]) && MENU[V.id][id] > 0)) bad.push(V.id + ' menu item ' + id + ' has no price in MENU');
  for (const id of Object.keys(MENU[V.id] || {})) if (!ids.includes(id)) bad.push('MENU.' + V.id + '.' + id + ' matches no menu item');
}
for (const id of Object.keys(MENU)) if (!VENUES.some((v) => v.id === id && v.kind === 'shift')) bad.push('MENU.' + id + ' matches no counter shift');
if (!(Number.isInteger(WAGE) && WAGE > 0)) bad.push('WAGE is not a positive whole number of cents');
for (const [id, c] of Object.entries(MERCH)) if (!(Number.isInteger(c) && c > 0)) bad.push('merch ' + id + ' has no price');
const merch = VENUES.filter((v) => v.kind === 'merch').flatMap((v) => v.items.map((it) => it.id));
for (const id of merch) if (!Object.hasOwn(MERCH, id)) bad.push('merch item ' + id + ' has no price in MERCH');
for (const id of Object.keys(MERCH)) if (!merch.includes(id)) bad.push('MERCH.' + id + ' matches no merch venue item');
for (const k of MARKET.kinds) for (const it of REGISTRY[k]?.list || []) {
  const e = { k, id: it.id }, band = marketBand(e);
  if (isCompass(e) || BOUND.has(k)) { if (band) bad.push(k + ':' + it.id + ' is listable but holds cash or is bound'); continue; }
  if (!band || !(band[0] > 0 && band[1] >= band[0])) bad.push(k + ':' + it.id + ' has no listing band');
}
for (const k of BOUND) if (MARKET.kinds.includes(k)) bad.push('bound kind ' + k + ' is listable');
for (const p of DECOR_PIECES) { const band = marketBand({ decor: p.id }); if (!band || !(band[0] > 0 && band[1] >= band[0])) bad.push('decor ' + p.id + ' has no listing band'); }
if (!(MARKET.fee > 0 && MARKET.fee < 0.5)) bad.push('MARKET.fee is not between 0 and 0.5');
if (bad.length) {
  console.error(bad.join('\n'));
  process.exit(1);
}
console.log('prices OK: ' + Object.values(REGISTRY).reduce((n, r) => n + r.list.length, 0) + ' sellable types, ' + SHOPS.length + ' shops, ' + CATALOG.length + ' cosmetics, ' + DECOR_PIECES.length + ' decor pieces');
