// Residence units: the one unit type each building leases or sells (handoffs/fidelity/residences.md). Pure data: the
// economy rules (economy/actions.js), prices (economy/prices.js), the Worker and tools all load it.
// `at` is the building's front door [x, z]; `locker` the slots kept outside the backpack; `hooks` the display hooks the
// trophy wall shows; `deal` is 'rent' (prepaid real weeks) or 'buy' (owned outright).
export const UNITS = [
  { id: 'totem', name: 'Totem Park dorm room', building: 'Nootka House', at: [-612, 203], deal: 'rent', locker: 60, hooks: 2 },
  { id: 'brock', name: 'Brock Commons studio', building: 'Brock Commons - Tallwood House', at: [-500, -995], deal: 'rent', locker: 150, hooks: 4 },
  { id: 'wesbrook', name: 'Wesbrook Village condo', building: 'Wesbrook Tower', at: [726, 598], deal: 'buy', locker: 400, hooks: 8 },
];

export const UNIT = Object.fromEntries(UNITS.map((u) => [u.id, u]));

/** The most a locker of any unit holds: a saved locker is never cut below it, whatever unit it belongs to. */
export const LOCKER_MAX = Math.max(...UNITS.map((u) => u.locker));
