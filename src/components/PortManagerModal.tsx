import React, { useState } from 'react';
import {
  Anchor,
  ArrowUpCircle,
  Building2,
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
  getAllRefuelStations,
  getCraneBuyCost,
  getFleetSizeCounts,
  getPortBuildCost,
  getPortUpgradeCost,
  getRefuelPricePerLiter,
  getRefuelStationById,
  getStationBuyCost,
  getStationUpgradeCost,
  MAP_REFUEL_PRICE_PER_LITER,
  OWNED_REFUEL_PRICE_PER_LITER,
  PlayerShip,
  PORT_TIER_SPECS,
  PortCity,
  PortTier,
  type ShipSizeCategory,
  STAFF_HIRE_PACK_COST,
  STAFF_HIRE_PACK_SIZE,
  STAFF_PER_CRANE,
  STAFF_PER_STATION,
  STANDPLAATS_SPECS,
  type StandplaatsenPool,
  STATION_MAX_CRANES,
} from '../shared/maritime';

interface PortManagerModalProps {
  balance: number;
  builtPorts: Record<string, BuiltPort>;
  customPorts: PortCity[];
  ownedRefuelStations: Record<string, boolean>;
  standplaatsen: StandplaatsenPool;
  ships: PlayerShip[];
  initialPortId?: string | null;
  initialSection?: 'ports' | 'refuel' | 'standplaatsen';
  onClose: () => void;
  onBuildPort: (portId: string, tier: PortTier) => Promise<void>;
  onStartCoastalBuild: () => void;
  onUpgradePort: (portId: string) => Promise<void>;
  onBuyStation: (portId: string) => Promise<void>;
  onUpgradeStation: (portId: string, stationId: string) => Promise<void>;
  onBuyStationCrane: (portId: string, stationId: string) => Promise<void>;
  onUpgradePortDepth: (portId: string) => Promise<void>;
  onHirePortStaff: (portId: string) => Promise<void>;
  onBuyRefuelStation: (stationId: string) => Promise<void>;
  onBuyStandplaats: (size: ShipSizeCategory) => Promise<void>;
}

