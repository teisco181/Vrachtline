import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  Gift,
  Lock,
  Search,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { type CompanyState, formatEur } from '../shared/maritime';
import {
  ACHIEVEMENT_CATEGORY_LABELS,
  ACHIEVEMENT_RARITY_LABELS,
  type AchievementCategory,
  type AchievementDef,
  type AchievementRarity,
  ACHIEVEMENTS,
  getAchievementSummary,
} from '../shared/achievements';

interface AchievementsModalProps {
  company: CompanyState;
  onClaim: (achievementId: string) => Promise<void>;
  onClaimAll: () => Promise<void>;
  onClose: () => void;
}

const PAGE_SIZE = 40;

type StatusFilter = 'all' | 'claimable' | 'in_progress' | 'claimed';

const RARITY_STYLES: Record<
  AchievementRarity,
  { badge: string; border: string; bar: string }
> = {
  bronze: {
    badge: 'bg-orange-100 dark:bg-orange-950/60 text-orange-900 dark:text-orange-200 border-orange-300 dark:border-orange-700',
    border: 'border-orange-200/80 dark:border-orange-900/60',
    bar: 'bg-orange-500',
  },
  silver: {
    badge: 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-300 dark:border-slate-600',
    border: 'border-slate-300/90 dark:border-slate-700',
    bar: 'bg-slate-500',
  },
  gold: {
    badge: 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-600',
    border: 'border-amber-300 dark:border-amber-700/70',
    bar: 'bg-amber-500',
  },
  platinum: {
    badge: 'bg-cyan-100 dark:bg-cyan-950/60 text-cyan-900 dark:text-cyan-200 border-cyan-300 dark:border-cyan-600',
    border: 'border-cyan-300 dark:border-cyan-700/70',
    bar: 'bg-cyan-500',
  },
  legendary: {
    badge: 'bg-fuchsia-100 dark:bg-fuchsia-950/60 text-fuchsia-900 dark:text-fuchsia-200 border-fuchsia-300 dark:border-fuchsia-600',
    border: 'border-fuchsia-300 dark:border-fuchsia-700/70',
    bar: 'bg-fuchsia-500',
  },
};

function formatMetricValue(def: AchievementDef, value: number): string {
  const safe = Math.max(0, Math.min(value, def.target));
  if (def.unitLabel === 'omzet' || def.unitLabel === 'saldo' || def.unitLabel === 'winst') {
    return `${formatEur(safe)} / ${formatEur(def.target)}`;
  }
  return `${Math.round(safe).toLocaleString('nl-NL')} / ${def.target.toLocaleString('nl-NL')} ${def.unitLabel}`;
}

