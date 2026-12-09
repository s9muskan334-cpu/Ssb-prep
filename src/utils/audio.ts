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

function playSynthTone(
  ctx: AudioContext,
  startTime: number,
  frequency: number,
  duration: number,
  gainPeak: number,
  mainType: OscillatorType = 'sine',
  harmonicType: OscillatorType = 'triangle',
  harmonicRatio = 2
): void {
  const oscMain = ctx.createOscillator();
  const oscHarmonic = ctx.createOscillator();
  const gainNode = ctx.createGain();
  const harmonicGain = ctx.createGain();

  oscMain.type = mainType;
  oscMain.frequency.setValueAtTime(frequency, startTime);

  oscHarmonic.type = harmonicType;
  oscHarmonic.frequency.setValueAtTime(frequency * harmonicRatio, startTime);

  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.exponentialRampToValueAtTime(gainPeak, startTime + 0.012);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  harmonicGain.gain.setValueAtTime(0.0001, startTime);
  harmonicGain.gain.exponentialRampToValueAtTime(gainPeak * 0.24, startTime + 0.01);
  harmonicGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.65);

  oscMain.connect(gainNode);
  oscHarmonic.connect(harmonicGain);
  harmonicGain.connect(gainNode);
  gainNode.connect(ctx.destination);

  oscMain.start(startTime);
  oscHarmonic.start(startTime);
  oscMain.stop(startTime + duration + 0.03);
  oscHarmonic.stop(startTime + duration + 0.03);
}

/**
 * Sleek ~1.9-second brand-style sonic logo (cinematic sub-bass pulse + crystalline filtered brand chord)
 */
export function playStartupJingle(options?: { onlyIfRunning?: boolean }): boolean {
  return runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.015;

    // 1. Clean modern brand sub-bass impact (smooth pitch settle: 110Hz -> 73.42Hz D2)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(110, now);
    subOsc.frequency.exponentialRampToValueAtTime(73.42, now + 0.18);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.24, now + 0.025);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
    subOsc.connect(subGain);
    subGain.connect(ctx.destination);
    subOsc.start(now);
    subOsc.stop(now + 1.5);

    // 2. Signature two-pulse brand chime interval (A4 -> D5) into warm modern suspended chord
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(3600, now + 0.34);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 1.85);
    filter.Q.setValueAtTime(1.2, now);
    filter.connect(ctx.destination);

    const playFilteredVoice = (
      startOffset: number,
      freq: number,
      dur: number,
      peak: number,
      type: OscillatorType
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + startOffset);

      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peak, now + startOffset + 0.028);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + dur + 0.04);
    };

    // Lead-in brand pickup note (A4)
    playFilteredVoice(0.0, 440.0, 0.34, 0.14, 'triangle');
    playFilteredVoice(0.0, 880.0, 0.24, 0.05, 'sine');

    // Main iconic brand chord bloom (D5 + A5 + E6 + F#5 lush modern console signature)
    playFilteredVoice(0.16, 293.66, 1.65, 0.14, 'triangle'); // D4 anchor
    playFilteredVoice(0.16, 587.33, 1.65, 0.16, 'sine');     // D5 core
    playFilteredVoice(0.18, 880.0, 1.55, 0.11, 'sine');      // A5 open fifth
    playFilteredVoice(0.22, 1174.66, 1.45, 0.075, 'sine');   // D6 glass octave
    playFilteredVoice(0.26, 1318.51, 1.35, 0.055, 'sine');   // E6 add9 air shimmer
  }, options?.onlyIfRunning ?? false);
}

/**
 * Crisp metallic tactical click for every button press
 */
export function playClickSound(): void {
  runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.003;

    // Primary crisp metallic snap
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(1650, now);
    osc1.frequency.exponentialRampToValueAtTime(640, now + 0.032);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(3420, now);
    osc2.frequency.exponentialRampToValueAtTime(1800, now + 0.018);

    const metallicGain = ctx.createGain();
    metallicGain.gain.setValueAtTime(0.0001, now);
    metallicGain.gain.exponentialRampToValueAtTime(0.08, now + 0.002);
    metallicGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.15, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

    osc1.connect(gain);
    osc2.connect(metallicGain);
    metallicGain.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.048);
    osc2.stop(now + 0.03);
  });
}

/**
 * Crisp dual-step metallic latch for switching navigation tabs
 */
export function playTabSwitchSound(): void {
  runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.004;

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();
    const overGain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.setValueAtTime(1140, now + 0.034);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(2280, now + 0.034);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.15, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    overGain.gain.setValueAtTime(0.0001, now + 0.032);
    overGain.gain.exponentialRampToValueAtTime(0.06, now + 0.038);
    overGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    overtone.start(now + 0.032);
    osc.stop(now + 0.1);
    overtone.stop(now + 0.095);
  });
}

/**
 * Soft tactical warning tick during the final 5 seconds of any countdown timer
 */
export function playWarningTick(secondsLeft: number): void {
  runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.004;
    const isFinalThree = secondsLeft <= 3;
    const freq = isFinalThree ? 1120 : 880;
    const peak = isFinalThree ? 0.13 : 0.095;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.88, now + 0.065);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.085);
  });
}

export type ChimeVariant = 'transition' | 'warning' | 'complete' | 'word';

export function playChime(variant: ChimeVariant = 'transition'): void {
  runWithAudio((ctx) => {
    const now = ctx.currentTime + 0.01;

    switch (variant) {
      case 'word':
        // Crisp short single chime for 15-second WAT transitions
        playSynthTone(ctx, now, 987.77, 0.34, 0.24);
        break;
      case 'transition':
        // Clear two-tone brass bell for TAT / battery stage transitions
        playSynthTone(ctx, now, 880, 0.42, 0.26);
        playSynthTone(ctx, now + 0.13, 1174.66, 0.6, 0.24);
        break;
      case 'warning':
        // Distinct double alert for Lecturette 30 seconds remaining
        playSynthTone(ctx, now, 783.99, 0.3, 0.28);
        playSynthTone(ctx, now + 0.2, 1046.5, 0.42, 0.28);
        break;
      case 'complete':
        // Triumphant BOOYAH! victory chime on session completion
        playSynthTone(ctx, now, 523.25, 0.26, 0.22, 'triangle', 'sine');       // C5
        playSynthTone(ctx, now + 0.11, 659.25, 0.28, 0.23, 'triangle', 'sine'); // E5
        playSynthTone(ctx, now + 0.22, 783.99, 0.32, 0.24, 'triangle', 'sine'); // G5
        playSynthTone(ctx, now + 0.34, 1046.5, 1.05, 0.28, 'triangle', 'sine'); // C6
        playSynthTone(ctx, now + 0.34, 1318.51, 0.95, 0.15, 'sine', 'triangle'); // E6 shimmer
        playSynthTone(ctx, now + 0.34, 1567.98, 0.95, 0.1, 'sine', 'triangle'); // G6 crest
        break;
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
