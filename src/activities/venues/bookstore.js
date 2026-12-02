import * as THREE from 'three';
import { BOOKSTORE as B } from './venuedata.js';
import { Site, Cast, box, cyl, propMaterial, signMaterial } from '../kit/socialkit.js';
import { balance, buy, owns, money, onWallet } from '../../economy/wallet.js';
import { buyBox } from '../../economy/inventory.js';
import { BOXES } from '../../player/cosmeticdata.js';
import { bindings as K } from '../../core/bindings.js';

const SELLS = BOXES.filter((b) => b.shop === 'bookstore');

const cap = (s, y, t, rot, hex) => [
  [new THREE.SphereGeometry(0.1, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).rotateY(rot).translate(s, y, t), hex],
  [new THREE.BoxGeometry(0.16, 0.012, 0.1).translate(0, 0, 0.1).rotateY(rot).translate(s, y, t), hex],
  [new THREE.BoxGeometry(0.06, 0.05, 0.01).translate(0, 0.05, 0.095).rotateY(rot).translate(s, y, t), '#f2a900'],
];

export class Bookstore {
  constructor(ctx, ui) {
    this.ctx = ctx;
    this.ui = ui;
    this.site = new Site(ctx, (it) => it.spec?.name === B.name, 0);
    this.time = 0;
    this.greeted = false;
    this.propMat = propMaterial();
    this.signMat = signMaterial(512, 128, (g, w, h) => {
      g.fillStyle = '#002145';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f2a900';
      g.fillRect(0, 0, w, 10);
      g.fillRect(0, h - 10, w, 10);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#fbf7ee';
      g.font = '900 52px system-ui, sans-serif';
      g.fillText('THUNDERBIRDS', w / 2, 52);
      g.fillStyle = '#f2a900';
      g.font = '700 24px system-ui, sans-serif';
      g.fillText('Official UBC apparel & gifts', w / 2, 96);
    });
    this.build();
    this.cast = new Cast(this.site, [
      { name: 'Hiro', role: 'Bookstore staff', s: B.till[0], t: B.till[1] - 0.9, yaw: 0, seed: 9, till: true, lines: ['Pay with your meal plan balance. Sell what you catch and forage to the shopkeepers to top it up.', 'The crest hoodie is our best seller, especially in first year.', 'Textbooks are at the back, merch up front.'] },
      { name: 'Clara', role: 'Shopping', s: 3, t: -18.1, yaw: Math.PI, seed: 51, lines: ['I need a cap for the Homecoming game.', 'Blue and gold everything. Go Birds!'] },
      { s: 14.5, t: -13.7, yaw: Math.PI, seed: 52 },
      { name: 'Ravi', role: 'Looking for a textbook', s: -6, t: 2.2, yaw: 0, seed: 53, lines: ['This MATH 100 textbook costs how much?!', 'I should have bought it used.'] },
    ]);
    this.materials = [this.propMat, this.signMat, ...this.cast.materials];
    onWallet((cents, gain) => { if (gain > 0 && this.site.here) this.ui.flash('+' + money(gain)); });
  }

  build() {
    const S = this.site, parts = [];
    const [cs, ct] = B.items[0].at;
    parts.push([box(1.8, 1.8, 0.08, cs, 0.15, ct), '#002145'], [box(1.8, 0.15, 0.4, cs, 0, ct), '#1f2a44']);
    for (let k = 0; k < 6; k++) parts.push(...cap(cs - 0.6 + (k % 3) * 0.6, 0.9 + Math.floor(k / 3) * 0.55, ct + 0.12, 0, k % 2 ? '#0055b7' : '#002145'));
    parts.push([box(6, 0.8, 1, 6, 0, -13), '#8a6a48']);
    for (let k = 0; k < 5; k++) for (let j = 0; j < 3; j++) parts.push([box(0.32, 0.06, 0.6, 3.6 + k * 0.4, 0.8 + j * 0.06, -13), (k + j) % 2 ? '#f2a900' : '#0055b7']);
    for (let k = 0; k < 6; k++) {
      const s = 6.6 + (k % 3) * 0.55, t = -13.2 + Math.floor(k / 3) * 0.45;
      parts.push([new THREE.SphereGeometry(0.12, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.2, 1).translate(s, 0.8, t), '#0055b7'], [new THREE.SphereGeometry(0.05, 5, 3).translate(s, 0.96, t), '#f2a900']);
    }
    const [hs, ht] = B.items[3].at;
    for (const ds of [-1.3, 1.3]) parts.push([cyl(0.025, 0.025, 1.65, hs + ds, 0, ht, 6), '#8a8f96'], [box(0.4, 0.04, 0.5, hs + ds, 0, ht), '#8a8f96']);
    parts.push([box(2.7, 0.03, 0.03, hs, 1.63, ht), '#8a8f96']);
    for (let k = 0; k < 7; k++) {
      const s = hs - 1.05 + k * 0.35;
      parts.push([box(0.08, 0.7, 0.5, s, 0.88, ht), k === 3 ? '#f2a900' : '#002145'], [box(0.09, 0.12, 0.12, s, 1.3, ht + 0.12), '#f2a900']);
    }
    const [ts, tt] = B.till;
    SELLS.forEach((b, i) => parts.push([box(0.26, 0.16, 0.2, B.boxes[i], 1.05, tt + 0.15), b.paper], [box(0.27, 0.02, 0.03, B.boxes[i], 1.2, tt + 0.15), b.string], [box(0.03, 0.02, 0.21, B.boxes[i], 1.2, tt + 0.15), b.string]));
    parts.push([box(2.4, 1, 0.7, ts, 0, tt), '#e8e2d6'], [box(2.5, 0.05, 0.8, ts, 1, tt), '#002145'], [box(0.35, 0.25, 0.3, ts - 0.5, 1.05, tt), '#2a2e34'], [box(0.3, 0.18, 0.02, ts - 0.5, 1.15, tt + 0.12), '#7fc3ff']);
    S.mesh(parts, this.propMat);
    const sign = S.sign(5, 1.25, this.signMat);
    sign.position.set(9, 3.6, -10);
    sign.rotation.y = Math.PI;
    S.solid(cs, ct, 1.8, 0.4, 1.9);
    S.solid(6, -13, 6, 1, 0.9);
    S.solid(hs, ht, 2.8, 0.5, 1.7);
    S.solid(ts, tt, 2.4, 0.7, 1.05);
  }

