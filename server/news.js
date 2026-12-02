// Room news the server settles: catches (server/econ.js), casino wins (the casino tables), paintball tags
// (server/region.js) and races with two or more racers (server/race.js) all reach the room through one entry point, Region.announce(event), an RPC method
// only Worker code holding the Region's stub can call; no client message reaches it. Events name the player by
// account (or by name), and the Region announces them only while that player is connected there:
// { kind: 'fish', account, id, shiny }, { kind: 'casino', account | name, game: 'Roulette' | 'Dice' | 'Big Six' | 'Blackjack' | 'Poker' | "Liar's dice", net }
// (net cents, over NEWS.minWin) , { kind: 'ko', account | name, whoAccount | who } and { kind: 'race', account | name, route, ms, n }. Frenzy starts ({ kind: 'frenzy', id, start })
// come from the Region's own alarm on the frenzy schedule and go to everyone in the room.
import { NEWS, cleanRoom, regionName } from '../src/net/protocol.js';
import { BY_ID as FISH } from '../src/activities/fishing/fishloot.js';

/** A landed catch worth announcing (Uncommon and up), or null. */
export const catchEvent = (account, line) => (FISH[line?.id]?.tier >= 1 ? { kind: 'fish', account, id: line.id, shiny: !!line.shiny } : null);

/** A casino act's net win worth announcing (over NEWS.minWin cents), or null; t is the econ act ('roulette', 'dice', 'bj', 'poker'). */
export const casinoEvent = (account, t, net) => (NEWS.games[t] && Number.isSafeInteger(net) && net > NEWS.minWin ? { kind: 'casino', account, game: NEWS.games[t], net } : null);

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
