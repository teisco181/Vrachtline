import {
  ActiveMaritimeEvent,
  canPortHandleShip,
  canStationServeSize,
  CompanyState,
  computePortCargoFees,
  computePortOccupancy,
  computeStationWorkHours,
  computeVoyagePlan,
  createBuiltPort,
  createInitialCompanyState,
  createStarterShip,
  DEPTH_SPECS,
  findNearestRefuelStation,
  generateCargoOffers,
  getAllPorts,
  getContainerSlotsBatchCost,
  getCraneBuyCost,
  getFleetSizeCounts,
  getPortBuildCost,
  getPortById,
  getPortUpgradeCost,
  getRefuelPricePerLiter,
  getRefuelStationById,
  getRequiredDepthForSize,
  getRequiredPortStaff,
  getShipMaxContainers,
  getShipSellValue,
  getShipSizeLabel,
  getShipTankCapacity,
  getShipTotalGuards,
  getStationBuyCost,
  getStationUpgradeCost,
  getUpgradeCost,
  hasFreeStandplaats,
  haversineNm,
  INITIAL_WEATHER_CELLS,
  interpolateShipPosition,
  OWNED_REFUEL_PRICE_PER_LITER,
  PartyFullState,
  PartyMode,
  PartySummary,
  PLAYER_COLORS,
  PlayerShip,
  PORT_TIER_SPECS,
  PortCity,
  PortMarket,
  PORTS,
  PortStation,
  PortTier,
  PUBLIC_PORT_CRANES,
  SHIP_CLASSES,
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
  WeatherCell,
} from '../shared/maritime';

const STORAGE_KEY = 'vrachtline_static_store_v1';

interface LocalUser {
  id: string;
  username: string;
  usernameLower: string;
  password: string;
  company: CompanyState;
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

interface LocalStore {
  users: Record<string, LocalUser>;
  parties: Record<string, LocalParty>;
  userPartyMap: Record<string, string>;
  weatherCells: WeatherCell[];
}

const LEVEL_ORDER: Record<PortTier, number> = {
  small: 1,
  medium: 2,
  large: 3,
};

function loadStore(): LocalStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalStore;
      return {
        users: parsed.users || {},
        parties: parsed.parties || {},
        userPartyMap: parsed.userPartyMap || {},
        weatherCells:
          Array.isArray(parsed.weatherCells) && parsed.weatherCells.length > 0
            ? parsed.weatherCells
            : structuredClone(INITIAL_WEATHER_CELLS),
      };
    }
  } catch {
    // ignore corrupted local storage
  }
  return {
    users: {},
    parties: {},
    userPartyMap: {},
    weatherCells: structuredClone(INITIAL_WEATHER_CELLS),
  };
}

function saveStore(store: LocalStore) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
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

