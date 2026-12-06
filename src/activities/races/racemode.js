// Fun mode during a race. At the countdown the race's mode (coursedata.js `fun`) is held: the player's own choice is
// kept aside, Fun mode is set to match without saving it, and every switch (the fun key, Settings, the onboarding
// toggle) is refused with a toast until they finish or leave or the race ends, when their own choice comes back.
// Every fun-mode switch outside races goes through set(); racing.js holds and releases.
export const LOCKED = 'Locked during race';

export class RaceMode {
  /** ctx: { settings, save(on) (setOption('fun', on)), sync() (redraws the Settings menu), toast } */
  constructor(ctx) {
    this.ctx = ctx;
    this.held = null;
  }

  get locked() {
    return this.held != null;
  }

  /** Whether Fun mode is on now. */
  get on() {
    return !!this.ctx.settings.fun;
  }

  /** A player's switch: false (with the toast) while a race holds the mode. */
  set(on) {
    if (this.locked) {
      this.ctx.toast?.(LOCKED, 1200);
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
    S.fun = !!fun;
    this.ctx.sync?.();
  }

  /** Gives the player's own choice back. */
  release() {
    if (!this.held) return;
    const was = this.held.fun;
    this.held = null;
    this.ctx.save(was);
  }
}
