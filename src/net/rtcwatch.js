// Keeps a WebRTC peer connection honest: its state is 'live' only while ICE is connected (and, with beat, while the
// other side's audio packets keep arriving), and a lost connection restarts ICE with backoff until it comes back or
// the owner closes it. Used by proximity voice (net/relay.js), the party call and friend calls.
const GRACE = 3000;
const BACKOFF = [1000, 2000, 4000, 8000, 15000];
const BEAT = 5000;
const SILENT = 2;

/**
 * Watches pc. change(state) gets 'live' or 'lost' on each change. lead: whether this side restarts ICE (both may, under
 * perfect negotiation). beat: also count a connection whose incoming audio stopped for SILENT beats as lost.
 * Returns { state, stop }; closing pc stops it too.
 */
export function watchPeer(pc, change = () => {}, { lead = true, beat = false } = {}) {
  let state = 'new', tries = 0, timer = 0, last = -1, quiet = 0, stopped = false, pulse = 0;
  const set = (s) => {
    if (s === state) return;
    state = s;
    change(s);
  };
  const restart = () => {
    clearTimeout(timer);
    if (stopped || pc.connectionState === 'closed') return stop();
    if (lead) try { pc.restartIce(); } catch {}
    timer = setTimeout(restart, BACKOFF[Math.min(tries++, BACKOFF.length - 1)]);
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
  function stop() {
    stopped = true;
    clearTimeout(timer);
    clearInterval(pulse);
    pc.removeEventListener('connectionstatechange', onState);
  }
  pc.addEventListener('connectionstatechange', onState);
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
