/**
 * Lightweight procedural Web Audio soundscape for Keep the Fire Lit.
 * Generates warm campfire crackle, reactive blizzard wind, and crisp tactile SFX
 * with zero external audio files or licensing issues.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private fireGain: GainNode | null = null;
  private crackleTimer: number | null = null;
  private muted = false;
  private started = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock() {
    if (this.started) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.65;
      this.masterGain.connect(this.ctx.destination);

      // Continuous filtered noise buffer for wind & cozy hearth hum
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        // Slightly pink/brown filtered noise feels much warmer
        data[i] = (lastOut + 0.06 * white) / 1.06;
        lastOut = data[i];
        data[i] *= 2.4;
      }

      // Blizzard wind bed
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuf;
      windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 2.4;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.04;
      windSrc.connect(this.windFilter).connect(this.windGain).connect(this.masterGain);
      windSrc.start();

      // Campfire warm rumble bed
      const fireSrc = this.ctx.createBufferSource();
      fireSrc.buffer = noiseBuf;
      fireSrc.loop = true;
      const fireFilter = this.ctx.createBiquadFilter();
      fireFilter.type = 'lowpass';
      fireFilter.frequency.value = 210;
      this.fireGain = this.ctx.createGain();
      this.fireGain.gain.value = 0.09;
      fireSrc.connect(fireFilter).connect(this.fireGain).connect(this.masterGain);
      fireSrc.start();

      // Occasional organic wood crackle ticks
      this.crackleTimer = window.setInterval(() => {
        if (!this.ctx || !this.masterGain || this.muted || this.ctx.state !== 'running') return;
        if (Math.random() < 0.35) this.playCrackle();
      }, 280);

      this.started = true;
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  public setMuted(mute: boolean) {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.65, this.ctx.currentTime, 0.06);
    }
  }

  public updateAmbience(windStrength: number, warmth: number) {
    if (!this.ctx || !this.windGain || !this.windFilter || !this.fireGain) return;
    const t = this.ctx.currentTime;
    const clampedWind = Math.max(0, Math.min(1, windStrength));
    this.windGain.gain.setTargetAtTime(0.03 + clampedWind * 0.28, t, 0.18);
    this.windFilter.frequency.setTargetAtTime(260 + clampedWind * 760, t, 0.2);
    this.fireGain.gain.setTargetAtTime(0.03 + (warmth / 100) * 0.13, t, 0.25);
  }

  private playCrackle() {
    if (!this.ctx || !this.masterGain) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1400 + Math.random() * 2400, t);
    osc.frequency.exponentialRampToValueAtTime(300, t + 0.025);
    g.gain.setValueAtTime(0.03 + Math.random() * 0.04, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.035);
  }

  public playClaim() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.09);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public playConflict() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(185, t);
    osc.frequency.linearRampToValueAtTime(130, t + 0.14);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.17);
  }

  public playStoke() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    // Warm rising chord + soft thump
    [220, 330, 440].forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.03);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, t + 0.22 + idx * 0.03);
      g.gain.setValueAtTime(0.1, t + idx * 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28 + idx * 0.03);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + idx * 0.03);
      osc.stop(t + 0.3 + idx * 0.03);
    });
  }

  public playGustAlert() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(340, t + 0.22);
    g.gain.setValueAtTime(0.13, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.28);
  }

  public playShieldUp() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.08);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(g).connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playVictory() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const notes = [392, 493.88, 587.33, 783.99];
    const t = this.ctx.currentTime;
    notes.forEach((f, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t + i * 0.11);
      g.gain.setValueAtTime(0.14, t + i * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.11 + 0.65);
      osc.connect(g).connect(this.masterGain!);
      osc.start(t + i * 0.11);
      osc.stop(t + i * 0.11 + 0.68);
    });
  }

  public dispose() {
    if (this.crackleTimer) window.clearInterval(this.crackleTimer);
    void this.ctx?.close();
  }
}

export const soundEngine = new SoundEngine();
