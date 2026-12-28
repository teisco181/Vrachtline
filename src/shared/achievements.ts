import {
  type BuiltPort,
  type CompanyState,
  PORT_TIER_SPECS,
  PORTS,
  STATION_MAX_CRANES,
} from './maritime';
import { getRankForXp, MAX_RANK_LEVEL } from './ranks';

export type AchievementCategory =
  | 'cargo'
  | 'voyages'
  | 'wealth'
  | 'ranks'
  | 'fleet'
  | 'upgrades'
  | 'ports'
  | 'fuel'
  | 'combat'
  | 'contracts'
  | 'veteran'
  | 'ultra';

export type AchievementRarity =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'legendary'
  | 'ultra';

export interface AchievementDef {
  id: string;
  category: AchievementCategory;
  title: string;
  description: string;
  target: number;
  unitLabel: string;
  rarity: AchievementRarity;
  cashReward: number;
  xpReward: number;
  metric: AchievementMetricKey;
  isUltra?: boolean;
  portId?: string;
  portGoal?: 'visit' | 'own' | 'max';
}

export type AchievementMetricKey =
  | 'containersDelivered'
  | 'totalVoyages'
  | 'totalDistanceNm'
  | 'totalEarnings'
  | 'balance'
  | 'rankLevel'
  | 'totalXp'
  | 'shipCount'
  | 'coasterCount'
  | 'handimaxCount'
  | 'panamaxCount'
  | 'ulcvCount'
  | 'totalShipUpgrades'
  | 'totalOnboardCranes'
  | 'engineTier2Ships'
  | 'maxEngineAndSpeedOnShip'
  | 'totalDefenseUpgrades'
  | 'ownPortsCount'
  | 'customPortsCount'
  | 'totalTerminals'
  | 'totalPortCranes'
  | 'totalPortStaff'
  | 'ownRigsCount'
  | 'ownFuelStationsCount'
  | 'fuelBoatSlots'
  | 'fuelBoatCount'
  | 'fuelBoatRefuels'
  | 'piratesRepelled'
  | 'reputation'
  | 'contractsCompleted'
  | 'cargoOnBoard'
  | 'maxVoyagesSingleShip'
  | 'maxProfitSingleShip'
  | 'gameDays'
  | 'portMilestone'
  | 'ultraCompletion';

export const ACHIEVEMENT_CATEGORY_LABELS: Record<AchievementCategory, string> = {
  ultra: 'Ultra-Prestatie',
  cargo: 'Vracht & Containers',
  voyages: 'Reizen & Afstand',
  wealth: 'Vermogen & Omzet',
  ranks: 'Rangen & XP',
  fleet: 'Vloot & Schepen',
  upgrades: 'Upgrades & Motoren',
  ports: 'Havens & Kustbouw',
  fuel: 'Olie, Fuel & Tankboten',
  combat: 'Piraten & Reputatie',
  contracts: 'Contracten & Lading',
  veteran: 'Veteraan & Records',
};

export const ACHIEVEMENT_RARITY_LABELS: Record<AchievementRarity, string> = {
  bronze: 'Brons',
  silver: 'Zilver',
  gold: 'Goud',
  platinum: 'Platina',
  legendary: 'Legende',
  ultra: 'Ultra',
};

const ROMAN_CACHE = [
  '',
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
];

function formatTierNum(n: number): string {
  if (n >= 1 && n < ROMAN_CACHE.length) return ROMAN_CACHE[n];
  return String(n);
}

function getRarityForIndex(idx: number, total: number): AchievementRarity {
  const ratio = (idx + 1) / Math.max(1, total);
  if (ratio <= 0.3) return 'bronze';
  if (ratio <= 0.55) return 'silver';
  if (ratio <= 0.78) return 'gold';
  if (ratio <= 0.92) return 'platinum';
  return 'legendary';
}

function getRewardsForTier(
  idx: number,
  total: number,
  cashBase: number,
  xpBase: number
): { cashReward: number; xpReward: number } {
  const progress = idx / Math.max(1, total - 1);
  const mult = Math.pow(1 + progress * 4.5, 1.85);
  const cashReward = Math.max(2_500, Math.round((cashBase * mult) / 500) * 500);
  const xpReward = Math.max(25, Math.round((xpBase * (1 + progress * 8)) / 5) * 5);
  return { cashReward, xpReward };
}

interface SeriesSpec {
  prefixId: string;
  category: AchievementCategory;
  metric: AchievementMetricKey;
  titlePrefix: string;
  unitLabel: string;
  descTemplate: (targetText: string) => string;
  targets: number[];
  cashBase: number;
  xpBase: number;
  formatTarget?: (n: number) => string;
}

const fmtInt = (n: number) => Math.round(n).toLocaleString('nl-NL');
const fmtEurShort = (n: number) => `€${Math.round(n).toLocaleString('nl-NL')}`;

