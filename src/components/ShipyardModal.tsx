import React, { useState } from 'react';
import { ArrowUpCircle, Box, Check, ChevronDown, ChevronUp, Fuel, Gauge, Lock, Pencil, Plus, Shield, Ship, Trash2, Wrench, X, Zap } from 'lucide-react';
import {
  type BuiltPort,
  canPortHandleShip,
  canUnlockSecondEngine,
  formatEur,
  type FuelStation,
  getContainerSlotCost,
  getContainerSlotsBatchCost,
  getAllPorts,
  getLocationById,
  getPortLigplaatsCounts,
  getPortLigplaatsen,
  getSecondEngineCost,
  getShipEngineTier,
  getShipFuelPerDay,
  getShipFuelPerKm,
  getShipMaxContainers,
  getShipMaxOnboardCranes,
  getShipMaxUpgradeLevel,
  getShipOnboardCraneCost,
  getShipOnboardCranes,
  getShipSellValue,
  getShipSizeLabel,
  getShipSpeedKmh,
  getShipSpeedKnots,
  getShipTankCapacity,
  getShipTotalGuards,
  getUpgradeCost,
  hasFreeLigplaatsAtPort,
  SHIP_ONBOARD_CRANE_COSTS,
  NM_TO_KM,
  type OilRig,
  PlayerShip,
  PORT_TIER_SPECS,
  PortCity,
  SHIP_CLASSES,
  SHIP_ZONES,
  ShipClassId,
  shipClassToSize,
  type ShipSizeCategory,
  ShipZoneId,
  STANDPLAATS_SPECS,
  UpgradeType,
} from '../shared/maritime';
import { ShipImage } from './ShipImage';
import {
  getRequiredRankForUnlock,
  getShipClassUnlockKey,
  hasRankForUnlock,
} from '../shared/ranks';
import bannerShipyardImg from '../assets/images/banner_shipyard_dock_1798100431676.jpg';

interface ShipyardModalProps {
  balance: number;
  xp?: number;
  ships: PlayerShip[];
  builtPorts: Record<string, BuiltPort>;
  customPorts: PortCity[];
  customRigs: OilRig[];
  customFuelStations: FuelStation[];
  initialTab?: 'buy' | 'upgrade';
  initialShipId?: string | null;
  onClose: () => void;
  onBuyShip: (classId: ShipClassId, shipName: string, portId: string) => Promise<void>;
  onSellShip: (shipId: string) => Promise<void>;
  onRenameShip: (shipId: string, newName: string) => Promise<void>;
  onBuyStandplaats: (portId: string, size: ShipSizeCategory) => Promise<void>;
  onUpgradeShip: (shipId: string, upgradeType: UpgradeType, amount?: number) => Promise<void>;
  onUpdateSecurityZones: (shipId: string, zones: Record<ShipZoneId, number>) => Promise<void>;
}

const OTHER_UPGRADES: {
  type: Exclude<UpgradeType, 'containers' | 'onboardCranes' | 'engineTier'>;
  label: string;
  effect: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    type: 'engine',
    label: 'Motorefficiëntie',
    effect: '-8% brandstofverbruik per km (L/km)',
    icon: Fuel,
  },
  {
    type: 'speed',
    label: 'Romp & Schroef',
    effect: '+1,5 knopen vaarsnelheid',
    icon: Gauge,
  },
  {
    type: 'security',
    label: 'Scheepsbeveiliging',
    effect: '+2 beveiligers voor piratengebieden',
    icon: Shield,
  },
];

