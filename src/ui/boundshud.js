// The out-of-bounds count (world/bounds.js): the alert word over the big number in the HUD's centre, the kit's
// .ui-count (the ball fight's out-of-zone count is the same piece), and an edge vignette that deepens over the count.
// Built once at boot; nothing loads or compiles when it shows.
export class BoundsHud {
  constructor(hud) {
    this.el = document.createElement('div');
    this.el.id = 'bounds-out';
    this.el.className = 'ui-hudtext ui-count ui-crit';
    this.el.hidden = true;
    this.el.innerHTML = '<span>Out of bounds</span><b></b><small>Turn back</small>';
    this.n = this.el.querySelector('b');
    this.edge = document.createElement('div');
    this.edge.id = 'bounds-edge';
    this.edge.hidden = true;
    hud.append(this.edge, this.el);
    this.left = -1;
  }

  /** left: whole seconds to go; share: how far through the count (0 to 1), which the vignette follows. */
  show(left, share) {
    this.edge.hidden = this.el.hidden = false;
    this.edge.style.setProperty('--bounds-share', share.toFixed(2));
    if (left === this.left) return;
    this.left = left;
    this.n.textContent = left || '';
    this.n.classList.remove('tick');
    void this.n.offsetWidth;
    this.n.classList.add('tick');
  }

  hide() {
    this.edge.hidden = this.el.hidden = true;
    this.left = -1;
  }
}
