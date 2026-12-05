// Module worker for core/offthread.js: runs one named job per message and posts its result back, transferring buffers.
// tools/pin-release.mjs bundles it on its own (it must stay free of three.js and the DOM).
import { laceData, rippleData } from '../render/seatex.js';

const JOBS = {
  sea: () => ({ lace: laceData(), ripple: rippleData() }),
};

self.onmessage = ({ data: { id, job } }) => {
  try {
    const result = JOBS[job]();
    postMessage({ id, result }, Object.values(result).map((v) => v.buffer).filter(Boolean));
  } catch (e) {
    postMessage({ id, error: String(e) });
  }
};
