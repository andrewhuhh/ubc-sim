const STORE = 'ubcsim.keys';
const VERSION = 1;
const SLOTS = 2;

export const ACTIONS = [
  { id: 'forward', label: 'Forward', group: 'Move', keys: ['KeyW', 'ArrowUp'] },
  { id: 'back', label: 'Back', group: 'Move', keys: ['KeyS', 'ArrowDown'] },
  { id: 'left', label: 'Left', group: 'Move', keys: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'Right', group: 'Move', keys: ['KeyD', 'ArrowRight'] },
  { id: 'sprint', label: 'Sprint', group: 'Move', keys: ['Shift'] },
  { id: 'jump', label: 'Jump / climb / cast', group: 'Move', keys: ['Space'] },
  { id: 'crouch', label: 'Crouch (slide when fast)', group: 'Move', keys: ['KeyC'] },
  { id: 'trick', label: 'Flip or roll', group: 'Move', keys: ['Alt'] },
  { id: 'swing', label: 'Web sling (fun mode)', group: 'Move', keys: ['KeyX'] },
  { id: 'interact', label: 'Use: doors, bike, cars, seats, clubs', group: 'Move', keys: ['KeyE'] },
  { id: 'unstuck', label: 'Unstuck', group: 'Move', keys: [] },
  { id: 'bike', label: 'Call bike', group: 'Ride and drive', keys: ['KeyB'] },
  { id: 'passenger', label: 'Ride along / switch seat', group: 'Ride and drive', keys: ['KeyU'] },
  { id: 'horn', label: 'Horn (driving)', group: 'Ride and drive', keys: ['KeyH'], shares: ['race', 'dismiss'] },
  { id: 'view', label: 'Next view', group: 'Camera', keys: ['KeyF'] },
  { id: 'shoulder', label: 'Swap shoulder', group: 'Camera', keys: ['KeyQ'] },
  { id: 'map', label: 'Map', group: 'Camera', keys: ['KeyM'] },
  { id: 'north', label: 'Minimap north-up', group: 'Camera', keys: ['KeyY'] },
  { id: 'paintball', label: 'Paintball mode', group: 'Paintball and clubs', keys: ['KeyP'] },
  { id: 'reload', label: 'Reload', group: 'Paintball and clubs', keys: ['KeyR'], shares: ['rod'] },
  { id: 'aim', label: 'Aim down sights', group: 'Paintball and clubs', keys: ['KeyZ'] },
  ...[1, 2, 3, 4].map((n) => ({ id: 'weapon' + n, label: 'Weapon ' + n, group: 'Paintball and clubs', keys: ['Digit' + n, 'Numpad' + n] })),
  { id: 'race', label: 'Race or fountain hop (hold to give up)', group: 'Activities', keys: ['KeyH'], shares: ['horn', 'dismiss'] },
  { id: 'rod', label: 'Fishing rod (at a fishing spot)', group: 'Activities', keys: ['KeyR'], shares: ['reload'] },
  { id: 'book', label: 'Inventory and fish book', group: 'Activities', keys: ['KeyI', 'KeyK'] },
  { id: 'handbook', label: 'Student handbook', group: 'Activities', keys: ['KeyJ'] },
  { id: 'plant', label: 'Plant seeds', group: 'Activities', keys: ['KeyV'] },
  { id: 'chat', label: 'Chat', group: 'Social', keys: ['KeyT', 'Enter'] },
  { id: 'wave', label: 'Say hi to a student', group: 'Social', keys: ['KeyG'] },
  { id: 'players', label: 'Players online', group: 'Social', keys: ['Tab'] },
  { id: 'dismiss', label: 'Close popups', group: 'Other', keys: ['KeyH'], shares: ['race', 'horn'] },
  { id: 'hideUi', label: 'Hide UI', group: 'Other', keys: ['F1'] },
  { id: 'fps', label: 'Show FPS', group: 'Other', keys: ['Backquote'] },
];

export const FIXED = [
  ['Fire, cast, hook', 'LMB'],
  ['Aim, web sling (fun mode)', 'RMB'],
  ['Switch weapon', 'Wheel'],
  ['Settings, cancel', 'Esc'],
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

const defaults = () => Object.fromEntries(ACTIONS.map((a) => [a.id, [...a.keys, null, null].slice(0, SLOTS)]));

function load() {
  const map = defaults();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved?.v === VERSION && saved.keys) {
      for (const [id, list] of Object.entries(saved.keys)) {
        if (map[id] && Array.isArray(list)) map[id] = [...list.map((c) => (typeof c === 'string' && c ? norm(c) : null)), null, null].slice(0, SLOTS);
      }
      const dm = saved.keys.dismiss;
      if (saved.h !== 1 && Array.isArray(dm) && dm[0] === 'KeyN' && !dm[1]) map.dismiss = ['KeyH', null];
      if (!Array.isArray(saved.keys.plant)) {
        map.trick = map.trick.map((code) => code === 'KeyV' ? null : code);
        map.plant = ['KeyV', null];
      }
    }
  } catch {}
  return map;
}

let map = load();
const listeners = new Set();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

function changed() {
  try { localStorage.setItem(STORE, JSON.stringify({ v: VERSION, h: 1, keys: map })); } catch {}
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
