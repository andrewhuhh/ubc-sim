import { Shoe, bjTotal, bjValue, isBlackjack, dealerHits, bjSettle, rankOf } from './rules.js';
import { step, CardRow, ChipStacks, feltPad, padAt } from './kit.js';
import { balance, spend, earn, money } from '../../economy/wallet.js';
import { canvasTex } from '../kit/clubkit.js';
import { stat } from '../../core/stats.js';

const MIN = 100, MAX = 2500;
const RESULT = { blackjack: 'Blackjack! Paid 3:2', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' };

export class Blackjack {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'Bets ' + money(MIN) + '–' + money(MAX) + ' · blackjack pays 3:2 · dealer stands on soft 17 · 6-deck shoe';
    this.shoe = new Shoe(6);
    this.bet = 200;
    this.phase = 'bet';
    this.hands = [];
    this.dealer = [];
    this.cur = 0;
    this.wait = 0;
    this.msg = 'Pick a bet and deal.';
    this.cam = { at: [0, 0.2, 1.03], eye: [0, 1.1, 2.05] };
    const row = (t, n) => Array.from({ length: n }, (_, i) => [fest.at(b, (i - (n - 1) / 2) * 0.13, t, 1.033), b.f.h]);
    this.rows = [new CardRow(fest.props, row(-0.27, 6)), new CardRow(fest.props, row(0.12, 7))];
    this.pad = feltPad(fest.props, fest, b, 0, 0, 3.0, 0.84, canvasTex(1200, 336, (g, w, h) => {
      g.fillStyle = '#1f6b45';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#f2d27a';
      g.lineWidth = 3;
      g.strokeRect(8, 8, w - 16, h - 16);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#f2d27a';
      g.font = '800 30px Georgia, serif';
      g.fillText('BLACKJACK PAYS 3 TO 2', w / 2, h * 0.4);
      g.font = '600 20px Georgia, serif';
      g.fillStyle = 'rgba(251,247,238,0.75)';
      g.fillText('Dealer must stand on all 17s', w / 2, h * 0.49);
      g.strokeStyle = 'rgba(251,247,238,0.8)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(w / 2, h * 0.857, 30, 0, Math.PI * 2);
      g.stroke();
    }));
    this.chips = new ChipStacks(fest.props, 40);
    this.sync();
  }

  get prompt() {
    return 'Play blackjack · ' + money(MIN) + '–' + money(MAX);
  }

  draw() {
    return this.shoe.draw();
  }

  total(cs) {
    const t = bjTotal(cs);
    return (t.soft && t.total < 21 ? 'soft ' : '') + t.total;
  }

  view() {
    const hidden = this.phase === 'play';
    const up = hidden && this.dealer.length ? bjValue(this.dealer[0]) : null;
    const info = [['Dealer', this.dealer.length ? (up != null ? up + ' showing' : this.total(this.dealer)) : '–']];
    this.hands.forEach((h, i) => info.push([(this.hands.length > 1 ? 'Hand ' + (i + 1) : 'You') + ' · ' + money(h.bet), this.total(h.cards) + (h.res ? ' · ' + RESULT[h.res] : ''), (h.res || '') + (this.phase === 'play' && i === this.cur && this.hands.length > 1 ? ' on' : '')]));
    let rows;
    if (this.phase === 'play') {
      const h = this.hands[this.cur];
      const two = h.cards.length === 2, cash = balance() >= h.bet;
      const pair = two && this.hands.length === 1 && bjValue(h.cards[0]) === bjValue(h.cards[1]);
      rows = [[{ a: 'hit', label: 'Hit', kind: 'go' }, { a: 'stand', label: 'Stand' }, { a: 'double', label: 'Double', on: two && cash }, { a: 'split', label: 'Split', on: pair && cash }]];
    } else if (this.phase === 'dealer') rows = [];
    else rows = [[{ step: 'bet', label: 'Bet', v: this.bet, lo: this.bet > MIN, hi: this.bet < MAX }, { a: 'deal', label: 'Deal', kind: 'go', on: balance() >= this.bet }]];
    return { info, msg: this.phase === 'dealer' ? 'Dealer plays… ' + this.msg : this.msg, rows, hint: 'Shoe ' + this.shoe.cards.length + ' cards' + (this.shoe.due ? ' · reshuffle next hand' : '') };
  }

  act(a) {
    if (a === 'bet-' || a === 'bet+') this.bet = step(this.bet, a === 'bet+' ? 1 : -1, MIN, MAX);
    if (a === 'bet-' || a === 'bet+') this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
    else if (a === 'deal' && this.phase !== 'play' && this.phase !== 'dealer') this.deal();
    else if (this.phase !== 'play') return;
    const h = this.hands[this.cur];
    if (a === 'hit') {
      h.cards.push(this.draw());
      if (bjTotal(h.cards).total >= 21) this.next();
    } else if (a === 'stand') this.next();
    else if (a === 'double' && h.cards.length === 2 && spend(h.bet, 'blackjack')) {
      h.bet *= 2;
      h.cards.push(this.draw());
      this.next();
    } else if (a === 'split' && this.hands.length === 1 && h.cards.length === 2 && bjValue(h.cards[0]) === bjValue(h.cards[1]) && spend(h.bet, 'blackjack')) {
      const aces = rankOf(h.cards[0]) === 12;
      this.hands = h.cards.map((c) => ({ cards: [c, this.draw()], bet: h.bet, split: true, done: aces }));
      this.cur = 0;
      this.fest.say(this.b.npc, aces ? 'Split aces get one card each.' : 'Two hands. Play the first.');
      if (aces || bjTotal(this.hands[0].cards).total === 21) this.next();
    }
    this.sync();
  }

  deal() {
    if (!spend(this.bet, 'blackjack')) {
      this.msg = 'Not enough on your UBCcard for ' + money(this.bet) + '.';
      return;
    }
    if (this.shoe.due) {
      this.shoe.fill();
      this.fest.say(this.b.npc, 'Fresh six-deck shoe. Shuffling up.');
    }
    this.hands = [{ cards: [], bet: this.bet, done: false }];
    this.dealer = [];
    for (let k = 0; k < 2; k++) { this.hands[0].cards.push(this.draw()); this.dealer.push(this.draw()); }
    this.cur = 0;
    this.phase = 'play';
    this.msg = 'Hit, stand, double or split.';
    this.fest.tone('triangle', 900, 700, 0.06, 0.05);
    const peek = bjValue(this.dealer[0]) >= 10;
    if (isBlackjack(this.hands[0].cards) || (peek && isBlackjack(this.dealer))) return this.settle();
    if (peek) this.msg = 'Dealer checked for blackjack. ' + this.msg;
    this.sync();
  }

  next() {
    const h = this.hands[this.cur];
    if (h) h.done = true;
    this.cur = this.hands.findIndex((x) => !x.done);
    if (this.cur >= 0) {
      if (this.hands[this.cur].cards.length === 1) this.hands[this.cur].cards.push(this.draw());
      return;
    }
    this.cur = 0;
    if (this.hands.every((x) => bjTotal(x.cards).total > 21)) return this.settle();
    this.phase = 'dealer';
    this.wait = 0.7;
    this.msg = 'Dealer shows ' + this.total(this.dealer) + '.';
  }

  settle() {
    let pay = 0, bet = 0;
    for (const h of this.hands) {
      const r = bjSettle(h, this.dealer);
      h.res = r.result;
      pay += r.pay;
      bet += h.bet;
    }
    this.phase = 'done';
    const d = bjTotal(this.dealer).total;
    this.msg = (isBlackjack(this.dealer) ? 'Dealer has blackjack. ' : d > 21 ? 'Dealer busts with ' + d + '. ' : 'Dealer stands on ' + d + '. ') + (pay > bet ? 'You win ' + money(pay - bet) + '.' : pay === bet ? 'Your bet comes back.' : 'You lose ' + money(bet - pay) + '.');
    if (pay > 0) earn(pay / 100, 'blackjack');
    stat('blackjack.hand');
    if (pay > bet) stat('blackjack.win');
    this.fest.say(this.b.npc, pay > bet ? ['Nicely played.', 'Winner winner.', 'The shoe likes you tonight.'][this.hands.length % 3] : pay === bet ? 'Push. Go again?' : ['House takes this one.', 'Tough beat.', 'Next one is yours.'][d % 3]);
    this.fest.tone('sine', pay > bet ? 660 : 330, pay > bet ? 990 : 260, 0.25, 0.05);
    this.sync();
  }

  sync() {
    this.rows[0].set(this.dealer, this.phase === 'play' ? 1 : 99);
    this.rows[1].set(this.hands.flatMap((h) => h.cards).slice(0, 7));
    const n = this.hands.length;
    this.chips.set(n && (this.phase === 'play' || this.phase === 'dealer') ? this.hands.map((h, i) => ({ p: padAt(this.pad, 0.5 + (i - (n - 1) / 2) * 0.03, 0.143), v: h.bet })) : [{ p: padAt(this.pad, 0.5, 0.143), v: this.bet }]);
    this.fest.refresh(this);
  }

  tick(dt) {
    if (this.phase !== 'dealer' || (this.wait -= dt) > 0) return;
    this.wait = 0.7;
    if (dealerHits(this.dealer)) {
      this.dealer.push(this.draw());
      this.msg = 'Dealer draws to ' + this.total(this.dealer) + '.';
      this.fest.tone('triangle', 900, 700, 0.05, 0.04);
      this.sync();
    } else this.settle();
  }
}
