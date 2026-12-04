// The emotes the wheel offers. Pure data, so peers and tools can read it, and the shape emote cosmetics extend:
// `id` is what peers receive, `anim` the avatar animation it plays (player/avatar.js `emote`), `slot` its place on
// the wheel (1 is the top and the tap), `icon` a ui/kit/icons.js name, `dur` seconds it plays, `still` that moving
// ends it, and `hold` that it lasts until the player moves (sent with the movement state instead of as an event).

export const EMOTES = [
  { id: 'wave', name: 'Wave', anim: 'wave', slot: 1, icon: 'hand', dur: 1.8 },
  { id: 'cheer', name: 'Cheer', anim: 'cheer', slot: 2, icon: 'party-popper', dur: 1.6 },
  { id: 'dance', name: 'Dance', anim: 'dance', slot: 3, icon: 'music', dur: 4.8, still: true },
  { id: 'sit', name: 'Sit', anim: 'floorSit', slot: 4, icon: 'armchair', hold: true },
  { id: 'shrug', name: 'Shrug', anim: 'shrug', slot: 5, icon: 'circle-help', dur: 1.5 },
  { id: 'point', name: 'Point', anim: 'point', slot: 6, icon: 'pointer', dur: 1.8 },
];

export const EMOTE = Object.fromEntries(EMOTES.map((e) => [e.id, e]));

/** The wheel in slot order. */
export const WHEEL = [...EMOTES].sort((a, b) => a.slot - b.slot);