function buildSeries(spec: SeriesSpec): AchievementDef[] {
  const total = spec.targets.length;
  return spec.targets.map((target, idx) => {
    const tier = idx + 1;
    const targetText = spec.formatTarget ? spec.formatTarget(target) : fmtInt(target);
    const { cashReward, xpReward } = getRewardsForTier(idx, total, spec.cashBase, spec.xpBase);
    return {
      id: `${spec.prefixId}_${tier}`,
      category: spec.category,
      title: `${spec.titlePrefix} ${formatTierNum(tier)}`,
      description: spec.descTemplate(targetText),
      target,
      unitLabel: spec.unitLabel,
      rarity: getRarityForIndex(idx, total),
      cashReward,
      xpReward,
      metric: spec.metric,
    };
  });
}

const SERIES_SPECS: SeriesSpec[] = [
  // 1. Vracht & Containers (45)
  {
    prefixId: 'cargo_delivered',
    category: 'cargo',
    metric: 'containersDelivered',
    titlePrefix: 'Containerkoning',
    unitLabel: 'containers',
    descTemplate: (t) => `Lever in totaal ${t} containers af.`,
    targets: [
      1, 5, 10, 20, 35, 50, 75, 100, 150, 200,
      300, 400, 500, 750, 1_000, 1_500, 2_000, 2_500, 3_500, 5_000,
      6_500, 8_000, 10_000, 12_500, 15_000, 20_000, 25_000, 35_000, 50_000, 65_000,
      80_000, 100_000, 125_000, 150_000, 200_000, 250_000, 300_000, 400_000, 500_000, 650_000,
      800_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000,
    ],
    cashBase: 5_000,
    xpBase: 40,
  },

  // 2. Reizen & Afstand (55)
  {
    prefixId: 'voyages_total',
    category: 'voyages',
    metric: 'totalVoyages',
    titlePrefix: 'Zeevaarder',
    unitLabel: 'vaarten',
    descTemplate: (t) => `Voltooi in totaal ${t} zeereizen met je vloot.`,
    targets: [
      1, 2, 3, 5, 8, 10, 15, 20, 25, 35,
      50, 65, 80, 100, 125, 150, 200, 250, 300, 400,
      500, 650, 800, 1_000, 1_250, 1_500, 2_000, 2_500, 3_500, 5_000,
    ],
    cashBase: 4_500,
    xpBase: 35,
  },
  {
    prefixId: 'distance_nm',
    category: 'voyages',
    metric: 'totalDistanceNm',
    titlePrefix: 'Oceaanreiziger',
    unitLabel: 'nm',
    descTemplate: (t) => `Leg in totaal ${t} zeemijl af over de wereldzeeën.`,
    targets: [
      100, 250, 500, 1_000, 1_500, 2_500, 4_000, 6_000, 8_000, 10_000,
      15_000, 20_000, 30_000, 40_000, 50_000, 75_000, 100_000, 150_000, 200_000, 250_000,
      350_000, 500_000, 750_000, 1_000_000, 1_500_000,
    ],
    cashBase: 6_000,
    xpBase: 45,
  },

  // 3. Vermogen & Omzet (60)
  {
    prefixId: 'earnings_total',
    category: 'wealth',
    metric: 'totalEarnings',
    titlePrefix: 'Handelswinst',
    unitLabel: 'omzet',
    descTemplate: (t) => `Behaal in totaal ${t} aan verdiende omzet.`,
    targets: [
      10_000, 25_000, 50_000, 100_000, 175_000, 250_000, 400_000, 600_000, 850_000, 1_000_000,
      1_500_000, 2_500_000, 4_000_000, 6_000_000, 8_500_000, 12_000_000, 18_000_000, 25_000_000, 35_000_000, 50_000_000,
      75_000_000, 100_000_000, 150_000_000, 250_000_000, 400_000_000, 600_000_000, 1_000_000_000, 2_000_000_000, 5_000_000_000, 10_000_000_000,
    ],
    cashBase: 6_000,
    xpBase: 50,
    formatTarget: fmtEurShort,
  },
  {
    prefixId: 'balance_cash',
    category: 'wealth',
    metric: 'balance',
    titlePrefix: 'Kluisbewaker',
    unitLabel: 'saldo',
    descTemplate: (t) => `Heb tegelijk ${t} op je rederijrekening staan.`,
    targets: [
      300_000, 400_000, 500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 4_500_000, 6_000_000,
      8_000_000, 10_000_000, 15_000_000, 20_000_000, 30_000_000, 45_000_000, 65_000_000, 85_000_000, 100_000_000, 150_000_000,
      200_000_000, 300_000_000, 450_000_000, 600_000_000, 800_000_000, 1_000_000_000, 1_500_000_000, 2_500_000_000, 3_500_000_000, 5_000_000_000,
    ],
    cashBase: 5_000,
    xpBase: 40,
    formatTarget: fmtEurShort,
  },

  // 4. Rangen & XP (60)
  {
    prefixId: 'rank_level',
    category: 'ranks',
    metric: 'rankLevel',
    titlePrefix: 'Promotieheld',
    unitLabel: 'rang',
    descTemplate: (t) => `Bereik Rang ${t}.`,
    targets: [
      2, 3, 4, 5, 6, 7, 8, 10, 12, 15,
      20, 25, 30, 40, 50, 65, 80, 100, 125, 150,
      175, 200, 250, 300, 350, 400, 500, 600, 700, 750,
      800, 850, 900, 950, 1000,
    ],
    cashBase: 10_000,
    xpBase: 60,
  },
  {
    prefixId: 'xp_total',
    category: 'ranks',
    metric: 'totalXp',
    titlePrefix: 'Ervaren Rot',
    unitLabel: 'XP',
    descTemplate: (t) => `Verzamel in totaal ${t} ervaringspunten (XP).`,
    targets: [
      250, 500, 1_000, 2_000, 3_500, 5_000, 7_500, 10_000, 15_000, 25_000,
      40_000, 60_000, 85_000, 125_000, 175_000, 250_000, 400_000, 600_000, 900_000, 1_250_000,
      2_000_000, 3_500_000, 6_000_000, 10_000_000, 25_000_000,
    ],
    cashBase: 7_500,
    xpBase: 50,
  },

  // 5. Vloot & Scheepstypes (60)
  {
    prefixId: 'fleet_size',
    category: 'fleet',
    metric: 'shipCount',
    titlePrefix: 'Vlootbouwer',
    unitLabel: 'schepen',
    descTemplate: (t) => `Bezit ${t} vrachtschepen tegelijk.`,
    targets: [
      1, 2, 3, 4, 5, 6, 7, 8, 10, 12,
      15, 18, 20, 25, 30, 35, 40, 45, 50, 60,
    ],
    cashBase: 8_000,
    xpBase: 55,
  },
  {
    prefixId: 'fleet_coaster',
    category: 'fleet',
    metric: 'coasterCount',
    titlePrefix: 'Kustvaartclub',
    unitLabel: 'coasters',
    descTemplate: (t) => `Bezit ${t} Kustvaarder (Coaster) schepen.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15],
    cashBase: 5_000,
    xpBase: 35,
  },
  {
    prefixId: 'fleet_handimax',
    category: 'fleet',
    metric: 'handimaxCount',
    titlePrefix: 'Handimax-Escort',
    unitLabel: 'Handimax',
    descTemplate: (t) => `Bezit ${t} Handimax vrachtschepen.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15],
    cashBase: 12_000,
    xpBase: 65,
  },
  {
    prefixId: 'fleet_panamax',
    category: 'fleet',
    metric: 'panamaxCount',
    titlePrefix: 'Panamax-Brigade',
    unitLabel: 'Panamax',
    descTemplate: (t) => `Bezit ${t} Panamax containerreuzen.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15],
    cashBase: 25_000,
    xpBase: 100,
  },
  {
    prefixId: 'fleet_ulcv',
    category: 'fleet',
    metric: 'ulcvCount',
    titlePrefix: 'ULCV-Armada',
    unitLabel: 'ULCV',
    descTemplate: (t) => `Bezit ${t} ULCV vlaggenschepen.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15],
    cashBase: 50_000,
    xpBase: 150,
  },

  // 6. Upgrades & Motoren (60)
  {
    prefixId: 'upgrades_total',
    category: 'upgrades',
    metric: 'totalShipUpgrades',
    titlePrefix: 'Scheepstechnicus',
    unitLabel: 'upgrades',
    descTemplate: (t) => `Installeer in totaal ${t} upgrades op je vloot.`,
    targets: [
      1, 3, 5, 8, 12, 16, 20, 25, 32, 40,
      50, 65, 80, 100, 125, 160, 200, 260, 340, 450,
    ],
    cashBase: 6_500,
    xpBase: 45,
  },
  {
    prefixId: 'onboard_cranes',
    category: 'upgrades',
    metric: 'totalOnboardCranes',
    titlePrefix: 'Kraanmeester',
    unitLabel: 'kranen',
    descTemplate: (t) => `Monteer ${t} extra scheepskranen op je vrachtschepen.`,
    targets: [1, 2, 3, 4, 6, 8, 10, 14, 18, 25],
    cashBase: 20_000,
    xpBase: 90,
  },
  {
    prefixId: 'engine_tier2',
    category: 'upgrades',
    metric: 'engineTier2Ships',
    titlePrefix: 'Dubbele Kracht',
    unitLabel: 'schepen',
    descTemplate: (t) => `Geef ${t} schepen de Motor 2 upgrade.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 14, 20],
    cashBase: 25_000,
    xpBase: 110,
  },
  {
    prefixId: 'engine_speed_single',
    category: 'upgrades',
    metric: 'maxEngineAndSpeedOnShip',
    titlePrefix: 'Snelheidsduivel',
    unitLabel: 'levels',
    descTemplate: (t) => `Behaal samen ${t} motor- en romp/schroef levels op één schip.`,
    targets: [2, 4, 6, 8, 10, 12, 15, 18, 21, 24],
    cashBase: 10_000,
    xpBase: 60,
  },
  {
    prefixId: 'defense_upgrades',
    category: 'upgrades',
    metric: 'totalDefenseUpgrades',
    titlePrefix: 'IJzeren Schild',
    unitLabel: 'levels',
    descTemplate: (t) => `Bouw samen ${t} verdedigingslevels op je vloot.`,
    targets: [1, 3, 5, 8, 12, 18, 25, 35, 45, 60],
    cashBase: 8_000,
    xpBase: 55,
  },

  // 7. Havens & Kustbouw (55)
  {
    prefixId: 'own_ports',
    category: 'ports',
    metric: 'ownPortsCount',
    titlePrefix: 'Havenbaron',
    unitLabel: 'havens',
    descTemplate: (t) => `Bezit ${t} eigen havens.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 22, 26, 30, 35],
    cashBase: 15_000,
    xpBase: 75,
  },
  {
    prefixId: 'custom_ports',
    category: 'ports',
    metric: 'customPortsCount',
    titlePrefix: 'Kustarchitect',
    unitLabel: 'kusthavens',
    descTemplate: (t) => `Bouw ${t} eigen kusthavens op de kaart.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15],
    cashBase: 18_000,
    xpBase: 85,
  },
  {
    prefixId: 'port_terminals',
    category: 'ports',
    metric: 'totalTerminals',
    titlePrefix: 'Terminalmagnaat',
    unitLabel: 'terminals',
    descTemplate: (t) => `Beheer in totaal ${t} terminals in je eigen havens.`,
    targets: [1, 2, 4, 6, 9, 12, 18, 25, 35, 50],
    cashBase: 12_000,
    xpBase: 65,
  },
  {
    prefixId: 'port_cranes',
    category: 'ports',
    metric: 'totalPortCranes',
    titlePrefix: 'Kadekampioen',
    unitLabel: 'kranen',
    descTemplate: (t) => `Plaats in totaal ${t} havenkranen in je terminals.`,
    targets: [2, 5, 10, 15, 25, 35, 50, 75, 100, 150],
    cashBase: 10_000,
    xpBase: 55,
  },
  {
    prefixId: 'port_staff',
    category: 'ports',
    metric: 'totalPortStaff',
    titlePrefix: 'Topwerkgever',
    unitLabel: 'personeel',
    descTemplate: (t) => `Neem in totaal ${t} havenmedewerkers in dienst.`,
    targets: [2, 5, 10, 15, 25, 40, 60, 90, 130, 180],
    cashBase: 9_000,
    xpBase: 50,
  },

  // 8. Olie, Fuel & Tankboten (50)
  {
    prefixId: 'oil_rigs',
    category: 'fuel',
    metric: 'ownRigsCount',
    titlePrefix: 'Oliebaron',
    unitLabel: 'platforms',
    descTemplate: (t) => `Bouw ${t} eigen boorplatforms op zee.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15],
    cashBase: 22_000,
    xpBase: 100,
  },
  {
    prefixId: 'fuel_stations',
    category: 'fuel',
    metric: 'ownFuelStationsCount',
    titlePrefix: 'Bunkerkoning',
    unitLabel: 'stations',
    descTemplate: (t) => `Bouw ${t} eigen fuel stations aan het water.`,
    targets: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15],
    cashBase: 18_000,
    xpBase: 85,
  },
  {
    prefixId: 'fuel_boat_slots',
    category: 'fuel',
    metric: 'fuelBoatSlots',
    titlePrefix: 'Ligplaatsmeester',
    unitLabel: 'plaatsen',
    descTemplate: (t) => `Koop ${t} fuelboot-plaatsen bij je fuel stations.`,
    targets: [1, 2, 3, 5, 8, 10, 15, 20, 25, 30],
    cashBase: 10_000,
    xpBase: 50,
  },
  {
    prefixId: 'fuel_boats',
    category: 'fuel',
    metric: 'fuelBoatCount',
    titlePrefix: 'Tankervloot',
    unitLabel: 'fuelboten',
    descTemplate: (t) => `Bezit ${t} eigen fuelboten.`,
    targets: [1, 2, 3, 4, 6, 8, 10, 14, 18, 25],
    cashBase: 16_000,
    xpBase: 75,
  },
  {
    prefixId: 'fuel_boat_refuels',
    category: 'fuel',
    metric: 'fuelBoatRefuels',
    titlePrefix: 'Redder op Zee',
    unitLabel: 'tankbeurten',
    descTemplate: (t) => `Tank ${t} vrachtschepen onderweg bij met je fuelboten.`,
    targets: [1, 3, 5, 10, 15, 25, 40, 60, 80, 100],
    cashBase: 12_000,
    xpBase: 70,
  },

  // 9. Piraten & Reputatie (40)
  {
    prefixId: 'pirates_repelled',
    category: 'combat',
    metric: 'piratesRepelled',
    titlePrefix: 'Piratenjager',
    unitLabel: 'aanvallen',
    descTemplate: (t) => `Sla ${t} piratenaanvallen succesvol af.`,
    targets: [
      1, 2, 3, 5, 8, 10, 15, 20, 30, 40,
      50, 75, 100, 125, 150, 200, 250, 325, 400, 500,
    ],
    cashBase: 8_500,
    xpBase: 60,
  },
  {
    prefixId: 'reputation_stars',
    category: 'combat',
    metric: 'reputation',
    titlePrefix: 'Sterrenrederij',
    unitLabel: 'sterren',
    descTemplate: (t) => `Bereik een reputatie van ${t} sterren.`,
    targets: [
      15, 20, 30, 40, 50, 65, 80, 100, 125, 150,
      200, 250, 325, 400, 500, 625, 750, 900, 1_100, 1_500,
    ],
    cashBase: 6_000,
    xpBase: 45,
  },

  // 10. Contracten & Lading (30)
  {
    prefixId: 'contracts_done',
    category: 'contracts',
    metric: 'contractsCompleted',
    titlePrefix: 'Contractkoning',
    unitLabel: 'contracten',
    descTemplate: (t) => `Voltooi ${t} officiële vrachtcontracten.`,
    targets: [
      1, 2, 3, 5, 8, 10, 15, 20, 25, 35,
      50, 65, 80, 100, 125, 150, 175, 200, 250, 300,
    ],
    cashBase: 10_000,
    xpBase: 65,
  },
  {
    prefixId: 'cargo_onboard',
    category: 'contracts',
    metric: 'cargoOnBoard',
    titlePrefix: 'Volle Ruimen',
    unitLabel: 'TEU',
    descTemplate: (t) => `Vervoer tegelijk ${t} containers op je vloot.`,
    targets: [50, 100, 250, 500, 1_000, 2_000, 4_000, 7_500, 12_000, 20_000],
    cashBase: 6_000,
    xpBase: 40,
  },

  // 11. Veteraan & Records (45)
  {
    prefixId: 'single_ship_voyages',
    category: 'veteran',
    metric: 'maxVoyagesSingleShip',
    titlePrefix: 'Trouw Schip',
    unitLabel: 'vaarten',
    descTemplate: (t) => `Maak ${t} reizen met één en hetzelfde schip.`,
    targets: [1, 3, 5, 10, 15, 25, 35, 50, 75, 100, 150, 200, 300, 400, 500],
    cashBase: 7_500,
    xpBase: 50,
  },
  {
    prefixId: 'single_ship_profit',
    category: 'veteran',
    metric: 'maxProfitSingleShip',
    titlePrefix: 'Gouden Schip',
    unitLabel: 'winst',
    descTemplate: (t) => `Verdien ${t} met één en hetzelfde schip.`,
    targets: [
      50_000, 150_000, 350_000, 750_000, 1_500_000,
      3_000_000, 6_000_000, 12_000_000, 25_000_000, 50_000_000,
      85_000_000, 140_000_000, 220_000_000, 350_000_000, 500_000_000,
    ],
    cashBase: 8_000,
    xpBase: 55,
    formatTarget: fmtEurShort,
  },
  {
    prefixId: 'game_days',
    category: 'veteran',
    metric: 'gameDays',
    titlePrefix: 'Lange Dienst',
    unitLabel: 'dagen',
    descTemplate: (t) => `Speel tot speldag ${t}.`,
    targets: [1, 2, 4, 7, 10, 14, 21, 30, 45, 60, 90, 120, 180, 270, 365],
    cashBase: 6_000,
    xpBase: 40,
  },
];

