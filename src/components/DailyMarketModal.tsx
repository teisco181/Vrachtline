import React, { useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Box,
  Clock,
  Coins,
  Minus,
  Package,
  Ship,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  formatDurationHours,
  formatEur,
  getAllPorts,
  getShipFreeCargo,
  getShipMaxContainers,
  getShipUsedCargo,
  type PlayerShip,
  type PortCity,
} from '../shared/maritime';
import {
  getDailyMarketHeadlines,
  getGameDayKey,
  getGameDayNumber,
  getGoodWorldQuotes,
  getHoursUntilNextGameDay,
  getPortDailyMarket,
  getTopDailyTradeDeals,
  type MarketStatus,
  type MarketTrend,
  TRADE_GOODS,
} from '../shared/dailyMarket';

interface DailyMarketModalProps {
  balance: number;
  simElapsedHours: number;
  ship: PlayerShip | undefined;
  customPorts: PortCity[];
  initialPortId?: string | null;
  onBuyGood: (shipId: string, goodId: string, amount: number | 'max') => Promise<void>;
  onSellGood: (shipId: string, goodId: string, amount: number | 'max') => Promise<void>;
  onSelectDestination: (portId: string) => void;
  onClose: () => void;
}

function StatusBadge({ status }: { status: MarketStatus }) {
  if (status === 'overschot') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-300/70 dark:border-emerald-500/40 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
        Goedkoop
      </span>
    );
  }
  if (status === 'hoog_vraag') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 border border-rose-300/70 dark:border-rose-500/40 text-[10px] font-bold text-rose-800 dark:text-rose-300 whitespace-nowrap">
        Veel vraag
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
      Normaal
    </span>
  );
}

function TrendIcon({ trend, deltaPct }: { trend: MarketTrend; deltaPct: number }) {
  if (trend === 'up') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
        <TrendingUp className="w-3 h-3" />+{deltaPct}%
      </span>
    );
  }
  if (trend === 'down') {
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-rose-600 dark:text-rose-400">
        <TrendingDown className="w-3 h-3" />
        {deltaPct}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400">
      <Minus className="w-3 h-3" />0%
    </span>
  );
}

