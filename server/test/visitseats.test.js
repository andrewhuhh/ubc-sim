import { describe, it, expect } from 'vitest';
import { seatTaken, TAKEN } from '../../src/activities/residences/seatheld.js';

const sitting = (x, z, mode = 'sit') => ({ code: 'OWNER', state: { mode, x, z } });

describe('seatTaken', () => {
  it('reads a seat as taken while another player sits on its spot', () => {
    expect(seatTaken('chair:2', 4, 5, [])).toBe(false);
    expect(seatTaken('chair:2', 4, 5, [sitting(4.1, 5)])).toBe(true);
    expect(seatTaken('chair:3', 4 + TAKEN.r + 0.01, 5, [sitting(4, 5)])).toBe(false);
    expect(seatTaken('chair:2', 4, 5, [sitting(4, 5, 'walk'), { code: 'X' }])).toBe(false);
  });

  it('never reads a seat that holds more than one as taken (the bed)', () => {
    expect(seatTaken('bed', 4, 5, [sitting(4, 5)], 1e9, 0)).toBe(false);
  });

  it('reads a seat the room refused as taken until the refusal runs out', () => {
    expect(seatTaken('chair:2', 0, 0, [], 1000 + TAKEN.ms, 1000)).toBe(true);
    expect(seatTaken('chair:2', 0, 0, [], 1000 + TAKEN.ms, 1000 + TAKEN.ms)).toBe(false);
  });
});
