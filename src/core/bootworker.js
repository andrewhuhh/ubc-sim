// Module worker for core/offthread.js: runs one named job per message and posts its result back, transferring buffers.
// tools/pin-release.mjs bundles it on its own (it must stay free of three.js and the DOM).
import { laceData, rippleData } from '../render/seatex.js';
import { planTraffic } from '../world/trafficplan.js';
import { decodeChunk } from '../world/chunkcodec.js';
import { noiseVolumeData, coverMapData } from '../render/cloudtex.js';

const JOBS = {
  sea: () => ({ lace: laceData(), ripple: rippleData() }),
  traffic: (data) => planTraffic(data),
  chunk: (bytes) => decodeChunk(bytes),
  clouds: () => ({ noise: noiseVolumeData(), cover: coverMapData() }),
};

/** Every typed array's buffer in a result, once, so postMessage moves them instead of copying. */
function buffers(v, out = new Set(), depth = 0) {
  if (ArrayBuffer.isView(v)) out.add(v.buffer);
  else if (v && typeof v === 'object' && depth < 4) for (const x of Object.values(v)) buffers(x, out, depth + 1);
  return out;
}

self.onmessage = async ({ data: { id, job, args } }) => {
  try {
    const result = await JOBS[job](args);
    postMessage({ id, result }, [...buffers(result)]);
  } catch (e) {
    postMessage({ id, error: String(e) });
  }
};
