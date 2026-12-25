import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ListOrdered,
  Navigation,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  BuiltPort,
  canPortHandleShip,
  computeVoyagePlan,
  formatDurationHours,
  formatEur,
  FuelStation,
  getLocationById,
  MAX_ROUTE_SCHEDULE_STOPS,
  OilRig,
  PlayerShip,
  PortCity,
  ROUTE_SCHEDULE_STOP_FEE_EUR,
} from '../shared/maritime';

interface RouteScheduleCardProps {
  ship: PlayerShip;
  balance: number;
  builtPorts: Record<string, BuiltPort>;
  customPorts: PortCity[];
  customRigs: OilRig[];
  customFuelStations: FuelStation[];
  allPorts: PortCity[];
  allRigs: OilRig[];
  allFuelStations: FuelStation[];
  isDockedIdle: boolean;
  onAddStop?: (shipId: string, destinationPortId: string) => Promise<void>;
  onRemoveStop?: (shipId: string, index: number) => Promise<void>;
  onMoveStop?: (shipId: string, index: number, direction: 'up' | 'down') => Promise<void>;
  onClearSchedule?: (shipId: string) => Promise<void>;
  onToggleAuto?: (shipId: string, autoFollow: boolean) => Promise<void>;
  onStartNextStop?: (shipId: string) => Promise<void>;
  onSelectForCargoPlanning?: (destinationPortId: string) => void;
}

