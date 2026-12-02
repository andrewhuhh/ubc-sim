// The API contract shared by the browser (src/net/account.js) and the Worker (server/).
// Pure: it imports nothing, so the Worker, the tests and the client all load the same file.

/** Bumped when a request or response shape changes incompatibly. Sent as the X-UBCSim-Protocol header. */
export const PROTOCOL = 1;
export const API = '/api';
export const SESSION_COOKIE = 'ubcsim_session';

/** Query parameter the magic link carries its token in. The page posts it to /api/auth/consume. */
export const SIGNIN_PARAM = 'signin';

export const NAME_MAX = 18;
export const LOOK_KEYS = ['build', 'top', 'hair', 'bag', 'topColor', 'pantsColor', 'skin', 'hairColor'];

/** Save blob shape version (`v` in the blob). 1 was a flat `keys` map; 2 groups the keys into `sections`. */
export const SAVE_SHAPE = 2;
export const SAVE_MAX_BYTES = 256 * 1024;
export const SAVE_KEY_MAX_BYTES = 64 * 1024;
export const WALLET_MAX_CENTS = 10_000_000;
export const OWNED_MAX = 200;
export const BACKPACK_MAX_ITEMS = 500;
const NUMBER_MAX = 1e9, STRING_MAX = 2000, ARRAY_MAX = 2000, DEPTH_MAX = 8;

/**
 * The server save, one section per game system. Each section lists the localStorage keys (without the
 * `ubcsim.` prefix) it carries and the version of its shape; bump `v` when a section's shape changes so the
 * server and clients can migrate it. Settings, key bindings, tips, the look, photos and per-device state
 * (spawn spot, district, fungi spawn window) stay local.
 */
export const SECTIONS = {
  wallet: { v: 1, keys: ['wallet'] },
  backpack: { v: 1, keys: ['backpack'] },
  fishing: { v: 1, keys: ['fishbook', 'fishing', 'fishstashed'] },
  fungi: { v: 1, keys: ['fungi', 'cultivatedFungi'] },
  notebook: { v: 1, keys: ['handbook', 'stats', 'archery', 'bluechip', 'cairn', 'dance', 'gunclub', 'hackathon', 'stormwall', 'totempong', 'trail6', 'trials', 'hopBest', 'funbest'] },
  farm: { v: 1, keys: ['farm', 'farming'] },
  shops: { v: 1, keys: ['shops'] },
  held: { v: 1, keys: ['held'] },
  waypoints: { v: 1, keys: ['waypoints', 'busstops'] },
};

/** Every saved key, and the section each one belongs to. */
export const SAVE_KEYS = Object.values(SECTIONS).flatMap((s) => s.keys);
export const SECTION_OF = Object.fromEntries(Object.entries(SECTIONS).flatMap(([name, s]) => s.keys.map((k) => [k, name])));

/**
 * The server's cap on wallet gains between writes, in cents: a token bucket that holds up to `burst` and
 * refills at `perMinute`. A write that gains more than the bucket holds is clamped and logged as an anomaly.
 * Spending is never capped. The first write of a wallet (the import) is only held to WALLET_MAX_CENTS.
 */
export const WALLET_GAIN = { burst: 1_000_000, perMinute: 100_000 };

/**
 * @typedef {{ build?: string, top?: string, hair?: string, bag?: string, topColor?: string, pantsColor?: string, skin?: string, hairColor?: string }} Look
 * @typedef {{ id: string, name: string | null, look: Look | null, email: string | null }} Account
 * @typedef {{ v: number, keys: Record<string, unknown> }} SaveSection  one entry of SECTIONS: its shape version and its keys
 * @typedef {{ v: number, sections: Record<string, SaveSection> }} SaveBlob  shape 2; shape 1 (`{ v: 1, keys }`) is still accepted
 * @typedef {{ version: number, updatedAt: number | null, data: SaveBlob | null }} SaveState  GET /api/save
 * @typedef {{ version: number, updatedAt: number, dropped: string[], adjusted?: Record<string, SaveSection> }} SaveWritten
 *   PUT /api/save: the sections sent replace the stored ones and the rest are kept; `adjusted` holds any section the server changed (a clamped wallet)
 * @typedef {{ account: Account, save: { version: number }, created: boolean }} SessionResponse  POST /api/session
 * @typedef {{ name?: string, look?: Look }} ProfileRequest  PUT /api/profile
 * @typedef {{ email: string }} LinkRequest  POST /api/auth/email, answered 202 { sent, expiresIn }
 * @typedef {{ token: string }} ConsumeRequest  POST /api/auth/consume, answered like SessionResponse with `switched` for `created`
 * @typedef {{ error: string, version?: number }} ErrorResponse  any 4xx/5xx
 */

/** @returns {string | null} a trimmed display name, or null when nothing usable is left */
export function cleanName(v) {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
  return s || null;
}

/** @returns {string | null} a lower-cased address, or null when it doesn't look like one */
export function cleanEmail(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  return s.length <= 254 && /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/.test(s) ? s : null;
}

/** @returns {Look | null} only the known look fields, each a short plain token or #rrggbb colour */
export function cleanLook(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const k of LOOK_KEYS) if (typeof v[k] === 'string' && /^(#[0-9a-f]{6}|[a-z][a-z0-9-]{0,23})$/i.test(v[k])) out[k] = v[k];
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
    };
  },
  backpack(v) {
    const items = (Array.isArray(v?.items) ? v.items : [])
      .filter((it) => it && typeof it === 'object' && typeof it.k === 'string' && typeof it.id === 'string' && Number.isFinite(it.u))
      .slice(0, BACKPACK_MAX_ITEMS)
      .map((it) => clampDeep(it, 1));
    const next = Math.max(Math.round(Number(v?.next) || 1), ...items.map((it) => it.u + 1), 1);
    return { v: Number(v?.v) || 1, next: clampNum(next, 1, NUMBER_MAX), items };
  },
};

function cleanKey(k, v) {
  const out = SPECIFIC[k] ? SPECIFIC[k](v) : clampDeep(v, 0);
  return out === undefined || JSON.stringify(out).length > SAVE_KEY_MAX_BYTES ? undefined : out;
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
