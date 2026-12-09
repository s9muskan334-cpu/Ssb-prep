import { OlqKey, PracticeSession, PsychRunMode, PsychTestType, RankTierId } from '../types';

export interface RankTier {
  id: RankTierId;
  name: string;
  minXp: number;
  nextXp: number | null;
  primaryColor: string;
  accentColor: string;
  badgeBg: string;
}

export const RANK_TIERS: RankTier[] = [
  {
    id: 'bronze',
    name: 'Bronze',
    minXp: 0,
    nextXp: 300,
    primaryColor: '#94A3B8',
    accentColor: '#475569',
    badgeBg: 'rgba(148, 163, 184, 0.16)',
  },
  {
    id: 'silver',
    name: 'Silver',
    minXp: 300,
    nextXp: 800,
    primaryColor: '#E2E8F0',
    accentColor: '#64748B',
    badgeBg: 'rgba(226, 232, 240, 0.14)',
  },
  {
    id: 'gold',
    name: 'Gold',
    minXp: 800,
    nextXp: 1600,
    primaryColor: '#34D399',
    accentColor: '#059669',
    badgeBg: 'rgba(52, 211, 153, 0.16)',
  },
  {
    id: 'platinum',
    name: 'Platinum',
    minXp: 1600,
    nextXp: 2800,
    primaryColor: '#38BDF8',
    accentColor: '#0284C7',
    badgeBg: 'rgba(56, 189, 248, 0.15)',
  },
  {
    id: 'diamond',
    name: 'Diamond',
    minXp: 2800,
    nextXp: 4500,
    primaryColor: '#00E5FF',
    accentColor: '#0891B2',
    badgeBg: 'rgba(0, 229, 255, 0.16)',
  },
  {
    id: 'heroic',
    name: 'Heroic',
    minXp: 4500,
    nextXp: 7000,
    primaryColor: '#A855F7',
    accentColor: '#7E22CE',
    badgeBg: 'rgba(168, 85, 247, 0.18)',
  },
  {
    id: 'grandmaster',
    name: 'Grandmaster',
    minXp: 7000,
    nextXp: null,
    primaryColor: '#FF2A55',
    accentColor: '#00E5FF',
    badgeBg: 'rgba(255, 42, 85, 0.2)',
  },
];

export interface OlqDefinition {
  key: OlqKey;
  label: string;
  shortLabel: string;
  factor: string;
}

export const SSB_OLQ_LIST: OlqDefinition[] = [
  {
    key: 'effectiveIntelligence',
    label: 'Effective Intelligence',
    shortLabel: 'Intelligence',
    factor: 'Planning & Organising',
  },
  {
    key: 'organisingAbility',
    label: 'Organising Ability',
    shortLabel: 'Organising',
    factor: 'Planning & Organising',
  },
  {
    key: 'powerOfExpression',
    label: 'Power of Expression',
    shortLabel: 'Expression',
    factor: 'Planning & Organising',
  },
  {
    key: 'initiative',
    label: 'Initiative',
    shortLabel: 'Initiative',
    factor: 'Social Effectiveness',
  },
  {
    key: 'selfConfidence',
    label: 'Self-Confidence',
    shortLabel: 'Confidence',
    factor: 'Social Effectiveness',
  },
  {
    key: 'speedOfDecision',
    label: 'Speed of Decision',
    shortLabel: 'Decision',
    factor: 'Social Effectiveness',
  },
  {
    key: 'determination',
    label: 'Determination',
    shortLabel: 'Determination',
    factor: 'Dynamic',
  },
  {
    key: 'cooperation',
    label: 'Cooperation & Responsibility',
    shortLabel: 'Cooperation',
    factor: 'Social Adjustment',
  },
];

export function createEmptyOlqCounts(): Record<OlqKey, number> {
  return {
    effectiveIntelligence: 0,
    organisingAbility: 0,
    powerOfExpression: 0,
    initiative: 0,
    selfConfidence: 0,
    speedOfDecision: 0,
    determination: 0,
    cooperation: 0,
  };
}

export interface RankProgress {
  currentTier: RankTier;
  nextTier: RankTier | null;
  totalXp: number;
  xpIntoTier: number;
  xpNeededForNext: number;
  progressPct: number;
  isMaxRank: boolean;
}

export function getRankProgress(totalXp: number): RankProgress {
  const safeXp = Math.max(0, Math.floor(totalXp));
  let tierIdx = 0;
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    if (safeXp >= RANK_TIERS[i].minXp) {
      tierIdx = i;
      break;
    }
  }

  const currentTier = RANK_TIERS[tierIdx];
  const nextTier = tierIdx + 1 < RANK_TIERS.length ? RANK_TIERS[tierIdx + 1] : null;

  if (!nextTier || currentTier.nextXp === null) {
    return {
      currentTier,
      nextTier: null,
      totalXp: safeXp,
      xpIntoTier: safeXp - currentTier.minXp,
      xpNeededForNext: 0,
      progressPct: 100,
      isMaxRank: true,
    };
  }

  const span = Math.max(1, currentTier.nextXp - currentTier.minXp);
  const xpIntoTier = safeXp - currentTier.minXp;
  const progressPct = Math.min(100, Math.max(0, Math.round((xpIntoTier / span) * 100)));

  return {
    currentTier,
    nextTier,
    totalXp: safeXp,
    xpIntoTier,
    xpNeededForNext: Math.max(0, currentTier.nextXp - safeXp),
    progressPct,
    isMaxRank: false,
  };
}

export function calculatePsychMissionXp(
  mode: PsychRunMode,
  completedTests: { testType: PsychTestType; durationSeconds: number }[]
): number {
  const baseByTest: Record<PsychTestType, number> = {
    TAT: 240,
    WAT: 180,
    SRT: 210,
    SDT: 160,
  };

  let sum = 0;
  for (const t of completedTests) {
    sum += baseByTest[t.testType] || 150;
  }

  if (mode === 'FULL_BATTERY' && completedTests.length >= 4) {
    sum += 160; // Full Psych Battery synergy bonus
  }

  return Math.max(120, sum);
}

export function calculateLecturetteMissionXp(level: 'High' | 'Medium'): number {
  return level === 'High' ? 210 : 175;
}

export function estimateLegacyXpFromSessions(sessions: PracticeSession[]): number {
  const baseMap: Record<PracticeSession['testType'], number> = {
    TAT: 240,
    WAT: 180,
    SRT: 210,
    SDT: 160,
    LECTURETTE: 185,
  };
  return sessions.reduce((acc, s) => acc + (typeof s.xpEarned === 'number' ? s.xpEarned : baseMap[s.testType]), 0);
}
