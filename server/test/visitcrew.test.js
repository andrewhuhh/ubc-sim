import { describe, it, expect } from 'vitest';
import { VisitCrew } from '../../src/activities/residences/visitcrew.js';

const friend = (code) => code === 'PAL';

describe('VisitCrew', () => {
  it('lists the members of the region\'s roster who are in the party\'s room, marking friends', async () => {
    let answer = { ok: true, members: [['PAL', 'Pal', 1], ['NEW', 'New', 1], ['GONE', 'Gone', 0], 'junk', [7, 'Bad', 1]] };
    const crew = new VisitCrew({ read: async () => answer });
    expect(crew.list(friend)).toEqual([]);
    await crew.refresh();
    expect(crew.list(friend)).toEqual([{ code: 'PAL', name: 'Pal', friend: true }, { code: 'NEW', name: 'New', friend: false }]);
    expect(crew.list(friend, (c) => c === 'NEW').map((m) => m.code)).toEqual(['PAL']);
    answer = { ok: true, members: [] };
    await crew.refresh();
    expect(crew.list(friend)).toEqual([]);
  });

  it('keeps the last roster through a rate refusal and empties it on any other failure', async () => {
    let answer = { ok: true, members: [['NEW', 'New', 1]] };
    const crew = new VisitCrew({ read: async () => { if (answer instanceof Error) throw answer; return answer; } });
    await crew.refresh();
    answer = { ok: false, err: 'rate' };
    await crew.refresh();
    expect(crew.list(friend).map((m) => m.code)).toEqual(['NEW']);
    answer = new Error('down');
    await crew.refresh();
    expect(crew.list(friend)).toEqual([]);
  });
});
