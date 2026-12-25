import {
  getMilestoneConfigByTier,
  MilestoneTier,
} from '../config/milestoneBadges';
import {
  clamp01,
  computeGlobeTickGain,
  computeGlobeTickPitchHz,
} from './globeAudioHelpers';

const TIER_REWARD_CHORDS_HZ: Record<MilestoneTier, number[]> = {
  // Tier I (WANDERER): clean warm C-major bronze bell voicing
  1: [261.63, 329.63, 392.0, 523.25],
  // Tier II (RANGER): radiant Dmaj9 crystalline sapphire glass-harmonica bloom
  2: [293.66, 369.99, 440.0, 554.37, 659.25, 880.0],
  // Tier III (LEGEND): full Cmaj9 orchestral brass & choir fanfare
  3: [130.81, 196.0, 261.63, 329.63, 392.0, 493.88, 523.25, 659.25, 783.99, 1046.5],
};

/**
 * Spatial 10-stem Web Audio & Haptics Engine for Karvaan Passport.
 *
 * Badge Reveal Stems (synced to milestoneBadges.ts cue sheets):
 *   1. sub_bass      — low felt swell during Stages 1–2
 *   2. riser         — rising filtered noise & harmonic tension to freeze frame
 *   3. silence       — 200ms ducked near-silence micro-pause before burst
 *   4. impact        — transient punch + sub-drop thump matching haptic hit
 *   5. metal_foley   — bronze scrape/ring, platinum steel ping, gold coin shimmer
 *   6. spin_whoosh   — continuous Doppler stereo-panned rotation whoosh + air-cut edge tick
 *   7. shockwave     — expanding low-mid pressure rings (1 / 2 / 3 by tier)
 *   8. chime         — tier-specific C-major / Dmaj9 / orchestral choir-brass chord
 *   9. sparkle       — airy decaying harmonic particle tail
 *  10. ambient_bed   — soft sustained tonal pad faded cleanly on Continue
 *
 * All stems route through a DynamicsCompressor limiter targeting peak <= -1 dBTP.
 * Preserves Surprise Me globe procedural ticks and unlock chimes unchanged.
 */
class BadgeSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private spinSource: AudioBufferSourceNode | null = null;
  private spinFilter: BiquadFilterNode | null = null;
  private spinGain: GainNode | null = null;
  private spinPanner: StereoPannerNode | null = null;
  private ambientNodes: Array<{ stop: () => void; gain: GainNode }> = [];
  private ambientShimmerTimer: number | null = null;
  private lastEdgeCutMs = 0;

  private buildImpulseResponse(ctx: AudioContext, durationSec = 2.8, decay = 2.4): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i += 1) {
        const t = i / length;
        const env = Math.pow(1 - t, decay) * (1 - Math.exp(-i / (ctx.sampleRate * 0.012)));
        const white = Math.random() * 2 - 1;
        // Gentle low-pass damping so the hall tail sounds silky & warm instead of hissy
        lp = lp * 0.62 + white * 0.38;
        data[i] = lp * env;
      }
    }
    return impulse;
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-3.0, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(6.0, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(12.0, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.88, this.ctx.currentTime); // Peak <= -1 dBTP headroom
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Lush stereo procedural room/cathedral reverb send for post-unlock warmth
      if (typeof this.ctx.createConvolver === 'function') {
        try {
          this.reverbConvolver = this.ctx.createConvolver();
          this.reverbConvolver.buffer = this.buildImpulseResponse(this.ctx, 2.9, 2.35);
          this.reverbSend = this.ctx.createGain();
          this.reverbSend.gain.setValueAtTime(0.32, this.ctx.currentTime);
          this.reverbSend.connect(this.reverbConvolver);
          this.reverbConvolver.connect(this.masterGain);
        } catch {
          this.reverbConvolver = null;
          this.reverbSend = null;
        }
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Blocked until user gesture
      });
    }
    return this.ctx;
  }

  private getDestination(ctx: AudioContext): AudioNode {
    return this.masterGain || ctx.destination;
  }

  private getReverbSend(): AudioNode | null {
    return this.reverbSend;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 1.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.055;
      b1 = 0.96 * b1 + white * 0.22;
      data[i] = Math.max(-1, Math.min(1, b0 + b1 + white * 0.16));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private scheduleNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    durationSec: number,
    filterType: BiquadFilterType,
    freqStartHz: number,
    freqEndHz: number,
    q: number,
    peakGain: number,
    pan = 0
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(freqStartHz, startTime);
    if (freqEndHz !== freqStartHz) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, freqEndHz),
        startTime + durationSec
      );
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(
      peakGain,
      startTime + Math.min(0.008, durationSec * 0.25)
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    if (typeof ctx.createStereoPanner === 'function' && pan !== 0) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), startTime);
      gain.connect(panner);
      panner.connect(this.getDestination(ctx));
    } else {
      gain.connect(this.getDestination(ctx));
    }
    src.start(startTime);
    src.stop(startTime + durationSec + 0.03);
  }

  // ---------------------------------------------------------------------------
  // SURPRISE ME GLOBE PROCEDURAL AUDIO (preserved intact)
  // ---------------------------------------------------------------------------
  playGlobeTick(velocityRatio: number, enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const v = clamp01(velocityRatio);
    const now = ctx.currentTime;
    const pitch = computeGlobeTickPitchHz(v);
    const peak = computeGlobeTickGain(v);

    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(120, pitch * 0.62), now + 0.028);

    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(peak, now + 0.0025);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(oscGain);
    oscGain.connect(this.getDestination(ctx));
    osc.start(now);
    osc.stop(now + 0.038);

    this.scheduleNoiseBurst(ctx, now, 0.016, 'bandpass', pitch * 2.1, pitch * 1.4, 2.8, peak * 0.38);
  }

  playGlobeFallbackFlip(enabled: boolean): void {
    if (!enabled) return;
    for (let i = 0; i < 4; i += 1) {
      window.setTimeout(() => {
        this.playGlobeTick(0.28 + i * 0.14, true);
      }, i * 92);
    }
  }

  playDestinationUnlock(enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const knock = ctx.createOscillator();
    const knockGain = ctx.createGain();
    knock.type = 'sine';
    knock.frequency.setValueAtTime(165, now);
    knock.frequency.exponentialRampToValueAtTime(68, now + 0.09);

    knockGain.gain.setValueAtTime(0.0001, now);
    knockGain.gain.linearRampToValueAtTime(0.11, now + 0.005);
    knockGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    knock.connect(knockGain);
    knockGain.connect(this.getDestination(ctx));
    knock.start(now);
    knock.stop(now + 0.12);

    this.scheduleNoiseBurst(ctx, now, 0.04, 'bandpass', 620, 290, 1.3, 0.042);

    const chord = [392.0, 493.88, 587.33, 739.99, 880.0];
    chord.forEach((freq, idx) => {
      const t = now + 0.03 + idx * 0.046;
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const g = ctx.createGain();
      const hg = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      harm.type = 'sine';
      harm.frequency.setValueAtTime(freq * 2, t);

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.046 - idx * 0.004, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);

      hg.gain.setValueAtTime(0.0001, t);
      hg.gain.linearRampToValueAtTime(0.009, t + 0.01);
      hg.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

      osc.connect(g);
      harm.connect(hg);
      hg.connect(g);
      g.connect(this.getDestination(ctx));

      osc.start(t);
      harm.start(t);
      osc.stop(t + 0.9);
      harm.stop(t + 0.38);
    });
  }

  // ---------------------------------------------------------------------------
  // 10-STEM SPATIAL BADGE REVEAL MIXER
  // ---------------------------------------------------------------------------

  /**
   * Stems 1 & 2 (+ Stem 3 silence ducking at durationMs):
   * Sub-bass swell + rising tension pad/noise cutting cleanly into 200ms silence.
   */
  playSwell(tier: MilestoneTier, durationMs: number, enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = Math.max(0.4, durationMs / 1000);
    const rootHz = tier === 3 ? 65.41 : tier === 2 ? 73.42 : 65.41;

    // Stem 1: Felt sub-bass swell
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(rootHz, now);
    subOsc.frequency.exponentialRampToValueAtTime(rootHz * 1.18, now + dur);

    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(
      tier === 3 ? 0.17 : tier === 2 ? 0.13 : 0.11,
      now + dur * 0.94
    );
    // Clean cut into the 200ms silence gap
    subGain.gain.linearRampToValueAtTime(0.0001, now + dur + 0.02);

    subOsc.connect(subGain);
    subGain.connect(this.getDestination(ctx));
    subOsc.start(now);
    subOsc.stop(now + dur + 0.04);

    // Stem 2: Harmonic riser (strings/glass/brass)
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(
      tier === 3 ? 3400 : tier === 2 ? 2700 : 1650,
      now + dur
    );

    const riserGain = ctx.createGain();
    riserGain.gain.setValueAtTime(0.0001, now);
    riserGain.gain.exponentialRampToValueAtTime(
      tier === 3 ? 0.11 : 0.078,
      now + dur * 0.92
    );
    riserGain.gain.linearRampToValueAtTime(0.0001, now + dur + 0.02);

    filter.connect(riserGain);
    riserGain.connect(this.getDestination(ctx));

    const ratios = tier === 3 ? [2, 2.996, 4.0, 5.04] : [2, 2.996, 4.0];
    ratios.forEach((ratio, idx) => {
      const osc = ctx.createOscillator();
      osc.type = tier === 3 ? (idx === 0 ? 'sawtooth' : 'triangle') : idx === 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(rootHz * ratio, now);
      osc.frequency.exponentialRampToValueAtTime(rootHz * ratio * 1.12, now + dur);

      const vGain = ctx.createGain();
      vGain.gain.setValueAtTime(idx === 0 ? 0.45 : 0.25, now);
      osc.connect(vGain);
      vGain.connect(filter);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    });

    // Filtered noise riser sweeping up to freeze frame
    this.scheduleNoiseBurst(
      ctx,
      now,
      dur,
      'bandpass',
      240,
      tier === 3 ? 2800 : tier === 2 ? 2200 : 1350,
      1.7,
      tier === 3 ? 0.046 : 0.028
    );
  }

  /**
   * Stem 6: Continuous Doppler stereo-panned rotation whoosh tracking card angle
   * and angular velocity in real time during Stage 3.
   */
  startSpinWhoosh(enabled: boolean): void {
    if (!enabled) return;
    this.stopSpinWhoosh();
    const ctx = this.getContext();
    if (!ctx) return;

    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, ctx.currentTime);
    filter.Q.setValueAtTime(1.5, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);

    src.connect(filter);
    filter.connect(gain);

    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(0, ctx.currentTime);
      gain.connect(panner);
      panner.connect(this.getDestination(ctx));
      this.spinPanner = panner;
    } else {
      gain.connect(this.getDestination(ctx));
      this.spinPanner = null;
    }

    src.start(ctx.currentTime);
    this.spinSource = src;
    this.spinFilter = filter;
    this.spinGain = gain;
  }

  updateSpinWhoosh(
    rotYRad: number,
    angularVelocityRadSec: number,
    edgeGlintIntensity: number,
    enabled: boolean
  ): void {
    if (!enabled || !this.ctx || !this.spinFilter || !this.spinGain) return;
    const now = this.ctx.currentTime;
    const velNorm = clamp01(angularVelocityRadSec / 12);
    const freq = 280 + velNorm * 1450;
    const targetGain = 0.002 + velNorm * 0.068;

    this.spinFilter.frequency.setTargetAtTime(freq, now, 0.03);
    this.spinGain.gain.setTargetAtTime(targetGain, now, 0.035);
    if (this.spinPanner) {
      this.spinPanner.pan.setTargetAtTime(
        Math.sin(rotYRad) * 0.85,
        now,
        0.025
      );
    }

    // Soft "air cut" tick as the metallic card edge slices past camera
    const msNow = performance.now();
    if (edgeGlintIntensity > 0.82 && velNorm > 0.25 && msNow - this.lastEdgeCutMs > 180) {
      this.lastEdgeCutMs = msNow;
      this.scheduleNoiseBurst(
        this.ctx,
        now,
        0.045,
        'highpass',
        1800,
        3200,
        1.1,
        0.022 * velNorm,
        Math.sin(rotYRad) * 0.55
      );
    }
  }

  stopSpinWhoosh(): void {
    if (this.spinGain && this.ctx) {
      try {
        this.spinGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.spinGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.06);
      } catch {
        // Ignore stopped node errors
      }
    }
    const oldSrc = this.spinSource;
    if (oldSrc) {
      window.setTimeout(() => {
        try {
          oldSrc.stop();
          oldSrc.disconnect();
        } catch {
          // Ignore
        }
      }, 180);
    }
    this.spinSource = null;
    this.spinFilter = null;
    this.spinGain = null;
    this.spinPanner = null;
  }

  /** Stem 7: Individual expanding shockwave thump */
  playShockwave(tier: MilestoneTier, index: number, enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const baseFreq = tier === 3 ? 98 - index * 14 : 112 - index * 10;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.max(48, baseFreq), now);
    osc.frequency.exponentialRampToValueAtTime(30, now + 0.34);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(tier === 3 ? 0.14 : 0.095, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    osc.connect(g);
    g.connect(this.getDestination(ctx));
    osc.start(now);
    osc.stop(now + 0.42);
    this.scheduleNoiseBurst(ctx, now, 0.18, 'bandpass', 420 + index * 140, 140, 0.9, 0.032, index % 2 === 0 ? -0.35 : 0.35);
  }

  /**
   * Stems 4, 5 & 8: Material impact + foley + tier harmonic chord bloom.
   */
  playImpactAndChime(tier: MilestoneTier, enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const chord = TIER_REWARD_CHORDS_HZ[tier];

    // Stem 4: Deep punch + low-pass haptic thump
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = 'sine';
    thumpOsc.frequency.setValueAtTime(tier === 3 ? 112 : tier === 2 ? 128 : 138, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(tier === 3 ? 30 : 40, now + 0.32);

    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.linearRampToValueAtTime(
      tier === 3 ? 0.28 : tier === 2 ? 0.21 : 0.18,
      now + 0.007
    );
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    thumpOsc.connect(thumpGain);
    thumpGain.connect(this.getDestination(ctx));
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.4);

    // Stem 5: Material-specific metal foley
    if (tier === 1) {
      // Brushed bronze scrape & wooden mallet hit
      this.scheduleNoiseBurst(ctx, now, 0.055, 'lowpass', 760, 240, 0.9, 0.08);
      this.scheduleNoiseBurst(ctx, now + 0.02, 0.22, 'bandpass', 1400, 920, 4.5, 0.03);
    } else if (tier === 2) {
      // Sapphire crystal shatter + platinum ping
      this.scheduleNoiseBurst(ctx, now, 0.09, 'highpass', 2400, 4600, 1.4, 0.052, -0.3);
      this.scheduleNoiseBurst(ctx, now + 0.025, 0.12, 'bandpass', 3600, 2100, 5.2, 0.04, 0.35);
    } else {
      // Golden lightning crack + thunder rumble + gold coin shimmer
      this.scheduleNoiseBurst(ctx, now, 0.07, 'highpass', 1900, 4200, 1.0, 0.072);
      this.scheduleNoiseBurst(ctx, now + 0.03, 0.95, 'lowpass', 260, 72, 0.7, 0.14);
      [2637, 3136, 3520].forEach((hz, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const t = now + 0.04 + i * 0.042;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(hz, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.018, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
        osc.connect(g);
        g.connect(this.getDestination(ctx));
        osc.start(t);
        osc.stop(t + 0.56);
      });
    }

    // Stem 8: Harmonic reward chord (bronze bell / glass harmonica / orchestral choir-brass)
    const cfg = getMilestoneConfigByTier(tier);
    const bellFilter = ctx.createBiquadFilter();
    bellFilter.type = 'lowpass';
    bellFilter.frequency.setValueAtTime(
      tier === 3 ? 4200 : tier === 2 ? 3600 : 2800,
      now
    );
    bellFilter.frequency.exponentialRampToValueAtTime(1400, now + cfg.soundBrief.reverbDecaySec);
    bellFilter.connect(this.getDestination(ctx));
    const chordReverb = this.getReverbSend();
    if (chordReverb) bellFilter.connect(chordReverb);

    const partials =
      tier === 3
        ? [
            { ratio: 1.0, amp: 1.0, decayScale: 1.0 },
            { ratio: 1.5, amp: 0.22, decayScale: 0.72 },
            { ratio: 2.0, amp: 0.3, decayScale: 0.62 },
            { ratio: 2.756, amp: 0.12, decayScale: 0.4 },
          ]
        : [
            { ratio: 1.0, amp: 1.0, decayScale: 1.0 },
            { ratio: 2.0, amp: 0.26, decayScale: 0.58 },
            { ratio: 2.756, amp: 0.1, decayScale: 0.38 },
          ];

    chord.forEach((freq, idx) => {
      const t = now + idx * (tier === 3 ? 0.058 : 0.048);
      const decay = cfg.soundBrief.reverbDecaySec;
      const basePeak = tier === 3 ? 0.046 : tier === 2 ? 0.044 : 0.048;

      partials.forEach((p) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = tier === 3 && idx < 2 ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(freq * p.ratio, t);

        const d = decay * p.decayScale;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(basePeak * p.amp, t + 0.024);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);

        osc.connect(g);
        if (typeof ctx.createStereoPanner === 'function') {
          const pan = ctx.createStereoPanner();
          pan.pan.setValueAtTime(
            Math.max(-0.7, Math.min(0.7, (idx / Math.max(1, chord.length - 1) - 0.5) * 1.1)),
            t
          );
          g.connect(pan);
          pan.connect(bellFilter);
        } else {
          g.connect(bellFilter);
        }
        osc.start(t);
        osc.stop(t + d + 0.06);
      });
    });
  }

  /** Stem 9: Stereo-spread crystalline chime cascade into hall reverb (2–3.5s tail) */
  playConfettiSparkle(tier: MilestoneTier, enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const reverb = this.getReverbSend();
    const notes =
      tier === 3
        ? [1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0, 2349.32, 2637.02, 3135.96]
        : tier === 2
          ? [1174.66, 1318.51, 1479.98, 1760.0, 2217.46, 2637.02]
          : [783.99, 1046.5, 1318.51, 1567.98, 1975.53];

    notes.forEach((freq, i) => {
      const t = now + 0.08 + i * (tier === 3 ? 0.14 : 0.125) + ((i * 23) % 9) * 0.006;
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const g = ctx.createGain();
      const hGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, t);
      hGain.gain.setValueAtTime(0.18, t);

      const tail = tier === 3 ? 1.45 : tier === 2 ? 1.15 : 0.95;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(tier === 3 ? 0.028 : 0.022, t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, t + tail);

      osc.connect(g);
      harmonic.connect(hGain);
      hGain.connect(g);

      if (typeof ctx.createStereoPanner === 'function') {
        const pan = ctx.createStereoPanner();
        const spread = ((i % 2 === 0 ? -1 : 1) * (0.28 + (i / notes.length) * 0.48));
        pan.pan.setValueAtTime(Math.max(-0.8, Math.min(0.8, spread)), t);
        g.connect(pan);
        pan.connect(this.getDestination(ctx));
        if (reverb) pan.connect(reverb);
      } else {
        g.connect(this.getDestination(ctx));
        if (reverb) g.connect(reverb);
      }
      osc.start(t);
      harmonic.start(t);
      osc.stop(t + tail + 0.06);
      harmonic.stop(t + tail + 0.06);
    });
  }

  /**
   * Stem 10: Lush, stereo detuned breathing ambient chord pad + subtle halo
   * shimmer notes held throughout Stages 4 & 5 and smoothly faded on Continue.
   */
  startAmbientBed(tier: MilestoneTier, enabled: boolean): void {
    if (!enabled) return;
    this.stopAmbientBed();
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const reverb = this.getReverbSend();

    // Richer open voicings: warm Cmaj9 (Wanderer), radiant Dmaj9 (Ranger), cathedral Cmaj9+13 (Legend)
    const freqs =
      tier === 3
        ? [130.81, 196.0, 246.94, 293.66, 392.0]
        : tier === 2
          ? [146.83, 220.0, 277.18, 329.63]
          : [130.81, 196.0, 246.94, 329.63];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const baseCutoff = tier === 3 ? 780 : tier === 2 ? 680 : 560;
    filter.frequency.setValueAtTime(baseCutoff, now);
    filter.Q.setValueAtTime(0.8, now);

    // Gentle LFO breathing on the pad filter so the post-unlock bed feels alive
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(tier === 3 ? 0.22 : 0.17, now);
    lfoGain.gain.setValueAtTime(tier === 3 ? 210 : 140, now);
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start(now);

    const busGain = ctx.createGain();
    busGain.gain.setValueAtTime(0.0001, now);
    busGain.gain.exponentialRampToValueAtTime(
      tier === 3 ? 0.052 : tier === 2 ? 0.042 : 0.036,
      now + 0.85
    );
    filter.connect(busGain);
    busGain.connect(this.getDestination(ctx));
    if (reverb) busGain.connect(reverb);

    freqs.forEach((hz, idx) => {
      // Twin softly detuned voices panned slightly L/R for wide, silky warmth
      [-5.5, 5.5].forEach((cents, vIdx) => {
        const osc = ctx.createOscillator();
        const vGain = ctx.createGain();
        osc.type = idx === 0 && vIdx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(hz, now);
        osc.detune.setValueAtTime(cents, now);
        vGain.gain.setValueAtTime(idx === 0 ? 0.48 : idx < 3 ? 0.32 : 0.2, now);

        osc.connect(vGain);
        if (typeof ctx.createStereoPanner === 'function') {
          const pan = ctx.createStereoPanner();
          pan.pan.setValueAtTime(vIdx === 0 ? -0.45 : 0.45, now);
          vGain.connect(pan);
          pan.connect(filter);
        } else {
          vGain.connect(filter);
        }
        osc.start(now);

        this.ambientNodes.push({
          gain: vGain,
          stop: () => {
            try {
              osc.stop();
              osc.disconnect();
            } catch {
              // Ignore
            }
          },
        });
      });
    });

    this.ambientNodes.push({
      gain: busGain,
      stop: () => {
        try {
          lfo.stop();
          lfo.disconnect();
          busGain.disconnect();
        } catch {
          // Ignore
        }
      },
    });

    // Subtle delicate halo shimmer notes floating over the resting card
    const shimmerPool =
      tier === 3
        ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51]
        : tier === 2
          ? [587.33, 739.99, 880.0, 1108.73]
          : [523.25, 659.25, 783.99, 987.77];

    let shimmerIdx = 0;
    const playHaloNote = () => {
      if (!this.ctx || this.ambientNodes.length === 0) return;
      const t = this.ctx.currentTime;
      const noteHz = shimmerPool[shimmerIdx % shimmerPool.length];
      shimmerIdx += 1;

      const sOsc = this.ctx.createOscillator();
      const sGain = this.ctx.createGain();
      sOsc.type = 'sine';
      sOsc.frequency.setValueAtTime(noteHz, t);
      sGain.gain.setValueAtTime(0.0001, t);
      sGain.gain.linearRampToValueAtTime(tier === 3 ? 0.014 : 0.01, t + 0.25);
      sGain.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);

      sOsc.connect(sGain);
      if (typeof this.ctx.createStereoPanner === 'function') {
        const sPan = this.ctx.createStereoPanner();
        sPan.pan.setValueAtTime(shimmerIdx % 2 === 0 ? -0.52 : 0.52, t);
        sGain.connect(sPan);
        sPan.connect(this.getDestination(this.ctx));
        if (reverb) sPan.connect(reverb);
      } else {
        sGain.connect(this.getDestination(this.ctx));
        if (reverb) sGain.connect(reverb);
      }
      sOsc.start(t);
      sOsc.stop(t + 2.2);
    };

    // Play an immediate gentle bloom note, then float every ~1.9s
    window.setTimeout(playHaloNote, 360);
    this.ambientShimmerTimer = window.setInterval(
      playHaloNote,
      tier === 3 ? 1750 : 2200
    );
  }

  stopAmbientBed(): void {
    if (this.ambientShimmerTimer !== null) {
      window.clearInterval(this.ambientShimmerTimer);
      this.ambientShimmerTimer = null;
    }
    const nodes = this.ambientNodes;
    this.ambientNodes = [];
    if (nodes.length === 0 || !this.ctx) return;
    const now = this.ctx.currentTime;
    nodes.forEach((n) => {
      try {
        n.gain.gain.cancelScheduledValues(now);
        n.gain.gain.setTargetAtTime(0.0001, now, 0.16);
      } catch {
        // Ignore
      }
      window.setTimeout(n.stop, 520);
    });
  }

  playCounterTick(
    tier: MilestoneTier,
    progressRatio: number,
    enabled: boolean
  ): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const cfg = getMilestoneConfigByTier(tier);
    const r = clamp01(progressRatio);
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const reverb = this.getReverbSend();

    // Warm pitched wooden-brass detent rising musically into a resolving top chime
    osc.type = 'triangle';
    const freq = cfg.soundBrief.tickBaseHz * 0.56 + r * 360;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.78, now + 0.032);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.016 + r * 0.012, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

    osc.connect(g);
    g.connect(this.getDestination(ctx));
    osc.start(now);
    osc.stop(now + 0.046);

    // Final count landing bell: soft satisfying harmonic resolution on 100%
    if (r >= 0.999) {
      const bellHz = tier === 3 ? 1046.5 : tier === 2 ? 880.0 : 783.99;
      const bOsc = ctx.createOscillator();
      const bGain = ctx.createGain();
      bOsc.type = 'sine';
      bOsc.frequency.setValueAtTime(bellHz, now);
      bGain.gain.setValueAtTime(0.0001, now);
      bGain.gain.linearRampToValueAtTime(0.042, now + 0.012);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
      bOsc.connect(bGain);
      bGain.connect(this.getDestination(ctx));
      if (reverb) bGain.connect(reverb);
      bOsc.start(now);
      bOsc.stop(now + 1.46);
    }
  }

  playInkPress(enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const reverb = this.getReverbSend();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(162, now);
    osc.frequency.exponentialRampToValueAtTime(50, now + 0.11);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(g);
    g.connect(this.getDestination(ctx));
    if (reverb) g.connect(reverb);
    osc.start(now);
    osc.stop(now + 0.16);

    // Subtle brass seal ring accompanying the leather press
    const ring = ctx.createOscillator();
    const rGain = ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(523.25, now + 0.015);
    rGain.gain.setValueAtTime(0.0001, now + 0.015);
    rGain.gain.linearRampToValueAtTime(0.02, now + 0.03);
    rGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
    ring.connect(rGain);
    rGain.connect(this.getDestination(ctx));
    if (reverb) rGain.connect(reverb);
    ring.start(now + 0.015);
    ring.stop(now + 0.76);

    this.scheduleNoiseBurst(ctx, now, 0.048, 'bandpass', 580, 210, 1.0, 0.056);
  }

  playMilestoneChime(enabled: boolean): void {
    if (!enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [587.33, 659.25, 739.99, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.058;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.036, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);

      osc.connect(gain);
      gain.connect(this.getDestination(ctx));
      osc.start(t);
      osc.stop(t + 0.46);
    });
  }

  stopAllRevealAudio(): void {
    this.stopSpinWhoosh();
    this.stopAmbientBed();
  }
}

