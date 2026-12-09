import { useEffect, useMemo, useRef, useState } from 'react';
import { Brain, Mic, BarChart3, Volume2, VolumeX, Flame } from 'lucide-react';
import { AppStorageData, AppTab, PracticeSession } from './types';
import { deduplicateLines, loadStorageData, saveStorageData } from './utils/storage';
import { calculateStreakDays } from './utils/analytics';
import { getRankProgress, SSB_OLQ_LIST } from './utils/progression';
import {
  isSoundEnabled,
  playClickSound,
  playStartupJingle,
  playTabSwitchSound,
  setSoundEnabled,
  unlockAudio,
} from './utils/audio';
import { RankBadge } from './components/RankBadge';
import { PWAInstallButton } from './components/PWAInstallButton';
import { PsychTab } from './components/PsychTab';
import { LecturetteTab } from './components/LecturetteTab';
import { AnalyticsTab } from './components/AnalyticsTab';

const TABS: { id: AppTab; label: string; icon: typeof Brain }[] = [
  { id: 'psych', label: 'Psych', icon: Brain },
  { id: 'lecturette', label: 'Lecturette', icon: Mic },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('psych');
  const [data, setData] = useState<AppStorageData>(() => loadStorageData());
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const startupPlayedRef = useRef<boolean>(false);

  useEffect(() => {
    saveStorageData(data);
  }, [data]);

  // Play brief 2-second tactical startup tune on open or on first tap
  useEffect(() => {
    if (!isSoundEnabled() || startupPlayedRef.current) return;

    const playedImmediately = playStartupJingle({ onlyIfRunning: true });
    if (playedImmediately) {
      startupPlayedRef.current = true;
      return;
    }

    const handleFirstGesture = (ev: Event) => {
      if (startupPlayedRef.current) return;
      const target = ev.target as HTMLElement | null;
      const btn = target?.closest('button, [role="button"]');
      const customSound = btn?.getAttribute('data-sound');
      if (customSound === 'mute-toggle' || customSound === 'start-test') {
        startupPlayedRef.current = true;
        cleanup();
        return;
      }

      startupPlayedRef.current = true;
      if (isSoundEnabled()) {
        playStartupJingle();
      }
      cleanup();
    };

    const cleanup = () => {
      window.removeEventListener('pointerdown', handleFirstGesture, true);
      window.removeEventListener('keydown', handleFirstGesture, true);
    };

    window.addEventListener('pointerdown', handleFirstGesture, true);
    window.addEventListener('keydown', handleFirstGesture, true);

    return cleanup;
  }, []);

  // Global crisp metallic click sound on every button press across the entire app
  useEffect(() => {
    const handleGlobalClick = (ev: MouseEvent) => {
      if (!isSoundEnabled()) return;
      const target = ev.target as HTMLElement | null;
      const btn = target?.closest('button, [role="button"]') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      const soundAttr = btn.getAttribute('data-sound');
      if (
        soundAttr === 'custom' ||
        soundAttr === 'mute-toggle' ||
        soundAttr === 'start-test' ||
        soundAttr === 'tab'
      ) {
        return;
      }
      unlockAudio();
      playClickSound();
    };

    document.addEventListener('click', handleGlobalClick, true);
    return () => document.removeEventListener('click', handleGlobalClick, true);
  }, []);

  const rankProgress = useMemo(() => getRankProgress(data.totalXp), [data.totalXp]);
  const streakDays = useMemo(() => calculateStreakDays(data.sessions), [data.sessions]);

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) {
      unlockAudio();
      playClickSound();
    }
  };

  const handleSelectTab = (tabId: AppTab) => {
    if (tabId !== activeTab) {
      unlockAudio();
      playTabSwitchSound();
      setActiveTab(tabId);
    } else {
      unlockAudio();
      playClickSound();
    }
  };

  const handleUpdateWatWords = (words: string[]) => {
    setData((prev) => ({ ...prev, watWords: words }));
  };

  const handleUpdateHighTopics = (topics: string[]) => {
    setData((prev) => ({ ...prev, highLevelTopics: topics }));
  };

  const handleUpdateMediumTopics = (topics: string[]) => {
    setData((prev) => ({ ...prev, mediumLevelTopics: topics }));
  };

  const handleUpdateDrawnPools = (drawnHighTopics: string[], drawnMediumTopics: string[]) => {
    setData((prev) => ({ ...prev, drawnHighTopics, drawnMediumTopics }));
  };

  const handleAwardXp = (xpAmount: number) => {
    if (xpAmount <= 0) return;
    setData((prev) => ({
      ...prev,
      totalXp: prev.totalXp + Math.round(xpAmount),
    }));
  };

  const handleSaveSessions = (newSessions: PracticeSession[]) => {
    setData((prev) => ({
      ...prev,
      sessions: [...prev.sessions, ...newSessions],
    }));
  };

  const handleRestoreData = (incoming: AppStorageData, mode: 'merge' | 'replace') => {
    if (mode === 'replace') {
      setData(incoming);
      return;
    }

    setData((prev) => {
      const existingIds = new Set(prev.sessions.map((s) => s.id));
      const mergedSessions = [
        ...prev.sessions,
        ...incoming.sessions.filter((s) => !existingIds.has(s.id)),
      ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

      const mergedOlqs = { ...prev.olqCounts };
      for (const item of SSB_OLQ_LIST) {
        mergedOlqs[item.key] = Math.max(
          prev.olqCounts[item.key] || 0,
          incoming.olqCounts?.[item.key] || 0
        );
      }

      return {
        version: 2,
        watWords: deduplicateLines([...prev.watWords, ...incoming.watWords]).unique,
        highLevelTopics: deduplicateLines([...prev.highLevelTopics, ...incoming.highLevelTopics]).unique,
        mediumLevelTopics: deduplicateLines([...prev.mediumLevelTopics, ...incoming.mediumLevelTopics]).unique,
        drawnHighTopics: deduplicateLines([...prev.drawnHighTopics, ...incoming.drawnHighTopics]).unique,
        drawnMediumTopics: deduplicateLines([...prev.drawnMediumTopics, ...incoming.drawnMediumTopics]).unique,
        sessions: mergedSessions,
        totalXp: Math.max(prev.totalXp, incoming.totalXp || 0),
        olqCounts: mergedOlqs,
      };
    });
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-200 flex flex-col">
      {/* Tactical Game HUD Top Header */}
      <header className="sticky top-0 z-30 bg-[#0B0E14]/95 backdrop-blur-md border-b border-slate-800/90 safe-top">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Brand + Inline Desktop/Tablet Rank HUD */}
          <div className="flex items-center gap-4 min-w-0">
            <span className="font-display text-lg sm:text-xl font-extrabold text-white tracking-tight whitespace-nowrap shrink-0">
              Achiever <span className="text-[#00E5FF]">SSB</span>
            </span>

            {/* Desktop/Tablet Compact Rank & XP Telemetry Strip */}
            <div className="hidden lg:flex items-center gap-3 pl-4 border-l border-slate-800">
              <RankBadge tierId={rankProgress.currentTier.id} size="sm" />
              <div className="w-36 space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-xs leading-none">
                  <span
                    className="font-display font-bold tracking-wide"
                    style={{ color: rankProgress.currentTier.primaryColor }}
                  >
                    {rankProgress.currentTier.name}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {rankProgress.totalXp.toLocaleString()} XP
                  </span>
                </div>
                <div className="h-1.5 w-full bg-[#141923] border border-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#0EA5E9] to-[#00E5FF] transition-[width] duration-300"
                    style={{ width: `${rankProgress.progressPct}%` }}
                  />
                </div>
              </div>
              <div
                className="flex items-center gap-1 pl-2 border-l border-slate-800 text-xs font-mono font-bold text-emerald-400 tabular-nums whitespace-nowrap"
                title="Daily Practice Streak"
              >
                <Flame className="w-3.5 h-3.5 fill-emerald-400 text-emerald-400" />
                <span>{streakDays}d</span>
              </div>
            </div>
          </div>

          {/* Tablet & Desktop 3-Tab Tactical Navigation */}
          <nav
            aria-label="Primary sections"
            className="hidden md:flex items-center gap-1 p-1 bg-[#141923] border border-slate-800"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-sound="tab"
                  onClick={() => handleSelectTab(tab.id)}
                  className={`min-h-[38px] px-4 py-1.5 text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 ${
                    active
                      ? 'tac-btn-primary'
                      : 'text-slate-300 hover:text-white transition-colors'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Action Cluster: Mobile Streak + PWA Install + Sound Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="lg:hidden flex items-center gap-1 px-2.5 h-[38px] bg-[#141923] border border-slate-800 text-xs font-mono font-bold text-emerald-400 tabular-nums"
              title="Daily Practice Streak"
            >
              <Flame className="w-3.5 h-3.5 fill-emerald-400 text-emerald-400" />
              <span>{streakDays}d</span>
            </div>

            <PWAInstallButton />

            <button
              type="button"
              data-sound="mute-toggle"
              onClick={handleToggleSound}
              aria-label={soundOn ? 'Mute sound effects' : 'Enable sound effects'}
              aria-pressed={soundOn}
              title={soundOn ? 'Sound On — Tap to mute' : 'Sound Off — Tap to unmute'}
              className={`min-h-[38px] min-w-[38px] px-2.5 tac-btn border text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                soundOn
                  ? 'bg-[#141923] border-[#00E5FF]/45 text-[#00E5FF] hover:bg-[#1C2333]'
                  : 'bg-[#0F131C] border-slate-800 text-slate-500 hover:text-slate-300'
              }`}
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span className="hidden sm:inline">{soundOn ? 'SFX' : 'Mute'}</span>
            </button>
          </div>
        </div>

        {/* Mobile & Compact Tablet Rank / XP HUD Sub-Bar */}
        <div className="lg:hidden border-t border-slate-800/70 bg-[#0E121B]/95">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-9 flex items-center gap-3">
            <RankBadge tierId={rankProgress.currentTier.id} size="sm" />
            <span
              className="font-display text-xs font-bold tracking-wide whitespace-nowrap shrink-0"
              style={{ color: rankProgress.currentTier.primaryColor }}
            >
              {rankProgress.currentTier.name}
            </span>
            <div className="flex-1 h-2 bg-[#141923] border border-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#0EA5E9] to-[#00E5FF] transition-[width] duration-300"
                style={{ width: `${rankProgress.progressPct}%` }}
              />
            </div>
            <span className="font-mono text-[11px] text-slate-300 tabular-nums whitespace-nowrap shrink-0">
              {rankProgress.totalXp.toLocaleString()} XP
              {rankProgress.nextTier ? ` / ${rankProgress.currentTier.nextXp?.toLocaleString()}` : ''}
            </span>
          </div>
        </div>
      </header>

      {/* Main Content Area with Guaranteed Tablet & Mobile Bottom Clearance */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7 pb-[calc(9.5rem+env(safe-area-inset-bottom,0px))] md:pb-16">
        {activeTab === 'psych' && (
          <PsychTab
            watWords={data.watWords}
            currentXp={data.totalXp}
            onUpdateWatWords={handleUpdateWatWords}
            onAwardXp={handleAwardXp}
            onSaveSessions={handleSaveSessions}
          />
        )}

        {activeTab === 'lecturette' && (
          <LecturetteTab
            highTopics={data.highLevelTopics}
            mediumTopics={data.mediumLevelTopics}
            drawnHighTopics={data.drawnHighTopics}
            drawnMediumTopics={data.drawnMediumTopics}
            currentXp={data.totalXp}
            onUpdateHighTopics={handleUpdateHighTopics}
            onUpdateMediumTopics={handleUpdateMediumTopics}
            onUpdateDrawnPools={handleUpdateDrawnPools}
            onAwardXp={handleAwardXp}
            onSaveSession={(session) => handleSaveSessions([session])}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsTab data={data} onRestoreData={handleRestoreData} />
        )}
      </main>

      {/* Mobile Fixed Tactical Bottom 3-Tab Navigation Bar */}
      <nav
        aria-label="Mobile sections"
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0E121B]/95 backdrop-blur-md border-t border-slate-800 safe-bottom"
      >
        <div className="grid grid-cols-3 h-15">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-sound="tab"
                onClick={() => handleSelectTab(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors ${
                  active ? 'text-[#00E5FF]' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-4 right-4 h-[2px] bg-[#00E5FF]"
                  />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-semibold leading-none">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
