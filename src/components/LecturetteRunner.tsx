import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  Minus,
  Save,
  SkipForward,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  LecturetteAxisKey,
  LecturetteChecklistKey,
  MissionCompletionPayload,
  PracticeSession,
} from '../types';
import {
  createSessionId,
  getLocalDayKey,
  LECTURETTE_AXES,
  LECTURETTE_CHECKLIST_ITEMS,
} from '../utils/storage';
import { calculateLecturetteMissionXp } from '../utils/progression';
import { formatTimer, playChime, playWarningTick } from '../utils/audio';
import { useWakeLock } from '../utils/wakeLock';
import { VictoryModal } from './VictoryModal';

const PREP_SECONDS = 2 * 60 + 30; // 2m 30s
const SPEECH_SECONDS = 3 * 60; // 3m 00s
const WARNING_AT_SECONDS = 30; // Audio chime at 30s remaining

export interface SelectedLecturetteCard {
  topic: string;
  level: 'High' | 'Medium';
}

interface LecturetteRunnerProps {
  card: SelectedLecturetteCard;
  currentXp: number;
  onAwardXp: (xpAmount: number) => void;
  onSave: (session: PracticeSession) => void;
  onCancel: () => void;
}

type RunnerStage = 'prep' | 'speak' | 'victory' | 'evaluate';

