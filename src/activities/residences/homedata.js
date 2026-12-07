// Residence units: the one unit type each building leases or sells, after UBC Student Housing's room types (handoffs/fidelity/residences.md). Pure data: the
// economy rules (economy/actions.js), prices (economy/prices.js), the Worker and tools all load it.
// `office` heads the notice when it isn't UBC Student Housing. `door` is where the lobby kit stands outside the front door, [x, z, yaw] with yaw facing out; `locker` the slots kept outside the backpack; `hooks` the display hooks the
// trophy wall shows; `deal` is 'rent' (prepaid real weeks) or 'buy' (owned outright); `share` how many residents share the plan's floor (1 when absent).
export const UNITS = [
  { id: 'totem', name: 'Totem Park dorm room', building: 'Nootka House', door: [-640.0, 206.2, -1.088], deal: 'rent', locker: 60, hooks: 2 },
  { id: 'hemlesem', name: 'Totem Park connected single', building: 'həm’ləsəm’ House', door: [-456.0, 214.0, 2.056], deal: 'rent', locker: 70, hooks: 2 },
  { id: 'vanier', name: 'Place Vanier single room', building: 'Robson House', door: [-990.0, -386.8, 2.065], deal: 'rent', locker: 60, hooks: 2 },
  { id: 'vaniershared', name: 'Place Vanier shared room', building: 'Okanagan House', door: [-950.1, -415.1, 2.062], deal: 'rent', locker: 40, hooks: 1, share: 2 },
  { id: 'orchard', name: 'Orchard Commons connected single', building: 'Bartlett House', door: [-468.2, 48.7, 0.483], deal: 'rent', locker: 75, hooks: 3 },
  { id: 'orchardshared', name: 'Orchard Commons shared room', building: 'Braeburn House', door: [-501.6, -48.2, 2.063], deal: 'rent', locker: 50, hooks: 2, share: 2 },
  { id: 'gage', name: 'Walter Gage six-bedroom suite', building: 'Walter Gage Residence', door: [-395.3, -1018.1, -2.653], deal: 'rent', locker: 80, hooks: 3, share: 6 },
  { id: 'fairview', name: 'Fairview Crescent townhouse room', building: 'Fairview Crescent Residence', door: [300.7, -263.2, 0.389], deal: 'rent', locker: 90, hooks: 3, share: 3 },
  { id: 'ponderosa', name: 'Ponderosa Commons studio', building: 'Oak House', door: [-819.6, -380.5, 0.494], deal: 'rent', locker: 130, hooks: 4 },
  { id: 'saltwater', name: 'tə šxʷhəleləm̓s tə k̓ʷaƛ̓kʷəʔaʔɬ studio', building: 'Orca House', door: [-403.9, -909.1, -1.072], deal: 'rent', locker: 140, hooks: 4 },
  { id: 'brock', name: 'Brock Commons studio', building: 'Brock Commons - Tallwood House', door: [-503.6, -1005.6, -2.649], deal: 'rent', locker: 150, hooks: 4 },
  { id: 'wesbrook', name: 'Wesbrook Village condo', building: 'Wesbrook Tower', office: 'Wesbrook Village', door: [713.3, 585.5, -2.633], deal: 'buy', locker: 400, hooks: 8 },
];

/** Wall colours a unit can be painted, index 0 the colour it comes in: white, sage, sand, sky, blush, charcoal. */
export const PAINTS = ['#eeebe4', '#d9e3d6', '#e8dcc6', '#d6e0ea', '#ecd9d6', '#4a535a'];

/**
 * The home key's recall (recall.js): stand still for `channel` s and the key takes you to your room; the room's door then
 * lets you out where you stood. One recall per `cooldown` ms, checked by the Worker too (economy/actions.js 'recall').
 */
export const RECALL = { channel: 6, cooldown: 5 * 60 * 1000 };

export const UNIT = Object.fromEntries(UNITS.map((u) => [u.id, u]));

/** The most a locker of any unit holds: a saved locker is never cut below it, whatever unit it belongs to. */
export const LOCKER_MAX = Math.max(...UNITS.map((u) => u.locker));

/** The unit whose lobby kit is nearest (x, z), within r metres, or null: where a friend at home (presence) lives. */
export function unitNear(x, z, r = 20) {
  let best = null, bd = r;
  for (const u of UNITS) {
    const d = Math.hypot(u.door[0] - x, u.door[1] - z);
    if (d < bd) { bd = d; best = u; }
  }
  return best;
}

/** A friend's status line while they are in their unit's realm. */
export function atHome(x, z) {
  const u = unitNear(x, z);
  return u ? 'At home · ' + u.building : 'At home';
}
