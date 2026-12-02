// Room news the server settles: catches (server/econ.js), casino wins and losses (the casino tables and coin flip duels),
// paintball tags (server/region.js) and races with two or more racers (server/race.js) all reach the room through one entry
// point, Region.announce(event), an RPC method only Worker code holding the Region's stub can call; no client message
// reaches it. Events name the player by account (or by name), and the Region announces them only while that player is
// connected there: { kind: 'fish', account, id, shiny, amb }, { kind: 'casino', account | name, game (a name in NEWS.games), net }
// (net cents, over NEWS.minWin), { kind: 'loss', account | name, game, net } (net cents, below -NEWS.minLoss),
// { kind: 'ko', account | name, whoAccount | who } and { kind: 'race', account | name, route, ms, n }. Frenzy starts ({ kind: 'frenzy', id, start })
// come from the Region's own alarm on the frenzy schedule and go to everyone in the room.
import { NEWS, cleanRoom, regionName } from '../src/net/protocol.js';
import { BY_ID as FISH } from '../src/activities/fishing/fishloot.js';

/** A landed catch worth announcing (Uncommon and up), or null; `amb` marks a Legendary that ambushed the player's catch. */
export const catchEvent = (account, line) => (FISH[line?.id]?.tier >= 1 ? { kind: 'fish', account, id: line.id, shiny: !!line.shiny, ...(line.amb ? { amb: 1 } : {}) } : null);

/** A casino act's net win worth announcing (over NEWS.minWin cents), or null; t is the econ act ('roulette', 'dice', 'bj', 'poker'). */
export const casinoEvent = (account, t, net) => (NEWS.games[t] && Number.isSafeInteger(net) && net > NEWS.minWin ? { kind: 'casino', account, game: NEWS.games[t], net } : null);

/** Where the room's Region last placed an account's player (Region.where), or null. Never throws. */
export async function whereIs(env, room, account) {
  const name = cleanRoom(room);
  if (!name) return null;
  try {
    return await env.REGION.get(env.REGION.idFromName(regionName(name))).where(account);
  } catch (err) {
    console.error('where', err);
    return null;
  }
}

/**
 * The room news for one player's net result (cents) on one casino round or hand of game (a name in NEWS.games): a win over
 * NEWS.minWin or a loss of more than NEWS.minLoss, else null. Every table calls it once per player per round, never per bet.
 */
export const roundEvent = (account, game, net) => {
  if (!Object.values(NEWS.games).includes(game) || !Number.isSafeInteger(net)) return null;
  if (net > NEWS.minWin) return { kind: 'casino', account, game, net };
  return net < -NEWS.minLoss ? { kind: 'loss', account, game, net } : null;
};

/** Sends events to the room's Region (Region.announce). Never throws. */
export async function announce(env, room, events) {
  const name = cleanRoom(room);
  if (!name || !events.length) return;
  try {
    const stub = env.REGION.get(env.REGION.idFromName(regionName(name)));
    for (const e of events) await stub.announce(e);
  } catch (err) {
    console.error('news', err);
  }
}
