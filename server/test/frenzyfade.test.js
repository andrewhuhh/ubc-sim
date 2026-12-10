import { describe, it, expect } from 'vitest';
import { DEEP_FRENZY, FADE, envelope } from '../../src/activities/fishing/deepfrenzy.js';

const f = { start: 0, end: DEEP_FRENZY.min * 60e3 };
const at = (s) => envelope(f, s * 1000);
const left = (s) => envelope(f, f.end - s * 1000);

describe('deep-sea frenzy build-in and fade-out', () => {
  it('starts and ends with empty water', () => {
    expect(at(0).sea).toBe(0);
    expect(at(0).boil).toBe(0);
    expect(left(0).sea).toBe(0);
    expect(left(0).boil).toBe(0);
  });

  it('is fully built between the build-in and the fade-out', () => {
    expect(at(FADE.seaIn).sea).toBe(1);
    expect(at(FADE.boilIn[1]).boil).toBe(1);
    expect(left(FADE.seaOut).sea).toBe(1);
    expect(left(FADE.boilOut[0]).boil).toBe(1);
  });

  it('builds and winds down without a step', () => {
    let last = 0;
    for (let s = 0; s <= FADE.seaIn; s++) {
      const { sea } = at(s);
      expect(sea).toBeGreaterThanOrEqual(last);
      expect(sea - last).toBeLessThan(0.05);
      last = sea;
    }
    for (let s = FADE.seaOut; s >= 0; s--) {
      const { sea } = left(s);
      expect(sea).toBeLessThanOrEqual(last);
      last = sea;
    }
  });

  it('sends the last bird off before the schedule drops the frenzy', () => {
    expect(FADE.leave[1]).toBeGreaterThanOrEqual(FADE.fly);
    expect(FADE.arrive[1] + FADE.fly).toBeLessThanOrEqual(FADE.seaIn);
    expect(FADE.seaIn + FADE.seaOut).toBeLessThan(DEEP_FRENZY.min * 60);
  });
});
