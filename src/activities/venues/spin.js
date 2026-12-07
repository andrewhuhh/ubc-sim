import { Rhythm, clamp } from './rhythm.js';

// A spin class led from the front bike: the layout marks the instructor's bike ('bike', facing the class), the
// instructor beside it ('coach'), the riders ('rider', each on a bike facing the front), the banner ('sign') and the
// studio ('area'). Everyone pedals out of the saddle on the player's beat.

const LIFT = 0.2;
const CALLS = { 'Seated climb': 'Climb! Heavy legs, steady beat.', 'Sprint!': 'Sprint! Double time!', Recover: 'Recover. Breathe.', Jumps: 'Jumps! Up, up, and down.' };

export class SpinClass extends Rhythm {
  constructor(ctx, ui, V) {
    super(ctx, ui, V, 16);
  }

  stand() {
    const S = this.site, V = this.V;
    this.lead = S.spot('coach') && this.add('coach', 0, { ...V.coach, seed: 9 });
    S.all('rider').forEach((_, i) => {
      const [name, lines] = V.riders[i] || [];
      this.add('rider', i, { name, role: name ? 'Riding' : null, lines, seed: 40 + i * 5, rider: true, lag: (i % 4) * 0.05 });
    });
  }

  /** Pedal strokes per beat in the bar the class is on at t (the player's routine when leading, else a steady climb). */
  cadence(t) {
    const r = this.run;
    if (!r) return 1;
    const g = Math.floor(t / this.bar), bar = r.loop[(((g - r.g) % r.loop.length) + r.loop.length) % r.loop.length];
    return bar.m.length / 4;
  }

  pose(t) {
    const beat = t / this.groove.beat, k = this.cadence(t);
    for (const c of this.cast.people) {
      if (!c.rider) {
        c.pose[1] = 0;
        c.pose[2] = 0.2 + Math.max(0, Math.sin(this.time * 0.9)) * 0.5;
        c.pose[5] = Math.sin(this.time * 0.5) * 0.4;
        continue;
      }
      const ph = (beat - c.lag) * Math.PI * k;
      c.pose[0] = ph;
      c.pose[1] = 0.3;
      c.pose[2] = 0;
      c.pose[3] = 0.5;
      c.pose[5] = 0;
      c.y = c.y0 + LIFT + Math.abs(Math.sin(ph)) * 0.05;
    }
  }

  call(g) {
    if (!this.lead) return;
    const r = this.run, bar = r ? r.loop[(((g + 1 - r.g) % r.loop.length) + r.loop.length) % r.loop.length] : null;
    this.cast.speak(this.lead, bar ? CALLS[bar.name] : 'Warm up, nice and easy.', 3000);
  }

  drift() {
    const { avatar } = this.ctx;
    if (avatar) avatar.root.position.y += LIFT;
  }

  playerPose(p, r, t) {
    const k = clamp(1 - (t - r.at) / 0.3, 0, 1), left = r.move !== 'R' ? 1 : -1;
    p.hipY = -0.08;
    p.spX = 0.35;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, down = (i ? -left : left) > 0 ? k : 1 - k;
      p['shX' + i] = -1.0;
      p['shZ' + i] = sx * 0.15;
      p['elX' + i] = -0.4;
      p['thX' + i] = -0.25 - 0.75 * (1 - down);
      p['kn' + i] = 0.25 + 1.1 * (1 - down);
      p['thZ' + i] = 0;
      p['ft' + i] = 0;
    }
  }
}
