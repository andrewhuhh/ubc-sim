// Guards for Ctrl as a game key (crouch, slide, drone down). Ctrl+W, Ctrl+T and Ctrl+N belong to the browser and
// can't be cancelled from a page, so while the player is in the world a leave-site prompt stands between a crouched
// W and a closed tab, and in fullscreen Keyboard Lock (Chromium) hands those combos to the game. Other Ctrl combos
// are cancelled in the world, except the browser's reload and developer-tools shortcuts outside fullscreen.

let leaving = false;
const LOCKED = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => 'Key' + c).concat([...'0123456789'].map((d) => 'Digit' + d), ['Tab', 'Space']);
const typing = (e) => !!e.target?.closest?.('input, textarea, select, [contenteditable="true"]');
const browser = (e) => e.code === 'KeyR' || e.code === 'F5' || (e.shiftKey && ['KeyI', 'KeyJ', 'KeyC'].includes(e.code));

/** Lets the next navigation through without the leave-site prompt: a reload for an update, a trip to another district. */
export function allowLeave() {
  leaving = true;
}

export function guardKeys({ canvas, inWorld }) {
  addEventListener('beforeunload', (e) => {
    if (leaving || !inWorld()) return;
    e.preventDefault();
    e.returnValue = '';
  });
  document.addEventListener('fullscreenchange', () => {
    const kb = navigator.keyboard;
    if (!kb?.lock) return;
    if (document.fullscreenElement) kb.lock(LOCKED).catch(() => {});
    else kb.unlock();
  });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.metaKey && !e.altKey && inWorld() && !typing(e) && (document.fullscreenElement || !browser(e))) e.preventDefault();
  });
  canvas.addEventListener('contextmenu', (e) => {
    if (e.ctrlKey) e.preventDefault();
  });
}
