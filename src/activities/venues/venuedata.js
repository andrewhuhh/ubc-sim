export const FEST = { name: 'Wreck Beach Night Market & Games', at: [-1258, -112], heading: 270 };
/** The race track beside the market (activities/casino/derby.js): the oval's centre, and circles that cover it, its booth and bleachers. */
export const DERBY = { at: [FEST.at[0] - 3, FEST.at[1] + 52] };
export const DERBY_KEEP = [[DERBY.at[0], DERBY.at[1] - 12, 18], [DERBY.at[0], DERBY.at[1] + 12, 18], [DERBY.at[0] + 17, DERBY.at[1], 12]];
export const FESTIVAL_PLACES = [
  { name: FEST.name + ' · blackjack, roulette, dice and poker', x: FEST.at[0], z: FEST.at[1], kind: 'club' },
  { name: 'Wreck Beach Derby · horse races', x: DERBY.at[0], z: DERBY.at[1], kind: 'club' },
];

/** The rebuilt venues: each runs on the spots its interior's layout tags with its id (activities/kit/socialkit.js Site). */
export const VENUES_OPEN = true;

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
 * DaBao Dim Sum & Bakery, UBC Food Services' counter in the old Ike's Café on the Irving K. Barber Learning Centre's second
 * floor since fall 2024 (places/ikb.js): bao, dim sum, tarts and bubble tea. A counter shift like Blue Chip's.
 */
export const DABAO = {
  id: 'dabao', kind: 'shift', name: 'DaBao Dim Sum & Bakery', place: { name: 'Irving K. Barber Learning Centre' }, where: 'Irving K. Barber Learning Centre, level 2',
  menu: [
    { id: 'hargow', name: 'Shrimp dumplings', short: 'Har gow' },
    { id: 'bao', name: 'BBQ pork bao', short: 'Bao' },
    { id: 'boba', name: 'Bubble tea', short: 'Boba' },
  ],
  shift: 75, patience: [16, 11], gap: [6, 2.8], rush: [11.5, 13.5], rushName: 'Lunch rush',
  sign: { bg: '#b3262d', ink: '#fff6e6', accent: '#f6c75a', title: 'DaBao', sub: 'DIM SUM · BAKERY' },
  thanks: ['Thank you!', 'Smells so good.', 'Perfect study fuel.', 'Thanks, back to the library.'],
  angry: ['I\'ll be late for my seminar.', 'Never mind, I\'ll eat later.', 'Forget it, the line\'s too long.'],
};

/** Words shared by the rhythm venues' prompts and cards (activities/venues/rhythm.js). */
const RHYTHM = { window: { perfect: 0.06, great: 0.11, ok: 0.18 }, offsets: [0, 1, 2, 3] };

/**
 * The UBC Dance Club's Latin night in the Nest's Great Hall (2404, places/nest/upper.js): a cha-cha routine on the beat.
 * The club teaches the ten international ballroom dances and holds its socials in the Nest, the Great Hall among them.
 * A bar's steps fall on `offsets` (beats into the bar: two, three, four-and-one), from `loop` in turn.
 */
export const DANCE = {
  ...RHYTHM, id: 'dance', kind: 'dance', name: 'UBC Dance Club', room: 'Great Hall', place: { id: 426 }, where: 'AMS Student Nest, level 2', bpm: 120, bars: 12, mark: 'floor',
  offsets: [1, 2, 3, 3.5, 4],
  lanes: ['F', 'B', 'L', 'R'], labels: { F: 'Rock forward', B: 'Rock back', L: 'Chassé left', R: 'Chassé right' },
  loop: [
    { name: 'Basic, forward half', m: 'FBLLL' },
    { name: 'Basic, back half', m: 'BFRRR' },
    { name: 'Basic, forward half', m: 'FBLLL' },
    { name: 'Basic, back half', m: 'BFRRR' },
    { name: 'New York to the right', m: 'RLLLL' },
    { name: 'New York to the left', m: 'LRRRR' },
  ],
  chords: [[69, 72, 76], [67, 71, 74], [65, 69, 72], [64, 68, 71]],
  sign: { bg: '#002145', ink: '#fbf7ee', accent: '#f2a900', title: 'UBC DANCE CLUB', sub: 'Latin night · Cha-cha' },
  text: {
    join: 'Join the cha-cha routine', stop: 'Stop dancing', left: 'You stepped off the floor. Come back any time!', off: 'You left the dance floor',
    done: ['Beautiful! You\'re ready for the social.', 'Nice work! Keep those hips loose.', 'Good start. Two, three, cha-cha-cha!'],
    chip: 'Dance', title: 'Cha-cha', paid: 'Club thanks you', first: 'First routine with the club!', again: 'on the gold tape dances again', heard: 'danced a {score} cha-cha with the UBC Dance Club',
  },
  coach: { name: 'Elena', role: 'Instructor', lines: ['Welcome to Latin night! Stand on the gold tape and join in.', 'Cha-cha starts on two: two, three, cha-cha-cha.', 'Small steps! Your hips do the work, not your feet.', 'Eyes up, watch the mirror, not your shoes.'] },
  desk: { name: 'Grace', role: 'Club exec', lines: ['Sign up here! Membership covers every class this term.', 'Newcomer classes run three nights a week, all levels welcome.', 'Socials are free for members and UBC students.'] },
  dancers: [
    ['Jun', ['I came for the free first lesson in first year. Still here!', 'Competition season is coming, so we drill the basics.']],
    ['Priya', ['Hit the arrow on the beat and you\'ll look great.', 'The chassé is three quick steps: cha-cha-cha.']],
    ['Mateo', ['Socials after class are the best part.', 'You\'re doing better than my first night.']],
  ],
};

