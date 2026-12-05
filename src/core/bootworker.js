// Module worker for core/offthread.js: runs one named job per message and posts its result back, transferring buffers.
// tools/pin-release.mjs bundles it on its own (it must stay free of three.js and the DOM).
import { laceData, rippleData } from '../render/seatex.js';
import { planTraffic } from '../world/trafficplan.js';

const JOBS = {
  sea: () => ({ lace: laceData(), ripple: rippleData() }),
  traffic: (data) => planTraffic(data),
};

self.onmessage = ({ data: { id, job, args } }) => {
  try {
    const result = JOBS[job](args);
    postMessage({ id, result }, Object.values(result).map((v) => v.buffer).filter(Boolean));
  } catch (e) {
    postMessage({ id, error: String(e) });
  }
};
