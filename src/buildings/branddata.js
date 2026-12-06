/**
 * Brand registry: chains and local legends on and near campus (tier 1 in `storetypes.js`).
 * Colours are the signage colours (fascia, lettering ink, accent stripe, awning); no logos,
 * only colour and lettering. `font` picks a lettering family, `custom` marks a brand with a
 * walk-in interior of its own instead of its template's, and `inside` sets its wall, floor and
 * counter colours there. Pure data.
 */

/** chain: a national or regional chain. local: a UBC or Vancouver local legend. */
export const BRANDS = [
  { id: 'timhortons', match: /^tim hortons/, kind: 'chain', template: 'cafe', fascia: '#c8102e', ink: '#ffffff', accent: '#5b2a17', awning: null, font: 'script', custom: true, inside: { back: '#5b3a24', floor: '#8a6a50', counter: '#6b3a26' } },
  { id: 'starbucks', match: /^starbucks/, kind: 'chain', template: 'cafe', fascia: '#1e3932', ink: '#ffffff', accent: '#00704a', awning: '#1e3932', font: 'sans', custom: true, inside: { back: '#2b2622', floor: '#7a5a40', counter: '#3a2e26' } },
  { id: 'subway', match: /^subway/, kind: 'chain', template: 'sandwich', fascia: '#008938', ink: '#ffc20d', accent: '#ffffff', font: 'heavy', caps: true, custom: true, inside: { back: '#f2c230', counter: '#008938' } },
  { id: 'mcdonalds', match: /^mcdonald/, kind: 'chain', template: 'burger', fascia: '#27251f', ink: '#ffc72c', accent: '#da291c', font: 'round', custom: true, inside: { back: '#3a3a38', floor: '#bdb8b0', counter: '#27251f' } },
  { id: 'aw', match: /^a&w/, kind: 'chain', template: 'burger', fascia: '#4d2c1d', ink: '#f7941d', accent: '#f7941d', font: 'heavy' },
  { id: 'tripleos', match: /^triple o/, kind: 'chain', template: 'burger', fascia: '#ffd100', ink: '#d0021b', accent: '#111111', font: 'heavy', caps: true },
  { id: 'popeyes', match: /^popeyes/, kind: 'chain', template: 'chicken', fascia: '#ff7d00', ink: '#ffffff', accent: '#9b1b1f', font: 'heavy' },
  { id: 'chipotle', match: /^chipotle/, kind: 'chain', template: 'mexican', fascia: '#451400', ink: '#ffffff', accent: '#a81612', font: 'slab', caps: true },
  { id: 'pitapit', match: /^pita pit/, kind: 'chain', template: 'sandwich', fascia: '#00653a', ink: '#ffd520', accent: '#ffffff', font: 'heavy', caps: true },
  { id: 'firehouse', match: /^firehouse/, kind: 'chain', template: 'sandwich', fascia: '#b5121b', ink: '#ffffff', accent: '#f2a900', font: 'slab', caps: true },
  { id: 'osmows', match: /^osmow/, kind: 'chain', template: 'bowls', fascia: '#141414', ink: '#ffffff', accent: '#d7282f', font: 'heavy', caps: true },
  { id: 'freshii', match: /^freshii/, kind: 'chain', template: 'bowls', fascia: '#00a94f', ink: '#ffffff', accent: '#3d3d3d', font: 'round' },
  { id: 'freshslice', match: /^freshslice/, kind: 'chain', template: 'pizza', fascia: '#e2231a', ink: '#ffffff', accent: '#00843d', font: 'heavy' },
  { id: 'boosterjuice', match: /^booster juice/, kind: 'chain', template: 'juice', fascia: '#e31e24', ink: '#ffffff', accent: '#ffd100', font: 'heavy' },
  { id: 'jugojuice', match: /^jugo juice/, kind: 'chain', template: 'juice', fascia: '#6a9e2f', ink: '#ffffff', accent: '#f58220', font: 'round' },
  { id: 'chatime', match: /^chatime/, kind: 'chain', template: 'bubbletea', fascia: '#5f2c82', ink: '#ffffff', accent: '#c9a2d8', font: 'round' },
  { id: 'kinton', match: /^kinton/, kind: 'chain', template: 'noodle', fascia: '#111111', ink: '#ffffff', accent: '#c8102e', font: 'heavy', caps: true },
  { id: 'bigway', match: /^big ?way/, kind: 'chain', template: 'hotpot', fascia: '#b8141b', ink: '#ffd24a', accent: '#2b2b2b', font: 'heavy', custom: true },
  { id: 'blenz', match: /^blenz/, kind: 'chain', template: 'cafe', fascia: '#1b365d', ink: '#ffffff', accent: '#e8a200', font: 'sans' },
  { id: 'dabao', match: /^dabao/, kind: 'local', template: 'bakery', fascia: '#c8202a', ink: '#ffffff', accent: '#3c3e42', font: 'heavy', caps: true },
  { id: 'jjbean', match: /^jj bean/, kind: 'local', template: 'cafe', fascia: '#1c1c1c', ink: '#ffffff', accent: '#bfa16a', font: 'slab', caps: true },
  { id: 'beanaround', match: /^bean around/, kind: 'local', template: 'cafe', fascia: '#2a3b4c', ink: '#f2e6c9', accent: '#a5442a', font: 'serif' },
  { id: 'greatdane', match: /^great dane/, kind: 'local', template: 'cafe', fascia: '#26323b', ink: '#ffffff', accent: '#c8a24a', font: 'serif' },
  { id: 'browns', match: /^browns/, kind: 'chain', template: 'pub', fascia: '#161616', ink: '#ffffff', accent: '#8a6a3d', font: 'serif', caps: true },
  { id: 'nicli', match: /^nicli/, kind: 'local', template: 'pizza', fascia: '#1a1a1a', ink: '#f4f1ea', accent: '#b5302a', font: 'slab' },
  { id: 'murchies', match: /^murchie/, kind: 'local', template: 'teashop', fascia: '#1f3a2e', ink: '#e7c873', accent: '#7a1f2b', font: 'serif' },
  { id: 'rogers', match: /^rogers chocolate/, kind: 'local', template: 'sweets', fascia: '#3a1d12', ink: '#e8c77b', accent: '#7d2d24', font: 'serif' },
  { id: 'rainorshine', match: /^rain or shine/, kind: 'local', template: 'icecream', fascia: '#ffffff', ink: '#e4447a', accent: '#56b6e0', awning: '#56b6e0', font: 'round' },
  { id: 'bmo', match: /^bmo/, kind: 'chain', template: 'bank', fascia: '#0079c1', ink: '#ffffff', accent: '#ed1c24', font: 'heavy', caps: true, custom: true, inside: { back: '#0079c1', side: '#eef1f4' } },
  { id: 'rbc', match: /^rbc/, kind: 'chain', template: 'bank', fascia: '#005daa', ink: '#ffffff', accent: '#ffd200', font: 'heavy', caps: true },
  { id: 'cibc', match: /^cibc/, kind: 'chain', template: 'bank', fascia: '#c41f3e', ink: '#ffffff', accent: '#6d6e71', font: 'heavy', caps: true },
  { id: 'scotiabank', match: /^scotiabank/, kind: 'chain', template: 'bank', fascia: '#ec111a', ink: '#ffffff', accent: '#ffffff', font: 'sans' },
  { id: 'td', match: /^td( |$)/, kind: 'chain', template: 'bank', fascia: '#2a9d3a', ink: '#ffffff', accent: '#ffffff', font: 'heavy', caps: true },
  { id: 'saveon', match: /^save-?on-?foods/, kind: 'chain', template: 'supermarket', fascia: '#e4002b', ink: '#ffffff', accent: '#003b71', awning: '#e4002b', font: 'heavy', custom: true, inside: { back: '#e4002b', floor: '#e9e5dc' } },
  { id: 'hmart', match: /^h ?mart/, kind: 'chain', template: 'supermarket', fascia: '#ffffff', ink: '#d6001c', accent: '#00a651', font: 'heavy', caps: true },
  { id: 'shoppers', match: /^shoppers drug/, kind: 'chain', template: 'pharmacy', fascia: '#e31837', ink: '#ffffff', accent: '#003e7e', font: 'serif', custom: true, inside: { back: '#e31837' } },
  { id: 'staples', match: /^staples/, kind: 'chain', template: 'stationery', fascia: '#cc0000', ink: '#ffffff', accent: '#ffffff', font: 'heavy', custom: true, inside: { back: '#cc0000', side: '#f1f1ef' } },
  { id: 'bcliquor', match: /^bc liquor/, kind: 'chain', template: 'liquor', fascia: '#004a7c', ink: '#ffffff', accent: '#ffcc00', font: 'heavy', caps: true },
  { id: 'fido', match: /^fido/, kind: 'chain', template: 'phone', fascia: '#ffd200', ink: '#1a1a1a', accent: '#1a1a1a', font: 'heavy', caps: true },
  { id: 'wirelesswave', match: /^wireless ?wave/, kind: 'chain', template: 'phone', fascia: '#ffffff', ink: '#0068b3', accent: '#7ac143', font: 'heavy' },
  { id: 'runningroom', match: /^running room/, kind: 'chain', template: 'apparel', fascia: '#1a1a1a', ink: '#ffffff', accent: '#d71920', font: 'heavy', caps: true },
  { id: 'bodyenergy', match: /^body energy/, kind: 'chain', template: 'supplements', fascia: '#111111', ink: '#ffffff', accent: '#8cc63f', font: 'heavy', caps: true },
  { id: 'merit', match: /^merit travel/, kind: 'chain', template: 'travel', fascia: '#ffffff', ink: '#00539f', accent: '#00539f', font: 'sans' },
  { id: 'bluechip', match: /^blue chip/, kind: 'local', template: 'cafe', fascia: '#123b7a', ink: '#ffffff', accent: '#f2c230', font: 'round', custom: true },
  { id: 'unclefatihs', match: /^uncle fatih/, kind: 'local', template: 'pizza', fascia: '#e2231a', ink: '#ffd200', accent: '#1a1a1a', font: 'heavy', custom: true, inside: { back: '#f2c230', floor: '#b3542f' } },
  { id: 'grandnoodle', match: /^grand noodle/, kind: 'local', template: 'noodle', fascia: '#9e1b20', ink: '#f6d47a', accent: '#1d1d1d', font: 'serif' },
  { id: 'thepit', match: /^the pit$/, kind: 'local', template: 'pub', fascia: '#111111', ink: '#e4002b', accent: '#e4002b', font: 'heavy', caps: true },
  { id: 'koerners', match: /^koerner/, kind: 'local', template: 'pub', fascia: '#24402e', ink: '#f0e2b6', accent: '#8a5a2b', font: 'serif' },
  { id: 'magdas', match: /^magda/, kind: 'local', template: 'convenience', fascia: '#1f7a4c', ink: '#ffffff', accent: '#ffd24a', font: 'round' },
  { id: 'honourroll', match: /^honour roll/, kind: 'local', template: 'sushi', fascia: '#1a1a1a', ink: '#f4f1ea', accent: '#c8102e', font: 'sans' },
  { id: 'loafe', match: /^loafe/, kind: 'local', template: 'cafe', fascia: '#f1e6d2', ink: '#5a3b22', accent: '#5a3b22', font: 'serif' },
  { id: 'bookstore', match: /^ubc bookstore/, kind: 'local', template: 'books', fascia: '#002145', ink: '#ffffff', accent: '#0055b7', font: 'sans', caps: true },
  { id: 'bikekitchen', match: /^ubc bike kitchen/, kind: 'local', template: 'bike', fascia: '#f2b705', ink: '#1a1a1a', accent: '#1a1a1a', font: 'slab', caps: true },
];

const norm = (n) => n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, '').trim();

/** The brand a shop name belongs to, or null. */
export function brandOf(name) {
  const n = norm(name || '');
  return BRANDS.find((b) => b.match.test(n)) || null;
}
