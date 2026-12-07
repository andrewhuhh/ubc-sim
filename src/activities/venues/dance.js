import { Rhythm, ease, clamp } from './rhythm.js';
import { pick } from '../kit/socialkit.js';

// A dance class on a floor whose layout marks the venue's spots: the player's tape mark ('floor', facing the mirror),
// the instructor ('coach'), the class ('dancer', each facing the mirror), the club's sign-up table ('desk'), the banner
// ('sign') and the floor's extent ('area', tag.rect in the interior's frame).

const COUNTS = ['Two, three, cha-cha-cha!', 'Rock it, back, cha-cha-cha!', 'And two, three, cha-cha-cha!', 'Side, together, side!'];

export class DanceFloor extends Rhythm {
  stand() {
    const S = this.site, V = this.V;
    this.lead = S.spot('coach') && this.add('coach', 0, { ...V.coach, seed: 5, coach: true });
    S.all('dancer').forEach((_, i) => {
      const [name, lines] = V.dancers[i] || [];
      this.add('dancer', i, { name, role: name ? 'Dance Club' : null, lines, seed: 11 + i * 7, dancer: true, lag: (i % 3) * 0.02 });
    });
    if (S.spot('desk')) this.add('desk', 0, { ...V.desk, seed: 77 });
  }

  /** Where the routine has a dancer at time t: the last step, how long ago, and the body's offset from the mark. */
  state(t) {
    const g = Math.floor(t / this.bar), L = this.V.loop.length, start = Math.floor(g / L) * L;
    let fwd = 0, lat = 0, m = null, at = 0, prev = { fwd: 0, lat: 0 };
    for (let b = start - 1; b <= g; b++) {
      for (const n of this.noteTimes(b, this.V.loop)) {
        if (n.t > t || n.t < start * this.bar) continue;
        prev = { fwd, lat };
        if (n.m === 'F') fwd = 0.22;
        else if (n.m === 'B') fwd = -0.22;
        else { fwd = 0; lat += n.m === 'L' ? 0.14 : -0.14; }
        m = n.m;
        at = n.t;
      }
    }
    const k = ease(clamp((t - at) / 0.16, 0, 1));
    return { m, since: t - at, fwd: prev.fwd + (fwd - prev.fwd) * k, lat: prev.lat + (lat - prev.lat) * k };
  }

  step(c, st, t) {
    const beat = t / this.groove.beat, step = clamp(1 - st.since / 0.3, 0, 1);
    const fy = Math.sin(c.yaw), fx = Math.cos(c.yaw);
    c.s = c.s0 + fy * st.fwd + fx * st.lat;
    c.t = c.t0 + fx * st.fwd - fy * st.lat;
    c.pose[0] = st.m === 'L' || st.m === 'F' ? step * 1.4 : -step * 1.4;
    c.pose[1] = 0.12 + step * 0.35;
    c.pose[2] = 0.55 + 0.2 * Math.sin(beat * Math.PI);
    c.pose[4] = st.m && st.since < 0.35 && (st.m === 'L' || st.m === 'R') ? 0.55 : 0;
    c.pose[5] = Math.sin(beat * Math.PI) * 0.25;
    c.y = c.y0 + Math.abs(Math.sin(beat * Math.PI)) * 0.03;
  }

  pose(t) {
    const st = this.state(t);
    for (const c of this.cast.people) {
      if (c.dancer) this.step(c, this.state(t - c.lag), t);
      else if (c.coach) this.step(c, st, t);
      else { c.pose[1] = 0; c.pose[2] = 0.1; c.pose[5] = Math.sin(this.time * 0.4) * 0.3; }
    }
  }

  call(g) {
    if (this.lead) this.cast.speak(this.lead, this.run ? pick(COUNTS) : this.V.loop[(g + 1) % this.V.loop.length].name + '! ' + pick(COUNTS), 3000);
  }

  moved(r, m) {
    r.lat += m === 'L' ? 0.12 : m === 'R' ? -0.12 : 0;
  }

  drift(r, t) {
    const { avatar } = this.ctx;
    if (!avatar) return;
    const h = this.ctx.player.heading, k = ease(clamp((t - r.at) / 0.16, 0, 1));
    const fwd = r.move === 'F' ? 0.2 : r.move === 'B' ? -0.2 : 0;
    avatar.root.rotation.y = h;
    avatar.root.position.x += Math.sin(h) * fwd * (1 - k * 0.4) + Math.cos(h) * r.lat;
    avatar.root.position.z += Math.cos(h) * fwd * (1 - k * 0.4) - Math.sin(h) * r.lat;
  }

  playerPose(p, r, t) {
    const sway = Math.sin((t / this.groove.beat) * Math.PI), k = clamp(1 - (t - r.at) / 0.35, 0, 1);
    p.hipRoll = 0.1 * sway;
    p.hipYaw = 0.12 * sway;
    p.hipY = -0.03 - 0.02 * Math.abs(sway);
    p.spZ = -0.05 * sway;
    p.hdY = 0.15 * sway;
    for (let i = 0; i < 2; i++) {
      const sx = i ? 1 : -1;
      p['shX' + i] = -0.35;
      p['shZ' + i] = sx * (0.85 + 0.15 * sway);
      p['elX' + i] = -0.7;
      p['thX' + i] = 0;
      p['thZ' + i] = 0;
      p['kn' + i] = 0.08;
      p['ft' + i] = 0;
    }
    if (r.move === 'F') { p.thX1 = -0.5 * k; p.kn1 = 0.15 * k; }
    if (r.move === 'B') { p.thX0 = 0.45 * k; p.kn0 = 0.35 * k; }
    if (r.move === 'L') { p.thZ1 = 0.32 * k; p.shZ1 += 0.6 * k; }
    if (r.move === 'R') { p.thZ0 = -0.32 * k; p.shZ0 -= 0.6 * k; }
  }
}
