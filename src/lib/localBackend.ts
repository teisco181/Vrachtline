import {
  applyDistanceSaleBonus,
  DISTANCE_SALE_BONUS_FULL_NM,
  getGameDayKey,
  getGameDayNumber,
  getPortGoodQuote,
  TRADE_GOODS,
} from '../shared/dailyMarket';
import {
  ActiveMaritimeEvent,
  canPortHandleShip,
  canStationServeSize,
  CompanyState,
  computePortCargoFees,
  computePortOccupancy,
  computeReroutePlan,
  computeStationWorkHours,
  computeVoyagePlan,
  createBuiltPort,
  createInitialCompanyState,
  createStarterShip,
  DEPTH_SPECS,
  findNearestRefuelStation,
  FUEL_BOAT_BUY_COST,
  FUEL_BOAT_CARGO_CAPACITY_LITERS,
  FUEL_BOAT_FILL_PRICE_PER_LITER,
  FUEL_BOAT_FUEL_PER_NM,
  FUEL_BOAT_MAX_RANGE_NM,
  FUEL_BOAT_MAX_SLOTS_PER_STATION,
  FUEL_BOAT_PROPULSION_CAPACITY_LITERS,
  FUEL_BOAT_REFUEL_PRICE_PER_LITER,
  FUEL_BOAT_SLOT_COST,
  FUEL_STATION_BUILD_COST,
  FuelBoat,
  FuelStation,
  getFuelBoatMissionMetrics,
  generateCargoOffers,
  getAllFuelStations,
  getAllOilRigs,
  getAllPorts,
  getContainerSlotsBatchCost,
  getCraneBuyCost,
  getFleetSizeCounts,
  getFoodSupplyOffers,
  getFuelStationById,
  getLocationById,
  getOilRigById,
  getOilTradeOffers,
  getPortBuildCost,
  getPortById,
  getPortUpgradeCost,
  getRefuelPricePerLiter,
  getRefuelStationById,
  getRemainingRigFoodQuota,
  getRequiredDepthForSize,
  getRequiredPortStaff,
  getShipContractCargoUsed,
  getShipFreeCargo,
  getShipMarketCargo,
  canUnlockSecondEngine,
  getSecondEngineCost,
  getShipEngineTier,
  getShipMaxContainers,
  getShipMaxOnboardCranes,
  getShipMaxUpgradeLevel,
  getShipOnboardCraneCost,
  getShipOnboardCranes,
  getShipSellValue,
  getShipSizeLabel,
  getShipTankCapacity,
  getShipTotalGuards,
  getShipUsedCargo,
  sanitizeCargoHold,
  getPortLigplaatsCounts,
  getPortLigplaatsen,
  getTotalCompanyLigplaatsen,
  getStationBuyCost,
  getStationUpgradeCost,
  getUpgradeCost,
  hasFreeLigplaatsAtPort,
  hasFreeStandplaats,
  haversineNm,
  INITIAL_WEATHER_CELLS,
  interpolateShipPosition,
  isFuelStationId,
  isShipParkedInStation,
  MAP_REFUEL_PRICE_PER_LITER,
  MAX_ROUTE_SCHEDULE_STOPS,
  OIL_RIG_BUILD_COST,
  OIL_RIG_FOOD_MAX_CONTAINERS,
  OIL_RIG_FOOD_RESET_HOURS,
  OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER,
  OilRig,
  OWNED_REFUEL_PRICE_PER_LITER,
  PartyFullState,
  PartyMemberSummary,
  PartyMode,
  PartySummary,
  PLAYER_COLORS,
  PlayerShip,
  PORT_FUEL_STATION_UPGRADE_COST,
  PORT_TIER_SPECS,
  PortCity,
  PortMarket,
  PORTS,
  PortStation,
  PortTier,
  PUBLIC_PORT_CRANES,
  ROUTE_SCHEDULE_STOP_FEE_EUR,
  SHIP_CLASSES,
  SMALL_PORT_CRANES,
  SHIP_ZONES,
  ShipClassId,
  shipClassToSize,
  ShipSizeCategory,
  ShipZoneId,
  STAFF_HIRE_PACK_COST,
  STAFF_HIRE_PACK_SIZE,
  STAFF_PER_CRANE,
  STAFF_PER_STATION,
  STANDPLAATS_SPECS,
  STATION_MAX_CRANES,
  UpgradeType,
  VoyageCargoMode,
  WeatherCell,
} from '../shared/maritime';
import {
  isPointCoastalLand,
  isPointOnOceanCoastline,
  isPointOnWater,
} from '../data/worldWaterCheck';

import { queueUpload, isSyncing, cloudLogout, cloudDelete, setActiveCloudPartyContext } from './cloud';
import {
  awardCompanyXp,
  estimateLegacyXp,
  getRankLockMessage,
  getShipClassUnlockKey,
  XP_REWARDS,
} from '../shared/ranks';
import {
  CONTRACT_INTERVAL_MS,
  MAX_ACTIVE_CONTRACTS,
  releaseContractsForShip,
  syncCompanyContracts,
} from '../shared/contracts';
import {
  ACHIEVEMENT_MAP,
  ACHIEVEMENTS,
  getAchievementSummary,
  isAchievementUnlocked,
} from '../shared/achievements';

const STORAGE_KEY = 'vrachtline_static_store_v1';

export interface JoinedCloudPartyEntry {
  code: string;
  name: string;
  mode: PartyMode;
  joinedAtMs: number;
  color?: string;
}

interface LocalUser {
  id: string;
  username: string;
  usernameLower: string;
  password: string;
  company: CompanyState;
  singleplayerBackup?: CompanyState | null;
  activePartyMode?: PartyMode | null;
  activePartyJoinedAtMs?: number;
  joinedParties?: JoinedCloudPartyEntry[];
  freshPartyCompanies?: Record<string, CompanyState>;
}

interface LocalParty {
  code: string;
  name: string;
  hostUserId: string;
  hostUsername: string;
  mode: PartyMode;
  timeScale: number;
  createdAtMs: number;
  chatLogs: {
    id: string;
    username: string;
    message: string;
    timestampMs: number;
  }[];
}

const LOCAL_ONE_TIME_RESET_EPOCH = 'reset-2026-12-24-all-v1';

interface LocalStore {
  resetEpoch?: string;
  users: Record<string, LocalUser>;
  parties: Record<string, LocalParty>;
  userPartyMap: Record<string, string>;
  weatherCells: WeatherCell[];
  activeUserId?: string | null;
}

const LEVEL_ORDER: Record<PortTier, number> = {
  small: 1,
  medium: 2,
  large: 3,
};

function grantXp(company: CompanyState, amount: number) {
  const res = awardCompanyXp(company, amount);
  if (res.leveledUp) {
    const bonusText =
      res.totalCashBonus > 0
        ? ` Beloning: +€${res.totalCashBonus.toLocaleString('nl-NL')}.`
        : '';
    const unlockText =
      res.unlockedLabels.length > 0
        ? ` Ontgrendeld: ${res.unlockedLabels.join(', ')}.`
        : '';
    const levelLabel =
      res.newRank.level - res.previousRank.level > 1
        ? `Rang ${res.previousRank.level} → Rang ${res.newRank.level}: ${res.newRank.title}`
        : `Rang ${res.newRank.level}: ${res.newRank.title}`;
    appendLog(
      company,
      'event',
      `Promotie! ${levelLabel} (${(company.xp || 0).toLocaleString('nl-NL')} XP)!${bonusText}${unlockText}`
    );
  }
}

function normalizeLocalCompany(company: CompanyState): CompanyState {
  if (!Array.isArray(company.customPorts)) company.customPorts = [];
  if (!Array.isArray(company.customRigs)) company.customRigs = [];
  if (!Array.isArray(company.customFuelStations)) company.customFuelStations = [];
  for (const fs of company.customFuelStations) {
    fs.fuelBoatSlots = Math.max(
      0,
      Math.min(FUEL_BOAT_MAX_SLOTS_PER_STATION, Math.floor(fs.fuelBoatSlots || 0))
    );
  }
  if (!Array.isArray(company.fuelBoats)) company.fuelBoats = [];
  company.fuelBoats = company.fuelBoats.filter((b) =>
    Boolean(b && typeof b.id === 'string' && company.customFuelStations.some((f) => f.id === b.stationId))
  );
  for (const b of company.fuelBoats) {
    b.propulsionFuelLiters = Math.max(
      0,
      Math.min(FUEL_BOAT_PROPULSION_CAPACITY_LITERS, Number(b.propulsionFuelLiters) || 0)
    );
    b.cargoFuelLiters = Math.max(
      0,
      Math.min(FUEL_BOAT_CARGO_CAPACITY_LITERS, Number(b.cargoFuelLiters) || 0)
    );
    if (!b.mission || typeof b.mission !== 'object') {
      b.mission = null;
    }
  }
  if (!company.rigFoodTracker || typeof company.rigFoodTracker !== 'object') {
    company.rigFoodTracker = {};
  }
  if (!company.ports || typeof company.ports !== 'object') company.ports = {};
  company.ownedRefuelStations = {};
  company.balance = Math.max(
    0,
    typeof company.balance === 'number' && Number.isFinite(company.balance)
      ? Number(company.balance.toFixed(2))
      : 0
  );
  company.simElapsedHours = Math.max(
    0,
    typeof company.simElapsedHours === 'number' && Number.isFinite(company.simElapsedHours)
      ? company.simElapsedHours
      : 0
  );
  if (typeof company.xp !== 'number' || !Number.isFinite(company.xp) || company.xp < 0) {
    company.xp = estimateLegacyXp(company);
  } else {
    company.xp = Math.floor(company.xp);
  }
  if (!Array.isArray(company.claimedAchievements)) {
    company.claimedAchievements = [];
  } else {
    company.claimedAchievements = company.claimedAchievements.filter(
      (id) => typeof id === 'string' && id in ACHIEVEMENT_MAP
    );
  }
  company.contractsCompleted = Math.max(0, Math.floor(company.contractsCompleted || 0));
  company.fuelBoatRefuels = Math.max(0, Math.floor(company.fuelBoatRefuels || 0));
  company.totalDistanceNm = Math.max(0, Math.round(company.totalDistanceNm || 0));
  if (!Array.isArray(company.visitedPorts)) {
    company.visitedPorts = [];
  } else {
    company.visitedPorts = Array.from(
      new Set(company.visitedPorts.filter((pid) => typeof pid === 'string' && pid.length > 0))
    );
  }
  for (const sh of company.ships || []) {
    if (sh?.currentPortId && !company.visitedPorts.includes(sh.currentPortId)) {
      company.visitedPorts.push(sh.currentPortId);
    }
  }
  company.ultraAnnouncementChoiceMade = Boolean(company.ultraAnnouncementChoiceMade);
  company.ultraAnnouncementBroadcasted = Boolean(company.ultraAnnouncementBroadcasted);
  if (!Array.isArray(company.seenUltraAnnouncementIds)) {
    company.seenUltraAnnouncementIds = [];
  } else {
    company.seenUltraAnnouncementIds = Array.from(
      new Set(
        company.seenUltraAnnouncementIds.filter((id) => typeof id === 'string' && id.length > 0)
      )
    );
  }
  for (const pid of Object.keys(company.ports)) {
    if (!getPortById(pid, company.customPorts)) {
      delete company.ports[pid];
    }
  }
  for (const [pid, bp] of Object.entries(company.ports)) {
    const legacyPort = bp as unknown as {
      mediumStations?: number;
      largeStations?: number;
      depthLevel?: number;
      staffCount?: number;
      stations?: PortStation[];
    };
    const tier: PortTier = bp.tier === 'medium' || bp.tier === 'large' ? bp.tier : 'small';
    bp.tier = tier;
    bp.portId = bp.portId || pid;

    if (!Array.isArray(legacyPort.stations) || legacyPort.stations.length === 0) {
      const stations: PortStation[] = [];
      if (tier === 'small') {
        stations.push(
          { id: `${pid}-st-1`, level: 'small', cranes: 1 },
          { id: `${pid}-st-2`, level: 'small', cranes: 1 }
        );
      } else if (tier === 'medium') {
        const count = Math.max(2, Math.min(4, Math.floor(legacyPort.mediumStations || 2)));
        for (let i = 1; i <= count; i++) {
          stations.push({ id: `${pid}-st-${i}`, level: 'medium', cranes: 2 });
        }
      } else {
        const lgCount = Math.max(1, Math.min(2, Math.floor(legacyPort.largeStations || 1)));
        const mdCount = Math.max(1, Math.min(6, Math.floor(legacyPort.mediumStations || 3)));
        let idx = 1;
        for (let i = 0; i < lgCount; i++) {
          stations.push({ id: `${pid}-st-${idx++}`, level: 'large', cranes: 4 });
        }
        for (let i = 0; i < mdCount && stations.length < 8; i++) {
          stations.push({ id: `${pid}-st-${idx++}`, level: 'medium', cranes: 2 });
        }
      }
      bp.stations = stations;
    } else {
      bp.stations = legacyPort.stations.map((st, idx) => {
        const lvl: PortTier = st.level === 'medium' || st.level === 'large' ? st.level : 'small';
        const maxC = STATION_MAX_CRANES[lvl];
        return {
          id: st.id || `${pid}-st-${idx + 1}`,
          level: lvl,
          cranes: Math.max(1, Math.min(maxC, Math.floor(st.cranes || 1))),
        };
      });
    }

    if (legacyPort.depthLevel === 1 || legacyPort.depthLevel === 2 || legacyPort.depthLevel === 3) {
      bp.depthLevel = legacyPort.depthLevel;
    } else {
      bp.depthLevel = tier === 'large' ? 3 : tier === 'medium' ? 2 : 1;
    }

    const minStaff = getRequiredPortStaff(bp);
    bp.staffCount =
      typeof legacyPort.staffCount === 'number' && Number.isFinite(legacyPort.staffCount)
        ? Math.max(0, Math.floor(legacyPort.staffCount))
        : minStaff + 4;

    if (!bp.ligplaatsen) {
      bp.ligplaatsen =
        tier === 'large'
          ? { small: 1, medium: 1, large: 1 }
          : tier === 'medium'
            ? { small: 1, medium: 1, large: 0 }
            : { small: 1, medium: 0, large: 0 };
    } else {
      bp.ligplaatsen = {
        small: Math.max(0, Math.floor(bp.ligplaatsen.small || 0)),
        medium: Math.max(0, Math.floor(bp.ligplaatsen.medium || 0)),
        large: Math.max(0, Math.floor(bp.ligplaatsen.large || 0)),
      };
    }

    delete legacyPort.mediumStations;
    delete legacyPort.largeStations;
  }

  if (!company.ligplaatsenMigrated) {
    const builtList = Object.values(company.ports || {});
    if (builtList.length > 0) {
      const legacyTotals = {
        small: Math.max(0, Math.floor(company.standplaatsen?.small || 0)),
        medium: Math.max(0, Math.floor(company.standplaatsen?.medium || 0)),
        large: Math.max(0, Math.floor(company.standplaatsen?.large || 0)),
      };
      const curTotals = getTotalCompanyLigplaatsen(company.ports);
      const firstPort = builtList[0];
      if (!firstPort.ligplaatsen) firstPort.ligplaatsen = { small: 1, medium: 0, large: 0 };
      for (const sz of ['small', 'medium', 'large'] as ShipSizeCategory[]) {
        if (legacyTotals[sz] > curTotals[sz]) {
          firstPort.ligplaatsen[sz] += legacyTotals[sz] - curTotals[sz];
        }
      }
    }
    company.ligplaatsenMigrated = true;
  }

  company.standplaatsen = getTotalCompanyLigplaatsen(company.ports);

  for (const s of company.ships || []) {
    const spec = SHIP_CLASSES[s.classId] || SHIP_CLASSES.coaster;
    const legacy = s as unknown as { fuelTons?: number; assignedBerthType?: string };
    if (typeof s.fuelLiters !== 'number' || !Number.isFinite(s.fuelLiters)) {
      s.fuelLiters =
        typeof legacy.fuelTons === 'number' && Number.isFinite(legacy.fuelTons)
          ? Math.min(spec.fuelCapacityLiters, legacy.fuelTons)
          : spec.fuelCapacityLiters;
    } else if (spec.fuelCapacityLiters >= 50000 && s.fuelLiters > 0 && s.fuelLiters <= 1000) {
      const legacyCap =
        s.classId === 'coaster' ? 60 : s.classId === 'handimax' ? 230 : 1000;
      s.fuelLiters = Math.min(1, s.fuelLiters / legacyCap) * spec.fuelCapacityLiters;
    }
    s.fuelLiters = Math.max(0, Math.min(spec.fuelCapacityLiters, Number(s.fuelLiters.toFixed(1))));
    delete legacy.fuelTons;
    delete legacy.assignedBerthType;

    const maxExtraSlots = Math.max(0, spec.maxContainers - spec.baseContainers);
    const engineTier: 1 | 2 = (s.upgrades?.engineTier ?? 1) >= 2 ? 2 : 1;
    const maxEngineLvl = getShipMaxUpgradeLevel(s.classId, 'engine', engineTier);
    const maxSpeedLvl = getShipMaxUpgradeLevel(s.classId, 'speed', engineTier);
    s.upgrades = {
      containers: Math.max(0, Math.min(maxExtraSlots, Math.floor(s.upgrades?.containers || 0))),
      engine: Math.max(0, Math.min(maxEngineLvl, Math.floor(s.upgrades?.engine || 0))),
      speed: Math.max(0, Math.min(maxSpeedLvl, Math.floor(s.upgrades?.speed || 0))),
      security: Math.max(0, Math.min(spec.maxUpgradeLevel, Math.floor(s.upgrades?.security || 0))),
      onboardCranes: Math.max(
        0,
        Math.min(getShipMaxOnboardCranes(s.classId), Math.floor(s.upgrades?.onboardCranes || 0))
      ),
      engineTier,
    };
    const shipMaxContainers = Math.min(spec.maxContainers, spec.baseContainers + s.upgrades.containers);
    if (!s.contractCargo || typeof s.contractCargo !== 'object') {
      s.contractCargo = {};
    }
    const maxForMarket = Math.max(0, shipMaxContainers - getShipContractCargoUsed(s));
    s.cargoHold = sanitizeCargoHold(s.cargoHold, maxForMarket);

    if (s.voyage) {
      const lv = s.voyage as unknown as { fuelConsumedTons?: number; estimatedFuelTons?: number };
      if (typeof s.voyage.fuelConsumedLiters !== 'number') {
        s.voyage.fuelConsumedLiters = lv.fuelConsumedTons ?? 0;
      }
      if (typeof s.voyage.estimatedFuelLiters !== 'number') {
        s.voyage.estimatedFuelLiters = lv.estimatedFuelTons ?? 20;
      }
      delete lv.fuelConsumedTons;
      delete lv.estimatedFuelTons;
    }

    s.refuelDivert = null;
    if (!s.activity) s.activity = 'idle';
    if (typeof s.activityProgress !== 'number' || !Number.isFinite(s.activityProgress)) {
      s.activityProgress = 0;
    }
    if (typeof s.activityDurationHours !== 'number' || s.activityDurationHours <= 0) {
      s.activityDurationHours = 1 / 60;
    }
    if (s.assignedStationId === undefined) s.assignedStationId = null;
    if ((s.activity === 'loading' || s.activity === 'unloading') && !s.assignedStationId) {
      s.activity = s.activity === 'loading' ? 'queued_load' : 'queued_unload';
    }
    if (s.inLigplaats === undefined) {
      const builtHere = s.currentPortId ? company.ports[s.currentPortId] : undefined;
      s.inLigplaats = Boolean(
        builtHere && !s.voyage && !s.refuelDivert && s.activity === 'idle' && !s.assignedStationId
      );
      if (s.inLigplaats && builtHere?.ligplaatsen) {
        const sz = shipClassToSize(s.classId);
        const used = getPortLigplaatsCounts(builtHere.portId, company.ships);
        if (used[sz] > builtHere.ligplaatsen[sz]) {
          builtHere.ligplaatsen[sz] = used[sz];
        }
      }
    }
    if (s.pendingVoyage === undefined) s.pendingVoyage = null;
    if (
      !s.voyage &&
      !s.refuelDivert &&
      (!s.currentPortId ||
        !getLocationById(
          s.currentPortId,
          company.customPorts,
          company.customRigs,
          company.customFuelStations
        ))
    ) {
      s.currentPortId = company.customPorts[0]?.id ?? PORTS[0]?.id ?? null;
    }
    if (
      s.voyage &&
      (!getLocationById(
        s.voyage.originPortId,
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      ) ||
        !getLocationById(
          s.voyage.destinationPortId,
          company.customPorts,
          company.customRigs,
          company.customFuelStations
        ))
    ) {
      s.voyage = null;
      s.refuelDivert = null;
      s.currentPortId = company.customPorts[0]?.id ?? null;
    }
    if (
      s.pendingVoyage &&
      (!getLocationById(
        s.pendingVoyage.originPortId,
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      ) ||
        !getLocationById(
          s.pendingVoyage.destinationPortId,
          company.customPorts,
          company.customRigs,
          company.customFuelStations
        ))
    ) {
      s.pendingVoyage = null;
      s.activity = 'idle';
      s.activityProgress = 0;
      s.assignedStationId = null;
    }
  }
  syncCompanyContracts(
    company,
    Date.now(),
    (newContract) => {
      appendLog(
        company,
        'event',
        `Nieuw contract beschikbaar: ${newContract.containers}× ${newContract.goodName} van ${newContract.originPortName} naar ${newContract.destPortName} (€${newContract.rewardEur.toLocaleString('nl-NL')}).`
      );
    },
    (recovered) => {
      appendLog(
        company,
        'event',
        `Contract hersteld: ${recovered.containers}× ${recovered.goodName} staat weer klaar om op te halen in ${recovered.originPortName}.`
      );
    }
  );
  return company;
}

function sanitizeJoinedParties(
  raw: unknown,
  legacyCode: string | null,
  legacyMode: PartyMode | null,
  legacyJoinedAtMs?: number
): JoinedCloudPartyEntry[] {
  const map = new Map<string, JoinedCloudPartyEntry>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const code =
        typeof obj.code === 'string' ? obj.code.trim().toUpperCase() : '';
      if (!code || code === '__CREATING__') continue;
      const mode: PartyMode = obj.mode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start';
      const name =
        typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : code;
      const joinedAtMs =
        typeof obj.joinedAtMs === 'number' && Number.isFinite(obj.joinedAtMs)
          ? obj.joinedAtMs
          : Date.now();
      const color = typeof obj.color === 'string' && obj.color ? obj.color : undefined;
      map.set(code, { code, name, mode, joinedAtMs, ...(color ? { color } : {}) });
    }
  }
  if (legacyCode && legacyCode !== '__CREATING__' && !map.has(legacyCode)) {
    map.set(legacyCode, {
      code: legacyCode,
      name: legacyCode,
      mode: legacyMode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start',
      joinedAtMs: legacyJoinedAtMs ?? Date.now(),
    });
  }
  return Array.from(map.values());
}

function loadStore(): LocalStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalStore;
      if (parsed.resetEpoch === LOCAL_ONE_TIME_RESET_EPOCH) {
        const users = parsed.users || {};
        const userPartyMap = parsed.userPartyMap || {};
        for (const u of Object.values(users)) {
          if (u?.company) normalizeLocalCompany(u.company);
          if (u?.singleplayerBackup) normalizeLocalCompany(u.singleplayerBackup);
          if (u?.freshPartyCompanies && typeof u.freshPartyCompanies === 'object') {
            for (const fp of Object.values(u.freshPartyCompanies)) {
              if (fp) normalizeLocalCompany(fp);
            }
          } else {
            u.freshPartyCompanies = {};
          }
          const rawCode = userPartyMap[u.id] ?? null;
          const legacyCode =
            rawCode && rawCode !== '__CREATING__' ? rawCode.trim().toUpperCase() : null;
          u.joinedParties = sanitizeJoinedParties(
            u.joinedParties,
            legacyCode,
            u.activePartyMode ?? null,
            u.activePartyJoinedAtMs
          );
          if (legacyCode && u.activePartyMode === 'fresh_start' && !u.freshPartyCompanies[legacyCode]) {
            u.freshPartyCompanies[legacyCode] = u.company;
          }
        }
        return {
          resetEpoch: LOCAL_ONE_TIME_RESET_EPOCH,
          users,
          parties: parsed.parties || {},
          userPartyMap,
          weatherCells: [],
          activeUserId: typeof parsed.activeUserId === 'string' ? parsed.activeUserId : null,
        };
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  const fresh: LocalStore = {
    resetEpoch: LOCAL_ONE_TIME_RESET_EPOCH,
    users: {},
    parties: {},
    userPartyMap: {},
    weatherCells: [],
    activeUserId: null,
  };
  saveStore(fresh);
  try {
    localStorage.removeItem('vrachtline_ui_state');
  } catch {
    // ignore storage errors
  }
  return fresh;
}

