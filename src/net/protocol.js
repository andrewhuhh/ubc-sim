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

/** Save blob shape version (`v` in the blob). */
export const SAVE_SHAPE = 1;
export const SAVE_MAX_BYTES = 256 * 1024;
export const SAVE_KEY_MAX_BYTES = 64 * 1024;
export const WALLET_MAX_CENTS = 10_000_000;
export const OWNED_MAX = 200;
export const BACKPACK_MAX_ITEMS = 500;
const NUMBER_MAX = 1e9, STRING_MAX = 2000, ARRAY_MAX = 2000, DEPTH_MAX = 8;

/**
 * localStorage keys (without the `ubcsim.` prefix) that hold game progress and go into the server save.
 * Settings, key bindings, tips, the look and per-device state (spawn spot, district, waypoints) stay local.
 */
export const SAVE_KEYS = [
  'wallet', 'backpack', 'stats', 'handbook',
  'archery', 'bluechip', 'cairn', 'dance', 'gunclub', 'hackathon', 'stormwall', 'totempong', 'trail6', 'trials', 'hopBest', 'funbest',
  'farm', 'farming', 'fishbook', 'fishing', 'fishstashed', 'fungi', 'cultivatedFungi', 'shops',
];

/**
 * @typedef {{ build?: string, top?: string, hair?: string, bag?: string, topColor?: string, pantsColor?: string, skin?: string, hairColor?: string }} Look
 * @typedef {{ id: string, name: string | null, look: Look | null, email: string | null }} Account
 * @typedef {{ v: number, keys: Record<string, unknown> }} SaveBlob
 * @typedef {{ version: number, updatedAt: number | null, data: SaveBlob | null }} SaveState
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

/**
 * Caps and clamps a save blob. Unknown keys are dropped, every key is size-capped,
 * the wallet and backpack are clamped, and other numbers are kept finite and bounded.
 * @returns {{ data: SaveBlob, dropped: string[] }}
 */
export function cleanSave(blob) {
  const keys = {}, dropped = [];
  const src = blob && typeof blob === 'object' && blob.keys && typeof blob.keys === 'object' ? blob.keys : {};
  let total = 0;
  for (const k of Object.keys(src)) {
    if (!SAVE_KEYS.includes(k)) { dropped.push(k); continue; }
    const v = SPECIFIC[k] ? SPECIFIC[k](src[k]) : clampDeep(src[k], 0);
    const size = v === undefined ? 0 : JSON.stringify(v).length;
    if (v === undefined || size > SAVE_KEY_MAX_BYTES || total + size > SAVE_MAX_BYTES) { dropped.push(k); continue; }
    total += size;
    keys[k] = v;
  }
  return { data: { v: SAVE_SHAPE, keys }, dropped };
}

// Realtime (/api/rt): one WebSocket per player to a Region Durable Object (server/region.js).
// Text frames are JSON. Client to server: [to, msg], where to is a connection id (tid) or 0 for "everyone who should hear it"
// and msg is a net.js message ('h' hello, 'a' away, 'e' event, 'q' ask for a hello) or ['v', signal] for voice.
// Server to client: ['w', tid] welcome, ['n', count] players in the region, ['+', tid, hello, fresh] a player came into view, ['-', tid, gone] one left it,
// and [tid, msg, from?] a relayed message (from = [id, name] on region-wide events from players out of view).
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
  textMax: 4096,
  /** Events every player in the region hears; the rest go to the players who can see the sender. */
  global: ['chat'],
};

/** @returns {string | null} a room code (net.js room names) safe for a Durable Object name */
export const cleanRoom = (v) => (typeof v === 'string' && /^[a-z0-9_-]{1,40}$/.test(v) ? v : null);

/** The Region Durable Object name for a room. Every room is one region for now; the cell slot is where chunk groups go. */
export const regionName = (room, cell = 0) => room + '/' + cell;

const STATE_BASE = 25, DRIVE_MAX = 6;

/** Byte size of a packed movement state ([t, x, y, z, heading, mode, speed, tp, drive?, pose?] from net.js). */
export const stateBytes = (a) => STATE_BASE + 4 * Math.min(DRIVE_MAX, Array.isArray(a[8]) ? a[8].length : 0);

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
  dv.setUint8(o + 24, drive.length);
  drive.forEach((v, i) => dv.setFloat32(o + STATE_BASE + i * 4, v, true));
  return o + STATE_BASE + drive.length * 4;
}

/** Size of the state at byte offset o, or 0 when the bytes left can't hold it. */
export function stateSizeAt(dv, o) {
  if (dv.byteLength - o < STATE_BASE) return 0;
  const n = dv.getUint8(o + 24);
  const size = STATE_BASE + 4 * n;
  return n <= DRIVE_MAX && dv.byteLength - o >= size ? size : 0;
}

/** Reads the state at byte offset o back into net.js's packed array. */
export function readState(dv, o) {
  const n = dv.getUint8(o + 24);
  const a = [dv.getUint32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true), dv.getFloat32(o + 12, true), dv.getInt16(o + 16, true) / 10000, dv.getUint8(o + 18), dv.getUint16(o + 19, true) / 10, dv.getUint16(o + 21, true)];
  const pose = dv.getUint8(o + 23);
  if (n || pose) a.push(n ? Array.from({ length: n }, (_, i) => dv.getFloat32(o + STATE_BASE + i * 4, true)) : null);
  if (pose) a.push(pose);
  return a;
}

