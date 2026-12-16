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

export type UpgradeType = 'containers' | 'engine' | 'speed' | 'security';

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
}

export type SecurityAllocation = Record<ShipZoneId, number>;

export interface CargoBatch {
  id: string;
  cargoName: string;
  category: string;
  containers: number;
  payoutTotal: number;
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
  loadingFeePaid?: number;
  eventChecked: boolean;
  eventTriggered: boolean;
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
  builtAtMs: number;
}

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
  pendingVoyage: ActiveVoyage | null;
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
  ownedRefuelStations: Record<string, boolean>;
  standplaatsen: StandplaatsenPool;
  ships: PlayerShip[];
  activeEvents: ActiveMaritimeEvent[];
  logs: LogEntry[];
  totalEarnings: number;
  totalContainersDelivered: number;
  piratesRepelled: number;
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

export const SHIP_CLASSES: Record<ShipClassId, ShipClassSpec> = {
  coaster: {
    id: 'coaster',
    name: 'Kustvaarder',
    subtitle: 'Klein vrachtschip (max 20 containers · 60 L brandstof)',
    price: 120000,
    baseContainers: 5,
    maxContainers: 20,
    slotBaseCost: 2800,
    maxUpgradeLevel: 6,
    baseSpeedKnots: 14,
    fuelCapacityLiters: 60,
    fuelPerNm: 0.058,
    maxVoyageHours: 6,
    baseSecurityGuards: 2,
    color: '#2DD4BF',
  },
  handimax: {
    id: 'handimax',
    name: 'Handimax Vrachtschip',
    subtitle: 'Normaal vrachtschip (max 80 containers · 230 L brandstof)',
    price: 380000,
    baseContainers: 20,
    maxContainers: 80,
    slotBaseCost: 3400,
    maxUpgradeLevel: 6,
    baseSpeedKnots: 17,
    fuelCapacityLiters: 230,
    fuelPerNm: 0.072,
    maxVoyageHours: 16,
    baseSecurityGuards: 3,
    color: '#38BDF8',
  },
  panamax: {
    id: 'panamax',
    name: 'Panamax Containerreus',
    subtitle: 'Groot vrachtschip (max 160 containers · 1000 L brandstof)',
    price: 950000,
    baseContainers: 50,
    maxContainers: 160,
    slotBaseCost: 4800,
    maxUpgradeLevel: 6,
    baseSpeedKnots: 21,
    fuelCapacityLiters: 1000,
    fuelPerNm: 0.095,
    maxVoyageHours: 26,
    baseSecurityGuards: 4,
    color: '#F59E0B',
  },
  ulcv: {
    id: 'ulcv',
    name: 'ULCV Vlaggenschip',
    subtitle: 'Groot vrachtschip (max 160 containers · 1000 L · tot 36u)',
    price: 2400000,
    baseContainers: 80,
    maxContainers: 160,
    slotBaseCost: 5600,
    maxUpgradeLevel: 6,
    baseSpeedKnots: 24,
    fuelCapacityLiters: 1000,
    fuelPerNm: 0.105,
    maxVoyageHours: 36,
    baseSecurityGuards: 6,
    color: '#FB7185',
  },
};