function serializeUserSaveForCloud(store: LocalStore, u: LocalUser): string {
  const rawCode = store.userPartyMap[u.id] ?? null;
  const activePartyCode = rawCode && rawCode !== '__CREATING__' ? rawCode : null;
  const joinedParties = (u.joinedParties || []).filter(
    (p) => p.code && p.code !== '__CREATING__'
  );
  const freshPartyCompanies = u.freshPartyCompanies || {};
  const hasFreshCompanies = Object.keys(freshPartyCompanies).length > 0;
  if (
    activePartyCode ||
    u.singleplayerBackup ||
    joinedParties.length > 0 ||
    hasFreshCompanies
  ) {
    // Keep active fresh party snapshot synced inside freshPartyCompanies without duplicating needlessly
    const freshToSave: Record<string, CompanyState> = { ...freshPartyCompanies };
    if (activePartyCode && u.activePartyMode === 'fresh_start') {
      freshToSave[activePartyCode] = u.company;
    }
    return JSON.stringify({
      __vrachtlineSave: 3,
      company: u.company,
      singleplayerBackup: u.singleplayerBackup ?? null,
      activePartyCode,
      activePartyMode: u.activePartyMode ?? null,
      activePartyJoinedAtMs: u.activePartyJoinedAtMs ?? null,
      joinedParties,
      freshPartyCompanies: freshToSave,
    });
  }
  return JSON.stringify(u.company);
}

function saveStore(store: LocalStore) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    const u = store.activeUserId ? store.users[store.activeUserId] : null;
    if (u) queueUpload(u.id, serializeUserSaveForCloud(store, u));
  } catch {
    // ignore storage quota errors
  }
}

function buildPortMarkets(weatherCells: WeatherCell[]): PortMarket[] {
  return PORTS.map((p) => {
    const nearbyStorm = weatherCells.some(
      (wx) =>
        (wx.type === 'storm' || wx.type === 'typhoon') &&
        Math.hypot(wx.lon - p.lon, wx.lat - p.lat) <= wx.radiusDeg
    );
    return {
      portId: p.id,
      fuelPricePerTon: nearbyStorm ? Math.round(p.baseFuelPrice * 1.15) : p.baseFuelPrice,
      trend: nearbyStorm ? 'up' : 'stable',
    };
  });
}

function appendLog(
  company: CompanyState,
  type: CompanyState['logs'][number]['type'],
  message: string
) {
  company.logs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestampMs: Date.now(),
    type,
    message,
  });
  if (company.logs.length > 40) {
    company.logs = company.logs.slice(0, 40);
  }
}

function tryAllocateQueuedShipsAtPort(company: CompanyState, portId: string): boolean {
  let anyChanged = false;
  for (const s of company.ships) {
    if (
      s.currentPortId === portId &&
      (s.activity === 'queued_unload' || s.activity === 'queued_load')
    ) {
      if (tryAllocateBerthForShip(company, s)) {
        anyChanged = true;
      }
    }
  }
  return anyChanged;
}

function finalizeOwnPortBerthing(
  company: CompanyState,
  ship: PlayerShip,
  portId: string,
  action: 'ligplaats' | 'stay_station',
  stationAlreadyHeld: boolean,
  reasonLabel: string
) {
  const builtPort = company.ports[portId];
  const destName = getPortById(portId, company.customPorts)?.name || 'haven';
  const size = shipClassToSize(ship.classId);
  const spec = STANDPLAATS_SPECS[size];

  if (!builtPort) {
    ship.assignedStationId = null;
    ship.inLigplaats = false;
    ship.activity = 'idle';
    return;
  }

  if (action === 'stay_station') {
    if (stationAlreadyHeld && ship.assignedStationId) {
      ship.inLigplaats = false;
      ship.activity = 'idle';
      appendLog(
        company,
        'voyage',
        `${ship.name} ${reasonLabel} en blijft volgens uw instelling in het laadstation in ${destName} liggen. Andere schepen wachten tot dit station vrij is.`
      );
      return;
    }
    const occ = computePortOccupancy(builtPort, company.ships);
    const freeStations = (builtPort.stations || []).filter(
      (st) => !occ.stationOccupants[st.id] && canStationServeSize(st.level, size)
    );
    freeStations.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || b.cranes - a.cranes);
    if (freeStations.length > 0) {
      ship.assignedStationId = freeStations[0].id;
      ship.inLigplaats = false;
      ship.activity = 'idle';
      appendLog(
        company,
        'voyage',
        `${ship.name} ${reasonLabel} en blijft in het laadstation in ${destName} liggen. Andere schepen wachten tot dit station vrij is.`
      );
    } else {
      ship.assignedStationId = null;
      ship.inLigplaats = false;
      ship.activity = 'queued_unload';
      ship.pendingVoyage = ship.pendingVoyage || {
        id: `park-${Date.now()}`,
        originPortId: portId,
        destinationPortId: portId,
        waypoints: [],
        distanceNm: 0,
        durationHours: 0,
        startedAtMs: Date.now(),
        progress: 1,
        fuelConsumedLiters: 0,
        estimatedFuelLiters: 0,
        cargo: [],
        totalContainers: 0,
        expectedPayout: 0,
        weatherImpact: { dominant: 'clear', speedMultiplier: 1, fuelMultiplier: 1 },
        afterUnloadAction: 'stay_station',
        eventChecked: true,
        eventTriggered: false,
      };
      appendLog(
        company,
        'voyage',
        `${ship.name} ${reasonLabel} in ${destName}, maar alle laadstations zijn bezet. Het schip wacht op een vrij laadstation.`
      );
    }
    return;
  }

  if (hasFreeLigplaatsAtPort(builtPort, company.ships, ship.classId)) {
    ship.assignedStationId = null;
    ship.inLigplaats = true;
    ship.activity = 'idle';
    appendLog(
      company,
      'voyage',
      `${ship.name} ${reasonLabel} en is naar een vrije ligplaats in ${destName} gevaren.`
    );
    return;
  }

  const used = getPortLigplaatsCounts(portId, company.ships)[size];
  const cap = getPortLigplaatsen(builtPort)[size];
  if (stationAlreadyHeld && ship.assignedStationId) {
    ship.inLigplaats = false;
    ship.activity = 'idle';
    appendLog(
      company,
      'voyage',
      `Alle ${spec.pluralLabel.toLowerCase()} in ${destName} zijn vol (${used}/${cap})! ${ship.name} blijft in het laadstation liggen — andere schepen moeten wachten.`
    );
    return;
  }

  const occ = computePortOccupancy(builtPort, company.ships);
  const freeStations = (builtPort.stations || []).filter(
    (st) => !occ.stationOccupants[st.id] && canStationServeSize(st.level, size)
  );
  freeStations.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || b.cranes - a.cranes);
  if (freeStations.length > 0) {
    ship.assignedStationId = freeStations[0].id;
    ship.inLigplaats = false;
    ship.activity = 'idle';
    appendLog(
      company,
      'voyage',
      `Alle ${spec.pluralLabel.toLowerCase()} in ${destName} zijn vol (${used}/${cap})! ${ship.name} blijft in het laadstation liggen — andere schepen moeten wachten.`
    );
  } else {
    ship.assignedStationId = null;
    ship.inLigplaats = false;
    ship.activity = 'queued_unload';
    appendLog(
      company,
      'voyage',
      `Alle ${spec.pluralLabel.toLowerCase()} (${used}/${cap}) én laadstations in ${destName} zijn bezet! ${ship.name} wacht tot er plek vrijkomt.`
    );
  }
}

function tryAllocateBerthForShip(company: CompanyState, ship: PlayerShip): boolean {
  if (!ship.currentPortId) return false;
  if (ship.pendingVoyage && ship.pendingVoyage.totalContainers === 0) {
    if (ship.activity === 'queued_load') {
      ship.voyage = { ...ship.pendingVoyage, startedAtMs: Date.now() };
      ship.pendingVoyage = null;
      ship.currentPortId = null;
      ship.activity = 'idle';
      ship.activityProgress = 0;
      ship.activityDurationHours = 0;
      ship.assignedStationId = null;
      ship.inLigplaats = false;
      return true;
    }
    const builtPort = company.ports[ship.currentPortId];
    const desired = ship.pendingVoyage.afterUnloadAction ?? 'ligplaats';
    if (builtPort) {
      if (desired === 'ligplaats' && hasFreeLigplaatsAtPort(builtPort, company.ships, ship.classId)) {
        ship.pendingVoyage = null;
        ship.activity = 'idle';
        ship.activityProgress = 0;
        ship.activityDurationHours = 0;
        ship.assignedStationId = null;
        ship.inLigplaats = true;
        return true;
      }
      const occ = computePortOccupancy(builtPort, company.ships);
      const size = shipClassToSize(ship.classId);
      const freeStations = (builtPort.stations || []).filter(
        (st) => !occ.stationOccupants[st.id] && canStationServeSize(st.level, size)
      );
      if (freeStations.length === 0) return false;
      freeStations.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || b.cranes - a.cranes);
      ship.pendingVoyage = null;
      ship.activity = 'idle';
      ship.activityProgress = 0;
      ship.activityDurationHours = 0;
      ship.assignedStationId = freeStations[0].id;
      ship.inLigplaats = false;
      return true;
    }
    ship.pendingVoyage = null;
    ship.activity = 'idle';
    ship.activityProgress = 0;
    ship.activityDurationHours = 0;
    ship.assignedStationId = null;
    ship.inLigplaats = false;
    return true;
  }

  const rigHere = getOilRigById(ship.currentPortId, company.customRigs);
  if (rigHere) {
    const containers = ship.pendingVoyage?.totalContainers || 1;
    ship.assignedStationId = '__rig__';
    ship.inLigplaats = false;
    ship.activity = ship.activity === 'queued_load' ? 'loading' : 'unloading';
    ship.activityProgress = 0;
    const onboardBonus = ship.activity === 'unloading' ? getShipOnboardCranes(ship) : 0;
    ship.activityDurationHours = computeStationWorkHours(containers, 6, false, onboardBonus);
    return true;
  }

  if (isFuelStationId(ship.currentPortId, company.customFuelStations)) {
    ship.pendingVoyage = null;
    ship.activity = 'idle';
    ship.activityProgress = 0;
    ship.activityDurationHours = 0;
    ship.assignedStationId = null;
    ship.inLigplaats = false;
    return true;
  }

  const builtPort = company.ports[ship.currentPortId];
  if (!builtPort) {
    const city = getPortById(ship.currentPortId, company.customPorts);
    if (!city) return false;
    const containers = ship.pendingVoyage?.totalContainers || 1;
    const isSmall = Boolean(city.isSmallPort);
    ship.assignedStationId = isSmall ? '__small__' : '__public__';
    ship.inLigplaats = false;
    ship.activity = ship.activity === 'queued_load' ? 'loading' : 'unloading';
    ship.activityProgress = 0;
    const onboardBonus = ship.activity === 'unloading' ? getShipOnboardCranes(ship) : 0;
    ship.activityDurationHours = computeStationWorkHours(
      containers,
      isSmall ? SMALL_PORT_CRANES : PUBLIC_PORT_CRANES,
      isSmall,
      onboardBonus
    );
    return true;
  }
  if (!canPortHandleShip(builtPort, ship.classId)) return false;

  const occ = computePortOccupancy(builtPort, company.ships);
  const size = shipClassToSize(ship.classId);
  const freeStations = (builtPort.stations || []).filter(
    (st) => !occ.stationOccupants[st.id] && canStationServeSize(st.level, size)
  );
  if (freeStations.length === 0) return false;

  freeStations.sort((a, b) => {
    const lvlDiff = LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level];
    if (lvlDiff !== 0) return lvlDiff;
    return b.cranes - a.cranes;
  });

  const chosen = freeStations[0];
  const containers = ship.pendingVoyage?.totalContainers || 1;
  ship.assignedStationId = chosen.id;
  ship.inLigplaats = false;
  ship.activity = ship.activity === 'queued_load' ? 'loading' : 'unloading';
  ship.activityProgress = 0;
  const onboardBonus = ship.activity === 'unloading' ? getShipOnboardCranes(ship) : 0;
  ship.activityDurationHours = computeStationWorkHours(containers, chosen.cranes, false, onboardBonus);
  return true;
}

function triggerLongVoyageEvent(company: CompanyState, ship: PlayerShip) {
  if (!ship.voyage) return;
  const origin = getLocationById(
    ship.voyage.originPortId,
    company.customPorts,
    company.customRigs,
    company.customFuelStations
  );
  const dest = getLocationById(
    ship.voyage.destinationPortId,
    company.customPorts,
    company.customRigs,
    company.customFuelStations
  );
  const isRiskRoute =
    origin?.pirateRiskZone || dest?.pirateRiskZone || ship.voyage.distanceNm > 4000;
  const pirateChance = isRiskRoute ? 0.52 : 0.3;

  if (Math.random() < pirateChance) {
    const shuffledZones = [...SHIP_ZONES].sort(() => Math.random() - 0.5);
    const waveCount = ship.voyage.durationHours > 12 ? 3 : 2;
    const pirateWaves = shuffledZones.slice(0, waveCount).map((z) => ({
      zone: z.id as ShipZoneId,
      skiffCount: Math.floor(Math.random() * 2) + 2,
      threatLevel: ship.voyage!.durationHours > 16 ? 2 : 1,
    }));

    company.activeEvents.push({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipId: ship.id,
      shipName: ship.name,
      type: 'pirate_attack',
      title: `Piratenalarm bij ${ship.name}!`,
      description: `Gewapende snelle boten naderen ${ship.name} op de route naar ${dest?.name || 'bestemming'}. Activeer uw dekbeveiliging over de verschillende scheepsgebieden!`,
      triggeredAtMs: Date.now(),
      pirateWaves,
    });
    appendLog(company, 'pirate', `ALARM: Piratenschepen gesignaleerd nabij ${ship.name}!`);
    return;
  }

  const types: ActiveMaritimeEvent['type'][] = [
    'distress_call',
    'engine_overheat',
    'customs_inspection',
    'jet_current',
  ];
  const chosenType = types[Math.floor(Math.random() * types.length)];

  if (chosenType === 'distress_call') {
    company.activeEvents.push({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipId: ship.id,
      shipName: ship.name,
      type: 'distress_call',
      title: `Noodoproep op zee — ${ship.name}`,
      description: `Een vissersboot in zwaar weer vraagt assistentie nabij ${ship.name}.`,
      triggeredAtMs: Date.now(),
      options: [
        {
          id: 'assist',
          label: 'Reddingsactie uitvoeren',
          description: 'Kost wat extra brandstof en vertraging, maar levert veel reputatie en bergingsloon op.',
          costEur: -8500,
          reputationDelta: 12,
          progressDelta: -0.05,
          fuelDeltaLiters: -6,
        },
        {
          id: 'report',
          label: 'Kustwacht waarschuwen & doorvaren',
          description: 'Geef coördinaten door via radio en blijf op koers.',
          costEur: 0,
          reputationDelta: 2,
          progressDelta: 0,
          fuelDeltaLiters: 0,
        },
      ],
    });
  } else if (chosenType === 'engine_overheat') {
    company.activeEvents.push({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipId: ship.id,
      shipName: ship.name,
      type: 'engine_overheat',
      title: `Motortemperatuur verhoogd — ${ship.name}`,
      description: `De hoofdmotor van ${ship.name} draait warm tijdens deze lange oversteek.`,
      triggeredAtMs: Date.now(),
      options: [
        {
          id: 'slow_cool',
          label: 'Vaart minderen & koelen',
          description: 'Veilige oplossing met lichte vertraging (-6% voortgang).',
          costEur: 0,
          reputationDelta: 0,
          progressDelta: -0.06,
          fuelDeltaLiters: 2,
        },
        {
          id: 'emergency_coolant',
          label: 'Noodkoeling injecteren (€4.200)',
          description: 'Houdt de planning strak aan tegen directe onderhoudskosten.',
          costEur: 4200,
          reputationDelta: 1,
          progressDelta: 0.02,
          fuelDeltaLiters: -3,
        },
      ],
    });
  } else if (chosenType === 'customs_inspection') {
    company.activeEvents.push({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipId: ship.id,
      shipName: ship.name,
      type: 'customs_inspection',
      title: `Maritieme Patrouille-inspectie — ${ship.name}`,
      description: `De internationale zeepolitie controleert vrachtpapieren van ${ship.name}.`,
      triggeredAtMs: Date.now(),
      options: [
        {
          id: 'express_clear',
          label: 'Digitale inklaring versnellen (€3.000)',
          description: 'Directe goedkeuring zonder wachttijd.',
          costEur: 3000,
          reputationDelta: 3,
          progressDelta: 0,
          fuelDeltaLiters: 0,
        },
        {
          id: 'standard_check',
          label: 'Standaard inspectie doorlopen',
          description: 'Kost geen geld, wel korte wachttijd.',
          costEur: 0,
          reputationDelta: 1,
          progressDelta: -0.04,
          fuelDeltaLiters: 0,
        },
      ],
    });
  } else {
    company.activeEvents.push({
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipId: ship.id,
      shipName: ship.name,
      type: 'jet_current',
      title: `Gunstige Zeestroom — ${ship.name}`,
      description: `Uw navigator spot een sterke meegaande oceaanstroom richting ${dest?.name || 'haven'}.`,
      triggeredAtMs: Date.now(),
      options: [
        {
          id: 'ride_current',
          label: 'Stroom benutten (+8% voortgang)',
          description: 'Sneller op bestemming en lichte brandstofbesparing.',
          costEur: 0,
          reputationDelta: 2,
          progressDelta: 0.08,
          fuelDeltaLiters: 4,
        },
      ],
    });
  }

  appendLog(company, 'event', `Gebeurtenis op ${ship.name} tijdens lange vaart (>3 uur).`);
}

const MAX_OFFLINE_SECONDS = 3600 * 24 * 90; // Tot 90 dagen offline doorvaren

