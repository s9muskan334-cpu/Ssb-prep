// Web Audio API synthesizer for 100% offline tactical game SFX & SSB chimes

const SOUND_PREF_KEY = 'achiever_ssb_sound_enabled_v1';

let sharedAudioContext: AudioContext | null = null;
let soundEnabledState: boolean = (() => {
  if (typeof window === 'undefined') return true;
  try {
    const saved = window.localStorage.getItem(SOUND_PREF_KEY);
    return saved === null ? true : saved === 'true';
  } catch {
    return true;
  }
})();

export function isSoundEnabled(): boolean {
  return soundEnabledState;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabledState = enabled;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_PREF_KEY, String(enabled));
    } catch {
      // Ignore storage quota errors
    }
  }
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

function runWithAudio(fn: (ctx: AudioContext) => void, onlyIfRunning = false): boolean {
  if (!soundEnabledState) return false;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  if (ctx.state === 'running') {
    fn(ctx);
    return true;
  }

  if (onlyIfRunning) {
    return false;
  }

  ctx
    .resume()
    .then(() => {
      if (soundEnabledState && ctx.state === 'running') {
        fn(ctx);
      }
    })
    .catch(() => {});
  return true;
}

export function unlockAudio(): boolean {
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
    return false;
  }
  return ctx.state === 'running';
}

function playBrassyNote(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  frequency: number,
  duration: number,
  gainPeak: number
): void {
  const oscSaw = ctx.createOscillator();
  const oscTri = ctx.createOscillator();
  const noteGain = ctx.createGain();
  const sawGain = ctx.createGain();
  const triGain = ctx.createGain();

  oscSaw.type = 'sawtooth';
  oscSaw.frequency.setValueAtTime(frequency, startTime);

  oscTri.type = 'triangle';
  oscTri.frequency.setValueAtTime(frequency, startTime);

  sawGain.gain.setValueAtTime(0.45, startTime);
  triGain.gain.setValueAtTime(0.65, startTime);

  noteGain.gain.setValueAtTime(0.0001, startTime);
  noteGain.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.015);
  noteGain.gain.exponentialRampToValueAtTime(gainPeak * 0.65, startTime + Math.min(0.09, duration * 0.4));
  noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  oscSaw.connect(sawGain);
  oscTri.connect(triGain);
  sawGain.connect(noteGain);
  triGain.connect(noteGain);
  noteGain.connect(dest);

  oscSaw.start(startTime);
  oscTri.start(startTime);
  oscSaw.stop(startTime + duration + 0.02);
  oscTri.stop(startTime + duration + 0.02);
}

/**
 * 1. Mission Start Sound (Commando HUD):
 * Short, deep 3-note rising tactical synth power-up (~0.4s total)
 * 130Hz warm bass pulse layered with crisp triangle waves: C4 (261Hz) -> G4 (392Hz) -> C5 (523Hz)
 */
export function playStartupJingle(options?: { onlyIfRunning?: boolean }): boolean {
  return runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.008;

    // Warm 130Hz bass thump pulse
    const bassOsc = ctx.createOscillator();
    const bassGain = ctx.createGain();
    bassOsc.type = 'sine';
    bassOsc.frequency.setValueAtTime(130.81, now);
    bassOsc.frequency.exponentialRampToValueAtTime(98.0, now + 0.36);

    bassGain.gain.setValueAtTime(0.0001, now);
    bassGain.gain.exponentialRampToValueAtTime(0.28, now + 0.016);
    bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);

    bassOsc.connect(bassGain);
    bassGain.connect(ctx.destination);
    bassOsc.start(now);
    bassOsc.stop(now + 0.42);

    // Warm low-pass filter to keep triangle waves crisp and punchy without harshness
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.frequency.exponentialRampToValueAtTime(2800, now + 0.28);
    filter.Q.setValueAtTime(1.0, now);
    filter.connect(ctx.destination);

    // Rising 3-note tactical synth power-up: C4 (261Hz) -> G4 (392Hz) -> C5 (523Hz)
    const notes: [number, number, number, number][] = [
      [0.0, 261.63, 0.12, 0.2],
      [0.11, 392.0, 0.13, 0.22],
      [0.22, 523.25, 0.19, 0.25],
    ];

    for (const [offset, freq, dur, peak] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);

      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(peak, now + offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    }
  }, options?.onlyIfRunning ?? false);
}

/**
 * 2. Tactical Button Click:
 * Ultra-short (35ms), crisp low-mid mechanical trigger click (600Hz -> 180Hz rapid drop)
 */
export function playClickSound(): void {
  runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.002;
    const dur = 0.035;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1500, now);
    filter.connect(ctx.destination);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(600, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(filter);

    osc.start(now);
    osc.stop(now + dur + 0.008);
  });
}

/**
 * Tight mechanical trigger snap for tab switching (35ms low-mid gear equip feel, zero ringing)
 */
