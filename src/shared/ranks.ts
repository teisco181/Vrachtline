import type { CompanyState, ShipClassId } from './maritime';

export const MAX_RANK_LEVEL = 1000;

export type RankUnlockKey =
  | 'handimax'
  | 'own_port'
  | 'own_fuel_station'
  | 'fuel_boat'
  | 'panamax'
  | 'onboard_crane'
  | 'oil_rig'
  | 'second_engine'
  | 'ulcv';

export interface RankDef {
  level: number;
  title: string;
  minXp: number;
  badgeColor: string;
  unlocks: RankUnlockKey[];
  cashBonus: number;
  milestoneTier: 'normal' | 'ten' | 'fifty' | 'hundred';
}

export const RANK_UNLOCK_LABELS: Record<RankUnlockKey, string> = {
  handimax: 'Handimax Vrachtschip',
  own_port: 'Eigen haven bouwen',
  own_fuel_station: 'Eigen fuel station bouwen',
  fuel_boat: 'Fuelboten kopen & inzetten',
  panamax: 'Panamax Containerreus',
  onboard_crane: 'Extra scheepskranen',
  oil_rig: 'Eigen boorplatform bouwen',
  second_engine: 'Motorupgrade (Motor 2)',
  ulcv: 'ULCV Vlaggenschip',
};

const CORE_UNLOCKS: Record<number, RankUnlockKey[]> = {
  2: ['handimax'],
  3: ['own_port', 'own_fuel_station'],
  4: ['fuel_boat'],
  5: ['panamax', 'onboard_crane'],
  6: ['oil_rig', 'second_engine'],
  7: ['ulcv'],
};

const CORE_MIN_XP: Record<number, number> = {
  1: 0,
  2: 500,
  3: 1_500,
  4: 3_500,
  5: 7_000,
  6: 13_000,
  7: 22_000,
  8: 35_000,
};

function getTitleAndColorForLevel(level: number): { title: string; badgeColor: string } {
  if (level <= 1) return { title: 'Dekknecht', badgeColor: '#64748B' };
  if (level === 2) return { title: 'Matroos', badgeColor: '#0EA5E9' };
  if (level === 3) return { title: 'Stuurman', badgeColor: '#10B981' };
  if (level === 4) return { title: 'Eerste Stuurman', badgeColor: '#EAB308' };
  if (level === 5) return { title: 'Kapitein', badgeColor: '#F97316' };
  if (level === 6) return { title: 'Vlootcommandant', badgeColor: '#8B5CF6' };
  if (level === 7) return { title: 'Reder', badgeColor: '#EC4899' };
  if (level < 15) return { title: 'Grootreder', badgeColor: '#F59E0B' };
  if (level < 25) return { title: 'Havenmeester', badgeColor: '#06B6D4' };
  if (level < 40) return { title: 'Oceaanmeester', badgeColor: '#3B82F6' };
  if (level < 60) return { title: 'Zeeadmiraal', badgeColor: '#6366F1' };
  if (level < 100) return { title: 'Vlootadmiraal', badgeColor: '#A855F7' };
  if (level < 150) return { title: 'Wereldreder', badgeColor: '#D946EF' };
  if (level < 250) return { title: 'Handelstitaan', badgeColor: '#F43F5E' };
  if (level < 400) return { title: 'Oceaanmagnaat', badgeColor: '#EA580C' };
  if (level < 600) return { title: 'Zeevaartskeizer', badgeColor: '#CA8A04' };
  if (level < 800) return { title: 'Wereldzee-Legende', badgeColor: '#059669' };
  if (level < MAX_RANK_LEVEL) return { title: 'Onsterfelijke Admiraal', badgeColor: '#0284C7' };
  if (level === MAX_RANK_LEVEL) return { title: 'Legende der Zeven Zeeën', badgeColor: '#E11D48' };
  return { title: `Eeuwige Admiraal`, badgeColor: '#D97706' };
}

export function getRankMilestoneTier(level: number): RankDef['milestoneTier'] {
  if (level >= 100 && level % 100 === 0) return 'hundred';
  if (level >= 50 && level % 50 === 0) return 'fifty';
  if (level >= 10 && level % 10 === 0) return 'ten';
  return 'normal';
}

