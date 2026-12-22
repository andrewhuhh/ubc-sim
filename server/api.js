import { PROTOCOL, FIT_KEYS, cleanLook } from '../src/net/protocol.js';
import { PIECE } from '../src/player/cosmeticdata.js';
import { fitKey } from '../src/economy/closet.js';
import { HttpError, json, readJson, randomToken } from './http.js';
import { findSession, requireSession, issueSession, createGuest, loadAccount, logout, ipHash, ipBan, banInfo, staffCodes, deviceIds, deviceBan, deviceCookie, requestAsn, ipBlockable, emailOnDevice } from './session.js';
import { setName } from './names.js';
import { identity } from './identity.js';
import { setCard, cardOf } from './card.js';
import { saveVersion, getSave, putSave, closetFit, getWorth } from './save.js';
import { requestLink, consumeLink } from './magic.js';
import { realtime, ice, presenceSocket, casinoSocket, raceSocket } from './rt.js';
import { visit } from './visit.js';
import { getFriends, getPlayer, postFriends, getMessages, postMessage, readMessages, postReport } from './social.js';
import { econ } from './econ.js';
import { getEvents, getBoard, adminEvents, adminSchedule, markVisit } from './events.js';
import { getTransfers, postTransfers } from './etransfer.js';
import { getMarket, postMarket } from './market.js';
import { adminReverse, adminTrades, marketNotes } from './marketreverse.js';
import { adminPrints, adminPrintsAct, reportPrint } from './printqueue.js';
import { getStudy, postStudy } from './study.js';
import { getCheckin, postCheckin } from './checkin.js';
import { raceBoard } from './raceboard.js';
import { fishRecords } from './fishboard.js';
import { listPosters, placePoster, adminList, posterRoute } from './posters.js';
import { listPrints, addPrint, dropPrint } from './prints.js';
import { postPerf, adminPerf } from './perf.js';
import { postBoot, adminBoot } from './boot.js';
import { adminFishStats } from './fishstats.js';
import { postPlay, adminPlay } from './play.js';
import { postRtc, adminRtc } from './rtcstats.js';
import { adminBans, adminBan, adminKick, adminPlayers, adminReports } from './bans.js';
import { adminAutoban, adminAutobanAct } from './autoban.js';
import { isVpn } from './vpn.js';
import { adminOffences } from './offences.js';
import { myPhotos, submitPhoto, withdrawPhoto, adminPhotos, adminPhotoImage, adminPhotosAct, photoRoute } from './newsphotos.js';
import { postFeedback, adminFeedback, adminMarkMany, feedbackRoute, claimFixed } from './feedback.js';
import { adminQueue, adminQueueAct, adminAudit, adminRole, adminFind, adminLocate, adminContributor, staffRoles, contributorCodes } from './staff.js';
import { arrivalOf, recordVisit, postFunnel, postWho, adminFunnel, isBot, osOf } from './funnel.js';
import { postInvite, getInvite, invitedBy } from './invite.js';
import { adminDigest } from './digest.js';
import { getNewsletter, getLive, newsletterMe, adminNewsletter, adminPublish } from './tops.js';
import { adminChat } from './chatlog.js';
import { forcedSky, adminSky, adminSkyPost } from './sky.js';
import { getProgress, getTranscript } from './transcript.js';
import { getCourier, postCourier } from './courier.js';
import { getQuests, postQuests } from './quests.js';

const REFUSALS = { ms: 2000 };
let refusedAt = 0;

/**
 * POST /api/session: signs the browser in, creating a guest account on the first visit, and rotates the cookie. A banned
 * account, or a new guest from the IP hash of a recent ban (server/bans.js), gets 403 banned with { ban }. A ban
 * issued without an IP hash (the account's sessions had none) takes this request's. The body may carry the page's
 * arrival (net/arrival.js), which a new account keeps (server/funnel.js); every call marks the account's day as seen.
 * The answer carries `sky`, the forced rare sky events (server/sky.js), which the client lays over the schedule, and
 * `contributors`, the friend codes with the Contributor badge (beside `staff` and `roles`, which it never changes).
 * A browser without a session that had an email's account (its X-Session: known header, or an email's account among its
 * device's sessions) gets 409 session_lost and no guest, until it asks for one with X-Session: fresh.
 * A request without the X-UBCSim-Protocol header every game client sends (net/account.js) gets no new guest: 400
 * no_protocol and one { t: 'session', ev: 'refuse', why: 'no_protocol' } log line at most every REFUSALS.ms per isolate.
 * An existing session signs in without it.
 */
