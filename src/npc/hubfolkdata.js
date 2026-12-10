// Students in a hub realm (npc/hubfolk.js): how many there are by game hour, and what they say. Pure data.

/** The share of the pool out at each game hour band: [from hour, share], the last band at or before the hour applies. */
export const BUSY = [[0, 0.1], [7, 0.4], [10, 1], [14, 0.7], [18, 0.5], [22, 0.2]];

/** Of those out, the share standing in line at a counter rather than sitting. */
export const QUEUE_SHARE = 0.2;

/** Pool size per QUALITY.crowd step: the pool is QUALITY.crowd times this, between MIN and MAX. */
export const POOL = { per: 0.5, min: 12, max: 48 };

/** What a student in the hub says when talked to or walked past. */
export const FOLK_LINES = [
  'This is the only table with a working outlet.',
  'I came for one coffee. That was three hours ago.',
  'Midterm on Thursday. Do not ask me which chapter.',
  'The Pit does trivia tonight if you want a team.',
  'Saving this seat for a friend. Probably.',
  'Lunch line is shorter after one.',
  'My group project is meeting here. Two of us showed up.',
  'The Great Hall has a club thing later, I think.',
  'I study better with noise around me.',
  'Every time I sit down here I see someone I know.',
  'Honestly the best nap spot is the Knoll steps.',
  'If you find a charger, it is probably mine.',
];
