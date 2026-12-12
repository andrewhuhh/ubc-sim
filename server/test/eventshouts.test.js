import { describe, it, expect, vi, afterEach } from 'vitest';
import { eventShouts } from '../../src/activities/events/shouts.js';
import { EVENTS } from '../../src/activities/events/eventdata.js';

const ev = { ...EVENTS[0], state: 'soon' };
const live = { ...ev, state: 'live' };

function player(before = 3601e3) {
  let t = ev.start - before;
  const chat = { notice: vi.fn(), eventCountdown: vi.fn() };
  const notices = { derbyStart: vi.fn() };
  const update = eventShouts(chat, notices, () => t);
  return { chat, notices, at(ms, events = [ev]) {
    t = ev.start - ms;
    update(events, t);
  } };
}

afterEach(() => vi.useRealTimers());

describe('Global event shouts', () => {
  it('announces only at confirmed boundaries and never twice after reconnect', () => {
    const p = player();
    for (const ms of [3600e3, 900e3, 300e3]) {
      p.at(ms + 1);
      p.at(ms);
      p.at(ms - 100);
    }
    p.at(0);
    expect(p.notices.derbyStart).not.toHaveBeenCalled();
    p.at(0, [live]);
    p.at(-500, [live]);
    expect(p.chat.notice.mock.calls).toEqual([' starts in 1 h', ' starts in 15 min', ' starts in 5 min', ' is live'].map((s) => [[ev.name + s], 'system', 'global']));
    expect(p.notices.derbyStart).toHaveBeenCalledTimes(1);
  });

  it('counts down for late arrivals, clears on move and cancellation, and skips missed calls', () => {
    vi.useFakeTimers();
    const p = player(299e3);
    p.at(299e3);
    p.at(60001);
    expect(p.chat.eventCountdown).toHaveBeenLastCalledWith(null);
    p.at(60000);
    expect(p.chat.eventCountdown).toHaveBeenLastCalledWith(ev.name + ' starts in 1 min');
    p.at(1);
    expect(p.chat.eventCountdown).toHaveBeenLastCalledWith(ev.name + ' starts in 1 s');
    p.at(1, [{ ...ev, start: ev.start + 3600e3 }]);
    expect(p.chat.eventCountdown).toHaveBeenLastCalledWith(null);
    p.at(1);
    p.at(0, []);
    expect(vi.getTimerCount()).toBe(0);
    p.at(-12000, [live]);
    expect(p.chat.notice).not.toHaveBeenCalled();
    expect(p.notices.derbyStart).not.toHaveBeenCalled();
    const late = player(17500);
    late.at(17500);
    expect(late.chat.eventCountdown).toHaveBeenLastCalledWith(ev.name + ' starts in 18 s');
  });
});
