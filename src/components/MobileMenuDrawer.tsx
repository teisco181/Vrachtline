import React from 'react';
import {
  Anchor,
  Award,
  BookOpen,
  ClipboardList,
  Coins,
  Fuel,
  LogOut,
  Moon,
  ScrollText,
  Settings,
  Ship,
  Star,
  Sun,
  TrendingUp,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  type CompanyState,
  formatEur,
  getTotalCompanyLigplaatsen,
  type PartyFullState,
} from '../shared/maritime';
import { getRankProgress } from '../shared/ranks';

interface MobileMenuDrawerProps {
  company: CompanyState;
  party: PartyFullState | null;
  joinedPartyCount?: number;
  theme: 'light' | 'dark';
  achievementsUnlocked: number;
  achievementsTotal: number;
  achievementsClaimable: number;
  onClose: () => void;
  onOpenPorts: () => void;
  onOpenDailyMarket: () => void;
  onOpenContracts: () => void;
  onOpenFuelBoats: () => void;
  onOpenShipyard: () => void;
  onOpenAchievements: () => void;
  onOpenRanks: () => void;
  onOpenLogs: () => void;
  onOpenParty: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export function MobileMenuDrawer({
  company,
  party,
  joinedPartyCount = 0,
  theme,
  achievementsUnlocked,
  achievementsTotal,
  achievementsClaimable,
  onClose,
  onOpenPorts,
  onOpenDailyMarket,
  onOpenContracts,
  onOpenFuelBoats,
  onOpenShipyard,
  onOpenAchievements,
  onOpenRanks,
  onOpenLogs,
  onOpenParty,
  onOpenSettings,
  onOpenTutorial,
  onToggleTheme,
  onLogout,
}: MobileMenuDrawerProps) {
  const rp = getRankProgress(company.xp || 0);
  const lpTot = getTotalCompanyLigplaatsen(company.ports || {});
  const totalLp = lpTot.small + lpTot.medium + lpTot.large;
  const ownPortsCount = Object.keys(company.ports || {}).length;
  const contractsCount = company.contracts?.length ?? 0;
  const fuelBoatsCount = company.fuelBoats?.length ?? 0;

  const run = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Spelmenu"
    >
      {/* Backdrop */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Menu sluiten"
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px] cursor-pointer"
      />

      {/* Bottom Sheet */}
      <div className="relative z-10 max-h-[88dvh] rounded-t-[28px] bg-[#fffef9] dark:bg-[#11243a] border-t-2 border-sky-200 dark:border-sky-700 shadow-[0_-16px_40px_rgba(14,74,116,0.28)] flex flex-col overflow-hidden pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {/* Grab Handle + Title */}
        <div className="px-4 pt-2.5 pb-3 border-b border-sky-200/80 dark:border-sky-800/80 shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div
                className="text-lg font-extrabold text-sky-950 dark:text-white truncate leading-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {company.companyName}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-sky-300 tabular-nums">
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                  <Coins className="w-3.5 h-3.5 text-amber-500" />
                  {formatEur(company.balance)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{company.ships.length} sch. / {totalLp} lp</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-300">
                  <Star className="w-3 h-3 text-amber-500" />
                  {company.reputation}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Sluiten"
              className="min-w-[44px] min-h-[44px] rounded-2xl bg-sky-100/80 dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 flex items-center justify-center text-sky-900 dark:text-sky-100 shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Clickable Rank Progress Bar */}
          <button
            type="button"
            onClick={() => run(onOpenRanks)}
            className="mt-3 w-full p-2.5 rounded-2xl bg-amber-50/90 dark:bg-[#0b1929] border border-amber-300/90 dark:border-amber-700/70 flex items-center gap-2.5 text-left cursor-pointer active:scale-[0.99] transition-transform"
          >
            <div
              className="min-w-9 h-9 px-1.5 rounded-xl flex items-center justify-center text-white text-xs font-extrabold shrink-0 tabular-nums"
              style={{ backgroundColor: rp.current.badgeColor }}
            >
              {rp.current.level}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-sky-950 dark:text-white truncate">
                  Rang {rp.current.level}: {rp.current.title}
                </span>
                <span className="text-[11px] font-extrabold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                  {rp.pct}%
                </span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-amber-200/70 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${rp.pct}%`, backgroundColor: rp.current.badgeColor }}
                />
              </div>
            </div>
          </button>
        </div>

        {/* Scrollable Menu Groups */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {/* Group 1: Varen & Handel */}
          <section>
            <h3 className="text-[11px] font-extrabold text-slate-500 dark:text-sky-300/80 mb-2">
              Varen &amp; Handel
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => run(onOpenPorts)}
                className="min-h-[60px] p-3 rounded-2xl bg-emerald-400 border-b-4 border-emerald-600 text-slate-950 flex items-center gap-2.5 text-left cursor-pointer active:translate-y-[1px]"
              >
                <div className="w-9 h-9 rounded-xl bg-white/40 flex items-center justify-center shrink-0">
                  <Anchor className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight">Havens</div>
                  <div className="text-[10.5px] font-bold opacity-80 tabular-nums">
                    {ownPortsCount} in bezit
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => run(onOpenDailyMarket)}
                className="min-h-[60px] p-3 rounded-2xl bg-orange-400 border-b-4 border-orange-600 text-slate-950 flex items-center gap-2.5 text-left cursor-pointer active:translate-y-[1px]"
              >
                <div className="w-9 h-9 rounded-xl bg-white/40 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight">Dagmarkt</div>
                  <div className="text-[10.5px] font-bold opacity-80">Koop &amp; verkoop</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => run(onOpenContracts)}
                className="min-h-[60px] p-3 rounded-2xl bg-indigo-400 border-b-4 border-indigo-600 text-slate-950 flex items-center gap-2.5 text-left cursor-pointer active:translate-y-[1px]"
              >
                <div className="w-9 h-9 rounded-xl bg-white/40 flex items-center justify-center shrink-0">
                  <ClipboardList className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight">Contracten</div>
                  <div className="text-[10.5px] font-bold opacity-80 tabular-nums">
                    {contractsCount} actief
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => run(onOpenFuelBoats)}
                className="min-h-[60px] p-3 rounded-2xl bg-yellow-400 border-b-4 border-yellow-600 text-slate-950 flex items-center gap-2.5 text-left cursor-pointer active:translate-y-[1px]"
              >
                <div className="w-9 h-9 rounded-xl bg-white/40 flex items-center justify-center shrink-0">
                  <Fuel className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight">Fuelboten</div>
                  <div className="text-[10.5px] font-bold opacity-80 tabular-nums">
                    {fuelBoatsCount} boten
                  </div>
                </div>
              </button>
            </div>
          </section>

          {/* Group 2: Vloot & Groei */}
          <section>
            <h3 className="text-[11px] font-extrabold text-slate-500 dark:text-sky-300/80 mb-2">
              Vloot &amp; Groei
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => run(onOpenShipyard)}
                className="min-h-[60px] p-3 rounded-2xl bg-sky-400 border-b-4 border-sky-600 text-slate-950 flex items-center gap-2.5 text-left cursor-pointer active:translate-y-[1px]"
              >
                <div className="w-9 h-9 rounded-xl bg-white/40 flex items-center justify-center shrink-0">
                  <Ship className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight">Scheepswerf</div>
                  <div className="text-[10.5px] font-bold opacity-80">Koop &amp; upgrade</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => run(onOpenAchievements)}
                className="relative min-h-[60px] p-3 rounded-2xl bg-fuchsia-400 border-b-4 border-fuchsia-600 text-slate-950 flex items-center gap-2.5 text-left cursor-pointer active:translate-y-[1px]"
              >
                <div className="w-9 h-9 rounded-xl bg-white/40 flex items-center justify-center shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight">Prestaties</div>
                  <div className="text-[10.5px] font-bold opacity-80 tabular-nums">
                    {achievementsUnlocked}/{achievementsTotal}
                  </div>
                </div>
                {achievementsClaimable > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold shadow-sm tabular-nums">
                    +{achievementsClaimable}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => run(onOpenRanks)}
                className="min-h-[60px] p-3 rounded-2xl bg-amber-300 border-b-4 border-amber-500 text-slate-950 flex items-center gap-2.5 text-left cursor-pointer active:translate-y-[1px]"
              >
                <div className="w-9 h-9 rounded-xl bg-white/40 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight">Rangen &amp; XP</div>
                  <div className="text-[10.5px] font-bold opacity-80 tabular-nums">
                    Rang {rp.current.level}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => run(onOpenLogs)}
                className="min-h-[60px] p-3 rounded-2xl bg-slate-200 dark:bg-[#17304c] border-b-4 border-slate-300 dark:border-sky-900 text-sky-950 dark:text-sky-100 flex items-center gap-2.5 text-left cursor-pointer active:translate-y-[1px]"
              >
                <div className="w-9 h-9 rounded-xl bg-white/60 dark:bg-[#0b1929] flex items-center justify-center shrink-0">
                  <ScrollText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold leading-tight">Journaal</div>
                  <div className="text-[10.5px] font-bold opacity-75">Logboek</div>
                </div>
              </button>
            </div>
          </section>

          {/* Group 3: Sociaal & App */}
          <section>
            <h3 className="text-[11px] font-extrabold text-slate-500 dark:text-sky-300/80 mb-2">
              Sociaal &amp; Hulp
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => run(onOpenParty)}
                className={`min-h-[60px] p-2.5 rounded-2xl border-b-4 flex flex-col items-center justify-center gap-1 cursor-pointer active:translate-y-[1px] ${
                  party
                    ? 'bg-pink-400 border-pink-600 text-slate-950'
                    : 'bg-violet-100 dark:bg-violet-950/50 border-violet-300 dark:border-violet-700 text-violet-950 dark:text-violet-100'
                }`}
              >
                <Users className="w-5 h-5" />
                <span className="text-[11px] font-extrabold truncate max-w-full">
                  {party
                    ? party.code
                    : joinedPartyCount > 0
                      ? `Party (${joinedPartyCount})`
                      : 'Party'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => run(onOpenSettings)}
                className="min-h-[60px] p-2.5 rounded-2xl bg-sky-100 dark:bg-[#17304c] border-b-4 border-sky-300 dark:border-sky-800 text-sky-950 dark:text-sky-100 flex flex-col items-center justify-center gap-1 cursor-pointer active:translate-y-[1px]"
              >
                <Settings className="w-5 h-5" />
                <span className="text-[11px] font-extrabold">Instellingen</span>
              </button>

              <button
                type="button"
                onClick={() => run(onOpenTutorial)}
                className="min-h-[60px] p-2.5 rounded-2xl bg-teal-400 border-b-4 border-teal-600 text-slate-950 flex flex-col items-center justify-center gap-1 cursor-pointer active:translate-y-[1px]"
              >
                <BookOpen className="w-5 h-5" />
                <span className="text-[11px] font-extrabold">Tutorial</span>
              </button>
            </div>
          </section>

          {/* Footer Quick Actions: Theme + Logout */}
          <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-sky-200/80 dark:border-sky-800/80">
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[48px] px-3 rounded-2xl bg-white dark:bg-[#17304c] border-2 border-sky-200 dark:border-sky-700 text-xs font-extrabold text-sky-900 dark:text-sky-100 flex items-center justify-center gap-2 cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span>Zonnig thema</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-indigo-500" />
                  <span>Avondthema</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => run(onLogout)}
              className="min-h-[48px] px-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border-2 border-rose-200 dark:border-rose-800 text-xs font-extrabold text-rose-700 dark:text-rose-200 flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Uitloggen</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
