import assert from 'node:assert/strict';
import { card, bjTotal, isBlackjack, dealerHits, bjSettle, Shoe, WHEEL, colorOf, rouletteReturn, rouletteOdds, chuckReturn, rand, shuffle, deck, BIG_SIX, BIG_SIX_ODDS, bigSixReturn } from '../src/activities/casino/rules.js';
import { cleanBets, rouletteSpot, diceFace, bigSixSpot, BJ, spendable, cardShown } from '../src/activities/casino/house.js';
import { apply, fresh } from '../src/economy/actions.js';
import * as LD from '../src/activities/casino/liarsdice.js';
import { best, eval5, table, sit, deal, act, legal, sidePots, potTotal, fold, inHand } from '../src/activities/casino/holdem.js';
import { HORSES, RACE_EDGE, KINDS, chances, field, odds, raceOrder, raceReturn, raceSpot, script, progress } from '../src/activities/casino/racedata.js';

const S = { s: 0, h: 1, d: 2, c: 3 };
const R = { 2: 0, 3: 1, 4: 2, 5: 3, 6: 4, 7: 5, 8: 6, 9: 7, T: 8, J: 9, Q: 10, K: 11, A: 12 };
const c = (s) => card(R[s[0]], S[s[1]]);
const cs = (s) => s.split(' ').map(c);
let n = 0;
const check = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

check('blackjack totals', () => {
  assert.deepEqual(bjTotal(cs('As Kd')), { total: 21, soft: true });
  assert.deepEqual(bjTotal(cs('As Ad')), { total: 12, soft: true });
  assert.deepEqual(bjTotal(cs('As Ad 9c')), { total: 21, soft: true });
  assert.deepEqual(bjTotal(cs('As 6d')), { total: 17, soft: true });
  assert.deepEqual(bjTotal(cs('As 6d Tc')), { total: 17, soft: false });
  assert.deepEqual(bjTotal(cs('Ts 6d 9c')), { total: 25, soft: false });
  assert.deepEqual(bjTotal(cs('As Ad Ac Ah 7s')), { total: 21, soft: true });
  assert.equal(bjTotal(cs('Js Qd')).total, 20);
  assert.ok(isBlackjack(cs('Ah Qs')) && !isBlackjack(cs('7h 7s 7d')));
});

check('dealer stands on soft 17', () => {
  assert.equal(dealerHits(cs('As 6d')), false);
  assert.equal(dealerHits(cs('Ts 6d')), true);
  assert.equal(dealerHits(cs('As 5d')), true);
  assert.equal(dealerHits(cs('Ts 7d')), false);
});

check('blackjack settlement', () => {
  const D = (s) => cs(s);
  assert.deepEqual(bjSettle({ cards: cs('As Kd'), bet: 200 }, D('Ts 9d')), { pay: 500, result: 'blackjack' });
  assert.deepEqual(bjSettle({ cards: cs('As Kd'), bet: 150 }, D('As Qd')), { pay: 150, result: 'push' });
  assert.deepEqual(bjSettle({ cards: cs('As Kd'), bet: 200, split: true }, D('Ts 9d')), { pay: 400, result: 'win' });
  assert.deepEqual(bjSettle({ cards: cs('Ts 9d'), bet: 200 }, D('As Kd')), { pay: 0, result: 'lose' });
  assert.deepEqual(bjSettle({ cards: cs('Ts 9d 5c'), bet: 200 }, D('Ts 6d 9c')), { pay: 0, result: 'bust' });
  assert.deepEqual(bjSettle({ cards: cs('Ts 8d'), bet: 200 }, D('Ts 6d 9c')), { pay: 400, result: 'win' });
  assert.deepEqual(bjSettle({ cards: cs('Ts 8d'), bet: 200 }, D('Ts 8c')), { pay: 200, result: 'push' });
  assert.deepEqual(bjSettle({ cards: cs('Ts 7d'), bet: 200 }, D('Ts 8c')), { pay: 0, result: 'lose' });
});