function advanceCompany(company: CompanyState, nowMs: number, overrideTimeScale?: number): boolean {
  normalizeLocalCompany(company);
  const rawLastTick =
    Number.isFinite(company.lastTickMs) && company.lastTickMs > 0 ? company.lastTickMs : nowMs;
  const effectiveStartMs = Math.min(nowMs, rawLastTick);
  const dtSeconds = Math.max(0, Math.min(MAX_OFFLINE_SECONDS, (nowMs - effectiveStartMs) / 1000));
  company.lastTickMs = nowMs;
  if (syncCompanyContracts(
    company,
    nowMs,
    (newContract) => {
      appendLog(
        company,
        'event',
        `Nieuw contract beschikbaar: ${newContract.containers}× ${newContract.goodName} van ${newContract.originPortName} naar ${newContract.destPortName} (€${newContract.rewardEur.toLocaleString('nl-NL')}).`
      );
    },
    (recovered) => {
      appendLog(
        company,
        'event',
        `Contract hersteld: ${recovered.containers}× ${recovered.goodName} staat weer klaar om op te halen in ${recovered.originPortName}.`
      );
    }
  )) {
    // contract state updated
  }
  if (dtSeconds <= 0) return false;

  void overrideTimeScale;
  company.timeScale = 1;
  const scale = 1;
  const totalElapsedSimHours = (dtSeconds * scale) / 3600;
  let changed = false;

  const startDay = getGameDayNumber(company.simElapsedHours || 0);
  company.simElapsedHours = Number(((company.simElapsedHours || 0) + totalElapsedSimHours).toFixed(6));
  const endDay = getGameDayNumber(company.simElapsedHours);
  if (endDay > startDay) {
    const dayDiff = endDay - startDay;
    appendLog(
      company,
      'event',
      dayDiff === 1
        ? `Nieuwe speldag: Speldag ${endDay}! Alle marktprijzen in de havens zijn vernieuwd.`
        : `Offline voortgang: ${dayDiff} speldagen verstreken (nu Speldag ${endDay}). Alle marktprijzen zijn vernieuwd.`
    );
    changed = true;
  }

  for (const [rigId, tracker] of Object.entries(company.rigFoodTracker)) {
    if (tracker.remainingResetHours > 0) {
      tracker.remainingResetHours = Math.max(
        0,
        Number((tracker.remainingResetHours - totalElapsedSimHours).toFixed(4))
      );
      if (tracker.remainingResetHours <= 0) {
        tracker.deliveredContainers = 0;
        tracker.remainingResetHours = 0;
        const rigName = getOilRigById(rigId, company.customRigs)?.name || 'boorplatform';
        appendLog(
          company,
          'voyage',
          `Voedselvoorraad-limiet gereset bij ${rigName}: u kunt weer voedselmiddelen leveren (max ${OIL_RIG_FOOD_MAX_CONTAINERS} TEU).`
        );
      }
      changed = true;
    }
  }

  const hasActiveShipWork =
    company.ships.some(
      (s) =>
        s.voyage ||
        s.refuelDivert ||
        s.activity === 'loading' ||
        s.activity === 'unloading' ||
        s.activity === 'queued_load' ||
        s.activity === 'queued_unload'
    ) || (company.fuelBoats || []).some((b) => Boolean(b.mission));
  if (!hasActiveShipWork) return changed;

  const numSteps =
    totalElapsedSimHours <= 0.2
      ? 1
      : Math.min(480, Math.max(2, Math.ceil(totalElapsedSimHours / 0.15)));
  const stepSimHours = totalElapsedSimHours / numSteps;
  const stepRealMs = (dtSeconds * 1000) / numSteps;

  for (let stepIdx = 0; stepIdx < numSteps; stepIdx++) {
    const stepNowMs = Math.round(effectiveStartMs + stepRealMs * (stepIdx + 1));

    const anyActive =
      company.ships.some(
        (s) =>
          s.voyage ||
          s.refuelDivert ||
          s.activity === 'loading' ||
          s.activity === 'unloading' ||
          s.activity === 'queued_load' ||
          s.activity === 'queued_unload'
      ) || (company.fuelBoats || []).some((b) => Boolean(b.mission));
    if (!anyActive) break;

    for (const ship of company.ships) {
      if (ship.activity === 'queued_unload' || ship.activity === 'queued_load') {
        if (tryAllocateBerthForShip(company, ship)) changed = true;
      }
    }

    for (const ship of company.ships) {
      if (ship.activity === 'loading' || ship.activity === 'unloading') {
        const workHours = Math.max(1 / 60, ship.activityDurationHours || 1 / 60);
        ship.activityProgress = Math.min(1, ship.activityProgress + stepSimHours / workHours);
        changed = true;

        if (ship.activityProgress >= 1) {
          if (ship.activity === 'loading' && ship.pendingVoyage) {
            const v = ship.pendingVoyage;
            const originName =
              getLocationById(
                v.originPortId,
                company.customPorts,
                company.customRigs,
                company.customFuelStations
              )?.name || 'Haven';
            const destName =
              getLocationById(
                v.destinationPortId,
                company.customPorts,
                company.customRigs,
                company.customFuelStations
              )?.name || 'Bestemming';
            ship.voyage = { ...v, startedAtMs: stepNowMs };
            ship.pendingVoyage = null;
            ship.currentPortId = null;
            ship.activity = 'idle';
            ship.activityProgress = 0;
            ship.activityDurationHours = 0;
            ship.assignedStationId = null;
            ship.inLigplaats = false;
            const holdOnBoard = getShipUsedCargo(ship);
            appendLog(
              company,
              'voyage',
              holdOnBoard > 0
                ? `${ship.name} geladen en vertrokken van ${originName} naar ${destName} (${v.totalContainers} deal + ${holdOnBoard} eigen = ${v.totalContainers + holdOnBoard} TEU, ${v.durationHours}u).`
                : `${ship.name} geladen en vertrokken van ${originName} naar ${destName} (${v.totalContainers} containers, ${v.durationHours}u).`
            );
          } else if (ship.activity === 'unloading') {
            const pv = ship.pendingVoyage;
            const destId = ship.currentPortId || '';
            const destRig = getOilRigById(destId, company.customRigs);
            const destPort = getPortById(destId, company.customPorts);
            const containers = pv?.totalContainers ?? 0;

            if (pv) {
              if (destRig) {
                const netRevenue = pv.expectedPayout;
                company.balance = Math.max(0, company.balance + netRevenue);
                company.totalEarnings += netRevenue;
                company.totalContainersDelivered += containers;
                company.reputation += Math.max(2, Math.round(pv.durationHours * 1.2));
                ship.totalVoyages += 1;
                ship.totalProfit += netRevenue;
                grantXp(
                  company,
                  containers > 0
                    ? XP_REWARDS.voyageBase + containers * XP_REWARDS.voyagePerContainer
                    : 25
                );
                if (containers > 0) {
                  appendLog(
                    company,
                    'voyage',
                    `${ship.name} heeft ${containers} TEU voedselmiddelen afgeleverd op boorplatform ${destRig.name} (+€${netRevenue.toLocaleString('nl-NL')}).`
                  );
                }
              } else {
                const isOwnDest = Boolean(company.ports[destId]);
                const fees = computePortCargoFees(
                  destId,
                  containers,
                  isOwnDest,
                  company.customPorts
                );
                const netRevenue = Math.max(0, pv.expectedPayout - fees.unloadingFee);
                company.balance = Math.max(0, company.balance + netRevenue);
                company.totalEarnings += netRevenue;
                company.totalContainersDelivered += containers;
                company.reputation += Math.max(2, Math.round(pv.durationHours * 1.2));
                ship.totalVoyages += 1;
                ship.totalProfit += netRevenue;
                grantXp(
                  company,
                  containers > 0
                    ? XP_REWARDS.voyageBase + containers * XP_REWARDS.voyagePerContainer
                    : 25
                );
                const cargoKindLabel =
                  pv.cargoMode === 'oil_trade' ? 'Ruwe Olie verkocht' : 'ontladen';
                const remainingHold = getShipUsedCargo(ship);
                const holdReminder =
                  remainingHold > 0
                    ? ` · ${remainingHold} eigen gekochte containers blijven aan boord (verkoop in Markt & Handel).`
                    : '';
                appendLog(
                  company,
                  'voyage',
                  `${ship.name} ${cargoKindLabel} in ${destPort?.name || 'haven'} (${
                    isOwnDest ? 'eigen haven' : 'stadshaven'
                  } · €${fees.unloadingFee.toLocaleString('nl-NL')} ontlaadkosten -> +€${netRevenue.toLocaleString('nl-NL')} netto, ${containers} containers)${holdReminder}`
                );
              }
            }

            const unloadAction = pv?.afterUnloadAction ?? 'ligplaats';
            ship.pendingVoyage = null;
            ship.activity = 'idle';
            ship.activityProgress = 0;
            ship.activityDurationHours = 0;

            if (!destRig && company.ports[destId]) {
              finalizeOwnPortBerthing(
                company,
                ship,
                destId,
                unloadAction,
                Boolean(ship.assignedStationId && ship.assignedStationId !== '__public__' && ship.assignedStationId !== '__rig__'),
                'is klaar met ontladen'
              );
            } else {
              ship.assignedStationId = null;
              ship.inLigplaats = false;
            }
            tryAdvanceRouteSchedule(company, ship, [], stepNowMs);
          }
        }
      }
    }

    for (const ship of company.ships) {
      if (ship.activity === 'queued_unload' || ship.activity === 'queued_load') {
        if (tryAllocateBerthForShip(company, ship)) changed = true;
      }
    }

    for (const boat of company.fuelBoats || []) {
      if (!boat.mission) continue;
      const m = boat.mission;
      const homeStation = company.customFuelStations.find((f) => f.id === boat.stationId);
      if (!homeStation) {
        boat.mission = null;
        changed = true;
        continue;
      }
      if (m.phase === 'outbound') {
        const targetShip = company.ships.find((s) => s.id === m.targetShipId);
        if (targetShip?.voyage) {
          const livePos = interpolateShipPosition(
            targetShip.voyage.waypoints,
            targetShip.voyage.progress
          );
          m.targetLon = livePos.lon;
          m.targetLat = livePos.lat;
          m.targetShipName = targetShip.name;
        }
      }
      const prevProg = Math.max(0, Math.min(1, m.progress));
      const deltaProg = Math.min(1 - prevProg, stepSimHours / Math.max(0.05, m.durationHours));
      m.progress = Math.min(1, prevProg + deltaProg);
      const stepFuelUsed = Math.min(
        boat.propulsionFuelLiters,
        Math.max(0, m.distanceNm * FUEL_BOAT_FUEL_PER_NM * deltaProg)
      );
      boat.propulsionFuelLiters = Math.max(
        0,
        Number((boat.propulsionFuelLiters - stepFuelUsed).toFixed(2))
      );
      m.fuelConsumedLiters = Number((m.fuelConsumedLiters + stepFuelUsed).toFixed(2));
      changed = true;

      if (m.progress >= 1) {
        if (m.phase === 'outbound') {
          const targetShip = company.ships.find((s) => s.id === m.targetShipId);
          if (targetShip?.voyage) {
            const needed = Math.max(0, getShipTankCapacity(targetShip) - targetShip.fuelLiters);
            const maxByBalance = Math.floor(company.balance / FUEL_BOAT_REFUEL_PRICE_PER_LITER);
            const delivered = Math.max(0, Math.min(needed, boat.cargoFuelLiters, maxByBalance));
            const costEur = Number((delivered * FUEL_BOAT_REFUEL_PRICE_PER_LITER).toFixed(2));
            if (delivered > 0) {
              company.balance = Number(Math.max(0, company.balance - costEur).toFixed(2));
              boat.cargoFuelLiters = Math.max(
                0,
                Number((boat.cargoFuelLiters - delivered).toFixed(2))
              );
              targetShip.fuelLiters = Math.min(
                getShipTankCapacity(targetShip),
                Number((targetShip.fuelLiters + delivered).toFixed(2))
              );
              m.deliveredLiters = Number(delivered.toFixed(0));
              m.deliverCostEur = costEur;
              company.fuelBoatRefuels = (company.fuelBoatRefuels || 0) + 1;
              appendLog(
                company,
                'voyage',
                `${boat.name} heeft ${targetShip.name} onderweg bijgetankt: +${Math.round(delivered).toLocaleString('nl-NL')} L (€0,40/L · -€${costEur.toLocaleString('nl-NL')}).`
              );
            } else if (needed <= 0.1) {
              appendLog(
                company,
                'voyage',
                `${boat.name} bereikte ${targetShip.name}, maar de tank zat al vol. Boot keert terug naar ${homeStation.name}.`
              );
            } else if (boat.cargoFuelLiters <= 0.1) {
              appendLog(
                company,
                'voyage',
                `${boat.name} bereikte ${targetShip.name}, maar de bunkertank was leeg.`
              );
            } else {
              appendLog(
                company,
                'voyage',
                `${boat.name} bereikte ${targetShip.name}, maar er was onvoldoende saldo om bij te tanken (€0,40/L).`
              );
            }
          } else {
            appendLog(
              company,
              'voyage',
              `${boat.name}: ${m.targetShipName} was al aangekomen. Boot keert terug naar ${homeStation.name}.`
            );
          }

          const returnDist = haversineNm(m.targetLon, m.targetLat, homeStation.lon, homeStation.lat);
          const returnMetrics = getFuelBoatMissionMetrics(returnDist);
          boat.mission = {
            ...m,
            phase: 'returning',
            originLon: homeStation.lon,
            originLat: homeStation.lat,
            distanceNm: returnMetrics.distanceNm,
            durationHours: returnMetrics.durationHours,
            progress: 0,
            startedAtMs: stepNowMs,
          };
        } else {
          appendLog(
            company,
            'voyage',
            `${boat.name} is teruggekeerd bij ${homeStation.name} (vaar fuel: ${Math.round(boat.propulsionFuelLiters).toLocaleString('nl-NL')} L · bunkertank: ${Math.round(boat.cargoFuelLiters).toLocaleString('nl-NL')} L).`
          );
          boat.mission = null;
        }
      }
    }

    for (const ship of company.ships) {
      if (ship.refuelDivert) {
        const divertDelta = stepSimHours / Math.max(0.1, ship.refuelDivert.durationHours);
        ship.refuelDivert.progress = Math.min(1, ship.refuelDivert.progress + divertDelta);
        changed = true;

        if (ship.refuelDivert.progress >= 1) {
          const stationId = ship.refuelDivert.stationId;
          const stationName = ship.refuelDivert.stationName;
          const maxTank = getShipTankCapacity(ship);
          const pricePerLiter = getRefuelPricePerLiter(
            stationId,
            company.ownedRefuelStations,
            company.customFuelStations
          );
          const isOwned =
            Boolean(company.ownedRefuelStations[stationId]) ||
            Boolean(getFuelStationById(stationId, company.customFuelStations)?.isCustom);
          const neededLiters = Math.max(0, maxTank - ship.fuelLiters);
          const fullCost = neededLiters * pricePerLiter;

          let boughtLiters = neededLiters;
          let paidCost = fullCost;
          if (company.balance < fullCost) {
            const affordable = Math.floor(Math.max(0, company.balance) / pricePerLiter);
            boughtLiters = Math.max(Math.min(neededLiters, 15), affordable);
            paidCost = Math.min(company.balance, boughtLiters * pricePerLiter);
          }

          company.balance = Math.max(0, Number((company.balance - paidCost).toFixed(2)));
          ship.fuelLiters = Number(Math.min(maxTank, ship.fuelLiters + boughtLiters).toFixed(1));
          ship.refuelDivert = null;

          appendLog(
            company,
            'purchase',
            `${ship.name} heeft ${boughtLiters.toFixed(0)} L getankt bij ${
              isOwned ? 'eigen' : 'map'
            } ${stationName} (€${pricePerLiter.toFixed(2)}/L · €${paidCost.toFixed(2)}) en hervat de vaart.`
          );
        }
        continue;
      }

      if (!ship.voyage) continue;
      const hasPirateAlert = company.activeEvents.some(
        (e) => e.shipId === ship.id && e.type === 'pirate_attack'
      );

      const progressDelta = stepSimHours / Math.max(0.05, ship.voyage.durationHours);
      let nextProgress = Math.min(1, ship.voyage.progress + progressDelta);
      if (hasPirateAlert && nextProgress > 0.92) nextProgress = 0.92;

      let actualDelta = Math.max(0, nextProgress - ship.voyage.progress);
      if (actualDelta > 0) {
        const estimatedFuel = Math.max(0, ship.voyage.estimatedFuelLiters);
        const fuelNeeded = estimatedFuel * actualDelta;
        if (estimatedFuel > 0 && ship.fuelLiters < fuelNeeded && !hasPirateAlert) {
          const maxFromFuel = Math.max(0, ship.fuelLiters / estimatedFuel);
          actualDelta = Math.min(actualDelta, maxFromFuel);
          nextProgress = Math.min(1, ship.voyage.progress + actualDelta);
        }
        const fuelStep = estimatedFuel * actualDelta;
        ship.fuelLiters = Math.max(0, Number((ship.fuelLiters - fuelStep).toFixed(2)));
        ship.voyage.fuelConsumedLiters = Number(
          (ship.voyage.fuelConsumedLiters + fuelStep).toFixed(2)
        );
        ship.voyage.progress = Math.min(1, nextProgress);
        changed = true;
      }

      if (ship.fuelLiters <= 0 && ship.voyage.progress < 0.99 && !hasPirateAlert) {
        const pos = interpolateShipPosition(ship.voyage.waypoints, ship.voyage.progress);
        const nearest = findNearestRefuelStation(
          pos.lon,
          pos.lat,
          company.ownedRefuelStations,
          company.customFuelStations
        );
        if (nearest) {
          const divertHours = Number(Math.max(0.18, Math.min(2.2, nearest.distanceNm / 240)).toFixed(2));
          ship.refuelDivert = {
            stationId: nearest.station.id,
            stationName: nearest.station.name,
            fromLon: pos.lon,
            fromLat: pos.lat,
            toLon: nearest.station.lon,
            toLat: nearest.station.lat,
            progress: 0,
            durationHours: divertHours,
          };
          appendLog(
            company,
            'event',
            `BRANDSTOF OP: ${ship.name} wijkt uit naar ${nearest.station.name} om nieuwe brandstof te halen.`
          );
          changed = true;
          continue;
        } else {
          const maxTank = getShipTankCapacity(ship);
          const emergencyLiters = Math.min(maxTank, Math.max(15, Math.round(maxTank * 0.4)));
          const cost = Number((emergencyLiters * MAP_REFUEL_PRICE_PER_LITER).toFixed(2));
          const paid = Math.min(company.balance, cost);
          company.balance = Math.max(0, Number((company.balance - paid).toFixed(2)));
          ship.fuelLiters = emergencyLiters;
          appendLog(
            company,
            'event',
            `NOODBUNKER OP ZEE: ${ship.name} heeft ${emergencyLiters} L bijgetankt (€${paid.toFixed(2)}).`
          );
          changed = true;
        }
      }

      if (
        ship.voyage.durationHours > 3.0 &&
        !ship.voyage.eventChecked &&
        ship.voyage.progress >= 0.3 &&
        ship.voyage.progress <= 0.78
      ) {
        ship.voyage.eventChecked = true;
        if (Math.random() < 0.42) {
          ship.voyage.eventTriggered = true;
          triggerLongVoyageEvent(company, ship);
          changed = true;
        }
      }

      if (ship.voyage.progress >= 1 && !hasPirateAlert) {
        const arrivedVoyage = ship.voyage;
        ship.currentPortId = arrivedVoyage.destinationPortId;
        if (arrivedVoyage.destinationPortId) {
          if (!Array.isArray(company.visitedPorts)) company.visitedPorts = [];
          if (!company.visitedPorts.includes(arrivedVoyage.destinationPortId)) {
            company.visitedPorts.push(arrivedVoyage.destinationPortId);
          }
        }
        ship.voyage = null;
        if (arrivedVoyage.distanceNm > 0 && ship.cargoHold) {
          const distMap: Record<string, number> = { ...(ship.cargoHoldDistanceNm || {}) };
          for (const [goodId, qty] of Object.entries(ship.cargoHold)) {
            if (Number(qty) > 0) {
              const prev = Math.max(0, Number(distMap[goodId] || 0));
              distMap[goodId] = Math.min(
                DISTANCE_SALE_BONUS_FULL_NM,
                Math.round(prev + arrivedVoyage.distanceNm)
              );
            }
          }
          ship.cargoHoldDistanceNm = distMap;
        }
        company.totalDistanceNm = Math.round(
          (company.totalDistanceNm || 0) + Math.max(0, Number(arrivedVoyage.distanceNm) || 0)
        );
        if (arrivedVoyage.isStopoverLeg) {
          ship.pendingVoyage = null;
          ship.pausedVoyage = arrivedVoyage.savedDestination ?? null;
          ship.activity = 'idle';
          ship.activityProgress = 0;
          ship.activityDurationHours = 0;
          ship.assignedStationId = null;
          ship.inLigplaats = false;
          const destId = arrivedVoyage.destinationPortId;
          const destName =
            getLocationById(
              destId,
              company.customPorts,
              company.customRigs,
              company.customFuelStations
            )?.name || 'tussenstop';
          const finalName = ship.pausedVoyage
            ? getLocationById(
                ship.pausedVoyage.destinationPortId,
                company.customPorts,
                company.customRigs,
                company.customFuelStations
              )?.name || 'eindbestemming'
            : null;
          if (company.ports[destId]) {
            finalizeOwnPortBerthing(
              company,
              ship,
              destId,
              'ligplaats',
              false,
              `heeft tussenstop bereikt${finalName ? ` (eindbestemming: ${finalName})` : ''}`
            );
          } else {
            appendLog(
              company,
              'voyage',
              finalName
                ? `Tussenstop bereikt: ${ship.name} ligt nu in ${destName}. Tank bij, handel of haal contracten op en klik op 'Reis hervatten' om door te varen naar ${finalName}.`
                : `Tussenstop bereikt: ${ship.name} ligt nu in ${destName}.`
            );
          }
          changed = true;
          continue;
        }
        if (arrivedVoyage.cargoMode === 'hold_transport' || arrivedVoyage.cargoMode === 'empty_reposition') {
          ship.pendingVoyage = null;
          ship.activity = 'idle';
          ship.activityProgress = 0;
          ship.activityDurationHours = 0;
          ship.assignedStationId = null;
          ship.inLigplaats = false;
          ship.totalVoyages += 1;
          const destId = arrivedVoyage.destinationPortId;
          const destName =
            getLocationById(
              destId,
              company.customPorts,
              company.customRigs,
              company.customFuelStations
            )?.name || 'haven';
          const holdCount = getShipUsedCargo(ship);
          if (company.ports[destId]) {
            finalizeOwnPortBerthing(
              company,
              ship,
              destId,
              arrivedVoyage.afterUnloadAction ?? 'ligplaats',
              false,
              holdCount > 0 ? `is aangekomen (${holdCount} containers aan boord)` : 'is aangekomen'
            );
          } else {
            appendLog(
              company,
              'voyage',
              holdCount > 0
                ? `${ship.name} is aangekomen in ${destName} met ${holdCount} containers aan boord. Verkoop de lading in het marktscherm wanneer u wilt.`
                : `${ship.name} is aangekomen in ${destName}.`
            );
          }
          tryAdvanceRouteSchedule(company, ship, [], stepNowMs);
        } else {
          ship.pendingVoyage = arrivedVoyage;
          ship.activity = 'queued_unload';
          ship.activityProgress = 0;
          ship.activityDurationHours = 0;
          ship.assignedStationId = null;
          ship.inLigplaats = false;
          tryAllocateBerthForShip(company, ship);
        }
        changed = true;
      }
    }
  }

  return changed;
}

