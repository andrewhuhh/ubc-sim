import { store } from '../core/store.js';

// Tips that have shown in play. Kept apart from the seen list (`tips`, which Reset tips clears) so a tip the guidebook
// unlocked stays readable; the seen list still counts, so tips shown before this list existed stay unlocked. Per device.
const KEY = 'tipshown';

export const shownTips = () => ({ ...store.get('tips', {}), ...store.get(KEY, {}) });

export function markShown(id) {
  const shown = store.get(KEY, {});
  if (shown[id]) return;
  shown[id] = 1;
  store.set(KEY, shown);
}

/** Whether a guidebook topic can be read: `lock` is absent, true (unlocked by the tip of the same id) or the tip ids that unlock it. */
export const unlocked = (id, lock, shown = shownTips()) => !lock || (lock === true ? [id] : lock).some((k) => shown[k]);
