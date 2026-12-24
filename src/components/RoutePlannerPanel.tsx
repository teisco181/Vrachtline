import React, { useEffect, useMemo, useRef, useState } from 'react';
import oilRigIconUrl from '../assets/oil_rig_icon.svg';
import {
  AlertTriangle,
  Anchor,
  Box,
  Building2,
  Clock,
  Fuel,
  Navigation,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import {
  ActiveMaritimeEvent,
  BuiltPort,
  canPortHandleShip,
  CargoOffer,
  computePortCargoFees,
  computePortOccupancy,
  computeVoyagePlan,
  DEPTH_SPECS,
  formatDurationDays,
  formatDurationHours,
  formatEur,
  formatEurDecimal,
  FuelStation,
  generateCargoOffers,
  getAllFuelStations,
  getAllOilRigs,
  getAllPorts,
  getFoodSupplyOffers,
  getLocationById,
  getOilTradeOffers,
  getPortLigplaatsCounts,
  getPortLigplaatsen,
  getRemainingRigFoodQuota,
  getRequiredDepthForSize,
  getShipFreeCargo,
  getShipFuelPerKm,
  getShipMaxContainers,
  getShipSpeedKnots,
  getShipTankCapacity,
  getShipUsedCargo,
  hasFreeLigplaatsAtPort,
  isShipParkedInStation,
  MAP_REFUEL_PRICE_PER_LITER,
  NM_TO_KM,
  OIL_RIG_FOOD_MAX_CONTAINERS,
  OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER,
  OilRig,
  OWNED_REFUEL_PRICE_PER_LITER,
  PlayerShip,
  PORT_FUEL_STATION_UPGRADE_COST,
  PORT_TIER_SPECS,
  PortCity,
  PortMarket,
  PUBLIC_PORT_CRANES,
  RigFoodTrackerEntry,
  SHIP_CLASSES,
  SMALL_PORT_CRANES,
  shipClassToSize,
  STANDPLAATS_SPECS,
} from '../shared/maritime';
import { getGameDayKey, getGameDayNumber, TRADE_GOODS } from '../shared/dailyMarket';

interface RoutePlannerPanelProps {
  ship: PlayerShip | undefined;
  allShips: PlayerShip[];
  balance: number;
  simElapsedHours: number;
  builtPorts: Record<string, BuiltPort>;
  customPorts: PortCity[];
  customRigs: OilRig[];
  customFuelStations: FuelStation[];
  rigFoodTracker: Record<string, RigFoodTrackerEntry>;
  portMarkets: PortMarket[];
  activeEvents: ActiveMaritimeEvent[];
  selectedPortId: string | null;
  onPreviewWaypoints: (waypoints: [number, number][] | null) => void;
  onRefuel: (shipId: string) => Promise<void>;
  onStartVoyage: (
    shipId: string,
    destinationPortId: string,
    selectedOfferIds: string[],
    afterUnloadAction: 'ligplaats' | 'stay_station'
  ) => Promise<void>;
  onMoveShipToLigplaats: (shipId: string) => Promise<void>;
  onOpenUpgrade: (shipId: string) => void;
  onOpenPortManager: (portId?: string, section?: 'ports' | 'standplaatsen') => void;
  onStartCoastalBuild: () => void;
  onStartRigBuild: () => void;
  onStartFuelBuild: () => void;
  onOpenEvent: (event: ActiveMaritimeEvent) => void;
  onOpenDailyMarket?: () => void;
}

export function RoutePlannerPanel({
  ship,
  allShips,
  balance,
  simElapsedHours,
  builtPorts,
  customPorts,
  customRigs,
  customFuelStations,
  rigFoodTracker,
  activeEvents,
  selectedPortId,
  onPreviewWaypoints,
  onRefuel,
  onStartVoyage,
  onMoveShipToLigplaats,
  onOpenUpgrade,
  onOpenPortManager,
  onStartCoastalBuild,
  onOpenEvent,
  onOpenDailyMarket,
}: RoutePlannerPanelProps) {
  const [destPortId, setDestPortId] = useState<string>('');
  const [selectedOfferIds, setSelectedOfferIds] = useState<string[]>([]);
  const [afterUnloadAction, setAfterUnloadAction] = useState<'ligplaats' | 'stay_station'>('ligplaats');
  const [busy, setBusy] = useState(false);

  const allPorts = useMemo(() => getAllPorts(customPorts), [customPorts]);
  const allRigs = useMemo(() => getAllOilRigs(customRigs), [customRigs]);
  const allFuelStations = useMemo(
    () => getAllFuelStations(customFuelStations),
    [customFuelStations]
  );

  const isKnownLocation = (id: string | null | undefined) =>
    Boolean(getLocationById(id, customPorts, customRigs, customFuelStations));

  const lastSyncedMapPortRef = useRef<string | null>(null);
  const lastRouteOfferKeyRef = useRef<string>('');

  // Sync destination ONLY when the user clicks a different port/rig/fuel station on the map
  // (never on periodic WebSocket updates that create a new `ship` object reference)
  useEffect(() => {
    if (!selectedPortId || selectedPortId === lastSyncedMapPortRef.current) return;
    lastSyncedMapPortRef.current = selectedPortId;
    if (
      ship &&
      !ship.voyage &&
      ship.activity === 'idle' &&
      selectedPortId !== ship.currentPortId &&
      isKnownLocation(selectedPortId)
    ) {
      setDestPortId(selectedPortId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPortId, ship?.currentPortId, ship?.activity, Boolean(ship?.voyage), customPorts, customRigs, customFuelStations]);

  // Ensure destPortId is valid and differs from origin
  useEffect(() => {
    const originId = ship?.currentPortId;
    const valid = Boolean(destPortId) && destPortId !== originId && isKnownLocation(destPortId);
    if (!valid) {
      const alt =
        allPorts.find((p) => p.id !== originId && builtPorts[p.id]) ||
        allPorts.find((p) => p.id !== originId) ||
        allRigs.find((r) => r.id !== originId) ||
        allFuelStations.find((f) => f.id !== originId);
      const nextId = alt ? alt.id : '';
      if (nextId !== destPortId) {
        setDestPortId(nextId);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ship?.currentPortId, destPortId, builtPorts, allPorts, allRigs, allFuelStations]);

  const plan = useMemo(() => {
    if (!ship || !ship.currentPortId || ship.voyage || ship.activity !== 'idle' || !destPortId)
      return null;
    if (destPortId === ship.currentPortId) return null;
    return computeVoyagePlan(
      ship.currentPortId,
      destPortId,
      ship,
      [],
      customPorts,
      customRigs,
      customFuelStations
    );
  }, [ship, destPortId, customPorts, customRigs, customFuelStations]);

  const previewKey = useMemo(() => {
    if (!plan || plan.waypoints.length === 0) return '';
    return plan.waypoints.map(([lon, lat]) => `${lon.toFixed(3)},${lat.toFixed(3)}`).join('|');
  }, [plan]);

  // Push preview route onto 2D map only when waypoints actually change
  useEffect(() => {
    onPreviewWaypoints(plan && plan.waypoints.length > 0 ? plan.waypoints : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, onPreviewWaypoints]);

  const originLoc = useMemo(
    () =>
      ship?.currentPortId
        ? getLocationById(ship.currentPortId, customPorts, customRigs, customFuelStations)
        : undefined,
    [ship?.currentPortId, customPorts, customRigs, customFuelStations]
  );

  const destLoc = useMemo(
    () =>
      destPortId
        ? getLocationById(destPortId, customPorts, customRigs, customFuelStations)
        : undefined,
    [destPortId, customPorts, customRigs, customFuelStations]
  );

  const foodQuota = useMemo(() => {
    if (destLoc?.rig && !destLoc.rig.isCustom) {
      return getRemainingRigFoodQuota(destLoc.rig.id, rigFoodTracker);
    }
    return null;
  }, [destLoc, rigFoodTracker]);

  const routeMode = useMemo(() => {
    if (!originLoc || !destLoc) return 'none' as const;
    if (originLoc.kind === 'fuel' || destLoc.kind === 'fuel') return 'fuel_trip' as const;
    if (destLoc.rig?.isCustom) return 'to_own_rig' as const;
    if (destLoc.rig && !destLoc.rig.isCustom) return 'to_public_rig' as const;
    if (originLoc.rig?.isCustom && destLoc.kind === 'port') return 'from_own_rig' as const;
    if (originLoc.rig && !originLoc.rig.isCustom) return 'from_public_rig' as const;
    return 'port_to_port' as const;
  }, [originLoc, destLoc]);

  const planDistanceNm = plan?.distanceNm ?? 0;

  const gameDay = getGameDayNumber(simElapsedHours);
  const gameDayKey = getGameDayKey(gameDay);

  const offers: CargoOffer[] = useMemo(() => {
    if (!ship?.currentPortId || planDistanceNm <= 0 || !originLoc || !destLoc) return [];
    if (routeMode === 'to_public_rig' && originLoc.kind === 'port' && destLoc.rig) {
      const rem = foodQuota?.remaining ?? OIL_RIG_FOOD_MAX_CONTAINERS;
      return getFoodSupplyOffers(originLoc.id, destLoc.rig, planDistanceNm, rem);
    }
    if (routeMode === 'from_own_rig' && originLoc.rig) {
      return getOilTradeOffers(originLoc.rig, destLoc.id, planDistanceNm);
    }
    if (routeMode === 'port_to_port') {
      return generateCargoOffers(ship.currentPortId, destPortId, planDistanceNm, gameDayKey);
    }
    return [];
  }, [ship?.currentPortId, destPortId, planDistanceNm, originLoc, destLoc, routeMode, foodQuota, gameDayKey]);

  const routeOfferKey = `${ship?.currentPortId || ''}|${destPortId}|${routeMode}|${gameDayKey}|${offers.map((o) => o.id).join(',')}`;

  // Clear offer selection when changing routes so hold cargo is never accidentally blocked
  useEffect(() => {
    if (lastRouteOfferKeyRef.current === routeOfferKey) return;
    lastRouteOfferKeyRef.current = routeOfferKey;
    setSelectedOfferIds([]);
  }, [routeOfferKey, offers]);

  if (!ship) {
    return (
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
        Selecteer een vrachtschip om een route te plannen.
      </div>
    );
  }

  const spec = SHIP_CLASSES[ship.classId];
  const maxContainers = getShipMaxContainers(ship);
  const maxTank = getShipTankCapacity(ship);
  const shipEvent = activeEvents.find((e) => e.shipId === ship.id);

  // Loading / Unloading / Queued view
  if (!ship.voyage && ship.activity !== 'idle') {
    const loc = ship.currentPortId
      ? getLocationById(ship.currentPortId, customPorts, customRigs, customFuelStations)
      : undefined;
    const builtHere = loc?.kind === 'port' ? builtPorts[loc.id] : undefined;
    const assignedStation = builtHere?.stations?.find((st) => st.id === ship.assignedStationId);
    const activeCranes = loc?.rig
      ? 6
      : builtHere
        ? assignedStation?.cranes || 1
        : loc?.port?.isSmallPort
          ? SMALL_PORT_CRANES
          : PUBLIC_PORT_CRANES;
    const pct = Math.round(ship.activityProgress * 100);
    const isQueued = ship.activity === 'queued_load' || ship.activity === 'queued_unload';
    const isLoad = ship.activity === 'queued_load' || ship.activity === 'loading';
    const remMinutes = Math.max(
      1,
      Math.ceil((1 - ship.activityProgress) * (ship.activityDurationHours || 1 / 60) * 60)
    );
    const totalMinutes = Math.max(1, Math.round((ship.activityDurationHours || 1 / 60) * 60));

    return (
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border-2 border-amber-300/60 dark:border-amber-500/30 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">{ship.name}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {spec.name} ·{' '}
              {loc?.rig
                ? `Boorplatform ${loc.name}`
                : loc?.port?.isSmallPort
                  ? `Kleine haven ${loc.name}`
                  : `${builtHere ? 'Eigen haven' : 'Stadshaven'} ${loc?.name || ''}`}
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-amber-400/20 text-xs font-mono text-amber-700 dark:text-amber-300 font-bold tabular-nums">
            {isQueued ? 'Wachtrij' : `${pct}% · ${remMinutes}m`}
          </span>
        </div>

        <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
          {ship.activity === 'queued_load' &&
            'Wacht op een vrij compatibel laadstation (en voldoende havendiepte)...'}
          {ship.activity === 'loading' &&
            `Laden van ${ship.pendingVoyage?.totalContainers || 0} containers (${activeCranes} ${
              activeCranes === 1 ? 'kraan' : 'kranen'
            } · totaal ${totalMinutes} min).`}
          {ship.activity === 'queued_unload' &&
            'Aangekomen! Wacht op een vrij compatibel losstation om te ontladen...'}
          {ship.activity === 'unloading' &&
            `Ontladen van ${ship.pendingVoyage?.totalContainers || 0} containers (${activeCranes} ${
              activeCranes === 1 ? 'kraan' : 'kranen'
            } · totaal ${totalMinutes} min).`}
        </div>

        {!isQueued && (
          <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden p-0.5">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                isLoad ? 'bg-amber-400' : 'bg-emerald-400'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        )}

        {loc?.kind === 'port' && (
          <button
            type="button"
            onClick={() => onOpenPortManager(loc.id)}
            className="w-full py-2 px-3 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 border-b-2 border-slate-300 dark:border-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100 rounded-xl transition-all active:translate-y-[1px] cursor-pointer"
          >
            Stations, Diepte &amp; Kranen Bekijken
          </button>
        )}
      </div>
    );
  }

  // At sea view
  if (ship.voyage) {
    const origin = getLocationById(
      ship.voyage.originPortId,
      customPorts,
      customRigs,
      customFuelStations
    );
    const dest = getLocationById(
      ship.voyage.destinationPortId,
      customPorts,
      customRigs,
      customFuelStations
    );
    const pct = Math.round(ship.voyage.progress * 100);
    const remHours = ship.voyage.durationHours * (1 - ship.voyage.progress);

    return (
      <div className="space-y-4">
        <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border-2 border-sky-300/60 dark:border-sky-500/30 space-y-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">{ship.name}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {spec.name} · {maxContainers} TEU capaciteit
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-xl bg-sky-500/15 text-xs font-mono text-sky-700 dark:text-sky-300 font-bold tabular-nums">
              {pct}%
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
              <span className="font-medium">{origin?.name}</span>
              <span className="text-sky-500 font-bold">→</span>
              <span className="font-bold text-slate-900 dark:text-white">{dest?.name}</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden p-0.5">
              <div
                className="h-full rounded-full bg-sky-500 dark:bg-sky-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Resterend: {formatDurationHours(remHours)}</span>
              <span>Totale duur: {formatDurationHours(ship.voyage.durationHours)}</span>
            </div>
          </div>

          <div className="pt-2.5 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-3 gap-2 text-xs tabular-nums">
            <div className="p-2 rounded-xl bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Lading</span>
              <div className="text-slate-900 dark:text-white font-bold mt-0.5">
                {ship.voyage.totalContainers}/{maxContainers}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Opbrengst</span>
              <div className="text-emerald-600 dark:text-emerald-400 font-bold font-mono mt-0.5">
                {formatEur(ship.voyage.expectedPayout)}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Tank</span>
              <div className="text-slate-900 dark:text-white font-bold font-mono mt-0.5">
                {Math.round(ship.fuelLiters).toLocaleString('nl-NL')}/
                {maxTank.toLocaleString('nl-NL')}L
              </div>
            </div>
          </div>
        </div>

        {shipEvent && (
          <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border-2 border-rose-300 dark:border-rose-500/70 space-y-2.5">
            <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 text-xs font-bold">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>{shipEvent.title}</span>
            </div>
            <p className="text-xs text-rose-800 dark:text-rose-100 leading-relaxed">
              {shipEvent.description}
            </p>
            <button
              type="button"
              onClick={() => onOpenEvent(shipEvent)}
              className="w-full py-2.5 px-3 bg-rose-500 hover:bg-rose-400 border-b-2 border-rose-700 text-white text-xs font-bold rounded-xl transition-all active:translate-y-[1px] cursor-pointer"
            >
              {shipEvent.type === 'pirate_attack' ? 'Dekbeveiliging Openen' : 'Beslissing Nemen'}
            </button>
          </div>
        )}
      </div>
    );
  }

  // No home port yet on an empty world map
  if (!originLoc) {
    return (
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border-2 border-emerald-400/50 dark:border-emerald-500/30 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">{ship.name}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {spec.name} · {getShipSpeedKnots(ship)} kn · Max {maxContainers} TEU
            </div>
          </div>
          <div className="w-8 h-8 rounded-xl bg-emerald-400/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Sparkles className="w-4 h-4" />
          </div>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-700/50 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
          <div className="font-bold mb-1">Tijd om je eerste haven te bouwen!</div>
          De kaart is helemaal schoon. Kies een mooie plek langs een kustlijn —{' '}
          <strong>{ship.name}</strong> meert daar direct aan.
        </div>
        <button
          type="button"
          onClick={onStartCoastalBuild}
          className="w-full py-2.5 px-3 bg-emerald-400 hover:bg-emerald-300 border-b-2 border-emerald-600 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all active:translate-y-[1px] cursor-pointer"
        >
          <Anchor className="w-4 h-4" />
          <span>Eerste Kusthaven Bouwen</span>
        </button>
      </div>
    );
  }

  // Docked idle at port, oil rig, or fuel station
  const currentBuilt = originLoc.kind === 'port' ? builtPorts[originLoc.id] : undefined;
  const hasOwnFuelStation = Boolean(currentBuilt?.hasFuelStation);
  const canRefuelHere =
    !originLoc.port?.isSmallPort &&
    (hasOwnFuelStation ||
      Boolean(originLoc.rig) ||
      Boolean(originLoc.fuelStation) ||
      Boolean(originLoc.port?.hasFuel));
  const isOwnerDiscountHere =
    hasOwnFuelStation ||
    Boolean(originLoc.rig?.isCustom) ||
    Boolean(originLoc.fuelStation?.isCustom);
  const currentFuelPrice = isOwnerDiscountHere
    ? OWNED_REFUEL_PRICE_PER_LITER
    : MAP_REFUEL_PRICE_PER_LITER;
  const fuelNeededToFill = Math.max(0, maxTank - ship.fuelLiters);
  const fillCost = Number((fuelNeededToFill * currentFuelPrice).toFixed(2));

  const otherPorts = allPorts.filter((p) => p.id !== originLoc.id);
  const otherRigs = allRigs.filter((r) => r.id !== originLoc.id);
  const otherFuels = allFuelStations.filter((f) => f.id !== originLoc.id);

  const destBuilt = destLoc?.kind === 'port' ? builtPorts[destLoc.id] : undefined;
  const originSupports = !currentBuilt || canPortHandleShip(currentBuilt, ship.classId);
  const destSupports = !destBuilt || canPortHandleShip(destBuilt, ship.classId);

  const holdUsed = getShipUsedCargo(ship);
  const holdFree = getShipFreeCargo(ship);
  const holdEntries = Object.entries(ship.cargoHold || {})
    .map(([goodId, qty]) => {
      const good = TRADE_GOODS.find((g) => g.id === goodId);
      return { goodId, name: good?.name || goodId, qty: Math.max(0, Math.floor(qty)) };
    })
    .filter((entry) => entry.qty > 0);

  const maxLoadCap =
    routeMode === 'to_public_rig' && foodQuota
      ? Math.min(holdFree, foodQuota.remaining)
      : holdFree;

  let loadedContainers = 0;
  let totalPayout = 0;
  let cargoPurchaseCost = 0;
  let remCap = maxLoadCap;
  for (const offer of offers) {
    if (!selectedOfferIds.includes(offer.id) || remCap <= 0) continue;
    const take = Math.min(remCap, offer.containers);
    loadedContainers += take;
    totalPayout += Math.round(take * offer.payoutPerContainer);
    if (routeMode === 'port_to_port' && offer.buyPricePerContainer) {
      cargoPurchaseCost += Math.round(take * offer.buyPricePerContainer);
    }
    remCap -= take;
  }

  const originFees =
    originLoc.kind === 'port' && loadedContainers > 0
      ? computePortCargoFees(originLoc.id, loadedContainers, Boolean(currentBuilt), customPorts)
      : { loadingFee: 0, unloadingFee: 0 };

  const oilPurchaseCost =
    routeMode === 'from_own_rig' ? loadedContainers * OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER : 0;

  const destFees =
    destLoc?.kind === 'port' && loadedContainers > 0
      ? computePortCargoFees(destLoc.id, loadedContainers, Boolean(destBuilt), customPorts)
      : { loadingFee: 0, unloadingFee: 0 };

  const upfrontCost = originFees.loadingFee + oilPurchaseCost + cargoPurchaseCost;
  const netProfit = totalPayout - upfrontCost - destFees.unloadingFee;

  // Player may depart carrying cargoHold, empty, or with contract offers
  const hasValidCargoSelection = true;

  const hasEnoughFuelForAll = plan ? ship.fuelLiters >= plan.fuelLiters : false;
  const canSail =
    Boolean(plan) &&
    Boolean(plan?.withinShipRange) &&
    originSupports &&
    destSupports &&
    hasEnoughFuelForAll &&
    balance >= upfrontCost &&
    hasValidCargoSelection &&
    !busy;

  const toggleOffer = (id: string) => {
    setSelectedOfferIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-3.5">
      {/* Ship & Current Location Summary */}
      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-3 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">{ship.name}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {spec.name} · {getShipSpeedKnots(ship)} kn · Max {maxContainers} TEU
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenUpgrade(ship.id)}
            className="px-2.5 py-1.5 text-[11px] font-bold bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 rounded-xl flex items-center gap-1 transition-all active:translate-y-[1px] cursor-pointer"
          >
            <Wrench className="w-3 h-3" />
            <span>Upgrade</span>
          </button>
        </div>

        <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-slate-800/80 gap-2">
          <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0">
            {originLoc.kind === 'rig' ? (
              <img
                src={oilRigIconUrl}
                alt=""
                className="w-4 h-4 object-contain shrink-0 dark:invert"
              />
            ) : originLoc.kind === 'fuel' ? (
              <img
                src="./assets/fuel_station_icon.svg"
                alt=""
                className="w-4 h-4 object-contain shrink-0 dark:invert"
              />
            ) : (
              <Anchor className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
              {originLoc.name}
            </span>
          </span>

          {originLoc.kind === 'rig' ? (
            <span
              className={`px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0 ${
                originLoc.rig?.isCustom
                  ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {originLoc.rig?.isCustom ? 'Eigen Boorplatform' : 'Publiek Boorplatform'}
            </span>
          ) : originLoc.kind === 'fuel' ? (
            <span
              className={`px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0 ${
                originLoc.fuelStation?.isCustom
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
              }`}
            >
              {originLoc.fuelStation?.isCustom ? 'Eigen Fuel Station' : 'Publiek Fuel Station'}
            </span>
          ) : currentBuilt ? (
            <button
              type="button"
              onClick={() => onOpenPortManager(originLoc.id)}
              className="text-emerald-700 hover:text-emerald-600 dark:text-emerald-400 dark:hover:text-emerald-300 font-bold cursor-pointer tabular-nums shrink-0"
            >
              Eigen {PORT_TIER_SPECS[currentBuilt.tier].label} (
              {computePortOccupancy(currentBuilt, [ship]).totalBought} st.)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenPortManager(originLoc.id)}
              className="text-sky-700 hover:text-sky-600 dark:text-sky-300 dark:hover:text-sky-200 font-semibold cursor-pointer shrink-0"
            >
              Stadshaven
            </button>
          )}
        </div>

        {/* Ligplaats / Laadstation status for idle ship in own port */}
        {currentBuilt && isShipParkedInStation(ship) && (() => {
          const canMove = hasFreeLigplaatsAtPort(currentBuilt, allShips, ship.classId);
          const sz = shipClassToSize(ship.classId);
          const used = getPortLigplaatsCounts(currentBuilt.portId, allShips)[sz];
          const cap = getPortLigplaatsen(currentBuilt)[sz];
          return (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/35 border-2 border-rose-300 dark:border-rose-700/70 space-y-2">
              <div className="text-[11px] font-bold text-rose-900 dark:text-rose-200 leading-snug">
                Dit schip ligt stil in een <strong>laadstation</strong> in {originLoc.name}. Andere schepen moeten wachten tot dit station weer vrij is!
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={!canMove || busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      await onMoveShipToLigplaats(ship.id);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="playful-btn flex-1 py-1.5 px-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 border-b-2 border-emerald-600 disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 text-slate-950 font-extrabold text-[11px] cursor-pointer"
                >
                  {canMove
                    ? `Naar ligplaats varen (${cap - used} vrij)`
                    : `${STANDPLAATS_SPECS[sz].pluralLabel} vol (${used}/${cap})`}
                </button>
                {!canMove && (
                  <button
                    type="button"
                    onClick={() => onOpenPortManager(currentBuilt.portId, 'standplaatsen')}
                    className="py-1.5 px-2.5 rounded-xl bg-amber-200 hover:bg-amber-300 text-amber-950 font-bold text-[11px] cursor-pointer"
                  >
                    + Ligplaats
                  </button>
                )}
              </div>
            </div>
          );
        })()}
        {currentBuilt && ship.inLigplaats && !isShipParkedInStation(ship) && (
          <div className="px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-700/60 text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
            <span>Ligt netjes in een ligplaats (laadstations vrij)</span>
          </div>
        )}

        {/* Fuel bar + Refuel */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Fuel className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>
                Tank: {Math.round(ship.fuelLiters).toLocaleString('nl-NL')} /{' '}
                {maxTank.toLocaleString('nl-NL')} L
              </span>
            </span>
            <span
              className={
                !canRefuelHere
                  ? 'text-slate-500 dark:text-slate-400 font-medium'
                  : isOwnerDiscountHere
                    ? 'text-emerald-700 dark:text-emerald-400 font-mono font-bold'
                    : 'text-amber-700 dark:text-amber-400 font-mono font-semibold'
              }
            >
              {!canRefuelHere
                ? 'Geen tankstation'
                : `${formatEurDecimal(currentFuelPrice)}/L ${
                    isOwnerDiscountHere ? '(Eigenaar)' : '(Normaal)'
                  }`}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden p-0.5">
            <div
              className="h-full rounded-full bg-amber-500 dark:bg-amber-400 transition-all"
              style={{ width: `${Math.min(100, (ship.fuelLiters / maxTank) * 100)}%` }}
            />
          </div>
          {canRefuelHere ? (
            fuelNeededToFill >= 0.5 && (
              <button
                type="button"
                disabled={balance < fillCost || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onRefuel(ship.id);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="w-full py-2 px-3 text-xs font-bold rounded-xl bg-sky-100 hover:bg-sky-200 dark:bg-sky-500/20 dark:hover:bg-sky-500/30 border-b-2 border-sky-300 dark:border-sky-700 disabled:opacity-50 text-sky-800 dark:text-sky-300 transition-all active:translate-y-[1px] cursor-pointer"
              >
                Vol tanken (+{Math.round(fuelNeededToFill).toLocaleString('nl-NL')} L ·{' '}
                {formatEurDecimal(fillCost)})
              </button>
            )
          ) : (
            <div className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-[11px] text-slate-600 dark:text-slate-300">
              {originLoc.port?.isSmallPort
                ? 'Kleine haven: maar 1 kraan, langere wachttijd, lage opbrengst en tanken is hier niet mogelijk.'
                : currentBuilt
                  ? `Deze eigen haven heeft nog geen tankstation-upgrade (${formatEur(PORT_FUEL_STATION_UPGRADE_COST)}). Koop die in Havenbeheer om hier goedkoop (${formatEurDecimal(OWNED_REFUEL_PRICE_PER_LITER)}/L) te tanken.`
                  : 'Alleen goederenruil — tank in Rotterdam, New York, Kaapstad, Singapore, een boorplatform, fuel station of een eigen haven mét tankstation-upgrade.'}
            </div>
          )}
        </div>

        {/* Cargo Hold Summary */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-2 text-xs tabular-nums">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-600 dark:text-slate-300 font-bold flex items-center gap-1.5">
              <Box className="w-3.5 h-3.5 text-amber-500" />
              Ruim: {holdUsed}/{maxContainers} ({holdFree} vrij)
            </span>
            {originLoc.kind === 'port' && onOpenDailyMarket && (
              <button
                type="button"
                onClick={onOpenDailyMarket}
                className="playful-btn px-3 py-1.5 rounded-xl bg-orange-400 hover:bg-orange-300 border-b-4 border-orange-600 text-[11px] font-extrabold text-slate-950 cursor-pointer"
              >
                Markt &amp; Handel
              </button>
            )}
          </div>
          {holdEntries.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {holdEntries.map((item) => (
                <span
                  key={item.goodId}
                  className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-[10px] font-bold text-amber-900 dark:text-amber-200"
                >
                  {item.qty}× {item.name}
                </span>
              ))}
            </div>
          ) : (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Ruim is leeg. Koop goederen in de Dagmarkt om ze elders duurder te verkopen.
            </div>
          )}
        </div>
      </div>

      {/* Destination Selector */}
      <div className="space-y-1.5">
        <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
          Bestemming kiezen
        </label>
        <select
          value={destPortId}
          onChange={(e) => setDestPortId(e.target.value)}
          disabled={otherPorts.length === 0 && otherRigs.length === 0 && otherFuels.length === 0}
          className="w-full px-3 py-2.5 text-xs font-medium bg-white dark:bg-[#09131d] border-2 border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-amber-400 disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {otherPorts.length === 0 && otherRigs.length === 0 && otherFuels.length === 0 && (
            <option value="">Nog geen andere bestemmingen gebouwd</option>
          )}
          {otherPorts.some((p) => !p.isSmallPort) && (
            <optgroup label="Stadshavens & Eigen havens">
              {otherPorts
                .filter((p) => !p.isSmallPort)
                .map((p) => {
                  const pPlan = computeVoyagePlan(
                    originLoc.id,
                    p.id,
                    ship,
                    [],
                    customPorts,
                    customRigs,
                    customFuelStations
                  );
                  const bp = builtPorts[p.id];
                  const statusText = !bp
                    ? p.hasFuel
                      ? 'Handelshaven · Tanken'
                      : 'Handelshaven'
                    : !canPortHandleShip(bp, ship.classId)
                      ? `Eigen ${PORT_TIER_SPECS[bp.tier].label} (te klein/ondiep)`
                      : bp.hasFuelStation
                        ? `Eigen ${PORT_TIER_SPECS[bp.tier].label} · Tanken`
                        : `Eigen ${PORT_TIER_SPECS[bp.tier].label}`;
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatDurationHours(pPlan.durationHours)} · {statusText}
                    </option>
                  );
                })}
            </optgroup>
          )}

          {otherPorts.some((p) => p.isSmallPort) && (
            <optgroup label="Kleine havens (1 kraan · geen tankstation)">
              {otherPorts
                .filter((p) => p.isSmallPort)
                .map((p) => {
                  const pPlan = computeVoyagePlan(
                    originLoc.id,
                    p.id,
                    ship,
                    [],
                    customPorts,
                    customRigs,
                    customFuelStations
                  );
                  return (
                    <option key={p.id} value={p.id}>
                      {p.name} — {formatDurationHours(pPlan.durationHours)} · Kleine haven (1 kraan)
                    </option>
                  );
                })}
            </optgroup>
          )}

          {otherRigs.length > 0 && (
            <optgroup label="Boorplatformen (Open Zee)">
              {otherRigs.map((r) => {
                const pPlan = computeVoyagePlan(
                  originLoc.id,
                  r.id,
                  ship,
                  [],
                  customPorts,
                  customRigs,
                  customFuelStations
                );
                const q = r.isCustom ? null : getRemainingRigFoodQuota(r.id, rigFoodTracker);
                const rigTag = r.isCustom
                  ? `Eigen · Olie & ${formatEurDecimal(OWNED_REFUEL_PRICE_PER_LITER)}/L`
                  : `Publiek · Voedsel ${q?.remaining}/${q?.max} · ${formatEurDecimal(MAP_REFUEL_PRICE_PER_LITER)}/L`;
                return (
                  <option key={r.id} value={r.id}>
                    {r.name} — {formatDurationHours(pPlan.durationHours)} · {rigTag}
                  </option>
                );
              })}
            </optgroup>
          )}

          {otherFuels.length > 0 && (
            <optgroup label="Fuel Stations (Kust)">
              {otherFuels.map((fs) => {
                const pPlan = computeVoyagePlan(
                  originLoc.id,
                  fs.id,
                  ship,
                  [],
                  customPorts,
                  customRigs,
                  customFuelStations
                );
                return (
                  <option key={fs.id} value={fs.id}>
                    {fs.name} — {formatDurationHours(pPlan.durationHours)} ·{' '}
                    {fs.isCustom
                      ? `Eigen ${formatEurDecimal(OWNED_REFUEL_PRICE_PER_LITER)}/L`
                      : `Publiek ${formatEurDecimal(MAP_REFUEL_PRICE_PER_LITER)}/L`}
                  </option>
                );
              })}
            </optgroup>
          )}
        </select>
        {otherPorts.length === 0 && otherRigs.length === 0 && otherFuels.length === 0 && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700/60 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
            Bouw een tweede <strong>kusthaven</strong>, een <strong>boorplatform</strong> (op water) of een{' '}
            <strong>fuel station</strong> (aan de kust) om een vaarroute te plannen.
          </div>
        )}
      </div>

      {/* Warning when own built terminal is too small/shallow */}
      {destLoc?.kind === 'port' &&
        destBuilt &&
        !destSupports &&
        (() => {
          const reqDepth = getRequiredDepthForSize(shipClassToSize(ship.classId));
          const tooShallow = (destBuilt.depthLevel || 1) < reqDepth;
          return (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-[#0b1622] border-2 border-amber-400 dark:border-amber-500/60 space-y-2.5 text-xs">
              <div className="flex items-start gap-2 text-amber-800 dark:text-amber-300 font-bold">
                <Building2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {tooShallow
                    ? `Havenvloer ${destLoc.name} te ondiep (${DEPTH_SPECS[destBuilt.depthLevel || 1].meters}m)`
                    : `Haven ${destLoc.name} mist geschikt station`}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {tooShallow
                  ? `Verdiep eerst de havenvloer van ${destLoc.name} naar ${DEPTH_SPECS[reqDepth].meters}m in Havenbeheer.`
                  : `Breid een station in ${destLoc.name} uit (plus voldoende diepte en personeel) voor dit schip.`}
              </p>
              <button
                type="button"
                onClick={() => onOpenPortManager(destLoc.id)}
                className="w-full py-2 px-3 bg-amber-400 hover:bg-amber-300 border-b-2 border-amber-600 text-slate-950 font-bold rounded-xl active:translate-y-[1px] cursor-pointer"
              >
                Haven &amp; Stations Beheren
              </button>
            </div>
          );
        })()}

      {/* Route Analysis */}
      {plan && (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-2 text-xs tabular-nums">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Afstand</span>
            <span className="text-slate-900 dark:text-white font-mono font-bold text-right">
              {Math.round(plan.distanceNm * NM_TO_KM).toLocaleString('nl-NL')} km (
              {plan.distanceNm.toLocaleString('nl-NL')} nm)
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Reistijd</span>
            <span className="text-slate-900 dark:text-white font-mono font-bold text-right">
              {formatDurationDays(plan.durationHours)} ({formatDurationHours(plan.durationHours)})
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Brandstofverbruik</span>
            <span
              className={`font-mono font-bold text-right ${
                hasEnoughFuelForAll
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {Math.round(plan.fuelLiters).toLocaleString('nl-NL')} L (
              {getShipFuelPerKm(ship).toFixed(0)} L/km)
            </span>
          </div>
          {!hasEnoughFuelForAll && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Niet genoeg brandstof om te vertrekken! Nodig:{' '}
                <strong>{Math.ceil(plan.fuelLiters).toLocaleString('nl-NL')} L</strong>, aanwezig:{' '}
                <strong>{Math.floor(ship.fuelLiters).toLocaleString('nl-NL')} L</strong>. Tank eerst bij.
              </span>
            </div>
          )}

          {!plan.withinShipRange && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Deze tocht ({formatDurationHours(plan.durationHours)}) is te lang voor een{' '}
                {spec.name} (max {spec.maxVoyageHours}u). Koop een groter schip in de Scheepswerf.
              </span>
            </div>
          )}

          {plan.withinShipRange && plan.longVoyageEventsEnabled && (
            <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/50 text-amber-800 dark:text-amber-200 text-[11px]">
              Lange tocht (&gt;3u): kans op gebeurtenissen &amp; piraten onderweg.
            </div>
          )}
        </div>
      )}

      {/* Cargo / Rig / Fuel Station Voyage Panel */}
      {plan && plan.withinShipRange && originSupports && destSupports && (
        <div className="space-y-2.5">
          {routeMode === 'fuel_trip' && (
            <div className="p-3 rounded-2xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-xs text-sky-900 dark:text-sky-100 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <img src="./assets/fuel_station_icon.svg" alt="" className="w-4 h-4 object-contain dark:invert" />
                <span>Tankroute (Fuel Station)</span>
              </div>
              <p className="leading-relaxed text-sky-800 dark:text-sky-200">
                U vaart leeg{' '}
                {destLoc?.fuelStation
                  ? `naar ${destLoc.name} om bij te tanken voor ${formatEurDecimal(
                      destLoc.fuelStation.isCustom
                        ? OWNED_REFUEL_PRICE_PER_LITER
                        : MAP_REFUEL_PRICE_PER_LITER
                    )}/L`
                  : `vanaf ${originLoc.name} terug naar een haven`}.
              </p>
            </div>
          )}

          {routeMode === 'to_own_rig' && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/50 text-xs text-amber-900 dark:text-amber-100 space-y-1">
              <div className="font-bold">Eigen Boorplatform ({destLoc?.name})</div>
              <p className="leading-relaxed text-amber-800 dark:text-amber-200">
                Op uw eigen boorplatform kunnen geen voedselartikelen worden verkocht. Vaar leeg om
                te tanken ({formatEurDecimal(OWNED_REFUEL_PRICE_PER_LITER)}/L) en ruwe olie in te
                kopen om verder te verkopen!
              </p>
            </div>
          )}

          {routeMode === 'from_public_rig' && (
            <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200">
              Vanaf een publiek boorplatform vaart u leeg terug naar een haven of fuel station.
            </div>
          )}

          {routeMode === 'to_public_rig' && foodQuota && (
            <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-700/50 text-xs space-y-1">
              <div className="flex items-center justify-between font-bold text-emerald-900 dark:text-emerald-200">
                <span>Voedselbevoorrading ({destLoc?.name})</span>
                <span className="font-mono">
                  {foodQuota.remaining}/{foodQuota.max} TEU vrij
                </span>
              </div>
              {foodQuota.resetHours > 0 && (
                <div className="flex items-center gap-1 text-[11px] text-emerald-800 dark:text-emerald-300">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Reset naar max 120 TEU over {formatDurationHours(foodQuota.resetHours)}</span>
                </div>
              )}
              {foodQuota.remaining === 0 && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                  Voedselmax bereikt! Wacht op de 3-uur reset of vaar leeg om alleen bij te tanken (
                  {formatEurDecimal(MAP_REFUEL_PRICE_PER_LITER)}/L).
                </div>
              )}
            </div>
          )}

          {routeMode === 'from_own_rig' && (
            <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/50 text-xs text-amber-900 dark:text-amber-100">
              <strong>Ruwe Olie Inkopen (€{OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER}/TEU):</strong>{' '}
              Kies een oliepartij om in te kopen op uw boorplatform en met winst te verkopen in{' '}
              {destLoc?.name}, of deselecteer om leeg te varen.
            </div>
          )}

          {offers.length > 0 && (
            <>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Box className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                  <span>
                    {routeMode === 'to_public_rig'
                      ? 'Voedselmiddelen verkopen'
                      : routeMode === 'from_own_rig'
                        ? 'Ruwe Olie inkopen & verhandelen'
                        : 'Dagmarkt · Vraag & Aanbod'}
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  {routeMode === 'port_to_port' && onOpenDailyMarket && (
                    <button
                      type="button"
                      onClick={onOpenDailyMarket}
                      className="px-2 py-0.5 rounded-lg bg-violet-100 hover:bg-violet-200 dark:bg-violet-500/20 dark:hover:bg-violet-500/30 text-[10px] font-bold text-violet-700 dark:text-violet-300 cursor-pointer"
                    >
                      Marktoverzicht
                    </button>
                  )}
                  <span className="px-2 py-0.5 rounded-lg bg-amber-400/20 font-mono font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    {loadedContainers}/{maxLoadCap} TEU
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                {offers.map((offer) => {
                  const checked = selectedOfferIds.includes(offer.id);
                  const margin =
                    offer.marginPerContainer ??
                    (offer.buyPricePerContainer
                      ? offer.payoutPerContainer - offer.buyPricePerContainer
                      : offer.payoutPerContainer);
                  return (
                    <button
                      key={offer.id}
                      type="button"
                      onClick={() => toggleOffer(offer.id)}
                      className={`w-full text-left p-2.5 rounded-xl border-2 text-xs transition-all cursor-pointer ${
                        checked
                          ? 'bg-amber-400/15 border-amber-400 text-slate-900 dark:text-white shadow-sm'
                          : 'bg-slate-50 dark:bg-[#0b1622] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold flex items-center gap-1 min-w-0 truncate">
                          <span className="truncate">{offer.cargoName}</span>
                          {offer.trend === 'up' && (
                            <TrendingUp className="w-3 h-3 text-emerald-500 shrink-0" />
                          )}
                          {offer.trend === 'down' && (
                            <TrendingDown className="w-3 h-3 text-rose-500 shrink-0" />
                          )}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 font-mono text-emerald-700 dark:text-emerald-300 font-bold tabular-nums shrink-0">
                          {offer.buyPricePerContainer
                            ? `+€${margin.toLocaleString('nl-NL')}/TEU`
                            : `€${offer.payoutPerContainer}/TEU`}
                        </span>
                      </div>
                      {offer.buyPricePerContainer && (
                        <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                          Inkoop €{offer.buyPricePerContainer.toLocaleString('nl-NL')} → Verkoop €
                          {offer.payoutPerContainer.toLocaleString('nl-NL')}/TEU
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 mt-1 flex-wrap">
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                          {offer.supplyLevel !== undefined && offer.demandLevel !== undefined
                            ? `Aanbod ${offer.supplyLevel}% · Vraag ${offer.demandLevel}% · ${offer.containers} TEU`
                            : `${offer.category} · ${offer.containers} containers beschikbaar`}
                        </span>
                        <div className="flex items-center gap-1">
                          {offer.originStatus === 'overschot' && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-[9px] font-bold text-emerald-700 dark:text-emerald-300">
                              Goedkoop
                            </span>
                          )}
                          {offer.destStatus === 'hoog_vraag' && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-500/20 text-[9px] font-bold text-rose-700 dark:text-rose-300">
                              Veel vraag
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {loadedContainers > 0 && (
                <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-1 text-xs tabular-nums">
                  {cargoPurchaseCost > 0 && (
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                      <span>Inkoop vracht ({loadedContainers} TEU)</span>
                      <span className="font-mono text-amber-700 dark:text-amber-400">
                        -{formatEur(cargoPurchaseCost)}
                      </span>
                    </div>
                  )}
                  {originFees.loadingFee > 0 && (
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                      <span>Inlaadkosten ({currentBuilt ? 'Eigen' : 'Stad'})</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        -{formatEur(originFees.loadingFee)}
                      </span>
                    </div>
                  )}
                  {oilPurchaseCost > 0 && (
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                      <span>Olie-inkoop ({loadedContainers} TEU)</span>
                      <span className="font-mono text-amber-600 dark:text-amber-400">
                        -{formatEur(oilPurchaseCost)}
                      </span>
                    </div>
                  )}
                  {destFees.unloadingFee > 0 && (
                    <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                      <span>Ontlaadkosten ({destBuilt ? 'Eigen' : 'Stad'})</span>
                      <span className="font-mono text-emerald-600 dark:text-emerald-400">
                        -{formatEur(destFees.unloadingFee)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-1.5 border-t border-slate-200 dark:border-slate-800">
                    <span className="text-slate-700 dark:text-slate-200 font-bold">
                      Geschatte nettowinst
                    </span>
                    <span
                      className={`text-base font-extrabold font-mono ${
                        netProfit >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatEur(netProfit)}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          {destBuilt && (() => {
            const sz = shipClassToSize(ship.classId);
            const usedLp = getPortLigplaatsCounts(destBuilt.portId, allShips)[sz];
            const capLp = getPortLigplaatsen(destBuilt)[sz];
            const isDestFull = usedLp >= capLp;
            return (
              <div className="p-3 rounded-2xl bg-sky-50/80 dark:bg-[#0e2035] border-2 border-sky-200 dark:border-sky-800 space-y-2">
                <div className="text-[11px] font-extrabold text-sky-950 dark:text-sky-100">
                  Na aankomst in {destLoc?.name}:
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAfterUnloadAction('ligplaats')}
                    className={`py-2 px-2.5 rounded-xl border-2 text-[11px] font-bold text-left cursor-pointer transition-all ${
                      afterUnloadAction === 'ligplaats'
                        ? 'bg-emerald-400/20 border-emerald-500 text-emerald-950 dark:text-emerald-200'
                        : 'bg-white dark:bg-[#0b1929] border-sky-200 dark:border-sky-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div>Naar ligplaats</div>
                    <div className="text-[10px] font-normal opacity-80">
                      {usedLp}/{capLp} bezet
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAfterUnloadAction('stay_station')}
                    className={`py-2 px-2.5 rounded-xl border-2 text-[11px] font-bold text-left cursor-pointer transition-all ${
                      afterUnloadAction === 'stay_station'
                        ? 'bg-amber-400/25 border-amber-500 text-amber-950 dark:text-amber-200'
                        : 'bg-white dark:bg-[#0b1929] border-sky-200 dark:border-sky-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div>Blijf liggen</div>
                    <div className="text-[10px] font-normal opacity-80">
                      In laadstation
                    </div>
                  </button>
                </div>
                {afterUnloadAction === 'ligplaats' && isDestFull && (
                  <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300 leading-snug">
                    Let op: alle {STANDPLAATS_SPECS[sz].pluralLabel.toLowerCase()} in {destLoc?.name} zijn vol ({usedLp}/{capLp}). Het schip blijft automatisch in het laadstation liggen.
                  </div>
                )}
              </div>
            );
          })()}

          <button
            type="button"
            disabled={!canSail}
            onClick={async () => {
              setBusy(true);
              try {
                await onStartVoyage(ship.id, destPortId, selectedOfferIds, afterUnloadAction);
              } finally {
                setBusy(false);
              }
            }}
            className="playful-btn w-full py-3.5 px-4 bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 disabled:border-slate-300 dark:disabled:border-slate-700 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-bold text-sm rounded-2xl flex items-center justify-center gap-2 cursor-pointer"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Navigation className="w-4 h-4" />
            <span>
              {busy
                ? 'Vertrek starten...'
                : !hasEnoughFuelForAll
                  ? 'Te weinig brandstof om te vertrekken'
                  : loadedContainers === 0
                    ? holdUsed > 0
                      ? `Uitvaren met lading (${holdUsed} containers)`
                      : 'Leeg Uitvaren (Tanken / Repositioneren)'
                    : routeMode === 'to_public_rig'
                      ? 'Voedsel Laden & Uitvaren!'
                      : routeMode === 'from_own_rig'
                        ? 'Ruwe Olie Inkopen & Uitvaren!'
                        : 'Laden & Uitvaren!'}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
