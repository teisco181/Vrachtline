import { computeWaterRoute } from './waterPathfinder.ts';
import {
  getGameDayKey,
  getPortGoodQuote,
  type MarketStatus,
  type MarketTrend,
  TRADE_GOODS,
} from './dailyMarket.ts';
import type { ShippingContract } from './contracts.ts';

export type ShipClassId = 'coaster' | 'handimax' | 'panamax' | 'ulcv';

export type ShipSizeCategory = 'small' | 'medium' | 'large';

export type PortTier = 'small' | 'medium' | 'large';

export type ShipPortActivity =
  | 'idle'
  | 'queued_load'
  | 'loading'
  | 'queued_unload'
  | 'unloading';

export type ShipZoneId = 'bow' | 'port' | 'starboard' | 'bridge' | 'stern';

export type WeatherType = 'clear' | 'tailwind' | 'fog' | 'storm' | 'typhoon';

export type PartyMode = 'fresh_start' | 'keep_fleet';

export type UpgradeType =
  | 'containers'
  | 'engine'
  | 'speed'
  | 'security'
  | 'onboardCranes'
  | 'engineTier';

export interface PortCity {
  id: string;
  name: string;
  country: string;
  region: string;
  lon: number;
  lat: number;
  baseFuelPrice: number; // EUR per liter reference
  portFee: number; // EUR docking fee
  pirateRiskZone: boolean;
  description: string;
  isCustom?: boolean;
  hasFuel?: boolean;
  isSmallPort?: boolean;
}

export interface SeaWaypoint {
  id: string;
  lon: number;
  lat: number;
  pirateRisk?: number; // 0..1 multiplier
}

export interface ShipClassSpec {
  id: ShipClassId;
  name: string;
  subtitle: string;
  price: number;
  baseContainers: number;
  maxContainers: number;
  slotBaseCost: number;
  maxUpgradeLevel: number;
  baseSpeedKnots: number;
  fuelCapacityLiters: number;
  fuelPerNm: number; // liters per nautical mile
  maxVoyageHours: number; // up to 36h
  baseSecurityGuards: number;
  color: string;
}

export interface ShipUpgrades {
  containers: number; // number of extra +1 container slots bought
  engine: number;
  speed: number;
  security: number;
  onboardCranes?: number; // extra scheepskranen voor sneller ontladen (Handimax max 1, Panamax & ULCV max 2)
  engineTier?: number; // 1 = standaardmotor, 2 = Motor 2 (+15% sneller + 6 extra engine & 6 extra speed upgrades)
}

export type SecurityAllocation = Record<ShipZoneId, number>;

export interface CargoBatch {
  id: string;
  cargoName: string;
  category: string;
  containers: number;
  payoutTotal: number;
}

export type VoyageCargoMode =
  | 'freight'
  | 'hold_transport'
  | 'food_supply'
  | 'oil_trade'
  | 'empty_reposition';

export interface OilRig {
  id: string;
  name: string;
  region: string;
  lon: number;
  lat: number;
  isCustom: boolean;
  pirateRiskZone?: boolean;
  maxFoodCapacity: number; // 120 voor spel-boorplatform, 0 voor eigen boorplatform
  oilBuyPricePerContainer: number; // 0 voor spel-boorplatform, €220/TEU voor eigen boorplatform
  description: string;
}

export interface FuelStation {
  id: string;
  name: string;
  region: string;
  lon: number;
  lat: number;
  isCustom: boolean;
  pirateRiskZone?: boolean;
  description: string;
  fuelBoatSlots?: number; // aantal gekochte ligplaatsen voor fuelboten (alleen eigen stations, max 3)
}

export interface FuelBoatMission {
  targetShipId: string;
  targetShipName: string;
  phase: 'outbound' | 'returning';
  originLon: number;
  originLat: number;
  targetLon: number;
  targetLat: number;
  distanceNm: number;
  durationHours: number;
  progress: number; // 0..1
  startedAtMs: number;
  fuelConsumedLiters: number;
  deliveredLiters: number;
  deliverCostEur: number;
}

export interface FuelBoat {
  id: string;
  name: string;
  stationId: string; // ID van het eigen fuel station
  propulsionFuelLiters: number; // aparte tank voor vaar fuel van de fuelboot zelf
  cargoFuelLiters: number; // aparte bunkertank die wordt geleegd bij vrachtschepen
  mission: FuelBoatMission | null;
}

export interface RigFoodTrackerEntry {
  deliveredContainers: number;
  remainingResetHours: number;
}

export interface ActiveVoyage {
  id: string;
  originPortId: string;
  destinationPortId: string;
  waypoints: [number, number][]; // [lon, lat]
  distanceNm: number;
  durationHours: number; // capped at 36
  startedAtMs: number;
  progress: number; // 0..1
  fuelConsumedLiters: number;
  estimatedFuelLiters: number;
  cargo: CargoBatch[];
  totalContainers: number;
  expectedPayout: number;
  weatherImpact: {
    dominant: WeatherType;
    speedMultiplier: number;
    fuelMultiplier: number;
  };
  cargoMode?: VoyageCargoMode;
  purchaseCostPaid?: number;
  loadingFeePaid?: number;
  afterUnloadAction?: 'ligplaats' | 'stay_station'; // per vaarrit: naar ligplaats varen of in laadstation blijven liggen
  isStopoverLeg?: boolean; // true tijdens koers naar een tussenstop
  savedDestination?: SavedStopoverDestination | null; // bewaarde oorspronkelijke eindbestemming tijdens tussenstop
  eventChecked: boolean;
  eventTriggered: boolean;
}

export interface SavedStopoverDestination {
  destinationPortId: string;
  cargo: ActiveVoyage['cargo'];
  totalContainers: number;
  expectedPayout: number;
  cargoMode?: VoyageCargoMode;
  purchaseCostPaid?: number;
  loadingFeePaid?: number;
  afterUnloadAction?: 'ligplaats' | 'stay_station';
}

export interface RefuelDivertState {
  stationId: string;
  stationName: string;
  fromLon: number;
  fromLat: number;
  toLon: number;
  toLat: number;
  progress: number; // 0..1
  durationHours: number;
}

export interface RefuelStation {
  id: string;
  name: string;
  kind: 'port' | 'offshore';
  region: string;
  lon: number;
  lat: number;
  buyCost: number;
}

export interface MaritimeEventOption {
  id: string;
  label: string;
  description: string;
  costEur: number;
  reputationDelta: number;
  progressDelta: number; // e.g. -0.04 delay or +0.05 boost
  fuelDeltaLiters: number;
}

export interface ActiveMaritimeEvent {
  id: string;
  shipId: string;
  shipName: string;
  type: 'pirate_attack' | 'distress_call' | 'engine_overheat' | 'customs_inspection' | 'jet_current';
  title: string;
  description: string;
  triggeredAtMs: number;
  // Pirate attack specifics
  pirateWaves?: {
    zone: ShipZoneId;
    skiffCount: number;
    threatLevel: number; // 1..3
  }[];
  options?: MaritimeEventOption[];
}

export interface PortStation {
  id: string;
  level: PortTier; // 'small' (max 3 kranen), 'medium' (max 7 kranen), 'large' (max 17 kranen)
  cranes: number;
}

export interface BuiltPort {
  portId: string;
  tier: PortTier;
  depthLevel: 1 | 2 | 3; // 1 = 8m (klein), 2 = 12m (normaal), 3 = 16m (groot)
  staffCount: number; // aantal personeelsleden in deze haven
  stations: PortStation[];
  ligplaatsen?: StandplaatsenPool; // ligplaatsen gekoppeld per haven
  hasFuelStation?: boolean; // dure tankstation-upgrade voor goedkoop tanken (€0,13/L)
  builtAtMs: number;
}

export const ROUTE_SCHEDULE_STOP_FEE_EUR = 10_000;
export const MAX_ROUTE_SCHEDULE_STOPS = 12;

export interface PlayerShip {
  id: string;
  name: string;
  classId: ShipClassId;
  currentPortId: string | null;
  fuelLiters: number;
  hullIntegrity: number; // 0..100
  upgrades: ShipUpgrades;
  securityZones: SecurityAllocation;
  voyage: ActiveVoyage | null;
  refuelDivert: RefuelDivertState | null;
  activity: ShipPortActivity;
  activityProgress: number; // 0..1 for loading/unloading
  activityDurationHours: number;
  assignedStationId: string | null;
  inLigplaats?: boolean; // true als het schip in een ligplaats van currentPortId ligt
  pendingVoyage: ActiveVoyage | null;
  pausedVoyage?: SavedStopoverDestination | null; // bewaarde eindbestemming zolang schip in tussenstop ligt
  routeSchedule?: string[]; // wachtrij van geplande bestemmingen (€10.000 per extra stop)
  autoFollowSchedule?: boolean; // indien true vaart het schip automatisch door naar de volgende stop
  cargoHold: Record<string, number>; // gekochte containers aan boord (blijven tot speler verkoopt)
  cargoHoldDistanceNm?: Record<string, number>; // afgelegde zeemijlen per goed aan boord voor afstandsbonus (max +15%)
  contractCargo?: Record<string, number>; // contractlading (neemt ruimte in, niet verkoopbaar op dagmarkt)
  totalVoyages: number;
  totalProfit: number;
}

export interface LogEntry {
  id: string;
  timestampMs: number;
  type: 'voyage' | 'purchase' | 'event' | 'pirate' | 'party';
  message: string;
}

export type StandplaatsenPool = Record<ShipSizeCategory, number>;

export interface CompanyState {
  companyName: string;
  balance: number;
  reputation: number;
  timeScale: number; // 1, 60, 600, 1800
  ports: Record<string, BuiltPort>;
  customPorts: PortCity[];
  customRigs: OilRig[];
  customFuelStations: FuelStation[];
  rigFoodTracker: Record<string, RigFoodTrackerEntry>;
  ownedRefuelStations: Record<string, boolean>;
  standplaatsen: StandplaatsenPool; // legacy/totaaloverzicht (echte opslag zit per haven in ports[id].ligplaatsen)
  ligplaatsenMigrated?: boolean;
  ships: PlayerShip[];
  activeEvents: ActiveMaritimeEvent[];
  logs: LogEntry[];
  totalEarnings: number;
  totalContainersDelivered: number;
  piratesRepelled: number;
  simElapsedHours?: number; // verstreken speluren (elke 24u = nieuwe speldag)
  contracts?: ShippingContract[]; // actieve vrachtcontracten (max 3, opgeslagen in Firestore saves/{uid})
  nextContractAtMs?: number | null; // tijdstip voor volgende contract (null = gepauzeerd bij 3)
  fuelBoats?: FuelBoat[]; // eigen fuelboten/tankboten bij eigen fuel stations (opgeslagen in saves/{uid})
  xp?: number; // ervaringspunten voor rangen en ontgrendelingen
  claimedAchievements?: string[]; // IDs van geclaimde prestaties
  contractsCompleted?: number; // totaal aantal voltooide contracten
  fuelBoatRefuels?: number; // totaal aantal bijtank-missies op zee
  totalDistanceNm?: number; // totaal afgelegde zeemijlen
  visitedPorts?: string[]; // IDs van havens waar minstens één schip ooit is geweest
  ultraAnnouncementChoiceMade?: boolean; // speler heeft keuze gemaakt voor eenmalige wereld-popup
  ultraAnnouncementBroadcasted?: boolean; // speler heeft Ultra-Prestatie eenmalig naar iedereen verstuurd
  seenUltraAnnouncementIds?: string[]; // IDs van wereld-popups die dit account al heeft gezien
  lastTickMs: number;
}

export interface WeatherCell {
  id: string;
  name: string;
  type: WeatherType;
  lon: number;
  lat: number;
  radiusDeg: number;
  driftLonPerHour: number;
  driftLatPerHour: number;
}

export interface PortMarket {
  portId: string;
  fuelPricePerTon: number;
  trend: 'up' | 'down' | 'stable';
}

export interface PartyMemberSummary {
  userId: string;
  username: string;
  companyName: string;
  color: string;
  balance: number;
  netWorth: number;
  shipCount: number;
  totalContainersDelivered: number;
  ships: {
    id: string;
    name: string;
    classId: ShipClassId;
    currentPortId: string | null;
    lon: number;
    lat: number;
    headingDeg: number;
    inVoyage: boolean;
    destinationPortId: string | null;
    progress: number;
  }[];
  ports?: { id: string; name: string; lon: number; lat: number }[];
  rigs?: { id: string; name: string; lon: number; lat: number }[];
  fuelStations?: { id: string; name: string; lon: number; lat: number }[];
}

export interface PartySummary {
  code: string;
  name: string;
  hostUserId: string;
  hostUsername: string;
  mode: PartyMode;
  timeScale: number;
  memberCount: number;
  createdAtMs: number;
}

