import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Droplets,
  Fuel,
  Lock,
  MapPin,
  Navigation,
  Plus,
  Ship,
  X,
} from 'lucide-react';
import {
  formatDurationHours,
  formatEur,
  FUEL_BOAT_BUY_COST,
  FUEL_BOAT_CARGO_CAPACITY_LITERS,
  FUEL_BOAT_FILL_PRICE_PER_LITER,
  FUEL_BOAT_MAX_RANGE_NM,
  FUEL_BOAT_MAX_SLOTS_PER_STATION,
  FUEL_BOAT_PROPULSION_CAPACITY_LITERS,
  FUEL_BOAT_REFUEL_PRICE_PER_LITER,
  FUEL_BOAT_SLOT_COST,
  FuelBoat,
  FuelStation,
  getFuelBoatMissionMetrics,
  getShipTankCapacity,
  haversineNm,
  interpolateShipPosition,
  PlayerShip,
} from '../shared/maritime';
import { getRequiredRankForUnlock, hasRankForUnlock } from '../shared/ranks';

interface FuelBoatsModalProps {
  balance: number;
  xp?: number;
  customFuelStations: FuelStation[];
  fuelBoats: FuelBoat[];
  ships: PlayerShip[];
  onClose: () => void;
  onStartFuelBuild: () => void;
  onBuySlot: (stationId: string) => Promise<void>;
  onBuyBoat: (stationId: string, name: string) => Promise<void>;
  onFillBoat: (boatId: string, tank: 'propulsion' | 'cargo' | 'both') => Promise<void>;
  onSendBoat: (boatId: string, targetShipId: string) => Promise<void>;
}

