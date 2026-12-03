import { afterEach, describe, expect, it, vi } from 'vitest';
import { raceSocket } from '../../src/net/race.js';
import { Racing } from '../../src/activities/trials/racing.js';

vi.mock('../../src/net/account.js', () => ({ account: { online: true } }));
vi.mock('../../src/core/realtime.js', () => ({ serverClock: { now: () => Date.now(), sample: vi.fn() } }));

class Socket {
  static all = [];
  constructor(url) { this.url = url; this.readyState = 1; this.sent = []; Socket.all.push(this); }
  send(data) { this.sent.push(JSON.parse(data)); }
  close() { this.readyState = 3; this.onclose?.(); }
  receive(message) { this.onmessage?.({ data: JSON.stringify(message) }); }
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); Socket.all = []; });

function setup() {
  vi.useFakeTimers();
  vi.stubGlobal('WebSocket', Socket);
  vi.stubGlobal('location', { protocol: 'https:', host: 'ubcsim.test' });
}

describe('race client session handoff', () => {
  it('transfers transparently and ignores the closed queue socket without dropping the session', () => {
    setup();
    const seen = [], socket = raceSocket('world', 'mall', 'runner', (m) => seen.push(m));
    const queue = Socket.all[0];
    queue.receive(['hi', Date.now(), {}, 'id']);
    queue.receive(['session', 'session-id']);
    const session = Socket.all[1];
    expect(session.url).toContain('session=session-id');
    expect(seen.some(([kind]) => kind === 'down')).toBe(false);
    session.receive(['hi', Date.now(), {}, 'id']);
    socket.send(['ready', true]);
    expect(session.sent.at(-1)).toEqual(['ready', true]);
    session.close();
    session.onerror?.();
    expect(seen.filter(([kind]) => kind === 'down')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('bounds a failed handoff and lets an intentional leave cancel all timers', () => {
    setup();
    const seen = [], socket = raceSocket('world', 'mall', '', (m) => seen.push(m));
    Socket.all[0].receive(['hi', Date.now(), {}, 'id']);
    Socket.all[0].receive(['session', 'session-id']);
    vi.advanceTimersByTime(10001);
    expect(seen.at(-1)).toEqual(['down']);
    socket.close();
    expect(vi.getTimerCount()).toBe(0);
    const intentional = raceSocket('world', 'mall', '', (m) => seen.push(m));
    intentional.close();
    expect(seen.filter(([kind]) => kind === 'down')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('streams actual mode/mount/camera and exposes persistent boards through Racing', async () => {
    setup();
    const board = { route: 'mall', version: '1-course', entries: [{ name: 'Runner', ms: 12000, at: 1, me: true }] };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(board)));
    const onGo = vi.fn(), onBoard = vi.fn(), onFinish = vi.fn(), onResults = vi.fn(), onDrop = vi.fn();
    const racing = new Racing({ onGo, onBoard, onFinish, onResults, onDrop });
    const route = { id: 'mall' };
    racing.join(route);
    Socket.all[0].receive(['hi', Date.now(), {}, 'me']);
    Socket.all[0].receive(['lobby', { ends: Date.now() + 90000, members: [['me', 'Runner', false, '']] }]);
    expect(racing.toggleReady()).toBe(true);
    expect(Socket.all[0].sent.at(-1)).toEqual(['ready', true]);
    Socket.all[0].receive(['session', 'session-id']);
    const session = Socket.all[1];
    session.receive(['hi', Date.now(), {}, 'me']);
    session.receive(['go', { at: Date.now() + 3000, racers: [['me', 'Runner', '']] }]);
    expect(onGo).toHaveBeenCalledWith(route, expect.any(Number), 1);
    racing.sentAt = -Infinity;
    racing.update({ pos: { x: 1, y: 2, z: 3 }, heading: 0 }, { mode: 'normal', mount: 'foot', firstPerson: true });
    expect(session.sent.at(-1)).toEqual(['p', 1, 2, 3, 0, expect.any(Number), 'normal', 'foot', true]);
    expect(await racing.leaderboard(route)).toEqual(board);
    expect(onBoard).toHaveBeenCalledWith(board);
    expect(racing.boards.get('mall')).toEqual(board);
    session.receive(['f', 'me', 1, 12000]);
    session.receive(['res', [['Runner', 12000, '', 'me']]]);
    expect(onFinish).toHaveBeenCalledWith(12000, 1);
    expect(onResults).toHaveBeenCalledWith(route, [{ name: 'Runner', ms: 12000, me: true }]);
    expect(onDrop).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