export interface PartyFullState extends PartySummary {
  members: PartyMemberSummary[];
  chatLogs: {
    id: string;
    username: string;
    message: string;
    timestampMs: number;
  }[];
}

export const SHIP_ZONES: { id: ShipZoneId; label: string; shortLabel: string; description: string }[] = [
  { id: 'bow', label: 'Boeg (Voorsteven)', shortLabel: 'Boeg', description: 'Voorste dek en ankergebied' },
  { id: 'port', label: 'Bakboord Dek', shortLabel: 'Bakboord', description: 'Linkerzijde van de scheepsromp' },
  { id: 'starboard', label: 'Stuurboord Dek', shortLabel: 'Stuurboord', description: 'Rechterzijde van de scheepsromp' },
  { id: 'bridge', label: 'Brug & Containers', shortLabel: 'Brug', description: 'Commandobrug en centraal containerdek' },
  { id: 'stern', label: 'Achtersteven', shortLabel: 'Achter', description: 'Achterdek en machinekamer-toegang' },
];

export const PLAYER_COLORS = [
  '#F59E0B', // Amber
  '#38BDF8', // Sky
  '#10B981', // Emerald
  '#F472B6', // Pink
  '#A78BFA', // Violet
  '#FB7185', // Rose
  '#2DD4BF', // Teal
  '#FACC15', // Yellow
];

export const NM_TO_KM = 1.852;

export const SHIP_CLASSES: Record<ShipClassId, ShipClassSpec> = {
  coaster: {
    id: 'coaster',
    name: 'Kustvaarder',
    subtitle: 'Klein vrachtschip (max 20 containers · 10–14 kn · 15–25 L/km · 60.000 L)',
    price: 120000,
    baseContainers: 5,
    maxContainers: 20,
    slotBaseCost: 2800,
    maxUpgradeLevel: 6,
    baseSpeedKnots: 12,
    fuelCapacityLiters: 60000,
    fuelPerNm: Number((20 * NM_TO_KM).toFixed(2)), // 20 L/km (~10.600 L/dag)
    maxVoyageHours: 6,
    baseSecurityGuards: 2,
    color: '#2DD4BF',
  },
  handimax: {
    id: 'handimax',
    name: 'Handimax Vrachtschip',
    subtitle: 'Gemiddeld vrachtschip (max 80 containers · 14–18 kn · 45–95 L/km · 450.000 L)',
    price: 380000,
    baseContainers: 20,
    maxContainers: 80,
    slotBaseCost: 3400,
    maxUpgradeLevel: 6,
    baseSpeedKnots: 16,
    fuelCapacityLiters: 450000,
    fuelPerNm: Number((70 * NM_TO_KM).toFixed(2)), // 70 L/km (~50.000 L/dag)
    maxVoyageHours: 16,
    baseSecurityGuards: 3,
    color: '#38BDF8',
  },
  panamax: {
    id: 'panamax',
    name: 'Panamax Containerreus',
    subtitle: 'Groot vrachtschip (max 160 containers · 16–22 kn · 150–260+ L/km · 1.800.000 L)',
    price: 950000,
    baseContainers: 50,
    maxContainers: 160,
    slotBaseCost: 4800,
    maxUpgradeLevel: 6,
    baseSpeedKnots: 19,
    fuelCapacityLiters: 1800000,
    fuelPerNm: Number((165 * NM_TO_KM).toFixed(2)), // 165 L/km (~139.000 L/dag)
    maxVoyageHours: 26,
    baseSecurityGuards: 4,
    color: '#F59E0B',
  },
  ulcv: {
    id: 'ulcv',
    name: 'ULCV Vlaggenschip',
    subtitle: 'Groot vrachtschip (max 160 containers · 16–22 kn · 150–260+ L/km · 3.200.000 L)',
    price: 2400000,
    baseContainers: 80,
    maxContainers: 160,
    slotBaseCost: 5600,
    maxUpgradeLevel: 6,
    baseSpeedKnots: 21,
    fuelCapacityLiters: 3200000,
    fuelPerNm: Number((235 * NM_TO_KM).toFixed(2)), // 235 L/km (~219.000 L/dag)
    maxVoyageHours: 36,
    baseSecurityGuards: 6,
    color: '#FB7185',
  },
};

export const MAP_REFUEL_PRICE_PER_LITER = 0.65;
export const OWNED_REFUEL_DISCOUNT_RATIO = 0.2;
export const OWNED_REFUEL_PRICE_PER_LITER = Number(
  (MAP_REFUEL_PRICE_PER_LITER * OWNED_REFUEL_DISCOUNT_RATIO).toFixed(2)
); // €0,13 per liter (20% van €0,65)

export const OIL_RIG_BUILD_COST = 950000;
export const OIL_RIG_FOOD_MAX_CONTAINERS = 120;
export const OIL_RIG_FOOD_RESET_HOURS = 3;
export const OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER = 220;
export const FUEL_STATION_BUILD_COST = 195000;

export const FUEL_BOAT_SLOT_COST = 95_000;
export const FUEL_BOAT_MAX_SLOTS_PER_STATION = 3;
export const FUEL_BOAT_BUY_COST = 290_000;
export const FUEL_BOAT_PROPULSION_CAPACITY_LITERS = 250_000;
export const FUEL_BOAT_CARGO_CAPACITY_LITERS = 1_200_000;
export const FUEL_BOAT_MAX_RANGE_NM = 900;
export const FUEL_BOAT_SPEED_KNOTS = 60;
export const FUEL_BOAT_FUEL_PER_NM = 85; // L/nm vaar fuel verbruik
export const FUEL_BOAT_REFUEL_PRICE_PER_LITER = 0.4; // €0,40 per liter bijtanken tijdens reis
export const FUEL_BOAT_FILL_PRICE_PER_LITER = OWNED_REFUEL_PRICE_PER_LITER; // €0,13/L bij eigen station

export function getFuelBoatMissionMetrics(distanceNm: number): {
  distanceNm: number;
  durationHours: number;
  oneWayFuelLiters: number;
  roundTripFuelLiters: number;
} {
  const safeDist = Math.max(1, Number(distanceNm.toFixed(1)));
  const durationHours = Math.max(0.08, Number((safeDist / FUEL_BOAT_SPEED_KNOTS).toFixed(2)));
  const oneWayFuelLiters = Math.round(safeDist * FUEL_BOAT_FUEL_PER_NM);
  return {
    distanceNm: safeDist,
    durationHours,
    oneWayFuelLiters,
    roundTripFuelLiters: oneWayFuelLiters * 2,
  };
}

export function getFuelBoatWorldPosition(
  boat: FuelBoat,
  station: FuelStation | undefined
): { lon: number; lat: number; headingDeg: number } | null {
  if (boat.mission) {
    const m = boat.mission;
    const t = Math.max(0, Math.min(1, m.progress));
    const fromLon = m.phase === 'outbound' ? m.originLon : m.targetLon;
    const fromLat = m.phase === 'outbound' ? m.originLat : m.targetLat;
    const toLon = m.phase === 'outbound' ? m.targetLon : m.originLon;
    const toLat = m.phase === 'outbound' ? m.targetLat : m.originLat;
    return interpolateShipPosition(
      [
        [fromLon, fromLat],
        [toLon, toLat],
      ],
      t
    );
  }
  if (!station) return null;
  return { lon: station.lon, lat: station.lat, headingDeg: 0 };
}

export const PUBLIC_FUEL_STATIONS: FuelStation[] = [
  // Noord-Europa & Noord-Atlantische Oceaan (6)
  {
    id: 'fuel_north_sea',
    name: 'Tankstation Noordzee',
    region: 'Noordzee',
    lon: 3.2,
    lat: 55.2,
    isCustom: false,
    description: 'Publiek tankstation midden op de Noordzee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_baltic',
    name: 'Tankstation Oostzee',
    region: 'Oostzee',
    lon: 17.5,
    lat: 56.4,
    isCustom: false,
    description: 'Publiek tankstation in de Oostzee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_norwegian_sea',
    name: 'Tankstation Noorse Zee',
    region: 'Noorse Zee',
    lon: 2.0,
    lat: 64.5,
    isCustom: false,
    description: 'Publiek tankstation in de Noorse Zee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_bay_of_biscay',
    name: 'Tankstation Golf van Biskaje',
    region: 'Atlantische Oceaan',
    lon: -5.5,
    lat: 45.8,
    isCustom: false,
    description: 'Publiek tankstation in de Golf van Biskaje. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_azores',
    name: 'Tankstation Azoren',
    region: 'Noord-Atlantische Oceaan',
    lon: -26.5,
    lat: 39.2,
    isCustom: false,
    description: 'Publiek tankstation bij de Azoren. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_newfoundland',
    name: 'Tankstation Newfoundland',
    region: 'Noord-Atlantische Oceaan',
    lon: -48.5,
    lat: 44.5,
    isCustom: false,
    description: 'Publiek tankstation bij Newfoundland. Alleen tanken (€0,65/L).',
  },

  // Middellandse Zee & Zwarte Zee (3)
  {
    id: 'fuel_west_med',
    name: 'Tankstation West-Middellandse Zee',
    region: 'Middellandse Zee',
    lon: 4.5,
    lat: 39.2,
    isCustom: false,
    description: 'Publiek tankstation in de West-Middellandse Zee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_east_med',
    name: 'Tankstation Oost-Middellandse Zee',
    region: 'Middellandse Zee',
    lon: 26.2,
    lat: 34.2,
    isCustom: false,
    description: 'Publiek tankstation in de Oost-Middellandse Zee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_black_sea',
    name: 'Tankstation Zwarte Zee',
    region: 'Zwarte Zee',
    lon: 34.0,
    lat: 43.4,
    isCustom: false,
    description: 'Publiek tankstation op de Zwarte Zee. Alleen tanken (€0,65/L).',
  },

  // Cariben, Golf van Mexico & Zuid-Atlantische Oceaan (5)
  {
    id: 'fuel_caribbean',
    name: 'Tankstation Caribische Zee',
    region: 'Caribische Zee',
    lon: -72.0,
    lat: 15.8,
    isCustom: false,
    description: 'Publiek tankstation in de Caribische Zee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_gulf_mexico',
    name: 'Tankstation Golf van Mexico',
    region: 'Golf van Mexico',
    lon: -89.5,
    lat: 25.0,
    isCustom: false,
    description: 'Publiek tankstation in de Golf van Mexico. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_canary',
    name: 'Tankstation Canarische Eilanden',
    region: 'Atlantische Oceaan',
    lon: -19.5,
    lat: 26.8,
    isCustom: false,
    description: 'Publiek tankstation bij de Canarische Eilanden. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_guinea_gulf',
    name: 'Tankstation Golf van Guinee',
    region: 'Zuid-Atlantische Oceaan',
    lon: 1.5,
    lat: -1.5,
    isCustom: false,
    description: 'Publiek tankstation in de Golf van Guinee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_south_atlantic_west',
    name: 'Tankstation Zuid-Atlantisch West',
    region: 'Zuid-Atlantische Oceaan',
    lon: -36.0,
    lat: -27.5,
    isCustom: false,
    description: 'Publiek tankstation in de westelijke Zuid-Atlantische Oceaan. Alleen tanken (€0,65/L).',
  },

  // Zuid-Afrika, Rode Zee & Indische Oceaan (6)
  {
    id: 'fuel_namib_cape',
    name: 'Tankstation Namibische Kust',
    region: 'Zuid-Atlantische Oceaan',
    lon: 10.5,
    lat: -26.5,
    isCustom: false,
    description: 'Publiek tankstation langs de Kaaproute. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_mozambique',
    name: 'Tankstation Straat van Mozambique',
    region: 'Indische Oceaan',
    lon: 41.5,
    lat: -18.5,
    isCustom: false,
    description: 'Publiek tankstation in de Straat van Mozambique. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_red_sea',
    name: 'Tankstation Rode Zee',
    region: 'Rode Zee',
    lon: 40.2,
    lat: 17.5,
    isCustom: false,
    description: 'Publiek tankstation in de Rode Zee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_arabian_sea',
    name: 'Tankstation Arabische Zee',
    region: 'Arabische Zee',
    lon: 63.0,
    lat: 16.5,
    isCustom: false,
    description: 'Publiek tankstation in de Arabische Zee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_bay_bengal',
    name: 'Tankstation Golf van Bengalen',
    region: 'Indische Oceaan',
    lon: 88.5,
    lat: 13.5,
    isCustom: false,
    description: 'Publiek tankstation in de Golf van Bengalen. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_south_indian',
    name: 'Tankstation Zuid-Indische Oceaan',
    region: 'Indische Oceaan',
    lon: 92.0,
    lat: -29.0,
    isCustom: false,
    description: 'Publiek tankstation in de Zuid-Indische Oceaan. Alleen tanken (€0,65/L).',
  },

  // Oost-Azië & Oceanië (4)
  {
    id: 'fuel_south_china_sea',
    name: 'Tankstation Zuid-Chinese Zee',
    region: 'Zuid-Chinese Zee',
    lon: 114.0,
    lat: 14.5,
    isCustom: false,
    description: 'Publiek tankstation in de Zuid-Chinese Zee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_east_china_sea',
    name: 'Tankstation Oost-Chinese Zee',
    region: 'Stille Oceaan',
    lon: 127.0,
    lat: 29.0,
    isCustom: false,
    description: 'Publiek tankstation in de Oost-Chinese Zee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_tasman_sea',
    name: 'Tankstation Tasmanzee',
    region: 'Stille Oceaan',
    lon: 159.0,
    lat: -36.0,
    isCustom: false,
    description: 'Publiek tankstation in de Tasmanzee. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_coral_sea',
    name: 'Tankstation Koraalzee',
    region: 'Stille Oceaan',
    lon: 154.0,
    lat: -17.5,
    isCustom: false,
    description: 'Publiek tankstation in de Koraalzee. Alleen tanken (€0,65/L).',
  },

  // Stille Oceaan & Amerika (4)
  {
    id: 'fuel_hawaii_east',
    name: 'Tankstation Hawaï Oost',
    region: 'Noord-Stille Oceaan',
    lon: -140.0,
    lat: 19.5,
    isCustom: false,
    description: 'Publiek tankstation op de route naar Hawaï. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_equatorial_pacific',
    name: 'Tankstation Equatoriale Pacific',
    region: 'Stille Oceaan',
    lon: -115.0,
    lat: 3.5,
    isCustom: false,
    description: 'Publiek tankstation in de equatoriale Stille Oceaan. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_north_pacific_west',
    name: 'Tankstation Noordwest-Pacific',
    region: 'Noord-Stille Oceaan',
    lon: 168.0,
    lat: 39.5,
    isCustom: false,
    description: 'Publiek tankstation in de noordwestelijke Stille Oceaan. Alleen tanken (€0,65/L).',
  },
  {
    id: 'fuel_chile_pacific',
    name: 'Tankstation Zuidoost-Pacific',
    region: 'Zuid-Stille Oceaan',
    lon: -82.0,
    lat: -28.0,
    isCustom: false,
    description: 'Publiek tankstation voor de westkust van Zuid-Amerika. Alleen tanken (€0,65/L).',
  },
];

