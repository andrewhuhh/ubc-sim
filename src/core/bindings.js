const STORE = 'ubcsim.keys';
const VERSION = 2;
const SLOTS = 2;

export const ACTIONS = [
  { id: 'forward', label: 'Forward', group: 'Move', keys: ['KeyW', 'ArrowUp'] },
  { id: 'back', label: 'Back', group: 'Move', keys: ['KeyS', 'ArrowDown'] },
  { id: 'left', label: 'Left', group: 'Move', keys: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'Right', group: 'Move', keys: ['KeyD', 'ArrowRight'] },
  { id: 'sprint', label: 'Sprint', group: 'Move', keys: ['Shift'] },
  { id: 'jump', label: 'Jump / climb / cast', group: 'Move', keys: ['Space'], shares: ['tableGo'] },
  { id: 'crouch', label: 'Crouch (slide when fast)', group: 'Move', keys: ['KeyC'], shares: ['tableClear'] },
  { id: 'trick', label: 'Flip or roll', group: 'Move', keys: [] },
  { id: 'swing', label: 'Web sling (fun mode, also right mouse)', group: 'Move', keys: [] },
  { id: 'interact', label: 'Use: doors, bike, cars, seats, clubs', group: 'Move', keys: ['KeyE'] },
  { id: 'unstuck', label: 'Unstuck', group: 'Move', keys: [] },
  { id: 'bike', label: 'Call bike', group: 'Ride and drive', keys: ['KeyB'], shares: ['tableDouble'] },
  { id: 'passenger', label: 'Ride along / switch seat', group: 'Ride and drive', keys: ['KeyU'], shares: ['tableAllIn'] },
  { id: 'horn', label: 'Horn (driving)', group: 'Ride and drive', keys: ['KeyH'], shares: ['race', 'dismiss', 'tableHit'] },
  { id: 'view', label: 'Next view', group: 'Camera', keys: ['KeyF'], shares: ['tableFold'] },
  { id: 'shoulder', label: 'Swap shoulder', group: 'Camera', keys: ['KeyX'], shares: ['tableSplit'] },
  { id: 'quickCursor', label: 'Quick cursor (hold, or tap to keep)', group: 'Camera', keys: ['Alt'] },
  { id: 'map', label: 'Map', group: 'Camera', keys: ['KeyM'] },
  { id: 'north', label: 'Minimap north-up', group: 'Camera', keys: ['KeyY'] },
  { id: 'camera', label: 'Phone camera', group: 'Camera', keys: ['KeyO'] },
  { id: 'paintball', label: 'Paintball mode', group: 'Paintball and clubs', keys: ['KeyP'] },
  { id: 'reload', label: 'Reload', group: 'Paintball and clubs', keys: ['KeyR'], shares: ['rod', 'tableRebet'] },
  { id: 'aim', label: 'Aim down sights', group: 'Paintball and clubs', keys: ['KeyZ'] },
  ...[1, 2, 3].map((n) => ({ id: 'weapon' + n, label: 'Weapon ' + n, group: 'Paintball and clubs', keys: ['Digit' + n, 'Numpad' + n], shares: ['chip' + n] })),
  { id: 'race', label: 'Race or fountain hop (hold to give up)', group: 'Activities', keys: ['KeyH'], shares: ['horn', 'dismiss', 'tableHit'] },
  { id: 'rod', label: 'Fishing rod (at a fishing spot)', group: 'Activities', keys: ['KeyR'], shares: ['reload', 'tableRebet'] },
  { id: 'book', label: 'Backpack', group: 'Activities', keys: ['KeyI'] },
  { id: 'sew', label: 'Sewing kit', group: 'Activities', keys: ['KeyK'] },
  { id: 'handbook', label: 'Student handbook', group: 'Activities', keys: ['KeyJ'] },
  { id: 'plant', label: 'Plant seeds', group: 'Activities', keys: ['KeyV'], shares: ['tableStand'] },
  { id: 'hold', label: 'Hold last item / put it away', group: 'Activities', keys: ['KeyL'] },
  { id: 'chat', label: 'Chat', group: 'Social', keys: ['KeyT', 'Enter'] },
  { id: 'wave', label: 'Say hi to a student', group: 'Social', keys: ['KeyG'], shares: ['tableRaise'] },
  { id: 'players', label: 'Near me', group: 'Social', keys: ['Tab'] },
  { id: 'voice', label: 'Voice chat (hold, or toggle in Settings)', group: 'Social', keys: ['KeyQ'] },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: 'chip' + n, label: 'Chip ' + n + ' (lowest to highest)', group: 'Casino tables', keys: ['Digit' + n, 'Numpad' + n], ...(n <= 3 ? { shares: ['weapon' + n] } : {}) })),
  { id: 'tableGo', label: 'Deal, spin, sit, check or call', group: 'Casino tables', keys: ['Space'], shares: ['jump'] },
  { id: 'tableClear', label: 'Clear bets', group: 'Casino tables', keys: ['KeyC'], shares: ['crouch'] },
  { id: 'tableRebet', label: 'Rebet', group: 'Casino tables', keys: ['KeyR'], shares: ['reload', 'rod'] },
  { id: 'tableHit', label: 'Hit', group: 'Casino tables', keys: ['KeyH'], shares: ['horn', 'race', 'dismiss'] },
  { id: 'tableStand', label: 'Stand', group: 'Casino tables', keys: ['KeyV'], shares: ['plant'] },
  { id: 'tableDouble', label: 'Double', group: 'Casino tables', keys: ['KeyB'], shares: ['bike'] },
  { id: 'tableSplit', label: 'Split', group: 'Casino tables', keys: ['KeyX'], shares: ['shoulder'] },
  { id: 'tableFold', label: 'Fold', group: 'Casino tables', keys: ['KeyF'], shares: ['view'] },
  { id: 'tableRaise', label: 'Bet or raise', group: 'Casino tables', keys: ['KeyG'], shares: ['wave'] },
  { id: 'tableAllIn', label: 'All-in', group: 'Casino tables', keys: ['KeyU'], shares: ['passenger'] },
  { id: 'phone', label: 'Phone', group: 'Other', keys: ['KeyN'] },
  { id: 'dismiss', label: 'Close popups', group: 'Other', keys: ['KeyH'], shares: ['race', 'horn', 'tableHit'] },
  { id: 'hideUi', label: 'Hide UI', group: 'Other', keys: ['F1'] },
  { id: 'fps', label: 'Show FPS', group: 'Other', keys: ['Backquote'] },
];

