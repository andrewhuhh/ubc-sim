// The Progress app keeps the original transcript route and opens from My profile after the first return to play.
import { COURSES, BY_ID, LEVEL_XP, milestoneXP } from '../../activities/transcript/transcriptdata.js';
import { fetchTranscript } from '../../net/transcript.js';
import { store } from '../../core/store.js';
import { account } from '../../net/account.js';
import { openNote } from '../notices.js';
import { icon } from '../kit/icons.js';

/**
 * ubcsim.transcript: { id, level, by: { [account id]: level } }, the level last shown to each account on this browser
 * (id and level: the latest, as older clients read it). Levels never fall, so a legacy { level } above the account's
 * level was another account's and a legacy { year, alum } is old; both become a silent baseline. Any other legacy
 * { level } is claimed by the first account that loads it.
 */
const SEEN = 'transcript';
/** The first refresh comes soon after boot: a return to play is recorded by the region once the game starts. */
const FIRST_MS = 2 * 60e3, REFRESH_MS = 10 * 60e3, PROGRESS = 6;

/** Records level as shown to account id, keeping every account's last shown level on this browser. */
function mark(id, level) {
  const rec = store.get(SEEN, null), by = { ...rec?.by };
  by[id] = Math.max(by[id] ?? level, level);
  store.set(SEEN, { id, level: by[id], by });
}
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

/**
 * The app: { phone, hud: (note, shown) => void, loaded?: (progress) => void }, where hud shows a level note on the game's
 * HUD once it is free and calls shown(note as shown) once the player had it (ui/notices.js Notices.hud), and loaded hears
 * each progress answer (the weekly check-in re-asks once the shown level is 1). load() fetches now and starts the app's own refresh.
 */
export function transcriptApp({ phone, hud, loaded }) {
  let el = null, data = null, request = 0, timer = 0, pending = null;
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
    const id = account.id, rec = store.get(SEEN, null);
    if (id == null) return;
    const silent = rec?.year != null || (rec?.id == null && rec?.level > t.level);
    const seen = silent ? t.level : rec?.by?.[id] ?? (rec?.id == null ? rec?.level : null);
    if (seen != null && (silent || rec?.id == null)) mark(id, seen);
    if (seen >= t.level || pending?.level >= t.level) return;
    const label = (seen == null ? 'Progress · ' : '') + 'Level ' + t.level;
    if (pending) return Object.assign(pending, { level: t.level, label });
    pending = openNote({ icon: 'sparkles', label, open: ['transcript'], level: t.level });
    hud(pending, (n) => {
      mark(id, n.level);
      if (pending?.level <= n.level) pending = null;
    });
  };
  const load = async () => {
    clearTimeout(timer);
    timer = setTimeout(load, request ? REFRESH_MS : FIRST_MS);
    const seq = ++request;
    const t = await fetchTranscript();
    if (seq !== request || !Number.isSafeInteger(t?.xp) || !Number.isSafeInteger(t.level)) return;
    data = t;
    loaded?.(t);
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
