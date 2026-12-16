/**
 * Procedural Web Audio API mechanical sound synthesizer for the Merida BIG.NINE 80
 * 3D maintenance workshop. Synthesizes tactile metallic clicks, exploded-view
 * rail detents, ratchet + torque-wrench tightening clicks, and XC freehub pawls
 * with zero external audio files (100% offline-ready).
 */

export type MechanicalSfxType =
  | 'part_click'
  | 'camera_servo'
  | 'explode_expand'
  | 'explode_collapse'
  | 'explode_burst_expand'
  | 'explode_burst_collapse'
  | 'bolt_tighten'
  | 'bolt_loosen'
  | 'freehub_tick'
  | 'switch_on'
  | 'switch_off'
  | 'quiz_correct'
  | 'quiz_wrong';

export interface TorqueAudioProfile {
  ratchetCount: number;
  baseFreqHz: number;
  clickPitchHz: number;
  stepMs: number;
}

export interface ExplodeDetentResult {
  crossed: boolean;
  direction: 'expand' | 'collapse';
  intensity: number;
}

/**
 * Parse a Chinese/metric torque spec string (e.g. "5–6 N·m", "40 N·m", "35–50 N·m")
 * into a representative numeric N·m value for acoustic scaling.
 */
export function parseTorqueNm(torqueSpec: string): number {
  const matches = torqueSpec.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return 8;
  const nums = matches.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return 8;
  if (nums.length >= 2) {
    // Use midpoint of the primary torque range (first two numbers)
    return Number(((nums[0] + nums[1]) / 2).toFixed(1));
  }
  return nums[0];
}

/**
 * Derive realistic ratchet & torque-wrench acoustic parameters from torque N·m.
 * Light hex bolts (4-8 N·m) sound crisp and quick; heavy BSA BB / cassette lockrings
 * (35-50 N·m) sound deeper, heavier, and take firmer ratchet strokes.
 */
export function computeTorqueAudioProfile(torqueNm: number): TorqueAudioProfile {
  const clamped = Math.max(2, Math.min(60, torqueNm));
  const norm = (clamped - 2) / 58; // 0 = light 2 N·m, 1 = heavy 60 N·m
  const ratchetCount = clamped >= 30 ? 5 : clamped >= 12 ? 4 : 3;
  const baseFreqHz = Math.round(1450 - norm * 620); // 1450 Hz -> 830 Hz
  const clickPitchHz = Math.round(2900 - norm * 950); // 2900 Hz -> 1950 Hz
  const stepMs = Math.round(48 + norm * 24); // 48ms -> 72ms
  return { ratchetCount, baseFreqHz, clickPitchHz, stepMs };
}

/**
 * Pure detent detector for exploded-view slider scrubbing so continuous range dragging
 * emits crisp mechanical notch clicks without audio flooding.
 */
export function computeExplodeDetentStep(
  prevAmount: number,
  nextAmount: number,
  stepSize = 0.08
): ExplodeDetentResult {
  const safePrev = Math.max(0, Math.min(1, prevAmount));
  const safeNext = Math.max(0, Math.min(1, nextAmount));
  const prevBucket = Math.floor(safePrev / stepSize + 1e-6);
  const nextBucket = Math.floor(safeNext / stepSize + 1e-6);
  const direction: 'expand' | 'collapse' = safeNext >= safePrev ? 'expand' : 'collapse';
  const crossed = prevBucket !== nextBucket && Math.abs(safeNext - safePrev) > 0.004;
  const intensity = Math.max(0.25, Math.min(1, 0.35 + safeNext * 0.65));
  return { crossed, direction, intensity };
}

type AudioEventListener = (type: MechanicalSfxType) => void;

class MechanicalAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private lastDetentMs = 0;
  private lastFreehubMs = 0;
  private lastServoMs = 0;
  private listener: AudioEventListener | null = null;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEventListener(listener: AudioEventListener | null): void {
    this.listener = listener;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Ignore autoplay restriction until next user gesture
        });
      }
      if (!this.noiseBuffer && this.ctx) {
        const sr = this.ctx.sampleRate;
        const len = Math.floor(sr * 0.25);
        const buf = this.ctx.createBuffer(1, len, sr);
        const data = buf.getChannelData(0);
        // Deterministic-ish crisp white noise for metallic transients
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private emit(type: MechanicalSfxType): void {
    this.listener?.(type);
  }

  /**
   * Play a filtered noise transient (simulates metal-on-metal micro-impact or pawl strike).
   */
  private playNoiseStrike(
    ctx: AudioContext,
    startTime: number,
    durationSec: number,
    filterType: BiquadFilterType,
    freqHz: number,
    q: number,
    gainVal: number
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqHz, startTime);
    filter.Q.setValueAtTime(q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal), startTime + 0.0025);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(startTime);
    src.stop(startTime + durationSec + 0.01);
  }

  /**
   * Play a short damped metallic oscillator ping.
   */
  private playMetallicPing(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainVal: number
  ): void {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + durationSec);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainVal), startTime + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + durationSec + 0.01);
  }

  /**
   * Selecting a 3D bike part: crisp CNC aluminum tactile click.
   */
  public playPartClick(): void {
    if (!this.enabled) return;
    this.emit('part_click');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playNoiseStrike(ctx, t, 0.024, 'bandpass', 3200, 3.2, 0.14);
    this.playMetallicPing(ctx, t, 1180, 640, 0.045, 'triangle', 0.09);
    this.playMetallicPing(ctx, t, 2680, 2100, 0.032, 'sine', 0.045);
  }

  /**
   * 3D camera preset / focus sweep: smooth damped bearing servo glide.
   */
  public playCameraServo(): void {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastServoMs < 110) return;
    this.lastServoMs = nowMs;
    this.emit('camera_servo');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // Soft filtered bearing whoosh
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(360, t);
      bp.frequency.exponentialRampToValueAtTime(680, t + 0.075);
      bp.frequency.exponentialRampToValueAtTime(280, t + 0.16);
      bp.Q.setValueAtTime(2.4, t);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.045);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.165);

      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.18);
    }
    this.playMetallicPing(ctx, t, 220, 310, 0.09, 'sine', 0.032);
  }

  /**
   * Single detent click while dragging the exploded-view slider.
   */
  public playExplodeDetent(direction: 'expand' | 'collapse', intensity = 0.7): void {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastDetentMs < 38) return;
    this.lastDetentMs = nowMs;
    this.emit(direction === 'expand' ? 'explode_expand' : 'explode_collapse');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    const scale = 0.65 + intensity * 0.35;
    if (direction === 'expand') {
      this.playNoiseStrike(ctx, t, 0.022, 'bandpass', 2600 * scale, 4.5, 0.11);
      this.playMetallicPing(ctx, t, 980 * scale, 1520 * scale, 0.036, 'triangle', 0.065);
    } else {
      this.playNoiseStrike(ctx, t, 0.024, 'bandpass', 1800 * scale, 3.8, 0.1);
      this.playMetallicPing(ctx, t, 1120 * scale, 620 * scale, 0.04, 'triangle', 0.07);
    }
  }

  /**
   * Multi-stage mechanical slide & rail-lock cascade when jumping to 整车 / 半拆 / 全分解.
   */
  public playExplodeBurst(direction: 'expand' | 'collapse'): void {
    if (!this.enabled) return;
    this.emit(direction === 'expand' ? 'explode_burst_expand' : 'explode_burst_collapse');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;

    // 4 staggered machined-rail mechanical clicks
    const offsets = [0, 0.048, 0.102, 0.165];
    offsets.forEach((off, idx) => {
      const stepT = t + off;
      if (direction === 'expand') {
        const pitch = 840 + idx * 240;
        this.playNoiseStrike(ctx, stepT, 0.03, 'bandpass', 1900 + idx * 420, 3.4, 0.11);
        this.playMetallicPing(ctx, stepT, pitch, pitch * 1.38, 0.055, 'triangle', 0.06);
      } else {
        const pitch = 1480 - idx * 230;
        this.playNoiseStrike(ctx, stepT, 0.028, 'bandpass', 2400 - idx * 340, 3.4, 0.11);
        this.playMetallicPing(ctx, stepT, pitch, pitch * 0.65, 0.06, 'triangle', 0.065);
      }
    });

    // Final assembly seat thud on collapse or air-release hiss on expand
    const endT = t + 0.19;
    if (direction === 'expand') {
      this.playNoiseStrike(ctx, endT, 0.09, 'highpass', 3800, 1.4, 0.055);
    } else {
      this.playMetallicPing(ctx, endT, 240, 95, 0.08, 'sine', 0.11);
      this.playNoiseStrike(ctx, endT, 0.03, 'lowpass', 900, 1.8, 0.12);
    }
  }

  /**
   * Authentic ratchet wrench tightening sequence culminating in a calibrated
   * torque-wrench double click ("CLICK-TACK!"), or breakaway loosening clicks.
   */
  public playBoltTorque(torqueNm = 8, mode: 'tighten' | 'loosen' = 'tighten'): void {
    if (!this.enabled) return;
    this.emit(mode === 'tighten' ? 'bolt_tighten' : 'bolt_loosen');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    const profile = computeTorqueAudioProfile(torqueNm);

    if (mode === 'tighten') {
      // Phase 1: Crisp ratchet pawl clicks tightening up in pitch
      for (let i = 0; i < profile.ratchetCount; i++) {
        const clickT = t + (i * profile.stepMs) / 1000;
        const tensionMul = 1 + i * 0.09;
        this.playNoiseStrike(
          ctx,
          clickT,
          0.018,
          'bandpass',
          profile.baseFreqHz * 1.9 * tensionMul,
          5.2,
          0.14
        );
        this.playMetallicPing(
          ctx,
          clickT,
          profile.baseFreqHz * tensionMul,
          profile.baseFreqHz * 0.72 * tensionMul,
          0.026,
          'square',
          0.045
        );
      }

      // Phase 2: Signature torque-wrench calibrated break-click (sharp double metallic snap)
      const lockT = t + (profile.ratchetCount * profile.stepMs + 34) / 1000;
      this.playNoiseStrike(ctx, lockT, 0.022, 'bandpass', profile.clickPitchHz, 6.0, 0.22);
      this.playMetallicPing(
        ctx,
        lockT,
        profile.clickPitchHz,
        profile.clickPitchHz * 0.58,
        0.048,
        'triangle',
        0.13
      );
      // Secondary recoil snap 18ms later
      this.playNoiseStrike(ctx, lockT + 0.018, 0.018, 'bandpass', profile.clickPitchHz * 1.28, 5.5, 0.15);
      this.playMetallicPing(
        ctx,
        lockT + 0.018,
        profile.clickPitchHz * 1.25,
        profile.clickPitchHz * 0.85,
        0.038,
        'sine',
        0.08
      );
    } else {
      // Breakaway unseat crack + reverse ratchet clicks
      this.playNoiseStrike(ctx, t, 0.026, 'bandpass', profile.clickPitchHz * 0.85, 4.2, 0.19);
      this.playMetallicPing(
        ctx,
        t,
        profile.baseFreqHz * 1.15,
        profile.baseFreqHz * 0.45,
        0.055,
        'triangle',
        0.11
      );
      for (let i = 0; i < 3; i++) {
        const clickT = t + 0.065 + i * 0.045;
        const dropMul = 1 - i * 0.08;
        this.playNoiseStrike(
          ctx,
          clickT,
          0.016,
          'bandpass',
          profile.baseFreqHz * 1.6 * dropMul,
          4.8,
          0.11
        );
        this.playMetallicPing(
          ctx,
          clickT,
          profile.baseFreqHz * 0.95 * dropMul,
          profile.baseFreqHz * 0.6 * dropMul,
          0.024,
          'triangle',
          0.05
        );
      }
    }
  }

  /**
   * Subtle Shimano Micro Spline XC freehub pawl click during drivetrain spin test.
   */
  public playFreehubTick(): void {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastFreehubMs < 78) return;
    this.lastFreehubMs = nowMs;
    this.emit('freehub_tick');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playNoiseStrike(ctx, t, 0.011, 'bandpass', 4600, 6.5, 0.065);
    this.playMetallicPing(ctx, t, 3150, 2400, 0.014, 'sine', 0.024);
  }

  /**
   * Crisp mechanical toggle switch click for X-Ray, Labels, Leader Lines, Sound On/Off.
   */
  public playToggleSwitch(on: boolean): void {
    if (!this.enabled) return;
    this.emit(on ? 'switch_on' : 'switch_off');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.playNoiseStrike(ctx, t, 0.015, 'bandpass', on ? 3400 : 2100, 4.0, 0.09);
    this.playMetallicPing(
      ctx,
      t,
      on ? 1280 : 960,
      on ? 1760 : 620,
      0.032,
      'triangle',
      0.06
    );
  }

  /**
   * Quiz answer mechanical feedback.
   */
  public playQuizFeedback(correct: boolean): void {
    if (!this.enabled) return;
    this.emit(correct ? 'quiz_correct' : 'quiz_wrong');
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t = ctx.currentTime;
    if (correct) {
      this.playMetallicPing(ctx, t, 880, 1175, 0.08, 'triangle', 0.08);
      this.playMetallicPing(ctx, t + 0.07, 1320, 1760, 0.11, 'sine', 0.075);
      this.playNoiseStrike(ctx, t + 0.07, 0.016, 'bandpass', 3600, 5.0, 0.09);
    } else {
      this.playMetallicPing(ctx, t, 360, 180, 0.12, 'sawtooth', 0.055);
      this.playNoiseStrike(ctx, t, 0.032, 'lowpass', 720, 1.5, 0.11);
    }
  }
}

export const mechanicalAudio = new MechanicalAudioEngine();
