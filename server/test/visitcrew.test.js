import { describe, it, expect } from 'vitest';
import { VisitCrew, CREW } from '../../src/activities/residences/visitcrew.js';
import { PARTY, unitRoom } from '../../src/net/protocol.js';

/** A stand-in for net/party.js and the relay: set() changes the roster the way a region state or a dropped socket does. */
function rig(read) {
  const fns = [], net = { room: 'world', status: 'online' };
  const party = { id: null, members: [], me: 'ME', listen: (t, fn) => fns.push(fn) };
  let t = 1000;
  const crew = new VisitCrew({ party, net, now: () => t, read });
  const set = (id, members = []) => { party.id = id; party.members = members; for (const fn of fns) fn(); };
  return { net, party, crew, set, tick: (ms) => { t += ms; } };
}
const roster = [{ code: 'ME', name: 'Me', on: true }, { code: 'PAL', name: 'Pal', on: true }, { code: 'NEW', name: 'New', on: true }, { code: 'OFF', name: 'Off', on: false }];
const friend = (code) => code === 'PAL';

describe('VisitCrew', () => {
  it('offers the party you left: friends any time, the rest only inside PARTY.grace less the margin', () => {
    const { net, crew, set, tick } = rig();
    set('p1', roster);
    expect(crew.list(friend)).toEqual([]);
    net.status = 'connecting';
    set(null);
    net.room = unitRoom('me');
    net.status = 'online';
    set(null);
    expect(crew.list(friend).map((m) => [m.code, m.friend, m.left])).toEqual([['PAL', true, 0], ['NEW', false, PARTY.grace - CREW.margin]]);
    expect(crew.list(friend, (c) => c === 'NEW').map((m) => m.code)).toEqual(['PAL']);
    tick(PARTY.grace - CREW.margin - 1);
    expect(crew.list(friend).find((m) => m.code === 'NEW').left).toBe(1);
    tick(1);
    expect(crew.list(friend).map((m) => m.code)).toEqual(['PAL']);
  });

  it('forgets the party on a leave or kick in its own room, and starts over on coming back to it', () => {
    const { net, crew, set } = rig();
    set('p1', roster);
    set(null);
    net.status = 'connecting';
    set(null);
    net.room = unitRoom('me');
    expect(crew.list(friend)).toEqual([]);
    net.room = 'world';
    net.status = 'online';
    set('p1', roster);
    net.status = 'off';
    set(null);
    expect(crew.left).toBe(1000);
    net.status = 'online';
    net.room = unitRoom('me');
    set('p2', [{ code: 'ME', name: 'Me', on: true }, { code: 'G', name: 'Guest', on: true }]);
    expect(crew.list(() => false).map((m) => m.code)).toEqual(['PAL', 'NEW']);
  });

  it('lists the live roster where the region reads it, keeps it through a rate refusal and falls back to the snapshot otherwise', async () => {
    let answer = { ok: true, members: [['PAL', 'Pal', 1], ['NEW', 'New', 1], ['GONE', 'Gone', 0]] };
    const { net, crew, set, tick } = rig(async () => answer);
    set('p1', roster);
    net.status = 'connecting';
    set(null);
    net.room = unitRoom('me');
    await crew.refresh();
    tick(PARTY.grace * 3);
    expect(crew.list(friend).map((m) => [m.code, m.friend, m.left])).toEqual([['PAL', true, 0], ['NEW', false, 0]]);
    answer = { ok: false, err: 'rate' };
    await crew.refresh();
    expect(crew.list(friend).map((m) => m.code)).toEqual(['PAL', 'NEW']);
    answer = { ok: false, err: 'net' };
    await crew.refresh();
    expect(crew.list(friend).map((m) => m.code)).toEqual(['PAL']);
  });
});
