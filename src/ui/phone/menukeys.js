import { TOUCH } from '../../core/quality.js';
import { phoneShortcutReserved } from './shortcuts.js';

const spec = (action) => [action, ...phoneShortcutReserved(action)].join(' ');

/**
 * A phone shortcut on a menu button built before the play context is ready (Settings, Controls): no binding is read
 * here, and the phone labels the button through refreshShortcuts once the app is up.
 */
export const menuKeyAttr = (action) => (TOUCH ? '' : ' data-shortcut="' + spec(action) + '" data-phone-key');

export function menuKey(button, action) {
  if (TOUCH || !button) return;
  button.dataset.shortcut = spec(action);
  button.toggleAttribute('data-phone-key', true);
}
