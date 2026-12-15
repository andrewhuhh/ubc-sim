import { armAttr, disarm } from '../kit/arm.js';
import { DRAW } from '../../activities/fishing/masterydata.js';
import { formatDuration, now } from '../../core/realtime.js';

export function masteryPage(root, send, back) {
  const page = document.createElement('section');
  page.className = 'rod-mastery';
  root.replaceChildren(page);
  let view, selected, pending, error;
  const draw = () => {
    page.innerHTML = '<button class="rod-return" data-back>‹ Predator Rig</button>';
    if (!view) {
      page.insertAdjacentHTML('beforeend', error || 'Loading…');
      return;
    }
    const { rank, xp, next, stack, rodPoints, resetAt } = view;
    const skill = DRAW[selected], owned = selected < rank, final = selected === 2;
    const cost = final ? '2 account points' : '1 rod point';
    const need = selected > rank ? 'Learn ' + DRAW[selected - 1].name + ' first' : final ? stack.count < 2 && 'Need 2 account points' : !rodPoints && 'Need 1 rod point';
    const wait = resetAt - now();
    const button = (op, label, ask) => `<button class="ui-btn" data-op="${op}"${armAttr(ask)} ${pending ? 'disabled' : ''}>${label}</button>`;
    page.insertAdjacentHTML('beforeend', `
      <h2>Predator Rig · ${xp} XP</h2>
      <div class="rod-bank"><b>Rod points × ${rodPoints}</b><span>${next ? `Next at ${next} XP` : 'Max'}</span>
      <b>Account points × ${stack.count}</b><span>Bound</span></div>
      <strong>Draw</strong>
      <div class="rod-steps">${DRAW.map((s, i) => `<button data-skill="${i}" aria-pressed="${i === selected}"><b>${s.name}</b><span>${i < rank ? i === 2 ? 'Equipped' : 'Owned' : i > rank ? 'Locked' : i === 2 ? 'Keystone' : 'Next'}</span></button>`).join('')}</div>
      <div role="status">${skill.effect}</div>
      ${owned ? '' : need ? `<b>${need}${selected > rank ? ' · ' + cost : ''}</b>` : button('learn', 'Learn · ' + cost, 'Spend ' + cost + '?')}
      ${error || ''}
      ${rank ? wait > 0 ? `Reset in ${formatDuration(wait, Math.ceil)}` : `<small>Clear Draw · Keep XP · Free every 7 days<br>Refund: ${Math.min(2, rank)} rod point${rank > 1 ? 's' : ''}${rank === 3 ? ' + 2 account points' : ''}</small>${button('reset', 'Reset rod', 'Reset Draw?')}` : ''}`);
  };
  async function run(op) {
    pending = true;
    draw();
    const r = await send(op, view);
    if (!page.isConnected) return;
    pending = false;
    view = r.mastery;
    error = r.ok ? '' : view ? 'Could not apply. Check your points.' : 'Mastery unavailable';
    if (view) selected = Math.min(view.rank, 2);
    draw();
  }
  page.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    disarm();
    if (b.hasAttribute('data-back')) return back();
    if (pending) return;
    if (b.dataset.op) return run(b.dataset.op);
    selected = Number(b.dataset.skill);
    draw();
  };
  run('read');
}
