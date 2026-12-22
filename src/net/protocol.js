// The API contract shared by the browser (src/net/account.js) and the Worker (server/).
// Pure: it imports nothing, so the Worker, the tests and the client all load the same file.

/** Bumped when a request or response shape changes incompatibly. Sent as the X-UBCSim-Protocol header. */
export const PROTOCOL = 2;
export const API = '/api';
export const SESSION_COOKIE = 'ubcsim_session';
/** The browser's device id (server/session.js deviceIds): this cookie, kept in localStorage too and sent as X-Device. */
export const DEVICE_COOKIE = 'ubcsim_device';

/** Query parameter the magic link carries its token in. The page posts it to /api/auth/consume. */
export const SIGNIN_PARAM = 'signin';

export const NAME_MAX = 18;
export const LOOK_KEYS = ['build', 'top', 'hair', 'bag', 'topColor', 'pantsColor', 'skin', 'hairColor', 'outfit'];
/** Look fit keys: economy/closet.js FIT_SLOTS, the slots plus a watch's 'wrist' and gloves' 'hands' and 'outfit' for a legendary (kept here because this file imports nothing). */
export const FIT_KEYS = ['top', 'bottom', 'shoes', 'head', 'eyes', 'bag', 'acc', 'wrist', 'hands', 'outfit'];

/** Save blob shape version (`v` in the blob). 1 was a flat `keys` map; 2 groups the keys into `sections`. */
export const SAVE_SHAPE = 2;
export const SAVE_MAX_BYTES = 256 * 1024;
export const SAVE_KEY_MAX_BYTES = 64 * 1024;
export const WALLET_MAX_CENTS = 1_000_000_000;
export const OWNED_MAX = 200;
export const BACKPACK_MAX_ITEMS = 2000;
/** A full 2,000-item backpack is about 135 KB of JSON, past SAVE_KEY_MAX_BYTES, so that key has its own cap. */
export const BACKPACK_MAX_BYTES = 192 * 1024;
const NUMBER_MAX = 1e9, STRING_MAX = 2000, ARRAY_MAX = 2000, DEPTH_MAX = 8;

/**
 * The server save, one section per game system. Each section lists the localStorage keys (without the
 * `ubcsim.` prefix) it carries and the version of its shape; bump `v` when a section's shape changes so the
 * server and clients can migrate it. Settings, key bindings, tips, the look, photos and per-device state
 * (spawn spot, fungi spawn window) stay local.
 */
export const SECTIONS = {
  wallet: { v: 1, keys: ['wallet'] },
  backpack: { v: 1, keys: ['backpack'] },
  fishing: { v: 1, keys: ['fishbook', 'fishing', 'fishstashed'] },
  fungi: { v: 1, keys: ['fungi', 'cultivatedFungi'] },
  notebook: { v: 1, keys: ['handbook', 'stats', 'archery', 'archers', 'bigway', 'bluechip', 'cairn', 'dance', 'dabao', 'spin', 'choir', 'gunclub', 'hackathon', 'stormwall', 'stormiron', 'stormteam', 'totempong', 'trail6', 'trials', 'lines', 'hopBest', 'funbest', 'parcelseen'] },
  farm: { v: 1, keys: ['farm', 'farming', 'plots', 'orders'] },
  shops: { v: 1, keys: ['shops'] },
  held: { v: 1, keys: ['held'] },
  waypoints: { v: 1, keys: ['waypoints', 'busstops'] },
  wardrobe: { v: 1, keys: ['wardrobe'] },
  closet: { v: 1, keys: ['closet'] },
  home: { v: 1, keys: ['home'] },
  garage: { v: 1, keys: ['garage'] },
};

/** Every saved key, and the section each one belongs to. */
export const SAVE_KEYS = Object.values(SECTIONS).flatMap((s) => s.keys);
export const SECTION_OF = Object.fromEntries(Object.entries(SECTIONS).flatMap(([name, s]) => s.keys.map((k) => [k, name])));

/**
 * Keys the server owns: the economy and the collections that come from it. PUT /api/save never writes them
 * (the other keys of their sections stay the client's); they change only through POST /api/econ
 * (src/economy/actions.js). A new account starts with an empty economy.
 */
export const OWNED = ['wallet', 'backpack', 'shops', 'fishbook', 'fungi', 'plots', 'orders', 'closet', 'home', 'garage'];

/** The OWNED keys found in a set of sections, as { key: value }. */
export function ownedKeys(sections) {
  const out = {};
  for (const sec of Object.values(sections || {})) for (const k of OWNED) if (sec?.keys && k in sec.keys) out[k] = sec.keys[k];
  return out;
}

/** POST /api/econ: { cid, acts } where cid names the device's action queue and each act is { n, ...action }. */
export const ECON = { path: '/econ', actsMax: 64, cidMax: 40 };

/**
 * Study sessions (GET and POST /api/study, server/study.js): the focus lengths in minutes, how often the client sends a
 * heartbeat (ms), the longest heartbeat gap that keeps the reward (ms), and rewarded sessions per account per Vancouver day.
 */
export const STUDY = { path: '/study', mins: [25, 50], beat: 45000, gap: 180000, cap: 4 };

/**
 * The weekly check-in (GET and POST /api/checkin, server/checkin.js). GET answers the week's view, POST claims today's
 * visit and answers the view with `got: { visit, reward: { c?, boxes? } }`. Refusals carry the view: `level` (shown
 * level under 1), `play` (not in play now), `device` (a visit was already paid on this device today), `full` (no room
 * for the box) and `busy`; none of them uses a visit. `play` is how recently a Region must have seen the account in play, in ms.
 */
export const CHECKIN = { path: '/checkin', play: 11 * 60e3 };

/**
 * Player feedback (POST /api/feedback, server/feedback.js): the longest message in characters, the kinds a player can
 * pick (`kudos` needs no text), sends allowed per account or IP within `ms`, and the largest request body in bytes.
 * `fixed` is where the game claims the fixed notices for its player's items, each item's text cut to `snip` characters.
 */
export const FEEDBACK = { path: '/feedback', fixed: '/feedback/fixed', snip: 40, max: 1000, kinds: ['bug', 'idea', 'other', 'kudos', 'campus'], spot: 80, burst: 3, ms: 10 * 60e3, bytes: 4096 };

/**
 * Inbound and first-day funnel (server/funnel.js, net/funnel.js, net/arrival.js). POST /api/session carries where the
 * page came from, kept only for a new account. For `window` ms after sign-up the client then posts each milestone once,
 * in batches, as [key, age ms]: `steps` in funnel order, then 'act:<kind>' for each of `acts`. `quits` are the states
 * a first page session can end in ('inapp' at the open-in-your-browser screen, 'name' at the name step, 'loader' while
 * the world loads); `fails` are the ways a load can fail before 'loaded' (the page killed mid-load and seen on the next
 * load, a boot error, no WebGL 2, the WebGL context lost), sent from any page session and never overwritten by a quit;
 * `maxAge` caps how far back the server dates a milestone; `batch` caps one request;
 * returns are kept for days 1 to `days` after sign-up. `devs`, `tiers`, `links` (the ?near invite link, a ?room
 * link) and `apps` (in-app browsers) are the values an arrival may carry. `who` are the answers to the one identity
 * question (ui/phone/whoask.js), posted once to `whoPath`. An in-app page's "Open in browser" link carries a random
 * token as `?ho=`, which the arrival it opens sends back within `handoffMs` so the two count as one (net/arrival.js).
 * `server` are the steps only the server raises, from what it sees itself, for `days` after sign-up and never from a
 * client post: a first friendship, a first party joined or hosted, a first use of voice (talking to someone in
 * earshot, a seat in a party call, a friend call answered), a first dorm visit as its 'host' and as its 'guest'.
 * `paths` are the two ways through the onboarding, which the client reports once (client-claimed, like `who`).
 * Every failure is also kept as a load_fails row, for any account at any time, with `f` beside it: { sha, phase (one of
 * `phases`: while loading, or in play), dev, app }; at most `failsDay` rows an account a day, kept `failDays` days.
 */
/**
 * Boot stages every load reports (core/bootclock.js, net/bootbeacon.js, server/boot.js), in order. A row is kept for
 * keepDays; a stage over maxMs is cut to it.
 */
export const BOOT = {
  path: '/boot',
  stages: ['shell', 'name', 'code', 'start', 'data', 'terrain', 'world', 'interiors', 'systems', 'link', 'warm', 'frame', 'finish'],
  iosBrowsers: ['safari-like', 'instagram', 'other-app', 'other-browser', 'unknown'],
  retries: ['navigation', 'reload', 'after-load', 'after-play', 'after-loss', 'unknown'],
  beats: [0, 30, 300],
  maxMs: 600000,
  keepDays: 60,
};