export function DailyMarketModal({
  balance,
  simElapsedHours,
  ship,
  customPorts,
  initialPortId,
  onBuyGood,
  onSellGood,
  onSelectDestination,
  onClose,
}: DailyMarketModalProps) {
  const [tab, setTab] = useState<'ports' | 'deals' | 'goods'>('ports');
  const [selectedGoodId, setSelectedGoodId] = useState<string>(TRADE_GOODS[0].id);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const allPorts = useMemo(() => getAllPorts(customPorts), [customPorts]);
  const [selectedPortId, setSelectedPortId] = useState<string>(() => {
    if (ship?.currentPortId && allPorts.some((p) => p.id === ship.currentPortId)) {
      return ship.currentPortId;
    }
    if (initialPortId && allPorts.some((p) => p.id === initialPortId)) return initialPortId;
    return allPorts[0]?.id ?? '';
  });

  const gameDay = getGameDayNumber(simElapsedHours);
  const dayKey = getGameDayKey(gameDay);
  const hoursUntilNextDay = getHoursUntilNextGameDay(simElapsedHours);

  const marketPorts = useMemo(
    () => allPorts.map((p) => ({ id: p.id, name: p.name, lon: p.lon, lat: p.lat })),
    [allPorts]
  );

  const headlines = useMemo(
    () => getDailyMarketHeadlines(marketPorts, dayKey),
    [marketPorts, dayKey]
  );

  const topDeals = useMemo(
    () => getTopDailyTradeDeals(marketPorts, dayKey, 14),
    [marketPorts, dayKey]
  );

  const goodWorld = useMemo(
    () => getGoodWorldQuotes(selectedGoodId, marketPorts, dayKey),
    [selectedGoodId, marketPorts, dayKey]
  );

  const activePort = useMemo(
    () => marketPorts.find((p) => p.id === selectedPortId) ?? marketPorts[0],
    [marketPorts, selectedPortId]
  );

  const portQuotes = useMemo(
    () => (activePort ? getPortDailyMarket(activePort, dayKey) : []),
    [activePort, dayKey]
  );

  const shipMaxCargo = ship ? getShipMaxContainers(ship) : 0;
  const shipUsedCargo = ship ? getShipUsedCargo(ship) : 0;
  const shipFreeCargo = ship ? getShipFreeCargo(ship) : 0;
  const shipDockedHere = Boolean(
    ship &&
      activePort &&
      !ship.voyage &&
      !ship.refuelDivert &&
      ship.activity === 'idle' &&
      ship.currentPortId === activePort.id
  );
  const shipCurrentPortName = useMemo(() => {
    if (!ship?.currentPortId) return null;
    return allPorts.find((p) => p.id === ship.currentPortId)?.name ?? null;
  }, [ship?.currentPortId, allPorts]);

  const handleTrade = async (
    action: 'buy' | 'sell',
    goodId: string,
    amount: number | 'max'
  ) => {
    if (!ship || !shipDockedHere) return;
    const key = `${action}-${goodId}-${amount}`;
    setBusyKey(key);
    try {
      if (action === 'buy') {
        await onBuyGood(ship.id, goodId, amount);
      } else {
        await onSellGood(ship.id, goodId, amount);
      }
    } catch {
      // foutmelding wordt al getoond door App toast
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-6xl max-h-[90vh] flex flex-col rounded-3xl bg-white dark:bg-[#0d1a26] border-2 border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50 dark:bg-[#0b1622]">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-9 h-9 rounded-xl bg-violet-500 border-b-2 border-violet-700 flex items-center justify-center shadow-sm shrink-0">
                <TrendingUp className="w-5 h-5 text-white" />
              </div>
              <div>
                <h2
                  className="text-lg font-extrabold text-slate-900 dark:text-white leading-none"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Dagmarkt · {activePort?.name || 'Havens'}
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    Speldag {gameDay}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-mono text-[11px] font-bold">
                    <Clock className="w-3 h-3" />
                    Nieuwe prijzen over {formatDurationHours(hoursUntilNextDay)}
                  </span>
                </div>
              </div>
            </div>

            {/* Money & Cargo Space KPI Bar */}
            <div className="flex items-center gap-2 flex-wrap mt-3 text-xs tabular-nums">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 font-bold text-emerald-800 dark:text-emerald-300">
                <Coins className="w-3.5 h-3.5" />
                Geld: <span className="font-mono">{formatEur(balance)}</span>
              </span>

              {ship && (
                <>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 font-bold text-sky-800 dark:text-sky-200">
                    <Ship className="w-3.5 h-3.5" />
                    {ship.name}
                    {ship.voyage
                      ? ' (Onderweg)'
                      : shipCurrentPortName
                        ? ` (In ${shipCurrentPortName})`
                        : ''}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 font-bold text-amber-800 dark:text-amber-200">
                    <Box className="w-3.5 h-3.5" />
                    Gebruikt: <span className="font-mono">{shipUsedCargo}</span> / {shipMaxCargo} ·
                    Vrij: <span className="font-mono">{shipFreeCargo}</span> containers
                  </span>
                </>
              )}
            </div>

            {headlines.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
                {headlines.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setSelectedPortId(h.portId);
                      setTab('ports');
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                      h.type === 'hoog_vraag'
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-700/50 text-rose-800 dark:text-rose-200 hover:bg-rose-100'
                        : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-700/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    {h.message}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 flex-wrap bg-white dark:bg-[#0d1a26]">
          <button
            type="button"
            onClick={() => setTab('ports')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              tab === 'ports'
                ? 'bg-violet-500 text-white border-b-2 border-violet-700 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <Anchor className="w-3.5 h-3.5" />
            <span>Per Haven ({allPorts.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('deals')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              tab === 'deals'
                ? 'bg-violet-500 text-white border-b-2 border-violet-700 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Top Deals</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('goods')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
              tab === 'goods'
                ? 'bg-violet-500 text-white border-b-2 border-violet-700 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Per Goed ({TRADE_GOODS.length})</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {tab === 'ports' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                    Kies haven:
                  </label>
                  <select
                    value={selectedPortId}
                    onChange={(e) => setSelectedPortId(e.target.value)}
                    className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-50 dark:bg-[#0b1622] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    {allPorts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.country})
                        {ship?.currentPortId === p.id && !ship.voyage ? ' — Schip ligt hier' : ''}
                      </option>
                    ))}
                  </select>
                  {ship?.currentPortId &&
                    !ship.voyage &&
                    allPorts.some((p) => p.id === ship.currentPortId) &&
                    selectedPortId !== ship.currentPortId && (
                      <button
                        type="button"
                        onClick={() => setSelectedPortId(ship.currentPortId!)}
                        className="px-2.5 py-2 rounded-xl bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-500/20 text-xs font-bold text-emerald-800 dark:text-emerald-300 cursor-pointer"
                      >
                        Naar {shipCurrentPortName}
                      </button>
                    )}
                </div>

                {activePort && !shipDockedHere && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDestination(activePort.id);
                      onClose();
                    }}
                    className="px-3 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 border-b-2 border-amber-600 text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    Stel {activePort.name} in als bestemming
                  </button>
                )}
              </div>

              {!shipDockedHere && (
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/50 text-xs text-amber-900 dark:text-amber-200">
                  {ship
                    ? `Alleen bekijken: ${ship.name} ligt niet stil in ${activePort?.name}. Kopen en verkopen kan alleen als je schip in deze haven ligt.`
                    : 'Selecteer een schip om te kunnen kopen en verkopen.'}
                </div>
              )}

              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0b1622] text-slate-500 dark:text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="text-left px-3 py-2.5">Goed</th>
                      <th className="text-right px-3 py-2.5">Koopprijs</th>
                      <th className="text-right px-3 py-2.5">Verkoopprijs</th>
                      <th className="text-center px-3 py-2.5">Status</th>
                      <th className="text-center px-3 py-2.5">Aan boord</th>
                      <th className="text-center px-3 py-2.5">Kopen</th>
                      <th className="text-center px-3 py-2.5">Verkopen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {portQuotes.map((q) => {
                      const owned = Math.max(0, Math.floor(ship?.cargoHold?.[q.goodId] || 0));
                      const maxByMoney =
                        q.buyPrice > 0 ? Math.floor(Math.max(0, balance) / q.buyPrice) : 0;
                      const maxBuy = Math.max(0, Math.min(shipFreeCargo, maxByMoney));
                      const canBuy1 = shipDockedHere && maxBuy >= 1 && busyKey === null;
                      const canBuy10 = shipDockedHere && maxBuy >= 10 && busyKey === null;
                      const canBuyMax = shipDockedHere && maxBuy >= 1 && busyKey === null;
                      const canSell1 = shipDockedHere && owned >= 1 && busyKey === null;
                      const canSell10 = shipDockedHere && owned >= 10 && busyKey === null;
                      const canSellMax = shipDockedHere && owned >= 1 && busyKey === null;

                      return (
                        <tr
                          key={q.goodId}
                          className="bg-white dark:bg-[#0d1a26] hover:bg-slate-50 dark:hover:bg-[#102030]"
                        >
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                              <span>{q.goodName}</span>
                              <TrendIcon trend={q.trend} deltaPct={q.deltaPct} />
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400">
                              Basis {formatEur(q.basePrice)} · {q.category}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                            {formatEur(q.buyPrice)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                            {formatEur(q.sellPrice)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <StatusBadge status={q.status} />
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono font-bold tabular-nums">
                            <span
                              className={
                                owned > 0
                                  ? 'px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200'
                                  : 'text-slate-400'
                              }
                            >
                              {owned}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                disabled={!canBuy1}
                                onClick={() => handleTrade('buy', q.goodId, 1)}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 text-emerald-800 dark:text-emerald-300 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                +1
                              </button>
                              <button
                                type="button"
                                disabled={!canBuy10}
                                onClick={() => handleTrade('buy', q.goodId, 10)}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-500/20 dark:hover:bg-emerald-500/30 text-emerald-800 dark:text-emerald-300 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                +10
                              </button>
                              <button
                                type="button"
                                disabled={!canBuyMax}
                                onClick={() => handleTrade('buy', q.goodId, 'max')}
                                title={maxBuy > 0 ? `Koop maximaal ${maxBuy} containers` : undefined}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-emerald-500 hover:bg-emerald-400 text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                Max{shipDockedHere && maxBuy > 0 ? ` (${maxBuy})` : ''}
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                disabled={!canSell1}
                                onClick={() => handleTrade('sell', q.goodId, 1)}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-100 hover:bg-rose-200 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 text-rose-800 dark:text-rose-300 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                1
                              </button>
                              <button
                                type="button"
                                disabled={!canSell10}
                                onClick={() => handleTrade('sell', q.goodId, 10)}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-100 hover:bg-rose-200 dark:bg-rose-500/20 dark:hover:bg-rose-500/30 text-rose-800 dark:text-rose-300 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                10
                              </button>
                              <button
                                type="button"
                                disabled={!canSellMax}
                                onClick={() => handleTrade('sell', q.goodId, 'max')}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-500 hover:bg-rose-400 text-white disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                              >
                                Max{owned > 0 ? ` (${owned})` : ''}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Per haven per speldag zijn 3 goederen <strong>Goedkoop</strong> (factor 0,65), 3{' '}
                <strong>Veel vraag</strong> (factor 1,40) en 12 <strong>Normaal</strong> (factor
                1,00). Koopprijs = marktprijs × 1,05 · Verkoopprijs = marktprijs × 0,95.
              </div>
            </div>
          )}

          {tab === 'deals' && (
            <>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Beste handelsroutes op Speldag {gameDay}: koop goedkoop in bij havens met overschot
                en verkoop met hoge winst waar veel vraag is.
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {topDeals.map((d, idx) => (
                  <div
                    key={`${d.goodId}-${d.originPortId}-${d.destPortId}-${idx}`}
                    className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {d.goodName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {d.category} · ~{d.distanceKmApprox.toLocaleString('nl-NL')} km
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                          +{formatEur(d.marginPerContainer)}/st
                        </div>
                        <div className="text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300">
                          +{d.marginPct}% marge
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white dark:bg-[#0d1a26] border border-slate-200/80 dark:border-slate-800 text-xs">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                          Goedkoop halen
                        </div>
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {d.originPortName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {formatEur(d.buyPrice)}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                      <div className="min-w-0 text-right">
                        <div className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-400">
                          Duur verkopen
                        </div>
                        <div className="font-bold text-slate-900 dark:text-white truncate">
                          {d.destPortName}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          {formatEur(d.sellPrice)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={d.originStatus} />
                        <StatusBadge status={d.destStatus} />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPortId(d.originPortId);
                            setTab('ports');
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 text-[10px] font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
                        >
                          Bekijk {d.originPortName}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectDestination(d.destPortId);
                            onClose();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 border-b-2 border-amber-600 text-[10px] font-bold text-slate-950 cursor-pointer shrink-0"
                        >
                          Naar {d.destPortName}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'goods' && (
            <div className="space-y-4">
              <div className="flex items-center gap-1.5 flex-wrap">
                {TRADE_GOODS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGoodId(g.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer border transition-all ${
                      selectedGoodId === g.id
                        ? 'bg-amber-400 border-amber-600 text-slate-950 border-b-2'
                        : 'bg-slate-50 dark:bg-[#0b1622] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                      Goedkoopste inkoop
                    </h3>
                    <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                      Basis {formatEur(goodWorld.good.basePrice)}/st
                    </span>
                  </div>
                  {goodWorld.cheapestToBuy.slice(0, 6).map((q) => (
                    <button
                      key={q.portId}
                      type="button"
                      onClick={() => {
                        setSelectedPortId(q.portId);
                        setTab('ports');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-[#0d1a26] border border-emerald-200/70 dark:border-emerald-900/50 hover:border-emerald-400 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span className="truncate">{q.portName}</span>
                          <TrendIcon trend={q.trend} deltaPct={q.deltaPct} />
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Koopprijs in {q.portName}
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                        <div className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400">
                          {formatEur(q.buyPrice)}
                        </div>
                        <StatusBadge status={q.status} />
                      </div>
                    </button>
                  ))}
                </div>

                <div className="p-4 rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/60 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wide text-rose-800 dark:text-rose-300">
                      Hoogste verkoopprijs
                    </h3>
                    <span className="text-[11px] font-mono text-rose-700 dark:text-rose-400">
                      Verkoopprijs/st
                    </span>
                  </div>
                  {goodWorld.highestToSell.slice(0, 6).map((q) => (
                    <button
                      key={q.portId}
                      type="button"
                      onClick={() => {
                        setSelectedPortId(q.portId);
                        setTab('ports');
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-[#0d1a26] border border-rose-200/70 dark:border-rose-900/50 hover:border-rose-400 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span className="truncate">{q.portName}</span>
                          <TrendIcon trend={q.trend} deltaPct={q.deltaPct} />
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Verkoopprijs in {q.portName}
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                        <div className="font-mono font-extrabold text-rose-700 dark:text-rose-400">
                          {formatEur(q.sellPrice)}
                        </div>
                        <StatusBadge status={q.status} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