function tryAdvanceRouteSchedule(
  company: CompanyState,
  ship: PlayerShip,
  weatherCells: any[],
  nowMs: number
): boolean {
  if (
    ship.voyage ||
    ship.refuelDivert ||
    ship.pausedVoyage ||
    ship.activity !== 'idle' ||
    !ship.currentPortId ||
    !Array.isArray(ship.routeSchedule) ||
    ship.routeSchedule.length === 0
  ) {
    return false;
  }

  // Verwijder ongeldige of huidige locatie aan het begin van het schema
  while (ship.routeSchedule.length > 0) {
    const head = ship.routeSchedule[0];
    const headLoc = getLocationById(
      head,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!headLoc || head === ship.currentPortId) {
      ship.routeSchedule.shift();
    } else {
      break;
    }
  }
  if (ship.routeSchedule.length === 0) return false;

  const nextId = ship.routeSchedule[0];
  const nextLoc = getLocationById(
    nextId,
    company.customPorts,
    company.customRigs,
    company.customFuelStations
  );
  if (!nextLoc) return false;

  if (!ship.autoFollowSchedule) {
    appendLog(
      company,
      'voyage',
      `Vaarschema: volgende stop voor ${ship.name} is ${nextLoc.name} (${ship.routeSchedule.length} in wachtrij). Klik op 'Volgende stop starten' om te vertrekken.`
    );
    return false;
  }

  const destBuilt = company.ports[nextId];
  if (destBuilt && !canPortHandleShip(destBuilt, ship.classId)) {
    appendLog(
      company,
      'event',
      `Vaarschema gepauzeerd: eigen haven ${nextLoc.name} is te ondiep voor ${ship.name}.`
    );
    return false;
  }

  const plan = computeVoyagePlan(
    ship.currentPortId,
    nextId,
    ship,
    weatherCells,
    company.customPorts,
    company.customRigs,
    company.customFuelStations
  );
  if (!plan.withinShipRange) {
    appendLog(
      company,
      'event',
      `Vaarschema gepauzeerd: ${nextLoc.name} ligt buiten het bereik van ${ship.name} (${plan.durationHours}u, max ${plan.maxShipHours}u).`
    );
    return false;
  }
  if (ship.fuelLiters < plan.fuelLiters) {
    appendLog(
      company,
      'event',
      `Vaarschema gepauzeerd: ${ship.name} heeft te weinig brandstof voor ${nextLoc.name} (${Math.ceil(plan.fuelLiters).toLocaleString('nl-NL')} L nodig). Tank eerst bij!`
    );
    return false;
  }

  const originPortId = ship.currentPortId;
  const originName =
    getLocationById(
      originPortId,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    )?.name || 'haven';
  const holdUsed = getShipUsedCargo(ship);
  ship.routeSchedule.shift();
  const prevBuilt = company.ports[originPortId];
  const heldStationId = isShipParkedInStation(ship) && prevBuilt ? ship.assignedStationId : null;

  ship.voyage = {
    id: `voy-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    originPortId,
    destinationPortId: nextId,
    waypoints: plan.waypoints,
    distanceNm: plan.distanceNm,
    durationHours: plan.durationHours,
    startedAtMs: nowMs,
    progress: 0,
    fuelConsumedLiters: 0,
    estimatedFuelLiters: plan.fuelLiters,
    cargo: [],
    totalContainers: 0,
    expectedPayout: 0,
    weatherImpact: plan.weather,
    cargoMode: holdUsed > 0 ? 'hold_transport' : 'empty_reposition',
    afterUnloadAction: 'ligplaats',
    isStopoverLeg: false,
    savedDestination: null,
    eventChecked: false,
    eventTriggered: false,
  };
  ship.currentPortId = null;
  ship.assignedStationId = null;
  ship.inLigplaats = false;
  ship.activity = 'idle';
  ship.activityProgress = 0;
  ship.activityDurationHours = 0;
  if (heldStationId) {
    tryAllocateQueuedShipsAtPort(company, originPortId);
  }
  appendLog(
    company,
    'voyage',
    `Vaarschema (auto): ${ship.name} vertrekt automatisch van ${originName} naar ${nextLoc.name} (${plan.durationHours}u, nog ${ship.routeSchedule.length} stops in lijst).`
  );
  return true;
}

function buildMemberSummaryFromCompany(
  u: LocalUser,
  company: CompanyState,
  color: string
): PartyMemberSummary {
  const shipsValue = company.ships.reduce((s, sh) => s + getShipSellValue(sh), 0);
  const ownedPortIds = Object.keys(company.ports || {});
  const allPorts = getAllPorts(company.customPorts);
  const ports = allPorts
    .filter((p) => ownedPortIds.includes(p.id) || Boolean(p.isCustom))
    .map((p) => ({
      id: p.id,
      name: p.name,
      lon: p.lon,
      lat: p.lat,
    }));
  const rigs = (company.customRigs || [])
    .filter((r) => r.isCustom)
    .map((r) => ({ id: r.id, name: r.name, lon: r.lon, lat: r.lat }));
  const fuelStations = (company.customFuelStations || [])
    .filter((f) => f.isCustom)
    .map((f) => ({ id: f.id, name: f.name, lon: f.lon, lat: f.lat }));

  return {
    userId: u.id,
    username: u.username,
    companyName: company.companyName,
    color,
    balance: Math.round(company.balance),
    netWorth: Math.round(company.balance + shipsValue),
    shipCount: company.ships.length,
    totalContainersDelivered: company.totalContainersDelivered,
    ships: company.ships.map((s) => {
      if (s.voyage) {
        const pos = interpolateShipPosition(s.voyage.waypoints, s.voyage.progress);
        return {
          id: s.id,
          name: s.name,
          classId: s.classId,
          currentPortId: null,
          lon: pos.lon,
          lat: pos.lat,
          headingDeg: pos.headingDeg,
          inVoyage: true,
          destinationPortId: s.voyage.destinationPortId,
          progress: s.voyage.progress,
        };
      }
      const p = s.currentPortId
        ? getLocationById(
            s.currentPortId,
            company.customPorts,
            company.customRigs,
            company.customFuelStations
          )
        : undefined;
      return {
        id: s.id,
        name: s.name,
        classId: s.classId,
        currentPortId: s.currentPortId,
        lon: p ? p.lon : 0,
        lat: p ? p.lat : 20,
        headingDeg: 0,
        inVoyage: false,
        destinationPortId: null,
        progress: 0,
      };
    }),
    ports,
    rigs,
    fuelStations,
  };
}

function buildPublicMemberSummary(
  u: LocalUser,
  color: string
): PartyMemberSummary {
  return buildMemberSummaryFromCompany(u, u.company, color);
}

function serializeLocalParty(store: LocalStore, party: LocalParty): PartyFullState {
  const members = Object.values(store.users)
    .filter((u) => store.userPartyMap[u.id] === party.code)
    .map((u, idx) => buildPublicMemberSummary(u, PLAYER_COLORS[idx % PLAYER_COLORS.length]));

  return {
    code: party.code,
    name: party.name,
    hostUserId: party.hostUserId,
    hostUsername: party.hostUsername,
    mode: party.mode,
    timeScale: 1,
    memberCount: members.length,
    createdAtMs: party.createdAtMs,
    members,
    chatLogs: party.chatLogs.slice(-30),
  };
}

export function localAuthRequest(
  mode: 'login' | 'register',
  payload: { username: string; password: string; companyName?: string }
): { ok: boolean; status: number; data: any } {
  const store = loadStore();
  const cleanUser = payload.username.trim();
  const usernameLower = cleanUser.toLowerCase();

  if (mode === 'register') {
    if (!/^[a-zA-Z0-9_-]{3,24}$/.test(cleanUser)) {
      return {
        ok: false,
        status: 400,
        data: { error: 'Gebruikersnaam moet 3-24 tekens bevatten (alleen letters, cijfers, _ of -).' },
      };
    }
    if (payload.password.length < 6) {
      return { ok: false, status: 400, data: { error: 'Wachtwoord moet minimaal 6 tekens zijn.' } };
    }
    const existing = Object.values(store.users).find((u) => u.usernameLower === usernameLower);
    if (existing) {
      return { ok: false, status: 409, data: { error: 'Deze gebruikersnaam is al in gebruik.' } };
    }

    const userId = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const company = createInitialCompanyState(
      payload.companyName?.trim() || `${cleanUser} Rederij`
    );
    syncCompanyContracts(company, Date.now());
    store.users[userId] = {
      id: userId,
      username: cleanUser,
      usernameLower,
      password: payload.password,
      company,
    };
    store.activeUserId = userId;
    saveStore(store);

    return {
      ok: true,
      status: 200,
      data: {
        token: `local-token-${userId}`,
        user: { id: userId, username: cleanUser },
        company,
        party: null,
        weatherCells: store.weatherCells,
        portMarkets: buildPortMarkets(store.weatherCells),
        isLocalMode: true,
      },
    };
  }

  const user = Object.values(store.users).find((u) => u.usernameLower === usernameLower);
  if (!user || user.password !== payload.password) {
    return { ok: false, status: 401, data: { error: 'Ongeldige gebruikersnaam of wachtwoord.' } };
  }

  const partyCode = store.userPartyMap[user.id];
  const party = partyCode ? store.parties[partyCode] : undefined;
  advanceCompany(user.company, Date.now(), party?.timeScale);
  store.activeUserId = user.id;
  saveStore(store);

  return {
    ok: true,
    status: 200,
    data: {
      token: `local-token-${user.id}`,
      user: { id: user.id, username: user.username },
      company: user.company,
      party: party ? serializeLocalParty(store, party) : null,
      weatherCells: store.weatherCells,
      portMarkets: buildPortMarkets(store.weatherCells),
      isLocalMode: true,
    },
  };
}

export function getLocalActiveSession() {
  const store = loadStore();
  if (!store.activeUserId) return null;
  const user = store.users[store.activeUserId];
  if (!user) return null;
  if (!isSyncing(user.id)) return null;

  const partyCode = store.userPartyMap[user.id];
  const party = partyCode ? store.parties[partyCode] : undefined;
  advanceCompany(user.company, Date.now(), party?.timeScale);
  saveStore(store);

  return {
    token: `local-token-${user.id}`,
    user: { id: user.id, username: user.username },
    company: user.company,
    party: party ? serializeLocalParty(store, party) : null,
    weatherCells: store.weatherCells,
    portMarkets: buildPortMarkets(store.weatherCells),
    isLocalMode: true as const,
  };
}

export function localLogout() {
  cloudLogout();
  const store = loadStore();
  store.activeUserId = null;
  saveStore(store);
}

const LOCAL_DELETE_CONFIRM_PHRASE = 'Ik verwijder mijn account';

export function localDeleteAccount(
  userId: string,
  confirmPhrase: string
): { ok: boolean; error?: string } {
  if (confirmPhrase !== LOCAL_DELETE_CONFIRM_PHRASE) {
    return {
      ok: false,
      error: `Bevestiging ongeldig. Typ precies "${LOCAL_DELETE_CONFIRM_PHRASE}" om je account te verwijderen.`,
    };
  }

  const store = loadStore();
  const user = store.users[userId];
  if (!user) {
    return { ok: false, error: 'Account niet gevonden.' };
  }

  const partyCode = store.userPartyMap[userId];
  const party = partyCode ? store.parties[partyCode] : undefined;
  delete store.userPartyMap[userId];

  if (party) {
    const remainingMembers = Object.values(store.users).filter(
      (u) => u.id !== userId && store.userPartyMap[u.id] === party.code
    );
    if (remainingMembers.length === 0) {
      delete store.parties[party.code];
    } else {
      if (party.hostUserId === userId) {
        party.hostUserId = remainingMembers[0].id;
        party.hostUsername = remainingMembers[0].username;
      }
      party.chatLogs.push({
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        username: 'Havenmeester',
        message: `${user.username} heeft zijn account verwijderd en de party verlaten.`,
        timestampMs: Date.now(),
      });
      if (party.chatLogs.length > 50) {
        party.chatLogs = party.chatLogs.slice(-50);
      }
    }
  }

  cloudDelete();
  delete store.users[userId];
  if (store.activeUserId === userId) {
    store.activeUserId = null;
  }
  saveStore(store);
  return { ok: true };
}

export function tickLocalSimulation(userId: string) {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return null;

  const nowMs = Date.now();
  const partyCode = store.userPartyMap[userId];
  const party = partyCode ? store.parties[partyCode] : undefined;
  advanceCompany(user.company, nowMs, party?.timeScale);
  // Keep shared singleplayer / keep_fleet company ticking even while inside a fresh_start party
  if (user.singleplayerBackup) {
    advanceCompany(user.singleplayerBackup, nowMs);
  }
  // Keep other fresh_start parties ticking smoothly in the background
  if (user.freshPartyCompanies) {
    for (const [fCode, fCompany] of Object.entries(user.freshPartyCompanies)) {
      if (!fCompany) continue;
      if (fCode === partyCode && user.activePartyMode === 'fresh_start') {
        // Keep map entry aligned with the active company object
        user.freshPartyCompanies[fCode] = user.company;
      } else {
        advanceCompany(fCompany, nowMs);
      }
    }
  }
  if (party) {
    for (const member of Object.values(store.users)) {
      if (member.id !== userId && store.userPartyMap[member.id] === party.code) {
        advanceCompany(member.company, nowMs, party.timeScale);
      }
    }
  }

  // Subtle weather drift
  for (const wx of store.weatherCells) {
    wx.lon += wx.driftLonPerHour / 3600;
    wx.lat += wx.driftLatPerHour / 3600;
    if (wx.lon > 180) wx.lon = -180;
    if (wx.lon < -180) wx.lon = 180;
    if (wx.lat > 72 || wx.lat < -55) wx.driftLatPerHour *= -1;
  }

  const useCloudParty = isSyncing(user.id);
  saveStore(store);
  return {
    company: user.company,
    party: !useCloudParty && party ? serializeLocalParty(store, party) : null,
    useCloudParty,
    weatherCells: store.weatherCells,
    portMarkets: buildPortMarkets(store.weatherCells),
  };
}

export function localGameAction(
  userId: string,
  url: string,
  body: Record<string, any> = {}
): { ok: boolean; status: number; data: any } {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) {
    return { ok: false, status: 401, data: { error: 'Sessie verlopen. Log opnieuw in.' } };
  }

  const company = user.company;
  const partyCode = store.userPartyMap[userId];
  const party = partyCode ? store.parties[partyCode] : undefined;
  advanceCompany(company, Date.now(), party?.timeScale);

  const fail = (status: number, error: string) => ({ ok: false, status, data: { error } });
  const ok = (extra: Record<string, any> = {}) => {
    saveStore(store);
    const useCloudParty = isSyncing(user.id);
    return {
      ok: true,
      status: 200,
      data: {
        company,
        ...(useCloudParty ? {} : { party: party ? serializeLocalParty(store, party) : null }),
        ...extra,
      },
    };
  };

  if (url === '/api/game/speed') {
    if (party) {
      party.timeScale = 1;
    }
    company.timeScale = 1;
    return ok();
  }

  if (url === '/api/game/port/build') {
    const city = getPortById(typeof body.portId === 'string' ? body.portId : '');
    if (!city) return fail(400, 'Ongeldige stad gekozen.');
    if (city.isSmallPort) {
      return fail(
        400,
        'Kleine havens hebben vast 1 kraan en kunnen niet worden uitgebouwd tot stadshaven.'
      );
    }
    const chosenTier: PortTier =
      body.tier === 'medium' || body.tier === 'large' ? body.tier : 'small';
    if (company.ports[city.id]) return fail(400, `U heeft al een haven in ${city.name}.`);
    const portLock = getRankLockMessage(company.xp || 0, 'own_port');
    if (portLock) return fail(403, portLock);
    const cost = getPortBuildCost(city.id, chosenTier);
    if (company.balance < cost) {
      return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= cost;
    company.ports[city.id] = createBuiltPort(city.id, chosenTier);
    grantXp(company, XP_REWARDS.facilityBuilt);
    appendLog(
      company,
      'purchase',
      `${PORT_TIER_SPECS[chosenTier].label} gebouwd in ${city.name} (-€${cost.toLocaleString('nl-NL')}).`
    );
    return ok();
  }

  if (url === '/api/game/port/custom/build') {
    const customPortLock = getRankLockMessage(company.xp || 0, 'own_port');
    if (customPortLock) return fail(403, customPortLock);
    const cleanName = typeof body.name === 'string' ? body.name.trim().slice(0, 32) : '';
    if (cleanName.length < 2) return fail(400, 'Geef een havennaam op (minimaal 2 tekens).');
    const numLon = Number(body.lon);
    const numLat = Number(body.lat);
    if (
      !Number.isFinite(numLon) ||
      !Number.isFinite(numLat) ||
      numLon < -180 ||
      numLon > 180 ||
      numLat < -65 ||
      numLat > 78
    ) {
      return fail(400, 'Ongeldige kustcoördinaten geselecteerd.');
    }
    if (!isPointOnOceanCoastline(numLon, numLat)) {
      return fail(
        400,
        'Een haven kan alleen worden gebouwd op een kustlijn aan water, niet op een landgrens.'
      );
    }
    const chosenTier: PortTier =
      body.tier === 'medium' || body.tier === 'large' ? body.tier : 'small';
    if (company.customPorts.length >= 24) {
      return fail(400, 'Maximaal 24 eigen kusthavens bereikt.');
    }
    const tooClose = getAllPorts(company.customPorts)
      .filter((p) => !p.isSmallPort)
      .find((p) => haversineNm(numLon, numLat, p.lon, p.lat) < 35);
    if (tooClose) {
      return fail(400, `Deze locatie ligt te dicht bij ${tooClose.name} (minimaal 35 nm afstand).`);
    }
    const cost = Math.round(PORT_TIER_SPECS[chosenTier].baseBuildCost * 1.15);
    if (company.balance < cost) {
      return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
    }
    const customId = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const newCity: PortCity = {
      id: customId,
      name: cleanName,
      country: 'Eigen Kusthaven',
      region: 'Kustlijn',
      lon: Number(numLon.toFixed(3)),
      lat: Number(numLat.toFixed(3)),
      baseFuelPrice: 520,
      portFee: 1100,
      pirateRiskZone: Math.abs(numLat) < 20 && numLon > 35 && numLon < 108,
      description: `Zelf gebouwde kusthaven ${cleanName} met lagere eigen inlaad- en ontlaadkosten.`,
      isCustom: true,
    };
    company.balance -= cost;
    company.customPorts.push(newCity);
    company.ports[customId] = createBuiltPort(customId, chosenTier);
    grantXp(company, XP_REWARDS.facilityBuilt);
    for (const ship of company.ships) {
      if (!ship.voyage && !ship.refuelDivert && !ship.currentPortId) {
        ship.currentPortId = customId;
      }
    }
    appendLog(
      company,
      'purchase',
      `Eigen kusthaven gebouwd: ${cleanName} (${PORT_TIER_SPECS[chosenTier].label} · -€${cost.toLocaleString('nl-NL')}).`
    );
    return ok({ customPort: newCity });
  }

  if (url === '/api/game/rig/custom/build') {
    const rigLock = getRankLockMessage(company.xp || 0, 'oil_rig');
    if (rigLock) return fail(403, rigLock);
    const cleanName = typeof body.name === 'string' ? body.name.trim().slice(0, 32) : '';
    if (cleanName.length < 2) {
      return fail(400, 'Geef een boorplatformnaam op (minimaal 2 tekens).');
    }
    const numLon = Number(body.lon);
    const numLat = Number(body.lat);
    if (
      !Number.isFinite(numLon) ||
      !Number.isFinite(numLat) ||
      numLon < -180 ||
      numLon > 180 ||
      numLat < -65 ||
      numLat > 78
    ) {
      return fail(400, 'Ongeldige watercoördinaten geselecteerd.');
    }
    if (!isPointOnWater(numLon, numLat)) {
      return fail(400, 'Een boorplatform kan alleen op open water worden gebouwd (niet op land)!');
    }
    if (company.customRigs.length >= 24) {
      return fail(400, 'Maximaal 24 eigen boorplatformen bereikt.');
    }
    const allNodes = [
      ...getAllPorts(company.customPorts).map((p) => ({ name: p.name, lon: p.lon, lat: p.lat })),
      ...getAllOilRigs(company.customRigs).map((r) => ({ name: r.name, lon: r.lon, lat: r.lat })),
      ...getAllFuelStations(company.customFuelStations).map((f) => ({ name: f.name, lon: f.lon, lat: f.lat })),
    ];
    const tooClose = allNodes.find((n) => haversineNm(numLon, numLat, n.lon, n.lat) < 35);
    if (tooClose) {
      return fail(400, `Deze zeelocatie ligt te dicht bij ${tooClose.name} (minimaal 35 nm afstand).`);
    }
    if (company.balance < OIL_RIG_BUILD_COST) {
      return fail(
        400,
        `Onvoldoende saldo (€${OIL_RIG_BUILD_COST.toLocaleString('nl-NL')} nodig).`
      );
    }
    const rigId = `rig-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const newRig: OilRig = {
      id: rigId,
      name: cleanName,
      region: 'Open Zee (Eigen)',
      lon: Number(numLon.toFixed(3)),
      lat: Number(numLat.toFixed(3)),
      isCustom: true,
      pirateRiskZone: Math.abs(numLat) < 20 && numLon > 35 && numLon < 108,
      maxFoodCapacity: 0,
      oilBuyPricePerContainer: OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER,
      description: `Eigen boorplatform ${cleanName}: goedkoop bijtanken (€${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L) & ruwe olie inkopen om te verhandelen.`,
    };
    company.balance -= OIL_RIG_BUILD_COST;
    company.customRigs.push(newRig);
    grantXp(company, XP_REWARDS.facilityBuilt);
    appendLog(
      company,
      'purchase',
      `Eigen boorplatform gebouwd op zee: ${cleanName} (-€${OIL_RIG_BUILD_COST.toLocaleString('nl-NL')}).`
    );
    return ok({ customRig: newRig });
  }

  if (url === '/api/game/fuel-station/custom/build') {
    const fsLock = getRankLockMessage(company.xp || 0, 'own_fuel_station');
    if (fsLock) return fail(403, fsLock);
    const cleanName = typeof body.name === 'string' ? body.name.trim().slice(0, 32) : '';
    if (cleanName.length < 2) {
      return fail(400, 'Geef een naam op voor het fuel station (minimaal 2 tekens).');
    }
    const numLon = Number(body.lon);
    const numLat = Number(body.lat);
    if (
      !Number.isFinite(numLon) ||
      !Number.isFinite(numLat) ||
      numLon < -180 ||
      numLon > 180 ||
      numLat < -65 ||
      numLat > 78
    ) {
      return fail(400, 'Ongeldige kustcoördinaten geselecteerd.');
    }
    if (!isPointCoastalLand(numLon, numLat)) {
      return fail(
        400,
        'Een fuel station moet op het land worden gebouwd en direct in contact staan met water!'
      );
    }
    if (company.customFuelStations.length >= 24) {
      return fail(400, 'Maximaal 24 eigen fuel stations bereikt.');
    }
    const allNodes = [
      ...getAllPorts(company.customPorts).map((p) => ({ name: p.name, lon: p.lon, lat: p.lat })),
      ...getAllOilRigs(company.customRigs).map((r) => ({ name: r.name, lon: r.lon, lat: r.lat })),
      ...getAllFuelStations(company.customFuelStations).map((f) => ({ name: f.name, lon: f.lon, lat: f.lat })),
    ];
    const tooClose = allNodes.find((n) => haversineNm(numLon, numLat, n.lon, n.lat) < 35);
    if (tooClose) {
      return fail(400, `Deze kustlocatie ligt te dicht bij ${tooClose.name} (minimaal 35 nm afstand).`);
    }
    if (company.balance < FUEL_STATION_BUILD_COST) {
      return fail(
        400,
        `Onvoldoende saldo (€${FUEL_STATION_BUILD_COST.toLocaleString('nl-NL')} nodig).`
      );
    }
    const fuelId = `fuel-custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const newFuel: FuelStation = {
      id: fuelId,
      name: cleanName,
      region: 'Kustlijn (Eigen)',
      lon: Number(numLon.toFixed(3)),
      lat: Number(numLat.toFixed(3)),
      isCustom: true,
      pirateRiskZone: Math.abs(numLat) < 20 && numLon > 35 && numLon < 108,
      description: `Eigen fuel station aan het water: schepen tanken hier tegen eigenaarsprijs (€${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L).`,
    };
    company.balance -= FUEL_STATION_BUILD_COST;
    company.customFuelStations.push(newFuel);
    grantXp(company, XP_REWARDS.facilityBuilt);
    appendLog(
      company,
      'purchase',
      `Eigen Fuel Station gebouwd aan het water: ${cleanName} (-€${FUEL_STATION_BUILD_COST.toLocaleString('nl-NL')}).`
    );
    return ok({ customFuelStation: newFuel });
  }

  if (url === '/api/game/fuelboat/slot/buy') {
    const fbLock = getRankLockMessage(company.xp || 0, 'fuel_boat');
    if (fbLock) return fail(403, fbLock);
    const stationId = typeof body.stationId === 'string' ? body.stationId : '';
    const station = company.customFuelStations.find((f) => f.id === stationId);
    if (!station) return fail(404, 'Eigen fuel station niet gevonden.');
    const currentSlots = Math.max(0, Math.floor(station.fuelBoatSlots || 0));
    if (currentSlots >= FUEL_BOAT_MAX_SLOTS_PER_STATION) {
      return fail(
        400,
        `Maximaal aantal fuelboot-plaatsen (${FUEL_BOAT_MAX_SLOTS_PER_STATION}) bij ${station.name} bereikt.`
      );
    }
    if (company.balance < FUEL_BOAT_SLOT_COST) {
      return fail(
        400,
        `Onvoldoende saldo (€${FUEL_BOAT_SLOT_COST.toLocaleString('nl-NL')} nodig voor een fuelboot-plaats).`
      );
    }
    company.balance = Number((company.balance - FUEL_BOAT_SLOT_COST).toFixed(2));
    station.fuelBoatSlots = currentSlots + 1;
    appendLog(
      company,
      'purchase',
      `Fuelboot-plaats gekocht bij ${station.name} (${station.fuelBoatSlots}/${FUEL_BOAT_MAX_SLOTS_PER_STATION}, -€${FUEL_BOAT_SLOT_COST.toLocaleString('nl-NL')}).`
    );
    return ok({ station });
  }

  if (url === '/api/game/fuelboat/buy') {
    const fbLock = getRankLockMessage(company.xp || 0, 'fuel_boat');
    if (fbLock) return fail(403, fbLock);
    const stationId = typeof body.stationId === 'string' ? body.stationId : '';
    const station = company.customFuelStations.find((f) => f.id === stationId);
    if (!station) return fail(404, 'Eigen fuel station niet gevonden.');
    const slots = Math.max(0, Math.floor(station.fuelBoatSlots || 0));
    const existingAtStation = (company.fuelBoats || []).filter((b) => b.stationId === station.id);
    if (slots <= 0) {
      return fail(
        400,
        `Koop eerst een fuelboot-plaats bij ${station.name} (€${FUEL_BOAT_SLOT_COST.toLocaleString('nl-NL')}).`
      );
    }
    if (existingAtStation.length >= slots) {
      return fail(
        400,
        `Geen vrije fuelboot-plaats bij ${station.name} (${existingAtStation.length}/${slots} bezet). Koop eerst een extra plaats.`
      );
    }
    if (company.balance < FUEL_BOAT_BUY_COST) {
      return fail(
        400,
        `Onvoldoende saldo (€${FUEL_BOAT_BUY_COST.toLocaleString('nl-NL')} nodig voor een fuelboot).`
      );
    }
    const totalBoats = (company.fuelBoats || []).length;
    const rawName = typeof body.name === 'string' ? body.name.trim() : '';
    const boatName = rawName.length >= 2 ? rawName.slice(0, 28) : `Tankboot ${totalBoats + 1}`;
    const newBoat: FuelBoat = {
      id: `fuelboat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      name: boatName,
      stationId: station.id,
      propulsionFuelLiters: 0,
      cargoFuelLiters: 0,
      mission: null,
    };
    company.balance = Number((company.balance - FUEL_BOAT_BUY_COST).toFixed(2));
    if (!Array.isArray(company.fuelBoats)) company.fuelBoats = [];
    company.fuelBoats.push(newBoat);
    grantXp(company, XP_REWARDS.fuelBoatBought);
    appendLog(
      company,
      'purchase',
      `Fuelboot ${boatName} gekocht bij ${station.name} (-€${FUEL_BOAT_BUY_COST.toLocaleString('nl-NL')}). Vul eerst de vaar fuel en bunkertank!`
    );
    return ok({ fuelBoat: newBoat });
  }

  if (url === '/api/game/fuelboat/fill') {
    const boatId = typeof body.boatId === 'string' ? body.boatId : '';
    const tank = body.tank === 'propulsion' || body.tank === 'cargo' || body.tank === 'both' ? body.tank : 'both';
    const boat = (company.fuelBoats || []).find((b) => b.id === boatId);
    if (!boat) return fail(404, 'Fuelboot niet gevonden.');
    if (boat.mission) {
      return fail(400, 'Fuelboot moet aangemeerd liggen bij het eigen station om te tanken.');
    }
    const station = company.customFuelStations.find((f) => f.id === boat.stationId);
    if (!station) return fail(404, 'Thuisstation van deze fuelboot niet gevonden.');

    const propSpace =
      tank === 'propulsion' || tank === 'both'
        ? Math.max(0, FUEL_BOAT_PROPULSION_CAPACITY_LITERS - boat.propulsionFuelLiters)
        : 0;
    const cargoSpace =
      tank === 'cargo' || tank === 'both'
        ? Math.max(0, FUEL_BOAT_CARGO_CAPACITY_LITERS - boat.cargoFuelLiters)
        : 0;
    const totalSpace = propSpace + cargoSpace;
    if (totalSpace <= 0.5) {
      return fail(
        400,
        tank === 'propulsion'
          ? 'Vaar fuel tank is al vol.'
          : tank === 'cargo'
            ? 'Bunkertank is al vol.'
            : 'Beide tanks zijn al vol.'
      );
    }
    const cost = Number((totalSpace * FUEL_BOAT_FILL_PRICE_PER_LITER).toFixed(2));
    if (company.balance < cost) {
      return fail(
        400,
        `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig bij €${FUEL_BOAT_FILL_PRICE_PER_LITER.toFixed(2)}/L).`
      );
    }
    company.balance = Number((company.balance - cost).toFixed(2));
    if (propSpace > 0) boat.propulsionFuelLiters = FUEL_BOAT_PROPULSION_CAPACITY_LITERS;
    if (cargoSpace > 0) boat.cargoFuelLiters = FUEL_BOAT_CARGO_CAPACITY_LITERS;
    const filledLabel =
      tank === 'propulsion'
        ? `vaar fuel (+${Math.round(propSpace).toLocaleString('nl-NL')} L)`
        : tank === 'cargo'
          ? `bunkertank (+${Math.round(cargoSpace).toLocaleString('nl-NL')} L)`
          : `vaar fuel (+${Math.round(propSpace).toLocaleString('nl-NL')} L) en bunkertank (+${Math.round(cargoSpace).toLocaleString('nl-NL')} L)`;
    appendLog(
      company,
      'purchase',
      `${boat.name} gevuld bij ${station.name}: ${filledLabel} · €${cost.toLocaleString('nl-NL')}.`
    );
    return ok({ fuelBoat: boat });
  }

  if (url === '/api/game/fuelboat/send') {
    const boatId = typeof body.boatId === 'string' ? body.boatId : '';
    const targetShipId = typeof body.targetShipId === 'string' ? body.targetShipId : '';
    const boat = (company.fuelBoats || []).find((b) => b.id === boatId);
    if (!boat) return fail(404, 'Fuelboot niet gevonden.');
    if (boat.mission) return fail(400, 'Deze fuelboot is al onderweg.');
    const station = company.customFuelStations.find((f) => f.id === boat.stationId);
    if (!station) return fail(404, 'Thuisstation van deze fuelboot niet gevonden.');
    const targetShip = company.ships.find((s) => s.id === targetShipId);
    if (!targetShip || !targetShip.voyage) {
      return fail(400, 'Kies een vrachtschip dat momenteel onderweg is.');
    }
    const targetPos = interpolateShipPosition(
      targetShip.voyage.waypoints,
      targetShip.voyage.progress
    );
    const distNm = haversineNm(station.lon, station.lat, targetPos.lon, targetPos.lat);
    if (distNm > FUEL_BOAT_MAX_RANGE_NM) {
      return fail(
        400,
        `${targetShip.name} ligt te ver weg (${Math.round(distNm)} nm). Maximaal bereik is ${FUEL_BOAT_MAX_RANGE_NM} nm.`
      );
    }
    const spaceLeft = Math.max(0, getShipTankCapacity(targetShip) - targetShip.fuelLiters);
    if (spaceLeft < 1) {
      return fail(400, `De brandstoftank van ${targetShip.name} is al vol.`);
    }
    if (boat.cargoFuelLiters < 100) {
      return fail(400, 'De aparte bunkertank is leeg! Vul eerst de bunkertank bij je eigen station.');
    }
    const metrics = getFuelBoatMissionMetrics(distNm);
    if (boat.propulsionFuelLiters < metrics.roundTripFuelLiters) {
      return fail(
        400,
        `Te weinig vaar fuel voor heen- en terugreis (${Math.round(metrics.roundTripFuelLiters).toLocaleString('nl-NL')} L nodig, ${Math.round(boat.propulsionFuelLiters).toLocaleString('nl-NL')} L in tank).`
      );
    }
    boat.mission = {
      targetShipId: targetShip.id,
      targetShipName: targetShip.name,
      phase: 'outbound',
      originLon: station.lon,
      originLat: station.lat,
      targetLon: targetPos.lon,
      targetLat: targetPos.lat,
      distanceNm: metrics.distanceNm,
      durationHours: metrics.durationHours,
      progress: 0,
      startedAtMs: Date.now(),
      fuelConsumedLiters: 0,
      deliveredLiters: 0,
      deliverCostEur: 0,
    };
    appendLog(
      company,
      'voyage',
      `${boat.name} uitgevaren vanaf ${station.name} om ${targetShip.name} onderweg bij te tanken (${Math.round(distNm)} nm · ±${metrics.durationHours.toFixed(1)}u · €0,40/L).`
    );
    return ok({ fuelBoat: boat });
  }

  if (url === '/api/game/port/upgrade') {
    const city = getPortById(
      typeof body.portId === 'string' ? body.portId : '',
      company.customPorts
    );
    const built = city ? company.ports[city.id] : undefined;
    if (!city || !built) return fail(404, 'Bouw eerst een haven in deze stad.');
    const cost = getPortUpgradeCost(built.tier);
    if (cost === null) return fail(400, 'Deze haven heeft al het hoogste niveau (Grote Haven).');
    if (company.balance < cost) {
      return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= cost;
    built.tier = built.tier === 'small' ? 'medium' : 'large';
    appendLog(
      company,
      'purchase',
      `Haven in ${city.name} geüpgraded naar ${PORT_TIER_SPECS[built.tier].label}.`
    );
    return ok();
  }

  if (url === '/api/game/port/station/buy') {
    const city = getPortById(
      typeof body.portId === 'string' ? body.portId : '',
      company.customPorts
    );
    const built = city ? company.ports[city.id] : undefined;
    if (!city || !built) return fail(404, 'Haven niet gevonden.');
    const maxStations = PORT_TIER_SPECS[built.tier].maxStations;
    if (built.stations.length >= maxStations) {
      return fail(
        400,
        `Maximaal aantal stations (${maxStations}) bereikt voor ${PORT_TIER_SPECS[built.tier].label}.`
      );
    }
    const requiredAfter = getRequiredPortStaff(built) + STAFF_PER_STATION + STAFF_PER_CRANE;
    if (built.staffCount < requiredAfter) {
      return fail(
        400,
        `Te weinig personeel in ${city.name}! Nodig: ${requiredAfter} (u heeft ${built.staffCount}).`
      );
    }
    const cost = getStationBuyCost(built.tier);
    if (company.balance < cost) {
      return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= cost;
    const newStation: PortStation = {
      id: `${city.id}-st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      level: 'small',
      cranes: 1,
    };
    built.stations.push(newStation);
    appendLog(
      company,
      'purchase',
      `Nieuw laad-/losstation (#${built.stations.length}, 1 kraan) gekocht in ${city.name}.`
    );
    return ok();
  }

  if (url === '/api/game/port/station/upgrade') {
    const city = getPortById(
      typeof body.portId === 'string' ? body.portId : '',
      company.customPorts
    );
    const built = city ? company.ports[city.id] : undefined;
    if (!city || !built) return fail(404, 'Haven niet gevonden.');
    const station = built.stations.find((st) => st.id === body.stationId);
    if (!station) return fail(404, 'Station niet gevonden in deze haven.');
    const nextLevel: PortTier | null =
      station.level === 'small' ? 'medium' : station.level === 'medium' ? 'large' : null;
    if (!nextLevel) return fail(400, 'Dit station heeft al het hoogste niveau.');
    if (nextLevel === 'medium' && built.tier === 'small') {
      return fail(400, `Upgrade ${city.name} eerst naar een Middelgrote Haven.`);
    }
    if (nextLevel === 'large') {
      if (built.tier !== 'large') return fail(400, `Upgrade ${city.name} eerst naar een Grote Haven.`);
      if (built.stations.filter((st) => st.level === 'large').length >= 2) {
        return fail(400, 'Een Grote Haven mag maximaal 2 grote laad-/losstations hebben.');
      }
    }
    const reqDepth = nextLevel === 'large' ? 3 : 2;
    if ((built.depthLevel || 1) < reqDepth) {
      return fail(
        400,
        `De havenvloer in ${city.name} (${DEPTH_SPECS[built.depthLevel || 1].meters}m) is te ondiep! Verdiep eerst naar ${DEPTH_SPECS[reqDepth].meters}m.`
      );
    }
    const cost = getStationUpgradeCost(station.level);
    if (cost === null || company.balance < cost) {
      return fail(400, `Onvoldoende saldo (€${(cost || 0).toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= cost;
    station.level = nextLevel;
    appendLog(company, 'purchase', `Station in ${city.name} uitgebreid naar ${nextLevel}.`);
    return ok();
  }

  if (url === '/api/game/port/station/crane') {
    const city = getPortById(
      typeof body.portId === 'string' ? body.portId : '',
      company.customPorts
    );
    const built = city ? company.ports[city.id] : undefined;
    if (!city || !built) return fail(404, 'Haven niet gevonden.');
    const station = built.stations.find((st) => st.id === body.stationId);
    if (!station) return fail(404, 'Station niet gevonden in deze haven.');
    const maxCranes = STATION_MAX_CRANES[station.level];
    if (station.cranes >= maxCranes) {
      return fail(400, `Maximaal aantal kranen (${maxCranes}) bereikt.`);
    }
    const requiredAfter = getRequiredPortStaff(built) + STAFF_PER_CRANE;
    if (built.staffCount < requiredAfter) {
      return fail(
        400,
        `Te weinig havenpersoneel in ${city.name}! Nodig: ${requiredAfter} (u heeft ${built.staffCount}).`
      );
    }
    const cost = getCraneBuyCost(station.level);
    if (company.balance < cost) {
      return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= cost;
    station.cranes += 1;
    appendLog(company, 'purchase', `Extra containerkraan gekocht in ${city.name}.`);
    return ok();
  }

  if (url === '/api/game/port/depth/upgrade') {
    const city = getPortById(
      typeof body.portId === 'string' ? body.portId : '',
      company.customPorts
    );
    const built = city ? company.ports[city.id] : undefined;
    if (!city || !built) return fail(404, 'Haven niet gevonden.');
    if ((built.depthLevel || 1) >= 3) return fail(400, 'Maximale diepte (16m) al bereikt.');
    const nextLevel = ((built.depthLevel || 1) + 1) as 2 | 3;
    const spec = DEPTH_SPECS[nextLevel];
    if (company.balance < spec.dredgeCost) {
      return fail(400, `Onvoldoende saldo (€${spec.dredgeCost.toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= spec.dredgeCost;
    built.depthLevel = nextLevel;
    appendLog(company, 'purchase', `Havenvloer in ${city.name} verdiept naar ${spec.label}.`);
    return ok();
  }

  if (url === '/api/game/port/fuel/upgrade') {
    const city = getPortById(
      typeof body.portId === 'string' ? body.portId : '',
      company.customPorts
    );
    const built = city ? company.ports[city.id] : undefined;
    if (!city || !built) return fail(404, 'Eigen haven niet gevonden.');
    if (city.isSmallPort) return fail(400, 'Op kleine havens is geen tankstation mogelijk.');
    if (built.hasFuelStation) return fail(400, `${city.name} heeft al een eigen tankstation.`);
    if (company.balance < PORT_FUEL_STATION_UPGRADE_COST) {
      return fail(
        400,
        `Onvoldoende saldo (€${PORT_FUEL_STATION_UPGRADE_COST.toLocaleString('nl-NL')} nodig voor de tankstation-upgrade).`
      );
    }
    company.balance = Math.max(
      0,
      Number((company.balance - PORT_FUEL_STATION_UPGRADE_COST).toFixed(2))
    );
    built.hasFuelStation = true;
    appendLog(
      company,
      'purchase',
      `Tankstation-upgrade gebouwd in eigen haven ${city.name} (-€${PORT_FUEL_STATION_UPGRADE_COST.toLocaleString('nl-NL')}). Schepen tanken hier nu voor €${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L!`
    );
    return ok();
  }

  if (url === '/api/game/port/staff/hire') {
    const city = getPortById(
      typeof body.portId === 'string' ? body.portId : '',
      company.customPorts
    );
    const built = city ? company.ports[city.id] : undefined;
    if (!city || !built) return fail(404, 'Haven niet gevonden.');
    if (company.balance < STAFF_HIRE_PACK_COST) {
      return fail(
        400,
        `Onvoldoende saldo (€${STAFF_HIRE_PACK_COST.toLocaleString('nl-NL')} nodig).`
      );
    }
    company.balance -= STAFF_HIRE_PACK_COST;
    built.staffCount += STAFF_HIRE_PACK_SIZE;
    appendLog(
      company,
      'purchase',
      `+${STAFF_HIRE_PACK_SIZE} personeelsleden aangenomen in ${city.name}.`
    );
    return ok();
  }

  if (url === '/api/game/refuel-station/buy') {
    const station = getRefuelStationById(typeof body.stationId === 'string' ? body.stationId : '');
    if (!station) return fail(400, 'Ongeldig refuel station gekozen.');
    if (company.ownedRefuelStations[station.id]) {
      return fail(400, `U bent al eigenaar van ${station.name}.`);
    }
    if (company.balance < station.buyCost) {
      return fail(400, `Onvoldoende saldo (€${station.buyCost.toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= station.buyCost;
    company.ownedRefuelStations[station.id] = true;
    appendLog(
      company,
      'purchase',
      `Eigen Refuel Station gekocht: ${station.name} (€${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L).`
    );
    return ok();
  }

  if (url === '/api/game/standplaats/buy') {
    const size = body.size;
    if (size !== 'small' && size !== 'medium' && size !== 'large') {
      return fail(400, 'Ongeldig type ligplaats gekozen.');
    }
    const builtPort =
      typeof body.portId === 'string' && company.ports[body.portId]
        ? company.ports[body.portId]
        : undefined;
    if (!builtPort) {
      return fail(400, 'Kies eerst een eigen haven om een ligplaats te kopen.');
    }
    const spec = STANDPLAATS_SPECS[size as ShipSizeCategory];
    if (company.balance < spec.cost) {
      return fail(400, `Onvoldoende saldo (€${spec.cost.toLocaleString('nl-NL')} nodig).`);
    }
    if (!builtPort.ligplaatsen) builtPort.ligplaatsen = { small: 1, medium: 0, large: 0 };
    company.balance -= spec.cost;
    builtPort.ligplaatsen[size as ShipSizeCategory] += 1;
    company.standplaatsen = getTotalCompanyLigplaatsen(company.ports);
    const cityName = getPortById(builtPort.portId, company.customPorts)?.name || 'haven';
    appendLog(company, 'purchase', `Nieuwe ${spec.label.toLowerCase()} in ${cityName} gekocht.`);
    return ok();
  }

  if (url === '/api/game/ship/move-to-ligplaats') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || !isShipParkedInStation(ship)) {
      return fail(400, 'Dit schip ligt momenteel niet stil in een laadstation.');
    }
    const builtPort = company.ports[ship.currentPortId];
    if (!builtPort) return fail(400, 'Alleen eigen havens hebben ligplaatsen.');
    const size = shipClassToSize(ship.classId);
    const spec = STANDPLAATS_SPECS[size];
    const cityName = getPortById(builtPort.portId, company.customPorts)?.name || 'haven';
    if (!hasFreeLigplaatsAtPort(builtPort, company.ships, ship.classId)) {
      const used = getPortLigplaatsCounts(builtPort.portId, company.ships)[size];
      const cap = getPortLigplaatsen(builtPort)[size];
      return fail(
        400,
        `Alle ${spec.pluralLabel.toLowerCase()} in ${cityName} zijn vol (${used}/${cap}). Koop eerst een extra ligplaats in ${cityName}!`
      );
    }
    ship.assignedStationId = null;
    ship.inLigplaats = true;
    ship.activity = 'idle';
    appendLog(
      company,
      'voyage',
      `${ship.name} is vanuit het laadstation naar een ligplaats in ${cityName} gevaren.`
    );
    tryAllocateQueuedShipsAtPort(company, builtPort.portId);
    return ok({ ship });
  }

  if (url === '/api/game/ship/buy') {
    const classId = body.classId;
    if (typeof classId !== 'string' || !(classId in SHIP_CLASSES)) {
      return fail(400, 'Ongeldig scheepstype.');
    }
    const targetPort = getPortById(
      typeof body.portId === 'string' ? body.portId : '',
      company.customPorts
    );
    if (!targetPort) {
      return fail(400, 'Geen haven gekozen. Bouw eerst een eigen haven aan de kust.');
    }
    const spec = SHIP_CLASSES[classId as ShipClassId];
    const shipUnlockKey = getShipClassUnlockKey(spec.id);
    if (shipUnlockKey) {
      const shipLock = getRankLockMessage(company.xp || 0, shipUnlockKey);
      if (shipLock) return fail(403, shipLock);
    }
    const size = shipClassToSize(spec.id);
    const builtPort = company.ports[targetPort.id];
    if (!builtPort) return fail(400, `U heeft nog geen haven gebouwd in ${targetPort.name}.`);
    if (!canPortHandleShip(builtPort, spec.id)) {
      return fail(400, `${targetPort.name} is te klein voor een ${spec.name}.`);
    }
    if (!hasFreeLigplaatsAtPort(builtPort, company.ships, spec.id)) {
      const used = getPortLigplaatsCounts(targetPort.id, company.ships)[size];
      const cap = getPortLigplaatsen(builtPort)[size];
      return fail(
        400,
        `Geen vrije ${STANDPLAATS_SPECS[size].label.toLowerCase()} in ${targetPort.name} (${used}/${cap} bezet). Koop eerst een extra ligplaats in ${targetPort.name}!`
      );
    }
    if (company.balance < spec.price) return fail(400, 'Onvoldoende saldo voor dit vrachtschip.');

    const cleanName =
      typeof body.shipName === 'string' && body.shipName.trim().length >= 2
        ? body.shipName.trim().slice(0, 28)
        : `MS ${spec.name.split(' ')[0]} ${company.ships.length + 1}`;
    const newShip: PlayerShip = {
      ...createStarterShip(`ship-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, cleanName),
      classId: spec.id,
      currentPortId: targetPort.id,
      inLigplaats: true,
      fuelLiters: spec.fuelCapacityLiters,
    };
    company.balance -= spec.price;
    company.ships.push(newShip);
    grantXp(company, XP_REWARDS.shipBought);
    appendLog(
      company,
      'purchase',
      `Nieuw schip gekocht: ${newShip.name} (${spec.name}, ${getShipSizeLabel(size)}) in ${targetPort.name}.`
    );
    return ok({ ship: newShip });
  }

  if (url === '/api/game/ship/sell') {
    const idx = company.ships.findIndex((s) => s.id === body.shipId);
    if (idx === -1) return fail(404, 'Schip niet gevonden.');
    const ship = company.ships[idx];
    if (ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, 'Schip moet stil liggen in een haven voordat u het verkoopt.');
    }
    if (getShipMarketCargo(ship) > 0) {
      return fail(400, 'Verkoop eerst alle gekochte marktcontainers aan boord voordat u dit schip verkoopt.');
    }
    const releasedContracts = releaseContractsForShip(company, ship.id);
    const sellValue = getShipSellValue(ship);
    company.ships.splice(idx, 1);
    company.balance += sellValue;
    appendLog(company, 'purchase', `${ship.name} verkocht voor €${sellValue.toLocaleString('nl-NL')}.`);
    for (const rc of releasedContracts) {
      appendLog(
        company,
        'event',
        `Contract teruggezet naar 'Ophalen': ${rc.containers}× ${rc.goodName} staat weer klaar in ${rc.originPortName} omdat ${ship.name} is verkocht.`
      );
    }
    return ok();
  }

  if (url === '/api/game/ship/rename') {
    if (typeof body.shipId !== 'string' || typeof body.name !== 'string') {
      return fail(400, 'Ongeldige aanvraag.');
    }
    const cleanName = body.name.replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2 || cleanName.length > 32) {
      return fail(400, 'Scheepsnaam moet tussen 2 en 32 tekens zijn.');
    }
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    const oldName = ship.name;
    ship.name = cleanName;
    appendLog(company, 'purchase', `Schip hernoemd: ${oldName} -> ${cleanName}.`);
    return ok();
  }

  if (url === '/api/game/ship/upgrade') {
    const validUpgrades: UpgradeType[] = [
      'containers',
      'engine',
      'speed',
      'security',
      'onboardCranes',
      'engineTier',
    ];
    if (typeof body.shipId !== 'string' || !validUpgrades.includes(body.upgradeType)) {
      return fail(400, 'Ongeldige upgrade-aanvraag.');
    }
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    if (ship.voyage || ship.refuelDivert) return fail(400, 'Schip moet in een haven liggen.');

    const spec = SHIP_CLASSES[ship.classId];
    if (body.upgradeType === 'containers') {
      const remainingSlots = Math.max(0, spec.maxContainers - getShipMaxContainers(ship));
      if (remainingSlots <= 0) return fail(400, 'Maximaal aantal containers bereikt.');
      const count = Math.min(remainingSlots, Math.max(1, Math.floor(Number(body.amount) || 1)));
      const cost = getContainerSlotsBatchCost(ship, count);
      if (company.balance < cost) {
        return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
      }
      company.balance -= cost;
      ship.upgrades.containers += count;
      appendLog(company, 'purchase', `${ship.name}: +${count} containerplaats(en) gekocht.`);
      return ok({ ship });
    }

    if (body.upgradeType === 'onboardCranes') {
      const craneLock = getRankLockMessage(company.xp || 0, 'onboard_crane');
      if (craneLock) return fail(403, craneLock);
      if (ship.activity !== 'idle') {
        return fail(400, 'Schip moet stil liggen (niet laden/ontladen) om een kraan te plaatsen.');
      }
      const maxCranes = getShipMaxOnboardCranes(ship.classId);
      if (maxCranes <= 0) {
        return fail(400, 'Alleen Handimax, Panamax en ULCV kunnen extra scheepskranen krijgen.');
      }
      const currentCranes = getShipOnboardCranes(ship);
      if (currentCranes >= maxCranes) {
        return fail(400, `Maximaal aantal scheepskranen (${maxCranes}) bereikt.`);
      }
      const cost = getShipOnboardCraneCost(ship);
      if (cost === null) {
        return fail(400, 'Geen extra scheepskraan beschikbaar.');
      }
      if (company.balance < cost) {
        return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
      }
      company.balance -= cost;
      ship.upgrades.onboardCranes = currentCranes + 1;
      grantXp(company, XP_REWARDS.majorUpgrade);
      appendLog(
        company,
        'purchase',
        `${ship.name}: extra scheepskraan #${currentCranes + 1} geplaatst (+1 container/min bij ontladen, €${cost.toLocaleString('nl-NL')}).`
      );
      return ok({ ship });
    }

    if (body.upgradeType === 'engineTier') {
      const m2Lock = getRankLockMessage(company.xp || 0, 'second_engine');
      if (m2Lock) return fail(403, m2Lock);
      if (ship.activity !== 'idle') {
        return fail(400, 'Schip moet stil liggen om de motorupgrade te plaatsen.');
      }
      if (getShipEngineTier(ship) >= 2) {
        return fail(400, 'Motor 2 is al geplaatst op dit schip.');
      }
      if (!canUnlockSecondEngine(ship)) {
        return fail(
          400,
          `Upgrade eerst alle Motorefficiëntie (${spec.maxUpgradeLevel}/${spec.maxUpgradeLevel}) en Romp & Schroef (${spec.maxUpgradeLevel}/${spec.maxUpgradeLevel}) upgrades.`
        );
      }
      const cost = getSecondEngineCost(ship.classId);
      if (company.balance < cost) {
        return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
      }
      company.balance = Number((company.balance - cost).toFixed(2));
      ship.upgrades.engineTier = 2;
      grantXp(company, XP_REWARDS.majorUpgrade);
      appendLog(
        company,
        'purchase',
        `${ship.name}: Motor 2 geplaatst! +15% vaarsnelheid en weer 6 motorefficiëntie- en 6 romp & schroef-upgrades vrijgespeeld (-€${cost.toLocaleString('nl-NL')}).`
      );
      return ok({ ship });
    }

    const typedUpgrade = body.upgradeType as Exclude<
      UpgradeType,
      'containers' | 'onboardCranes' | 'engineTier'
    >;
    const maxLvl = getShipMaxUpgradeLevel(ship.classId, typedUpgrade, getShipEngineTier(ship));
    if (ship.upgrades[typedUpgrade] >= maxLvl) {
      return fail(400, 'Maximaal upgrade-level bereikt.');
    }
    const cost = getUpgradeCost(ship, typedUpgrade);
    if (company.balance < cost) return fail(400, 'Onvoldoende saldo voor deze upgrade.');
    company.balance = Number((company.balance - cost).toFixed(2));
    ship.upgrades[typedUpgrade] += 1;
    if (typedUpgrade === 'security') ship.securityZones.bridge += 2;
    appendLog(company, 'purchase', `${ship.name} geüpgraded (${typedUpgrade}).`);
    return ok({ ship });
  }

  if (url === '/api/game/ship/refuel') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || ship.voyage) {
      return fail(
        400,
        'Schip moet aangemeerd liggen in een haven, boorplatform of fuel station om te tanken.'
      );
    }
    const maxCap = getShipTankCapacity(ship);
    const spaceLeft = Math.max(0, maxCap - ship.fuelLiters);
    if (spaceLeft <= 0.05) return fail(400, 'Brandstoftank is al vol.');
    const portHere = getPortById(ship.currentPortId, company.customPorts);
    const rigHere = getOilRigById(ship.currentPortId, company.customRigs);
    const fuelHere = getFuelStationById(ship.currentPortId, company.customFuelStations);
    const builtHere = company.ports[ship.currentPortId];
    const hasOwnFuelStation = Boolean(builtHere?.hasFuelStation);
    if (portHere?.isSmallPort && !hasOwnFuelStation) {
      return fail(400, 'Tanken is niet mogelijk bij deze kleine haven (geen tankstation).');
    }
    const canRefuelHere =
      hasOwnFuelStation || Boolean(rigHere) || Boolean(fuelHere) || Boolean(portHere?.hasFuel);
    if (!canRefuelHere) {
      return fail(
        400,
        builtHere
          ? `Deze eigen haven heeft nog geen tankstation-upgrade (€${PORT_FUEL_STATION_UPGRADE_COST.toLocaleString('nl-NL')}). Koop die in Havenbeheer om goedkoop (€${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L) te tanken.`
          : 'Deze haven heeft geen tankstation (alleen goederenruil). Tank in Rotterdam, New York, Kaapstad, Singapore, bij een boorplatform, fuel station of uw eigen haven mét tankstation-upgrade.'
      );
    }
    const isDiscounted = hasOwnFuelStation || Boolean(rigHere?.isCustom) || Boolean(fuelHere?.isCustom);
    const pricePerLiter = isDiscounted ? OWNED_REFUEL_PRICE_PER_LITER : MAP_REFUEL_PRICE_PER_LITER;
    const cost = Number((spaceLeft * pricePerLiter).toFixed(2));
    if (company.balance < cost) return fail(400, `Onvoldoende saldo (€${cost.toFixed(2)} nodig).`);
    company.balance = Number((company.balance - cost).toFixed(2));
    ship.fuelLiters = maxCap;
    const locName =
      getLocationById(
        ship.currentPortId,
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      )?.name || 'locatie';
    appendLog(
      company,
      'purchase',
      `${ship.name} volgetankt bij ${locName} (€${pricePerLiter.toFixed(2)}/L · €${cost.toFixed(2)}).`
    );
    return ok({ ship });
  }

  if (url === '/api/game/ship/security') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    const sz = body.securityZones;
    if (!sz || typeof sz !== 'object') return fail(400, 'Ongeldige zone-indeling.');
    const maxGuards = getShipTotalGuards(ship);
    const nextZones: Record<ShipZoneId, number> = {
      bow: Math.max(0, Math.floor(Number(sz.bow) || 0)),
      port: Math.max(0, Math.floor(Number(sz.port) || 0)),
      starboard: Math.max(0, Math.floor(Number(sz.starboard) || 0)),
      bridge: Math.max(0, Math.floor(Number(sz.bridge) || 0)),
      stern: Math.max(0, Math.floor(Number(sz.stern) || 0)),
    };
    const sum = Object.values(nextZones).reduce((a, b) => a + b, 0);
    if (sum > maxGuards) return fail(400, `Maximaal ${maxGuards} beveiligers beschikbaar.`);
    ship.securityZones = nextZones;
    return ok({ ship });
  }

  if (url === '/api/game/market/buy') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, 'Schip moet stil aangemeerd liggen in een haven om goederen te kopen.');
    }
    const port = getPortById(ship.currentPortId, company.customPorts);
    if (!port) {
      return fail(400, 'Kopen en verkopen op de dagmarkt kan alleen in een haven.');
    }
    const good = TRADE_GOODS.find((g) => g.id === body.goodId);
    if (!good) return fail(400, 'Ongeldig goed gekozen.');

    const gameDay = getGameDayNumber(company.simElapsedHours || 0);
    const quote = getPortGoodQuote(port, good.id, getGameDayKey(gameDay));
    const freeSpace = getShipFreeCargo(ship);
    if (freeSpace <= 0) return fail(400, 'Het ruim is vol! Geen vrije laadruimte meer.');

    const maxByBalance =
      quote.buyPrice > 0 ? Math.floor(Math.max(0, company.balance) / quote.buyPrice) : 0;
    const maxBuyable = Math.max(0, Math.min(freeSpace, maxByBalance));

    let qty = 0;
    if (body.amount === 'max') {
      qty = maxBuyable;
    } else {
      const parsed = Number(body.amount);
      if (!Number.isFinite(parsed) || Math.floor(parsed) <= 0) {
        return fail(400, 'Ongeldig aantal containers.');
      }
      qty = Math.floor(parsed);
    }

    if (qty <= 0) {
      return fail(
        400,
        `Onvoldoende saldo om ${good.name} te kopen (€${quote.buyPrice.toLocaleString('nl-NL')}/container).`
      );
    }
    if (qty > freeSpace) {
      return fail(
        400,
        `Niet genoeg laadruimte: slechts ${freeSpace} ${freeSpace === 1 ? 'container' : 'containers'} vrij.`
      );
    }
    const totalCost = Math.max(0, Math.round(qty * quote.buyPrice));
    if (company.balance < totalCost) {
      return fail(400, `Onvoldoende saldo (€${totalCost.toLocaleString('nl-NL')} nodig).`);
    }

    company.balance = Math.max(0, Number((company.balance - totalCost).toFixed(2)));
    const maxForMarket = Math.max(0, getShipMaxContainers(ship) - getShipContractCargoUsed(ship));
    const currentHold = sanitizeCargoHold(ship.cargoHold, maxForMarket);
    const prevQty = Math.max(0, currentHold[good.id] || 0);
    const distMap: Record<string, number> = { ...(ship.cargoHoldDistanceNm || {}) };
    const prevDist = Math.max(0, Number(distMap[good.id] || 0));
    const newQty = prevQty + qty;
    distMap[good.id] = prevQty > 0 ? Math.round((prevDist * prevQty) / newQty) : 0;
    ship.cargoHoldDistanceNm = distMap;
    currentHold[good.id] = Math.max(0, newQty);
    ship.cargoHold = sanitizeCargoHold(currentHold, maxForMarket);
    appendLog(
      company,
      'purchase',
      `${ship.name} kocht ${qty}× ${good.name} in ${port.name} voor €${totalCost.toLocaleString('nl-NL')} (€${quote.buyPrice.toLocaleString('nl-NL')}/st).`
    );
    return ok({ ship });
  }

  if (url === '/api/game/market/sell') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, 'Schip moet stil aangemeerd liggen in een haven om goederen te verkopen.');
    }
    const port = getPortById(ship.currentPortId, company.customPorts);
    if (!port) {
      return fail(400, 'Kopen en verkopen op de dagmarkt kan alleen in een haven.');
    }
    const good = TRADE_GOODS.find((g) => g.id === body.goodId);
    if (!good) return fail(400, 'Ongeldig goed gekozen.');

    const maxForMarket = Math.max(0, getShipMaxContainers(ship) - getShipContractCargoUsed(ship));
    const currentHold = sanitizeCargoHold(ship.cargoHold, maxForMarket);
    const owned = Math.max(0, currentHold[good.id] || 0);
    if (owned <= 0) return fail(400, `Geen ${good.name} aan boord om te verkopen.`);

    let qty = 0;
    if (body.amount === 'max') {
      qty = owned;
    } else {
      const parsed = Number(body.amount);
      if (!Number.isFinite(parsed) || Math.floor(parsed) <= 0) {
        return fail(400, 'Ongeldig aantal containers.');
      }
      qty = Math.floor(parsed);
    }
    if (qty > owned) return fail(400, `U heeft maar ${owned}× ${good.name} aan boord.`);

    const gameDay = getGameDayNumber(company.simElapsedHours || 0);
    const quote = getPortGoodQuote(port, good.id, getGameDayKey(gameDay));
    const traveledNm = Math.max(0, Number(ship.cargoHoldDistanceNm?.[good.id] || 0));
    const { finalPrice, bonusPct } = applyDistanceSaleBonus(quote.sellPrice, traveledNm);
    const revenue = Math.max(0, Math.round(qty * finalPrice));

    const remaining = Math.max(0, owned - qty);
    if (remaining === 0) {
      delete currentHold[good.id];
      if (ship.cargoHoldDistanceNm) {
        const nextDist = { ...ship.cargoHoldDistanceNm };
        delete nextDist[good.id];
        ship.cargoHoldDistanceNm = nextDist;
      }
    } else {
      currentHold[good.id] = remaining;
    }
    ship.cargoHold = sanitizeCargoHold(currentHold, maxForMarket);

    company.balance = Math.max(0, Number((company.balance + revenue).toFixed(2)));
    company.totalEarnings += revenue;
    company.totalContainersDelivered += qty;
    ship.totalProfit += revenue;
    grantXp(company, Math.max(XP_REWARDS.marketSellMin, qty * XP_REWARDS.marketSellPerContainer));
    const bonusText =
      bonusPct > 0
        ? ` incl. +${bonusPct.toString().replace('.', ',')}% afstandsbonus`
        : '';
    appendLog(
      company,
      'voyage',
      `${ship.name} verkocht ${qty}× ${good.name} in ${port.name} voor €${revenue.toLocaleString('nl-NL')} (€${finalPrice.toLocaleString('nl-NL')}/st${bonusText}).`
    );
    return ok({ ship });
  }

  if (url === '/api/game/contract/pickup') {
    const contractId = typeof body.contractId === 'string' ? body.contractId : '';
    const shipId = typeof body.shipId === 'string' ? body.shipId : '';
    if (!Array.isArray(company.contracts)) company.contracts = [];
    const contract = company.contracts.find((c) => c.id === contractId);
    if (!contract) return fail(404, 'Contract niet gevonden.');
    if (contract.status !== 'open') {
      return fail(400, 'Dit contract is al opgehaald.');
    }
    const ship = company.ships.find((s) => s.id === shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    if (ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, 'Schip moet stil aangemeerd liggen om contractlading op te halen.');
    }
    if (ship.currentPortId !== contract.originPortId) {
      return fail(400, `Vaar eerst met ${ship.name} naar ${contract.originPortName} om op te halen.`);
    }
    const freeSpace = getShipFreeCargo(ship);
    if (freeSpace < contract.containers) {
      return fail(
        400,
        `Niet genoeg vrije ruimte op ${ship.name}: ${contract.containers} TEU nodig, ${freeSpace} TEU vrij.`
      );
    }

    if (!ship.contractCargo || typeof ship.contractCargo !== 'object') {
      ship.contractCargo = {};
    }
    ship.contractCargo[contract.id] = contract.containers;
    contract.status = 'picked_up';
    contract.assignedShipId = ship.id;
    contract.pickedUpAtMs = Date.now();
    appendLog(
      company,
      'voyage',
      `Contract opgehaald: ${contract.containers}× ${contract.goodName} geladen op ${ship.name} in ${contract.originPortName} (gratis). Lever af in ${contract.destPortName} voor €${contract.rewardEur.toLocaleString('nl-NL')}.`
    );
    return ok({ contract, ship });
  }

  if (url === '/api/game/contract/deliver') {
    const contractId = typeof body.contractId === 'string' ? body.contractId : '';
    if (!Array.isArray(company.contracts)) company.contracts = [];
    const idx = company.contracts.findIndex((c) => c.id === contractId);
    if (idx === -1) return fail(404, 'Contract niet gevonden of al afgeleverd.');
    const contract = company.contracts[idx];
    if (contract.status !== 'picked_up') {
      return fail(400, `Haal dit contract eerst op in ${contract.originPortName}.`);
    }
    const targetShipId =
      typeof body.shipId === 'string' && body.shipId ? body.shipId : contract.assignedShipId;
    const ship = company.ships.find((s) => s.id === targetShipId && s.id === contract.assignedShipId);
    if (!ship) {
      contract.status = 'open';
      contract.assignedShipId = null;
      contract.pickedUpAtMs = null;
      return fail(400, 'Het schip met deze contractlading is niet meer beschikbaar. Contract staat weer open.');
    }
    if (ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, `${ship.name} moet stil aangemeerd liggen in ${contract.destPortName} om af te leveren.`);
    }
    if (ship.currentPortId !== contract.destPortId) {
      return fail(400, `Vaar eerst met ${ship.name} naar ${contract.destPortName} om af te leveren.`);
    }
    const carriedQty = ship.contractCargo?.[contract.id] ?? 0;
    if (carriedQty < contract.containers) {
      contract.status = 'open';
      contract.assignedShipId = null;
      contract.pickedUpAtMs = null;
      if (ship.contractCargo) delete ship.contractCargo[contract.id];
      return fail(400, 'Contractlading niet gevonden op dit schip. Contract staat weer open.');
    }

    // Verwijder het contract eerst zodat dubbele uitbetaling onmogelijk is
    company.contracts.splice(idx, 1);
    if (ship.contractCargo) delete ship.contractCargo[contract.id];

    const reward = Math.max(0, Math.round(contract.rewardEur));
    company.balance = Math.max(0, Number((company.balance + reward).toFixed(2)));
    company.totalEarnings += reward;
    company.totalContainersDelivered += contract.containers;
    company.contractsCompleted = (company.contractsCompleted || 0) + 1;
    company.reputation += 4;
    ship.totalVoyages += 1;
    ship.totalProfit += reward;
    grantXp(company, XP_REWARDS.contractBase + contract.containers * XP_REWARDS.contractPerContainer);

    // Was de timer gepauzeerd bij 3 contracten? Start nu een nieuwe periode van 3 uur!
    if (company.contracts.length < MAX_ACTIVE_CONTRACTS && company.nextContractAtMs == null) {
      company.nextContractAtMs = Date.now() + CONTRACT_INTERVAL_MS;
    }

    appendLog(
      company,
      'voyage',
      `Contract afgeleverd in ${contract.destPortName}! ${contract.containers}× ${contract.goodName} (+€${reward.toLocaleString('nl-NL')}).`
    );
    return ok({ deliveredContractId: contractId, rewardEur: reward, ship });
  }

  if (url === '/api/game/contract/reject') {
    const contractId = typeof body.contractId === 'string' ? body.contractId : '';
    if (!Array.isArray(company.contracts)) company.contracts = [];
    const idx = company.contracts.findIndex((c) => c.id === contractId);
    if (idx === -1) return fail(404, 'Contract niet gevonden.');
    const contract = company.contracts[idx];
    if (contract.status !== 'open') {
      return fail(400, 'Een contract dat al aan boord ligt kunt u niet afwijzen.');
    }

    company.contracts.splice(idx, 1);

    // Was de timer gepauzeerd bij 3 contracten? Start nu een nieuwe periode van 3 uur.
    // Liep de timer al (<3 contracten)? Laat die gewoon doorlopen zodat de speler moet wachten.
    if (company.contracts.length < MAX_ACTIVE_CONTRACTS && company.nextContractAtMs == null) {
      company.nextContractAtMs = Date.now() + CONTRACT_INTERVAL_MS;
    }

    appendLog(
      company,
      'voyage',
      `Contract afgewezen: ${contract.containers}× ${contract.goodName} (${contract.originPortName} → ${contract.destPortName}). Wacht tot het volgende contract vrijkomt.`
    );
    return ok({ rejectedContractId: contractId, nextContractAtMs: company.nextContractAtMs });
  }

  if (url === '/api/game/voyage/reroute') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.voyage) {
      return fail(400, 'Dit schip is momenteel niet onderweg.');
    }
    if (ship.refuelDivert) {
      return fail(400, 'Dit schip wijkt al uit om noodbrandstof te tanken.');
    }
    const hasPirateAlert = company.activeEvents.some(
      (e) => e.shipId === ship.id && e.type === 'pirate_attack'
    );
    if (hasPirateAlert) {
      return fail(400, 'Los eerst de piratenaanval op voordat u de koers wijzigt!');
    }
    const destinationPortId =
      typeof body.destinationPortId === 'string' ? body.destinationPortId : '';
    const mode: 'new_destination' | 'stopover' =
      body.mode === 'stopover' ? 'stopover' : 'new_destination';
    const destLoc = getLocationById(
      destinationPortId,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!destLoc) return fail(400, 'Ongeldige bestemming gekozen.');
    if (destinationPortId === ship.voyage.destinationPortId) {
      return fail(400, `Uw schip vaart al richting ${destLoc.name}.`);
    }
    const destBuilt = company.ports[destinationPortId];
    if (destBuilt && !canPortHandleShip(destBuilt, ship.classId)) {
      return fail(400, `Uw eigen haven in ${destLoc.name} is te ondiep voor ${ship.name}.`);
    }

    const pos = interpolateShipPosition(ship.voyage.waypoints, ship.voyage.progress);
    const plan = computeReroutePlan(
      pos.lon,
      pos.lat,
      destinationPortId,
      ship,
      store.weatherCells,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!plan.withinShipRange) {
      return fail(
        400,
        `${destLoc.name} ligt te ver weg vanaf deze positie (${plan.durationHours}u, max ${plan.maxShipHours}u voor dit schip).`
      );
    }

    const currentVoyage = ship.voyage;
    const holdUsed = getShipUsedCargo(ship);

    if (mode === 'stopover') {
      const savedDest =
        currentVoyage.savedDestination ?? {
          destinationPortId: currentVoyage.destinationPortId,
          cargo: currentVoyage.cargo,
          totalContainers: currentVoyage.totalContainers,
          expectedPayout: currentVoyage.expectedPayout,
          cargoMode: currentVoyage.cargoMode,
          purchaseCostPaid: currentVoyage.purchaseCostPaid,
          loadingFeePaid: currentVoyage.loadingFeePaid,
          afterUnloadAction: currentVoyage.afterUnloadAction,
        };
      if (destinationPortId === savedDest.destinationPortId) {
        return fail(400, 'De tussenstop moet een andere locatie zijn dan uw eindbestemming.');
      }
      const finalName =
        getLocationById(
          savedDest.destinationPortId,
          company.customPorts,
          company.customRigs,
          company.customFuelStations
        )?.name || 'eindbestemming';

      ship.voyage = {
        id: `voy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        originPortId: currentVoyage.originPortId,
        destinationPortId,
        waypoints: plan.waypoints,
        distanceNm: plan.distanceNm,
        durationHours: plan.durationHours,
        startedAtMs: Date.now(),
        progress: 0,
        fuelConsumedLiters: 0,
        estimatedFuelLiters: plan.fuelLiters,
        cargo: [],
        totalContainers: 0,
        expectedPayout: 0,
        weatherImpact: plan.weather,
        cargoMode: 'empty_reposition',
        afterUnloadAction: 'ligplaats',
        isStopoverLeg: true,
        savedDestination: savedDest,
        eventChecked: false,
        eventTriggered: false,
      };
      ship.pausedVoyage = null;
      appendLog(
        company,
        'voyage',
        `Tussenstop ingesteld: ${ship.name} wijkt uit naar ${destLoc.name} (${plan.durationHours}u). Oorspronkelijke eindbestemming ${finalName} blijft bewaard!`
      );
      return ok({ ship });
    }

    // Nieuwe eindbestemming: eigen ruim & contractlading blijven altijd aan boord!
    const hadDealCargo =
      currentVoyage.totalContainers > 0 || Boolean(currentVoyage.savedDestination?.totalContainers);
    ship.voyage = {
      id: `voy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      originPortId: currentVoyage.originPortId,
      destinationPortId,
      waypoints: plan.waypoints,
      distanceNm: plan.distanceNm,
      durationHours: plan.durationHours,
      startedAtMs: Date.now(),
      progress: 0,
      fuelConsumedLiters: 0,
      estimatedFuelLiters: plan.fuelLiters,
      cargo: [],
      totalContainers: 0,
      expectedPayout: 0,
      weatherImpact: plan.weather,
      cargoMode: holdUsed > 0 ? 'hold_transport' : 'empty_reposition',
      afterUnloadAction: currentVoyage.afterUnloadAction ?? 'ligplaats',
      isStopoverLeg: false,
      savedDestination: null,
      eventChecked: false,
      eventTriggered: false,
    };
    ship.pausedVoyage = null;
    if (Array.isArray(ship.routeSchedule) && ship.routeSchedule[0] === destinationPortId) {
      ship.routeSchedule.shift();
    }
    appendLog(
      company,
      'voyage',
      `Koers gewijzigd: ${ship.name} vaart nu direct naar ${destLoc.name} (${plan.durationHours}u)${
        hadDealCargo ? ' — openstaande deal-lading van de oude bestemming is geannuleerd.' : '.'
      }`
    );
    return ok({ ship });
  }

  if (url === '/api/game/voyage/resume') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, 'Schip moet stil liggen in de tussenstop om de reis te hervatten.');
    }
    const paused = ship.pausedVoyage;
    if (!paused) return fail(400, 'Er is geen gepauzeerde eindbestemming om te hervatten.');
    const destLoc = getLocationById(
      paused.destinationPortId,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!destLoc) {
      ship.pausedVoyage = null;
      return fail(400, 'De oorspronkelijke eindbestemming bestaat niet meer.');
    }
    if (paused.destinationPortId === ship.currentPortId) {
      ship.pausedVoyage = null;
      return ok({ ship });
    }
    const destBuilt = company.ports[paused.destinationPortId];
    if (destBuilt && !canPortHandleShip(destBuilt, ship.classId)) {
      return fail(400, `Uw eigen haven in ${destLoc.name} is te ondiep voor ${ship.name}.`);
    }
    const plan = computeVoyagePlan(
      ship.currentPortId,
      paused.destinationPortId,
      ship,
      store.weatherCells,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!plan.withinShipRange) {
      return fail(
        400,
        `${destLoc.name} ligt te ver weg vanaf deze tussenstop (${plan.durationHours}u, max ${plan.maxShipHours}u).`
      );
    }
    if (ship.fuelLiters < plan.fuelLiters) {
      return fail(
        400,
        `Niet genoeg brandstof om verder te varen! Nodig: ${Math.ceil(plan.fuelLiters).toLocaleString('nl-NL')} L, in tank: ${Math.floor(ship.fuelLiters).toLocaleString('nl-NL')} L. Tank eerst bij.`
      );
    }

    const originName =
      getLocationById(
        ship.currentPortId,
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      )?.name || 'tussenstop';

    ship.voyage = {
      id: `voy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      originPortId: ship.currentPortId,
      destinationPortId: paused.destinationPortId,
      waypoints: plan.waypoints,
      distanceNm: plan.distanceNm,
      durationHours: plan.durationHours,
      startedAtMs: Date.now(),
      progress: 0,
      fuelConsumedLiters: 0,
      estimatedFuelLiters: plan.fuelLiters,
      cargo: paused.cargo || [],
      totalContainers: paused.totalContainers || 0,
      expectedPayout: paused.expectedPayout || 0,
      weatherImpact: plan.weather,
      cargoMode: paused.cargoMode || (getShipUsedCargo(ship) > 0 ? 'hold_transport' : 'empty_reposition'),
      purchaseCostPaid: paused.purchaseCostPaid || 0,
      loadingFeePaid: paused.loadingFeePaid || 0,
      afterUnloadAction: paused.afterUnloadAction ?? 'ligplaats',
      isStopoverLeg: false,
      savedDestination: null,
      eventChecked: false,
      eventTriggered: false,
    };
    ship.pausedVoyage = null;
    ship.currentPortId = null;
    ship.assignedStationId = null;
    ship.inLigplaats = false;
    ship.activity = 'idle';
    ship.activityProgress = 0;
    ship.activityDurationHours = 0;
    appendLog(
      company,
      'voyage',
      `Reis hervat: ${ship.name} vertrekt uit tussenstop ${originName} richting ${destLoc.name} (${plan.durationHours}u).`
    );
    return ok({ ship });
  }

  if (url === '/api/game/voyage/cancel-paused') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    if (!ship.pausedVoyage) return ok({ ship });
    const oldName =
      getLocationById(
        ship.pausedVoyage.destinationPortId,
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      )?.name || 'oude eindbestemming';
    ship.pausedVoyage = null;
    appendLog(
      company,
      'voyage',
      `${ship.name}: bewaarde eindbestemming (${oldName}) geannuleerd.`
    );
    return ok({ ship });
  }

  if (url === '/api/game/voyage/schedule/add') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    const destinationPortId =
      typeof body.destinationPortId === 'string' ? body.destinationPortId : '';
    const destLoc = getLocationById(
      destinationPortId,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!destLoc) return fail(400, 'Ongeldige bestemming gekozen.');
    const destBuilt = company.ports[destinationPortId];
    if (destBuilt && !canPortHandleShip(destBuilt, ship.classId)) {
      return fail(400, `Uw eigen haven in ${destLoc.name} is te ondiep voor ${ship.name}.`);
    }
    const schedule = Array.isArray(ship.routeSchedule) ? [...ship.routeSchedule] : [];
    if (schedule.length >= MAX_ROUTE_SCHEDULE_STOPS) {
      return fail(
        400,
        `Uw vaarschema zit vol (maximaal ${MAX_ROUTE_SCHEDULE_STOPS} bestemmingen tegelijk).`
      );
    }
    const lastStop =
      schedule.length > 0
        ? schedule[schedule.length - 1]
        : ship.voyage?.destinationPortId ?? ship.currentPortId;
    if (lastStop === destinationPortId) {
      return fail(400, `${destLoc.name} staat al direct hiervoor als bestemming.`);
    }
    if (company.balance < ROUTE_SCHEDULE_STOP_FEE_EUR) {
      return fail(
        400,
        `Onvoldoende saldo! Een extra bestemming toevoegen aan het vaarschema kost €${ROUTE_SCHEDULE_STOP_FEE_EUR.toLocaleString('nl-NL')}.`
      );
    }
    company.balance = Math.max(0, Number((company.balance - ROUTE_SCHEDULE_STOP_FEE_EUR).toFixed(2)));
    schedule.push(destinationPortId);
    ship.routeSchedule = schedule;
    appendLog(
      company,
      'voyage',
      `Vaarschema: ${destLoc.name} toegevoegd aan ${ship.name} (stop #${schedule.length} · -€${ROUTE_SCHEDULE_STOP_FEE_EUR.toLocaleString('nl-NL')}).`
    );
    return ok({ ship });
  }

  if (url === '/api/game/voyage/schedule/remove') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    const idx = Number(body.index);
    const schedule = Array.isArray(ship.routeSchedule) ? [...ship.routeSchedule] : [];
    if (!Number.isInteger(idx) || idx < 0 || idx >= schedule.length) {
      return fail(400, 'Ongeldige stop om te verwijderen.');
    }
    const [removedId] = schedule.splice(idx, 1);
    ship.routeSchedule = schedule;
    const removedName =
      getLocationById(
        removedId,
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      )?.name || 'bestemming';
    appendLog(company, 'voyage', `Vaarschema: ${removedName} verwijderd bij ${ship.name}.`);
    return ok({ ship });
  }

  if (url === '/api/game/voyage/schedule/move') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    const idx = Number(body.index);
    const direction = body.direction === 'up' ? -1 : 1;
    const schedule = Array.isArray(ship.routeSchedule) ? [...ship.routeSchedule] : [];
    const targetIdx = idx + direction;
    if (!Number.isInteger(idx) || idx < 0 || idx >= schedule.length || targetIdx < 0 || targetIdx >= schedule.length) {
      return ok({ ship });
    }
    [schedule[idx], schedule[targetIdx]] = [schedule[targetIdx], schedule[idx]];
    ship.routeSchedule = schedule;
    return ok({ ship });
  }

  if (url === '/api/game/voyage/schedule/clear') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    ship.routeSchedule = [];
    appendLog(company, 'voyage', `Vaarschema van ${ship.name} is leeggemaakt.`);
    return ok({ ship });
  }

  if (url === '/api/game/voyage/schedule/toggle-auto') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship) return fail(404, 'Schip niet gevonden.');
    ship.autoFollowSchedule = Boolean(body.autoFollow);
    appendLog(
      company,
      'voyage',
      ship.autoFollowSchedule
        ? `Vaarschema: ${ship.name} vaart voortaan automatisch door naar de volgende stop.`
        : `Vaarschema: ${ship.name} wacht voortaan in elke haven op uw vertreksignaal.`
    );
    return ok({ ship });
  }

  if (url === '/api/game/voyage/schedule/next') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, 'Schip moet stil liggen in een haven om naar de volgende stop te vertrekken.');
    }
    const schedule = Array.isArray(ship.routeSchedule) ? [...ship.routeSchedule] : [];
    while (schedule.length > 0) {
      const head = schedule[0];
      const headLoc = getLocationById(
        head,
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      );
      if (!headLoc || head === ship.currentPortId) {
        schedule.shift();
      } else {
        break;
      }
    }
    ship.routeSchedule = schedule;
    if (schedule.length === 0) {
      return fail(400, 'Er staan geen verdere bestemmingen in het vaarschema.');
    }
    const nextId = schedule[0];
    const destLoc = getLocationById(
      nextId,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!destLoc) return fail(400, 'Ongeldige volgende bestemming.');
    const destBuilt = company.ports[nextId];
    if (destBuilt && !canPortHandleShip(destBuilt, ship.classId)) {
      return fail(400, `Uw eigen haven in ${destLoc.name} is te ondiep voor ${ship.name}.`);
    }
    const plan = computeVoyagePlan(
      ship.currentPortId,
      nextId,
      ship,
      store.weatherCells,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!plan.withinShipRange) {
      return fail(
        400,
        `${destLoc.name} ligt te ver weg (${plan.durationHours}u, max ${plan.maxShipHours}u voor dit schip).`
      );
    }
    if (ship.fuelLiters < plan.fuelLiters) {
      return fail(
        400,
        `Niet genoeg brandstof voor ${destLoc.name}! Nodig: ${Math.ceil(plan.fuelLiters).toLocaleString('nl-NL')} L, in tank: ${Math.floor(ship.fuelLiters).toLocaleString('nl-NL')} L.`
      );
    }
    const originPortId = ship.currentPortId;
    const originName =
      getLocationById(
        originPortId,
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      )?.name || 'haven';
    const holdUsed = getShipUsedCargo(ship);
    schedule.shift();
    ship.routeSchedule = schedule;
    ship.pausedVoyage = null;
    const prevBuilt = company.ports[originPortId];
    const heldStationId = isShipParkedInStation(ship) && prevBuilt ? ship.assignedStationId : null;
    ship.voyage = {
      id: `voy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      originPortId,
      destinationPortId: nextId,
      waypoints: plan.waypoints,
      distanceNm: plan.distanceNm,
      durationHours: plan.durationHours,
      startedAtMs: Date.now(),
      progress: 0,
      fuelConsumedLiters: 0,
      estimatedFuelLiters: plan.fuelLiters,
      cargo: [],
      totalContainers: 0,
      expectedPayout: 0,
      weatherImpact: plan.weather,
      cargoMode: holdUsed > 0 ? 'hold_transport' : 'empty_reposition',
      afterUnloadAction: 'ligplaats',
      isStopoverLeg: false,
      savedDestination: null,
      eventChecked: false,
      eventTriggered: false,
    };
    ship.currentPortId = null;
    ship.assignedStationId = null;
    ship.inLigplaats = false;
    ship.activity = 'idle';
    ship.activityProgress = 0;
    ship.activityDurationHours = 0;
    if (heldStationId) {
      tryAllocateQueuedShipsAtPort(company, originPortId);
    }
    appendLog(
      company,
      'voyage',
      `Vaarschema: ${ship.name} vertrekt van ${originName} naar ${destLoc.name} (${plan.durationHours}u, nog ${schedule.length} stops in lijst).`
    );
    return ok({ ship });
  }

  if (url === '/api/game/voyage/start') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, 'Schip is momenteel onderweg of bezet met laden/ontladen.');
    }
    const destinationPortId = body.destinationPortId;
    const originLoc = getLocationById(
      ship.currentPortId,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    const destLoc =
      typeof destinationPortId === 'string'
        ? getLocationById(
            destinationPortId,
            company.customPorts,
            company.customRigs,
            company.customFuelStations
          )
        : undefined;
    if (!originLoc || !destLoc) {
      return fail(400, 'Ongeldige bestemming gekozen.');
    }
    if (destinationPortId === ship.currentPortId) {
      return fail(400, 'Kies een andere bestemming.');
    }

    const originRig = originLoc.rig;
    const destRig = destLoc.rig;
    const originFuel = originLoc.fuelStation;
    const destFuel = destLoc.fuelStation;
    const originBuilt = originRig || originFuel ? undefined : company.ports[ship.currentPortId];
    const destBuilt = destRig || destFuel ? undefined : company.ports[destinationPortId];
    if (originBuilt && !canPortHandleShip(originBuilt, ship.classId)) {
      return fail(400, 'Uw eigen vertrekhaven is te klein/ondiep voor dit schip.');
    }
    if (destBuilt && !canPortHandleShip(destBuilt, ship.classId)) {
      return fail(400, 'Uw eigen bestemmingshaven is te klein/ondiep voor dit schip.');
    }

    const plan = computeVoyagePlan(
      ship.currentPortId,
      destinationPortId,
      ship,
      store.weatherCells,
      company.customPorts,
      company.customRigs,
      company.customFuelStations
    );
    if (!plan.withinShipRange) {
      return fail(400, `Deze route (${plan.durationHours}u) overschrijdt het bereik van dit schip.`);
    }
    if (ship.fuelLiters < plan.fuelLiters) {
      return fail(
        400,
        `Niet genoeg brandstof voor deze reis! Nodig: ${Math.ceil(plan.fuelLiters).toLocaleString('nl-NL')} L, in tank: ${Math.floor(ship.fuelLiters).toLocaleString('nl-NL')} L. Tank eerst bij.`
      );
    }

    const offerIds: string[] = Array.isArray(body.selectedOfferIds) ? body.selectedOfferIds : [];
    const holdUsed = getShipUsedCargo(ship);
    let remainingCap = getShipFreeCargo(ship);
    const cargoBatches = [];
    let totalContainers = 0;
    let expectedPayout = 0;
    let purchaseCostPaid = 0;
    let loadingFeePaid = 0;
    let cargoMode: VoyageCargoMode = 'freight';

    if (originFuel || destFuel) {
      if (offerIds.length > 0) {
        return fail(
          400,
          'Bij een Fuel Station kunt u alleen leeg naartoe of vandaan varen om te tanken (geen vrachtvervoer).'
        );
      }
      cargoMode = 'empty_reposition';
    } else if (destRig?.isCustom) {
      if (offerIds.length > 0) {
        return fail(
          400,
          'Op een eigen boorplatform kunt u geen voedselartikelen of vracht verkopen.'
        );
      }
      cargoMode = 'empty_reposition';
    } else if (destRig && !destRig.isCustom) {
      if (offerIds.length === 0) {
        cargoMode = 'empty_reposition';
      } else if (originRig || originFuel) {
        return fail(400, 'Voedselmiddelen moeten vanuit een haven worden ingeladen.');
      } else {
        const quota = getRemainingRigFoodQuota(destRig.id, company.rigFoodTracker);
        if (quota.remaining <= 0) {
          return fail(
            400,
            `${destRig.name} heeft al het maximum aan voedselmiddelen (${OIL_RIG_FOOD_MAX_CONTAINERS} TEU). Wacht tot de 3-uur reset.`
          );
        }
        const foodOffers = getFoodSupplyOffers(
          ship.currentPortId,
          destRig,
          plan.distanceNm,
          quota.remaining
        );
        const chosenFood = foodOffers.filter((o) => offerIds.includes(o.id));
        if (chosenFood.length === 0) {
          return fail(400, 'Ongeldige voedselzending gekozen.');
        }
        remainingCap = Math.min(remainingCap, quota.remaining);
        for (const offer of chosenFood) {
          if (remainingCap <= 0) break;
          const loaded = Math.min(remainingCap, offer.containers);
          const payout = Math.round(loaded * offer.payoutPerContainer);
          cargoBatches.push({
            id: offer.id,
            cargoName: offer.cargoName,
            category: offer.category,
            containers: loaded,
            payoutTotal: payout,
          });
          totalContainers += loaded;
          expectedPayout += payout;
          remainingCap -= loaded;
        }
        cargoMode = 'food_supply';
        const originFees = computePortCargoFees(
          ship.currentPortId,
          totalContainers,
          Boolean(originBuilt),
          company.customPorts
        );
        loadingFeePaid = originFees.loadingFee;
        if (company.balance < loadingFeePaid) {
          return fail(
            400,
            `Onvoldoende saldo voor inlaadkosten (€${loadingFeePaid.toLocaleString('nl-NL')} nodig).`
          );
        }
        company.balance = Math.max(0, Number((company.balance - loadingFeePaid).toFixed(2)));
        const existing = company.rigFoodTracker[destRig.id] || {
          deliveredContainers: 0,
          remainingResetHours: 0,
        };
        company.rigFoodTracker[destRig.id] = {
          deliveredContainers: Math.min(
            OIL_RIG_FOOD_MAX_CONTAINERS,
            existing.deliveredContainers + totalContainers
          ),
          remainingResetHours:
            existing.remainingResetHours > 0
              ? existing.remainingResetHours
              : OIL_RIG_FOOD_RESET_HOURS,
        };
      }
    } else if (originRig?.isCustom) {
      if (offerIds.length === 0) {
        cargoMode = 'empty_reposition';
      } else {
        const oilOffers = getOilTradeOffers(originRig, destinationPortId, plan.distanceNm);
        const chosenOil = oilOffers.filter((o) => offerIds.includes(o.id));
        if (chosenOil.length === 0) {
          return fail(400, 'Ongeldige oliepartij gekozen.');
        }
        for (const offer of chosenOil) {
          if (remainingCap <= 0) break;
          const loaded = Math.min(remainingCap, offer.containers);
          const payout = Math.round(loaded * offer.payoutPerContainer);
          cargoBatches.push({
            id: offer.id,
            cargoName: offer.cargoName,
            category: offer.category,
            containers: loaded,
            payoutTotal: payout,
          });
          totalContainers += loaded;
          expectedPayout += payout;
          remainingCap -= loaded;
        }
        purchaseCostPaid = totalContainers * OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER;
        if (company.balance < purchaseCostPaid) {
          return fail(
            400,
            `Onvoldoende saldo om ${totalContainers} TEU ruwe olie in te kopen (€${purchaseCostPaid.toLocaleString('nl-NL')} nodig).`
          );
        }
        company.balance = Math.max(0, Number((company.balance - purchaseCostPaid).toFixed(2)));
        cargoMode = 'oil_trade';
      }
    } else if (originRig && !originRig.isCustom) {
      if (offerIds.length > 0) {
        return fail(400, 'Vanaf een publiek boorplatform kunt u alleen leeg naar een haven varen.');
      }
      cargoMode = 'empty_reposition';
    } else {
      if (offerIds.length === 0) {
        cargoMode = holdUsed > 0 ? 'hold_transport' : 'empty_reposition';
      } else {
        const dayKey = getGameDayKey(getGameDayNumber(company.simElapsedHours || 0));
        const offers = generateCargoOffers(ship.currentPortId, destinationPortId, plan.distanceNm, dayKey);
        const chosenOffers = offers.filter((o) => offerIds.includes(o.id));
        if (chosenOffers.length === 0) {
          return fail(400, 'Selecteer minimaal één vrachtcontract of vaar met uw eigen lading.');
        }
        if (remainingCap <= 0) {
          return fail(
            400,
            'Het ruim is vol met uw eigen lading! Vaar zonder extra contract of verkoop eerst containers.'
          );
        }
        for (const offer of chosenOffers) {
          if (remainingCap <= 0) break;
          const loaded = Math.min(remainingCap, offer.containers);
          const payout = Math.round(loaded * offer.payoutPerContainer);
          purchaseCostPaid += Math.round(loaded * (offer.buyPricePerContainer ?? 0));
          cargoBatches.push({
            id: offer.id,
            cargoName: offer.cargoName,
            category: offer.category,
            containers: loaded,
            payoutTotal: payout,
          });
          totalContainers += loaded;
          expectedPayout += payout;
          remainingCap -= loaded;
        }
        const originFees = computePortCargoFees(
          ship.currentPortId,
          totalContainers,
          Boolean(originBuilt),
          company.customPorts
        );
        loadingFeePaid = originFees.loadingFee;
        const totalUpfront = loadingFeePaid + purchaseCostPaid;
        if (company.balance < totalUpfront) {
          return fail(
            400,
            `Onvoldoende saldo voor inkoop & inlaadkosten (€${totalUpfront.toLocaleString('nl-NL')} nodig).`
          );
        }
        company.balance = Math.max(0, Number((company.balance - totalUpfront).toFixed(2)));
        cargoMode = 'freight';
      }
    }

    const pending = {
      id: `voy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      originPortId: ship.currentPortId,
      destinationPortId,
      waypoints: plan.waypoints,
      distanceNm: plan.distanceNm,
      durationHours: plan.durationHours,
      startedAtMs: Date.now(),
      progress: 0,
      fuelConsumedLiters: 0,
      estimatedFuelLiters: plan.fuelLiters,
      cargo: cargoBatches,
      totalContainers,
      expectedPayout,
      weatherImpact: plan.weather,
      cargoMode,
      purchaseCostPaid,
      loadingFeePaid,
      afterUnloadAction: (body.afterUnloadAction === 'stay_station' ? 'stay_station' : 'ligplaats') as 'ligplaats' | 'stay_station',
      eventChecked: false,
      eventTriggered: false,
    };

    const prevPortId = ship.currentPortId;
    const heldStationId = isShipParkedInStation(ship) && originBuilt ? ship.assignedStationId : null;
    ship.pausedVoyage = null;
    if (Array.isArray(ship.routeSchedule) && ship.routeSchedule[0] === destinationPortId) {
      ship.routeSchedule.shift();
    }

    if (totalContainers === 0) {
      ship.voyage = pending;
      ship.pendingVoyage = null;
      ship.currentPortId = null;
      ship.activity = 'idle';
      ship.activityProgress = 0;
      ship.activityDurationHours = 0;
      ship.assignedStationId = null;
      ship.inLigplaats = false;
      if (heldStationId && prevPortId) {
        tryAllocateQueuedShipsAtPort(company, prevPortId);
      }
      appendLog(
        company,
        'voyage',
        holdUsed > 0 && cargoMode === 'hold_transport'
          ? `${ship.name} is vertrokken van ${originLoc.name} naar ${destLoc.name} met ${holdUsed} containers aan boord (${plan.durationHours}u).`
          : `${ship.name} is leeg uitgevaren van ${originLoc.name} naar ${destLoc.name} (${plan.durationHours}u).`
      );
    } else {
      const heldStation = heldStationId
        ? originBuilt?.stations.find((st) => st.id === heldStationId)
        : undefined;
      const canReuseHeldStation =
        Boolean(heldStation) &&
        canStationServeSize(heldStation!.level, shipClassToSize(ship.classId));

      ship.pendingVoyage = pending;
      ship.inLigplaats = false;
      ship.activityProgress = 0;

      if (canReuseHeldStation && heldStation) {
        ship.assignedStationId = heldStation.id;
        ship.activity = 'loading';
        ship.activityDurationHours = computeStationWorkHours(totalContainers, heldStation.cranes);
      } else {
        ship.activity = 'queued_load';
        ship.activityDurationHours = 0;
        ship.assignedStationId = null;
        if (heldStationId && prevPortId) {
          tryAllocateQueuedShipsAtPort(company, prevPortId);
        }
        tryAllocateBerthForShip(company, ship);
      }
      appendLog(
        company,
        'voyage',
        holdUsed > 0
          ? `${ship.name} laadt ${totalContainers} deal-containers (+ ${holdUsed} eigen al aan boord = ${totalContainers + holdUsed} TEU) naar ${destLoc.name}.`
          : `${ship.name} bereidt vertrek voor (${totalContainers} containers naar ${destLoc.name}).`
      );
    }
    return ok({ ship });
  }

  if (url === '/api/game/event/resolve') {
    const idx = company.activeEvents.findIndex((e) => e.id === body.eventId);
    if (idx === -1) return fail(404, 'Gebeurtenis niet gevonden.');
    const evt = company.activeEvents[idx];
    const ship = company.ships.find((s) => s.id === evt.shipId);

    if (evt.type === 'pirate_attack') {
      if (body.pirateDefenseSuccess) {
        company.balance += 12000;
        company.reputation += 10;
        company.piratesRepelled += 1;
        grantXp(company, XP_REWARDS.pirateRepelled);
        appendLog(company, 'pirate', `Piratenaanval op ${evt.shipName} succesvol afgeslagen!`);
      } else {
        const guardedCount = Array.isArray(body.defendedZones) ? body.defendedZones.length : 0;
        const lossRatio = Math.max(0.08, 0.28 - guardedCount * 0.05);
        if (ship?.voyage) {
          const lost = Math.max(1, Math.round(ship.voyage.totalContainers * lossRatio));
          ship.voyage.totalContainers = Math.max(0, ship.voyage.totalContainers - lost);
          ship.voyage.expectedPayout = Math.round(ship.voyage.expectedPayout * (1 - lossRatio));
        }
        appendLog(company, 'pirate', `Piraten hebben lading buitgemaakt op ${evt.shipName}.`);
      }
      company.activeEvents.splice(idx, 1);
      return ok();
    }

    const opt = evt.options?.find((o) => o.id === body.optionId);
    if (!opt) return fail(400, 'Ongeldige keuze.');
    if (opt.costEur > 0 && company.balance < opt.costEur) {
      return fail(400, 'Onvoldoende saldo voor deze optie.');
    }
    company.balance = Math.max(0, Number((company.balance - opt.costEur).toFixed(2)));
    company.reputation = Math.max(0, company.reputation + opt.reputationDelta);
    if (ship?.voyage) {
      ship.voyage.progress = Math.max(0.05, Math.min(0.98, ship.voyage.progress + opt.progressDelta));
      ship.fuelLiters = Math.max(
        0,
        Math.min(getShipTankCapacity(ship), ship.fuelLiters + opt.fuelDeltaLiters)
      );
    }
    company.activeEvents.splice(idx, 1);
    return ok();
  }

  if (url === '/api/party/list') {
    const list: PartySummary[] = Object.values(store.parties).map((p) => ({
      code: p.code,
      name: p.name,
      hostUserId: p.hostUserId,
      hostUsername: p.hostUsername,
      mode: p.mode,
      timeScale: p.timeScale,
      memberCount: Object.values(store.userPartyMap).filter((c) => c === p.code).length,
      createdAtMs: p.createdAtMs,
    }));
    return { ok: true, status: 200, data: { parties: list } };
  }

  if (url === '/api/party/create') {
    const cleanName = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : `${user.username} Party`;
    const code = Math.random().toString(36).slice(2, 8).toUpperCase();
    const newParty: LocalParty = {
      code,
      name: cleanName,
      hostUserId: userId,
      hostUsername: user.username,
      mode: body.mode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start',
      timeScale: 1,
      createdAtMs: Date.now(),
      chatLogs: [],
    };
    store.parties[code] = newParty;
    store.userPartyMap[userId] = code;
    saveStore(store);
    return {
      ok: true,
      status: 200,
      data: { company, party: serializeLocalParty(store, newParty) },
    };
  }

  if (url === '/api/party/join') {
    const code = String(body.code || '').trim().toUpperCase();
    const target = store.parties[code];
    if (!target) return fail(404, 'Party-code niet gevonden (lokaal opgeslagen party’s).');
    store.userPartyMap[userId] = code;
    saveStore(store);
    return {
      ok: true,
      status: 200,
      data: { company, party: serializeLocalParty(store, target) },
    };
  }

  if (url === '/api/party/settings' && party) {
    if (party.hostUserId !== userId) return fail(403, 'Alleen de host kan instellingen wijzigen.');
    if (body.mode === 'fresh_start' || body.mode === 'keep_fleet') party.mode = body.mode;
    party.timeScale = 1;
    return ok();
  }

  if (url === '/api/party/leave') {
    delete store.userPartyMap[userId];
    saveStore(store);
    return { ok: true, status: 200, data: { company, party: null } };
  }

  if (url === '/api/party/chat' && party) {
    if (typeof body.message === 'string' && body.message.trim()) {
      party.chatLogs.push({
        id: `chat-${Date.now()}`,
        username: user.username,
        message: body.message.trim().slice(0, 240),
        timestampMs: Date.now(),
      });
    }
    return ok();
  }

  if (url === '/api/game/achievements/claim') {
    const achievementId = typeof body.achievementId === 'string' ? body.achievementId : '';
    const def = ACHIEVEMENT_MAP[achievementId];
    if (!def) {
      return fail(404, 'Prestatie niet gevonden.');
    }
    if (!Array.isArray(company.claimedAchievements)) {
      company.claimedAchievements = [];
    }
    if (company.claimedAchievements.includes(def.id)) {
      return fail(400, 'Deze prestatie is al geclaimd.');
    }
    const summary = getAchievementSummary(company);
    const unlocked = isAchievementUnlocked(def, company, summary);
    if (!unlocked) {
      return fail(400, 'Je hebt deze prestatie nog niet behaald.');
    }
    company.claimedAchievements.push(def.id);
    if (def.cashReward > 0) {
      company.balance = Number((company.balance + def.cashReward).toFixed(2));
    }
    if (def.xpReward > 0) {
      grantXp(company, def.xpReward);
    }
    appendLog(
      company,
      'event',
      def.isUltra
        ? `ULTRA-PRESTATIE BEHAALD: ${def.title}! Je hebt Vrachtline volledig uitgespeeld!`
        : `Prestatie behaald: ${def.title}! (+€${def.cashReward.toLocaleString('nl-NL')} · +${def.xpReward.toLocaleString('nl-NL')} XP)`
    );
    return ok({
      claimedId: def.id,
      cashReward: def.cashReward,
      xpReward: def.xpReward,
    });
  }

  if (url === '/api/game/achievements/claim-all') {
    if (!Array.isArray(company.claimedAchievements)) {
      company.claimedAchievements = [];
    }
    const claimedSet = new Set(company.claimedAchievements);
    const summary = getAchievementSummary(company);
    let claimedCount = 0;
    let totalCash = 0;
    let totalXp = 0;
    let claimedUltra = false;
    for (const def of ACHIEVEMENTS) {
      if (claimedSet.has(def.id)) continue;
      if (isAchievementUnlocked(def, company, summary)) {
        company.claimedAchievements.push(def.id);
        claimedSet.add(def.id);
        claimedCount += 1;
        totalCash += def.cashReward;
        totalXp += def.xpReward;
        if (def.isUltra) claimedUltra = true;
      }
    }
    if (claimedCount === 0) {
      return fail(400, 'Er zijn momenteel geen voltooide prestaties om te claimen.');
    }
    if (totalCash > 0) {
      company.balance = Number((company.balance + totalCash).toFixed(2));
    }
    if (totalXp > 0) {
      grantXp(company, totalXp);
    }
    appendLog(
      company,
      'event',
      claimedUltra
        ? `ULTRA-PRESTATIE BEHAALD & ${claimedCount} prestatie${claimedCount === 1 ? '' : 's'} geclaimd! (+€${totalCash.toLocaleString('nl-NL')} · +${totalXp.toLocaleString('nl-NL')} XP)`
        : `${claimedCount} prestatie${claimedCount === 1 ? '' : 's'} geclaimd! (+€${totalCash.toLocaleString('nl-NL')} · +${totalXp.toLocaleString('nl-NL')} XP)`
    );
    return ok({
      claimedCount,
      totalCash,
      totalXp,
      claimedUltra,
    });
  }

  if (url === '/api/game/ultra/choice') {
    const broadcast = Boolean(body.broadcast);
    company.ultraAnnouncementChoiceMade = true;
    if (broadcast) {
      company.ultraAnnouncementBroadcasted = true;
      appendLog(
        company,
        'event',
        'Je Ultra-Prestatie is eenmalig gedeeld met alle accounts in Vrachtline!'
      );
    } else {
      appendLog(
        company,
        'event',
        'Je hebt ervoor gekozen om je Ultra-Prestatie privé te houden.'
      );
    }
    return ok();
  }

  if (url === '/api/game/ultra/seen') {
    const announcementId =
      typeof body.announcementId === 'string' ? body.announcementId.trim() : '';
    if (!announcementId) return ok();
    if (!Array.isArray(company.seenUltraAnnouncementIds)) {
      company.seenUltraAnnouncementIds = [];
    }
    if (!company.seenUltraAnnouncementIds.includes(announcementId)) {
      company.seenUltraAnnouncementIds.push(announcementId);
      if (company.seenUltraAnnouncementIds.length > 100) {
        company.seenUltraAnnouncementIds = company.seenUltraAnnouncementIds.slice(-100);
      }
    }
    return ok();
  }

  return fail(404, 'Actie niet ondersteund.');
}