export const FUNNEL = {
  path: '/funnel',
  window: 24 * 3600e3,
  steps: ['loaded', 'onboard', 'play', 'move', 'm5', 'chat', 'm15', 'party', 'm30', 'friend', 'voice', 'host', 'guest'],
  server: ['friend', 'party', 'voice', 'host', 'guest'],
  paths: ['quick', 'custom'],
  acts: ['fishing', 'foraging', 'farm', 'shops', 'boxes', 'casino', 'races', 'clubs', 'sports', 'ballfight', 'study', 'residences', 'posters', 'photo', 'bus', 'bike', 'drive', 'swim', 'indoors', 'courier'],
  quits: ['inapp', 'name', 'loader', 'title', 'onboard0', 'onboard1', 'onboard2', 'onboard3', 'onboard4', 'play', 'phone', 'menu', 'busy'],
  fails: ['crash', 'error', 'nogl', 'gl-lost'],
  phases: ['load', 'play'],
  failsDay: 6,
  failDays: 60,
  maxAge: 15 * 60e3,
  firstMs: 3600e3,
  handoffMs: 30 * 60e3,
  batch: 40,
  days: 30,
  devs: ['desktop', 'phone', 'tablet'],
  tiers: ['low', 'medium', 'high', 'ultra'],
  links: ['invite', 'room'],
  apps: ['tiktok', 'instagram', 'facebook', 'messenger', 'snapchat', 'linkedin', 'wechat', 'line', 'webview'],
  whoPath: '/funnel/who',
  who: ['student', 'alum', 'incoming', 'visiting', 'skip'],
};

/**
 * @typedef {{ build?: string, top?: string, hair?: string, bag?: string, topColor?: string, pantsColor?: string, skin?: string, hairColor?: string, outfit?: string, fit?: Fit }} Look
 * @typedef {Object<string, [string, number | null, number, number, string?]>} Fit  slot -> [piece id, chromatic variant, wear, seed, instance id]
 * @typedef {{ id: string, name: string | null, look: Look | null, email: string | null, renameAt: number, role?: 'helper' | 'mod' | 'admin', contributor?: true }} Account  renameAt: when the name may next change (server ms), 0 for now; role only on staff; contributor only on a contributor
 * @typedef {{ v: number, keys: Record<string, unknown> }} SaveSection  one entry of SECTIONS: its shape version and its keys
 * @typedef {{ v: number, sections: Record<string, SaveSection> }} SaveBlob  shape 2; shape 1 (`{ v: 1, keys }`) is still accepted
 * @typedef {{ version: number, updatedAt: number | null, data: SaveBlob | null, writes?: Record<string, [string, number]>, writesFloor?: number }} SaveState
 *   GET /api/save; `writes` maps each device to its last landed Save-Write id and the version it made, `writesFloor` is the newest version dropped from it
 * @typedef {{ version: number, updatedAt: number, dropped: string[], adjusted?: Record<string, SaveSection> }} SaveWritten
 *   PUT /api/save: the sections sent replace the stored ones and the rest are kept; `adjusted` holds the server's copy of any OWNED section it didn't take
 * @typedef {{ cid: string, acts: Array<{ n: number, t: string }> }} EconRequest  POST /api/econ
 * @typedef {{ version: number, from: number, seen: number, sections: Record<string, SaveSection>, results: Array<{ n: number, ok?: boolean, err?: string, dup?: boolean }> }} EconResponse
 *   `from` is the save version the actions were applied to and `seen` the last act number taken from this cid
 * @typedef {{ account: Account, save: { version: number }, created: boolean, staff: string[], contributors?: string[] }} SessionResponse  POST /api/session; staff: the friend codes badged as Dev; contributors: the friend codes with the Contributor badge
 * @typedef {{ name?: string, look?: Look, bio?: string, tint?: string | null, showcase?: object | null, dry?: boolean }} ProfileRequest  PUT /api/profile; dry checks the name only and answers { name }; bio, tint or showcase (player/carddata.js) add { card } to the answer
 * @typedef {{ email: string }} LinkRequest  POST /api/auth/email, answered 202 { sent, expiresIn }
 * @typedef {{ token: string }} ConsumeRequest  POST /api/auth/consume, answered like SessionResponse with `switched` for `created`
 * POST /api/auth/logout (no body) deletes this browser's session and answers 200 { ok } with an expired cookie.
 * @typedef {{ error: string, version?: number, retryAt?: number }} ErrorResponse  any 4xx/5xx; a name refused by PUT /api/profile is bad_name, name_blocked or name_cooldown (with retryAt)
 */

// Characters that draw nothing or redraw the line: controls, format characters (bidi overrides and isolates,
// zero-width, word joiners, soft hyphens), private-use and unassigned code points, and blank look-alike letters.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u034f\u115f\u1160\u17b4\u17b5\u180e\u2800\u3164\uffa0]/gu;
// Glyphs drawn far taller or wider than a letter.
const HUGE = /[\u0bf5\u0bf8\u0e5b\u2e3a\u2e3b\ua9c5\ufdfd\u{12000}-\u{1254f}]/gu;
/** Most combining marks kept on one character (Zalgo stacks), and most repeats in a row of one character outside ASCII (emoji and symbol walls). */
export const TEXT_SAFE = { marks: 2, repeat: 10 };

/**
 * Text as other players may see it, for chat, direct messages, names and poster text: NFC; invisible and
 * line-redrawing characters gone; at most TEXT_SAFE.marks combining marks per character and TEXT_SAFE.repeat of one
 * non-ASCII character in a row; huge glyphs dropped; whitespace runs collapsed to one space, or with multiline, line breaks
 * kept but no more than one blank line in a row. Never longer than what came in.
 */
export function safeText(v, multiline = false) {
  if (typeof v !== 'string') return '';
  const s = v.normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(INVISIBLE, (c) => (c === '\n' ? c : '')).replace(HUGE, '')
    .replace(new RegExp('(\\p{M}{' + TEXT_SAFE.marks + '})\\p{M}+', 'gu'), '$1')
    .replace(new RegExp('([^\\0-\\x7f])\\1{' + TEXT_SAFE.repeat + ',}', 'gu'), (run, c) => c.repeat(TEXT_SAFE.repeat));
  return (multiline ? s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ')).trim();
}

/** @returns {string | null} a trimmed display name (safeText, no angle brackets), or null when nothing usable is left */
export function cleanName(v) {
  if (typeof v !== 'string') return null;
  const s = [...safeText(v).replace(/[<>]/g, '')].slice(0, NAME_MAX).join('').trim();
  return s || null;
}

/** True when v is no name of the player's own: empty once cleaned, or the stand-in 'Player' that others see for a nameless player. */
export const placeholderName = (v) => !cleanName(v) || cleanName(v).toLowerCase() === 'player';

/** @returns {string | null} a lower-cased address, or null when it doesn't look like one */
export function cleanEmail(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return s.length <= 254 && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/.test(s) ? s : null;
}

/**
 * @returns {Fit | null} the worn cosmetic pieces, one [id, chromatic variant or null, wear, seed, instance id] per known slot (the id is left off entries from before ids). Only
 * the shape is checked here; the server rewrites each entry from the account's closet (economy/closet.js fitFromCloset).
 */
export function cleanFit(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const k of FIT_KEYS) {
    const e = v[k];
    if (!Array.isArray(e) || typeof e[0] !== 'string' || !/^[a-z0-9.-]{1,64}$/.test(e[0]) || !Number.isFinite(e[2]) || !Number.isFinite(e[3])) continue;
    out[k] = [e[0], Number.isInteger(e[1]) && e[1] >= 0 && e[1] < 16 ? e[1] : null, Math.round(clampNum(e[2], 0, 1) * 1e4) / 1e4, Math.round(clampNum(e[3], 0, 999))];
    if (typeof e[4] === 'string' && /^[0-9a-z]{7,8}$/.test(e[4])) out[k].push(e[4]);
  }
  return Object.keys(out).length ? out : null;
}

