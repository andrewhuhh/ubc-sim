// Residence units: the one unit type each building leases or sells (handoffs/fidelity/residences.md). Pure data: the
// economy rules (economy/actions.js), prices (economy/prices.js), the Worker and tools all load it.
// `door` is where the lobby kit stands outside the front door, [x, z, yaw] with yaw facing out; `locker` the slots kept outside the backpack; `hooks` the display hooks the
// trophy wall shows; `deal` is 'rent' (prepaid real weeks) or 'buy' (owned outright).
export const UNITS = [
  { id: 'totem', name: 'Totem Park dorm room', building: 'Nootka House', door: [-640.0, 206.2, -1.088], deal: 'rent', locker: 60, hooks: 2 },
  { id: 'brock', name: 'Brock Commons studio', building: 'Brock Commons - Tallwood House', door: [-508.9, -1002.9, -2.649], deal: 'rent', locker: 150, hooks: 4 },
  { id: 'wesbrook', name: 'Wesbrook Village condo', building: 'Wesbrook Tower', door: [712.1, 605.1, -1.076], deal: 'buy', locker: 400, hooks: 8 },
];

/** Wall colours a unit can be painted, index 0 the colour it comes in: white, sage, sand, sky, blush, charcoal. */
export const PAINTS = ['#eeebe4', '#d9e3d6', '#e8dcc6', '#d6e0ea', '#ecd9d6', '#4a535a'];

export const UNIT = Object.fromEntries(UNITS.map((u) => [u.id, u]));

/** The most a locker of any unit holds: a saved locker is never cut below it, whatever unit it belongs to. */
export const LOCKER_MAX = Math.max(...UNITS.map((u) => u.locker));
