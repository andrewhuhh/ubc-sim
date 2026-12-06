export const FEST = { name: 'Wreck Beach Night Market & Games', at: [-1258, -112], heading: 270 };
/** The race track beside the market (activities/casino/derby.js): the oval's centre, and circles that cover it, its booth and bleachers. */
export const DERBY = { at: [FEST.at[0] - 3, FEST.at[1] + 52] };
export const DERBY_KEEP = [[DERBY.at[0], DERBY.at[1] - 12, 18], [DERBY.at[0], DERBY.at[1] + 12, 18], [DERBY.at[0] + 17, DERBY.at[1], 12]];
export const FESTIVAL_PLACES = [
  { name: FEST.name + ' · blackjack, roulette, dice and poker', x: FEST.at[0], z: FEST.at[1], kind: 'club' },
  { name: 'Wreck Beach Derby · horse races', x: DERBY.at[0], z: DERBY.at[1], kind: 'club' },
];

/** The rebuilt venues: each runs on the spots its interior's layout tags with its id (activities/kit/socialkit.js Site). */
export const VENUES_OPEN = false;

/**
 * Blue Chip Cafe, the AMS's cookie and coffee counter in the Nest's south-west pod since June 2024 (places/nest/level1.js):
 * work a counter shift. Menu prices are in economy/prices.js MENU; the lunch rush runs from `rush[0]` to `rush[1]` game hours.
 */
export const BLUECHIP = {
  id: 'bluechip', kind: 'shift', name: 'Blue Chip Cookies', place: { id: 426 }, where: 'AMS Student Nest, level 1',
  menu: [
    { id: 'chip', name: 'Chocolate chip cookie', short: 'Cookie' },
    { id: 'donut', name: 'Donut', short: 'Donut' },
    { id: 'latte', name: 'Latte', short: 'Latte' },
  ],
  shift: 75, patience: [15, 10], gap: [5.5, 2.6], rush: [11.5, 13.5], rushName: 'Lunch rush',
  sign: { bg: '#123b7a', ink: '#ffffff', accent: '#f2c230', title: 'Blue Chip', sub: 'COOKIES · COFFEE' },
  thanks: ['Thank you!', 'Perfect, thanks!', 'You\'re a lifesaver.', 'Still warm. Amazing.', 'Exactly what I needed before my midterm.'],
  angry: ['Never mind, I\'ll be late for class.', 'Forget it, the line\'s too long.', 'I\'ll try Tim\'s instead.'],
};

/**
 * The UBC Dance Club's Latin night in the Nest's Great Hall (2404, places/nest/upper.js): a cha-cha routine on the beat.
 * The club teaches the ten international ballroom dances and holds its socials in the Nest, the Great Hall among them.
 * A bar's steps fall on `offsets` (beats into the bar: two, three, four-and-one), from `loop` in turn.
 */
export const DANCE = {
  id: 'dance', kind: 'dance', name: 'UBC Dance Club', room: 'Great Hall', place: { id: 426 }, where: 'AMS Student Nest, level 2', bpm: 120, bars: 12,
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
  coach: { name: 'Elena', role: 'Instructor', lines: ['Welcome to Latin night! Stand on the gold tape and join in.', 'Cha-cha starts on two: two, three, cha-cha-cha.', 'Small steps! Your hips do the work, not your feet.', 'Eyes up, watch the mirror, not your shoes.'] },
  desk: { name: 'Grace', role: 'Club exec', lines: ['Sign up here! Membership covers every class this term.', 'Newcomer classes run three nights a week, all levels welcome.', 'Socials are free for members and UBC students.'] },
  dancers: [
    ['Jun', ['I came for the free first lesson in first year. Still here!', 'Competition season is coming, so we drill the basics.']],
    ['Priya', ['Hit the arrow on the beat and you\'ll look great.', 'The chassé is three quick steps: cha-cha-cha.']],
    ['Mateo', ['Socials after class are the best part.', 'You\'re doing better than my first night.']],
  ],
};

/** Every venue, built by kind (activities/venues/venues.js). */
export const VENUES = [BLUECHIP, DANCE];

/** Where the venues show in the place index (world/places.js), in world metres. */
export const VENUE_PLACES = [
  { name: BLUECHIP.name + ' · counter shift, Nest level 1', x: -385.6, z: -640.9, kind: 'shop' },
  { name: DANCE.name + ' · ' + DANCE.room + ', Nest level 2', x: -354.8, z: -644.8, kind: 'club' },
];
