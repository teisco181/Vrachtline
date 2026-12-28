import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  getGameDayKey,
  getGameDayNumber,
  getPortGoodQuote,
  TRADE_GOODS,
} from './src/shared/dailyMarket.ts';
import {
  type ActiveMaritimeEvent,
  canPortHandleShip,
  canStationServeSize,
  type CompanyState,
  computePortCargoFees,
  computePortOccupancy,
  computeStationWorkHours,
  computeVoyagePlan,
  createBuiltPort,
  createInitialCompanyState,
  createStarterShip,
  DEPTH_SPECS,
  findNearestRefuelStation,
  FUEL_STATION_BUILD_COST,
  type FuelStation,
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
  getShipFreeCargo,
  getShipMaxContainers,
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
  OIL_RIG_BUILD_COST,
  OIL_RIG_FOOD_MAX_CONTAINERS,
  OIL_RIG_FOOD_RESET_HOURS,
  OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER,
  type OilRig,
  OWNED_REFUEL_PRICE_PER_LITER,
  type PartyFullState,
  type PartyMemberSummary,
  type PartyMode,
  type PartySummary,
  PLAYER_COLORS,
  type PlayerShip,
  PORT_FUEL_STATION_UPGRADE_COST,
  PORT_TIER_SPECS,
  type PortCity,
  type PortMarket,
  PORTS,
  type PortStation,
  type PortTier,
  PUBLIC_PORT_CRANES,
  SHIP_CLASSES,
  SMALL_PORT_CRANES,
  SHIP_ZONES,
  type ShipClassId,
  shipClassToSize,
  type ShipSizeCategory,
  type ShipZoneId,
  STAFF_HIRE_PACK_COST,
  STAFF_HIRE_PACK_SIZE,
  STAFF_PER_CRANE,
  STAFF_PER_STATION,
  STANDPLAATS_SPECS,
  STATION_MAX_CRANES,
  type UpgradeType,
  type VoyageCargoMode,
  type WeatherCell,
} from './src/shared/maritime.ts';
import {
  isPointCoastalLand,
  isPointOnOceanCoastline,
  isPointOnWater,
} from './src/data/worldWaterCheck.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

interface UserRecord {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string; // saltHex:derivedHex
  createdAtMs: number;
}

interface PartyRecord {
  code: string;
  name: string;
  hostUserId: string;
  hostUsername: string;
  mode: PartyMode;
  timeScale: number;
  createdAtMs: number;
  members: Record<
    string,
    {
      userId: string;
      username: string;
      color: string;
      company: CompanyState;
    }
  >;
  chatLogs: {
    id: string;
    username: string;
    message: string;
    timestampMs: number;
  }[];
}

const ONE_TIME_RESET_EPOCH = 'reset-2026-12-24-all-v1';

interface StoreData {
  resetEpoch?: string;
  users: Record<string, UserRecord>;
  singleplayer: Record<string, CompanyState>;
  parties: Record<string, PartyRecord>;
  userPartyMap: Record<string, string>; // userId -> partyCode
}

function ensureStoreDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeStoreSync(data: StoreData) {
  try {
    ensureStoreDir();
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.error('Fout bij opslaan store:', err);
  }
}

function loadStore(): StoreData {
  ensureStoreDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoreData;
      if (parsed.resetEpoch === ONE_TIME_RESET_EPOCH) {
        return {
          resetEpoch: ONE_TIME_RESET_EPOCH,
          users: parsed.users || {},
          singleplayer: parsed.singleplayer || {},
          parties: parsed.parties || {},
          userPartyMap: parsed.userPartyMap || {},
        };
      }
    } catch {
      // Fallback to fresh store if file was corrupted
    }
  }
  const fresh: StoreData = {
    resetEpoch: ONE_TIME_RESET_EPOCH,
    users: {},
    singleplayer: {},
    parties: {},
    userPartyMap: {},
  };
  writeStoreSync(fresh);
  return fresh;
}

let store: StoreData = loadStore();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function flushSaveSync() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  writeStoreSync(store);
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    writeStoreSync(store);
  }, 800);
}

process.once('SIGINT', () => {
  flushSaveSync();
  process.exit(0);
});
process.once('SIGTERM', () => {
  flushSaveSync();
  process.exit(0);
});

// Global real-time weather & station price reference
let weatherCells: WeatherCell[] = INITIAL_WEATHER_CELLS.map((c) => ({ ...c }));
let portMarkets: PortMarket[] = PORTS.map((p) => ({
  portId: p.id,
  fuelPricePerTon: MAP_REFUEL_PRICE_PER_LITER,
  trend: 'stable',
}));

// Crypto helpers
function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return resolve(false);
      const expected = Buffer.from(keyHex, 'hex');
      if (expected.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(expected, derivedKey));
    });
  });
}

function createAuthToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: userId,
      iat: Date.now(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token: string): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (!decoded.sub || !decoded.exp || decoded.exp < Date.now()) return null;
    if (!store.users[decoded.sub]) return null;
    return decoded.sub;
  } catch {
    return null;
  }
}

const SESSION_COOKIE_NAME = 'vrachtline_session';

function parseCookie(req: Request, name: string): string | null {
  const raw = req.headers.cookie;
  if (!raw || typeof raw !== 'string') return null;
  const parts = raw.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return part.slice(eqIdx + 1).trim();
      }
    }
  }
  return null;
}

function setSessionCookie(res: Response, token: string) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearSessionCookie(res: Response) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function isTrustedCookieRequestOrigin(req: Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host.split(',')[0].trim()) return true;
    } catch {
      return false;
    }
  }
  return false;
}

interface AuthedRequest extends Request {
  userId?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    const userId = verifyAuthToken(token);
    if (!userId) {
      res.status(401).json({ error: 'Sessie verlopen of ongeldig.' });
      return;
    }
    req.userId = userId;
    next();
    return;
  }

  const cookieToken = parseCookie(req, SESSION_COOKIE_NAME);
  if (!cookieToken) {
    res.status(401).json({ error: 'Niet ingelogd.' });
    return;
  }

  const method = req.method.toUpperCase();
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    if (!isTrustedCookieRequestOrigin(req)) {
      res.status(403).json({ error: 'Ongeldige herkomst van verzoek.' });
      return;
    }
  }

  const userId = verifyAuthToken(cookieToken);
  if (!userId) {
    res.status(401).json({ error: 'Sessie verlopen of ongeldig.' });
    return;
  }
  req.userId = userId;
  next();
}

