import fs from 'node:fs';
import { PerformanceObserver } from 'node:perf_hooks';
const gc = [];
new PerformanceObserver((l) => { for (const e of l.getEntries()) gc.push([e.startTime, e.duration]); }).observe({ entryTypes: ['gc'] });
const ex = process.exit.bind(process);
process.exit = (c) => {
  if (process.env.BS_OUT && globalThis.__bs) {
    const out = globalThis.__bs.map(([t, d, l]) => {
      let g = 0;
      for (const [s, gd] of gc) { const a = Math.max(t, s), b = Math.min(t + d, s + gd); if (b > a) g += b - a; }
      return [t, d, l, +(d - g).toFixed(3)];
    });
    fs.writeFileSync(process.env.BS_OUT, JSON.stringify(out));
  }
  ex(c);
};
