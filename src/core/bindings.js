import { BALLFIGHT_OPEN } from './flags.js';
import { icon } from '../ui/kit/icons.js';

const STORE = 'ubcsim.keys';
const VERSION = 2;
const SLOTS = 2;

// Every action lives in one layer. A layer is live while its context holds and its parent is live;
// two actions clash when some context makes both live at once, checked over every combination of the
// context flags the layers read. Layers whose contexts exclude each other can reuse keys: the world and a
// casino table, club gear and fishing, the rod out and planting, calling the bike outside and decorating in your home. Siblings that can hold together, like fishing and on foot, cannot. A `solo` layer
// suspends every layer outside it while its context holds, except the actions it `keeps`: studying locks out
// everything else, and the camera's drone keeps only the movement keys it flies on.
export const LAYERS = [
  { id: 'always', label: 'Always' },
  { id: 'world', label: 'World', in: 'always', off: 'table' },
  { id: 'gear', label: 'Club gear', in: 'world', on: 'gear' },
  { id: 'fishing', label: 'Fishing', in: 'world', off: 'gear' },
  { id: 'rod', label: 'Rod out', in: 'fishing', on: 'rod' },
  { id: 'planting', label: 'Planting', in: 'world', off: 'rod' },
  { id: 'outdoors', label: 'Outside your home', in: 'world', off: 'home' },
  { id: 'foot', label: 'Out of a vehicle', in: 'world', off: 'driving' },
  { id: 'home', label: 'In your home', in: 'foot', on: 'home' },
  { id: 'vehicle', label: 'Driving', in: 'world', on: 'driving' },
  { id: 'lobby', label: 'Race lobby', in: 'world', on: 'lobby' },
  { id: 'table', label: 'Casino table', in: 'always', on: 'table' },
  { id: 'study', label: 'Studying', on: 'study', solo: true, keeps: ['leave'] },
  { id: 'wheel', label: 'Emote wheel', on: 'wheel', solo: true, keeps: ['emote', 'voice'] },
  { id: 'pingwheel', label: 'Ping wheel', on: 'pingwheel', solo: true, keeps: ['ping', 'forward', 'back', 'left', 'right', 'sprint', 'jump', 'crouch', 'voice'] },
  { id: 'poster', label: 'Placing a poster', on: 'poster', solo: true, keeps: ['forward', 'back', 'left', 'right', 'sprint', 'jump', 'crouch', 'voice', 'quickCursor', 'hideUi', 'fps', 'leave'] },
  { id: 'decor', label: 'Decorating', on: 'decor', solo: true, keeps: ['furnish', 'forward', 'back', 'left', 'right', 'sprint', 'jump', 'crouch', 'voice', 'quickCursor', 'hideUi', 'fps', 'leave'] },
  { id: 'camera', label: 'Camera', on: 'camera', solo: true, keeps: ['forward', 'back', 'left', 'right', 'sprint', 'jump', 'crouch', 'dismiss', 'camera', 'voice', 'quickCursor', 'hideUi', 'fps'] },
];

