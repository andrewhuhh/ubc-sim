// Passive tips: short toasts that show once per player when their condition is met. `when` lists
// conditions that must all hold: `since` (seconds played since spawning), `played` (seconds played in
// total), `walked` (metres on foot in total), `used` (an action from core/bindings.js pressed at least
// once), `holding` (a backpack item of that price category, economy/prices.js), `now` (a live fact the
// game passes in: running, carNear, sliding, home) and `paced` (at least PACE_S seconds since the last passive
// tip, so location tips spread through the session). A queued tip whose `when` stops holding leaves
// the queue unseen. `skip` marks the tip seen without showing it once any of its facts hold: `used`,
// `setting` (that settings key is on), `stat` (a core/stats.js counter above zero), `econ` (an
// economy counter, as a dotted path, above zero) or `now`. `key` is the action the copy names; the copy
// gets its live key caps, or null when unbound or on touch. `topic` is the Tips guidebook page a click
// opens, and `preview` names an entry of PREVIEWS.

const keyed = (copy) => (key, touch) => (touch || !key ? null : copy(key));

export const PASSIVE = [
  { id: 'hwaccel', when: { now: 'software' }, text: () => 'Your browser isn\'t using your graphics card. Turn on graphics acceleration in its settings, then relaunch it.' },
  {
    id: 'pov', when: { since: 5 }, skip: { used: 'view' }, key: 'view', topic: 'views', preview: 'views',
    text: (key, touch) => (touch ? 'Tap the eye button to change view' : key ? 'Press ' + key + ' to cycle between POVs' : null),
  },
  { id: 'sprint', when: { since: 15 }, skip: { used: 'sprint' }, key: 'sprint', text: keyed((key) => 'Hold ' + key + ' to sprint') },
  {
    id: 'funmode', when: { since: 25 }, skip: { used: 'fun', setting: 'fun' }, key: 'fun', topic: 'funmode', preview: 'sling',
    text: (key, touch) => (touch || !key ? 'Turn on fun movement mode in Settings' : 'Press ' + key + ' to turn on fun movement mode'),
  },
  { id: 'bike', when: { since: 45, now: 'bikeCallable' }, skip: { used: 'bike', stat: 'bike.m' }, key: 'bike', text: (key, touch) => (touch ? 'Tap the bike button to call your bike' : key ? 'Press ' + key + ' to summon your bicycle' : null) },
  { id: 'emotekey', when: { since: 90 }, skip: { used: 'emote' }, key: 'emote', topic: 'emotes', text: keyed((key) => 'Hold ' + key + ' to emote') },
  { id: 'slide', when: { now: 'running' }, skip: { now: 'sliding' }, key: 'crouch', text: keyed((key) => 'Press ' + key + ' while running to slide') },
  { id: 'scooterKick', when: { now: 'scooting' }, skip: { stat: 'scooter.kick' }, key: 'scootKick', text: (key, touch) => (touch ? 'Tap the kick button for a burst of speed' : 'Click' + (key ? ' or press ' + key : '') + ' to kick for a burst of speed') },
  { id: 'scooterWall', when: { now: 'scootFast' }, skip: { stat: 'scooter.wall' }, text: () => 'Ride straight into a tall wall to ride up it' },
  { id: 'car', when: { now: 'carNear' }, skip: { stat: 'drive.m' }, key: 'interact', text: keyed((key) => 'Press ' + key + ' by a car door to drive around') },
  { id: 'sellfish', when: { holding: 'fish' }, skip: { stat: 'shop.sold.fish' }, text: () => 'Sell your fish to a shopkeeper' },
  { id: 'sellmushroom', when: { holding: 'fungi' }, skip: { stat: 'shop.sold.fungi' }, text: () => 'Sell your mushroom to a shopkeeper' },
  { id: 'sea', when: { paced: true }, skip: { econ: 'fishbook.total' }, text: () => 'Head to the sea and catch some fish' },
  { id: 'farm', when: { paced: true }, skip: { stat: 'farm.picked' }, text: () => 'Head to UBC Farm to harvest some crops' },
  { id: 'seeds', when: { paced: true }, skip: { stat: 'farm.seeds' }, text: () => 'Take a seed packet from a seed cabinet' },
  { id: 'residence', when: { paced: true }, skip: { stat: 'home.board' }, text: () => 'Rent a room at a residence noticeboard' },
  { id: 'decorate', when: { now: 'home' }, skip: { stat: 'home.decor' }, text: () => 'Open the decor box in your room to decorate' },
  { id: 'blackjack', when: { paced: true }, skip: { stat: 'blackjack.hand' }, text: () => 'Head to Wreck Beach and try your hand at blackjack' },
];

// Each preview is a loop of 24-unit SVG frames, one every `ms`.
export const PREVIEWS = {
  views: {
    ms: 700,
    frames: [
      '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
      '<circle cx="12" cy="9" r="2.2"/><path d="M8.5 17c0-2 1.6-3.6 3.5-3.6s3.5 1.6 3.5 3.6M3 20h18"/>',
      '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="2"/><path d="M12 7v1M12 16v1M7 12h1M16 12h1"/>',
      '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>',
    ],
  },
  sling: {
    ms: 260,
    frames: [7, 9.5, 12, 14.5, 17, 14.5, 12, 9.5].map((x) => '<path d="M3 2h18M12 2L' + x + ' 15.4"/><circle cx="' + x + '" cy="18" r="2.6"/>'),
  },
};
