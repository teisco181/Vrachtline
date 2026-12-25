import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Navigation,
  Package,
  Ship,
  X,
} from 'lucide-react';
import {
  formatEur,
  getShipFreeCargo,
  NM_TO_KM,
  type PlayerShip,
} from '../shared/maritime';
import {
  formatContractCountdown,
  MAX_ACTIVE_CONTRACTS,
  type ShippingContract,
} from '../shared/contracts';

interface ContractsModalProps {
  contracts: ShippingContract[];
  nextContractAtMs: number | null;
  ships: PlayerShip[];
  selectedShipId: string | null;
  onPickup: (contractId: string, shipId: string) => Promise<void>;
  onDeliver: (contractId: string, shipId: string) => Promise<void>;
  onReject?: (contractId: string) => Promise<void>;
  onPlanRoute: (shipId: string | null, destPortId: string) => void;
  onClose: () => void;
}

export function ContractsModal({
  contracts,
  nextContractAtMs,
  ships,
  selectedShipId,
  onPickup,
  onDeliver,
  onReject,
  onPlanRoute,
  onClose,
}: ContractsModalProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isFull = contracts.length >= MAX_ACTIVE_CONTRACTS;
  const remainingMs =
    !isFull && typeof nextContractAtMs === 'number'
      ? Math.max(0, nextContractAtMs - nowMs)
      : 0;

  return (
    <div className="fixed inset-0 z-50 bg-sky-950/55 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="modal-pop w-full max-w-3xl max-h-[90vh] bg-[#fffef9] dark:bg-[#11243a] border-2 border-indigo-300 dark:border-indigo-500/50 rounded-[28px] flex flex-col overflow-hidden shadow-[0_20px_50px_rgba(14,74,116,0.28)]">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 sm:py-5 bg-gradient-to-r from-indigo-500 via-blue-500 to-sky-500 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/95 border-b-4 border-indigo-200 flex items-center justify-center shadow-sm shrink-0">
              <ClipboardList className="w-5 h-5 text-indigo-600" />
            </div>
            <div className="min-w-0">
              <h2
                className="text-xl sm:text-2xl font-bold text-white leading-tight drop-shadow truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Contracten
              </h2>
              <p className="text-[11px] sm:text-xs font-bold text-sky-50 mt-0.5 tabular-nums">
                {contracts.length}/{MAX_ACTIVE_CONTRACTS} actief · Elke 3 uur een nieuw contract
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="playful-btn p-2.5 rounded-2xl bg-white/90 hover:bg-white border-b-4 border-slate-300 text-slate-800 cursor-pointer shrink-0 shadow-sm"
            aria-label="Sluiten"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Timer Banner */}
          <div
            className={`p-3.5 rounded-2xl border-2 flex flex-wrap items-center justify-between gap-2 text-xs ${
              isFull
                ? 'bg-amber-50 dark:bg-amber-950/35 border-amber-300 dark:border-amber-700/60 text-amber-950 dark:text-amber-100'
                : 'bg-sky-50 dark:bg-[#0d2036] border-sky-200 dark:border-sky-700/60 text-sky-950 dark:text-sky-100'
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              <Clock className="w-4 h-4 shrink-0 text-indigo-600 dark:text-sky-400" />
              {isFull ? (
                <span>Maximum bereikt (3/3) — timer staat stil tot je een contract aflevert of afwijst.</span>
              ) : (
                <span>Volgend nieuw contract over:</span>
              )}
            </div>
            {!isFull && (
              <span className="px-3 py-1 rounded-xl bg-white dark:bg-[#09131d] border border-sky-300 dark:border-sky-700 font-mono font-extrabold text-sm text-indigo-700 dark:text-sky-300 tabular-nums">
                {formatContractCountdown(remainingMs)}
              </span>
            )}
          </div>

          {/* Contract List */}
          {contracts.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border-2 border-dashed border-slate-200 dark:border-slate-800 text-center space-y-1.5">
              <Package className="w-8 h-8 mx-auto text-slate-400" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-100">
                Geen actieve contracten op dit moment
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                De aftelklok loopt gewoon door — ook als je de game sluit!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {contracts.map((c) => {
                const isBusy = busyId === c.id;
                const distanceKm = Math.round(c.distanceNm * NM_TO_KM);
                const assignedShip = c.assignedShipId
                  ? ships.find((s) => s.id === c.assignedShipId) || null
                  : null;

                // Idle schepen die in de ophaalhaven liggen
                const dockedAtOrigin = ships.filter(
                  (s) =>
                    !s.voyage &&
                    !s.refuelDivert &&
                    s.activity === 'idle' &&
                    s.currentPortId === c.originPortId
                );
                const preferredOriginShip =
                  dockedAtOrigin.find(
                    (s) => s.id === selectedShipId && getShipFreeCargo(s) >= c.containers
                  ) ||
                  dockedAtOrigin.find((s) => getShipFreeCargo(s) >= c.containers) ||
                  null;
                const dockedWithoutSpace =
                  !preferredOriginShip && dockedAtOrigin.length > 0 ? dockedAtOrigin[0] : null;

                const canDeliverNow =
                  c.status === 'picked_up' &&
                  Boolean(assignedShip) &&
                  !assignedShip!.voyage &&
                  !assignedShip!.refuelDivert &&
                  assignedShip!.activity === 'idle' &&
                  assignedShip!.currentPortId === c.destPortId;

                const selectedShip = ships.find((s) => s.id === selectedShipId) || ships[0] || null;

                return (
                  <div
                    key={c.id}
                    className={`p-4 rounded-2xl border-2 space-y-3 transition-all shadow-sm ${
                      canDeliverNow
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-600'
                        : c.status === 'picked_up'
                          ? 'bg-sky-50/70 dark:bg-[#0d2138] border-sky-300 dark:border-sky-600/70'
                          : 'bg-white dark:bg-[#0b1622] border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    {/* Top row */}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                            {c.containers}× {c.goodName}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wide ${
                              canDeliverNow
                                ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                                : c.status === 'picked_up'
                                  ? 'bg-sky-500/20 text-sky-800 dark:text-sky-300'
                                  : 'bg-amber-400/25 text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            {canDeliverNow
                              ? 'Klaar om af te leveren'
                              : c.status === 'picked_up'
                                ? `Aan boord · ${assignedShip?.name || 'Schip'}`
                                : 'Op te halen'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {c.category} · {distanceKm.toLocaleString('nl-NL')} km (
                          {c.distanceNm.toLocaleString('nl-NL')} nm)
                        </div>
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        <div className="text-base sm:text-lg font-extrabold font-mono text-emerald-700 dark:text-emerald-400">
                          {formatEur(c.rewardEur)}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          Vast bedrag (+{c.bonusPct}% bonus)
                        </div>
                      </div>
                    </div>

                    {/* Route row */}
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#09131d] border border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {c.originPortName}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {c.destPortName}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Ophalen gratis · indicatie kosten ~{formatEur(c.estimatedCostsEur)}
                      </span>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      {c.status === 'open' ? (
                        <div className="w-full space-y-2">
                          {preferredOriginShip ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setBusyId(c.id);
                                try {
                                  await onPickup(c.id, preferredOriginShip.id);
                                } finally {
                                  setBusyId(null);
                                }
                              }}
                              className="playful-btn w-full py-2.5 px-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 border-b-4 border-emerald-600 disabled:opacity-60 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Package className="w-4 h-4 shrink-0" />
                              <span>
                                {isBusy
                                  ? 'Ophalen...'
                                  : `Ophalen met ${preferredOriginShip.name} (${c.containers} TEU · gratis)`}
                              </span>
                            </button>
                          ) : (
                            <div className="w-full flex flex-col sm:flex-row sm:items-center gap-2">
                              {dockedWithoutSpace ? (
                                <div className="flex-1 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                                  {dockedWithoutSpace.name} ligt in {c.originPortName}, maar heeft te weinig vrije ruimte ({getShipFreeCargo(dockedWithoutSpace)}/{c.containers} TEU vrij).
                                </div>
                              ) : (
                                <div className="flex-1 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                                  <Ship className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span>
                                    Vaar eerst met een schip naar <strong>{c.originPortName}</strong> om deze lading op te halen.
                                  </span>
                                </div>
                              )}
                              {!dockedWithoutSpace && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onPlanRoute(selectedShip?.id || null, c.originPortId);
                                    onClose();
                                  }}
                                  className="py-2 px-3.5 rounded-xl bg-sky-100 hover:bg-sky-200 dark:bg-sky-500/20 dark:hover:bg-sky-500/30 border-b-2 border-sky-300 dark:border-sky-700 text-sky-900 dark:text-sky-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                                >
                                  <Navigation className="w-3.5 h-3.5" />
                                  <span>Naar {c.originPortName}</span>
                                </button>
                              )}
                            </div>
                          )}

                          {onReject && (
                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                              {confirmRejectId === c.id ? (
                                <>
                                  <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 mr-auto">
                                    Weet je het zeker? Je moet wachten tot het volgende contract vrijkomt.
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setConfirmRejectId(null)}
                                    className="py-1.5 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold cursor-pointer"
                                  >
                                    Toch houden
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={async () => {
                                      setBusyId(c.id);
                                      try {
                                        await onReject(c.id);
                                        setConfirmRejectId(null);
                                      } finally {
                                        setBusyId(null);
                                      }
                                    }}
                                    className="py-1.5 px-3 rounded-lg bg-rose-500 hover:bg-rose-400 disabled:opacity-60 text-white text-[11px] font-bold cursor-pointer"
                                  >
                                    {isBusy ? 'Afwijzen...' : 'Ja, afwijzen'}
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmRejectId(c.id)}
                                  className="py-1.5 px-2.5 rounded-lg text-[11px] font-bold text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 flex items-center gap-1 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Afwijzen</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ) : canDeliverNow && assignedShip ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyId(c.id);
                            try {
                              await onDeliver(c.id, assignedShip.id);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="playful-btn flex-1 min-w-[200px] py-2.5 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 disabled:opacity-60 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            {isBusy
                              ? 'Afleveren...'
                              : `Afleveren in ${c.destPortName} (+${formatEur(c.rewardEur)})`}
                          </span>
                        </button>
                      ) : (
                        <div className="w-full flex flex-col sm:flex-row sm:items-center gap-2">
                          <div className="flex-1 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                            <Ship className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                            {assignedShip?.voyage ? (
                              <span>
                                <strong>{assignedShip.name}</strong> is onderweg ({Math.round(assignedShip.voyage.progress * 100)}%). Lever na aankomst in <strong>{c.destPortName}</strong> af.
                              </span>
                            ) : (
                              <span>
                                Vaar met <strong>{assignedShip?.name || 'je schip'}</strong> naar <strong>{c.destPortName}</strong> om af te leveren.
                              </span>
                            )}
                          </div>
                          {assignedShip && !assignedShip.voyage && assignedShip.activity === 'idle' && (
                            <button
                              type="button"
                              onClick={() => {
                                onPlanRoute(assignedShip.id, c.destPortId);
                                onClose();
                              }}
                              className="py-2 px-3.5 rounded-xl bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 border-b-2 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              <span>Naar {c.destPortName}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong>Goed om te weten:</strong> Contracten verlopen nooit en ophalen kost niets.
            Contractlading neemt laadruimte in op je schip en kan niet op de dagmarkt worden verkocht.
            Verkoop je een schip terwijl het contractlading vervoert, dan komt het contract veilig terug op <em>Op te halen</em>.
            Wijs je een open contract af, dan moet je wachten tot de aftelklok weer een nieuw contract vrijgeeft.
          </div>
        </div>
      </div>
    </div>
  );
}
