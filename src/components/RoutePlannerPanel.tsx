import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  Box,
  Building2,
  Fuel,
  Navigation,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  ActiveMaritimeEvent,
  BuiltPort,
  canPortHandleShip,
  computePortCargoFees,
  computePortOccupancy,
  computeVoyagePlan,
  DEPTH_SPECS,
  formatDurationHours,
  formatEur,
  formatEurDecimal,
  generateCargoOffers,
  getAllPorts,
  getPortById,
  getRefuelPricePerLiter,
  getRefuelStationById,
  getRequiredDepthForSize,
  getShipMaxContainers,
  getShipSpeedKnots,
  getShipTankCapacity,
  PlayerShip,
  PORT_TIER_SPECS,
  PortCity,
  PortMarket,
  PUBLIC_PORT_CRANES,
  SHIP_CLASSES,
  shipClassToSize,
  WEATHER_LABELS,
  WeatherCell,
} from '../shared/maritime';

interface RoutePlannerPanelProps {
  ship: PlayerShip | undefined;
  balance: number;
  builtPorts: Record<string, BuiltPort>;
  customPorts: PortCity[];
  ownedRefuelStations: Record<string, boolean>;
  weatherCells: WeatherCell[];
  portMarkets: PortMarket[];
  activeEvents: ActiveMaritimeEvent[];
  selectedPortId: string | null;
  onPreviewWaypoints: (waypoints: [number, number][] | null) => void;
  onRefuel: (shipId: string) => Promise<void>;
  onBuyRefuelStation: (stationId: string) => Promise<void>;
  onStartVoyage: (
    shipId: string,
    destinationPortId: string,
    selectedOfferIds: string[]
  ) => Promise<void>;
  onOpenUpgrade: (shipId: string) => void;
  onOpenPortManager: (portId?: string, section?: 'ports' | 'refuel' | 'standplaatsen') => void;
  onOpenEvent: (event: ActiveMaritimeEvent) => void;
}

