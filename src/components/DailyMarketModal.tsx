import React, { useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  ArrowRight,
  Clock,
  Minus,
  Package,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { formatEur, getAllPorts, type PortCity } from '../shared/maritime';
import {
  getDailyMarketHeadlines,
  getGoodWorldQuotes,
  getMarketDayKey,
  getMarketDayLabel,
  getMsUntilNextMarketDay,
  getPortDailyMarket,
  getTopDailyTradeDeals,
  type MarketStatus,
  type MarketTrend,
  TRADE_GOODS,
} from '../shared/dailyMarket';

interface DailyMarketModalProps {
  customPorts: PortCity[];
  initialPortId?: string | null;
  onSelectDestination: (portId: string) => void;
  onClose: () => void;
}

function StatusBadge({ status }: { status: MarketStatus }) {
  if (status === 'overschot') {
    return (
      <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
        Overschot · Goedkoop
      </span>
    );
  }
  if (status === 'tekort') {
    return (
      <span className="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-500/20 text-[10px] font-bold text-rose-800 dark:text-rose-300">
        Tekort · Duur!
      </span>
    );
  }
  if (status === 'hoog_vraag') {
    return (
      <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 text-[10px] font-bold text-amber-800 dark:text-amber-200">
        Hoge vraag
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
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

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}u ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export function DailyMarketModal({
  customPorts,
  initialPortId,
  onSelectDestination,
  onClose,
}: DailyMarketModalProps) {
  const [tab, setTab] = useState<'deals' | 'goods' | 'ports'>('deals');
  const [selectedGoodId, setSelectedGoodId] = useState<string>(TRADE_GOODS[0].id);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const allPorts = useMemo(() => getAllPorts(customPorts), [customPorts]);
  const [selectedPortId, setSelectedPortId] = useState<string>(() => {
    if (initialPortId && allPorts.some((p) => p.id === initialPortId)) return initialPortId;
    return allPorts[0]?.id ?? '';
  });

  // Update countdown timer every second and auto-roll over at midnight UTC
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const dayKey = getMarketDayKey(nowMs);
  const dayLabel = useMemo(() => getMarketDayLabel(dayKey), [dayKey]);
  const remainingMs = getMsUntilNextMarketDay(nowMs);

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

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-3xl bg-white dark:bg-[#0d1a26] border-2 border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4 bg-slate-50 dark:bg-[#0b1622]">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-9 h-9 rounded-xl bg-violet-500 border-b-2 border-violet-700 flex items-center justify-center shadow-sm">
                <TrendingUp className="w-5 h-5 text-white" />
              </div>
              <div>
                <h2
                  className="text-lg font-extrabold text-slate-900 dark:text-white leading-none"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Dagmarkt · Vraag &amp; Aanbod
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                  <span className="capitalize font-medium">{dayLabel}</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-mono text-[11px] font-bold">
                    <Clock className="w-3 h-3" />
                    Nieuwe markt over {formatCountdown(remainingMs)}
                  </span>
                </div>
              </div>
            </div>

            {headlines.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap mt-3">
                {headlines.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setSelectedPortId(h.portId);
                      setTab('ports');
                    }}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer transition-colors ${
                      h.type === 'tekort'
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
            className="p-2 rounded-xl bg-slate-200/70 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-[#0d1a26]">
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
            <span>Top Deals Vandaag</span>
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
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {tab === 'deals' && (
            <>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Elke dag veranderen aanbod en vraag in alle havens. Koop goedkoop in bij havens
                met een overschot en verkoop met hoge winst waar een tekort is.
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
                          {d.category} · {d.availableContainers} TEU beschikbaar · ~
                          {d.distanceKmApprox.toLocaleString('nl-NL')} km
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                          +{formatEur(d.marginPerContainer)}/TEU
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
                          {formatEur(d.buyPrice)} · Aanbod {d.originSupply}%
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
                          {formatEur(d.sellPrice)} · Vraag {d.destDemand}%
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge status={d.originStatus} />
                        <StatusBadge status={d.destStatus} />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectDestination(d.destPortId);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 border-b-2 border-amber-600 text-[11px] font-bold text-slate-950 cursor-pointer shrink-0"
                      >
                        Naar {d.destPortName}
                      </button>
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border transition-all ${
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
                {/* Goedkoopste inkoop */}
                <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                      Goedkoopste inkoop (hoog aanbod)
                    </h3>
                    <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
                      Basis {formatEur(goodWorld.good.basePrice)}/TEU
                    </span>
                  </div>
                  {goodWorld.cheapestToBuy.slice(0, 6).map((q) => (
                    <div
                      key={q.portId}
                      className="p-2.5 rounded-xl bg-white dark:bg-[#0d1a26] border border-emerald-200/70 dark:border-emerald-900/50 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span className="truncate">{q.portName}</span>
                          <TrendIcon trend={q.trend} deltaPct={q.deltaPct} />
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Aanbod {q.supply}% · Vraag {q.demand}% · {q.availableContainers} TEU
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-extrabold text-emerald-700 dark:text-emerald-400">
                          {formatEur(q.buyPrice)}
                        </div>
                        <StatusBadge status={q.status} />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Duurste verkoop */}
                <div className="p-4 rounded-2xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800/60 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wide text-rose-800 dark:text-rose-300">
                      Hoogste verkoop (hoge vraag / tekort)
                    </h3>
                    <span className="text-[11px] font-mono text-rose-700 dark:text-rose-400">
                      Verkoopprijs/TEU
                    </span>
                  </div>
                  {goodWorld.highestToSell.slice(0, 6).map((q) => (
                    <div
                      key={q.portId}
                      className="p-2.5 rounded-xl bg-white dark:bg-[#0d1a26] border border-rose-200/70 dark:border-rose-900/50 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span className="truncate">{q.portName}</span>
                          <TrendIcon trend={q.trend} deltaPct={q.deltaPct} />
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Aanbod {q.supply}% · Vraag {q.demand}%
                        </div>
                      </div>
                      <div className="text-right shrink-0 flex flex-col items-end gap-0.5">
                        <div className="font-mono font-extrabold text-rose-700 dark:text-rose-400">
                          {formatEur(q.sellPrice)}
                        </div>
                        <StatusBadge status={q.status} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'ports' && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 flex-wrap">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  Kies haven:
                </label>
                <select
                  value={selectedPortId}
                  onChange={(e) => setSelectedPortId(e.target.value)}
                  className="px-3 py-2 rounded-xl text-xs font-bold bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                >
                  {allPorts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.country})
                    </option>
                  ))}
                </select>
                {activePort && (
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

              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0b1622] text-slate-500 dark:text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="text-left px-3.5 py-2.5">Goed</th>
                      <th className="text-left px-3.5 py-2.5">Aanbod</th>
                      <th className="text-left px-3.5 py-2.5">Vraag</th>
                      <th className="text-right px-3.5 py-2.5">Inkoop/TEU</th>
                      <th className="text-right px-3.5 py-2.5">Verkoop/TEU</th>
                      <th className="text-right px-3.5 py-2.5">Trend</th>
                      <th className="text-right px-3.5 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {portQuotes.map((q) => (
                      <tr
                        key={q.goodId}
                        className="bg-white dark:bg-[#0d1a26] hover:bg-slate-50 dark:hover:bg-[#102030]"
                      >
                        <td className="px-3.5 py-2.5">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {q.goodName}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">
                            {q.category} · {q.availableContainers} TEU
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 w-28">
                          <div className="text-[10px] font-mono mb-0.5">{q.supply}%</div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500"
                              style={{ width: `${q.supply}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 w-28">
                          <div className="text-[10px] font-mono mb-0.5">{q.demand}%</div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-rose-500"
                              style={{ width: `${q.demand}%` }}
                            />
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {formatEur(q.buyPrice)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-white">
                          {formatEur(q.sellPrice)}
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <TrendIcon trend={q.trend} deltaPct={q.deltaPct} />
                        </td>
                        <td className="px-3.5 py-2.5 text-right">
                          <StatusBadge status={q.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
