const RADIUS = 40;
const DROP = 48;
const LINK_EVERY = 500;
const HINT_EVERY = 10000;
const MIC = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false };

const far = (s, f) => (s ? Math.hypot(s.x - f.x, s.y - f.y, s.z - f.z) : Infinity);

function place(param, value, fallback) {
  if (param) param.value = value;
  else fallback?.();
}

export class Voice {
  constructor(ctx) {
    this.ctx = ctx;
    this.mic = 'off';
    this.stream = null;
    this.track = null;
    this.line = null;
    this.lineStream = null;
    this.label = '';
    this.want = false;
    this.calling = false;
    this.asking = null;
    this.talking = false;
    this.sent = new Set();
    this.voices = new Map();
    this.talkers = new Set();
    this.linkAt = 0;
    this.hintAt = -Infinity;
    this.bus = null;
    this.quiet = null;
    const { net } = ctx;
    net.on('talk', (on, id) => {
      if (on) this.talkers.add(id);
      else this.talkers.delete(id);
    });
    net.on('stream', (stream, id) => this.hear(id, stream));
    net.on('join', (peer) => { if (this.talking) net.send('talk', 1, peer.id); });
    net.on('leave', (peer) => this.forget(peer.id));
    addEventListener('pagehide', () => this.stop());
    addEventListener('blur', () => this.release(true));
  }

  /** On a call the proximity key always works as hold, so it can't be left open by accident. */
  get toggle() {
    return this.ctx.settings.voiceMode === 'toggle' && !this.calling;
  }

  /** Whether your voice is live on a party or friend call. */
  get onCall() {
    return !!this.line?.enabled;
  }

  press() {
    if (this.toggle && this.want) return this.release(true);
    this.want = true;
    if (this.mic === 'off') this.ask();
    else if (this.mic === 'denied') this.retry();
    this.apply();
  }

  release(force) {
    if (this.toggle && !force) return;
    this.want = false;
    this.apply();
  }

  /** Makes sure the mic is on, asking for it if needed. Resolves with whether it is. */
  async ready() {
    if (this.mic === 'off') await this.ask();
    else if (this.mic === 'asking') await this.asking;
    else if (this.mic === 'denied') {
      const p = await navigator.permissions?.query({ name: 'microphone' }).catch(() => null);
      if (p?.state === 'granted') await this.ask();
      else this.hint();
    }
    return this.mic === 'on';
  }

  /** Opens the call line (a separate track from proximity) for a party or friend call; label names it in the chip. */
  hold(on, label = this.label) {
    if (on && !this.calling) this.want = false;
    this.calling = on;
    this.label = label;
    this.apply();
  }

  ask() {
    this.asking = this.open().finally(() => { this.asking = null; });
    return this.asking;
  }

  async open() {
    this.mic = 'asking';
    try {
      const stream = await navigator.mediaDevices.getUserMedia(MIC);
      this.stream = stream;
      this.track = stream.getAudioTracks()[0];
      this.track.enabled = false;
      this.track.addEventListener('ended', () => this.stop());
      this.line = this.track.clone();
      this.line.enabled = false;
      this.lineStream = new MediaStream([this.line]);
      this.mic = 'on';
      this.linkAt = 0;
    } catch {
      this.mic = 'denied';
      this.want = false;
      this.hint();
    }
    this.apply();
  }

  async retry() {
    this.want = false;
    const p = await navigator.permissions?.query({ name: 'microphone' }).catch(() => null);
    if (p?.state === 'granted') {
      this.want = true;
      return this.ask();
    }
    this.hint();
  }

  hint() {
    const now = performance.now();
    if (now - this.hintAt < HINT_EVERY) return;
    this.hintAt = now;
    this.ctx.toast('Mic blocked · allow it in site settings', 2600);
  }

  apply() {
    const on = this.want && this.mic === 'on';
    if (this.track) this.track.enabled = on;
    if (this.line) this.line.enabled = this.calling && this.mic === 'on';
    if (on !== this.talking) {
      this.talking = on;
      this.ctx.net.send('talk', on ? 1 : 0);
    }
    this.chip();
  }

