import { AppStorageData, LecturetteAxisKey, LecturetteChecklistKey, PracticeSession } from '../types';
import { createEmptyOlqCounts, estimateLegacyXpFromSessions, SSB_OLQ_LIST } from './progression';

export const STORAGE_KEY = 'achiever_ssb_command_v1';

export const DEFAULT_WAT_WORDS: string[] = [
  'Lead',
  'Courage',
  'Duty',
  'Failure',
  'Team',
  'Risk',
  'Discipline',
  'Honesty',
  'Pressure',
  'Decision',
  'Nation',
  'Sacrifice',
  'Fear',
  'Challenge',
  'Responsibility',
  'Victory',
  'Mistake',
  'Trust',
  'Order',
  'Crisis',
  'Strength',
  'Friend',
  'Leader',
  'Help',
  'Impossible',
  'Border',
  'Hardship',
  'Action',
  'Confidence',
  'Serve',
];

export const DEFAULT_HIGH_LEVEL_TOPICS: string[] = [
  'Indo-Pacific Maritime Security & India',
  'Defence Indigenisation & Atmanirbhar Bharat',
  'UNSC Reforms and India’s Permanent Seat',
  'India’s Nuclear Doctrine & Deterrence',
  'Border Infrastructure Along the LAC',
  'West Asia Geopolitics & Energy Security',
  'Cyber Warfare & National Security Architecture',
  'Quad Alliance and Regional Balance',
  'Space Militarisation and ISRO’s Strategic Role',
  'BRICS Expansion & Multipolar World Order',
  'India’s Neighbourhood First Policy',
  'Climate Diplomacy & Net Zero 2070',
];

export const DEFAULT_MEDIUM_LEVEL_TOPICS: string[] = [
  'Artificial Intelligence in Modern Warfare',
  'Digital Public Infrastructure & UPI',
  'Drone Warfare and Counter-UAS Systems',
  'Women Officers in Combat Roles',
  'Semiconductor Manufacturing Mission in India',
  'Mental Health and Resilience in Armed Forces',
  'Agnipath Scheme & Military Modernisation',
  'Electric Mobility Transition in India',
  'Water Scarcity and River Interlinking',
  'Startup Ecosystem and Innovation in India',
  'Social Media & Information Warfare',
  'Renewable Energy and Green Hydrogen',
  'Disaster Management & Role of NDRF',
  'Blue Economy and Coastal Security',
  'Cybersecurity Awareness for Citizens',
  'NEP 2020 and Skill-Based Education',
  'Rural Healthcare and Telemedicine',
  'Sustainable Agriculture and Agritech',
];

export const LECTURETTE_CHECKLIST_ITEMS: { key: LecturetteChecklistKey; label: string }[] = [
  { key: 'clearIntro', label: 'Clear Introduction' },
  { key: 'logicalBody', label: 'Logically Organised Body & Flow' },
  { key: 'relevantData', label: 'Relevant Data / Facts Included' },
  { key: 'realWorldExamples', label: 'Real-World Examples Used' },
  { key: 'strongQuote', label: 'Strong Quotation / Closing Line' },
  { key: 'meaningfulConclusion', label: 'Meaningful Conclusion' },
];

export const LECTURETTE_AXES: {
  key: LecturetteAxisKey;
  label: string;
  shortLabel: string;
  highlighted?: boolean;
}[] = [
  { key: 'content', label: 'Content', shortLabel: 'Content' },
  { key: 'structure', label: 'Structure & Organisation', shortLabel: 'Structure', highlighted: true },
  { key: 'flow', label: 'Flow', shortLabel: 'Flow' },
  {
    key: 'dataExamplesQuotes',
    label: 'Data / Examples / Quotations',
    shortLabel: 'Data & Quotes',
    highlighted: true,
  },
  { key: 'fluency', label: 'Fluency', shortLabel: 'Fluency' },
  { key: 'confidence', label: 'Confidence', shortLabel: 'Confidence' },
  { key: 'timeManagement', label: 'Time Management', shortLabel: 'Time Mgmt' },
];

export const SDT_PROMPTS: { id: number; title: string; guidance: string }[] = [
  {
    id: 1,
    title: 'Parents',
    guidance: 'What your parents think about you — your values, reliability, strengths, and expectations.',
  },
  {
    id: 2,
    title: 'Teachers / Superiors',
    guidance: 'What your teachers, mentors, or superiors observe about your discipline, intellect, and initiative.',
  },
  {
    id: 3,
    title: 'Friends / Colleagues',
    guidance: 'What your close friends or peers say about your teamwork, loyalty, humour, and conduct.',
  },
  {
    id: 4,
    title: 'Self-Assessment',
    guidance: 'What you think about yourself — your core capabilities, habits, and honest areas for improvement.',
  },
  {
    id: 5,
    title: 'Future Aim',
    guidance: 'The qualities you wish to cultivate and the kind of officer and individual you aim to become.',
  },
];

