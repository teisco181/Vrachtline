import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Clock,
  CloudLightning,
  Fuel,
  Moon,
  ShieldAlert,
  Ship,
  Sun,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  ActiveMaritimeEvent,
  CompanyState,
  formatDurationHours,
  formatEur,
  formatEurDecimal,
  getAllRefuelStations,
  getFleetSizeCounts,
  getPortById,
  getRefuelPricePerLiter,
  getShipMaxContainers,
  getShipTankCapacity,
  OWN_LOAD_FEE_PER_CONTAINER,
  OWN_UNLOAD_FEE_PER_CONTAINER,
  PartyFullState,
  PORT_TIER_SPECS,
  PortMarket,
  PortTier,
  PUBLIC_LOAD_FEE_PER_CONTAINER,
  PUBLIC_UNLOAD_FEE_PER_CONTAINER,
  SHIP_CLASSES,
  ShipClassId,
  type ShipSizeCategory,
  ShipZoneId,
  STANDPLAATS_SPECS,
  UpgradeType,
  WEATHER_LABELS,
  WeatherCell,
} from './shared/maritime';
import { AuthScreen } from './components/AuthScreen';
import { WorldMap2D } from './components/WorldMap2D';
import { RoutePlannerPanel } from './components/RoutePlannerPanel';
import { ShipyardModal } from './components/ShipyardModal';
import { PirateDefenseModal } from './components/PirateDefenseModal';
import { PartyModal } from './components/PartyModal';
import { PortManagerModal } from './components/PortManagerModal';
import { localGameAction, tickLocalSimulation } from './lib/localBackend';

type SidebarTab = 'route' | 'fleet' | 'market' | 'logs';

