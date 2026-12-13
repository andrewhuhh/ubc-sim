import { describe, it, expect } from 'vitest';
import { ServerClock } from '../../src/core/realtime.js';
import { client } from './helpers.js';

describe('server clock', () => {
  it('corrects a stale first stamp with the next prompt answer', () => {
    const c = new ServerClock(), t = 1_000_000;
    c.sample(t, t + 5, t + 18000);
    expect(c.offset).toBeCloseTo(-8995, 0);
    c.sample(t + 20000, t + 20010, t + 20020);
    expect(c.offset).toBe(0);
    c.sample(t + 21000, t + 21000 - 30000, t + 40000);
    expect(c.offset).toBe(0);
  });

  it('renews from the newest sample when the server says it is off, so a stale tight sample stops ruling', () => {
    const c = new ServerClock(), t = 1_000_000;
    c.sample(t, t + 10, t + 20);
    expect(c.offset).toBe(0);
    c.sample(t + 1000, t + 1000 - 2000 + 100, t + 1200);
    expect(c.offset).toBe(0);
    c.renew();
    expect(c.offset).toBe(-2000);
    expect(c.samples.length).toBe(1);
    const one = new ServerClock();
    one.sample(t, t + 50, t + 20);
    one.renew();
    expect(one.offset).toBe(40);
  });

  it('weighs a coarse stamp by its rounding', () => {
    const c = new ServerClock(), t = 1_000_000;
    c.sample(t, t + 300, t + 40);
    c.sample(t + 100, t + 700, t + 110, 500);
    expect(c.offset).toBe(280);
  });

  it('forgets samples after five minutes, so a changed clock is followed', () => {
    const c = new ServerClock(), t = 1_000_000;
    c.sample(t, t + 10, t + 20);
    c.sample(t + 6 * 60000, t + 6 * 60000 + 2000 + 100, t + 6 * 60000 + 200);
    expect(c.offset).toBe(2000);
  });

  it('ignores answers that are not numbers or arrive before they were sent', () => {
    const c = new ServerClock();
    c.sample(10, 'x', 20);
    c.sample(30, 50, 20);
    expect(c.samples.length).toBe(0);
    expect(c.offset).toBe(0);
  });

  it('stamps API answers with the server time to the ms', async () => {
    const before = Date.now(), res = await client().call('GET', '/api/health'), stamp = Number(res.headers.get('X-Server-Time'));
    expect(stamp).toBeGreaterThanOrEqual(before);
    expect(stamp).toBeLessThanOrEqual(Date.now());
  });
});
