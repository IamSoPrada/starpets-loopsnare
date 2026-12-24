/**
 * Studio-Grade Procedural Web Audio Engine for LOOP SNARE // DUAL-PIN.
 * - Zero external audio files (zero broken URLs, 0 ms boot).
 * - Rich crystalline Lydian chords on loop closure (scaling with area & multi-core kills).
 * - Crisp tactile magnetic pin thuds, velocity-filtered slingshot air-whoosh,
 *   metallic deflection pings, and dramatic glass-wire snap on trail cut.
 * - Gentle breathing ambient tension synth bed + full mute parity (100% playable silent!).
 */

import type { SimEvent, SimState } from './sim.ts';

// C Lydian pentatonic / extended crystal frequencies (Hz)
const LYDIAN_SCALE = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  392.0,  // G4
  493.88, // B4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  783.99, // G5
  987.77, // B5
];

export class LoopSnareAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private padGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private spinOsc: OscillatorNode | null = null;
  private spinGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private enabled = false;
  private userMuted = false;

  get isEnabled(): boolean {
    return this.enabled;
  }

  enableAutoIfUnset(): boolean {
    if (this.userMuted) return this.enabled;
    if (!this.enabled) this.setEnabled(true);
    return this.enabled;
  }

  toggle(): boolean {
    const next = !this.enabled;
    this.userMuted = !next;
    this.setEnabled(next);
    return this.enabled;
  }

  private setEnabled(on: boolean): void {
    if (on && !this.ctx) this.init();
    this.enabled = on;
    if (this.ctx) {
      if (on && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(on ? 0.78 : 0.0, this.ctx.currentTime, 0.05);
      }
    }
  }

  private init(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master compressor so multi-core explosions stay punchy and clean
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 6;
    comp.attack.value = 0.004;
    comp.release.value = 0.16;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(comp);
    comp.connect(ctx.destination);
    this.masterGain = master;

    const sfx = ctx.createGain();
    sfx.gain.value = 0.92;
    sfx.connect(master);
    this.sfxGain = sfx;

    // White noise buffer for crisp filtered whooshes & snaps
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;

    // Subtle warm minimal ambient pad (two detuned triangles through lowpass)
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 320;
    padFilter.Q.value = 1.4;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.075;
    padFilter.connect(padGain);
    padGain.connect(master);
    this.padFilter = padFilter;
    this.padGain = padGain;

    for (const [freq, detune] of [
      [65.41, -4], // C2
      [130.81, 5], // C3
      [196.0, -3], // G3
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = freq < 100 ? 0.55 : 0.28;
      osc.connect(g);
      g.connect(padFilter);
      osc.start();
    }

    // Continuous subtle velocity-mapped magnetic spin hum
    const spinOsc = ctx.createOscillator();
    spinOsc.type = 'sine';
    spinOsc.frequency.value = 150;
    const spinGain = ctx.createGain();
    spinGain.gain.value = 0;
    spinOsc.connect(spinGain);
    spinGain.connect(sfx);
    spinOsc.start();
    this.spinOsc = spinOsc;
    this.spinGain = spinGain;
  }

  update(st: SimState, isPlaying: boolean): void {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;

    // Breathe ambient filter with arena compression & playing state
    if (this.padFilter && this.padGain) {
      const tension = isPlaying ? 260 + st.sealedPct * 4.5 + st.charge * 180 : 190;
      this.padFilter.frequency.setTargetAtTime(tension, now, 0.14);
      this.padGain.gain.setTargetAtTime(isPlaying ? 0.085 : 0.04, now, 0.2);
    }

    // Smooth spin/charge magnetic hum
    if (this.spinOsc && this.spinGain) {
      const activePivot =
        isPlaying &&
        st.phase === 'playing' &&
        (st.anchorMode === 'left' || st.anchorMode === 'right');
      const targetFreq = (st.anchorMode === 'left' ? 145 : 178) + st.charge * 145;
      const targetGain = activePivot ? 0.04 + st.charge * 0.065 : 0;
      this.spinOsc.frequency.setTargetAtTime(targetFreq, now, 0.04);
      this.spinGain.gain.setTargetAtTime(targetGain, now, 0.045);
    }

    // Dispatch discrete simulation events
    for (let i = 0; i < st.events.length; i++) {
      this.handleEvent(st.events[i]);
    }
  }

  private handleEvent(ev: SimEvent): void {
    if (!this.ctx || !this.sfxGain) return;
    switch (ev.type) {
      case 'pin_down':
        this.playPinDown(ev.pin === 'left');
        break;
      case 'brake':
        this.playBrake();
        break;
      case 'slingshot':
        this.playSlingshot(ev.intensity, !!ev.overdrive);
        break;
      case 'loop_seal':
        this.playLoopSeal(ev.areaPct ?? 2, ev.coresKilled ?? 0, !!ev.overdrive);
        break;
      case 'self_cut':
        this.playSelfCut();
        break;
      case 'core_deflect':
        this.playCoreDeflect();
        break;
      case 'wall_bounce':
        this.playWallBounce(ev.intensity);
        break;
      case 'trail_snap':
        this.playTrailSnap();
        break;
      case 'wave_clear':
      case 'stage_clear':
        this.playFanfare(ev.type === 'stage_clear');
        break;
    }
  }

  private playPinDown(isLeft: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const f0 = isLeft ? 330 : 392;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.42, now + 0.065);
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  private playBrake(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    for (const freq of [190, 285]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.55, now + 0.09);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.11);
    }
  }

  private playSlingshot(intensity: number, overdrive: boolean): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Bandpass air whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = overdrive ? 3.5 : 2.2;
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(overdrive ? 2600 : 1550, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.28);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime((0.14 + intensity * 0.16) * (overdrive ? 1.25 : 1), now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.32);

    // Overdrive harmonic shimmer pluck
    if (overdrive) {
      for (const [f, delay] of [
        [523.25, 0],
        [783.99, 0.03],
        [1046.5, 0.06],
      ] as const) {
        const osc = this.ctx.createOscillator();
        const og = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + delay);
        og.gain.setValueAtTime(0.001, now + delay);
        og.gain.linearRampToValueAtTime(0.12, now + delay + 0.015);
        og.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.24);
        osc.connect(og);
        og.connect(this.sfxGain);
        osc.start(now + delay);
        osc.stop(now + delay + 0.26);
      }
    }
  }

  private playLoopSeal(areaPct: number, coresKilled: number, overdrive: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Sub bass impact proportional to sealed area & kills
    const sub = this.ctx.createOscillator();
    const subG = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(coresKilled > 0 ? 115 : 92, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.26);
    subG.gain.setValueAtTime(Math.min(0.42, 0.18 + coresKilled * 0.08 + areaPct * 0.015), now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    sub.connect(subG);
    subG.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.34);

    // Lush crystalline Lydian chord arpeggio!
    const baseIdx = Math.min(5, Math.floor(areaPct / 2.2) + coresKilled);
    const voiceCount = Math.min(5, 2 + coresKilled + (overdrive ? 1 : 0));
    for (let v = 0; v < voiceCount; v++) {
      const freq = LYDIAN_SCALE[Math.min(LYDIAN_SCALE.length - 1, baseIdx + v * 2)];
      const t0 = now + v * 0.032;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = v === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.16 / Math.sqrt(v + 1), t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.55 + v * 0.08);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.68 + v * 0.08);
    }
  }

  private playSelfCut(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.08);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private playCoreDeflect(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1040, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.09);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  private playWallBounce(intensity: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.06);
    g.gain.setValueAtTime(0.09 + intensity * 0.1, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  private playTrailSnap(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Sharp wire/crystal snap transient
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = 1400;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.45, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.2);

    // Dissonant downward glass-tension drop
    for (const [f0, f1] of [
      [415, 110],
      [440, 102],
    ] as const) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1600, now);
      lp.frequency.exponentialRampToValueAtTime(220, now + 0.36);
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f1, now + 0.35);
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.42);
    }
  }

  private playFanfare(isStage: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = isStage ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [392.0, 523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      const t0 = now + idx * 0.055;
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.18, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.52);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(t0);
      osc.stop(t0 + 0.56);
    });
  }
}