  /** Shows which channel your voice is live on: Nearby (proximity) or the call. */
  chip() {
    const { me } = this.ctx, near = this.talking, call = this.onCall;
    me.hidden = !near && !call;
    me.classList.toggle('call', call && !near);
    const text = near ? (call ? 'Nearby + ' + this.label : 'Nearby') : this.label;
    const span = me.lastElementChild;
    if (span && span.textContent !== text) span.textContent = text;
  }

  hear(id, stream) {
    this.forget(id, true);
    const el = new Audio();
    el.muted = true;
    el.srcObject = stream;
    el.play().catch(() => {});
    this.voices.set(id, { stream, el, src: null, panner: null, gain: null });
  }

  forget(id, keep) {
    const v = this.voices.get(id);
    if (v) {
      v.src?.disconnect();
      v.panner?.disconnect();
      v.gain?.disconnect();
      v.el.srcObject = null;
      this.voices.delete(id);
    }
    if (keep) return;
    this.talkers.delete(id);
    this.sent.delete(id);
    this.ctx.players.setTalking(id, false);
  }

  stop() {
    this.want = false;
    this.apply();
    for (const id of this.sent) this.ctx.net.removeStream(this.stream, id);
    this.sent.clear();
    for (const t of this.stream?.getTracks() || []) t.stop();
    this.line?.stop();
    this.stream = this.track = this.line = this.lineStream = null;
    if (this.mic === 'on') this.mic = 'off';
    for (const id of [...this.voices.keys()]) this.forget(id);
  }

  wire(v, ac) {
    v.src = ac.createMediaStreamSource(v.stream);
    v.panner = new PannerNode(ac, { panningModel: 'HRTF', distanceModel: 'linear', refDistance: 2, maxDistance: RADIUS, rolloffFactor: 1 });
    v.gain = ac.createGain();
    v.src.connect(v.panner).connect(v.gain).connect(this.bus);
  }

  update(camera, focus) {
    const { net, players, sound, settings } = this.ctx;
    const now = performance.now();
    if (this.stream && now - this.linkAt > LINK_EVERY) {
      this.linkAt = now;
      for (const peer of net.peers.values()) {
        const d = far(peer.state, focus);
        if (!this.sent.has(peer.id) && d < RADIUS && net.addStream(this.stream, peer.id)) this.sent.add(peer.id);
        else if (this.sent.has(peer.id) && d > DROP) {
          net.removeStream(this.stream, peer.id);
          this.sent.delete(peer.id);
        }
      }
    }
    for (const peer of net.peers.values()) players.setTalking(peer.id, this.talkers.has(peer.id) && far(peer.state, focus) < RADIUS);

    const ac = sound.ctx;
    if (!ac || !this.voices.size) return;
    if (!this.bus) {
      this.bus = ac.createGain();
      this.bus.connect(sound.master);
    }
    const t = ac.currentTime;
    this.bus.gain.setTargetAtTime(settings.voiceMute ? 0 : (settings.voice / 100) ** 2, t, 0.05);
    const L = ac.listener, p = camera.position, e = camera.matrixWorld.elements;
    place(L.positionX, p.x, () => L.setPosition(p.x, p.y, p.z));
    place(L.positionY, p.y);
    place(L.positionZ, p.z);
    place(L.forwardX, -e[8], () => L.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]));
    place(L.forwardY, -e[9]);
    place(L.forwardZ, -e[10]);
    place(L.upX, e[4]);
    place(L.upY, e[5]);
    place(L.upZ, e[6]);
    for (const [id, v] of this.voices) {
      const s = net.peers.get(id)?.state;
      if (!s) continue;
      if (!v.src) this.wire(v, ac);
      v.gain.gain.value = this.quiet?.(id) ? 0 : 1;
      v.panner.positionX.value = s.x;
      v.panner.positionY.value = s.y + 1.6;
      v.panner.positionZ.value = s.z;
    }
  }
}
