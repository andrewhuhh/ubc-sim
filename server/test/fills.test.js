import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PIECE, CATALOG } from '../../src/player/cosmeticdata.js';
import { wearPiece, takeOff, fitFromCloset, coversOf } from '../../src/economy/closet.js';

const DRESS = 'test.slip-dress', TOP = 'tidewater.windbreaker.solid.kelp';
const BOTTOM = CATALOG.find((p) => p.slot === 'bottom' && !p.chroma).id, SHOES = CATALOG.find((p) => p.slot === 'shoes' && !p.chroma).id;
const OUTFIT = CATALOG.find((p) => p.slot === 'outfit' && p.parts.bottom && p.parts.top).id;
const e = (id, u = null, c = null) => [id, c, 0, 0, u];

beforeAll(() => {
  PIECE[DRESS] = { id: DRESS, box: 'test', band: 3, slot: 'top', name: 'Slip Dress', base: 'tee', pattern: 'solid', c: ['#3d2a20', '#3d2a20'], fills: ['bottom'], ways: [['Chocolate', '#3d2a20', '#3d2a20'], ['Black', '#1d1d1f', '#1d1d1f']] };
});
afterAll(() => {
  delete PIECE[DRESS];
});

describe('a top that fills the bottom', () => {
  it('covers its own slot and the ones it fills', () => {
    expect(coversOf(PIECE[DRESS])).toEqual(['top', 'bottom']);
    expect(coversOf(PIECE[TOP])).toEqual(['top']);
    expect(coversOf(PIECE[OUTFIT])).not.toContain('extra');
  });

  it('takes off the bottom when worn, and a bottom takes it off', () => {
    const fit = { top: e(TOP), bottom: e(BOTTOM), shoes: e(SHOES) };
    const dressed = wearPiece(fit, e(DRESS));
    expect(Object.keys(dressed).sort()).toEqual(['shoes', 'top']);
    expect(dressed.top[0]).toBe(DRESS);
    const back = wearPiece(dressed, e(BOTTOM));
    expect(Object.keys(back).sort()).toEqual(['bottom', 'shoes']);
  });

  it('leaves the bottom slot empty when taken off, so the base look shows there', () => {
    const off = takeOff(wearPiece({ bottom: e(BOTTOM), shoes: e(SHOES) }, e(DRESS)), 'top');
    expect(off).toEqual({ shoes: e(SHOES) });
  });

  it('comes off under a legendary over its slots, and takes the legendary off', () => {
    const fit = wearPiece({ top: e(DRESS), shoes: e(SHOES) }, e(OUTFIT));
    expect(fit.top).toBeUndefined();
    expect(fit.outfit[0]).toBe(OUTFIT);
    expect(Object.keys(wearPiece(fit, e(DRESS)))).not.toContain('outfit');
  });

  it('drops a bottom the server is sent under a dress, keeping the dress', () => {
    const cl = { pieces: [{ u: 'dress001', id: DRESS, c: 1, s: 4, at: 1 }, { u: 'bottom01', id: BOTTOM, s: 2, at: 2 }] };
    const fit = fitFromCloset({ top: e(DRESS, 'dress001', 1), bottom: e(BOTTOM, 'bottom01') }, cl);
    expect(fit).toEqual({ top: [DRESS, 1, 0, 4, 'dress001'] });
  });

  it('resolves an entry without an instance to the copy in its colourway', () => {
    const cl = { pieces: [{ u: 'dress001', id: DRESS, c: 0, s: 4, at: 1 }, { u: 'dress002', id: DRESS, c: 1, s: 5, at: 2 }] };
    expect(fitFromCloset({ top: e(DRESS, null, 1) }, cl).top[4]).toBe('dress002');
  });
});
