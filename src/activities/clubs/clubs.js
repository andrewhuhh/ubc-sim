import { Archery } from './archery.js';
import { Cairn } from './cairn.js';
import { ARCHERY, CAIRN } from './clubdata.js';
import { recVenues } from '../rec/recvenues.js';
import { ClubUI, ClubSound, isTyping, ground } from '../kit/clubkit.js';
import { addEmitter } from '../../render/emitters.js';
import { bindings as K } from '../../core/bindings.js';
import { bodyAxis } from '../../core/interact.js';
import { Festival } from '../venues/festival.js';
import { venues } from '../venues/venues.js';
import { VENUES_OPEN } from '../venues/venuedata.js';

export class Clubs {
  constructor(ctx) {
    this.ctx = ctx;
    this.ui = new ClubUI();
    ctx.clubSound = new ClubSound(ctx.sound);
    this.archery = new Archery(ctx, this.ui);
    this.cairn = new Cairn(ctx, this.ui);
    this.list = [this.archery, this.cairn];
    for (const { at: [x, z] } of [CAIRN]) addEmitter({ x, y: ground(x, z) + 3.2, z, power: 0.9, range: 10, floor: ground(x, z), pool: 3, rank: 1.2 });
    this.list.push(...recVenues(ctx, this.ui));
    this.festival = new Festival(ctx);
    this.list.push(this.festival);
    if (VENUES_OPEN) this.list.push(...venues(ctx, this.ui));
    this.materials = this.list.flatMap((c) => c.materials);
    this.heard = new Map();
    addEventListener('keydown', (e) => {
      if (!K.is(e, 'interact') || e.repeat || isTyping(e) || ctx.state() !== 'play' || ctx.yields?.()) return;
      if (this.table && !this.festival.rail.canLeave(e)) return;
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

  get target() {
    if (this.ctx.yields?.()) return null;
    for (const c of this.list) {
      const prompt = c.prompt;
      if (!prompt) continue;
      const talk = c.cast?.nearest ?? c.crew?.near;
      const who = c.booth?.npc ?? (talk?.name && prompt.includes(talk.name) ? talk : null);
      const person = typeof who?.x === 'number' ? who : null;
      const at = person && bodyAxis(person);
      return { key: person ?? c, prompt, act: () => c.press(), person, x: at?.x, z: at?.z, counter: !!c.booth };
    }
    return null;
  }

  get table() {
    return this.festival.active;
  }

  get focus() {
    return this.festival.focus;
  }

  get playing() {
    return this.festival.playing;
  }

  get busy() {
    return this.list.some((c) => c.loaned);
  }

  /** The club activity the Leave activity action would end ({ name, go, button? }, ui/leave.js), or null. */
  get leaving() {
    for (const c of this.list) {
      const l = c.leaving;
      if (l) return l;
    }
    return null;
  }

  /** Whether a timed venue run is on (a stat-free competitive mode, player/statdata.js STAT_FREE). */
  get competitive() {
    return this.list.some((c) => c.competitive);
  }

  get indoors() {
    return !!this.archery.built && this.archery.inRoom(this.ctx.player.pos);
  }

  remote(d, id, peer) {
    const s = Number(d?.s);
    if (!peer || !Number.isFinite(s) || s <= 0) return;
    const now = performance.now();
    if (now - (this.heard.get(id) || 0) < 5000) return;
    this.heard.set(id, now);
    if (d.c === 'archery' && s <= 150) this.ctx.chat?.system(peer.name + ' shot ' + Math.round(s) + ' with ' + ARCHERY.name, true);
    else if (d.c === 'cairn' && s <= 1500) this.ctx.chat?.system(peer.name + ' repainted the Engineering Cairn for ' + Math.round(s) + ' points', true);
    else if (s < 100000) {
      const v = this.list.find((c) => c.V?.id === d.c);
      if (v) this.ctx.chat?.system(v.heard(peer.name, s), true);
    }
  }

  update(dt) {
    for (const c of this.list) c.update(dt);
    this.ui.setHud(this.ctx.state() === 'play' ? this.list.map((c) => c.hud()).find(Boolean) || '' : '');
    this.ui.update(dt, this.ctx.camera);
  }
}
