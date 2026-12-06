// The clubs' lent gear as plain data: the archery bow and the paint marker the cairn's painters use (clubgear.js lends
// them, gearview.js draws them in first person). Pure: imports nothing.

export const CLUB_WEAPONS = {
  bow: {
    id: 'bow', name: 'Recurve bow', mode: 'charge', rate: 0.75, mag: 6, pods: 0, reload: 0.5, charge: 1.1, quiet: true,
    speed: 26, speedMax: 58, range: 120, adsFov: 30, kick: 0.25,
    spread: { hip: 0.012, ads: 0.0012, move: 0.004, air: 0.02, bloom: 0 },
    cycle: { dist: 0.09 },
    muzzle: [0, -0.04, -0.9], sight: 0.04, grip: [0.0, -0.06, -0.24], fore: [-0.01, -0.12, -0.46], trigger: [0, -0.06, -0.24],
    hip: [0.06, -0.06, -0.12], adsZ: -0.2,
  },
  paint: {
    id: 'marker', name: 'Paint marker', mode: 'auto', rate: 0.11, mag: 30, reload: 1.6,
    speed: 150, gravity: 1, drag: 0.06, size: 1, range: 170, adsFov: 38, kick: 0.55,
    spread: { hip: 0.01, ads: 0.0025, move: 0.0022, air: 0.014, bloom: 0.0013 },
    muzzle: [0, -0.045, -0.575], sight: 0.03, grip: [0, -0.13, 0.03], fore: [0, -0.1, -0.27], trigger: [0, -0.104, -0.024],
    hip: [0.1, -0.085, -0.24], adsZ: -0.335,
  },
};

export const DEFAULT_WEAPON = CLUB_WEAPONS.bow;