export function deduplicateLines(items: string[]): { unique: string[]; removedCount: number } {
  const seen = new Set<string>();
  const unique: string[] = [];
  let removedCount = 0;

  for (const raw of items) {
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      removedCount += 1;
      continue;
    }
    seen.add(key);
    unique.push(cleaned);
  }

  return { unique, removedCount };
}

export function getLocalDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createSessionId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeOlqCounts(raw: unknown): AppStorageData['olqCounts'] {
  const base = createEmptyOlqCounts();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  for (const item of SSB_OLQ_LIST) {
    const val = Number(obj[item.key]);
    if (Number.isFinite(val) && val > 0) {
      base[item.key] = Math.floor(val);
    }
  }
  return base;
}

export function getDefaultStorageData(): AppStorageData {
  return {
    version: 2,
    watWords: [...DEFAULT_WAT_WORDS],
    highLevelTopics: [...DEFAULT_HIGH_LEVEL_TOPICS],
    mediumLevelTopics: [...DEFAULT_MEDIUM_LEVEL_TOPICS],
    drawnHighTopics: [],
    drawnMediumTopics: [],
    sessions: [],
    totalXp: 0,
    olqCounts: createEmptyOlqCounts(),
  };
}

export function loadStorageData(): AppStorageData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const defaults = getDefaultStorageData();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<AppStorageData>;
    const defaults = getDefaultStorageData();
    const sessions = Array.isArray(parsed.sessions) ? (parsed.sessions as PracticeSession[]) : [];
    const totalXp =
      typeof parsed.totalXp === 'number' && Number.isFinite(parsed.totalXp) && parsed.totalXp >= 0
        ? Math.floor(parsed.totalXp)
        : estimateLegacyXpFromSessions(sessions);

    return {
      version: 2,
      watWords: Array.isArray(parsed.watWords)
        ? deduplicateLines(parsed.watWords.map(String)).unique
        : defaults.watWords,
      highLevelTopics: Array.isArray(parsed.highLevelTopics)
        ? deduplicateLines(parsed.highLevelTopics.map(String)).unique
        : defaults.highLevelTopics,
      mediumLevelTopics: Array.isArray(parsed.mediumLevelTopics)
        ? deduplicateLines(parsed.mediumLevelTopics.map(String)).unique
        : defaults.mediumLevelTopics,
      drawnHighTopics: Array.isArray(parsed.drawnHighTopics) ? parsed.drawnHighTopics.map(String) : [],
      drawnMediumTopics: Array.isArray(parsed.drawnMediumTopics) ? parsed.drawnMediumTopics.map(String) : [],
      sessions,
      totalXp,
      olqCounts: normalizeOlqCounts(parsed.olqCounts),
    };
  } catch {
    return getDefaultStorageData();
  }
}

export function saveStorageData(data: AppStorageData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function validateBackupJson(raw: unknown): { valid: boolean; data?: AppStorageData; error?: string } {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, error: 'Backup file does not contain a valid JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  const hasAnyKnownField =
    Array.isArray(obj.sessions) ||
    Array.isArray(obj.watWords) ||
    Array.isArray(obj.highLevelTopics) ||
    Array.isArray(obj.mediumLevelTopics);

  if (!hasAnyKnownField) {
    return { valid: false, error: 'File is missing Achiever SSB Command topics or analytics data.' };
  }

  const defaults = getDefaultStorageData();
  const sessions = Array.isArray(obj.sessions)
    ? (obj.sessions as PracticeSession[]).filter(
        (s) =>
          s &&
          typeof s === 'object' &&
          typeof s.id === 'string' &&
          typeof s.date === 'string' &&
          typeof s.testType === 'string'
      )
    : [];

  const totalXp =
    typeof obj.totalXp === 'number' && Number.isFinite(obj.totalXp) && obj.totalXp >= 0
      ? Math.floor(obj.totalXp)
      : estimateLegacyXpFromSessions(sessions);

  return {
    valid: true,
    data: {
      version: 2,
      watWords: Array.isArray(obj.watWords)
        ? deduplicateLines(obj.watWords.map(String)).unique
        : defaults.watWords,
      highLevelTopics: Array.isArray(obj.highLevelTopics)
        ? deduplicateLines(obj.highLevelTopics.map(String)).unique
        : defaults.highLevelTopics,
      mediumLevelTopics: Array.isArray(obj.mediumLevelTopics)
        ? deduplicateLines(obj.mediumLevelTopics.map(String)).unique
        : defaults.mediumLevelTopics,
      drawnHighTopics: Array.isArray(obj.drawnHighTopics) ? obj.drawnHighTopics.map(String) : [],
      drawnMediumTopics: Array.isArray(obj.drawnMediumTopics) ? obj.drawnMediumTopics.map(String) : [],
      sessions,
      totalXp,
      olqCounts: normalizeOlqCounts(obj.olqCounts),
    },
  };
}
