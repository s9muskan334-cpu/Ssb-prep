import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Upload,
  Trash2,
  FileText,
  Image as ImageIcon,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import {
  CompletedPsychRun,
  MissionCompletionPayload,
  PracticeSession,
  PsychRunMode,
  TatSlideAsset,
} from '../types';
import { deduplicateLines, SDT_PROMPTS } from '../utils/storage';
import { calculatePsychMissionXp } from '../utils/progression';
import { playStartupJingle, unlockAudio } from '../utils/audio';
import { PsychRunner } from './PsychRunner';
import { PsychEvaluation } from './PsychEvaluation';
import { VictoryModal } from './VictoryModal';

interface PsychTabProps {
  watWords: string[];
  currentXp: number;
  onUpdateWatWords: (words: string[]) => void;
  onAwardXp: (xpAmount: number) => void;
  onSaveSessions: (sessions: PracticeSession[]) => void;
}

export function PsychTab({
  watWords,
  currentXp,
  onUpdateWatWords,
  onAwardXp,
  onSaveSessions,
}: PsychTabProps) {
  const [tatImages, setTatImages] = useState<TatSlideAsset[]>([]);
  const [srtFile, setSrtFile] = useState<File | null>(null);
  const [srtTotalCountInput, setSrtTotalCountInput] = useState<string>('60');
  const [srtDurationInput, setSrtDurationInput] = useState<string>('30');
  const [watRetryWords, setWatRetryWords] = useState<string[] | null>(null);

  const parsedSrtCount = parseInt(srtTotalCountInput, 10);
  const effectiveSrtCount =
    !Number.isNaN(parsedSrtCount) && parsedSrtCount >= 1
      ? Math.min(200, parsedSrtCount)
      : 60;

  const parsedSrtDuration = parseInt(srtDurationInput, 10);
  const effectiveSrtDurationMinutes =
    !Number.isNaN(parsedSrtDuration) && parsedSrtDuration >= 1
      ? Math.min(120, parsedSrtDuration)
      : 30;

  const [watDraft, setWatDraft] = useState(() => watWords.join('\n'));
  const [watDedupeNotice, setWatDedupeNotice] = useState<string | null>(null);
  const [validationMessage, setValidationMessage] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const [activeRunMode, setActiveRunMode] = useState<PsychRunMode | null>(null);
  const [pendingVictoryRun, setPendingVictoryRun] = useState<{
    run: CompletedPsychRun;
    payload: MissionCompletionPayload;
    extraNotice?: string;
  } | null>(null);
  const [pendingEvaluation, setPendingEvaluation] = useState<CompletedPsychRun | null>(null);

  const tatInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const lastSavedWatSigRef = useRef<string>(watWords.join('\n'));

  // Only sync textarea from props when watWords changes externally (e.g., JSON restore)
  useEffect(() => {
    const incomingSig = watWords.join('\n');
    if (incomingSig !== lastSavedWatSigRef.current) {
      lastSavedWatSigRef.current = incomingSig;
      setWatDraft(incomingSig);
    }
  }, [watWords]);

  // Revoke TAT object URLs on unmount
  useEffect(() => {
    return () => {
      tatImages.forEach((img) => {
        if (img.url) URL.revokeObjectURL(img.url);
      });
    };
  }, [tatImages]);

  const handleTatUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const incoming: TatSlideAsset[] = Array.from(files)
      .filter((f) => f.type.startsWith('image/'))
      .map((file, idx) => ({
        id: `${Date.now()}-${idx}-${file.name}`,
        name: file.name,
        url: URL.createObjectURL(file),
      }));

    if (incoming.length === 0) return;
    setTatImages((prev) => [...prev, ...incoming]);
    setValidationMessage(null);
  };

  const removeTatImage = (id: string) => {
    setTatImages((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.url) URL.revokeObjectURL(target.url);
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearTatImages = () => {
    tatImages.forEach((img) => {
      if (img.url) URL.revokeObjectURL(img.url);
    });
    setTatImages([]);
  };

  const commitWatText = (rawText: string) => {
    const lines = rawText.split(/\r?\n/);
    const { unique, removedCount } = deduplicateLines(lines);
    const cleanedText = unique.join('\n');
    lastSavedWatSigRef.current = cleanedText;
    onUpdateWatWords(unique);
    if (removedCount > 0) {
      setWatDraft(cleanedText);
      setWatDedupeNotice(
        `Saved ${unique.length} unique words · ${removedCount} duplicate${removedCount === 1 ? '' : 's'} removed`
      );
    } else {
      setWatDedupeNotice(null);
    }
  };

  const handleWatChange = (val: string) => {
    setWatDraft(val);
    const lines = val.split(/\r?\n/);
    const { unique, removedCount } = deduplicateLines(lines);
    lastSavedWatSigRef.current = unique.join('\n');
    onUpdateWatWords(unique);
    if (removedCount > 0) {
      setWatDedupeNotice(
        `${removedCount} duplicate${removedCount === 1 ? '' : 's'} will be removed automatically`
      );
    } else {
      setWatDedupeNotice(null);
    }
  };

  const watNonEmptyLineCount = watDraft
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0).length;

  const handleSrtUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const pdf = files[0];
    if (pdf.type !== 'application/pdf' && !pdf.name.toLowerCase().endsWith('.pdf')) {
      setValidationMessage('Please select a valid PDF file for the SRT booklet.');
      return;
    }
    setSrtFile(pdf);
    setValidationMessage(null);
  };

  const startMode = (mode: PsychRunMode) => {
    unlockAudio();
    setValidationMessage(null);

    if ((mode === 'TAT' || mode === 'FULL_BATTERY') && tatImages.length === 0) {
      setValidationMessage('Upload at least 1 TAT picture before starting.');
      return;
    }
    if ((mode === 'WAT' || mode === 'FULL_BATTERY') && watWords.length === 0) {
      setValidationMessage('Add at least 1 word in the WAT bank before starting.');
      return;
    }
    if ((mode === 'SRT' || mode === 'FULL_BATTERY') && !srtFile) {
      setValidationMessage('Upload an SRT PDF booklet before starting.');
      return;
    }

    if (mode === 'SRT' || mode === 'FULL_BATTERY') {
      if (srtTotalCountInput.trim() === '' || Number.isNaN(parsedSrtCount) || parsedSrtCount < 1) {
        setSrtTotalCountInput(String(effectiveSrtCount));
      }
      if (srtDurationInput.trim() === '' || Number.isNaN(parsedSrtDuration) || parsedSrtDuration < 1) {
        setSrtDurationInput(String(effectiveSrtDurationMinutes));
      }
    }

    setWatRetryWords(null);
    playStartupJingle();
    setActiveRunMode(mode);
  };

  const handleRunnerComplete = (result: CompletedPsychRun) => {
    setActiveRunMode(null);
    const totalSeconds = result.completedTests.reduce((acc, t) => acc + t.durationSeconds, 0);
    const xpEarned = calculatePsychMissionXp(result.mode, result.completedTests);
    const previousXp = currentXp;
    const newXp = previousXp + xpEarned;

    onAwardXp(xpEarned);

    const hasSrt = result.completedTests.some((t) => t.testType === 'SRT');
    const title =
      result.mode === 'FULL_BATTERY'
        ? 'Full Psych Battery'
        : `${result.mode} Timed Practice`;
    const subtitle =
      result.mode === 'FULL_BATTERY'
        ? `${result.completedTests.length} stages completed back-to-back`
        : 'Session timer finished';

    setPendingVictoryRun({
      run: { ...result, xpAwarded: xpEarned },
      payload: {
        title,
        subtitle,
        durationSeconds: totalSeconds,
        xpEarned,
        previousXp,
        newXp,
      },
      extraNotice: hasSrt
        ? 'SRT PDF booklet strictly locked and cleared from memory'
        : undefined,
    });
  };

  const handleVictoryContinue = () => {
    if (!pendingVictoryRun) return;
    const nextRun = pendingVictoryRun.run;
    setPendingVictoryRun(null);
    setPendingEvaluation(nextRun);
  };

  const handleSaveEvaluation = (sessions: PracticeSession[]) => {
    onSaveSessions(sessions);
    setPendingEvaluation(null);
    setWatRetryWords(null);
    setSavedToast(
      sessions.length > 1
        ? `Full Psych Battery logged (${sessions.length} tests saved to Analytics).`
        : `${sessions[0]?.testType} evaluation saved to Analytics.`
    );
    window.setTimeout(() => setSavedToast(null), 4000);
  };

  const handleReattemptWat = (sessionsToSave: PracticeSession[], wordsToRetry: string[]) => {
    onSaveSessions(sessionsToSave);
    setPendingEvaluation(null);
    unlockAudio();
    playStartupJingle();
    setWatRetryWords(wordsToRetry);
    setActiveRunMode('WAT');
  };

  const effectiveTatCount = tatImages.length === 11 ? 12 : tatImages.length;

  return (
    <div className="space-y-6">
      {/* Feedback Banners */}
      {savedToast && (
        <div className="flex items-center gap-2.5 px-4 py-3 tac-inset border-emerald-500/45 text-emerald-300 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedToast}</span>
        </div>
      )}

      {validationMessage && (
        <div className="flex items-center gap-2.5 px-4 py-3 tac-inset border-[#FF2A55]/55 text-[#FF6B8A] text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{validationMessage}</span>
        </div>
      )}

      {/* Primary Tactical Command Panel */}
      <section className="tac-card-primary p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-800/90">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Psych Battery Command
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Screen Wake Lock active during timers · Complete tests to earn Rank XP and unlock BOOYAH! rewards
            </p>
          </div>
          <button
            type="button"
            data-sound="start-test"
            onClick={() => startMode('FULL_BATTERY')}
            className="min-h-[50px] px-6 py-3 tac-btn-primary tac-glow-primary text-sm sm:text-base flex items-center justify-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Full Psych Battery (TAT → WAT → SRT → SDT)</span>
          </button>
        </div>

        <div className="pt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-sound="start-test"
            onClick={() => startMode('TAT')}
            className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700/80 hover:border-[#00E5FF]/60 text-white text-sm font-semibold whitespace-nowrap"
          >
            TAT Only
          </button>
          <button
            type="button"
            data-sound="start-test"
            onClick={() => startMode('WAT')}
            className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700/80 hover:border-[#00E5FF]/60 text-white text-sm font-semibold whitespace-nowrap"
          >
            WAT Only
          </button>
          <button
            type="button"
            data-sound="start-test"
            onClick={() => startMode('SRT')}
            className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700/80 hover:border-[#00E5FF]/60 text-white text-sm font-semibold whitespace-nowrap"
          >
            SRT Only
          </button>
          <button
            type="button"
            data-sound="start-test"
            onClick={() => startMode('SDT')}
            className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700/80 hover:border-[#00E5FF]/60 text-white text-sm font-semibold whitespace-nowrap"
          >
            SDT Only
          </button>
        </div>
      </section>

      {/* 4 Psych Module Setup Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1. TAT Setup */}
        <section className="tac-card p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">01. TAT — Pictures</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                30s observe · 4m write · Auto-adds 12th Blank Slide when 11 images uploaded
              </p>
            </div>
            <span className="text-xs font-mono text-[#00E5FF] tabular-nums shrink-0">
              {effectiveTatCount} {effectiveTatCount === 1 ? 'slide' : 'slides'}
            </span>
          </div>

          <input
            ref={tatInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => {
              handleTatUpload(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => tatInputRef.current?.click()}
              className="flex-1 min-h-[46px] px-4 py-2.5 tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4 text-[#00E5FF]" />
              <span>Upload TAT Pictures</span>
            </button>
            {tatImages.length > 0 && (
              <button
                type="button"
                onClick={clearTatImages}
                aria-label="Clear all TAT pictures"
                className="min-h-[46px] min-w-[46px] flex items-center justify-center tac-btn bg-[#0D1119] border border-slate-800 text-slate-400 hover:text-[#FF2A55]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {tatImages.length === 11 && (
            <p className="text-xs font-medium text-[#00E5FF]">
              11 images loaded · 12th Blank Slide (4:00) automatically appended
            </p>
          )}

          {tatImages.length > 0 ? (
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto pr-1">
              {tatImages.map((img, i) => (
                <div
                  key={img.id}
                  className="relative group aspect-[4/3] overflow-hidden bg-[#0B0E14] border border-slate-800"
                >
                  <img
                    src={img.url}
                    alt={`TAT slide ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-1 left-1 text-[10px] font-mono font-bold text-[#00E5FF] bg-black/80 px-1.5 py-0.5 tabular-nums">
                    {i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeTatImage(img.id)}
                    aria-label={`Remove slide ${i + 1}`}
                    className="absolute top-1 right-1 w-5 h-5 bg-black/85 text-slate-200 hover:text-[#FF2A55] flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {tatImages.length === 11 && (
                <div className="aspect-[4/3] bg-[#0B0E14] border border-dashed border-[#00E5FF]/55 flex flex-col items-center justify-center text-center p-1">
                  <span className="text-[10px] font-mono text-[#00E5FF] font-bold">12</span>
                  <span className="text-[10px] text-slate-300 leading-tight">Blank</span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-[104px] tac-inset border-dashed border-slate-700/80 flex flex-col items-center justify-center p-4 text-center">
              <ImageIcon className="w-5 h-5 text-slate-500 mb-1.5" />
              <p className="text-xs text-slate-400">
                Select multiple images from gallery or files. Upload 11 for standard 11+1 Blank Slide mode.
              </p>
            </div>
          )}
        </section>

        {/* 2. WAT Setup */}
        <section className="tac-card p-5 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">02. WAT — Word Bank</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                15s per word · One word per line · Permanently saved &amp; auto-deduplicated
              </p>
            </div>
            <span className="text-xs font-mono text-[#00E5FF] tabular-nums shrink-0">
              {watNonEmptyLineCount} {watNonEmptyLineCount === 1 ? 'word' : 'words'}
            </span>
          </div>

          <textarea
            rows={7}
            value={watDraft}
            onChange={(e) => handleWatChange(e.target.value)}
            onBlur={() => commitWatText(watDraft)}
            spellCheck={false}
            autoCorrect="off"
            enterKeyHint="enter"
            wrap="soft"
            placeholder="Type or paste WAT words, one word per line..."
            className="w-full flex-1 bg-[#0D1119] border border-slate-800 px-3.5 py-3 text-sm leading-6 font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF] resize-y min-h-[168px] max-h-[320px] overflow-y-auto whitespace-pre-wrap"
          />

          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="text-[#00E5FF] truncate">
              {watDedupeNotice || `Approx. ${Math.ceil((watWords.length * 15) / 60)} min run`}
            </span>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => commitWatText(watDraft)}
                className="text-slate-300 hover:text-white font-medium py-1"
              >
                Clean Duplicates
              </button>
              <button
                type="button"
                onClick={() => {
                  lastSavedWatSigRef.current = '';
                  setWatDraft('');
                  onUpdateWatWords([]);
                  setWatDedupeNotice(null);
                }}
                className="text-slate-400 hover:text-[#FF2A55] font-medium py-1"
              >
                Clear
              </button>
            </div>
          </div>
        </section>

        {/* 3. SRT Setup */}
        <section className="tac-card p-5 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">03. SRT — PDF Booklet</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Custom SRT count &amp; strict timer · Auto-locks and clears booklet when time expires
              </p>
            </div>
            <span className="text-xs font-mono text-[#00E5FF] tabular-nums shrink-0">
              {effectiveSrtCount} SRTs · {String(effectiveSrtDurationMinutes).padStart(2, '0')}:00
            </span>
          </div>

          <input
            ref={srtInputRef}
            type="file"
            accept="application/pdf,.pdf"
            onChange={(e) => {
              handleSrtUpload(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => srtInputRef.current?.click()}
              className="flex-1 min-h-[46px] px-4 py-2.5 tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700 text-white text-sm font-semibold flex items-center justify-center gap-2"
            >
              <Upload className="w-4 h-4 text-[#00E5FF]" />
              <span>{srtFile ? 'Replace PDF Booklet' : 'Upload SRT PDF Booklet'}</span>
            </button>
            {srtFile && (
              <button
                type="button"
                onClick={() => setSrtFile(null)}
                aria-label="Remove SRT PDF"
                className="min-h-[46px] min-w-[46px] flex items-center justify-center tac-btn bg-[#0D1119] border border-slate-800 text-slate-400 hover:text-[#FF2A55]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {srtFile ? (
            <div className="tac-inset px-4 py-3 flex items-center gap-3">
              <FileText className="w-5 h-5 text-[#00E5FF] shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white truncate">{srtFile.name}</p>
                <p className="text-xs text-slate-400 font-mono tabular-nums">
                  {(srtFile.size / (1024 * 1024)).toFixed(2)} MB · Ready for locked {effectiveSrtDurationMinutes}m session
                </p>
              </div>
            </div>
          ) : (
            <div className="tac-inset border-dashed border-slate-700/80 px-4 py-4 text-center">
              <p className="text-xs text-slate-400">
                No SRT booklet loaded. PDF pages render natively on mobile and tablet screens.
              </p>
            </div>
          )}

          {/* Two Independent SRT Settings: Number of SRTs & Timer Duration (SRT only) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="tac-inset px-4 py-3 flex flex-col justify-between gap-2">
              <label htmlFor="srt-total-count" className="text-xs font-medium text-slate-200">
                How many SRTs are there?
              </label>
              <div className="flex items-center gap-1.5">
                {[30, 60].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSrtTotalCountInput(String(preset))}
                    className={`min-h-[40px] px-2.5 tac-btn font-mono text-xs font-bold border tabular-nums ${
                      srtTotalCountInput === String(preset)
                        ? 'bg-[#00E5FF] text-[#0B0E14] border-[#00E5FF]'
                        : 'bg-[#141923] text-slate-300 border-slate-800 hover:text-white'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
                <input
                  id="srt-total-count"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={srtTotalCountInput}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
                    setSrtTotalCountInput(digitsOnly);
                  }}
                  onBlur={() => {
                    const n = parseInt(srtTotalCountInput, 10);
                    if (Number.isNaN(n) || n < 1) {
                      setSrtTotalCountInput('60');
                    } else {
                      setSrtTotalCountInput(String(Math.min(200, n)));
                    }
                  }}
                  placeholder="60"
                  aria-label="Number of SRTs"
                  className="flex-1 min-w-0 h-[40px] text-center font-mono text-sm font-semibold text-white bg-[#141923] border border-slate-700 tabular-nums focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
            </div>

            <div className="tac-inset px-4 py-3 flex flex-col justify-between gap-2">
              <label htmlFor="srt-duration-mins" className="text-xs font-medium text-slate-200">
                What is the SRT timer duration? (mins)
              </label>
              <div className="flex items-center gap-1.5">
                {[15, 30].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSrtDurationInput(String(preset))}
                    className={`min-h-[40px] px-2.5 tac-btn font-mono text-xs font-bold border tabular-nums ${
                      srtDurationInput === String(preset)
                        ? 'bg-[#00E5FF] text-[#0B0E14] border-[#00E5FF]'
                        : 'bg-[#141923] text-slate-300 border-slate-800 hover:text-white'
                    }`}
                  >
                    {preset}m
                  </button>
                ))}
                <input
                  id="srt-duration-mins"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={srtDurationInput}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/[^0-9]/g, '').slice(0, 3);
                    setSrtDurationInput(digitsOnly);
                  }}
                  onBlur={() => {
                    const n = parseInt(srtDurationInput, 10);
                    if (Number.isNaN(n) || n < 1) {
                      setSrtDurationInput('30');
                    } else {
                      setSrtDurationInput(String(Math.min(120, n)));
                    }
                  }}
                  placeholder="30"
                  aria-label="SRT timer duration in minutes"
                  className="flex-1 min-w-0 h-[40px] text-center font-mono text-sm font-semibold text-white bg-[#141923] border border-slate-700 tabular-nums focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
            </div>
          </div>
        </section>

        {/* 4. SDT Board Preview */}
        <section className="tac-card p-5 flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">04. SDT — Self-Description</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                15-minute timer · All 5 standard SSB prompts displayed on one clean board
              </p>
            </div>
            <span className="text-xs font-mono text-[#00E5FF] shrink-0">15:00</span>
          </div>

          <div className="divide-y divide-slate-800/80 tac-inset px-4">
            {SDT_PROMPTS.map((p) => (
              <div key={p.id} className="py-2.5 flex items-baseline gap-2.5 text-sm">
                <span className="font-mono text-xs text-[#00E5FF] font-bold tabular-nums">
                  0{p.id}
                </span>
                <span className="font-medium text-slate-200">{p.title}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Active Full-Screen Psych Runner */}
      {activeRunMode && (
        <PsychRunner
          mode={activeRunMode}
          tatImages={tatImages}
          watWords={watRetryWords ?? watWords}
          srtFile={srtFile}
          srtTotalCount={effectiveSrtCount}
          srtDurationMinutes={effectiveSrtDurationMinutes}
          onComplete={handleRunnerComplete}
          onCancel={() => {
            setActiveRunMode(null);
            setWatRetryWords(null);
          }}
        />
      )}

      {/* Celebratory MISSION COMPLETE / BOOYAH! Victory Screen */}
      {pendingVictoryRun && (
        <VictoryModal
          payload={pendingVictoryRun.payload}
          extraNotice={pendingVictoryRun.extraNotice}
          ctaLabel="Proceed to Self-Evaluation"
          onContinue={handleVictoryContinue}
        />
      )}

      {/* Post-Session Tick Self-Evaluation */}
      {pendingEvaluation && (
        <PsychEvaluation
          completedRun={pendingEvaluation}
          onSave={handleSaveEvaluation}
          onReattemptWat={handleReattemptWat}
          onDiscard={() => {
            setPendingEvaluation(null);
            setWatRetryWords(null);
          }}
        />
      )}
    </div>
  );
}
