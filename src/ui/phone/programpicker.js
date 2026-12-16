import { DEGREE, FACULTY, PROGRAM, programLabel } from '../../player/campusidentity.js';

const fold = (s) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').trim();
const empty = { id: '', label: 'Not shown', text: 'not shown', name: 'not shown', aliases: [] };
const choices = [empty, ...Object.values(PROGRAM).map((p) => {
  const degree = DEGREE[p.degreeId];
  const faculties = p.facultyIds.map((id) => FACULTY[id]).flatMap((f) => f ? [f.name, f.short] : []);
  return { id: p.id, label: programLabel(p), name: fold(p.name), aliases: p.aliases.map(fold), text: fold([p.name, degree?.name, degree?.short, ...faculties, ...p.aliases].join(' ')) };
})];
const PAGE = 24;
let serial = 0;
export function mountProgramPicker(root) {
  const field = root.querySelector('.program-field');
  if (!field || field.dataset.mounted) return;
  field.dataset.mounted = '1';
  const input = field.querySelector('input'), list = field.querySelector('[role=listbox]'), status = field.querySelector('[role=status]');
  const id = list.id = 'campus-programs-' + ++serial;
  input.setAttribute('aria-controls', id);
  input.id = id + '-input';
  field.querySelector('label').htmlFor = input.id;
  let open = false, results = choices, active = -1, limit;
  const selected = () => PROGRAM[field.dataset.value];
  const close = () => {
    open = false;
    list.hidden = true;
    status.textContent = '';
    input.value = selected() ? programLabel(selected()) : '';
    input.placeholder = 'Not shown';
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  function paint() {
    list.replaceChildren(...results.slice(0, limit).map((row, i) => {
      const el = document.createElement('div');
      el.id = id + '-' + i;
      el.dataset.i = i;
      el.setAttribute('role', 'option');
      el.setAttribute('aria-selected', String(row.id === field.dataset.value));
      el.classList.toggle('active', active === i);
      el.textContent = row.label;
      return el;
    }));
    if (active < 0) input.removeAttribute('aria-activedescendant');
    else input.setAttribute('aria-activedescendant', id + '-' + active);
  }
  const filter = () => {
    const q = fold(input.value), words = q.split(/\s+/).filter(Boolean);
    const rank = (r) => r.name === q || r.aliases.includes(q) ? 0 : r.name.startsWith(q) ? 1 : r.name.includes(q) ? 2 : 3;
    results = words.length ? choices.filter((r) => words.every((w) => r.text.includes(w))).sort((a, b) => rank(a) - rank(b)) : choices;
    active = words.length && results.length ? 0 : -1;
    limit = PAGE;
    paint();
    list.scrollTop = 0;
    status.textContent = results.length ? '' : 'No matching programs';
  };
  const show = () => {
    if (open || input.disabled) return;
    open = true;
    input.value = '';
    input.placeholder = 'Search programs';
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    filter();
    input.scrollIntoView({ block: 'nearest' });
  };
  const choose = (i) => {
    if (!results[i]) return;
    field.dataset.value = results[i].id;
    close();
    input.select();
    field.dispatchEvent(new Event('change', { bubbles: true }));
  };
  close();
  input.addEventListener('focus', show);
  input.addEventListener('click', show);
  input.addEventListener('blur', close);
  input.addEventListener('input', () => {
    if (!open) {
      const query = input.value;
      show();
      input.value = query;
    }
    filter();
  });
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (!['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Enter' && e.repeat) return;
    if (e.key === 'Escape') return close();
    show();
    if (e.key === 'Enter') return choose(active);
    active = Math.min(results.length - 1, Math.max(0, active + (e.key === 'ArrowDown' ? 1 : -1)));
    if (active >= limit) limit += PAGE;
    paint();
    list.children[active]?.scrollIntoView({ block: 'nearest' });
  });
  list.addEventListener('pointerdown', (e) => e.preventDefault());
  list.addEventListener('click', (e) => {
    const opt = e.target.closest('[role=option]');
    if (opt) choose(+opt.dataset.i);
  });
  list.addEventListener('scroll', () => {
    if (open && limit < results.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 8) {
      limit += PAGE;
      paint();
    }
  });
}