export const MAJOR_PUBLIC_PORTS = PORTS.filter((p) => !p.isSmallPort && !p.isCustom);

// Max port upgrade score: tier(3) + depth(3) + fuelStation(1) + stations(8) + stationLevels(2*2 + 6*1 = 10) + cranes(2*17 + 6*7 = 76) = 101
export const PORT_MAX_UPGRADE_SCORE =
  3 +
  3 +
  1 +
  PORT_TIER_SPECS.large.maxStations +
  PORT_TIER_SPECS.large.maxLargeStations * 2 +
  PORT_TIER_SPECS.large.maxMediumStations * 1 +
  PORT_TIER_SPECS.large.maxLargeStations * STATION_MAX_CRANES.large +
  PORT_TIER_SPECS.large.maxMediumStations * STATION_MAX_CRANES.medium;

export function getPortMaxUpgradeProgress(builtPort: BuiltPort | undefined): {
  score: number;
  maxScore: number;
  isMaxed: boolean;
} {
  if (!builtPort) {
    return { score: 0, maxScore: PORT_MAX_UPGRADE_SCORE, isMaxed: false };
  }
  const tierPts = builtPort.tier === 'large' ? 3 : builtPort.tier === 'medium' ? 2 : 1;
  const depthPts = Math.max(1, Math.min(3, Math.floor(builtPort.depthLevel || 1)));
  const fuelPts = builtPort.hasFuelStation ? 1 : 0;
  const stations = Array.isArray(builtPort.stations) ? builtPort.stations : [];
  const stationCountPts = Math.min(PORT_TIER_SPECS.large.maxStations, stations.length);

  let largeCount = 0;
  let mediumCount = 0;
  let totalCranes = 0;
  let allStationsCranesMaxed = stations.length >= PORT_TIER_SPECS.large.maxStations;

  for (const st of stations) {
    if (st.level === 'large') largeCount += 1;
    else if (st.level === 'medium') mediumCount += 1;
    const cranes = Math.max(0, Math.floor(st.cranes || 0));
    totalCranes += cranes;
    if (cranes < STATION_MAX_CRANES[st.level]) {
      allStationsCranesMaxed = false;
    }
  }

  const largeLevelPts = Math.min(PORT_TIER_SPECS.large.maxLargeStations, largeCount) * 2;
  const mediumLevelPts = Math.min(
    PORT_TIER_SPECS.large.maxMediumStations,
    mediumCount + Math.max(0, largeCount - PORT_TIER_SPECS.large.maxLargeStations)
  );
  const maxCranesTotal =
    PORT_TIER_SPECS.large.maxLargeStations * STATION_MAX_CRANES.large +
    PORT_TIER_SPECS.large.maxMediumStations * STATION_MAX_CRANES.medium;
  const cranePts = Math.min(maxCranesTotal, totalCranes);

  const rawScore = tierPts + depthPts + fuelPts + stationCountPts + largeLevelPts + mediumLevelPts + cranePts;
  const isMaxed =
    builtPort.tier === 'large' &&
    depthPts >= 3 &&
    Boolean(builtPort.hasFuelStation) &&
    stations.length >= PORT_TIER_SPECS.large.maxStations &&
    largeCount >= PORT_TIER_SPECS.large.maxLargeStations &&
    mediumCount >= PORT_TIER_SPECS.large.maxMediumStations &&
    allStationsCranesMaxed;

  return {
    score: isMaxed ? PORT_MAX_UPGRADE_SCORE : Math.min(PORT_MAX_UPGRADE_SCORE - 1, rawScore),
    maxScore: PORT_MAX_UPGRADE_SCORE,
    isMaxed,
  };
}

