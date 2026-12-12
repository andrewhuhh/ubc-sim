import { shoutTimes } from './eventdata.js';
import { formatDuration, now } from '../../core/realtime.js';

const GRACE = 10e3;

export function eventShouts(chat, notices, time = now) {
  const joined = time(), sent = new Set();
  let timer;

  function tick(ev) {
    clearTimeout(timer);
    const left = ev && Math.min(60e3, ev.start - time());
    if (!(left > 0)) return chat.eventCountdown(null);
    chat.eventCountdown(ev.name + ' starts in ' + formatDuration(left, Math.ceil));
    timer = setTimeout(() => tick(ev), (left % 1000 || 1000) + 1);
  }

  return (events, confirmed) => {
    const current = time();
    let next;
    for (const ev of events) {
      if (ev.state === 'soon' && ev.start - confirmed <= 60e3 && ev.start > current && (!next || ev.start < next.start)) next = ev;
      const at = ev.state === 'live' ? ev.start : shoutTimes(ev.start).find((t) => confirmed >= t && confirmed < t + GRACE);
      if (at == null || ev.state === 'over') continue;
      const lead = ev.start - at, key = `${ev.id}:${ev.start}:${at}`;
      if (at < joined || current - at >= GRACE || sent.has(key)) continue;
      sent.add(key);
      const text = ev.name + (lead ? ' starts in ' + formatDuration(lead) : ' is live');
      chat.notice([text], 'system', 'global');
      if (!lead && ev.kind === 'derby') notices.derbyStart(text);
    }
    tick(next);
  };
}
