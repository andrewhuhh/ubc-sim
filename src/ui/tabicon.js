// The browser tab's icon once the player is in play. The page's own icons (index.html: the UBC / SIM lettering) show on
// landing and through the loader and are all a crawler sees; play() swaps the tab to the avatar head, and waiting()
// shows the head with a gold dot when a social notice (ui/notices.js: a message, a wave, a friend request, a party or room
// invite, a call) lands while the tab is in the background, until the tab is shown again. Both are static PNGs from tools/bake-site.mjs, fetched after Play; nothing here runs per frame.
const PLAY = '/icons/tab-play.png', WAITING = '/icons/tab-waiting.png';
let playing = false, dot = false;

function show(href) {
  for (const link of document.querySelectorAll('link[rel="icon"]')) Object.assign(link, { href, type: 'image/png', sizes: '64x64' });
}

export const tabIcon = {
  play() {
    if (playing) return;
    playing = true;
    show(PLAY);
    new Image().src = WAITING;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || !dot) return;
      dot = false;
      show(PLAY);
    });
  },
  waiting() {
    if (!playing || dot || !document.hidden) return;
    dot = true;
    show(WAITING);
  },
};
