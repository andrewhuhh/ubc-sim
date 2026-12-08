// Residences: residence (a complex, or one standalone building) > building > unit. A unit is one of the room types the
// residence leases or sells, after UBC Student Housing's room types (handoffs/fidelity/residences.md); a resident picks
// it and any building of its residence at the residence's one leasing office. Pure data: the economy rules
// (economy/actions.js), prices (economy/prices.js), the Worker and tools all load it.
// `res` is the unit's residence, `b` its default building (where the unit stood before buildings could be chosen, so a
// save without a building keeps its door). `office` heads the notice when it isn't UBC Student Housing. `locker` the
// slots kept outside the backpack; `hooks` the display hooks the trophy wall shows; `deal` is 'rent' (prepaid real
// weeks) or 'buy' (owned outright); `share` how many residents share the plan's floor (1 when absent).
export const UNITS = [
  { id: 'totem', name: 'Totem Park dorm room', res: 'totem', b: 'nootka', deal: 'rent', locker: 60, hooks: 2 },
  { id: 'hemlesem', name: 'Totem Park connected single', res: 'totem', b: 'hemlesem', deal: 'rent', locker: 70, hooks: 2 },
  { id: 'vanier', name: 'Place Vanier single room', res: 'vanier', b: 'robson', deal: 'rent', locker: 60, hooks: 2 },
  { id: 'vaniershared', name: 'Place Vanier shared room', res: 'vanier', b: 'okanagan', deal: 'rent', locker: 40, hooks: 1, share: 2 },
  { id: 'orchard', name: 'Orchard Commons connected single', res: 'orchard', b: 'bartlett', deal: 'rent', locker: 75, hooks: 3 },
  { id: 'orchardshared', name: 'Orchard Commons shared room', res: 'orchard', b: 'braeburn', deal: 'rent', locker: 50, hooks: 2, share: 2 },
  { id: 'gage', name: 'Walter Gage six-bedroom suite', res: 'gage', b: 'gagenorth', deal: 'rent', locker: 80, hooks: 3, share: 6 },
  { id: 'fairview', name: 'Fairview Crescent townhouse room', res: 'fairview', b: 'fairview', deal: 'rent', locker: 90, hooks: 3, share: 3 },
  { id: 'ponderosa', name: 'Ponderosa Commons studio', res: 'ponderosa', b: 'oak', deal: 'rent', locker: 130, hooks: 4 },
  { id: 'saltwater', name: 'tə šxʷhəleləm̓s tə k̓ʷaƛ̓kʷəʔaʔɬ studio', res: 'saltwater', b: 'orca', deal: 'rent', locker: 140, hooks: 4 },
  { id: 'brock', name: 'Brock Commons studio', res: 'brock', b: 'tallwood', deal: 'rent', locker: 150, hooks: 4 },
  { id: 'wesbrook', name: 'Wesbrook Village condo', res: 'wesbrook', b: 'wesbrook', office: 'Wesbrook Village', deal: 'buy', locker: 400, hooks: 8 },
];

/**
 * The residences and their buildings, by their real names (data/campus.json, or UBC's where the map has none). `office`
 * is the residence's front desk, whose door holds its one leasing kit (lobby.js). A `door` is where a lobby point stands
 * outside a main entrance, [x, z, yaw] with yaw facing out, 3 m out from the wall. `src` says where it came from:
 * 'verified' (a UBC GIS or OSM entrance, checked by Mapper), 'estimate' (Mapper's best wall where the entrance point lies
 * inside the outline) or 'legacy' (the door the game used before, unchecked). Everyone sees an entrance but an
 * estimated one, which only stands for its own resident (units.js).
 */
