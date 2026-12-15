import { store } from '../../core/store.js';
import { QUEST } from './questdata.js';
import { STOPS } from '../courier/courierdata.js';

function entry(q, index, job) {
  const s = q.steps[index];
  const v = { id: q.id, name: q.name, step: s.name, index, total: q.steps.length };
  if (q === QUEST.homecoming && s.id === 'deliver') {
    if (!job) v.detail = 'Take a job in Courier on your phone';
    else if (job.state === 'checking') v.detail = 'Delivered · checking';
    else if (job.state === 'taken') Object.assign(v, { detail: 'Collect the order', at: STOPS[job.from]?.name });
    else Object.assign(v, { detail: 'Hand over the order', at: STOPS[job.to]?.name });
  } else if (s.kind === 'crew') v.detail = 'Then talk to the ' + q.giver.name;
  return v;
}

export class QuestBook {
  constructor(tracker, catalog = QUEST) {
    this.tracker = tracker;
    this.catalog = catalog;
    this.steps = new Map();
    this.entries = [];
    this.selected = QUEST.homecoming.id;
  }

  load(states, accountId) {
    this.key = 'questTrack.' + accountId;
    this.selected = store.get(this.key, QUEST.homecoming.id);
    this.steps.clear();
    for (const { id, step, done } of states) if (!done) this.set(id, step);
    this.refresh();
  }

  set(id, step) {
    if (Number.isInteger(step) && step > 0 && this.catalog[id]?.steps?.[step]) this.steps.set(id, step);
    else this.steps.delete(id);
    this.dirty = true;
  }

  toggle(id) {
    if (!this.steps.has(id)) return;
    this.selected = this.selected === id ? null : id;
    store.set(this.key, this.selected);
    this.refresh();
  }

  update(job) {
    if (!this.dirty && this.state === job?.state && this.from === job?.from && this.to === job?.to) return;
    this.state = job?.state;
    this.from = job?.from;
    this.to = job?.to;
    this.job = job;
    this.refresh();
  }

  refresh() {
    this.dirty = false;
    this.entries = Array.from(this.steps, ([id, index]) => entry(this.catalog[id], index, this.job));
    const current = this.entries.find((v) => v.id === this.selected);
    if (current) this.tracker?.show('quest', current);
    else this.tracker?.clear('quest');
    this.onChange?.();
  }
}
