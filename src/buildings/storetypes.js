/**
 * Store types: every storefront in `data.shops` resolves to a tier and a template.
 *
 * Tier 1 is a brand from `branddata.js` (a chain or a local legend). Tier 2 is a specific
 * OpenStreetMap type, read from the shop's kind (`k`), cuisine (`c`) or a word in its name.
 * Tier 3 is the generic fallback for its category (`t`). Pure data: no imports but registries.
 *
 * A template says how the front looks (awning, glazing, what shows through the glass) and
 * which walk-in layout the interior uses (`room`).
 */
import { brandOf } from './branddata.js';

/** awning: stripe | solid | canopy | none. glaze: open (cafe), mullion, posters, tall, frosted. view: what the glass shows. room: interior layout. */
export const TEMPLATES = {
  cafe: { label: 'Café', awning: 'stripe', glaze: 'open', view: 'tables', room: 'cafe' },
  bubbletea: { label: 'Bubble tea', awning: 'none', glaze: 'open', view: 'counter', room: 'counter' },
  juice: { label: 'Juice bar', awning: 'none', glaze: 'open', view: 'counter', room: 'counter' },
  bakery: { label: 'Bakery', awning: 'stripe', glaze: 'open', view: 'case', room: 'bakery' },
  icecream: { label: 'Ice cream', awning: 'stripe', glaze: 'open', view: 'case', room: 'bakery' },
  sweets: { label: 'Chocolatier', awning: 'solid', glaze: 'mullion', view: 'case', room: 'boutique' },
  teashop: { label: 'Tea shop', awning: 'solid', glaze: 'mullion', view: 'shelves', room: 'boutique' },
  pizza: { label: 'Pizza', awning: 'stripe', glaze: 'open', view: 'counter', room: 'pizza' },
  sandwich: { label: 'Sandwiches', awning: 'none', glaze: 'open', view: 'counter', room: 'line' },
  bowls: { label: 'Bowls', awning: 'none', glaze: 'open', view: 'counter', room: 'line' },
  mexican: { label: 'Burritos', awning: 'none', glaze: 'open', view: 'counter', room: 'line' },
  burger: { label: 'Burgers', awning: 'canopy', glaze: 'open', view: 'counter', room: 'counter' },
  chicken: { label: 'Chicken', awning: 'canopy', glaze: 'open', view: 'counter', room: 'counter' },
  sushi: { label: 'Sushi', awning: 'none', glaze: 'mullion', view: 'case', room: 'counter' },
  noodle: { label: 'Noodles', awning: 'solid', glaze: 'mullion', view: 'tables', room: 'dining' },
  hotpot: { label: 'Hot pot', awning: 'none', glaze: 'frosted', view: 'tables', room: 'hotpot' },
  dining: { label: 'Restaurant', awning: 'solid', glaze: 'mullion', view: 'tables', room: 'dining' },
  foodcourt: { label: 'Food court', awning: 'none', glaze: 'open', view: 'tables', room: 'dining' },
  pub: { label: 'Pub', awning: 'solid', glaze: 'mullion', view: 'bar', room: 'pub' },
  convenience: { label: 'Convenience', awning: 'none', glaze: 'posters', view: 'shelves', room: 'aisles' },
  supermarket: { label: 'Supermarket', awning: 'canopy', glaze: 'posters', view: 'shelves', room: 'aisles' },
  variety: { label: 'Dollar store', awning: 'none', glaze: 'posters', view: 'shelves', room: 'aisles' },
  liquor: { label: 'Liquor', awning: 'canopy', glaze: 'posters', view: 'shelves', room: 'aisles' },
  pharmacy: { label: 'Pharmacy', awning: 'canopy', glaze: 'posters', view: 'shelves', room: 'pharmacy' },
  books: { label: 'Bookstore', awning: 'solid', glaze: 'mullion', view: 'shelves', room: 'boutique' },
  stationery: { label: 'Office supplies', awning: 'canopy', glaze: 'posters', view: 'shelves', room: 'aisles' },
  phone: { label: 'Phones', awning: 'none', glaze: 'open', view: 'desk', room: 'showroom' },
  apparel: { label: 'Clothing', awning: 'none', glaze: 'mullion', view: 'racks', room: 'showroom' },
  bike: { label: 'Bikes', awning: 'canopy', glaze: 'mullion', view: 'racks', room: 'showroom' },
  garden: { label: 'Garden shop', awning: 'stripe', glaze: 'mullion', view: 'shelves', room: 'boutique' },
  supplements: { label: 'Supplements', awning: 'none', glaze: 'posters', view: 'shelves', room: 'boutique' },
  bank: { label: 'Bank', awning: 'none', glaze: 'tall', view: 'desk', room: 'bank' },
  salon: { label: 'Salon', awning: 'none', glaze: 'mullion', view: 'desk', room: 'salon' },
  optician: { label: 'Optician', awning: 'none', glaze: 'mullion', view: 'desk', room: 'showroom' },
  clinic: { label: 'Clinic', awning: 'none', glaze: 'frosted', view: 'desk', room: 'office' },
  post: { label: 'Post office', awning: 'none', glaze: 'mullion', view: 'desk', room: 'office' },
  travel: { label: 'Travel', awning: 'none', glaze: 'mullion', view: 'desk', room: 'office' },
  restaurant: { label: 'Restaurant', awning: 'solid', glaze: 'mullion', view: 'tables', room: 'dining' },
  counter: { label: 'Takeout', awning: 'none', glaze: 'open', view: 'counter', room: 'counter' },
  grocery: { label: 'Grocery', awning: 'stripe', glaze: 'posters', view: 'shelves', room: 'aisles' },
  shop: { label: 'Shop', awning: 'none', glaze: 'mullion', view: 'shelves', room: 'showroom' },
  office: { label: 'Services', awning: 'none', glaze: 'frosted', view: 'desk', room: 'office' },
  bar: { label: 'Bar', awning: 'solid', glaze: 'mullion', view: 'bar', room: 'pub' },
};