const PORT_ACHIEVEMENTS: AchievementDef[] = MAJOR_PUBLIC_PORTS.flatMap((port): AchievementDef[] => [
  {
    id: `port_visit_${port.id}`,
    category: 'ports',
    title: `Ontdekking: ${port.name}`,
    description: `Kom voor het eerst aan in de grote publieke haven ${port.name}.`,
    target: 1,
    unitLabel: 'bezoek',
    rarity: 'bronze',
    cashReward: 10_000,
    xpReward: 100,
    metric: 'portMilestone',
    portId: port.id,
    portGoal: 'visit',
  },
  {
    id: `port_own_${port.id}`,
    category: 'ports',
    title: `Eigenaar: ${port.name}`,
    description: `Koop ${port.name} als je eigen haven.`,
    target: 1,
    unitLabel: 'eigendom',
    rarity: 'gold',
    cashReward: 75_000,
    xpReward: 500,
    metric: 'portMilestone',
    portId: port.id,
    portGoal: 'own',
  },
  {
    id: `port_max_${port.id}`,
    category: 'ports',
    title: `Meesterhaven: ${port.name}`,
    description: `Koop ${port.name} en haal alle maximale niveaus & upgrades (Grote Haven, 16m, tankstation, 8 stations: 2 groot + 6 middel, alle kranen vol).`,
    target: PORT_MAX_UPGRADE_SCORE,
    unitLabel: 'upgrades',
    rarity: 'legendary',
    cashReward: 350_000,
    xpReward: 2_500,
    metric: 'portMilestone',
    portId: port.id,
    portGoal: 'max',
  },
]);