/** @returns {Look | null} only the known look fields, each a short plain token or #rrggbb colour, and the fit */
export function cleanLook(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const k of LOOK_KEYS) if (typeof v[k] === 'string' && /^(#[0-9a-f]{6}|[a-z][a-z0-9-]{0,23})$/i.test(v[k])) out[k] = v[k];
  const fit = cleanFit(v.fit);
  if (fit) out.fit = fit;
  return Object.keys(out).length ? out : null;
}

/** The look keys and fit slots a head-and-shoulders portrait shows (ui/face.js); faceLook keeps only these. */
const FACE_KEYS = ['build', 'top', 'hair', 'topColor', 'skin', 'hairColor', 'outfit'];
const FACE_FIT = ['top', 'head', 'eyes', 'acc', 'outfit'];

/** @returns {Look | null} the parts of a cleaned look that show in a portrait, in a fixed key order so its JSON is a stable cache key */
export function faceLook(look) {
  if (!look) return null;
  const out = {}, fit = {};
  for (const k of FACE_KEYS) if (look[k]) out[k] = look[k];
  for (const k of FACE_FIT) if (look.fit?.[k]) fit[k] = look.fit[k];
  if (Object.keys(fit).length) out.fit = fit;
  return Object.keys(out).length ? out : null;
}

const clampNum = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function clampDeep(v, depth) {
  if (typeof v === 'number') return Number.isFinite(v) ? clampNum(v, -NUMBER_MAX, NUMBER_MAX) : undefined;
  if (typeof v === 'string') return v.slice(0, STRING_MAX);
  if (typeof v === 'boolean' || v === null) return v;
  if (typeof v !== 'object' || depth >= DEPTH_MAX) return undefined;
  if (Array.isArray(v)) return v.slice(0, ARRAY_MAX).map((x) => clampDeep(x, depth + 1) ?? null);
  const out = {};
  for (const k of Object.keys(v).slice(0, ARRAY_MAX)) {
    const x = clampDeep(v[k], depth + 1);
    if (x !== undefined) out[k.slice(0, 64)] = x;
  }
  return out;
}

const SPECIFIC = {
  wallet(v) {
    return {
      cents: clampNum(Math.round(Number(v?.cents) || 0), 0, WALLET_MAX_CENTS),
      owned: Array.isArray(v?.owned) ? [...new Set(v.owned.filter((x) => typeof x === 'string' && x.length <= 64))].slice(0, OWNED_MAX) : [],
      ...(Number.isSafeInteger(v?.pass) && v.pass > 0 ? { pass: v.pass } : {}),
    };
  },
  backpack(v) {
    const items = (Array.isArray(v?.items) ? v.items : [])
      .filter((it) => it && typeof it === 'object' && typeof it.k === 'string' && typeof it.id === 'string' && Number.isFinite(it.u))
      .slice(0, BACKPACK_MAX_ITEMS)
      .map((it) => clampDeep(it, 1));
    const next = Math.max(Math.round(Number(v?.next) || 1), ...items.map((it) => it.u + 1), 1);
    const up = clampNum(Math.floor(Number(v?.up)) || 0, 0, 100);
    const auto = Array.isArray(v?.auto) ? v.auto.filter((r) => typeof r === 'string' && r.length <= 32).slice(0, 64) : null;
    return { v: Number(v?.v) || 1, next: clampNum(next, 1, NUMBER_MAX), items, ...(up ? { up } : {}), ...(auto ? { auto } : {}) };
  },
};

function cleanKey(k, v) {
  const out = SPECIFIC[k] ? SPECIFIC[k](v) : clampDeep(v, 0);
  return out === undefined || JSON.stringify(out).length > (k === 'backpack' ? BACKPACK_MAX_BYTES : SAVE_KEY_MAX_BYTES) ? undefined : out;
}

/**
 * Caps and clamps a save blob of either shape and returns it as shape 2. Unknown sections and keys are
 * dropped, every key is size-capped, the wallet and backpack are clamped, other numbers are kept finite and
 * bounded, and only a section's `v` and `keys` are kept. A shape-1 blob's keys are sorted into their sections.
 * @returns {{ data: SaveBlob, dropped: string[] }}
 */
export function cleanSave(blob) {
  const sections = {}, dropped = [];
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  let src = {};
  if (obj(blob) && obj(blob.sections)) src = blob.sections;
  else if (obj(blob) && obj(blob.keys)) {
    for (const [k, v] of Object.entries(blob.keys)) {
      const name = SECTION_OF[k];
      if (!name) { dropped.push(k); continue; }
      (src[name] ||= { v: SECTIONS[name].v, keys: {} }).keys[k] = v;
    }
  }
  let total = 0;
  for (const [name, sec] of Object.entries(src)) {
    const def = SECTIONS[name];
    if (!def || !obj(sec) || !obj(sec.keys)) { dropped.push(name); continue; }
    const keys = {};
    for (const [k, v] of Object.entries(sec.keys)) {
      const clean = def.keys.includes(k) ? cleanKey(k, v) : undefined;
      const size = clean === undefined ? 0 : JSON.stringify(clean).length;
      if (clean === undefined || total + size > SAVE_MAX_BYTES) { dropped.push(k); continue; }
      total += size;
      keys[k] = clean;
    }
    const v = Math.round(Number(sec.v));
    sections[name] = { v: v >= 1 && v <= 1000 ? v : def.v, keys };
  }
  return { data: { v: SAVE_SHAPE, sections }, dropped };
}

// Realtime (/api/rt): one WebSocket per player to a Region Durable Object (server/region.js).
// Text frames are JSON. Client to server: [to, msg], where to is a connection id (tid) or 0 for "everyone who should hear it"
// and msg is a net.js message ('h' hello, 'a' away, 'e' event, 'q' ask for a hello, answered with a '+'), ['v', signal] for voice or ['t', x, z] to
// announce a jump the game is about to make (respawn, waypoint, fast travel), which the movement checks then allow.
// The region runs the seasonal ball fight (server/fight.js): 'bf' joins and leaves, 'shot', 'hit' and 'spawn' from fighters; it relays
// only what it vouches for, marked v: 1, and knocks players out itself ('out'). The ball fight pays nothing.
// Server to client: ['w', tid, level?, caps?] welcome (level: your own public level; caps: what the server has switched on, see VISIT), ['n', count] players in the region, ['+', tid, hello, fresh, code, level?] a player came into view (code: their friend code; level: their public level, left off when none), ['-', tid, gone] one left it,
// ['l', tid, level] a level changed (yours included), [tid, msg, from?] a relayed message (from = [id, name, code, level?] on a chat line and on region-wide events from players out of view), and
// a global line is ['g', [code, name, level?], text]. A level is the server's alone (server/standing.js levelsOf: some XP and a revealed Transcript): a hello never carries one, and a missing level means none to show.
// [0, ['e', 'roster', { join, first? }]] the region's own join news, each side null or { n, names: [[name, code], ...] }. Leaves are not
// announced; a leave side from an older server is ignored.
// Roster news is per room; a world-wide feed would come from the Presence object (server/presence.js).
// [0, ['e', 'feed', [item, ...]]] the region's room-wide news lines, each with the player's name and code: { k: 'fish', id, shiny, kg },
// { k: 'win', game, c } (game's name, net cents), { k: 'loss', game, c } (net cents lost), { k: 'derby', id, kg } (a derby lead taken), all through Region.announce (server/news.js);
// { k: 'fightround', z, kos, n } (a ball fight round won at zone index z with kos knockouts among n fighters placed, not shouted) from server/fight.js;
// { k: 'fightwin', name, code, z, kos, n } (a paid ball fight round won at zone index z with kos knockouts among n fighters) from server/fightpay.js, to every room, shown even with the feed off;
// { k: 'frenzy', id, zone } (fish id, coast spot) carries no player and goes out when a frenzy starts.
// { k: 'sky', id, start, end, f?, off? } a rare sky event (core/skydata.js SKY) starting, from the region alarm, or one staff forced (f) or ended (off), to every room.
// { k: 'issue', n, tally? } (server/tops.js: an issue or the midweek tally published) carries no player and goes to every room; { k: 'record', rec: 'rich', c }
// or { k: 'record', rec: 'fish', id, kg } is an all-time record its holder just took.
// { k: 'fabled', id, zone, st } goes to everyone at once, unbatched: a Fabled (fableddata.js) took a player's Legendary at a coast spot (st 'on'),
// or that fight ended ('won' or 'lost'; a 'lost' has no id when its loser never caught one and it never breached); see server/news.js fabledEvent.
// The room's player list (Nearby): a client sends [0, ['e', 'everyone', 1]] to subscribe and ['e', 'everyone', 0] to stop. The region answers
// [0, ['e', 'everyone', { all: 1, add }]] with every other player, then sends deltas { add?, move?, gone? } at most every RT.census.every ms and only
// when something changed: add rows are [tid, name, code, face, x, z, flags] (face: faceLook of their look, sent again only when their hello changes),
// move rows [tid, x, z, flags] (x and z rounded to RT.census.grid metres, null before the first state; flags 1 in a vehicle or seat, 2 away), gone [tid, ...].
// ['e', 'everyone', 2] asks for a summary instead: [0, ['e', 'everyone', { sum: [others in the room, [up to 3 names]] }]].
// Clients may not send 'everyone' to anyone else; the region keeps it.
// Charter hulls (server/hulls.js, world/charterdata.js HELM): a client sends ['e', 'helm', [i, 1]] to claim charter i's helm, ['e', 'helm', [i, 0]] to let it go and, holding it,
// ['e', 'hull', [i, x, z, a, vx, vz, w]]. The region answers and reports with [0, ['e', 'hull', record]] and, after a hello while any charter is away from home,
// [0, ['e', 'hulls', [record, ...]]]; record is [i, mode, x, z, a, vx, vz, w, t, helm]. A hello from an account whose socket closed on a charter's deck within
// BACK.ms (server/hulls.js) is followed once by [0, ['e', 'aboard', [i]]] (come back on charter i's deck) or [0, ['e', 'aboard', [-1, x, z]]] (she is gone: the
// nearest shore to x, z). Clients may not send these to anyone else; the region keeps them.
// The helm's sonar (fishing/schools.js sonarAt): to the holder alone, at most once a second while a hidden school is in range of the hull,
// [0, ['e', 'sonar', [s, b]]] (signal 0 to 1, bearing from the bow in eighths clockwise: 0 ahead, 2 starboard, 4 astern, 6 port), then [0, ['e', 'sonar', [0, 0]]] once when it is lost.
// Personal vehicles (server/cars.js, CAR): a client sends ['e', 'car', [1, id, x, z, a]] to call the car `id` it owns (with keys) to (x, z) facing a,
// ['e', 'car', [0]] to dismiss its car and, as its owner, ['e', 'car', [2, x, z, a]] to report where it now stands (on leaving the seat). The region answers a
// refused call or dismiss, to the caller alone, with [0, ['e', 'carno', [why]]]: 'realm' (a realm room), 'own' (not in the garage with keys), 'aboard' (another
// account rides in the current car), 'slow' (one call per CAR.every ms; ['slow', ms to wait]), 'far' (over CAR.near m from where the region has the caller) or
// 'road' (outside world/roadmask.js). A call that passes takes a new cid (1 to 65535): the caller's current car goes with [0, ['e', 'cargone', [cid]]] and the
// new one comes with [0, ['e', 'car', record]], both to the whole room; record is [cid, owner tid (0 while the owner has no socket here), id, paint, x, z, a, mine
// (1 on the owner account's sockets, else 0)]. A 'car' for a cid already held is a new pose or owner tid. [0, ['e', 'cars', [record, ...]]] follows a hello
// while any car is out. A car goes ('cargone') on a dismiss, a new call, CAR.grace ms after its owner's last socket here closed (kept while Presence has the
// owner online in a realm) or CAR.idle ms with nobody in it. In a movement state a personal car is drive = [-cid, kind, paint, pitch, roll, seat]: world slots
// are 0 or more and the charter and ship decks are drive[1] = -1 (DECK) and -3 (world/shipdata.js SHIP) with drive[0] >= 0, so a negative drive[0] is a cid. Seat 0 is relayed only from the owner's account
// (else dropped and logged as rt_car_seat), any other seat from anyone, and a state naming a cid that isn't out is dropped. Clients may not send 'car',
// 'cars', 'cargone' or 'carno' to anyone else; the region keeps them.
// Hidden aircraft (server/crafts.js, world/craftdata.js; refused while CRAFT_OPEN is off and the Worker's CRAFT_OPEN var isn't '1'): a client sends
// ['e', 'seat', [i, seat, 1]] to take seat `seat` of craft i (seat 0 the controls; an array payload, unlike a shared room's seat key), [i, seat, 2] to board
// (the region seats them by craftdata boardSeat: the controls while free, else `seat`, else the first free), ['e', 'seat', [i, seat, 0]]
// to leave it and, as the pilot, ['e', 'craft', [i, x, y, z, a, pitch, roll, vx, vy, vz, w, g]] about ten a second in flight and one a second at rest (g the
// height it rests at over the surface under it). The region answers and reports with [0, ['e', 'craft', record]] and [0, ['e', 'crew', [i, tid per seat (0 free)]]];
// record is [i, mode, x, y, z, a, pitch, roll, vx, vy, vz, w, t, pilot, g] (craftdata.js; y and g null at home). After a hello: [0, ['e', 'crafts', [record, ...]]]
// while any craft is away and a 'crew' per craft with anyone seated; a hello from an account whose socket closed in a seat within BACK.ms is followed once by
// [0, ['e', 'cabin', [i, seat]]] (that seat is free on a craft still away) or [0, ['e', 'cabin', [-1, x, z]]] (the nearest landing to x, z). A refused report
// is answered with the region's record and logged rt_craft_speed or rt_craft_teleport. In a movement state a seated player is drive = [i, CABIN (-2), seat, c0,
// c1, c2] (mode 'sit'): relayed only from that seat's holder (else dropped and logged rt_craft_seat) within reach of the seat. Clients may not send 'crafts',
// 'crew' or 'cabin' to anyone else; the region keeps them.
// Binary frames carry movement: client to server [1][state], server to client [1]([u16 tid][state])*, little-endian.
export const RT = {
  path: API + '/rt',
  /** Server fan-out period (12.5 Hz). */
  tick: 80,
  /** Players come into view within this many metres and leave it past viewLeave. */
  view: 160,
  viewLeave: 200,
  /** Most players one client is sent, nearest first (net.js MAX_PEERS). */
  viewMax: 64,
  /** Voice signalling passes only between players this close (voice.js links at 40 m and drops at 48 m). */
  voice: 60,
  regionMax: 200,
  /**
   * A connection the region hasn't heard from for `silent` ms (no message, and no `ping`, which relay.js sends every 30 s
   * and a throttled background tab at least once a minute) is closed with `silentClose` and dropped; a client that
   * was alive after all reconnects.
   */
  silent: 150000,
  silentClose: 4008,
  textMax: 4096,
  /** Events every player in the region hears; the rest go to the players who can see the sender. */
  global: ['chat'],
  /** Events the region checks and rewrites before relaying (server/fight.js); the retired paintball ones ('paid', 'reload', 'pb') are dropped. */
  combat: ['bf', 'bfcall', 'bfgo', 'shot', 'hit', 'out', 'spawn', 'paid', 'reload', 'pb'],
  /**
   * The room's player list ('everyone' events): deltas at most every `every` ms, positions rounded to `grid` metres, a full list at most `asks` times per `asksMs`
   * (a client asks again after `retry` ms without one and drops the list `linger` ms after its last watcher); a summary every `sumEvery` ms between looks,
   * answered at most once per `sumMin` ms.
   */
  census: { every: 3000, grid: 10, asks: 3, asksMs: 6000, retry: 2500, linger: 20000, sumEvery: 15000, sumMin: 5000 },
};

/** Room news: a player's net result on one casino round or hand is announced, with the game's name (by econ act), as a win above minWin net cents or a loss of more than minLoss; a catch from tier fishTier (Epic) up, or any shiny; a picked mushroom from tier forageTier (Rare) up. */
/**
 * Server tops, the weekly newsletter (server/tops.js, net/newsletter.js). A week runs from one publish to the next:
 * `day` (0 Sunday) at `hour` in `tz`, when the cron freezes the week into a numbered issue; the midweek tally lands
 * `tallyDay` days later at the same hour. `top` places per board (everyone tied at a shown value is shown, up to `cap`
 * rows); the Live view is rebuilt at most every `liveMs`. `path` is the API base.
 */
export const TOPS = { path: '/newsletter', tz: 'America/Vancouver', day: 0, hour: 18, tallyDay: 3, top: 3, cap: 20, liveMs: 5 * 60e3, past: 26 };

/**
 * Newsletter photos (server/newsphotos.js, AGA-542): a player sends a photo from the Photos app for the week's "Photos of
 * the week" (the TOPS week, net/topsclock.js). The image is base64 WebP or JPEG, at most `w` x `h` and `bytes` (under
 * the API's body cap), with an optional caption of `caption` characters. An account sends `week` a week across the
 * accounts linked to it by a browser device id, one per `gap` ms, once it is `age` ms old, signed in when it comes from
 * a VPN, not muted and with no offence in `clean` ms. Staff pick at most `picks` a week; `reasons` are the reject reasons.
 */
export const NEWSPHOTO = {
  path: '/photos', w: 1600, h: 1600, bytes: 200 * 1024, caption: 80, week: 3, gap: 3600e3, age: 24 * 3600e3, clean: 7 * 24 * 3600e3, picks: 12, noteMax: 140,
  consent: 'May appear in the weekly newsletter and on Discord with your player name.',
  reasons: { offtopic: 'Off-topic', quality: 'Low quality', inappropriate: 'Inappropriate', copied: "Someone else's content", other: 'Other' },
};

export const NEWS = { minWin: 2000, minLoss: 10000, fishTier: 3, forageTier: 2, games: { roulette: 'Roulette', dice: 'Dice', bj: 'Blackjack', bigsix: 'Big Six', poker: 'Poker', race: 'the races', flip: 'Coin flip', liars: "Liar's dice" } };

/**
 * Personal vehicles (server/cars.js): a call lands within `near` m of where the region has the caller, at most one per
 * `every` ms an account; a park report within `park` m. The car goes `grace` ms after its owner's last socket in
 * the room closed, or after `idle` ms with nobody in it. `garage` cars at most are read from a save.
 */
export const CAR = { near: 30, park: 15, every: 5000, grace: 30000, idle: 900000, garage: 16, paints: 16 };

/** Movement modes, by the index a packed state carries. */
export const MODES = ['idle', 'walk', 'air', 'climb', 'ride', 'swim', 'sit', 'drive', 'study', 'wallrun', 'ready', 'stance'];

/** A visited unit's room as a guest names it: 'realm:unit:x' and the room's Durable Object id, never the owner's account. */
const PASS = /^realm:unit:x[0-9a-f]{64}$/;
/** @returns {string | null} a room code (net.js room names) safe for a Durable Object name */
export const cleanRoom = (v) => (typeof v === 'string' && (/^[a-z0-9_-]{1,40}$/.test(v) || /^realm:unit(:[a-z0-9-]{1,40})?$/.test(v) || PASS.test(v)) ? v : null);

/** A residence realm: one room per account's own unit (activities/residences/realm.js), joined only by that account. */
export const HOME_ROOM = 'realm:unit';
export const unitRoom = (account) => HOME_ROOM + ':' + account;
/** Whether a room name is a visitor's pass to someone's unit (go's `room`), and the pass for a Region id. */
export const isPass = (room) => typeof room === 'string' && PASS.test(room);
export const passRoom = (id) => HOME_ROOM + ':x' + id;
/** Whether an account may join a room by its name: a unit's realm only by its own account, every other room by anyone. A pass is never joined by name: the room itself admits its guests (server/sharedroom.js). */
export const mayJoin = (room, account) => !room.startsWith(HOME_ROOM) || room === unitRoom(account);
/** The room presence shows friends: a unit's realm without its account. */
export const presenceRoom = (room) => (room?.startsWith(HOME_ROOM) ? HOME_ROOM : room);

/**
 * Dorm visits (server/sharedroom.js, server/visit.js; the client is activities/residences). The owner of a unit invites
 * friends and party members into their room; a guest walks, emotes, sits, chats and talks there and touches nothing else.
 * `cap` accounts a room, the owner included. An invite lasts `ttl`, is single use, one per guest, at most `invites`
 * outstanding and `rate` a minute per owner; a friend may ask once per `ask` ms. After Go the guest has `admit` ms
 * to connect. A guest or owner who disconnects keeps their place for `grace`; an owner gone longer ends the visit with
 * `notice` ms warning, and the guests' sockets close with `close`. `seats` holds more than one on a seat key
 * (`seatKey`); the owner's client may ask for the home to be read again every `home` ms.
 *
 * Capability: the relay welcome is ['w', tid, level, { visits: 1 }] while the server has visits on (level 0 when none);
 * otherwise ['w', tid, level?] and the client keeps Invite, Ask to visit and Go hidden.
 * HTTP, each answering { ok: true, ... } or { ok: false, err } ('off' while visits are off):
 *   POST /api/visit/invite { code } -> { ok, id, expires }   err: not_found | not_home | not_friend | not_party | blocked | rate | outstanding | full
 *     (not_party: no friend, and the caller has a party they are not in; not_friend: no friend and the caller has no party)
 *   POST /api/visit/party           -> { ok, members: [[code, name, on]] }   err: rate
 *     (the caller's party without the caller, for a host inside their unit, who keeps their place in it while they stay
 *     there: on is 1 for a member in the party's room now; nobody blocked either way or banned; empty with no party)
 *   POST /api/visit/ask { code }    -> { ok }                err: not_found | not_friend | blocked | rate | away
 *   POST /api/visit/go { id }       -> { ok, room, owner: [code, name], home }   err: expired | full | gone | blocked
 *   POST /api/visit/remove { code } -> { ok }                err: not_found | not_here
 * `room` is a pass (isPass): joined like any room, reported to Presence as it is, shown to friends as HOME_ROOM.
 * `home` is the server's copy of the owner's home, { unit, b, paint, dark, decor, gone, hung } (hung: residences/hung.js).
 * Presence pushes: ['v', 'invite', { id, from: [code, name], expires }] to the guest, ['v', 'ask', { from: [code, name] }]
 * to the owner, ['v', 'void', { id }] to the guest when an invite dies unused (replaced, owner gone, blocked).
 * In the room, from the region (tid 0): ['e', 'home', home] to a guest after its hello and on every change;
 * ['e', 'visitend', { why: 'left' | 'lease' | 'moved' | 'removed' | 'blocked', in }] (ms until the socket closes;
 * null takes a 'left' notice back); ['e', 'seat', key, 1 | 0] answering a claim.
 * To the region: [0, ['e', 'seat', key | null]] claims or frees a seat; [0, ['e', 'visit', 'leave']] from a guest going
 * out by the door (the region closes their sockets with `close`); [0, ['e', 'visit', 'home']] from the owner after an act that changed the home.
 */
/**
 * Invite links (server/invite.js, net/invite.js). POST /api/invite gives the player their link token, a fresh one once
 * theirs has less than `fresh` ms left, so a link lives `ttl` (guests included). The link is /?i=<token>, with
 * &room=<code> while the inviter is in a private room; { fresh: true } replaces it and the old link stops working. An
 * arrival on it sends the token as `inv` (net/arrival.js); the server keeps whose invite it was (inbound.inviter) and
 * that this new account is the link's invitee. GET /api/invite?t=<token> answers the landing: { name, code, room, at }.
 * room and at ([x, z]) come only to the link's invitee, once, while the inviter is online in a room others can join;
 * anyone else gets null for both. 404 not_found (unknown or replaced), 410 expired, 429 rate_limited past `asks`
 * (per account: lookups, and new tokens). The newcomer lands `near` m from the inviter.
 *   POST /api/invite [{ fresh: true }] -> { token, expires }   err: rate_limited
 *   GET /api/invite?t= -> { name, code, room, at, self? }   err: bad_token | not_found | expired | rate_limited
 */
export const INVITE = { path: '/invite', param: 'i', ttl: 7 * 864e5, fresh: 864e5, token: /^[a-z0-9]{16}$/, near: 4, asks: { look: { n: 20, ms: 3600e3 }, new: { n: 6, ms: 3600e3 } } };

export const VISIT = { cap: 4, ttl: 5 * 60e3, invites: 5, rate: { burst: 10, ms: 6000 }, ask: 60e3, admit: 30e3, grace: 60e3, notice: 10e3, close: 4010, seats: { bed: 2 }, seatKey: /^[a-z0-9:_-]{1,24}$/, home: 1000 };

/**
 * Hub zones (server/hubzone.js; data and geometry in src/interiors/hubdata.js, HUB and HUBS; the client is the hub
 * realm). A hub interior (the Nest first) is a zone of the room's Region on the same socket: no reconnect at its door,
 * and parties, the party call, Global chat, bans and mutes carry on across it. One zone per hub per room; a unit's room
 * has none. A hub keeps its world x and z and stands at HUB.realmY, Level 1's floor there.
 *
 * Capability: the relay welcome's caps carry `hubs: 1` while the server has zones on (['w', tid, level, { hubs: 1 }],
 * beside `visits`); without it the client keeps the walk-in interior.
 * To the region:
 *   [0, ['e', 'hub', [1, key, door]]]  enter hub `key` (a HUBS key) at door index `door`: granted on foot within HUB.near m
 *                                      of that door, or after announcing a travel (['t', x, z]) that lands by it
 *   [0, ['e', 'hub', [0]]]             leave: always granted
 *   [0, ['e', 'seat', key | null]]     inside: claim seat 'h<i>' (HUB.seatKey, i under the hub's `seats`) or free it
 * From the region (tid 0):
 *   ['e', 'hub', [1, key, door]]       granted; land within HUB.cross ms: the first state within HUB.land m (x and z)
 *                                      of the door and inside the hub (hubdata.js inHub). States sent from outside in
 *                                      the meantime are dropped unflagged, and until landing nobody sees the player.
 *   ['e', 'hubno', [why]]              refused: 'off' (zones off, or none in this room), 'full' (the hub's `cap`),
 *                                      'far', 'mode' (riding, driving, swimming, seated, in a ball fight, or still landing from the last crossing), 'slow' (asked too often)
 *   ['e', 'hub', [0, door, why?]]      out, at this door's outside spot (the door the region holds the player by, else
 *                                      the one they came in at); land there the same way. `why` only when the region
 *                                      put the player out: 'slow' (the crossing never landed) or 'stray' (states
 *                                      outside the hub for 3 s).
 *   ['e', 'seat', key, 1 | 0]          a claim's answer: one holder per key in the zone, freed on null, on leaving
 *                                      and when the socket goes
 * Inside, only the modes idle, walk, air, climb and sit are relayed, and only from within the hub's ring and floors
 * (give or take HUB.slack); anything else is dropped and flagged (rt_hub). Players see and are seen only by the zone.
 * Nearby lines stay in the zone, within CHAT.local m and HUB.hear m of height, and are logged and mirrored under
 * '<room>#<key>' (world#nest). Events that go to the players in view ('clubscore') reach the zone only. A new socket
 * (reload, reconnect) starts outside.
 * Who is inside, wherever a player is shown (the key only when inside):
 *   Presence: the client reports ['p', room, x, z, away, key]; friends get [code, room, x, z, away, key] with x and z
 *     the hub's first door (HUBS[key].doors[0]).
 *   Party roster: a member's row is [code, name, on, key]; a ping from inside is { t: 'ping', from, p, k, h: key }.
 *   Room player list ('everyone'): a row is [tid, name, code, look, x, z, f, key] and a move [tid, x, z, f, key], x and
 *     z the first door's on the list's grid.
 */

/** The Region Durable Object name for a room. Every room is one region for now; the cell slot is where chunk groups go. */
export const regionName = (room, cell = 0) => room + '/' + cell;

const STATE_BASE = 25, DRIVE_MAX = 6, TILT = 128, LIGHT = 64;

/** Byte size of a packed movement state ([t, x, y, z, heading, mode, speed, tp, drive?, pose?, tilt?] from net.js). The body tilt (pitch and roll in 16 bits) is a 2-byte tail flagged in the drive-count byte, which also carries the flashlight (bit 8 of pose). */
export const stateBytes = (a) => STATE_BASE + 4 * Math.min(DRIVE_MAX, Array.isArray(a[8]) ? a[8].length : 0) + (a[10] & 65535 ? 2 : 0);

/** Writes a packed state at byte offset o of a DataView and returns the offset after it. */
export function writeState(dv, o, a) {
  const drive = Array.isArray(a[8]) ? a[8].slice(0, DRIVE_MAX) : [];
  dv.setUint32(o, a[0] >>> 0, true);
  dv.setFloat32(o + 4, a[1], true);
  dv.setFloat32(o + 8, a[2], true);
  dv.setFloat32(o + 12, a[3], true);
  dv.setInt16(o + 16, Math.round(clampNum(a[4], -Math.PI, Math.PI) * 10000), true);
  dv.setUint8(o + 18, a[5] & 255);
  dv.setUint16(o + 19, Math.round(clampNum(Number(a[6]) || 0, 0, 6553) * 10), true);
  dv.setUint16(o + 21, a[7] & 65535, true);
  dv.setUint8(o + 23, (a[9] | 0) & 255);
  const tilt = a[10] & 65535, end = o + STATE_BASE + drive.length * 4;
  dv.setUint8(o + 24, drive.length | (tilt ? TILT : 0) | (a[9] & 256 ? LIGHT : 0));
  drive.forEach((v, i) => dv.setFloat32(o + STATE_BASE + i * 4, v, true));
  if (!tilt) return end;
  dv.setUint16(end, tilt, true);
  return end + 2;
}

/** Size of the state at byte offset o, or 0 when the bytes left can't hold it. */
export function stateSizeAt(dv, o) {
  if (dv.byteLength - o < STATE_BASE) return 0;
  const b = dv.getUint8(o + 24), n = b & ~(TILT | LIGHT);
  const size = STATE_BASE + 4 * n + (b & TILT ? 2 : 0);
  return n <= DRIVE_MAX && dv.byteLength - o >= size ? size : 0;
}

/** The movement mode index of the state at byte offset o. */
export const stateMode = (dv, o) => dv.getUint8(o + 18);

/** Element i of the drive array of the state at byte offset o, or null when it carries fewer. */
export function stateDrive(dv, o, i) {
  return i < (dv.getUint8(o + 24) & ~(TILT | LIGHT)) ? dv.getFloat32(o + STATE_BASE + i * 4, true) : null;
}

/** Reads the state at byte offset o back into net.js's packed array. */
export function readState(dv, o) {
  const b = dv.getUint8(o + 24), n = b & ~(TILT | LIGHT);
  const a = [dv.getUint32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true), dv.getFloat32(o + 12, true), dv.getInt16(o + 16, true) / 10000, dv.getUint8(o + 18), dv.getUint16(o + 19, true) / 10, dv.getUint16(o + 21, true)];
  const pose = dv.getUint8(o + 23) | (b & LIGHT ? 256 : 0), tilt = b & TILT ? dv.getUint16(o + STATE_BASE + 4 * n, true) : 0;
  if (n || pose || tilt) a.push(n ? Array.from({ length: n }, (_, i) => dv.getFloat32(o + STATE_BASE + i * 4, true)) : null);
  if (pose || tilt) a.push(pose);
  if (tilt) a.push(tilt);
  return a;
}