export function LecturetteRunner({
  card,
  currentXp,
  onAwardXp,
  onSave,
  onCancel,
}: LecturetteRunnerProps) {
  const [stage, setStage] = useState<RunnerStage>('prep');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(PREP_SECONDS);
  const [paused, setPaused] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);

  // Victory state
  const [victoryPayload, setVictoryPayload] = useState<MissionCompletionPayload | null>(null);
  const [earnedXp, setEarnedXp] = useState<number>(0);

  // Microphone recording (strictly RAM-only)
  const [recordingActive, setRecordingActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micBarRef = useRef<HTMLDivElement | null>(null);

  // Monotonic + wall-clock timing refs
  const targetEndRef = useRef<number>(performance.now() + PREP_SECONDS * 1000);
  const wallEndRef = useRef<number>(Date.now() + PREP_SECONDS * 1000);
  const stageHandledRef = useRef<boolean>(false);
  const warningPlayedRef = useRef<boolean>(false);
  const lastWarnTickSecRef = useRef<number | null>(null);
  const sessionStartRef = useRef<number>(Date.now());
  const speechDurationRef = useRef<number>(0);
  const speechStartRef = useRef<number | null>(null);
  const xpAwardedRef = useRef<boolean>(false);

  // Evaluation form state
  const [checklist, setChecklist] = useState<Record<LecturetteChecklistKey, boolean>>({
    clearIntro: false,
    logicalBody: false,
    relevantData: false,
    realWorldExamples: false,
    strongQuote: false,
    meaningfulConclusion: false,
  });
  const [fillers, setFillers] = useState(0);
  const [pauses, setPauses] = useState(0);
  const [ratings, setRatings] = useState<Record<LecturetteAxisKey, number>>({
    content: 3,
    structure: 3,
    flow: 3,
    dataExamplesQuotes: 3,
    fluency: 3,
    confidence: 3,
    timeManagement: 3,
  });
  const [notes, setNotes] = useState('');

  useWakeLock(stage === 'prep' || stage === 'speak');

  const purgeAudioMemory = () => {
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (micCtxRef.current) {
      micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    mediaRecorderRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    audioChunksRef.current = [];

    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.removeAttribute('src');
      audioElRef.current.load();
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioUrl(null);
    setRecordingActive(false);
    setIsPlayingAudio(false);
    if (micBarRef.current) {
      micBarRef.current.style.width = '4%';
    }
  };

  useEffect(() => {
    return () => {
      purgeAudioMemory();
    };
  }, []);

  const startMicRecording = async () => {
    setMicError(null);
    audioChunksRef.current = [];
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Microphone API unavailable on this browser. Timer continues normally.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        micCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const updateMeter = () => {
          analyser.getByteTimeDomainData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const v = (dataArray[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / dataArray.length);
          const pct = Math.max(4, Math.min(100, Math.round(rms * 320)));
          if (micBarRef.current) {
            micBarRef.current.style.width = `${pct}%`;
          }
          analyserRafRef.current = requestAnimationFrame(updateMeter);
        };
        analyserRafRef.current = requestAnimationFrame(updateMeter);
      }

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const supportedType = preferredTypes.find(
        (t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)
      );

      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        if (analyserRafRef.current !== null) {
          cancelAnimationFrame(analyserRafRef.current);
          analyserRafRef.current = null;
        }
        if (micCtxRef.current) {
          micCtxRef.current.close().catch(() => {});
          micCtxRef.current = null;
        }
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
        }
        setRecordingActive(false);
        if (micBarRef.current) {
          micBarRef.current.style.width = '4%';
        }

        if (audioChunksRef.current.length > 0) {
          const blob = new Blob(audioChunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          const url = URL.createObjectURL(blob);
          audioUrlRef.current = url;
          setAudioUrl(url);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordingActive(true);
    } catch {
      setMicError('Microphone permission declined. Speech timer continues without audio playback.');
    }
  };

  const setStageDeadline = (seconds: number) => {
    const ms = seconds * 1000;
    targetEndRef.current = performance.now() + ms;
    wallEndRef.current = Date.now() + ms;
    stageHandledRef.current = false;
    lastWarnTickSecRef.current = null;
    setRemainingSeconds(seconds);
  };

  const enterSpeakingStage = () => {
    playChime('transition');
    setStage('speak');
    setPaused(false);
    warningPlayedRef.current = false;
    speechStartRef.current = Date.now();
    setStageDeadline(SPEECH_SECONDS);
    startMicRecording();
  };

  const enterVictoryStage = () => {
    playChime('complete');
    if (speechStartRef.current) {
      speechDurationRef.current = Math.max(1, Math.round((Date.now() - speechStartRef.current) / 1000));
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    } else if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    const totalDuration = Math.min(
      PREP_SECONDS + SPEECH_SECONDS,
      Math.max(speechDurationRef.current || 1, Math.round((Date.now() - sessionStartRef.current) / 1000))
    );
    const xp = calculateLecturetteMissionXp(card.level);

    if (!xpAwardedRef.current) {
      xpAwardedRef.current = true;
      setEarnedXp(xp);
      onAwardXp(xp);
      setVictoryPayload({
        title: `${card.level}-Level Lecturette`,
        subtitle: card.topic,
        durationSeconds: totalDuration,
        xpEarned: xp,
        previousXp: currentXp,
        newXp: currentXp + xp,
      });
    }

    setStage('victory');
  };

  const enterSpeakingRef = useRef(enterSpeakingStage);
  enterSpeakingRef.current = enterSpeakingStage;
  const enterVictoryRef = useRef(enterVictoryStage);
  enterVictoryRef.current = enterVictoryStage;

  // Timestamp-delta countdown loop + soft warning ticks in final 5 seconds
  useEffect(() => {
    if (stage === 'evaluate' || stage === 'victory' || paused) return;

    let rafId: number | null = null;
    let lastPaintedDecisecond = -1;

    const syncFromTimestamp = () => {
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

      if (stage === 'speak' && !warningPlayedRef.current && leftSec <= WARNING_AT_SECONDS && leftSec > 0) {
        warningPlayedRef.current = true;
        playChime('warning');
      }

      // Soft warning tick in the final 5 seconds
      const wholeSec = Math.ceil(leftSec);
      if (wholeSec >= 1 && wholeSec <= 5 && wholeSec !== lastWarnTickSecRef.current) {
        lastWarnTickSecRef.current = wholeSec;
        playWarningTick(wholeSec);
      }

      if (effectiveMs <= 0 && !stageHandledRef.current) {
        stageHandledRef.current = true;
        if (stage === 'prep') {
          enterSpeakingRef.current();
        } else if (stage === 'speak') {
          enterVictoryRef.current();
        }
      }
    };

    const tickFrame = () => {
      syncFromTimestamp();
      if (!stageHandledRef.current) {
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
  }, [stage, paused]);

  const togglePause = () => {
    if (paused) {
      setStageDeadline(remainingSeconds);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
        try {
          mediaRecorderRef.current.resume();
        } catch {
          // Ignore
        }
      }
      setPaused(false);
    } else {
      const monoLeftSec = Math.max(0, (targetEndRef.current - performance.now()) / 1000);
      setRemainingSeconds(monoLeftSec);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.pause();
        } catch {
          // Ignore
        }
      }
      setPaused(true);
    }
  };

  const toggleAudioPlay = () => {
    const el = audioElRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleVictoryContinue = () => {
    setStage('evaluate');
  };

  const handleSaveEvaluation = () => {
    const ratingValues = Object.values(ratings);
    const avgScore =
      Math.round((ratingValues.reduce((a, b) => a + b, 0) / ratingValues.length) * 100) / 100;

    const checkedCount = Object.values(checklist).filter(Boolean).length;
    const completionPct = Math.round((checkedCount / LECTURETTE_CHECKLIST_ITEMS.length) * 100);
    const totalDuration = Math.max(
      speechDurationRef.current || 1,
      Math.round((Date.now() - sessionStartRef.current) / 1000)
    );

    const now = new Date();
    const session: PracticeSession = {
      id: createSessionId(),
      date: now.toISOString(),
      dayKey: getLocalDayKey(now),
      testType: 'LECTURETTE',
      durationSeconds: Math.min(totalDuration, PREP_SECONDS + SPEECH_SECONDS),
      completionPct,
      evalScore: avgScore,
      xpEarned: earnedXp || calculateLecturetteMissionXp(card.level),
      details: {
        topic: card.topic,
        topicLevel: card.level,
        checklist: { ...checklist },
        fillers,
        pauses,
        ratings: { ...ratings },
        notes: notes.trim(),
      },
    };

    purgeAudioMemory();
    onSave(session);
  };

  const handleDiscardAndExit = () => {
    purgeAudioMemory();
    onCancel();
  };

  const totalForStage = stage === 'prep' ? PREP_SECONDS : SPEECH_SECONDS;
  const progressPct = Math.min(100, Math.max(0, ((totalForStage - remainingSeconds) / totalForStage) * 100));
  const isCriticalTime = remainingSeconds > 0 && remainingSeconds < 10;
  const isThirtySecCaution = stage === 'speak' && remainingSeconds <= 30 && remainingSeconds >= 10;

  if (stage === 'victory' && victoryPayload) {
    return (
      <VictoryModal
        payload={victoryPayload}
        ctaLabel="Open Audio Playback & Evaluation"
        extraNotice="Speech recording ready in RAM for immediate playback"
        onContinue={handleVictoryContinue}
      />
    );
  }

  if (stage === 'evaluate') {
    const checkedCount = Object.values(checklist).filter(Boolean).length;
    const avgPreview = (
      Object.values(ratings).reduce((a, b) => a + b, 0) / Object.values(ratings).length
    ).toFixed(1);

    return (
      <div className="fixed inset-0 z-50 bg-[#0B0E14] flex flex-col safe-top">
        <header className="px-4 sm:px-6 py-3 border-b border-slate-800 bg-[#0E121B] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs text-[#00E5FF] font-semibold truncate">
              {card.level}-Level Lecturette · Immediate Self-Evaluation
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-white truncate">{card.topic}</h2>
          </div>
          <button
            type="button"
            onClick={handleDiscardAndExit}
            aria-label="Discard evaluation and audio"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center tac-btn bg-[#141923] border border-slate-800 text-slate-300 hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-5 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))]">
          <div className="max-w-3xl mx-auto space-y-6">
            {/* In-Memory Audio Playback Bar */}
            <section className="tac-card-primary p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-[#00E5FF]" />
                  <span>Speech Playback</span>
                </h3>
                <span className="text-xs text-slate-400">RAM only · Discarded on Save</span>
              </div>

              {audioUrl ? (
                <div className="space-y-3">
                  <audio
                    ref={audioElRef}
                    src={audioUrl}
                    onLoadedMetadata={(e) => {
                      const dur = e.currentTarget.duration;
                      if (Number.isFinite(dur)) setAudioDuration(dur);
                    }}
                    onTimeUpdate={(e) => setAudioCurrentTime(e.currentTarget.currentTime)}
                    onPlay={() => setIsPlayingAudio(true)}
                    onPause={() => setIsPlayingAudio(false)}
                    onEnded={() => setIsPlayingAudio(false)}
                    className="hidden"
                  />
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={toggleAudioPlay}
                      className="min-h-[46px] min-w-[46px] tac-btn-primary flex items-center justify-center shrink-0"
                      aria-label={isPlayingAudio ? 'Pause playback' : 'Play recording'}
                    >
                      {isPlayingAudio ? (
                        <Pause className="w-5 h-5 fill-current" />
                      ) : (
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      )}
                    </button>
                    <div className="flex-1 flex flex-col gap-1">
                      <input
                        type="range"
                        min={0}
                        max={audioDuration || speechDurationRef.current || 1}
                        step={0.1}
                        value={audioCurrentTime}
                        onChange={(e) => {
                          const t = Number(e.target.value);
                          setAudioCurrentTime(t);
                          if (audioElRef.current) audioElRef.current.currentTime = t;
                        }}
                        className="w-full accent-[#00E5FF] h-2 bg-slate-800 cursor-pointer"
                      />
                      <div className="flex justify-between text-xs font-mono text-slate-400 tabular-nums">
                        <span>{formatTimer(audioCurrentTime)}</span>
                        <span>{formatTimer(audioDuration || speechDurationRef.current)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-400">
                  {micError || 'No audio clip captured for this speech.'}
                </p>
              )}
            </section>

            {/* Tap Counters: +1 Filler & +1 Pause */}
            <section className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="tac-card p-4 flex flex-col justify-between gap-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium text-slate-300">Fillers</span>
                  <span className="font-mono text-2xl font-bold text-white tabular-nums">{fillers}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFillers((v) => Math.max(0, v - 1))}
                    aria-label="Decrement fillers"
                    className="min-h-[44px] min-w-[44px] tac-btn bg-[#0D1119] border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFillers((v) => v + 1)}
                    className="flex-1 min-h-[44px] tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700 text-[#00E5FF] font-bold text-sm flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+1 Filler</span>
                  </button>
                </div>
              </div>

              <div className="tac-card p-4 flex flex-col justify-between gap-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium text-slate-300">Pauses</span>
                  <span className="font-mono text-2xl font-bold text-white tabular-nums">{pauses}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPauses((v) => Math.max(0, v - 1))}
                    aria-label="Decrement pauses"
                    className="min-h-[44px] min-w-[44px] tac-btn bg-[#0D1119] border border-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPauses((v) => v + 1)}
                    className="flex-1 min-h-[44px] tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700 text-[#00E5FF] font-bold text-sm flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>+1 Pause</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 6-Item Variables Checklist */}
            <section className="tac-card p-5 space-y-3">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-slate-800/80">
                <h3 className="text-base font-bold text-white">Variables Covered</h3>
                <span className="text-xs font-mono text-[#00E5FF] tabular-nums">
                  {checkedCount} / {LECTURETTE_CHECKLIST_ITEMS.length} ticked
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {LECTURETTE_CHECKLIST_ITEMS.map((item) => {
                  const checked = checklist[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        setChecklist((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                      }
                      className={`min-h-[48px] px-3.5 py-2.5 tac-btn border text-left flex items-center gap-3 ${
                        checked
                          ? 'bg-emerald-500/15 border-emerald-400/60 text-white'
                          : 'bg-[#0D1119] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-emerald-500 border-emerald-400 text-[#0B0E14]'
                            : 'border-slate-600 bg-transparent'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                      </span>
                      <span className="text-sm font-medium leading-snug">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 7-Axis 1-5 Tick Ratings */}
            <section className="tac-card p-5 space-y-4">
              <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-slate-800/80">
                <h3 className="text-base font-bold text-white">7-Axis Rating (1–5)</h3>
                <span className="text-xs font-mono text-[#00E5FF] tabular-nums">
                  Avg {avgPreview} / 5
                </span>
              </div>

              <div className="space-y-4">
                {LECTURETTE_AXES.map((axis) => (
                  <div key={axis.key} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-sm font-medium ${
                          axis.highlighted ? 'text-[#00E5FF]' : 'text-slate-200'
                        }`}
                      >
                        {axis.label}
                      </span>
                      <span className="text-xs font-mono text-slate-400 tabular-nums">
                        {ratings[axis.key]} / 5
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {[1, 2, 3, 4, 5].map((n) => {
                        const active = ratings[axis.key] === n;
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              setRatings((prev) => ({ ...prev, [axis.key]: n }))
                            }
                            className={`min-h-[44px] tac-btn font-mono text-sm font-bold border tabular-nums ${
                              active
                                ? 'bg-[#00E5FF] text-[#0B0E14] border-[#00E5FF]'
                                : 'bg-[#0D1119] text-slate-300 border-slate-800 hover:text-white'
                            }`}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Optional Notes */}
            <section className="tac-card p-5">
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Optional Speech Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Key facts to strengthen, transition phrases, or voice modulation feedback..."
                className="w-full bg-[#0D1119] border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
              />
            </section>
          </div>
        </div>

        {/* Sticky Save Footer */}
        <div className="fixed bottom-0 left-0 right-0 p-4 safe-bottom bg-[#0E121B]/95 backdrop-blur-md border-t border-slate-800">
          <div className="max-w-3xl mx-auto flex items-center gap-3">
            <button
              type="button"
              onClick={handleDiscardAndExit}
              className="min-h-[48px] px-4 tac-btn bg-[#141923] border border-slate-800 text-slate-300 hover:text-white text-sm font-medium"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSaveEvaluation}
              className="flex-1 min-h-[48px] px-5 tac-btn-primary text-sm flex items-center justify-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>Save Evaluation &amp; Discard Audio</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0E14] flex flex-col safe-top safe-bottom">
      <header className="px-4 sm:px-6 pb-3 pt-1 border-b border-slate-800/90 bg-[#0E121B] flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <p className="text-xs text-[#00E5FF] font-semibold">
            {card.level}-Level Topic · {stage === 'prep' ? 'Preparation (2m 30s)' : 'Speaking (3m 00s)'}
          </p>
          <h2 className="text-lg font-bold text-white truncate">Lecturette Active</h2>
        </div>
        <div
          className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums shrink-0 ${
            isCriticalTime
              ? 'text-[#FF2A55] tac-glow-crimson'
              : isThirtySecCaution
                ? 'text-[#818CF8]'
                : 'text-white'
          }`}
        >
          {formatTimer(remainingSeconds)}
        </div>
      </header>

      <div className="h-1.5 w-full bg-[#141923] shrink-0">
        <div
          className={`h-full transition-all duration-150 ${
            isCriticalTime
              ? 'bg-[#FF2A55]'
              : stage === 'speak'
                ? 'bg-[#00E5FF]'
                : 'bg-[#38BDF8]'
          }`}
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <main className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-3xl w-full mx-auto">
        <div
          className={`w-full p-7 sm:p-10 ${
            isCriticalTime
              ? 'tac-card-crimson'
              : stage === 'speak'
                ? 'tac-card-cyan'
                : 'tac-card-primary'
          }`}
        >
          <p className="text-xs font-medium text-slate-400 mb-3">
            {stage === 'prep'
              ? 'Structure your Intro, 3 Core Points, Data/Examples & Conclusion'
              : isCriticalTime
                ? 'Final 10 seconds — wrap up with your closing statement'
                : isThirtySecCaution
                  ? '30 seconds remaining — deliver your closing line & conclusion'
                  : 'Deliver clearly with steady pace, posture, and eye contact'}
          </p>

          <h1 className="text-2xl sm:text-4xl md:text-5xl font-extrabold text-white leading-tight max-w-2xl mx-auto">
            {card.topic}
          </h1>

          <div
            className={`mt-8 font-mono text-6xl sm:text-8xl font-bold tabular-nums tracking-tight ${
              isCriticalTime
                ? 'text-[#FF2A55] tac-glow-crimson'
                : isThirtySecCaution
                  ? 'text-[#818CF8]'
                  : 'text-white'
            }`}
          >
            {formatTimer(remainingSeconds)}
          </div>

          {/* Real-time Microphone Capture Indicator during Speaking */}
          {stage === 'speak' && (
            <div className="mt-8 w-full max-w-sm mx-auto tac-inset px-4 py-3">
              {recordingActive ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#00E5FF] font-semibold flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5" />
                      Recording in RAM for playback
                    </span>
                    <span className="font-mono text-slate-400">Chime at 00:30</span>
                  </div>
                  <div className="h-1.5 w-full bg-[#0B0E14] overflow-hidden">
                    <div
                      ref={micBarRef}
                      className="h-full bg-[#00E5FF] transition-[width] duration-75"
                      style={{ width: '4%' }}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-400 justify-center">
                  <MicOff className="w-3.5 h-3.5 text-[#00E5FF] shrink-0" />
                  <span>{micError || 'Preparing microphone...'}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="px-4 sm:px-6 pt-3 pb-1 border-t border-slate-800/90 bg-[#0E121B] shrink-0">
        {confirmExit ? (
          <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-200">End this Lecturette without saving?</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmExit(false)}
                className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] text-slate-200 text-sm font-medium"
              >
                Continue
              </button>
              <button
                type="button"
                onClick={handleDiscardAndExit}
                className="min-h-[44px] px-4 py-2 tac-btn bg-[#FF2A55] text-white text-sm font-bold"
              >
                Discard &amp; Exit
              </button>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setConfirmExit(true)}
              className="min-h-[44px] px-4 py-2 tac-btn bg-[#141923] border border-slate-800 text-slate-300 hover:text-white text-sm font-medium flex items-center gap-2"
            >
              <Square className="w-4 h-4" />
              <span>Exit</span>
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] border border-slate-700 text-white text-sm font-semibold flex items-center gap-2"
              >
                {paused ? <Play className="w-4 h-4 text-[#00E5FF]" /> : <Pause className="w-4 h-4" />}
                <span>{paused ? 'Resume' : 'Pause'}</span>
              </button>

              <button
                type="button"
                onClick={stage === 'prep' ? enterSpeakingStage : enterVictoryStage}
                className="min-h-[44px] px-4 py-2 tac-btn bg-[#00E5FF]/15 border border-[#00E5FF]/45 text-[#00E5FF] hover:bg-[#00E5FF]/25 text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
              >
                <SkipForward className="w-4 h-4" />
                <span>{stage === 'prep' ? 'Start Speech Now' : 'Finish & Claim XP'}</span>
              </button>
            </div>
          </div>
        )}
      </footer>
    </div>
  );
}