export const PUBLIC_OIL_RIGS: OilRig[] = [
  {
    id: 'rig_mid_atlantic_north',
    name: 'Mid-Atlantisch Platform Noord',
    region: 'Noord-Atlantische Oceaan',
    lon: -38.5,
    lat: 36.2,
    isCustom: false,
    maxFoodCapacity: OIL_RIG_FOOD_MAX_CONTAINERS,
    oilBuyPricePerContainer: 0,
    description:
      'Publiek boorplatform midden op de Noord-Atlantische Oceaan. Tanken tegen normaal tarief (€0,65/L) en voedselmiddelen leveren (max reset na 3 uur).',
  },
  {
    id: 'rig_mid_atlantic_south',
    name: 'Mid-Atlantisch Platform Zuid',
    region: 'Zuid-Atlantische Oceaan',
    lon: -14.5,
    lat: -19.5,
    isCustom: false,
    maxFoodCapacity: OIL_RIG_FOOD_MAX_CONTAINERS,
    oilBuyPricePerContainer: 0,
    description:
      'Publiek boorplatform midden op de Zuid-Atlantische Oceaan. Tanken tegen normaal tarief (€0,65/L) en voedselmiddelen leveren (max reset na 3 uur).',
  },
  {
    id: 'rig_mid_indian',
    name: 'Indische Oceaan Platform',
    region: 'Indische Oceaan',
    lon: 74.5,
    lat: -14.2,
    isCustom: false,
    maxFoodCapacity: OIL_RIG_FOOD_MAX_CONTAINERS,
    oilBuyPricePerContainer: 0,
    description:
      'Publiek boorplatform midden op de Indische Oceaan. Tanken tegen normaal tarief (€0,65/L) en voedselmiddelen leveren (max reset na 3 uur).',
  },
  {
    id: 'rig_mid_pacific_north',
    name: 'Stille Oceaan Platform Noord',
    region: 'Noord-Stille Oceaan',
    lon: -148.0,
    lat: 31.0,
    isCustom: false,
    maxFoodCapacity: OIL_RIG_FOOD_MAX_CONTAINERS,
    oilBuyPricePerContainer: 0,
    description:
      'Publiek boorplatform midden op de Noord-Stille Oceaan. Tanken tegen normaal tarief (€0,65/L) en voedselmiddelen leveren (max reset na 3 uur).',
  },
  {
    id: 'rig_mid_pacific_south',
    name: 'Stille Oceaan Platform Zuid',
    region: 'Zuid-Stille Oceaan',
    lon: -135.0,
    lat: -34.0,
    isCustom: false,
    maxFoodCapacity: OIL_RIG_FOOD_MAX_CONTAINERS,
    oilBuyPricePerContainer: 0,
    description:
      'Publiek boorplatform midden op de Zuid-Stille Oceaan. Tanken tegen normaal tarief (€0,65/L) en voedselmiddelen leveren (max reset na 3 uur).',
  },
  {
    id: 'rig_mid_pacific_west',
    name: 'West-Pacific Platform',
    region: 'West-Stille Oceaan',
    lon: 162.0,
    lat: 14.5,
    isCustom: false,
    maxFoodCapacity: OIL_RIG_FOOD_MAX_CONTAINERS,
    oilBuyPricePerContainer: 0,
    description:
      'Publiek boorplatform midden in de West-Stille Oceaan. Tanken tegen normaal tarief (€0,65/L) en voedselmiddelen leveren (max reset na 3 uur).',
  },
];

export const PORT_TIER_SPECS: Record<
  PortTier,
  {
    tier: PortTier;
    label: string;
    shortBadge: string;
    baseBuildCost: number;
    maxStations: number;
    maxLargeStations: number;
    maxMediumStations: number;
    summary: string;
  }
> = {
  small: {
    tier: 'small',
    label: 'Kleine Haven',
    shortBadge: 'K',
    baseBuildCost: 45000,
    maxStations: 2,
    maxLargeStations: 0,
    maxMediumStations: 2,
    summary: 'Alleen kleine vrachtschepen, maximaal 2 tegelijk laden/ontladen.',
  },
  medium: {
    tier: 'medium',
    label: 'Middelgrote Haven',
    shortBadge: 'M',
    baseBuildCost: 165000,
    maxStations: 4,
    maxLargeStations: 0,
    maxMediumStations: 4,
    summary: 'Tot 4 stations kopen voor kleine en gemiddelde vrachtschepen in combinatie.',
  },
  large: {
    tier: 'large',
    label: 'Grote Haven',
    shortBadge: 'G',
    baseBuildCost: 520000,
    maxStations: 8,
    maxLargeStations: 2,
    maxMediumStations: 6,
    summary: 'Maximaal 8 plaatsen: max 2 voor grote schepen of lager, en max 6 voor gemiddeld of lager.',
  },
};

export function shipClassToSize(classId: ShipClassId): ShipSizeCategory {
  if (classId === 'coaster') return 'small';
  if (classId === 'handimax') return 'medium';
  return 'large';
}

export function getShipSizeLabel(size: ShipSizeCategory): string {
  if (size === 'small') return 'Klein vrachtschip';
  if (size === 'medium') return 'Normaal vrachtschip';
  return 'Groot vrachtschip';
}

export const STANDPLAATS_SPECS: Record<
  ShipSizeCategory,
  {
    size: ShipSizeCategory;
    label: string;
    pluralLabel: string;
    cost: number;
    description: string;
  }
> = {
  small: {
    size: 'small',
    label: 'Kleine ligplaats',
    pluralLabel: 'Kleine ligplaatsen',
    cost: 25000,
    description: 'Geeft in deze haven plek aan 1 klein vrachtschip buiten het laadstation.',
  },
  medium: {
    size: 'medium',
    label: 'Gemiddelde ligplaats',
    pluralLabel: 'Gemiddelde ligplaatsen',
    cost: 65000,
    description: 'Geeft in deze haven plek aan 1 normaal vrachtschip buiten het laadstation.',
  },
  large: {
    size: 'large',
    label: 'Grote ligplaats',
    pluralLabel: 'Grote ligplaatsen',
    cost: 140000,
    description: 'Geeft in deze haven plek aan 1 groot vrachtschip buiten het laadstation.',
  },
};

export function getFleetSizeCounts(ships: PlayerShip[]): StandplaatsenPool {
  const counts: StandplaatsenPool = { small: 0, medium: 0, large: 0 };
  for (const s of ships) {
    const size = shipClassToSize(s.classId);
    counts[size] += 1;
  }
  return counts;
}

export function isShipParkedInStation(ship: PlayerShip): boolean {
  return Boolean(
    !ship.voyage &&
      !ship.refuelDivert &&
      ship.currentPortId &&
      ship.activity === 'idle' &&
      ship.assignedStationId &&
      ship.assignedStationId !== '__public__' &&
      ship.assignedStationId !== '__rig__'
  );
}

export function getPortLigplaatsen(builtPort?: BuiltPort | null): StandplaatsenPool {
  if (!builtPort?.ligplaatsen) {
    return { small: 0, medium: 0, large: 0 };
  }
  return {
    small: Math.max(0, Math.floor(builtPort.ligplaatsen.small || 0)),
    medium: Math.max(0, Math.floor(builtPort.ligplaatsen.medium || 0)),
    large: Math.max(0, Math.floor(builtPort.ligplaatsen.large || 0)),
  };
}

export function getPortLigplaatsCounts(portId: string, ships: PlayerShip[]): StandplaatsenPool {
  const counts: StandplaatsenPool = { small: 0, medium: 0, large: 0 };
  for (const s of ships) {
    if (
      s.currentPortId === portId &&
      !s.voyage &&
      !s.refuelDivert &&
      s.activity === 'idle' &&
      s.inLigplaats === true
    ) {
      counts[shipClassToSize(s.classId)] += 1;
    }
  }
  return counts;
}

export function getTotalCompanyLigplaatsen(
  ports: Record<string, BuiltPort>
): StandplaatsenPool {
  const totals: StandplaatsenPool = { small: 0, medium: 0, large: 0 };
  for (const bp of Object.values(ports || {})) {
    const lp = getPortLigplaatsen(bp);
    totals.small += lp.small;
    totals.medium += lp.medium;
    totals.large += lp.large;
  }
  return totals;
}

export function getTotalUsedLigplaatsen(
  ports: Record<string, BuiltPort>,
  ships: PlayerShip[]
): StandplaatsenPool {
  const totals: StandplaatsenPool = { small: 0, medium: 0, large: 0 };
  for (const bp of Object.values(ports || {})) {
    const used = getPortLigplaatsCounts(bp.portId, ships);
    totals.small += used.small;
    totals.medium += used.medium;
    totals.large += used.large;
  }
  return totals;
}

export function hasFreeLigplaatsAtPort(
  builtPort: BuiltPort | undefined,
  ships: PlayerShip[],
  classId: ShipClassId
): boolean {
  if (!builtPort) return false;
  const size = shipClassToSize(classId);
  const used = getPortLigplaatsCounts(builtPort.portId, ships);
  const cap = getPortLigplaatsen(builtPort)[size];
  return used[size] < cap;
}

export function hasFreeStandplaats(
  company: CompanyState,
  classId: ShipClassId,
  portId?: string
): boolean {
  if (portId) {
    return hasFreeLigplaatsAtPort(company.ports?.[portId], company.ships, classId);
  }
  const size = shipClassToSize(classId);
  const totals = getTotalCompanyLigplaatsen(company.ports);
  const used = getTotalUsedLigplaatsen(company.ports, company.ships);
  return used[size] < totals[size];
}

export function getShipSellValue(ship: PlayerShip): number {
  return Math.round(SHIP_CLASSES[ship.classId].price * 0.65);
}

export const STATION_MAX_CRANES: Record<PortTier, number> = {
  small: 3,
  medium: 7,
  large: 17,
};

export const DEPTH_SPECS: Record<
  1 | 2 | 3,
  {
    level: 1 | 2 | 3;
    meters: number;
    label: string;
    supports: string;
    dredgeCost: number;
  }
> = {
  1: {
    level: 1,
    meters: 8,
    label: '8m (Ondiep)',
    supports: 'Alleen kleine vrachtschepen',
    dredgeCost: 0,
  },
  2: {
    level: 2,
    meters: 12,
    label: '12m (Normale diepte)',
    supports: 'Kleine en normale vrachtschepen',
    dredgeCost: 42000,
  },
  3: {
    level: 3,
    meters: 16,
    label: '16m (Diepzee-vloer)',
    supports: 'Alle vrachtschepen (incl. Groot)',
    dredgeCost: 115000,
  },
};