// Friends, messages and presence (server/social.js, server/presence.js). Players are addressed by a short public
// friend code; account ids never leave the server.
export const SOCIAL = {
  codeLength: 7,
  /** Friend codes use this alphabet (no 0/O, 1/I/L). */
  codeAlphabet: '23456789ABCDEFGHJKMNPQRSTUVWXYZ',
  friendsMax: 200,
  /** Outgoing requests still waiting, and new requests per hour. */
  pendingMax: 50,
  requestsPerHour: 30,
  messageMax: 500,
  messagesPerMinute: 20,
  /** Messages a player can send someone who isn't a friend before that player answers. */
  strangerMax: 5,
  page: 50,
};

/**
 * Room chat and chat reports. A client sends at most `burst` lines at once, then `rate` a second, each at most `max`
 * characters; the region enforces the same bucket with `slack` for network jitter (server/region.js). A report
 * (POST /api/report) carries up to `reportLines` room lines from the reported player; an account may send
 * `reportsPerHour`, counted with its poster reports, and the server adds up to `reportDms` of the newest direct messages between the two.
 */
/**
 * Bans (server/bans.js): a banned account's sockets close with code `kick` and its API calls answer 403 `banned` with
 * { ban: { until, reason } } (until null = permanent), and so does every session from its device. A new guest from a
 * banned IP hash is refused for at most `ipDays` after the ban (never for the networks in server/modconfig.js).
 * A kick that didn't land (a Durable Object on old code after a deploy) is retried by the cron for `kickRetryMs`.
 * `mutes` and `timeouts` are the lengths (ms) the admin controls offer (ui/modacts.js).
 */
