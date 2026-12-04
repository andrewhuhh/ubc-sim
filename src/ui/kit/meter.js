/** Power on a hold-to-power meter held for `t` seconds: it fills in `fill` seconds, runs back down, and repeats. */
export const pingPong = (t, fill) => 1 - Math.abs(((t / fill) % 2) - 1);

/**
 * The hold-to-power meter (a fishing cast, a basketball shot): a labelled bar filling 0 to 1 with an optional mark for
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