export function importCloudUser(
  uid: string,
  username: string,
  password: string,
  companyName: string,
  saved: string | null
) {
  const store = loadStore();
  const name = username.toLowerCase();
  const old = Object.values(store.users).find(
    (u) => u.id.startsWith('local-') && u.usernameLower === name && u.password === password
  );

  let company: CompanyState;
  let singleplayerBackup: CompanyState | null = null;
  let activePartyCode: string | null = null;
  let activePartyMode: PartyMode | null = null;
  let activePartyJoinedAtMs: number | undefined;
  let joinedParties: JoinedCloudPartyEntry[] = [];
  let freshPartyCompanies: Record<string, CompanyState> = {};

  if (saved) {
    const parsed = JSON.parse(saved);
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed.__vrachtlineSave === 2 || parsed.__vrachtlineSave === 3) &&
      parsed.company
    ) {
      company = parsed.company as CompanyState;
      singleplayerBackup = (parsed.singleplayerBackup as CompanyState | null) ?? null;
      activePartyCode =
        typeof parsed.activePartyCode === 'string' && parsed.activePartyCode.trim()
          ? parsed.activePartyCode.trim().toUpperCase()
          : null;
      if (activePartyCode === '__CREATING__') activePartyCode = null;
      activePartyMode =
        parsed.activePartyMode === 'fresh_start' || parsed.activePartyMode === 'keep_fleet'
          ? parsed.activePartyMode
          : null;
      activePartyJoinedAtMs =
        typeof parsed.activePartyJoinedAtMs === 'number'
          ? parsed.activePartyJoinedAtMs
          : undefined;
      if (parsed.freshPartyCompanies && typeof parsed.freshPartyCompanies === 'object') {
        for (const [k, v] of Object.entries(parsed.freshPartyCompanies)) {
          const cleanKey = k.trim().toUpperCase();
          if (cleanKey && cleanKey !== '__CREATING__' && v && typeof v === 'object') {
            freshPartyCompanies[cleanKey] = normalizeLocalCompany(v as CompanyState);
          }
        }
      }
      joinedParties = sanitizeJoinedParties(
        parsed.joinedParties,
        activePartyCode,
        activePartyMode,
        activePartyJoinedAtMs
      );
      if (activePartyCode && activePartyMode === 'fresh_start') {
        freshPartyCompanies[activePartyCode] = company;
      }
    } else {
      company = parsed as CompanyState;
    }
  } else {
    company = old?.company ?? createInitialCompanyState(companyName || `${username} Rederij`);
  }

  normalizeLocalCompany(company);
  if (singleplayerBackup) normalizeLocalCompany(singleplayerBackup);
  const nowMs = Date.now();
  advanceCompany(company, nowMs);
  if (singleplayerBackup) advanceCompany(singleplayerBackup, nowMs);
  for (const [fCode, fComp] of Object.entries(freshPartyCompanies)) {
    if (fCode === activePartyCode && activePartyMode === 'fresh_start') continue;
    advanceCompany(fComp, nowMs);
  }

  store.users[uid] = {
    id: uid,
    username,
    usernameLower: name,
    password: '',
    company,
    singleplayerBackup,
    activePartyMode,
    activePartyJoinedAtMs,
    joinedParties,
    freshPartyCompanies,
  };
  if (activePartyCode) {
    store.userPartyMap[uid] = activePartyCode;
  } else {
    delete store.userPartyMap[uid];
  }
  store.activeUserId = uid;
  setActiveCloudPartyContext(activePartyCode, username);
  saveStore(store);

  return {
    token: `local-token-${uid}`,
    user: { id: uid, username },
    company,
    party: null,
    activePartyCode,
    joinedParties,
    weatherCells: store.weatherCells,
    portMarkets: buildPortMarkets(store.weatherCells),
    isLocalMode: true,
  };
}

