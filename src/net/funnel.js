// The first-day funnel's client (FUNNEL in net/protocol.js, server/funnel.js). Runs only for an account this browser
// made in the last FUNNEL.window: the page that made it and any reload within the window. Each milestone is sent once
// per account (remembered in ubcsim.funnel), as [key, age ms] so the server dates it on its own clock. Nothing runs per
// frame: activities arrive as events (stats, economy actions) and the rest is read on a TICK timer, sent in batches at
// most every SEND ms and when the page is hidden or closed (sendBeacon), with the state the page was in as the quit point.
import { store } from '../core/store.js';
import { onStat } from '../core/stats.js';
import { onEconomy } from './ledger.js';
import { account, call } from './account.js';
import { API, FUNNEL } from './protocol.js';

const TICK = 5000, SEND = 60000, MOVED = 3, PEERS_MS = 5 * 60e3;
const MINUTES = [[5, 'm5'], [15, 'm15'], [30, 'm30']];
const KNOWN = new Set([...FUNNEL.steps.filter((k) => !FUNNEL.server.includes(k)), ...FUNNEL.acts.map((a) => 'act:' + a)]);

/** Activity kinds (FUNNEL.acts) by stat key prefix (core/stats.js); a full key wins over its prefix. */
const STAT_KIND = {
  shop: 'shops', race: 'races', 'race.bet': 'casino', lines: 'races', roulette: 'casino', blackjack: 'casino', holdem: 'casino', dice: 'casino', bigsix: 'casino',
  liars: 'casino', farm: 'farm', home: 'residences', ballfight: 'ballfight', sports: 'sports', bike: 'bike', scooter: 'bike', drive: 'drive', swim: 'swim', bus: 'bus', photo: 'photo',
};
/** Activity kinds by economy action (economy/actions.js); an earn is a club game's payout. */
const ACT_KIND = {
  cast: 'fishing', hook: 'fishing', reelin: 'fishing', land: 'fishing', forage: 'foraging', plant: 'farm', tend: 'farm', harvest: 'farm', order: 'farm',
  buy: 'shops', sell: 'shops', rodbuy: 'shops', bagbuy: 'shops', boxbuy: 'shops', piecesell: 'shops', open: 'boxes', hotpot: 'shops', posterbuy: 'posters', fare: 'bus',
  lease: 'residences', homebuy: 'residences', decorbuy: 'residences', decorbuyplace: 'residences', mktbuy: 'residences', decorplace: 'residences', stockaway: 'residences', stockback: 'residences', carkeys: 'drive', earn: 'clubs',
};
/** Activity kinds by the engaged table's ids in main.js, read each tick. */
const BUSY_KIND = { fishing: 'fishing', club: 'clubs', table: 'clubs', study: 'study', sport: 'sports', fight: 'ballfight', driving: 'drive', indoors: 'indoors' };

export const statKind = (key) => STAT_KIND[key] || STAT_KIND[String(key).split('.')[0]] || null;
export const actKind = (t) => ACT_KIND[t] || null;

let rec = null, live = false, loadedAt = 0, ticker = 0, lastSent = 0, lastQuit = null, sending = false;
const queue = [], early = [], info = {};
let home = null, peerMax = 0, nearSeen = false, infoDirty = false;

const keep = () => store.set('funnel', rec);

/** Queues a milestone the account hasn't reached yet. Before the session is known, it waits in `early`. */
export function mark(key) {
  if (!KNOWN.has(key)) return;
  if (!rec) {
    if (!live && !early.some((e) => e[0] === key)) early.push([key, performance.now()]);
    return;
  }
  if (rec.done.includes(key)) return;
  rec.done.push(key);
  keep();
  queue.push([key, performance.now()]);
}

const markAct = (kind) => kind && mark('act:' + kind);

/** How the player left the onboarding (FUNNEL.paths: 'quick' or 'custom'): a client claim, sent once with the next post. */
export function onboardPath(path) {
  if (info.path || !FUNNEL.paths.includes(path)) return;
  info.path = path;
  infoDirty = true;
}

function body(final) {
  const now = performance.now();
  const b = { s: rec.loads, ms: queue.splice(0, FUNNEL.batch).map(([k, t]) => [k, Math.round(now - t)]) };
  if (infoDirty) {
    b.info = { ...info, peers: peerMax, near: nearSeen };
    infoDirty = false;
  }
  if (final && rec.loads === 1) {
    const q = quitState();
    if (q !== lastQuit) b.quit = [(lastQuit = q), 0];
  }
  return b;
}

