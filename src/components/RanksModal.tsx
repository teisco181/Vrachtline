import React, { useState } from 'react';
import { Award, CheckCircle2, ChevronDown, ChevronUp, Lock, Sparkles, X } from 'lucide-react';
import {
  getRankProgress,
  RANK_UNLOCK_LABELS,
  RANKS,
  XP_REWARDS,
} from '../shared/ranks';

interface RanksModalProps {
  xp: number;
  onClose: () => void;
}

export function RanksModal({ xp, onClose }: RanksModalProps) {
  const progress = getRankProgress(xp);
  const [mobileTopCollapsed, setMobileTopCollapsed] = useState(false);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92vh] rounded-3xl bg-[#fffef9] dark:bg-[#11243a] border-2 border-sky-200 dark:border-sky-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-3 sm:p-4 border-b-2 border-sky-200/80 dark:border-sky-800/80 bg-gradient-to-r from-amber-50 via-yellow-50 to-sky-50 dark:from-[#0f2238] dark:to-[#11243a] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-10 h-10 rounded-2xl border-b-4 border-black/20 flex items-center justify-center shrink-0 text-white shadow-sm"
                style={{ backgroundColor: progress.current.badgeColor }}
              >
                <Award className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-sky-950 dark:text-white truncate">
                  Rang {progress.current.level}: {progress.current.title}
                </h2>
                <p className="text-[11px] font-bold text-slate-600 dark:text-sky-300 tabular-nums">
                  {progress.xp.toLocaleString('nl-NL')} XP
                  {progress.next
                    ? ` · Nog ${progress.xpNeededForNext.toLocaleString('nl-NL')} XP tot Rang ${progress.next.level} (${progress.next.title})`
                    : ' · Hoogste rang bereikt!'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileTopCollapsed((v) => !v)}
                className="sm:hidden px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 text-[11px] font-bold text-sky-900 dark:text-sky-100 flex items-center gap-1 cursor-pointer"
              >
                {mobileTopCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                <span>{mobileTopCollapsed ? 'Info' : 'Inklappen'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white dark:bg-[#17304c] border-2 border-sky-200 dark:border-sky-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-sky-900 dark:text-sky-100 cursor-pointer"
                aria-label="Sluiten"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="mt-3 space-y-1">
            <div className="h-3 rounded-full bg-sky-200/80 dark:bg-slate-800 overflow-hidden p-0.5">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progress.pct}%`,
                  backgroundColor: progress.current.badgeColor,
                }}
              />
            </div>
            {!mobileTopCollapsed && (
              <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-500 dark:text-sky-300 tabular-nums">
                <span>
                  {progress.current.minXp.toLocaleString('nl-NL')} XP
                </span>
                <span>{progress.pct}%</span>
                <span>
                  {progress.next ? `${progress.next.minXp.toLocaleString('nl-NL')} XP` : 'MAX'}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
          {/* How to earn XP */}
          <div className="p-3.5 rounded-2xl bg-sky-50/80 dark:bg-[#0e2035] border-2 border-sky-200 dark:border-sky-800 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-sky-950 dark:text-white">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Zo verdien je XP</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-sky-200">
              <div>• Lading ontladen: +{XP_REWARDS.voyageBase} XP + {XP_REWARDS.voyagePerContainer} XP/container</div>
              <div>• Contract afleveren: +{XP_REWARDS.contractBase} XP + {XP_REWARDS.contractPerContainer} XP/container</div>
              <div>• Dagmarkt verkoop: +{XP_REWARDS.marketSellPerContainer} XP/container (min {XP_REWARDS.marketSellMin})</div>
              <div>• Piraten afslaan: +{XP_REWARDS.pirateRepelled} XP</div>
              <div>• Haven / station / platform bouwen: +{XP_REWARDS.facilityBuilt} XP</div>
              <div>• Schip kopen: +{XP_REWARDS.shipBought} XP · Grote upgrade: +{XP_REWARDS.majorUpgrade} XP</div>
            </div>
          </div>

          {/* All Ranks Roadmap */}
          <div className="space-y-2.5">
            {RANKS.map((r) => {
              const unlocked = progress.current.level >= r.level;
              const isCurrent = progress.current.level === r.level;
              return (
                <div
                  key={r.level}
                  className={`p-3.5 rounded-2xl border-2 transition ${
                    isCurrent
                      ? 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-400 dark:border-amber-500 shadow-sm'
                      : unlocked
                        ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/70'
                        : 'bg-slate-50/80 dark:bg-[#0b1929] border-slate-200 dark:border-slate-800 opacity-85'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-white text-xs font-extrabold shrink-0"
                        style={{ backgroundColor: unlocked ? r.badgeColor : '#94A3B8' }}
                      >
                        {r.level}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-sky-950 dark:text-white">
                            {r.title}
                          </span>
                          {isCurrent && (
                            <span className="px-1.5 py-0.5 rounded-md bg-amber-300 text-slate-950 text-[10px] font-extrabold">
                              Huidige rang
                            </span>
                          )}
                        </div>
                        {r.unlocks.length === 0 ? (
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-sky-300 mt-0.5">
                            {r.level === 1
                              ? 'Start: Kustvaarder, publieke & kleine havens, dagmarkt en contracten.'
                              : 'Hoogste eretitel van Vrachtline!'}
                          </p>
                        ) : (
                          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                            {r.unlocks.map((uKey) => (
                              <span
                                key={uKey}
                                className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold border ${
                                  unlocked
                                    ? 'bg-white dark:bg-[#11243a] border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                                    : 'bg-white/80 dark:bg-[#11243a] border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {RANK_UNLOCK_LABELS[uKey]}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span className="text-xs font-extrabold tabular-nums text-sky-950 dark:text-white">
                        {r.minXp.toLocaleString('nl-NL')} XP
                      </span>
                      {unlocked ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Lock className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
