// The one identity question (FUNNEL.who, server/funnel.js postWho): once a new player has played ASK_MS over their
// first SESSIONS sessions, a phone notification asks whether they are a UBC student, alum, incoming or just visiting,
// answered in one tap or skipped (ui/notices.js whoNote). Only for an account this browser made; asked at most once a
// page and never again after any answer. A page within GAP_MS of the last play continues the same session. Play time
// is counted on a TICK timer while ctx.playing(), and the note waits until ctx.free() has held for CALM_MS; nothing
// runs per frame, and nothing at all once it is answered or the second session is over.
import { store } from '../../core/store.js';
import { account, call } from '../../net/account.js';
import { FUNNEL } from '../../net/protocol.js';

const TICK = 5000, SAVE_MS = 30000, ASK_MS = 15 * 60e3, CALM_MS = 10000, GAP_MS = 30 * 60e3, SESSIONS = 2;

/**
 * Starts once the session `connecting` (net/account.js connect()) resolves. ctx: { playing(), free(), send(keys, answer) },
 * where send posts the question with FUNNEL.who's keys and answer(key) is called with the pick.
 */
export function whoAsk(connecting, ctx) {
  connecting.then(() => {
    let rec = store.get('whoask', null);
    if (!account.id) return;
    if (rec?.id === account.id && rec.done) return rec.sent ? undefined : post(rec);
    if (account.created || !rec?.id) rec = { id: account.id, n: 0, ms: 0, at: 0, fresh: account.created };
    if (rec.id !== account.id || !rec.fresh) return;
    if (Date.now() - rec.at > GAP_MS) rec.n++;
    store.set('whoask', rec);
    if (rec.n > SESSIONS) return;
    let calm = 0, saved = 0, timer = 0;
    const save = () => { saved = 0; store.set('whoask', rec); };
    const answer = (who) => {
      rec.done = who;
      save();
      post(rec);
    };
    timer = setInterval(() => {
      if (!ctx.playing() || document.hidden) return (calm = 0);
      rec.ms += TICK;
      rec.at = Date.now();
      if ((saved += TICK) >= SAVE_MS) save();
      calm = ctx.free() ? calm + TICK : 0;
      if (rec.ms < ASK_MS || calm < CALM_MS) return;
      clearInterval(timer);
      save();
      ctx.send(FUNNEL.who, answer);
    }, TICK);
    addEventListener('pagehide', () => !rec.done && save());
  });
}

/** Sends the kept answer; it stays unsent (and is sent on a later page) only while the server can't be reached. */
function post(rec) {
  call('POST', FUNNEL.whoPath, { who: rec.done }).then((r) => {
    if (r.status >= 500) return;
    rec.sent = true;
    store.set('whoask', rec);
  }, () => {});
}
