import { describe, it, expect } from 'vitest';
import { lookDelta, sensitivity, sensLabel } from '../../src/player/lookinput.js';

describe('look input', () => {
  it('scales both axes by the sensitivity multiplier', () => {
    const base = lookDelta(10, -4, 0.0024);
    expect(base.yaw).toBeCloseTo(0.024);
    expect(base.pitch).toBeCloseTo(-0.0096);
    const slow = lookDelta(10, -4, 0.0024, 0.5), fast = lookDelta(10, -4, 0.0024, 3);
    expect(slow.yaw).toBeCloseTo(0.012);
    expect(slow.pitch).toBeCloseTo(-0.0048);
    expect(fast.yaw).toBeCloseTo(0.072);
    expect(fast.pitch).toBeCloseTo(-0.0288);
  });

  it('flips only pitch with Invert Y', () => {
    const d = lookDelta(10, -4, 0.0024, 2, true);
    expect(d.yaw).toBeCloseTo(0.048);
    expect(d.pitch).toBeCloseTo(0.0192);
  });

  it('clamps saved sensitivities to 0.1-3 and defaults to 1', () => {
    expect([sensitivity(undefined), sensitivity('x'), sensitivity(0), sensitivity(null)]).toEqual([1, 1, 1, 1]);
    expect([sensitivity(0.01), sensitivity(9), sensitivity('1.5'), sensitivity(1.149)]).toEqual([0.1, 3, 1.5, 1.15]);
    expect([sensLabel(1), sensLabel(0.1), sensLabel(1.25), sensLabel(3)]).toEqual(['1.0×', '0.1×', '1.25×', '3.0×']);
  });
});
