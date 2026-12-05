// Keeps a WebRTC peer connection honest: its state is 'live' only while ICE is connected (and, with beat, while the
// other side's audio packets keep arriving), and a lost connection restarts ICE with backoff, on fresh ICE servers, until
// it comes back or the owner closes it. Each outcome goes to the voice telemetry (net/rtcstats.js). Used by proximity
// voice (net/relay.js), the party call and friend calls.
import { iceServers, hasTurn } from './ice.js';
import { rtcEvent } from './rtcstats.js';

const GRACE = 3000;
const BACKOFF = [1000, 2000, 4000, 8000, 15000];
const BEAT = 5000;
const SILENT = 2;

/** The candidate pair a connection is using: local and remote candidate types, transport, TURN transport, round trip. */
async function path(pc) {
  const stats = await pc.getStats().catch(() => null);
  if (!stats) return {};
  let pair = null;
  stats.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
  if (!pair) stats.forEach((r) => { if (!pair && r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
  if (!pair) return {};
  const l = stats.get(pair.localCandidateId), r = stats.get(pair.remoteCandidateId);
  return { l: l?.candidateType || '', r: r?.candidateType || '', p: l?.protocol || '', rp: l?.relayProtocol || '', rtt: pair.currentRoundTripTime != null ? Math.round(pair.currentRoundTripTime * 1000) : null };
}

/**
 * Watches pc. change(state) gets 'live' or 'lost' on each change. kind: 'prox', 'party' or 'call' for telemetry. lead:
 * whether this side restarts ICE (both may, under perfect negotiation). beat: also count a connection whose incoming
 * audio stopped for SILENT beats as lost. Returns { state, stop }; closing pc stops it too.
 */
export function watchPeer(pc, change = () => {}, { kind = 'prox', lead = true, beat = false } = {}) {
  let state = 'new', tries = 0, timer = 0, last = -1, quiet = 0, stopped = false, pulse = 0, up = false, lostAt = 0;
  const born = performance.now(), gathered = new Set();
  const report = async (e, ms) => rtcEvent({ k: kind, e, ms: Math.round(ms), turn: hasTurn(pc.getConfiguration?.().iceServers), g: [...gathered], ...(e === 'up' || e === 'back' ? await path(pc) : {}) });
  const set = (s) => {
    if (s === state) return;
    const now = performance.now();
    if (s === 'live') {
      report(up ? 'back' : 'up', up ? now - lostAt : now - born);
      up = true;
    } else if (s === 'lost') {
      lostAt = now;
      report(up ? 'lost' : 'fail', now - born);
    }
    state = s;
    change(s);
  };
  const restart = async () => {
    clearTimeout(timer);
    if (stopped || pc.connectionState === 'closed') return stop();
    timer = setTimeout(restart, BACKOFF[Math.min(tries++, BACKOFF.length - 1)]);
    if (!lead) return;
    const servers = await iceServers();
    if (stopped || pc.connectionState === 'closed') return;
    try { pc.setConfiguration({ ...pc.getConfiguration(), iceServers: servers }); } catch {}
    try { pc.restartIce(); } catch {}
  };
  const live = () => {
    clearTimeout(timer);
    tries = quiet = 0;
    set('live');
  };
  const onState = () => {
    const s = pc.connectionState;
    if (s === 'connected') live();
    else if (s === 'disconnected') {
      set('lost');
      clearTimeout(timer);
      timer = setTimeout(restart, GRACE);
    } else if (s === 'failed') {
      set('lost');
      restart();
    } else if (s === 'closed') stop();
  };
  const onCandidate = ({ candidate }) => { if (candidate?.type) gathered.add(candidate.type); };
  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    clearInterval(pulse);
    pc.removeEventListener('connectionstatechange', onState);
    pc.removeEventListener('icecandidate', onCandidate);
    if (state === 'lost' && up) rtcEvent({ k: kind, e: 'drop', ms: Math.round(performance.now() - lostAt), turn: hasTurn(pc.getConfiguration?.().iceServers), g: [...gathered] });
  }
  pc.addEventListener('connectionstatechange', onState);
  pc.addEventListener('icecandidate', onCandidate);
  if (beat) {
    pulse = setInterval(async () => {
      if (pc.connectionState === 'closed') return stop();
      if (pc.connectionState !== 'connected') return;
      const stats = await pc.getStats().catch(() => null);
      let n = -1;
      stats?.forEach((r) => { if (r.type === 'inbound-rtp' && r.kind === 'audio') n = Math.max(n, 0) + (r.packetsReceived || 0); });
      if (n < 0 || stopped) return;
      if (n !== last) {
        last = n;
        if (state === 'lost') live();
        else quiet = 0;
      } else if (++quiet >= SILENT && state === 'live') {
        set('lost');
        restart();
      }
    }, BEAT);
  }
  return { get state() { return state; }, stop };
}
