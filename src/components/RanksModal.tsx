import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { formatEur } from '../shared/maritime';
import {
  getRankByLevel,
  getRankProgress,
  MAX_RANK_LEVEL,
  RANK_UNLOCK_LABELS,
  type RankDef,
  XP_REWARDS,
} from '../shared/ranks';

interface RanksModalProps {
  xp: number;
  onClose: () => void;
}

const PAGE_SIZE = 50;
const TOTAL_PAGES = Math.ceil(MAX_RANK_LEVEL / PAGE_SIZE);

function RankRow({ rank, currentLevel }: { rank: RankDef; currentLevel: number }) {
  const unlocked = currentLevel >= rank.level;
  const isCurrent = currentLevel === rank.level;
  const milestoneBadge =
    rank.milestoneTier === 'hundred'
      ? 'Mijlpaal ×6'
      : rank.milestoneTier === 'fifty'
        ? 'Mijlpaal ×3,5'
        : rank.milestoneTier === 'ten'
          ? 'Mijlpaal ×2'
          : null;

  return (
    <div
      className={`p-3 rounded-2xl border-2 transition ${
        isCurrent
          ? 'bg-amber-50/85 dark:bg-amber-950/25 border-amber-400 dark:border-amber-500 shadow-sm'
          : unlocked
            ? 'bg-emerald-50/55 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800/70'
            : rank.milestoneTier !== 'normal'
              ? 'bg-indigo-50/55 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800/70'
              : 'bg-slate-50/80 dark:bg-[#0b1929] border-slate-200 dark:border-slate-800'
      }`}
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div
            className="min-w-9 h-8 px-1.5 rounded-xl flex items-center justify-center text-white text-xs font-extrabold shrink-0 tabular-nums"
            style={{ backgroundColor: unlocked ? rank.badgeColor : '#94A3B8' }}
          >
            {rank.level}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-extrabold text-sky-950 dark:text-white">
                {rank.title}
              </span>
              {isCurrent && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-300 text-slate-950 text-[10px] font-extrabold">
                  Huidig
                </span>
              )}
              {milestoneBadge && (
                <span className="px-1.5 py-0.5 rounded-md bg-indigo-200/90 dark:bg-indigo-900/70 text-indigo-950 dark:text-indigo-200 text-[10px] font-extrabold">
                  {milestoneBadge}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
              {rank.cashBonus > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/50 border border-emerald-300/80 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 text-[10.5px] font-bold tabular-nums">
                  <Coins className="w-3 h-3" />
                  +{formatEur(rank.cashBonus)}
                </span>
              )}
              {rank.unlocks.map((uKey) => (
                <span
                  key={uKey}
                  className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold border ${
                    unlocked
                      ? 'bg-white dark:bg-[#11243a] border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200'
                      : 'bg-white/90 dark:bg-[#11243a] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {RANK_UNLOCK_LABELS[uKey]}
                </span>
              ))}
              {rank.level === 1 && (
                <span className="text-[11px] font-semibold text-slate-500 dark:text-sky-300">
                  Start: Kustvaarder, publieke &amp; kleine havens, dagmarkt en contracten.
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="text-right shrink-0 flex flex-col items-end gap-1">
          <span className="text-[11px] font-extrabold tabular-nums text-sky-950 dark:text-white">
            {rank.minXp.toLocaleString('nl-NL')} XP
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
}

export function RanksModal({ xp, onClose }: RanksModalProps) {
  const progress = getRankProgress(xp);
  const currentLvl = progress.current.level;
  const [tab, setTab] = useState<'overview' | 'all'>('overview');
  const [page, setPage] = useState<number>(() =>
    Math.min(TOTAL_PAGES - 1, Math.floor((currentLvl - 1) / PAGE_SIZE))
  );
  const [mobileTopCollapsed, setMobileTopCollapsed] = useState(false);

  const coreRanks = useMemo(() => Array.from({ length: 8 }, (_, i) => getRankByLevel(i + 1)), []);

  const upcomingRanks = useMemo(() => {
    const list: RankDef[] = [];
    const start = Math.max(9, currentLvl + 1);
    const end = Math.min(MAX_RANK_LEVEL, start + 11);
    for (let lvl = start; lvl <= end; lvl++) {
      list.push(getRankByLevel(lvl));
    }
    return list;
  }, [currentLvl]);

  const upcomingMilestones = useMemo(() => {
    const targets = new Set<number>();
    const nextTen = Math.ceil((currentLvl + 1) / 10) * 10;
    const nextFifty = Math.ceil((currentLvl + 1) / 50) * 50;
    const nextHundred = Math.ceil((currentLvl + 1) / 100) * 100;
    for (const lvl of [nextTen, nextFifty, nextHundred, 250, 500, 750, MAX_RANK_LEVEL]) {
      if (lvl > currentLvl && lvl <= MAX_RANK_LEVEL) targets.add(lvl);
    }
    return Array.from(targets)
      .sort((a, b) => a - b)
      .slice(0, 6)
      .map((lvl) => getRankByLevel(lvl));
  }, [currentLvl]);

  const pageRanks = useMemo(() => {
    const start = page * PAGE_SIZE + 1;
    const end = Math.min(MAX_RANK_LEVEL, start + PAGE_SIZE - 1);
    const list: RankDef[] = [];
    for (let lvl = start; lvl <= end; lvl++) {
      list.push(getRankByLevel(lvl));
    }
    return list;
  }, [page]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-3xl max-h-[92vh] rounded-3xl bg-[#fffef9] dark:bg-[#11243a] border-2 border-sky-200 dark:border-sky-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-3 sm:p-4 border-b-2 border-sky-200/80 dark:border-sky-800/80 bg-gradient-to-r from-amber-50 via-yellow-50 to-sky-50 dark:from-[#0f2238] dark:to-[#11243a] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="min-w-10 h-10 px-2 rounded-2xl border-b-4 border-black/20 flex items-center justify-center shrink-0 text-white font-extrabold text-sm shadow-sm tabular-nums"
                style={{ backgroundColor: progress.current.badgeColor }}
              >
                {progress.current.level}
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-sky-950 dark:text-white truncate">
                  {progress.current.level > MAX_RANK_LEVEL
                    ? `Prestigerang ${progress.current.level}: ${progress.current.title}`
                    : `Rang ${progress.current.level} / ${MAX_RANK_LEVEL}: ${progress.current.title}`}
                </h2>
                <p className="text-[11px] font-bold text-slate-600 dark:text-sky-300 tabular-nums">
                  {progress.xp.toLocaleString('nl-NL')} XP
                  {progress.next
                    ? progress.next.cashBonus > 0
                      ? ` · Nog ${progress.xpNeededForNext.toLocaleString('nl-NL')} XP voor Rang ${progress.next.level} (+${formatEur(progress.next.cashBonus)})`
                      : ` · Nog ${progress.xpNeededForNext.toLocaleString('nl-NL')} XP voor Prestigerang ${progress.next.level} (geen geldbonus)`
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
                <span>{progress.current.minXp.toLocaleString('nl-NL')} XP</span>
                <span>{progress.pct}%</span>
                <span>
                  {progress.next ? `${progress.next.minXp.toLocaleString('nl-NL')} XP` : 'MAX'}
                </span>
              </div>
            )}
          </div>

          {/* Tabs */}
          {!mobileTopCollapsed && (
            <div className="mt-3 grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-sky-100/80 dark:bg-[#0b1929] border border-sky-200 dark:border-sky-800">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className={`py-1.5 px-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center justify-center gap-1.5 ${
                  tab === 'overview'
                    ? 'bg-amber-400 text-slate-950 border-b-2 border-amber-600'
                    : 'text-sky-900 dark:text-sky-200'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>Overzicht &amp; Mijlpalen</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`py-1.5 px-2 rounded-xl text-xs font-extrabold cursor-pointer flex items-center justify-center gap-1.5 ${
                  tab === 'all'
                    ? 'bg-amber-400 text-slate-950 border-b-2 border-amber-600'
                    : 'text-sky-900 dark:text-sky-200'
                }`}
              >
                <Coins className="w-3.5 h-3.5" />
                <span>Alle rangen (1–{MAX_RANK_LEVEL})</span>
              </button>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
          {tab === 'overview' ? (
            <>
              {/* How to earn XP */}
              <div className="p-3.5 rounded-2xl bg-sky-50/80 dark:bg-[#0e2035] border-2 border-sky-200 dark:border-sky-800 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-sky-950 dark:text-white">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>Elke rang geeft een geldbeloning (mijlpalen ×2 / ×3,5 / ×6!)</span>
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

              {/* Core unlocks (Ranks 1–8) */}
              <div className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-sky-800 dark:text-sky-300">
                  Belangrijke ontgrendelingen (Rang 1–8)
                </h3>
                <div className="space-y-2">
                  {coreRanks.map((r) => (
                    <RankRow key={r.level} rank={r} currentLevel={currentLvl} />
                  ))}
                </div>
              </div>

              {/* Next upcoming ranks */}
              {upcomingRanks.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-sky-800 dark:text-sky-300">
                    Volgende rangen &amp; beloningen
                  </h3>
                  <div className="space-y-2">
                    {upcomingRanks.map((r) => (
                      <RankRow key={r.level} rank={r} currentLevel={currentLvl} />
                    ))}
                  </div>
                </div>
              )}

              {/* Upcoming big milestones */}
              {upcomingMilestones.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-indigo-800 dark:text-indigo-300">
                    Komende mijlpalen (tot Rang {MAX_RANK_LEVEL})
                  </h3>
                  <div className="space-y-2">
                    {upcomingMilestones.map((r) => (
                      <RankRow key={r.level} rank={r} currentLevel={currentLvl} />
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              {/* Pagination bar */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 0}
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    className="p-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 disabled:opacity-40 cursor-pointer"
                    aria-label="Vorige pagina"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-extrabold text-sky-950 dark:text-white tabular-nums px-1">
                    Rang {page * PAGE_SIZE + 1} – {Math.min(MAX_RANK_LEVEL, (page + 1) * PAGE_SIZE)}
                  </span>
                  <button
                    type="button"
                    disabled={page >= TOTAL_PAGES - 1}
                    onClick={() => setPage((p) => Math.min(TOTAL_PAGES - 1, p + 1))}
                    className="p-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 disabled:opacity-40 cursor-pointer"
                    aria-label="Volgende pagina"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPage(Math.floor((currentLvl - 1) / PAGE_SIZE))}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-100 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-[11px] font-extrabold text-amber-950 dark:text-amber-200 cursor-pointer"
                  >
                    Mijn rang ({currentLvl})
                  </button>
                  <select
                    value={page}
                    onChange={(e) => setPage(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 text-[11px] font-bold text-sky-950 dark:text-white cursor-pointer"
                  >
                    {Array.from({ length: TOTAL_PAGES }, (_, idx) => {
                      const s = idx * PAGE_SIZE + 1;
                      const e = Math.min(MAX_RANK_LEVEL, s + PAGE_SIZE - 1);
                      return (
                        <option key={idx} value={idx}>
                          Rang {s}–{e}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                {pageRanks.map((r) => (
                  <RankRow key={r.level} rank={r} currentLevel={currentLvl} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