export const ULTRA_ACHIEVEMENT_ID = 'ultra_game_completed';

const REGULAR_ACHIEVEMENTS: AchievementDef[] = [
  ...SERIES_SPECS.flatMap(buildSeries),
  ...PORT_ACHIEVEMENTS,
];

export const ULTRA_ACHIEVEMENT: AchievementDef = {
  id: ULTRA_ACHIEVEMENT_ID,
  category: 'ultra',
  title: 'Oppermeester der Wereldzeeën',
  description:
    'Speel Vrachtline volledig uit: bereik Rang 1000 (of hoger) én behaal alle andere prestaties.',
  target: REGULAR_ACHIEVEMENTS.length + 1,
  unitLabel: 'vereisten',
  rarity: 'ultra',
  cashReward: 0,
  xpReward: 0,
  metric: 'ultraCompletion',
  isUltra: true,
};

export const ACHIEVEMENTS: AchievementDef[] = [...REGULAR_ACHIEVEMENTS, ULTRA_ACHIEVEMENT];

export const ACHIEVEMENT_MAP: Record<string, AchievementDef> = Object.fromEntries(
  ACHIEVEMENTS.map((a) => [a.id, a])
);

export const TOTAL_ACHIEVEMENTS = ACHIEVEMENTS.length;

export type AchievementMetrics = Record<AchievementMetricKey, number>;