export function PortManagerModal({
  balance,
  builtPorts,
  customPorts,
  ownedRefuelStations,
  standplaatsen,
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
  onHirePortStaff,
  onBuyRefuelStation,
  onBuyStandplaats,
}: PortManagerModalProps) {
  const allPorts = getAllPorts(customPorts);
  const [section, setSection] = useState<'ports' | 'refuel' | 'standplaatsen'>(initialSection);
  const [selectedPortId, setSelectedPortId] = useState<string>(
    initialPortId && allPorts.some((p) => p.id === initialPortId)
      ? initialPortId
      : Object.keys(builtPorts)[0] || 'london'
  );
  const [filter, setFilter] = useState<'all' | 'built' | 'unbuilt'>('all');
  const [busy, setBusy] = useState(false);

  const selectedCity = allPorts.find((p) => p.id === selectedPortId) || allPorts[0];
  const built = builtPorts[selectedCity.id];
  const occ = built ? computePortOccupancy(built, ships) : null;
  const allRefuelStations = getAllRefuelStations();
  const ownedRefuelCount = allRefuelStations.filter((st) => ownedRefuelStations[st.id]).length;
  const fleetCounts = getFleetSizeCounts(ships);

  const filteredPorts = allPorts.filter((p) => {
    const isBuilt = Boolean(builtPorts[p.id]);
    if (filter === 'built') return isBuilt;
    if (filter === 'unbuilt') return !isBuilt;
    return true;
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
  const cityStation = getRefuelStationById(selectedCity.id);
  const cityStationOwned = Boolean(ownedRefuelStations[selectedCity.id]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-5xl max-h-[90vh] bg-white dark:bg-[#0f1c29] border border-slate-200 dark:border-slate-700 rounded-xl flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Building2 className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            <div>
              <h2
                className="text-xl font-bold text-slate-900 dark:text-white tracking-wide"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                HAVENS, TANKSTATIONS &amp; STANDPLAATSEN
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Beheer eigen havens ({builtCount}/{allPorts.length}), tankstations ({ownedRefuelCount}/{allRefuelStations.length}) en vlootstandplaatsen
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Saldo:{' '}
              <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
                {formatEur(balance)}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Section Switcher */}
        <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1622] flex items-center justify-between gap-2 overflow-x-auto">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-[#09131d] rounded-lg border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setSection('ports')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                section === 'ports'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Havens &amp; Ligplaatsen ({builtCount})
            </button>
            <button
              type="button"
              onClick={() => setSection('refuel')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                section === 'refuel'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Refuel Stations ({ownedRefuelCount}/{allRefuelStations.length})
            </button>
            <button
              type="button"
              onClick={() => setSection('standplaatsen')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                section === 'standplaatsen'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Standplaatsen ({ships.length}/{standplaatsen.small + standplaatsen.medium + standplaatsen.large})
            </button>
          </div>

          <button
            type="button"
            onClick={onStartCoastalBuild}
            className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Anchor className="w-3.5 h-3.5" />
            <span>Kusthaven op Kaart Bouwen</span>
          </button>
        </div>

        {/* Section 1: Ports & Berth Stations */}
        {section === 'ports' && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
            {/* Left city list */}
            <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col min-h-0 max-h-64 lg:max-h-none bg-slate-50 dark:bg-[#0b1622]">
              <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 bg-slate-100 dark:bg-[#09131d]">
                {(
                  [
                    { id: 'all', label: `Alle (${allPorts.length})` },
                    { id: 'built', label: `Eigen (${builtCount})` },
                    { id: 'unbuilt', label: `Stadshaven (${allPorts.length - builtCount})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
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
                            · {city.isCustom ? 'Eigen Kusthaven' : city.country}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {city.region}
                          {ownedRefuelStations[city.id] ? ' · Eigen Tankstation (€0,60/L)' : ''}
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
                      {selectedCity.name}, {selectedCity.country}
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

              {/* Local Refuel Station Card */}
              {cityStation && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-start gap-3">
                    <Fuel
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        cityStationOwned
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-sky-600 dark:text-sky-400'
                      }`}
                    />
                    <div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {cityStation.name} —{' '}
                        <span
                          className={
                            cityStationOwned
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {formatEurDecimal(
                            getRefuelPricePerLiter(cityStation.id, ownedRefuelStations)
                          )}
                          /L
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {cityStationOwned
                          ? 'Eigen station: u betaalt slechts 20% van de map-prijs (€0,60/L).'
                          : `Map refuel station kost €${MAP_REFUEL_PRICE_PER_LITER.toFixed(2)}/L. Koop eigen station voor 20% prijs (€0,60/L).`}
                      </div>
                    </div>
                  </div>

                  {cityStationOwned ? (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      In eigendom
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={balance < cityStation.buyCost || busy}
                      onClick={() => handleAction(() => onBuyRefuelStation(cityStation.id))}
                      className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      Station Kopen · {formatEur(cityStation.buyCost)}
                    </button>
                  )}
                </div>
              )}

              {!built ? (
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
                          disabled={!canAfford || busy}
                          onClick={() => handleAction(() => onBuildPort(selectedCity.id, tier))}
                          className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Bouwen · {formatEur(cost)}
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
                                ) : (
                                  <div className="text-emerald-600 dark:text-emerald-400 font-medium">
                                    Ligplaats vrij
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

        {/* Section 2: Refuel Stations Worldwide */}
        {section === 'refuel' && (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Refuel Stations op de Wereldkaart (€3,00/L vs Eigen Station €0,60/L)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Als de brandstof op is moet een schip nieuwe brandstof halen bij een refuel station. Op stations van de map betaalt u €{MAP_REFUEL_PRICE_PER_LITER.toFixed(2)} per liter. Koopt u uw eigen station, dan betaalt u slechts 20% (€{OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)} per liter)!
                </p>
              </div>
              <div className="text-xs font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                In eigendom: {ownedRefuelCount} / {allRefuelStations.length}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {allRefuelStations.map((st) => {
                const isOwned = Boolean(ownedRefuelStations[st.id]);
                const price = getRefuelPricePerLiter(st.id, ownedRefuelStations);
                return (
                  <div
                    key={st.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                      isOwned
                        ? 'bg-emerald-50 dark:bg-emerald-950/25 border-emerald-400 dark:border-emerald-500/60'
                        : 'bg-slate-50 dark:bg-[#0b1622] border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Fuel
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isOwned
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-sky-600 dark:text-sky-400'
                          }`}
                        />
                        <span>{st.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {st.kind === 'offshore' ? 'Zee-tankstation op vaarroute' : 'Haventankstation'} · {st.region}
                      </div>
                      <div className="text-xs font-mono mt-1 tabular-nums text-slate-700 dark:text-slate-300">
                        Tarief:{' '}
                        <span
                          className={
                            isOwned
                              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                              : 'text-amber-600 dark:text-amber-400'
                          }
                        >
                          {formatEurDecimal(price)}/L {isOwned ? '(20% eigen tarief)' : '(Map-prijs)'}
                        </span>
                      </div>
                    </div>

                    {isOwned ? (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        Eigenaar
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={balance < st.buyCost || busy}
                        onClick={() => handleAction(() => onBuyRefuelStation(st.id))}
                        className="px-3 py-2 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Kopen · {formatEur(st.buyCost)}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Section 3: Standplaatsen Pool */}
        {section === 'standplaatsen' && (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <Warehouse className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Vlootstandplaatsen per Scheepssoort
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Elk vrachtschip heeft een standplaats nodig om te kunnen varen. Standplaatsen zijn niet gekoppeld aan één specifiek schip en kunnen vrij worden gebruikt door elk schip van diezelfde soort (klein, normaal of groot).
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(['small', 'medium', 'large'] as ShipSizeCategory[]).map((sz) => {
                const spec = STANDPLAATS_SPECS[sz];
                const used = fleetCounts[sz];
                const total = standplaatsen[sz] ?? 0;
                const free = Math.max(0, total - used);

                return (
                  <div
                    key={sz}
                    className="p-5 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2">
                      <div className="text-base font-bold text-slate-900 dark:text-white">
                        {spec.pluralLabel}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{spec.description}</p>
                      <div className="pt-2 space-y-1 text-xs tabular-nums">
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-400">Totaal plaatsen:</span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {total}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-400">Schepen in bezit:</span>
                          <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                            {used}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500 dark:text-slate-400">Vrij beschikbaar:</span>
                          <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                            {free}
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={balance < spec.cost || busy}
                      onClick={() => handleAction(() => onBuyStandplaats(sz))}
                      className="w-full py-2.5 px-4 bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-xs rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+1 Standplaats · {formatEur(spec.cost)}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