export const badgeSoundEngine = new BadgeSoundEngine();

export function triggerAnticipationHaptics(
  tier: MilestoneTier,
  reducedMotion: boolean,
  hapticsEnabled = true
): void {
  if (reducedMotion || !hapticsEnabled) return;
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      const cfg = getMilestoneConfigByTier(tier);
      navigator.vibrate(cfg.hapticBrief.anticipationTicksMs);
    }
  } catch {
    // Ignore unsupported vibration hardware
  }
}

export function triggerBurstHaptics(
  tier: MilestoneTier,
  reducedMotion: boolean,
  hapticsEnabled = true
): void {
  if (!hapticsEnabled) return;
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      if (reducedMotion) {
        navigator.vibrate([26]);
        return;
      }
      const cfg = getMilestoneConfigByTier(tier);
      navigator.vibrate(cfg.hapticBrief.burstPatternMs);
    }
  } catch {
    // Ignore unsupported vibration hardware
  }
}

export function sendBackgroundUnlockNotification(tierName: string): void {
  try {
    if (
      typeof document === 'undefined' ||
      document.visibilityState !== 'hidden' ||
      typeof Notification === 'undefined'
    ) {
      return;
    }
    if (Notification.permission === 'granted') {
      new Notification('Karvaan Passport', {
        body: `You just unlocked ${tierName}. Come see your card.`,
      });
    }
  } catch {
    // Notification API blocked or unsupported
  }
}