export function RouteScheduleCard({
  ship,
  balance,
  builtPorts,
  customPorts,
  customRigs,
  customFuelStations,
  allPorts,
  allRigs,
  allFuelStations,
  isDockedIdle,
  onAddStop,
  onRemoveStop,
  onMoveStop,
  onClearSchedule,
  onToggleAuto,
  onStartNextStop,
  onSelectForCargoPlanning,
}: RouteScheduleCardProps) {
  const schedule = useMemo(
    () => (Array.isArray(ship.routeSchedule) ? ship.routeSchedule : []),
    [ship.routeSchedule]
  );
  const [expanded, setExpanded] = useState(schedule.length > 0);
  const [selectedAddId, setSelectedAddId] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (schedule.length > 0) setExpanded(true);
  }, [schedule.length]);

  const lastAnchorId =
    schedule.length > 0
      ? schedule[schedule.length - 1]
      : ship.voyage?.destinationPortId ?? ship.currentPortId;

  const isAddValid = useMemo(() => {
    if (!selectedAddId || selectedAddId === lastAnchorId) return false;
    return Boolean(getLocationById(selectedAddId, customPorts, customRigs, customFuelStations));
  }, [selectedAddId, lastAnchorId, customPorts, customRigs, customFuelStations]);

  useEffect(() => {
    if (isAddValid) return;
    const candidate =
      allPorts.find((p) => p.id !== lastAnchorId && (!builtPorts[p.id] || canPortHandleShip(builtPorts[p.id], ship.classId))) ||
      allRigs.find((r) => r.id !== lastAnchorId) ||
      allFuelStations.find((f) => f.id !== lastAnchorId);
    setSelectedAddId(candidate?.id || '');
  }, [isAddValid, lastAnchorId, allPorts, allRigs, allFuelStations, builtPorts, ship.classId]);

  if (!onAddStop) return null;

  const selectedAddLoc = selectedAddId
    ? getLocationById(selectedAddId, customPorts, customRigs, customFuelStations)
    : undefined;
  const selectedAddBuilt = selectedAddId ? builtPorts[selectedAddId] : undefined;
  const addTooShallow = Boolean(selectedAddBuilt && !canPortHandleShip(selectedAddBuilt, ship.classId));
  const isFull = schedule.length >= MAX_ROUTE_SCHEDULE_STOPS;
  const canAfford = balance >= ROUTE_SCHEDULE_STOP_FEE_EUR;
  const canAdd = !busy && !isFull && canAfford && isAddValid && !addTooShallow;

  const nextStopId = schedule[0];
  const nextStopLoc = nextStopId
    ? getLocationById(nextStopId, customPorts, customRigs, customFuelStations)
    : undefined;
  const nextStopPlan =
    isDockedIdle && ship.currentPortId && nextStopId && nextStopId !== ship.currentPortId
      ? computeVoyagePlan(
          ship.currentPortId,
          nextStopId,
          ship,
          [],
          customPorts,
          customRigs,
          customFuelStations
        )
      : null;
  const nextStopBuilt = nextStopId ? builtPorts[nextStopId] : undefined;
  const nextStopTooShallow = Boolean(nextStopBuilt && !canPortHandleShip(nextStopBuilt, ship.classId));
  const nextStopEnoughFuel = nextStopPlan ? ship.fuelLiters >= nextStopPlan.fuelLiters : false;
  const canLaunchNext =
    isDockedIdle &&
    Boolean(onStartNextStop) &&
    Boolean(nextStopPlan?.withinShipRange) &&
    !nextStopTooShallow &&
    nextStopEnoughFuel &&
    !busy;

  const locationKindLabel = (id: string) => {
    const loc = getLocationById(id, customPorts, customRigs, customFuelStations);
    if (!loc) return 'Onbekend';
    if (loc.kind === 'rig') return loc.rig?.isCustom ? 'Eigen boorplatform' : 'Boorplatform';
    if (loc.kind === 'fuel') return loc.fuelStation?.isCustom ? 'Eigen tankstation' : 'Fuel station';
    if (loc.port?.isSmallPort) return 'Kleine haven';
    return builtPorts[id] ? 'Eigen haven' : 'Stadshaven';
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-2.5 shadow-sm">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-xl bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
            <ListOrdered className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>Vaarschema</span>
              <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-[10px] font-mono font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">
                {schedule.length}/{MAX_ROUTE_SCHEDULE_STOPS}
              </span>
            </div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {nextStopLoc
                ? `Volgende stop: ${nextStopLoc.name}`
                : `${formatEur(ROUTE_SCHEDULE_STOP_FEE_EUR)} per extra bestemming`}
            </div>
          </div>
        </div>
        <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 shrink-0">
          {expanded ? 'Verberg' : 'Openen'}
        </span>
      </button>

      {expanded && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-2.5">
          {onToggleAuto && (
            <label className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                  Automatisch doorvaren
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                  {ship.autoFollowSchedule
                    ? 'Vertrekt zelf na aankomst als er genoeg brandstof is'
                    : 'Wacht in elke haven zodat je kan tanken of handelen'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={Boolean(ship.autoFollowSchedule)}
                disabled={busy}
                onChange={(e) => runAction(() => onToggleAuto(ship.id, e.target.checked))}
                className="w-4 h-4 accent-indigo-500 shrink-0 cursor-pointer"
              />
            </label>
          )}

          {/* Bestaande stops */}
          {schedule.length === 0 ? (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-white dark:bg-[#09131d] border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-2.5 leading-snug">
              Nog geen stops gepland. Voeg havens, boorplatformen of tankstations toe waar{' '}
              <strong>{ship.name}</strong> langs moet ({formatEur(ROUTE_SCHEDULE_STOP_FEE_EUR)} per extra bestemming).
            </div>
          ) : (
            <div className="space-y-1.5">
              {schedule.map((stopId, idx) => {
                const loc = getLocationById(stopId, customPorts, customRigs, customFuelStations);
                const isFirst = idx === 0;
                const isLast = idx === schedule.length - 1;
                return (
                  <div
                    key={`${stopId}-${idx}`}
                    className={`flex items-center gap-2 p-2 rounded-xl border text-xs ${
                      isFirst
                        ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-300 dark:border-indigo-700/60'
                        : 'bg-white dark:bg-[#09131d] border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-lg text-[10px] font-extrabold font-mono flex items-center justify-center shrink-0 ${
                        isFirst
                          ? 'bg-indigo-500 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-slate-900 dark:text-white truncate text-[11px]">
                        {loc?.name || stopId}
                      </div>
                      <div className="text-[9px] text-slate-500 dark:text-slate-400">
                        {locationKindLabel(stopId)}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onMoveStop && (
                        <>
                          <button
                            type="button"
                            disabled={busy || isFirst}
                            onClick={() => runAction(() => onMoveStop(ship.id, idx, 'up'))}
                            title="Omhoog"
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busy || isLast}
                            onClick={() => runAction(() => onMoveStop(ship.id, idx, 'down'))}
                            title="Omlaag"
                            className="p-1 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                        </>
                      )}
                      {onRemoveStop && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => runAction(() => onRemoveStop(ship.id, idx))}
                          title="Verwijderen (geen terugbetaling)"
                          className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Direct vertrekken naar stop #1 als het schip stil ligt */}
              {isDockedIdle && nextStopLoc && nextStopPlan && (
                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-700/60 space-y-2">
                  <div className="flex items-center justify-between text-[10px] text-indigo-900 dark:text-indigo-200 tabular-nums">
                    <span className="font-bold">Volgende stop: {nextStopLoc.name}</span>
                    <span>
                      {formatDurationHours(nextStopPlan.durationHours)} ·{' '}
                      {Math.ceil(nextStopPlan.fuelLiters).toLocaleString('nl-NL')} L
                    </span>
                  </div>
                  {!nextStopEnoughFuel && (
                    <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                      Te weinig brandstof ({Math.floor(ship.fuelLiters).toLocaleString('nl-NL')} L in tank). Tank eerst bij.
                    </div>
                  )}
                  {nextStopTooShallow && (
                    <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                      Uw eigen haven in {nextStopLoc.name} is te ondiep voor dit schip.
                    </div>
                  )}
                  {!nextStopPlan.withinShipRange && (
                    <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                      Te ver weg voor dit schip ({nextStopPlan.durationHours}u, max {nextStopPlan.maxShipHours}u).
                    </div>
                  )}
                  <div className="flex items-center gap-1.5">
                    {onStartNextStop && (
                      <button
                        type="button"
                        disabled={!canLaunchNext}
                        onClick={() => runAction(() => onStartNextStop(ship.id))}
                        className="flex-1 py-2 px-2.5 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white text-[11px] font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>Volgende stop starten</span>
                      </button>
                    )}
                    {onSelectForCargoPlanning && nextStopId !== ship.currentPortId && (
                      <button
                        type="button"
                        onClick={() => onSelectForCargoPlanning(nextStopId)}
                        className="py-2 px-2.5 bg-white hover:bg-indigo-100 dark:bg-[#09131d] dark:hover:bg-indigo-900/40 border border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200 text-[11px] font-bold rounded-xl cursor-pointer shrink-0"
                      >
                        Met lading
                      </button>
                    )}
                  </div>
                </div>
              )}

              {onClearSchedule && schedule.length > 1 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(() => onClearSchedule(ship.id))}
                  className="w-full py-1.5 px-2 rounded-lg text-[10px] font-bold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Hele schema wissen (geen terugbetaling)</span>
                </button>
              )}
            </div>
          )}

          {/* Extra bestemming toevoegen (€10.000) */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 space-y-1.5">
            <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300 block">
              Extra bestemming toevoegen ({formatEur(ROUTE_SCHEDULE_STOP_FEE_EUR)})
            </label>
            <div className="flex items-center gap-1.5">
              <select
                value={selectedAddId}
                onChange={(e) => setSelectedAddId(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-2 text-[11px] font-semibold bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100"
              >
                <optgroup label="Stadshavens">
                  {allPorts
                    .filter((p) => !p.isSmallPort && p.id !== lastAnchorId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {builtPorts[p.id] ? '★ ' : ''}
                        {p.name}
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Kleine havens">
                  {allPorts
                    .filter((p) => p.isSmallPort && p.id !== lastAnchorId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </optgroup>
                {allRigs.filter((r) => r.id !== lastAnchorId).length > 0 && (
                  <optgroup label="Boorplatformen">
                    {allRigs
                      .filter((r) => r.id !== lastAnchorId)
                      .map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.isCustom ? '★ ' : ''}
                          {r.name}
                        </option>
                      ))}
                  </optgroup>
                )}
                {allFuelStations.filter((f) => f.id !== lastAnchorId).length > 0 && (
                  <optgroup label="Fuel Stations">
                    {allFuelStations
                      .filter((f) => f.id !== lastAnchorId)
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.isCustom ? '★ ' : ''}
                          {f.name}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
              <button
                type="button"
                disabled={!canAdd}
                onClick={() => runAction(() => onAddStop(ship.id, selectedAddId))}
                className="py-2 px-3 bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-slate-950 font-bold text-[11px] rounded-xl flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>€10k</span>
              </button>
            </div>
            {addTooShallow && selectedAddLoc && (
              <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                Uw eigen haven in {selectedAddLoc.name} is te ondiep voor dit schip.
              </div>
            )}
            {!canAfford && (
              <div className="text-[10px] font-bold text-rose-700 dark:text-rose-300">
                Minimaal {formatEur(ROUTE_SCHEDULE_STOP_FEE_EUR)} saldo nodig.
              </div>
            )}
            {isFull && (
              <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                Maximaal {MAX_ROUTE_SCHEDULE_STOPS} stops bereikt.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
