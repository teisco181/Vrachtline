import React, { useState } from 'react';
import {
  Anchor,
  ArrowUpCircle,
  Building2,
  ChevronDown,
  ChevronUp,
  Fuel,
  Plus,
  Ship,
  Users,
  Warehouse,
  Waves,
  Wrench,
  X,
} from 'lucide-react';
import {
  BuiltPort,
  computePortOccupancy,
  DEPTH_SPECS,
  formatEur,
  formatEurDecimal,
  getAllPorts,
  getCraneBuyCost,
  getPortBuildCost,
  getPortLigplaatsCounts,
  getPortLigplaatsen,
  getPortUpgradeCost,
  getStationBuyCost,
  getStationUpgradeCost,
  getTotalCompanyLigplaatsen,
  getTotalUsedLigplaatsen,
  hasFreeLigplaatsAtPort,
  isShipParkedInStation,
  MAP_REFUEL_PRICE_PER_LITER,
  OWNED_REFUEL_PRICE_PER_LITER,
  PlayerShip,
  PORT_FUEL_STATION_UPGRADE_COST,
  PORT_TIER_SPECS,
  PortCity,
  PortTier,
  shipClassToSize,
  type ShipSizeCategory,
  STAFF_HIRE_PACK_COST,
  STAFF_HIRE_PACK_SIZE,
  STAFF_PER_CRANE,
  STAFF_PER_STATION,
  STANDPLAATS_SPECS,
  STATION_MAX_CRANES,
} from '../shared/maritime';
import { getRequiredRankForUnlock, hasRankForUnlock } from '../shared/ranks';
import bannerPortImg from '../assets/images/banner_port_island_1798100431723.jpg';

interface PortManagerModalProps {
  balance: number;
  xp?: number;
  builtPorts: Record<string, BuiltPort>;
  customPorts: PortCity[];
  ships: PlayerShip[];
  initialPortId?: string | null;
  initialSection?: 'ports' | 'standplaatsen';
  onClose: () => void;
  onBuildPort: (portId: string, tier: PortTier) => Promise<void>;
  onStartCoastalBuild: () => void;
  onUpgradePort: (portId: string) => Promise<void>;
  onBuyStation: (portId: string) => Promise<void>;
  onUpgradeStation: (portId: string, stationId: string) => Promise<void>;
  onBuyStationCrane: (portId: string, stationId: string) => Promise<void>;
  onUpgradePortDepth: (portId: string) => Promise<void>;
  onUpgradePortFuel: (portId: string) => Promise<void>;
  onHirePortStaff: (portId: string) => Promise<void>;
  onBuyStandplaats: (portId: string, size: ShipSizeCategory) => Promise<void>;
  onMoveShipToLigplaats: (shipId: string) => Promise<void>;
}

