import { useMemo, useState } from 'react';
import { Check, CheckCheck, Minus, Plus, RotateCcw, Save, X } from 'lucide-react';
import {
  AttemptStatus,
  CompletedPsychRun,
  PracticeSession,
  QualityRating,
} from '../types';
import { createSessionId, getLocalDayKey } from '../utils/storage';
import { formatDurationShort } from '../utils/audio';
import { formatNumberRanges } from '../utils/analytics';

interface PsychEvaluationProps {
  completedRun: CompletedPsychRun;
  onSave: (sessions: PracticeSession[]) => void;
  onReattemptWat: (sessionsToSave: PracticeSession[], wordsToRetry: string[]) => void;
  onDiscard: () => void;
}

function qualityToScore(q: QualityRating): number {
  if (q === 'High') return 5;
  if (q === 'Medium') return 3;
  return 1;
}

export function PsychEvaluation({
  completedRun,
  onSave,
  onReattemptWat,
  onDiscard,
}: PsychEvaluationProps) {
  const tatMeta = completedRun.completedTests.find((t) => t.testType === 'TAT');
  const watMeta = completedRun.completedTests.find((t) => t.testType === 'WAT');
  const srtMeta = completedRun.completedTests.find((t) => t.testType === 'SRT');
  const sdtMeta = completedRun.completedTests.find((t) => t.testType === 'SDT');

  // TAT state
  const totalTatSlides = tatMeta?.metaCount || 12;
  const [tatCompleted, setTatCompleted] = useState(totalTatSlides);
  const [tatOnTime, setTatOnTime] = useState(true);
  const [tatQuality, setTatQuality] = useState<QualityRating>('Medium');
  const [tatNotes, setTatNotes] = useState('');

  // WAT manual word-by-word evaluation state
  const watWordList = useMemo(() => {
    if (watMeta?.watWordsUsed && watMeta.watWordsUsed.length > 0) {
      return watMeta.watWordsUsed;
    }
    const count = watMeta?.metaCount || 0;
    return Array.from({ length: count }, (_, idx) => `Word ${idx + 1}`);
  }, [watMeta]);

  const [watStatuses, setWatStatuses] = useState<Record<number, AttemptStatus>>(() => {
    const initial: Record<number, AttemptStatus> = {};
    watWordList.forEach((_, idx) => {
      initial[idx] = 'missed';
    });
    return initial;
  });

  // SRT manual number-by-number evaluation state
  const srtTotalCount = Math.max(1, srtMeta?.srtTotalCount || srtMeta?.metaCount || 60);
  const [srtStatuses, setSrtStatuses] = useState<Record<number, AttemptStatus>>(() => {
    const initial: Record<number, AttemptStatus> = {};
    for (let num = 1; num <= srtTotalCount; num++) {
      initial[num] = 'missed';
    }
    return initial;
  });

  // SDT state
  const [sdtWithin15m, setSdtWithin15m] = useState(true);
  const [sdtClarity, setSdtClarity] = useState(4);

  const clampCount = (value: number, max: number) => Math.max(0, Math.min(max, value));

  const watSummary = useMemo(() => {
    const total = Math.max(1, watWordList.length);
    let fully = 0;
    let partial = 0;
    let missed = 0;
    const partialWords: string[] = [];
    const missedWords: string[] = [];
    const reviewItems: { index: number; word: string; status: 'partial' | 'missed' }[] = [];

    watWordList.forEach((word, idx) => {
      const status = watStatuses[idx] || 'missed';
      if (status === 'fully') {
        fully += 1;
      } else if (status === 'partial') {
        partial += 1;
        partialWords.push(word);
        reviewItems.push({ index: idx + 1, word, status: 'partial' });
      } else {
        missed += 1;
        missedWords.push(word);
        reviewItems.push({ index: idx + 1, word, status: 'missed' });
      }
    });

    const fullyPct = Math.round((fully / total) * 100);
    const partialPct = Math.round((partial / total) * 100);
    const missedPct = Math.max(0, 100 - fullyPct - partialPct);

    return {
      total: watWordList.length,
      fully,
      partial,
      missed,
      fullyPct,
      partialPct,
      missedPct,
      partialWords,
      missedWords,
      reviewItems,
      retryWords: reviewItems.map((item) => item.word),
    };
  }, [watWordList, watStatuses]);

  const srtSummary = useMemo(() => {
    let fully = 0;
    let partial = 0;
    let missed = 0;
    const partialNumbers: number[] = [];
    const missedNumbers: number[] = [];

    for (let num = 1; num <= srtTotalCount; num++) {
      const status = srtStatuses[num] || 'missed';
      if (status === 'fully') {
        fully += 1;
      } else if (status === 'partial') {
        partial += 1;
        partialNumbers.push(num);
      } else {
        missed += 1;
        missedNumbers.push(num);
      }
    }

    const fullyPct = Math.round((fully / srtTotalCount) * 100);
    const partialPct = Math.round((partial / srtTotalCount) * 100);
    const missedPct = Math.max(0, 100 - fullyPct - partialPct);

    return {
      total: srtTotalCount,
      fully,
      partial,
      missed,
      fullyPct,
      partialPct,
      missedPct,
      partialNumbers,
      missedNumbers,
      partialRangeText: formatNumberRanges(partialNumbers),
      missedRangeText: formatNumberRanges(missedNumbers),
    };
  }, [srtTotalCount, srtStatuses]);

  const markAllWatFully = () => {
    const next: Record<number, AttemptStatus> = {};
    watWordList.forEach((_, idx) => {
      next[idx] = 'fully';
    });
    setWatStatuses(next);
  };

  const markAllSrtFully = () => {
    const next: Record<number, AttemptStatus> = {};
    for (let num = 1; num <= srtTotalCount; num++) {
      next[num] = 'fully';
    }
    setSrtStatuses(next);
  };

  const buildSessions = (): PracticeSession[] => {
    const now = new Date();
    const date = now.toISOString();
    const dayKey = getLocalDayKey(now);
    const sessions: PracticeSession[] = [];
    const stageCount = Math.max(1, completedRun.completedTests.length);
    const perStageXp = completedRun.xpAwarded
      ? Math.round(completedRun.xpAwarded / stageCount)
      : undefined;

    if (tatMeta) {
      const clampedStories = clampCount(tatCompleted, totalTatSlides);
      sessions.push({
        id: createSessionId(),
        date,
        dayKey,
        testType: 'TAT',
        durationSeconds: tatMeta.durationSeconds,
        completionPct: Math.round((clampedStories / Math.max(1, totalTatSlides)) * 100),
        evalScore: qualityToScore(tatQuality),
        xpEarned: perStageXp,
        olqs: completedRun.olqsLogged,
        details: {
          storiesCompleted: clampedStories,
          totalSlides: totalTatSlides,
          finishedOnTime: tatOnTime,
          quality: tatQuality,
          notes: tatNotes.trim(),
        },
      });
    }

    if (watMeta) {
      const denom = Math.max(1, watSummary.total);
      sessions.push({
        id: createSessionId(),
        date,
        dayKey,
        testType: 'WAT',
        durationSeconds: watMeta.durationSeconds,
        completionPct: Math.round(((watSummary.fully + watSummary.partial * 0.5) / denom) * 100),
        evalScore: null,
        xpEarned: perStageXp,
        olqs: completedRun.olqsLogged,
        details: {
          totalWords: watSummary.total,
          fullyAttempted: watSummary.fully,
          partiallyAttempted: watSummary.partial,
          notAttempted: watSummary.missed,
          fullyPct: watSummary.fullyPct,
          partiallyPct: watSummary.partialPct,
          missedPct: watSummary.missedPct,
          partialWords: watSummary.partialWords,
          missedWords: watSummary.missedWords,
        },
      });
    }

    if (srtMeta) {
      sessions.push({
        id: createSessionId(),
        date,
        dayKey,
        testType: 'SRT',
        durationSeconds: srtMeta.durationSeconds,
        completionPct: Math.round(
          ((srtSummary.fully + srtSummary.partial * 0.5) / Math.max(1, srtSummary.total)) * 100
        ),
        evalScore: null,
        xpEarned: perStageXp,
        olqs: completedRun.olqsLogged,
        details: {
          totalSituations: srtSummary.total,
          fullyAttempted: srtSummary.fully,
          partiallyAttempted: srtSummary.partial,
          notAttempted: srtSummary.missed,
          fullyPct: srtSummary.fullyPct,
          partiallyPct: srtSummary.partialPct,
          missedPct: srtSummary.missedPct,
          partialNumbers: srtSummary.partialNumbers,
          missedNumbers: srtSummary.missedNumbers,
        },
      });
    }

    if (sdtMeta) {
      sessions.push({
        id: createSessionId(),
        date,
        dayKey,
        testType: 'SDT',
        durationSeconds: sdtMeta.durationSeconds,
        completionPct: sdtWithin15m ? 100 : 80,
        evalScore: sdtClarity,
        xpEarned: perStageXp,
        olqs: completedRun.olqsLogged,
        details: {
          finishedWithin15m: sdtWithin15m,
          clarityRating: sdtClarity,
        },
      });
    }

    return sessions;
  };

  const handleSave = () => {
    onSave(buildSessions());
  };

  const handleReattemptWat = () => {
    if (watSummary.retryWords.length === 0) return;
    onReattemptWat(buildSessions(), watSummary.retryWords);
  };

  const totalRunSeconds = completedRun.completedTests.reduce((acc, t) => acc + t.durationSeconds, 0);

  return (
    <div className="fixed inset-0 z-50 bg-[#0B0E14] flex flex-col safe-top">
      <header className="px-4 sm:px-6 py-3 border-b border-slate-800 flex items-center justify-between gap-4 shrink-0 bg-[#0E121B]">
        <div>
          <p className="text-xs text-[#00E5FF] font-semibold">
            Post-Session Self-Evaluation · {formatDurationShort(totalRunSeconds)} logged
          </p>
          <h2 className="text-xl font-bold text-white">
            {completedRun.mode === 'FULL_BATTERY'
              ? 'Full Psych Battery Review'
              : `${completedRun.mode} Self-Evaluation`}
          </h2>
        </div>
        <button
          type="button"
          onClick={onDiscard}
          aria-label="Discard evaluation"
          className="min-h-[44px] min-w-[44px] flex items-center justify-center tac-btn bg-[#141923] border border-slate-800 text-slate-300 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-6 pb-[calc(8.5rem+env(safe-area-inset-bottom,0px))]">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* TAT Evaluation */}
          {tatMeta && (
            <section className="tac-card p-5 sm:p-6 space-y-5">
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-800/80 pb-3">
                <h3 className="text-lg font-bold text-white">TAT — Thematic Apperception</h3>
                <span className="text-xs font-mono text-[#00E5FF] tabular-nums">
                  {totalTatSlides} slides · {formatDurationShort(tatMeta.durationSeconds)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-2">
                    Stories Completed (out of {totalTatSlides})
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTatCompleted((v) => Math.max(0, v - 1))}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center tac-btn bg-[#1B2230] border border-slate-700 text-white hover:bg-[#242E40]"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={totalTatSlides}
                      value={tatCompleted}
                      onChange={(e) => setTatCompleted(clampCount(Number(e.target.value) || 0, totalTatSlides))}
                      className="h-[44px] w-20 text-center font-mono text-lg font-bold text-white bg-[#0D1119] border border-slate-700 tabular-nums focus:outline-none focus:border-[#00E5FF]"
                    />
                    <button
                      type="button"
                      onClick={() => setTatCompleted((v) => Math.min(totalTatSlides, v + 1))}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center tac-btn bg-[#1B2230] border border-slate-700 text-white hover:bg-[#242E40]"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-sm font-medium text-slate-300 mb-2">Finished on Time</span>
                  <div className="grid grid-cols-2 gap-2">
                    {[true, false].map((val) => (
                      <button
                        key={String(val)}
                        type="button"
                        onClick={() => setTatOnTime(val)}
                        className={`min-h-[44px] tac-btn text-sm font-bold border ${
                          tatOnTime === val
                            ? 'bg-[#00E5FF] text-[#0B0E14] border-[#00E5FF]'
                            : 'bg-[#0D1119] text-slate-300 border-slate-800 hover:text-white'
                        }`}
                      >
                        {val ? 'Yes' : 'No'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-300 mb-2">Overall Story Quality</span>
                <div className="grid grid-cols-3 gap-2">
                  {(['High', 'Medium', 'Low'] as QualityRating[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setTatQuality(q)}
                      className={`min-h-[44px] tac-btn text-sm font-bold border ${
                        tatQuality === q
                          ? 'bg-[#00E5FF] text-[#0B0E14] border-[#00E5FF]'
                          : 'bg-[#0D1119] text-slate-300 border-slate-800 hover:text-white'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Optional Notes
                </label>
                <textarea
                  rows={2}
                  value={tatNotes}
                  onChange={(e) => setTatNotes(e.target.value)}
                  placeholder="Observations on theme variety, hero action, or pacing..."
                  className="w-full bg-[#0D1119] border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
            </section>
          )}

          {/* WAT Manual Word-by-Word Evaluation */}
          {watMeta && (
            <section className="tac-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-white">WAT — Manual Word Evaluation</h3>
                  <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                    {watSummary.total} words · {formatDurationShort(watMeta.durationSeconds)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={markAllWatFully}
                  className="min-h-[44px] px-4 py-2 tac-btn bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/45 text-emerald-300 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Mark All as Fully Attempted</span>
                </button>
              </div>

              <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-800/80 bg-[#0D1119] border border-slate-800">
                {watWordList.map((word, idx) => {
                  const status = watStatuses[idx] || 'missed';
                  return (
                    <div
                      key={`${word}-${idx}`}
                      className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="font-mono text-xs text-slate-500 w-7 shrink-0 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span className="text-sm sm:text-base font-medium text-white break-words">
                          {word}
                        </span>
                      </div>
                      <AttemptToggleGroup
                        value={status}
                        onChange={(next) =>
                          setWatStatuses((prev) => ({ ...prev, [idx]: next }))
                        }
                      />
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="tac-inset p-3">
                    <span className="block text-xs text-emerald-400 font-medium">Fully</span>
                    <span className="block font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {watSummary.fully}
                    </span>
                    <span className="block font-mono text-xs text-slate-400 tabular-nums">
                      {watSummary.fullyPct}%
                    </span>
                  </div>
                  <div className="tac-inset p-3">
                    <span className="block text-xs text-[#818CF8] font-medium">Partial</span>
                    <span className="block font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {watSummary.partial}
                    </span>
                    <span className="block font-mono text-xs text-slate-400 tabular-nums">
                      {watSummary.partialPct}%
                    </span>
                  </div>
                  <div className="tac-inset p-3">
                    <span className="block text-xs text-[#FF2A55] font-medium">Missed</span>
                    <span className="block font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {watSummary.missed}
                    </span>
                    <span className="block font-mono text-xs text-slate-400 tabular-nums">
                      {watSummary.missedPct}%
                    </span>
                  </div>
                </div>

                <div className="h-2.5 w-full bg-[#090C12] overflow-hidden flex">
                  <div className="bg-emerald-500 h-full" style={{ width: `${watSummary.fullyPct}%` }} />
                  <div className="bg-[#6366F1] h-full" style={{ width: `${watSummary.partialPct}%` }} />
                  <div className="bg-[#FF2A55] h-full" style={{ width: `${watSummary.missedPct}%` }} />
                </div>
              </div>

              <div className="tac-inset p-4 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="text-sm font-bold text-white">Review List (Partial &amp; Missed)</h4>
                  <span className="text-xs font-mono text-slate-400 tabular-nums">
                    {watSummary.reviewItems.length}{' '}
                    {watSummary.reviewItems.length === 1 ? 'word' : 'words'} to review
                  </span>
                </div>

                {watSummary.reviewItems.length > 0 ? (
                  <>
                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-800/70">
                      {watSummary.reviewItems.map((item) => (
                        <div
                          key={`review-${item.index}-${item.word}`}
                          className="py-2 flex items-center justify-between gap-3 text-sm"
                        >
                          <span className="text-slate-100 font-medium">
                            <span className="font-mono text-xs text-slate-500 mr-2 tabular-nums">
                              #{item.index}
                            </span>
                            {item.word}
                          </span>
                          <span
                            className={`text-xs font-mono font-bold ${
                              item.status === 'partial' ? 'text-[#818CF8]' : 'text-[#FF2A55]'
                            }`}
                          >
                            {item.status === 'partial' ? 'Partial' : 'Missed'}
                          </span>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      data-sound="start-test"
                      onClick={handleReattemptWat}
                      className="w-full min-h-[46px] px-4 py-2.5 tac-btn bg-[#00E5FF]/15 hover:bg-[#00E5FF]/25 border border-[#00E5FF]/50 text-[#00E5FF] font-semibold text-sm flex items-center justify-center gap-2"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>
                        Re-attempt Partial &amp; Missed Words ({watSummary.retryWords.length})
                      </span>
                    </button>
                  </>
                ) : (
                  <p className="text-xs text-emerald-400">
                    All words marked as Fully Attempted — nothing left in the Review List.
                  </p>
                )}
              </div>
            </section>
          )}

          {/* SRT Manual Number-by-Number Evaluation */}
          {srtMeta && (
            <section className="tac-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-white">SRT — Manual Situation Evaluation</h3>
                  <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                    SRT #1 to #{srtSummary.total} · {formatDurationShort(srtMeta.durationSeconds)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={markAllSrtFully}
                  className="min-h-[44px] px-4 py-2 tac-btn bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/45 text-emerald-300 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <CheckCheck className="w-4 h-4" />
                  <span>Mark All as Fully Attempted</span>
                </button>
              </div>

              <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-800/80 bg-[#0D1119] border border-slate-800">
                {Array.from({ length: srtSummary.total }, (_, i) => i + 1).map((num) => {
                  const status = srtStatuses[num] || 'missed';
                  return (
                    <div
                      key={num}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <span className="font-mono text-sm font-semibold text-white tabular-nums">
                        SRT #{num}
                      </span>
                      <AttemptToggleGroup
                        value={status}
                        onChange={(next) =>
                          setSrtStatuses((prev) => ({ ...prev, [num]: next }))
                        }
                      />
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="tac-inset p-3">
                    <span className="block text-xs text-emerald-400 font-medium">Fully</span>
                    <span className="block font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {srtSummary.fully}
                    </span>
                    <span className="block font-mono text-xs text-slate-400 tabular-nums">
                      {srtSummary.fullyPct}%
                    </span>
                  </div>
                  <div className="tac-inset p-3">
                    <span className="block text-xs text-[#818CF8] font-medium">Partial</span>
                    <span className="block font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {srtSummary.partial}
                    </span>
                    <span className="block font-mono text-xs text-slate-400 tabular-nums">
                      {srtSummary.partialPct}%
                    </span>
                  </div>
                  <div className="tac-inset p-3">
                    <span className="block text-xs text-[#FF2A55] font-medium">Missed</span>
                    <span className="block font-mono text-lg font-bold text-white tabular-nums mt-0.5">
                      {srtSummary.missed}
                    </span>
                    <span className="block font-mono text-xs text-slate-400 tabular-nums">
                      {srtSummary.missedPct}%
                    </span>
                  </div>
                </div>

                <div className="h-2.5 w-full bg-[#090C12] overflow-hidden flex">
                  <div className="bg-emerald-500 h-full" style={{ width: `${srtSummary.fullyPct}%` }} />
                  <div className="bg-[#6366F1] h-full" style={{ width: `${srtSummary.partialPct}%` }} />
                  <div className="bg-[#FF2A55] h-full" style={{ width: `${srtSummary.missedPct}%` }} />
                </div>
              </div>

              <div className="tac-inset p-4 space-y-1.5">
                <span className="block text-xs font-medium text-slate-400">
                  Partial &amp; Missed Reference Summary
                </span>
                <p className="text-sm font-mono text-slate-100 leading-relaxed break-words">
                  <span className="text-[#818CF8]">Partial:</span> {srtSummary.partialRangeText}
                  <span className="text-slate-600 mx-2">|</span>
                  <span className="text-[#FF2A55]">Missed:</span> {srtSummary.missedRangeText}
                </p>
              </div>
            </section>
          )}

          {/* SDT Evaluation */}
          {sdtMeta && (
            <section className="tac-card p-5 sm:p-6 space-y-5">
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-800/80 pb-3">
                <h3 className="text-lg font-bold text-white">SDT — Self-Description</h3>
                <span className="text-xs font-mono text-[#00E5FF] tabular-nums">
                  {formatDurationShort(sdtMeta.durationSeconds)}
                </span>
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-300 mb-2">
                  Finished Within 15 Minutes
                </span>
                <div className="grid grid-cols-2 gap-2 max-w-xs">
                  {[true, false].map((val) => (
                    <button
                      key={String(val)}
                      type="button"
                      onClick={() => setSdtWithin15m(val)}
                      className={`min-h-[44px] tac-btn text-sm font-bold border ${
                        sdtWithin15m === val
                          ? 'bg-[#00E5FF] text-[#0B0E14] border-[#00E5FF]'
                          : 'bg-[#0D1119] text-slate-300 border-slate-800 hover:text-white'
                      }`}
                    >
                      {val ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-sm font-medium text-slate-300 mb-2">
                  Clarity &amp; Self-Awareness Rating (1–5)
                </span>
                <TickScale value={sdtClarity} onChange={setSdtClarity} />
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Sticky Bottom Save Bar */}
      <div className="fixed bottom-0 left-0 right-0 p-4 safe-bottom bg-[#0E121B]/95 backdrop-blur-md border-t border-slate-800">
        <div className="max-w-3xl mx-auto flex items-center gap-3">
          <button
            type="button"
            onClick={onDiscard}
            className="min-h-[48px] px-4 tac-btn bg-[#141923] border border-slate-800 text-slate-300 hover:text-white text-sm font-medium"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="flex-1 min-h-[48px] px-5 tac-btn-primary text-sm flex items-center justify-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>Save Evaluation</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function AttemptToggleGroup({
  value,
  onChange,
}: {
  value: AttemptStatus;
  onChange: (next: AttemptStatus) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5 shrink-0">
      <button
        type="button"
        onClick={() => onChange('fully')}
        className={`min-h-[40px] px-2.5 sm:px-3 tac-btn text-xs font-bold border whitespace-nowrap ${
          value === 'fully'
            ? 'bg-emerald-500 text-[#0B0E14] border-emerald-400'
            : 'bg-[#141923] text-slate-400 border-slate-800 hover:text-slate-200'
        }`}
      >
        Fully
      </button>
      <button
        type="button"
        onClick={() => onChange('partial')}
        className={`min-h-[40px] px-2.5 sm:px-3 tac-btn text-xs font-bold border whitespace-nowrap ${
          value === 'partial'
            ? 'bg-[#6366F1] text-white border-[#818CF8]'
            : 'bg-[#141923] text-slate-400 border-slate-800 hover:text-slate-200'
        }`}
      >
        Partial
      </button>
      <button
        type="button"
        onClick={() => onChange('missed')}
        className={`min-h-[40px] px-2.5 sm:px-3 tac-btn text-xs font-bold border whitespace-nowrap ${
          value === 'missed'
            ? 'bg-[#FF2A55] text-white border-[#FF2A55]'
            : 'bg-[#141923] text-slate-400 border-slate-800 hover:text-slate-200'
        }`}
      >
        Missed
      </button>
    </div>
  );
}

function TickScale({ value, onChange }: { value: number; onChange: (val: number) => void }) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {[1, 2, 3, 4, 5].map((n) => {
        const active = value === n;
        return (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            className={`min-h-[46px] tac-btn font-mono text-base font-bold border flex items-center justify-center gap-1 tabular-nums ${
              active
                ? 'bg-[#00E5FF] text-[#0B0E14] border-[#00E5FF]'
                : 'bg-[#0D1119] text-slate-300 border-slate-800 hover:text-white'
            }`}
          >
            {active && <Check className="w-3.5 h-3.5" />}
            <span>{n}</span>
          </button>
        );
      })}
    </div>
  );
}
