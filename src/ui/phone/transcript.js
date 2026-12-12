// The Progress app keeps the original transcript route and opens from My profile after the first return to play.
import { COURSES, BY_ID, LEVEL_XP, milestoneXP } from '../../activities/transcript/transcriptdata.js';
import { fetchTranscript } from '../../net/transcript.js';
import { store } from '../../core/store.js';
import { openNote } from '../notices.js';
import { icon } from '../kit/icons.js';

/** ubcsim.transcript: { level }; a legacy { year, alum } becomes a silent baseline. */
const SEEN = 'transcript';
/** The first refresh comes soon after boot: a return to play is recorded by the region once the game starts. */
const FIRST_MS = 2 * 60e3, REFRESH_MS = 10 * 60e3, PROGRESS = 6;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

export function progressMeter(t) {
  const within = t.xp % LEVEL_XP;
  return '<span class="ts-head"><span class="ts-sub"><b class="ts-level">Level ' + t.level + '</b><span>' + t.xp + ' XP total</span></span>'
    + '<span class="ui-meter"><i style="width: ' + (within * 100 / LEVEL_XP) + '%"></i></span><small class="ts-sub">' + within + ' / ' + LEVEL_XP + ' XP to Level ' + (t.level + 1) + '</small></span>';
}

function rowHtml(c, have) {
  const done = have == null;
  return '<li class="ui-row ts-row"><span>' + esc(c.name) + (done ? '' : '<small>' + have + ' / ' + c.need + '</small>') + '</span>'
    + (done ? '<b class="ts-done">' + icon('check', 'sm') + milestoneXP(c) + ' XP</b>' : '<div class="ui-meter ts-meter"><i style="width: ' + Math.round((100 * have) / c.need) + '%"></i></div>') + '</li>';
}

/** The app: { phone, post: (note) => void }. load() fetches now and starts the app's own refresh. */
export function transcriptApp({ phone, post }) {
  let el = null, data = null, request = 0, timer = 0;
  const draw = () => {
    if (!el) return;
    if (!data) {
      el.innerHTML = '<p class="ui-empty">Offline</p>';
      return;
    }
    const open = COURSES.filter((c) => data.have[c.id] > 0).sort((a, b) => !!b.quest - !!a.quest || data.have[b.id] / b.need - data.have[a.id] / a.need).slice(0, PROGRESS);
    const done = [...data.done].reverse().map(([id]) => BY_ID[id]).filter(Boolean);
    el.innerHTML = '<div class="ts">' + progressMeter(data)
      + (open.length ? '<h3 class="ui-h">In progress</h3><ul class="ui-group">' + open.map((c) => rowHtml(c, data.have[c.id])).join('') + '</ul>' : '')
      + (done.length ? '<h3 class="ui-h">Completed</h3><ul class="ui-group">' + done.map((c) => rowHtml(c, null)).join('') + '</ul>' : '') + '</div>';
  };
  const note = (t) => {
    const seen = store.get(SEEN, null);
    if (seen?.level >= t.level) return;
    store.set(SEEN, { level: t.level });
    if (seen?.year != null) return;
    post(openNote({ icon: 'sparkles', label: (seen ? '' : 'Progress · ') + 'Level ' + t.level, open: ['transcript'] }));
  };
  const load = async () => {
    clearTimeout(timer);
    timer = setTimeout(load, request ? REFRESH_MS : FIRST_MS);
    const seq = ++request;
    const t = await fetchTranscript();
    if (seq !== request || !Number.isSafeInteger(t?.xp) || !Number.isSafeInteger(t.level)) return;
    data = t;
    phone.showApp('transcript', !!t.revealed);
    if (t.revealed) note(t);
    draw();
  };
  return {
    id: 'transcript', name: 'Progress', icon: icon('sparkles'), hidden: true, load,
    summary: () => (data?.revealed ? { level: data.level, xp: data.xp } : null),
    render(root) {
      el = root;
      draw();
    },
    onOpen() {
      draw();
      return load();
    },
  };
}