export function getRankCashBonus(level: number): number {
  if (level <= 1) return 0;
  // Ranks above MAX_RANK_LEVEL (1000) are endless prestige ranks with no cash reward
  if (level > MAX_RANK_LEVEL) return 0;
  if (level <= 7) {
    return level * 15_000;
  }
  const base = 50_000 + level * 6_500;
  const tier = getRankMilestoneTier(level);
  if (tier === 'hundred') return Math.round(base * 6);
  if (tier === 'fifty') return Math.round(base * 3.5);
  if (tier === 'ten') return Math.round(base * 2);
  return Math.round(base);
}

// Precompute cumulative min XP for Ranks 1..1000 once at module load
const RANK_MIN_XP: number[] = new Array(MAX_RANK_LEVEL + 1).fill(0);
for (let lvl = 1; lvl <= MAX_RANK_LEVEL; lvl++) {
  if (lvl in CORE_MIN_XP) {
    RANK_MIN_XP[lvl] = CORE_MIN_XP[lvl];
  } else {
    const prev = lvl - 1;
    const step = Math.round(14_000 + (prev - 8) * 180 + Math.pow(prev - 8, 1.35) * 12);
    RANK_MIN_XP[lvl] = RANK_MIN_XP[prev] + step;
  }
}

// Constant XP step per prestige rank above 1000 (keeps endless leveling fast & predictable)
const PRESTIGE_RANK_STEP_XP = Math.max(
  1,
  RANK_MIN_XP[MAX_RANK_LEVEL] - RANK_MIN_XP[MAX_RANK_LEVEL - 1]
);

export function getMinXpForLevel(level: number): number {
  const safeLvl = Math.max(1, Math.floor(level || 1));
  if (safeLvl <= MAX_RANK_LEVEL) {
    return RANK_MIN_XP[safeLvl];
  }
  return RANK_MIN_XP[MAX_RANK_LEVEL] + (safeLvl - MAX_RANK_LEVEL) * PRESTIGE_RANK_STEP_XP;
}

export function getRankByLevel(level: number): RankDef {
  const safeLvl = Math.max(1, Math.floor(level || 1));
  const { title, badgeColor } = getTitleAndColorForLevel(safeLvl);
  return {
    level: safeLvl,
    title,
    minXp: getMinXpForLevel(safeLvl),
    badgeColor,
    unlocks: CORE_UNLOCKS[safeLvl] ?? [],
    cashBonus: getRankCashBonus(safeLvl),
    milestoneTier: getRankMilestoneTier(safeLvl),
  };
}

// Core milestone ranks (1..8) for quick display
export const RANKS: RankDef[] = Array.from({ length: 8 }, (_, idx) => getRankByLevel(idx + 1));

export const XP_REWARDS = {
  voyageBase: 50,
  voyagePerContainer: 4,
  marketSellMin: 15,
  marketSellPerContainer: 3,
  contractBase: 200,
  contractPerContainer: 6,
  pirateRepelled: 120,
  shipBought: 100,
  facilityBuilt: 250,
  fuelBoatBought: 150,
  majorUpgrade: 150,
} as const;

export function getShipClassUnlockKey(classId: ShipClassId): RankUnlockKey | null {
  if (classId === 'handimax') return 'handimax';
  if (classId === 'panamax') return 'panamax';
  if (classId === 'ulcv') return 'ulcv';
  return null;
}

export function getRankForXp(xp: number): RankDef {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  if (safeXp >= RANK_MIN_XP[MAX_RANK_LEVEL]) {
    const extraLevels = Math.floor(
      (safeXp - RANK_MIN_XP[MAX_RANK_LEVEL]) / PRESTIGE_RANK_STEP_XP
    );
    return getRankByLevel(MAX_RANK_LEVEL + extraLevels);
  }
  let lo = 1;
  let hi = MAX_RANK_LEVEL - 1;
  let best = 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (RANK_MIN_XP[mid] <= safeXp) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return getRankByLevel(best);
}

export function getNextRank(xp: number): RankDef {
  const current = getRankForXp(xp);
  return getRankByLevel(current.level + 1);
}