export const BAN = {
  kick: 4003, ipDays: 7, reasonMax: 300, kickRetryMs: 3600000,
  mutes: [900000, 3600000, 86400000, 604800000], timeouts: [900000, 3600000, 86400000, 604800000],
};
/**
 * Staff roles, lowest first (accounts.role; server/staff.js enforces every call, the client only hides what a role
 * can't do). `can[role]`: what each role may do. mute and timeout carry the longest length allowed in ms (true: any,
 * permanent included). reports: see the report queue; resolve: close reports; lift: lift mutes and timeouts; reverse
 * and confirm: autoban actions; ban and unban: permanent bans and lifting them; active and audit: the active list and
 * the audit log in the Mod app; prints: approve or reject print listings (server/printqueue.js); printsRevoke: take back
 * an approval (delist it and blank every print of it sold); market: find player trades in the Mod app's Market tab;
 * marketReverse: reverse one (server/marketreverse.js, MARKET_REV); kick: close a player's sockets (no ban; they may reconnect at once); locate: where any
 * online player is, friend or not, away included; ids: a player's account id in their profile (GET /api/player) and the
 * Mod app's queue and search, for bug reports (no other read ever carries it); roles: promote and demote; admin: every other admin route.
 * A role acts only on players ranked below it. `caps[role]`: moderation actions per hour (null: no cap); past it,
 * actions are refused and the alert channel told. `kick`: the close code a kick's sockets get (the client holds them
 * closed on one screen until the player presses Reconnect, never the ban screen) and how long one staff member waits to kick the same player again.
 * `chatBypass`: the role skips the chat flood, slow, duplicate, link and harass/solicit limits (server/region.js chatLine); never the slur filter, length cap, sanitizer or a mute.
 * `locate`: how often a staff tracker asks again (each ask checks the role) and how long one start's audit row covers
 * the asks after it. `badge[role]`: the badge by a staff name.
 */