export const ALL_ACTIONS = [
  { id: 'interact', label: 'Use: doors, bike, cars, seats, clubs', layer: 'always', keys: ['KeyE'] },
  { id: 'chat', label: 'Chat', layer: 'always', keys: ['KeyT', 'Enter'] },
  { id: 'command', label: 'Chat command', layer: 'always', keys: ['Slash'] },
  { id: 'phone', label: 'Phone', layer: 'always', keys: ['KeyN'] },
  { id: 'tips', label: 'Tips guidebook', layer: 'always', keys: ['F2'] },
  { id: 'feedback', label: 'Send feedback', layer: 'always', keys: ['F8'] },
  { id: 'players', label: 'Nearby', layer: 'always', keys: ['Tab'] },
  { id: 'map', label: 'Map', layer: 'always', keys: ['KeyM'] },
  { id: 'north', label: 'Minimap north-up', layer: 'always', keys: ['KeyY'] },
  { id: 'camera', label: 'Phone camera', layer: 'always', keys: ['KeyO'] },
  { id: 'voice', label: 'Voice chat (hold, or toggle in Settings)', layer: 'always', keys: ['KeyQ'] },
  { id: 'ping', label: 'Ping (hold for the wheel)', layer: 'world', keys: ['MouseMiddle'] },
  { id: 'track', label: 'Track / untrack', layer: 'world', keys: ['KeyG'] },
  { id: 'quickCursor', label: 'Quick cursor (hold, or tap to keep)', layer: 'always', keys: ['Alt'] },
  { id: 'leave', label: 'Leave activity (hold)', layer: 'always', keys: ['Backspace'] },
  { id: 'hideUi', label: 'Hide UI', layer: 'always', keys: ['F1'] },
  { id: 'fps', label: 'Show FPS', layer: 'always', keys: ['Backquote'] },
  { id: 'forward', label: 'Forward', layer: 'world', keys: ['KeyW', 'ArrowUp'] },
  { id: 'back', label: 'Back', layer: 'world', keys: ['KeyS', 'ArrowDown'] },
  { id: 'left', label: 'Left', layer: 'world', keys: ['KeyA', 'ArrowLeft'] },
  { id: 'right', label: 'Right', layer: 'world', keys: ['KeyD', 'ArrowRight'] },
  { id: 'sprint', label: 'Sprint', layer: 'world', keys: ['Shift'] },
  { id: 'jump', label: 'Jump / climb', layer: 'world', keys: ['Space'] },
  { id: 'crouch', label: 'Crouch (slide when fast)', layer: 'world', keys: ['KeyC'] },
  { id: 'trick', label: 'Flip or roll', layer: 'world', keys: [] },
  { id: 'swing', label: 'Web sling (fun mode, also right mouse)', layer: 'world', keys: ['KeyX'] },
  { id: 'unstuck', label: 'Unstuck', layer: 'world', keys: [] },
  { id: 'bike', label: 'Call bike or vehicle (hold to choose)', layer: 'outdoors', keys: ['KeyB'] },
  { id: 'passenger', label: 'Ride along / switch seat', layer: 'world', keys: ['KeyU'] },
  { id: 'emote', label: 'Emotes (hold for the wheel)', layer: 'foot', keys: ['Ctrl'] },
  { id: 'flashlight', label: 'Flashlight', layer: 'foot', keys: ['KeyR'], shares: ['rod', 'reload'] },
  { id: 'horn', label: 'Horn', layer: 'vehicle', keys: ['KeyR'], shares: ['rod', 'reload'] },
  { id: 'scootKick', label: 'Kick a Lyme scooter (also left mouse)', layer: 'vehicle', keys: [] },
  { id: 'view', label: 'Next view', layer: 'world', keys: ['KeyF'] },
  { id: 'fun', label: 'Fun mode on/off', layer: 'world', keys: ['KeyZ'], shares: ['aim'] },
  { id: 'shoulder', label: 'Swap shoulder', layer: 'world', keys: [] },
  { id: 'dismiss', label: 'Close popups', layer: 'world', keys: ['KeyH'], shares: ['ready'] },
  { id: 'fight', label: 'Join or leave a ball fight', layer: 'world', keys: ['KeyP'] },
  ...[1, 2, 3].map((n) => ({ id: 'weapon' + n, label: 'Choice ' + n, layer: 'world', keys: ['Digit' + n, 'Numpad' + n] })),
  { id: 'book', label: 'Inventory', layer: 'world', keys: ['KeyI'] },
  { id: 'parcels', label: 'Parcels', layer: 'world', keys: ['KeyK'] },
  { id: 'handbook', label: 'Student handbook', layer: 'world', keys: ['KeyJ'] },
  { id: 'plant', label: 'Plant seeds', layer: 'planting', keys: ['KeyV'] },
  { id: 'hold', label: 'Hold last item / put it away', layer: 'world', keys: ['KeyL'], shares: ['lights'] },
  { id: 'lights', label: 'Vehicle or bike lights', layer: 'world', keys: ['KeyL'], shares: ['hold'] },
  { id: 'recall', label: 'Go home (with a residence key; stand still)', layer: 'foot', keys: ['Home', 'Digit0'] },
  { id: 'furnish', label: 'Decorate', layer: 'home', keys: ['KeyB'] },
  { id: 'reload', label: 'Reload', layer: 'gear', keys: ['KeyR'], shares: ['flashlight', 'horn'] },
  { id: 'aim', label: 'Aim', layer: 'gear', keys: ['KeyZ'], shares: ['fun'] },
  { id: 'ready', label: 'Ready up', layer: 'lobby', keys: ['KeyH'], shares: ['dismiss'] },
  { id: 'rod', label: 'Fishing rod (at a fishing spot or in a stopped boat; hold to swap rods)', layer: 'fishing', keys: ['KeyR'], shares: ['flashlight', 'horn'] },
  { id: 'cast', label: 'Cast / reel back (also left mouse)', layer: 'rod', keys: ['KeyV'] },
  { id: 'kick', label: 'Kick or shoot a ball (hold for more, also left mouse)', layer: 'foot', keys: [] },
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ id: 'chip' + n, label: 'Chip ' + n, layer: 'table', keys: ['Digit' + n, 'Numpad' + n] })),
  { id: 'tableGo', label: 'Deal, spin, sit, check, call or bid', layer: 'table', keys: ['Space'] },
  { id: 'tableClear', label: 'Clear bets', layer: 'table', keys: ['KeyC'] },
  { id: 'tableRebet', label: 'Rebet', layer: 'table', keys: ['KeyR'] },
  { id: 'tableHit', label: 'Hit', layer: 'table', keys: ['KeyH'] },
  { id: 'tableStand', label: 'Stand', layer: 'table', keys: ['KeyV'] },
  { id: 'tableDouble', label: 'Double', layer: 'table', keys: ['KeyB'] },
  { id: 'tableSplit', label: 'Split', layer: 'table', keys: ['KeyX'] },
  { id: 'tableFold', label: 'Fold', layer: 'table', keys: ['KeyF'] },
  { id: 'tableRaise', label: 'Bet or raise', layer: 'table', keys: ['KeyG'] },
  { id: 'tableAllIn', label: 'All-in', layer: 'table', keys: ['KeyU'] },
  { id: 'tableLiar', label: 'Call liar', layer: 'table', keys: ['KeyL'] },
  { id: 'studyClock', label: 'Clock', layer: 'study', keys: ['KeyN'] },
  { id: 'decorPlace', label: 'Place or pick up (also left mouse)', layer: 'decor', keys: ['KeyE'] },
  { id: 'decorTurn', label: 'Turn', layer: 'decor', keys: ['KeyR'] },
  { id: 'decorTurnBack', label: 'Turn back', layer: 'decor', keys: ['KeyZ'] },
  { id: 'decorUp', label: 'Nudge away (up on a wall)', layer: 'decor', keys: ['KeyI'] },
  { id: 'decorDown', label: 'Nudge closer (down on a wall)', layer: 'decor', keys: ['KeyK'] },
  { id: 'decorLeft', label: 'Nudge left', layer: 'decor', keys: ['KeyJ'] },
  { id: 'decorRight', label: 'Nudge right', layer: 'decor', keys: ['KeyL'] },
  { id: 'decorSmaller', label: 'Smaller', layer: 'decor', keys: ['Minus'] },
  { id: 'decorBigger', label: 'Bigger', layer: 'decor', keys: ['Equal'] },
  { id: 'decorNext', label: 'Take out the next piece', layer: 'decor', keys: ['KeyF'] },
  { id: 'decorStore', label: 'Pack away', layer: 'decor', keys: ['KeyX'] },
  { id: 'shutter', label: 'Take photo', layer: 'camera', keys: ['Enter'] },
  { id: 'zoomIn', label: 'Zoom in', layer: 'camera', keys: ['Equal', 'NumpadAdd'] },
  { id: 'zoomOut', label: 'Zoom out', layer: 'camera', keys: ['Minus', 'NumpadSubtract'] },
  { id: 'rollLeft', label: 'Roll left', layer: 'camera', keys: ['KeyZ'] },
  { id: 'rollRight', label: 'Roll right', layer: 'camera', keys: ['KeyX'] },
  { id: 'pose', label: 'Next pose', layer: 'camera', keys: ['KeyR'] },
  { id: 'droneHome', label: 'Back to start', layer: 'camera', keys: ['KeyF'] },
  { id: 'portrait', label: 'Portrait framing', layer: 'camera', keys: ['KeyV'] },
  { id: 'photos', label: 'Open Photos', layer: 'camera', keys: ['KeyG'] },
];

