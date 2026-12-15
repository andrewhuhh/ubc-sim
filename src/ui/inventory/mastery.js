import { armAttr, disarm } from '../kit/arm.js';
import { PATHS } from '../../activities/fishing/masterydata.js';
import { formatDuration, now } from '../../core/realtime.js';

export function masteryPage(root, send, back) {
  const page = document.createElement('section');
  page.className = 'rod-mastery';
  root.replaceChildren(page);
  let view, selected, pending, error, path = 'risk';
  const labels = { risk: 'Risk', comfort: 'Comfort', momentum: 'Momentum' };
  const draw = () => {
    page.innerHTML = '<button class="rod-return" data-back>‹ Predator Rig</button>';
    if (!view) {
      page.insertAdjacentHTML('beforeend', error || 'Loading…');
      return;
    }
    const { rank, xp, next, stack, rodPoints, resetAt } = view;
    const other = view.path && view.path !== path, learned = other ? 0 : rank;
    const steps = PATHS[path], skill = steps[selected], owned = selected < learned, final = selected === 2;
    const cost = final ? '2 account points' : '1 rod point';
    const need = other ? 'Reset ' + labels[view.path] + ' first' : selected > rank ? 'Learn ' + steps[selected - 1].name + ' first' : final ? stack.count < 2 && 'Need 2 account points' : !rodPoints && 'Need 1 rod point';
    const wait = resetAt - now();
    const button = (op, label, ask) => `<button class="ui-btn" data-op="${op}"${armAttr(ask)} ${pending ? 'disabled' : ''}>${label}</button>`;
    page.insertAdjacentHTML('beforeend', `
      <h2>Predator Rig · ${xp} XP</h2>
      <div class="rod-bank"><b>Rod points × ${rodPoints}</b><span>${next ? `Next at ${next} XP` : 'Max'}</span>
      <b>Account points × ${stack.count}</b><span>Bound</span></div>
      <div class="rod-paths">${Object.entries(labels).map(([id, label]) => `<button data-path="${id}" aria-pressed="${id === path}">${label}</button>`).join('')}</div>
      <div class="rod-steps">${steps.map((s, i) => `<button data-skill="${i}" aria-pressed="${i === selected}"><b>${s.name}</b><span>${i < learned ? i === 2 ? 'Equipped' : 'Owned' : other || i > rank ? 'Locked' : i === 2 ? 'Keystone' : 'Next'}</span></button>`).join('')}</div>
      <div role="status">${skill.effect}</div>
      ${owned ? '' : need ? `<b>${need}${selected > rank ? ' · ' + cost : ''}</b>` : button('learn', (rank ? 'Learn' : 'Choose ' + labels[path]) + ' · ' + cost, 'Spend ' + cost + '?')}
      ${error || ''}
      ${rank ? wait > 0 ? `Reset in ${formatDuration(wait, Math.ceil)}` : `<small>Free · Keep XP · Once every 7 days<br>Refund: ${Math.min(2, rank)} rod point${rank > 1 ? 's' : ''}${rank === 3 ? ' + 2 account points' : ''}</small>${button('reset', 'Reset ' + labels[view.path], 'Reset ' + labels[view.path] + '?')}` : ''}`);
  };
  async function run(op) {
    pending = true;
    draw();
    const r = await send(op, op === 'learn' ? { ...view, path } : view);
    if (!page.isConnected) return;
    pending = false;
    view = r.mastery;
    error = r.ok ? '' : view ? 'Could not apply. Check your points.' : 'Mastery unavailable';
    if (view) {
      path = view.path ?? path;
      selected = Math.min(view.rank, 2);
    }
    draw();
  }
  page.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    disarm();
    if (b.hasAttribute('data-back')) return back();
    if (pending) return;
    if (b.dataset.op) return run(b.dataset.op);
    if (b.dataset.path) {
      path = b.dataset.path;
      selected = path === view.path ? Math.min(view.rank, 2) : 0;
    } else selected = Number(b.dataset.skill);
    draw();
  };
  run('read');
}
