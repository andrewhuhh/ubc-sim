// The loader's estimate (ui/loader.js): how long each boot stage (core/bootclock.js) should take on this device, from
// what is known before any work starts, then how much is left as stages finish. Pure, so the API tests can run it.
// PRIOR is the time per stage on a reference device of each class at its usual tier over a typical connection with
// nothing cached, from the boot beacon's field medians (GET /api/admin/boot); a device's own last load replaces it.

/** Ms per stage on a reference desktop (medium tier, 8 cores) and phone or tablet (low tier). */
export const PRIOR = {
  desktop: { shell: 1500, code: 2500, start: 2000, data: 1500, terrain: 500, world: 4000, interiors: 1000, systems: 1500, link: 5000, warm: 3000, frame: 800, finish: 2000 },
  phone: { shell: 2500, code: 5000, start: 4000, data: 3000, terrain: 1200, world: 9000, interiors: 2500, systems: 3000, link: 4000, warm: 2000, frame: 1000, finish: 2500 },
};
PRIOR.tablet = Object.fromEntries(Object.entries(PRIOR.phone).map(([k, v]) => [k, Math.round(v * 0.85)]));

/** Stages that mostly wait on the network. */
const NET = new Set(['shell', 'code', 'data']);
/** How a tier scales the CPU and GPU stages, per device class: a low-tier desktop is a weak machine. */
const TIER = { desktop: { low: 1.6, medium: 1, high: 0.65, ultra: 0.6 }, phone: { low: 1, medium: 0.8, high: 0.7, ultra: 0.7 } };
const ECT = { 'slow-2g': 8, '2g': 8, '3g': 3, '4g': 1 };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Expected ms per stage. env: { dev, tier, cores, mem (GB), ect (navigator.connection.effectiveType), downlink (Mbps),
 * cached (this release's files are already in the HTTP cache), software (the GPU is a software renderer), slowFill (the
 * GPU probe's fill was slow, core/gpuprobe.js), last (this
 * device's stage times from its last full load at the same tier, or null) }.
 */
export function expect(env) {
  const dev = PRIOR[env.dev] ? env.dev : 'desktop';
  if (env.last && Object.keys(env.last).length) {
    const out = {};
    for (const [k, v] of Object.entries(PRIOR[dev])) out[k] = Number.isFinite(env.last[k]) ? env.last[k] : v;
    return out;
  }
  const tier = (TIER[dev] || TIER.phone)[env.tier] ?? 1;
  const cpu = clamp(Math.pow(8 / (env.cores || 4), 0.3), 0.75, 1.5) * (env.mem && env.mem <= 2 ? 1.3 : env.mem && env.mem <= 4 ? 1.1 : 1);
  const net = (env.downlink ? clamp(10 / env.downlink, 0.4, 6) : ECT[env.ect] ?? 1) * (env.cached ? 0.25 : 1);
  const out = {};
  for (const [k, v] of Object.entries(PRIOR[dev])) {
    let f = NET.has(k) ? net : tier * cpu;
    const gpu = k === 'link' || k === 'warm' || k === 'frame';
    if (env.software) f *= gpu ? 6 : 2;
    else if (env.slowFill && gpu) f *= 1.5;
    out[k] = Math.round(v * f);
  }
  return out;
}

/**
 * { ms, cur }: ms left in all, and in the running stage. Ms left is the stages not yet done at their expected times, scaled by how this load is running so far (the time the
 * finished stages took over their expected time, pulled toward 1 while little is known). cur is the running stage,
 * elapsed its time so far and part how far it counts itself (0 to 1), which wins where given; a stage over its time is
 * given a quarter more.
 */
export function left(exp, stages, done, cur, elapsed, part = 0) {
  let took = 0, want = 0;
  for (const s of stages) if (done[s] != null && s !== 'name' && s !== 'shell') took += done[s], want += exp[s] ?? 0;
  const k = clamp((took + 4000) / (want + 4000), 0.4, 4);
  let ms = 0, now = 0;
  for (let i = stages.indexOf(cur) + 1; i > 0 && i < stages.length; i++) ms += (exp[stages[i]] ?? 0) * k;
  if (cur) {
    const whole = (exp[cur] ?? 0) * k;
    now = part > 0.05 ? elapsed / part - elapsed : Math.max(whole - elapsed, elapsed * 0.25, 0);
  }
  return { ms: ms + now, cur: now };
}