export function restoreCloudSessionUser(
  uid: string,
  email: string | null,
  saved: string | null,
  sessionMatches: boolean
) {
  const store = loadStore();
  const existingUser = store.users[uid];
  const fallbackName = email ? email.split('@')[0] || 'Kapitein' : 'Kapitein';
  const username = existingUser?.username || fallbackName;

  if (existingUser && (sessionMatches || !saved)) {
    const nowMs = Date.now();
    advanceCompany(existingUser.company, nowMs);
    if (existingUser.singleplayerBackup) {
      advanceCompany(existingUser.singleplayerBackup, nowMs);
    }
    store.activeUserId = uid;
    const rawPartyCode = store.userPartyMap[uid] ?? null;
    const activePartyCode =
      rawPartyCode && rawPartyCode !== '__CREATING__' ? rawPartyCode : null;
    const joinedParties = sanitizeJoinedParties(
      existingUser.joinedParties,
      activePartyCode,
      existingUser.activePartyMode ?? null,
      existingUser.activePartyJoinedAtMs
    );
    existingUser.joinedParties = joinedParties;
    setActiveCloudPartyContext(activePartyCode, existingUser.username);
    saveStore(store);

    return {
      token: `local-token-${uid}`,
      user: { id: uid, username: existingUser.username },
      company: existingUser.company,
      party: null,
      activePartyCode,
      joinedParties,
      weatherCells: store.weatherCells,
      portMarkets: buildPortMarkets(store.weatherCells),
      isLocalMode: true as const,
    };
  }

  if (saved) {
    return importCloudUser(uid, username, '', `${username} Rederij`, saved);
  }

  return null;
}