check('six-deck shoe', () => {
  const s = new Shoe(6);
  assert.equal(s.cards.length, 312);
  const counts = new Map();
  for (const x of s.cards) counts.set(x, (counts.get(x) || 0) + 1);
  assert.equal(counts.size, 52);
  assert.ok([...counts.values()].every((v) => v === 6));
  for (let i = 0; i < 240; i++) s.draw();
  assert.ok(s.due);
});

check('blackjack: four-deck shoe cut at 75%', () => {
  assert.equal(deck(BJ.decks).length, 208);
  assert.equal(BJ.cut, deck(BJ.decks).length / 4);
  assert.equal(BJ.seats, 4);
});

check('fair rng', () => {
  const hist = Array(6).fill(0);
  for (let i = 0; i < 60000; i++) hist[rand(6)]++;
  assert.ok(hist.every((h) => Math.abs(h - 10000) < 500), hist.join());
  assert.deepEqual([...shuffle(deck())].sort((a, b) => a - b), deck());
});

check('roulette wheel and payouts', () => {
  assert.equal(WHEEL.length, 37);
  assert.deepEqual([...WHEEL].sort((a, b) => a - b), [...Array(37).keys()]);
  for (let i = 1; i < 37; i++) if (WHEEL[i] && WHEEL[i - 1]) assert.notEqual(colorOf(WHEEL[i]), colorOf(WHEEL[i - 1]));
  assert.equal([...Array(37).keys()].filter((x) => colorOf(x) === 'red').length, 18);
  assert.equal(rouletteOdds('n17'), 35);
  assert.equal(rouletteOdds('d2'), 2);
  assert.equal(rouletteOdds('c3'), 2);
  assert.equal(rouletteOdds('red'), 1);
  assert.equal(rouletteReturn({ n17: 100 }, 17), 3600);
  assert.equal(rouletteReturn({ n17: 100 }, 18), 0);
  assert.equal(rouletteReturn({ red: 100, odd: 100, low: 100 }, 1), 600);
  assert.equal(rouletteReturn({ black: 100, even: 100, high: 100 }, 1), 0);
  assert.equal(rouletteReturn({ d1: 100, d2: 100, d3: 100 }, 13), 300);
  assert.equal(rouletteReturn({ c1: 100, c2: 100, c3: 100 }, 34), 300);
  assert.equal(rouletteReturn({ c3: 100 }, 36), 300);
  assert.equal(rouletteReturn({ red: 100, black: 100, odd: 100, even: 100, low: 100, high: 100, d1: 100, c1: 100 }, 0), 0);
  assert.equal(rouletteReturn({ n0: 50 }, 0), 1800);
  let edge = 0;
  for (let x = 0; x < 37; x++) edge += rouletteReturn({ n7: 100, red: 100, d3: 100, c2: 100 }, x);
  assert.equal(edge, 400 * 36);
});

check('chuck-a-luck payouts', () => {
  assert.equal(chuckReturn({ 4: 100 }, [4, 2, 6]), 200);
  assert.equal(chuckReturn({ 4: 100 }, [4, 4, 6]), 300);
  assert.equal(chuckReturn({ 4: 100 }, [4, 4, 4]), 400);
  assert.equal(chuckReturn({ 4: 100, 5: 50 }, [1, 2, 3]), 0);
  assert.equal(chuckReturn({ 1: 100, 2: 100 }, [1, 2, 2]), 500);
});