export const STAFF_PER_STATION = 4;
export const STAFF_PER_CRANE = 2;
export const STAFF_HIRE_PACK_SIZE = 5;
export const STAFF_HIRE_PACK_COST = 3500;

export const PUBLIC_LOAD_FEE_PER_CONTAINER = 55;
export const OWN_LOAD_FEE_PER_CONTAINER = 12;
export const PUBLIC_UNLOAD_FEE_PER_CONTAINER = 55;
export const OWN_UNLOAD_FEE_PER_CONTAINER = 12;
export const PUBLIC_PORT_CRANES = 2;
export const SMALL_PORT_CRANES = 1;
export const SMALL_PORT_WORK_TIME_MULTIPLIER = 2.5;
export const SMALL_PORT_BASE_WAIT_MINUTES = 3;
export const PORT_FUEL_STATION_UPGRADE_COST = 240000; // Dure upgrade voor eigen haven -> €0,13/L

export function computePortCargoFees(
  portId: string,
  containers: number,
  isOwnPort: boolean,
  customPorts?: PortCity[]
): {
  loadingFee: number;
  unloadingFee: number;
  dockFee: number;
  isOwnPort: boolean;
} {
  const port = getPortById(portId, customPorts);
  const baseDockFee = port?.portFee ?? 1400;
  const safeContainers = Math.max(0, Math.round(containers));
  if (isOwnPort) {
    const dockFee = Math.round(baseDockFee * 0.25);
    return {
      loadingFee: safeContainers * OWN_LOAD_FEE_PER_CONTAINER,
      unloadingFee: dockFee + safeContainers * OWN_UNLOAD_FEE_PER_CONTAINER,
      dockFee,
      isOwnPort: true,
    };
  }
  return {
    loadingFee: safeContainers * PUBLIC_LOAD_FEE_PER_CONTAINER,
    unloadingFee: baseDockFee + safeContainers * PUBLIC_UNLOAD_FEE_PER_CONTAINER,
    dockFee: baseDockFee,
    isOwnPort: false,
  };
}

export function getPortBuildCost(portId: string, tier: PortTier, customPorts?: PortCity[]): number {
  const port = getPortById(portId, customPorts);
  if (port?.isCustom) {
    return Math.round(PORT_TIER_SPECS[tier].baseBuildCost * 1.15);
  }
  const regionalMult = port?.region === 'Noord-Europa' ? 1.0 : 1.35;
  return Math.round(PORT_TIER_SPECS[tier].baseBuildCost * regionalMult);
}

export function getPortUpgradeCost(currentTier: PortTier): number | null {
  if (currentTier === 'small') return 135000;
  if (currentTier === 'medium') return 385000;
  return null;
}

export function getStationBuyCost(portTier: PortTier): number {
  if (portTier === 'small') return 22000;
  if (portTier === 'medium') return 35000;
  return 45000;
}

export function getStationUpgradeCost(currentLevel: PortTier): number | null {
  if (currentLevel === 'small') return 36000;
  if (currentLevel === 'medium') return 92000;
  return null;
}

export function getCraneBuyCost(stationLevel: PortTier): number {
  if (stationLevel === 'small') return 7500;
  if (stationLevel === 'medium') return 14000;
  return 24000;
}

export function getRequiredPortStaff(builtPort: BuiltPort): number {
  const stations = builtPort.stations || [];
  const totalCranes = stations.reduce((acc, st) => acc + st.cranes, 0);
  return stations.length * STAFF_PER_STATION + totalCranes * STAFF_PER_CRANE;
}

export function getRequiredDepthForSize(size: ShipSizeCategory): 1 | 2 | 3 {
  if (size === 'small') return 1;
  if (size === 'medium') return 2;
  return 3;
}

export function canStationServeSize(stationLevel: PortTier, shipSize: ShipSizeCategory): boolean {
  if (shipSize === 'small') return true;
  if (shipSize === 'medium') return stationLevel === 'medium' || stationLevel === 'large';
  return stationLevel === 'large';
}

export function computeStationWorkHours(
  containers: number,
  cranes: number,
  isSmallPort = false,
  onboardCranes = 0
): number {
  const safeContainers = Math.max(1, Math.ceil(containers));
  const safeOnboard = Math.max(0, Math.floor(onboardCranes));
  if (isSmallPort) {
    // Kleine haven: maar 1 havenkraan + extra wachttijd + trager laden/lossen (scheepskranen helpen mee)
    const minutes =
      SMALL_PORT_BASE_WAIT_MINUTES +
      Math.ceil((safeContainers * SMALL_PORT_WORK_TIME_MULTIPLIER) / (1 + safeOnboard));
    return minutes / 60;
  }
  const totalCranes = Math.max(1, Math.floor(cranes)) + safeOnboard;
  // 1 container duurt 1 minuut per kraan -> ceil(containers / kranen) minuten
  const minutes = Math.max(1, Math.ceil(safeContainers / totalCranes));
  return minutes / 60;
}

export function createBuiltPort(portId: string, tier: PortTier): BuiltPort {
  const now = Date.now();
  if (tier === 'small') {
    return {
      portId,
      tier: 'small',
      depthLevel: 1,
      staffCount: 16,
      stations: [
        { id: `${portId}-st-1`, level: 'small', cranes: 1 },
        { id: `${portId}-st-2`, level: 'small', cranes: 1 },
      ],
      ligplaatsen: { small: 1, medium: 0, large: 0 },
      hasFuelStation: false,
      builtAtMs: now,
    };
  }
  if (tier === 'medium') {
    return {
      portId,
      tier: 'medium',
      depthLevel: 2,
      staffCount: 24,
      stations: [
        { id: `${portId}-st-1`, level: 'medium', cranes: 2 },
        { id: `${portId}-st-2`, level: 'medium', cranes: 2 },
      ],
      ligplaatsen: { small: 1, medium: 1, large: 0 },
      hasFuelStation: false,
      builtAtMs: now,
    };
  }
  return {
    portId,
    tier: 'large',
    depthLevel: 3,
    staffCount: 44,
    stations: [
      { id: `${portId}-st-1`, level: 'large', cranes: 4 },
      { id: `${portId}-st-2`, level: 'medium', cranes: 2 },
      { id: `${portId}-st-3`, level: 'medium', cranes: 2 },
      { id: `${portId}-st-4`, level: 'medium', cranes: 2 },
    ],
    ligplaatsen: { small: 1, medium: 1, large: 1 },
    hasFuelStation: false,
    builtAtMs: now,
  };
}

export function canPortHandleShip(builtPort: BuiltPort | undefined, classId: ShipClassId): boolean {
  if (!builtPort) return false;
  const size = shipClassToSize(classId);
  const reqDepth = getRequiredDepthForSize(size);
  if ((builtPort.depthLevel || 1) < reqDepth) return false;
  return (builtPort.stations || []).some((st) => canStationServeSize(st.level, size));
}

export function computePortOccupancy(builtPort: BuiltPort, ships: PlayerShip[]) {
  const stations = builtPort.stations || [];
  const activeAtPort = ships.filter(
    (s) =>
      s.currentPortId === builtPort.portId &&
      !s.voyage &&
      !s.refuelDivert &&
      (s.activity === 'loading' || s.activity === 'unloading' || isShipParkedInStation(s))
  );
  const parkedInStationAtPort = ships.filter(
    (s) => s.currentPortId === builtPort.portId && isShipParkedInStation(s)
  );
  const queuedAtPort = ships.filter(
    (s) =>
      s.currentPortId === builtPort.portId &&
      (s.activity === 'queued_load' || s.activity === 'queued_unload')
  );

  const stationOccupants: Record<string, PlayerShip> = {};
  for (const s of activeAtPort) {
    if (s.assignedStationId) {
      stationOccupants[s.assignedStationId] = s;
    }
  }

  const totalCranes = stations.reduce((acc, st) => acc + st.cranes, 0);
  const largeCount = stations.filter((st) => st.level === 'large').length;
  const ligplaatsen = getPortLigplaatsen(builtPort);
  const ligplaatsenUsed = getPortLigplaatsCounts(builtPort.portId, ships);

  return {
    totalUsed: activeAtPort.length,
    totalBought: stations.length,
    maxPossible: PORT_TIER_SPECS[builtPort.tier].maxStations,
    largeCount,
    totalCranes,
    requiredStaff: getRequiredPortStaff(builtPort),
    queuedCount: queuedAtPort.length,
    parkedInStationCount: parkedInStationAtPort.length,
    activeShips: activeAtPort,
    parkedInStationShips: parkedInStationAtPort,
    queuedShips: queuedAtPort,
    stationOccupants,
    ligplaatsen,
    ligplaatsenUsed,
  };
}