/**
 * UBC Recreation's spin studio in the Life Building (ARC Main Level Studio, places/life/main.js): the instructor has lost
 * their voice, so the player leads the class from the front bike, a pedal stroke on each beat. The intervals come in a
 * shuffled order each class.
 */
export const SPIN = {
  ...RHYTHM, id: 'spin', kind: 'spin', name: 'ARC Spin', place: { name: 'Life Building' }, where: 'Life Building, main level', bpm: 116, bars: 16, mark: 'bike', shuffle: true,
  lanes: ['L', 'R'], labels: { L: 'Left pedal', R: 'Right pedal' },
  loop: [
    { name: 'Seated climb', m: 'LRLR', at: [0, 1, 2, 3] },
    { name: 'Sprint!', m: 'LRLRLRLR', at: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] },
    { name: 'Recover', m: 'LR', at: [0, 2] },
    { name: 'Jumps', m: 'LRLR', at: [0, 0.5, 2, 2.5] },
  ],
  chords: [[62, 65, 69], [58, 62, 65], [60, 64, 67], [57, 60, 64]],
  sign: { bg: '#1d1f23', ink: '#ffffff', accent: '#e2241b', title: 'ARC SPIN', sub: 'UBC Recreation' },
  text: {
    join: 'Lead the spin class', stop: 'Climb off', left: 'You climbed off the bike.', off: 'You left the instructor\'s bike',
    done: ['Podium ride! The class loved it.', 'Strong legs! Keep that cadence.', 'Good effort. Find the beat and push.'],
    chip: 'UBC Rec', title: 'Spin class', paid: 'Instructor pay', first: 'First class led!', again: 'on the front bike leads again', heard: 'led a {score} spin class at the ARC',
  },
  coach: { name: 'Mira', role: 'Spin instructor', lines: ['I lost my voice cheering at Thunderbird Stadium. Can you lead today?', 'Left, right, on the beat. They follow your legs.', 'Sprints are double time. Don\'t panic.', 'Recover means breathe. Two strokes a bar.'] },
  riders: [
    ['Owen', ['First spin class. My legs are already shaking.', 'Is it always this loud?']],
    ['Zara', ['I come every morning before my 8 am.', 'Jumps are the worst. I love them.']],
  ],
};

/**
 * UBC Choirs in the Chan Shun Concert Hall (places/chan/hall.js): the University Singers and the Choral Union perform
 * here. In an open rehearsal the player conducts from the podium, beating the four-beat pattern (down, left, right, up)
 * to the choir on the loft. Fermatas and pick-ups come in a shuffled order.
 */
export const CHOIR = {
  ...RHYTHM, id: 'choir', kind: 'choir', name: 'UBC Choirs', place: { id: 7955 }, where: 'Chan Centre, Chan Shun Concert Hall', bpm: 84, bars: 12, mark: 'podium', shuffle: true, drums: false,
  lanes: ['B', 'L', 'R', 'F'], labels: { B: 'Down', L: 'Left', R: 'Right', F: 'Up' },
  loop: [
    { name: 'Four-beat pattern', m: 'BLRF' },
    { name: 'Four-beat pattern', m: 'BLRF' },
    { name: 'Fermata: hold the downbeat', m: 'B', at: [0] },
    { name: 'Pick-up into the phrase', m: 'BLRFF', at: [0, 1, 2, 3, 3.5] },
  ],
  chords: [[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67]],
  sign: { bg: '#2a1f3d', ink: '#f5efe2', accent: '#d8b45a', title: 'UBC CHOIRS', sub: 'Open rehearsal' },
  text: {
    join: 'Take the podium', stop: 'Step down', left: 'You stepped off the podium.', off: 'You left the podium',
    done: ['Bravo! They breathed with you.', 'Lovely. Clearer downbeats next time.', 'Watch the pattern: down, left, right, up.'],
    chip: 'Chan Centre', title: 'Conducting', paid: 'Honorarium', first: 'First rehearsal conducted!', again: 'on the podium conducts again', heard: 'conducted UBC Choirs for {score} at the Chan Centre',
  },
  coach: { name: 'Grace', role: 'Choir director', lines: ['Take the podium. Down, left, right, up, and they follow your hands.', 'A fermata holds. Give the downbeat and wait.', 'The pick-up is a quick extra lift on the and of four.', 'This hall was built for voices. Listen to that ring.'] },
};