// Actions that exist only for a feature that is switched off. They leave the panel and never fire, but
// their saved keys stay in the save so switching the feature back on restores them.
const HIDDEN = new Set(BALLFIGHT_OPEN ? [] : ['fight']);
export const ACTIONS = ALL_ACTIONS.filter((a) => !HIDDEN.has(a.id));

export const FIXED = [
  ['Throw (hold to wind up), fire, cast, hook, kick', 'LMB'],
  ['Swing, aim, web sling (fun mode)', 'RMB'],
  ['Phone settings, cancel', 'Esc'],
];

const BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));
const LAYER = new Map(LAYERS.map((l) => [l.id, l]));
const chain = (layer) => {
  const out = [];
  for (let l = layer; l; l = LAYER.get(l)?.in) out.push(l);
  return out;
};

const SOLO = LAYERS.filter((l) => l.solo);
const liveIn = (flags, id) => {
  const layers = chain(BY_ID.get(id)?.layer);
  return !SOLO.some((d) => flags[d.on] && !layers.includes(d.id) && !d.keeps?.includes(id)) && layers.every((l) => {
    const d = LAYER.get(l);
    return (!d.on || !!flags[d.on]) && (!d.off || !flags[d.off]);
  });
};
const FLAGS = [...new Set(LAYERS.flatMap((l) => [l.on, l.off]).filter(Boolean))];
const CONTEXTS = Array.from({ length: 1 << FLAGS.length }, (_, n) => Object.fromEntries(FLAGS.map((f, i) => [f, !!((n >> i) & 1)])));

