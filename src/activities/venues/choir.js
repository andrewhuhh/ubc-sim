import { Rhythm, clamp } from './rhythm.js';

// An open rehearsal conducted from the podium: the layout marks the podium ('podium', facing the choir), the choir
// director beside it ('coach'), the singers on the loft ('singer', each at their row's height, facing the stage), the
// banner ('sign') and the hall ('area'). The singers sway with the beat and lift their folders on each downbeat.

const BEAT = { B: [0, -0.7], L: [-0.6, -0.1], R: [0.6, -0.1], F: [0, 0.6] };
const CALLS = ['Breathe with them on the upbeat.', 'Clear downbeat, please.', 'Lovely line. Keep it moving.', 'Let the hall ring.'];

export class Choir extends Rhythm {
  constructor(ctx, ui, V) {
    super(ctx, ui, V, 44);
  }

  stand() {
    const S = this.site, V = this.V;
    this.lead = S.spot('coach') && this.add('coach', 0, { ...V.coach, seed: 13 });
    S.all('singer').forEach((_, i) => this.add('singer', i, { seed: 90 + i * 3, singer: true, lag: (i % 5) * 0.04 }));
  }

  pose(t) {
    const beat = t / this.groove.beat;
    for (const c of this.cast.people) {
      if (!c.singer) {
        c.pose[1] = 0;
        c.pose[2] = 0.1;
        c.pose[5] = Math.sin(this.time * 0.4) * 0.3;
        continue;
      }
      const b = beat - c.lag, down = clamp(1 - (b - Math.floor(b / 4) * 4) / 0.6, 0, 1);
      c.pose[1] = 0;
      c.pose[2] = 0.45 + down * 0.15;
      c.pose[5] = Math.sin(b * Math.PI * 0.5) * 0.12;
      c.y = c.y0 + down * 0.02;
    }
  }

  call(g) {
    if (this.lead) this.cast.speak(this.lead, CALLS[(g / 2) % CALLS.length | 0], 3000);
  }

  playerPose(p, r, t) {
    const k = clamp((t - r.at) / 0.25, 0, 1), [x, y] = BEAT[r.move] ?? [0, 0.3];
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1, hand = i ? 1 : 0.6;
      p['shX' + i] = -1.15 - y * hand * (1 - k * 0.3);
      p['shZ' + i] = sx * (0.35 + Math.max(0, sx * x) * hand * 0.8);
      p['elX' + i] = -0.5;
    }
  }
}