async function session(request, env) {
  let s = await findSession(env, request);
  const hash = await ipHash(env, request), asn = requestAsn(request), devices = deviceIds(request);
  if (s?.ban) {
    await env.DB.prepare('UPDATE bans SET ip_hash = coalesce(ip_hash, ?), device = coalesce(device, ?) WHERE id = ?').bind(ipBlockable(asn) ? hash : null, devices[0] || null, s.banId).run();
    throw new HttpError(403, 'banned', { ban: s.ban });
  }
  let accountId = s?.accountId;
  let acct = accountId ? await loadAccount(env, accountId) : null;
  if (!acct) s = accountId = null;
  const onDevice = acct?.role === 'admin' ? null : await deviceBan(env, devices);
  if (onDevice) throw new HttpError(403, 'banned', { ban: banInfo(onDevice) });
  const created = !accountId, device = devices[0] || randomToken(), wants = request.headers.get('X-Session');
  if (created && wants !== 'fresh' && (wants === 'known' || await emailOnDevice(env, devices))) throw new HttpError(409, 'session_lost');
  if (created) {
    if (!request.headers.get('X-UBCSim-Protocol')) {
      const now = Date.now();
      if (now - refusedAt >= REFUSALS.ms) console.log(JSON.stringify({ t: 'session', ev: 'refuse', why: 'no_protocol' })), refusedAt = now;
      throw new HttpError(400, 'no_protocol');
    }
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const banned = ipBlockable(asn) ? await ipBan(env, hash) : null;
    if (banned) throw new HttpError(403, 'banned', { ban: banInfo(banned) });
    if (env.GUEST_LIMIT && !(await env.GUEST_LIMIT.limit({ key: ip })).success) throw new HttpError(429, 'rate_limited');
    accountId = await createGuest(env);
    acct = await loadAccount(env, accountId);
  }
  const vpn = isVpn(request);
  const cookie = await issueSession(env, accountId, s?.hash ?? null, Date.now(), hash, { device, asn, vpn, current: !!s && !s.replaced });
  const arrival = await arrivalOf(request);
  const inviter = created && arrival.inv ? await invitedBy(env, accountId, arrival.inv) : null;
  const visit = Promise.all([recordVisit(env, { accountId, created, arrival, inviter, devices, device, bot: isBot(request), http: request.cf?.httpProtocol, os: osOf(request.headers.get('User-Agent')) }), markVisit(env, accountId)]);
  if (env.defer) env.defer(visit);
  else await visit;
  const body = { account: await loadAccount(env, accountId, vpn), save: { version: await saveVersion(env, accountId) }, created, staff: await staffCodes(env), roles: await staffRoles(env), contributors: await contributorCodes(env), device, sky: await forcedSky(env) };
  const res = json(body, created ? 201 : 200, { 'Set-Cookie': cookie });
  res.headers.append('Set-Cookie', deviceCookie(device));
  return res;
}

/** Fit keys an older client doesn't know: kept from the saved look when it writes one. */
const OLD_FIT_UNKNOWN = ['wrist', 'hands'];

/**
 * PUT /api/profile: { name?, look?, bio?, tint?, showcase?, dry?, draft? }. A name goes through setName (filter and cooldown,
 * server/names.js) before the look is touched; { name, dry: true } only checks it and answers { name }; { name, draft: true }
 * (the onboarding's pick before the player starts) saves it as a draft name and answers { account }. The look's fit
 * keeps only pieces the closet holds, with the closet's wear and seed, and nothing in conflict (economy/closet.js
 * fitFromCloset). A client from before the watch and gloves had their own keys (no fitKeys, or fewer than FIT_KEYS) never
 * sends them, so the saved ones are kept rather than taken off. bio, tint and showcase go through setCard
 * (server/card.js), and the answer then carries the profile's { card } as others see it.
 */
