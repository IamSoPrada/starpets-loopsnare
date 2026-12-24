/**
 * Dynamic Electronic Music + Procedural Tactile SFX Engine for Starpets: LOOPSNARE.
 * - Streams real studio-produced CC-BY 4.0 synthwave/electronic tracks
 *   (`neon_laser_horizon.mp3` & `newer_wave.mp3` by Kevin MacLeod) routed through
 *   live Web Audio dynamic filters (warm & muffled in Lobby/Debrief, crystal-clear
 *   at full spectrum during gameplay, brief duck on trail snap so SFX cut through).
 * - Preserves crisp procedural Web Audio tactile SFX (magnetic pin thuds,
 *   velocity-filtered slingshot whoosh, Lydian closure chords, wire-snap).
 * - 100% playable in mute (`M`), track switchable (`T`).
 */

import type { SimEvent, SimState } from './sim.ts';

export type MusicTrack = 'neon' | 'wave';

export const MUSIC_TRACK_INFO: Record<MusicTrack, { label: string; url: string }> = {
  neon: {
    label: 'NEON HORIZON',
    url: './assets/audio/neon_laser_horizon.mp3',
  },
  wave: {
    label: 'NEWER WAVE',
    url: './assets/audio/newer_wave.mp3',
  },
};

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
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicHpFilter: BiquadFilterNode | null = null;
  private musicEl: HTMLAudioElement | null = null;
  private musicTrack: MusicTrack = 'neon';
  private spinOsc: OscillatorNode | null = null;
  private spinGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private enabled = false;
  private userMuted = false;
  private duckTimer = 0;

  get isEnabled(): boolean {
    return this.enabled;
  }

  get currentTrack(): MusicTrack {
    return this.musicTrack;
  }

  setTrack(track: MusicTrack): void {
    if (this.musicTrack === track) return;
    this.musicTrack = track;
    if (this.musicEl) {
      const wasPlaying = this.enabled;
      this.musicEl.pause();
      this.musicEl.src = MUSIC_TRACK_INFO[track].url;
      this.musicEl.currentTime = 0;
      if (wasPlaying) {
        void this.musicEl.play().catch(() => {});
      }
    }
  }

  cycleTrack(): MusicTrack {
    const next: MusicTrack = this.musicTrack === 'neon' ? 'wave' : 'neon';
    this.setTrack(next);
    return next;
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
        this.masterGain.gain.setTargetAtTime(on ? 0.84 : 0.0, this.ctx.currentTime, 0.05);
      }
    }
    if (this.musicEl) {
      if (on) {
        void this.musicEl.play().catch(() => {});
      } else {
        this.musicEl.pause();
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

    // Master dynamics compressor so studio electronic music + punchy SFX glue cleanly
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -13;
    comp.knee.value = 16;
    comp.ratio.value = 5;
    comp.attack.value = 0.003;
    comp.release.value = 0.14;

    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(comp);
    comp.connect(ctx.destination);
    this.masterGain = master;

    const sfx = ctx.createGain();
    sfx.gain.value = 0.92;
    sfx.connect(master);
    this.sfxGain = sfx;

    // White noise buffer for crisp filtered slingshot whooshes & snaps
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;

    // Studio Electronic Music Stream routed through live Web Audio dynamic filters
    const musicEl = new Audio(MUSIC_TRACK_INFO[this.musicTrack].url);
    musicEl.loop = true;
    musicEl.preload = 'auto';
    musicEl.crossOrigin = 'anonymous';

    const musicHp = ctx.createBiquadFilter();
    musicHp.type = 'highpass';
    musicHp.frequency.value = 26;

    const musicLp = ctx.createBiquadFilter();
    musicLp.type = 'lowpass';
    musicLp.frequency.value = 1400;
    musicLp.Q.value = 0.9;

    const musicGain = ctx.createGain();
    musicGain.gain.value = 0.36;

    try {
      const mediaSrc = ctx.createMediaElementSource(musicEl);
      mediaSrc.connect(musicHp);
      musicHp.connect(musicLp);
      musicLp.connect(musicGain);
      musicGain.connect(master);
    } catch {
      // Fallback if MediaElementSource cannot attach
      musicEl.volume = 0.34;
    }

    this.musicEl = musicEl;
    this.musicHpFilter = musicHp;
    this.musicFilter = musicLp;
    this.musicGain = musicGain;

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

    if (this.duckTimer > 0) {
      this.duckTimer = Math.max(0, this.duckTimer - 1 / 120);
    }

    // Dynamic electronic music filter modulation (muffled warm lounge in Lobby -> full energy in Arena!)
    if (this.musicFilter && this.musicHpFilter && this.musicGain) {
      const isSnapped = st.phase === 'snapped';
      const duck = this.duckTimer > 0 ? 0.55 : 1.0;

      const targetCutoff = !isPlaying
        ? 1100
        : isSnapped
          ? 650
          : st.overdriveTimer > 0
            ? 19500
            : 12500 + st.charge * 5500 + st.sealedPct * 40;

      const targetHp = !isPlaying ? 45 : st.overdriveTimer > 0 ? 110 : 28;
      const targetVol = (!isPlaying ? 0.24 : isSnapped ? 0.16 : 0.42 + st.charge * 0.06) * duck;

      this.musicFilter.frequency.setTargetAtTime(Math.min(20000, targetCutoff), now, 0.12);
      this.musicHpFilter.frequency.setTargetAtTime(targetHp, now, 0.1);
      this.musicGain.gain.setTargetAtTime(targetVol, now, 0.08);
    }

    // Smooth spin/charge magnetic hum
    if (this.spinOsc && this.spinGain) {
      const activePivot =
        isPlaying &&
        st.phase === 'playing' &&
        (st.anchorMode === 'left' || st.anchorMode === 'right');
      const targetFreq = (st.anchorMode === 'left' ? 145 : 178) + st.charge * 145;
      const targetGain = activePivot ? 0.032 + st.charge * 0.055 : 0;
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
        this.duckTimer = 0.22;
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
        this.duckTimer = 0.45;
        this.playTrailSnap();
        break;
      case 'wave_clear':
      case 'stage_clear':
        this.duckTimer = 0.3;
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
