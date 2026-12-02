import { gameAt } from '../core/gametime.js';
import { now } from '../core/realtime.js';
// The game's decorative clock read on the server's real clock (core/realtime.js), so every client shows the same hour.

/** The game's time now (core/gametime.js): hour, day, season, month. */
export const gameNow = () => gameAt(now());