export const PORTS: PortCity[] = [
  // Europa (6 — Rotterdam met tankstation)
  {
    id: 'rotterdam',
    name: 'Rotterdam',
    country: 'Nederland',
    region: 'Noordzee',
    lon: 4.18,
    lat: 51.96,
    baseFuelPrice: 520,
    portFee: 1100,
    pirateRiskZone: false,
    hasFuel: true,
    description: 'Grootste haven van Europa aan de Noordzee. Goederenruil en tankstation (€0,65/L).',
  },
  {
    id: 'hamburg',
    name: 'Hamburg',
    country: 'Duitsland',
    region: 'Noordzee',
    lon: 8.72,
    lat: 53.87,
    baseFuelPrice: 520,
    portFee: 1050,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Belangrijke Duitse handelshaven aan de Elbe-monding (alleen goederenruil).',
  },
  {
    id: 'londen',
    name: 'Londen',
    country: 'Verenigd Koninkrijk',
    region: 'Noordzee',
    lon: 0.52,
    lat: 51.48,
    baseFuelPrice: 520,
    portFee: 1150,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Britse metropoolhaven aan de Theems (alleen goederenruil).',
  },
  {
    id: 'marseille',
    name: 'Marseille',
    country: 'Frankrijk',
    region: 'Middellandse Zee',
    lon: 5.36,
    lat: 43.29,
    baseFuelPrice: 520,
    portFee: 1000,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Grootste Franse zeehaven aan de Middellandse Zee (alleen goederenruil).',
  },
  {
    id: 'barcelona',
    name: 'Barcelona',
    country: 'Spanje',
    region: 'Middellandse Zee',
    lon: 2.18,
    lat: 41.38,
    baseFuelPrice: 520,
    portFee: 980,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Spaanse containerhaven aan de Middellandse Zee (alleen goederenruil).',
  },
  {
    id: 'genua',
    name: 'Genua',
    country: 'Italië',
    region: 'Middellandse Zee',
    lon: 8.93,
    lat: 44.41,
    baseFuelPrice: 520,
    portFee: 1020,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Italiaanse poort naar Zuid- en Midden-Europa (alleen goederenruil).',
  },

  // Noord-Amerika (4 — New York met tankstation)
  {
    id: 'new_york',
    name: 'New York',
    country: 'Verenigde Staten',
    region: 'Noord-Amerika',
    lon: -73.85,
    lat: 40.72,
    baseFuelPrice: 520,
    portFee: 1250,
    pirateRiskZone: false,
    hasFuel: true,
    description: 'Centrale Amerikaanse oostkusthaven. Goederenruil en tankstation (€0,65/L).',
  },
  {
    id: 'los_angeles',
    name: 'Los Angeles',
    country: 'Verenigde Staten',
    region: 'Noord-Amerika',
    lon: -118.24,
    lat: 33.74,
    baseFuelPrice: 520,
    portFee: 1200,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Grootste Amerikaanse haven aan de Stille Oceaan (alleen goederenruil).',
  },
  {
    id: 'houston',
    name: 'Houston',
    country: 'Verenigde Staten',
    region: 'Golf van Mexico',
    lon: -94.82,
    lat: 29.31,
    baseFuelPrice: 520,
    portFee: 1120,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Belangrijk handelscentrum aan de Golf van Mexico (alleen goederenruil).',
  },
  {
    id: 'vancouver',
    name: 'Vancouver',
    country: 'Canada',
    region: 'Noord-Amerika',
    lon: -123.12,
    lat: 49.28,
    baseFuelPrice: 520,
    portFee: 1050,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Canadese westkusthaven voor trans-Pacifische handel (alleen goederenruil).',
  },

  // Midden- & Zuid-Amerika (3)
  {
    id: 'santos',
    name: 'Santos',
    country: 'Brazilië',
    region: 'Zuid-Amerika',
    lon: -46.33,
    lat: -23.96,
    baseFuelPrice: 520,
    portFee: 950,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Grootste haven van Zuid-Amerika in Brazilië (alleen goederenruil).',
  },
  {
    id: 'buenos_aires',
    name: 'Buenos Aires',
    country: 'Argentinië',
    region: 'Zuid-Amerika',
    lon: -58.38,
    lat: -34.6,
    baseFuelPrice: 520,
    portFee: 920,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Argentijnse hoofdhaven aan de Río de la Plata (alleen goederenruil).',
  },
  {
    id: 'panama_stad',
    name: 'Panama-Stad',
    country: 'Panama',
    region: 'Midden-Amerika',
    lon: -79.53,
    lat: 8.98,
    baseFuelPrice: 520,
    portFee: 1080,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Knooppunt bij het Panamakanaal tussen twee oceanen (alleen goederenruil).',
  },

  // Afrika (3 — Kaapstad met tankstation)
  {
    id: 'kaapstad',
    name: 'Kaapstad',
    country: 'Zuid-Afrika',
    region: 'Zuid-Afrika',
    lon: 18.42,
    lat: -33.92,
    baseFuelPrice: 520,
    portFee: 960,
    pirateRiskZone: false,
    hasFuel: true,
    description: 'Strategische kaaphaven voor wereldroutes. Goederenruil en tankstation (€0,65/L).',
  },
  {
    id: 'lagos',
    name: 'Lagos',
    country: 'Nigeria',
    region: 'West-Afrika',
    lon: 3.39,
    lat: 6.45,
    baseFuelPrice: 520,
    portFee: 900,
    pirateRiskZone: true,
    hasFuel: false,
    description: 'Belangrijkste handelshaven van West-Afrika (alleen goederenruil).',
  },
  {
    id: 'alexandrie',
    name: 'Alexandrië',
    country: 'Egypte',
    region: 'Noord-Afrika',
    lon: 29.92,
    lat: 31.2,
    baseFuelPrice: 520,
    portFee: 940,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Egyptische haven nabij de monding van het Suezkanaal (alleen goederenruil).',
  },

  // Midden-Oosten & Zuid-Azië (3)
  {
    id: 'dubai',
    name: 'Dubai',
    country: 'VAE',
    region: 'Perzische Golf',
    lon: 55.27,
    lat: 25.27,
    baseFuelPrice: 520,
    portFee: 1180,
    pirateRiskZone: true,
    hasFuel: false,
    description: 'Groot overslagcentrum in het Midden-Oosten (alleen goederenruil).',
  },
  {
    id: 'mumbai',
    name: 'Mumbai',
    country: 'India',
    region: 'Zuid-Azië',
    lon: 72.83,
    lat: 18.95,
    baseFuelPrice: 520,
    portFee: 930,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Drukke Indiase westkusthaven aan de Arabische Zee (alleen goederenruil).',
  },
  {
    id: 'jeddah',
    name: 'Jeddah',
    country: 'Saoedi-Arabië',
    region: 'Rode Zee',
    lon: 39.17,
    lat: 21.54,
    baseFuelPrice: 520,
    portFee: 990,
    pirateRiskZone: true,
    hasFuel: false,
    description: 'Belangrijke handelshaven aan de Rode Zee (alleen goederenruil).',
  },

  // Oost-, Zuidoost-Azië & Oceanië (5 — Singapore met tankstation)
  {
    id: 'singapore',
    name: 'Singapore',
    country: 'Singapore',
    region: 'Zuidoost-Azië',
    lon: 103.82,
    lat: 1.29,
    baseFuelPrice: 520,
    portFee: 1220,
    pirateRiskZone: true,
    hasFuel: true,
    description: 'Belangrijkste draaischijf van Azië. Goederenruil en tankstation (€0,65/L).',
  },
  {
    id: 'shanghai',
    name: 'Shanghai',
    country: 'China',
    region: 'Oost-Azië',
    lon: 121.49,
    lat: 31.23,
    baseFuelPrice: 520,
    portFee: 1180,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Grootste containerhaven van China en de wereld (alleen goederenruil).',
  },
  {
    id: 'hongkong',
    name: 'Hongkong',
    country: 'China',
    region: 'Oost-Azië',
    lon: 114.17,
    lat: 22.3,
    baseFuelPrice: 520,
    portFee: 1150,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Internationale handelspoort aan de Zuid-Chinese Zee (alleen goederenruil).',
  },
  {
    id: 'tokio',
    name: 'Tokio',
    country: 'Japan',
    region: 'Oost-Azië',
    lon: 139.77,
    lat: 35.62,
    baseFuelPrice: 520,
    portFee: 1160,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Japanse hoofdhaven aan de Baai van Tokio (alleen goederenruil).',
  },
  {
    id: 'sydney',
    name: 'Sydney',
    country: 'Australië',
    region: 'Oceanië',
    lon: 151.21,
    lat: -33.86,
    baseFuelPrice: 520,
    portFee: 1040,
    pirateRiskZone: false,
    hasFuel: false,
    description: 'Belangrijkste Australische zeehaven in Oceanië (alleen goederenruil).',
  },

  // 50 Kleine early-game havens (1 kraan, langere wachttijd, lage winst, geen tankstation, max ~15 min varen)
  ...[
    // Noordzee / Europa (10)
    { id: 'sm_ijmuiden', name: 'IJmuiden', region: 'Noordzee', lon: 4.52, lat: 52.47, fee: 260 },
    { id: 'sm_scheveningen', name: 'Scheveningen', region: 'Noordzee', lon: 4.22, lat: 52.12, fee: 240 },
    { id: 'sm_hellevoet', name: 'Hellevoet', region: 'Noordzee', lon: 3.72, lat: 51.74, fee: 240 },
    { id: 'sm_helgoland', name: 'Helgoland', region: 'Noordzee', lon: 7.89, lat: 54.18, fee: 250 },
    { id: 'sm_bremerhaven', name: 'Bremerhaven', region: 'Noordzee', lon: 8.42, lat: 53.62, fee: 260 },
    { id: 'sm_dover', name: 'Dover', region: 'Noordzee', lon: 1.36, lat: 51.11, fee: 270 },
    { id: 'sm_ramsgate', name: 'Ramsgate', region: 'Noordzee', lon: 1.44, lat: 51.34, fee: 250 },
    { id: 'sm_fos', name: 'Fos', region: 'Middellandse Zee', lon: 4.88, lat: 43.38, fee: 250 },
    { id: 'sm_toulon', name: 'Toulon', region: 'Middellandse Zee', lon: 5.93, lat: 43.09, fee: 260 },
    { id: 'sm_laciotat', name: 'La Ciotat', region: 'Middellandse Zee', lon: 5.62, lat: 43.16, fee: 240 },
    // Middellandse Zee vervolg (5)
    { id: 'sm_sitges', name: 'Sitges', region: 'Middellandse Zee', lon: 1.82, lat: 41.22, fee: 240 },
    { id: 'sm_blanes', name: 'Blanes', region: 'Middellandse Zee', lon: 2.82, lat: 41.66, fee: 250 },
    { id: 'sm_savona', name: 'Savona', region: 'Middellandse Zee', lon: 8.49, lat: 44.29, fee: 260 },
    { id: 'sm_sestri', name: 'Sestri', region: 'Middellandse Zee', lon: 9.39, lat: 44.26, fee: 250 },
    { id: 'sm_portofino', name: 'Portofino', region: 'Middellandse Zee', lon: 9.24, lat: 44.26, fee: 240 },
    // Noord-Amerika & Golf van Mexico (10)
    { id: 'sm_sandyhook', name: 'Sandy Hook', region: 'Noord-Amerika', lon: -73.98, lat: 40.46, fee: 280 },
    { id: 'sm_rockaway', name: 'Rockaway', region: 'Noord-Amerika', lon: -73.72, lat: 40.5, fee: 260 },
    { id: 'sm_freeport', name: 'Freeport', region: 'Golf van Mexico', lon: -95.28, lat: 28.91, fee: 270 },
    { id: 'sm_sabine', name: 'Sabine', region: 'Golf van Mexico', lon: -93.83, lat: 29.69, fee: 260 },
    { id: 'sm_bolivar', name: 'Bolivar', region: 'Golf van Mexico', lon: -94.45, lat: 29.42, fee: 250 },
    { id: 'sm_newport', name: 'Newport', region: 'Noord-Amerika', lon: -117.9, lat: 33.59, fee: 270 },
    { id: 'sm_malibu', name: 'Malibu', region: 'Noord-Amerika', lon: -118.78, lat: 33.99, fee: 260 },
    { id: 'sm_nanaimo', name: 'Nanaimo', region: 'Noord-Amerika', lon: -123.89, lat: 49.17, fee: 260 },
    { id: 'sm_bowen', name: 'Bowen', region: 'Noord-Amerika', lon: -123.42, lat: 49.35, fee: 250 },
    { id: 'sm_taboga', name: 'Taboga', region: 'Midden-Amerika', lon: -79.56, lat: 8.79, fee: 260 },
    // Midden- & Zuid-Amerika (5)
    { id: 'sm_contadora', name: 'Contadora', region: 'Midden-Amerika', lon: -79.03, lat: 8.63, fee: 250 },
    { id: 'sm_itanhaem', name: 'Itanhaém', region: 'Zuid-Amerika', lon: -46.79, lat: -24.21, fee: 240 },
    { id: 'sm_bertioga', name: 'Bertioga', region: 'Zuid-Amerika', lon: -46.08, lat: -23.88, fee: 240 },
    { id: 'sm_colonia', name: 'Colonia', region: 'Zuid-Amerika', lon: -57.85, lat: -34.48, fee: 240 },
    { id: 'sm_laplata', name: 'La Plata', region: 'Zuid-Amerika', lon: -57.86, lat: -34.81, fee: 250 },
    // Afrika (6)
    { id: 'sm_falsebay', name: 'False Bay', region: 'Zuid-Afrika', lon: 18.49, lat: -34.22, fee: 250 },
    { id: 'sm_yzerfontein', name: 'Yzerfontein', region: 'Zuid-Afrika', lon: 18.14, lat: -33.36, fee: 240 },
    { id: 'sm_lekki', name: 'Lekki', region: 'West-Afrika', lon: 4.02, lat: 6.38, fee: 240, pirate: true },
    { id: 'sm_badagry', name: 'Badagry', region: 'West-Afrika', lon: 2.88, lat: 6.35, fee: 240, pirate: true },
    { id: 'sm_aboukir', name: 'Aboukir', region: 'Noord-Afrika', lon: 30.08, lat: 31.34, fee: 250 },
    { id: 'sm_elalamein', name: 'El Alamein', region: 'Noord-Afrika', lon: 28.98, lat: 30.92, fee: 240 },
    // Midden-Oosten & Zuid-Azië (6)
    { id: 'sm_jebelali', name: 'Jebel Ali', region: 'Perzische Golf', lon: 55.02, lat: 25.02, fee: 270, pirate: true },
    { id: 'sm_ajman', name: 'Ajman', region: 'Perzische Golf', lon: 55.43, lat: 25.44, fee: 260, pirate: true },
    { id: 'sm_alibag', name: 'Alibag', region: 'Zuid-Azië', lon: 72.83, lat: 18.63, fee: 240 },
    { id: 'sm_uran', name: 'Uran', region: 'Zuid-Azië', lon: 72.8, lat: 19.22, fee: 240 },
    { id: 'sm_thuwal', name: 'Thuwal', region: 'Rode Zee', lon: 38.9, lat: 22.1, fee: 250, pirate: true },
    { id: 'sm_rabigh', name: 'Rabigh', region: 'Rode Zee', lon: 38.75, lat: 21.15, fee: 250, pirate: true },
    // Zuidoost-Azië, Oost-Azië & Oceanië (8)
    { id: 'sm_batam', name: 'Batam', region: 'Zuidoost-Azië', lon: 103.98, lat: 1.15, fee: 260, pirate: true },
    { id: 'sm_tekong', name: 'Tekong', region: 'Zuidoost-Azië', lon: 104.06, lat: 1.4, fee: 250, pirate: true },
    { id: 'sm_chongming', name: 'Chongming', region: 'Oost-Azië', lon: 122.05, lat: 31.32, fee: 260 },
    { id: 'sm_shengsi', name: 'Shengsi', region: 'Oost-Azië', lon: 122.35, lat: 30.82, fee: 250 },
    { id: 'sm_macau', name: 'Macau', region: 'Oost-Azië', lon: 113.56, lat: 22.14, fee: 260 },
    { id: 'sm_lantau', name: 'Lantau', region: 'Oost-Azië', lon: 113.91, lat: 22.21, fee: 250 },
    { id: 'sm_kisarazu', name: 'Kisarazu', region: 'Oost-Azië', lon: 139.88, lat: 35.38, fee: 260 },
    { id: 'sm_wollongong', name: 'Wollongong', region: 'Oceanië', lon: 150.92, lat: -34.43, fee: 250 },
  ].map(
    (s): PortCity => ({
      id: s.id,
      name: s.name,
      country: '',
      region: s.region,
      lon: s.lon,
      lat: s.lat,
      baseFuelPrice: 520,
      portFee: s.fee,
      pirateRiskZone: Boolean(s.pirate),
      hasFuel: false,
      isSmallPort: true,
      description: 'Kleine haven (1 kraan, langere wachttijd, lage opbrengst, geen tankstation).',
    })
  ),
];