export const RESIDENCES = [
  { id: 'totem', name: 'Totem Park', office: { name: 'Coquihalla Common Block', door: [-601.0, 294.6, 0.49] }, buildings: [
    { id: 'nootka', name: 'Nootka House', door: [-640.0, 206.2, -1.088], src: 'verified' },
    { id: 'hemlesem', name: 'həm’ləsəm’ House', door: [-487.5, 172.0, 2.065], src: 'verified' },
    { id: 'cesnaem', name: 'c̓əsnaʔəm House', door: [-493.8, 400.0, 1.195], src: 'verified' },
    { id: 'dene', name: 'Dene House', door: [-632.0, 187.2, 2.067], src: 'verified' },
    { id: 'haida', name: 'Haida House', door: [-593.7, 347.1, -1.067], src: 'verified' },
    { id: 'kwakiutl', name: 'Kwakiutl House', door: [-554.7, 129.6, 0.488], src: 'verified' },
    { id: 'qelexen', name: 'q’ələχən House', door: [-490.9, 153.2, 2.082], src: 'verified' },
    { id: 'salish', name: 'Salish House', door: [-589.1, 321.8, 2.07], src: 'verified' },
    { id: 'shuswap', name: 'Shuswap House', door: [-580.9, 126.1, -2.654], src: 'verified' },
  ] },
  { id: 'vanier', name: 'Place Vanier', office: { name: 'Gordon Shrum Common Block', door: [-1041.9, -486.9, -2.648] }, buildings: [
    { id: 'robson', name: 'Robson House', door: [-1000.5, -392.0, -2.636], src: 'verified' },
    { id: 'okanagan', name: 'Okanagan House', door: [-979.2, -436.4, -1.074], src: 'verified' },
    { id: 'hamber', name: 'Aldyen Hamber House', door: [-1049.1, -512.6, 0.488], src: 'verified' },
    { id: 'cariboo', name: 'Cariboo House', door: [-1037.3, -347.5, 2.066], src: 'verified' },
    { id: 'mawdsley', name: 'Dorothy Mawdsley House', door: [-1075.6, -471.0, 2.059], src: 'verified' },
    { id: 'kootenay', name: 'Kootenay House', door: [-964.7, -359.4, 0.505], src: 'verified' },
    { id: 'korea', name: 'Korea House', door: [-1124.7, -451.4, 0.493], src: 'verified' },
    { id: 'mackenzie', name: 'Margaret Mackenzie House', door: [-1074.1, -559.5, 0.496], src: 'verified' },
    { id: 'ross', name: 'Phyllis Ross House', door: [-1087.0, -547.8, -2.654], src: 'verified' },
    { id: 'lett', name: 'Sherwood Lett House', door: [-961.3, -330.4, -1.091], src: 'verified' },
    { id: 'tec', name: 'Tec De Monterrey', door: [-1087.6, -400.5, -2.645], src: 'verified' },
    { id: 'tweedsmuir', name: 'Tweedsmuir House', door: [-991.2, -344.2, -2.646], src: 'verified' },
  ] },
  { id: 'orchard', name: 'Orchard Commons', office: { name: 'Orchard Commons', door: [-459.9, 44.2, 0.491] }, buildings: [
    { id: 'bartlett', name: 'Bartlett House', door: [-468.2, 48.7, 0.483], src: 'verified' },
    { id: 'braeburn', name: 'Braeburn House', door: [-521.9, -27.9, 0.483], src: 'verified' },
  ] },
  { id: 'ponderosa', name: 'Ponderosa Commons', office: { name: 'Oak House', door: [-819.6, -380.5, 0.494] }, buildings: [
    { id: 'oak', name: 'Oak House', door: [-819.6, -380.5, 0.494], src: 'verified' },
    { id: 'arbutus', name: 'Arbutus House', door: [-831.9, -330.3, -2.667], src: 'verified' },
    { id: 'cedar', name: 'Cedar House', door: [-839.6, -413.6, 0.48], src: 'verified' },
    { id: 'maple', name: 'Maple House', door: [-831.9, -330.3, -2.667], src: 'verified' },
    { id: 'spruce', name: 'Spruce House', door: [-734.9, -345.5, -1.082], src: 'verified' },
  ] },
  { id: 'gage', name: 'Walter Gage', office: { name: 'Walter Gage Residence', door: [-370.6, -985.8, 0.488] }, buildings: [
    { id: 'gagenorth', name: 'North Tower', door: [-400.2, -1017.1, 0.499], src: 'verified' },
    { id: 'gagesouth', name: 'South Tower', door: [-380.6, -979.1, -2.642], src: 'verified' },
    { id: 'gageeast', name: 'East Tower', door: [-355.7, -1010.0, -1.079], src: 'verified' },
  ] },
  { id: 'saltwater', name: 'tə šxʷhəleləm̓s tə k̓ʷaƛ̓kʷəʔaʔɬ', office: { name: 'Sturgeon House', door: [-297.1, -949.8, 0.485] }, buildings: [
    { id: 'orca', name: 'Orca House', door: [-350.6, -921.2, 0.488], src: 'verified' },
    { id: 'sturgeon', name: 'Sturgeon House', door: [-297.1, -949.8, 0.485], src: 'verified' },
    { id: 'herring', name: 'Herring House', door: [-236.8, -984.6, 1.679], src: 'estimate' },
    { id: 'seaotter', name: 'Sea Otter House', door: [-266.5, -1058.6, -1.454], src: 'verified' },
    { id: 'octopus', name: 'Octopus House', door: [-257.2, -1107.7, 0.494], src: 'verified' },
  ] },
  { id: 'brock', name: 'Brock Commons', office: { name: 'Brock Commons North', door: [-584.7, -976.9, 0.504] }, buildings: [
    { id: 'tallwood', name: 'Brock Commons - Tallwood House', door: [-503.6, -1005.6, -2.649], src: 'verified' },
    { id: 'brocknorth', name: 'Brock Commons North', door: [-584.7, -976.9, 0.504], src: 'verified' },
    { id: 'brocksouth', name: 'Brock Commons South', door: [-553.7, -974.9, -2.644], src: 'verified' },
  ] },
  { id: 'fairview', name: 'Fairview Crescent', office: { name: 'Fairview Crescent Residence', door: [300.7, -263.2, 0.389] }, buildings: [{ id: 'fairview', name: 'Fairview Crescent Residence', door: [300.7, -263.2, 0.389], src: 'legacy' }] },
  { id: 'wesbrook', name: 'Wesbrook Village', office: { name: 'Wesbrook Tower', door: [713.3, 585.5, -2.633] }, buildings: [{ id: 'wesbrook', name: 'Wesbrook Tower', door: [713.3, 585.5, -2.633], src: 'verified' }] },
];

