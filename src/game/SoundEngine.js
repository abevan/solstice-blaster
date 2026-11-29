/**
 * 100% Procedural Web Audio API Sound Engine.
 * Synthesizes crisp mechanical brass foley, single-action thumb hammer clicks,
 * solar blaster fire, ceramic target shatters, and ascending combo chimes.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.masterGain = null;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.55;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.55, this.ctx.currentTime, 0.02);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  _noiseBuffer(ctx, duration = 0.2) {
    const length = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  /** Finger-gun morphing into Solar Blaster: sleek rising brass coil + latch click */
  playMorphIn() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Harmonic servo sweep
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.23);

    // Metallic rail snap at t + 0.11s
    const snap = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snap.type = 'sine';
    snap.frequency.setValueAtTime(1420, now + 0.11);
    snap.frequency.exponentialRampToValueAtTime(760, now + 0.17);
    snapGain.gain.setValueAtTime(0.22, now + 0.11);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    snap.connect(snapGain).connect(this.masterGain);
    snap.start(now + 0.11);
    snap.stop(now + 0.19);
  }

  /** Relaxing blaster back into open hand */
  playMorphOut() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.14);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /** Lifting thumb to re-cock the hammer: crisp revolver latch click */
  playHammerCock() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Two-stage metallic click (tchk-ping!)
    const freqs = [1680, 2350];
    const offsets = [0, 0.032];
    for (let i = 0; i < 2; i++) {
      const t = now + offsets[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.62, t + 0.035);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(gain).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.05);
    }
  }

  /** Dropping thumb to fire once: punchy solar revolver discharge */
  playBlasterFire() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Sub-bass punch
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(195, now);
    sub.frequency.exponentialRampToValueAtTime(44, now + 0.14);
    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    sub.connect(subGain).connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.17);

    // 2. Solar plasma harmonic sweep
    const laser = ctx.createOscillator();
    const laserGain = ctx.createGain();
    laser.type = 'sawtooth';
    laser.frequency.setValueAtTime(1180, now);
    laser.frequency.exponentialRampToValueAtTime(185, now + 0.13);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1500, now);
    filter.Q.value = 1.4;

    laserGain.gain.setValueAtTime(0.26, now);
    laserGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    laser.connect(filter).connect(laserGain).connect(this.masterGain);
    laser.start(now);
    laser.stop(now + 0.15);

    // 3. Crisp filtered transient crack
    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer(ctx, 0.08);
    const nFilter = ctx.createBiquadFilter();
    nFilter.type = 'highpass';
    nFilter.frequency.setValueAtTime(1900, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    noise.connect(nFilter).connect(nGain).connect(this.masterGain);
    noise.start(now);
  }

  /** Ceramic shatter + pentatonic streak chime */
  playTargetHit(streak = 1, isBullseye = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Ceramic crack burst
    const noise = ctx.createBufferSource();
    noise.buffer = this._noiseBuffer(ctx, 0.12);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.Q.value = 2.0;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.25, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    noise.connect(bp).connect(nGain).connect(this.masterGain);
    noise.start(now);

    // Ascending pentatonic chime pitch based on streak
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    const baseFreq = pentatonic[Math.min(Math.max(0, streak - 1), pentatonic.length - 1)];

    const bell = ctx.createOscillator();
    const bellGain = ctx.createGain();
    bell.type = 'sine';
    bell.frequency.setValueAtTime(baseFreq, now);
    bellGain.gain.setValueAtTime(0.24, now);
    bellGain.gain.exponentialRampToValueAtTime(0.001, now + (isBullseye ? 0.42 : 0.24));
    bell.connect(bellGain).connect(this.masterGain);
    bell.start(now);
    bell.stop(now + 0.45);

    if (isBullseye) {
      // Shimmering fifth + octave overtone ring
      const over = ctx.createOscillator();
      const overGain = ctx.createGain();
      over.type = 'triangle';
      over.frequency.setValueAtTime(baseFreq * 1.5, now + 0.025);
      overGain.gain.setValueAtTime(0.18, now + 0.025);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      over.connect(overGain).connect(this.masterGain);
      over.start(now + 0.025);
      over.stop(now + 0.5);
    }
  }

  /** Solar Prism bonus crystal chord */
  playPrismHit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [659.25, 880.0, 1174.66, 1567.98];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.035;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.17, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.56);
    });
  }

  /** Decoy hazard hit: low muted bronze/basalt thud */
  playDecoyHit() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.22);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(lp).connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  playSweepBonus() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  playTick(urgent = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 980 : 720, now);
    g.gain.setValueAtTime(urgent ? 0.14 : 0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  playRoundEnd() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392.0, 493.88, 587.33, 783.99].forEach((f, i) => {
      const t = now + i * 0.08;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
      osc.connect(g).connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.78);
    });
  }
}
