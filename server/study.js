import { STUDY } from '../src/net/protocol.js';
import { activityAward } from './xp.js';
import { bagCap } from '../src/economy/prices.js';
import { rewardBoxes } from '../src/activities/study/studydata.js';
import { HttpError, json, readJson } from './http.js';
import { requireSession } from './session.js';
import { bump } from './stats.js';
import { stored, economyOf, putEconomy, writeSave } from './save.js';

const TRIES = 4;
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' });
/** The Vancouver date of a time, as YYYY-MM-DD: the daily reward cap resets with it. */
export const studyDay = (t) => dayFmt.format(new Date(t));

const rowOf = (env, id) => env.DB.prepare('SELECT * FROM study WHERE account_id = ?').bind(id).first();
const endOf = (row) => row.started_at + row.dur;
const left = (row, now) => Math.max(0, STUDY.cap - (row?.day === studyDay(now) ? row.rewards : 0));
const lapsed = (row, now) => !!row.missed || Math.min(now, endOf(row)) - row.beat_at > STUDY.gap;
const view = (row, now) => ({ now, left: left(row, now), session: row?.active ? { start: row.started_at, end: endOf(row), missed: lapsed(row, now) } : null });

/** Puts unopened boxes in the backpack in one write, as boxbuy does. Returns the items, or null when they don't all fit. */
async function giveBoxes(env, accountId, ids, now, start) {
  for (let i = 0; i < TRIES; i++) {
    const row = await env.DB.prepare('SELECT version, data FROM saves WHERE account_id = ?').bind(accountId).first();
    const data = row ? stored(row) : { v: 2, sections: {} };
    const s = economyOf(data), bag = s.backpack;
    if (bag.items.length + ids.length > bagCap(bag)) return null;
    const items = ids.map((id, i) => ({ k: 'box', id, u: bag.next + i, at: now }));
    bag.items.push(...items);
    bag.next += items.length;
    putEconomy(data, s);
    if (await writeSave(env, accountId, row?.version ?? 0, data, now, [activityAward(env, accountId, 'study', [String(start)], now)])) return items;
  }
  throw new HttpError(409, 'busy');
}

/** GET /api/study: the running session, if any, and the rewards left today. */
export async function getStudy(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  return json(view(await rowOf(env, accountId), now));
}

/**
 * POST /api/study { action, mins }. start: begins a session of STUDY.mins minutes on the server's clock (one per account;
 * an earlier one that has run out is replaced). beat: the heartbeat the client sends every STUDY.beat ms; a gap over
 * STUDY.gap before the end forfeits the reward but the session runs on. finish: at or after the end, closes the session
 * and, unless it was forfeited or the day's STUDY.cap rewarded sessions are used, grants the boxes for its length (studydata.js)
 * into the backpack, all or none. stop: before the end, closes the session with no reward. Answers with the view, plus
 * { reward, why } on finish.
 */
export async function postStudy(request, env, now = Date.now()) {
  const { accountId } = await requireSession(env, request);
  const body = await readJson(request);
  const row = await rowOf(env, accountId);
  const live = row?.active ? row : null;
  switch (body?.action) {
    case 'start': {
      if (!STUDY.mins.includes(body.mins)) throw new HttpError(400, 'bad_length');
      if (live && now < endOf(live)) throw new HttpError(409, 'active', view(live, now));
      const res = await env.DB.prepare(
        'INSERT INTO study (account_id, started_at, dur, beat_at) VALUES (?1, ?2, ?3, ?2) ON CONFLICT (account_id) DO UPDATE SET started_at = ?2, dur = ?3, beat_at = ?2, missed = 0, active = 1 WHERE active = 0 OR started_at + dur <= ?2',
      ).bind(accountId, now, body.mins * 60000).run();
      if (!res.meta.changes) throw new HttpError(409, 'active');
      return json(view(await rowOf(env, accountId), now));
    }
    case 'beat': {
      if (!live) throw new HttpError(409, 'none');
      await env.DB.prepare('UPDATE study SET missed = CASE WHEN MIN(?1, started_at + dur) - beat_at > ?2 THEN 1 ELSE missed END, beat_at = MAX(beat_at, MIN(?1, started_at + dur)) WHERE account_id = ?3 AND active = 1')
        .bind(now, STUDY.gap, accountId).run();
      return json(view(await rowOf(env, accountId), now));
    }
    case 'finish': {
      if (!live) throw new HttpError(409, 'none');
      if (now < endOf(live)) throw new HttpError(409, 'too_early', view(live, now));
      const today = studyDay(now), had = live.day === today ? live.rewards : 0;
      const why = lapsed(live, now) ? 'missed' : had >= STUDY.cap ? 'cap' : null;
      const res = await env.DB.prepare('UPDATE study SET active = 0, missed = ?, day = ?, rewards = ? WHERE account_id = ? AND active = 1 AND started_at = ?')
        .bind(lapsed(live, now) ? 1 : 0, why ? live.day : today, why ? live.rewards : had + 1, accountId, live.started_at).run();
      if (!res.meta.changes) throw new HttpError(409, 'none');
      let reward = null, full = false;
      if (!why) {
        const boxes = rewardBoxes(live.dur / 60000, () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
        const items = await giveBoxes(env, accountId, boxes, now, live.started_at);
        if (items) {
          reward = { boxes, items };
          await bump(env, accountId, { study: 1, 'study:min': Math.round(live.dur / 60000) });
        } else {
          full = true;
          await env.DB.prepare('UPDATE study SET rewards = rewards - 1 WHERE account_id = ? AND day = ?').bind(accountId, today).run();
        }
      }
      return json({ ...view(await rowOf(env, accountId), now), reward, why: why ?? (full ? 'full' : null) });
    }
    case 'stop': {
      if (!live) throw new HttpError(409, 'none');
      if (now >= endOf(live)) throw new HttpError(409, 'ended', view(live, now));
      await env.DB.prepare('UPDATE study SET active = 0, missed = 1 WHERE account_id = ? AND active = 1 AND started_at = ?').bind(accountId, live.started_at).run();
      return json(view(await rowOf(env, accountId), now));
    }
  }
  throw new HttpError(400, 'bad_action');
}