export function getRankProgress(xp: number): {
  xp: number;
  current: RankDef;
  next: RankDef | null;
  xpInRank: number;
  xpNeededForNext: number;
  pct: number;
} {
  const safeXp = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  const current = getRankForXp(safeXp);
  const next = getNextRank(safeXp);
  if (!next) {
    return {
      xp: safeXp,
      current,
      next: null,
      xpInRank: safeXp - current.minXp,
      xpNeededForNext: 0,
      pct: 100,
    };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const xpInRank = Math.max(0, safeXp - current.minXp);
  const pct = Math.max(0, Math.min(100, Math.round((xpInRank / span) * 100)));
  return {
    xp: safeXp,
    current,
    next,
    xpInRank,
    xpNeededForNext: Math.max(0, next.minXp - safeXp),
    pct,
  };
}

export function getRequiredRankForUnlock(key: RankUnlockKey): RankDef {
  for (let lvl = 1; lvl <= 8; lvl++) {
    const unlocks = CORE_UNLOCKS[lvl];
    if (unlocks?.includes(key)) return getRankByLevel(lvl);
  }
  return getRankByLevel(1);
}

export function hasRankForUnlock(xp: number, key: RankUnlockKey): boolean {
  const req = getRequiredRankForUnlock(key);
  return getRankForXp(xp).level >= req.level;
}

export function getRankLockMessage(xp: number, key: RankUnlockKey): string | null {
  if (hasRankForUnlock(xp, key)) return null;
  const req = getRequiredRankForUnlock(key);
  return `Vereist Rang ${req.level} (${req.title} · ${req.minXp.toLocaleString('nl-NL')} XP) voor ${RANK_UNLOCK_LABELS[key]}.`;
}

export function estimateLegacyXp(company: CompanyState): number {
  const containers = Math.max(0, Math.floor(company.totalContainersDelivered || 0));
  const earnings = Math.max(0, Math.floor(company.totalEarnings || 0));
  const pirates = Math.max(0, Math.floor(company.piratesRepelled || 0));
  const portsCount = Object.keys(company.ports || {}).length;
  const shipsCount = Array.isArray(company.ships) ? company.ships.length : 0;
  const rigsCount = Array.isArray(company.customRigs) ? company.customRigs.length : 0;
  const fuelStCount = Array.isArray(company.customFuelStations)
    ? company.customFuelStations.length
    : 0;
  const boatsCount = Array.isArray(company.fuelBoats) ? company.fuelBoats.length : 0;
  return Math.round(
    containers * 5 +
      earnings / 2000 +
      pirates * 150 +
      portsCount * 400 +
      rigsCount * 500 +
      fuelStCount * 350 +
      boatsCount * 300 +
      Math.max(0, shipsCount - 1) * 300
  );
}

export function awardCompanyXp(
  company: CompanyState,
  amount: number
): {
  gained: number;
  leveledUp: boolean;
  previousRank: RankDef;
  newRank: RankDef;
  totalCashBonus: number;
  unlockedLabels: string[];
} {
  const gained = Math.max(0, Math.round(amount));
  const beforeXp = Math.max(0, Math.floor(company.xp || 0));
  const previousRank = getRankForXp(beforeXp);
  const afterXp = beforeXp + gained;
  company.xp = afterXp;
  const newRank = getRankForXp(afterXp);

  let totalCashBonus = 0;
  const unlockedLabels: string[] = [];
  if (newRank.level > previousRank.level) {
    for (let lvl = previousRank.level + 1; lvl <= newRank.level; lvl++) {
      const r = getRankByLevel(lvl);
      totalCashBonus += r.cashBonus;
      for (const uk of r.unlocks) {
        unlockedLabels.push(RANK_UNLOCK_LABELS[uk]);
      }
    }
    if (totalCashBonus > 0) {
      company.balance = Number((company.balance + totalCashBonus).toFixed(2));
    }
  }

  return {
    gained,
    leveledUp: newRank.level > previousRank.level,
    previousRank,
    newRank,
    totalCashBonus,
    unlockedLabels,
  };
}