async function profile(request, env) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const card = 'bio' in body || 'tint' in body || 'showcase' in body;
  if (!('name' in body) && !('look' in body) && !card) throw new HttpError(400, 'nothing_to_update');
  if (body.dry === true) return json({ name: await setName(env, accountId, body.name, false) });
  if ('name' in body) await setName(env, accountId, body.name, body.draft === true ? 'draft' : true);
  if (card) await setCard(env, accountId, body);
  const sets = [], args = [];
  if ('look' in body) {
    const look = cleanLook(body.look);
    if (!look) throw new HttpError(400, 'bad_look');
    if (look.fit && !(Number(body.fitKeys) >= FIT_KEYS.length)) {
      const was = JSON.parse((await env.DB.prepare('SELECT look FROM accounts WHERE id = ?').bind(accountId).first('look')) || 'null')?.fit;
      const has = new Set(Object.values(look.fit).map((e) => fitKey(PIECE[e[0]])));
      for (const k of OLD_FIT_UNKNOWN) if (was?.[k] && !has.has(k)) look.fit[k] = was[k];
    }
    if (look.fit) {
      look.fit = await closetFit(env, accountId, look.fit);
      if (!Object.keys(look.fit).length) delete look.fit;
    }
    sets.push('look = ?');
    args.push(JSON.stringify(look));
  }
  if (sets.length) await env.DB.prepare('UPDATE accounts SET ' + sets.join(', ') + ', updated_at = ? WHERE id = ?').bind(...args, Date.now(), accountId).run();
  return json({ account: await loadAccount(env, accountId), ...(card ? { card: await cardOf(env, accountId) } : {}) });
}

