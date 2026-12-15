import { setShortcut, shortcutAttr } from '../kit/shortcut.js';

const RESERVED = [
  'phone', 'map', 'players', 'tips', 'feedback', 'interact', 'north', 'camera', 'voice', 'quickCursor', 'leave', 'hideUi', 'fps',
  'forward', 'back', 'left', 'right', 'sprint', 'jump', 'crouch', 'trick', 'swing', 'unstuck', 'bike', 'passenger', 'emote',
  'flashlight', 'horn', 'view', 'fun', 'shoulder', 'dismiss', 'fight', 'book', 'parcels', 'handbook', 'plant', 'hold', 'lights',
  'recall', 'furnish', 'reload', 'aim', 'ready', 'rod', 'cast', 'kick', 'ping',
];
const CHOICES = ['weapon1', 'weapon2', 'weapon3', 'track'];

export function phoneShortcutReserved(action) {
  return RESERVED.concat(CHOICES.filter((id) => id !== action));
}

export function phoneShortcutAttr(action) {
  return shortcutAttr(action, phoneShortcutReserved(action));
}

export function setPhoneShortcut(button, action) {
  return setShortcut(button, action, phoneShortcutReserved(action));
}