export function PortManagerModal({
  balance,
  xp = 0,
  builtPorts,
  customPorts,
  ships,
  initialPortId,
  initialSection = 'ports',
  onClose,
  onBuildPort,
  onStartCoastalBuild,
  onUpgradePort,
  onBuyStation,
  onUpgradeStation,
  onBuyStationCrane,
  onUpgradePortDepth,
  onUpgradePortFuel,
  onHirePortStaff,
  onBuyStandplaats,
  onMoveShipToLigplaats,
}: PortManagerModalProps) {
  const allPorts = getAllPorts(customPorts);
  const [section, setSection] = useState<'ports' | 'standplaatsen'>(
    initialSection === 'standplaatsen' ? 'standplaatsen' : 'ports'
  );
  const [selectedPortId, setSelectedPortId] = useState<string>(
    initialPortId && allPorts.some((p) => p.id === initialPortId)
      ? initialPortId
      : Object.keys(builtPorts)[0] || allPorts[0]?.id || ''
  );
  const [filter, setFilter] = useState<'all' | 'built' | 'unbuilt' | 'small'>('all');
  const [busy, setBusy] = useState(false);
  const [mobileTopCollapsed, setMobileTopCollapsed] = useState(false);
  const portRankOk = hasRankForUnlock(xp, 'own_port');
  const portReqRank = getRequiredRankForUnlock('own_port');

  const selectedCity = allPorts.find((p) => p.id === selectedPortId) || allPorts[0] || null;
  const built = selectedCity ? builtPorts[selectedCity.id] : undefined;
  const occ = built ? computePortOccupancy(built, ships) : null;
  const totalLpCap = getTotalCompanyLigplaatsen(builtPorts);
  const totalLpUsed = getTotalUsedLigplaatsen(builtPorts, ships);
  const builtPortsList = allPorts.filter((p) => Boolean(builtPorts[p.id]));
  const cityPortsCount = allPorts.filter((p) => !p.isSmallPort).length;
  const smallPortsCount = allPorts.filter((p) => p.isSmallPort).length;

  const filteredPorts = allPorts.filter((p) => {
    const isBuilt = Boolean(builtPorts[p.id]);
    if (filter === 'built') return isBuilt;
    if (filter === 'small') return Boolean(p.isSmallPort);
    if (filter === 'unbuilt') return !isBuilt && !p.isSmallPort;
    return !p.isSmallPort;
  });

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const builtCount = Object.keys(builtPorts).length;

  return (
    <div className="fixed inset-0 z-50 bg-sky-950/55 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="modal-pop w-full max-w-5xl max-h-[90vh] bg-[#fffef9] dark:bg-[#11243a] border-2 border-emerald-300 dark:border-emerald-600/50 rounded-[28px] flex flex-col overflow-hidden shadow-[0_20px_50px_rgba(14,74,116,0.28)]">
        {/* Illustrated Port Header */}
        <div className="relative shrink-0 overflow-hidden bg-teal-600">
          <img
            src={bannerPortImg}
            alt="Gezellige kusthaven met vuurtoren en gekleurde pakhuizen"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className={`game-banner-scrim relative px-4 sm:px-6 ${mobileTopCollapsed ? 'py-2.5 sm:py-5' : 'py-3.5 sm:py-5'} flex items-center justify-between gap-2.5 sm:gap-4`}>
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className={`${mobileTopCollapsed ? 'w-9 h-9 sm:w-11 sm:h-11' : 'w-10 h-10 sm:w-11 sm:h-11'} rounded-2xl bg-emerald-400 border-b-4 border-emerald-600 flex items-center justify-center shadow-md shrink-0`}>
                <Building2 className="w-5 h-5 text-slate-950" />
              </div>
              <div className="min-w-0">
                <h2
                  className="text-lg sm:text-2xl font-bold text-white leading-tight drop-shadow truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Havens &amp; Standplaatsen
                </h2>
                <p className={`${mobileTopCollapsed ? 'hidden sm:block' : 'block'} text-xs font-bold text-emerald-100 mt-0.5 tabular-nums`}>
                  {builtCount} eigen havens · Saldo: {formatEur(balance)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileTopCollapsed((v) => !v)}
                className="sm:hidden playful-btn p-2 rounded-2xl bg-white/90 hover:bg-white border-b-4 border-slate-300 text-slate-800 cursor-pointer shrink-0 shadow-sm"
                aria-expanded={!mobileTopCollapsed}
                aria-label={mobileTopCollapsed ? 'Bovenbalk uitklappen' : 'Bovenbalk inklappen'}
              >
                {mobileTopCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="playful-btn p-2 sm:p-2.5 rounded-2xl bg-white/90 hover:bg-white border-b-4 border-slate-300 text-slate-800 cursor-pointer shrink-0 shadow-sm"
                aria-label="Sluiten"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Section Switcher */}
        <div className={`${mobileTopCollapsed ? 'hidden sm:flex' : 'flex'} px-4 sm:px-6 py-2.5 sm:py-3 border-b-2 border-sky-100 dark:border-sky-800/80 bg-emerald-50/60 dark:bg-[#0e2035] items-center justify-between gap-2 overflow-x-auto shrink-0`}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSection('ports')}
              className={`playful-btn px-4 py-2 text-xs font-extrabold rounded-2xl whitespace-nowrap cursor-pointer border-b-4 ${
                section === 'ports'
                  ? 'bg-emerald-400 text-slate-950 border-emerald-600 shadow-sm'
                  : 'bg-white dark:bg-[#17304c] text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800'
              }`}
            >
              Havens &amp; Kranen ({builtCount})
            </button>
            <button
              type="button"
              onClick={() => setSection('standplaatsen')}
              className={`playful-btn px-4 py-2 text-xs font-extrabold rounded-2xl whitespace-nowrap cursor-pointer border-b-4 ${
                section === 'standplaatsen'
                  ? 'bg-amber-400 text-slate-950 border-amber-600 shadow-sm'
                  : 'bg-white dark:bg-[#17304c] text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800'
              }`}
            >
              Ligplaatsen ({totalLpUsed.small + totalLpUsed.medium + totalLpUsed.large}/
              {totalLpCap.small + totalLpCap.medium + totalLpCap.large})
            </button>
          </div>

          <button
            type="button"
            disabled={!portRankOk}
            onClick={onStartCoastalBuild}
            className="playful-btn px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 border-b-4 border-amber-600 disabled:border-transparent text-slate-950 font-extrabold text-xs rounded-2xl flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Anchor className="w-4 h-4" />
            <span>
              {portRankOk ? 'Nieuwe haven op kaart' : `Eigen haven vanaf Rang ${portReqRank.level}`}
            </span>
          </button>
        </div>

        {/* Section 1: Ports & Berth Stations */}
        {section === 'ports' && !selectedCity && (
          <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Anchor className="w-6 h-6" />
            </div>
            <div className="max-w-md space-y-1.5">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Nog geen havens op de wereldkaart
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Alle standaard havens zijn verwijderd. Kies zelf waar u langs een kustlijn uw eigen terminals, laadstations en kranen wilt aanleggen.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartCoastalBuild}
              className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs rounded-lg flex items-center gap-2 cursor-pointer"
            >
              <Anchor className="w-4 h-4" />
              <span>Kusthaven op Kaart Bouwen</span>
            </button>
          </div>
        )}

        {section === 'ports' && selectedCity && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
            {/* Left city list */}
            <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0 max-h-64 lg:max-h-none bg-slate-50 dark:bg-[#0b1622]">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 flex-wrap bg-slate-100 dark:bg-[#09131d]">
                {(
                  [
                    { id: 'all', label: `Steden (${cityPortsCount})` },
                    { id: 'built', label: `Eigen (${builtCount})` },
                    { id: 'unbuilt', label: `Open (${Math.max(0, cityPortsCount - builtCount)})` },
                    { id: 'small', label: `Klein (${smallPortsCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      filter === f.id
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800/70">
                {filteredPorts.map((city) => {
                  const cityBuilt = builtPorts[city.id];
                  const cityOcc = cityBuilt ? computePortOccupancy(cityBuilt, ships) : null;
                  const isSelected = city.id === selectedCity.id;

                  return (
                    <button
                      key={city.id}
                      type="button"
                      onClick={() => setSelectedPortId(city.id)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-amber-500/15 dark:bg-[#15283a]'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-white">
                          {city.name}{' '}
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            ·{' '}
                            {city.isCustom
                              ? 'Eigen Kusthaven'
                              : city.isSmallPort
                                ? 'Kleine haven'
                                : city.country}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {city.region}
                          {city.pirateRiskZone ? ' · Piratenrisico' : ''}
                        </div>
                      </div>

                      {cityBuilt && cityOcc ? (
                        <div className="text-right shrink-0">
                          <div className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                            {PORT_TIER_SPECS[cityBuilt.tier].label}
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                            {cityOcc.totalUsed}/{cityOcc.totalBought} bezet
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-sky-700 dark:text-sky-300 shrink-0">
                          Stadshaven
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right city port detail & station management */}
            <div className="lg:col-span-7 p-6 overflow-y-auto space-y-6">
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-xl font-bold text-slate-900 dark:text-white">
                      {selectedCity.name}
                      {selectedCity.isSmallPort
                        ? ' (Kleine haven)'
                        : selectedCity.country
                          ? `, ${selectedCity.country}`
                          : ''}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {selectedCity.description}
                    </p>
                  </div>
                  <div className="text-right text-xs tabular-nums shrink-0">
                    <div className="text-slate-500 dark:text-slate-400">Havengeld</div>
                    <div className="text-slate-900 dark:text-white font-mono font-semibold">
                      {formatEur(selectedCity.portFee)}
                    </div>
                  </div>
                </div>
              </div>

              {selectedCity.isSmallPort ? (
                <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-200 dark:border-amber-700/60 text-xs text-slate-700 dark:text-slate-200 leading-relaxed space-y-2">
                  <div className="font-bold text-amber-800 dark:text-amber-300">
                    Kleine early-game aanlegplaats
                  </div>
                  <ul className="list-disc list-inside space-y-1">
                    <li>Maximaal <strong>1 kraan</strong> en langere wachttijd bij laden/lossen.</li>
                    <li>Beperkte containervoorraad (4–18) en lage winstmarges — ideaal voor starters.</li>
                    <li><strong>Tanken is niet mogelijk</strong> op deze kleine haven.</li>
                    <li>Kan niet worden uitgebouwd tot stadshaven of eigen terminal.</li>
                  </ul>
                </div>
              ) : !built ? (
                /* Unbuilt City: Already accessible as Public Stadshaven, or build own cheaper port */
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-300 dark:border-sky-700/50 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                    <strong className="text-sky-800 dark:text-sky-300">
                      Openbare Stadshaven beschikbaar:
                    </strong>{' '}
                    U kunt altijd naar {selectedCity.name} varen, maar betaalt het stadstarief (€55/TEU
                    inlaad- &amp; ontlaadkosten + {formatEur(selectedCity.portFee)} havengeld). Bouw
                    uw eigen haven voor ~75% lagere havenkosten (€12/TEU) en eigen kranen!
                  </div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Bouw uw eigen haven in {selectedCity.name}
                  </h4>
                  {(['small', 'medium', 'large'] as PortTier[]).map((tier) => {
                    const spec = PORT_TIER_SPECS[tier];
                    const cost = getPortBuildCost(selectedCity.id, tier, customPorts);
                    const canAfford = balance >= cost;

                    return (
                      <div
                        key={tier}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-slate-900 dark:text-white">
                            {spec.label}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300">{spec.summary}</p>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {tier === 'small' && 'Direct 2 laad-/losplaatsen voor kleine schepen.'}
                            {tier === 'medium' &&
                              'Begint met 2 stations (uitbreidbaar tot 4 voor klein/gemiddeld).'}
                            {tier === 'large' &&
                              'Begint met 1 grote + 3 middel plaatsen (uitbreidbaar tot 8: max 2 groot + 6 middel).'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!portRankOk || !canAfford || busy}
                          onClick={() => handleAction(() => onBuildPort(selectedCity.id, tier))}
                          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {!portRankOk
                            ? `Rang ${portReqRank.level} (${portReqRank.title})`
                            : `Bouwen · ${formatEur(cost)}`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                /* Built Port Management */
                <div className="space-y-5">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Huidige Havenstatus
                      </div>
                      <div className="text-lg font-bold text-amber-600 dark:text-amber-400 flex items-center gap-2">
                        <Anchor className="w-4 h-4" />
                        <span>{PORT_TIER_SPECS[built.tier].label}</span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        {PORT_TIER_SPECS[built.tier].summary}
                      </div>
                    </div>

                    {(() => {
                      const upgCost = getPortUpgradeCost(built.tier);
                      if (upgCost === null) {
                        return (
                          <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Maximale havenklasse bereikt
                          </span>
                        );
                      }
                      const nextLabel = built.tier === 'small' ? 'Middelgrote Haven' : 'Grote Haven';
                      return (
                        <button
                          type="button"
                          disabled={balance < upgCost || busy}
                          onClick={() => handleAction(() => onUpgradePort(selectedCity.id))}
                          className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg flex items-center gap-1.5 cursor-pointer"
                        >
                          <ArrowUpCircle className="w-4 h-4" />
                          <span>
                            Upgrade naar {nextLabel} ({formatEur(upgCost)})
                          </span>
                        </button>
                      );
                    })()}
                  </div>

                  {/* Harbor Depth & Port Staff Grid */}
                  {(() => {
                    const depthLvl = (built.depthLevel || 1) as 1 | 2 | 3;
                    const depthInfo = DEPTH_SPECS[depthLvl];
                    const nextDepth = depthLvl < 3 ? DEPTH_SPECS[(depthLvl + 1) as 2 | 3] : null;
                    const requiredStaff = occ?.requiredStaff ?? 0;
                    const freeStaff = built.staffCount - requiredStaff;

                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                                <Waves className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                                <span>Diepte Havenvloer</span>
                              </span>
                              <span className="font-mono font-bold text-sky-700 dark:text-sky-300">
                                {depthInfo.meters}m
                              </span>
                            </div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-white mt-1">
                              {depthInfo.label}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {depthInfo.supports}
                            </div>
                          </div>

                          {nextDepth ? (
                            <button
                              type="button"
                              disabled={balance < nextDepth.dredgeCost || busy}
                              onClick={() =>
                                handleAction(() => onUpgradePortDepth(selectedCity.id))
                              }
                              className="w-full py-2 px-3 bg-sky-500 hover:bg-sky-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg cursor-pointer"
                            >
                              Havenvloer Verdiepen ({nextDepth.meters}m) ·{' '}
                              {formatEur(nextDepth.dredgeCost)}
                            </button>
                          ) : (
                            <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                              Maximale diepte (16m) bereikt
                            </div>
                          )}
                        </div>

                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 font-medium">
                                <Users className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                <span>Havenpersoneel</span>
                              </span>
                              <span
                                className={`font-mono font-bold tabular-nums ${
                                  freeStaff < STAFF_PER_CRANE
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                {built.staffCount} in dienst ({requiredStaff} nodig)
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                              Benodigd: {STAFF_PER_STATION} pers. per station + {STAFF_PER_CRANE}{' '}
                              pers. per kraan. Vrij inzetbaar:{' '}
                              <strong>{Math.max(0, freeStaff)}</strong>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={balance < STAFF_HIRE_PACK_COST || busy}
                            onClick={() => handleAction(() => onHirePortStaff(selectedCity.id))}
                            className="w-full py-2 px-3 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              +{STAFF_HIRE_PACK_SIZE} Personeel Aannemen ·{' '}
                              {formatEur(STAFF_HIRE_PACK_COST)}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Expensive Own-Port Tankstation Upgrade */}
                  <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border-2 border-sky-200 dark:border-sky-700/60 flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1 max-w-md">
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                        <Fuel className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                        <span>Eigen Tankstation-upgrade</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {built.hasFuelStation
                          ? `Actief! Schepen tanken hier voor ${formatEurDecimal(OWNED_REFUEL_PRICE_PER_LITER)}/L in plaats van ${formatEurDecimal(MAP_REFUEL_PRICE_PER_LITER)}/L (80% korting).`
                          : `Dure eenmalige upgrade om in ${selectedCity.name} zelf goedkoop te tanken (${formatEurDecimal(OWNED_REFUEL_PRICE_PER_LITER)}/L i.p.v. ${formatEurDecimal(MAP_REFUEL_PRICE_PER_LITER)}/L).`}
                      </p>
                    </div>
                    {built.hasFuelStation ? (
                      <span className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-xs font-bold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
                        Actief · {formatEurDecimal(OWNED_REFUEL_PRICE_PER_LITER)}/L
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={balance < PORT_FUEL_STATION_UPGRADE_COST || busy}
                        onClick={() => handleAction(() => onUpgradePortFuel(selectedCity.id))}
                        className="px-4 py-2.5 bg-sky-500 hover:bg-sky-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Upgrade bouwen · {formatEur(PORT_FUEL_STATION_UPGRADE_COST)}
                      </button>
                    )}
                  </div>

                  {/* Per-port Ligplaatsen card */}
                  <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border-2 border-amber-200 dark:border-amber-700/60 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Warehouse className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                          <span>Ligplaatsen in {selectedCity.name}</span>
                        </h4>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                          Ligplaatsen horen specifiek bij {selectedCity.name}. Als alle ligplaatsen vol zijn, blijft een schip in het laadstation liggen en moeten andere boten wachten.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 tabular-nums">
                      {(['small', 'medium', 'large'] as ShipSizeCategory[]).map((sz) => {
                        const lpSpec = STANDPLAATS_SPECS[sz];
                        const cap = getPortLigplaatsen(built)[sz];
                        const used = getPortLigplaatsCounts(selectedCity.id, ships)[sz];
                        const free = Math.max(0, cap - used);
                        return (
                          <div
                            key={sz}
                            className="p-3 rounded-xl bg-white dark:bg-[#09131d] border border-amber-200 dark:border-amber-800/70 flex flex-col justify-between gap-2"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {sz === 'small' ? 'Klein' : sz === 'medium' ? 'Normaal' : 'Groot'}
                              </span>
                              <span className="font-mono font-bold text-amber-700 dark:text-amber-300">
                                {used}/{cap}{' '}
                                <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  ({free} vrij)
                                </span>
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={balance < lpSpec.cost || busy}
                              onClick={() => handleAction(() => onBuyStandplaats(selectedCity.id, sz))}
                              className="w-full py-1.5 px-2.5 bg-amber-400 hover:bg-amber-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-bold text-[11px] rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>+1 · {formatEur(lpSpec.cost)}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Individual Stations, Level Upgrades & Cranes */}
                  {(() => {
                    const stations = built.stations || [];
                    const maxStations = PORT_TIER_SPECS[built.tier].maxStations;
                    const stationBuyCost = getStationBuyCost(built.tier);
                    const requiredStaff = occ?.requiredStaff ?? 0;
                    const freeStaff = built.staffCount - requiredStaff;
                    const staffNeededForNewStation = STAFF_PER_STATION + STAFF_PER_CRANE;
                    const canAddStation = stations.length < maxStations;
                    const hasStaffForStation = freeStaff >= staffNeededForNewStation;
                    const largeCount = stations.filter((s) => s.level === 'large').length;

                    return (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                              Laad- &amp; Losstations ({stations.length}/{maxStations}) ·{' '}
                              <span className="text-amber-600 dark:text-amber-400 font-mono">
                                {occ?.totalCranes || 0} kranen totaal
                              </span>
                            </h4>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              1 container duurt 1 min per kraan (bijv. 3 containers met 3+ kranen = 1 min · 180 containers met 1 kraan = 3 uur).
                            </p>
                          </div>

                          {canAddStation && (
                            <button
                              type="button"
                              disabled={
                                balance < stationBuyCost || !hasStaffForStation || busy
                              }
                              onClick={() => handleAction(() => onBuyStation(selectedCity.id))}
                              className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-md flex items-center gap-1 cursor-pointer shrink-0"
                              title={
                                !hasStaffForStation
                                  ? `Minimaal ${staffNeededForNewStation} vrije personeelsleden nodig`
                                  : 'Koop een extra klein station (1 kraan)'
                              }
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>
                                {!hasStaffForStation
                                  ? `+1 Station (${staffNeededForNewStation} pers. nodig)`
                                  : `+1 Station Kopen · ${formatEur(stationBuyCost)}`}
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {stations.map((st, idx) => {
                            const occupant = occ?.stationOccupants[st.id];
                            const maxCranes = STATION_MAX_CRANES[st.level];
                            const craneCost = getCraneBuyCost(st.level);
                            const hasStaffForCrane = freeStaff >= STAFF_PER_CRANE;
                            const nextLvl: PortTier | null =
                              st.level === 'small'
                                ? 'medium'
                                : st.level === 'medium'
                                  ? 'large'
                                  : null;
                            const stUpgCost = getStationUpgradeCost(st.level);

                            let upgBlocker: string | null = null;
                            if (nextLvl === 'medium') {
                              if (built.tier === 'small') {
                                upgBlocker = 'Middelgrote Haven nodig';
                              } else if ((built.depthLevel || 1) < 2) {
                                upgBlocker = '12m havendiepte nodig';
                              }
                            } else if (nextLvl === 'large') {
                              if (built.tier !== 'large') {
                                upgBlocker = 'Grote Haven nodig';
                              } else if (largeCount >= 2) {
                                upgBlocker = 'Max 2 grote stations';
                              } else if ((built.depthLevel || 1) < 3) {
                                upgBlocker = '16m havendiepte nodig';
                              }
                            }

                            const levelLabel =
                              st.level === 'large'
                                ? 'Groot'
                                : st.level === 'medium'
                                  ? 'Normaal'
                                  : 'Klein';
                            const remMinutes = occupant
                              ? Math.max(
                                  1,
                                  Math.ceil(
                                    (1 - occupant.activityProgress) *
                                      (occupant.activityDurationHours || 1 / 60) *
                                      60
                                  )
                                )
                              : 0;

                            return (
                              <div
                                key={st.id}
                                className={`p-3.5 rounded-xl border text-xs space-y-2.5 ${
                                  occupant
                                    ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-400 dark:border-amber-500/60'
                                    : 'bg-slate-50 dark:bg-[#0b1622] border-slate-200 dark:border-slate-800'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <span
                                      className={`font-bold ${
                                        st.level === 'large'
                                          ? 'text-amber-700 dark:text-amber-300'
                                          : st.level === 'medium'
                                            ? 'text-sky-700 dark:text-sky-300'
                                            : 'text-emerald-700 dark:text-emerald-300'
                                      }`}
                                    >
                                      Station #{idx + 1} · {levelLabel}
                                    </span>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {st.level === 'small'
                                        ? 'Alleen klein schip · max 3 kranen'
                                        : st.level === 'medium'
                                          ? 'Klein & normaal schip · max 7 kranen'
                                          : 'Groot schip of lager · max 17 kranen'}
                                    </div>
                                  </div>
                                  <span className="font-mono font-semibold text-slate-800 dark:text-white bg-white dark:bg-slate-900/90 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 tabular-nums">
                                    {st.cranes}/{maxCranes} kranen
                                  </span>
                                </div>

                                {occupant ? (
                                  isShipParkedInStation(occupant) ? (
                                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700/70 space-y-2">
                                      <div className="flex items-center justify-between gap-2 text-slate-900 dark:text-white">
                                        <span className="flex items-center gap-1.5 font-bold truncate">
                                          <Ship className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                          <span className="truncate">{occupant.name}</span>
                                        </span>
                                        <span className="px-1.5 py-0.5 rounded bg-rose-200 dark:bg-rose-500/30 text-[10px] font-bold text-rose-900 dark:text-rose-200 shrink-0">
                                          Ligt stil in laadstation
                                        </span>
                                      </div>
                                      {(() => {
                                        const canMove = hasFreeLigplaatsAtPort(
                                          built,
                                          ships,
                                          occupant.classId
                                        );
                                        const sz = shipClassToSize(occupant.classId);
                                        return (
                                          <button
                                            type="button"
                                            disabled={!canMove || busy}
                                            onClick={() =>
                                              handleAction(() => onMoveShipToLigplaats(occupant.id))
                                            }
                                            className="w-full py-1.5 px-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                                          >
                                            <Warehouse className="w-3.5 h-3.5" />
                                            <span>
                                              {canMove
                                                ? 'Naar ligplaats varen (station vrijmaken)'
                                                : `Alle ${STANDPLAATS_SPECS[sz].pluralLabel.toLowerCase()} vol`}
                                            </span>
                                          </button>
                                        );
                                      })()}
                                    </div>
                                  ) : (
                                    <div className="p-2 rounded bg-white dark:bg-[#09131d]/90 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-slate-900 dark:text-white tabular-nums">
                                      <span className="flex items-center gap-1.5 font-medium truncate">
                                        <Ship className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                        <span className="truncate">{occupant.name}</span>
                                      </span>
                                      <span className="font-mono text-amber-700 dark:text-amber-300 shrink-0">
                                        {occupant.activity === 'loading' ? 'Laden' : 'Ontladen'}{' '}
                                        {Math.round(occupant.activityProgress * 100)}% (~{remMinutes}m)
                                      </span>
                                    </div>
                                  )
                                ) : (
                                  <div className="text-emerald-600 dark:text-emerald-400 font-medium">
                                    Laadstation vrij
                                  </div>
                                )}

                                <div className="flex items-center gap-2 pt-1 flex-wrap">
                                  {st.cranes < maxCranes ? (
                                    <button
                                      type="button"
                                      disabled={
                                        balance < craneCost || !hasStaffForCrane || busy
                                      }
                                      onClick={() =>
                                        handleAction(() =>
                                          onBuyStationCrane(selectedCity.id, st.id)
                                        )
                                      }
                                      className="flex-1 py-1.5 px-2.5 bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-45 text-sky-800 dark:text-sky-300 font-semibold text-[11px] rounded-md flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <Wrench className="w-3 h-3" />
                                      <span>
                                        {!hasStaffForCrane
                                          ? `+1 Kraan (${STAFF_PER_CRANE} pers. nodig)`
                                          : `+1 Kraan · ${formatEur(craneCost)}`}
                                      </span>
                                    </button>
                                  ) : (
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                                      Max kranen ({maxCranes})
                                    </span>
                                  )}

                                  {nextLvl && stUpgCost !== null && (
                                    <button
                                      type="button"
                                      disabled={
                                        Boolean(upgBlocker) || balance < stUpgCost || busy
                                      }
                                      onClick={() =>
                                        handleAction(() =>
                                          onUpgradeStation(selectedCity.id, st.id)
                                        )
                                      }
                                      className="flex-1 py-1.5 px-2.5 bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 border border-amber-400 dark:border-amber-500/50 disabled:border-slate-300 dark:disabled:border-slate-700 disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:text-slate-400 dark:disabled:text-slate-500 text-amber-800 dark:text-amber-300 font-semibold text-[11px] rounded-md cursor-pointer whitespace-nowrap"
                                      title={
                                        upgBlocker ||
                                        `Uitbreiden naar ${
                                          nextLvl === 'large'
                                            ? 'Groot (max 17 kranen)'
                                            : 'Normaal (max 7 kranen)'
                                        }`
                                      }
                                    >
                                      {upgBlocker
                                        ? upgBlocker
                                        : `Naar ${
                                            nextLvl === 'large' ? 'Groot' : 'Normaal'
                                          } · ${formatEur(stUpgCost)}`}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {occ && occ.queuedShips.length > 0 && (
                          <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-xs text-amber-800 dark:text-amber-200">
                            <strong>Wachtrij ({occ.queuedShips.length}):</strong>{' '}
                            {occ.queuedShips.map((s) => s.name).join(', ')} wacht(en) op een vrije
                            compatibele ligplaats (of diepere havenvloer).
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Section 2: Per-Haven Ligplaatsen */}
        {section === 'standplaatsen' && (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="p-4 rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border-2 border-amber-200 dark:border-amber-700/60">
              <div className="flex items-start gap-3">
                <Warehouse className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Ligplaatsen per Haven
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    Ligplaatsen zijn gekoppeld aan elke eigen haven apart. Als alle ligplaatsen in een haven vol zijn, blijft een schip in het laadstation liggen en moeten andere schepen wachten tot er plek vrijkomt.
                  </p>
                </div>
              </div>
            </div>

            {builtPortsList.length === 0 ? (
              <div className="p-8 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Bouw eerst een eigen haven om ligplaatsen te kopen en te beheren.
                </p>
                <button
                  type="button"
                  onClick={onStartCoastalBuild}
                  className="playful-btn px-4 py-2 bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 text-slate-950 font-extrabold text-xs rounded-2xl cursor-pointer"
                >
                  Nieuwe haven op kaart bouwen
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {builtPortsList.map((city) => {
                  const bp = builtPorts[city.id];
                  const lp = getPortLigplaatsen(bp);
                  const usedMap = getPortLigplaatsCounts(city.id, ships);
                  const parkedHere = ships.filter(
                    (s) => s.currentPortId === city.id && isShipParkedInStation(s)
                  );
                  return (
                    <div
                      key={city.id}
                      className="p-5 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border-2 border-slate-200 dark:border-slate-800 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <h4 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                            <Anchor className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            <span>{city.name}</span>
                            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                              ({PORT_TIER_SPECS[bp.tier].label})
                            </span>
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPortId(city.id);
                            setSection('ports');
                          }}
                          className="text-xs font-bold text-sky-700 dark:text-sky-300 hover:underline cursor-pointer"
                        >
                          Open stations &amp; kranen
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 tabular-nums">
                        {(['small', 'medium', 'large'] as ShipSizeCategory[]).map((sz) => {
                          const spec = STANDPLAATS_SPECS[sz];
                          const used = usedMap[sz];
                          const total = lp[sz];
                          const free = Math.max(0, total - used);
                          return (
                            <div
                              key={sz}
                              className="p-4 rounded-xl bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
                            >
                              <div className="space-y-1.5">
                                <div className="text-sm font-bold text-slate-900 dark:text-white">
                                  {spec.pluralLabel}
                                </div>
                                <div className="flex justify-between text-xs">
                                  <span className="text-slate-500 dark:text-slate-400">Bezet:</span>
                                  <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                                    {used}/{total}
                                  </span>
                                </div>
                                <div className="flex justify-between text-xs">
                                  <span className="text-slate-500 dark:text-slate-400">Vrij:</span>
                                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                    {free}
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={balance < spec.cost || busy}
                                onClick={() => handleAction(() => onBuyStandplaats(city.id, sz))}
                                className="w-full py-2 px-3 bg-amber-400 hover:bg-amber-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-bold text-xs rounded-xl flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>+1 Ligplaats · {formatEur(spec.cost)}</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>

                      {parkedHere.length > 0 && (
                        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 space-y-2">
                          <div className="text-xs font-bold text-rose-800 dark:text-rose-200">
                            Schepen die momenteel in een laadstation in {city.name} blijven liggen:
                          </div>
                          <div className="space-y-1.5">
                            {parkedHere.map((ps) => {
                              const canMove = hasFreeLigplaatsAtPort(bp, ships, ps.classId);
                              return (
                                <div
                                  key={ps.id}
                                  className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-[#09131d] px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-800/70"
                                >
                                  <span className="font-bold text-slate-900 dark:text-white truncate">
                                    {ps.name}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!canMove || busy}
                                    onClick={() => handleAction(() => onMoveShipToLigplaats(ps.id))}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-400 text-slate-950 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                                  >
                                    {canMove ? 'Naar ligplaats' : 'Ligplaatsen vol'}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