check('big six wheel, payouts and house edge', () => {
  assert.equal(BIG_SIX.length, 54);
  const count = (s) => BIG_SIX.filter((x) => x === s).length;
  assert.deepEqual(Object.keys(BIG_SIX_ODDS).map(count), [24, 15, 7, 4, 2, 1, 1]);
  for (let i = 0; i < 54; i++) assert.notEqual(BIG_SIX[i], BIG_SIX[(i + 1) % 54], 'neighbouring slots differ');
  const at = (s) => BIG_SIX.indexOf(s);
  assert.equal(bigSixReturn({ 1: 100 }, at('1')), 200);
  assert.equal(bigSixReturn({ 5: 100 }, at('5')), 600);
  assert.equal(bigSixReturn({ 20: 100 }, at('20')), 2100);
  assert.equal(bigSixReturn({ joker: 100, logo: 100 }, at('joker')), 4100);
  assert.equal(bigSixReturn({ 1: 100, 2: 100 }, at('10')), 0);
  const edge = Object.fromEntries(Object.keys(BIG_SIX_ODDS).map((s) => [s, 1 - BIG_SIX.reduce((a, _, i) => a + bigSixReturn({ [s]: 100 }, i), 0) / 5400]));
  assert.deepEqual(Object.values(edge).map((e) => Math.round(e * 1000)), [111, 167, 222, 185, 222, 241, 241], 'the standard Big Six edges');
  assert.ok(bigSixSpot('joker') && bigSixSpot('20') && !bigSixSpot('3') && !bigSixSpot('constructor'));
});

check('no table limits: any bet the wallet covers, nothing more', () => {
  const big = 2_500_000;
  assert.equal(cleanBets({ n17: big, red: big }, rouletteSpot).total, big * 2);
  assert.equal(cleanBets({ n37: 100 }, rouletteSpot), null);
  assert.equal(cleanBets({ red: 1.5 }, rouletteSpot), null);
  assert.equal(cleanBets({ red: -100, black: 300 }, rouletteSpot), null);
  assert.equal(cleanBets({ 1: big, 6: big }, diceFace).total, big * 2);
  assert.equal(cleanBets({ 7: 100 }, diceFace), null);
  assert.equal(cleanBets({ joker: big, 1: big }, bigSixSpot).total, big * 2);
  assert.equal(cleanBets({ 3: 100 }, bigSixSpot), null);
  assert.equal(apply(fresh(), { t: 'poker', op: 'in', tb: 'r/pk', c: big }, { now: 0 }).err, 'bad_action');
});

check('races: odds keep the house edge on every bet, and no closer than 1.5% beyond it', () => {
  for (let r = 1e7; r < 1e7 + 2000; r++) {
    const c = chances(field(r)), o = odds(r);
    for (const k of Object.keys(KINDS)) {
      assert.ok(Math.abs(c[k].reduce((a, v) => a + v, 0) - KINDS[k]) < 1e-9);
      for (let i = 0; i < HORSES.length; i++) {
        const ev = (c[k][i] * o[k][i]) / 100;
        assert.ok(ev <= 1 - RACE_EDGE + 1e-12 && ev > 1 - RACE_EDGE - 0.015, r + ' ' + k + i + ' ' + ev);
      }
    }
  }
});

check('races: the draw lands on the odds, and pays only the places each bet names', () => {
  const r = 31337, c = chances(field(r)), N = 120000, got = { w: Array(8).fill(0), p: Array(8).fill(0), s: Array(8).fill(0) };
  for (let n = 0; n < N; n++) {
    const o = raceOrder(r);
    assert.equal(new Set(o).size, 8);
    for (const k of Object.keys(KINDS)) for (const i of o.slice(0, KINDS[k])) got[k][i]++;
  }
  for (const k of Object.keys(KINDS)) for (let i = 0; i < 8; i++) assert.ok(Math.abs(got[k][i] / N - c[k][i]) < 0.006, k + i);
  const o = odds(r), order = [4, 1, 7, 0, 2, 3, 5, 6];
  assert.equal(raceReturn({ w5: 100 }, order, r), o.w[4]);
  assert.equal(raceReturn({ w2: 100, p2: 100, s2: 100 }, order, r), o.p[1] + o.s[1]);
  assert.equal(raceReturn({ s8: 250 }, order, r), Math.floor((250 * o.s[7]) / 100));
  assert.equal(raceReturn({ w1: 100, p1: 100, s1: 100 }, order, r), 0);
  assert.ok(raceSpot('w1') && raceSpot('s8') && !raceSpot('w9') && !raceSpot('x1') && !raceSpot('w0'));
  assert.equal(cleanBets({ w1: 2_500_000, s8: 1 }, raceSpot).total, 2_500_001);
});