export const MAP_REFUEL_PRICE_PER_LITER = 3.0;
export const OWNED_REFUEL_DISCOUNT_RATIO = 0.2;
export const OWNED_REFUEL_PRICE_PER_LITER = Number(
  (MAP_REFUEL_PRICE_PER_LITER * OWNED_REFUEL_DISCOUNT_RATIO).toFixed(2)
); // €0,60 per liter (20% van €3,00)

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
    label: 'Kleine standplaats',
    pluralLabel: 'Kleine standplaatsen',
    cost: 25000,
    description: 'Geeft plek aan 1 klein vrachtschip (vrij bruikbaar door elk klein schip).',
  },
  medium: {
    size: 'medium',
    label: 'Gemiddelde standplaats',
    pluralLabel: 'Gemiddelde standplaatsen',
    cost: 65000,
    description: 'Geeft plek aan 1 normaal vrachtschip (vrij bruikbaar door elk normaal schip).',
  },
  large: {
    size: 'large',
    label: 'Grote standplaats',
    pluralLabel: 'Grote standplaatsen',
    cost: 140000,
    description: 'Geeft plek aan 1 groot vrachtschip (vrij bruikbaar door elk groot schip).',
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

export function hasFreeStandplaats(company: CompanyState, classId: ShipClassId): boolean {
  const size = shipClassToSize(classId);
  const counts = getFleetSizeCounts(company.ships);
  const limit = company.standplaatsen?.[size] ?? 0;
  return counts[size] < limit;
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

export function computeStationWorkHours(containers: number, cranes: number): number {
  const safeContainers = Math.max(1, Math.ceil(containers));
  const safeCranes = Math.max(1, Math.floor(cranes));
  // 1 container duurt 1 minuut per kraan -> ceil(containers / kranen) minuten
  const minutes = Math.max(1, Math.ceil(safeContainers / safeCranes));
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
      (s.activity === 'loading' || s.activity === 'unloading')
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

  return {
    totalUsed: activeAtPort.length,
    totalBought: stations.length,
    maxPossible: PORT_TIER_SPECS[builtPort.tier].maxStations,
    largeCount,
    totalCranes,
    requiredStaff: getRequiredPortStaff(builtPort),
    queuedCount: queuedAtPort.length,
    activeShips: activeAtPort,
    queuedShips: queuedAtPort,
    stationOccupants,
  };
}

export const PORTS: PortCity[] = [
  {
    id: 'rotterdam',
    name: 'Rotterdam',
    country: 'Nederland',
    region: 'Noord-Europa',
    lon: 4.48,
    lat: 51.92,
    baseFuelPrice: 520,
    portFee: 1400,
    pirateRiskZone: false,
    description: 'Grootste diepzeehaven van Europa en thuishaven van Vrachtline.',
  },
  {
    id: 'london',
    name: 'Londen (Gateway)',
    country: 'Verenigd Koninkrijk',
    region: 'Noord-Europa',
    lon: 0.45,
    lat: 51.50,
    baseFuelPrice: 545,
    portFee: 1300,
    pirateRiskZone: false,
    description: 'Belangrijke Thames-terminal voor snelle Noordzee-ladingen.',
  },
  {
    id: 'hamburg',
    name: 'Hamburg',
    country: 'Duitsland',
    region: 'Noord-Europa',
    lon: 9.99,
    lat: 53.55,
    baseFuelPrice: 530,
    portFee: 1350,
    pirateRiskZone: false,
    description: 'Centraal knooppunt voor Duitse industrie en Baltische doorvoer.',
  },
  {
    id: 'algeciras',
    name: 'Algeciras',
    country: 'Spanje',
    region: 'Middellandse Zee',
    lon: -5.45,
    lat: 36.13,
    baseFuelPrice: 505,
    portFee: 1200,
    pirateRiskZone: false,
    description: 'Strategische poort aan de Straat van Gibraltar.',
  },
  {
    id: 'portsaid',
    name: 'Port Said (Suez)',
    country: 'Egypte',
    region: 'Midden-Oosten',
    lon: 32.30,
    lat: 31.26,
    baseFuelPrice: 490,
    portFee: 2100,
    pirateRiskZone: false,
    description: 'Noordelijke toegangspoort tot het Suezkanaal.',
  },
  {
    id: 'dubai',
    name: 'Dubai (Jebel Ali)',
    country: 'VAE',
    region: 'Midden-Oosten',
    lon: 55.06,
    lat: 25.01,
    baseFuelPrice: 430,
    portFee: 1900,
    pirateRiskZone: true,
    description: 'Goedkope bunkerbrandstof nabij drukke vaarroutes met verhoogd risico.',
  },
  {
    id: 'mumbai',
    name: 'Mumbai',
    country: 'India',
    region: 'Zuid-Azië',
    lon: 72.88,
    lat: 19.07,
    baseFuelPrice: 510,
    portFee: 1600,
    pirateRiskZone: true,
    description: 'Bruisende Indiase handelshaven voor textiel, chemie en machines.',
  },
  {
    id: 'singapore',
    name: 'Singapore',
    country: 'Singapore',
    region: 'Zuidoost-Azië',
    lon: 103.82,
    lat: 1.29,
    baseFuelPrice: 475,
    portFee: 2000,
    pirateRiskZone: true,
    description: 'Drukste overslaghaven ter wereld aan de Straat van Malakka.',
  },
  {
    id: 'shanghai',
    name: 'Shanghai',
    country: 'China',
    region: 'Oost-Azië',
    lon: 121.47,
    lat: 31.23,
    baseFuelPrice: 515,
    portFee: 2200,
    pirateRiskZone: false,
    description: 'Gigantische containerterminal voor hoogwaardige elektronica en goederen.',
  },
  {
    id: 'tokyo',
    name: 'Tokio',
    country: 'Japan',
    region: 'Oost-Azië',
    lon: 139.77,
    lat: 35.65,
    baseFuelPrice: 570,
    portFee: 2100,
    pirateRiskZone: false,
    description: 'Precisie-industrie en trans-Pacifische verbinding naar Amerika.',
  },
  {
    id: 'sydney',
    name: 'Sydney',
    country: 'Australië',
    region: 'Oceanië',
    lon: 151.21,
    lat: -33.87,
    baseFuelPrice: 590,
    portFee: 1950,
    pirateRiskZone: false,
    description: 'Zuidelijke Pacific-haven voor grondstoffen en hoogwaardige import.',
  },
  {
    id: 'capetown',
    name: 'Kaapstad',
    country: 'Zuid-Afrika',
    region: 'Afrika',
    lon: 18.42,
    lat: -33.92,
    baseFuelPrice: 555,
    portFee: 1500,
    pirateRiskZone: true,
    description: 'Cruciale tussenstop rond Kaap de Goede Hoop.',
  },
  {
    id: 'newyork',
    name: 'New York',
    country: 'Verenigde Staten',
    region: 'Noord-Amerika',
    lon: -74.01,
    lat: 40.71,
    baseFuelPrice: 540,
    portFee: 2300,
    pirateRiskZone: false,
    description: 'Trans-Atlantische metropool met hoge vrachtopbrengsten.',
  },
  {
    id: 'santos',
    name: 'Santos',
    country: 'Brazilië',
    region: 'Zuid-Amerika',
    lon: -46.33,
    lat: -23.96,
    baseFuelPrice: 530,
    portFee: 1650,
    pirateRiskZone: false,
    description: 'Grootste haven van Zuid-Amerika voor koffie, soja en industrie.',
  },
  {
    id: 'panama',
    name: 'Panama-Stad',
    country: 'Panama',
    region: 'Centraal-Amerika',
    lon: -79.52,
    lat: 8.98,
    baseFuelPrice: 495,
    portFee: 2400,
    pirateRiskZone: false,
    description: 'Verbinding tussen de Atlantische en Stille Oceaan.',
  },
  {
    id: 'losangeles',
    name: 'Los Angeles',
    country: 'Verenigde Staten',
    region: 'Noord-Amerika West',
    lon: -118.24,
    lat: 33.74,
    baseFuelPrice: 560,
    portFee: 2250,
    pirateRiskZone: false,
    description: 'Poort aan de Amerikaanse westkust voor Aziatische containerlijnen.',
  },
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
  // North Europe
  ['rotterdam', 'wp_north_sea'],
  ['london', 'wp_north_sea'],
  ['hamburg', 'wp_north_sea'],
  ['rotterdam', 'london'],
  ['rotterdam', 'hamburg'],
  ['wp_north_sea', 'wp_channel'],
  ['wp_channel', 'wp_biscay'],
  ['wp_biscay', 'wp_gibraltar'],
  ['wp_gibraltar', 'algeciras'],
  // Mediterranean & Suez
  ['algeciras', 'wp_med_central'],
  ['wp_med_central', 'portsaid'],
  ['portsaid', 'wp_red_sea'],
  ['wp_red_sea', 'wp_aden'],
  ['wp_aden', 'dubai'],
  ['wp_aden', 'wp_arabian_sea'],
  ['dubai', 'wp_arabian_sea'],
  ['wp_arabian_sea', 'mumbai'],
  ['mumbai', 'wp_indian_ocean'],
  ['wp_arabian_sea', 'wp_indian_ocean'],
  ['wp_indian_ocean', 'wp_malacca'],
  ['wp_malacca', 'singapore'],
  // East & Southeast Asia + Oceania
  ['singapore', 'wp_south_china'],
  ['singapore', 'wp_java_sea'],
  ['wp_south_china', 'shanghai'],
  ['wp_south_china', 'wp_east_china'],
  ['shanghai', 'wp_east_china'],
  ['wp_east_china', 'tokyo'],
  ['wp_java_sea', 'wp_coral_sea'],
  ['wp_coral_sea', 'sydney'],
  ['tokyo', 'wp_coral_sea'],
  // Atlantic & Africa
  ['wp_channel', 'wp_north_atlantic'],
  ['wp_biscay', 'wp_cape_verde'],
  ['algeciras', 'wp_cape_verde'],
  ['wp_north_atlantic', 'newyork'],
  ['wp_north_atlantic', 'wp_cape_verde'],
  ['wp_north_atlantic', 'wp_caribbean'],
  ['newyork', 'wp_caribbean'],
  ['wp_caribbean', 'panama'],
  ['wp_cape_verde', 'wp_caribbean'],
  ['wp_cape_verde', 'wp_guinea'],
  ['wp_cape_verde', 'wp_south_atlantic'],
  ['wp_caribbean', 'wp_south_atlantic'],
  ['wp_south_atlantic', 'santos'],
  ['wp_guinea', 'wp_cape_good_hope'],
  ['wp_south_atlantic', 'wp_cape_good_hope'],
  ['santos', 'wp_cape_good_hope'],
  ['wp_cape_good_hope', 'capetown'],
  ['capetown', 'wp_indian_south'],
  ['wp_cape_good_hope', 'wp_indian_south'],
  ['wp_indian_south', 'wp_indian_ocean'],
  ['wp_indian_south', 'wp_java_sea'],
  ['wp_indian_south', 'wp_aden'],
  // Pacific (with antimeridian wrapping between wp_pacific_west & wp_pacific_east)
  ['panama', 'wp_panama_pacific'],
  ['wp_panama_pacific', 'losangeles'],
  ['wp_panama_pacific', 'wp_pacific_south'],
  ['losangeles', 'wp_pacific_east'],
  ['wp_pacific_east', 'wp_pacific_west'],
  ['wp_pacific_west', 'tokyo'],
  ['wp_pacific_west', 'wp_east_china'],
  ['wp_pacific_south', 'sydney'],
  ['wp_pacific_south', 'wp_pacific_east'],
];

export const INITIAL_WEATHER_CELLS: WeatherCell[] = [
  {
    id: 'wx_natl',
    name: 'Noord-Atlantische Depressie',
    type: 'storm',
    lon: -34,
    lat: 44,
    radiusDeg: 14,
    driftLonPerHour: 0.9,
    driftLatPerHour: 0.15,
  },
  {
    id: 'wx_passaat',
    name: 'Atlantische Passaatwind',
    type: 'tailwind',
    lon: -42,
    lat: 20,
    radiusDeg: 16,
    driftLonPerHour: -0.6,
    driftLatPerHour: -0.1,
  },
  {
    id: 'wx_northsea',
    name: 'Noordzeemist',
    type: 'fog',
    lon: 2,
    lat: 53,
    radiusDeg: 7,
    driftLonPerHour: 0.4,
    driftLatPerHour: -0.05,
  },
  {
    id: 'wx_monsoon',
    name: 'Indische Moesson',
    type: 'tailwind',
    lon: 74,
    lat: 8,
    radiusDeg: 15,
    driftLonPerHour: 0.5,
    driftLatPerHour: 0.2,
  },
  {
    id: 'wx_typhoon',
    name: 'Zuid-Chinese Taifoen',
    type: 'typhoon',
    lon: 124,
    lat: 21,
    radiusDeg: 12,
    driftLonPerHour: -0.4,
    driftLatPerHour: 0.35,
  },
  {
    id: 'wx_roaring',
    name: 'Kaapstorm (Roaring Forties)',
    type: 'storm',
    lon: 22,
    lat: -37,
    radiusDeg: 13,
    driftLonPerHour: 1.1,
    driftLatPerHour: 0.05,
  },
  {
    id: 'wx_pacific',
    name: 'Pacifische Straalstroom',
    type: 'tailwind',
    lon: -155,
    lat: 30,
    radiusDeg: 18,
    driftLonPerHour: 0.8,
    driftLatPerHour: -0.1,
  },
];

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

function getNodeCoords(nodeId: string, customPorts?: PortCity[]): { lon: number; lat: number } {
  const port = getPortById(nodeId, customPorts);
  if (port) return { lon: port.lon, lat: port.lat };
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
  customPorts?: PortCity[]
): { waypoints: [number, number][]; distanceNm: number; hasPirateRisk: boolean } {
  if (originPortId === destinationPortId) {
    const c = getNodeCoords(originPortId, customPorts);
    return { waypoints: [[c.lon, c.lat]], distanceNm: 0, hasPirateRisk: false };
  }

  // Build dynamic adjacency if custom coastal ports are present
  const adj: Record<string, { to: string; dist: number }[]> =
    customPorts && customPorts.length > 0
      ? Object.fromEntries(Object.entries(ADJACENCY).map(([k, v]) => [k, [...v]]))
      : ADJACENCY;

  if (customPorts && customPorts.length > 0) {
    for (const cp of customPorts) {
      if (!adj[cp.id]) adj[cp.id] = [];
      const nearestWaypoints = SEA_WAYPOINTS.map((wp) => ({
        id: wp.id,
        dist: haversineNm(cp.lon, cp.lat, wp.lon, wp.lat),
      }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 2);

      for (const nw of nearestWaypoints) {
        adj[cp.id].push({ to: nw.id, dist: nw.dist });
        if (!adj[nw.id]) adj[nw.id] = [];
        adj[nw.id].push({ to: cp.id, dist: nw.dist });
      }
      // Also allow short coastal hops to nearby ports within 450 nm
      for (const p of PORTS) {
        const d = haversineNm(cp.lon, cp.lat, p.lon, p.lat);
        if (d < 450) {
          adj[cp.id].push({ to: p.id, dist: d });
          adj[p.id].push({ to: cp.id, dist: d });
        }
      }
    }
  }

  const distMap: Record<string, number> = {};
  const prevMap: Record<string, string | null> = {};
  const visited = new Set<string>();
  const queue: string[] = [];

  for (const p of getAllPorts(customPorts)) {
    distMap[p.id] = Infinity;
    prevMap[p.id] = null;
  }
  for (const w of SEA_WAYPOINTS) {
    distMap[w.id] = Infinity;
    prevMap[w.id] = null;
  }

  distMap[originPortId] = 0;
  queue.push(originPortId);

  while (queue.length > 0) {
    queue.sort((a, b) => (distMap[a] ?? Infinity) - (distMap[b] ?? Infinity));
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    if (current === destinationPortId) break;

    for (const edge of adj[current] || []) {
      const alt = distMap[current] + edge.dist;
      if (alt < (distMap[edge.to] ?? Infinity)) {
        distMap[edge.to] = alt;
        prevMap[edge.to] = current;
        queue.push(edge.to);
      }
    }
  }

  const pathIds: string[] = [];
  let step: string | null = destinationPortId;
  while (step) {
    pathIds.unshift(step);
    step = prevMap[step] ?? null;
  }

  if (pathIds.length < 2 || pathIds[0] !== originPortId) {
    const c1 = getNodeCoords(originPortId, customPorts);
    const c2 = getNodeCoords(destinationPortId, customPorts);
    return {
      waypoints: [
        [c1.lon, c1.lat],
        [c2.lon, c2.lat],
      ],
      distanceNm: Math.round(haversineNm(c1.lon, c1.lat, c2.lon, c2.lat)),
      hasPirateRisk: false,
    };
  }

  const waypoints: [number, number][] = pathIds.map((id) => {
    const c = getNodeCoords(id, customPorts);
    return [c.lon, c.lat];
  });

  const hasPirateRisk = pathIds.some((id) => {
    const wp = SEA_WAYPOINTS.find((w) => w.id === id);
    const port = getPortById(id, customPorts);
    return (wp && (wp.pirateRisk ?? 0) > 0.3) || Boolean(port?.pirateRiskZone);
  });

  return {
    waypoints,
    distanceNm: Math.round(distMap[destinationPortId]),
    hasPirateRisk,
  };
}

export function getShipMaxContainers(ship: PlayerShip): number {
  const spec = SHIP_CLASSES[ship.classId];
  return Math.min(spec.maxContainers, spec.baseContainers + ship.upgrades.containers);
}

export function getShipSpeedKnots(ship: PlayerShip): number {
  const spec = SHIP_CLASSES[ship.classId];
  return Number((spec.baseSpeedKnots + ship.upgrades.speed * 1.5).toFixed(1));
}

export function getShipTankCapacity(ship: PlayerShip): number {
  return SHIP_CLASSES[ship.classId].fuelCapacityLiters;
}

export function getShipFuelPerNm(ship: PlayerShip): number {
  const spec = SHIP_CLASSES[ship.classId];
  const reduction = Math.pow(0.92, ship.upgrades.engine);
  return spec.fuelPerNm * reduction;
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

export function getUpgradeCost(ship: PlayerShip, type: UpgradeType): number {
  if (type === 'containers') {
    return getContainerSlotCost(ship, 0);
  }
  const spec = SHIP_CLASSES[ship.classId];
  const lvl = ship.upgrades[type];
  const baseFactor = spec.price * 0.14;
  return Math.round(baseFactor * Math.pow(1.42, lvl));
}

export const OFFSHORE_REFUEL_STATIONS: RefuelStation[] = [
  {
    id: 'wp_gibraltar',
    name: 'Zee-Tankstation Gibraltar',
    kind: 'offshore',
    region: 'Middellandse Zee',
    lon: -5.8,
    lat: 35.9,
    buyCost: 22000,
  },
  {
    id: 'wp_aden',
    name: 'Zee-Tankstation Golf van Aden',
    kind: 'offshore',
    region: 'Midden-Oosten',
    lon: 48.0,
    lat: 12.2,
    buyCost: 28000,
  },
  {
    id: 'wp_malacca',
    name: 'Zee-Tankstation Straat van Malakka',
    kind: 'offshore',
    region: 'Zuidoost-Azië',
    lon: 100.2,
    lat: 3.2,
    buyCost: 30000,
  },
  {
    id: 'wp_cape_good_hope',
    name: 'Zee-Tankstation Kaap de Goede Hoop',
    kind: 'offshore',
    region: 'Afrika',
    lon: 18.4,
    lat: -35.8,
    buyCost: 28000,
  },
  {
    id: 'wp_north_atlantic',
    name: 'Zee-Tankstation Noord-Atlantisch',
    kind: 'offshore',
    region: 'Noord-Atlantische Oceaan',
    lon: -40.0,
    lat: 43.0,
    buyCost: 32000,
  },
  {
    id: 'wp_pacific_east',
    name: 'Zee-Tankstation Stille Oceaan',
    kind: 'offshore',
    region: 'Stille Oceaan',
    lon: -148.0,
    lat: 28.0,
    buyCost: 34000,
  },
];

export function getAllRefuelStations(): RefuelStation[] {
  const portStations: RefuelStation[] = PORTS.map((p) => ({
    id: p.id,
    name: `Refuel Station ${p.name}`,
    kind: 'port',
    region: p.region,
    lon: p.lon,
    lat: p.lat,
    buyCost: p.region === 'Noord-Europa' ? 18000 : 26000,
  }));
  return [...portStations, ...OFFSHORE_REFUEL_STATIONS];
}

export function getRefuelStationById(stationId: string): RefuelStation | undefined {
  return getAllRefuelStations().find((s) => s.id === stationId);
}

export function getRefuelPricePerLiter(
  stationId: string,
  ownedRefuelStations?: Record<string, boolean>
): number {
  return ownedRefuelStations && ownedRefuelStations[stationId]
    ? OWNED_REFUEL_PRICE_PER_LITER
    : MAP_REFUEL_PRICE_PER_LITER;
}

export function findNearestRefuelStation(
  lon: number,
  lat: number,
  ownedRefuelStations?: Record<string, boolean>
): { station: RefuelStation; distanceNm: number } {
  const all = getAllRefuelStations();
  let bestStation = all[0];
  let bestScore = Infinity;
  let bestDist = Infinity;

  for (const st of all) {
    const dist = haversineNm(lon, lat, st.lon, st.lat);
    const ownedBonus = ownedRefuelStations?.[st.id] ? 0.85 : 1.0;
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
  customPorts?: PortCity[]
) {
  const { waypoints, distanceNm, hasPirateRisk } = findSeaRoute(
    originPortId,
    destinationPortId,
    customPorts
  );
  const weather = evaluateRouteWeather(waypoints, weatherCells);
  const effectiveSpeed = getShipSpeedKnots(ship) * weather.speedMultiplier;

  // Scaled so short hops are ~0.7–2.5h and transoceanic routes cap strictly at 36.0h
  const rawHours = distanceNm / (effectiveSpeed * 12.2);
  const durationHours = Number(Math.min(36, Math.max(0.5, rawHours)).toFixed(2));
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
}

const CARGO_CATALOG: { name: string; category: string; baseRate: number }[] = [
  { name: 'Consumentenelektronica', category: 'Technologie', baseRate: 780 },
  { name: 'Auto-onderdelen', category: 'Industrie', baseRate: 640 },
  { name: 'Koffie & Cacao', category: 'Voeding', baseRate: 520 },
  { name: 'Medische Apparatuur', category: 'Gezondheidszorg', baseRate: 920 },
  { name: 'Landbouwmachines', category: 'Zwaar Materieel', baseRate: 710 },
  { name: 'Zonnepanelen & Accu’s', category: 'Energie', baseRate: 840 },
  { name: 'Textiel & Kleding', category: 'Retail', baseRate: 490 },
  { name: 'Chemische Grondstoffen', category: 'Chemie', baseRate: 690 },
];

export function generateCargoOffers(
  originPortId: string,
  destinationPortId: string,
  distanceNm: number
): CargoOffer[] {
  if (originPortId === destinationPortId || distanceNm <= 0) return [];
  const seedStr = `${originPortId}->${destinationPortId}`;
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) % 100000;
  }

  const distMultiplier = 0.72 + Math.min(2.6, distanceNm / 3000);
  const offers: CargoOffer[] = [];
  const count = 4;

  for (let i = 0; i < count; i++) {
    const item = CARGO_CATALOG[(seed + i * 3) % CARGO_CATALOG.length];
    const containers = [5, 12, 24, 55, 100][((seed + i) % 5)];
    const payoutPerContainer = Math.round(item.baseRate * distMultiplier * (0.9 + ((seed + i * 7) % 3) * 0.1));
    offers.push({
      id: `${originPortId}-${destinationPortId}-${i}`,
      cargoName: item.name,
      category: item.category,
      containers,
      payoutPerContainer,
      totalPayout: containers * payoutPerContainer,
    });
  }

  return offers;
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

export function createStarterShip(id: string, name = 'MS Noordzee'): PlayerShip {
  return {
    id,
    name,
    classId: 'coaster',
    currentPortId: 'rotterdam',
    fuelLiters: 60,
    hullIntegrity: 100,
    upgrades: {
      containers: 0,
      engine: 0,
      speed: 0,
      security: 0,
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
    pendingVoyage: null,
    totalVoyages: 0,
    totalProfit: 0,
  };
}

export function createInitialCompanyState(companyName: string): CompanyState {
  return {
    companyName,
    balance: 225000,
    reputation: 10,
    timeScale: 60, // Playable accelerated default (1 min = 1 hr), adjustable down to 1x Real-Time!
    ports: {
      rotterdam: createBuiltPort('rotterdam', 'small'),
    },
    customPorts: [],
    ownedRefuelStations: {},
    standplaatsen: {
      small: 1,
      medium: 0,
      large: 0,
    },
    ships: [createStarterShip('ship-starter-1', 'MS Zuiderzee')],
    activeEvents: [],
    logs: [
      {
        id: 'log-init',
        timestampMs: Date.now(),
        type: 'voyage',
        message: `${companyName} opgericht met 1 Kleine Standplaats, Kleine Haven Rotterdam en 1 Kustvaarder (5/20 containers · 60 L).`,
      },
    ],
    totalEarnings: 0,
    totalContainersDelivered: 0,
    piratesRepelled: 0,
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
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}u`;
  return `${h}u ${m}m`;
}
