import { ITEMS, needsReload, resolveQuality } from '../core/quality.js';

const LABELS = { scale: 'Render scale', aa: 'Anti-aliasing', shadows: 'Shadows', post: 'Painterly effects', lights: 'Lights', view: 'View distance', grass: 'Grass', crowd: 'Crowds', traffic: 'Traffic', decor: 'Decoration' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const optionLabel = (key, v) => (key === 'scale' && v !== 'auto' ? v + '%' : cap(v));

/** Settings → Display → Graphics: the preset, the benchmark and the Advanced items. Every change goes through `change`. */
export class GraphicsPanel {
  constructor({ preset, bench, advanced, toggle, reload, change, run, restart }) {
    Object.assign(this, { preset, bench, advanced, reload, change, run, restart });
    toggle.addEventListener('change', () => { advanced.hidden = !toggle.checked; });
    this.selects = {};
    for (const [key, item] of Object.entries(ITEMS)) {
      const row = document.createElement('label');
      row.className = 'ui-row';
      row.innerHTML = '<span>' + LABELS[key] + (item.reload ? ' <small>On reload</small>' : '') + '</span><select class="ui-select"></select>';
      const sel = row.querySelector('select');
      sel.innerHTML = item.options.map((v) => '<option value="' + v + '">' + optionLabel(key, v) + '</option>').join('');
      sel.addEventListener('change', () => this.change({ ...this.save, over: { ...this.save.over, [key]: sel.value } }));
      this.selects[key] = sel;
      advanced.append(row);
    }
    preset.addEventListener('change', () => this.change({ ...this.save, preset: preset.value, over: {} }));
    bench.button.addEventListener('click', () => this.run());
    reload.button.addEventListener('click', () => this.restart());
  }

  sync(save, running = false) {
    this.save = save;
    const auto = this.preset.querySelector('option[value="auto"]');
    const q = resolveQuality(save);
    auto.textContent = save.preset === 'auto' ? 'Auto (' + cap(q.tier) + ')' : 'Auto';
    this.preset.value = save.preset;
    for (const [key, sel] of Object.entries(this.selects)) sel.value = save.over[key] ?? ITEMS[key].value(q);
    this.bench.value.textContent = save.bench ? cap(save.bench.tier) + ' · ' + save.bench.ms + ' ms' : '';
    this.bench.button.disabled = running;
    this.bench.button.textContent = running ? 'Running…' : save.bench ? 'Run again' : 'Run';
    this.reload.row.hidden = !needsReload(save);
  }
}
