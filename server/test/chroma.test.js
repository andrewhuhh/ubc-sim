// Box rolls over colourway sets of any length (AGA-566): the chromatic roll covers exactly a piece's colourways, keeps
// the legacy five-way weights and prismatic share, and leaves the rarity roll alone.
import { describe, it, expect } from 'vitest';
import { CATALOG, CHROMA_WEIGHTS, BOX, BANDS, POOLS } from '../../src/player/cosmeticdata.js';
import { rollBox, rollVariant, variantWeights } from '../../src/economy/closet.js';

const N = 200000;
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const way = (name) => [name, '#000000', '#ffffff'];
const BUNNY = { id: 'test.bunny', chroma: ['Snow', 'Cocoa', 'Lilac'].map(way) };
const ORBIT = { id: 'test.orbit', chroma: ['Orange', 'Red', 'Blue', 'Green', 'Yellow', 'Pink', 'Purple', 'Cyan'].map(way) };
const DINO = { id: 'test.dino', chroma: ['Green', 'Orange', 'Blue', 'Pink', 'Prismatic'].map(way) };
// The box themes' chromatic legendaries: collection outfits (the costumes) carry colourway sets of other lengths.
const LEGACY = CATALOG.filter((p) => p.chroma && POOLS[p.box]);

/** The roll as it was before: a fixed 0-4 range on CHROMA_WEIGHTS. */
const before = (rand) => {
  let r = rand() * CHROMA_WEIGHTS.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 5; i++) if ((r -= CHROMA_WEIGHTS[i]) < 0) return i;
  return 4;
};
const counts = (p, seed = 7) => {
  const rand = seeded(seed), n = new Array(p.chroma.length + 2).fill(0);
  for (let i = 0; i < N; i++) {
    const c = rollVariant(p, rand);
    n[Number.isInteger(c) && c >= 0 && c < p.chroma.length ? c : p.chroma.length]++;
  }
  return n;
};

describe('chromatic roll', () => {
  it('never rolls past a three-colourway piece', () => {
    const n = counts(BUNNY);
    expect(n[3]).toBe(0);
    expect(n.slice(0, 3).every((k) => k > 0)).toBe(true);
    expect(variantWeights(BUNNY)).toEqual([40, 25, 20]);
  });

  it('reaches every one of eight colourways in proportion to its weight', () => {
    const n = counts(ORBIT), w = variantWeights(ORBIT), sum = w.reduce((a, b) => a + b, 0);
    expect(n[8]).toBe(0);
    expect(w).toEqual([40, 25, 20, 12, 12, 12, 12, 12]);
    n.slice(0, 8).forEach((k, i) => expect(Math.abs(k / N - w[i] / sum)).toBeLessThan(0.005));
  });

  it('keeps the legacy five-way weights and prismatic share, roll for roll', () => {
    expect(LEGACY.length).toBeGreaterThan(0);
    for (const p of [...LEGACY, DINO]) {
      expect(p.chroma.at(-1)[0]).toBe('Prismatic');
      expect(variantWeights(p)).toEqual(CHROMA_WEIGHTS);
    }
    for (let seed = 1; seed <= 50; seed++) {
      const a = seeded(seed), b = seeded(seed);
      for (let i = 0; i < 200; i++) expect(rollVariant(LEGACY[seed % LEGACY.length], a)).toBe(before(b));
    }
    const n = counts(LEGACY[0]), sum = CHROMA_WEIGHTS.reduce((x, y) => x + y, 0);
    n.slice(0, 5).forEach((k, i) => expect(Math.abs(k / N - CHROMA_WEIGHTS[i] / sum)).toBeLessThan(0.005));
    expect(Math.abs(n[4] / N - 0.03)).toBeLessThan(0.002);
  });

  it('leaves the rarity roll and the rest of a box roll as they were', () => {
    const box = BOX.tidewater, rand = seeded(11), bands = new Array(BANDS.length).fill(0), sum = box.rates.reduce((a, b) => a + b, 0);
    for (let i = 0; i < N; i++) {
      const got = rollBox(box, rand);
      const p = CATALOG.find((x) => x.id === got.id);
      bands[p.band]++;
      if (p.chroma) expect(got.c).toBeLessThan(p.chroma.length);
      else expect(got.c).toBeUndefined();
    }
    bands.forEach((k, i) => expect(Math.abs(k / N - box.rates[i] / sum)).toBeLessThan(0.004));
  });
});
