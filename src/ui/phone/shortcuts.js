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
  const attrs = shortcutAttr(action, phoneShortcutReserved(action));
  return attrs && attrs + ' data-phone-key';
}

export function setPhoneShortcut(button, action) {
  setShortcut(button, action, phoneShortcutReserved(action));
  button.toggleAttribute('data-phone-key', button.hasAttribute('data-shortcut'));
}
