import { Site, Cast, npcLook } from '../kit/socialkit.js';
import { balance, buy, owns, money } from '../../economy/wallet.js';
import { signed } from '../../economy/format.js';
import { MERCH } from '../../economy/prices.js';
import { bindings as K } from '../../core/bindings.js';

// A merch shop whose layout marks the venue's spots: a display for each piece ('merch', tagged with its item), the cash
// desk's customer edge ('desk'), the cashier behind it ('till') and shoppers browsing ('browse', tagged with what).
// Pick a piece up at its display, pay for it at the desk, then wear it or take it off back at the display.

const REACH = 1.3;

export class MerchShop {
  constructor(ctx, ui, V) {
    this.ctx = ctx;
    this.ui = ui;
    this.V = V;
    this.site = new Site(ctx, V.place, V.id);
    this.site.onBind = () => this.bind();
    this.carry = null;
    this.time = 0;
    this.cast = new Cast(this.site, [], 4);
    this.materials = [...this.cast.materials];
  }

  /** The interior opened: stand the cashier and the shoppers on their spots. */
  bind() {
    for (const c of [...this.cast.people]) this.cast.remove(c);
    this.carry = null;
    const S = this.site, V = this.V, at = (sp) => ({ s: sp.s, t: sp.t, s0: sp.s, t0: sp.t, y: sp.y - S.y, yaw: S.yaw(sp) });
    const till = S.spot('till');
    this.till = till && this.cast.add({ ...at(till), ...V.staff, look: npcLook(9 * 31), staff: true });
    S.all('browse').forEach((sp, i) => {
      const [name, role, lines] = V.shoppers[sp.tag.item] || [];
      this.cast.add({ ...at(sp), name, role: name ? role : null, lines, look: npcLook((51 + i) * 31), k: i });
    });
  }

  /** The piece whose display the player is at. */
  get near() {
    const S = this.site;
    const sp = S.all('merch').find((p) => S.near(p, REACH));
    return sp ? this.V.items.find((it) => it.id === sp.tag.item) ?? null : null;
  }

  get atDesk() {
    return this.site.near(this.site.spot('desk'), REACH);
  }

  worn(it) {
    const L = this.ctx.avatar?.look || {};
    return Object.entries(it.wear).every(([k, v]) => L[k] === v);
  }

  get loaned() {
    return false;
  }

  get prompt() {
    const P = this.ctx.player;
    if (!this.site.here || P.riding || P.driving || P.swimming) return '';
    if (this.carry && this.atDesk) return K.hint('interact') + ' Pay ' + money(MERCH[this.carry.id]) + ' for the ' + this.carry.name;
    const it = this.near;
    if (it && it === this.carry) return K.hint('interact') + ' Put the ' + it.name + ' back';
    if (it && owns(it.id)) return K.hint('interact') + (this.worn(it) ? ' Take off ' : ' Wear ') + 'your ' + it.name;
    if (it && !this.carry) return K.hint('interact') + ' Pick up a ' + it.name + ' · ' + money(MERCH[it.id]);
    const c = this.cast.nearest();
    return c ? K.hint('interact') + ' Chat with ' + c.name : '';
  }

  press() {
    if (!this.prompt) return false;
    const { toast, dress } = this.ctx, it = this.near;
    if (this.carry && this.atDesk) return this.pay();
    if (it && it === this.carry) {
      this.carry = null;
      return true;
    }
    if (it && owns(it.id)) {
      dress?.(this.worn(it) ? it.off : it.wear);
      return true;
    }
    if (it && !this.carry) {
      this.carry = it;
      if (this.till) this.cast.speak(this.till, 'I can ring that up over here.', 2600);
      toast?.('Take it to the cash desk', 1800);
      return true;
    }
    this.cast.chat(this.cast.nearest());
    return true;
  }

  pay() {
    const it = this.carry, c = MERCH[it.id], { toast, dress, sound } = this.ctx;
    if (!buy(it.id)) {
      if (this.till) this.cast.speak(this.till, 'That\'s ' + money(c) + ' and your card has ' + money(balance()) + '.', 3600);
      toast?.('Not enough on your card', 2000);
      return true;
    }
    this.carry = null;
    dress?.(it.wear);
    if (this.till) this.cast.speak(this.till, 'Nice pick! Go Birds!', 2600);
    toast?.(['Bought the ' + it.name + ' · ', signed(-c)], 2200);
    sound?.chime?.([784, 988, 1175]);
    return true;
  }

  hud() {
    if (!this.carry || !this.site.here) return '';
    return '<div class="ch-head"><span>' + this.V.name + '</span><b>' + money(balance()) + '</b></div>'
      + '<div class="ch-sub">' + this.carry.name + ' · ' + money(MERCH[this.carry.id]) + ' · pay at the cash desk</div>';
  }

  update(dt) {
    this.time += dt;
    const here = this.site.show();
    const area = this.site.spot('area')?.tag.rect;
    if (this.carry && area && !this.site.within(area)) {
      this.ctx.toast?.('You put the ' + this.carry.name + ' back', 2000);
      this.carry = null;
    }
    this.cast.tags(this.ctx.camera, here && this.ctx.state() === 'play');
    if (!here) return;
    if (this.till) this.till.pose[5] = Math.sin(this.time * 0.5) * 0.4;
    this.cast.greet();
    this.cast.render(this.time);
  }
}
