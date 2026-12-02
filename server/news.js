// Room news the Worker settles (catches, casino wins): it tells the player's Region, which announces it to the
// room only while that account is connected there (Region.news in server/region.js). Clients can't send these.
import { NEWS, cleanRoom, regionName } from '../src/net/protocol.js';
import { BY_ID as FISH } from '../src/activities/fishing/fishloot.js';

/** A landed catch worth announcing (Uncommon and up), or null. */
export const catchNews = (line) => (FISH[line?.id]?.tier >= 1 ? { k: 'fish', id: line.id, shiny: !!line.shiny } : null);

/** A casino result worth announcing (a net win over NEWS.minWin cents at a known game), or null. The casino tables call this with their own settlement. */
export const casinoWin = (game, net) => (NEWS.games[game] && Number.isSafeInteger(net) && net > NEWS.minWin ? { k: 'win', game, c: net } : null);

/** Sends news items for an account to the room's Region. Never throws. */
export async function announce(env, room, accountId, items) {
  const name = cleanRoom(room);
  if (!name || !items.length) return;
  try {
    await env.REGION.get(env.REGION.idFromName(regionName(name))).news(accountId, items);
  } catch (err) {
    console.error('news', err);
  }
}
