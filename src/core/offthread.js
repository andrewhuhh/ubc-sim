import { releaseUrl } from './loading.js';

// Boot work that is pure computation runs on one module worker (core/bootworker.js) while the main thread builds the
// world, and decodes baked world chunks. Each job's result arrives as a promise; if the worker can't start or fails,
// `fallback` computes it here. The worker lives until closeOffThread() at unlock, so nothing in play starts it again.
let worker = null, seq = 0;
const pending = new Map();

function fail() {
  worker = false;
  for (const [, job] of pending) job.fallback().then(job.resolve);
  pending.clear();
}

export function offThread(job, fallback, args) {
  if (worker === null) {
    try {
      worker = new Worker(releaseUrl('src/core/bootworker.js'), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const p = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) p?.fallback().then(p.resolve);
        else p?.resolve(data.result);
      };
      worker.onerror = fail;
    } catch {
      worker = false;
    }
  }
  if (!worker) return fallback();
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, { resolve, fallback });
    worker.postMessage({ id, job, args });
  });
}

/** Stops the worker for good (play unlocking): a job still running finishes here, and later jobs run here too. */
export function closeOffThread() {
  worker?.terminate?.();
  fail();
}