export const FIXED = [
  ['Fire, cast, hook', 'LMB'],
  ['Aim, web sling (fun mode)', 'RMB'],
  ['Switch weapon', 'Wheel'],
  ['Phone settings, cancel', 'Esc'],
];

const BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));
const GENERIC = { ShiftLeft: 'Shift', ShiftRight: 'Shift', AltLeft: 'Alt', AltRight: 'Alt', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', MetaLeft: 'Meta', MetaRight: 'Meta', NumpadEnter: 'Enter' };
const SIDED = { Shift: 'ShiftLeft', Alt: 'AltLeft', Ctrl: 'ControlLeft', Meta: 'MetaLeft' };
const NAMES = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', CapsLock: 'Caps', Backspace: 'Bksp', PageUp: 'PgUp', PageDown: 'PgDn' };

export const norm = (code) => GENERIC[code] || code;

export function keyName(code) {
  if (!code) return '';
  if (NAMES[code]) return NAMES[code];
  let m = /^Key([A-Z])$/.exec(code) || /^Digit(\d)$/.exec(code);
  if (m) return m[1];
  m = /^Numpad(.+)$/.exec(code);
  return m ? 'Num ' + m[1] : code;
}

const slots = (list) => [...list.map((c) => (typeof c === 'string' && c ? norm(c) : null)), null, null].slice(0, SLOTS);
const same = (a, b) => {
  const x = (a || []).filter(Boolean), y = (b || []).filter(Boolean);
  return x.length === y.length && x.every((c) => y.includes(c));
};
const defaults = () => Object.fromEntries(ACTIONS.map((a) => [a.id, slots(a.keys)]));
const BASE = Object.fromEntries(ACTIONS.map((a) => [a.id, a.keys]));
const short = (id) => (BY_ID.get(id)?.label || id).replace(/ \(.*\)$/, '');

// Version 1 saved every action's keys. These were its last defaults, so a v1 action whose keys
// match counts as untouched. Saves from before the h flag had Close popups on N, and saves from
// before planting existed had V on Flip or roll.
const V1 = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['Shift'], jump: ['Space'], crouch: ['KeyC'], trick: ['Alt'], swing: ['KeyX'], interact: ['KeyE'], unstuck: [],
  bike: ['KeyB'], passenger: ['KeyU'], horn: ['KeyH'], view: ['KeyF'], shoulder: ['KeyQ'], map: ['KeyM'], north: ['KeyY'],
  paintball: ['KeyP'], reload: ['KeyR'], aim: ['KeyZ'], weapon1: ['Digit1', 'Numpad1'], weapon2: ['Digit2', 'Numpad2'],
  weapon3: ['Digit3', 'Numpad3'], weapon4: ['Digit4', 'Numpad4'], race: ['KeyH'], rod: ['KeyR'], book: ['KeyI', 'KeyK'],
  handbook: ['KeyJ'], plant: ['KeyV'], chat: ['KeyT', 'Enter'], wave: ['KeyG'], players: ['Tab'], dismiss: ['KeyH'],
  hideUi: ['F1'], fps: ['Backquote'],
};

