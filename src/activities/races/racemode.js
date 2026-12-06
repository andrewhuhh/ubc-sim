// Fun mode during a race. At the countdown the race's mode (coursedata.js `fun`) is held: the player's own choice is
// kept aside, Fun mode is set to match without saving it, and every switch (the fun key, Settings, the onboarding
// toggle) is refused with a toast until they finish or leave or the race ends, when their own choice comes back.
// Every fun-mode switch outside races goes through set(); racing.js holds and releases.
export const LOCKED = 'Locked during race';
export const LOCKED_INDOORS = 'Locked indoors';

export class RaceMode {
  /** ctx: { settings, save(on) (setOption('fun', on)), sync() (redraws the Settings menu), toast } */
  constructor(ctx) {
    this.ctx = ctx;
    this.held = null;
    this.racing = false;
    this.inside = false;
  }

  get locked() {
    return this.racing || this.inside;
  }

  /** Whether Fun mode is on now. */
  get on() {
    return !!this.ctx.settings.fun;
  }

  /** A player's switch: false (with the toast) while a race or an interior holds the mode. */
  set(on) {
    if (this.locked) {
      this.ctx.toast?.(this.racing ? LOCKED : LOCKED_INDOORS, 1200);
      this.ctx.sync?.();
      return false;
    }
    this.ctx.save(!!on);
    return true;
  }

  /** Holds the race's mode, keeping the player's own choice the first time. */
  hold(fun) {
    const S = this.ctx.settings;
    this.held ??= { fun: !!S.fun };
    this.racing = true;
    S.fun = !!fun;
    this.ctx.sync?.();
  }

  /** Indoors Fun mode is off and locked; the player's own choice comes back on leaving (unless a race holds it). Call every frame. */
  indoors(inside) {
    inside = !!inside;
    if (inside === this.inside) return;
    this.inside = inside;
    if (inside) {
      const S = this.ctx.settings;
      this.held ??= { fun: !!S.fun };
      if (!this.racing) {
        S.fun = false;
        this.ctx.sync?.();
      }
    } else this.restore();
  }

  /** Gives the player's own choice back. */
  release() {
    this.racing = false;
    if (this.inside && this.held) {
      this.ctx.settings.fun = false;
      this.ctx.sync?.();
    } else this.restore();
  }

  restore() {
    if (!this.held || this.locked) return;
    const was = this.held.fun;
    this.held = null;
    this.ctx.save(was);
  }
}
