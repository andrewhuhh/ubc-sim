// Feature switches. Pure, so tools and the Worker can import them.

// Rod mastery (activities/fishing/mastery.js, ui/inventory/mastery.js): the Predator Rig's skill paths, rod XP from its
// landings and bound account points from level. Off hides Mastery and the account points, and the server neither credits
// rod XP nor freezes a build at cast. The Worker's MASTERY_OPEN var overrides the flag on the server: '1' opens, '0'
// closes (masteryOpen).
export const MASTERY_OPEN = true;
/** Whether the server runs rod mastery: the Worker's MASTERY_OPEN var when it is '1' or '0', else the flag. */
export const masteryOpen = (env) => (env?.MASTERY_OPEN === '1' || env?.MASTERY_OPEN === '0' ? env.MASTERY_OPEN === '1' : MASTERY_OPEN);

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
export const CARS_OPEN = true;

// The Shop phone app (ui/phone/shop.js, economy/shopdrop.js): buy cosmetic pieces outright with `piecebuy` and
// `outfitbuy`, boxes from the phone, and clothing on the Marketplace. Off hides the app and the Clothing listings
// (`?shop` on localhost shows them) and the server refuses those acts. The Worker's SHOP_OPEN var overrides the flag
// on the server: '1' opens, '0' closes (shopOpen).
export const SHOP_OPEN = true;
/** Whether the server sells through the Shop: the Worker's SHOP_OPEN var when it is '1' or '0', else the flag. */
export const shopOpen = (env) => (env?.SHOP_OPEN === '1' || env?.SHOP_OPEN === '0' ? env.SHOP_OPEN === '1' : SHOP_OPEN);

// Player listings (server/market.js): list, buy and reclaim between players. Off refuses every market route unless the
// Worker's MARKET_OPEN var is '1' (tests and wrangler dev); the minute cron still returns and pays what is due.
export const MARKET_OPEN = true;

// The weekly check-in (server/checkin.js, net/checkin.js, ui/phone/checkin.js): a Vancouver Sunday-to-Saturday track whose
// visits pay economy/prices.js CHECKIN. Off hides the phone widget and the server refuses /api/checkin; `?checkin` on
// localhost shows the widget while off. The Worker's CHECKIN_OPEN var overrides it on the server: '1' opens, '0' closes.
export const CHECKIN_OPEN = false;
/** Whether the server runs the weekly check-in: the Worker's CHECKIN_OPEN var when it is '1' or '0', else the flag. */
export const checkinOpen = (env) => (env?.CHECKIN_OPEN === '1' || env?.CHECKIN_OPEN === '0' ? env.CHECKIN_OPEN === '1' : CHECKIN_OPEN);

// Hub realms (activities/hubs/, interiors/hubdata.js): big public interiors (the Nest first) entered through their doors
// into a realm of their own, a zone of the room's Region. Off, and whenever the region's welcome lacks `hubs`, they
// open in place as every other interior does. `?hubs` on localhost turns them on while off. The server's switch is the
// Worker's HUBS var (wrangler.jsonc); both are on together and roll back together. The Worker gives the welcome's
// `hubs` to every account while HUBS is on (server/hubzone.js hubsFor).
export const HUB_REALMS = true;

// Diving under the ocean (render/seabed.js, render/underwater.js, render/sealife.js): the sea floor, the underwater
// look (fog, light, the split waterline at the lens) and the kelp and fish around the camera. Off builds none of it.
export const DIVE_OPEN = true;

// Hidden aircraft (world/craftdata.js): the floatplane off the southwest coast and the helicopter in Ecological
// Reserve #74. Off builds neither craft and the region refuses their events. `?craft` on localhost shows them while off.
export const CRAFT_OPEN = true;

// The lazy warm-up (core/perf.js lazyWarm): where the driver links in the background and off the iOS boot profile, only
// the shaders near the spawn and the title shot are built before Play, the rest right after it. Off builds them all
// behind the loading screen, as iOS does. `?warm=all` or `?warm=lazy` overrides it for one load.
export const LAZY_WARM = true;
