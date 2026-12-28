import type { CompanyState, ShipClassId } from './maritime';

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

export const RANKS: RankDef[] = [
  {
    level: 1,
    title: 'Dekknecht',
    minXp: 0,
    badgeColor: '#64748B',
    unlocks: [],
  },
  {
    level: 2,
    title: 'Matroos',
    minXp: 500,
    badgeColor: '#0EA5E9',
    unlocks: ['handimax'],
  },
  {
    level: 3,
    title: 'Stuurman',
    minXp: 1_500,
    badgeColor: '#10B981',
    unlocks: ['own_port', 'own_fuel_station'],
  },
  {
    level: 4,
    title: 'Eerste Stuurman',
    minXp: 3_500,
    badgeColor: '#EAB308',
    unlocks: ['fuel_boat'],
  },
  {
    level: 5,
    title: 'Kapitein',
    minXp: 7_000,
    badgeColor: '#F97316',
    unlocks: ['panamax', 'onboard_crane'],
  },
  {
    level: 6,
    title: 'Vlootcommandant',
    minXp: 13_000,
    badgeColor: '#8B5CF6',
    unlocks: ['oil_rig', 'second_engine'],
  },
  {
    level: 7,
    title: 'Reder',
    minXp: 22_000,
    badgeColor: '#EC4899',
    unlocks: ['ulcv'],
  },
  {
    level: 8,
    title: 'Grootreder',
    minXp: 35_000,
    badgeColor: '#F59E0B',
    unlocks: [],
  },
];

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
  let current = RANKS[0];
  for (const r of RANKS) {
    if (safeXp >= r.minXp) {
      current = r;
    } else {
      break;
    }
  }
  return current;
}

export function getNextRank(xp: number): RankDef | null {
  const current = getRankForXp(xp);
  return RANKS.find((r) => r.level === current.level + 1) ?? null;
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
  return RANKS.find((r) => r.unlocks.includes(key)) ?? RANKS[0];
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
): { gained: number; leveledUp: boolean; previousRank: RankDef; newRank: RankDef } {
  const gained = Math.max(0, Math.round(amount));
  const beforeXp = Math.max(0, Math.floor(company.xp || 0));
  const previousRank = getRankForXp(beforeXp);
  const afterXp = beforeXp + gained;
  company.xp = afterXp;
  const newRank = getRankForXp(afterXp);
  return {
    gained,
    leveledUp: newRank.level > previousRank.level,
    previousRank,
    newRank,
  };
}
