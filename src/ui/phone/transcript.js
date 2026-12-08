// The Transcript phone app (activities/transcript/transcriptdata.js, server/transcript.js): year standing, credits
// toward the next year, courses in progress and passed. It opens from a row in My profile (ui/phone/homeplan.js) once the
// server reveals the Transcript (after the first session); the first reveal and each new year post one notice, which
// opens it directly.
import { COURSES, BY_ID, YEARS, GRAD, creditOf, standingLabel } from '../../activities/transcript/transcriptdata.js';
import { fetchTranscript } from '../../net/transcript.js';
import { store } from '../../core/store.js';
import { openNote } from '../notices.js';
import { icon } from '../kit/icons.js';

/** ubcsim.transcript: the standing this device last told the player about, { year, alum }. */
const SEEN = 'transcript';
/** The first refresh comes soon after boot: a return to play is recorded by the region once the game starts. */
const FIRST_MS = 2 * 60e3, REFRESH_MS = 10 * 60e3, OPEN_MS = 30e3, PROGRESS = 6;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

function headHtml(t) {
  const next = YEARS.find((at) => at > t.credits) ?? GRAD, prev = [...YEARS].reverse().find((at) => at <= t.credits) ?? 0;
  const alum = t.alumAt != null, share = alum ? 1 : (t.credits - prev) / Math.max(1, next - prev);
  const goal = alum ? '' : next === GRAD ? 'Graduate at ' + GRAD : standingLabel({ year: YEARS.indexOf(next) + 1 }) + ' at ' + next;
  return '<div class="ts-head"><b class="ts-year">' + icon('graduation-cap') + esc(standingLabel({ year: t.year, alum: t.alumAt })) + '</b>'
    + '<div class="ui-meter"><i style="width: ' + Math.round(share * 100) + '%"></i></div><div class="ts-sub"><span>' + t.credits + ' credits</span><span>' + goal + '</span></div></div>';
}

function rowHtml(c, have) {
  const done = have == null;
  return '<li class="ui-row ts-row"><span><small>' + esc(c.code) + '</small>' + esc(c.name) + (done ? '' : '<small>' + have + ' / ' + c.need + '</small>') + '</span>'
    + (done ? '<b class="ts-done">' + icon('check', 'sm') + creditOf(c) + ' cr</b>' : '<div class="ui-meter ts-meter"><i style="width: ' + Math.round((100 * have) / c.need) + '%"></i></div>') + '</li>';
}

/** The app: { phone, post: (note) => void }. load() fetches now and starts the app's own refresh. */
export function transcriptApp({ phone, post }) {
  let el = null, data = null, at = 0, timer = 0;
  const draw = () => {
    if (!el) return;
    if (!data) {
      el.innerHTML = '<p class="ui-empty">Offline</p>';
      return;
    }
    const open = COURSES.filter((c) => data.have[c.id] > 0).sort((a, b) => data.have[b.id] / b.need - data.have[a.id] / a.need).slice(0, PROGRESS);
    const done = [...data.done].reverse().map(([id]) => BY_ID[id]).filter(Boolean);
    el.innerHTML = '<div class="ts">' + headHtml(data)
      + (open.length ? '<h3 class="ui-h">In progress</h3><ul class="ui-group">' + open.map((c) => rowHtml(c, data.have[c.id])).join('') + '</ul>' : '')
      + (done.length ? '<h3 class="ui-h">Completed</h3><ul class="ui-group">' + done.map((c) => rowHtml(c, null)).join('') + '</ul>' : '') + '</div>';
  };
  const note = (t) => {
    const seen = store.get(SEEN, null), alum = t.alumAt != null;
    if (seen && seen.year >= t.year && (!alum || seen.alum)) return;
    const label = !seen ? 'Transcript · ' + standingLabel({ year: t.year, alum: t.alumAt }) : alum && !seen.alum ? 'You graduated' : "You're in " + standingLabel({ year: t.year });
    store.set(SEEN, { year: t.year, alum });
    post(openNote({ icon: 'graduation-cap', label, open: ['transcript'] }));
  };
  const load = async () => {
    clearTimeout(timer);
    timer = setTimeout(load, at ? REFRESH_MS : FIRST_MS);
    at = Date.now();
    const t = await fetchTranscript();
    if (!t) return;
    data = t;
    phone.showApp('transcript', !!t.revealed);
    if (t.revealed) note(t);
    draw();
  };
  return {
    id: 'transcript', name: 'Transcript', icon: icon('graduation-cap'), hidden: true, load,
    /** The My profile row's line once revealed ("2nd year · 33 credits"), else null. */
    summary: () => (data?.revealed ? standingLabel({ year: data.year, alum: data.alumAt }) + ' · ' + data.credits + ' credits' : null),
    render(root) {
      el = root;
      draw();
    },
    onOpen() {
      draw();
      if (Date.now() - at > OPEN_MS) load();
    },
  };
}