// Sea-lane waypoints for realistic ocean routing (never crosses land)
export const SEA_WAYPOINTS: SeaWaypoint[] = [
  { id: 'wp_north_sea', lon: 2.5, lat: 52.8 },
  { id: 'wp_channel', lon: -3.2, lat: 49.6 },
  { id: 'wp_biscay', lon: -9.5, lat: 43.5 },
  { id: 'wp_gibraltar', lon: -5.8, lat: 35.9 },
  { id: 'wp_med_central', lon: 15.0, lat: 35.2 },
  { id: 'wp_red_sea', lon: 38.0, lat: 21.0, pirateRisk: 0.45 },
  { id: 'wp_aden', lon: 48.0, lat: 12.2, pirateRisk: 0.9 },
  { id: 'wp_arabian_sea', lon: 63.0, lat: 16.0, pirateRisk: 0.4 },
  { id: 'wp_indian_ocean', lon: 80.0, lat: 2.0 },
  { id: 'wp_malacca', lon: 100.2, lat: 3.2, pirateRisk: 0.75 },
  { id: 'wp_south_china', lon: 113.5, lat: 14.5 },
  { id: 'wp_east_china', lon: 126.0, lat: 29.0 },
  { id: 'wp_coral_sea', lon: 155.0, lat: -18.0 },
  { id: 'wp_java_sea', lon: 114.0, lat: -8.0 },
  { id: 'wp_cape_verde', lon: -24.0, lat: 16.0 },
  { id: 'wp_guinea', lon: 1.5, lat: 0.5, pirateRisk: 0.7 },
  { id: 'wp_cape_good_hope', lon: 18.4, lat: -35.8 },
  { id: 'wp_indian_south', lon: 56.0, lat: -22.0 },
  { id: 'wp_north_atlantic', lon: -40.0, lat: 43.0 },
  { id: 'wp_caribbean', lon: -72.0, lat: 17.0 },
  { id: 'wp_panama_pacific', lon: -81.0, lat: 7.5 },
  { id: 'wp_south_atlantic', lon: -22.0, lat: -18.0 },
  { id: 'wp_pacific_west', lon: 165.0, lat: 31.0 },
  { id: 'wp_pacific_east', lon: -148.0, lat: 28.0 },
  { id: 'wp_pacific_south', lon: -130.0, lat: -12.0 },
];

const GRAPH_EDGES: [string, string][] = [
  // North Europe & Atlantic
  ['wp_north_sea', 'wp_channel'],
  ['wp_channel', 'wp_biscay'],
  ['wp_biscay', 'wp_gibraltar'],
  // Mediterranean & Suez
  ['wp_gibraltar', 'wp_med_central'],
  ['wp_med_central', 'wp_red_sea'],
  ['wp_red_sea', 'wp_aden'],
  ['wp_aden', 'wp_arabian_sea'],
  ['wp_arabian_sea', 'wp_indian_ocean'],
  ['wp_indian_ocean', 'wp_malacca'],
  // East & Southeast Asia + Oceania
  ['wp_malacca', 'wp_south_china'],
  ['wp_malacca', 'wp_java_sea'],
  ['wp_south_china', 'wp_east_china'],
  ['wp_east_china', 'wp_coral_sea'],
  ['wp_java_sea', 'wp_coral_sea'],
  // Atlantic & Africa
  ['wp_channel', 'wp_north_atlantic'],
  ['wp_biscay', 'wp_cape_verde'],
  ['wp_gibraltar', 'wp_cape_verde'],
  ['wp_north_atlantic', 'wp_cape_verde'],
  ['wp_north_atlantic', 'wp_caribbean'],
  ['wp_cape_verde', 'wp_caribbean'],
  ['wp_cape_verde', 'wp_guinea'],
  ['wp_cape_verde', 'wp_south_atlantic'],
  ['wp_caribbean', 'wp_south_atlantic'],
  ['wp_caribbean', 'wp_panama_pacific'],
  ['wp_guinea', 'wp_cape_good_hope'],
  ['wp_south_atlantic', 'wp_cape_good_hope'],
  ['wp_cape_good_hope', 'wp_indian_south'],
  ['wp_indian_south', 'wp_indian_ocean'],
  ['wp_indian_south', 'wp_java_sea'],
  ['wp_indian_south', 'wp_aden'],
  // Pacific (with antimeridian wrapping between wp_pacific_west & wp_pacific_east)
  ['wp_panama_pacific', 'wp_pacific_east'],
  ['wp_panama_pacific', 'wp_pacific_south'],
  ['wp_pacific_east', 'wp_pacific_west'],
  ['wp_pacific_west', 'wp_east_china'],
  ['wp_pacific_south', 'wp_coral_sea'],
  ['wp_pacific_south', 'wp_pacific_east'],
];

export const INITIAL_WEATHER_CELLS: WeatherCell[] = [];

export const WEATHER_LABELS: Record<
  WeatherType,
  { label: string; speedMult: number; fuelMult: number; color: string; description: string }
> = {
  clear: {
    label: 'Helder Weer',
    speedMult: 1.0,
    fuelMult: 1.0,
    color: '#38BDF8',
    description: 'Stabiele zee en normale vaarsnelheid.',
  },
  tailwind: {
    label: 'Gunstige Rugwind',
    speedMult: 1.15,
    fuelMult: 0.9,
    color: '#10B981',
    description: '+15% snelheid en 10% lager brandstofverbruik.',
  },
  fog: {
    label: 'Dichte Zeemist',
    speedMult: 0.86,
    fuelMult: 1.05,
    color: '#94A3B8',
    description: '-14% snelheid door beperkt zicht op radar.',
  },
  storm: {
    label: 'Zware Storm',
    speedMult: 0.74,
    fuelMult: 1.28,
    color: '#F59E0B',
    description: '-26% snelheid en +28% hoger brandstofverbruik.',
  },
  typhoon: {
    label: 'Orkaan / Taifoen',
    speedMult: 0.62,
    fuelMult: 1.48,
    color: '#EF4444',
    description: '-38% snelheid en +48% brandstofverbruik door extreme deining.',
  },
};

export function getAllPorts(customPorts?: PortCity[]): PortCity[] {
  if (!customPorts || customPorts.length === 0) return PORTS;
  return [...PORTS, ...customPorts];
}

export function getPortById(portId: string, customPorts?: PortCity[]): PortCity | undefined {
  return PORTS.find((p) => p.id === portId) || customPorts?.find((p) => p.id === portId);
}

export function getAllOilRigs(customRigs?: OilRig[]): OilRig[] {
  if (!customRigs || customRigs.length === 0) return PUBLIC_OIL_RIGS;
  return [...PUBLIC_OIL_RIGS, ...customRigs];
}

export function getOilRigById(rigId: string, customRigs?: OilRig[]): OilRig | undefined {
  return (
    PUBLIC_OIL_RIGS.find((r) => r.id === rigId) ||
    customRigs?.find((r) => r.id === rigId)
  );
}

export function isOilRigId(id: string | null | undefined, customRigs?: OilRig[]): boolean {
  if (!id) return false;
  return Boolean(getOilRigById(id, customRigs));
}

export function getAllFuelStations(customFuelStations?: FuelStation[]): FuelStation[] {
  if (!customFuelStations || customFuelStations.length === 0) return PUBLIC_FUEL_STATIONS;
  return [...PUBLIC_FUEL_STATIONS, ...customFuelStations];
}

export function getFuelStationById(
  stationId: string,
  customFuelStations?: FuelStation[]
): FuelStation | undefined {
  return (
    PUBLIC_FUEL_STATIONS.find((s) => s.id === stationId) ||
    customFuelStations?.find((s) => s.id === stationId)
  );
}

export function isFuelStationId(
  id: string | null | undefined,
  customFuelStations?: FuelStation[]
): boolean {
  if (!id) return false;
  return Boolean(getFuelStationById(id, customFuelStations));
}

export function getLocationById(
  id: string | null | undefined,
  customPorts?: PortCity[],
  customRigs?: OilRig[],
  customFuelStations?: FuelStation[]
): {
  id: string;
  name: string;
  lon: number;
  lat: number;
  pirateRiskZone?: boolean;
  kind: 'port' | 'rig' | 'fuel';
  port?: PortCity;
  rig?: OilRig;
  fuelStation?: FuelStation;
} | undefined {
  if (!id) return undefined;
  const port = getPortById(id, customPorts);
  if (port) {
    return {
      id: port.id,
      name: port.name,
      lon: port.lon,
      lat: port.lat,
      pirateRiskZone: port.pirateRiskZone,
      kind: 'port',
      port,
    };
  }
  const rig = getOilRigById(id, customRigs);
  if (rig) {
    return {
      id: rig.id,
      name: rig.name,
      lon: rig.lon,
      lat: rig.lat,
      pirateRiskZone: rig.pirateRiskZone,
      kind: 'rig',
      rig,
    };
  }
  const fuelStation = getFuelStationById(id, customFuelStations);
  if (fuelStation) {
    return {
      id: fuelStation.id,
      name: fuelStation.name,
      lon: fuelStation.lon,
      lat: fuelStation.lat,
      pirateRiskZone: fuelStation.pirateRiskZone,
      kind: 'fuel',
      fuelStation,
    };
  }
  return undefined;
}

export function getRemainingRigFoodQuota(
  rigId: string,
  rigFoodTracker?: Record<string, RigFoodTrackerEntry>
): { delivered: number; remaining: number; max: number; resetHours: number } {
  const entry = rigFoodTracker?.[rigId];
  const delivered = Math.max(0, Math.min(OIL_RIG_FOOD_MAX_CONTAINERS, entry?.deliveredContainers || 0));
  const resetHours = Math.max(0, entry?.remainingResetHours || 0);
  return {
    delivered,
    remaining: Math.max(0, OIL_RIG_FOOD_MAX_CONTAINERS - delivered),
    max: OIL_RIG_FOOD_MAX_CONTAINERS,
    resetHours,
  };
}

function getNodeCoords(
  nodeId: string,
  customPorts?: PortCity[],
  customRigs?: OilRig[],
  customFuelStations?: FuelStation[]
): { lon: number; lat: number } {
  const loc = getLocationById(nodeId, customPorts, customRigs, customFuelStations);
  if (loc) return { lon: loc.lon, lat: loc.lat };
  const wp = SEA_WAYPOINTS.find((w) => w.id === nodeId);
  if (wp) return { lon: wp.lon, lat: wp.lat };
  return { lon: 0, lat: 0 };
}

export function haversineNm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R_NM = 3440.065; // Earth radius in nautical miles
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R_NM * c;
}

const ADJACENCY: Record<string, { to: string; dist: number }[]> = {};
for (const [a, b] of GRAPH_EDGES) {
  const ca = getNodeCoords(a);
  const cb = getNodeCoords(b);
  const dist = haversineNm(ca.lon, ca.lat, cb.lon, cb.lat);
  if (!ADJACENCY[a]) ADJACENCY[a] = [];
  if (!ADJACENCY[b]) ADJACENCY[b] = [];
  ADJACENCY[a].push({ to: b, dist });
  ADJACENCY[b].push({ to: a, dist });
}

export function findSeaRoute(
  originPortId: string,
  destinationPortId: string,
  customPorts?: PortCity[],
  customRigs?: OilRig[],
  customFuelStations?: FuelStation[]
): { waypoints: [number, number][]; distanceNm: number; hasPirateRisk: boolean } {
  const c1 = getNodeCoords(originPortId, customPorts, customRigs, customFuelStations);
  if (originPortId === destinationPortId) {
    return { waypoints: [[c1.lon, c1.lat]], distanceNm: 0, hasPirateRisk: false };
  }

  const c2 = getNodeCoords(destinationPortId, customPorts, customRigs, customFuelStations);
  const { waypoints, distanceNm } = computeWaterRoute(c1.lon, c1.lat, c2.lon, c2.lat);

  const originLoc = getLocationById(originPortId, customPorts, customRigs, customFuelStations);
  const destLoc = getLocationById(destinationPortId, customPorts, customRigs, customFuelStations);

  const passesPirateCorridor = waypoints.some(([lon, lat]) => {
    // Golf van Aden / Rode Zee
    if (lon >= 36 && lon <= 54 && lat >= 9 && lat <= 24) return true;
    // Golf van Guinee
    if (lon >= -4 && lon <= 10 && lat >= -2 && lat <= 8) return true;
    // Straat van Malakka
    if (lon >= 98 && lon <= 105 && lat >= 0 && lat <= 6) return true;
    return false;
  });

  const hasPirateRisk =
    passesPirateCorridor ||
    Boolean(originLoc?.pirateRiskZone) ||
    Boolean(destLoc?.pirateRiskZone);

  return {
    waypoints,
    distanceNm,
    hasPirateRisk,
  };
}