export function playTabSwitchSound(): void {
  runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.002;
    const dur = 0.035;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.connect(ctx.destination);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(600, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.24, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    // Subtle mechanical body thud for tab latch distinction
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(160, now);
    thud.frequency.exponentialRampToValueAtTime(90, now + 0.03);
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.exponentialRampToValueAtTime(0.14, now + 0.003);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    osc.connect(gain);
    gain.connect(filter);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);

    osc.start(now);
    thud.start(now);
    osc.stop(now + dur + 0.008);
    thud.stop(now + 0.038);
  });
}

/**
 * 3. Final 5-Second Countdown Pulse:
 * Soft, low-pitched tactical radar thud (220Hz muted sine pulse, 80ms) once per second
 */
export function playWarningTick(secondsLeft: number): void {
  runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.003;
    const dur = 0.08;
    const peak = secondsLeft <= 2 ? 0.24 : 0.19;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.connect(ctx.destination);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + dur);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    gain.connect(filter);

    osc.start(now);
    osc.stop(now + dur + 0.012);
  });
}

export type ChimeVariant = 'transition' | 'warning' | 'complete' | 'word';

export function playChime(variant: ChimeVariant = 'transition'): void {
  runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.008;

    switch (variant) {
      case 'word': {
        // Crisp low-mid tactical HUD blip for 15-second WAT word transitions (zero shrillness)
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1100, now);
        filter.connect(ctx.destination);

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(392.0, now);
        osc.frequency.exponentialRampToValueAtTime(329.63, now + 0.09);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.2, now + 0.007);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

        osc.connect(gain);
        gain.connect(filter);
        osc.start(now);
        osc.stop(now + 0.13);
        break;
      }

      case 'transition': {
        // Punchy 2-step warm tactical synth cue for TAT / battery / Lecturette stage transitions
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1800, now);
        filter.connect(ctx.destination);

        const notes: [number, number, number, number][] = [
          [0.0, 261.63, 0.11, 0.2],
          [0.1, 392.0, 0.18, 0.22],
        ];
        for (const [offset, freq, dur, peak] of notes) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + offset);
          gain.gain.setValueAtTime(0.0001, now + offset);
          gain.gain.exponentialRampToValueAtTime(peak, now + offset + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
          osc.connect(gain);
          gain.connect(filter);
          osc.start(now + offset);
          osc.stop(now + offset + dur + 0.02);
        }
        break;
      }

      case 'warning': {
        // Calm double low-mid tactical radar pulse for Lecturette 30 seconds remaining
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(750, now);
        filter.connect(ctx.destination);

        const pulses: [number, number][] = [
          [0.0, 220.0],
          [0.14, 293.66],
        ];
        for (const [offset, freq] of pulses) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + offset);
          gain.gain.setValueAtTime(0.0001, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.22, now + offset + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.1);
          osc.connect(gain);
          gain.connect(filter);
          osc.start(now + offset);
          osc.stop(now + offset + 0.12);
        }
        break;
      }

      case 'complete': {
        // 4. Victory Fanfare ("BOOYAH!", ~0.7s total):
        // Fast, triumphant 4-note brassy synth progression: C5 (523Hz) -> E5 (659Hz) -> G5 (784Hz) -> C6 (1046Hz)
        const brassFilter = ctx.createBiquadFilter();
        brassFilter.type = 'lowpass';
        brassFilter.frequency.setValueAtTime(1400, now);
        brassFilter.frequency.exponentialRampToValueAtTime(3000, now + 0.32);
        brassFilter.frequency.exponentialRampToValueAtTime(1600, now + 0.72);
        brassFilter.Q.setValueAtTime(0.9, now);
        brassFilter.connect(ctx.destination);

        // Warm sub-anchor under the victory hit
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(261.63, now + 0.27); // C4 warm sustain
        subGain.gain.setValueAtTime(0.0001, now + 0.27);
        subGain.gain.exponentialRampToValueAtTime(0.18, now + 0.3);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
        sub.connect(subGain);
        subGain.connect(ctx.destination);
        sub.start(now + 0.27);
        sub.stop(now + 0.74);

        // 4-note rising brassy progression
        playBrassyNote(ctx, brassFilter, now + 0.0, 523.25, 0.13, 0.19);   // C5
        playBrassyNote(ctx, brassFilter, now + 0.09, 659.25, 0.13, 0.2);   // E5
        playBrassyNote(ctx, brassFilter, now + 0.18, 783.99, 0.14, 0.21);  // G5
        playBrassyNote(ctx, brassFilter, now + 0.27, 1046.5, 0.44, 0.24);  // C6 lead sustain
        // Warm chord sustain underneath final C6
        playBrassyNote(ctx, brassFilter, now + 0.27, 523.25, 0.42, 0.11);  // C5 chord body
        playBrassyNote(ctx, brassFilter, now + 0.27, 783.99, 0.42, 0.1);   // G5 fifth body
        break;
      }
    }
  });
}

export function formatTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationShort(totalSeconds: number): string {
  const mins = Math.round(totalSeconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function formatDurationPrecise(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}
