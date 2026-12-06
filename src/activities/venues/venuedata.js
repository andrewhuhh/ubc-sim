export const DANCE = {
  name: 'UBC Dance Club', room: 'Great Hall', nest: 'AMS Student Nest', floor: 2, bpm: 118,
  /** The set's frame in the Nest's: shifted into the Great Hall (2404) over the drop-off, its mirror on the hall's north
   *  wall at grid line 11 (interiors/places/nest/upper.js HALL keeps the hall clear for it). */
  origin: [77.85, -2, 0],
  spot: [-31.5, -16], coach: [-41, -16], area: [-44, -14, -26, -6], bars: 12,
  offsets: [1, 2, 3, 3.5, 4],
  loop: [
    { name: 'Basic, forward half', m: 'FBLLL' },
    { name: 'Basic, back half', m: 'BFRRR' },
    { name: 'Basic, forward half', m: 'FBLLL' },
    { name: 'Basic, back half', m: 'BFRRR' },
    { name: 'New York to the right', m: 'RLLLL' },
    { name: 'New York to the left', m: 'LRRRR' },
  ],
  chords: [[69, 72, 76], [67, 71, 74], [65, 69, 72], [64, 68, 71]],
  window: { perfect: 0.06, great: 0.11, ok: 0.18 },
};

export const BLUECHIP = {
  name: 'Blue Chip Cookies', nest: 'AMS Student Nest', floor: 1, area: [10, 28, -23, -8],
  /** The set's frame in the Nest's: turned a quarter so its front faces the Upper Agora from the south-west pod, where Blue
   *  Chip moved in June 2024 (interiors/places/nest/level1.js keeps that bay). */
  origin: [18.5, -8, Math.PI / 2],
  stand: [17.5, -21.9], counter: { s0: 12, s1: 25, t: -20.6 }, door: [13, -8.6], exit: [10.6, -12],
  menu: [
    { id: 'chip', name: 'Chocolate chip cookie', short: 'Choc chip', price: 250, color: '#b07a45' },
    { id: 'double', name: 'Double chocolate cookie', short: 'Double choc', price: 275, color: '#4a2d1d' },
    { id: 'drip', name: 'Drip coffee', short: 'Coffee', price: 225, color: '#e8e2d6' },
    { id: 'latte', name: 'Latte', short: 'Latte', price: 450, color: '#f2a900' },
  ],
  shift: 75, patience: [15, 10], gap: [5.5, 2.6], lunch: [11.5, 13.5],
};

export const BOOKSTORE = {
  name: 'UBC Bookstore',
  items: [
    { id: 'cap', name: 'Thunderbirds cap', price: 1200, wear: { hat: 'cap' }, off: { hat: 'none' }, at: [3, -19.5] },
    { id: 'toque', name: 'UBC toque', price: 1000, wear: { hat: 'toque' }, off: { hat: 'none' }, at: [7.5, -13] },
    { id: 'scarf', name: 'Blue and gold scarf', price: 1400, wear: { scarf: 'ubc' }, off: { scarf: 'none' }, at: [4.5, -13] },
    { id: 'hoodie', name: 'UBC crest hoodie', price: 3000, wear: { top: 'hoodie', topColor: '#002145', crest: 'ubc' }, off: { crest: 'none' }, at: [14.5, -15] },
  ],
  till: [17.5, -21],
};

export const FEST = { name: 'Wreck Beach Night Market & Games', at: [-1258, -112], heading: 270 };
/** The race track beside the market (activities/casino/derby.js): the oval's centre, and circles that cover it, its booth and bleachers. */
export const DERBY = { at: [FEST.at[0] - 3, FEST.at[1] + 52] };
export const DERBY_KEEP = [[DERBY.at[0], DERBY.at[1] - 12, 18], [DERBY.at[0], DERBY.at[1] + 12, 18], [DERBY.at[0] + 17, DERBY.at[1], 12]];
export const FESTIVAL_PLACES = [
  { name: FEST.name + ' · blackjack, roulette, dice and poker', x: FEST.at[0], z: FEST.at[1], kind: 'club' },
  { name: 'Wreck Beach Derby · horse races', x: DERBY.at[0], z: DERBY.at[1], kind: 'club' },
];

const NEST_DOOR = { x: -366.6, z: -688.4 };

// The Nest venues (dance club, Blue Chip shifts, the bookstore) wait for their rooms in the new interiors.
export const VENUES_OPEN = false;

export const VENUE_PLACES = [
  { name: DANCE.name + ' · ' + DANCE.room + ', Nest level 2', ...NEST_DOOR, kind: 'club' },
  { name: BLUECHIP.name + ' · counter shift, Nest level 1', x: NEST_DOOR.x - 0.6, z: NEST_DOOR.z + 1.2, kind: 'shop' },
  { name: BOOKSTORE.name + ' · UBC merch', x: -447.3, z: -531.1, kind: 'shop' },
];
