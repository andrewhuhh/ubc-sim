// The wallet under the minimap, hidden while the balance is $0. It shows the balance the server last confirmed (net/ledger.js), so a predicted
// spend the server refuses never flashes up, and counts to each new balance with a +/− delta beside it. While a casino
// round is still playing out (holdWallet) it stays put and counts to the server's value when the round lands.
import { confirmed, onConfirmed } from '../net/ledger.js';
import { heldBalance, onHold, money } from '../economy/wallet.js';
import { icon } from './kit/icons.js';

const COUNT = 0.6, HOLD = 1800;

const trim = (c) => money(c).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');

/** $12,345.67 below $100K, then $123.4K and $1.25M. */
export function cash(cents) {
  const d = cents / 100;
  if (d >= 999_950) return trim(Math.round(d / 1e4)) + 'M';
  if (d >= 1e5) return trim(Math.round(d / 100) * 10) + 'K';
  return money(cents);
}

export class Cash {
  constructor(el) {
    el.innerHTML = '<b>' + icon('wallet', 'sm') + '<span></span></b><i hidden></i>';
    this.card = el.firstChild;
    this.num = el.firstChild.lastChild;
    this.delta = el.lastChild;
    this.cents = this.shown = confirmed().wallet.cents;
    this.card.hidden = !this.cents;
    this.sum = 0;
    this.num.textContent = cash(this.shown);
    this.delta.addEventListener('animationend', () => {
      this.delta.hidden = true;
      this.sum = 0;
    });
    const show = () => this.set(heldBalance() ?? confirmed().wallet.cents);
    onConfirmed(show);
    onHold(show);
  }

  set(cents) {
    if (cents === this.cents) return;
    this.sum += cents - this.cents;
    this.from = this.shown;
    this.cents = cents;
    this.card.hidden = !cents;
    this.t0 = performance.now();
    const d = this.delta;
    d.textContent = this.sum ? (this.sum > 0 ? '+' : '−') + cash(Math.abs(this.sum)) : '';
    d.className = this.sum >= 0 ? 'up' : 'down';
    d.style.animationDuration = HOLD + 'ms';
    d.hidden = !this.sum;
    void d.offsetWidth;
    d.classList.add('pop');
    if (!this.raf) this.raf = requestAnimationFrame(() => this.tick());
  }

  tick() {
    const k = Math.min(1, (performance.now() - this.t0) / 1000 / COUNT), e = 1 - (1 - k) ** 3;
    this.shown = k < 1 ? Math.round(this.from + (this.cents - this.from) * e) : this.cents;
    this.num.textContent = cash(this.shown);
    this.raf = k < 1 ? requestAnimationFrame(() => this.tick()) : 0;
  }
}