export const STAFF = {
  roles: ['helper', 'mod', 'admin'],
  can: {
    helper: { mute: 3600000, reports: true, kick: true, prints: true, market: true, newsletterReview: true },
    mod: { chatBypass: true, mute: 604800000, timeout: 604800000, reports: true, resolve: true, prints: true, printsRevoke: true, market: true, marketReverse: true, lift: true, reverse: true, active: true, audit: true, kick: true, locate: true, ids: true, newsletterReview: true },
    admin: { chatBypass: true, mute: true, timeout: true, reports: true, resolve: true, prints: true, printsRevoke: true, market: true, marketReverse: true, lift: true, reverse: true, active: true, audit: true, kick: true, locate: true, ids: true, ban: true, unban: true, confirm: true, roles: true, admin: true, newsletterReview: true, newsletterPick: true },
  },
  caps: { helper: 20, mod: 40, admin: null },
  kick: { close: 4004, cooldown: 60000 },
  locate: { poll: 2000, audit: 600000 },
  badge: { helper: 'Helper', mod: 'Mod', admin: 'Dev' },
  page: 20,
};
/** The community Discord invite (Settings, the ban letter); empty hides every link to it. */
export const COMMUNITY = { discord: 'https://discord.gg/pTsPVRr7gB' };
/** Hosts a server-authored chat line may link to, https only; any other URL stays plain text. */
export const LINK_HOSTS = ['discord.gg', 'discord.com', 'ubcsim.ca'];
/** The URL when it is an https link to an allowed host (or a subdomain of one), else null. */
export const safeLink = (url) => {
  try {
    const u = new URL(String(url));
    return u.protocol === 'https:' && !u.username && !u.password && LINK_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h)) ? u.href : null;
  } catch {
    return null;
  }
};
/**
 * The Discord invite line (ui/discordshout.js, the Region's alarm, server/region.js). The Region sends a room-wide
 * { k: 'invite' } feed item about every `roomMs` (jittered by +-`jitter`) while the room has players; a client also
 * shows it once, `firstMs` into a session's play. A client holds the line while busy, shows at most one per `playerMs`
 * across rooms, and none for `clickMs` after the player clicked it (store key `clickKey`; `lastKey` is the last shown).
 */
export const SHOUT = { firstMs: 300e3, roomMs: 3600e3, jitter: 0.25, playerMs: 3600e3, clickMs: 7 * 86400e3, clickKey: 'discordclick', lastKey: 'discordshown', tickMs: 2000 };
/** The Contributor badge (accounts.contributor): recognition only, never a staff role; shown after a staff badge. */
export const CONTRIBUTOR = { badge: 'Contributor', icon: 'heart' };
/** A role's rank in STAFF.roles: -1 for a player. */
export const staffRank = (role) => STAFF.roles.indexOf(role);
/** Whether `role` may `perm`, and for mute or timeout, for `ms` (null: permanent). */
export function staffCan(role, perm, ms) {
  const v = STAFF.can[role]?.[perm];
  if (!v) return false;
  if (v === true || ms === undefined) return true;
  return ms != null && ms <= v;
}

/**
 * Chat channels (['e', 'chat', text, scope], scope one of CHAT.scopes, local when missing): a local line reaches the
 * players within `local` metres of where the sender stood when it was sent (server/region.js), a party line the
 * sender's party, a global line every player online in any room (server/presence.js). Global lines take their own
 * bucket per account, `global.burst` then one per `global.ms`, on top of the room chat's, and a new player
 * (CHAT_GUARD.fresh) reads Global but can't post to it.
 */