export function computeAchievementMetrics(company: CompanyState): AchievementMetrics {
  const ships = Array.isArray(company.ships) ? company.ships : [];
  const ports = Object.values(company.ports || {});
  const customFuelStations = Array.isArray(company.customFuelStations)
    ? company.customFuelStations
    : [];

  let totalVoyages = 0;
  let coasterCount = 0;
  let handimaxCount = 0;
  let panamaxCount = 0;
  let ulcvCount = 0;
  let totalShipUpgrades = 0;
  let totalOnboardCranes = 0;
  let engineTier2Ships = 0;
  let maxEngineAndSpeedOnShip = 0;
  let totalDefenseUpgrades = 0;
  let cargoOnBoard = 0;
  let maxVoyagesSingleShip = 0;
  let maxProfitSingleShip = 0;

  for (const s of ships) {
    const v = Math.max(0, Math.floor(s.totalVoyages || 0));
    totalVoyages += v;
    if (v > maxVoyagesSingleShip) maxVoyagesSingleShip = v;
    const prof = Math.max(0, Math.floor(s.totalProfit || 0));
    if (prof > maxProfitSingleShip) maxProfitSingleShip = prof;

    if (s.classId === 'coaster') coasterCount += 1;
    else if (s.classId === 'handimax') handimaxCount += 1;
    else if (s.classId === 'panamax') panamaxCount += 1;
    else if (s.classId === 'ulcv') ulcvCount += 1;

    const u = s.upgrades;
    if (u) {
      const eng = Math.max(0, Math.floor(u.engine || 0));
      const spd = Math.max(0, Math.floor(u.speed || 0));
      const crg = Math.max(0, Math.floor(u.containers || 0));
      const def = Math.max(0, Math.floor(u.security || 0));
      const oc = Math.max(0, Math.floor(u.onboardCranes || 0));
      const et = Math.max(1, Math.floor(u.engineTier || 1));

      totalShipUpgrades += eng + spd + crg + def + oc + (et >= 2 ? 1 : 0);
      totalOnboardCranes += oc;
      if (et >= 2) engineTier2Ships += 1;
      if (eng + spd > maxEngineAndSpeedOnShip) maxEngineAndSpeedOnShip = eng + spd;
      totalDefenseUpgrades += def;
    }

    for (const qty of Object.values(s.cargoHold || {})) {
      cargoOnBoard += Math.max(0, Math.floor(qty || 0));
    }
    for (const qty of Object.values(s.contractCargo || {})) {
      cargoOnBoard += Math.max(0, Math.floor(qty || 0));
    }
  }

  let totalTerminals = 0;
  let totalPortCranes = 0;
  let totalPortStaff = 0;
  for (const p of ports) {
    const stations = Array.isArray(p.stations) ? p.stations : [];
    totalTerminals += stations.length;
    for (const st of stations) {
      totalPortCranes += Math.max(0, Math.floor(st.cranes || 0));
    }
    totalPortStaff += Math.max(0, Math.floor(p.staffCount || 0));
  }

  let fuelBoatSlots = 0;
  for (const fs of customFuelStations) {
    fuelBoatSlots += Math.max(0, Math.floor(fs.fuelBoatSlots || 0));
  }

  return {
    containersDelivered: Math.max(0, Math.floor(company.totalContainersDelivered || 0)),
    totalVoyages,
    totalDistanceNm: Math.max(0, Math.round(company.totalDistanceNm || 0)),
    totalEarnings: Math.max(0, Math.floor(company.totalEarnings || 0)),
    balance: Math.max(0, Math.floor(company.balance || 0)),
    rankLevel: getRankForXp(company.xp || 0).level,
    totalXp: Math.max(0, Math.floor(company.xp || 0)),
    shipCount: ships.length,
    coasterCount,
    handimaxCount,
    panamaxCount,
    ulcvCount,
    totalShipUpgrades,
    totalOnboardCranes,
    engineTier2Ships,
    maxEngineAndSpeedOnShip,
    totalDefenseUpgrades,
    ownPortsCount: ports.length,
    customPortsCount: Array.isArray(company.customPorts) ? company.customPorts.length : 0,
    totalTerminals,
    totalPortCranes,
    totalPortStaff,
    ownRigsCount: Array.isArray(company.customRigs) ? company.customRigs.length : 0,
    ownFuelStationsCount: customFuelStations.length,
    fuelBoatSlots,
    fuelBoatCount: Array.isArray(company.fuelBoats) ? company.fuelBoats.length : 0,
    fuelBoatRefuels: Math.max(0, Math.floor(company.fuelBoatRefuels || 0)),
    piratesRepelled: Math.max(0, Math.floor(company.piratesRepelled || 0)),
    reputation: Math.max(0, Math.floor(company.reputation || 0)),
    contractsCompleted: Math.max(0, Math.floor(company.contractsCompleted || 0)),
    cargoOnBoard,
    maxVoyagesSingleShip,
    maxProfitSingleShip,
    gameDays: Math.max(1, Math.floor((company.simElapsedHours || 0) / 24) + 1),
    portMilestone: 0,
    ultraCompletion: 0,
  };
}

