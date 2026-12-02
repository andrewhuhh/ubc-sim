import { bjTotal, bjValue, isBlackjack } from './rules.js';
import { BJ } from './house.js';
import { CardRow, ChipStacks, feltPad, padAt } from './kit.js';
import { balance, play, money } from '../../economy/wallet.js';
import { canvasTex } from '../kit/clubkit.js';
import { stat } from '../../core/stats.js';

const { min: MIN } = BJ;
const RESULT = { blackjack: 'Blackjack! Paid 3:2', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' };

export class Blackjack {
  constructor(fest, b) {
    this.fest = fest;
    this.b = b;
    this.rules = 'No table limit · blackjack pays 3:2 · dealer stands on soft 17 · 6-deck shoe';
    this.shoe = 0;
    this.due = false;
    this.busy = false;
    this.reveal = [];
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
    return 'Play blackjack';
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
      const go = !this.busy;
      rows = [[{ a: 'hit', label: 'Hit', kind: 'go', on: go }, { a: 'stand', label: 'Stand', on: go }, { a: 'double', label: 'Double', on: go && two && cash }, { a: 'split', label: 'Split', on: go && pair && cash }]];
    } else if (this.phase === 'dealer') rows = [];
    else {
      info.push(['Bet', money(this.bet)]);
      rows = [[{ kind: 'tray', a: 'add', max: balance() - this.bet }, { a: 'deal', label: 'Deal', kind: 'go', on: !this.busy && this.bet >= MIN && balance() >= this.bet }, { a: 'clear', label: 'Clear', on: this.bet > 0 }]];
    }
    return { info, msg: this.phase === 'dealer' ? 'Dealer plays… ' + this.msg : this.msg, rows, hint: this.shoe ? 'Shoe ' + this.shoe + ' cards' + (this.due ? ' · reshuffle next hand' : '') : '' };
  }

  opened() {
    if (this.phase === 'bet' && !this.busy) this.send({ op: 'look' });
  }

  act(a, d) {
    if ((a === 'add' || a === 'clear') && this.phase !== 'play' && this.phase !== 'dealer') {
      this.bet = a === 'add' ? this.bet + Number(d.v) : 0;
      this.fest.tone('triangle', 1500, 1300, 0.04, 0.03);
      return this.sync();
    }
    if (this.busy) return;
    if (a === 'deal' && this.phase !== 'play' && this.phase !== 'dealer') {
      if (balance() < this.bet) {
        this.msg = 'Not enough on your UBCcard for ' + money(this.bet) + '.';
        return this.sync();
      }
      this.send({ op: 'deal', bet: this.bet });
    } else if (this.phase === 'play' && ['hit', 'stand', 'double', 'split'].includes(a)) this.send({ op: a });
  }

  async send(move) {
    this.busy = true;
    this.sync();
    const r = await play({ t: 'bj', ...move });
    this.busy = false;
    if (r.out) this.take(r.out, move.op);
    if (!r.ok) this.msg = r.err === 'funds' ? 'Not enough on your UBCcard.' : r.err === 'offline' || r.err === 'busy' ? "Can't reach the dealer." : r.err === 'in_hand' ? 'Finish this hand first.' : this.msg;
    this.sync();
  }

  take(v, op) {
    this.shoe = v.shoe;
    this.due = v.due;
    if (v.phase === 'bet' || (op === 'look' && v.phase === 'done')) return;
    this.hands = v.hands;
    this.cur = v.cur;
    if (op === 'deal') {
      if (v.shuffled) this.fest.say(this.b.npc, 'Fresh six-deck shoe. Shuffling up.');
      this.fest.tone('triangle', 900, 700, 0.06, 0.05);
    }
    if (op === 'split') this.fest.say(this.b.npc, v.hands.length === 2 && bjValue(v.hands[0].cards[0]) === 11 ? 'Split aces get one card each.' : 'Two hands. Play the first.');
    if (v.phase === 'play') {
      this.phase = 'play';
      this.dealer = v.dealer;
      this.msg = (op === 'deal' && v.peek ? 'Dealer checked for blackjack. ' : '') + 'Hit, stand, double or split.';
      return;
    }
    this.dealer = v.dealer.slice(0, 2);
    this.reveal = v.dealer.slice(2);
    if (op === 'deal' || !this.reveal.length) return this.settle();
    this.phase = 'dealer';
    this.wait = 0.7;
    this.msg = 'Dealer shows ' + this.total(this.dealer) + '.';
  }

  settle() {
    let pay = 0, bet = 0;
    for (const h of this.hands) {
      pay += { blackjack: h.bet * 2.5, win: h.bet * 2, push: h.bet }[h.res] || 0;
      bet += h.bet;
    }
    pay = Math.floor(pay);
    this.phase = 'done';
    const d = bjTotal(this.dealer).total;
    this.msg = (isBlackjack(this.dealer) ? 'Dealer has blackjack. ' : d > 21 ? 'Dealer busts with ' + d + '. ' : 'Dealer stands on ' + d + '. ') + (pay > bet ? 'You win ' + money(pay - bet) + '.' : pay === bet ? 'Your bet comes back.' : 'You lose ' + money(bet - pay) + '.');
    stat('blackjack.hand');
    if (pay > bet) stat('blackjack.win');
    this.fest.say(this.b.npc, pay > bet ? ['Nicely played.', 'Winner winner.', 'The shoe likes you tonight.'][this.hands.length % 3] : pay === bet ? 'Push. Go again?' : ['House takes this one.', 'Tough beat.', 'Next one is yours.'][d % 3]);
    this.fest.tone('sine', pay > bet ? 660 : 330, pay > bet ? 990 : 260, 0.25, 0.05);
    this.sync();
  }

  sync() {
    this.rows[0].set(this.phase === 'play' ? [this.dealer[0], null] : this.dealer, this.phase === 'play' ? 1 : 99);
    this.rows[1].set(this.hands.flatMap((h) => h.cards).slice(0, 7));
    const n = this.hands.length;
    this.chips.set(n && (this.phase === 'play' || this.phase === 'dealer') ? this.hands.map((h, i) => ({ p: padAt(this.pad, 0.5 + (i - (n - 1) / 2) * 0.03, 0.143), v: h.bet })) : [{ p: padAt(this.pad, 0.5, 0.143), v: this.bet }]);
    this.fest.refresh(this);
  }

  tick(dt) {
    if (this.phase !== 'dealer' || (this.wait -= dt) > 0) return;
    this.wait = 0.7;
    if (!this.reveal.length) return this.settle();
    this.dealer = [...this.dealer, this.reveal.shift()];
    this.msg = 'Dealer draws to ' + this.total(this.dealer) + '.';
    this.fest.tone('triangle', 900, 700, 0.05, 0.04);
    this.sync();
  }
}
