import { useMemo, useRef, useState } from 'react';
import {
  Download,
  Upload,
  TrendingUp,
  TrendingDown,
  Minus,
  CheckCircle2,
  AlertCircle,
  X,
} from 'lucide-react';
import { AppStorageData, PracticeSession } from '../types';
import { LECTURETTE_AXES, validateBackupJson } from '../utils/storage';
import { getRankProgress, RANK_TIERS } from '../utils/progression';
import {
  computeKpis,
  computeLecturetteRadar,
  computePeriodComparisons,
  computeWatSrtBreakdowns,
  filterSessionsForChart,
  formatFullDateTime,
  formatShortDate,
  getSessionSummaryText,
  TestFilter,
  TimeRangeFilter,
} from '../utils/analytics';
import { formatDurationShort } from '../utils/audio';
import { RankBadge } from './RankBadge';

interface AnalyticsTabProps {
  data: AppStorageData;
  onRestoreData: (incoming: AppStorageData, mode: 'merge' | 'replace') => void;
}

const TEST_FILTERS: { key: TestFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'TAT', label: 'TAT' },
  { key: 'WAT', label: 'WAT' },
  { key: 'SRT', label: 'SRT' },
  { key: 'SDT', label: 'SDT' },
  { key: 'LECTURETTE', label: 'Lecturette' },
];

const RANGE_FILTERS: { key: TimeRangeFilter; label: string }[] = [
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'all', label: 'All-Time' },
];

