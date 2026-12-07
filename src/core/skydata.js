// Rare sky events: the one table that tunes them (core/gametime.js schedules them from the server clock). Pure data.
const HOUR = 3600000;

/**
 * Each kind rolls once per `slot` with chance `week` / 7 (so `week` is its rolls per real week; the slot is a real
 * day). A roll falls at a seeded time in the slot, then the event starts at the first `step` within `scan` whose
 * sky allows it: the `seasons` it can happen in, the weather `kinds` it starts in, and for a `night` event a sun below
 * `dark` (sine of its elevation) now and `settle` later. It shows for `mins` real minutes: a night event only in the
 * dark, so its window runs on through the game days between until it has shown that long. While it runs it holds its
 * sky: a spell outside its `kinds` turns to its `keeps` kind, and `snowfall` is its own `weather` throughout.
 * `fade` is how long the look takes to come and go at either end; `label`, `hint` and `color` make its line in Global.
 */
export const SKY = {
  seed: 0x5ca1ab1e,
  slot: 24 * HOUR,
  scan: 6 * HOUR,
  step: 5 * 60000,
  settle: 3 * 60000,
  dark: -0.1,
  fade: 90000,
  forcedMax: 6 * HOUR,
  events: {
    meteors: { label: 'Meteor shower', hint: 'look up', color: 'var(--ui-hud-ink)', week: 1.5, mins: [20, 40], night: true, kinds: ['clear'], keeps: 'clear' },
    aurora: { label: 'Aurora borealis', hint: 'look north', color: 'var(--ui-green-ink)', week: 1, mins: [20, 35], night: true, kinds: ['clear'], keeps: 'clear', seasons: ['fall', 'winter', 'spring'] },
    bioglow: { label: 'Bioluminescent water', hint: 'the sea is glowing', color: 'var(--ui-blue)', week: 1.5, mins: [25, 40], night: true, kinds: ['clear', 'cloudy', 'fog'], keeps: 'cloudy', seasons: ['summer', 'fall'], sea: true },
    snowfall: { label: 'Snowfall', hint: 'a cold front rolls in', color: 'var(--ui-white)', week: 1, mins: [20, 40], kinds: ['cloudy', 'rain'], weather: 'snow', seasons: ['fall', 'winter', 'spring'] },
  },
};

/** The look's own deterministic schedules (render/skyevents.js): shooting stars and a thunderstorm's lightning. */
export const SKY_LOOK = {
  meteors: { slot: 250, p: 0.09, lowP: 0.045, fireball: 0.06, pool: 4, life: [0.35, 0.9], len: [0.12, 0.38], radiant: [0.62, 0.55, -0.56] },
  lightning: { slot: 1000, p: 0.085, lowP: 0.085, thunder: [0.8, 4.5] },
};
