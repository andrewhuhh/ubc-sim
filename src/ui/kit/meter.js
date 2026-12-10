/** Power on a hold-to-power meter held for `t` seconds: it fills in `fill` seconds, runs back down, and repeats. */
export const pingPong = (t, fill) => 1 - Math.abs(((t / fill) % 2) - 1);

/**
 * The hold-to-power meter (a fishing cast): a labelled bar filling 0 to 1 with an optional mark for
 * the best release, `{ at, tol }` as the mark's centre and half-width. It reads hot while the power is on the mark.
 */
export class PowerMeter {
  constructor(parent, id, label) {
    const el = (this.el = document.createElement('div'));
    el.id = id;
    el.className = 'power-meter';
    el.hidden = true;
    el.innerHTML = '<span></span><div><b></b><i></i></div>';
    el.querySelector('span').textContent = label;
    this.bar = el.querySelector('i');
    this.mark = el.querySelector('b');
    parent.append(el);
  }

  show(power, mark) {
    this.el.hidden = false;
    this.bar.style.width = (power * 100).toFixed(1) + '%';
    this.mark.hidden = !mark;
    if (mark) Object.assign(this.mark.style, { left: ((mark.at - mark.tol) * 100).toFixed(1) + '%', width: (mark.tol * 200).toFixed(1) + '%' });
    this.el.classList.toggle('hot', !!mark && Math.abs(power - mark.at) <= mark.tol);
  }

  hide() {
    this.el.hidden = true;
  }
}

/**
 * The free-spool drop meter (activities/fishing/depth.js spoolOf): the cast pill with the depth out as its fill, a red
 * tick where the hold running (or the next) overruns, the lighter `reach` the drift still leaves, and the label as the
 * depth. `state` is '' or 'hot' (near the tick), 'set' (the mark reached) or 'bad' (tangled).
 */
export class SpoolMeter extends PowerMeter {
  constructor(parent, id, label) {
    super(parent, id, label);
    this.el.classList.add('spool-meter');
    this.label = this.el.querySelector('span');
    this.reach = document.createElement('s');
    this.tick = document.createElement('u');
    this.bar.before(this.reach);
    this.bar.after(this.tick);
  }

  paint({ v, tick = null, reach = null, mark = null, label, state = '' }) {
    this.show(v, mark);
    this.label.textContent = label;
    this.el.classList.toggle('num', /\d/.test(label));
    this.tick.hidden = tick == null;
    if (tick != null) this.tick.style.left = (tick * 100).toFixed(1) + '%';
    this.reach.hidden = reach == null;
    if (reach != null) this.reach.style.width = (reach * 100).toFixed(1) + '%';
    for (const k of ['hot', 'set', 'bad']) this.el.classList.toggle(k, state === k);
  }
}