export function AchievementsModal({
  company,
  onClaim,
  onClaimAll,
  onClose,
}: AchievementsModalProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AchievementCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [claimingAll, setClaimingAll] = useState(false);
  const [mobileFiltersCollapsed, setMobileFiltersCollapsed] = useState(false);

  const summary = useMemo(() => getAchievementSummary(company), [company]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<AchievementCategory, { total: number; unlocked: number }>();
    for (const a of ACHIEVEMENTS) {
      const entry = counts.get(a.category) || { total: 0, unlocked: 0 };
      entry.total += 1;
      if (summary.metrics[a.metric] >= a.target) entry.unlocked += 1;
      counts.set(a.category, entry);
    }
    return counts;
  }, [summary.metrics]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ACHIEVEMENTS.filter((a) => {
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      const val = summary.metrics[a.metric];
      const unlocked = val >= a.target;
      const claimed = summary.claimedSet.has(a.id);

      if (statusFilter === 'claimable' && !(unlocked && !claimed)) return false;
      if (statusFilter === 'in_progress' && unlocked) return false;
      if (statusFilter === 'claimed' && !claimed) return false;

      if (q) {
        const hay = `${a.title} ${a.description} ${ACHIEVEMENT_CATEGORY_LABELS[a.category]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Show claimable achievements first when viewing 'all'
    if (statusFilter === 'all') {
      list.sort((a, b) => {
        const aUnl = summary.metrics[a.metric] >= a.target;
        const bUnl = summary.metrics[b.metric] >= b.target;
        const aClaim = summary.claimedSet.has(a.id);
        const bClaim = summary.claimedSet.has(b.id);
        const aScore = aUnl && !aClaim ? 0 : !aUnl ? 1 : 2;
        const bScore = bUnl && !bClaim ? 0 : !bUnl ? 1 : 2;
        return aScore - bScore;
      });
    }
    return list;
  }, [categoryFilter, searchQuery, statusFilter, summary]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const overallPct = Math.round((summary.unlockedCount / Math.max(1, summary.total)) * 100);

  const handleClaim = async (id: string) => {
    setBusyId(id);
    try {
      await onClaim(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleClaimAll = async () => {
    setClaimingAll(true);
    try {
      await onClaimAll();
    } finally {
      setClaimingAll(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl bg-[#fffef9] dark:bg-[#11243a] border-2 border-sky-200 dark:border-sky-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-3 sm:p-4 border-b-2 border-sky-200/80 dark:border-sky-800/80 bg-gradient-to-r from-amber-50 via-yellow-50 to-purple-50 dark:from-[#0f2238] dark:to-[#11243a] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-amber-400 border-b-4 border-amber-600 flex items-center justify-center shrink-0 text-slate-950 shadow-sm">
                <Trophy className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-sky-950 dark:text-white truncate">
                  Prestaties ({summary.unlockedCount} / {summary.total})
                </h2>
                <p className="text-[11px] font-bold text-slate-600 dark:text-sky-300 tabular-nums">
                  {summary.claimedCount} geclaimd · {summary.claimableCount} klaar om te claimen ({overallPct}%)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileFiltersCollapsed((v) => !v)}
                className="sm:hidden px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 text-[11px] font-bold text-sky-900 dark:text-sky-100 flex items-center gap-1 cursor-pointer"
              >
                {mobileFiltersCollapsed ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronUp className="w-3.5 h-3.5" />
                )}
                <span>{mobileFiltersCollapsed ? 'Filters' : 'Inklappen'}</span>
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

          {/* Overall Progress Bar + Claim All */}
          <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex-1 h-3 rounded-full bg-sky-200/80 dark:bg-slate-800 overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-500 transition-all duration-300"
                style={{ width: `${overallPct}%` }}
              />
            </div>
            {summary.claimableCount > 0 && (
              <button
                type="button"
                disabled={claimingAll}
                onClick={handleClaimAll}
                className="playful-btn px-3.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 border-b-4 border-emerald-600 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Gift className="w-3.5 h-3.5" />
                <span>
                  {claimingAll
                    ? 'Claimen...'
                    : `Alles claimen (${summary.claimableCount}) · +${formatEur(summary.claimableCash)}`}
                </span>
              </button>
            )}
          </div>

          {/* Filters */}
          <div className={`${mobileFiltersCollapsed ? 'hidden sm:block' : 'block'} mt-3 space-y-2`}>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(0);
                  }}
                  placeholder="Zoek prestatie..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#0b1929] border border-sky-200 dark:border-sky-800 text-xs font-semibold text-sky-950 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value as 'all' | AchievementCategory);
                  setPage(0);
                }}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#0b1929] border border-sky-200 dark:border-sky-800 text-xs font-bold text-sky-950 dark:text-white cursor-pointer"
              >
                <option value="all">
                  Alle categorieën ({summary.unlockedCount}/{summary.total})
                </option>
                {(Object.keys(ACHIEVEMENT_CATEGORY_LABELS) as AchievementCategory[]).map((cat) => {
                  const c = categoryCounts.get(cat) || { total: 0, unlocked: 0 };
                  return (
                    <option key={cat} value={cat}>
                      {ACHIEVEMENT_CATEGORY_LABELS[cat]} ({c.unlocked}/{c.total})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: `Alles (${summary.total})` },
                  { id: 'claimable', label: `Te claimen (${summary.claimableCount})` },
                  { id: 'in_progress', label: `Bezig (${summary.total - summary.unlockedCount})` },
                  { id: 'claimed', label: `Geclaimd (${summary.claimedCount})` },
                ] as { id: StatusFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(f.id);
                    setPage(0);
                  }}
                  className={`px-3 py-1 rounded-xl text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer border ${
                    statusFilter === f.id
                      ? 'bg-amber-400 text-slate-950 border-amber-600'
                      : 'bg-white dark:bg-[#17304c] text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {pageItems.length === 0 ? (
            <div className="py-12 text-center text-sm font-bold text-slate-500 dark:text-sky-300">
              Geen prestaties gevonden voor dit filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {pageItems.map((ach) => {
                const val = summary.metrics[ach.metric];
                const unlocked = val >= ach.target;
                const claimed = summary.claimedSet.has(ach.id);
                const pct = Math.max(0, Math.min(100, Math.round((val / Math.max(1, ach.target)) * 100)));
                const rs = RARITY_STYLES[ach.rarity];

                return (
                  <div
                    key={ach.id}
                    className={`p-3 rounded-2xl border-2 flex flex-col justify-between gap-2 transition ${
                      unlocked && !claimed
                        ? 'bg-emerald-50/75 dark:bg-emerald-950/25 border-emerald-400 dark:border-emerald-600 shadow-sm'
                        : claimed
                          ? 'bg-sky-50/60 dark:bg-[#0e2035] border-sky-200 dark:border-sky-800 opacity-85'
                          : `bg-white dark:bg-[#0b1929] ${rs.border}`
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-extrabold text-sky-950 dark:text-white">
                            {ach.title}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded-md border text-[9.5px] font-extrabold ${rs.badge}`}>
                            {ACHIEVEMENT_RARITY_LABELS[ach.rarity]}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-sky-300/90">
                          {ach.description}
                        </p>
                      </div>
                      <div className="shrink-0">
                        {claimed ? (
                          <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />
                        ) : unlocked ? (
                          <Sparkles className="w-4.5 h-4.5 text-amber-500" />
                        ) : (
                          <Lock className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div>
                      <div className="h-2 rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${claimed ? 'bg-emerald-500' : unlocked ? 'bg-emerald-400' : rs.bar}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[10px] font-bold text-slate-500 dark:text-sky-300 tabular-nums">
                        <span>{formatMetricValue(ach, val)}</span>
                        <span>{pct}%</span>
                      </div>
                    </div>

                    {/* Footer: Rewards & Claim */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap text-[10.5px] font-extrabold tabular-nums">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-emerald-100/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200">
                          <Coins className="w-3 h-3" />+{formatEur(ach.cashReward)}
                        </span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-amber-100/80 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200">
                          +{ach.xpReward.toLocaleString('nl-NL')} XP
                        </span>
                      </div>

                      {claimed ? (
                        <span className="text-[10.5px] font-extrabold text-emerald-600 dark:text-emerald-400">
                          Geclaimd
                        </span>
                      ) : unlocked ? (
                        <button
                          type="button"
                          disabled={busyId === ach.id || claimingAll}
                          onClick={() => handleClaim(ach.id)}
                          className="playful-btn px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 border-b-2 border-emerald-600 text-slate-950 text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          {busyId === ach.id ? '...' : 'Claimen'}
                        </button>
                      ) : (
                        <span className="text-[10px] font-bold text-slate-400">
                          {ACHIEVEMENT_CATEGORY_LABELS[ach.category]}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Pagination Footer */}
        <div className="px-3 sm:px-4 py-2.5 border-t-2 border-sky-200/80 dark:border-sky-800/80 bg-sky-50/70 dark:bg-[#0f2238] flex items-center justify-between gap-2 shrink-0 text-xs font-extrabold">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Vorige</span>
          </button>

          <span className="text-sky-950 dark:text-white tabular-nums">
            Pagina {safePage + 1} / {totalPages} · {filtered.length} prestaties
          </span>

          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <span className="hidden sm:inline">Volgende</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
