import { LecturetteAxisKey, PracticeSession, TestType } from '../types';
import { getLocalDayKey, LECTURETTE_AXES } from './storage';

export type TimeRangeFilter = 'weekly' | 'monthly' | 'all';
export type TestFilter = 'ALL' | TestType;

export function calculateStreakDays(sessions: PracticeSession[]): number {
  if (sessions.length === 0) return 0;

  const uniqueDays = new Set<string>(sessions.map((s) => s.dayKey));
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const todayKey = getLocalDayKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = getLocalDayKey(yesterday);

  // Streak is active if user practiced today or yesterday
  let cursor: Date;
  if (uniqueDays.has(todayKey)) {
    cursor = new Date(today);
  } else if (uniqueDays.has(yesterdayKey)) {
    cursor = new Date(yesterday);
  } else {
    return 0;
  }

  let streak = 0;
  while (uniqueDays.has(getLocalDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function computeKpis(sessions: PracticeSession[]) {
  const totalSeconds = sessions.reduce((acc, s) => acc + (s.durationSeconds || 0), 0);
  const streakDays = calculateStreakDays(sessions);

  const avgCompletionPct =
    sessions.length > 0
      ? Math.round(sessions.reduce((acc, s) => acc + s.completionPct, 0) / sessions.length)
      : null;

  const scoredSessions = sessions.filter(
    (s): s is PracticeSession & { evalScore: number } => typeof s.evalScore === 'number'
  );
  const avgScore =
    scoredSessions.length > 0
      ? Math.round(
          (scoredSessions.reduce((acc, s) => acc + s.evalScore, 0) / scoredSessions.length) * 10
        ) / 10
      : null;

  return {
    totalSeconds,
    streakDays,
    avgCompletionPct,
    avgScore,
  };
}

export function filterSessionsForChart(
  sessions: PracticeSession[],
  testFilter: TestFilter,
  range: TimeRangeFilter
): PracticeSession[] {
  const now = Date.now();
  const cutoffMs =
    range === 'weekly'
      ? now - 7 * 24 * 60 * 60 * 1000
      : range === 'monthly'
        ? now - 30 * 24 * 60 * 60 * 1000
        : 0;

  return sessions
    .filter((s) => {
      const ts = new Date(s.date).getTime();
      if (ts < cutoffMs) return false;
      if (testFilter === 'ALL') {
        return typeof s.evalScore === 'number';
      }
      return s.testType === testFilter;
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export interface StackedBreakdown {
  count: number;
  fullyPct: number;
  partiallyPct: number;
  missedPct: number;
}

export function computeWatSrtBreakdowns(sessions: PracticeSession[]): {
  wat: StackedBreakdown;
  srt: StackedBreakdown;
} {
  const watSessions = sessions.filter((s) => s.testType === 'WAT');
  const srtSessions = sessions.filter((s) => s.testType === 'SRT');

  const avgGroup = (items: { fullyPct: number; partiallyPct: number; missedPct: number }[]): StackedBreakdown => {
    if (items.length === 0) {
      return { count: 0, fullyPct: 0, partiallyPct: 0, missedPct: 0 };
    }
    const fully = Math.round(items.reduce((a, b) => a + b.fullyPct, 0) / items.length);
    const partial = Math.round(items.reduce((a, b) => a + b.partiallyPct, 0) / items.length);
    const missed = Math.max(0, 100 - fully - partial);
    return { count: items.length, fullyPct: fully, partiallyPct: partial, missedPct: missed };
  };

  return {
    wat: avgGroup(watSessions.map((s) => s.details)),
    srt: avgGroup(srtSessions.map((s) => s.details)),
  };
}

export function computeLecturetteRadar(sessions: PracticeSession[]) {
  const lecSessions = sessions.filter((s) => s.testType === 'LECTURETTE');
  if (lecSessions.length === 0) {
    return {
      hasData: false,
      averages: {} as Record<LecturetteAxisKey, number>,
      strongest: [] as string[],
      focus: [] as string[],
    };
  }

  const averages = {} as Record<LecturetteAxisKey, number>;
  for (const axis of LECTURETTE_AXES) {
    const sum = lecSessions.reduce((acc, s) => acc + (s.details.ratings[axis.key] || 0), 0);
    averages[axis.key] = Math.round((sum / lecSessions.length) * 10) / 10;
  }

  const entries = LECTURETTE_AXES.map((a) => ({ label: a.label, value: averages[a.key] }));
  const maxVal = Math.max(...entries.map((e) => e.value));
  const minVal = Math.min(...entries.map((e) => e.value));

  const strongest = entries.filter((e) => e.value === maxVal).map((e) => e.label);
  const focus = entries.filter((e) => e.value === minVal).map((e) => e.label);

  return {
    hasData: true,
    averages,
    strongest,
    focus,
  };
}

export interface PeriodComparison {
  title: string;
  baselineLabel: string;
  currentLabel: string;
  ready: boolean;
  emptyHint?: string;
  baselineScore: number | null;
  currentScore: number | null;
  scoreDelta: number | null;
  baselineCompletion: number | null;
  currentCompletion: number | null;
  completionDelta: number | null;
}

function summarizeBucket(items: PracticeSession[]) {
  if (items.length === 0) {
    return { avgScore: null, avgCompletion: null };
  }
  const avgCompletion = Math.round(
    items.reduce((acc, s) => acc + s.completionPct, 0) / items.length
  );
  const scored = items.filter((s): s is PracticeSession & { evalScore: number } => typeof s.evalScore === 'number');
  const avgScore =
    scored.length > 0
      ? Math.round((scored.reduce((acc, s) => acc + s.evalScore, 0) / scored.length) * 10) / 10
      : null;

  return { avgScore, avgCompletion };
}

export function computePeriodComparisons(sessions: PracticeSession[]): PeriodComparison[] {
  const sorted = [...sessions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // 1. First vs Latest Practice
  let firstVsLatest: PeriodComparison;
  if (sorted.length < 2) {
    firstVsLatest = {
      title: 'First vs Latest Practice',
      baselineLabel: 'First',
      currentLabel: 'Latest',
      ready: false,
      emptyHint: 'Log at least 2 sessions to compare',
      baselineScore: null,
      currentScore: null,
      scoreDelta: null,
      baselineCompletion: null,
      currentCompletion: null,
      completionDelta: null,
    };
  } else {
    const first = sorted[0];
    const latest = sorted[sorted.length - 1];
    const firstScored = sorted.find((s) => typeof s.evalScore === 'number');
    const latestScored = [...sorted].reverse().find((s) => typeof s.evalScore === 'number');

    const bScore = firstScored?.evalScore ?? null;
    const cScore = latestScored?.evalScore ?? null;

    firstVsLatest = {
      title: 'First vs Latest Practice',
      baselineLabel: formatShortDate(first.date),
      currentLabel: formatShortDate(latest.date),
      ready: true,
      baselineScore: bScore,
      currentScore: cScore,
      scoreDelta:
        bScore !== null && cScore !== null ? Math.round((cScore - bScore) * 10) / 10 : null,
      baselineCompletion: first.completionPct,
      currentCompletion: latest.completionPct,
      completionDelta: latest.completionPct - first.completionPct,
    };
  }

  // 2. Week 1 vs Current Week
  const now = new Date();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  let week1VsCurrent: PeriodComparison;
  if (sorted.length === 0) {
    week1VsCurrent = {
      title: 'Week 1 vs Current Week',
      baselineLabel: 'Week 1',
      currentLabel: 'Current 7d',
      ready: false,
      emptyHint: 'Log sessions across multiple weeks',
      baselineScore: null,
      currentScore: null,
      scoreDelta: null,
      baselineCompletion: null,
      currentCompletion: null,
      completionDelta: null,
    };
  } else {
    const firstTs = new Date(sorted[0].date).getTime();
    const week1End = firstTs + weekMs;
    const currentWeekStart = now.getTime() - weekMs;

    const week1Items = sorted.filter((s) => new Date(s.date).getTime() <= week1End);
    const currentWeekItems = sorted.filter((s) => new Date(s.date).getTime() >= currentWeekStart);

    const w1 = summarizeBucket(week1Items);
    const cw = summarizeBucket(currentWeekItems);
    const isSameWindow = now.getTime() - firstTs < weekMs;

    week1VsCurrent = {
      title: 'Week 1 vs Current Week',
      baselineLabel: 'First 7 days',
      currentLabel: 'Last 7 days',
      ready: week1Items.length > 0 && currentWeekItems.length > 0 && !isSameWindow,
      emptyHint: isSameWindow ? 'Available once you enter Week 2' : 'No sessions in current week',
      baselineScore: w1.avgScore,
      currentScore: cw.avgScore,
      scoreDelta:
        w1.avgScore !== null && cw.avgScore !== null
          ? Math.round((cw.avgScore - w1.avgScore) * 10) / 10
          : null,
      baselineCompletion: w1.avgCompletion,
      currentCompletion: cw.avgCompletion,
      completionDelta:
        w1.avgCompletion !== null && cw.avgCompletion !== null
          ? cw.avgCompletion - w1.avgCompletion
          : null,
    };
  }

  // 3. Prev Month vs Current Month
  const currYear = now.getFullYear();
  const currMonth = now.getMonth();
  const prevMonthDate = new Date(currYear, currMonth - 1, 1);
  const prevYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth();

  const currMonthItems = sorted.filter((s) => {
    const d = new Date(s.date);
    return d.getFullYear() === currYear && d.getMonth() === currMonth;
  });
  const prevMonthItems = sorted.filter((s) => {
    const d = new Date(s.date);
    return d.getFullYear() === prevYear && d.getMonth() === prevMonth;
  });

  const pm = summarizeBucket(prevMonthItems);
  const cm = summarizeBucket(currMonthItems);

  const prevMonthVsCurrent: PeriodComparison = {
    title: 'Prev Month vs Current Month',
    baselineLabel: prevMonthDate.toLocaleDateString(undefined, { month: 'short' }),
    currentLabel: now.toLocaleDateString(undefined, { month: 'short' }),
    ready: prevMonthItems.length > 0 && currMonthItems.length > 0,
    emptyHint:
      prevMonthItems.length === 0
        ? 'No sessions in previous month yet'
        : 'No sessions in current month yet',
    baselineScore: pm.avgScore,
    currentScore: cm.avgScore,
    scoreDelta:
      pm.avgScore !== null && cm.avgScore !== null
        ? Math.round((cm.avgScore - pm.avgScore) * 10) / 10
        : null,
    baselineCompletion: pm.avgCompletion,
    currentCompletion: cm.avgCompletion,
    completionDelta:
      pm.avgCompletion !== null && cm.avgCompletion !== null
        ? cm.avgCompletion - pm.avgCompletion
        : null,
  };

  return [firstVsLatest, week1VsCurrent, prevMonthVsCurrent];
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatFullDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatNumberRanges(numbers: number[]): string {
  if (numbers.length === 0) return 'None';
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const curr = sorted[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      parts.push(start === prev ? `#${start}` : `#${start}–${prev}`);
      start = curr;
      prev = curr;
    }
  }
  parts.push(start === prev ? `#${start}` : `#${start}–${prev}`);
  return parts.join(', ');
}

export function getSessionSummaryText(session: PracticeSession): string {
  switch (session.testType) {
    case 'TAT':
      return `${session.details.storiesCompleted}/${session.details.totalSlides} stories · ${
        session.details.finishedOnTime ? 'On time' : 'Overtime'
      } · Quality: ${session.details.quality}${
        session.details.notes ? ` · “${session.details.notes}”` : ''
      }`;
    case 'WAT':
      return `${session.details.fullyAttempted}/${session.details.totalWords} fully (${session.details.fullyPct}%) · ${session.details.partiallyPct}% partial · ${session.details.missedPct}% missed`;
    case 'SRT': {
      const rangeParts: string[] = [];
      if (session.details.partialNumbers && session.details.partialNumbers.length > 0) {
        rangeParts.push(`Partial: ${formatNumberRanges(session.details.partialNumbers)}`);
      }
      if (session.details.missedNumbers && session.details.missedNumbers.length > 0) {
        rangeParts.push(`Missed: ${formatNumberRanges(session.details.missedNumbers)}`);
      }
      const rangeSuffix = rangeParts.length > 0 ? ` · ${rangeParts.join(' | ')}` : '';
      return `${session.details.fullyAttempted}/${session.details.totalSituations} fully (${session.details.fullyPct}%) · ${session.details.partiallyPct}% partial · ${session.details.missedPct}% missed${rangeSuffix}`;
    }
    case 'SDT':
      return `${session.details.finishedWithin15m ? 'Finished within 15m' : 'Exceeded 15m'} · Clarity ${session.details.clarityRating}/5`;
    case 'LECTURETTE': {
      const checked = Object.values(session.details.checklist).filter(Boolean).length;
      return `${session.details.topic} (${session.details.topicLevel}) · ${checked}/6 checklist · ${session.details.fillers} fillers · ${session.details.pauses} pauses · Avg ${session.evalScore}/5${
        session.details.notes ? ` · “${session.details.notes}”` : ''
      }`;
    }
  }
}