  worn(item) {
    const L = this.ctx.avatar.look;
    return Object.entries(item.wear).every(([k, v]) => L[k] === v);
  }

  get nearBox() {
    if (!this.site.here) return null;
    const [s, t] = this.site.local(this.ctx.player.pos);
    const i = B.boxes.findIndex((bs) => Math.hypot(s - bs, t - (B.till[1] + 0.9)) < 0.45);
    return SELLS[i] || null;
  }

  get near() {
    if (!this.site.here) return null;
    const [s, t] = this.site.local(this.ctx.player.pos);
    let best = null, bd = 1.9;
    for (const it of B.items) {
      const d = Math.hypot(s - it.at[0], t - it.at[1]);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  get loaned() {
    return false;
  }

  get prompt() {
    const P = this.ctx.player;
    if (P.riding || P.driving || P.swimming) return '';
    const bx = this.nearBox;
    if (bx) return K.hint('interact') + ' Buy ' + bx.name + ' · ' + money(bx.price);
    const it = this.near;
    if (it) {
      if (!owns(it.id)) return K.hint('interact') + ' Buy ' + it.name + ' · ' + money(it.price);
      return K.hint('interact') + (this.worn(it) ? ' Take off ' : ' Wear ') + it.name;
    }
    const c = this.cast.nearest();
    return c ? K.hint('interact') + ' Chat with ' + c.name : '';
  }

  press() {
    if (!this.prompt) return false;
    const it = this.near, bx = this.nearBox, { toast, dress } = this.ctx;
    if (bx) {
      const r = buyBox('bookstore', bx.id);
      toast(r.ok ? 'Bought ' + bx.name + ' · −' + money(bx.price) : r.err === 'full' ? 'Backpack full' : 'Not enough on your meal plan', 2200);
      if (r.ok) this.ctx.sound?.chime?.([784, 988, 1175]);
      return true;
    }
    if (!it) {
      this.cast.chat(this.cast.nearest());
      return true;
    }
    const till = this.cast.people[0];
    if (owns(it.id)) {
      dress(this.worn(it) ? it.off : it.wear);
      return true;
    }
    if (!buy(it.id)) {
      this.cast.speak(till, 'That\'s ' + money(it.price) + ' and your card has ' + money(balance()) + '. Blue Chip is hiring!', 3600);
      toast('Not enough on your meal plan', 2000);
      return true;
    }
    dress(it.wear);
    this.cast.speak(till, 'Nice pick! Go Birds!', 2600);
    toast('Bought ' + it.name + ' · −' + money(it.price), 2200);
    this.ctx.sound?.chime?.([784, 988, 1175]);
    return true;
  }

  hud() {
    if (!this.site.here) return '';
    const it = this.near;
    return '<div class="ch-head"><span>' + B.name + '</span><b>Meal plan ' + money(balance()) + '</b></div>'
      + '<div class="ch-sub">' + (it ? it.name + (owns(it.id) ? ' · yours' : ' · ' + money(it.price)) : 'Earn on your card at Blue Chip Cookies and the Dance Club in the Nest') + '</div>';
  }

  menu() {
    const row = (it) => '<li><span>' + it.name + '</span><b>' + (owns(it.id) ? 'Owned' : money(it.price)) + '</b></li>';
    this.ui.showCard('<div class="cc-head"><span class="ui-chip sm">Shop</span><b>' + B.name + ' · UBC merch</b></div>'
      + '<ul class="ui-list">' + B.items.map(row).join('') + SELLS.map((b) => '<li><span>' + b.name + '</span><b>' + money(b.price) + '</b></li>').join('') + '</ul>'
      + '<div class="cc-foot">Walk up to a display and press ' + K.hint('interact') + ' · your meal plan has ' + money(balance()) + '</div>', 9000);
  }

  update(dt) {
    this.time += dt;
    const here = this.site.show();
    if (here && !this.greeted) this.menu();
    this.greeted = here;
    this.cast.tags(this.ctx.camera, here && this.ctx.state() === 'play');
    if (!here) return;
    this.cast.people[0].pose[5] = Math.sin(this.time * 0.5) * 0.4;
    this.cast.people[1].pose[2] = 0.3 + Math.max(0, Math.sin(this.time * 0.8)) * 0.4;
    this.cast.people[2].pose[5] = Math.sin(this.time * 0.6 + 1) * 0.5;
    this.cast.people[3].pose[4] = Math.max(0, Math.sin(this.time * 0.4)) * 0.4;
    this.cast.greet();
    this.cast.render(this.time);
  }
}
