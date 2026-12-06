// Web-sling distance for the profile's Stats: player/traverse.js adds the metres the player travels while slinging,
// and net/social.js sends what has built up over the Presence socket every SLING.every (protocol.js).
let pending = 0;

/** Adds metres slung this frame. */
export const addSling = (m) => {
  if (m > 0 && Number.isFinite(m)) pending += m;
};

/** Takes the whole metres built up since the last take; the fraction stays for the next. */
export const takeSling = () => {
  const m = Math.floor(pending);
  pending -= m;
  return m;
};
