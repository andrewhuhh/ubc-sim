// The wallet under the minimap. It shows the balance the server last confirmed (net/ledger.js), so a predicted
// spend the server refuses never flashes up, and counts to each new balance with a +/− delta beside it. While a casino
// round is still playing out (holdWallet) it stays put and counts to the server's value when the round lands.
import { confirmed, onConfirmed } from '../net/ledger.js';
import { heldBalance, onHold } from '../economy/wallet.js';

const COUNT = 0.6, HOLD = 1800;
const NUM = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** $12,345.67 below $100K, then $123.4K and $1.25M. */
export function cash(cents) {
  const d = cents / 100;
  if (d >= 999_950) return '$' + +(d / 1e6).toFixed(2) + 'M';
  if (d >= 1e5) return '$' + +(d / 1e3).toFixed(1) + 'K';
  return '$' + NUM.format(d);
}

export class Cash {
  constructor(el) {
    el.innerHTML = '<b></b><i hidden></i>';
    this.num = el.firstChild;
    this.delta = el.lastChild;
    this.cents = this.shown = confirmed().wallet.cents;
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