function normalizeCompanyState(company: CompanyState): CompanyState {
  if (!Array.isArray(company.customPorts)) {
    company.customPorts = [];
  }
  if (!Array.isArray(company.customRigs)) {
    company.customRigs = [];
  }
  if (!Array.isArray(company.customFuelStations)) {
    company.customFuelStations = [];
  }
  if (!company.rigFoodTracker || typeof company.rigFoodTracker !== 'object') {
    company.rigFoodTracker = {};
  }
  if (!company.ports || typeof company.ports !== 'object') {
    company.ports = {};
  }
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

  // Migrate legacy global standplaatsen onto the first built port once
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

  company.ownedRefuelStations = {};
  const totalLp = getTotalCompanyLigplaatsen(company.ports);
  company.standplaatsen = totalLp;
  for (const s of company.ships) {
    const spec = SHIP_CLASSES[s.classId] || SHIP_CLASSES.coaster;
    const legacy = s as unknown as { fuelTons?: number; assignedBerthType?: string };
    if (typeof s.fuelLiters !== 'number') {
      s.fuelLiters = typeof legacy.fuelTons === 'number' ? Math.min(spec.fuelCapacityLiters, legacy.fuelTons) : spec.fuelCapacityLiters;
    } else if (spec.fuelCapacityLiters >= 50000 && s.fuelLiters > 0 && s.fuelLiters <= 1000) {
      // Migratie van oude kleine tankcapaciteit (60/230/1000 L) naar realistische scheepstanks
      const legacyCap =
        s.classId === 'coaster' ? 60 : s.classId === 'handimax' ? 230 : 1000;
      s.fuelLiters = Math.min(1, s.fuelLiters / legacyCap) * spec.fuelCapacityLiters;
    }
    s.fuelLiters = Math.max(0, Math.min(spec.fuelCapacityLiters, Number(s.fuelLiters.toFixed(1))));
    delete legacy.fuelTons;
    delete legacy.assignedBerthType;

    const maxExtraSlots = Math.max(0, spec.maxContainers - spec.baseContainers);
    s.upgrades = {
      containers: Math.max(0, Math.min(maxExtraSlots, Math.floor(s.upgrades?.containers || 0))),
      engine: Math.max(0, Math.min(spec.maxUpgradeLevel, Math.floor(s.upgrades?.engine || 0))),
      speed: Math.max(0, Math.min(spec.maxUpgradeLevel, Math.floor(s.upgrades?.speed || 0))),
      security: Math.max(0, Math.min(spec.maxUpgradeLevel, Math.floor(s.upgrades?.security || 0))),
    };
    const shipMaxContainers = Math.min(spec.maxContainers, spec.baseContainers + s.upgrades.containers);
    s.cargoHold = sanitizeCargoHold(s.cargoHold, shipMaxContainers);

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
    if (typeof s.activityProgress !== 'number') s.activityProgress = 0;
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
  return company;
}

function getActiveCompanyContext(userId: string): {
  company: CompanyState;
  party: PartyRecord | null;
} {
  const partyCode = store.userPartyMap[userId];
  if (partyCode && store.parties[partyCode] && store.parties[partyCode].members[userId]) {
    const party = store.parties[partyCode];
    normalizeCompanyState(party.members[userId].company);
    return { company: party.members[userId].company, party };
  }
  if (!store.singleplayer[userId]) {
    const user = store.users[userId];
    store.singleplayer[userId] = createInitialCompanyState(`Rederij ${user?.username || 'Kapitein'}`);
  }
  normalizeCompanyState(store.singleplayer[userId]);
  return { company: store.singleplayer[userId], party: null };
}

function computeNetWorth(company: CompanyState): number {
  let shipsValue = 0;
  for (const s of company.ships) {
    const spec = SHIP_CLASSES[s.classId];
    shipsValue += spec.price * 0.85;
  }
  return Math.round(company.balance + shipsValue);
}

function serializeParty(party: PartyRecord): PartyFullState {
  const members: PartyMemberSummary[] = Object.values(party.members).map((m) => ({
    userId: m.userId,
    username: m.username,
    companyName: m.company.companyName,
    color: m.color,
    balance: Math.round(m.company.balance),
    netWorth: computeNetWorth(m.company),
    shipCount: m.company.ships.length,
    totalContainersDelivered: m.company.totalContainersDelivered,
    ships: m.company.ships.map((s) => {
      if (s.refuelDivert) {
        const pos = interpolateShipPosition(
          [
            [s.refuelDivert.fromLon, s.refuelDivert.fromLat],
            [s.refuelDivert.toLon, s.refuelDivert.toLat],
          ],
          s.refuelDivert.progress
        );
        return {
          id: s.id,
          name: s.name,
          classId: s.classId,
          currentPortId: null,
          lon: pos.lon,
          lat: pos.lat,
          headingDeg: pos.headingDeg,
          inVoyage: true,
          destinationPortId: s.voyage?.destinationPortId || null,
          progress: s.voyage?.progress || 0,
        };
      }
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
      const loc = s.currentPortId
        ? getLocationById(
            s.currentPortId,
            m.company.customPorts,
            m.company.customRigs,
            m.company.customFuelStations
          )
        : undefined;
      return {
        id: s.id,
        name: s.name,
        classId: s.classId,
        currentPortId: s.currentPortId,
        lon: loc ? loc.lon : 0,
        lat: loc ? loc.lat : 20,
        headingDeg: 0,
        inVoyage: false,
        destinationPortId: null,
        progress: 0,
      };
    }),
    ports: (m.company.customPorts || []).map((p) => ({
      id: p.id,
      name: p.name,
      lon: p.lon,
      lat: p.lat,
    })),
    rigs: (m.company.customRigs || []).map((r) => ({
      id: r.id,
      name: r.name,
      lon: r.lon,
      lat: r.lat,
    })),
    fuelStations: (m.company.customFuelStations || []).map((f) => ({
      id: f.id,
      name: f.name,
      lon: f.lon,
      lat: f.lat,
    })),
  }));

  members.sort((a, b) => b.netWorth - a.netWorth);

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

function appendLog(company: CompanyState, type: CompanyState['logs'][number]['type'], message: string) {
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
  const isRiskRoute = origin?.pirateRiskZone || dest?.pirateRiskZone || ship.voyage.distanceNm > 4000;
  const pirateChance = isRiskRoute ? 0.52 : 0.3;

  const roll = Math.random();
  if (roll < pirateChance) {
    // Pirate Attack! Pick 2 to 3 ship zones
    const shuffledZones = [...SHIP_ZONES].sort(() => Math.random() - 0.5);
    const waveCount = ship.voyage.durationHours > 12 ? 3 : 2;
    const pirateWaves = shuffledZones.slice(0, waveCount).map((z) => ({
      zone: z.id as ShipZoneId,
      skiffCount: Math.floor(Math.random() * 2) + 2,
      threatLevel: ship.voyage!.durationHours > 16 ? 2 : 1,
    }));

    const event: ActiveMaritimeEvent = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      shipId: ship.id,
      shipName: ship.name,
      type: 'pirate_attack',
      title: `Piratenalarm bij ${ship.name}!`,
      description: `Gewapende snelle boten naderen ${ship.name} op de route naar ${dest?.name || 'bestemming'}. Activeer uw dekbeveiliging over de verschillende scheepsgebieden!`,
      triggeredAtMs: Date.now(),
      pirateWaves,
    };
    company.activeEvents.push(event);
    appendLog(company, 'pirate', `ALARM: Piratenschepen gesignaleerd nabij ${ship.name}!`);
    return;
  }

  // Non-pirate >3h maritime event
  const nonPirateTypes: ActiveMaritimeEvent['type'][] = [
    'distress_call',
    'engine_overheat',
    'customs_inspection',
    'jet_current',
  ];
  const chosenType = nonPirateTypes[Math.floor(Math.random() * nonPirateTypes.length)];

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

const LEVEL_ORDER: Record<PortTier, number> = {
  small: 1,
  medium: 2,
  large: 3,
};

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
    // Try to park in a free compatible station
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

  // action === 'ligplaats'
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

  // All ligplaatsen full -> stay inside loading station so other boats wait!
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
    ship.activityDurationHours = computeStationWorkHours(containers, 6);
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
    // Publieke stadshaven (2 kranen) of kleine haven (1 kraan + langere wachttijd)
    const city = getPortById(ship.currentPortId, company.customPorts);
    if (!city) return false;
    const containers = ship.pendingVoyage?.totalContainers || 1;
    const isSmall = Boolean(city.isSmallPort);
    ship.assignedStationId = isSmall ? '__small__' : '__public__';
    ship.inLigplaats = false;
    ship.activity = ship.activity === 'queued_load' ? 'loading' : 'unloading';
    ship.activityProgress = 0;
    ship.activityDurationHours = computeStationWorkHours(
      containers,
      isSmall ? SMALL_PORT_CRANES : PUBLIC_PORT_CRANES,
      isSmall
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

  // Prefer smallest compatible station first (so large stations stay free for large ships),
  // and among equal station levels prefer the one with the most cranes.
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
  ship.activityDurationHours = computeStationWorkHours(containers, chosen.cranes);
  return true;
}

const MAX_OFFLINE_SECONDS = 3600 * 24 * 90; // Tot 90 dagen offline doorvaren

function advanceCompanySimulation(company: CompanyState, nowMs: number, overrideTimeScale?: number) {
  normalizeCompanyState(company);
  const rawLastTick =
    Number.isFinite(company.lastTickMs) && company.lastTickMs > 0 ? company.lastTickMs : nowMs;
  const effectiveStartMs = Math.min(nowMs, rawLastTick);
  const dtSeconds = Math.max(0, Math.min(MAX_OFFLINE_SECONDS, (nowMs - effectiveStartMs) / 1000));
  company.lastTickMs = nowMs;
  if (dtSeconds <= 0) return false;

  void overrideTimeScale;
  company.timeScale = 1;
  const scale = 1;
  const totalElapsedSimHours = (dtSeconds * scale) / 3600;
  let changed = false;

  // Advance game clock / speldag (every 24 simulated hours -> new market day)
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

  // 0. Tick down 3-hour food supply reset timers on public oil rigs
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

  // Step through offline time in bounded sub-steps so loading -> sailing -> refueling -> arrival -> unloading
  // all transition accurately even after hours or days offline.
  const hasActiveShipWork = company.ships.some(
    (s) =>
      s.voyage ||
      s.refuelDivert ||
      s.activity === 'loading' ||
      s.activity === 'unloading' ||
      s.activity === 'queued_load' ||
      s.activity === 'queued_unload'
  );
  if (!hasActiveShipWork) return changed;

  const numSteps =
    totalElapsedSimHours <= 0.2
      ? 1
      : Math.min(480, Math.max(2, Math.ceil(totalElapsedSimHours / 0.15)));
  const stepSimHours = totalElapsedSimHours / numSteps;
  const stepRealMs = (dtSeconds * 1000) / numSteps;

  for (let stepIdx = 0; stepIdx < numSteps; stepIdx++) {
    const stepNowMs = Math.round(effectiveStartMs + stepRealMs * (stepIdx + 1));

    // Stop stepping early once all ships are docked & idle
    const anyActive = company.ships.some(
      (s) =>
        s.voyage ||
        s.refuelDivert ||
        s.activity === 'loading' ||
        s.activity === 'unloading' ||
        s.activity === 'queued_load' ||
        s.activity === 'queued_unload'
    );
    if (!anyActive) break;

    // 1. Allocate queued ships to free compatible stations
    for (const ship of company.ships) {
      if (ship.activity === 'queued_unload' || ship.activity === 'queued_load') {
        if (tryAllocateBerthForShip(company, ship)) {
          changed = true;
        }
      }
    }

    // 2. Advance active loading / unloading stations (1 min per container per crane)
    for (const ship of company.ships) {
      if (ship.activity === 'loading' || ship.activity === 'unloading') {
        const workHours = Math.max(1 / 60, ship.activityDurationHours || 1 / 60);
        const step = stepSimHours / workHours;
        ship.activityProgress = Math.min(1, ship.activityProgress + step);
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
          }
        }
      }
    }

    // 3. Re-allocate queued ships right away if a station just freed up
    for (const ship of company.ships) {
      if (ship.activity === 'queued_unload' || ship.activity === 'queued_load') {
        if (tryAllocateBerthForShip(company, ship)) {
          changed = true;
        }
      }
    }

    // 4. Advance mid-voyage Refuel Station diversions & voyages at sea
    for (const ship of company.ships) {
      // 4a. Ship diverting to Refuel Station after running out of fuel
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
      if (hasPirateAlert && nextProgress > 0.92) {
        nextProgress = 0.92;
      }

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
        ship.voyage.fuelConsumedLiters = Number((ship.voyage.fuelConsumedLiters + fuelStep).toFixed(2));
        ship.voyage.progress = Math.min(1, nextProgress);
        changed = true;
      }

      // If fuel runs out before arriving -> divert if a station exists, otherwise emergency bunker at sea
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

      // Trigger > 3 hour voyage event once between 28% and 78%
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

      // Voyage arrival -> hold_transport & empty_reposition stay docked with cargoHold intact!
      if (ship.voyage.progress >= 1 && !hasPirateAlert) {
        const arrivedVoyage = ship.voyage;
        ship.currentPortId = arrivedVoyage.destinationPortId;
        ship.voyage = null;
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

// Express App & HTTP + WS Server
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

// Auth endpoints
app.post('/api/auth/register', async (req: Request, res: Response) => {
  const { username, password, companyName } = req.body || {};
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_-]{3,24}$/.test(username.trim())) {
    res.status(400).json({
      error: 'Gebruikersnaam moet 3-24 tekens zijn (alleen letters, cijfers, _ of -).',
    });
    return;
  }
  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Wachtwoord moet minimaal 6 tekens bevatten.' });
    return;
  }

  const cleanUsername = username.trim();
  const usernameLower = cleanUsername.toLowerCase();
  const exists = Object.values(store.users).some((u) => u.usernameLower === usernameLower);
  if (exists) {
    res.status(409).json({ error: 'Deze gebruikersnaam is al in gebruik.' });
    return;
  }

  const cleanCompany =
    typeof companyName === 'string' && companyName.trim().length >= 2
      ? companyName.trim().slice(0, 36)
      : `Rederij ${cleanUsername}`;

  const userId = `usr_${crypto.randomUUID()}`;
  const passwordHash = await hashPassword(password);
  store.users[userId] = {
    id: userId,
    username: cleanUsername,
    usernameLower,
    passwordHash,
    createdAtMs: Date.now(),
  };
  store.singleplayer[userId] = createInitialCompanyState(cleanCompany);
  scheduleSave();

  const token = createAuthToken(userId);
  setSessionCookie(res, token);
  res.json({
    token,
    user: { id: userId, username: cleanUsername },
    company: store.singleplayer[userId],
    party: null,
    weatherCells,
    portMarkets,
  });
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Vul gebruikersnaam en wachtwoord in.' });
    return;
  }

  const usernameLower = username.trim().toLowerCase();
  const user = Object.values(store.users).find((u) => u.usernameLower === usernameLower);
  if (!user) {
    res.status(401).json({ error: 'Ongeldige gebruikersnaam of wachtwoord.' });
    return;
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: 'Ongeldige gebruikersnaam of wachtwoord.' });
    return;
  }

  const ctx = getActiveCompanyContext(user.id);
  advanceCompanySimulation(ctx.company, Date.now(), ctx.party?.timeScale);
  scheduleSave();

  const token = createAuthToken(user.id);
  setSessionCookie(res, token);
  res.json({
    token,
    user: { id: user.id, username: user.username },
    company: ctx.company,
    party: ctx.party ? serializeParty(ctx.party) : null,
    weatherCells,
    portMarkets,
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const user = store.users[userId];
  if (!user) {
    clearSessionCookie(res);
    res.status(401).json({ error: 'Account bestaat niet meer.' });
    return;
  }
  const ctx = getActiveCompanyContext(userId);
  advanceCompanySimulation(ctx.company, Date.now(), ctx.party?.timeScale);
  scheduleSave();
  const freshToken = createAuthToken(userId);
  setSessionCookie(res, freshToken);
  res.json({
    token: freshToken,
    user: { id: user.id, username: user.username },
    company: ctx.company,
    party: ctx.party ? serializeParty(ctx.party) : null,
    weatherCells,
    portMarkets,
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!hasBearer && !isTrustedCookieRequestOrigin(req)) {
    res.status(403).json({ error: 'Ongeldige herkomst van verzoek.' });
    return;
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

const ACCOUNT_DELETE_CONFIRM_PHRASE = 'Ik verwijder mijn account';

app.post('/api/auth/delete-account', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { confirmReset, confirmPhrase } = req.body || {};

  if (confirmReset !== true || confirmPhrase !== ACCOUNT_DELETE_CONFIRM_PHRASE) {
    res.status(400).json({
      error: `Bevestiging ongeldig. Typ precies "${ACCOUNT_DELETE_CONFIRM_PHRASE}" om je account te verwijderen.`,
    });
    return;
  }

  const existingUser = store.users[userId];
  if (!existingUser) {
    res.status(404).json({ error: 'Account niet gevonden.' });
    return;
  }

  const partyCode = store.userPartyMap[userId];
  const party = partyCode ? store.parties[partyCode] : null;
  if (party) {
    if (party.members[userId]) {
      delete party.members[userId];
    }
    delete store.userPartyMap[userId];

    const remainingIds = Object.keys(party.members);
    if (remainingIds.length === 0) {
      delete store.parties[party.code];
    } else {
      if (party.hostUserId === userId) {
        party.hostUserId = remainingIds[0];
        party.hostUsername = party.members[remainingIds[0]].username;
      }
      party.chatLogs.push({
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        username: 'Havenmeester',
        message: `${existingUser.username} heeft zijn account verwijderd en de party verlaten.`,
        timestampMs: Date.now(),
      });
      if (party.chatLogs.length > 50) {
        party.chatLogs = party.chatLogs.slice(-50);
      }
      broadcastParty(party.code);
    }
  } else {
    delete store.userPartyMap[userId];
  }

  delete store.singleplayer[userId];
  delete store.users[userId];

  for (const [ws, uid] of wsClients.entries()) {
    if (uid === userId) {
      wsClients.delete(ws);
      try {
        ws.close(1000, 'Account verwijderd');
      } catch {
        // ignore close errors
      }
    }
  }

  clearSessionCookie(res);
  scheduleSave();
  res.json({ ok: true });
});

// Game action routes
app.post('/api/game/speed', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const ctx = getActiveCompanyContext(userId);
  if (ctx.party) {
    ctx.party.timeScale = 1;
    broadcastParty(ctx.party.code);
  }
  ctx.company.timeScale = 1;
  scheduleSave();
  res.json({ company: ctx.company, party: ctx.party ? serializeParty(ctx.party) : null });
});

// Port Building, Upgrading & Station Buying
app.post('/api/game/port/build', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { portId, tier } = req.body || {};
  const city = getPortById(typeof portId === 'string' ? portId : '');
  if (!city) {
    res.status(400).json({ error: 'Ongeldige stad gekozen.' });
    return;
  }
  if (city.isSmallPort) {
    res.status(400).json({
      error: 'Kleine havens hebben vast 1 kraan en kunnen niet worden uitgebouwd tot stadshaven.',
    });
    return;
  }
  const chosenTier: PortTier =
    tier === 'medium' || tier === 'large' ? tier : 'small';

  const ctx = getActiveCompanyContext(userId);
  if (ctx.company.ports[city.id]) {
    res.status(400).json({ error: `U heeft al een haven in ${city.name}.` });
    return;
  }

  const cost = getPortBuildCost(city.id, chosenTier);
  if (ctx.company.balance < cost) {
    res.status(400).json({ error: `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).` });
    return;
  }

  ctx.company.balance -= cost;
  ctx.company.ports[city.id] = createBuiltPort(city.id, chosenTier);
  appendLog(
    ctx.company,
    'purchase',
    `${PORT_TIER_SPECS[chosenTier].label} gebouwd in ${city.name} (-€${cost.toLocaleString('nl-NL')}).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/port/custom/build', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { name, lon, lat, tier } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 32) : '';
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Geef een havennaam op (minimaal 2 tekens).' });
    return;
  }

  const numLon = Number(lon);
  const numLat = Number(lat);
  if (
    !Number.isFinite(numLon) ||
    !Number.isFinite(numLat) ||
    numLon < -180 ||
    numLon > 180 ||
    numLat < -65 ||
    numLat > 78
  ) {
    res.status(400).json({ error: 'Ongeldige kustcoördinaten geselecteerd.' });
    return;
  }

  if (!isPointOnOceanCoastline(numLon, numLat)) {
    res.status(400).json({
      error: 'Een haven kan alleen worden gebouwd op een kustlijn aan water, niet op een landgrens.',
    });
    return;
  }

  const chosenTier: PortTier =
    tier === 'medium' || tier === 'large' ? tier : 'small';
  const ctx = getActiveCompanyContext(userId);

  if (ctx.company.customPorts.length >= 24) {
    res.status(400).json({ error: 'Maximaal 24 eigen kusthavens bereikt.' });
    return;
  }

  const allExisting = getAllPorts(ctx.company.customPorts).filter((p) => !p.isSmallPort);
  const tooClose = allExisting.find((p) => haversineNm(numLon, numLat, p.lon, p.lat) < 35);
  if (tooClose) {
    res.status(400).json({
      error: `Deze locatie ligt te dicht bij ${tooClose.name} (minimaal 35 nm afstand).`,
    });
    return;
  }

  const cost = Math.round(PORT_TIER_SPECS[chosenTier].baseBuildCost * 1.15);
  if (ctx.company.balance < cost) {
    res.status(400).json({ error: `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).` });
    return;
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

  ctx.company.balance -= cost;
  ctx.company.customPorts.push(newCity);
  ctx.company.ports[customId] = createBuiltPort(customId, chosenTier);
  for (const ship of ctx.company.ships) {
    if (!ship.voyage && !ship.refuelDivert && !ship.currentPortId) {
      ship.currentPortId = customId;
    }
  }
  appendLog(
    ctx.company,
    'purchase',
    `Eigen kusthaven gebouwd: ${cleanName} (${PORT_TIER_SPECS[chosenTier].label} · -€${cost.toLocaleString('nl-NL')}).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, customPort: newCity });
});

