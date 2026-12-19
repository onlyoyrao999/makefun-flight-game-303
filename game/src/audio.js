// Procedural sound: a little flat-four engine, wind over the canopy,
// ring chimes and touchdown thuds. Everything is synthesised with
// WebAudio; there are no audio files and nothing loads from a network.

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.wind = null;
  }

  // Must be called from a user gesture; safe to call repeatedly.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    this.startEngine();
    this.startWind();
  }

  startEngine() {
    const ctx = this.ctx;
    // Two detuned saws through a low-pass: a puttering prop engine.
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    oscA.start();
    oscB.start();
    this.engine = { oscA, oscB, filter, gain };
  }

  startWind() {
    const ctx = this.ctx;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      // Pinkish noise: white noise through a one-pole smoother.
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    source.start();
    this.wind = { filter, gain };
  }

  // Called every frame with the plane state.
  update(plane, flying) {
    if (!this.ctx || !this.engine) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 26 + plane.throttle * 58 + plane.speed * 0.12 : 0;
    this.engine.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engine.oscB.frequency.setTargetAtTime(rpm * 0.5 + 1.5, t, 0.08);
    this.engine.filter.frequency.setTargetAtTime(300 + plane.throttle * 900, t, 0.1);
    this.engine.gain.gain.setTargetAtTime(
      this.muted || !flying ? 0 : 0.028 + plane.throttle * 0.05, t, 0.12,
    );
    const windLevel = flying && plane.airborne ? Math.min(0.09, plane.speed / 900) : 0;
    this.wind.gain.gain.setTargetAtTime(this.muted ? 0 : windLevel, t, 0.2);
    this.wind.filter.frequency.setTargetAtTime(480 + plane.speed * 9, t, 0.2);
  }

  tone(freq, when, dur, type = 'sine', level = 0.16) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const start = ctx.currentTime + when;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  thud(strength = 0.5) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(96, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(38, ctx.currentTime + 0.22);
    gain.gain.setValueAtTime(strength * 0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  }

  play(event) {
    if (!this.ctx) return;
    switch (event) {
      case 'ring':
        this.tone(880, 0, 0.5, 'sine', 0.14);
        this.tone(1318, 0.09, 0.6, 'sine', 0.12);
        this.tone(1760, 0.18, 0.7, 'sine', 0.08);
        break;
      case 'objective':
        this.tone(659, 0, 0.35, 'triangle', 0.13);
        this.tone(988, 0.1, 0.45, 'triangle', 0.11);
        break;
      case 'touchdown':
        this.thud(0.55);
        break;
      case 'crash':
        this.thud(1);
        this.tone(73, 0, 0.9, 'sawtooth', 0.16);
        break;
      case 'liftoff':
        this.tone(523, 0, 0.3, 'triangle', 0.08);
        break;
      case 'gear':
        this.tone(196, 0, 0.18, 'square', 0.05);
        this.tone(147, 0.16, 0.22, 'square', 0.05);
        break;
      case 'stall':
        this.tone(1175, 0, 0.16, 'square', 0.045);
        break;
      case 'complete':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.13, 0.6, 'triangle', 0.13));
        break;
      case 'fuel-empty':
        this.tone(392, 0, 0.4, 'triangle', 0.12);
        this.tone(311, 0.22, 0.55, 'triangle', 0.12);
        break;
      default:
        break;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