check('races: every script crosses the line in the drawn order, never runs backwards and ends in the window', () => {
  for (let r = 0; r < 600; r++) {
    const order = raceOrder(r), sc = script(r, order);
    for (let k = 1; k < 8; k++) assert.ok(sc.T[order[k]] > sc.T[order[k - 1]]);
    for (let i = 0; i < 8; i++) {
      let last = 0;
      for (let t = 0; t < 40; t += 0.1) {
        const u = progress(sc, i, t);
        assert.ok(u >= last - 1e-9, r + ' ' + i + ' ' + t);
        last = u;
      }
      assert.ok(Math.abs(progress(sc, i, sc.T[i]) - 1) < 1e-9);
    }
    assert.ok(sc.end < 34);
  }
});

check('hand evaluator ranks', () => {
  const name = (s) => best(cs(s)).name;
  assert.equal(name('As Ks Qs Js Ts 2d 3c'), 'Royal flush');
  assert.equal(name('5s 4s 3s 2s As Kd Kc'), 'Straight flush');
  assert.equal(name('9h 9d 9s 9c 2d 3c 4h'), 'Four of a kind');
  assert.equal(name('9h 9d 9s 2c 2d 3c 4h'), 'Full house');
  assert.equal(name('2h 7h 9h Jh Kh 3c 4d'), 'Flush');
  assert.equal(name('5d 4c 3s 2h Ad Kc Qd'), 'Straight');
  assert.equal(name('9h 9d 9s 2c 5d Kc 4h'), 'Three of a kind');
  assert.equal(name('9h 9d 2s 2c 5d Kc 4h'), 'Two pair');
  assert.equal(name('9h 9d 3s 2c 5d Kc 7h'), 'Pair');
  assert.equal(name('9h Jd 3s 2c 5d Kc 7h'), 'High card');
  const s = (x) => eval5(cs(x));
  assert.ok(s('Ah Kd Qs Jc Td') > s('5h 4d 3s 2c Ad'));
  assert.ok(s('6h 5d 4s 3c 2d') > s('5h 4d 3s 2c Ad'));
  assert.ok(s('Ah Ad Kc Ks 2d') > s('Ah Ad Qc Qs Kd'));
  assert.ok(s('Ah Ad Kc Ks 3d') > s('Ah Ad Kc Ks 2d'));
  assert.ok(s('2h 2d 2c 3s 3d') > s('Ah Kh 9h 7h 5h'));
  assert.ok(s('Kh Kd 9c 5s 3d') > s('Kh Kd 9c 5s 2d'));
  assert.equal(s('Ah Kd Qs Jc 9d'), s('Ad Kc Qh Js 9s'));
  assert.equal(best(cs('Ah Ad Ac Kd Ks Kc 2h')).name, 'Full house');
  assert.ok(best(cs('Ah Ad Ac Kd Ks Kc 2h')).score > best(cs('Ah Ad Ac Qd Qs Qc 2h')).score);
  assert.ok(best(cs('Ts 9s 8s 7s 6s 5s 4s')).score > best(cs('9s 8s 7s 6s 5s 4s 3s')).score);
});

check('side pots', () => {
  const seat = (total, folded = false) => ({ total, folded, cards: [1, 2] });
  const pots = sidePots([seat(100), seat(300), seat(300), seat(50, true), null, seat(0, true)]);
  assert.deepEqual(pots, [{ amount: 350, elig: [0, 1, 2] }, { amount: 400, elig: [1, 2] }]);
  const p2 = sidePots([seat(500), seat(200), seat(800, true), seat(500)]);
  assert.deepEqual(p2, [{ amount: 800, elig: [0, 1, 3] }, { amount: 1200, elig: [0, 3] }]);
});