app.post('/api/game/rig/custom/build', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { name, lon, lat } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 32) : '';
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Geef een boorplatformnaam op (minimaal 2 tekens).' });
    return;
  }

  const numLon = Number(lon);
  const numLat = Number(lat);
  if (
    !Number.isFinite(numLon) ||
    !Number.isFinite(numLat) ||
    numLon < -180 ||
    numLon > 180 ||
    numLat < -65 ||
    numLat > 78
  ) {
    res.status(400).json({ error: 'Ongeldige watercoördinaten geselecteerd.' });
    return;
  }

  if (!isPointOnWater(numLon, numLat)) {
    res.status(400).json({
      error: 'Een boorplatform kan alleen op open water worden gebouwd (niet op land)!',
    });
    return;
  }

  const ctx = getActiveCompanyContext(userId);
  if (ctx.company.customRigs.length >= 24) {
    res.status(400).json({ error: 'Maximaal 24 eigen boorplatformen bereikt.' });
    return;
  }

  const allNodes = [
    ...getAllPorts(ctx.company.customPorts).map((p) => ({ name: p.name, lon: p.lon, lat: p.lat })),
    ...getAllOilRigs(ctx.company.customRigs).map((r) => ({ name: r.name, lon: r.lon, lat: r.lat })),
    ...getAllFuelStations(ctx.company.customFuelStations).map((f) => ({ name: f.name, lon: f.lon, lat: f.lat })),
  ];
  const tooClose = allNodes.find((n) => haversineNm(numLon, numLat, n.lon, n.lat) < 35);
  if (tooClose) {
    res.status(400).json({
      error: `Deze zeelocatie ligt te dicht bij ${tooClose.name} (minimaal 35 nm afstand).`,
    });
    return;
  }

  if (ctx.company.balance < OIL_RIG_BUILD_COST) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${OIL_RIG_BUILD_COST.toLocaleString('nl-NL')} nodig).`,
    });
    return;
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

  ctx.company.balance -= OIL_RIG_BUILD_COST;
  ctx.company.customRigs.push(newRig);
  appendLog(
    ctx.company,
    'purchase',
    `Eigen boorplatform gebouwd op zee: ${cleanName} (-€${OIL_RIG_BUILD_COST.toLocaleString('nl-NL')}). Tanken €${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L & olie inkopen actief!`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, customRig: newRig });
});

app.post('/api/game/fuel-station/custom/build', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { name, lon, lat } = req.body || {};
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 32) : '';
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'Geef een naam op voor het fuel station (minimaal 2 tekens).' });
    return;
  }

  const numLon = Number(lon);
  const numLat = Number(lat);
  if (
    !Number.isFinite(numLon) ||
    !Number.isFinite(numLat) ||
    numLon < -180 ||
    numLon > 180 ||
    numLat < -65 ||
    numLat > 78
  ) {
    res.status(400).json({ error: 'Ongeldige kustcoördinaten geselecteerd.' });
    return;
  }

  if (!isPointCoastalLand(numLon, numLat)) {
    res.status(400).json({
      error: 'Een fuel station moet op het land worden gebouwd en direct in contact staan met water!',
    });
    return;
  }

  const ctx = getActiveCompanyContext(userId);
  if (ctx.company.customFuelStations.length >= 24) {
    res.status(400).json({ error: 'Maximaal 24 eigen fuel stations bereikt.' });
    return;
  }

  const allNodes = [
    ...getAllPorts(ctx.company.customPorts).map((p) => ({ name: p.name, lon: p.lon, lat: p.lat })),
    ...getAllOilRigs(ctx.company.customRigs).map((r) => ({ name: r.name, lon: r.lon, lat: r.lat })),
    ...getAllFuelStations(ctx.company.customFuelStations).map((f) => ({ name: f.name, lon: f.lon, lat: f.lat })),
  ];
  const tooClose = allNodes.find((n) => haversineNm(numLon, numLat, n.lon, n.lat) < 35);
  if (tooClose) {
    res.status(400).json({
      error: `Deze kustlocatie ligt te dicht bij ${tooClose.name} (minimaal 35 nm afstand).`,
    });
    return;
  }

  if (ctx.company.balance < FUEL_STATION_BUILD_COST) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${FUEL_STATION_BUILD_COST.toLocaleString('nl-NL')} nodig).`,
    });
    return;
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

  ctx.company.balance -= FUEL_STATION_BUILD_COST;
  ctx.company.customFuelStations.push(newFuel);
  appendLog(
    ctx.company,
    'purchase',
    `Eigen Fuel Station gebouwd aan het water: ${cleanName} (-€${FUEL_STATION_BUILD_COST.toLocaleString('nl-NL')}). Tanken nu €${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L!`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, customFuelStation: newFuel });
});

