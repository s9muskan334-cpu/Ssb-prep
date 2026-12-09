export type AppTab = 'psych' | 'lecturette' | 'analytics';

export type TestType = 'TAT' | 'WAT' | 'SRT' | 'SDT' | 'LECTURETTE';

export type PsychTestType = 'TAT' | 'WAT' | 'SRT' | 'SDT';

export type PsychRunMode = PsychTestType | 'FULL_BATTERY';

export type QualityRating = 'High' | 'Medium' | 'Low';

export type AttemptStatus = 'fully' | 'partial' | 'missed';

export type RankTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'heroic'
  | 'grandmaster';

export type OlqKey =
  | 'effectiveIntelligence'
  | 'organisingAbility'
  | 'powerOfExpression'
  | 'initiative'
  | 'selfConfidence'
  | 'speedOfDecision'
  | 'determination'
  | 'cooperation';

export interface TatEvaluationData {
  storiesCompleted: number;
  totalSlides: number;
  finishedOnTime: boolean;
  quality: QualityRating;
  notes: string;
}

export interface WatEvaluationData {
  totalWords: number;
  fullyAttempted: number;
  partiallyAttempted: number;
  notAttempted: number;
  fullyPct: number;
  partiallyPct: number;
  missedPct: number;
  partialWords?: string[];
  missedWords?: string[];
  rating?: number; // Legacy support only
}

export interface SrtEvaluationData {
  totalSituations: number;
  fullyAttempted: number;
  partiallyAttempted: number;
  notAttempted: number;
  fullyPct: number;
  partiallyPct: number;
  missedPct: number;
  partialNumbers?: number[];
  missedNumbers?: number[];
}

export interface SdtEvaluationData {
  finishedWithin15m: boolean;
  clarityRating: number; // 1-5
}

export type LecturetteChecklistKey =
  | 'clearIntro'
  | 'logicalBody'
  | 'relevantData'
  | 'realWorldExamples'
  | 'strongQuote'
  | 'meaningfulConclusion';

export type LecturetteAxisKey =
  | 'content'
  | 'structure'
  | 'flow'
  | 'dataExamplesQuotes'
  | 'fluency'
  | 'confidence'
  | 'timeManagement';

export interface LecturetteEvaluationData {
  topic: string;
  topicLevel: 'High' | 'Medium';
  checklist: Record<LecturetteChecklistKey, boolean>;
  fillers: number;
  pauses: number;
  ratings: Record<LecturetteAxisKey, number>; // 1-5 each
  notes: string;
}

interface BasePracticeSession {
  id: string;
  date: string;
  dayKey: string;
  durationSeconds: number;
  completionPct: number;
  xpEarned?: number;
  olqs?: OlqKey[];
}

export type PracticeSession =
  | (BasePracticeSession & {
      testType: 'TAT';
      evalScore: number; // High=5, Medium=3, Low=1
      details: TatEvaluationData;
    })
  | (BasePracticeSession & {
      testType: 'WAT';
      evalScore: number | null; // Manual attempt evaluation (no 1-5 star rating)
      details: WatEvaluationData;
    })
  | (BasePracticeSession & {
      testType: 'SRT';
      evalScore: null; // SRT uses manual completion percentages only
      details: SrtEvaluationData;
    })
  | (BasePracticeSession & {
      testType: 'SDT';
      evalScore: number; // 1-5
      details: SdtEvaluationData;
    })
  | (BasePracticeSession & {
      testType: 'LECTURETTE';
      evalScore: number; // average of 7 axes (1-5)
      details: LecturetteEvaluationData;
    });

export interface AppStorageData {
  version: number;
  watWords: string[];
  highLevelTopics: string[];
  mediumLevelTopics: string[];
  drawnHighTopics: string[];
  drawnMediumTopics: string[];
  sessions: PracticeSession[];
  totalXp: number;
  olqCounts: Record<OlqKey, number>;
}

export interface TatSlideAsset {
  id: string;
  name: string;
  url: string;
  isBlank?: boolean;
}

export interface CompletedPsychRun {
  mode: PsychRunMode;
  completedTests: {
    testType: PsychTestType;
    durationSeconds: number;
    metaCount?: number;
    watWordsUsed?: string[];
    srtTotalCount?: number;
  }[];
  xpAwarded?: number;
  olqsLogged?: OlqKey[];
}

export interface MissionCompletionPayload {
  title: string;
  subtitle: string;
  durationSeconds: number;
  xpEarned: number;
  previousXp: number;
  newXp: number;
}
