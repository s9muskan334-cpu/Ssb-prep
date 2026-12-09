import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, SkipForward, Square, CheckCircle2 } from 'lucide-react';
import { CompletedPsychRun, PsychRunMode, PsychTestType, TatSlideAsset } from '../types';
import { SDT_PROMPTS } from '../utils/storage';
import { formatTimer, playChime, playWarningTick } from '../utils/audio';
import { useWakeLock } from '../utils/wakeLock';
import { SrtPdfViewer } from './SrtPdfViewer';

const TAT_OBSERVE_SECONDS = 30;
const TAT_WRITE_SECONDS = 4 * 60; // 4 minutes
const WAT_WORD_SECONDS = 15;
const SDT_TOTAL_SECONDS = 15 * 60; // 15 minutes

interface PsychRunnerProps {
  mode: PsychRunMode;
  tatImages: TatSlideAsset[];
  watWords: string[];
  srtFile: File | null;
  srtTotalCount: number;
  srtDurationMinutes: number;
  onComplete: (result: CompletedPsychRun) => void;
  onCancel: () => void;
}

type TatPhase = 'observe' | 'write';

export function PsychRunner({
  mode,
  tatImages,
  watWords,
  srtFile,
  srtTotalCount,
  srtDurationMinutes,
  onComplete,
  onCancel,
}: PsychRunnerProps) {
  const srtTotalSeconds = Math.max(60, Math.round(srtDurationMinutes * 60));
  const sequence: PsychTestType[] = useMemo(() => {
    if (mode === 'FULL_BATTERY') return ['TAT', 'WAT', 'SRT', 'SDT'];
    return [mode];
  }, [mode]);

  // Build effective TAT slides: if exactly 11 images uploaded, auto-append 12th Blank Slide (4m)
  const effectiveTatSlides: TatSlideAsset[] = useMemo(() => {
    if (tatImages.length === 11) {
      return [
        ...tatImages,
        {
          id: 'tat-blank-12',
          name: 'Blank Slide',
          url: '',
          isBlank: true,
        },
      ];
    }
    return tatImages;
  }, [tatImages]);

  const [stageIndex, setStageIndex] = useState(0);
  const currentTest = sequence[stageIndex];

  // Sub-state for TAT & WAT
  const [tatIndex, setTatIndex] = useState(0);
  const [tatPhase, setTatPhase] = useState<TatPhase>(() =>
    effectiveTatSlides[0]?.isBlank ? 'write' : 'observe'
  );
  const [watIndex, setWatIndex] = useState(0);
  const [srtLocked, setSrtLocked] = useState(false);

  const getInitialSecondsForTest = (test: PsychTestType): number => {
    switch (test) {
      case 'TAT':
        return effectiveTatSlides[0]?.isBlank ? TAT_WRITE_SECONDS : TAT_OBSERVE_SECONDS;
      case 'WAT':
        return WAT_WORD_SECONDS;
      case 'SRT':
        return srtTotalSeconds;
      case 'SDT':
        return SDT_TOTAL_SECONDS;
    }
  };

  const [remainingSeconds, setRemainingSeconds] = useState<number>(() =>
    getInitialSecondsForTest(sequence[0])
  );
  const [paused, setPaused] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);

  // Track exact elapsed time per completed test using monotonic performance.now()
  const stageStartedAtRef = useRef<number>(performance.now());
  const pausedDurationRef = useRef<number>(0);
  const pauseStartedAtRef = useRef<number | null>(null);
  const completedStagesRef = useRef<CompletedPsychRun['completedTests']>([]);
  const targetEndRef = useRef<number>(performance.now() + getInitialSecondsForTest(sequence[0]) * 1000);
  const wallEndRef = useRef<number>(Date.now() + getInitialSecondsForTest(sequence[0]) * 1000);
  const finishedRef = useRef<boolean>(false);
  const segmentHandledRef = useRef<boolean>(false);
  const lastWarnTickSecRef = useRef<number | null>(null);

  useWakeLock(!srtLocked || mode === 'FULL_BATTERY');

  const setSegmentDeadline = (seconds: number) => {
    const ms = seconds * 1000;
    targetEndRef.current = performance.now() + ms;
    wallEndRef.current = Date.now() + ms;
    segmentHandledRef.current = false;
    lastWarnTickSecRef.current = null;
    setRemainingSeconds(seconds);
  };

  const recordCurrentStageElapsed = (test: PsychTestType) => {
    const now = performance.now();
    const extraPause = pauseStartedAtRef.current ? now - pauseStartedAtRef.current : 0;
    const elapsedMs = Math.max(1000, now - stageStartedAtRef.current - pausedDurationRef.current - extraPause);
    const durationSeconds = Math.round(elapsedMs / 1000);

    const existing = completedStagesRef.current.find((c) => c.testType === test);
    if (!existing) {
      completedStagesRef.current.push({
        testType: test,
        durationSeconds,
        metaCount:
          test === 'TAT'
            ? effectiveTatSlides.length
            : test === 'WAT'
              ? watWords.length
              : test === 'SRT'
                ? Math.max(1, srtTotalCount)
                : undefined,
        watWordsUsed: test === 'WAT' ? [...watWords] : undefined,
        srtTotalCount: test === 'SRT' ? Math.max(1, srtTotalCount) : undefined,
      });
    }
  };

  const resetStageClock = (seconds: number) => {
    stageStartedAtRef.current = performance.now();
    pausedDurationRef.current = 0;
    pauseStartedAtRef.current = null;
    setSegmentDeadline(seconds);
  };

  const finishBattery = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    playChime('complete');
    onComplete({
      mode,
      completedTests: [...completedStagesRef.current],
    });
  };

  const advanceToNextStage = () => {
    recordCurrentStageElapsed(currentTest);

    const nextIdx = stageIndex + 1;
    if (nextIdx >= sequence.length) {
      finishBattery();
      return;
    }

    const nextTest = sequence[nextIdx];
    playChime('transition');
    setStageIndex(nextIdx);
    setSrtLocked(false);

    if (nextTest === 'TAT') {
      setTatIndex(0);
      const isBlank = Boolean(effectiveTatSlides[0]?.isBlank);
      setTatPhase(isBlank ? 'write' : 'observe');
      resetStageClock(isBlank ? TAT_WRITE_SECONDS : TAT_OBSERVE_SECONDS);
    } else if (nextTest === 'WAT') {
      setWatIndex(0);
      resetStageClock(WAT_WORD_SECONDS);
    } else if (nextTest === 'SRT') {
      resetStageClock(srtTotalSeconds);
    } else if (nextTest === 'SDT') {
      resetStageClock(SDT_TOTAL_SECONDS);
    }
  };

  const handleSegmentExpire = () => {
    if (currentTest === 'TAT') {
      const currentSlide = effectiveTatSlides[tatIndex];
      if (tatPhase === 'observe' && !currentSlide?.isBlank) {
        playChime('transition');
        setTatPhase('write');
        setSegmentDeadline(TAT_WRITE_SECONDS);
        return;
      }

      const nextSlideIdx = tatIndex + 1;
      if (nextSlideIdx < effectiveTatSlides.length) {
        const nextSlide = effectiveTatSlides[nextSlideIdx];
        playChime('transition');
        setTatIndex(nextSlideIdx);
        const nextPhase: TatPhase = nextSlide.isBlank ? 'write' : 'observe';
        setTatPhase(nextPhase);
        const secs = nextPhase === 'write' ? TAT_WRITE_SECONDS : TAT_OBSERVE_SECONDS;
        setSegmentDeadline(secs);
      } else {
        advanceToNextStage();
      }
      return;
    }

    if (currentTest === 'WAT') {
      const nextWordIdx = watIndex + 1;
      if (nextWordIdx < watWords.length) {
        playChime('word');
        setWatIndex(nextWordIdx);
        setSegmentDeadline(WAT_WORD_SECONDS);
      } else {
        advanceToNextStage();
      }
      return;
    }

    if (currentTest === 'SRT') {
      // Strictly lock and clear PDF viewer immediately
      setSrtLocked(true);
      recordCurrentStageElapsed('SRT');
      if (stageIndex + 1 < sequence.length) {
        playChime('transition');
        window.setTimeout(() => {
          const nextIdx = stageIndex + 1;
          setStageIndex(nextIdx);
          setSrtLocked(false);
          resetStageClock(SDT_TOTAL_SECONDS);
        }, 1200);
      } else {
        // Trigger Victory screen right after PDF lock confirmation
        window.setTimeout(() => {
          finishBattery();
        }, 700);
      }
      return;
    }

    if (currentTest === 'SDT') {
      advanceToNextStage();
    }
  };

  const handleSegmentExpireRef = useRef(handleSegmentExpire);
  handleSegmentExpireRef.current = handleSegmentExpire;

  // Timestamp-delta countdown loop + soft warning ticks in final 5 seconds
  useEffect(() => {
    if (paused || srtLocked || finishedRef.current) return;

    let rafId: number | null = null;
    let lastPaintedDecisecond = -1;

    const syncFromTimestamp = () => {
      if (finishedRef.current) return;
      const monoLeftMs = targetEndRef.current - performance.now();
      const wallLeftMs = wallEndRef.current - Date.now();
      const effectiveMs =
        Math.abs(monoLeftMs - wallLeftMs) > 1500
          ? Math.max(0, wallLeftMs)
          : Math.max(0, monoLeftMs);

      const leftSec = effectiveMs / 1000;
      const decisecond = Math.ceil(leftSec * 10);

      if (decisecond !== lastPaintedDecisecond) {
        lastPaintedDecisecond = decisecond;
        setRemainingSeconds(leftSec);
      }

      // Soft warning tick in the final 5 seconds (5, 4, 3, 2, 1)
      const wholeSec = Math.ceil(leftSec);
      if (wholeSec >= 1 && wholeSec <= 5 && wholeSec !== lastWarnTickSecRef.current) {
        lastWarnTickSecRef.current = wholeSec;
        playWarningTick(wholeSec);
      }

      if (effectiveMs <= 0 && !segmentHandledRef.current) {
        segmentHandledRef.current = true;
        handleSegmentExpireRef.current();
      }
    };

    const tickFrame = () => {
      syncFromTimestamp();
      if (!finishedRef.current) {
        rafId = window.requestAnimationFrame(tickFrame);
      }
    };

    rafId = window.requestAnimationFrame(tickFrame);
    const fallbackInterval = window.setInterval(syncFromTimestamp, 250);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncFromTimestamp();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.clearInterval(fallbackInterval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [paused, srtLocked]);

  const togglePause = () => {
    if (paused) {
      if (pauseStartedAtRef.current) {
        pausedDurationRef.current += performance.now() - pauseStartedAtRef.current;
        pauseStartedAtRef.current = null;
      }
      setSegmentDeadline(remainingSeconds);
      setPaused(false);
    } else {
      const monoLeftSec = Math.max(0, (targetEndRef.current - performance.now()) / 1000);
      setRemainingSeconds(monoLeftSec);
      pauseStartedAtRef.current = performance.now();
      setPaused(true);
    }
  };

  const handleSkipStep = () => {
    if (currentTest === 'TAT' || currentTest === 'WAT') {
      handleSegmentExpire();
    } else {
      advanceToNextStage();
    }
  };

  const currentSegmentTotal = useMemo(() => {
    if (currentTest === 'TAT') {
      return tatPhase === 'observe' ? TAT_OBSERVE_SECONDS : TAT_WRITE_SECONDS;
    }
    if (currentTest === 'WAT') return WAT_WORD_SECONDS;
    if (currentTest === 'SRT') return srtTotalSeconds;
    return SDT_TOTAL_SECONDS;
  }, [currentTest, tatPhase, srtTotalSeconds]);

  const progressPct = Math.min(
    100,
    Math.max(0, ((currentSegmentTotal - remainingSeconds) / currentSegmentTotal) * 100)
  );

  // Crimson Red (#FF2A55) strictly when timer drops below 10 seconds
  const isCriticalTime = !srtLocked && remainingSeconds > 0 && remainingSeconds < 10;

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0E14] flex flex-col safe-top safe-bottom">
      {/* Top Runner HUD Header */}
      <header className="px-4 sm:px-6 pb-3 pt-1 border-b border-slate-800/90 bg-[#0E121B] flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-[#00E5FF] whitespace-nowrap">
              {mode === 'FULL_BATTERY'
                ? `Full Battery · Stage ${stageIndex + 1} of ${sequence.length}`
                : `${currentTest} Session`}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {currentTest === 'TAT' &&
                `Slide ${tatIndex + 1} of ${effectiveTatSlides.length} · ${
                  effectiveTatSlides[tatIndex]?.isBlank
                    ? 'Blank Slide (Write)'
                    : tatPhase === 'observe'
                      ? 'Observe Picture'
                      : 'Write Story'
                }`}
              {currentTest === 'WAT' && `Word ${watIndex + 1} of ${watWords.length}`}
              {currentTest === 'SRT' &&
                (srtLocked ? 'Locked & Cleared' : `${srtDurationMinutes}-Min Booklet`)}
              {currentTest === 'SDT' && 'Self-Description Board'}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white truncate">
            {currentTest === 'TAT' && 'Thematic Apperception Test'}
            {currentTest === 'WAT' && 'Word Association Test'}
            {currentTest === 'SRT' && 'Situation Reaction Test'}
            {currentTest === 'SDT' && 'Self-Description Test'}
          </h2>
        </div>

        {/* Countdown Display — Crimson Red (#FF2A55) below 10 seconds */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums tracking-tight transition-colors ${
              isCriticalTime ? 'text-[#FF2A55] tac-glow-crimson' : 'text-white'
            }`}
          >
            {formatTimer(remainingSeconds)}
          </div>
        </div>
      </header>

      {/* Thin Tactical Progress Line */}
      <div className="h-1.5 w-full bg-[#141923] shrink-0 overflow-hidden">
        <div
          className={`h-full transition-all duration-150 ${
            isCriticalTime ? 'bg-[#FF2A55]' : 'bg-gradient-to-r from-[#0EA5E9] to-[#00E5FF]'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Content Stage */}
      <main className="flex-1 min-h-0 flex flex-col px-4 sm:px-6 pt-4 sm:pt-6 pb-10 overflow-y-auto">
        {/* TAT VIEW */}
        {currentTest === 'TAT' && (
          <div className="flex-1 flex flex-col items-center justify-center max-w-4xl w-full mx-auto">
            {effectiveTatSlides[tatIndex]?.isBlank ? (
              <div
                className={`w-full max-w-2xl p-8 sm:p-12 text-center ${
                  isCriticalTime ? 'tac-card-crimson' : 'tac-card-primary'
                }`}
              >
                <p className="text-sm font-semibold text-[#00E5FF] mb-3">
                  Slide {tatIndex + 1} of {effectiveTatSlides.length} · Blank Slide
                </p>
                <h3 className="text-2xl sm:text-3xl font-bold text-white mb-4">
                  Imagine a picture and write your story
                </h3>
                <p className="text-sm sm:text-base text-slate-400 max-w-lg mx-auto">
                  Write what led to the situation, what is happening right now, and the final outcome within 4 minutes.
                </p>
                <div
                  className={`mt-8 font-mono text-5xl sm:text-6xl font-bold tabular-nums ${
                    isCriticalTime ? 'text-[#FF2A55] tac-glow-crimson' : 'text-white'
                  }`}
                >
                  {formatTimer(remainingSeconds)}
                </div>
              </div>
            ) : tatPhase === 'observe' ? (
              <div className="w-full flex-1 flex flex-col items-center justify-center min-h-0">
                <div
                  className={`w-full max-w-3xl aspect-[4/3] max-h-[65vh] overflow-hidden flex items-center justify-center p-1 ${
                    isCriticalTime ? 'tac-card-crimson' : 'tac-card'
                  }`}
                >
                  <img
                    src={effectiveTatSlides[tatIndex]?.url}
                    alt={`TAT Slide ${tatIndex + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                </div>
                <p className="mt-4 text-sm text-slate-300 font-medium">
                  Observe carefully · Writing starts automatically in{' '}
                  <span
                    className={`font-mono font-bold tabular-nums ${
                      isCriticalTime ? 'text-[#FF2A55]' : 'text-[#00E5FF]'
                    }`}
                  >
                    {Math.ceil(remainingSeconds)}s
                  </span>
                </p>
              </div>
            ) : (
              <div
                className={`w-full max-w-2xl p-8 sm:p-12 text-center ${
                  isCriticalTime ? 'tac-card-crimson' : 'tac-card-primary'
                }`}
              >
                <p className="text-sm font-semibold text-[#00E5FF] mb-3">
                  Picture {tatIndex + 1} of {effectiveTatSlides.length} · Writing Phase
                </p>
                <h3 className="text-2xl sm:text-3xl font-bold text-white mb-3">
                  Write Your Story Now
                </h3>
                <p className="text-sm sm:text-base text-slate-400 max-w-md mx-auto">
                  The picture has cleared. Complete your story before the 4-minute chime sounds.
                </p>
                <div
                  className={`mt-8 font-mono text-5xl sm:text-7xl font-bold tabular-nums ${
                    isCriticalTime ? 'text-[#FF2A55] tac-glow-crimson' : 'text-white'
                  }`}
                >
                  {formatTimer(remainingSeconds)}
                </div>
              </div>
            )}
          </div>
        )}

        {/* WAT VIEW */}
        {currentTest === 'WAT' && (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-4">
            <div
              className={`w-full max-w-3xl p-8 sm:p-12 ${
                isCriticalTime ? 'tac-card-crimson' : 'tac-card-primary'
              }`}
            >
              <p className="text-sm font-mono text-slate-400 mb-6 tabular-nums">
                Word {watIndex + 1} of {watWords.length}
              </p>
              <div className="text-5xl sm:text-7xl md:text-8xl font-extrabold text-white tracking-tight font-display break-words leading-tight">
                {watWords[watIndex]}
              </div>
              <div
                className={`mt-10 font-mono text-3xl font-bold tabular-nums ${
                  isCriticalTime ? 'text-[#FF2A55] tac-glow-crimson' : 'text-[#00E5FF]'
                }`}
              >
                {Math.ceil(remainingSeconds)}s
              </div>
            </div>
          </div>
        )}

        {/* SRT VIEW */}
        {currentTest === 'SRT' && (
          <div className="flex-1 flex flex-col min-h-0 max-w-5xl w-full mx-auto">
            <SrtPdfViewer
              file={srtFile}
              locked={srtLocked}
              durationMinutes={srtDurationMinutes}
            />
            {srtLocked && mode === 'SRT' && (
              <div className="mt-4 flex justify-center">
                <button
                  type="button"
                  onClick={finishBattery}
                  className="min-h-[48px] px-6 py-3 tac-btn-primary text-sm flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Proceed to Victory &amp; Evaluation</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* SDT VIEW */}
        {currentTest === 'SDT' && (
          <div className="max-w-4xl w-full mx-auto my-auto">
            <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-xl sm:text-2xl font-bold text-white">
                Self-Description Prompts
              </h3>
              <p className="text-xs sm:text-sm text-slate-400">
                Write concise, honest paragraphs for all 5 perspectives within 15 minutes
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
              {SDT_PROMPTS.map((prompt) => (
                <div
                  key={prompt.id}
                  className={`tac-card p-4 sm:p-5 ${
                    prompt.id === 5 ? 'md:col-span-2' : ''
                  }`}
                >
                  <div className="flex items-baseline gap-2.5 mb-1.5">
                    <span className="font-mono text-xs font-bold text-[#00E5FF] tabular-nums">
                      0{prompt.id}.
                    </span>
                    <h4 className="text-base sm:text-lg font-bold text-white">{prompt.title}</h4>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{prompt.guidance}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Runner Controls */}
      <footer className="px-4 sm:px-6 pt-3 pb-1 border-t border-slate-800/90 bg-[#0E121B] shrink-0">
        {confirmExit ? (
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-200">End this active test without saving?</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] text-slate-200 text-sm font-medium hover:bg-[#242E40]"
              >
                Continue Test
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[44px] px-4 py-2 tac-btn bg-[#FF2A55] text-white text-sm font-bold hover:brightness-110"
              >
                Discard &amp; Exit
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setConfirmExit(true)}
              className="min-h-[44px] px-3.5 sm:px-4 py-2 tac-btn bg-[#141923] border border-slate-800 text-slate-300 hover:text-white text-sm font-medium flex items-center gap-2 whitespace-nowrap"
            >
              <Square className="w-4 h-4" />
              <span>Exit</span>
            </button>

            <div className="flex items-center gap-2 sm:gap-3">
              {!srtLocked && (
                <button
                  type="button"
                  onClick={togglePause}
                  className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] border border-slate-700 text-white text-sm font-semibold flex items-center gap-2 hover:bg-[#242E40] whitespace-nowrap"
                >
                  {paused ? (
                    <Play className="w-4 h-4 text-[#00E5FF]" />
                  ) : (
                    <Pause className="w-4 h-4" />
                  )}
                  <span>{paused ? 'Resume' : 'Pause'}</span>
                </button>
              )}

              {!srtLocked && (
                <button
                  type="button"
                  onClick={handleSkipStep}
                  className="min-h-[44px] px-4 py-2 tac-btn bg-[#00E5FF]/15 border border-[#00E5FF]/45 text-[#00E5FF] hover:bg-[#00E5FF]/25 text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
                >
                  <SkipForward className="w-4 h-4" />
                  <span>
                    {currentTest === 'TAT'
                      ? tatPhase === 'observe'
                        ? 'Write Now'
                        : tatIndex + 1 < effectiveTatSlides.length
                          ? 'Next Slide'
                          : stageIndex + 1 < sequence.length
                            ? 'Next Test'
                            : 'Finish'
                      : currentTest === 'WAT'
                        ? watIndex + 1 < watWords.length
                          ? 'Next Word'
                          : stageIndex + 1 < sequence.length
                            ? 'Next Test'
                            : 'Finish'
                        : stageIndex + 1 < sequence.length
                          ? 'Next Test'
                          : 'Finish'}
                  </span>
                </button>
              )}

              {mode === 'FULL_BATTERY' && !srtLocked && (
                <button
                  type="button"
                  onClick={advanceToNextStage}
                  className="hidden sm:flex min-h-[44px] px-4 py-2 tac-btn bg-[#141923] border border-slate-800 text-slate-300 hover:text-white text-sm font-medium whitespace-nowrap"
                >
                  {stageIndex + 1 < sequence.length
                    ? `Skip to ${sequence[stageIndex + 1]}`
                    : 'Complete Battery'}
                </button>
              )}
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