/** Wall colours a unit can be painted, index 0 the colour it comes in: white, sage, sand, sky, blush, charcoal. */
export const PAINTS = ['#eeebe4', '#d9e3d6', '#e8dcc6', '#d6e0ea', '#ecd9d6', '#4a535a'];

/**
 * The home key's recall (recall.js): stand still for `channel` s and the key takes you to your room; the room's door then
 * lets you out where you stood. One recall per `cooldown` ms, checked by the Worker too (economy/actions.js 'recall').
 */
export const RECALL = { channel: 6, cooldown: 5 * 60 * 1000 };

export const UNIT = Object.fromEntries(UNITS.map((u) => [u.id, u]));
export const RESIDENCE = Object.fromEntries(RESIDENCES.map((r) => [r.id, { ...r, units: UNITS.filter((u) => u.res === r.id).map((u) => u.id) }]));
export const BUILDINGS = RESIDENCES.flatMap((r) => r.buildings.map((b) => ({ ...b, res: r.id })));
export const BUILDING = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));

/** The most a locker of any unit holds: a saved locker is never cut below it, whatever unit it belongs to. */
export const LOCKER_MAX = Math.max(...UNITS.map((u) => u.locker));

/** The building a home of `unit` stands in: `b` when it is in the unit's residence, else the unit's default. */
export const buildingFor = (unit, b) => (BUILDING[b]?.res === UNIT[unit]?.res ? b : UNIT[unit]?.b);

const SITES = new Map();
/**
 * A unit in one of its residence's buildings, as the world draws it: the unit's fields, with `b`, `building` (the
 * building's name) and `door` the building's. The same object for the same pair, so callers can compare them.
 */
export function siteOf(unit, b) {
  const u = UNIT[unit];
  if (!u) return null;
  const at = BUILDING[buildingFor(unit, b)], key = unit + '@' + at.id;
  if (!SITES.has(key)) SITES.set(key, { ...u, b: at.id, building: at.name, door: at.door, src: at.src });
  return SITES.get(key);
}

/** The site of the account's home (economy/actions.js `home`), or null without one. */
export const homeSite = (home) => siteOf(home?.unit, home?.b);

const TAG = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/**
 * A resident's synthetic unit tag in a building, e.g. 'SIM-4F7K': the same for an account and building every time,
 * made up from the account id, never a real room number or address.
 */
export function unitTag(account, b) {
  let h = 2166136261;
  for (const ch of String(account) + '@' + b) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  let t = '';
  for (let i = 0; i < 4; i++, h = Math.floor(h / 32)) t += TAG[h % 32];
  return 'SIM-' + t;
}

/** The building whose lobby point is nearest (x, z), within r metres, or null: where a friend at home (presence) lives. */
export function buildingNear(x, z, r = 20) {
  let best = null, bd = r;
  for (const b of BUILDINGS) {
    const d = Math.hypot(b.door[0] - x, b.door[1] - z);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

/** A friend's status line while they are in their unit's realm. */
export function atHome(x, z) {
  const b = buildingNear(x, z);
  return b ? 'At home · ' + b.name : 'At home';
}