function getSharedSingleplayerCompany(user: LocalUser): CompanyState {
  if (user.activePartyMode === 'fresh_start' && user.singleplayerBackup) {
    return user.singleplayerBackup;
  }
  return user.company;
}

function saveOutgoingContextSnapshot(store: LocalStore, user: LocalUser) {
  if (!user.freshPartyCompanies) user.freshPartyCompanies = {};
  const currentRaw = store.userPartyMap[user.id] ?? null;
  const currentCode =
    currentRaw && currentRaw !== '__CREATING__' ? currentRaw.trim().toUpperCase() : null;

  if (currentCode && user.activePartyMode === 'fresh_start') {
    user.freshPartyCompanies[currentCode] = user.company;
  } else {
    // Outgoing context is singleplayer or a keep_fleet party (both share the same fleet!)
    if (user.singleplayerBackup) {
      user.singleplayerBackup = user.company;
    }
  }
}

export function enterCloudPartyLocal(
  userId: string,
  code: string,
  mode: PartyMode,
  joinedAtMs: number = Date.now(),
  partyName?: string
): CompanyState | null {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return null;

  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode || cleanCode === '__CREATING__') return user.company;

  if (!user.freshPartyCompanies) user.freshPartyCompanies = {};
  if (!user.joinedParties) user.joinedParties = [];

  const currentRaw = store.userPartyMap[userId] ?? null;
  const currentCode =
    currentRaw && currentRaw !== '__CREATING__' ? currentRaw.trim().toUpperCase() : null;

  // Upsert into joinedParties list
  const existingIdx = user.joinedParties.findIndex((p) => p.code === cleanCode);
  const resolvedName =
    partyName?.trim() ||
    (existingIdx >= 0 ? user.joinedParties[existingIdx].name : cleanCode);
  const existingColor = existingIdx >= 0 ? user.joinedParties[existingIdx].color : undefined;
  const entry: JoinedCloudPartyEntry = {
    code: cleanCode,
    name: resolvedName,
    mode,
    joinedAtMs: existingIdx >= 0 ? user.joinedParties[existingIdx].joinedAtMs : joinedAtMs,
    ...(existingColor ? { color: existingColor } : {}),
  };
  if (existingIdx >= 0) {
    user.joinedParties[existingIdx] = entry;
  } else {
    user.joinedParties.push(entry);
  }

  if (currentCode === cleanCode) {
    user.activePartyMode = mode;
    user.activePartyJoinedAtMs = entry.joinedAtMs;
    setActiveCloudPartyContext(cleanCode, user.username);
    saveStore(store);
    return user.company;
  }

  // Persist outgoing active company cleanly before switching context
  saveOutgoingContextSnapshot(store, user);
  const sharedCompany = getSharedSingleplayerCompany(user);
  const nowMs = Date.now();

  if (mode === 'fresh_start') {
    // Ensure singleplayerBackup holds the live shared company
    user.singleplayerBackup = sharedCompany;
    let targetCompany = user.freshPartyCompanies[cleanCode];
    if (!targetCompany) {
      targetCompany = createInitialCompanyState(sharedCompany.companyName);
      targetCompany.lastTickMs = nowMs;
      appendLog(
        targetCompany,
        'voyage',
        `Nieuwe party ${cleanCode} gestart (Iedereen begint bij nul). Uw singleplayer & eigen-vloot party's lopen gewoon door!`
      );
      user.freshPartyCompanies[cleanCode] = targetCompany;
    } else {
      normalizeLocalCompany(targetCompany);
      advanceCompany(targetCompany, nowMs);
    }
    user.company = targetCompany;
  } else {
    // keep_fleet shares the EXACT same company object as singleplayer and other keep_fleet parties
    advanceCompany(sharedCompany, nowMs);
    user.company = sharedCompany;
    user.singleplayerBackup = null;
    if (existingIdx < 0) {
      appendLog(
        user.company,
        'voyage',
        `Aangesloten bij party ${cleanCode} met uw eigen vloot — blijft gesynchroniseerd met singleplayer en al uw eigen-vloot party's.`
      );
    }
  }

  store.userPartyMap[userId] = cleanCode;
  user.activePartyMode = mode;
  user.activePartyJoinedAtMs = entry.joinedAtMs;
  setActiveCloudPartyContext(cleanCode, user.username);
  saveStore(store);
  return user.company;
}