export function RoutePlannerPanel({
  ship,
  balance,
  builtPorts,
  customPorts,
  ownedRefuelStations,
  weatherCells,
  activeEvents,
  selectedPortId,
  onPreviewWaypoints,
  onRefuel,
  onBuyRefuelStation,
  onStartVoyage,
  onOpenUpgrade,
  onOpenPortManager,
  onOpenEvent,
}: RoutePlannerPanelProps) {
  const [destPortId, setDestPortId] = useState<string>('london');
  const [selectedOfferIds, setSelectedOfferIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const allPorts = useMemo(() => getAllPorts(customPorts), [customPorts]);

  // Sync destination when user clicks a port on the map
  useEffect(() => {
    if (
      ship &&
      !ship.voyage &&
      ship.activity === 'idle' &&
      selectedPortId &&
      selectedPortId !== ship.currentPortId
    ) {
      setDestPortId(selectedPortId);
    }
  }, [selectedPortId, ship]);

  // Ensure destPortId differs from origin
  useEffect(() => {
    if (ship?.currentPortId && destPortId === ship.currentPortId) {
      const alt =
        allPorts.find((p) => p.id !== ship.currentPortId && builtPorts[p.id]) ||
        allPorts.find((p) => p.id !== ship.currentPortId);
      if (alt) setDestPortId(alt.id);
    }
  }, [ship?.currentPortId, destPortId, builtPorts, allPorts]);

  const plan = useMemo(() => {
    if (!ship || !ship.currentPortId || ship.voyage || ship.activity !== 'idle' || !destPortId)
      return null;
    if (destPortId === ship.currentPortId) return null;
    return computeVoyagePlan(ship.currentPortId, destPortId, ship, weatherCells, customPorts);
  }, [ship, destPortId, weatherCells, customPorts]);

  // Push preview route onto 2D map
  useEffect(() => {
    onPreviewWaypoints(plan ? plan.waypoints : null);
  }, [plan, onPreviewWaypoints]);

  const offers = useMemo(() => {
    if (!ship?.currentPortId || !plan) return [];
    return generateCargoOffers(ship.currentPortId, destPortId, plan.distanceNm);
  }, [ship?.currentPortId, destPortId, plan]);

  // Auto-select first cargo offer when destination changes
  useEffect(() => {
    if (offers.length > 0) {
      setSelectedOfferIds([offers[0].id]);
    } else {
      setSelectedOfferIds([]);
    }
  }, [offers]);

  if (!ship) {
    return (
      <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
        Selecteer een vrachtschip om een route te plannen.
      </div>
    );
  }

  const spec = SHIP_CLASSES[ship.classId];
  const maxContainers = getShipMaxContainers(ship);
  const maxTank = getShipTankCapacity(ship);
  const shipEvent = activeEvents.find((e) => e.shipId === ship.id);

  // Loading / Unloading / Queued in port
  if (!ship.voyage && ship.activity !== 'idle') {
    const port = getPortById(ship.currentPortId || 'rotterdam', customPorts);
    const builtHere = port ? builtPorts[port.id] : undefined;
    const assignedStation = builtHere?.stations?.find((st) => st.id === ship.assignedStationId);
    const activeCranes = builtHere ? assignedStation?.cranes || 1 : PUBLIC_PORT_CRANES;
    const pct = Math.round(ship.activityProgress * 100);
    const isQueued = ship.activity === 'queued_load' || ship.activity === 'queued_unload';
    const isLoad = ship.activity === 'queued_load' || ship.activity === 'loading';
    const remMinutes = Math.max(
      1,
      Math.ceil((1 - ship.activityProgress) * (ship.activityDurationHours || 1 / 60) * 60)
    );
    const totalMinutes = Math.max(1, Math.round((ship.activityDurationHours || 1 / 60) * 60));

    return (
      <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">{ship.name}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {spec.name} · {builtHere ? 'Eigen haven' : 'Stadshaven'} {port?.name}
            </div>
          </div>
          <span className="text-xs font-mono text-amber-600 dark:text-amber-400 font-semibold tabular-nums">
            {isQueued ? 'Wachtrij' : `${pct}% (${remMinutes}m)`}
          </span>
        </div>

        <div className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
          {ship.activity === 'queued_load' &&
            'Wacht op een vrij compatibel laadstation (en voldoende havendiepte) in deze haven...'}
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
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                isLoad ? 'bg-amber-500 dark:bg-amber-400' : 'bg-emerald-500 dark:bg-emerald-400'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
        )}

        <button
          type="button"
          onClick={() => onOpenPortManager(port?.id)}
          className="w-full py-2 px-3 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 rounded-lg transition-colors cursor-pointer"
        >
          Stations, Diepte &amp; Kranen Bekijken
        </button>
      </div>
    );
  }

  // Mid-voyage diverting to Refuel Station because fuel hit 0 L
  if (ship.refuelDivert) {
    const divPct = Math.round(ship.refuelDivert.progress * 100);
    const isOwned = Boolean(ownedRefuelStations[ship.refuelDivert.stationId]);
    const price = getRefuelPricePerLiter(ship.refuelDivert.stationId, ownedRefuelStations);

    return (
      <div className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-400 dark:border-amber-500/70 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">{ship.name}</div>
            <div className="text-xs text-amber-700 dark:text-amber-300 font-medium">
              Brandstof op! Onderweg naar tankstation
            </div>
          </div>
          <span className="text-xs font-mono text-amber-700 dark:text-amber-400 font-bold tabular-nums">
            {divPct}%
          </span>
        </div>

        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
          Schip wijkt uit naar <strong>{ship.refuelDivert.stationName}</strong> om nieuwe brandstof te halen ({formatEurDecimal(price)}/L · {isOwned ? 'eigen station' : 'map station'}). Daarna wordt de reis voortgezet.
        </p>

        <div className="w-full h-2 rounded-full bg-amber-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-amber-500 dark:bg-amber-400 transition-all duration-300"
            style={{ width: `${divPct}%` }}
          />
        </div>

        <button
          type="button"
          onClick={() => onOpenPortManager(undefined, 'refuel')}
          className="w-full py-2 px-3 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-amber-300 dark:border-transparent text-xs font-semibold text-amber-800 dark:text-amber-300 rounded-lg cursor-pointer"
        >
          Refuel Stations Bekijken
        </button>
      </div>
    );
  }

  // At sea view
  if (ship.voyage) {
    const origin = getPortById(ship.voyage.originPortId, customPorts);
    const dest = getPortById(ship.voyage.destinationPortId, customPorts);
    const pct = Math.round(ship.voyage.progress * 100);
    const remHours = ship.voyage.durationHours * (1 - ship.voyage.progress);
    const wx = WEATHER_LABELS[ship.voyage.weatherImpact.dominant];

    return (
      <div className="space-y-4">
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white">{ship.name}</div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {spec.name} · {maxContainers} TEU capaciteit
              </div>
            </div>
            <span className="text-xs font-mono text-sky-600 dark:text-sky-400 font-semibold tabular-nums">
              {pct}%
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
              <span>{origin?.name}</span>
              <span className="text-slate-400 dark:text-slate-500">→</span>
              <span className="font-semibold text-slate-900 dark:text-white">{dest?.name}</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-500 dark:bg-sky-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Resterend: {formatDurationHours(remHours)}</span>
              <span>Totale duur: {formatDurationHours(ship.voyage.durationHours)}</span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 grid grid-cols-2 gap-2 text-xs tabular-nums">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Lading</span>
              <div className="text-slate-900 dark:text-white font-semibold">
                {ship.voyage.totalContainers} / {maxContainers} TEU
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Opbrengst</span>
              <div className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
                {formatEur(ship.voyage.expectedPayout)}
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Weer op route</span>
              <div className="font-medium" style={{ color: wx.color }}>
                {wx.label}
              </div>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Brandstof</span>
              <div className="text-slate-900 dark:text-white font-mono">
                {ship.fuelLiters.toFixed(1)} / {maxTank} L
              </div>
            </div>
          </div>
        </div>

        {shipEvent && (
          <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-500/70 space-y-2.5">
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
              className="w-full py-2 px-3 bg-rose-600 hover:bg-rose-500 dark:bg-rose-500 dark:hover:bg-rose-400 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {shipEvent.type === 'pirate_attack'
                ? 'Dekbeveiliging Openen'
                : 'Beslissing Nemen'}
            </button>
          </div>
        )}
      </div>
    );
  }

  // Docked idle in port view
  const currentPort = getPortById(ship.currentPortId || 'rotterdam', customPorts)!;
  const currentBuilt = builtPorts[currentPort.id];
  const localStation = getRefuelStationById(currentPort.id);
  const localStationOwned = Boolean(ownedRefuelStations[currentPort.id]);
  const currentFuelPrice = getRefuelPricePerLiter(currentPort.id, ownedRefuelStations);
  const fuelNeededToFill = Math.max(0, maxTank - ship.fuelLiters);
  const fillCost = Number((fuelNeededToFill * currentFuelPrice).toFixed(2));

  const destBuilt = builtPorts[destPortId];
  const destPort = getPortById(destPortId, customPorts);
  const originSupports = !currentBuilt || canPortHandleShip(currentBuilt, ship.classId);
  const destSupports = !destBuilt || canPortHandleShip(destBuilt, ship.classId);

  let loadedContainers = 0;
  let totalPayout = 0;
  let remCap = maxContainers;
  for (const offer of offers) {
    if (!selectedOfferIds.includes(offer.id) || remCap <= 0) continue;
    const take = Math.min(remCap, offer.containers);
    loadedContainers += take;
    totalPayout += Math.round(take * offer.payoutPerContainer);
    remCap -= take;
  }

  const originFees = computePortCargoFees(
    currentPort.id,
    loadedContainers,
    Boolean(currentBuilt),
    customPorts
  );
  const destFees = computePortCargoFees(
    destPortId,
    loadedContainers,
    Boolean(destBuilt),
    customPorts
  );
  const netProfit = totalPayout - originFees.loadingFee - destFees.unloadingFee;
  const hasAnyFuel = ship.fuelLiters > 0;
  const hasEnoughFuelForAll = plan ? ship.fuelLiters >= plan.fuelLiters : false;
  const canSail =
    Boolean(plan) &&
    Boolean(plan?.withinShipRange) &&
    originSupports &&
    destSupports &&
    hasAnyFuel &&
    balance >= originFees.loadingFee &&
    selectedOfferIds.length > 0 &&
    !busy;

  const toggleOffer = (id: string) => {
    setSelectedOfferIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-4">
      {/* Ship & Port Summary */}
      <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-3">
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
            className="px-2.5 py-1.5 text-[11px] font-semibold bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 text-amber-800 dark:text-amber-300 rounded-md flex items-center gap-1 cursor-pointer"
          >
            <Wrench className="w-3 h-3" />
            <span>Upgrade</span>
          </button>
        </div>

        <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200 dark:border-slate-800/80">
          <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Anchor className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>{currentPort.name}:</span>
          </span>
          {currentBuilt ? (
            <button
              type="button"
              onClick={() => onOpenPortManager(currentPort.id)}
              className="text-emerald-700 hover:text-emerald-600 dark:text-emerald-400 dark:hover:text-emerald-300 font-semibold cursor-pointer tabular-nums"
            >
              Eigen {PORT_TIER_SPECS[currentBuilt.tier].label} (
              {computePortOccupancy(currentBuilt, [ship]).totalBought} stations)
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenPortManager(currentPort.id)}
              className="text-sky-700 hover:text-sky-600 dark:text-sky-300 dark:hover:text-sky-200 font-medium cursor-pointer"
            >
              Stadshaven (duurder)
            </button>
          )}
        </div>

        {/* Fuel bar + Refuel */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs tabular-nums">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Fuel className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>
                Tank: {ship.fuelLiters.toFixed(1)} / {maxTank} L
              </span>
            </span>
            <span
              className={
                localStationOwned
                  ? 'text-emerald-700 dark:text-emerald-400 font-mono font-semibold'
                  : 'text-amber-700 dark:text-amber-400 font-mono'
              }
            >
              {formatEurDecimal(currentFuelPrice)}/L ({localStationOwned ? 'Eigen · 20%' : 'Map'})
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-amber-500 dark:bg-amber-400"
              style={{ width: `${Math.min(100, (ship.fuelLiters / maxTank) * 100)}%` }}
            />
          </div>
          <div className="flex items-center gap-2">
            {fuelNeededToFill >= 0.5 && (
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
                className="flex-1 py-1.5 px-3 text-xs font-semibold rounded-md bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 text-sky-800 dark:text-sky-300 transition-colors cursor-pointer"
              >
                Vol tanken (+{fuelNeededToFill.toFixed(0)} L · {formatEurDecimal(fillCost)})
              </button>
            )}
            {localStation && !localStationOwned && (
              <button
                type="button"
                disabled={balance < localStation.buyCost || busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onBuyRefuelStation(localStation.id);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="py-1.5 px-2.5 text-[11px] font-semibold rounded-md bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 border border-emerald-400 dark:border-emerald-500/60 disabled:opacity-40 text-emerald-800 dark:text-emerald-300 transition-colors cursor-pointer whitespace-nowrap"
                title={`Koop eigen tankstation voor ${formatEur(localStation.buyCost)} en betaal slechts €0,60/L`}
              >
                Eigen Station ({formatEur(localStation.buyCost)})
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Destination Selector */}
      <div className="space-y-2">
        <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
          Bestemmingshaven kiezen (of klik op de kaart)
        </label>
        <select
          value={destPortId}
          onChange={(e) => setDestPortId(e.target.value)}
          className="w-full px-3 py-2 text-xs bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
        >
          {allPorts.filter((p) => p.id !== currentPort.id).map((p) => {
            const pPlan = computeVoyagePlan(
              currentPort.id,
              p.id,
              ship,
              weatherCells,
              customPorts
            );
            const bp = builtPorts[p.id];
            const statusText = !bp
              ? 'Stadshaven (hogere kosten)'
              : !canPortHandleShip(bp, ship.classId)
                ? `Eigen ${PORT_TIER_SPECS[bp.tier].label} (te klein/ondiep)`
                : `Eigen ${PORT_TIER_SPECS[bp.tier].label} (goedkoop)`;
            return (
              <option key={p.id} value={p.id}>
                {p.name} — {formatDurationHours(pPlan.durationHours)} · {statusText}
              </option>
            );
          })}
        </select>
      </div>

      {/* Info when destination is public Stadshaven OR Warning when own built terminal is too small/shallow */}
      {destPort && !destBuilt && (
        <div className="p-3 rounded-lg bg-sky-50 dark:bg-[#0b1622] border border-sky-300 dark:border-sky-700/50 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sky-800 dark:text-sky-300 font-semibold">
              Publieke Stadshaven {destPort.name}
            </span>
            <button
              type="button"
              onClick={() => onOpenPortManager(destPort.id)}
              className="text-amber-700 hover:text-amber-600 dark:text-amber-400 dark:hover:text-amber-300 font-semibold cursor-pointer"
            >
              Eigen haven bouwen
            </button>
          </div>
          <p className="text-slate-700 dark:text-slate-300 text-[11px] leading-relaxed">
            U kunt direct varen naar deze stadshaven, maar betaalt hogere inlaad- en ontlaadkosten.
            Bouw uw eigen haven hier (of aan de kust) voor ~75% goedkopere havenkosten!
          </p>
        </div>
      )}

      {destPort && destBuilt && !destSupports && (() => {
        const reqDepth = getRequiredDepthForSize(shipClassToSize(ship.classId));
        const tooShallow = (destBuilt.depthLevel || 1) < reqDepth;
        return (
          <div className="p-3.5 rounded-lg bg-amber-50 dark:bg-[#0b1622] border border-amber-400 dark:border-amber-500/60 space-y-2.5 text-xs">
            <div className="flex items-start gap-2 text-amber-800 dark:text-amber-300 font-semibold">
              <Building2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {tooShallow
                  ? `Havenvloer eigen haven ${destPort.name} te ondiep (${DEPTH_SPECS[destBuilt.depthLevel || 1].meters}m)`
                  : `Eigen haven ${destPort.name} mist geschikt laad-/losstation`}
              </span>
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              {tooShallow
                ? `Verdiep eerst de havenvloer van ${destPort.name} naar ${DEPTH_SPECS[reqDepth].meters}m in Havenbeheer.`
                : `Breid een station in ${destPort.name} uit (plus voldoende diepte en personeel) voor dit schip.`}
            </p>
            <button
              type="button"
              onClick={() => onOpenPortManager(destPort.id)}
              className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold rounded-lg cursor-pointer"
            >
              Haven &amp; Stations Beheren in {destPort.name}
            </button>
          </div>
        );
      })()}

      {/* Route Analysis */}
      {plan && (
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-2 text-xs tabular-nums">
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Afstand &amp; Vaartijd</span>
            <span className="text-slate-900 dark:text-white font-mono font-semibold">
              {plan.distanceNm.toLocaleString('nl-NL')} nm · {formatDurationHours(plan.durationHours)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Benodigde brandstof</span>
            <span
              className={`font-mono font-semibold ${
                !hasAnyFuel
                  ? 'text-rose-600 dark:text-rose-400'
                  : hasEnoughFuelForAll
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {plan.fuelLiters.toFixed(1)} L{' '}
              {!hasAnyFuel
                ? '(Tank leeg!)'
                : !hasEnoughFuelForAll
                  ? '(Onderweg tanken)'
                  : ''}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Verwacht weer</span>
            <span
              className="font-semibold"
              style={{ color: WEATHER_LABELS[plan.weather.dominant].color }}
            >
              {WEATHER_LABELS[plan.weather.dominant].label}
            </span>
          </div>

          {!plan.withinShipRange && (
            <div className="p-2.5 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-700/60 text-rose-800 dark:text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Deze tocht ({formatDurationHours(plan.durationHours)}) is te lang voor een{' '}
                {spec.name} (max {spec.maxVoyageHours}u). Koop een groter schip in de Scheepswerf.
              </span>
            </div>
          )}

          {plan.withinShipRange && plan.longVoyageEventsEnabled && (
            <div className="p-2 rounded bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/50 text-amber-800 dark:text-amber-200 text-[11px]">
              Tocht langer dan 3 uur: kans op maritieme evenementen en piraten
              {plan.hasPirateRisk ? ' (verhoogd risico in deze regio!).' : '.'}
            </div>
          )}
        </div>
      )}

      {/* Cargo Contracts */}
      {plan && plan.withinShipRange && originSupports && destSupports && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Box className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>Vrachtcontracten laden</span>
            </span>
            <span className="font-mono text-amber-600 dark:text-amber-400 tabular-nums">
              {loadedContainers} / {maxContainers} TEU
            </span>
          </div>

          <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
            {offers.map((offer) => {
              const checked = selectedOfferIds.includes(offer.id);
              return (
                <button
                  key={offer.id}
                  type="button"
                  onClick={() => toggleOffer(offer.id)}
                  className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                    checked
                      ? 'bg-amber-500/15 border-amber-500/80 text-slate-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-[#0b1622] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{offer.cargoName}</span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
                      €{offer.payoutPerContainer}/TEU
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {offer.category} · {offer.containers} containers beschikbaar
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-xs tabular-nums">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>Inlaadkosten ({currentBuilt ? 'Eigen haven · goedkoop' : 'Stadshaven'})</span>
              <span
                className={`font-mono ${
                  currentBuilt
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                -{formatEur(originFees.loadingFee)}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span>Ontlaadkosten ({destBuilt ? 'Eigen haven · goedkoop' : 'Stadshaven'})</span>
              <span
                className={`font-mono ${
                  destBuilt
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                -{formatEur(destFees.unloadingFee)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-slate-700 dark:text-slate-300 font-medium">
                Netto winst (na laden &amp; lossen)
              </span>
              <span className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">
                {formatEur(Math.max(0, netProfit))}
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={!canSail}
            onClick={async () => {
              setBusy(true);
              try {
                await onStartVoyage(ship.id, destPortId, selectedOfferIds);
              } finally {
                setBusy(false);
              }
            }}
            className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Navigation className="w-4 h-4" />
            <span>{busy ? 'Laden starten...' : 'Laden & Uitvaren'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