export function AnalyticsTab({ data, onRestoreData }: AnalyticsTabProps) {
  const [testFilter, setTestFilter] = useState<TestFilter>('ALL');
  const [timeRange, setTimeRange] = useState<TimeRangeFilter>('all');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  const [restorePreview, setRestorePreview] = useState<AppStorageData | null>(null);
  const [backupNotice, setBackupNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const rankProgress = useMemo(() => getRankProgress(data.totalXp), [data.totalXp]);
  const kpis = useMemo(() => computeKpis(data.sessions), [data.sessions]);
  const chartSessions = useMemo(
    () => filterSessionsForChart(data.sessions, testFilter, timeRange),
    [data.sessions, testFilter, timeRange]
  );
  const watSrt = useMemo(() => computeWatSrtBreakdowns(data.sessions), [data.sessions]);
  const radar = useMemo(() => computeLecturetteRadar(data.sessions), [data.sessions]);
  const comparisons = useMemo(() => computePeriodComparisons(data.sessions), [data.sessions]);

  const activePoint: PracticeSession | null = useMemo(() => {
    if (chartSessions.length === 0) return null;
    if (selectedSessionId) {
      const found = chartSessions.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    return chartSessions[chartSessions.length - 1];
  }, [chartSessions, selectedSessionId]);

  const isPercentChart = testFilter === 'SRT' || testFilter === 'WAT';

  const handleExportJson = () => {
    const jsonString = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `achiever-ssb-backup-${dateStamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setBackupNotice({
      type: 'ok',
      text: `Exported backup file (achiever-ssb-backup-${dateStamp}.json).`,
    });
  };

  const handleFileSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBackupNotice(null);
    try {
      const text = await files[0].text();
      const parsed = JSON.parse(text);
      const validated = validateBackupJson(parsed);
      if (!validated.valid || !validated.data) {
        setBackupNotice({ type: 'err', text: validated.error || 'Invalid backup file.' });
        return;
      }
      setRestorePreview(validated.data);
    } catch {
      setBackupNotice({
        type: 'err',
        text: 'Could not parse JSON file. Ensure it is a valid backup.',
      });
    }
  };

  const confirmRestore = (mode: 'merge' | 'replace') => {
    if (!restorePreview) return;
    onRestoreData(restorePreview, mode);
    setRestorePreview(null);
    setBackupNotice({
      type: 'ok',
      text:
        mode === 'merge'
          ? 'Backup merged cleanly with your existing topics, Rank XP, and analytics.'
          : 'Topics, Rank XP, and analytics restored from backup.',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header + Export / Restore Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Tactical Analytics
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Rank progression, practice volume, streak consistency, and evaluation trajectory over time
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              handleFileSelected(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[44px] px-4 py-2 tac-btn bg-[#141923] hover:bg-[#1E2636] border border-[#00E5FF]/35 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#00E5FF]" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 py-2 tac-btn bg-[#141923] hover:bg-[#1E2636] border border-[#00E5FF]/35 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap"
          >
            <Upload className="w-4 h-4 text-[#00E5FF]" />
            <span>Restore JSON</span>
          </button>
        </div>
      </div>

      {backupNotice && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 tac-inset text-sm ${
            backupNotice.type === 'ok'
              ? 'border-emerald-500/45 text-emerald-300'
              : 'border-[#FF2A55]/55 text-[#FF6B8A]'
          }`}
        >
          <div className="flex items-center gap-2">
            {backupNotice.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{backupNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBackupNotice(null)}
            aria-label="Dismiss message"
            className="p-1 text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Restore Preview Modal */}
      {restorePreview && (
        <section className="tac-card-primary p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">Restore Backup File</h2>
              <p className="text-xs text-slate-300 mt-1 font-mono tabular-nums">
                {restorePreview.sessions.length} practice entries · {restorePreview.totalXp.toLocaleString()} XP ·{' '}
                {restorePreview.watWords.length} WAT words ·{' '}
                {restorePreview.highLevelTopics.length + restorePreview.mediumLevelTopics.length} Lecturette topics
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRestorePreview(null)}
              aria-label="Cancel restore"
              className="p-1.5 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => confirmRestore('merge')}
              className="min-h-[44px] px-4 py-2 tac-btn-primary text-sm"
            >
              Merge with Current Data
            </button>
            <button
              type="button"
              onClick={() => confirmRestore('replace')}
              className="min-h-[44px] px-4 py-2 tac-btn bg-[#1B2230] border border-slate-700 text-white hover:bg-[#242E40] font-semibold text-sm"
            >
              Replace All Data
            </button>
            <button
              type="button"
              onClick={() => setRestorePreview(null)}
              className="min-h-[44px] px-4 py-2 text-slate-400 hover:text-white text-sm"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      {/* Rank & XP Progression Ladder */}
      <section className="tac-card-primary p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <RankBadge tierId={rankProgress.currentTier.id} size="lg" />
            <div>
              <div className="flex items-baseline gap-2.5">
                <h2
                  className="text-xl sm:text-2xl font-extrabold"
                  style={{ color: rankProgress.currentTier.primaryColor }}
                >
                  {rankProgress.currentTier.name}
                </h2>
                <span className="font-mono text-sm font-bold text-[#00E5FF] tabular-nums">
                  {rankProgress.totalXp.toLocaleString()} XP
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                {rankProgress.nextTier
                  ? `${rankProgress.xpNeededForNext.toLocaleString()} XP needed to reach ${rankProgress.nextTier.name}`
                  : 'Maximum Grandmaster Rank Unlocked'}
              </p>
            </div>
          </div>

          <div className="w-full sm:w-56 space-y-1.5">
            <div className="flex justify-between text-xs font-mono tabular-nums">
              <span className="text-slate-400">Tier Progress</span>
              <span className="text-[#00E5FF] font-bold">{rankProgress.progressPct}%</span>
            </div>
            <div className="h-2.5 w-full bg-[#0B0E14] border border-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#0284C7] via-[#00E5FF] to-[#67E8F9] transition-[width] duration-300"
                style={{ width: `${rankProgress.progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* 7-Rank Ladder Strip */}
        <div className="grid grid-cols-7 gap-1.5 pt-2 border-t border-slate-800/80">
          {RANK_TIERS.map((tier) => {
            const unlocked = rankProgress.totalXp >= tier.minXp;
            const isCurrent = rankProgress.currentTier.id === tier.id;
            return (
              <div
                key={tier.id}
                className={`px-1.5 py-2 text-center border transition-colors ${
                  isCurrent
                    ? 'bg-[#00E5FF]/12 border-[#00E5FF]/65'
                    : unlocked
                      ? 'bg-[#0D1119] border-slate-700/80'
                      : 'bg-[#0B0E14]/70 border-slate-800/60 opacity-45'
                }`}
              >
                <div className="flex justify-center">
                  <RankBadge tierId={tier.id} size="sm" />
                </div>
                <span
                  className="block text-[10px] sm:text-xs font-semibold truncate mt-1"
                  style={{ color: unlocked ? tier.primaryColor : '#64748B' }}
                >
                  {tier.name}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4 Core KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          label="Total Practice Time"
          value={kpis.totalSeconds > 0 ? formatDurationShort(kpis.totalSeconds) : '0m'}
          sub="Cumulative active training"
        />
        <KpiCard
          label="Consecutive Day Streak"
          value={`${kpis.streakDays} ${kpis.streakDays === 1 ? 'day' : 'days'}`}
          sub={kpis.streakDays > 0 ? 'Active daily cadence' : 'Start today'}
          emerald
        />
        <KpiCard
          label="Overall Completion"
          value={kpis.avgCompletionPct !== null ? `${kpis.avgCompletionPct}%` : '—'}
          sub="Across all logged sessions"
        />
        <KpiCard
          label="Avg Self-Evaluation"
          value={kpis.avgScore !== null ? `${kpis.avgScore.toFixed(1)} / 5` : '—'}
          sub="Mean score across rated tests"
          cyan
        />
      </section>

      {/* Interactive Improvement Over Time Line Chart (Electric Cyan #00E5FF) */}
      <section className="tac-card-cyan p-5 sm:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white">Improvement Over Time</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isPercentChart
                ? `${testFilter} completion percentage trend · Tap any point to inspect session details`
                : 'Self-evaluation rating (/5) trend · Tap any point to inspect session details'}
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0D1119] border border-slate-800 self-start md:self-auto">
            {RANGE_FILTERS.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => {
                  setTimeRange(r.key);
                  setSelectedSessionId(null);
                }}
                className={`min-h-[36px] px-3 py-1.5 tac-btn text-xs font-semibold whitespace-nowrap ${
                  timeRange === r.key
                    ? 'bg-[#00E5FF] text-[#0B0E14] font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {TEST_FILTERS.map((tf) => (
            <button
              key={tf.key}
              type="button"
              onClick={() => {
                setTestFilter(tf.key);
                setSelectedSessionId(null);
              }}
              className={`min-h-[40px] px-3.5 py-1.5 tac-btn text-xs font-semibold border whitespace-nowrap shrink-0 ${
                testFilter === tf.key
                  ? 'bg-[#00E5FF]/15 border-[#00E5FF]/70 text-[#00E5FF]'
                  : 'bg-[#0D1119] border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>

        {chartSessions.length > 0 ? (
          <div className="space-y-4">
            <ImprovementLineChart
              sessions={chartSessions}
              isPercentMode={isPercentChart}
              selectedId={activePoint?.id || null}
              onSelect={setSelectedSessionId}
            />

            {activePoint && (
              <div className="tac-inset px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-bold text-[#00E5FF]">{activePoint.testType}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {formatFullDateTime(activePoint.date)}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {formatDurationShort(activePoint.durationSeconds)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {getSessionSummaryText(activePoint)}
                  </p>
                </div>
                <div className="font-mono text-lg font-bold text-[#00E5FF] tabular-nums shrink-0 sm:text-right">
                  {activePoint.evalScore === null || isPercentChart
                    ? `${activePoint.completionPct}%`
                    : `${activePoint.evalScore.toFixed(1)} / 5`}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="tac-inset border-dashed border-slate-700/80 py-12 px-4 text-center">
            <p className="text-sm font-medium text-slate-300">
              No evaluation records in this filter window yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Complete a Psych or Lecturette evaluation to plot your improvement curve.
            </p>
          </div>
        )}
      </section>

      {/* Two-Column Analytics Row: WAT & SRT Stacked Bars + Lecturette 7-Axis Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* WAT & SRT Stacked Horizontal Bars */}
        <section className="tac-card-cyan p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div>
            <h2 className="text-lg font-bold text-white">WAT &amp; SRT Attempt Breakdown</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Average Fully Attempted vs Partially Attempted vs Missed percentages
            </p>
          </div>

          <div className="space-y-6 my-auto">
            <StackedBarRow
              title="WAT — Word Association"
              count={watSrt.wat.count}
              fullyPct={watSrt.wat.fullyPct}
              partiallyPct={watSrt.wat.partiallyPct}
              missedPct={watSrt.wat.missedPct}
            />
            <StackedBarRow
              title="SRT — Situation Reaction"
              count={watSrt.srt.count}
              fullyPct={watSrt.srt.fullyPct}
              partiallyPct={watSrt.srt.partiallyPct}
              missedPct={watSrt.srt.missedPct}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-slate-800/80 text-xs text-slate-300">
            <span className="flex items-center gap-2">
              <span className="w-3 h-3 bg-[#00E5FF] inline-block" />
              Fully Attempted
            </span>
            <span className="flex items-center gap-2">
              <span className="w-3 h-3 bg-[#6366F1] inline-block" />
              Partially Attempted
            </span>
            <span className="flex items-center gap-2">
              <span className="w-3 h-3 bg-[#FF2A55] inline-block" />
              Missed
            </span>
          </div>
        </section>

        {/* Lecturette 7-Axis Radar Chart */}
        <section className="tac-card-cyan p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-white">Lecturette 7-Axis Profile</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Highlighting Structure &amp; Organisation and Data / Examples / Quotations
            </p>
          </div>

          {radar.hasData ? (
            <div className="space-y-4">
              <LecturetteRadarSvg averages={radar.averages} />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-800/80">
                <div className="tac-inset px-3.5 py-3">
                  <span className="text-xs text-[#00E5FF] font-semibold">Strongest Area</span>
                  <p className="text-sm font-bold text-white mt-0.5">
                    {radar.strongest.join(', ')}
                  </p>
                </div>
                <div className="tac-inset px-3.5 py-3">
                  <span className="text-xs text-[#818CF8] font-semibold">Primary Focus Area</span>
                  <p className="text-sm font-bold text-white mt-0.5">
                    {radar.focus.join(', ')}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="tac-inset border-dashed border-slate-700/80 py-14 px-4 text-center">
              <p className="text-sm font-medium text-slate-300">No Lecturette evaluations yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Complete a Lecturette speech evaluation to map all 7 delivery axes.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Period-vs-Period Progress Comparator */}
      <section className="tac-card-cyan p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-white">Period-vs-Period Progress</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Direct comparison of score and completion growth across key training milestones
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {comparisons.map((comp) => (
            <div
              key={comp.title}
              className="tac-inset p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <h3 className="text-sm font-bold text-white">{comp.title}</h3>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {comp.baselineLabel} → {comp.currentLabel}
                </p>
              </div>

              {comp.ready ? (
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Eval Score</span>
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-slate-300">
                        {comp.baselineScore !== null ? comp.baselineScore.toFixed(1) : '—'} →{' '}
                        {comp.currentScore !== null ? comp.currentScore.toFixed(1) : '—'}
                      </span>
                      <DeltaBadge value={comp.scoreDelta} unit="" />
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Completion</span>
                    <div className="flex items-center gap-2 font-mono tabular-nums">
                      <span className="text-slate-300">
                        {comp.baselineCompletion !== null ? `${comp.baselineCompletion}%` : '—'} →{' '}
                        {comp.currentCompletion !== null ? `${comp.currentCompletion}%` : '—'}
                      </span>
                      <DeltaBadge value={comp.completionDelta} unit="%" />
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 py-2">{comp.emptyHint}</p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  cyan,
  emerald,
}: {
  label: string;
  value: string;
  sub: string;
  cyan?: boolean;
  emerald?: boolean;
}) {
  return (
    <div
      className={`${
        cyan ? 'tac-card-cyan' : emerald ? 'tac-card-primary' : 'tac-card'
      } p-4 sm:p-5 flex flex-col justify-between`}
    >
      <span className="text-xs font-medium text-slate-400">{label}</span>
      <div
        className={`font-mono text-2xl sm:text-3xl font-bold tabular-nums mt-2 ${
          cyan ? 'text-[#00E5FF]' : emerald ? 'text-emerald-400' : 'text-white'
        }`}
      >
        {value}
      </div>
      <span className="text-xs text-slate-500 mt-1.5">{sub}</span>
    </div>
  );
}

function DeltaBadge({ value, unit }: { value: number | null; unit: string }) {
  if (value === null) return <span className="text-slate-500">—</span>;
  if (value > 0) {
    return (
      <span className="text-[#00E5FF] font-bold inline-flex items-center gap-0.5">
        <TrendingUp className="w-3 h-3" />+{value}
        {unit}
      </span>
    );
  }
  if (value < 0) {
    return (
      <span className="text-[#FF2A55] font-bold inline-flex items-center gap-0.5">
        <TrendingDown className="w-3 h-3" />
        {value}
        {unit}
      </span>
    );
  }
  return (
    <span className="text-slate-400 font-medium inline-flex items-center gap-0.5">
      <Minus className="w-3 h-3" />0{unit}
    </span>
  );
}

function StackedBarRow({
  title,
  count,
  fullyPct,
  partiallyPct,
  missedPct,
}: {
  title: string;
  count: number;
  fullyPct: number;
  partiallyPct: number;
  missedPct: number;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold text-white">{title}</span>
        {count > 0 ? (
          <span className="text-xs font-mono text-slate-400 tabular-nums">
            {fullyPct}% full · {partiallyPct}% partial · {missedPct}% missed
          </span>
        ) : (
          <span className="text-xs text-slate-500">No entries yet</span>
        )}
      </div>
      <div className="h-5 w-full bg-[#0B0E14] border border-slate-800 overflow-hidden flex">
        {count > 0 ? (
          <>
            {fullyPct > 0 && (
              <div
                className="bg-[#00E5FF] h-full flex items-center justify-center text-[10px] font-mono font-bold text-[#0B0E14]"
                style={{ width: `${fullyPct}%` }}
              >
                {fullyPct >= 14 ? `${fullyPct}%` : ''}
              </div>
            )}
            {partiallyPct > 0 && (
              <div
                className="bg-[#6366F1] h-full flex items-center justify-center text-[10px] font-mono font-bold text-white"
                style={{ width: `${partiallyPct}%` }}
              >
                {partiallyPct >= 14 ? `${partiallyPct}%` : ''}
              </div>
            )}
            {missedPct > 0 && (
              <div
                className="bg-[#FF2A55] h-full flex items-center justify-center text-[10px] font-mono font-bold text-white"
                style={{ width: `${missedPct}%` }}
              >
                {missedPct >= 14 ? `${missedPct}%` : ''}
              </div>
            )}
          </>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[11px] text-slate-600">
            Awaiting practice data
          </div>
        )}
      </div>
    </div>
  );
}

function ImprovementLineChart({
  sessions,
  isPercentMode,
  selectedId,
  onSelect,
}: {
  sessions: PracticeSession[];
  isPercentMode: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const width = 640;
  const height = 220;
  const padLeft = 42;
  const padRight = 24;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yMax = isPercentMode ? 100 : 5;
  const yTicks = isPercentMode ? [0, 25, 50, 75, 100] : [1, 2, 3, 4, 5];

  const getVal = (s: PracticeSession) =>
    isPercentMode ? s.completionPct : (s.evalScore ?? 0);

  const points = sessions.map((s, idx) => {
    const x =
      sessions.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (sessions.length - 1)) * plotW;
    const rawVal = getVal(s);
    const minVal = isPercentMode ? 0 : 1;
    const ratio = (rawVal - minVal) / (yMax - minVal);
    const y = padTop + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
    return { session: s, x, y, val: rawVal };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const labelIndices = new Set<number>();
  if (points.length <= 6) {
    points.forEach((_, i) => labelIndices.add(i));
  } else {
    const step = (points.length - 1) / 5;
    for (let k = 0; k <= 5; k++) {
      labelIndices.add(Math.round(k * step));
    }
  }

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto min-w-[300px] select-none"
        role="img"
        aria-label="Improvement Over Time Chart"
      >
        <defs>
          <linearGradient id="cyanTrendAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#00E5FF" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {yTicks.map((tick) => {
          const minVal = isPercentMode ? 0 : 1;
          const ratio = (tick - minVal) / (yMax - minVal);
          const y = padTop + plotH - ratio * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#1E293B"
                strokeWidth="1"
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill="#94A3B8"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {isPercentMode ? `${tick}%` : tick.toFixed(0)}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#cyanTrendAreaFill)" />}

        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#00E5FF"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {points.map((p, idx) =>
          labelIndices.has(idx) ? (
            <text
              key={`lbl-${p.session.id}`}
              x={p.x}
              y={height - 10}
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="10.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatShortDate(p.session.date)}
            </text>
          ) : null
        )}

        {points.map((p) => {
          const isSelected = p.session.id === selectedId;
          return (
            <g
              key={p.session.id}
              onClick={() => onSelect(p.session.id)}
              className="cursor-pointer"
            >
              <circle cx={p.x} cy={p.y} r="18" fill="transparent" />
              {isSelected && (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r="9"
                  fill="#00E5FF"
                  fillOpacity="0.22"
                  stroke="#00E5FF"
                  strokeWidth="1.5"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isSelected ? '5' : '4'}
                fill={isSelected ? '#FFFFFF' : '#00E5FF'}
                stroke="#0B0E14"
                strokeWidth="2"
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function LecturetteRadarSvg({ averages }: { averages: Record<string, number> }) {
  const size = 320;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 104;
  const levels = [1, 2, 3, 4, 5];
  const count = LECTURETTE_AXES.length;

  const angleFor = (idx: number) => -Math.PI / 2 + (idx * 2 * Math.PI) / count;
  const pointAt = (idx: number, radius: number) => {
    const a = angleFor(idx);
    return {
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius,
    };
  };

  const dataCoords = LECTURETTE_AXES.map((axis, idx) => {
    const score = averages[axis.key] || 0;
    return pointAt(idx, (score / 5) * maxR);
  });

  const polygonPoints = dataCoords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full max-w-[320px] h-auto select-none"
        role="img"
        aria-label="Lecturette 7-Axis Radar Chart"
      >
        {levels.map((lvl) => {
          const r = (lvl / 5) * maxR;
          const pts = LECTURETTE_AXES.map((_, idx) => {
            const p = pointAt(idx, r);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={lvl}
              points={pts}
              fill="none"
              stroke={lvl === 5 ? '#334155' : '#1E293B'}
              strokeWidth="1"
            />
          );
        })}

        {LECTURETTE_AXES.map((axis, idx) => {
          const outer = pointAt(idx, maxR);
          return (
            <line
              key={axis.key}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke={axis.highlighted ? '#818CF8' : '#1E293B'}
              strokeOpacity={axis.highlighted ? 0.65 : 1}
              strokeWidth={axis.highlighted ? '1.5' : '1'}
            />
          );
        })}

        <polygon
          points={polygonPoints}
          fill="#00E5FF"
          fillOpacity="0.2"
          stroke="#00E5FF"
          strokeWidth="2.2"
          strokeLinejoin="miter"
        />

        {dataCoords.map((pt, idx) => {
          const axis = LECTURETTE_AXES[idx];
          return (
            <circle
              key={`dot-${axis.key}`}
              cx={pt.x}
              cy={pt.y}
              r={axis.highlighted ? '4.8' : '3.5'}
              fill={axis.highlighted ? '#818CF8' : '#00E5FF'}
              stroke="#0B0E14"
              strokeWidth="1.5"
            />
          );
        })}

        {LECTURETTE_AXES.map((axis, idx) => {
          const lblPt = pointAt(idx, maxR + 28);
          const score = averages[axis.key] ?? 0;
          const anchor =
            Math.abs(lblPt.x - cx) < 12 ? 'middle' : lblPt.x > cx ? 'start' : 'end';
          return (
            <g key={`lbl-${axis.key}`}>
              <text
                x={lblPt.x}
                y={lblPt.y - 2}
                textAnchor={anchor}
                fill={axis.highlighted ? '#A5B4FC' : '#CBD5E1'}
                fontSize={axis.highlighted ? '11' : '10.5'}
                fontWeight={axis.highlighted ? '700' : '500'}
                fontFamily="Plus Jakarta Sans, sans-serif"
              >
                {axis.shortLabel}
              </text>
              <text
                x={lblPt.x}
                y={lblPt.y + 11}
                textAnchor={anchor}
                fill={axis.highlighted ? '#C7D2FE' : '#00E5FF'}
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {score.toFixed(1)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
