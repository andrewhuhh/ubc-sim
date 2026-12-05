// Feature switches. Paintball (free-play marker mode, its multiplayer combat and knockout news) is off for a
// rework; the club weapons that borrow its gun (the archery bow, the cairn's paint) keep working. Saves keep any paintball
// state, so turning it back on restores it. Pure, so tools and the Worker can import it.
export const PAINTBALL_OPEN = false;

// Residences (activities/residences/): the lobby noticeboards, mailboxes and unit interiors. Off hides them; the
// economy's acts run either way. `?residences` on localhost shows them while off.
export const RESIDENCES_OPEN = true;
