// Paintball weapons and rules as plain data: the client (combat/) and the Region Durable Object (server/region.js,
// which vouches for shots and hits) both read them. Pure: imports nothing.

export const WEAPONS = [
  {
    id: 'marker', name: 'Rifle', mode: 'auto', rate: 0.11, mag: 30, reload: 1.6,
    speed: 150, gravity: 1, drag: 0.06, size: 1, range: 170, adsFov: 38, kick: 0.55,
    spread: { hip: 0.01, ads: 0.0025, move: 0.0022, air: 0.014, bloom: 0.0013 },
    damage: 20,
    muzzle: [0, -0.045, -0.575], sight: 0.03, grip: [0, -0.13, 0.03], fore: [0, -0.1, -0.27], trigger: [0, -0.104, -0.024],
    hip: [0.1, -0.085, -0.24], adsZ: -0.335,
    inspect: 2.4,
  },
  {
    id: 'scatter', name: 'Scatter', mode: 'semi', rate: 0.85, mag: 6, reload: 1.9,
    speed: 95, gravity: 1, drag: 0.25, size: 0.72, range: 80, adsFov: 52, kick: 1.1,
    spread: { hip: 0.004, ads: 0.003, move: 0.0016, air: 0.01, bloom: 0.002 },
    pellets: 9, cone: { hip: 0.05, ads: 0.014 }, damage: 16, cycle: { delay: 0.2, dur: 0.32, dist: 0.075 }, foreMoves: true,
    muzzle: [0, -0.038, -0.53], sight: 0.018, grip: [0, -0.125, 0.045], fore: [0, -0.098, -0.27], trigger: [0, -0.1, 0.0],
    hip: [0.1, -0.09, -0.22], adsZ: -0.32, screen: { at: [-0.0305, -0.04, -0.01], size: [0.07, 0.04] },
  },
  {
    id: 'longshot', name: 'Sniper', mode: 'charge', rate: 1.1, mag: 5, reload: 2.1, charge: 0.75,
    speed: 150, speedMax: 320, gravity: 0.7, drag: 0.03, size: 1, range: 320, adsFov: 7, kick: 0.9,
    spread: { hip: 0.014, ads: 0.0008, move: 0.003, air: 0.02, bloom: 0.002 },
    damage: 30, damageMax: 150, cycle: { dist: 0.05 },
    muzzle: [0, -0.045, -0.76], sight: 0.03, grip: [0, -0.128, 0.05], fore: [0, -0.1, -0.25], trigger: [0, -0.1, 0.004],
    hip: [0.1, -0.088, -0.22], adsZ: -0.3,
    inspect: 2.8,
  },
  {
    id: 'knife', name: 'Karambit', mode: 'melee', rate: 0.5, mag: 1, reload: 0, range: 2.4, kick: 0.3,
    damage: 55, size: 0.7, swing: 0.34,
    muzzle: [0, -0.2, -0.12], sight: 0, grip: [0, -0.12, 0.02], fore: null, trigger: null,
    hip: [0.11, 0.0, -0.27], adsZ: -0.3,
    inspect: 1.1,
  },
];

export const CLUB_WEAPONS = {
  bow: {
    id: 'bow', name: 'Recurve bow', mode: 'charge', rate: 0.75, mag: 6, pods: 0, reload: 0.5, charge: 1.1, quiet: true,
    speed: 26, speedMax: 58, range: 120, adsFov: 30, kick: 0.25,
    spread: { hip: 0.012, ads: 0.0012, move: 0.004, air: 0.02, bloom: 0 },
    cycle: { dist: 0.09 },
    muzzle: [0, -0.04, -0.9], sight: 0.04, grip: [0.0, -0.06, -0.24], fore: [-0.01, -0.12, -0.46], trigger: [0, -0.06, -0.24],
    hip: [0.06, -0.06, -0.12], adsZ: -0.2,
  },
};

/** The paintball slots in order (keys 1 to 3); the shotgun (scatter) stays known to the region but is out of the loadout. */
export const LOADOUT = ['marker', 'longshot', 'knife'].map((id) => WEAPONS.find((w) => w.id === id));
export const DEFAULT_WEAPON = WEAPONS[0];
const BY_ID = new Map(WEAPONS.map((w) => [w.id, w]));
export const weaponById = (id) => BY_ID.get(id) || DEFAULT_WEAPON;

/** Body hits: health, the head multiplier, regeneration (per second, from this many seconds after the last hit) and bounties in cents. */
/**
 * Body hits: health, the head multiplier, regeneration (per second, from this many seconds after the last hit) and bounties in cents.
 * After a knockout: `knock` s of the knock screen, at most `downMax` s down before the region lets the player act again, then `shield` s
 * of spawn protection (no damage taken, no shots fired). `exitLock` s after a hit given to or taken from a player, paintball mode can't be left.
 * `lowAmmo` is the share of a magazine below which the count turns red; shots sound hollow from `hollow` down.
 */
export const PAINTBALL = { health: 150, headshot: 2, regen: 25, regenAfter: 4, bounty: { npc: 300, player: 800 }, bountyEvery: 60, knock: 1.6, downMax: 15, shield: 3, exitLock: 10, lowAmmo: 0.2, hollow: 0.4 };

/** The most damage one ball of a weapon can do at a charge (0 to 1), on the head. */
export const damageCap = (w, charge = 1) => Math.round((w.damageMax ? w.damage + (w.damageMax - w.damage) * Math.max(0, Math.min(1, charge)) : w.damage) * PAINTBALL.headshot);
