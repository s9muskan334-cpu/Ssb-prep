import { useState } from 'react';
import {
  Shuffle,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { PracticeSession } from '../types';
import { deduplicateLines } from '../utils/storage';
import { playStartupJingle, unlockAudio } from '../utils/audio';
import { LecturetteRunner, SelectedLecturetteCard } from './LecturetteRunner';

interface LecturetteTabProps {
  highTopics: string[];
  mediumTopics: string[];
  drawnHighTopics: string[];
  drawnMediumTopics: string[];
  currentXp: number;
  onUpdateHighTopics: (topics: string[]) => void;
  onUpdateMediumTopics: (topics: string[]) => void;
  onUpdateDrawnPools: (drawnHigh: string[], drawnMedium: string[]) => void;
  onAwardXp: (xpAmount: number) => void;
  onSaveSession: (session: PracticeSession) => void;
}

export function LecturetteTab({
  highTopics,
  mediumTopics,
  drawnHighTopics,
  drawnMediumTopics,
  currentXp,
  onUpdateHighTopics,
  onUpdateMediumTopics,
  onUpdateDrawnPools,
  onAwardXp,
  onSaveSession,
}: LecturetteTabProps) {
  const [drawnCards, setDrawnCards] = useState<SelectedLecturetteCard[]>([]);
  const [activeCard, setActiveCard] = useState<SelectedLecturetteCard | null>(null);

  const [highInput, setHighInput] = useState('');
  const [mediumInput, setMediumInput] = useState('');
  const [bankNotice, setBankNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const pickNonRepeating = (
    pool: string[],
    alreadyDrawn: string[],
    count: number
  ): { picked: string[]; nextDrawn: string[]; recycled: boolean } => {
    const drawnSet = new Set(alreadyDrawn.map((t) => t.toLowerCase()));
    const remaining = pool.filter((t) => !drawnSet.has(t.toLowerCase()));

    const shuffleArr = <T,>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    if (remaining.length >= count) {
      const picked = shuffleArr(remaining).slice(0, count);
      return {
        picked,
        nextDrawn: [...alreadyDrawn, ...picked],
        recycled: false,
      };
    }

    const pickedFromRemaining = shuffleArr(remaining);
    const pickedKeys = new Set(pickedFromRemaining.map((t) => t.toLowerCase()));
    const freshPool = shuffleArr(pool.filter((t) => !pickedKeys.has(t.toLowerCase())));
    const needed = Math.min(count - pickedFromRemaining.length, freshPool.length);
    const extraPicked = freshPool.slice(0, needed);
    const picked = [...pickedFromRemaining, ...extraPicked];

    return {
      picked,
      nextDrawn: [...extraPicked],
      recycled: true,
    };
  };

  const handleDrawCards = () => {
    setErrorMsg(null);
    setBankNotice(null);

    if (highTopics.length < 1) {
      setErrorMsg('Add at least 1 topic in High-Level Topics before drawing.');
      return;
    }
    if (mediumTopics.length < 3) {
      setErrorMsg('Add at least 3 topics in Medium-Level Topics before drawing 3 Medium cards.');
      return;
    }

    const highDraw = pickNonRepeating(highTopics, drawnHighTopics, 1);
    const medDraw = pickNonRepeating(mediumTopics, drawnMediumTopics, 3);

    onUpdateDrawnPools(highDraw.nextDrawn, medDraw.nextDrawn);

    const cards: SelectedLecturetteCard[] = [
      { topic: highDraw.picked[0], level: 'High' },
      ...medDraw.picked.map((topic): SelectedLecturetteCard => ({ topic, level: 'Medium' })),
    ];
    setDrawnCards(cards);

    if (highDraw.recycled || medDraw.recycled) {
      setBankNotice('Topic cycle completed — draw pool refreshed for non-repeating rounds.');
    }
  };

  const handleAddTopics = (tier: 'High' | 'Medium') => {
    const raw = tier === 'High' ? highInput : mediumInput;
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return;

    const current = tier === 'High' ? highTopics : mediumTopics;
    const combined = [...current, ...lines];
    const { unique, removedCount } = deduplicateLines(combined);
    const addedCount = unique.length - current.length;

    if (tier === 'High') {
      onUpdateHighTopics(unique);
      setHighInput('');
    } else {
      onUpdateMediumTopics(unique);
      setMediumInput('');
    }

    if (removedCount > 0) {
      setBankNotice(
        `Added ${addedCount} ${tier}-Level topic${addedCount === 1 ? '' : 's'} · ${removedCount} duplicate${removedCount === 1 ? '' : 's'} automatically removed`
      );
    } else {
      setBankNotice(`Added ${addedCount} ${tier}-Level topic${addedCount === 1 ? '' : 's'}.`);
    }
  };

  const handleDeleteTopic = (tier: 'High' | 'Medium', topic: string) => {
    if (tier === 'High') {
      onUpdateHighTopics(highTopics.filter((t) => t !== topic));
    } else {
      onUpdateMediumTopics(mediumTopics.filter((t) => t !== topic));
    }
  };

  const highRemaining = highTopics.filter(
    (t) => !drawnHighTopics.some((d) => d.toLowerCase() === t.toLowerCase())
  ).length;
  const medRemaining = mediumTopics.filter(
    (t) => !drawnMediumTopics.some((d) => d.toLowerCase() === t.toLowerCase())
  ).length;

  return (
    <div className="space-y-6">
      {savedToast && (
        <div className="flex items-center gap-2.5 px-4 py-3 tac-inset border-emerald-500/45 text-emerald-300 text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedToast}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2.5 px-4 py-3 tac-inset border-[#FF2A55]/55 text-[#FF6B8A] text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {bankNotice && (
        <div className="px-4 py-2.5 tac-inset border-[#00E5FF]/35 text-[#00E5FF] text-xs sm:text-sm">
          {bankNotice}
        </div>
      )}

      {/* Card Draw Command Panel */}
      <section className="tac-card-primary p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Lecturette Card Draw
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Draws 1 High-Level + 3 Medium-Level non-repeating cards · Tap a card to start 2m 30s prep → 3m speech
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleDrawCards}
              className="min-h-[48px] px-5 py-2.5 tac-btn-primary tac-glow-primary text-sm flex items-center gap-2 whitespace-nowrap"
            >
              <Shuffle className="w-4 h-4" />
              <span>Draw 4 Cards</span>
            </button>
            {(drawnHighTopics.length > 0 || drawnMediumTopics.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  onUpdateDrawnPools([], []);
                  setBankNotice('Non-repeating draw history reset.');
                }}
                aria-label="Reset draw history"
                title="Reset non-repeating draw pool"
                className="min-h-[48px] min-w-[48px] tac-btn bg-[#1B2230] border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Drawn 4 Cards Grid */}
        {drawnCards.length > 0 ? (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {drawnCards.map((card, idx) => {
              const isHigh = card.level === 'High';
              return (
                <button
                  key={`${card.topic}-${idx}`}
                  type="button"
                  data-sound="start-test"
                  onClick={() => {
                    unlockAudio();
                    playStartupJingle();
                    setActiveCard(card);
                  }}
                  className={`group text-left p-5 min-h-[116px] flex flex-col justify-between transition-transform active:scale-[0.99] ${
                    isHigh
                      ? 'tac-inset border-[#818CF8]/60 hover:border-[#818CF8] bg-[#141926]'
                      : 'tac-inset hover:border-[#00E5FF]/55'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={isHigh ? 'font-bold text-[#818CF8]' : 'font-semibold text-[#00E5FF]'}>
                      {isHigh ? 'High-Level · Geopolitics / Policy' : 'Medium-Level · Tech / Economy / Social'}
                    </span>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-[#00E5FF] group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                  <p className="text-base sm:text-lg font-bold text-white mt-2 leading-snug">
                    {card.topic}
                  </p>
                  <span className="text-xs text-slate-400 mt-3">
                    Tap to start 2m 30s prep + 3m recorded speech
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-6 tac-inset border-dashed border-slate-700/80 p-8 text-center">
            <p className="text-sm text-slate-300 font-medium">
              Tap “Draw 4 Cards” to deal your SSB Lecturette slip
            </p>
            <p className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
              Undrawn pool: {highRemaining} High-Level · {medRemaining} Medium-Level
            </p>
          </div>
        )}
      </section>

      {/* Two Permanently Saved Topic Banks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <TopicBankCard
          title="High-Level Topics"
          subtitle="Geopolitics, Defence Strategy & National Policy"
          topics={highTopics}
          remainingCount={highRemaining}
          draft={highInput}
          onDraftChange={setHighInput}
          onAdd={() => handleAddTopics('High')}
          onDelete={(topic) => handleDeleteTopic('High', topic)}
          placeholder="Add one or multiple topics (one per line)..."
        />

        <TopicBankCard
          title="Medium-Level Topics"
          subtitle="Technology, Economy & Social Issues"
          topics={mediumTopics}
          remainingCount={medRemaining}
          draft={mediumInput}
          onDraftChange={setMediumInput}
          onAdd={() => handleAddTopics('Medium')}
          onDelete={(topic) => handleDeleteTopic('Medium', topic)}
          placeholder="Add one or multiple topics (one per line)..."
        />
      </div>

      {activeCard && (
        <LecturetteRunner
          card={activeCard}
          currentXp={currentXp}
          onAwardXp={onAwardXp}
          onSave={(session) => {
            onSaveSession(session);
            setActiveCard(null);
            setSavedToast('Lecturette evaluation saved to Analytics · Temporary audio discarded from RAM.');
            window.setTimeout(() => setSavedToast(null), 4500);
          }}
          onCancel={() => setActiveCard(null)}
        />
      )}
    </div>
  );
}

function TopicBankCard({
  title,
  subtitle,
  topics,
  remainingCount,
  draft,
  onDraftChange,
  onAdd,
  onDelete,
  placeholder,
}: {
  title: string;
  subtitle: string;
  topics: string[];
  remainingCount: number;
  draft: string;
  onDraftChange: (v: string) => void;
  onAdd: () => void;
  onDelete: (topic: string) => void;
  placeholder: string;
}) {
  return (
    <section className="tac-card p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">{title}</h2>
          <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
        </div>
        <div className="text-right text-xs font-mono text-[#00E5FF] tabular-nums shrink-0">
          <div>{topics.length} saved</div>
          <div className="text-slate-500">{remainingCount} undrawn</div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-[#0D1119] border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF] resize-none"
        />
        <button
          type="button"
          onClick={onAdd}
          className="min-h-[46px] px-4 tac-btn bg-[#1B2230] hover:bg-[#242E40] border border-slate-700 text-white text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4 text-[#00E5FF]" />
          <span>Add Topics</span>
        </button>
      </div>

      <div className="max-h-64 overflow-y-auto divide-y divide-slate-800/70 bg-[#0D1119] border border-slate-800 px-3">
        {topics.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">No topics saved yet.</p>
        ) : (
          topics.map((topic) => (
            <div key={topic} className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-sm text-slate-200 leading-snug">{topic}</span>
              <button
                type="button"
                onClick={() => onDelete(topic)}
                aria-label={`Remove ${topic}`}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-[#FF2A55] hover:bg-[#141923] shrink-0 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