/** Tier 3: the generic fallback per category. */
export const GENERIC = { food: 'restaurant', cafe: 'cafe', bar: 'bar', bank: 'bank', grocery: 'grocery', pharmacy: 'pharmacy', books: 'books', service: 'office', shop: 'shop' };

/** Tier 2 by OSM kind. Plain restaurant, cafe, fast_food and bank have no entry: they fall to tier 3 unless cuisine or name says more. */
const KINDS = {
  bakery: 'bakery', ice_cream: 'icecream', confectionery: 'sweets', chocolate: 'sweets', tea: 'teashop', coffee: 'teashop',
  food_court: 'foodcourt', pub: 'pub', convenience: 'convenience', newsagent: 'convenience', supermarket: 'supermarket',
  variety_store: 'variety', alcohol: 'liquor', pharmacy: 'pharmacy', chemist: 'pharmacy', books: 'books', stationery: 'stationery',
  mobile_phone: 'phone', electronics: 'phone', computer: 'phone', clothes: 'apparel', sports: 'apparel', shoes: 'apparel',
  bicycle: 'bike', garden_centre: 'garden', florist: 'garden', nutrition_supplements: 'supplements', hairdresser: 'salon',
  beauty: 'salon', optician: 'optician', dentist: 'clinic', doctors: 'clinic', clinic: 'clinic', post_office: 'post',
  travel_agency: 'travel', ticket: 'travel',
};

/** Tier 2 by cuisine or a word in the name, first match wins. */
const WORDS = [
  [/bubble.?tea|boba/, 'bubbletea'],
  [/juice|smoothie/, 'juice'],
  [/ice.?cream|gelato|frozen/, 'icecream'],
  [/pizz/, 'pizza'],
  [/hot.?pot|hot lau|shabu/, 'hotpot'],
  [/ramen|noodle|pho|udon|pasta|soup/, 'noodle'],
  [/sushi|pok[eé]|japanese/, 'sushi'],
  [/sub\b|subs\b|sandwich|pita|deli|hot.?dog|kebab|shawarma/, 'sandwich'],
  [/burrito|taco|mexican|cartel/, 'mexican'],
  [/burger|fries/, 'burger'],
  [/chicken|wings/, 'chicken'],
  [/bowl|salad|greek|mediterranean/, 'bowls'],
  [/bak(er|ing)|bagel|donut|dough|loaf/, 'bakery'],
  [/tea\b|teadot/, 'bubbletea'],
  [/bistro|kitchen|chinese|taiwanese|korean|thai|indian|vietnamese|italian/, 'dining'],
  [/coffee|espresso|caff?[eèé]/, 'cafe'],
];
const FOODY = new Set(['restaurant', 'fast_food', 'cafe', 'food_court']);

/** { tier, template, brand } for one `data.shops` record. */
export function classify(s) {
  const brand = brandOf(s.n);
  if (brand) return { tier: 1, template: brand.template, brand };
  const kind = KINDS[s.k];
  if (kind) return { tier: 2, template: kind, brand: null };
  if (FOODY.has(s.k)) {
    const text = ((s.c || '') + ' ' + s.n).toLowerCase();
    for (const [re, t] of WORDS) if (re.test(text)) return { tier: 2, template: t, brand: null };
    if (s.k === 'fast_food') return { tier: 3, template: 'counter', brand: null };
  }
  return { tier: 3, template: GENERIC[s.t] || 'shop', brand: null };
}