export function getShipMaxContainers(ship: PlayerShip): number {
  const spec = SHIP_CLASSES[ship.classId];
  return Math.min(spec.maxContainers, spec.baseContainers + ship.upgrades.containers);
}

export function sanitizeCargoHold(
  hold: Record<string, number> | undefined | null,
  maxContainers?: number
): Record<string, number> {
  const clean: Record<string, number> = {};
  if (!hold || typeof hold !== 'object') return clean;
  const validIds = new Set(TRADE_GOODS.map((g) => g.id));
  let total = 0;
  for (const [goodId, rawQty] of Object.entries(hold)) {
    if (!validIds.has(goodId)) continue;
    let qty = Math.max(0, Math.floor(Number.isFinite(Number(rawQty)) ? Number(rawQty) : 0));
    if (qty <= 0) continue;
    if (typeof maxContainers === 'number' && Number.isFinite(maxContainers)) {
      const capLeft = Math.max(0, Math.floor(maxContainers) - total);
      if (capLeft <= 0) break;
      qty = Math.min(qty, capLeft);
    }
    if (qty > 0) {
      clean[goodId] = qty;
      total += qty;
    }
  }
  return clean;
}

export function getShipMarketCargo(ship: PlayerShip): number {
  const hold = ship.cargoHold;
  if (!hold || typeof hold !== 'object') return 0;
  let sum = 0;
  for (const rawQty of Object.values(hold)) {
    const qty = Number(rawQty);
    if (Number.isFinite(qty) && qty > 0) sum += Math.floor(qty);
  }
  return Math.max(0, sum);
}

export function getShipContractCargoUsed(ship: PlayerShip): number {
  const cc = ship.contractCargo;
  if (!cc || typeof cc !== 'object') return 0;
  let sum = 0;
  for (const rawQty of Object.values(cc)) {
    const qty = Number(rawQty);
    if (Number.isFinite(qty) && qty > 0) sum += Math.floor(qty);
  }
  return Math.max(0, sum);
}

export function getShipUsedCargo(ship: PlayerShip): number {
  return getShipMarketCargo(ship) + getShipContractCargoUsed(ship);
}

export function getShipFreeCargo(ship: PlayerShip): number {
  return Math.max(0, getShipMaxContainers(ship) - getShipUsedCargo(ship));
}

export const SHIP_SECOND_ENGINE_SPEED_MULTIPLIER = 1.15;

export const SHIP_SECOND_ENGINE_COSTS: Record<ShipClassId, number> = {
  coaster: 1_000_000,
  handimax: 1_800_000,
  panamax: 3_200_000,
  ulcv: 5_500_000,
};

export function getShipEngineTier(ship: PlayerShip): 1 | 2 {
  return (ship.upgrades?.engineTier ?? 1) >= 2 ? 2 : 1;
}

export function getShipMaxUpgradeLevel(
  classId: ShipClassId,
  type: 'engine' | 'speed' | 'security',
  engineTier: 1 | 2 = 1
): number {
  const baseMax = SHIP_CLASSES[classId].maxUpgradeLevel;
  if ((type === 'engine' || type === 'speed') && engineTier >= 2) {
    return baseMax * 2;
  }
  return baseMax;
}

export function canUnlockSecondEngine(ship: PlayerShip): boolean {
  const spec = SHIP_CLASSES[ship.classId];
  return (
    getShipEngineTier(ship) < 2 &&
    ship.upgrades.engine >= spec.maxUpgradeLevel &&
    ship.upgrades.speed >= spec.maxUpgradeLevel
  );
}

export function getSecondEngineCost(classId: ShipClassId): number {
  return SHIP_SECOND_ENGINE_COSTS[classId] ?? 1_000_000;
}

export function getShipSpeedKnots(ship: PlayerShip): number {
  const spec = SHIP_CLASSES[ship.classId];
  const baseWithUpgrades = spec.baseSpeedKnots + ship.upgrades.speed * 1.5;
  const tierMult = getShipEngineTier(ship) >= 2 ? SHIP_SECOND_ENGINE_SPEED_MULTIPLIER : 1;
  return Number((baseWithUpgrades * tierMult).toFixed(1));
}

export function getShipTankCapacity(ship: PlayerShip): number {
  return SHIP_CLASSES[ship.classId].fuelCapacityLiters;
}

export function getShipFuelPerNm(ship: PlayerShip): number {
  const spec = SHIP_CLASSES[ship.classId];
  const reduction = Math.pow(0.92, ship.upgrades.engine);
  return spec.fuelPerNm * reduction;
}

export function getShipFuelPerKm(ship: PlayerShip): number {
  return getShipFuelPerNm(ship) / NM_TO_KM;
}

export function getShipSpeedKmh(ship: PlayerShip): number {
  return Number((getShipSpeedKnots(ship) * NM_TO_KM).toFixed(1));
}

export function getShipFuelPerDay(ship: PlayerShip): number {
  return Math.round(getShipFuelPerKm(ship) * getShipSpeedKmh(ship) * 24);
}

export function getShipTotalGuards(ship: PlayerShip): number {
  const spec = SHIP_CLASSES[ship.classId];
  return spec.baseSecurityGuards + ship.upgrades.security * 2;
}

export function getContainerSlotCost(ship: PlayerShip, offset = 0): number {
  const spec = SHIP_CLASSES[ship.classId];
  const slotIndex = ship.upgrades.containers + offset;
  return Math.round(spec.slotBaseCost * Math.pow(1.025, slotIndex));
}

export function getContainerSlotsBatchCost(ship: PlayerShip, count: number): number {
  const spec = SHIP_CLASSES[ship.classId];
  const remaining = Math.max(0, spec.maxContainers - getShipMaxContainers(ship));
  const actual = Math.min(remaining, Math.max(0, Math.floor(count)));
  let total = 0;
  for (let i = 0; i < actual; i++) {
    total += getContainerSlotCost(ship, i);
  }
  return total;
}

export const SHIP_MAX_ONBOARD_CRANES: Record<ShipClassId, number> = {
  coaster: 0,
  handimax: 1,
  panamax: 2,
  ulcv: 2,
};

export const SHIP_ONBOARD_CRANE_COSTS = [1_500_000, 3_000_000] as const;

export function getShipMaxOnboardCranes(classId: ShipClassId): number {
  return SHIP_MAX_ONBOARD_CRANES[classId] ?? 0;
}

export function getShipOnboardCranes(ship: PlayerShip): number {
  const max = getShipMaxOnboardCranes(ship.classId);
  return Math.max(0, Math.min(max, Math.floor(ship.upgrades?.onboardCranes || 0)));
}

export function getShipOnboardCraneCost(ship: PlayerShip): number | null {
  const current = getShipOnboardCranes(ship);
  const max = getShipMaxOnboardCranes(ship.classId);
  if (current >= max) return null;
  return SHIP_ONBOARD_CRANE_COSTS[current] ?? null;
}

export function getUpgradeCost(ship: PlayerShip, type: UpgradeType): number {
  if (type === 'containers') {
    return getContainerSlotCost(ship, 0);
  }
  if (type === 'onboardCranes') {
    return getShipOnboardCraneCost(ship) ?? 0;
  }
  if (type === 'engineTier') {
    return getSecondEngineCost(ship.classId);
  }
  const spec = SHIP_CLASSES[ship.classId];
  const lvl = ship.upgrades[type];
  const baseFactor = spec.price * 0.14;
  return Math.round(baseFactor * Math.pow(1.42, lvl));
}

export const OFFSHORE_REFUEL_STATIONS: RefuelStation[] = [];

export function getAllRefuelStations(customFuelStations?: FuelStation[]): RefuelStation[] {
  const fromStations: RefuelStation[] = getAllFuelStations(customFuelStations).map((fs) => ({
    id: fs.id,
    name: fs.name,
    kind: 'port',
    region: fs.region,
    lon: fs.lon,
    lat: fs.lat,
    buyCost: FUEL_STATION_BUILD_COST,
  }));
  const fromPorts: RefuelStation[] = PORTS.filter((p) => p.hasFuel).map((p) => ({
    id: p.id,
    name: p.name,
    kind: 'port',
    region: p.region,
    lon: p.lon,
    lat: p.lat,
    buyCost: PORT_TIER_SPECS.small.baseBuildCost,
  }));
  return [...fromPorts, ...fromStations];
}

export function getRefuelStationById(
  stationId: string,
  customFuelStations?: FuelStation[]
): RefuelStation | undefined {
  return getAllRefuelStations(customFuelStations).find((s) => s.id === stationId);
}

export function getRefuelPricePerLiter(
  stationId: string,
  ownedRefuelStations?: Record<string, boolean>,
  customFuelStations?: FuelStation[]
): number {
  const customFs = customFuelStations?.find((f) => f.id === stationId);
  return customFs?.isCustom || (ownedRefuelStations && ownedRefuelStations[stationId])
    ? OWNED_REFUEL_PRICE_PER_LITER
    : MAP_REFUEL_PRICE_PER_LITER;
}

export function findNearestRefuelStation(
  lon: number,
  lat: number,
  ownedRefuelStations?: Record<string, boolean>,
  customFuelStations?: FuelStation[]
): { station: RefuelStation; distanceNm: number } | null {
  const all = getAllRefuelStations(customFuelStations);
  if (all.length === 0) return null;
  let bestStation = all[0];
  let bestScore = Infinity;
  let bestDist = Infinity;

  for (const st of all) {
    const dist = haversineNm(lon, lat, st.lon, st.lat);
    const isOwned =
      Boolean(ownedRefuelStations?.[st.id]) ||
      Boolean(customFuelStations?.some((f) => f.id === st.id && f.isCustom));
    const ownedBonus = isOwned ? 0.85 : 1.0;
    const score = dist * ownedBonus;
    if (score < bestScore) {
      bestScore = score;
      bestStation = st;
      bestDist = dist;
    }
  }
  return { station: bestStation, distanceNm: Math.round(bestDist) };
}

export function evaluateRouteWeather(
  waypoints: [number, number][],
  weatherCells: WeatherCell[]
): { dominant: WeatherType; speedMultiplier: number; fuelMultiplier: number } {
  if (waypoints.length < 2 || weatherCells.length === 0) {
    return { dominant: 'clear', speedMultiplier: 1.0, fuelMultiplier: 1.0 };
  }

  const hits: WeatherType[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lon1, lat1] = waypoints[i];
    const [lon2, lat2] = waypoints[i + 1];
    // Skip antimeridian jump sampling
    const steps = Math.abs(lon2 - lon1) > 180 ? 2 : 4;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const lon = lon1 + (lon2 - lon1) * t;
      const lat = lat1 + (lat2 - lat1) * t;
      for (const cell of weatherCells) {
        const dLon = Math.min(Math.abs(lon - cell.lon), 360 - Math.abs(lon - cell.lon));
        const dLat = Math.abs(lat - cell.lat);
        const distDeg = Math.hypot(dLon, dLat);
        if (distDeg <= cell.radiusDeg) {
          hits.push(cell.type);
        }
      }
    }
  }

  if (hits.length === 0) {
    return { dominant: 'clear', speedMultiplier: 1.0, fuelMultiplier: 1.0 };
  }

  const priority: WeatherType[] = ['typhoon', 'storm', 'fog', 'tailwind', 'clear'];
  let dominant: WeatherType = 'clear';
  for (const p of priority) {
    if (hits.includes(p)) {
      dominant = p;
      break;
    }
  }

  let speedSum = 0;
  let fuelSum = 0;
  for (const h of hits) {
    speedSum += WEATHER_LABELS[h].speedMult;
    fuelSum += WEATHER_LABELS[h].fuelMult;
  }

  // Blend route weather with clear stretches
  const avgSpeed = 0.55 + 0.45 * (speedSum / hits.length);
  const avgFuel = 0.55 + 0.45 * (fuelSum / hits.length);

  return {
    dominant,
    speedMultiplier: Number(avgSpeed.toFixed(2)),
    fuelMultiplier: Number(avgFuel.toFixed(2)),
  };
}

