// Room news the server settles: catches (server/econ.js), casino wins and losses (the casino tables and coin flip duels),
// and races with two or more racers (server/race.js) all reach the room through one entry
// point, Region.announce(event), an RPC method only Worker code holding the Region's stub can call; no client message
// reaches it. Events name the player by account (or by name), and the Region announces them only while that player is
// connected there: { kind: 'fish', account, id, shiny, kg, amb }, { kind: 'casino', account | name, game (a name in NEWS.games), net }
// (net cents, over NEWS.minWin), { kind: 'loss', account | name, game, net } (net cents, below -NEWS.minLoss),
// { kind: 'race', account | name, route, ms, n }, { kind: 'derby', account, id, kg } (a derby lead taken, server/derby.js) and
// { kind: 'forage', account, id, kg } (a mushroom picked, server/econ.js). Frenzy starts ({ kind: 'frenzy', id, start })
// come from the Region's own alarm on the frenzy schedule and go to everyone in the room, and so do Fabled telegraphs
// ({ kind: 'fabled', account, id, zone, st }: 'on' when one takes a player's Legendary, 'won' or 'lost' when that fight ends).
// The newsletter (server/tops.js) adds two: { kind: 'issue', n, tally? } when an issue or the midweek tally publishes,
// sent to every room with a player in it (broadcast), and { kind: 'record', account, rec, v, id? } when an all-time
// record changes hands (rec 'rich', v cents) or a bigger fish lands (rec 'fish', v kg, id the fish).
import { NEWS, cleanRoom, regionName } from '../src/net/protocol.js';
import { presence } from './social.js';
import { BY_ID as FISH, namedLoss } from '../src/activities/fishing/fishloot.js';
import { BY_ID as FUNGI, RARITY } from '../src/activities/foraging/fungiloot.js';

/** A landed catch worth announcing (NEWS.fishTier, Epic, to Legendary, or a shiny at any tier; a Fabled has its own telegraph), or null; `amb` marks a Legendary that ambushed the player's catch. */
export const shouted = (f, shiny) => !!f && (f.tier >= NEWS.fishTier || (!!shiny && !!f.shiny));
export const catchEvent = (account, line) => (shouted(FISH[line?.id], line?.shiny) && FISH[line.id].tier < 5 ? { kind: 'fish', account, id: line.id, shiny: !!line.shiny, ...(line.kg > 0 ? { kg: Math.round(line.kg * 100) / 100 } : {}), ...(line.amb ? { amb: 1 } : {}) } : null);

/** A picked mushroom worth announcing (Rare and up on the fish scale, fungiloot.js RARITY: tier 2, and tier 3's discovery), or null. */
export const forageEvent = (account, id, kg) => (RARITY[FUNGI[id]?.tier] >= NEWS.forageTier ? { kind: 'forage', account, id, ...(kg > 0 ? { kg: Math.round(kg * 1000) / 1000 } : {}) } : null);

/**
 * The Fabled telegraph for one econ act (economy/actions.js apply), or null. `before` is the meter's line before the act
 * and `r` its result: 'on' when a landing put a Fabled on the line, 'won' when the hooked Fabled was landed, and
 * 'lost' when an act ended it any other way (lost, snapped, too fast, or a new cast over it). A 'lost' is `anon` (the
 * Region leaves the creature unnamed) unless it is in the fishbook `book` or breached (a lost landing's `seen`).
 */
export const fabledEvent = (account, a, before, r, book) => {
  if (r?.ok && FISH[r.ambush?.id]?.tier === 5) return { kind: 'fabled', account, id: r.ambush.id, zone: r.ambush.zone, st: 'on' };
  if (FISH[before?.id]?.tier !== 5 || !before.hk || !(a.t === 'land' || ((a.t === 'cast' || a.t === 'reelin') && r?.ok))) return null;
  const st = a.t === 'land' && r?.ok && r.line ? 'won' : 'lost';
  return { kind: 'fabled', account, id: before.id, zone: before.zone, st, ...(st === 'lost' && !namedLoss(book, before.id, a.t === 'land' && a.seen === 1) ? { anon: 1 } : {}) };
};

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

/** A broken all-time record for room news (server/tops.js): rec 'rich' (v cents) or 'fish' (v kg, id the fish). */
export const recordEvent = (account, rec, v, id) => ({ kind: 'record', account, rec, v, ...(rec === 'fish' && id ? { id } : {}) });

/** Rooms that always get a broadcast, whether or not Presence lists a player in them. */
const BASE = ['world'];

/** Sends one event to every shared room a player is in now (Presence), plus the base rooms; residence rooms are skipped. Never throws. */
export async function broadcast(env, e) {
  const seen = await presence(env).where('').catch(() => null);
  const rooms = new Set([...BASE, ...(seen?.rooms || [])].filter((r) => cleanRoom(r) && !r.startsWith('realm:')));
  await Promise.all([...rooms].map((room) => announce(env, room, [e])));
}