export function ShipyardModal({
  balance,
  xp = 0,
  ships,
  builtPorts,
  customPorts,
  customRigs,
  customFuelStations,
  initialTab = 'buy',
  initialShipId,
  onClose,
  onBuyShip,
  onSellShip,
  onRenameShip,
  onBuyStandplaats,
  onUpgradeShip,
  onUpdateSecurityZones,
}: ShipyardModalProps) {
  const builtPortList = getAllPorts(customPorts).filter((p) => Boolean(builtPorts[p.id]));
  const [tab, setTab] = useState<'buy' | 'upgrade'>(initialTab);
  const [selectedPortId, setSelectedPortId] = useState(builtPortList[0]?.id || '');
  const [customShipName, setCustomShipName] = useState('');
  const [selectedShipId, setSelectedShipId] = useState<string>(
    initialShipId || ships[0]?.id || ''
  );
  const [editingName, setEditingName] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileTopCollapsed, setMobileTopCollapsed] = useState(false);

  const effectivePortId = builtPorts[selectedPortId] ? selectedPortId : builtPortList[0]?.id || '';
  const deliveryBuiltPort = effectivePortId ? builtPorts[effectivePortId] : undefined;
  const deliveryPortName =
    builtPortList.find((p) => p.id === effectivePortId)?.name || 'deze haven';
  const portLigplaatsen = getPortLigplaatsen(deliveryBuiltPort);
  const portLigplaatsenUsed = effectivePortId
    ? getPortLigplaatsCounts(effectivePortId, ships)
    : { small: 0, medium: 0, large: 0 };
  const activeShip = ships.find((s) => s.id === selectedShipId) || ships[0];

  const handleBuy = async (classId: ShipClassId) => {
    if (!effectivePortId) return;
    setBusy(true);
    try {
      await onBuyShip(classId, customShipName.trim(), effectivePortId);
      setCustomShipName('');
    } finally {
      setBusy(false);
    }
  };

  const handleUpgrade = async (type: UpgradeType, amount?: number) => {
    if (!activeShip) return;
    setBusy(true);
    try {
      await onUpgradeShip(activeShip.id, type, amount);
    } finally {
      setBusy(false);
    }
  };

  const handleBuySlot = async (size: ShipSizeCategory) => {
    if (!effectivePortId) return;
    setBusy(true);
    try {
      await onBuyStandplaats(effectivePortId, size);
    } finally {
      setBusy(false);
    }
  };

  const handleSell = async (shipId: string) => {
    setBusy(true);
    try {
      await onSellShip(shipId);
    } finally {
      setBusy(false);
    }
  };

  const adjustZoneGuard = async (zoneId: ShipZoneId, delta: number) => {
    if (!activeShip) return;
    const maxGuards = getShipTotalGuards(activeShip);
    const currentTotal = Object.values(activeShip.securityZones).reduce((a, b) => a + b, 0);
    const nextVal = activeShip.securityZones[zoneId] + delta;
    if (nextVal < 0) return;
    if (delta > 0 && currentTotal >= maxGuards) return;

    const nextZones = { ...activeShip.securityZones, [zoneId]: nextVal };
    setBusy(true);
    try {
      await onUpdateSecurityZones(activeShip.id, nextZones);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-sky-950/55 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="modal-pop w-full max-w-5xl max-h-[90vh] bg-[#fffef9] dark:bg-[#11243a] border-2 border-sky-300 dark:border-sky-600/50 rounded-[28px] flex flex-col overflow-hidden shadow-[0_20px_50px_rgba(14,74,116,0.28)]">
        {/* Illustrated Shipyard Header */}
        <div className="relative shrink-0 overflow-hidden bg-sky-600">
          <img
            src={bannerShipyardImg}
            alt="Vrolijke scheepswerf met kranen en vrachtschip"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className={`game-banner-scrim relative px-4 sm:px-6 ${mobileTopCollapsed ? 'py-2.5 sm:py-5' : 'py-3.5 sm:py-5'} flex items-center justify-between gap-2.5 sm:gap-4`}>
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className={`${mobileTopCollapsed ? 'w-9 h-9 sm:w-11 sm:h-11' : 'w-10 h-10 sm:w-11 sm:h-11'} rounded-2xl bg-sky-400 border-b-4 border-sky-600 flex items-center justify-center shadow-md shrink-0`}>
                <Ship className="w-5 h-5 text-slate-950" />
              </div>
              <div className="min-w-0">
                <h2
                  className="text-lg sm:text-2xl font-bold text-white leading-tight drop-shadow truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Scheepswerf &amp; Vloot
                </h2>
                <p className={`${mobileTopCollapsed ? 'hidden sm:block' : 'block'} text-xs font-bold text-sky-100 mt-0.5 tabular-nums`}>
                  Saldo: {formatEur(balance)} · {ships.length} {ships.length === 1 ? 'schip' : 'schepen'} in de vaart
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

        {/* Playful Sub-nav Tabs */}
        <div className={`${mobileTopCollapsed ? 'hidden sm:flex' : 'flex'} px-4 sm:px-6 py-2.5 sm:py-3 border-b-2 border-sky-100 dark:border-sky-800/80 items-center justify-between gap-3 sm:gap-4 flex-wrap bg-sky-50/70 dark:bg-[#0e2035] shrink-0`}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('buy')}
              className={`playful-btn px-4 py-2 text-xs font-extrabold rounded-2xl whitespace-nowrap cursor-pointer border-b-4 ${
                tab === 'buy'
                  ? 'bg-sky-400 text-slate-950 border-sky-600 shadow-sm'
                  : 'bg-white dark:bg-[#17304c] text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800'
              }`}
            >
              Nieuw schip kopen
            </button>
            <button
              type="button"
              onClick={() => setTab('upgrade')}
              className={`playful-btn px-4 py-2 text-xs font-extrabold rounded-2xl whitespace-nowrap cursor-pointer border-b-4 ${
                tab === 'upgrade'
                  ? 'bg-amber-400 text-slate-950 border-amber-600 shadow-sm'
                  : 'bg-white dark:bg-[#17304c] text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-800'
              }`}
            >
              Upgrades &amp; Naam ({ships.length})
            </button>
          </div>

          {tab === 'buy' && (
            <div className="flex items-center gap-3 flex-wrap">
              <input
                type="text"
                maxLength={28}
                value={customShipName}
                onChange={(e) => setCustomShipName(e.target.value)}
                placeholder="Scheepsnaam (optioneel)"
                className="px-3 py-1.5 text-xs bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
              <select
                value={effectivePortId}
                onChange={(e) => setSelectedPortId(e.target.value)}
                disabled={builtPortList.length === 0}
                className="px-3 py-1.5 text-xs bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 disabled:opacity-60"
              >
                {builtPortList.length === 0 ? (
                  <option value="">Bouw eerst een kusthaven</option>
                ) : (
                  builtPortList.map((p) => (
                    <option key={p.id} value={p.id}>
                      Afleveren in {p.name} ({PORT_TIER_SPECS[builtPorts[p.id].tier].label})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {tab === 'buy' ? (
            <>
              {/* Per-Haven Ligplaatsen Bar */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                      Ligplaatsen in {deliveryBuiltPort ? deliveryPortName : 'gekozen haven'}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Ligplaatsen horen per haven. Kies bovenaan de afleverhaven om ligplaatsen te bekijken of bij te kopen.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 tabular-nums">
                  {(['small', 'medium', 'large'] as ShipSizeCategory[]).map((sz) => {
                    const spec = STANDPLAATS_SPECS[sz];
                    const used = portLigplaatsenUsed[sz];
                    const cap = portLigplaatsen[sz];
                    const canAffordSlot = balance >= spec.cost && Boolean(deliveryBuiltPort);
                    return (
                      <div
                        key={sz}
                        className="p-3 rounded-lg bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-white">
                            {spec.pluralLabel}
                          </div>
                          <div className="text-[11px] font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                            {used} / {cap} bezet
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!canAffordSlot || busy}
                          onClick={() => handleBuySlot(sz)}
                          className="px-2.5 py-1.5 bg-sky-500 hover:bg-sky-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 font-semibold text-[11px] rounded-md flex items-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{formatEur(spec.cost)}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Ship Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {(Object.keys(SHIP_CLASSES) as ShipClassId[]).map((cid) => {
                  const spec = SHIP_CLASSES[cid];
                  const size = shipClassToSize(cid);
                  const deliveryBuilt = effectivePortId ? builtPorts[effectivePortId] : undefined;
                  const hasSlot = hasFreeLigplaatsAtPort(deliveryBuilt, ships, cid);
                  const canAfford = balance >= spec.price;
                  const portFits = deliveryBuilt ? canPortHandleShip(deliveryBuilt, cid) : false;
                  const sizeLabel = getShipSizeLabel(size);
                  const unlockKey = getShipClassUnlockKey(cid);
                  const rankUnlocked = unlockKey ? hasRankForUnlock(xp, unlockKey) : true;
                  const reqRank = unlockKey ? getRequiredRankForUnlock(unlockKey) : null;

                  return (
                    <div
                      key={cid}
                      className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden bg-slate-50 dark:bg-[#0b1622] flex flex-col"
                    >
                      <div className="aspect-video w-full overflow-hidden border-b border-slate-200 dark:border-slate-800 relative">
                        <ShipImage classId={cid} className="w-full h-full" />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
                        <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                          <div>
                            <h3 className="text-lg font-bold text-white">{spec.name}</h3>
                            <p className="text-xs text-slate-200">{spec.subtitle}</p>
                          </div>
                          {!rankUnlocked && reqRank && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950/85 border border-amber-400/70 text-amber-300 text-[10px] font-extrabold whitespace-nowrap shrink-0">
                              <Lock className="w-3 h-3" />
                              Rang {reqRank.level}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                        <div className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs tabular-nums">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">
                              Containerplaatsen
                            </span>
                            <div className="text-slate-900 dark:text-white font-semibold">
                              Start {spec.baseContainers} · Max {spec.maxContainers} TEU
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">Max vaartijd</span>
                            <div className="text-slate-900 dark:text-white font-semibold">
                              Tot {spec.maxVoyageHours} uur
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">
                              Tank / Verbruik
                            </span>
                            <div className="text-slate-900 dark:text-white font-semibold font-mono">
                              {spec.fuelCapacityLiters.toLocaleString('nl-NL')} L ·{' '}
                              {Math.round(spec.fuelPerNm / NM_TO_KM)} L/km
                            </div>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400">
                              Ligplaatsen ({sizeLabel})
                            </span>
                            <div
                              className={`font-semibold font-mono ${
                                hasSlot
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {portLigplaatsenUsed[size]} / {portLigplaatsen[size]} bezet
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                          <div>
                            <div className="text-base font-bold font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                              {formatEur(spec.price)}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {spec.baseSpeedKnots} kn · {spec.baseSecurityGuards} bewakers
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!rankUnlocked || !deliveryBuilt || !canAfford || !portFits || !hasSlot || busy}
                            onClick={() => handleBuy(cid)}
                            className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 transition-colors cursor-pointer"
                          >
                            {!rankUnlocked && reqRank
                              ? `Rang ${reqRank.level} (${reqRank.title})`
                              : !deliveryBuilt
                                ? 'Bouw eerst een haven'
                                : !hasSlot
                                  ? `Geen ligplaats in ${deliveryPortName}`
                                  : !portFits
                                    ? 'Haven te klein'
                                    : canAfford
                                      ? 'Schip Kopen'
                                      : 'Onvoldoende Saldo'}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : !activeShip ? (
            <div className="text-sm text-slate-500 dark:text-slate-400 py-10 text-center">
              U heeft nog geen schepen in uw vloot. Koop een schip bij het tabblad Nieuw Schip Kopen.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left ship selector + stats */}
              <div className="lg:col-span-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    Selecteer schip
                  </label>
                  <select
                    value={activeShip.id}
                    onChange={(e) => {
                      setSelectedShipId(e.target.value);
                      setEditingName(false);
                    }}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  >
                    {ships.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({SHIP_CLASSES[s.classId].name})
                      </option>
                    ))}
                  </select>

                  {editingName ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const clean = renameDraft.trim();
                        if (clean.length < 2 || busy) return;
                        setBusy(true);
                        try {
                          await onRenameShip(activeShip.id, clean);
                          setEditingName(false);
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="mt-2 flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        maxLength={32}
                        autoFocus
                        placeholder="Nieuwe scheepsnaam..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-white dark:bg-[#09131d] border border-amber-400 rounded-lg text-slate-900 dark:text-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busy || renameDraft.trim().length < 2}
                        className="p-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-white cursor-pointer"
                        title="Opslaan"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingName(false)}
                        className="p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                        title="Annuleren"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setRenameDraft(activeShip.name);
                        setEditingName(true);
                      }}
                      className="mt-2 w-full px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Naam aanpassen</span>
                    </button>
                  )}
                </div>

                <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 aspect-video">
                  <ShipImage classId={activeShip.classId} className="w-full h-full" />
                </div>

                <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-2 text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Locatie</span>
                    <span className="text-slate-900 dark:text-white font-medium">
                      {activeShip.refuelDivert
                        ? `Uitwijken naar ${activeShip.refuelDivert.stationName}`
                        : activeShip.voyage
                          ? (() => {
                              const dest = getLocationById(
                                activeShip.voyage.destinationPortId,
                                customPorts,
                                customRigs,
                                customFuelStations
                              );
                              return `Op zee naar ${dest?.name || 'Onbekende locatie'}`;
                            })()
                          : activeShip.currentPortId
                            ? (() => {
                                const loc = getLocationById(
                                  activeShip.currentPortId,
                                  customPorts,
                                  customRigs,
                                  customFuelStations
                                );
                                if (!loc) return 'Wacht op eerste haven';
                                if (loc.kind === 'rig') return `Boorplatform ${loc.name}`;
                                if (loc.kind === 'fuel') return `Fuel Station ${loc.name}`;
                                return `Haven van ${loc.name}`;
                              })()
                            : 'Wacht op eerste haven'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Containerplaatsen</span>
                    <span className="text-amber-600 dark:text-amber-400 font-semibold font-mono">
                      {getShipMaxContainers(activeShip)} /{' '}
                      {SHIP_CLASSES[activeShip.classId].maxContainers} TEU
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Snelheid</span>
                    <span className="text-slate-900 dark:text-white font-mono">
                      {getShipSpeedKnots(activeShip)} kn ({getShipSpeedKmh(activeShip)} km/u)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Brandstoftank</span>
                    <span className="text-slate-900 dark:text-white font-mono">
                      {Math.round(activeShip.fuelLiters).toLocaleString('nl-NL')} /{' '}
                      {getShipTankCapacity(activeShip).toLocaleString('nl-NL')} L
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Verbruik</span>
                    <span className="text-slate-900 dark:text-white font-mono">
                      {getShipFuelPerKm(activeShip).toFixed(0)} L/km (~
                      {getShipFuelPerDay(activeShip).toLocaleString('nl-NL')} L/dag)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Beveiligingsteam</span>
                    <span className="text-slate-900 dark:text-white font-mono">
                      {getShipTotalGuards(activeShip)} bewakers
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={
                    Boolean(activeShip.voyage) ||
                    Boolean(activeShip.refuelDivert) ||
                    activeShip.activity !== 'idle' ||
                    busy
                  }
                  onClick={() => handleSell(activeShip.id)}
                  className="w-full py-2 px-3 rounded-lg border border-rose-300 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 disabled:opacity-40 text-xs text-rose-800 dark:text-rose-200 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    Schip verkopen (+{formatEur(getShipSellValue(activeShip))}) · Standplaats blijft vrij
                  </span>
                </button>
              </div>

              {/* Right upgrades + Security Zones */}
              <div className="lg:col-span-8 space-y-6">
                {/* Per-Container Slot Purchasing */}
                {(() => {
                  const spec = SHIP_CLASSES[activeShip.classId];
                  const curr = getShipMaxContainers(activeShip);
                  const maxC = spec.maxContainers;
                  const remaining = Math.max(0, maxC - curr);
                  const costOne = getContainerSlotCost(activeShip, 0);
                  const batchCount = Math.min(5, remaining);
                  const costBatch = getContainerSlotsBatchCost(activeShip, batchCount);
                  const dockedIdle =
                    !activeShip.voyage && !activeShip.refuelDivert && activeShip.activity === 'idle';

                  return (
                    <div className="p-4 rounded-xl bg-amber-50/60 dark:bg-[#0b1622] border border-amber-300 dark:border-amber-500/40 space-y-3">
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="flex items-start gap-3">
                          <Box className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white">
                              Containerplaatsen per Stuk Kopen ({curr} / {maxC} containers)
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              Koop extra plaatsen (+1 container per plaats) zodat dit schip meer containers kan meenemen.
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {remaining === 0 ? (
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              Max ({maxC} containers) bereikt
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={!dockedIdle || balance < costOne || busy}
                                onClick={() => handleUpgrade('containers', 1)}
                                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                +1 Plaats · {formatEur(costOne)}
                              </button>
                              {batchCount > 1 && (
                                <button
                                  type="button"
                                  disabled={!dockedIdle || balance < costBatch || busy}
                                  onClick={() => handleUpgrade('containers', batchCount)}
                                  className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-amber-800 dark:text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  +{batchCount} · {formatEur(costBatch)}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-amber-500 dark:bg-amber-400 transition-all duration-300"
                          style={{ width: `${Math.round((curr / maxC) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Extra Scheepskranen (Handimax max 1, Panamax & ULCV max 2) */}
                {(() => {
                  const maxCranes = getShipMaxOnboardCranes(activeShip.classId);
                  const currentCranes = getShipOnboardCranes(activeShip);
                  const nextCost = getShipOnboardCraneCost(activeShip);
                  const craneRankOk = hasRankForUnlock(xp, 'onboard_crane');
                  const craneReqRank = getRequiredRankForUnlock('onboard_crane');
                  const dockedIdle =
                    !activeShip.voyage && !activeShip.refuelDivert && activeShip.activity === 'idle';
                  if (maxCranes <= 0) {
                    return (
                      <div className="px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2.5">
                        <Wrench className="w-4 h-4 text-slate-400 shrink-0" />
                        <span>
                          Extra scheepskranen zijn niet beschikbaar op een Kustvaarder (wel op Handimax: max 1, Panamax &amp; ULCV: max 2).
                        </span>
                      </div>
                    );
                  }
                  const priceInfo =
                    maxCranes === 1
                      ? `1e kraan: ${formatEur(SHIP_ONBOARD_CRANE_COSTS[0])}`
                      : `1e kraan: ${formatEur(SHIP_ONBOARD_CRANE_COSTS[0])} · 2e kraan: ${formatEur(SHIP_ONBOARD_CRANE_COSTS[1])}`;
                  return (
                    <div className="p-4 rounded-xl bg-sky-50/70 dark:bg-[#0b1622] border border-sky-300 dark:border-sky-500/40 space-y-3">
                      <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="flex items-start gap-3">
                          <Wrench className="w-5 h-5 text-sky-600 dark:text-sky-400 mt-0.5 shrink-0" />
                          <div>
                            <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                              <span>Extra Scheepskranen ({currentCranes} / {maxCranes})</span>
                              {!craneRankOk && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold">
                                  <Lock className="w-3 h-3" />
                                  Rang {craneReqRank.level} ({craneReqRank.title})
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                              Elke extra kraan helpt mee met ontladen (+1 container per minuut). {priceInfo}.
                            </p>
                            {craneRankOk && !dockedIdle && nextCost !== null && (
                              <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mt-1">
                                Schip moet stil aangemeerd liggen in een haven om een kraan te plaatsen.
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {nextCost === null ? (
                            <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                              Max ({maxCranes} {maxCranes === 1 ? 'kraan' : 'kranen'}) geplaatst
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!craneRankOk || !dockedIdle || balance < nextCost || busy}
                              onClick={() => handleUpgrade('onboardCranes')}
                              className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {!craneRankOk
                                ? `Rang ${craneReqRank.level} vereist`
                                : `+1 Kraan · ${formatEur(nextCost)}`}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-sky-500 dark:bg-sky-400 transition-all duration-300"
                          style={{ width: `${Math.round((currentCranes / maxCranes) * 100)}%` }}
                        />
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-3">
                    Overige Scheepsupgrades{' '}
                    {(activeShip.voyage || activeShip.refuelDivert) && (
                      <span className="text-xs font-normal text-amber-600 dark:text-amber-400">
                        (Schip moet in een haven liggen om te upgraden)
                      </span>
                    )}
                  </h3>
                  <div className="space-y-2.5">
                    {OTHER_UPGRADES.map((u) => {
                      const Icon = u.icon;
                      const spec = SHIP_CLASSES[activeShip.classId];
                      const engineTier = getShipEngineTier(activeShip);
                      const maxLvl = getShipMaxUpgradeLevel(activeShip.classId, u.type, engineTier);
                      const lvl = activeShip.upgrades[u.type];
                      const isMax = lvl >= maxLvl;
                      const isMotor2Track =
                        engineTier >= 2 && (u.type === 'engine' || u.type === 'speed');
                      const cost = getUpgradeCost(activeShip, u.type);
                      const canUpgrade =
                        !activeShip.voyage &&
                        !activeShip.refuelDivert &&
                        !isMax &&
                        balance >= cost &&
                        !busy;

                      return (
                        <div
                          key={u.type}
                          className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-3">
                            <Icon className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                                <span>{u.label}</span>
                                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                  {isMotor2Track
                                    ? `Motor 2 · ${Math.max(0, lvl - spec.maxUpgradeLevel)}/${spec.maxUpgradeLevel} (totaal ${lvl}/${maxLvl})`
                                    : `Niveau ${lvl}/${maxLvl}`}
                                </span>
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {u.effect}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={!canUpgrade}
                            onClick={() => handleUpgrade(u.type)}
                            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                            <span>{isMax ? 'Max Bereikt' : formatEur(cost)}</span>
                          </button>
                        </div>
                      );
                    })}

                    {/* Motor 2 Upgrade Card (unlocked when both engine & speed are 6/6) */}
                    {(() => {
                      const engineTier = getShipEngineTier(activeShip);
                      const unlocked = canUnlockSecondEngine(activeShip);
                      const cost = getSecondEngineCost(activeShip.classId);
                      const dockedIdle =
                        !activeShip.voyage &&
                        !activeShip.refuelDivert &&
                        activeShip.activity === 'idle';
                      if (engineTier >= 2) {
                        return (
                          <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-600/50 flex items-center gap-2.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                            <Zap className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>
                              Motor 2 actief (+15% vaarsnelheid) · 6 extra Motorefficiëntie- en 6 extra Romp &amp; Schroef-upgrades vrijgespeeld.
                            </span>
                          </div>
                        );
                      }
                      const m2RankOk = hasRankForUnlock(xp, 'second_engine');
                      const m2ReqRank = getRequiredRankForUnlock('second_engine');
                      if (!unlocked) return null;
                      return (
                        <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border-2 border-emerald-400 dark:border-emerald-500/70 flex items-center justify-between gap-4 flex-wrap">
                          <div className="flex items-start gap-3">
                            <Zap className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                            <div>
                              <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                                <span>Motorupgrade (Motor 2) vrijgespeeld!</span>
                                {!m2RankOk && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-extrabold">
                                    <Lock className="w-3 h-3" />
                                    Rang {m2ReqRank.level} ({m2ReqRank.title})
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                                Maakt {activeShip.name} direct <strong>15% sneller</strong> en geeft weer <strong>6 Motorefficiëntie-</strong> en <strong>6 Romp &amp; Schroef-upgrades</strong>.
                              </p>
                              {m2RankOk && !dockedIdle && (
                                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 mt-1">
                                  Schip moet stil aangemeerd liggen in een haven.
                                </p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!m2RankOk || !dockedIdle || balance < cost || busy}
                            onClick={() => handleUpgrade('engineTier')}
                            className="px-4 py-2.5 text-xs font-extrabold rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-500 text-slate-950 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border-b-2 border-emerald-700 disabled:border-transparent"
                          >
                            {!m2RankOk ? <Lock className="w-3.5 h-3.5" /> : <Zap className="w-3.5 h-3.5" />}
                            <span>
                              {!m2RankOk
                                ? `Rang ${m2ReqRank.level} vereist`
                                : `Motorupgrade · ${formatEur(cost)}`}
                            </span>
                          </button>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Security Zones Allocation */}
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                        Preventieve Dekbeveiliging (5 Scheepsgebieden)
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Verdeel uw bewakers over de gebieden rond het schip tegen piraten op tochten langer dan 3 uur.
                      </p>
                    </div>
                    <div className="text-xs font-mono text-amber-600 dark:text-amber-400 tabular-nums whitespace-nowrap">
                      Toegewezen:{' '}
                      {Object.values(activeShip.securityZones).reduce((a, b) => a + b, 0)} /{' '}
                      {getShipTotalGuards(activeShip)}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {SHIP_ZONES.map((z) => {
                      const count = activeShip.securityZones[z.id];
                      const assignedSum = Object.values(activeShip.securityZones).reduce(
                        (a, b) => a + b,
                        0
                      );
                      const maxG = getShipTotalGuards(activeShip);
                      return (
                        <div
                          key={z.id}
                          className="p-3 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="text-xs font-semibold text-slate-900 dark:text-white">
                              {z.shortLabel}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {z.description}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={count <= 0 || busy}
                              onClick={() => adjustZoneGuard(z.id, -1)}
                              className="w-7 h-7 rounded bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-900 dark:text-white text-sm font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <span className="w-5 text-center text-xs font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                              {count}
                            </span>
                            <button
                              type="button"
                              disabled={assignedSum >= maxG || busy}
                              onClick={() => adjustZoneGuard(z.id, 1)}
                              className="w-7 h-7 rounded bg-slate-200 hover:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-900 dark:text-white text-sm font-bold cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
