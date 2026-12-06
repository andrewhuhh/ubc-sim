// Feature switches. Paintball: free-play paintball mode, its multiplayer combat and knockout news. Off hides the mode and
// the region refuses its events; the club weapons that borrow its gun (the archery bow, the cairn's paint) keep working
// either way, and saves keep any paintball state. Pure, so tools and the Worker can import it.
export const PAINTBALL_OPEN = false;

// Residences (activities/residences/): the lobby noticeboards, mailboxes and unit interiors. Off hides them; the
// economy's acts run either way. `?residences` on localhost shows them while off.
export const RESIDENCES_OPEN = true;

// Posters (server/posters.js, ui/posters/, world/posters.js): player-made posters pinned in the world. Off refuses
// every poster route on the server and hides the editor, placement and the posters themselves.
export const POSTERS_OPEN = true;

// Seasonal ball fight (activities/ballfight/): PvP in the fight zones. Off hides the join prompt and the region
// refuses its events. Replaces paintball's free play.
export const BALLFIGHT_OPEN = false;
