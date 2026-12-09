import { ChevronRight, Clock, Trophy, Zap } from 'lucide-react';
import { MissionCompletionPayload } from '../types';
import { getRankProgress } from '../utils/progression';
import { formatDurationPrecise } from '../utils/audio';
import { RankBadge } from './RankBadge';

interface VictoryModalProps {
  payload: MissionCompletionPayload;
  ctaLabel: string;
  extraNotice?: string;
  onContinue: () => void;
}

export function VictoryModal({
  payload,
  ctaLabel,
  extraNotice,
  onContinue,
}: VictoryModalProps) {
  const prevRank = getRankProgress(payload.previousXp);
  const newRank = getRankProgress(payload.newXp);
  const rankedUp = prevRank.currentTier.id !== newRank.currentTier.id;

  return (
    <div className="fixed inset-0 z-[60] bg-[#070A0F]/92 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto safe-top safe-bottom">
      <div className="w-full max-w-xl tac-card-primary tac-glow-primary p-5 sm:p-7 my-auto space-y-5">
        {/* Top Victory Banner */}
        <div className="text-center space-y-2 border-b border-slate-800/90 pb-5">
          <div className="inline-flex items-center gap-2 text-xs font-mono font-bold tracking-widest text-[#00E5FF]">
            <Trophy className="w-4 h-4" />
            <span>MISSION COMPLETE</span>
          </div>
          <h2 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-white leading-none">
            <span className="text-[#00E5FF]">BOOYAH!</span>
          </h2>
          <p className="text-sm text-slate-300 font-medium">
            {payload.title} · <span className="text-slate-400">{payload.subtitle}</span>
          </p>
          {extraNotice && (
            <p className="text-xs font-mono text-emerald-400 pt-1">{extraNotice}</p>
          )}
        </div>

        {/* Core Mission Rewards: XP Earned + Time Taken */}
        <div className="grid grid-cols-2 gap-3">
          <div className="tac-inset p-4 flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Zap className="w-3.5 h-3.5 text-[#00E5FF]" />
              <span>XP Earned</span>
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-[#00E5FF] tabular-nums mt-1.5">
              +{payload.xpEarned} XP
            </div>
          </div>

          <div className="tac-inset p-4 flex flex-col justify-between">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
              <span>Time Taken</span>
            </div>
            <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums mt-1.5">
              {formatDurationPrecise(payload.durationSeconds)}
            </div>
          </div>
        </div>

        {/* Rank Progress Strip */}
        <div className="tac-inset p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <RankBadge tierId={newRank.currentTier.id} size="md" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="font-display text-base font-bold"
                    style={{ color: newRank.currentTier.primaryColor }}
                  >
                    {newRank.currentTier.name}
                  </span>
                  {rankedUp && (
                    <span className="text-xs font-mono font-bold text-emerald-400">
                      RANK UP!
                    </span>
                  )}
                </div>
                <p className="text-xs font-mono text-slate-400 tabular-nums">
                  {newRank.totalXp.toLocaleString()} XP Total
                  {newRank.nextTier
                    ? ` · ${newRank.xpNeededForNext.toLocaleString()} XP to ${newRank.nextTier.name}`
                    : ' · Max Rank Achieved'}
                </p>
              </div>
            </div>
            <span className="font-mono text-sm font-bold text-[#00E5FF] tabular-nums shrink-0">
              {newRank.progressPct}%
            </span>
          </div>

          <div className="h-2.5 w-full bg-[#090C12] overflow-hidden border border-slate-800">
            <div
              className="h-full bg-gradient-to-r from-[#0EA5E9] via-[#00E5FF] to-[#67E8F9] transition-[width] duration-500"
              style={{ width: `${newRank.progressPct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="w-full min-h-[50px] px-5 py-3 tac-btn-primary text-sm sm:text-base flex items-center justify-center gap-2"
        >
          <span>{ctaLabel}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