check('hold\'em hand with all-in side pot showdown', () => {
  const t = table(25, 50);
  sit(t, 0, { id: 'a', name: 'A', stack: 1000 });
  sit(t, 1, { id: 'b', name: 'B', stack: 300 });
  sit(t, 2, { id: 'c', name: 'C', stack: 1000 });
  deal(t, () => 0);
  assert.equal(t.button, 0);
  assert.deepEqual(t.blinds, [1, 2]);
  assert.equal(t.turn, 0);
  t.seats[0].cards = cs('Ah Ad');
  t.seats[1].cards = cs('Kh Kd');
  t.seats[2].cards = cs('7c 2d');
  t.deck = cs('3c 9h 4d 2s 3s Qs 5c Jc').reverse();
  const total = () => t.seats.reduce((a, s) => a + (s?.stack || 0), 0) + potTotal(t);
  assert.equal(total(), 2300);
  assert.ok(act(t, 0, 'raise', 150));
  assert.ok(act(t, 1, 'raise', 300));
  assert.ok(t.seats[1].allin);
  assert.ok(act(t, 2, 'call'));
  assert.equal(t.turn, 0);
  assert.ok(legal(t, 0).raise);
  assert.ok(act(t, 0, 'call'));
  assert.equal(t.phase, 'flop');
  assert.deepEqual(t.board, cs('9h 4d 2s'));
  assert.equal(t.turn, 2);
  assert.ok(act(t, 2, 'raise', 200));
  assert.ok(act(t, 0, 'raise', 700));
  assert.ok(act(t, 2, 'fold'));
  assert.equal(t.phase, 'done');
  assert.deepEqual(t.board, cs('9h 4d 2s Qs Jc'));
  assert.deepEqual(t.result.pots, [{ amount: 900, winners: [0], hand: 'Pair' }, { amount: 400, winners: [0], hand: 'Pair' }]);
  assert.deepEqual(t.seats.slice(0, 3).map((s) => s.stack), [1800, 0, 500]);
  assert.equal(total(), 2300);
});

check('hold\'em split pot with odd chip left of the button', () => {
  const t = table(25, 50);
  sit(t, 0, { id: 'a', name: 'A', stack: 1000 });
  sit(t, 1, { id: 'b', name: 'B', stack: 1000 });
  sit(t, 3, { id: 'c', name: 'C', stack: 1000 });
  deal(t, () => 0);
  t.seats[0].cards = cs('Ah 3d');
  t.seats[1].cards = cs('2h 2d');
  t.seats[3].cards = cs('Ac 4d');
  t.deck = cs('8h Ts Js Qs 9c Kd 4h 2c').reverse();
  assert.ok(act(t, 0, 'call'));
  assert.ok(act(t, 1, 'fold'));
  assert.ok(act(t, 3, 'check'));
  assert.equal(t.phase, 'flop');
  for (let k = 0; k < 6; k++) assert.ok(act(t, t.turn, 'check'));
  assert.equal(t.phase, 'done');
  assert.deepEqual(t.result.pots, [{ amount: 125, winners: [3, 0], hand: 'Straight' }]);
  assert.deepEqual(t.seats.map((s) => s?.stack ?? null), [1012, 975, null, 1013, null, null]);
});

check('hold\'em short all-in does not reopen raising', () => {
  const t = table(25, 50);
  sit(t, 0, { id: 'a', name: 'A', stack: 2000 });
  sit(t, 1, { id: 'b', name: 'B', stack: 2000 });
  sit(t, 2, { id: 'c', name: 'C', stack: 260 });
  deal(t, () => 0);
  act(t, 0, 'raise', 200);
  act(t, 1, 'call');
  act(t, 2, 'raise', 260);
  assert.ok(t.seats[2].allin);
  assert.equal(t.turn, 0);
  const L = legal(t, 0);
  assert.equal(L.raise, false);
  assert.equal(L.call, 60);
  act(t, 0, 'call');
  assert.equal(legal(t, 1).raise, false);
  act(t, 1, 'call');
  assert.equal(t.phase, 'flop');
});

