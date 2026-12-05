import { autoclose, dismissable } from './ui.js';

const SHOW_MS = 90000;

/** Wires the new-version banner (#update); returns show(stale), stale when players here already run the new build. */
export function updateBanner(el, reload) {
  dismissable(el, undefined, false);
  el.querySelector('#update-reload').addEventListener('click', reload);
  return (stale) => {
    el.querySelector('#update-note').hidden = !stale;
    if (!el.hidden) return;
    el.hidden = false;
    autoclose(el, SHOW_MS, () => { el.hidden = true; });
  };
}
