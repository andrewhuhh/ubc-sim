import { pushEsc, popEsc } from '../core/escape.js';
import { TOUCH } from '../core/quality.js';
import { bindings as K } from '../core/bindings.js';
import { prof, entries, counts, heap, report, summary, download } from '../core/diag.js';

const MODES = ['off', 'compact', 'full'];
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const kb = (b) => (b >= 1024 ? (b / 1024).toFixed(1) + ' kB' : Math.round(b) + ' B');
const big = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(0) + 'k' : String(n));

export class DevPanel {
  constructor({ renderer, scene, net, quality, world, system, toast, close }) {
    this.ctx = { renderer, scene, net, quality, world, system, toast, close };
    this.esc = () => { this.ctx.close(); };
    this.fps = document.getElementById('fps');
    this.el = null;
    this.mode = 0;
    this.textAt = this.fullAt = 0;
    this.graphAt = 0;
    this.netAt = 0;
    this.netWas = { in: 0, out: 0, inB: 0, outB: 0 };
    this.netRate = { in: 0, out: 0, inB: 0, outB: 0 };
  }

  get name() {
    return MODES[this.mode];
  }

  setMode(mode) {
    this.mode = Math.max(0, Math.min(2, mode | 0));
    this.fps.hidden = this.mode === 0;
    if (this.mode === 2) this.build();
    if (this.el) this.el.hidden = this.mode !== 2;
    if (this.mode === 2) pushEsc(this.esc);
    else popEsc(this.esc);
    prof.detail = this.mode === 2;
    this.ctx.net.stats.bytes = this.mode === 2;
    prof.takeSums();
    this.textAt = this.fullAt = this.netAt = 0;
  }

  build() {
    if (this.el) return;
    const el = document.createElement('div');
    el.id = 'devpanel';
    el.innerHTML = '<canvas width="300" height="70"></canvas><div class="dp-legend"></div><dl class="dp-grid"></dl><div class="dp-sys"></div><div class="dp-btns"><button type="button" class="ui-btn sm" data-act="export">Export log</button><button type="button" class="ui-btn sm" data-act="copy">Copy summary</button><button type="button" class="ui-btn sm" data-act="close">' + (!TOUCH && K.bound('fps').length ? K.hint('fps') : '') + 'Close</button></div>';
    el.addEventListener('click', (e) => {
      const act = e.target.closest('button')?.dataset.act;
      if (act === 'export') this.exportLog();
      if (act === 'copy') this.copySummary();
      if (act === 'close') this.ctx.close();
    });
    this.fps.after(el);
    this.el = el;
    this.canvas = el.querySelector('canvas');
    this.g = this.canvas.getContext('2d');
    this.legend = el.querySelector('.dp-legend');
    this.grid = el.querySelector('.dp-grid');
    this.sys = el.querySelector('.dp-sys');
  }

  exportLog() {
    const sys = this.ctx.system();
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    download('ubcsim-log-' + stamp + '.json', JSON.stringify(report(sys), null, 1));
    this.ctx.toast('Log saved to your downloads', 1600);
  }

  async copySummary() {
    const text = summary(this.ctx.system());
    try {
      await navigator.clipboard.writeText(text);
      this.ctx.toast('Summary copied', 1400);
    } catch {
      download('ubcsim-summary.txt', text);
      this.ctx.toast('Clipboard blocked, summary saved to downloads instead', 2200);
    }
  }

  update(now) {
    if (!this.mode) return;
    if (this.mode === 2 && now - this.graphAt > 200) {
      this.graphAt = now;
      this.graph();
    }
    if (now - this.textAt < 500) return;
    this.textAt = now;
    const q = this.ctx.quality;
    const s = prof.stats(1000);
    this.fps.textContent = Math.round(s.fps) + ' fps · ' + r1(s.p50) + ' ms · ' + Math.round(q.scale * 100) + '%' + (q.mode === 'auto' ? ' auto' : '') + (q.hz ? ' · ' + q.hz + ' Hz' : '');
    if (this.mode === 2 && now - this.fullAt >= 1000) {
      this.fullAt = now;
      this.text(now);
    }
  }