export const ROUTES = {
  'GET /api/health': () => json({ ok: true, protocol: PROTOCOL }),
  'POST /api/session': session,
  'PUT /api/profile': profile,
  'POST /api/auth/email': requestLink,
  'POST /api/auth/consume': consumeLink,
  'POST /api/auth/logout': logout,
  'GET /api/save': async (request, env) => getSave(env, (await requireSession(env, request)).accountId),
  'PUT /api/save': async (request, env) => putSave(env, (await requireSession(env, request)).accountId, request),
  'POST /api/econ': econ,
  'GET /api/worth': async (request, env) => getWorth(env, (await requireSession(env, request)).accountId),
  'GET /api/study': getStudy,
  'POST /api/study': postStudy,
  'GET /api/checkin': getCheckin,
  'POST /api/checkin': postCheckin,
  'GET /api/rt': realtime,
  'GET /api/rt/ice': ice,
  'POST /api/invite': postInvite,
  'GET /api/invite': getInvite,
  'POST /api/visit/invite': visit('invite'),
  'POST /api/visit/ask': visit('ask'),
  'POST /api/visit/go': visit('go'),
  'POST /api/visit/remove': visit('remove'),
  'POST /api/visit/party': visit('party'),
  'GET /api/presence': presenceSocket,
  'GET /api/casino': casinoSocket,
  'GET /api/race': raceSocket,
  'GET /api/race/board': raceBoard,
  'GET /api/fish/records': fishRecords,
  'GET /api/events': getEvents,
  'GET /api/events/board': getBoard,
  'GET /api/admin/events': adminEvents,
  'POST /api/admin/events': adminSchedule,
  'GET /api/admin/sky': adminSky,
  'POST /api/admin/sky': adminSkyPost,
  'GET /api/friends': getFriends,
  'GET /api/player': getPlayer,
  'GET /api/identity': identity,
  'PUT /api/identity': identity,
  'POST /api/friends': postFriends,
  'GET /api/messages': getMessages,
  'POST /api/messages': postMessage,
  'POST /api/messages/read': readMessages,
  'POST /api/report': postReport,
  'GET /api/transfers': getTransfers,
  'POST /api/transfers': postTransfers,
  'GET /api/market': getMarket,
  'POST /api/market': postMarket,
  'POST /api/market/report': reportPrint,
  'GET /api/market/notes': marketNotes,
  'GET /api/admin/market/trades': adminTrades,
  'POST /api/admin/market/reverse': adminReverse,
  'GET /api/admin/market/prints': adminPrints,
  'POST /api/admin/market/prints': adminPrintsAct,
  'GET /api/posters': listPosters,
  'POST /api/posters': placePoster,
  'GET /api/admin/posters': adminList,
  'GET /api/home/prints': listPrints,
  'POST /api/home/prints': addPrint,
  'POST /api/home/prints/drop': dropPrint,
  'POST /api/perf': postPerf,
  'GET /api/admin/perf': adminPerf,
  'POST /api/play': postPlay,
  'GET /api/admin/play': adminPlay,
  'POST /api/boot': postBoot,
  'GET /api/admin/boot': adminBoot,
  'GET /api/admin/fishstats': adminFishStats,
  'POST /api/rtc': postRtc,
  'GET /api/admin/rtc': adminRtc,
  'GET /api/admin/bans': adminBans,
  'POST /api/admin/bans': adminBan,
  'GET /api/admin/players': adminPlayers,
  'GET /api/admin/reports': adminReports,
  'GET /api/admin/autoban': adminAutoban,
  'POST /api/admin/autoban': adminAutobanAct,
  'GET /api/admin/offences': adminOffences,
  'GET /api/admin/chat': adminChat,
  'GET /api/admin/queue': adminQueue,
  'POST /api/admin/queue': adminQueueAct,
  'GET /api/admin/audit': adminAudit,
  'POST /api/admin/role': adminRole,
  'POST /api/admin/contributor': adminContributor,
  'POST /api/admin/kick': adminKick,
  'GET /api/admin/find': adminFind,
  'POST /api/admin/locate': adminLocate,
  'POST /api/feedback': postFeedback,
  'GET /api/admin/feedback': adminFeedback,
  'POST /api/admin/feedback': adminMarkMany,
  'POST /api/feedback/fixed': claimFixed,
  'POST /api/funnel': postFunnel,
  'GET /api/admin/funnel': adminFunnel,
  'POST /api/funnel/who': postWho,
  'GET /api/admin/digest': adminDigest,
  'GET /api/newsletter': getNewsletter,
  'GET /api/transcript': getTranscript,
  'GET /api/progress': getProgress,
  'GET /api/courier': getCourier,
  'POST /api/courier': postCourier,
  'GET /api/quests': getQuests,
  'POST /api/quests': postQuests,
  'GET /api/newsletter/live': getLive,
  'GET /api/newsletter/me': newsletterMe,
  'POST /api/newsletter/me': newsletterMe,
  'GET /api/admin/newsletter': adminNewsletter,
  'POST /api/admin/newsletter': adminPublish,
  'GET /api/photos/mine': myPhotos,
  'POST /api/photos': submitPhoto,
  'POST /api/photos/withdraw': withdrawPhoto,
  'GET /api/admin/photos': adminPhotos,
  'GET /api/admin/photos/image': adminPhotoImage,
  'POST /api/admin/photos': adminPhotosAct,
};

/**
 * Runs the route for a request. With the Worker's ctx, routes see an env whose defer(promise) hands work that must not
 * hold up the answer (Discord alerts, server/alerts.js) to ctx.waitUntil.
 */
export async function handleApi(request, env, ctx) {
  if (ctx?.waitUntil) env = Object.create(env, { defer: { value: (p) => ctx.waitUntil(p) } });
  const { pathname } = new URL(request.url);
  const path = pathname.replace(/\/+$/, '');
  const route = ROUTES[request.method + ' ' + path] || posterRoute(request.method, path) || feedbackRoute(request.method, path) || photoRoute(request.method, path);
  try {
    if (!route) throw new HttpError(404, 'not_found');
    const sent = request.headers.get('X-UBCSim-Protocol');
    if (sent && Number(sent) !== PROTOCOL) throw new HttpError(426, 'protocol_mismatch');
    return await route(request, env);
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
    console.error('api', request.method, pathname, err);
    return json({ error: 'unavailable' }, 503);
  }
}