function v1Base(saved) {
  const base = Object.fromEntries(Object.keys(saved.keys).map((id) => [id, V1[id]]));
  if (saved.h !== 1) base.dismiss = ['KeyN'];
  if (!('plant' in saved.keys)) base.trick = ['Alt', 'KeyV'];
  return base;
}

// The save holds only the actions the player changed, plus the defaults it was written against
// (base). An action the player never touched follows the current default. When a default is new
// or changed since the save and one of its keys is now custom-bound to another action, that key
// stays off the new action and the player gets a one-time notice.
export const notices = [];

function load() {
  const map = defaults();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch {}
  if (!saved?.keys || (saved.v !== 1 && saved.v !== VERSION)) return map;
  const base = saved.v === 1 ? v1Base(saved) : saved.base || {};
  const custom = Object.entries(saved.keys).filter(([id, list]) => map[id] && Array.isArray(list) && !(saved.v === 1 && same(list, base[id]))).map(([id]) => id);
  for (const id of custom) map[id] = slots(saved.keys[id]);
  for (const a of ACTIONS) {
    if (custom.includes(a.id) || same(a.keys, base[a.id])) continue;
    for (const code of a.keys) {
      const owner = custom.find((id) => id !== a.id && !(a.shares || []).includes(id) && map[id].includes(code));
      if (!owner) continue;
      map[a.id] = map[a.id].map((c) => (c === code ? null : c));
      notices.push(short(a.id) + (map[a.id].some(Boolean) ? ' is not on ' : ' is unbound because ') + keyName(code) + (map[a.id].some(Boolean) ? ' because it' : '') + ' is your ' + short(owner) + '; set it in Settings.');
    }
  }
  save(map);
  return map;
}

function save(keys) {
  const diff = Object.fromEntries(ACTIONS.filter((a) => JSON.stringify(keys[a.id]) !== JSON.stringify(slots(a.keys))).map((a) => [a.id, keys[a.id]]));
  try { localStorage.setItem(STORE, JSON.stringify({ v: VERSION, base: BASE, keys: diff })); } catch {}
}

let map = load();
const listeners = new Set();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

function changed() {
  save(map);
  refresh();
  for (const fn of listeners) fn();
}

export const bindings = {
  keys: (id) => map[id] || [],
  bound: (id) => (map[id] || []).filter(Boolean),
  is: (e, id) => !!e && (map[id] || []).includes(norm(e.code ?? e)),
  held: (set, id) => (map[id] || []).some((c) => c && set.has(c)),
  code(id) {
    const c = this.bound(id)[0] || BY_ID.get(id)?.keys[0];
    return SIDED[c] || c;
  },
  text(id) {
    return keyName(this.bound(id)[0]) || 'unbound';
  },
  hint(id) {
    const c = this.bound(id)[0];
    return c ? '<kbd data-k="' + esc(this.code(id)) + '">' + esc(keyName(c)) + '</kbd>' : '<kbd>?</kbd>';
  },
  users(code, id) {
    const shares = BY_ID.get(id)?.shares || [];
    return ACTIONS.filter((a) => a.id !== id && !shares.includes(a.id) && map[a.id].includes(code)).map((a) => a.id);
  },
  set(id, slot, code) {
    const list = map[id];
    if (!list) return;
    if (code && list[1 - slot] === code) list[1 - slot] = null;
    list[slot] = code || null;
    changed();
  },
  swap(id, slot, code) {
    const old = map[id][slot];
    for (const other of this.users(code, id)) {
      const l = map[other];
      l[l.indexOf(code)] = old && !l.includes(old) ? old : null;
    }
    this.set(id, slot, code);
  },
  reset() {
    map = defaults();
    changed();
  },
  on(fn) {
    listeners.add(fn);
  },
  label: (id) => BY_ID.get(id)?.label || id,
};

export function refresh(root = document) {
  for (const el of root.querySelectorAll('kbd[data-act]')) {
    const t = keyName(bindings.bound(el.dataset.act)[0]) || '?';
    if (el.textContent !== t) el.textContent = t;
  }
}