  graph() {
    const { g, canvas } = this;
    const W = canvas.width, H = canvas.height, top = 100;
    const w = prof.window(10000);
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.08)';
    g.fillRect(0, 0, W, H);
    const y = (ms) => H - (Math.min(ms, top) / top) * H;
    g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.lineWidth = 1;
    for (const ms of [16.7, 33.3]) {
      g.beginPath();
      g.moveTo(0, y(ms) + 0.5);
      g.lineTo(W, y(ms) + 0.5);
      g.stroke();
    }
    g.fillStyle = 'rgba(233,238,246,0.55)';
    g.font = '9px ui-monospace, monospace';
    g.fillText(top + ' ms', 3, 10);
    g.fillText('16.7', 3, y(16.7) - 2);
    g.strokeStyle = 'rgba(200,16,46,0.6)';
    g.beginPath();
    g.moveTo(0, y(prof.HITCH) + 0.5);
    g.lineTo(W, y(prof.HITCH) + 0.5);
    g.stroke();
    const n = w.length, step = W / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const v = w[i];
      g.fillStyle = v > prof.HITCH ? '#ff4d5e' : v > 33.4 ? '#f2a900' : '#7fd3a0';
      const x = Math.floor(i * step);
      g.fillRect(x, y(v), Math.max(1, Math.ceil(step)), H - y(v));
      if (v > prof.HITCH) g.fillRect(x, 0, Math.max(1, Math.ceil(step)), 3);
    }
    const s = prof.stats(10000);
    this.legend.textContent = 'p50 ' + r1(s.p50) + '  p95 ' + r1(s.p95) + '  max ' + r1(s.max) + ' ms  ·  ' + s.hitches + ' hitch' + (s.hitches === 1 ? '' : 'es') + ' >' + prof.HITCH + ' ms / 10 s';
  }

  text(now) {
    const { renderer, net, world } = this.ctx;
    const info = renderer.info;
    const st = net.stats;
    if (this.netAt) {
      const dt = (now - this.netAt) / 1000;
      for (const k of ['in', 'out', 'inB', 'outB']) this.netRate[k] = (st[k] - this.netWas[k]) / dt;
    }
    this.netAt = now;
    for (const k of ['in', 'out', 'inB', 'outB']) this.netWas[k] = st[k];
    const h = heap();
    let longs = 0, longMs = 0;
    for (let i = entries.length - 1; i >= 0 && now - entries[i].t < 10000; i--) {
      if (entries[i].kind === 'longtask') { longs++; longMs += parseFloat(entries[i].msg); }
    }
    const w = world();
    const R = this.netRate;
    const rows = [
      ['GPU', 'draws ' + info.render.calls + ' · tris ' + big(info.render.triangles) + ' · pts ' + big(info.render.points)],
      ['Memory', 'geo ' + info.memory.geometries + ' · tex ' + info.memory.textures + ' · programs ' + (info.programs?.length ?? '?') + ' (' + counts.shader + ' compiles)'],
      ['Heap', h ? h.used + ' / ' + h.limit + ' MB' : 'n/a in this browser'],
      ['Long tasks', longs + ' in 10 s (' + Math.round(longMs) + ' ms) · ' + counts.longtask + ' total'],
      ['Log', counts.hitch + ' hitches · ' + counts.error + ' errors · ' + counts.warn + ' warnings'],
      ['Net', net.status + ' · ' + net.peers.size + ' peer' + (net.peers.size === 1 ? '' : 's')],
      ['', 'in ' + Math.round(R.in) + '/s ' + kb(R.inB) + '/s · out ' + Math.round(R.out) + '/s ' + kb(R.outB) + '/s'],
      ['World', 'crowd ' + w.crowd + ' · visitors ' + w.visitors + ' · dogs ' + w.dogs + ' · wildlife ' + w.wildlife],
      ['', 'vehicles ' + w.vehiclesShown + ' shown / ' + w.vehicles + ' · ' + w.driven + ' driven · ' + w.remote + ' remote'],
      ['Version', w.version],
    ];
    this.grid.innerHTML = rows.map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('');
    const sums = prof.takeSums().slice(0, 12);
    this.sys.innerHTML = '<b>Systems, avg ms/frame</b>' + sums.map(([k, v]) => '<span><i>' + k + '</i>' + v.toFixed(2) + '</span>').join('');
  }
}
