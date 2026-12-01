import { LOOT } from '../src/activities/fishing/fishloot.js';
import { CROPS } from '../src/activities/farm/farmloot.js';
import { FUNGI } from '../src/activities/foraging/fungiloot.js';
import { PRODUCE } from '../src/activities/farm/farmproduce.js';
import { CATEGORIES, REGISTRY, OVERRIDES, SPECIES, price, category } from '../src/economy/prices.js';
import { SHOPS, TIMES } from '../src/activities/shops/shopdata.js';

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
for (const cat of Object.keys(CATEGORIES)) if (!bought.has(cat)) bad.push('no shop buys ' + cat);
for (const s of SHOPS) {
  for (const cat of Object.keys(s.buys)) if (!CATEGORIES[cat]) bad.push(s.id + ' buys unknown category ' + cat);
  for (const t of Object.keys(s.mod)) if (!TIMES[t]) bad.push(s.id + ' has unknown modifier ' + t);
}
if (bad.length) {
  console.error(bad.join('\n'));
  process.exit(1);
}
console.log('prices OK: ' + Object.values(REGISTRY).reduce((n, r) => n + r.list.length, 0) + ' sellable types, ' + SHOPS.length + ' shops');