function getVisitedPortSet(company: CompanyState): Set<string> {
  const set = new Set<string>();
  if (Array.isArray(company.visitedPorts)) {
    for (const pid of company.visitedPorts) {
      if (typeof pid === 'string' && pid) set.add(pid);
    }
  }
  if (Array.isArray(company.ships)) {
    for (const sh of company.ships) {
      if (sh?.currentPortId) set.add(sh.currentPortId);
    }
  }
  return set;
}

export function getAchievementProgressValue(
  def: AchievementDef,
  company: CompanyState,
  metrics: AchievementMetrics,
  visitedSet?: Set<string>
): number {
  if (def.portId && def.portGoal) {
    if (def.portGoal === 'visit') {
      const v = visitedSet ?? getVisitedPortSet(company);
      return v.has(def.portId) ? 1 : 0;
    }
    if (def.portGoal === 'own') {
      return company.ports?.[def.portId] ? 1 : 0;
    }
    if (def.portGoal === 'max') {
      return getPortMaxUpgradeProgress(company.ports?.[def.portId]).score;
    }
  }
  return metrics[def.metric];
}

export function isAchievementUnlocked(
  def: AchievementDef,
  company: CompanyState,
  summary: ReturnType<typeof getAchievementSummary>
): boolean {
  if (def.isUltra) return summary.ultraUnlocked;
  if (def.portId && def.portGoal === 'max') {
    return getPortMaxUpgradeProgress(company.ports?.[def.portId]).isMaxed;
  }
  return getAchievementProgressValue(def, company, summary.metrics, summary.visitedPortsSet) >= def.target;
}

