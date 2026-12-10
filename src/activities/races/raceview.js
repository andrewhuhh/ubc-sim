// What the race HUD (ui/racehud.js) shows for a club meet or a parkour line (meets.js, lines.js): the lobby card, the
// in-race counter (the next checkpoint with its distance, the two after it and the latest splits) and the result card.
import { bindings as K } from '../../core/bindings.js';
import { clock, lapClock } from '../../core/realtime.js';

const ORD = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const UP = 6, AHEAD = 2, SPLITS = 2;

/** The lobby card for route; `need` replaces the ready hint while the player isn't in what the course races in. */
export function lobbyCard(route, racing, need) {
  const lob = racing.lobby, ready = racing.ready;
  if (lob.wait) return { name: route.name, lobby: 'busy', rows: [{ text: 'Connecting', cls: 'note' }] };
  if (lob.busy) return { name: route.name, lobby: 'busy', rows: [{ text: 'Race on · ' + lob.busy + ' out', cls: 'note' }, { text: 'Next lobby after', cls: 'note' }] };
  return {
    name: route.name, lobby: ready ? 'ready' : 'wait', time: clock(lob.ends - racing.now()),
    rows: lob.members.map((m) => ({ text: m.name, value: m.ready ? 'Ready' : null, cls: (m.ready ? 'ready' : '') + (m.me ? ' me' : '') })),
    foot: '<span>' + (need || K.hint('ready') + (ready ? ' Not ready' : ' Ready')) + '</span>',
  };
}

/** The counter during a race: `stage` (a lap or pass) over the next checkpoint, the ones after it and the latest splits. */
export function runView(route, run, P, racing, stage) {
  const { seq, per } = route.plan, rows = [];
  if (stage) rows.push({ text: stage, cls: 'stage' });
  if (run.phase === 'count') rows.push({ text: 'Get ready', value: String(Math.max(1, Math.ceil((run.at - racing.now()) / 1000))), cls: 'next' });
  else if (run.phase === 'wait') rows.push({ text: 'Finished', cls: 'next' }, { text: 'Waiting for the others' });
  else {
    const name = (i) => (i === seq.length - 1 ? 'Finish' : 'Checkpoint ' + ((i % per) + 1) + '/' + per);
    const g = seq[run.k], dy = g.y != null ? Math.round(g.y - P.y) : 0;
    rows.push({ text: name(run.k), value: Math.round(Math.hypot(g.x - P.x, g.z - P.z)) + ' m' + (Math.abs(dy) > UP ? ' · ' + Math.abs(dy) + (dy > 0 ? ' up' : ' down') : ''), cls: 'next' });
    for (let i = run.k + 1; i < Math.min(seq.length, run.k + 1 + AHEAD); i++) rows.push({ text: i === seq.length - 1 ? 'Finish' : String((i % per) + 1), value: '+' + Math.round(Math.hypot(seq[i].x - seq[i - 1].x, seq[i].z - seq[i - 1].z)) + ' m' });
    for (let j = run.splits.length - 1; j >= Math.max(0, run.splits.length - SPLITS); j--) rows.push({ text: String((j % per) + 1), value: lapClock(run.splits[j]), cls: 'split' });
  }
  if (run.net && run.phase !== 'count') {
    const f = racing.field();
    if (f.n > 1) rows.push({ text: f.done + ' of ' + f.n + ' in', cls: 'split' });
  }
  return { name: route.name, time: lapClock(run.time), rows, to: run.phase === 'go' ? seq[run.k] || null : null };
}

/**
 * What the screen calls out on crossing a gate, `k` being the gate now next (run.k after the pass): the finish, a new
 * lap or pass (`big`), else the checkpoint just crossed.
 */
export function milestone(route, k) {
  const { seq, per } = route.plan, n = seq.length / per, i = k / per;
  if (k >= seq.length) return { text: 'Finish', big: true };
  if (k % per) return { text: 'Checkpoint ' + (k % per) + '/' + per, big: false };
  if (route.def?.passes) return { text: i === n - 1 ? 'Final pass' : 'Pass ' + (i + 1) + '/' + n, big: true };
  return { text: i === n - 1 ? 'Final lap' : 'Lap ' + (i + 1) + '/' + n, big: true };
}

/** The result card: the time, the standings, the course's board (`word` names it) and the best. */
export function resultCard(res, best, word) {
  const rows = res.standings.length > 1 ? res.standings.map((r, i) => ({ text: (r.ms != null ? i + 1 : '–') + '  ' + r.name, value: r.ms != null ? lapClock(r.ms) : 'DNF', cls: 'place' + (r.me ? ' me' : '') })) : [];
  const b = res.board;
  if (b?.top?.length) rows.push(...b.top.slice(0, 3).map(([name, ms, me], i) => ({ text: i + 1 + '  ' + name, value: lapClock(ms), cls: 'place board' + (me ? ' me' : '') })));
  let foot = '';
  if (b?.mine) foot = word + ' · ' + ORD(b.mine.place) + ' · best ' + lapClock(b.mine.ms);
  else if (res.record) foot = res.prev != null ? 'New best · was ' + lapClock(res.prev) : 'First finish';
  else if (best != null) foot = 'Best ' + lapClock(best);
  return { name: res.route.name, time: res.time != null ? lapClock(res.time) : 'DNF', rows, foot: foot && '<span>' + foot + '</span>' };
}
