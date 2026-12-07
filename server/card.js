// Profile header extras (player/carddata.js): the bio line, header tint and showcase pick stored on accounts
// (migration 0029). setCard is the only writer of the three; clearBio is the moderation hook for wiping a bio.
import { CARD, TINT, tintOpen, cleanBio, cleanShowcase, showcaseFrom } from '../src/player/carddata.js';
import { hasSlur, hasLink, maskProfanity } from '../src/net/chatfilter.js';
import { nameVerdict } from '../src/net/namefilter.js';
import { course } from '../src/activities/races/racerules.js';
import { HttpError } from './http.js';
import { stored, economyOf } from './save.js';
import { chatEvaded } from './offences.js';
import { offend } from './autoban.js';

const noCard = (e) => /no such column/i.test(String(e?.message || e));

/** The account's economy (closet, backpack), from its save. */
async function economy(env, accountId) {
  const row = await env.DB.prepare('SELECT data FROM saves WHERE account_id = ?').bind(accountId).first();
  return row ? economyOf(stored(row)) : null;
}

/** Race bests and spot records as GET /api/player lists them. */
export async function recordsOf(env, accountId) {
  const [races, fish] = await env.DB.batch([
    env.DB.prepare('SELECT route, version, ms FROM race_records WHERE account_id = ?').bind(accountId),
    env.DB.prepare('SELECT zone, kind, item, kg, shiny FROM fish_records WHERE account_id = ?').bind(accountId),
  ]);
  return {
    races: races.results.filter((r) => course(r.route)?.version === r.version).map((r) => [r.route, r.ms]),
    fish: fish.results.map((r) => [r.zone, r.kind, r.item, r.kg, !!r.shiny]),
  };
}

/**
 * The bio as it may be shown, or throws 400 bad_bio (too long) or bio_blocked: a slur (an offence, like a DM's), a
 * link, or anything the name filter refuses once swear words are masked. Swear words are masked, not refused.
 */
async function vetBio(env, accountId, raw, now) {
  const text = cleanBio(raw);
  if (text === null) throw new HttpError(400, 'bad_bio');
  if (!text) return text;
  if (hasSlur(text)) {
    await (chatEvaded(env, {}, accountId, 'bio', text, now) ?? offend(env, accountId, 'slur', { detail: { where: 'bio' } }, now));
    throw new HttpError(400, 'bio_blocked');
  }
  if (hasLink(text)) throw new HttpError(400, 'bio_blocked');
  const masked = maskProfanity(text);
  if (nameVerdict(masked, { staff: false })) throw new HttpError(400, 'bio_blocked');
  return masked;
}

/**
 * Applies { bio?, tint?, showcase? } from PUT /api/profile. A bio change counts toward CARD.bioEdits per CARD.bioWindow
 * (429 bio_cooldown with retryAt past it; the same bio again is free). A tint must be one of TINTS (400 bad_tint) and
 * open to the closet (403 locked); a showcase pick must be well formed (400 bad_showcase) and held now (403 not_owned).
 * null clears a tint or pick, '' a bio. Everything is checked before anything is written.
 */
export async function setCard(env, accountId, body, now = Date.now()) {
  const sets = [], args = [];
  let econ;
  const held = async () => (econ === undefined ? (econ = await economy(env, accountId)) : econ);
  if ('tint' in body) {
    const t = body.tint === null ? null : TINT[body.tint];
    if (t === undefined) throw new HttpError(400, 'bad_tint');
    if (t && t.theme && !tintOpen(t, (await held())?.closet)) throw new HttpError(403, 'locked');
    sets.push('tint = ?');
    args.push(t ? t.id : null);
  }
  if ('showcase' in body) {
    const sc = cleanShowcase(body.showcase);
    if (sc === undefined) throw new HttpError(400, 'bad_showcase');
    if (sc) {
      const e = sc.k === 'piece' || sc.k === 'catch' || sc.k === 'award' ? await held() : null;
      const have = { ...(sc.k === 'race' || sc.k === 'spot' ? await recordsOf(env, accountId) : {}), closet: e?.closet, items: e?.backpack?.items };
      if (!showcaseFrom(sc, have)) throw new HttpError(403, 'not_owned');
    }
    sets.push('showcase = ?');
    args.push(sc ? JSON.stringify(sc) : null);
  }
  let bio;
  if ('bio' in body) bio = await vetBio(env, accountId, body.bio, now);
  for (let i = 0; i < 3; i++) {
    const s = [...sets], a = [...args];
    let guard = '', gargs = [];
    if (bio !== undefined) {
      const row = await env.DB.prepare('SELECT bio, bio_at, bio_n FROM accounts WHERE id = ?').bind(accountId).first();
      if (!row) throw new HttpError(401, 'no_session');
      if ((row.bio || '') !== bio) {
        const fresh = !row.bio_at || now - row.bio_at >= CARD.bioWindow;
        if (!fresh && row.bio_n >= CARD.bioEdits) throw new HttpError(429, 'bio_cooldown', { retryAt: row.bio_at + CARD.bioWindow });
        s.push('bio = ?', 'bio_at = ?', 'bio_n = ?');
        a.push(bio || null, fresh ? now : row.bio_at, fresh ? 1 : row.bio_n + 1);
        guard = ' AND bio_at IS ? AND bio_n = ?';
        gargs = [row.bio_at, row.bio_n];
      }
    }
    if (!s.length) return;
    const done = await env.DB.prepare('UPDATE accounts SET ' + s.join(', ') + ', updated_at = ? WHERE id = ?' + guard).bind(...a, now, accountId, ...gargs).run();
    if (done.meta.changes) return;
  }
  throw new HttpError(409, 'busy');
}

/** Wipes an account's bio (for moderation, UBCS-266). Leaves the edit count alone. */
export async function clearBio(env, accountId) {
  await env.DB.prepare('UPDATE accounts SET bio = NULL WHERE id = ?').bind(accountId).run();
}

/**
 * What others see: { bio, tint, showcase } with each null when unset, a tint whose theme the closet no longer holds
 * dropped, and the showcase resolved from what the account holds now (records from `records` when the caller has them).
 * Before migration 0029 all three are null.
 */
export async function cardOf(env, accountId, records = null) {
  let row;
  try {
    row = await env.DB.prepare('SELECT bio, tint, showcase FROM accounts WHERE id = ?').bind(accountId).first();
  } catch (e) {
    if (noCard(e)) return { bio: null, tint: null, showcase: null };
    throw e;
  }
  const sc = row?.showcase ? cleanShowcase(JSON.parse(row.showcase)) : null, t = row?.tint ? TINT[row.tint] : null;
  const econ = (sc && (sc.k === 'piece' || sc.k === 'catch' || sc.k === 'award')) || t?.theme ? await economy(env, accountId) : null;
  const recs = sc && (sc.k === 'race' || sc.k === 'spot') ? records || (await recordsOf(env, accountId)) : {};
  return {
    bio: row?.bio || null,
    tint: t && tintOpen(t, econ?.closet) ? t.id : null,
    showcase: sc ? showcaseFrom(sc, { ...recs, closet: econ?.closet, items: econ?.backpack?.items }) : null,
  };
}