/** Whether two actions can be live at once and bound to the same key without a declared share. */
export function clash(a, b) {
  if (!BY_ID.has(a) || !BY_ID.has(b) || a === b || (BY_ID.get(a).shares || []).includes(b)) return false;
  return CONTEXTS.some((flags) => liveIn(flags, a) && liveIn(flags, b));
}

let context = null;
const live = (id) => {
  const flags = context?.();
  return !flags || liveIn(flags, id);
};
const GENERIC = { ShiftLeft: 'Shift', ShiftRight: 'Shift', AltLeft: 'Alt', AltRight: 'Alt', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', MetaLeft: 'Meta', MetaRight: 'Meta', NumpadEnter: 'Enter' };
const SIDED = { Shift: 'ShiftLeft', Alt: 'AltLeft', Ctrl: 'ControlLeft', Meta: 'MetaLeft' };
const NAMES = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', CapsLock: 'Caps', Backspace: 'Bksp', PageUp: 'PgUp', PageDown: 'PgDn' , MouseMiddle: 'Middle click', MouseBack: 'Mouse 4', MouseForward: 'Mouse 5' };

export const norm = (code) => GENERIC[code] || code;

const MOUSE = { 1: 'MouseMiddle', 3: 'MouseBack', 4: 'MouseForward' };
/** The binding code for a mouse button that can be bound (middle, back, forward), or null. */
export const mouseCode = (button) => MOUSE[button] || null;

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
const BASE = Object.fromEntries(ALL_ACTIONS.map((a) => [a.id, a.keys]));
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

/** Actions renamed since a save was written: old id to new id. */
const RENAMED = { sew: 'parcels', abandon: 'leave' };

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
let kept = {};

function load() {
  const map = defaults();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch {}
  if (!saved?.keys || (saved.v !== 1 && saved.v !== VERSION)) return map;
  for (const [from, to] of Object.entries(RENAMED)) {
    for (const o of [saved.keys, saved.base]) {
      if (!o || !(from in o) || to in o) continue;
      o[to] = o[from];
      delete o[from];
    }
  }
  const base = saved.v === 1 ? v1Base(saved) : saved.base || {};
  kept = Object.fromEntries(Object.entries(saved.keys).filter(([id, list]) => HIDDEN.has(id) && Array.isArray(list) && !same(list, base[id])));
  const custom = Object.entries(saved.keys).filter(([id, list]) => map[id] && Array.isArray(list) && !(saved.v === 1 && same(list, base[id]))).map(([id]) => id);
  for (const id of custom) map[id] = slots(saved.keys[id]);
  for (const a of ACTIONS) {
    if (custom.includes(a.id) || same(a.keys, base[a.id])) continue;
    for (const code of a.keys) {
      const owner = custom.find((id) => clash(a.id, id) && map[id].includes(code));
      if (!owner) continue;
      map[a.id] = map[a.id].map((c) => (c === code ? null : c));
      notices.push(short(a.id) + (map[a.id].some(Boolean) ? ' is not on ' : ' is unbound because ') + keyName(code) + (map[a.id].some(Boolean) ? ' because it' : '') + ' is your ' + short(owner) + '; set it in Settings.');
    }
  }
  for (const a of ACTIONS) {
    if (custom.includes(a.id) || !Array.isArray(base[a.id])) continue;
    for (const code of base[a.id].filter((c) => !a.keys.includes(c))) {
      const next = ACTIONS.find((b) => !base[b.id]?.includes(code) && map[b.id].includes(code));
      if (next && map[a.id].some(Boolean)) notices.push(keyName(code) + ' is now ' + short(next.id) + '; ' + short(a.id) + ' is ' + map[a.id].filter(Boolean).map(keyName).join(' or ') + '.');
    }
  }
  save(map);
  return map;
}

function save(keys) {
  const diff = Object.fromEntries(ACTIONS.filter((a) => JSON.stringify(keys[a.id]) !== JSON.stringify(slots(a.keys))).map((a) => [a.id, keys[a.id]]));
  try { localStorage.setItem(STORE, JSON.stringify({ v: VERSION, base: BASE, keys: { ...kept, ...diff } })); } catch {}
}

let map = load();
const listeners = new Set();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const ARROWS = { ArrowUp: 'arrow-up', ArrowDown: 'arrow-down', ArrowLeft: 'arrow-left', ArrowRight: 'arrow-right' };

/** A key's label as HTML for inside a <kbd>: an icon for the arrow keys, escaped text for the rest. */
export const keyHtml = (code) => (ARROWS[code] ? icon(ARROWS[code], 'sm') : esc(keyName(code)));

function changed() {
  save(map);
  refresh();
  for (const fn of listeners) fn();
}

export const bindings = {
  keys: (id) => map[id] || [],
  bound: (id) => (map[id] || []).filter(Boolean),
  is: (e, id) => !!e && (map[id] || []).includes(norm(e.code ?? e)) && (e.type === 'keyup' || live(id)),
  held: (set, id) => live(id) && (map[id] || []).some((c) => c && set.has(c)),
  live,
  /** Sets the context the layers read: a function returning flags such as { table, gear }. */
  context(fn) {
    context = fn;
  },
  code(id) {
    const c = this.bound(id)[0] || BY_ID.get(id)?.keys[0];
    return SIDED[c] || c;
  },
  text(id) {
    return keyName(this.bound(id)[0]) || 'unbound';
  },
  hint(id) {
    const c = this.bound(id)[0];
    return c ? '<kbd data-k="' + esc(this.code(id)) + '">' + keyHtml(c) + '</kbd>' : '<kbd>?</kbd>';
  },
  users(code, id) {
    return ACTIONS.filter((a) => clash(id, a.id) && map[a.id].includes(code)).map((a) => a.id);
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
    kept = {};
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
    const t = keyHtml(bindings.bound(el.dataset.act)[0]) || '?';
    if (el.dataset.h !== t) {
      el.innerHTML = t;
      el.dataset.h = t;
    }
  }
}

/**
 * Lets the bindable mouse buttons (mouseCode) act as keys: a press on one bound to something live becomes a keydown
 * with that code, and its release a keyup, so every key handler serves them; the button's default (middle-click
 * autoscroll) is then cancelled.
 */
export function mouseKeys(target = window) {
  const send = (type, e) => {
    const code = mouseCode(e.button);
    if (!code || !ACTIONS.some((a) => (map[a.id] || []).includes(code) && (type === 'keyup' || live(a.id)))) return;
    e.preventDefault();
    target.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  };
  target.addEventListener('mousedown', (e) => send('keydown', e));
  target.addEventListener('mouseup', (e) => send('keyup', e));
}