export function switchActiveCloudContextLocal(
  userId: string,
  targetCode: string | null
): { company: CompanyState; activePartyCode: string | null; joinedParties: JoinedCloudPartyEntry[] } | null {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return null;

  if (!user.freshPartyCompanies) user.freshPartyCompanies = {};
  if (!user.joinedParties) user.joinedParties = [];

  const cleanTarget = targetCode ? targetCode.trim().toUpperCase() : null;
  const nowMs = Date.now();

  saveOutgoingContextSnapshot(store, user);
  const sharedCompany = getSharedSingleplayerCompany(user);

  if (!cleanTarget) {
    // Switch to Singleplayer (shared fleet)
    advanceCompany(sharedCompany, nowMs);
    user.company = sharedCompany;
    user.singleplayerBackup = null;
    delete store.userPartyMap[userId];
    user.activePartyMode = null;
    user.activePartyJoinedAtMs = undefined;
    setActiveCloudPartyContext(null, user.username);
    saveStore(store);
    return {
      company: user.company,
      activePartyCode: null,
      joinedParties: [...user.joinedParties],
    };
  }

  const entry = user.joinedParties.find((p) => p.code === cleanTarget);
  if (!entry) return null;

  if (entry.mode === 'fresh_start') {
    user.singleplayerBackup = sharedCompany;
    let targetCompany = user.freshPartyCompanies[cleanTarget];
    if (!targetCompany) {
      targetCompany = createInitialCompanyState(sharedCompany.companyName);
      targetCompany.lastTickMs = nowMs;
      user.freshPartyCompanies[cleanTarget] = targetCompany;
    } else {
      normalizeLocalCompany(targetCompany);
      advanceCompany(targetCompany, nowMs);
    }
    user.company = targetCompany;
  } else {
    advanceCompany(sharedCompany, nowMs);
    user.company = sharedCompany;
    user.singleplayerBackup = null;
  }

  store.userPartyMap[userId] = cleanTarget;
  user.activePartyMode = entry.mode;
  user.activePartyJoinedAtMs = entry.joinedAtMs;
  setActiveCloudPartyContext(cleanTarget, user.username);
  saveStore(store);

  return {
    company: user.company,
    activePartyCode: cleanTarget,
    joinedParties: [...user.joinedParties],
  };
}

export function leaveCloudPartyLocal(
  userId: string,
  codeToLeave?: string
): CompanyState | null {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return null;

  if (!user.freshPartyCompanies) user.freshPartyCompanies = {};
  if (!user.joinedParties) user.joinedParties = [];

  const currentRaw = store.userPartyMap[userId] ?? null;
  const currentCode =
    currentRaw && currentRaw !== '__CREATING__' ? currentRaw.trim().toUpperCase() : null;
  const targetCode = codeToLeave
    ? codeToLeave.trim().toUpperCase()
    : currentCode;

  if (!targetCode) return user.company;

  // Remove only the specified party
  user.joinedParties = user.joinedParties.filter((p) => p.code !== targetCode);
  delete user.freshPartyCompanies[targetCode];

  if (currentCode === targetCode) {
    // User left the currently active party -> switch back to Singleplayer
    const sharedCompany = getSharedSingleplayerCompany(user);
    advanceCompany(sharedCompany, Date.now());
    appendLog(
      sharedCompany,
      'voyage',
      user.activePartyMode === 'fresh_start'
        ? `Party ${targetCode} verlaten — uw singleplayer-rederij is hersteld.`
        : `Party ${targetCode} verlaten — u speelt verder in singleplayer.`
    );
    user.company = sharedCompany;
    user.singleplayerBackup = null;
    delete store.userPartyMap[userId];
    user.activePartyMode = null;
    user.activePartyJoinedAtMs = undefined;
    setActiveCloudPartyContext(null, user.username);
  }

  saveStore(store);
  return user.company;
}

export function getLocalJoinedParties(userId: string): JoinedCloudPartyEntry[] {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return [];
  const rawCode = store.userPartyMap[userId] ?? null;
  const activeCode =
    rawCode && rawCode !== '__CREATING__' ? rawCode.trim().toUpperCase() : null;
  return sanitizeJoinedParties(
    user.joinedParties,
    activeCode,
    user.activePartyMode ?? null,
    user.activePartyJoinedAtMs
  );
}

export function updateLocalJoinedPartyMeta(
  userId: string,
  code: string,
  patch: { name?: string; color?: string; mode?: PartyMode }
) {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return;
  const cleanCode = code.trim().toUpperCase();
  if (!user.joinedParties) return;
  const entry = user.joinedParties.find((p) => p.code === cleanCode);
  if (!entry) return;
  let changed = false;
  if (patch.name && patch.name.trim() && entry.name !== patch.name.trim()) {
    entry.name = patch.name.trim();
    changed = true;
  }
  if (patch.color && entry.color !== patch.color) {
    entry.color = patch.color;
    changed = true;
  }
  if (patch.mode && entry.mode !== patch.mode) {
    entry.mode = patch.mode;
    changed = true;
  }
  if (changed) saveStore(store);
}

export function getLocalUserPartyCode(userId: string): string | null {
  const store = loadStore();
  const raw = store.userPartyMap[userId] ?? null;
  return raw && raw !== '__CREATING__' ? raw : null;
}

export function getLocalUserJoinedAt(userId: string): number {
  const store = loadStore();
  return store.users[userId]?.activePartyJoinedAtMs ?? Date.now();
}

export function getLocalUserMemberSummary(
  userId: string,
  color: string = PLAYER_COLORS[0]
): PartyMemberSummary | null {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return null;
  return buildPublicMemberSummary(user, color);
}

export function getLocalPartyCandidateSummary(
  userId: string,
  mode: PartyMode,
  color: string = PLAYER_COLORS[0],
  existingPartyCode?: string
): PartyMemberSummary | null {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return null;
  const shared = getSharedSingleplayerCompany(user);
  if (mode === 'fresh_start') {
    const cleanCode = existingPartyCode?.trim().toUpperCase();
    const existingFresh =
      cleanCode && user.freshPartyCompanies
        ? user.freshPartyCompanies[cleanCode]
        : undefined;
    if (existingFresh) {
      return buildMemberSummaryFromCompany(user, existingFresh, color);
    }
    const fresh = createInitialCompanyState(shared.companyName);
    return buildMemberSummaryFromCompany(user, fresh, color);
  }
  return buildMemberSummaryFromCompany(user, shared, color);
}

export function getLocalMultiPartySyncPayloads(
  userId: string,
  activeColorMap?: Record<string, string>
): { code: string; joinedAtMs: number; summary: PartyMemberSummary }[] {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return [];

  const rawCode = store.userPartyMap[userId] ?? null;
  const activeCode =
    rawCode && rawCode !== '__CREATING__' ? rawCode.trim().toUpperCase() : null;
  const joined = sanitizeJoinedParties(
    user.joinedParties,
    activeCode,
    user.activePartyMode ?? null,
    user.activePartyJoinedAtMs
  );
  if (joined.length === 0) return [];

  const sharedCompany = getSharedSingleplayerCompany(user);
  const payloads: { code: string; joinedAtMs: number; summary: PartyMemberSummary }[] = [];

  for (const entry of joined) {
    const color =
      activeColorMap?.[entry.code] || entry.color || PLAYER_COLORS[0];
    let targetCompany: CompanyState | undefined;
    if (entry.mode === 'keep_fleet') {
      // ALL keep_fleet parties always sync the shared singleplayer company!
      targetCompany = sharedCompany;
    } else if (entry.code === activeCode && user.activePartyMode === 'fresh_start') {
      targetCompany = user.company;
    } else {
      targetCompany = user.freshPartyCompanies?.[entry.code];
    }
    if (!targetCompany) continue;
    payloads.push({
      code: entry.code,
      joinedAtMs: entry.joinedAtMs,
      summary: buildMemberSummaryFromCompany(user, targetCompany, color),
    });
  }

  return payloads;
}

