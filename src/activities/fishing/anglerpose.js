// The angler's body (player/avatar.js `angler`): what your own line asks of it, and what a peer's 'fishrod' message
// lets their avatar show. Pure: no scene, no timing of its own beyond the peer cast and reel-in it plays back.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * A peer's cast and reel-in, played from changes in their message: the line appearing is a cast (`wind` s wound up,
 * then `fling` s thrown), the line moving is winding for `wind` s, the line gone is a reel-in for `reel` s. `ease` is
 * how fast their rod's tilt follows, per second.
 */
export const PEER = { cast: { wind: 0.28, fling: 0.32 }, winding: 0.45, reel: 0.9, ease: 9 };

/** Your own rod as an angler pose, from the Fishing state (`f`), its rod roll and whether the reel is held. */
export function selfAngler(f, out, { fp, roll, held }) {
  const s = f.state, m = s === 'reel' ? f.mg : null;
  out.on = !!f.equipped && !f.stowed;
  out.fp = !!fp;
  out.tilt = f.tilt;
  out.roll = roll;
  out.wind = s === 'charge' ? 1 : 0;
  out.fling = s === 'flight' ? 1 : 0;
  out.crank = f.winding || s === 'retrieve' || (m && held) ? 1 : 0;
  out.strain = m ? clamp(m.tension, 0, 1) : s === 'snag' ? 0.6 : s === 'ambush' ? 0.9 : s === 'bite' ? 0.15 : 0;
  out.side = m?.fab ? clamp(m.pull, -1, 1) : s === 'snag' ? clamp(f.snagged?.dir || 0, -1, 1) * 0.5 : 0;
  return out;
}

/**
 * Notes what a peer's new 'fishrod' message changed before it is kept: `e` their entry, `b` the new line end or null,
 * `fb` the new Fabled fight (rising tension is them holding the reel), `fresh` their first message (no cast to play).
 */
export function peerLine(e, b, fb, fresh) {
  const was = e.b;
  e.tenUp = !!fb && fb.tension >= (e.fb?.tension ?? 1);
  if (fresh) return;
  if (!was && b) e.castT = 0;
  else if (was && !b && e.castT == null) e.reelT = 0;
  else if (was && b && was.distanceToSquared(b) > 0.0025) e.windT = 0;
}

/** A peer's rod as an angler pose from their entry's message state; `tilt` and `roll` are where the rod sits now. */
export function peerAngler(e, dt, time, out, { show, tilt, roll }) {
  if (e.castT != null && (e.castT += dt) > PEER.cast.wind + PEER.cast.fling) e.castT = null;
  if (e.reelT != null && (e.reelT += dt) > PEER.reel) e.reelT = null;
  if (e.windT != null && (e.windT += dt) > PEER.winding) e.windT = null;
  const fb = e.fb, fight = e.fight, c = e.castT, winding = c != null && c < PEER.cast.wind;
  const want = winding ? -0.45 : c != null ? 1.5 : e.reelT != null ? 0.8 : tilt;
  e.tilt = e.tilt == null ? want : e.tilt + (want - e.tilt) * (1 - Math.exp(-PEER.ease * (c != null ? 2 : 1) * dt));
  out.on = show;
  out.fp = false;
  out.tilt = e.tilt;
  out.roll = roll;
  out.wind = winding ? 1 : 0;
  out.fling = c != null && !winding ? 1 : 0;
  out.crank = e.reelT != null || e.windT != null || (fb ? e.tenUp : fight !== null && Math.sin(time * 0.9 + (e.seed ?? 0)) > -0.3) ? 1 : 0;
  out.strain = fb ? fb.tension : fight !== null ? fight * (0.8 + 0.2 * Math.sin(time * 1.7 + (e.seed ?? 0))) : e.snag ? 0.6 : e.bite ? 0.15 : 0;
  out.side = fb ? fb.pull : 0;
  return out;
}
