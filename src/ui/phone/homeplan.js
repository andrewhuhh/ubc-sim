// Where every phone app lives (ui/phone/phone.js reads it): the dock, the home grid's order, the apps that are tabs of
// another (People holds Friends, Nearby and Party), the apps opened from inside a parent (their back goes to it), the
// apps with a screen but no tile, and the tiles an account earns (ui/phone/unlocks.js). Pure, so tools can import it.

export const DOCK = ['camera', 'settings', 'map', 'people'];

/** Home grid order; a registered tile not listed here goes after these, in registration order. */
export const HOME = ['me', 'messages', 'look', 'shop', 'study', 'courier', 'news', 'tips', 'decor', 'market', 'posters', 'derby'];

/** Apps made of other apps' screens: opening any member opens the host on that tab; the host reopens on the last one. */
export const HOSTS = { people: { name: 'People', tabs: ['friends', 'near', 'party'] } };

/** Apps opened from inside another: no tile, and the back button names and returns to the parent. */
export const PARENT = { about: 'settings', mod: 'settings', transcript: 'me', booth: 'me' };

/** Apps with a screen but no tile: Photos opens from the camera, Bank from the balance widget. */
export const NO_TILE = ['photos', 'bank'];

/** Tiles hidden until the account earns them (ui/phone/unlocks.js); they stay once earned. */
export const EARNED = ['decor', 'posters'];

/** The earned tiles a ledger state grants: Decor once the account has had a residence (or keeps decor), Posters once it has bought or pinned one. */
export const earnedBy = (s) => [s?.home?.unit || s?.home?.decor?.length ? 'decor' : null, s?.wallet?.posters != null ? 'posters' : null].filter(Boolean);

/** Tips guidebook topics that introduce an earned tile: reading the article earns it, so a tip never points at a tile the player can't see. */
export const INTRODUCED = { poster: 'posters' };

/** Screens that are never tiles: an incoming call, a duel and another player's profile open from elsewhere. */
export const SCREENS = ['call', 'flip', 'profile'];