app.post('/api/game/port/upgrade', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { portId } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const city = getPortById(typeof portId === 'string' ? portId : '', ctx.company.customPorts);
  const built = city ? ctx.company.ports[city.id] : undefined;

  if (!city || !built) {
    res.status(404).json({ error: 'Bouw eerst een haven in deze stad.' });
    return;
  }

  const cost = getPortUpgradeCost(built.tier);
  if (cost === null) {
    res.status(400).json({ error: 'Deze haven heeft al het hoogste niveau (Grote Haven).' });
    return;
  }
  if (ctx.company.balance < cost) {
    res.status(400).json({ error: `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).` });
    return;
  }

  ctx.company.balance -= cost;
  if (built.tier === 'small') {
    built.tier = 'medium';
  } else if (built.tier === 'medium') {
    built.tier = 'large';
  }

  appendLog(
    ctx.company,
    'purchase',
    `Haven in ${city.name} geüpgraded naar ${PORT_TIER_SPECS[built.tier].label} (max ${PORT_TIER_SPECS[built.tier].maxStations} stations).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/port/station/buy', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { portId } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const city = getPortById(typeof portId === 'string' ? portId : '', ctx.company.customPorts);
  const built = city ? ctx.company.ports[city.id] : undefined;

  if (!city || !built) {
    res.status(404).json({ error: 'Haven niet gevonden.' });
    return;
  }

  const maxStations = PORT_TIER_SPECS[built.tier].maxStations;
  if (built.stations.length >= maxStations) {
    res.status(400).json({
      error: `Maximaal aantal stations (${maxStations}) bereikt voor ${PORT_TIER_SPECS[built.tier].label}.`,
    });
    return;
  }

  const requiredAfter = getRequiredPortStaff(built) + STAFF_PER_STATION + STAFF_PER_CRANE;
  if (built.staffCount < requiredAfter) {
    res.status(400).json({
      error: `Te weinig personeel in ${city.name}! Nodig voor extra station (+1 kraan): ${requiredAfter} (u heeft ${built.staffCount}). Neem eerst personeelsleden aan.`,
    });
    return;
  }

  const cost = getStationBuyCost(built.tier);
  if (ctx.company.balance < cost) {
    res.status(400).json({ error: `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).` });
    return;
  }

  ctx.company.balance -= cost;
  const newStation: PortStation = {
    id: `${city.id}-st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    level: 'small',
    cranes: 1,
  };
  built.stations.push(newStation);

  appendLog(
    ctx.company,
    'purchase',
    `Nieuw klein laad-/losstation (#${built.stations.length}, 1 kraan) gekocht in ${city.name}.`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/port/station/upgrade', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { portId, stationId } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const city = getPortById(typeof portId === 'string' ? portId : '', ctx.company.customPorts);
  const built = city ? ctx.company.ports[city.id] : undefined;

  if (!city || !built) {
    res.status(404).json({ error: 'Haven niet gevonden.' });
    return;
  }

  const station = built.stations.find((st) => st.id === stationId);
  if (!station) {
    res.status(404).json({ error: 'Station niet gevonden in deze haven.' });
    return;
  }

  const nextLevel: PortTier | null =
    station.level === 'small' ? 'medium' : station.level === 'medium' ? 'large' : null;
  if (!nextLevel) {
    res.status(400).json({ error: 'Dit station heeft al het hoogste niveau (Groot · max 17 kranen).' });
    return;
  }

  if (nextLevel === 'medium' && built.tier === 'small') {
    res.status(400).json({
      error: `Upgrade ${city.name} eerst naar een Middelgrote Haven om stations naar Normaal te upgraden.`,
    });
    return;
  }

  if (nextLevel === 'large') {
    if (built.tier !== 'large') {
      res.status(400).json({
        error: `Upgrade ${city.name} eerst naar een Grote Haven voor grote stations.`,
      });
      return;
    }
    const largeCount = built.stations.filter((st) => st.level === 'large').length;
    if (largeCount >= 2) {
      res.status(400).json({
        error: 'Een Grote Haven mag maximaal 2 grote laad-/losstations hebben.',
      });
      return;
    }
  }

  const reqDepth = nextLevel === 'large' ? 3 : 2;
  if ((built.depthLevel || 1) < reqDepth) {
    res.status(400).json({
      error: `De havenvloer in ${city.name} (${DEPTH_SPECS[built.depthLevel || 1].meters}m) is te ondiep! Verdiep eerst de havenvloer naar ${DEPTH_SPECS[reqDepth].meters}m.`,
    });
    return;
  }

  const cost = getStationUpgradeCost(station.level);
  if (cost === null || ctx.company.balance < cost) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${(cost || 0).toLocaleString('nl-NL')} nodig).`,
    });
    return;
  }

  ctx.company.balance -= cost;
  station.level = nextLevel;
  appendLog(
    ctx.company,
    'purchase',
    `Station in ${city.name} uitgebreid naar ${
      nextLevel === 'large' ? 'Groot (max 17 kranen)' : 'Normaal (max 7 kranen)'
    } (-€${cost.toLocaleString('nl-NL')}).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/port/station/crane', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { portId, stationId } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const city = getPortById(typeof portId === 'string' ? portId : '', ctx.company.customPorts);
  const built = city ? ctx.company.ports[city.id] : undefined;

  if (!city || !built) {
    res.status(404).json({ error: 'Haven niet gevonden.' });
    return;
  }

  const station = built.stations.find((st) => st.id === stationId);
  if (!station) {
    res.status(404).json({ error: 'Station niet gevonden.' });
    return;
  }

  const maxCranes = STATION_MAX_CRANES[station.level];
  if (station.cranes >= maxCranes) {
    res.status(400).json({
      error: `Maximaal aantal kranen (${maxCranes}) bereikt voor dit ${
        station.level === 'small' ? 'kleine' : station.level === 'medium' ? 'normale' : 'grote'
      } station.`,
    });
    return;
  }

  const requiredAfter = getRequiredPortStaff(built) + STAFF_PER_CRANE;
  if (built.staffCount < requiredAfter) {
    res.status(400).json({
      error: `Te weinig havenpersoneel in ${city.name}! Voor een extra kraan zijn ${requiredAfter} medewerkers nodig (u heeft ${built.staffCount}).`,
    });
    return;
  }

  const cost = getCraneBuyCost(station.level);
  if (ctx.company.balance < cost) {
    res.status(400).json({ error: `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).` });
    return;
  }

  ctx.company.balance -= cost;
  station.cranes += 1;

  // Update active ship work duration if currently berthed at this station
  const activeShip = ctx.company.ships.find(
    (s) =>
      s.currentPortId === city.id &&
      s.assignedStationId === station.id &&
      (s.activity === 'loading' || s.activity === 'unloading')
  );
  if (activeShip) {
    activeShip.activityDurationHours = computeStationWorkHours(
      activeShip.pendingVoyage?.totalContainers || 1,
      station.cranes
    );
  }

  appendLog(
    ctx.company,
    'purchase',
    `Extra containerkraan gekocht in ${city.name} (${station.cranes}/${maxCranes} kranen op station · -€${cost.toLocaleString('nl-NL')}).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/port/depth/upgrade', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { portId } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const city = getPortById(typeof portId === 'string' ? portId : '', ctx.company.customPorts);
  const built = city ? ctx.company.ports[city.id] : undefined;

  if (!city || !built) {
    res.status(404).json({ error: 'Haven niet gevonden.' });
    return;
  }
  if ((built.depthLevel || 1) >= 3) {
    res.status(400).json({ error: 'De havenvloer heeft al de maximale diepte (16m).' });
    return;
  }

  const nextLevel = ((built.depthLevel || 1) + 1) as 2 | 3;
  const spec = DEPTH_SPECS[nextLevel];
  if (ctx.company.balance < spec.dredgeCost) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${spec.dredgeCost.toLocaleString('nl-NL')} nodig om te baggeren).`,
    });
    return;
  }

  ctx.company.balance -= spec.dredgeCost;
  built.depthLevel = nextLevel;
  appendLog(
    ctx.company,
    'purchase',
    `Havenvloer in ${city.name} verdiept naar ${spec.label} (-€${spec.dredgeCost.toLocaleString('nl-NL')}).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/port/fuel/upgrade', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { portId } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const city = getPortById(typeof portId === 'string' ? portId : '', ctx.company.customPorts);
  const built = city ? ctx.company.ports[city.id] : undefined;

  if (!city || !built) {
    res.status(404).json({ error: 'Eigen haven niet gevonden.' });
    return;
  }
  if (city.isSmallPort) {
    res.status(400).json({ error: 'Op kleine havens is geen tankstation mogelijk.' });
    return;
  }
  if (built.hasFuelStation) {
    res.status(400).json({ error: `${city.name} heeft al een eigen tankstation.` });
    return;
  }
  if (ctx.company.balance < PORT_FUEL_STATION_UPGRADE_COST) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${PORT_FUEL_STATION_UPGRADE_COST.toLocaleString('nl-NL')} nodig voor de tankstation-upgrade).`,
    });
    return;
  }

  ctx.company.balance = Math.max(
    0,
    Number((ctx.company.balance - PORT_FUEL_STATION_UPGRADE_COST).toFixed(2))
  );
  built.hasFuelStation = true;
  appendLog(
    ctx.company,
    'purchase',
    `Tankstation-upgrade gebouwd in eigen haven ${city.name} (-€${PORT_FUEL_STATION_UPGRADE_COST.toLocaleString('nl-NL')}). Schepen tanken hier nu voor €${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L!`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/port/staff/hire', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { portId } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const city = getPortById(typeof portId === 'string' ? portId : '', ctx.company.customPorts);
  const built = city ? ctx.company.ports[city.id] : undefined;

  if (!city || !built) {
    res.status(404).json({ error: 'Haven niet gevonden.' });
    return;
  }
  if (ctx.company.balance < STAFF_HIRE_PACK_COST) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${STAFF_HIRE_PACK_COST.toLocaleString('nl-NL')} nodig).`,
    });
    return;
  }

  ctx.company.balance -= STAFF_HIRE_PACK_COST;
  built.staffCount += STAFF_HIRE_PACK_SIZE;
  appendLog(
    ctx.company,
    'purchase',
    `+${STAFF_HIRE_PACK_SIZE} personeelsleden aangenomen in ${city.name} (totaal ${built.staffCount} medewerkers).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/refuel-station/buy', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { stationId } = req.body || {};
  const station = getRefuelStationById(typeof stationId === 'string' ? stationId : '');
  if (!station) {
    res.status(400).json({ error: 'Ongeldig refuel station gekozen.' });
    return;
  }

  const ctx = getActiveCompanyContext(userId);
  if (ctx.company.ownedRefuelStations[station.id]) {
    res.status(400).json({ error: `U bent al eigenaar van ${station.name}.` });
    return;
  }
  if (ctx.company.balance < station.buyCost) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${station.buyCost.toLocaleString('nl-NL')} nodig).`,
    });
    return;
  }

  ctx.company.balance -= station.buyCost;
  ctx.company.ownedRefuelStations[station.id] = true;
  appendLog(
    ctx.company,
    'purchase',
    `Eigen Refuel Station gekocht: ${station.name} (-€${station.buyCost.toLocaleString('nl-NL')}). Brandstof nu €${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L (20% van map-prijs)!`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/standplaats/buy', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { size, portId } = req.body || {};
  if (size !== 'small' && size !== 'medium' && size !== 'large') {
    res.status(400).json({ error: 'Ongeldig type ligplaats gekozen.' });
    return;
  }

  const ctx = getActiveCompanyContext(userId);
  const builtPort =
    typeof portId === 'string' && ctx.company.ports[portId]
      ? ctx.company.ports[portId]
      : undefined;
  if (!builtPort) {
    res.status(400).json({ error: 'Kies eerst een eigen haven om een ligplaats te kopen.' });
    return;
  }

  const sizeKey = size as ShipSizeCategory;
  const spec = STANDPLAATS_SPECS[sizeKey];
  if (ctx.company.balance < spec.cost) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${spec.cost.toLocaleString('nl-NL')} nodig).`,
    });
    return;
  }

  if (!builtPort.ligplaatsen) builtPort.ligplaatsen = { small: 1, medium: 0, large: 0 };
  ctx.company.balance -= spec.cost;
  builtPort.ligplaatsen[sizeKey] += 1;
  ctx.company.standplaatsen = getTotalCompanyLigplaatsen(ctx.company.ports);

  const cityName = getPortById(builtPort.portId, ctx.company.customPorts)?.name || 'haven';
  appendLog(
    ctx.company,
    'purchase',
    `Nieuwe ${spec.label.toLowerCase()} in ${cityName} gekocht (-€${spec.cost.toLocaleString('nl-NL')}). Totaal in ${cityName}: ${builtPort.ligplaatsen[sizeKey]}.`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/ship/move-to-ligplaats', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const ship = ctx.company.ships.find((s) => s.id === shipId);
  if (!ship || !ship.currentPortId || !isShipParkedInStation(ship)) {
    res.status(400).json({ error: 'Dit schip ligt momenteel niet stil in een laadstation.' });
    return;
  }
  const builtPort = ctx.company.ports[ship.currentPortId];
  if (!builtPort) {
    res.status(400).json({ error: 'Alleen eigen havens hebben ligplaatsen.' });
    return;
  }
  const size = shipClassToSize(ship.classId);
  const spec = STANDPLAATS_SPECS[size];
  const cityName = getPortById(builtPort.portId, ctx.company.customPorts)?.name || 'haven';
  if (!hasFreeLigplaatsAtPort(builtPort, ctx.company.ships, ship.classId)) {
    const used = getPortLigplaatsCounts(builtPort.portId, ctx.company.ships)[size];
    const cap = getPortLigplaatsen(builtPort)[size];
    res.status(400).json({
      error: `Alle ${spec.pluralLabel.toLowerCase()} in ${cityName} zijn vol (${used}/${cap}). Koop eerst een extra ligplaats in ${cityName}!`,
    });
    return;
  }

  ship.assignedStationId = null;
  ship.inLigplaats = true;
  ship.activity = 'idle';
  appendLog(
    ctx.company,
    'voyage',
    `${ship.name} is vanuit het laadstation naar een ligplaats in ${cityName} gevaren.`
  );
  tryAllocateQueuedShipsAtPort(ctx.company, builtPort.portId);
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, ship });
});