export const CHAT = { max: 140, burst: 3, rate: 1, slack: 1.25, reportLines: 10, reportsPerHour: 5, reportDms: 50, local: 50, scopes: ['local', 'party', 'global'], global: { burst: 2, ms: 10000 }, mentions: 3 };
/**
 * The server-side chat log (server/chatlog.js, D1 chat_log), read by staff alone: each Region holds the room, Global
 * and party lines it accepted, replaced or dropped (a mute or a flood) and writes them together every `flushMs`, or at
 * once past `batch` lines, so chat never waits on D1. The minute cron deletes rows older than `days`. A report
 * attaches the reported player's last `reportLines` logged lines from the reporter's room, Global and party; the staff
 * route reads at most `hoursMax` hours (`hours` by default) and `max` lines.
 */
export const CHATLOG = { days: 30, flushMs: 5000, batch: 100, reportLines: 20, hours: 24, hoursMax: 24 * 30, max: 500, verdicts: ['ok', 'masked', 'replaced:slur', 'replaced:harass', 'replaced:solicit', 'dropped:muted', 'dropped:flood'] };
/**
 * Why a player is reported (POST /api/report `reason`, its label in the report picker, the Discord alert and the Mod
 * app), and the optional `note` of at most `noteMax` characters, required for `other`.
 */
export const REPORT = {
  reasons: { harassment: 'Harassment/bullying', hate: 'Hate speech', sexual: 'Sexual content', spam: 'Spam', cheating: 'Cheating/exploits', name: 'Inappropriate name', other: 'Other' },
  noteMax: 140,
};

/**
 * Chat limits on top of CHAT (server/region.js for room chat, server/chatguard.js for messages; net/chat.js mirrors the
 * room rules so a line is never shown as sent when it would be dropped). `fresh`: for `ms` after a guest account is
 * made (signing in lifts it), room chat is one line per `slow` ms, lines and messages are at most `max` characters and
 * carry no links, and messages go only to friends, players who messaged first and players within RT.view.
 * Everyone: a room line the same as one of their last `dup.lines` within `dup.ms` is dropped, a Global line the same as (or near-identical to) `repeat.n - 1` of their lines within `repeat.ms` is dropped from the `repeat.n`th on (a flood offence), and a message of at least
 * `dmDup.min` characters already sent `dmDup.n` times within `dmDup.ms` is refused. A guest whose session comes from a
 * VPN, hosting or datacenter network (server/vpn.js) keeps the fresh limits for `vpn.ms` instead, and until it signs in
 * messages only friends and players who messaged it first.
 */
export const CHAT_GUARD = { fresh: { ms: 10 * 60e3, slow: 5000, max: 100 }, vpn: { ms: 15 * 60e3 }, dup: { lines: 2, ms: 30e3 }, repeat: { n: 4, ms: 10 * 60e3 }, dmDup: { n: 2, ms: 10 * 60e3, min: 8 } };

/**
 * Parties (server/party.js, run by the Region): at most `max` players of one room. The leader invites and kicks; an
 * invite lasts `invite` ms and a player may send `invites.burst`, then one per `invites.ms`. A member whose last tab
 * closes keeps their place for `grace` ms. Party chat has the room chat's limits and is logged like it (CHATLOG). Pings come
 * `pings.burst` at once, then one per `pings.ms`, within `pings.reach` metres of the sender, and fade after `pings.fade` ms.
 * A ping carries its kind as an index into `pings.types` (the ping wheel's slots, clockwise from the top; ui/marks/markdata.js).
 */
export const PARTY = { max: 6, invite: 60000, grace: 60000, invites: { burst: 7, ms: 6000 }, pings: { burst: 3, ms: 1500, reach: 250, fade: 8000, types: ['go', 'waypoint', 'look', 'careful', 'meet', 'play', 'shop', 'help'] } };

/**
 * Calls on Cloudflare Realtime SFU (server/sfu.js, net/sfu.js): each tab on a call publishes its call line as `track`
 * in one session, and the server pulls at most `pulls` other callers into it. Offers and answers are at most `sdpMax`
 * characters; the server waits `answer` ms for a tab's answer to its offer and re-asks a failed pull after `retry` ms.
 */
export const SFU = { track: 'line', pulls: 7, sdpMax: 12000, answer: 10000, retry: 2000 };

/**
 * Posters (server/posters.js). The image is a WebP (or a JPEG where the browser can't encode WebP) of exactly w x h pixels and at most `bytes`; on a wall it is
 * `size` metres. An account with a verified email places one by spending a poster from its stock (prices.js POSTER);
 * it keeps at most `live` placed for `life` ms, one per `gap` ms and `perDay` a day, within `reach` metres of where
 * the region last saw it and outside every `keep` circle ([x, z, r], the Martha Piper Fountain). Lists come per
 * `tile` metres square; `reports` distinct reporters hide a poster pending review. Nothing edits a placed poster.
 */
export const POSTERS = {
  path: '/posters', w: 384, h: 512, bytes: 48 * 1024, size: [0.6, 0.8], live: 4, life: 7 * 24 * 3600e3, gap: 30e3, perDay: 8,
  reach: 6, tile: 512, reports: 3, bounds: 4000, keep: [[-602.8, -474.5, 20]],
};
/** The list tile [tx, tz] a world position falls in. */
export const posterTile = (x, z) => [Math.floor(x / POSTERS.tile), Math.floor(z / POSTERS.tile)];

/** @returns {string | null} an upper-cased friend code, or null when it can't be one */
/**
 * The players a chat line @mentions, as the sender's client named them (friend codes, at most CHAT.mentions, never the
 * sender's own): none unless the line has an @. The server only flags the copy of the line each named recipient gets.
 */
export function cleanMentions(v, self, text) {
  if (!Array.isArray(v) || typeof text !== 'string' || !text.includes('@')) return [];
  return [...new Set(v.slice(0, CHAT.mentions).map(cleanCode).filter((c) => c && c !== self))];
}

export function cleanCode(v) {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\s-]/g, '').toUpperCase();
  return s.length === SOCIAL.codeLength && [...s].every((c) => SOCIAL.codeAlphabet.includes(c)) ? s : null;
}

/** @returns {string | null} a message body through safeText (multiline), capped at SOCIAL.messageMax, or null when empty */
export function cleanMessage(v) {
  if (typeof v !== 'string') return null;
  const s = [...safeText(v, true)].slice(0, SOCIAL.messageMax).join('').trim();
  return s || null;
}

/**
 * @typedef {{ code: string, name: string | null, look: Look | null, since: number }} Friend
 * @typedef {{ code: string, friends: Friend[], incoming: Friend[], outgoing: Friend[], blocked: { code: string, name: string | null }[] }} FriendsResponse
 *   GET /api/friends, and every POST /api/friends ({ action: 'add' | 'accept' | 'decline' | 'cancel' | 'remove' | 'block' | 'unblock', code })
 * @typedef {{ id: number, from: string, to: string, body: string, at: number, read: boolean }} Message  from and to are friend codes
 * @typedef {{ code: string, name: string | null, look: Look | null, last: Message, unread: number }} Thread  GET /api/messages
 */

// Presence (/api/presence): one WebSocket per tab to the global Presence Durable Object, for friends only.
// Client to server: ['p', room, x, z, away, hub?] where it is (room null when multiplayer is off; hub: the hub zone it is inside, see HUBS), at about 1 Hz;
// ['c', code, signal] a call signal for a friend.
// Server to client: ['f', [[code, room, x, z, away], ...]] friends that are online or moved (at most 1 Hz),
// ['x', code] a friend went offline, ['r'] the friends list changed (refetch it), ['m', Message] a new message,
// ['c', code, signal] a call signal from a friend, ['v', kind, body] a dorm visit notice (VISIT).
// Coin flip duels between friends (server/presence.js), client to server: ['d', 'ask', code, cents] challenges a friend,
// ['d', 'yes', id] or ['d', 'no', id] answers. Server to client: ['d', { t: 'ask', id, from, name, c, until }] to the
// friend, ['d', { t: 'sent', id, to, c, until }] to the challenger, ['d', { t: 'flip', id, a, b, c, win, side }] to both
// (a challenged b, win is the winner's code, side 'heads' | 'tails'), and ['d', { t: 'off', id, to, why }] when a
// challenge is refused or ends unflipped (why: DUEL_WHY). Money only moves on a flip.
export const PRESENCE = {
  path: API + '/presence',
  /** Fan-out period. */
  tick: 1000,
  signalMax: 8192,
};

/**
 * Waves between friends over the presence socket: a tab sends ['wave', code], the friend's tabs get ['wave', fromCode]
 * and the sender's tab ['waved', code, why] (why: WAVE_WHY). One wave per sender and friend each `pair` ms, `max` a
 * sender in any `window` ms; a tab gives up on an answer after `wait` ms.
 */
export const WAVE = { pair: 300000, max: 10, window: 600000, wait: 5000 };
export const WAVE_WHY = ['ok', 'muted', 'friends', 'offline', 'unavailable', 'pair', 'rate'];

/** Coin flip duels: min wager in cents (no max but the wallets and the wallet cap), answer window, per-pair cooldown after a challenge ends, and how long the toss animates (the room news waits for it). */
export const DUEL = { min: 100, answer: 20000, cool: 10000, reveal: 2500 };
/** Why a duel ended without a flip. */
export const DUEL_WHY = ['declined', 'timeout', 'gone', 'funds', 'cap', 'friends', 'pending', 'cool', 'offline', 'bad', 'busy'];