/**
 * The UBC Bookstore's apparel lobby (building 5465, places/bookstore/main.js): pick a piece off its display and pay for it
 * at the cash desk, then wear it or take it off at the display. Prices are in economy/prices.js MERCH; `wear` is the look
 * a piece puts on and `off` the one taking it off restores.
 */
export const BOOKSTORE = {
  id: 'bookstore', kind: 'merch', name: 'UBC Bookstore', place: { id: 5465 }, where: 'UBC Bookstore, main level',
  items: [
    { id: 'cap', name: 'Thunderbirds cap', wear: { hat: 'cap' }, off: { hat: 'none' } },
    { id: 'toque', name: 'UBC toque', wear: { hat: 'toque' }, off: { hat: 'none' } },
    { id: 'scarf', name: 'Blue and gold scarf', wear: { scarf: 'ubc' }, off: { scarf: 'none' } },
    { id: 'hoodie', name: 'UBC crest hoodie', wear: { top: 'hoodie', topColor: '#002145', crest: 'ubc' }, off: { crest: 'none' } },
  ],
  staff: { name: 'Hiro', role: 'Bookstore staff', lines: ['Grab something off a display and bring it here.', 'The crest hoodie is our best seller, especially in first year.', 'Textbooks are downstairs, past the wide stair.', 'Short on your card? Blue Chip and DaBao are hiring.'] },
  shoppers: {
    apparel: ['Clara', 'Shopping', ['I need a cap for the Homecoming game.', 'Blue and gold everything. Go Birds!']],
    books: ['Priya', 'Browsing', ['I came in for a pen and I\'m leaving with three novels.']],
    textbooks: ['Ravi', 'Looking for a textbook', ['This MATH 100 textbook costs how much?!', 'I should have bought it used.']],
  },
};

/**
 * Big Way Hot Pot UBC, upstairs in University Village (interiors/places/bigway.js): fill a bowl from the cooler, call its
 * price at the scale, choose a broth and eat it at a table. Ingredients and broths are in bigwaydata.js and the price and
 * the Guess the Pot terms in economy/prices.js HOTPOT. A diner sits on the numbered seat, in the layout's order.
 */
export const BIGWAY = {
  id: 'bigway', kind: 'hotpot', name: 'Big Way Hot Pot', place: { id: 7138 }, where: 'University Village, upstairs',
  staff: {
    till: { name: 'Wendy', role: 'Cashier', lines: ['Bowls are at the end of the cooler.', 'Udon is heavy. Tofu puffs weigh next to nothing.', 'Call it close enough and the bowl\u2019s free.'] },
    cook: { name: 'Leo', role: 'Cook', lines: ['Six broths, all hot.', 'The signature mala is the one with the kick.'] },
  },
  diners: [
    ['Jasmine', 2, ['I always go too heavy on the noodles.']],
    ['Marcus', 9, ['Forty cents off. So close!']],
    ['Aiko', 17, ['Tomato broth. Trust me.']],
    ['Dev', 26, ['One tongful too many. Story of my life.']],
    ['Lena', 31, ['I got the window seat!']],
  ],
  served: { picks: ['bokchoy', 'beef', 'enoki', 'lotus', 'fishball', 'shrimp', 'puff', 'corn'], broth: 'mala' },
  verdict: { free: ['You guessed the pot! It\u2019s on us.', 'Right on it! This one\u2019s free.'], near: ['So close! That\u2019s money off.'], miss: ['Not this time.', 'Good try.'] },
  thanks: ['Come back hungry!', 'See you next time!'],
};

/** Every venue, built by kind (activities/venues/venues.js). */
export const VENUES = [BLUECHIP, DABAO, DANCE, SPIN, CHOIR, BOOKSTORE, BIGWAY];

/** Where the venues show in the place index (world/places.js), in world metres. */
export const VENUE_PLACES = [
  { name: BLUECHIP.name + ' · counter shift, Nest level 1', x: -385.6, z: -640.9, kind: 'shop' },
  { name: DANCE.name + ' · ' + DANCE.room + ', Nest level 2', x: -354.8, z: -644.8, kind: 'club' },
  { name: DABAO.name + ' · counter shift, IKB level 2', x: -588.2, z: -741.7, kind: 'shop' },
  { name: SPIN.name + ' · spin class, Life Building', x: -383.3, z: -791.5, kind: 'club' },
  { name: CHOIR.name + ' · rehearsal, Chan Centre', x: -766.5, z: -1022.3, kind: 'club' },
  { name: BIGWAY.name + ' · Guess the Pot, University Village', x: 172, z: -631.7, kind: 'shop' },
  { name: BOOKSTORE.name + ' · UBC apparel', x: -436.9, z: -514.4, kind: 'shop' },
];