app.post('/api/game/ship/buy', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { classId, shipName, portId } = req.body || {};
  if (typeof classId !== 'string' || !(classId in SHIP_CLASSES)) {
    res.status(400).json({ error: 'Ongeldig scheepstype.' });
    return;
  }
  const ctx = getActiveCompanyContext(userId);
  const targetPort = getPortById(
    typeof portId === 'string' ? portId : '',
    ctx.company.customPorts
  );
  if (!targetPort) {
    res.status(400).json({ error: 'Geen haven gekozen. Bouw eerst een eigen haven aan de kust.' });
    return;
  }

  const spec = SHIP_CLASSES[classId as ShipClassId];
  const size = shipClassToSize(spec.id);

  const builtPort = ctx.company.ports[targetPort.id];
  if (!builtPort) {
    res.status(400).json({ error: `U heeft nog geen haven gebouwd in ${targetPort.name}.` });
    return;
  }
  if (!canPortHandleShip(builtPort, spec.id)) {
    res.status(400).json({
      error: `${targetPort.name} (${PORT_TIER_SPECS[builtPort.tier].label}) is te klein voor een ${spec.name}. Upgrade uw haven eerst!`,
    });
    return;
  }
  if (!hasFreeLigplaatsAtPort(builtPort, ctx.company.ships, spec.id)) {
    const used = getPortLigplaatsCounts(targetPort.id, ctx.company.ships)[size];
    const cap = getPortLigplaatsen(builtPort)[size];
    res.status(400).json({
      error: `Geen vrije ${STANDPLAATS_SPECS[size].label.toLowerCase()} in ${targetPort.name} (${used}/${cap} bezet). Koop eerst een extra ligplaats in ${targetPort.name}!`,
    });
    return;
  }
  if (ctx.company.balance < spec.price) {
    res.status(400).json({ error: 'Onvoldoende saldo voor dit vrachtschip.' });
    return;
  }

  const cleanName =
    typeof shipName === 'string' && shipName.trim().length >= 2
      ? shipName.trim().slice(0, 28)
      : `MS ${spec.name.split(' ')[0]} ${ctx.company.ships.length + 1}`;

  const newShip: PlayerShip = {
    ...createStarterShip(`ship-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, cleanName),
    classId: spec.id,
    currentPortId: targetPort.id,
    inLigplaats: true,
    fuelLiters: spec.fuelCapacityLiters,
    securityZones: {
      bow: 1,
      port: Math.max(0, Math.floor((spec.baseSecurityGuards - 1) / 2)),
      starboard: Math.max(0, Math.floor((spec.baseSecurityGuards - 1) / 2)),
      bridge: 1,
      stern: 0,
    },
  };
  // Normalize initial guard count exactly to spec.baseSecurityGuards
  let totalAssigned = Object.values(newShip.securityZones).reduce((a, b) => a + b, 0);
  while (totalAssigned > spec.baseSecurityGuards) {
    for (const z of ['stern', 'starboard', 'port', 'bow', 'bridge'] as ShipZoneId[]) {
      if (totalAssigned > spec.baseSecurityGuards && newShip.securityZones[z] > 0) {
        newShip.securityZones[z]--;
        totalAssigned--;
      }
    }
  }
  while (totalAssigned < spec.baseSecurityGuards) {
    newShip.securityZones.bridge++;
    totalAssigned++;
  }

  ctx.company.balance -= spec.price;
  ctx.company.ships.push(newShip);
  appendLog(
    ctx.company,
    'purchase',
    `Nieuw schip gekocht: ${newShip.name} (${spec.name}, ${getShipSizeLabel(size)}) in ${targetPort.name}.`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, ship: newShip });
});

app.post('/api/game/ship/sell', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId } = req.body || {};
  if (typeof shipId !== 'string') {
    res.status(400).json({ error: 'Ongeldig schip.' });
    return;
  }

  const ctx = getActiveCompanyContext(userId);
  const idx = ctx.company.ships.findIndex((s) => s.id === shipId);
  if (idx === -1) {
    res.status(404).json({ error: 'Schip niet gevonden.' });
    return;
  }

  const ship = ctx.company.ships[idx];
  if (ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
    res.status(400).json({ error: 'Schip moet stil liggen in een haven voordat u het verkoopt.' });
    return;
  }
  if (getShipUsedCargo(ship) > 0) {
    res.status(400).json({
      error: 'Verkoop eerst alle containers aan boord voordat u dit schip verkoopt.',
    });
    return;
  }

  const sellValue = getShipSellValue(ship);
  const size = shipClassToSize(ship.classId);
  ctx.company.ships.splice(idx, 1);
  ctx.company.balance += sellValue;

  appendLog(
    ctx.company,
    'purchase',
    `${ship.name} verkocht voor €${sellValue.toLocaleString('nl-NL')}. Uw ${STANDPLAATS_SPECS[size].label.toLowerCase()} is weer vrij voor elk schip van deze soort.`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/ship/rename', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId, name } = req.body || {};
  if (typeof shipId !== 'string' || typeof name !== 'string') {
    res.status(400).json({ error: 'Ongeldige aanvraag.' });
    return;
  }

  const cleanName = name.replace(/\s+/g, ' ').trim();
  if (cleanName.length < 2 || cleanName.length > 32) {
    res.status(400).json({ error: 'Scheepsnaam moet tussen 2 en 32 tekens zijn.' });
    return;
  }

  const ctx = getActiveCompanyContext(userId);
  const ship = ctx.company.ships.find((s) => s.id === shipId);
  if (!ship) {
    res.status(404).json({ error: 'Schip niet gevonden.' });
    return;
  }

  const oldName = ship.name;
  ship.name = cleanName;
  appendLog(ctx.company, 'purchase', `Schip hernoemd: ${oldName} -> ${cleanName}.`);
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

app.post('/api/game/ship/upgrade', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId, upgradeType, amount } = req.body || {};
  const validUpgrades: UpgradeType[] = ['containers', 'engine', 'speed', 'security'];
  if (typeof shipId !== 'string' || !validUpgrades.includes(upgradeType)) {
    res.status(400).json({ error: 'Ongeldige upgrade-aanvraag.' });
    return;
  }

  const ctx = getActiveCompanyContext(userId);
  const ship = ctx.company.ships.find((s) => s.id === shipId);
  if (!ship) {
    res.status(404).json({ error: 'Schip niet gevonden.' });
    return;
  }
  if (ship.voyage || ship.refuelDivert) {
    res.status(400).json({ error: 'Schip moet in een haven liggen voor upgrades.' });
    return;
  }

  const spec = SHIP_CLASSES[ship.classId];

  if (upgradeType === 'containers') {
    const currentContainers = getShipMaxContainers(ship);
    const remainingSlots = Math.max(0, spec.maxContainers - currentContainers);
    if (remainingSlots <= 0) {
      res.status(400).json({
        error: `Maximaal aantal containers (${spec.maxContainers}) bereikt voor dit schip.`,
      });
      return;
    }

    const reqCount =
      typeof amount === 'number' && Number.isFinite(amount)
        ? Math.max(1, Math.floor(amount))
        : 1;
    const count = Math.min(remainingSlots, reqCount);
    const cost = getContainerSlotsBatchCost(ship, count);

    if (ctx.company.balance < cost) {
      res.status(400).json({
        error: `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`,
      });
      return;
    }

    ctx.company.balance -= cost;
    ship.upgrades.containers += count;
    appendLog(
      ctx.company,
      'purchase',
      `${ship.name}: +${count} containerplaats${count > 1 ? 'en' : ''} gekocht (${getShipMaxContainers(ship)}/${spec.maxContainers} containers).`
    );
    scheduleSave();
    if (ctx.party) broadcastParty(ctx.party.code);
    res.json({ company: ctx.company, ship });
    return;
  }

  const typedUpgrade = upgradeType as Exclude<
    UpgradeType,
    'containers' | 'onboardCranes' | 'engineTier'
  >;
  const currentLvl = ship.upgrades[typedUpgrade];
  if (currentLvl >= spec.maxUpgradeLevel) {
    res.status(400).json({ error: 'Maximaal upgrade-level bereikt.' });
    return;
  }

  const cost = getUpgradeCost(ship, typedUpgrade);
  if (ctx.company.balance < cost) {
    res.status(400).json({ error: 'Onvoldoende saldo voor deze upgrade.' });
    return;
  }

  ctx.company.balance -= cost;
  ship.upgrades[typedUpgrade] += 1;

  if (typedUpgrade === 'security') {
    ship.securityZones.bridge += 2;
  }

  appendLog(
    ctx.company,
    'purchase',
    `${ship.name} geüpgraded (${typedUpgrade} naar niveau ${ship.upgrades[typedUpgrade]}).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, ship });
});

app.post('/api/game/ship/refuel', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId, liters } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const ship = ctx.company.ships.find((s) => s.id === shipId);
  if (!ship || !ship.currentPortId || ship.voyage) {
    res.status(400).json({
      error: 'Schip moet aangemeerd liggen in een haven, boorplatform of fuel station om te tanken.',
    });
    return;
  }

  const maxCap = getShipTankCapacity(ship);
  const spaceLeft = Math.max(0, maxCap - ship.fuelLiters);
  const requestedLiters =
    typeof liters === 'number' && liters > 0 ? Math.min(spaceLeft, liters) : spaceLeft;
  if (requestedLiters <= 0.05) {
    res.status(400).json({ error: 'Brandstoftank is al vol.' });
    return;
  }

  const portId = ship.currentPortId;
  const portHere = getPortById(portId, ctx.company.customPorts);
  const rigHere = getOilRigById(portId, ctx.company.customRigs);
  const fuelHere = getFuelStationById(portId, ctx.company.customFuelStations);
  const builtHere = ctx.company.ports[portId];
  const hasOwnFuelStation = Boolean(builtHere?.hasFuelStation);
  if (portHere?.isSmallPort && !hasOwnFuelStation) {
    res.status(400).json({
      error: 'Tanken is niet mogelijk bij deze kleine haven (geen tankstation).',
    });
    return;
  }
  const canRefuelHere =
    hasOwnFuelStation || Boolean(rigHere) || Boolean(fuelHere) || Boolean(portHere?.hasFuel);
  if (!canRefuelHere) {
    res.status(400).json({
      error: builtHere
        ? `Deze eigen haven heeft nog geen tankstation-upgrade (€${PORT_FUEL_STATION_UPGRADE_COST.toLocaleString('nl-NL')}). Koop die in Havenbeheer om goedkoop (€${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L) te tanken.`
        : 'Deze haven heeft geen tankstation (alleen goederenruil). Tank in Rotterdam, New York, Kaapstad, Singapore, bij een boorplatform, fuel station of uw eigen haven mét tankstation-upgrade.',
    });
    return;
  }
  const isDiscounted = hasOwnFuelStation || Boolean(rigHere?.isCustom) || Boolean(fuelHere?.isCustom);
  const pricePerLiter = isDiscounted ? OWNED_REFUEL_PRICE_PER_LITER : MAP_REFUEL_PRICE_PER_LITER;
  const cost = Number((requestedLiters * pricePerLiter).toFixed(2));
  if (ctx.company.balance < cost) {
    res.status(400).json({ error: `Onvoldoende saldo (€${cost.toFixed(2)} nodig).` });
    return;
  }

  ctx.company.balance = Math.max(0, Number((ctx.company.balance - cost).toFixed(2)));
  ship.fuelLiters = Number(Math.min(maxCap, ship.fuelLiters + requestedLiters).toFixed(1));
  const locName =
    getLocationById(
      portId,
      ctx.company.customPorts,
      ctx.company.customRigs,
      ctx.company.customFuelStations
    )?.name || 'locatie';
  appendLog(
    ctx.company,
    'purchase',
    `${ship.name} getankt: +${requestedLiters.toFixed(1)} L bij ${locName} (€${pricePerLiter.toFixed(2)}/L · €${cost.toFixed(2)}).`
  );
  scheduleSave();
  res.json({ company: ctx.company, ship });
});