/**
 * E-transfers between friends (server/etransfer.js, GET and POST /api/transfers). Cents: `min` and `max` per transfer or
 * request, `daySent` leaving an account and `dayGot` reaching one per rolling 24 h. `perHour` new transfers and
 * requests an account makes, `outMax` of its sends waiting at once, `asksMax` of its requests open at once. A send
 * returns after `ttl` ms unanswered; a request lapses after `askTtl`. `stale` ms after its last step a row caught
 * mid-move is driven on by the next settle. `memo` characters at most; `history` finished rows listed.
 * Push: ['t'] over the Presence socket when a transfer that names the player changed.
 */
/**
 * Player listings (GET and POST /api/market, server/market.js): at most `open` listings per seller at once, each for
 * `ttl` ms; `perHour` lists and `buysHour` buys an account per hour; a seller needs a verified email and an account
 * `age` ms old. A row caught between two moves is driven on after `stale` ms; `page` rows per browse. A sale of `big`
 * cents or `bigX` times its floor, or one between a pair sharing an IP or friends at `flagX` times the floor, is posted
 * to the staff log.
 */
export const LISTINGS = { path: '/market', open: 10, ttl: 7 * 24 * 3600 * 1000, perHour: 20, buysHour: 30, age: 24 * 3600 * 1000, stale: 30_000, page: 50, big: 100_000, bigX: 5, flagX: 3 };

/**
 * Poster prints on the Marketplace (server/market.js lists and sells them, server/printqueue.js reviews them). A print
 * listing waits `pending` until staff approve it, invisible to buyers; a seller has at most `pending` waiting, and one
 * waiting `stale` ms goes back unreviewed. A poster sells `edition` prints at most, numbered in the order they sold (a
 * reversed or refunded sale keeps its number); past that it can't be listed. An approval or rejection holds for that exact image (by hash), so an
 * approved image relists without review and a rejected one can't be relisted unchanged. `rejects` rejections within
 * `window` ms stop new listings for `cooldown` ms after the last. Staff hear of a queue whose oldest listing has waited
 * `waiting` ms, at most once per `alertMs`. `reasons`: why a listing was rejected.
 */
/**
 * Staff reversal of a player-listing sale (server/marketreverse.js, the Mod app's Market tab). `reasons`: why, required.
 * `hour[role]`: reversals per hour on top of STAFF.caps (absent: none). A sale over `adminOver` cents needs an admin.
 * `refund`: the reasons whose buyer is refunded in full when the seller is short (with no device link between the two);
 * otherwise the buyer gets back only what was recovered. `burn`: the reason whose money goes to nobody.
 */
export const MARKET_REV = {
  reasons: { dupe: 'Dupe or exploit', scam: 'Scam', alt: 'Alt transfer', mistake: 'Mistake', other: 'Other' },
  noteMax: 140, hour: { mod: 10 }, adminOver: 100000, refund: ['scam', 'mistake'], burn: 'alt',
  /** Reasons only the server gives: `removed`, the automatic refund of a print whose poster staff removed or whose image they revoked (marketreverse.js refundPrints). */
  auto: { removed: 'Artwork removed' },
};

export const PRINTQ = {
  edition: 25, pending: 3, stale: 7 * 24 * 3600 * 1000, rejects: 3, window: 7 * 24 * 3600 * 1000, cooldown: 24 * 3600 * 1000, history: 30 * 24 * 3600 * 1000,
  waiting: 24 * 3600 * 1000, alertMs: 12 * 3600 * 1000,
  reasons: { art: 'Breaks the art rules', text: 'Text or links', copied: "Someone else's art", effort: 'Low effort' },
};

export const XFER = { path: '/transfers', min: 100, max: 100_000, daySent: 500_000, dayGot: 1_000_000, perHour: 10, outMax: 5, asksMax: 10, ttl: 24 * 3600 * 1000, askTtl: 72 * 3600 * 1000, stale: 30_000, memo: 40, history: 30 };

/**
 * @typedef {{ id: string, kind: 'send' | 'request', mine: boolean, code: string, name: string | null, look: Look | null, c: number, memo: string, state: string, why: string | null, at: number, until: number, done: number | null }} Transfer
 *   state: sending, pending, accepting, returning, paying (open) or done, paid, returned, closed; why: declined, cancelled, expired, ended
 * @typedef {{ open: Transfer[], history: Transfer[], verified: boolean, left: number, room: number }} TransfersResponse
 */

/** A transfer memo: control characters dropped, spaces collapsed, at most XFER.memo characters; '' for none, null when not text. */
export function cleanMemo(v) {
  if (v == null) return '';
  if (typeof v !== 'string') return null;
  return [...v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, XFER.memo).join('').trim();
}

/**
 * The casino (server/casino.js): one Casino Durable Object per room deals every table there over its own WebSocket
 * (GET /api/casino?room=…), so the tables work with any multiplayer transport. Roulette, dice and Big Six run shared rounds
 * on the server's clock: bets from 0 to `shut` of each `round` ms, then no more bets, the draw at `draw`, and the
 * next round. The races (table 'hr') run the same way on the longer `race` clock, the draw being the finishing order
 * at the off. Client to server: ['sub', table, netId, atTable] (again whenever atTable changes), ['unsub', table], ['bet', table, round, { spot: cents }, seq],
 * ['clear', table, round, seq]. Server to client: ['hi', now, { round, shut, draw, race: { round, shut, draw } }], ['t', table, snapshot],
 * ['felt', table, round, [[name, bets, mine]]], ['who', table, [netId]] (the players at the table), ['ok', table, seq, myBets], ['no', table, seq, err],
 * ['draw', table, round, outcome, { stake, pay }]. Poker (table 'pk', server/poker.js): ['sit', 'pk', buyIn, seq], ['act', 'pk', hand,
 * move, raiseTo, seq] and ['leave', 'pk', seq]; the table answers ['t', 'pk', view] after every change, 'ok'/'no' to a sit,
 * 'no' to a refused move and ['paid', 'pk', cents] on a cash-out. Liar's dice (table 'ld', server/liars.js): ['sit', 'ld', stake, seq],
 * ['bid', 'ld', game, round, count, face, seq], ['liar', 'ld', game, round, seq] and ['leave', 'ld', seq], answered the same way. Any message that moved this account's money is followed by
 * a ledger sync on the client.
 */
export const CASINO = {
  path: API + '/casino',
  round: 30000,
  shut: 18000,
  draw: 20000,
  textMax: 2048,
  /** The races: bets for 75 s, the gates at no more bets, the off at 80 s, about 30 s of racing, the result until the next race. */
  race: { round: 120000, shut: 75000, draw: 80000 },
};


/**
 * Races (server/race.js, activities/races/racing.js): one Race Durable Object per room and route (`raceName`), over
 * its own WebSocket (GET /api/race?room=…&route=…&pid=netId). Connecting joins the route's lobby, opening it if none is
 * open: it starts `lobby` ms after it opened, or `rush` ms after every member is ready if that is sooner. At the start
 * the lobby becomes the race: the go is `count` ms later on the server's clock, and the go names each racer's slot on
 * the starting grid ([x, z, heading], activities/races/grid.js; null for a course without one) and the race's mode
 * (`fun`). Racers stream positions at `hz` with the mode they are in; the server ignores a position in the other mode
 * or, before the go, away from the racer's slot, relays the rest to the other racers, checks each step against `speed`
 * and counts gates in order from them, so a skipped gate never counts and finish order is the server's. The race ends when every racer is in or out, `grace` ms
 * after the first finish or `cap` ms after the go; the server then sends the results, closes the racers' sockets and
 * clears its storage. Players who connect during a race wait for the next lobby.
 * A passenger connects with `&ride=driverNetId` instead of joining: accepted (`aboard`) while that driver is a lobby
 * member, or a racer before the go, with no other passenger, and has confirmed the passenger's own net id with
 * `['rider', pid]` (sent whenever their passenger seat changes; null for empty), else refused (`noride`) and closed.
 * An unconfirmed passenger waits up to `ride` ms for it; a driver naming someone else drops the rider. A rider hears the go
 * (naming their driver as `ride`), gates, finishes and results, earns nothing, and is dropped (`unride`) when the driver
 * leaves or finishes.
 * Client to server: ['ready', on], ['p', x, y, z, heading, serverMs, fun 1 | 0], ['rider', pid | null], ['quit'], ['ping', t].
 * Server to client: ['hi', now, timing, myId], ['lobby', { ends, opened, members: [[id, name, ready, pid]] }],
 * ['busy', racing], ['full'], ['go', { at, racers: [[id, name, pid, slot]], fun, ride? }], ['aboard', driverId], ['noride'], ['unride', 'out' | 'done'], ['p', id, x, y, z, heading, serverMs],
 * ['g', id, gates, ms], ['f', id, place, ms], ['out', id], ['res', [[name, ms | null, pid, id]]], ['pong', t, now].
 */
export const RACE = {
  path: API + '/race',
  lobby: 90000,
  rush: 10000,
  count: 3000,
  grace: 60000,
  cap: 600000,
  ride: 2500,
  max: 8,
  hz: 30,
  delay: 100,
  lag: 400,
  speed: 150,
  textMax: 256,
};

/** The Race Durable Object's name for a route in a room. */
export const raceName = (room, route) => room + '/race/' + route;