check('heads-up blinds and uncalled bet returned', () => {
  const t = table(25, 50);
  sit(t, 2, { id: 'a', name: 'A', stack: 1000 });
  sit(t, 4, { id: 'b', name: 'B', stack: 400 });
  deal(t, () => 0);
  assert.equal(t.button, 2);
  assert.deepEqual(t.blinds, [2, 4]);
  assert.equal(t.turn, 2);
  t.seats[2].cards = cs('Ah Ad');
  t.seats[4].cards = cs('Kh Kd');
  t.deck = cs('2c 3c 7s 9d 4c Jh 5c 8h').reverse();
  act(t, 2, 'raise', 1000);
  assert.equal(t.seats[2].allin, true);
  act(t, 4, 'call');
  assert.equal(t.phase, 'done');
  assert.equal(t.seats[2].stack, 1400);
  assert.equal(t.seats[4].stack, 0);
  assert.deepEqual(t.result.pots, [{ amount: 800, winners: [2], hand: 'Pair' }]);
});

check('fold out and disconnect fold', () => {
  const t = table(25, 50);
  for (let i = 0; i < 4; i++) sit(t, i, { id: 'p' + i, name: 'P' + i, stack: 1000 });
  deal(t, () => 0);
  assert.equal(t.turn, 3);
  fold(t, 1);
  assert.ok(t.seats[1].folded);
  assert.equal(t.turn, 3);
  act(t, 3, 'fold');
  act(t, 0, 'fold');
  assert.equal(t.phase, 'done');
  assert.equal(t.seats[2].stack, 1025);
  assert.equal(t.seats[1].stack, 975);
});

check('random players play thousands of hands without leaking chips', () => {
  for (let g = 0; g < 300; g++) {
    const t = table(25, 50);
    for (let i = 0; i < 6; i++) if (rand(4)) sit(t, i, { id: 'b' + i, name: 'B' + i, stack: 200 + rand(20) * 50 });
    const start = t.seats.reduce((a, s) => a + (s?.stack || 0), 0);
    for (let h = 0; h < 30 && deal(t); h++) {
      let guard = 0;
      while (t.phase !== 'done' && guard++ < 200) {
        const L = legal(t, t.turn), pick = rand(10);
        const [a, to] = pick < 2 ? ['fold'] : pick < 4 && L.raise ? ['raise', L.minTo + rand(Math.max(1, L.maxTo - L.minTo + 1))] : [L.check ? 'check' : 'call'];
        assert.ok(act(t, t.turn, a, to), a);
      }
      assert.equal(t.phase, 'done');
      assert.equal(t.seats.reduce((a, s) => a + (s?.stack || 0), 0), start);
      assert.ok(t.seats.every((s) => !s || s.stack >= 0));
      for (const s of t.seats) if (s && !s.stack) s.gone = true;
    }
  }
});