app.post('/api/game/ship/security', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId, securityZones } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const ship = ctx.company.ships.find((s) => s.id === shipId);
  if (!ship) {
    res.status(404).json({ error: 'Schip niet gevonden.' });
    return;
  }
  if (!securityZones || typeof securityZones !== 'object') {
    res.status(400).json({ error: 'Ongeldige zone-indeling.' });
    return;
  }

  const maxGuards = getShipTotalGuards(ship);
  const nextZones: Record<ShipZoneId, number> = {
    bow: Math.max(0, Math.floor(Number(securityZones.bow) || 0)),
    port: Math.max(0, Math.floor(Number(securityZones.port) || 0)),
    starboard: Math.max(0, Math.floor(Number(securityZones.starboard) || 0)),
    bridge: Math.max(0, Math.floor(Number(securityZones.bridge) || 0)),
    stern: Math.max(0, Math.floor(Number(securityZones.stern) || 0)),
  };
  const sum = Object.values(nextZones).reduce((a, b) => a + b, 0);
  if (sum > maxGuards) {
    res.status(400).json({ error: `Maximaal ${maxGuards} beveiligers beschikbaar op dit schip.` });
    return;
  }

  ship.securityZones = nextZones;
  scheduleSave();
  res.json({ company: ctx.company, ship });
});