export default function App() {
  // Auth token kept strictly in React memory (never localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<{ id: string; username: string } | null>(null);
  const [company, setCompany] = useState<CompanyState | null>(null);
  const [party, setParty] = useState<PartyFullState | null>(null);
  const [weatherCells, setWeatherCells] = useState<WeatherCell[]>([]);
  const [portMarkets, setPortMarkets] = useState<PortMarket[]>([]);

  const [selectedShipId, setSelectedShipId] = useState<string | null>(null);
  const [selectedPortId, setSelectedPortId] = useState<string | null>('rotterdam');
  const [previewWaypoints, setPreviewWaypoints] = useState<[number, number][] | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('route');

  const [shipyardState, setShipyardState] = useState<{
    open: boolean;
    tab: 'buy' | 'upgrade';
    shipId: string | null;
  }>({ open: false, tab: 'buy', shipId: null });
  const [portModalState, setPortModalState] = useState<{
    open: boolean;
    portId: string | null;
    section: 'ports' | 'refuel' | 'standplaatsen';
  }>({ open: false, portId: null, section: 'ports' });
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [activeEventModal, setActiveEventModal] = useState<ActiveMaritimeEvent | null>(null);
  const [coastalBuildMode, setCoastalBuildMode] = useState(false);
  const [pendingCoastPoint, setPendingCoastPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [coastalName, setCoastalName] = useState('');
  const [coastalTier, setCoastalTier] = useState<PortTier>('small');
  const [coastalBusy, setCoastalBusy] = useState(false);
  const [toastError, setToastError] = useState<string | null>(null);
  const [isLocalMode, setIsLocalMode] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('vrachtline_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('vrachtline_theme', theme);
    } catch {
      // ignore storage quota/privacy errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const showError = useCallback((msg: string) => {
    setToastError(msg);
    setTimeout(() => {
      setToastError((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  // Ensure selectedShipId always points to a valid ship
  useEffect(() => {
    if (!company || company.ships.length === 0) return;
    if (!selectedShipId || !company.ships.some((s) => s.id === selectedShipId)) {
      setSelectedShipId(company.ships[0].id);
    }
  }, [company, selectedShipId]);

  // WebSocket real-time synchronization (or client-side tick in static GitHub Pages mode)
  useEffect(() => {
    if (!token || !user) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    if (isLocalMode) {
      const timer = window.setInterval(() => {
        const res = tickLocalSimulation(user.id);
        if (res) {
          setCompany({ ...res.company });
          setParty(res.party);
          setWeatherCells([...res.weatherCells]);
          setPortMarkets([...res.portMarkets]);
        }
      }, 1000);
      return () => clearInterval(timer);
    }

    let closedByUser = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'state:update') {
            setCompany(msg.company);
            setParty(msg.party);
            if (msg.weatherCells) setWeatherCells(msg.weatherCells);
            if (msg.portMarkets) setPortMarkets(msg.portMarkets);
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (!closedByUser) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();

    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [token, user, isLocalMode]);

  const apiPost = useCallback(
    async (url: string, body: unknown) => {
      if (!token || !user) return null;
      if (isLocalMode) {
        const localRes = localGameAction(
          user.id,
          url,
          (body && typeof body === 'object' ? body : {}) as Record<string, any>
        );
        if (!localRes.ok) {
          showError(localRes.data.error || 'Actie mislukt.');
          throw new Error(localRes.data.error || 'Request failed');
        }
        if (localRes.data.company) setCompany({ ...localRes.data.company });
        if ('party' in localRes.data) setParty(localRes.data.party);
        return localRes.data;
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || 'Actie mislukt.');
        throw new Error(data.error || 'Request failed');
      }
      if (data.company) setCompany(data.company);
      if ('party' in data) setParty(data.party);
      return data;
    },
    [token, user, isLocalMode, showError]
  );

  const handleSpeedChange = async (speed: number) => {
    try {
      await apiPost('/api/game/speed', { timeScale: speed });
    } catch {
      // handled in apiPost
    }
  };

  const handleBuyShip = async (classId: ShipClassId, shipName: string, portId: string) => {
    const data = await apiPost('/api/game/ship/buy', { classId, shipName, portId });
    if (data?.ship?.id) {
      setSelectedShipId(data.ship.id);
    }
  };

  const handleSellShip = async (shipId: string) => {
    await apiPost('/api/game/ship/sell', { shipId });
  };

  const handleBuyStandplaats = async (size: ShipSizeCategory) => {
    await apiPost('/api/game/standplaats/buy', { size });
  };

  const handleUpgradeShip = async (shipId: string, upgradeType: UpgradeType, amount?: number) => {
    await apiPost('/api/game/ship/upgrade', { shipId, upgradeType, amount });
  };

  const handleUpdateSecurityZones = async (
    shipId: string,
    securityZones: Record<ShipZoneId, number>
  ) => {
    await apiPost('/api/game/ship/security', { shipId, securityZones });
  };

  const handleRefuel = async (shipId: string) => {
    await apiPost('/api/game/ship/refuel', { shipId });
  };

  const handleBuyRefuelStation = async (stationId: string) => {
    await apiPost('/api/game/refuel-station/buy', { stationId });
  };

  const handleStartVoyage = async (
    shipId: string,
    destinationPortId: string,
    selectedOfferIds: string[]
  ) => {
    await apiPost('/api/game/voyage/start', {
      shipId,
      destinationPortId,
      selectedOfferIds,
    });
    setPreviewWaypoints(null);
  };

  const handleResolveChoice = async (eventId: string, optionId: string) => {
    await apiPost('/api/game/event/resolve', { eventId, optionId });
    setActiveEventModal(null);
  };

  const handleResolvePirate = async (
    eventId: string,
    success: boolean,
    defendedZones: ShipZoneId[]
  ) => {
    await apiPost('/api/game/event/resolve', {
      eventId,
      pirateDefenseSuccess: success,
      defendedZones,
    });
    setActiveEventModal(null);
  };

  const handleBuildPort = async (portId: string, tier: PortTier) => {
    await apiPost('/api/game/port/build', { portId, tier });
  };

  const handleUpgradePort = async (portId: string) => {
    await apiPost('/api/game/port/upgrade', { portId });
  };

  const handleBuyStation = async (portId: string) => {
    await apiPost('/api/game/port/station/buy', { portId });
  };

  const handleUpgradeStation = async (portId: string, stationId: string) => {
    await apiPost('/api/game/port/station/upgrade', { portId, stationId });
  };

  const handleBuyStationCrane = async (portId: string, stationId: string) => {
    await apiPost('/api/game/port/station/crane', { portId, stationId });
  };

  const handleUpgradePortDepth = async (portId: string) => {
    await apiPost('/api/game/port/depth/upgrade', { portId });
  };

  const handleHirePortStaff = async (portId: string) => {
    await apiPost('/api/game/port/staff/hire', { portId });
  };

  const handleBuildCustomPort = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingCoastPoint || !coastalName.trim()) return;
    setCoastalBusy(true);
    try {
      const data = await apiPost('/api/game/port/custom/build', {
        name: coastalName.trim(),
        lon: pendingCoastPoint.lon,
        lat: pendingCoastPoint.lat,
        tier: coastalTier,
      });
      setCoastalBuildMode(false);
      setPendingCoastPoint(null);
      setCoastalName('');
      if (data?.customPort?.id) {
        setSelectedPortId(data.customPort.id);
      }
    } catch {
      // handled in apiPost
    } finally {
      setCoastalBusy(false);
    }
  };

  if (!token || !user || !company) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={toggleTheme}
        onAuthenticated={(payload) => {
          setIsLocalMode(Boolean(payload.isLocalMode));
          setToken(payload.token);
          setUser(payload.user);
          setCompany(payload.company);
          setParty(payload.party);
          setWeatherCells(payload.weatherCells || []);
          setPortMarkets(payload.portMarkets || []);
        }}
      />
    );
  }

  const selectedShip = company.ships.find((s) => s.id === selectedShipId) || company.ships[0];
  const activePirateShipIds = company.activeEvents
    .filter((e) => e.type === 'pirate_attack')
    .map((e) => e.shipId);
  const currentTimeScale = party ? party.timeScale : company.timeScale;
  const canAdjustSpeed = !party || party.hostUserId === user.id;

  return (
    <div className="h-screen w-full flex flex-col bg-[#f4f7fa] dark:bg-[#09131d] text-slate-900 dark:text-slate-100 overflow-hidden transition-colors">
      {/* 3-Zone Top Bar Contract */}
      <header className="w-full h-14 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1a26] flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => setSidebarTab('route')}
          className="text-xl font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          VRACHTLINE
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300 overflow-x-auto">
          <button
            type="button"
            onClick={() => setSidebarTab('route')}
            className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sidebarTab === 'route' ? 'text-amber-600 dark:text-amber-400' : ''
            }`}
          >
            Routeplanner
          </button>
          <button
            type="button"
            onClick={() =>
              setPortModalState({ open: true, portId: selectedPortId, section: 'ports' })
            }
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Havens
          </button>
          <button
            type="button"
            onClick={() =>
              setShipyardState({ open: true, tab: 'buy', shipId: selectedShip?.id || null })
            }
            className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Scheepswerf
          </button>
          <button
            type="button"
            onClick={() => setPartyModalOpen(true)}
            className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              party ? 'text-emerald-600 dark:text-emerald-400' : ''
            }`}
          >
            {party ? `Party (${party.code})` : 'Party'}
          </button>
          <button
            type="button"
            onClick={() => setSidebarTab('market')}
            className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              sidebarTab === 'market' ? 'text-amber-600 dark:text-amber-400' : ''
            }`}
          >
            Weer &amp; Bunker
          </button>
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => {
              setToken(null);
              setUser(null);
              setCompany(null);
              setParty(null);
            }}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Uitloggen
          </button>
        </div>
      </header>

      {/* Workspace Command Strip (Company KPIs & Simulation Speed) */}
      <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0b1622] flex items-center justify-between gap-4 flex-wrap shrink-0 text-xs tabular-nums">
        <div className="flex items-center gap-4 flex-wrap">
          <span className="font-semibold text-slate-900 dark:text-white">{company.companyName}</span>
          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
            |
          </span>
          <span>
            Saldo:{' '}
            <strong className="font-mono text-emerald-600 dark:text-emerald-400">
              {formatEur(company.balance)}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>
            Vloot:{' '}
            <strong className="font-mono text-slate-900 dark:text-white">
              {company.ships.length}/
              {(company.standplaatsen?.small || 0) +
                (company.standplaatsen?.medium || 0) +
                (company.standplaatsen?.large || 0)}
            </strong>{' '}
            standplaatsen
          </span>
          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>
            Reputatie:{' '}
            <strong className="font-mono text-amber-600 dark:text-amber-400">
              {company.reputation}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-slate-600 dark:text-slate-300">
            {party
              ? `Party: ${party.name} (${party.mode === 'fresh_start' ? 'Start bij nul' : 'Eigen vloot'})`
              : 'Singleplayer'}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {company.activeEvents.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveEventModal(company.activeEvents[0])}
              className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>
                {company.activeEvents.length}{' '}
                {company.activeEvents.length === 1 ? 'Gebeurtenis' : 'Gebeurtenissen'}
              </span>
            </button>
          )}

          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span className="text-slate-500 dark:text-slate-400">Tijd:</span>
            <div className="flex items-center gap-1 bg-white dark:bg-[#09131d] p-0.5 rounded-md border border-slate-200 dark:border-slate-800">
              {[
                { val: 1, label: '1x' },
                { val: 60, label: '60x' },
                { val: 600, label: '600x' },
                { val: 1800, label: '1800x' },
              ].map((s) => (
                <button
                  key={s.val}
                  type="button"
                  disabled={!canAdjustSpeed}
                  onClick={() => handleSpeedChange(s.val)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                    currentTimeScale === s.val
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white disabled:opacity-40'
                  }`}
                  title={
                    canAdjustSpeed
                      ? 'Simulatiesnelheid aanpassen'
                      : 'Alleen de party-host past de snelheid aan'
                  }
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#09131d] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap"
            title={theme === 'dark' ? 'Schakel naar licht thema' : 'Schakel naar donker thema'}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Licht thema</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-600" />
                <span>Donker thema</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Split Viewport: 2D Interactive World Map + Command Sidebar */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Dominant Focal Anchor: 2D World Map */}
        <div className="flex-1 relative min-h-[340px]">
          <WorldMap2D
            theme={theme}
            ships={company.ships}
            builtPorts={company.ports || {}}
            customPorts={company.customPorts || []}
            ownedRefuelStations={company.ownedRefuelStations || {}}
            selectedShipId={selectedShip?.id || null}
            selectedPortId={selectedPortId}
            previewWaypoints={previewWaypoints}
            weatherCells={weatherCells}
            portMarkets={portMarkets}
            party={party}
            currentUserId={user.id}
            activePirateShipIds={activePirateShipIds}
            coastalBuildMode={coastalBuildMode}
            onToggleCoastalBuildMode={() => {
              setCoastalBuildMode((prev) => !prev);
              setPendingCoastPoint(null);
            }}
            onPickCoastPoint={(lon, lat) => {
              setPendingCoastPoint({ lon, lat });
              setCoastalName('');
              setCoastalTier('small');
            }}
            onSelectPort={(pid) => {
              setSelectedPortId(pid);
              setSidebarTab('route');
            }}
            onSelectShip={(sid) => {
              setSelectedShipId(sid);
              setSidebarTab('route');
            }}
            onSelectRefuelStation={() =>
              setPortModalState({ open: true, portId: selectedPortId, section: 'refuel' })
            }
          />

          {toastError && (
            <div className="absolute bottom-4 right-4 z-30 px-4 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/95 border border-rose-300 dark:border-rose-500 text-xs text-rose-800 dark:text-rose-100 shadow-lg max-w-sm">
              {toastError}
            </div>
          )}
        </div>

        {/* Right Command Sidebar */}
        <aside className="w-full lg:w-[410px] border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1c29] flex flex-col min-h-0 max-h-[48vh] lg:max-h-none shrink-0">
          {/* Sidebar Segmented Tabs */}
          <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 grid grid-cols-4 gap-1 bg-slate-50 dark:bg-[#0b1622] shrink-0">
            {(
              [
                { id: 'route', label: 'Route' },
                { id: 'fleet', label: `Vloot (${company.ships.length})` },
                { id: 'market', label: 'Weer' },
                { id: 'logs', label: 'Logboek' },
              ] as { id: SidebarTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSidebarTab(t.id)}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  sidebarTab === t.id
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800/60'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {sidebarTab === 'route' && (
              <>
                {/* Ship Switcher */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400 font-medium">
                      Actief Vrachtschip
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setShipyardState({
                          open: true,
                          tab: 'buy',
                          shipId: selectedShip?.id || null,
                        })
                      }
                      className="text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-medium cursor-pointer"
                    >
                      + Schip kopen
                    </button>
                  </div>
                  <select
                    value={selectedShip?.id || ''}
                    onChange={(e) => setSelectedShipId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                  >
                    {company.ships.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} —{' '}
                        {s.refuelDivert
                          ? `Bijtanken (${Math.round(s.refuelDivert.progress * 100)}%)`
                          : s.voyage
                            ? `Onderweg (${Math.round(s.voyage.progress * 100)}%)`
                            : `In ${getPortById(s.currentPortId || '', company.customPorts)?.name}`}
                      </option>
                    ))}
                  </select>
                </div>

                <RoutePlannerPanel
                  ship={selectedShip}
                  balance={company.balance}
                  builtPorts={company.ports || {}}
                  customPorts={company.customPorts || []}
                  ownedRefuelStations={company.ownedRefuelStations || {}}
                  weatherCells={weatherCells}
                  portMarkets={portMarkets}
                  activeEvents={company.activeEvents}
                  selectedPortId={selectedPortId}
                  onPreviewWaypoints={setPreviewWaypoints}
                  onRefuel={handleRefuel}
                  onBuyRefuelStation={handleBuyRefuelStation}
                  onStartVoyage={handleStartVoyage}
                  onOpenUpgrade={(shipId) =>
                    setShipyardState({ open: true, tab: 'upgrade', shipId })
                  }
                  onOpenPortManager={(portId, section = 'ports') =>
                    setPortModalState({ open: true, portId: portId || selectedPortId, section })
                  }
                  onOpenEvent={(evt) => setActiveEventModal(evt)}
                />
              </>
            )}

            {sidebarTab === 'fleet' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Uw Containervloot ({company.ships.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setShipyardState({ open: true, tab: 'buy', shipId: selectedShip?.id || null })
                    }
                    className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold rounded-md cursor-pointer"
                  >
                    Scheepswerf
                  </button>
                </div>

                {company.ships.map((s) => {
                  const spec = SHIP_CLASSES[s.classId];
                  const isAlert = activePirateShipIds.includes(s.id);
                  return (
                    <div
                      key={s.id}
                      onClick={() => {
                        setSelectedShipId(s.id);
                        setSidebarTab('route');
                      }}
                      className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                        s.id === selectedShip?.id
                          ? 'bg-amber-50 dark:bg-[#132537] border-amber-500/70'
                          : 'bg-slate-50 dark:bg-[#0b1622] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Ship className="w-4 h-4 shrink-0" style={{ color: spec.color }} />
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {s.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShipyardState({ open: true, tab: 'upgrade', shipId: s.id });
                          }}
                          className="p-1 text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                          title="Upgraden & Beveiligen"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between tabular-nums">
                        <span>
                          {spec.name} · {getShipMaxContainers(s)}/{spec.maxContainers} TEU ·{' '}
                          {s.fuelLiters.toFixed(0)}/{getShipTankCapacity(s)}L
                        </span>
                        <span className="text-slate-700 dark:text-slate-300">
                          {s.refuelDivert
                            ? `Bijtanken ${Math.round(s.refuelDivert.progress * 100)}%`
                            : s.voyage
                              ? `${Math.round(s.voyage.progress * 100)}% (${formatDurationHours(s.voyage.durationHours)})`
                              : s.activity === 'loading'
                                ? `Laden ${Math.round((s.activityProgress || 0) * 100)}%`
                                : s.activity === 'unloading'
                                  ? `Ontladen ${Math.round((s.activityProgress || 0) * 100)}%`
                                  : s.activity === 'queued_load'
                                    ? 'Wachtrij laden'
                                    : s.activity === 'queued_unload'
                                      ? 'Wachtrij ontladen'
                                      : getPortById(s.currentPortId || '', company.customPorts)?.name}
                        </span>
                      </div>

                      {isAlert && (
                        <div className="mt-2 text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
                          Piratenalarm actief! Klik om te verdedigen.
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Standplaatsen Summary */}
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-2 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      Standplaatsen Vloot
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPortModalState({ open: true, portId: selectedPortId, section: 'standplaatsen' })
                      }
                      className="text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-medium cursor-pointer"
                    >
                      Beheren
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    {(['small', 'medium', 'large'] as ShipSizeCategory[]).map((sz) => {
                      const used = getFleetSizeCounts(company.ships)[sz];
                      const cap = company.standplaatsen?.[sz] ?? 0;
                      return (
                        <div
                          key={sz}
                          className="p-2 rounded bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800"
                        >
                          <div className="text-slate-500 dark:text-slate-400">
                            {sz === 'small' ? 'Klein' : sz === 'medium' ? 'Normaal' : 'Groot'}
                          </div>
                          <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5">
                            {used}/{cap}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-3 text-xs tabular-nums">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">Afgeleverde containers</div>
                    <div className="text-sm font-bold font-mono text-slate-900 dark:text-white mt-0.5">
                      {company.totalContainersDelivered.toLocaleString('nl-NL')}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">Piraten afgeslagen</div>
                    <div className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {company.piratesRepelled}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {sidebarTab === 'market' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 mb-2">
                    <CloudLightning className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                    <span>Actuele Weersystemen op Zee</span>
                  </h3>
                  <div className="space-y-1.5">
                    {weatherCells.map((wx) => {
                      const info = WEATHER_LABELS[wx.type];
                      return (
                        <div
                          key={wx.id}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {wx.name}
                            </span>
                            <span className="font-medium" style={{ color: info.color }}>
                              {info.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {info.description}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Fuel className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      <span>Refuel Stations (€3/L map · €0,60/L eigen)</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setPortModalState({ open: true, portId: selectedPortId, section: 'refuel' })
                      }
                      className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-medium cursor-pointer"
                    >
                      Beheren
                    </button>
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden bg-slate-50 dark:bg-[#0b1622]">
                    <table className="w-full text-xs text-left tabular-nums">
                      <thead className="bg-slate-100 dark:bg-[#09131d] text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2 px-3 font-medium">Station</th>
                          <th className="py-2 px-3 font-medium text-right">Prijs / Liter</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800/70">
                        {getAllRefuelStations().map((st) => {
                          const owned = Boolean(company.ownedRefuelStations?.[st.id]);
                          const price = getRefuelPricePerLiter(st.id, company.ownedRefuelStations);
                          return (
                            <tr
                              key={st.id}
                              onClick={() =>
                                setPortModalState({
                                  open: true,
                                  portId: st.kind === 'port' ? st.id : selectedPortId,
                                  section: 'refuel',
                                })
                              }
                              className="hover:bg-slate-100 dark:hover:bg-slate-800/40 cursor-pointer"
                            >
                              <td className="py-2 px-3 text-slate-800 dark:text-slate-200">
                                {st.name}
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-mono ${
                                  owned
                                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                    : 'text-amber-600 dark:text-amber-400'
                                }`}
                              >
                                {formatEurDecimal(price)}/L {owned ? '(Eigen)' : ''}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {sidebarTab === 'logs' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Scheepsjournaal
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPartyModalOpen(true)}
                    className="text-xs text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 flex items-center gap-1 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Party Lobby</span>
                  </button>
                </div>
                {company.logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="text-[10px] text-slate-500 font-mono tabular-nums">
                      {new Date(entry.timestampMs).toLocaleTimeString('nl-NL')}
                    </div>
                    <div className="text-slate-800 dark:text-slate-200 mt-0.5 leading-snug">
                      {entry.message}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Modals */}
      {shipyardState.open && (
        <ShipyardModal
          balance={company.balance}
          ships={company.ships}
          builtPorts={company.ports || {}}
          customPorts={company.customPorts || []}
          standplaatsen={company.standplaatsen || { small: 1, medium: 0, large: 0 }}
          initialTab={shipyardState.tab}
          initialShipId={shipyardState.shipId}
          onClose={() => setShipyardState({ open: false, tab: 'buy', shipId: null })}
          onBuyShip={handleBuyShip}
          onSellShip={handleSellShip}
          onBuyStandplaats={handleBuyStandplaats}
          onUpgradeShip={handleUpgradeShip}
          onUpdateSecurityZones={handleUpdateSecurityZones}
        />
      )}

      {portModalState.open && (
        <PortManagerModal
          balance={company.balance}
          builtPorts={company.ports || {}}
          customPorts={company.customPorts || []}
          ownedRefuelStations={company.ownedRefuelStations || {}}
          standplaatsen={company.standplaatsen || { small: 1, medium: 0, large: 0 }}
          ships={company.ships}
          initialPortId={portModalState.portId}
          initialSection={portModalState.section}
          onClose={() => setPortModalState({ open: false, portId: null, section: 'ports' })}
          onBuildPort={handleBuildPort}
          onStartCoastalBuild={() => {
            setPortModalState({ open: false, portId: null, section: 'ports' });
            setCoastalBuildMode(true);
            setPendingCoastPoint(null);
          }}
          onUpgradePort={handleUpgradePort}
          onBuyStation={handleBuyStation}
          onUpgradeStation={handleUpgradeStation}
          onBuyStationCrane={handleBuyStationCrane}
          onUpgradePortDepth={handleUpgradePortDepth}
          onHirePortStaff={handleHirePortStaff}
          onBuyRefuelStation={handleBuyRefuelStation}
          onBuyStandplaats={handleBuyStandplaats}
        />
      )}

      {partyModalOpen && (
        <PartyModal
          token={token}
          currentUserId={user.id}
          party={party}
          isLocalMode={isLocalMode}
          onClose={() => setPartyModalOpen(false)}
          onPartyUpdated={(data) => {
            if (data.company) setCompany({ ...data.company });
            setParty(data.party);
          }}
        />
      )}

      {activeEventModal && (
        <PirateDefenseModal
          event={activeEventModal}
          ship={company.ships.find((s) => s.id === activeEventModal.shipId)}
          onResolveChoice={handleResolveChoice}
          onResolvePirate={handleResolvePirate}
          onClose={() => setActiveEventModal(null)}
        />
      )}

      {pendingCoastPoint && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleBuildCustomPort}
            className="w-full max-w-md bg-white dark:bg-[#0f1c29] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Anchor className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h2
                    className="text-base font-bold text-slate-900 dark:text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Eigen Kusthaven Aanleggen
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {pendingCoastPoint.lat.toFixed(2)}° N/Z, {pendingCoastPoint.lon.toFixed(2)}° O/W
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingCoastPoint(null)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-700/40 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
                Op een eigen kusthaven betaalt u slechts{' '}
                <strong className="font-mono">{formatEur(OWN_LOAD_FEE_PER_CONTAINER)}</strong> inlaadkosten en{' '}
                <strong className="font-mono">{formatEur(OWN_UNLOAD_FEE_PER_CONTAINER)}</strong> ontlaadkosten per container
                (vs. {formatEur(PUBLIC_LOAD_FEE_PER_CONTAINER)}/{formatEur(PUBLIC_UNLOAD_FEE_PER_CONTAINER)} in publieke stadshavens).
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Naam van uw Kusthaven
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={28}
                  value={coastalName}
                  onChange={(e) => setCoastalName(e.target.value)}
                  placeholder="Bijv. Kaaphaven Zuid, Terminal Noordzee..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Havengrootte kiezen
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['small', 'medium', 'large'] as PortTier[]).map((tier) => {
                    const spec = PORT_TIER_SPECS[tier];
                    const cost = Math.round(spec.baseBuildCost * 1.15);
                    const selected = coastalTier === tier;
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => setCoastalTier(tier)}
                        className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 text-slate-900 dark:text-white'
                            : 'bg-slate-50 dark:bg-[#09131d] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="text-xs font-bold">{spec.label.replace(' Haven', '')}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Max {spec.maxStations} stations
                        </div>
                        <div className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                          {formatEur(cost)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1622] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingCoastPoint(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="submit"
                disabled={
                  coastalBusy ||
                  coastalName.trim().length < 2 ||
                  company.balance < Math.round(PORT_TIER_SPECS[coastalTier].baseBuildCost * 1.15)
                }
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 disabled:opacity-40 cursor-pointer"
              >
                {coastalBusy
                  ? 'Aanleggen...'
                  : `Bouwen (${formatEur(Math.round(PORT_TIER_SPECS[coastalTier].baseBuildCost * 1.15))})`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