function tryAllocateBerthForShip(company: CompanyState, ship: PlayerShip): boolean {
  if (!ship.currentPortId) return false;
  const builtPort = company.ports[ship.currentPortId];
  if (!builtPort) {
    const city = getPortById(ship.currentPortId, company.customPorts);
    if (!city) return false;
    const containers = ship.pendingVoyage?.totalContainers || 1;
    ship.assignedStationId = '__public__';
    ship.activity = ship.activity === 'queued_load' ? 'loading' : 'unloading';
    ship.activityProgress = 0;
    ship.activityDurationHours = computeStationWorkHours(containers, PUBLIC_PORT_CRANES);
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
  ship.activity = ship.activity === 'queued_load' ? 'loading' : 'unloading';
  ship.activityProgress = 0;
  ship.activityDurationHours = computeStationWorkHours(containers, chosen.cranes);
  return true;
}

function triggerLongVoyageEvent(company: CompanyState, ship: PlayerShip) {
  if (!ship.voyage) return;
  const origin = getPortById(ship.voyage.originPortId, company.customPorts);
  const dest = getPortById(ship.voyage.destinationPortId, company.customPorts);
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

function advanceCompany(company: CompanyState, nowMs: number, overrideTimeScale?: number): boolean {
  const dtSeconds = Math.max(0, Math.min(3600 * 12, (nowMs - (company.lastTickMs || nowMs)) / 1000));
  company.lastTickMs = nowMs;
  if (dtSeconds <= 0) return false;

  const scale = overrideTimeScale ?? company.timeScale;
  const elapsedSimHours = (dtSeconds * scale) / 3600;
  let changed = false;

  for (const ship of company.ships) {
    if (ship.activity === 'queued_unload' || ship.activity === 'queued_load') {
      if (tryAllocateBerthForShip(company, ship)) changed = true;
    }
  }

  for (const ship of company.ships) {
    if (ship.activity === 'loading' || ship.activity === 'unloading') {
      const workHours = Math.max(1 / 60, ship.activityDurationHours || 1 / 60);
      ship.activityProgress = Math.min(1, ship.activityProgress + elapsedSimHours / workHours);
      changed = true;

      if (ship.activityProgress >= 1) {
        if (ship.activity === 'loading' && ship.pendingVoyage) {
          const v = ship.pendingVoyage;
          const originName = getPortById(v.originPortId, company.customPorts)?.name || 'Haven';
          const destName =
            getPortById(v.destinationPortId, company.customPorts)?.name || 'Bestemming';
          ship.voyage = { ...v, startedAtMs: nowMs };
          ship.pendingVoyage = null;
          ship.currentPortId = null;
          ship.activity = 'idle';
          ship.activityProgress = 0;
          ship.activityDurationHours = 0;
          ship.assignedStationId = null;
          appendLog(
            company,
            'voyage',
            `${ship.name} geladen en vertrokken van ${originName} naar ${destName} (${v.totalContainers} containers, ${v.durationHours}u).`
          );
        } else if (ship.activity === 'unloading') {
          const pv = ship.pendingVoyage;
          const destId = ship.currentPortId || '';
          const destPort = getPortById(destId, company.customPorts);
          const isOwnDest = Boolean(company.ports[destId]);
          const containers = pv?.totalContainers ?? 0;
          const fees = computePortCargoFees(destId, containers, isOwnDest, company.customPorts);
          const netRevenue = pv ? Math.max(0, pv.expectedPayout - fees.unloadingFee) : 0;

          if (pv) {
            company.balance += netRevenue;
            company.totalEarnings += netRevenue;
            company.totalContainersDelivered += containers;
            company.reputation += Math.max(2, Math.round(pv.durationHours * 1.2));
            ship.totalVoyages += 1;
            ship.totalProfit += netRevenue;
            appendLog(
              company,
              'voyage',
              `${ship.name} ontladen in ${destPort?.name || 'haven'} (${
                isOwnDest ? 'eigen haven' : 'stadshaven'
              } · €${fees.unloadingFee.toLocaleString('nl-NL')} ontlaadkosten -> +€${netRevenue.toLocaleString('nl-NL')} netto, ${containers} containers).`
            );
          }

          ship.pendingVoyage = null;
          ship.activity = 'idle';
          ship.activityProgress = 0;
          ship.activityDurationHours = 0;
          ship.assignedStationId = null;
        }
      }
    }
  }

  for (const ship of company.ships) {
    if (ship.activity === 'queued_unload' || ship.activity === 'queued_load') {
      if (tryAllocateBerthForShip(company, ship)) changed = true;
    }
  }

  for (const ship of company.ships) {
    if (ship.refuelDivert) {
      const divertDelta = elapsedSimHours / Math.max(0.1, ship.refuelDivert.durationHours);
      ship.refuelDivert.progress = Math.min(1, ship.refuelDivert.progress + divertDelta);
      changed = true;

      if (ship.refuelDivert.progress >= 1) {
        const stationId = ship.refuelDivert.stationId;
        const stationName = ship.refuelDivert.stationName;
        const maxTank = getShipTankCapacity(ship);
        const pricePerLiter = getRefuelPricePerLiter(stationId, company.ownedRefuelStations);
        const isOwned = Boolean(company.ownedRefuelStations[stationId]);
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

    const progressDelta = elapsedSimHours / ship.voyage.durationHours;
    let nextProgress = ship.voyage.progress + progressDelta;
    if (hasPirateAlert && nextProgress > 0.92) nextProgress = 0.92;

    const actualDelta = Math.max(0, nextProgress - ship.voyage.progress);
    if (actualDelta > 0) {
      const fuelStep = ship.voyage.estimatedFuelLiters * actualDelta;
      ship.fuelLiters = Math.max(0, Number((ship.fuelLiters - fuelStep).toFixed(2)));
      ship.voyage.fuelConsumedLiters = Number(
        (ship.voyage.fuelConsumedLiters + fuelStep).toFixed(2)
      );
      ship.voyage.progress = Math.min(1, nextProgress);
      changed = true;
    }

    if (ship.fuelLiters <= 0 && ship.voyage.progress < 0.99 && !hasPirateAlert) {
      const pos = interpolateShipPosition(ship.voyage.waypoints, ship.voyage.progress);
      const nearest = findNearestRefuelStation(pos.lon, pos.lat, company.ownedRefuelStations);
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
      ship.currentPortId = ship.voyage.destinationPortId;
      ship.pendingVoyage = ship.voyage;
      ship.voyage = null;
      ship.activity = 'queued_unload';
      ship.activityProgress = 0;
      ship.activityDurationHours = 0;
      ship.assignedStationId = null;
      tryAllocateBerthForShip(company, ship);
      changed = true;
    }
  }

  return changed;
}

function serializeLocalParty(store: LocalStore, party: LocalParty): PartyFullState {
  const members = Object.values(store.users)
    .filter((u) => store.userPartyMap[u.id] === party.code)
    .map((u, idx) => {
      const shipsValue = u.company.ships.reduce((s, sh) => s + getShipSellValue(sh), 0);
      return {
        userId: u.id,
        username: u.username,
        companyName: u.company.companyName,
        color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
        balance: Math.round(u.company.balance),
        netWorth: Math.round(u.company.balance + shipsValue),
        shipCount: u.company.ships.length,
        totalContainersDelivered: u.company.totalContainersDelivered,
        ships: u.company.ships.map((s) => {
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
          const p =
            getPortById(s.currentPortId || 'rotterdam', u.company.customPorts) ||
            getPortById('rotterdam')!;
          return {
            id: s.id,
            name: s.name,
            classId: s.classId,
            currentPortId: s.currentPortId,
            lon: p.lon,
            lat: p.lat,
            headingDeg: 0,
            inVoyage: false,
            destinationPortId: null,
            progress: 0,
          };
        }),
      };
    });

  return {
    code: party.code,
    name: party.name,
    hostUserId: party.hostUserId,
    hostUsername: party.hostUsername,
    mode: party.mode,
    timeScale: party.timeScale,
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
    store.users[userId] = {
      id: userId,
      username: cleanUser,
      usernameLower,
      password: payload.password,
      company,
    };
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

export function tickLocalSimulation(userId: string) {
  const store = loadStore();
  const user = store.users[userId];
  if (!user) return null;

  const partyCode = store.userPartyMap[userId];
  const party = partyCode ? store.parties[partyCode] : undefined;
  advanceCompany(user.company, Date.now(), party?.timeScale);

  // Subtle weather drift
  for (const wx of store.weatherCells) {
    wx.lon += wx.driftLonPerHour / 3600;
    wx.lat += wx.driftLatPerHour / 3600;
    if (wx.lon > 180) wx.lon = -180;
    if (wx.lon < -180) wx.lon = 180;
    if (wx.lat > 72 || wx.lat < -55) wx.driftLatPerHour *= -1;
  }

  saveStore(store);
  return {
    company: user.company,
    party: party ? serializeLocalParty(store, party) : null,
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

  const fail = (status: number, error: string) => ({ ok: false, status, data: { error } });
  const ok = (extra: Record<string, any> = {}) => {
    saveStore(store);
    return {
      ok: true,
      status: 200,
      data: {
        company,
        party: party ? serializeLocalParty(store, party) : null,
        ...extra,
      },
    };
  };

  if (url === '/api/game/speed') {
    const allowed = [1, 60, 600, 1800];
    const timeScale = Number(body.timeScale);
    if (!allowed.includes(timeScale)) return fail(400, 'Ongeldige simulatiesnelheid.');
    if (party) {
      if (party.hostUserId !== userId) {
        return fail(403, 'Alleen de party-host kan de snelheid aanpassen.');
      }
      party.timeScale = timeScale;
    } else {
      company.timeScale = timeScale;
    }
    return ok();
  }

  if (url === '/api/game/port/build') {
    const city = getPortById(typeof body.portId === 'string' ? body.portId : '');
    if (!city) return fail(400, 'Ongeldige stad gekozen.');
    const chosenTier: PortTier =
      body.tier === 'medium' || body.tier === 'large' ? body.tier : 'small';
    if (company.ports[city.id]) return fail(400, `U heeft al een haven in ${city.name}.`);
    const cost = getPortBuildCost(city.id, chosenTier);
    if (company.balance < cost) {
      return fail(400, `Onvoldoende saldo (€${cost.toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= cost;
    company.ports[city.id] = createBuiltPort(city.id, chosenTier);
    appendLog(
      company,
      'purchase',
      `${PORT_TIER_SPECS[chosenTier].label} gebouwd in ${city.name} (-€${cost.toLocaleString('nl-NL')}).`
    );
    return ok();
  }

  if (url === '/api/game/port/custom/build') {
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
    const chosenTier: PortTier =
      body.tier === 'medium' || body.tier === 'large' ? body.tier : 'small';
    if (company.customPorts.length >= 24) {
      return fail(400, 'Maximaal 24 eigen kusthavens bereikt.');
    }
    const tooClose = getAllPorts(company.customPorts).find(
      (p) => haversineNm(numLon, numLat, p.lon, p.lat) < 35
    );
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
    appendLog(
      company,
      'purchase',
      `Eigen kusthaven gebouwd: ${cleanName} (${PORT_TIER_SPECS[chosenTier].label} · -€${cost.toLocaleString('nl-NL')}).`
    );
    return ok({ customPort: newCity });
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
      return fail(400, 'Ongeldig type standplaats gekozen.');
    }
    const spec = STANDPLAATS_SPECS[size as ShipSizeCategory];
    if (company.balance < spec.cost) {
      return fail(400, `Onvoldoende saldo (€${spec.cost.toLocaleString('nl-NL')} nodig).`);
    }
    company.balance -= spec.cost;
    company.standplaatsen[size as ShipSizeCategory] += 1;
    appendLog(company, 'purchase', `Nieuwe ${spec.label.toLowerCase()} gekocht.`);
    return ok();
  }

  if (url === '/api/game/ship/buy') {
    const classId = body.classId;
    if (typeof classId !== 'string' || !(classId in SHIP_CLASSES)) {
      return fail(400, 'Ongeldig scheepstype.');
    }
    const targetPort = getPortById(
      typeof body.portId === 'string' ? body.portId : 'rotterdam',
      company.customPorts
    );
    if (!targetPort) return fail(400, 'Ongeldige haven gekozen.');
    const spec = SHIP_CLASSES[classId as ShipClassId];
    const size = shipClassToSize(spec.id);
    if (!hasFreeStandplaats(company, spec.id)) {
      return fail(400, `Geen vrije ${STANDPLAATS_SPECS[size].label.toLowerCase()} beschikbaar.`);
    }
    const builtPort = company.ports[targetPort.id];
    if (!builtPort) return fail(400, `U heeft nog geen haven gebouwd in ${targetPort.name}.`);
    if (!canPortHandleShip(builtPort, spec.id)) {
      return fail(400, `${targetPort.name} is te klein voor een ${spec.name}.`);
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
      fuelLiters: spec.fuelCapacityLiters,
    };
    company.balance -= spec.price;
    company.ships.push(newShip);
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
    const sellValue = getShipSellValue(ship);
    company.ships.splice(idx, 1);
    company.balance += sellValue;
    appendLog(company, 'purchase', `${ship.name} verkocht voor €${sellValue.toLocaleString('nl-NL')}.`);
    return ok();
  }

  if (url === '/api/game/ship/upgrade') {
    const validUpgrades: UpgradeType[] = ['containers', 'engine', 'speed', 'security'];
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

    const typedUpgrade = body.upgradeType as Exclude<UpgradeType, 'containers'>;
    if (ship.upgrades[typedUpgrade] >= spec.maxUpgradeLevel) {
      return fail(400, 'Maximaal upgrade-level bereikt.');
    }
    const cost = getUpgradeCost(ship, typedUpgrade);
    if (company.balance < cost) return fail(400, 'Onvoldoende saldo voor deze upgrade.');
    company.balance -= cost;
    ship.upgrades[typedUpgrade] += 1;
    if (typedUpgrade === 'security') ship.securityZones.bridge += 2;
    appendLog(company, 'purchase', `${ship.name} geüpgraded (${typedUpgrade}).`);
    return ok({ ship });
  }

  if (url === '/api/game/ship/refuel') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || ship.voyage) {
      return fail(400, 'Schip moet aangemeerd liggen in een haven om te tanken.');
    }
    const maxCap = getShipTankCapacity(ship);
    const spaceLeft = Math.max(0, maxCap - ship.fuelLiters);
    if (spaceLeft <= 0.05) return fail(400, 'Brandstoftank is al vol.');
    const pricePerLiter = getRefuelPricePerLiter(ship.currentPortId, company.ownedRefuelStations);
    const cost = Number((spaceLeft * pricePerLiter).toFixed(2));
    if (company.balance < cost) return fail(400, `Onvoldoende saldo (€${cost.toFixed(2)} nodig).`);
    company.balance = Number((company.balance - cost).toFixed(2));
    ship.fuelLiters = maxCap;
    appendLog(company, 'purchase', `${ship.name} volgetankt (€${cost.toFixed(2)}).`);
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

  if (url === '/api/game/voyage/start') {
    const ship = company.ships.find((s) => s.id === body.shipId);
    if (!ship || !ship.currentPortId || ship.voyage || ship.refuelDivert || ship.activity !== 'idle') {
      return fail(400, 'Schip is momenteel onderweg of bezet met laden/ontladen.');
    }
    const destinationPortId = body.destinationPortId;
    if (
      typeof destinationPortId !== 'string' ||
      !getPortById(destinationPortId, company.customPorts)
    ) {
      return fail(400, 'Ongeldige bestemmingshaven.');
    }
    if (destinationPortId === ship.currentPortId) {
      return fail(400, 'Kies een andere bestemmingshaven.');
    }

    const originBuilt = company.ports[ship.currentPortId];
    const destBuilt = company.ports[destinationPortId];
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
      company.customPorts
    );
    if (!plan.withinShipRange) {
      return fail(400, `Deze route (${plan.durationHours}u) overschrijdt het bereik van dit schip.`);
    }
    if (ship.fuelLiters <= 0) {
      return fail(400, 'Brandstof is op (0 L)! Tank eerst bij het Refuel Station.');
    }

    const offers = generateCargoOffers(ship.currentPortId, destinationPortId, plan.distanceNm);
    const offerIds: string[] = Array.isArray(body.selectedOfferIds) ? body.selectedOfferIds : [];
    const chosenOffers = offers.filter((o) => offerIds.includes(o.id));
    if (chosenOffers.length === 0) {
      return fail(400, 'Selecteer minimaal één vrachtcontract om te vertrekken.');
    }

    let remainingCap = getShipMaxContainers(ship);
    const cargoBatches = [];
    let totalContainers = 0;
    let expectedPayout = 0;
    for (const offer of chosenOffers) {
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

    const originFees = computePortCargoFees(
      ship.currentPortId,
      totalContainers,
      Boolean(originBuilt),
      company.customPorts
    );
    if (company.balance < originFees.loadingFee) {
      return fail(
        400,
        `Onvoldoende saldo voor inlaadkosten (€${originFees.loadingFee.toLocaleString('nl-NL')} nodig).`
      );
    }
    company.balance -= originFees.loadingFee;
    ship.pendingVoyage = {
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
      loadingFeePaid: originFees.loadingFee,
      eventChecked: false,
      eventTriggered: false,
    };
    ship.activity = 'queued_load';
    ship.activityProgress = 0;
    ship.activityDurationHours = 0;
    ship.assignedStationId = null;
    tryAllocateBerthForShip(company, ship);
    appendLog(company, 'voyage', `${ship.name} bereidt vertrek voor (${totalContainers} containers).`);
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
    company.balance -= opt.costEur;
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
      timeScale: Number(body.timeScale) || 60,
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
    if ([1, 60, 600, 1800].includes(Number(body.timeScale))) party.timeScale = Number(body.timeScale);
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

  return fail(404, 'Actie niet ondersteund.');
}
