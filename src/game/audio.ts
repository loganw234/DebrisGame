// Procedural WebAudio soundscape & schematic cues (zero external audio files needed).
class SoundFX {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private ambienceReady = false;

  public muted = false;
  public volume = 0.72; // 0..1 master volume

  public setAudioSettings(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
    if (this.muted) {
      this.stopFlightAmbience();
    }
  }

  private ensure(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private out(): AudioNode | null {
    const ctx = this.ensure();
    if (!ctx || !this.masterGain) return null;
    return this.masterGain;
  }

  private ensureAmbience(): void {
    if (this.ambienceReady) return;
    const ctx = this.ensure();
    if (!ctx || !this.masterGain) return;

    // Generate a 2-second looping filtered noise buffer for subtle thruster rumble & wind
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      data[i] = last * 3.0;
    }

    const srcEng = ctx.createBufferSource();
    srcEng.buffer = buf;
    srcEng.loop = true;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 120;
    const engGain = ctx.createGain();
    engGain.gain.value = 0;
    srcEng.connect(engFilter).connect(engGain).connect(this.masterGain);
    srcEng.start();

    const srcWind = ctx.createBufferSource();
    srcWind.buffer = buf;
    srcWind.loop = true;
    const wFilter = ctx.createBiquadFilter();
    wFilter.type = 'bandpass';
    wFilter.frequency.value = 460;
    wFilter.Q.value = 1.2;
    const wGain = ctx.createGain();
    wGain.gain.value = 0;
    srcWind.connect(wFilter).connect(wGain).connect(this.masterGain);
    srcWind.start();

    this.engineFilter = engFilter;
    this.engineGain = engGain;
    this.windFilter = wFilter;
    this.windGain = wGain;
    this.ambienceReady = true;
  }

  public updateFlightAmbience(throttle: number, airDensity: number, speed: number, active: boolean): void {
    if (this.muted || !active || this.volume <= 0.01) {
      this.stopFlightAmbience();
      return;
    }
    if (!this.ambienceReady) {
      if (throttle < 0.05 && airDensity * speed < 8) return; // lazy init on first actual flight sound
      this.ensureAmbience();
    }
    if (!this.ctx || !this.engineGain || !this.engineFilter || !this.windGain || !this.windFilter) return;

    const now = this.ctx.currentTime;
    const engTarget = Math.max(0, Math.min(1, throttle)) * 0.14;
    this.engineGain.gain.setTargetAtTime(engTarget, now, 0.08);
    this.engineFilter.frequency.setTargetAtTime(95 + throttle * 210, now, 0.08);

    const windIntensity = Math.max(0, Math.min(1, (airDensity * speed) / 110));
    this.windGain.gain.setTargetAtTime(windIntensity * 0.09, now, 0.1);
    this.windFilter.frequency.setTargetAtTime(320 + windIntensity * 720, now, 0.1);
  }

  public stopFlightAmbience(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0, now, 0.06);
    if (this.windGain) this.windGain.gain.setTargetAtTime(0, now, 0.06);
  }

  public playCannon(): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playCorkEmbed(): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playMagLatch(): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Deep magnetic thunk + crisp lock confirmation chirp
    const osc1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(150, now);
    osc1.frequency.exponentialRampToValueAtTime(58, now + 0.11);
    g1.gain.setValueAtTime(0.16, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc1.connect(g1).connect(out);
    osc1.start(now);
    osc1.stop(now + 0.13);

    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(660, now + 0.06);
    osc2.frequency.exponentialRampToValueAtTime(990, now + 0.16);
    g2.gain.setValueAtTime(0.08, now + 0.06);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc2.connect(g2).connect(out);
    osc2.start(now + 0.06);
    osc2.stop(now + 0.19);
  }

  public playEjectPing(): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playMetalClank(loud = false): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(loud ? 190 : 280, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.07);
    gain.gain.setValueAtTime(loud ? 0.1 : 0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playAlertBeep(): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    [0, 0.14].forEach((offset) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(780, now + offset);
      g.gain.setValueAtTime(0.06, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
      osc.connect(g).connect(out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.1);
    });
  }

  public playNewspaper(): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Crisp paper thump + light brassy newsroom triad
    const notes = [392, 493.88, 587.33];
    notes.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.065);
      g.gain.setValueAtTime(0.08, now + idx * 0.065);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.24);
      osc.connect(g).connect(out);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.26);
    });
  }

  public playElectricZap(): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Brief crackling high-frequency noise burst + harsh square chirp
    const dur = 0.16;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const env = Math.pow(1 - i / data.length, 1.6);
      data[i] = (Math.random() * 2 - 1) * env * (Math.random() < 0.35 ? 1 : 0.25);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.Q.setValueAtTime(1.8, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.16, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp).connect(ng).connect(out);
    src.start(now);

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1240, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.11);
    og.gain.setValueAtTime(0.055, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(og).connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playDisconnectTone(): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [340, 255, 175];
    notes.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.11);
      g.gain.setValueAtTime(0.075, now + idx * 0.11);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.18);
      osc.connect(g).connect(out);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.2);
    });
  }

  public playTouchdown(success: boolean): void {
    const out = this.out();
    if (!out || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = success ? [330, 440, 660] : [220, 140, 85];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = success ? 'triangle' : 'sawtooth';
      osc.frequency.setValueAtTime(f, now + idx * 0.09);
      gain.gain.setValueAtTime(0.09, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.22);
      osc.connect(gain).connect(out);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.24);
    });
  }
}

export const sfx = new SoundFX();