export function getAchievementSummary(company: CompanyState): {
  total: number;
  unlockedCount: number;
  claimedCount: number;
  claimableCount: number;
  claimableCash: number;
  claimableXp: number;
  claimedSet: Set<string>;
  visitedPortsSet: Set<string>;
  metrics: AchievementMetrics;
  regularTotal: number;
  regularUnlockedCount: number;
  hasMaxRankForUltra: boolean;
  ultraUnlocked: boolean;
} {
  const metrics = computeAchievementMetrics(company);
  const claimedSet = new Set(Array.isArray(company.claimedAchievements) ? company.claimedAchievements : []);
  const visitedPortsSet = getVisitedPortSet(company);
  let regularUnlockedCount = 0;
  let unlockedCount = 0;
  let claimedCount = 0;
  let claimableCount = 0;
  let claimableCash = 0;
  let claimableXp = 0;

  // Evaluate all regular achievements first
  for (const a of REGULAR_ACHIEVEMENTS) {
    const val = getAchievementProgressValue(a, company, metrics, visitedPortsSet);
    const unlocked =
      a.portId && a.portGoal === 'max'
        ? getPortMaxUpgradeProgress(company.ports?.[a.portId]).isMaxed
        : val >= a.target;
    const claimed = claimedSet.has(a.id);
    if (unlocked) {
      regularUnlockedCount += 1;
      unlockedCount += 1;
    }
    if (claimed) claimedCount += 1;
    if (unlocked && !claimed) {
      claimableCount += 1;
      claimableCash += a.cashReward;
      claimableXp += a.xpReward;
    }
  }

  // Evaluate Ultra-Achievement: Rank >= 1000 AND every other achievement unlocked
  const hasMaxRankForUltra = metrics.rankLevel >= MAX_RANK_LEVEL;
  metrics.ultraCompletion = regularUnlockedCount + (hasMaxRankForUltra ? 1 : 0);
  const ultraUnlocked =
    hasMaxRankForUltra && regularUnlockedCount >= REGULAR_ACHIEVEMENTS.length;
  const ultraClaimed = claimedSet.has(ULTRA_ACHIEVEMENT_ID);
  if (ultraUnlocked) unlockedCount += 1;
  if (ultraClaimed) claimedCount += 1;
  if (ultraUnlocked && !ultraClaimed) {
    claimableCount += 1;
  }

  return {
    total: ACHIEVEMENTS.length,
    unlockedCount,
    claimedCount,
    claimableCount,
    claimableCash,
    claimableXp,
    claimedSet,
    visitedPortsSet,
    metrics,
    regularTotal: REGULAR_ACHIEVEMENTS.length,
    regularUnlockedCount,
    hasMaxRankForUltra,
    ultraUnlocked,
  };
}
