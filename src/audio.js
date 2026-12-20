// Procedural Web Audio sound effects (zero external assets, safe when AudioContext is unavailable).
const getAudioCtx = () => globalThis.AudioContext || globalThis.webkitAudioContext || null;

export class Sound {
  constructor({ muted = false } = {}) {
    this.muted = !!muted;
    this.ctx = null;
  }

  isMuted() { return this.muted; }
  setMuted(m) { this.muted = !!m; return this.muted; }
  toggleMute() { return this.setMuted(!this.muted); }

  _ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const Ctx = getAudioCtx();
      if (!Ctx) return null;
      try { this.ctx = new Ctx(); } catch (_) { return null; }
    }
    if (this.ctx.state === 'suspended') {
      try { this.ctx.resume()?.catch?.(() => {}); } catch (_) { /* ignore */ }
    }
    return this.ctx;
  }

  unlock() {
    if (this.muted) return;
    this._ensure();
  }

  _tone(freq, endFreq, dur, type = 'triangle', vol = 0.14, delay = 0) {
    const ctx = this._ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq && endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  _noise(dur, filterFreq, vol = 0.1, delay = 0) {
    const ctx = this._ensure();
    if (!ctx || !ctx.createBuffer) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = filterFreq; filter.Q.value = 1.4;
    const gain = ctx.createGain();
    const t0 = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  playRelease(power = 0.6) {
    const p = Math.min(1, Math.max(0.1, power));
    this._tone(160 + p * 90, 68, 0.14, 'triangle', 0.16);
    this._noise(0.11, 1400 + p * 800, 0.08 + p * 0.06);
  }

  playHit(ring = 2, bonus = false) {
    this._tone(135, 55, 0.1, 'sine', 0.18);
    this._noise(0.06, 520, 0.09);
    if (bonus) {
      this._tone(587.33, 587.33, 0.16, 'triangle', 0.13, 0.03);
      this._tone(880, 880, 0.22, 'sine', 0.12, 0.11);
      this._tone(1174.66, 1174.66, 0.3, 'sine', 0.11, 0.19);
    } else if (ring === 0) {
      this._tone(523.25, 523.25, 0.15, 'sine', 0.13, 0.03);
      this._tone(783.99, 783.99, 0.28, 'sine', 0.12, 0.1);
    } else if (ring <= 2) {
      this._tone(440 - ring * 40, 440 - ring * 40, 0.12, 'triangle', 0.09, 0.02);
    }
  }

  playMiss(ground = true) {
    if (ground) {
      this._tone(95, 42, 0.12, 'sine', 0.12);
      this._noise(0.08, 300, 0.07);
    } else {
      this._tone(180, 90, 0.14, 'sine', 0.07);
    }
  }

  playGust() {
    this._noise(0.26, 750, 0.055);
  }

  playLevelComplete() {
    this._tone(523.25, 523.25, 0.16, 'triangle', 0.12, 0);
    this._tone(659.25, 659.25, 0.16, 'triangle', 0.12, 0.11);
    this._tone(783.99, 783.99, 0.3, 'triangle', 0.13, 0.22);
  }

  playGameOver() {
    this._tone(310, 260, 0.22, 'sawtooth', 0.06, 0);
    this._tone(240, 175, 0.32, 'sawtooth', 0.06, 0.18);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this._tone(n, n, i === notes.length - 1 ? 0.48 : 0.18, 'triangle', 0.12, i * 0.11));
  }
}