app.post('/api/game/market/buy', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId, goodId, amount } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const ship = ctx.company.ships.find((s) => s.id === shipId);

  if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
    res.status(400).json({
      error: 'Schip moet stil aangemeerd liggen in een haven om goederen te kopen.',
    });
    return;
  }

  const port = getPortById(ship.currentPortId, ctx.company.customPorts);
  if (!port) {
    res.status(400).json({
      error: 'Kopen en verkopen op de dagmarkt kan alleen in een haven.',
    });
    return;
  }

  const good = TRADE_GOODS.find((g) => g.id === goodId);
  if (!good) {
    res.status(400).json({ error: 'Ongeldig goed gekozen.' });
    return;
  }

  const gameDay = getGameDayNumber(ctx.company.simElapsedHours || 0);
  const quote = getPortGoodQuote(port, good.id, getGameDayKey(gameDay));
  const freeSpace = getShipFreeCargo(ship);
  const maxByBalance =
    quote.buyPrice > 0 ? Math.floor(Math.max(0, ctx.company.balance) / quote.buyPrice) : 0;
  const maxBuyable = Math.max(0, Math.min(freeSpace, maxByBalance));

  if (freeSpace <= 0) {
    res.status(400).json({ error: 'Het ruim is vol! Geen vrije laadruimte meer.' });
    return;
  }

  let qty = 0;
  if (amount === 'max') {
    qty = maxBuyable;
  } else {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || Math.floor(parsed) <= 0) {
      res.status(400).json({ error: 'Ongeldig aantal containers.' });
      return;
    }
    qty = Math.floor(parsed);
  }

  if (qty <= 0) {
    res.status(400).json({
      error: `Onvoldoende saldo om ${good.name} te kopen (€${quote.buyPrice.toLocaleString('nl-NL')}/container).`,
    });
    return;
  }
  if (qty > freeSpace) {
    res.status(400).json({
      error: `Niet genoeg laadruimte: slechts ${freeSpace} ${freeSpace === 1 ? 'container' : 'containers'} vrij.`,
    });
    return;
  }

  const totalCost = Math.max(0, Math.round(qty * quote.buyPrice));
  if (ctx.company.balance < totalCost) {
    res.status(400).json({
      error: `Onvoldoende saldo (€${totalCost.toLocaleString('nl-NL')} nodig).`,
    });
    return;
  }

  ctx.company.balance = Math.max(0, Number((ctx.company.balance - totalCost).toFixed(2)));
  const currentHold = sanitizeCargoHold(ship.cargoHold, getShipMaxContainers(ship));
  currentHold[good.id] = Math.max(0, (currentHold[good.id] || 0) + qty);
  ship.cargoHold = sanitizeCargoHold(currentHold, getShipMaxContainers(ship));

  appendLog(
    ctx.company,
    'purchase',
    `${ship.name} kocht ${qty}× ${good.name} in ${port.name} voor €${totalCost.toLocaleString('nl-NL')} (€${quote.buyPrice.toLocaleString('nl-NL')}/st).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, ship });
});

app.post('/api/game/market/sell', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId, goodId, amount } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const ship = ctx.company.ships.find((s) => s.id === shipId);

  if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
    res.status(400).json({
      error: 'Schip moet stil aangemeerd liggen in een haven om goederen te verkopen.',
    });
    return;
  }

  const port = getPortById(ship.currentPortId, ctx.company.customPorts);
  if (!port) {
    res.status(400).json({
      error: 'Kopen en verkopen op de dagmarkt kan alleen in een haven.',
    });
    return;
  }

  const good = TRADE_GOODS.find((g) => g.id === goodId);
  if (!good) {
    res.status(400).json({ error: 'Ongeldig goed gekozen.' });
    return;
  }

  const currentHold = sanitizeCargoHold(ship.cargoHold, getShipMaxContainers(ship));
  const owned = Math.max(0, currentHold[good.id] || 0);
  if (owned <= 0) {
    res.status(400).json({ error: `Geen ${good.name} aan boord om te verkopen.` });
    return;
  }

  let qty = 0;
  if (amount === 'max') {
    qty = owned;
  } else {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || Math.floor(parsed) <= 0) {
      res.status(400).json({ error: 'Ongeldig aantal containers.' });
      return;
    }
    qty = Math.floor(parsed);
  }

  if (qty > owned) {
    res.status(400).json({
      error: `U heeft maar ${owned}× ${good.name} aan boord.`,
    });
    return;
  }

  const gameDay = getGameDayNumber(ctx.company.simElapsedHours || 0);
  const quote = getPortGoodQuote(port, good.id, getGameDayKey(gameDay));
  const revenue = Math.max(0, Math.round(qty * quote.sellPrice));

  const remaining = Math.max(0, owned - qty);
  if (remaining === 0) {
    delete currentHold[good.id];
  } else {
    currentHold[good.id] = remaining;
  }
  ship.cargoHold = sanitizeCargoHold(currentHold, getShipMaxContainers(ship));

  ctx.company.balance = Math.max(0, Number((ctx.company.balance + revenue).toFixed(2)));
  ctx.company.totalEarnings += revenue;
  ctx.company.totalContainersDelivered += qty;
  ship.totalProfit += revenue;

  appendLog(
    ctx.company,
    'voyage',
    `${ship.name} verkocht ${qty}× ${good.name} in ${port.name} voor €${revenue.toLocaleString('nl-NL')} (€${quote.sellPrice.toLocaleString('nl-NL')}/st).`
  );
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, ship });
});

app.post('/api/game/voyage/start', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { shipId, destinationPortId, selectedOfferIds, afterUnloadAction } = req.body || {};
  const chosenAfterAction: 'ligplaats' | 'stay_station' =
    afterUnloadAction === 'stay_station' ? 'stay_station' : 'ligplaats';
  const ctx = getActiveCompanyContext(userId);
  const ship = ctx.company.ships.find((s) => s.id === shipId);

  if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
    res.status(400).json({ error: 'Schip is momenteel onderweg of bezet met laden/ontladen.' });
    return;
  }

  const originLoc = getLocationById(
    ship.currentPortId,
    ctx.company.customPorts,
    ctx.company.customRigs,
    ctx.company.customFuelStations
  );
  const destLoc =
    typeof destinationPortId === 'string'
      ? getLocationById(
          destinationPortId,
          ctx.company.customPorts,
          ctx.company.customRigs,
          ctx.company.customFuelStations
        )
      : undefined;

  if (!originLoc || !destLoc) {
    res.status(400).json({ error: 'Ongeldige bestemming gekozen.' });
    return;
  }
  if (destinationPortId === ship.currentPortId) {
    res.status(400).json({ error: 'Kies een andere bestemming.' });
    return;
  }

  const originRig = originLoc.rig;
  const destRig = destLoc.rig;
  const originFuel = originLoc.fuelStation;
  const destFuel = destLoc.fuelStation;
  const originBuilt = originRig || originFuel ? undefined : ctx.company.ports[ship.currentPortId];
  const destBuilt = destRig || destFuel ? undefined : ctx.company.ports[destinationPortId];
  const originName = originLoc.name;
  const destName = destLoc.name;

  const shipSize = shipClassToSize(ship.classId);
  const reqDepth = getRequiredDepthForSize(shipSize);

  if (originBuilt && !canPortHandleShip(originBuilt, ship.classId)) {
    const reason =
      (originBuilt.depthLevel || 1) < reqDepth
        ? `Havenvloer in uw eigen haven ${originName} (${DEPTH_SPECS[originBuilt.depthLevel || 1].meters}m) is te ondiep voor een ${SHIP_CLASSES[ship.classId].name} (${DEPTH_SPECS[reqDepth].meters}m vereist).`
        : `Uw eigen haven in ${originName} heeft nog geen compatibel station voor een ${SHIP_CLASSES[ship.classId].name}.`;
    res.status(400).json({ error: reason });
    return;
  }
  if (destBuilt && !canPortHandleShip(destBuilt, ship.classId)) {
    const reason =
      (destBuilt.depthLevel || 1) < reqDepth
        ? `Havenvloer in uw eigen haven ${destName} (${DEPTH_SPECS[destBuilt.depthLevel || 1].meters}m) is te ondiep voor een ${SHIP_CLASSES[ship.classId].name} (${DEPTH_SPECS[reqDepth].meters}m vereist).`
        : `Uw eigen haven in ${destName} heeft nog geen compatibel station voor een ${SHIP_CLASSES[ship.classId].name}. Upgrade een station in Havenbeheer.`;
    res.status(400).json({ error: reason });
    return;
  }

  const plan = computeVoyagePlan(
    ship.currentPortId,
    destinationPortId,
    ship,
    weatherCells,
    ctx.company.customPorts,
    ctx.company.customRigs,
    ctx.company.customFuelStations
  );
  if (!plan.withinShipRange) {
    res.status(400).json({
      error: `Deze route (${plan.durationHours}u) overschrijdt het bereik van dit schip (max ${plan.maxShipHours}u). Koop een groter vrachtschip!`,
    });
    return;
  }
  if (ship.fuelLiters < plan.fuelLiters) {
    res.status(400).json({
      error: `Niet genoeg brandstof voor deze reis! Nodig: ${Math.ceil(plan.fuelLiters).toLocaleString('nl-NL')} L, in tank: ${Math.floor(ship.fuelLiters).toLocaleString('nl-NL')} L. Tank eerst bij.`,
    });
    return;
  }

  const offerIds: string[] = Array.isArray(selectedOfferIds) ? selectedOfferIds : [];
  const maxContainers = getShipMaxContainers(ship);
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
      res.status(400).json({
        error: 'Bij een Fuel Station kunt u alleen leeg naartoe of vandaan varen om te tanken (geen vrachtvervoer).',
      });
      return;
    }
    cargoMode = 'empty_reposition';
  } else if (destRig?.isCustom) {
    if (offerIds.length > 0) {
      res.status(400).json({
        error: 'Op een eigen boorplatform kunt u geen voedselartikelen of vracht verkopen. Vaar leeg om te tanken of olie in te kopen.',
      });
      return;
    }
    cargoMode = 'empty_reposition';
  } else if (destRig && !destRig.isCustom) {
    if (offerIds.length === 0) {
      cargoMode = 'empty_reposition';
    } else if (originRig || originFuel) {
      res.status(400).json({
        error: 'Voedselmiddelen moeten vanuit een haven worden ingeladen.',
      });
      return;
    } else {
      const quota = getRemainingRigFoodQuota(destRig.id, ctx.company.rigFoodTracker);
      if (quota.remaining <= 0) {
        res.status(400).json({
          error: `${destRig.name} heeft al het maximum aan voedselmiddelen (${OIL_RIG_FOOD_MAX_CONTAINERS} TEU). Wacht tot de 3-uur reset.`,
        });
        return;
      }
      const foodOffers = getFoodSupplyOffers(
        ship.currentPortId,
        destRig,
        plan.distanceNm,
        quota.remaining
      );
      const chosenFood = foodOffers.filter((o) => offerIds.includes(o.id));
      if (chosenFood.length === 0) {
        res.status(400).json({ error: 'Ongeldige voedselzending gekozen.' });
        return;
      }
      remainingCap = Math.min(maxContainers, quota.remaining);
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
        ctx.company.customPorts
      );
      loadingFeePaid = originFees.loadingFee;
      if (ctx.company.balance < loadingFeePaid) {
        res.status(400).json({
          error: `Onvoldoende saldo voor inlaadkosten (€${loadingFeePaid.toLocaleString('nl-NL')} nodig).`,
        });
        return;
      }
      ctx.company.balance = Math.max(0, Number((ctx.company.balance - loadingFeePaid).toFixed(2)));

      const existing = ctx.company.rigFoodTracker[destRig.id] || {
        deliveredContainers: 0,
        remainingResetHours: 0,
      };
      ctx.company.rigFoodTracker[destRig.id] = {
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
        res.status(400).json({ error: 'Ongeldige oliepartij gekozen.' });
        return;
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
      if (ctx.company.balance < purchaseCostPaid) {
        res.status(400).json({
          error: `Onvoldoende saldo om ${totalContainers} TEU ruwe olie in te kopen (€${purchaseCostPaid.toLocaleString('nl-NL')} nodig).`,
        });
        return;
      }
      ctx.company.balance = Math.max(0, Number((ctx.company.balance - purchaseCostPaid).toFixed(2)));
      cargoMode = 'oil_trade';
    }
  } else if (originRig && !originRig.isCustom) {
    if (offerIds.length > 0) {
      res.status(400).json({
        error: 'Vanaf een publiek boorplatform kunt u alleen leeg naar een haven varen.',
      });
      return;
    }
    cargoMode = 'empty_reposition';
  } else {
    // Port -> Port
    if (offerIds.length === 0) {
      cargoMode = holdUsed > 0 ? 'hold_transport' : 'empty_reposition';
    } else {
      const dayKey = getGameDayKey(getGameDayNumber(ctx.company.simElapsedHours || 0));
      const offers = generateCargoOffers(ship.currentPortId, destinationPortId, plan.distanceNm, dayKey);
      const chosenOffers = offers.filter((o) => offerIds.includes(o.id));
      if (chosenOffers.length === 0) {
        res.status(400).json({ error: 'Selecteer minimaal één vrachtcontract of vaar met uw eigen lading.' });
        return;
      }
      if (remainingCap <= 0) {
        res.status(400).json({
          error: 'Het ruim is vol met uw eigen lading! Vaar zonder extra contract of verkoop eerst containers.',
        });
        return;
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
        ctx.company.customPorts
      );
      loadingFeePaid = originFees.loadingFee;
      const totalUpfront = loadingFeePaid + purchaseCostPaid;
      if (ctx.company.balance < totalUpfront) {
        res.status(400).json({
          error: `Onvoldoende saldo voor inkoop & inlaadkosten (€${totalUpfront.toLocaleString('nl-NL')} nodig).`,
        });
        return;
      }
      ctx.company.balance = Math.max(0, Number((ctx.company.balance - totalUpfront).toFixed(2)));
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
    afterUnloadAction: chosenAfterAction,
    eventChecked: false,
    eventTriggered: false,
  };

  const prevPortId = ship.currentPortId;
  const heldStationId =
    isShipParkedInStation(ship) && originBuilt
      ? ship.assignedStationId
      : null;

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
      tryAllocateQueuedShipsAtPort(ctx.company, prevPortId);
    }
    appendLog(
      ctx.company,
      'voyage',
      holdUsed > 0 && cargoMode === 'hold_transport'
        ? `${ship.name} is vertrokken van ${originName} naar ${destName} met ${holdUsed} containers aan boord (${plan.durationHours}u).`
        : `${ship.name} is leeg uitgevaren van ${originName} naar ${destName} (${plan.durationHours}u).`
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

    let startedImmediately = false;
    if (canReuseHeldStation && heldStation) {
      ship.assignedStationId = heldStation.id;
      ship.activity = 'loading';
      ship.activityDurationHours = computeStationWorkHours(totalContainers, heldStation.cranes);
      startedImmediately = true;
    } else {
      ship.activity = 'queued_load';
      ship.activityDurationHours = 0;
      ship.assignedStationId = null;
      if (heldStationId && prevPortId) {
        tryAllocateQueuedShipsAtPort(ctx.company, prevPortId);
      }
      startedImmediately = tryAllocateBerthForShip(ctx.company, ship);
    }

    if (cargoMode === 'oil_trade') {
      appendLog(
        ctx.company,
        'voyage',
        `${ship.name} pompt ${totalContainers} TEU Ruwe Olie in bij ${originName} (-€${purchaseCostPaid.toLocaleString('nl-NL')} inkoop) en vaart naar ${destName}.`
      );
    } else {
      const holdSuffix =
        holdUsed > 0
          ? ` (+ ${holdUsed} eigen al aan boord = ${totalContainers + holdUsed} TEU)`
          : '';
      appendLog(
        ctx.company,
        'voyage',
        startedImmediately
          ? `${ship.name} laadt ${totalContainers} deal-containers${holdSuffix} in ${originName} (${
              originBuilt ? 'eigen haven' : 'stadshaven'
            } · €${loadingFeePaid.toLocaleString('nl-NL')} inlaadkosten) voor vertrek naar ${destName}.`
          : `${ship.name} staat in de wachtrij voor een vrije laadplaats in ${originName}${holdSuffix}.`
      );
    }
  }

  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company, ship });
});

app.post('/api/game/event/resolve', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const { eventId, optionId, pirateDefenseSuccess, defendedZones } = req.body || {};
  const ctx = getActiveCompanyContext(userId);
  const idx = ctx.company.activeEvents.findIndex((e) => e.id === eventId);
  if (idx === -1) {
    res.status(404).json({ error: 'Gebeurtenis niet gevonden.' });
    return;
  }

  const evt = ctx.company.activeEvents[idx];
  const ship = ctx.company.ships.find((s) => s.id === evt.shipId);

  if (evt.type === 'pirate_attack') {
    if (pirateDefenseSuccess) {
      const bonus = 12000;
      ctx.company.balance += bonus;
      ctx.company.reputation += 10;
      ctx.company.piratesRepelled += 1;
      appendLog(
        ctx.company,
        'pirate',
        `Piratenaanval op ${evt.shipName} succesvol afgeslagen! (+€${bonus.toLocaleString('nl-NL')} premie & +10 reputatie).`
      );
    } else {
      // Partial guard mitigation if player failed or zones were guarded
      const guardedCount = Array.isArray(defendedZones) ? defendedZones.length : 0;
      const lossRatio = Math.max(0.08, 0.28 - guardedCount * 0.05);
      if (ship?.voyage) {
        const lostContainers = Math.max(1, Math.round(ship.voyage.totalContainers * lossRatio));
        ship.voyage.totalContainers = Math.max(0, ship.voyage.totalContainers - lostContainers);
        ship.voyage.expectedPayout = Math.round(ship.voyage.expectedPayout * (1 - lossRatio));
        ship.hullIntegrity = Math.max(40, ship.hullIntegrity - 12);
        appendLog(
          ctx.company,
          'pirate',
          `Piraten hebben ${lostContainers} containers buitgemaakt op ${evt.shipName}. Versterk uw dekbeveiliging!`
        );
      }
    }
    ctx.company.activeEvents.splice(idx, 1);
    scheduleSave();
    if (ctx.party) broadcastParty(ctx.party.code);
    res.json({ company: ctx.company });
    return;
  }

  // Non-pirate choice event
  const opt = evt.options?.find((o) => o.id === optionId);
  if (!opt) {
    res.status(400).json({ error: 'Ongeldige keuze.' });
    return;
  }

  if (opt.costEur > 0 && ctx.company.balance < opt.costEur) {
    res.status(400).json({ error: 'Onvoldoende saldo voor deze optie.' });
    return;
  }

  ctx.company.balance = Math.max(0, Number((ctx.company.balance - opt.costEur).toFixed(2)));
  ctx.company.reputation = Math.max(0, ctx.company.reputation + opt.reputationDelta);
  if (ship?.voyage) {
    ship.voyage.progress = Math.max(0.05, Math.min(0.98, ship.voyage.progress + opt.progressDelta));
    ship.fuelLiters = Math.max(
      0,
      Math.min(getShipTankCapacity(ship), ship.fuelLiters + opt.fuelDeltaLiters)
    );
  }
  appendLog(ctx.company, 'event', `${evt.shipName}: "${opt.label}" uitgevoerd.`);
  ctx.company.activeEvents.splice(idx, 1);
  scheduleSave();
  if (ctx.party) broadcastParty(ctx.party.code);
  res.json({ company: ctx.company });
});

// Multiplayer Party routes
app.get('/api/party/list', requireAuth, (_req: AuthedRequest, res: Response) => {
  const list: PartySummary[] = Object.values(store.parties).map((p) => ({
    code: p.code,
    name: p.name,
    hostUserId: p.hostUserId,
    hostUsername: p.hostUsername,
    mode: p.mode,
    timeScale: p.timeScale,
    memberCount: Object.keys(p.members).length,
    createdAtMs: p.createdAtMs,
  }));
  res.json({ parties: list });
});

app.post('/api/party/create', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const user = store.users[userId];
  const { name, mode, timeScale } = req.body || {};

  if (store.userPartyMap[userId]) {
    res.status(400).json({ error: 'Verlaat eerst uw huidige party voordat u een nieuwe start.' });
    return;
  }

  const cleanName =
    typeof name === 'string' && name.trim().length >= 2
      ? name.trim().slice(0, 32)
      : `Vloot van ${user.username}`;
  const partyMode: PartyMode = mode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start';
  const scale = 1;
  void timeScale;

  let code = '';
  for (let i = 0; i < 10; i++) {
    const candidate = `ZEE${Math.floor(100 + Math.random() * 900)}`;
    if (!store.parties[candidate]) {
      code = candidate;
      break;
    }
  }
  if (!code) code = `ZEE${Date.now().toString().slice(-4)}`;

  const spSave = store.singleplayer[userId] || createInitialCompanyState(`Rederij ${user.username}`);
  const initialPartyCompany: CompanyState =
    partyMode === 'fresh_start'
      ? createInitialCompanyState(spSave.companyName)
      : JSON.parse(JSON.stringify(spSave));

  initialPartyCompany.lastTickMs = Date.now();
  appendLog(
    initialPartyCompany,
    'party',
    `Party ${code} gestart (${partyMode === 'fresh_start' ? 'Iedereen begint bij nul' : 'Eigen vloot & lading behouden'}).`
  );

  const party: PartyRecord = {
    code,
    name: cleanName,
    hostUserId: userId,
    hostUsername: user.username,
    mode: partyMode,
    timeScale: scale,
    createdAtMs: Date.now(),
    members: {
      [userId]: {
        userId,
        username: user.username,
        color: PLAYER_COLORS[0],
        company: initialPartyCompany,
      },
    },
    chatLogs: [
      {
        id: `chat-${Date.now()}`,
        username: 'Havenmeester',
        message: `${user.username} heeft party ${code} geopend (${partyMode === 'fresh_start' ? 'Nieuwe start voor iedereen' : 'Vloot & lading behouden'}).`,
        timestampMs: Date.now(),
      },
    ],
  };

  store.parties[code] = party;
  store.userPartyMap[userId] = code;
  scheduleSave();

  res.json({ company: initialPartyCompany, party: serializeParty(party) });
});

app.post('/api/party/join', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const user = store.users[userId];
  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
  const party = store.parties[rawCode];

  if (!party) {
    res.status(404).json({ error: 'Party-code niet gevonden.' });
    return;
  }

  if (store.userPartyMap[userId] && store.userPartyMap[userId] !== rawCode) {
    res.status(400).json({ error: 'Verlaat eerst uw huidige party.' });
    return;
  }

  if (!party.members[userId]) {
    const spSave = store.singleplayer[userId] || createInitialCompanyState(`Rederij ${user.username}`);
    const memberCompany: CompanyState =
      party.mode === 'fresh_start'
        ? createInitialCompanyState(spSave.companyName)
        : JSON.parse(JSON.stringify(spSave));

    memberCompany.lastTickMs = Date.now();
    appendLog(
      memberCompany,
      'party',
      `Aangesloten bij party ${party.code} (${party.mode === 'fresh_start' ? 'Start bij nul' : 'Eigen vloot meegenomen'}).`
    );

    const colorIdx = Object.keys(party.members).length % PLAYER_COLORS.length;
    party.members[userId] = {
      userId,
      username: user.username,
      color: PLAYER_COLORS[colorIdx],
      company: memberCompany,
    };
    party.chatLogs.push({
      id: `chat-${Date.now()}`,
      username: 'Havenmeester',
      message: `${user.username} is toegetreden tot de party.`,
      timestampMs: Date.now(),
    });
    store.userPartyMap[userId] = party.code;
  }

  scheduleSave();
  broadcastParty(party.code);
  res.json({ company: party.members[userId].company, party: serializeParty(party) });
});

app.post('/api/party/settings', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const partyCode = store.userPartyMap[userId];
  const party = partyCode ? store.parties[partyCode] : null;
  if (!party) {
    res.status(404).json({ error: 'U zit momenteel niet in een party.' });
    return;
  }
  if (party.hostUserId !== userId) {
    res.status(403).json({ error: 'Alleen de host kan de party-instellingen wijzigen.' });
    return;
  }

  const { mode, timeScale } = req.body || {};
  if (mode === 'fresh_start' || mode === 'keep_fleet') {
    if (mode !== party.mode) {
      party.mode = mode;
      for (const m of Object.values(party.members)) {
        if (mode === 'fresh_start') {
          m.company = createInitialCompanyState(m.company.companyName);
        } else {
          const spSave = store.singleplayer[m.userId] || createInitialCompanyState(m.company.companyName);
          m.company = JSON.parse(JSON.stringify(spSave));
          m.company.lastTickMs = Date.now();
        }
      }
      party.chatLogs.push({
        id: `chat-${Date.now()}`,
        username: 'Havenmeester',
        message: `Host heeft de party-modus gewijzigd naar: ${mode === 'fresh_start' ? 'Iedereen begint bij nul' : 'Eigen vloot & lading behouden'}.`,
        timestampMs: Date.now(),
      });
    }
  }

  void timeScale;
  party.timeScale = 1;

  scheduleSave();
  broadcastParty(party.code);
  res.json({ company: party.members[userId].company, party: serializeParty(party) });
});

app.post('/api/party/leave', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const partyCode = store.userPartyMap[userId];
  const party = partyCode ? store.parties[partyCode] : null;

  if (party && party.members[userId]) {
    if (party.mode === 'keep_fleet') {
      store.singleplayer[userId] = JSON.parse(JSON.stringify(party.members[userId].company));
      store.singleplayer[userId].lastTickMs = Date.now();
    }
    const username = party.members[userId].username;
    delete party.members[userId];
    delete store.userPartyMap[userId];

    const remainingIds = Object.keys(party.members);
    if (remainingIds.length === 0) {
      delete store.parties[party.code];
    } else {
      if (party.hostUserId === userId) {
        party.hostUserId = remainingIds[0];
        party.hostUsername = party.members[remainingIds[0]].username;
      }
      party.chatLogs.push({
        id: `chat-${Date.now()}`,
        username: 'Havenmeester',
        message: `${username} heeft de party verlaten.`,
        timestampMs: Date.now(),
      });
      broadcastParty(party.code);
    }
  } else {
    delete store.userPartyMap[userId];
  }

  scheduleSave();
  const sp = store.singleplayer[userId] || createInitialCompanyState('Mijn Rederij');
  res.json({ company: sp, party: null });
});

app.post('/api/party/chat', requireAuth, (req: AuthedRequest, res: Response) => {
  const userId = req.userId!;
  const partyCode = store.userPartyMap[userId];
  const party = partyCode ? store.parties[partyCode] : null;
  if (!party || !party.members[userId]) {
    res.status(404).json({ error: 'Niet in een party.' });
    return;
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 180) : '';
  if (!message) {
    res.status(400).json({ error: 'Leeg bericht.' });
    return;
  }
  party.chatLogs.push({
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    username: party.members[userId].username,
    message,
    timestampMs: Date.now(),
  });
  if (party.chatLogs.length > 50) {
    party.chatLogs = party.chatLogs.slice(-50);
  }
  scheduleSave();
  broadcastParty(party.code);
  res.json({ ok: true });
});

// WebSocket Setup
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const wsClients = new Map<WebSocket, string>(); // ws -> userId

wss.on('connection', (ws) => {
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
      if (msg.type === 'auth' && typeof msg.token === 'string') {
        const userId = verifyAuthToken(msg.token);
        if (!userId) {
          ws.send(JSON.stringify({ type: 'auth:error', error: 'Ongeldige sessie.' }));
          return;
        }
        wsClients.set(ws, userId);
        const ctx = getActiveCompanyContext(userId);
        if (advanceCompanySimulation(ctx.company, Date.now(), ctx.party?.timeScale)) {
          scheduleSave();
        }
        ws.send(
          JSON.stringify({
            type: 'state:update',
            company: ctx.company,
            party: ctx.party ? serializeParty(ctx.party) : null,
            weatherCells,
            portMarkets,
          })
        );
      }
    } catch {
      // ignore malformed messages
    }
  });

  ws.on('close', () => {
    wsClients.delete(ws);
  });
});

function broadcastParty(partyCode: string) {
  const party = store.parties[partyCode];
  if (!party) return;
  const serialized = serializeParty(party);
  for (const [ws, uid] of wsClients.entries()) {
    if (ws.readyState === WebSocket.OPEN && party.members[uid]) {
      ws.send(
        JSON.stringify({
          type: 'state:update',
          company: party.members[uid].company,
          party: serialized,
          weatherCells,
          portMarkets,
        })
      );
    }
  }
}

// Authoritative 1s Simulation & Weather/Market Loop
let tickCounter = 0;
setInterval(() => {
  const now = Date.now();
  tickCounter += 1;

  // Drift real-time weather systems smoothly
  for (const cell of weatherCells) {
    cell.lon += cell.driftLonPerHour / 60;
    cell.lat += cell.driftLatPerHour / 60;
    if (cell.lon > 180) cell.lon -= 360;
    if (cell.lon < -180) cell.lon += 360;
    if (cell.lat > 62 || cell.lat < -48) {
      cell.driftLatPerHour *= -1;
      cell.lat = Math.max(-48, Math.min(62, cell.lat));
    }
  }

  // Fluctuate bunker fuel market prices every 20 seconds
  if (tickCounter % 20 === 0) {
    portMarkets = portMarkets.map((pm) => {
      const base = getPortById(pm.portId)?.baseFuelPrice ?? 520;
      const delta = Math.round((Math.random() - 0.49) * 26);
      const next = Math.max(Math.round(base * 0.72), Math.min(Math.round(base * 1.45), pm.fuelPricePerTon + delta));
      return {
        portId: pm.portId,
        fuelPricePerTon: next,
        trend: next > pm.fuelPricePerTon ? 'up' : next < pm.fuelPricePerTon ? 'down' : 'stable',
      };
    });
  }

  // Advance connected users & active parties
  const activePartyCodes = new Set<string>();
  let anyChanged = false;

  const marketUpdated = tickCounter % 20 === 0;
  for (const [ws, userId] of wsClients.entries()) {
    if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      wsClients.delete(ws);
      continue;
    }
    if (ws.readyState !== WebSocket.OPEN) continue;
    const ctx = getActiveCompanyContext(userId);
    const changed = advanceCompanySimulation(ctx.company, now, ctx.party?.timeScale);
    if (changed) anyChanged = true;

    if (ctx.party) {
      activePartyCodes.add(ctx.party.code);
    } else {
      const hasActiveWork = ctx.company.ships.some(
        (s) => Boolean(s.voyage) || Boolean(s.refuelDivert) || s.activity !== 'idle'
      );
      if (changed || hasActiveWork || marketUpdated || tickCounter % 10 === 0) {
        ws.send(
          JSON.stringify({
            type: 'state:update',
            company: ctx.company,
            party: null,
            weatherCells,
            portMarkets,
          })
        );
      }
    }
  }

  for (const code of activePartyCodes) {
    const party = store.parties[code];
    if (!party) continue;
    // Also advance party members who might momentarily be reconnecting
    for (const m of Object.values(party.members)) {
      if (advanceCompanySimulation(m.company, now, party.timeScale)) {
        anyChanged = true;
      }
    }
    broadcastParty(code);
  }

  // Advance offline singleplayer & inactive party companies every 10 seconds so ships keep sailing on disk
  if (tickCounter % 10 === 0) {
    for (const [uid, spCompany] of Object.entries(store.singleplayer)) {
      if (!store.userPartyMap[uid] && advanceCompanySimulation(spCompany, now, spCompany.timeScale)) {
        anyChanged = true;
      }
    }
    for (const [code, party] of Object.entries(store.parties)) {
      if (activePartyCodes.has(code)) continue;
      for (const m of Object.values(party.members)) {
        if (advanceCompanySimulation(m.company, now, party.timeScale)) {
          anyChanged = true;
        }
      }
    }
  }

  if (anyChanged || tickCounter % 15 === 0) {
    scheduleSave();
  }
}, 1000);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Vrachtline server actief op http://0.0.0.0:${PORT}`);
  });
}

startServer();
