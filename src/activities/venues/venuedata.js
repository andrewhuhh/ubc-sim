export const FEST = { name: 'Wreck Beach Night Market & Games', at: [-1258, -112], heading: 270 };
/** The race track beside the market (activities/casino/derby.js): the oval's centre, and circles that cover it, its booth and bleachers. */
export const DERBY = { at: [FEST.at[0] - 3, FEST.at[1] + 52] };
export const DERBY_KEEP = [[DERBY.at[0], DERBY.at[1] - 12, 18], [DERBY.at[0], DERBY.at[1] + 12, 18], [DERBY.at[0] + 17, DERBY.at[1], 12]];
export const FESTIVAL_PLACES = [
  { name: FEST.name + ' · blackjack, roulette, dice and poker', x: FEST.at[0], z: FEST.at[1], kind: 'club' },
  { name: 'Wreck Beach Derby · horse races', x: DERBY.at[0], z: DERBY.at[1], kind: 'club' },
];