export function FuelBoatsModal({
  balance,
  xp = 0,
  customFuelStations,
  fuelBoats,
  ships,
  onClose,
  onStartFuelBuild,
  onBuySlot,
  onBuyBoat,
  onFillBoat,
  onSendBoat,
}: FuelBoatsModalProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [boatNames, setBoatNames] = useState<Record<string, string>>({});
  const [mobileTopCollapsed, setMobileTopCollapsed] = useState(false);
  const boatRankOk = hasRankForUnlock(xp, 'fuel_boat');
  const boatReqRank = getRequiredRankForUnlock('fuel_boat');

  const sailingShips = ships.filter(
    (s): s is PlayerShip & { voyage: NonNullable<PlayerShip['voyage']> } => Boolean(s.voyage)
  );

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl max-h-[92vh] rounded-3xl bg-[#fffef9] dark:bg-[#11243a] border-2 border-sky-200 dark:border-sky-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="p-3 sm:p-4 border-b-2 border-sky-200/80 dark:border-sky-800/80 bg-gradient-to-r from-amber-50 via-orange-50 to-sky-50 dark:from-[#0f2238] dark:to-[#11243a] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-amber-400 border-b-4 border-amber-600 flex items-center justify-center shrink-0">
                <Fuel className="w-5 h-5 text-slate-950" />
              </div>
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-extrabold text-sky-950 dark:text-white truncate">
                  Fuelboten ({fuelBoats.length})
                </h2>
                {!mobileTopCollapsed && (
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-sky-300">
                    Koop eerst een plaats bij je eigen fuel station, daarna de boot. Tank varende schepen bij binnen {FUEL_BOAT_MAX_RANGE_NM} nm (€{FUEL_BOAT_REFUEL_PRICE_PER_LITER.toFixed(2)}/L).
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileTopCollapsed((v) => !v)}
                className="sm:hidden px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 text-[11px] font-bold text-sky-900 dark:text-sky-100 flex items-center gap-1 cursor-pointer"
              >
                {mobileTopCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                <span>{mobileTopCollapsed ? 'Info' : 'Inklappen'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white dark:bg-[#17304c] border-2 border-sky-200 dark:border-sky-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-sky-900 dark:text-sky-100 cursor-pointer"
                aria-label="Sluiten"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {!mobileTopCollapsed && (
            <div className="mt-2.5 flex items-center gap-2 flex-wrap text-[11px] font-bold">
              <span className="px-2.5 py-1 rounded-xl bg-white/90 dark:bg-[#0b1929] border border-sky-200 dark:border-sky-800 text-sky-950 dark:text-sky-100 tabular-nums">
                Saldo: {formatEur(balance)}
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-amber-100/80 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200">
                Vullen station: €{FUEL_BOAT_FILL_PRICE_PER_LITER.toFixed(2)}/L
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-orange-100/80 dark:bg-orange-950/40 border border-orange-300 dark:border-orange-700 text-orange-950 dark:text-orange-200">
                Bijtanken op zee: €{FUEL_BOAT_REFUEL_PRICE_PER_LITER.toFixed(2)}/L
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-cyan-100/80 dark:bg-cyan-950/40 border border-cyan-300 dark:border-cyan-700 text-cyan-950 dark:text-cyan-200">
                Bereik: {FUEL_BOAT_MAX_RANGE_NM} nm
              </span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
          {customFuelStations.length === 0 ? (
            <div className="p-6 rounded-2xl bg-sky-50/70 dark:bg-[#0e2035] border-2 border-dashed border-sky-300 dark:border-sky-700 text-center space-y-3">
              <MapPin className="w-8 h-8 text-amber-500 mx-auto" />
              <div className="text-sm font-extrabold text-sky-950 dark:text-white">
                Je hebt nog geen eigen fuel station
              </div>
              <p className="text-xs font-semibold text-slate-600 dark:text-sky-300 max-w-md mx-auto">
                Bouw eerst een eigen fuel station aan de kust op de wereldkaart. Daarna kun je daar een fuelboot-plaats en een fuelboot kopen.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartFuelBuild();
                }}
                className="playful-btn px-4 py-2.5 rounded-2xl bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                Eigen Fuel Station bouwen op kaart
              </button>
            </div>
          ) : (
            customFuelStations.map((station) => {
              const slots = Math.max(0, Math.floor(station.fuelBoatSlots || 0));
              const stationBoats = fuelBoats.filter((b) => b.stationId === station.id);
              const freeSlots = Math.max(0, slots - stationBoats.length);
              const canBuySlot =
                boatRankOk &&
                slots < FUEL_BOAT_MAX_SLOTS_PER_STATION &&
                balance >= FUEL_BOAT_SLOT_COST;
              const canBuyBoat = boatRankOk && freeSlots > 0 && balance >= FUEL_BOAT_BUY_COST;

              return (
                <div
                  key={station.id}
                  className="p-3.5 sm:p-4 rounded-2xl bg-sky-50/70 dark:bg-[#0e2035] border-2 border-sky-200 dark:border-sky-800 space-y-3.5"
                >
                  {/* Station header & Slot / Boat purchase */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-sky-950 dark:text-white">
                          {station.name}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-amber-200/80 dark:bg-amber-900/50 text-amber-950 dark:text-amber-200 text-[10px] font-extrabold tabular-nums">
                          {stationBoats.length}/{slots} boten · max {FUEL_BOAT_MAX_SLOTS_PER_STATION} plaatsen
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-slate-500 dark:text-sky-300 mt-0.5">
                        Stap 1: Koop een fuelboot-plaats ({formatEur(FUEL_BOAT_SLOT_COST)}). Stap 2: Koop de fuelboot ({formatEur(FUEL_BOAT_BUY_COST)}).
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <button
                        type="button"
                        disabled={!canBuySlot || busyKey !== null}
                        onClick={() => runAction(`slot-${station.id}`, () => onBuySlot(station.id))}
                        className="px-3 py-2 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 border-b-2 border-sky-600 disabled:border-transparent text-slate-950 text-xs font-extrabold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        {!boatRankOk ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        <span>
                          {!boatRankOk
                            ? `Rang ${boatReqRank.level} (${boatReqRank.title})`
                            : slots >= FUEL_BOAT_MAX_SLOTS_PER_STATION
                              ? 'Max plaatsen'
                              : `Plaats · ${formatEur(FUEL_BOAT_SLOT_COST)}`}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Buy Boat row (shown when station has at least 1 slot) */}
                  {slots > 0 && freeSlots > 0 && (
                    <div className="p-3 rounded-xl bg-white dark:bg-[#11243a] border border-amber-300 dark:border-amber-600/60 flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <input
                        type="text"
                        maxLength={28}
                        placeholder={`Naam voor fuelboot (optioneel)`}
                        value={boatNames[station.id] || ''}
                        onChange={(e) =>
                          setBoatNames((prev) => ({ ...prev, [station.id]: e.target.value }))
                        }
                        className="flex-1 px-3 py-2 rounded-xl bg-sky-50 dark:bg-[#0b1929] border border-sky-200 dark:border-sky-700 text-xs font-semibold text-sky-950 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
                      />
                      <button
                        type="button"
                        disabled={!canBuyBoat || busyKey !== null}
                        onClick={() =>
                          runAction(`buy-${station.id}`, async () => {
                            await onBuyBoat(station.id, (boatNames[station.id] || '').trim());
                            setBoatNames((prev) => ({ ...prev, [station.id]: '' }));
                          })
                        }
                        className="px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 border-b-2 border-amber-600 disabled:border-transparent text-slate-950 text-xs font-extrabold cursor-pointer whitespace-nowrap"
                      >
                        Fuelboot kopen · {formatEur(FUEL_BOAT_BUY_COST)}
                      </button>
                    </div>
                  )}

                  {/* Station's Fuel Boats */}
                  {stationBoats.length === 0 ? (
                    <div className="text-[11px] font-semibold text-slate-500 dark:text-sky-300 italic">
                      {slots === 0
                        ? 'Koop eerst een plaats hierboven om een fuelboot bij dit station te kunnen plaatsen.'
                        : 'Je hebt een vrije plaats! Koop hierboven je fuelboot.'}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {stationBoats.map((boat) => {
                        const propPct = Math.round(
                          (boat.propulsionFuelLiters / FUEL_BOAT_PROPULSION_CAPACITY_LITERS) * 100
                        );
                        const cargoPct = Math.round(
                          (boat.cargoFuelLiters / FUEL_BOAT_CARGO_CAPACITY_LITERS) * 100
                        );
                        const propSpace = Math.max(
                          0,
                          FUEL_BOAT_PROPULSION_CAPACITY_LITERS - boat.propulsionFuelLiters
                        );
                        const cargoSpace = Math.max(
                          0,
                          FUEL_BOAT_CARGO_CAPACITY_LITERS - boat.cargoFuelLiters
                        );
                        const propCost = Number((propSpace * FUEL_BOAT_FILL_PRICE_PER_LITER).toFixed(2));
                        const cargoCost = Number((cargoSpace * FUEL_BOAT_FILL_PRICE_PER_LITER).toFixed(2));
                        const bothCost = Number(((propSpace + cargoSpace) * FUEL_BOAT_FILL_PRICE_PER_LITER).toFixed(2));
                        const mission = boat.mission;

                        return (
                          <div
                            key={boat.id}
                            className="p-3.5 rounded-2xl bg-white dark:bg-[#11243a] border-2 border-sky-200/90 dark:border-sky-800 space-y-3"
                          >
                            {/* Boat title + status */}
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                <Ship className="w-4 h-4 text-amber-500 shrink-0" />
                                <span className="font-extrabold text-sm text-sky-950 dark:text-white">
                                  {boat.name}
                                </span>
                              </div>
                              {mission ? (
                                <span className="px-2.5 py-1 rounded-xl bg-amber-100 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-[11px] font-extrabold text-amber-950 dark:text-amber-200 tabular-nums">
                                  {mission.phase === 'outbound'
                                    ? `Onderweg naar ${mission.targetShipName} (${Math.round(mission.progress * 100)}%)`
                                    : `Terugreis naar ${station.name} (${Math.round(mission.progress * 100)}%)`}
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-700 text-[11px] font-extrabold text-emerald-900 dark:text-emerald-200">
                                  Ligt klaar
                                </span>
                              )}
                            </div>

                            {/* Two separate tanks */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {/* Propulsion tank */}
                              <div className="p-2.5 rounded-xl bg-sky-50/80 dark:bg-[#0b1929] border border-sky-200 dark:border-sky-800 space-y-1.5">
                                <div className="flex items-center justify-between text-[11px] font-bold">
                                  <span className="flex items-center gap-1 text-sky-900 dark:text-sky-100">
                                    <Navigation className="w-3.5 h-3.5 text-sky-500" />
                                    Vaar fuel (eigen)
                                  </span>
                                  <span className="tabular-nums text-sky-700 dark:text-sky-300">
                                    {Math.round(boat.propulsionFuelLiters).toLocaleString('nl-NL')} /{' '}
                                    {FUEL_BOAT_PROPULSION_CAPACITY_LITERS.toLocaleString('nl-NL')} L
                                  </span>
                                </div>
                                <div className="h-2 rounded-full bg-sky-200/80 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full bg-sky-500 transition-all duration-300"
                                    style={{ width: `${propPct}%` }}
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={Boolean(mission) || propSpace < 1 || balance < propCost || busyKey !== null}
                                  onClick={() =>
                                    runAction(`fill-p-${boat.id}`, () => onFillBoat(boat.id, 'propulsion'))
                                  }
                                  className="w-full py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 text-[11px] font-extrabold cursor-pointer"
                                >
                                  {propSpace < 1 ? 'Vaar fuel vol' : `Vul vaar fuel · ${formatEur(propCost)}`}
                                </button>
                              </div>

                              {/* Separate cargo fuel tank */}
                              <div className="p-2.5 rounded-xl bg-amber-50/80 dark:bg-[#0b1929] border border-amber-200 dark:border-amber-800/70 space-y-1.5">
                                <div className="flex items-center justify-between text-[11px] font-bold">
                                  <span className="flex items-center gap-1 text-amber-950 dark:text-amber-100">
                                    <Droplets className="w-3.5 h-3.5 text-amber-500" />
                                    Bunkertank (voor schepen)
                                  </span>
                                  <span className="tabular-nums text-amber-800 dark:text-amber-300">
                                    {Math.round(boat.cargoFuelLiters).toLocaleString('nl-NL')} /{' '}
                                    {FUEL_BOAT_CARGO_CAPACITY_LITERS.toLocaleString('nl-NL')} L
                                  </span>
                                </div>
                                <div className="h-2 rounded-full bg-amber-200/80 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full bg-amber-500 transition-all duration-300"
                                    style={{ width: `${cargoPct}%` }}
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={Boolean(mission) || cargoSpace < 1 || balance < cargoCost || busyKey !== null}
                                  onClick={() =>
                                    runAction(`fill-c-${boat.id}`, () => onFillBoat(boat.id, 'cargo'))
                                  }
                                  className="w-full py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 text-[11px] font-extrabold cursor-pointer"
                                >
                                  {cargoSpace < 1 ? 'Bunkertank vol' : `Vul bunkertank · ${formatEur(cargoCost)}`}
                                </button>
                              </div>
                            </div>

                            {!mission && propSpace >= 1 && cargoSpace >= 1 && (
                              <button
                                type="button"
                                disabled={balance < bothCost || busyKey !== null}
                                onClick={() =>
                                  runAction(`fill-b-${boat.id}`, () => onFillBoat(boat.id, 'both'))
                                }
                                className="w-full py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 border-b-2 border-emerald-600 disabled:border-transparent text-slate-950 text-[11px] font-extrabold cursor-pointer"
                              >
                                Beide tanks helemaal vullen · {formatEur(bothCost)}
                              </button>
                            )}

                            {/* Send to sailing cargo ship */}
                            {!mission && (
                              <div className="pt-2 border-t border-sky-200/70 dark:border-sky-800/70 space-y-2">
                                <div className="text-[11px] font-extrabold text-sky-950 dark:text-sky-100">
                                  Stuur naar varend vrachtschip (max {FUEL_BOAT_MAX_RANGE_NM} nm · €{FUEL_BOAT_REFUEL_PRICE_PER_LITER.toFixed(2)}/L)
                                </div>
                                {sailingShips.length === 0 ? (
                                  <div className="text-[11px] font-semibold text-slate-500 dark:text-sky-400">
                                    Er varen momenteel geen vrachtschepen om bij te tanken.
                                  </div>
                                ) : (
                                  <div className="space-y-1.5">
                                    {sailingShips.map((target) => {
                                      const pos = interpolateShipPosition(
                                        target.voyage.waypoints,
                                        target.voyage.progress
                                      );
                                      const distNm = haversineNm(
                                        station.lon,
                                        station.lat,
                                        pos.lon,
                                        pos.lat
                                      );
                                      const inRange = distNm <= FUEL_BOAT_MAX_RANGE_NM;
                                      const metrics = getFuelBoatMissionMetrics(distNm);
                                      const maxTank = getShipTankCapacity(target);
                                      const missingLiters = Math.max(0, maxTank - target.fuelLiters);
                                      const shipFuelPct = Math.round((target.fuelLiters / maxTank) * 100);
                                      const deliverable = Math.min(missingLiters, boat.cargoFuelLiters);
                                      const estCost = deliverable * FUEL_BOAT_REFUEL_PRICE_PER_LITER;
                                      const enoughPropFuel =
                                        boat.propulsionFuelLiters >= metrics.roundTripFuelLiters;
                                      const canSend =
                                        inRange &&
                                        missingLiters >= 1 &&
                                        boat.cargoFuelLiters >= 100 &&
                                        enoughPropFuel;

                                      let disabledReason = '';
                                      if (!inRange) disabledReason = 'Buiten bereik';
                                      else if (missingLiters < 1) disabledReason = 'Tank vol';
                                      else if (boat.cargoFuelLiters < 100) disabledReason = 'Bunkertank leeg';
                                      else if (!enoughPropFuel) disabledReason = 'Te weinig vaar fuel';

                                      return (
                                        <div
                                          key={target.id}
                                          className="p-2.5 rounded-xl bg-sky-50/70 dark:bg-[#0b1929] border border-sky-200 dark:border-sky-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                        >
                                          <div className="min-w-0">
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              <span className="text-xs font-extrabold text-sky-950 dark:text-white">
                                                {target.name}
                                              </span>
                                              <span
                                                className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold tabular-nums ${
                                                  inRange
                                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                                    : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                                                }`}
                                              >
                                                {Math.round(distNm)} nm {inRange ? '· Binnen bereik' : '· Te ver'}
                                              </span>
                                            </div>
                                            <div className="text-[10.5px] font-semibold text-slate-600 dark:text-sky-300 mt-0.5 tabular-nums">
                                              Tank: {shipFuelPct}% ({Math.round(missingLiters).toLocaleString('nl-NL')} L tekort) ·{' '}
                                              ±{formatDurationHours(metrics.durationHours)} heen · Vaar fuel heen/terug:{' '}
                                              {metrics.roundTripFuelLiters.toLocaleString('nl-NL')} L · ±{formatEur(estCost)}
                                            </div>
                                          </div>
                                          <button
                                            type="button"
                                            disabled={!canSend || busyKey !== null}
                                            onClick={() =>
                                              runAction(`send-${boat.id}-${target.id}`, () =>
                                                onSendBoat(boat.id, target.id)
                                              )
                                            }
                                            className="px-3 py-1.5 rounded-xl bg-orange-400 hover:bg-orange-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 border-b-2 border-orange-600 disabled:border-transparent text-slate-950 text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
                                          >
                                            {canSend ? 'Stuur tankboot' : disabledReason}
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Active mission progress bar */}
                            {mission && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-600 dark:text-sky-300 tabular-nums">
                                  <span>
                                    {mission.phase === 'outbound'
                                      ? `Vaart naar ${mission.targetShipName} (${Math.round(mission.distanceNm)} nm)`
                                      : `Keert terug naar ${station.name}`}
                                  </span>
                                  <span>
                                    {Math.max(1, Math.ceil((1 - mission.progress) * mission.durationHours * 60))} min over
                                  </span>
                                </div>
                                <div className="h-2 rounded-full bg-amber-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full bg-orange-500 transition-all duration-300"
                                    style={{ width: `${Math.round(mission.progress * 100)}%` }}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
