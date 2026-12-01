import { Archery } from './archery.js';
import { GunClub } from './gunclub.js';
import { Cairn } from './cairn.js';
import { Hackathon } from './hackathon.js';
import { ARCHERY, GUNCLUB } from './clubdata.js';
import { recVenues } from './recvenues.js';
import { ClubUI, ClubSound, isTyping } from './clubkit.js';
import { bindings as K } from './bindings.js';

export class Clubs {
  constructor(ctx) {
    this.ctx = ctx;
    this.ui = new ClubUI();
    ctx.clubSound = new ClubSound(ctx.sound);
    this.archery = new Archery(ctx, this.ui);
    this.gun = new GunClub(ctx, this.ui);
    this.cairn = new Cairn(ctx, this.ui);
    this.hack = new Hackathon(ctx, this.ui);
    this.list = [this.archery, this.gun, this.cairn, this.hack];
    this.list.push(...recVenues(ctx, this.ui));
    this.materials = this.list.flatMap((c) => c.materials);
    this.heard = new Map();
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'interact') || e.repeat || isTyping(e) || ctx.state() !== 'play' || ctx.yields?.()) return;
      if (this.list.some((c) => c.press())) e.stopImmediatePropagation();
    });
    ctx.net?.on('clubscore', (d, id, peer) => this.remote(d, id, peer));
  }

  get prompt() {
    if (this.ctx.yields?.()) return '';
    for (const c of this.list) {
      const p = c.prompt;
      if (p) return p;
    }
    return '';
  }

  get busy() {
    return this.list.some((c) => c.loaned);
  }

  remote(d, id, peer) {
    const s = Number(d?.s);
    if (!peer || !Number.isFinite(s) || s <= 0) return;
    const now = performance.now();
    if (now - (this.heard.get(id) || 0) < 5000) return;
    this.heard.set(id, now);
    if (d.c === 'archery' && s <= 180) this.ctx.chat?.system(peer.name + ' shot ' + Math.round(s) + ' at the ' + ARCHERY.name);
    else if (d.c === 'gun' && s < 600000) this.ctx.chat?.system(peer.name + ' ran ' + GUNCLUB.stage + ' in ' + (s / 1000).toFixed(2) + ' s at the ' + GUNCLUB.name);
    else if (d.c === 'cairn' && s <= 1500) this.ctx.chat?.system(peer.name + ' repainted the Engineering Cairn for ' + Math.round(s) + ' points');
    else if (d.c === 'hack' && s <= 5000) this.ctx.chat?.system(peer.name + ' scored ' + Math.round(s) + ' at ICICS Hack Night');
  }

  update(dt) {
    for (const c of this.list) c.update(dt);
    this.ui.setHud(this.ctx.state() === 'play' ? this.list.map((c) => c.hud()).find(Boolean) || '' : '');
    this.ui.update(dt, this.ctx.camera);
  }
}