export function computeVoyagePlan(
  originPortId: string,
  destinationPortId: string,
  ship: PlayerShip,
  weatherCells: WeatherCell[],
  customPorts?: PortCity[],
  customRigs?: OilRig[],
  customFuelStations?: FuelStation[]
) {
  const { waypoints, distanceNm, hasPirateRisk } = findSeaRoute(
    originPortId,
    destinationPortId,
    customPorts,
    customRigs,
    customFuelStations
  );
  const weather = evaluateRouteWeather(waypoints, weatherCells);
  const effectiveSpeed = getShipSpeedKnots(ship) * weather.speedMultiplier;

  // Shortened voyage times (~1.6x faster): short hops ~0.3–1.6h, transoceanic routes cap at 24.0h
  const rawHours = distanceNm / (effectiveSpeed * 19.5);
  const durationHours = Number(Math.min(24, Math.max(0.25, rawHours)).toFixed(2));
  const fuelLiters = Number(
    (distanceNm * getShipFuelPerNm(ship) * weather.fuelMultiplier).toFixed(1)
  );
  const spec = SHIP_CLASSES[ship.classId];
  const withinShipRange = durationHours <= spec.maxVoyageHours;
  const longVoyageEventsEnabled = durationHours > 3.0;

  return {
    waypoints,
    distanceNm,
    durationHours,
    fuelLiters,
    weather,
    hasPirateRisk,
    withinShipRange,
    longVoyageEventsEnabled,
    maxShipHours: spec.maxVoyageHours,
  };
}

/**
 * Berekent een nieuwe route vanaf een willekeurige open-water positie (bij koerswijziging of tussenstop).
 */
export function computeReroutePlan(
  fromLon: number,
  fromLat: number,
  destinationPortId: string,
  ship: PlayerShip,
  weatherCells: WeatherCell[],
  customPorts?: PortCity[],
  customRigs?: OilRig[],
  customFuelStations?: FuelStation[]
) {
  const destCoords = getNodeCoords(
    destinationPortId,
    customPorts,
    customRigs,
    customFuelStations
  );
  const { waypoints, distanceNm } = computeWaterRoute(
    fromLon,
    fromLat,
    destCoords.lon,
    destCoords.lat
  );
  const destLoc = getLocationById(
    destinationPortId,
    customPorts,
    customRigs,
    customFuelStations
  );
  const passesPirateCorridor = waypoints.some(([lon, lat]) => {
    if (lon >= 36 && lon <= 54 && lat >= 9 && lat <= 24) return true;
    if (lon >= -4 && lon <= 10 && lat >= -2 && lat <= 8) return true;
    if (lon >= 98 && lon <= 105 && lat >= 0 && lat <= 6) return true;
    return false;
  });
  const hasPirateRisk = passesPirateCorridor || Boolean(destLoc?.pirateRiskZone);
  const weather = evaluateRouteWeather(waypoints, weatherCells);
  const effectiveSpeed = getShipSpeedKnots(ship) * weather.speedMultiplier;
  const rawHours = distanceNm / (effectiveSpeed * 19.5);
  const durationHours = Number(Math.min(24, Math.max(0.15, rawHours)).toFixed(2));
  const fuelLiters = Number(
    (distanceNm * getShipFuelPerNm(ship) * weather.fuelMultiplier).toFixed(1)
  );
  const spec = SHIP_CLASSES[ship.classId];
  const withinShipRange = durationHours <= spec.maxVoyageHours;
  const longVoyageEventsEnabled = durationHours > 3.0;

  return {
    waypoints,
    distanceNm,
    durationHours,
    fuelLiters,
    weather,
    hasPirateRisk,
    withinShipRange,
    longVoyageEventsEnabled,
    maxShipHours: spec.maxVoyageHours,
  };
}

export interface CargoOffer {
  id: string;
  cargoName: string;
  category: string;
  containers: number;
  payoutPerContainer: number;
  totalPayout: number;
  buyPricePerContainer?: number;
  goodId?: string;
  supplyLevel?: number;
  demandLevel?: number;
  originStatus?: MarketStatus;
  destStatus?: MarketStatus;
  trend?: MarketTrend;
  deltaPct?: number;
  marginPerContainer?: number;
  marketDayKey?: string;
}

export function generateCargoOffers(
  originPortId: string,
  destinationPortId: string,
  distanceNm: number,
  customDayKey?: string
): CargoOffer[] {
  if (originPortId === destinationPortId || distanceNm <= 0) return [];
  const dayKey = customDayKey || getGameDayKey(1);
  const originPort = getPortById(originPortId);
  const destPort = getPortById(destinationPortId);
  const originRef = {
    id: originPortId,
    name: originPort?.name || originPortId,
    lon: originPort?.lon || 0,
    lat: originPort?.lat || 0,
    isSmallPort: Boolean(originPort?.isSmallPort),
  };
  const destRef = {
    id: destinationPortId,
    name: destPort?.name || destinationPortId,
    lon: destPort?.lon || 0,
    lat: destPort?.lat || 0,
    isSmallPort: Boolean(destPort?.isSmallPort),
  };

  const offers: CargoOffer[] = TRADE_GOODS.map((good) => {
    const originQ = getPortGoodQuote(originRef, good.id, dayKey);
    const destQ = getPortGoodQuote(destRef, good.id, dayKey);
    const buyPricePerContainer = originQ.buyPrice;
    const payoutPerContainer = destQ.sellPrice;
    const marginPerContainer = payoutPerContainer - buyPricePerContainer;
    const containers = originQ.availableContainers;

    return {
      id: `${dayKey}-${originPortId}-${destinationPortId}-${good.id}`,
      cargoName: good.name,
      category: good.category,
      containers,
      buyPricePerContainer,
      payoutPerContainer,
      totalPayout: containers * payoutPerContainer,
      goodId: good.id,
      supplyLevel: originQ.supply,
      demandLevel: destQ.demand,
      originStatus: originQ.status,
      destStatus: destQ.status,
      trend: destQ.trend,
      deltaPct: destQ.deltaPct,
      marginPerContainer,
      marketDayKey: dayKey,
    };
  });

  // Beste vraag & aanbod kansen bovenaan
  return offers
    .sort((a, b) => (b.marginPerContainer ?? 0) - (a.marginPerContainer ?? 0))
    .slice(0, 6);
}

const FOOD_CATALOG: { name: string; baseRate: number; containers: number }[] = [
  { name: 'Verse Voedselpakketten', baseRate: 620, containers: 15 },
  { name: 'Drinkwater & Rantsoenen', baseRate: 560, containers: 25 },
  { name: 'Diepvriesvlees & Zuivel', baseRate: 690, containers: 40 },
  { name: 'Houdbare Proviand Bulk', baseRate: 590, containers: 60 },
];

export function getFoodSupplyOffers(
  originPortId: string,
  destRig: OilRig,
  distanceNm: number,
  remainingFood: number
): CargoOffer[] {
  if (destRig.isCustom || remainingFood <= 0 || distanceNm <= 0) return [];
  const distMultiplier = 0.85 + Math.min(1.6, distanceNm / 3200);
  const offers: CargoOffer[] = [];
  for (let i = 0; i < FOOD_CATALOG.length; i++) {
    const item = FOOD_CATALOG[i];
    const containers = Math.min(remainingFood, item.containers);
    if (containers <= 0) continue;
    const payoutPerContainer = Math.round(item.baseRate * distMultiplier);
    offers.push({
      id: `food-${originPortId}-${destRig.id}-${i}`,
      cargoName: item.name,
      category: 'Voedselmiddelen',
      containers,
      payoutPerContainer,
      totalPayout: containers * payoutPerContainer,
    });
  }
  return offers;
}

const OIL_CATALOG: { name: string; baseResaleRate: number; containers: number }[] = [
  { name: 'Ruwe Brent Olie (Vat)', baseResaleRate: 580, containers: 15 },
  { name: 'Ruwe Zee-Olie Bulk', baseResaleRate: 620, containers: 35 },
  { name: 'Raffinage-ready Ruwe Olie', baseResaleRate: 670, containers: 65 },
  { name: 'Supertanker Ruwe Olie Partij', baseResaleRate: 710, containers: 120 },
];

export function getOilTradeOffers(
  originRig: OilRig,
  destPortId: string,
  distanceNm: number
): CargoOffer[] {
  if (!originRig.isCustom || distanceNm <= 0) return [];
  const distMultiplier = 0.92 + Math.min(1.4, distanceNm / 3500);
  return OIL_CATALOG.map((item, i) => {
    const payoutPerContainer = Math.round(item.baseResaleRate * distMultiplier);
    return {
      id: `oil-${originRig.id}-${destPortId}-${i}`,
      cargoName: item.name,
      category: 'Ruwe Olie',
      containers: item.containers,
      payoutPerContainer,
      buyPricePerContainer: OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER,
      totalPayout: item.containers * payoutPerContainer,
    };
  });
}

export function interpolateShipPosition(
  waypoints: [number, number][],
  progress: number
): { lon: number; lat: number; headingDeg: number } {
  if (waypoints.length === 0) return { lon: 4.48, lat: 51.92, headingDeg: 0 };
  if (waypoints.length === 1) return { lon: waypoints[0][0], lat: waypoints[0][1], headingDeg: 0 };

  const clamped = Math.max(0, Math.min(1, progress));
  const segLengths: number[] = [];
  let total = 0;

  for (let i = 0; i < waypoints.length - 1; i++) {
    const [lon1, lat1] = waypoints[i];
    const [lon2, lat2] = waypoints[i + 1];
    let dLon = lon2 - lon1;
    if (dLon > 180) dLon -= 360;
    if (dLon < -180) dLon += 360;
    const len = Math.hypot(dLon, lat2 - lat1);
    segLengths.push(len);
    total += len;
  }

  if (total === 0) return { lon: waypoints[0][0], lat: waypoints[0][1], headingDeg: 0 };
  let target = clamped * total;

  for (let i = 0; i < segLengths.length; i++) {
    const len = segLengths[i];
    if (target <= len || i === segLengths.length - 1) {
      const t = len === 0 ? 0 : target / len;
      const [lon1, lat1] = waypoints[i];
      const [lon2, lat2] = waypoints[i + 1];
      let dLon = lon2 - lon1;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      let lon = lon1 + dLon * t;
      if (lon > 180) lon -= 360;
      if (lon < -180) lon += 360;
      const lat = lat1 + (lat2 - lat1) * t;
      const headingDeg = (Math.atan2(dLon, lat2 - lat1) * 180) / Math.PI;
      return { lon, lat, headingDeg };
    }
    target -= len;
  }

  const last = waypoints[waypoints.length - 1];
  return { lon: last[0], lat: last[1], headingDeg: 0 };
}

export function createStarterShip(
  id: string,
  name = 'MS Noordzee',
  portId: string | null = null
): PlayerShip {
  return {
    id,
    name,
    classId: 'coaster',
    currentPortId: portId,
    fuelLiters: SHIP_CLASSES.coaster.fuelCapacityLiters,
    hullIntegrity: 100,
    upgrades: {
      containers: 0,
      engine: 0,
      speed: 0,
      security: 0,
      onboardCranes: 0,
      engineTier: 1,
    },
    securityZones: {
      bow: 0,
      port: 1,
      starboard: 0,
      bridge: 1,
      stern: 0,
    },
    voyage: null,
    refuelDivert: null,
    activity: 'idle',
    activityProgress: 0,
    activityDurationHours: 0.1,
    assignedStationId: null,
    inLigplaats: false,
    pendingVoyage: null,
    cargoHold: {},
    contractCargo: {},
    totalVoyages: 0,
    totalProfit: 0,
  };
}

export function createInitialCompanyState(companyName: string): CompanyState {
  return {
    companyName,
    balance: 260000,
    reputation: 10,
    timeScale: 1, // Fixed 1x Real-Time speed
    ports: {},
    customPorts: [],
    customRigs: [],
    customFuelStations: [],
    fuelBoats: [],
    rigFoodTracker: {},
    ownedRefuelStations: {},
    standplaatsen: {
      small: 1,
      medium: 0,
      large: 0,
    },
    ships: [createStarterShip('ship-starter-1', 'MS Zuiderzee', PORTS[0]?.id ?? null)],
    activeEvents: [],
    logs: [
      {
        id: 'log-init',
        timestampMs: Date.now(),
        type: 'voyage',
        message: `${companyName} opgericht met 1 Kleine Standplaats en 1 Kustvaarder (5/20 containers · ${SHIP_CLASSES.coaster.fuelCapacityLiters.toLocaleString('nl-NL')} L) in Rotterdam.`,
      },
    ],
    totalEarnings: 0,
    totalContainersDelivered: 0,
    piratesRepelled: 0,
    xp: 0,
    simElapsedHours: 0,
    lastTickMs: Date.now(),
  };
}

export function formatEur(amount: number): string {
  return new Intl.NumberFormat('nl-NL', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatEurDecimal(amount: number): string {
  return new Intl.NumberFormat('nl-NL', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDurationHours(hours: number): string {
  const totalMinutes = Math.round(Math.max(0, hours) * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}u`;
  return `${h}u ${m}m`;
}

export function formatDurationDays(hours: number): string {
  const safeHours = Math.max(0, Number.isFinite(hours) ? hours : 0);
  const days = safeHours / 24;
  return `${days.toLocaleString('nl-NL', {
    minimumFractionDigits: days < 1 ? 2 : 1,
    maximumFractionDigits: days < 1 ? 2 : 1,
  })} ${Math.abs(days - 1) < 0.05 ? 'dag' : 'dagen'}`;
}