check("liar's dice: ones wild, bid order and who loses the die", () => {
  assert.equal(LD.count([1, 3, 3, 5, 1], 3), 4);
  assert.equal(LD.count([2, 2, 6], 5), 0);
  const t = LD.table();
  LD.sit(t, 1, { id: 'a', name: 'A' });
  LD.sit(t, 4, { id: 'b', name: 'B' });
  const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  assert.ok(LD.start(t, () => seq.shift() ?? 0));
  assert.equal(t.turn, 1);
  assert.deepEqual(t.seats[1].dice, [1, 1, 1, 1, 1]);
  assert.equal(LD.diceIn(t), 10);
  assert.ok(!LD.liar(t, 1), 'no call without a bid');
  assert.ok(!LD.bid(t, 4, 1, 2), 'out of turn');
  assert.ok(!LD.legalBid(t, 1, 1) && !LD.legalBid(t, 11, 2) && !LD.legalBid(t, 0, 3));
  assert.ok(LD.bid(t, 1, 3, 4));
  assert.equal(t.turn, 4);
  assert.ok(!LD.legalBid(t, 3, 4) && !LD.legalBid(t, 3, 2) && !LD.legalBid(t, 2, 6));
  assert.ok(LD.legalBid(t, 3, 5) && LD.legalBid(t, 4, 2));
  assert.equal(LD.minCount(t, 2), 4);
  assert.equal(LD.minCount(t, 6), 3);
  assert.ok(LD.liar(t, 4));
  assert.equal(t.last.count, 10, 'every die is a one, so wild');
  assert.equal(t.last.loser, 4, 'the bid stood, so the caller loses');
  assert.equal(t.seats[4].n, 4);
  assert.ok(LD.after(t, () => 2));
  assert.equal(t.turn, 4, 'the loser opens the next round');
  assert.deepEqual(t.seats[4].dice, [3, 3, 3, 3]);
  assert.ok(LD.bid(t, 4, 5, 3));
  assert.ok(LD.liar(t, 1));
  assert.equal(t.last.count, 9);
  assert.equal(t.last.loser, 1, 'nine threes cover five, so the caller loses');
});

check("liar's dice: random tables always end with one winner and no dice made up", () => {
  for (let g = 0; g < 400; g++) {
    const t = LD.table();
    for (let i = 0; i < 6; i++) if (rand(3)) LD.sit(t, i, { id: 'p' + i, name: 'P' + i });
    if (!LD.start(t)) continue;
    const n = t.seats.filter(Boolean).length;
    let guard = 0, calls = 0;
    while (t.phase !== 'done' && guard++ < 2000) {
      if (t.phase === 'reveal') { assert.ok(LD.after(t)); continue; }
      if (!rand(60)) { const p = LD.players(t); LD.out(t, p[rand(p.length)]); continue; }
      if (t.bid && (rand(3) === 0 || !LD.minCount(t, 6))) { assert.ok(LD.liar(t, t.turn)); calls++; continue; }
      const f = 2 + rand(5), q = LD.minCount(t, f);
      if (q) assert.ok(LD.bid(t, t.turn, q, f));
      else assert.ok(LD.liar(t, t.turn));
    }
    assert.equal(t.phase, 'done');
    assert.equal(LD.players(t).length, 1);
    assert.equal(t.winner, LD.players(t)[0]);
    assert.ok(t.seats.every((s) => !s || (s.n >= 0 && s.n <= LD.DICE)));
    assert.ok(calls <= n * LD.DICE);
  }
});

check('spendable counts only stakes the server has not taken yet', () => {
  const left = (wallet, sent, queued) => spendable(wallet, [...sent.values(), queued]);
  assert.equal(left(1513, new Map(), {}), 1513, '$15 confirmed from $30.13: the server already took it');
  assert.equal(left(3013, new Map([[4, { red: 1500 }]]), {}), 1513, '$15 in flight');
  assert.equal(left(3013, new Map(), { red: 1000, n7: 500 }), 1513, '$15 queued');
  assert.equal(left(1513, new Map([[5, { black: 500 }], [6, { n0: 100 }]]), { odd: 300 }), 613, 'confirmed, in flight and queued');
  assert.equal(spendable(3013), 3013);
  assert.equal(spendable(3013, [1000]), 2013);
  assert.ok(spendable(400, [500]) < 0);
});

check('the UBCcard never shows a negative amount', () => {
  const watcher = spendable(0, [1000]);
  assert.ok(watcher < 0, 'a $0 wallet with a $10 buy-in being built still reads as unaffordable');
  assert.equal(cardShown(null, watcher), 0, 'and shows $0.00, not -$10.00');
  assert.equal(cardShown(0, watcher), 0);
  assert.equal(cardShown(null, 3000), 3000);
  assert.equal(cardShown(2000, 3000), 2000, 'a hold still keeps back winnings');
});

console.log(n + ' checks passed');
