import { armAttr, disarm } from '../kit/arm.js';
import { PATHS } from '../../activities/fishing/masterydata.js';
import { formatDuration, now } from '../../core/realtime.js';
import { glyph, nodeArt, rod, scene, sky } from './masteryart.js';
import { TOUCH } from '../../core/quality.js';
const key = (text) => (TOUCH ? '' : `<kbd class="ui-key xs">${text}</kbd>`);
const labels = ['Risk', 'Comfort', 'Momentum'],
  keys = Object.keys(PATHS);
const pos = {
  root: [50, 85],
  labels: [
    [14, 12],
    [50, 2.8],
    [84, 12],
  ],
  steps: [
    [25, 66],
    [17, 46],
    [14, 26.5],
    [50, 59],
    [50, 38],
    [50, 17],
    [75, 66],
    [83, 46],
    [86, 26.5],
  ],
};
const place = ([x, y]) => `left:${x}%;top:${y}%`;
function connector([x, y], [tx, ty], k, state) {
  const mx = (x + tx) / 2,
    my = (y + ty) / 2;
  return `<g class="mt-${keys[k]} mt-${state}"><path vector-effect="non-scaling-stroke" d="M${x} ${y}L${tx} ${ty}"/><path class="mt-stop" vector-effect="non-scaling-stroke" d="M${mx - 1} ${my}L${mx} ${my - 1} ${mx + 1} ${my} ${mx} ${my + 1}Z"/></g>`;
}
export function masteryPage(root, send, back) {
  const page = document.createElement('section');
  page.className = 'rod-mastery mt';
  page.setAttribute('aria-label', 'Predator Rig mastery');
  root.replaceChildren(page);
  let view,
    selected = null,
    reset = false,
    pending = false,
    error = '';
  const status = (n) => {
    const k = Math.floor(n / 3),
      r = n % 3;
    if (view.path && view.path !== keys[k]) return 'other';
    return r < view.rank ? 'owned' : r === view.rank ? ((r === 2 ? view.stack.count < 2 : !view.rodPoints) ? 'short' : 'ready') : 'locked';
  };
  function tree() {
    let lines = '',
      nodes = '';
    for (const [n, p] of pos.steps.entries()) {
      const k = Math.floor(n / 3),
        i = n % 3,
        id = keys[k],
        skill = PATHS[id][i],
        state = status(n);
      const meaning = { owned: i === 2 ? 'Equipped' : 'Owned', ready: 'Next', other: 'Other path', locked: 'Locked', short: 'Not enough points' }[state];
      lines += connector(i ? pos.steps[n - 1] : pos.root, p, k, state);
      nodes += `<button type="button" class="mt-node mt-${id} mt-${state} ${i === 2 ? 'mt-key' : ''}" style="${place(p)}" data-n="${n}" aria-keyshortcuts="${n + 1}" aria-label="${labels[k]}: ${skill.name}, ${meaning}" aria-pressed="${selected === n && !reset}" ${pending ? 'disabled' : ''}>${nodeArt(n, state === 'short' ? 'locked' : state)}${key(n + 1)}</button>`;
    }
    return `<div class="mt-tree">${sky()}
      <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" class="mt-lines">${lines}</svg>
      <div class="mt-hub" style="${place(pos.root)}">${rod()}</div>
      ${labels.map((v, k) => `<div class="mt-label mt-${keys[k]}" style="${place(pos.labels[k])}">${v}</div>`).join('')}
      ${nodes}</div>`;
  }
  function detail() {
    const { rank, path, stack, rodPoints, resetAt } = view;
    const active = labels[keys.indexOf(path)];
    const remaining = resetAt - now();
    const btn = (op, text) =>
      `<div class="mt-action"><button type="button" class="mt-cta ui-btn" aria-keyshortcuts="Enter" data-op="${op}" data-choice="${op === 'reset' ? path : selected}"${armAttr('Click to confirm')} ${pending ? 'disabled' : ''}>${pending ? 'Saving…' : text}</button>${key('Enter')}</div>`;
    const top = (title, label) =>
      `<div class="mt-title"><b>${title}</b><span>${label}</span><button type="button" aria-label="Close details" data-clear>${key('X')}${glyph('close')}</button></div>`;
    if (error) return `${top('Not saved', '')}<p>${error}</p>`;
    if (reset) {
      return `${top('Reset ' + active, 'Free')}<p>Refund ${Math.min(rank, 2)} rod point${rank > 1 ? 's' : ''}${rank === 3 ? ' + 2 account points' : ''}. Keep XP.</p><small>Once every 7 days on this rod.</small>${btn('reset', 'Reset path')}`;
    }
    if (selected === null) return scene();
    const k = Math.floor(selected / 3),
      i = selected % 3,
      state = status(selected),
      steps = PATHS[keys[k]],
      skill = steps[i],
      final = i === 2;
    const cost = final ? '2 account points' : '1 rod point';
    const need =
      state === 'other'
        ? `Reset ${active} first`
        : state === 'locked'
          ? `Learn ${steps[i - 1].name} first`
          : final
            ? stack.count < 2 && 'Need 2 account points'
            : !rodPoints && 'Need 1 rod point';
    const caption = state === 'owned' ? (final ? 'Equipped' : 'Owned') : final ? 'Keystone' : labels[k];
    const action = rank ? (final ? 'Learn & equip' : 'Learn') : 'Choose ' + labels[k];
    const note = rank ? '' : remaining > 0 ? ` · Locks other paths for ${formatDuration(remaining, Math.ceil)}` : ' · Locks other paths until reset';
    let control = '';
    if (state !== 'owned')
      control = need
        ? `<small class="mt-need">${need}${state === 'locked' || state === 'other' ? ' · ' + cost : ''}</small>`
        : `<small>${action} · ${cost}${note}</small>${btn('learn', action)}`;
    return `${top(skill.name, caption)}<p>${skill.effect}</p>${control}`;
  }
  function draw(focus) {
    const { rank, xp, next, resetAt, stack, rodPoints } = view;
    const wait = resetAt - now();
    page.innerHTML = `<div class="mt-header">
      <div class="mt-top"><button type="button" data-back>${key('Esc')}${glyph('back')} Predator Rig</button>${rank ? (wait > 0 ? `<span>Reset in ${formatDuration(wait, Math.ceil)}</span>` : `<button type="button" data-review ${pending ? 'disabled' : ''}>${glyph('reset')}Reset${key('R')}</button>`) : ''}</div>
      <div class="mt-main"><strong>Rod mastery</strong><span>${xp} ${next ? `/ ${next}` : '· Max'} XP</span></div>
      <div class="mt-track"><div style="width:${next ? (100 * xp) / next : 100}%"></div></div>
      <div class="mt-stats"><span>${glyph('rod')}Rod points <b>${rodPoints}</b></span><span>${glyph('account')}Account points <b>${stack.count}</b></span></div>
    </div>${tree()}<div class="mt-detail" role="status">${detail()}</div>`;
    if (focus) page.querySelector(focus)?.focus({ preventScroll: true });
  }
  async function run(op) {
    const target = op === 'read' ? null : op === 'reset' ? view : { ...view, path: keys[Math.floor(selected / 3)] };
    pending = true;
    if (view) draw();
    const r = await send(op, target);
    if (!page.isConnected) return;
    pending = false;
    view = r.mastery;
    reset = false;
    error = r.ok ? '' : view ? 'Check your tree and try again.' : 'Mastery unavailable';
    if (!view) {
      page.innerHTML = `<button type="button" data-back>${key('Esc')} ‹ Predator Rig</button><p>${error}</p>`;
      return;
    }
    selected = view.rank ? keys.indexOf(view.path) * 3 + Math.min(view.rank, 2) : null;
    draw(op === 'read' ? null : error ? '[data-clear]' : selected === null ? '[data-back]' : `[data-n="${selected}"]`);
  }
  page.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    disarm();
    if (b.hasAttribute('data-back')) return back();
    if (pending) return;
    if (b.dataset.op) return run(b.dataset.op);
    const prev = selected;
    error = '';
    if (b.hasAttribute('data-review')) {
      reset = !reset;
      return draw(reset ? '[data-op]' : '[data-review]');
    }
    reset = false;
    selected = b.hasAttribute('data-n') ? +b.dataset.n : null;
    draw(`[data-n="${selected ?? prev ?? 0}"]`);
  };
  function onKey(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.target?.closest?.('input, textarea, select, [contenteditable]')) return false;
    if (e.repeat) return true;
    if (e.key === 'Tab') {
      const buttons = [...page.querySelectorAll('button:enabled')];
      const i = buttons.indexOf(e.target);
      buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
      return true;
    }
    if (pending) return true;
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
    const shortcut = digit ? `[data-n="${digit - 1}"]` : { KeyR: '[data-review]', KeyX: '[data-clear]' }[e.code];
    if (shortcut) {
      page.querySelector(shortcut)?.click();
      return true;
    }
    const n = e.target?.dataset?.n;
    if (e.key === 'Enter') {
      const focus = page.contains(e.target) && e.target.closest('button');
      const button = focus && (n == null || +n !== selected) ? focus : page.querySelector('[data-op]');
      button?.click();
      return true;
    }
    const delta = { ArrowUp: 1, ArrowDown: -1, ArrowRight: 3, ArrowLeft: -3 }[e.key];
    if (delta) {
      page.querySelector(`[data-n="${n == null ? (selected ?? 0) : (+n + delta + 9) % 9}"]`)?.click();
      return true;
    }
    return false;
  }
  page.textContent = 'Loading…';
  run('read');
  return onKey;
}
