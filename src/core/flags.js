// Feature switches. Pure, so tools and the Worker can import them.

// Residences (activities/residences/): the lobby noticeboards, mailboxes and unit interiors. Off hides them; the
// economy's acts run either way. `?residences` on localhost shows them while off.
export const RESIDENCES_OPEN = true;

// Posters (server/posters.js, ui/posters/, world/posters.js): player-made posters pinned in the world. Off refuses
// every poster route on the server and hides the editor, placement and the posters themselves.
export const POSTERS_OPEN = true;

// Seasonal ball fight (activities/ballfight/): PvP in the fight zones. Off hides the join prompt and the region
// refuses its events.
export const BALLFIGHT_OPEN = true;

// Personal vehicles (the Marketplace's Cars, economy/actions.js `mktbuy` with `car` and `carkeys`): off hides the Cars
// filter and the parkade attendant, and the server refuses both acts.
export const CARS_OPEN = false;

// Player listings (server/market.js): list, buy and reclaim between players. Off refuses every market route unless the
// Worker's MARKET_OPEN var is '1' (tests and wrangler dev); the minute cron still returns and pays what is due.
export const MARKET_OPEN = true;