async function send() {
  if (!live || sending || (!queue.length && !infoDirty)) return;
  sending = true;
  lastSent = performance.now();
  const b = body(false);
  const r = await call('POST', FUNNEL.path, b).catch(() => null);
  sending = false;
  if (r?.data?.closed) stop();
  else if (!r?.ok) queue.unshift(...b.ms.map(([k, age]) => [k, performance.now() - age]));
}

/** On hide or close: the queue and the quit point, by beacon so it survives the page going away. */
function flushFinal() {
  if (!live || !rec) return;
  keep();
  const b = body(true);
  if (!b.ms.length && !b.quit && !b.info) return;
  const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
  if (!navigator.sendBeacon?.(API + FUNNEL.path, blob)) call('POST', FUNNEL.path, b).catch(() => {});
}

let where = () => 'title', probe = () => null;
const quitState = () => (loadedAt ? where() : 'loader');

function tick() {
  if (!live) return;
  if (Date.now() - rec.t0 > FUNNEL.window) return stop();
  const p = probe();
  const state = where();
  if (p && !document.hidden) {
    if (state.startsWith('onboard')) rec.onboarding = true;
    if (state !== 'title' && !state.startsWith('onboard')) {
      mark('play');
      if (rec.onboarding) mark('onboard');
      if (!home) home = [p.x, p.z];
      else if (Math.hypot(p.x - home[0], p.z - home[1]) > MOVED) mark('move');
      rec.ms += TICK;
      for (const [min, key] of MINUTES) if (rec.ms >= min * 60e3) mark(key);
      if (p.chat) mark('chat');
      for (const id of Object.keys(BUSY_KIND)) if (p.busy?.(id)) markAct(BUSY_KIND[id]);
      if (performance.now() - loadedAt < PEERS_MS) {
        if (p.peers > peerMax) peerMax = p.peers, infoDirty = true;
        if (p.near && !nearSeen) nearSeen = infoDirty = true;
      }
      if (!info.tier && p.tier) {
        info.tier = p.tier;
        infoDirty = true;
      }
    }
  }
  if (queue.length && (performance.now() - lastSent > SEND || queue.some(([k]) => k === 'play' || k === 'loaded'))) send();
  else if (infoDirty && performance.now() - lastSent > SEND) send();
}

function stop() {
  live = false;
  clearInterval(ticker);
  queue.length = 0;
  if (rec) {
    rec.closed = true;
    keep();
  }
}

/**
 * Starts the funnel once the session `connecting` (net/account.js connect()) resolves: for an account this page made,
 * or one this browser made within FUNNEL.window. Otherwise nothing more runs this page.
 */
export function trackFunnel(connecting) {
  live = true;
  const hide = () => flushFinal();
  const onVis = () => document.hidden && hide();
  connecting.then(() => {
    const old = store.get('funnel', null);
    if (account.created && account.id) rec = { id: account.id, t0: Date.now(), loads: 1, ms: 0, done: [] };
    else if (old?.id && old.id === account.id && !old.closed && Date.now() - old.t0 < FUNNEL.window && Array.isArray(old.done)) rec = { ...old, loads: (old.loads | 0) + 1, ms: Number(old.ms) || 0 };
    if (!rec) {
      live = false;
      early.length = 0;
      if (old && old.id !== account.id) store.del('funnel');
      removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', onVis);
      return;
    }
    for (const [k, t] of early.splice(0)) {
      if (rec.done.includes(k)) continue;
      rec.done.push(k);
      queue.push([k, t]);
    }
    keep();
    if (loadedAt && !ticker) ticker = setInterval(tick, TICK);
    onStat((key) => key && markAct(statKind(key)));
    onEconomy((_, a, r) => a && r?.ok !== false && markAct(actKind(a.t)));
  });
  addEventListener('pagehide', hide);
  document.addEventListener('visibilitychange', onVis);
}

/**
 * The loader has unlocked play: marks 'loaded' and starts the TICK timer. where() names the page's state (one of
 * FUNNEL.quits); probe() reads { x, z, chat, peers, near, tier, busy(id) } from the game.
 */
export function funnelLoaded(opts) {
  where = opts.where;
  probe = opts.probe;
  loadedAt = performance.now();
  mark('loaded');
  if (rec && !ticker) ticker = setInterval(tick, TICK);
}
