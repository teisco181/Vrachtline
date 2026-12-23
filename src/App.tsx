import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Check,
  Clock,
  Coins,
  Compass,
  LogOut,
  Moon,
  Pencil,
  ScrollText,
  Settings,
  ShieldAlert,
  Ship,
  Star,
  Sun,
  TrendingUp,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  ActiveMaritimeEvent,
  CompanyState,
  formatDurationHours,
  formatEur,
  FUEL_STATION_BUILD_COST,
  getFleetSizeCounts,
  getLocationById,
  getShipMaxContainers,
  getShipTankCapacity,
  MAP_REFUEL_PRICE_PER_LITER,
  OIL_RIG_BUILD_COST,
  OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER,
  OWN_LOAD_FEE_PER_CONTAINER,
  OWN_UNLOAD_FEE_PER_CONTAINER,
  OWNED_REFUEL_PRICE_PER_LITER,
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
  UpgradeType,
} from './shared/maritime';
import { AuthScreen } from './components/AuthScreen';
import { WorldMap2D } from './components/WorldMap2D';
import { RoutePlannerPanel } from './components/RoutePlannerPanel';
import { ShipyardModal } from './components/ShipyardModal';
import { PirateDefenseModal } from './components/PirateDefenseModal';
import { PartyModal } from './components/PartyModal';
import { PortManagerModal } from './components/PortManagerModal';
import { DailyMarketModal } from './components/DailyMarketModal';
import { SettingsModal } from './components/SettingsModal';
import {
  loadMapLabelSettings,
  type MapLabelSettings,
  saveMapLabelSettings,
} from './shared/mapLabels';
import { getGameDayNumber } from './shared/dailyMarket';
import {
  getLocalActiveSession,
  localGameAction,
  localLogout,
  tickLocalSimulation,
} from './lib/localBackend';

type SidebarTab = 'route' | 'fleet' | 'logs';

const UI_STATE_KEY = 'vrachtline_ui_state';
const EMPTY_BUILT_PORTS: CompanyState['ports'] = {};
const EMPTY_PORTS: CompanyState['customPorts'] = [];
const EMPTY_RIGS: CompanyState['customRigs'] = [];
const EMPTY_FUELS: CompanyState['customFuelStations'] = [];
const EMPTY_TRACKER: CompanyState['rigFoodTracker'] = {};

interface SavedUiState {
  sidebarTab: SidebarTab;
  selectedShipId: string | null;
  selectedPortId: string | null;
  shipyardState: {
    open: boolean;
    tab: 'buy' | 'upgrade';
    shipId: string | null;
  };
  portModalState: {
    open: boolean;
    portId: string | null;
    section: 'ports' | 'standplaatsen';
  };
  partyModalOpen: boolean;
}

function loadSavedUiState(): SavedUiState {
  const defaults: SavedUiState = {
    sidebarTab: 'route',
    selectedShipId: null,
    selectedPortId: null,
    shipyardState: { open: false, tab: 'buy', shipId: null },
    portModalState: { open: false, portId: null, section: 'ports' },
    partyModalOpen: false,
  };
  try {
    const raw = localStorage.getItem(UI_STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SavedUiState>;
    const sidebarTab: SidebarTab =
      parsed.sidebarTab === 'fleet' || parsed.sidebarTab === 'logs' ? parsed.sidebarTab : 'route';
    return {
      sidebarTab,
      selectedShipId: typeof parsed.selectedShipId === 'string' ? parsed.selectedShipId : null,
      selectedPortId: typeof parsed.selectedPortId === 'string' ? parsed.selectedPortId : null,
      shipyardState: {
        open: Boolean(parsed.shipyardState?.open),
        tab: parsed.shipyardState?.tab === 'upgrade' ? 'upgrade' : 'buy',
        shipId:
          typeof parsed.shipyardState?.shipId === 'string' ? parsed.shipyardState.shipId : null,
      },
      portModalState: {
        open: Boolean(parsed.portModalState?.open),
        portId:
          typeof parsed.portModalState?.portId === 'string' ? parsed.portModalState.portId : null,
        section: parsed.portModalState?.section === 'standplaatsen' ? 'standplaatsen' : 'ports',
      },
      partyModalOpen: Boolean(parsed.partyModalOpen),
    };
  } catch {
    return defaults;
  }
}

export default function App() {
  const initialUi = useRef<SavedUiState | null>(null);
  if (initialUi.current === null) {
    initialUi.current = loadSavedUiState();
  }

  // Auth token kept strictly in React memory (restored across refreshes via HttpOnly session cookie)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<{ id: string; username: string } | null>(null);
  const [company, setCompany] = useState<CompanyState | null>(null);
  const [party, setParty] = useState<PartyFullState | null>(null);
  const [portMarkets, setPortMarkets] = useState<PortMarket[]>([]);
  const [authChecking, setAuthChecking] = useState(true);

  const [selectedShipId, setSelectedShipId] = useState<string | null>(
    initialUi.current.selectedShipId
  );
  const [selectedPortId, setSelectedPortId] = useState<string | null>(
    initialUi.current.selectedPortId
  );
  const [previewWaypoints, setPreviewWaypoints] = useState<[number, number][] | null>(null);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>(initialUi.current.sidebarTab);

  const [shipyardState, setShipyardState] = useState<{
    open: boolean;
    tab: 'buy' | 'upgrade';
    shipId: string | null;
  }>(initialUi.current.shipyardState);
  const [portModalState, setPortModalState] = useState<{
    open: boolean;
    portId: string | null;
    section: 'ports' | 'standplaatsen';
  }>(initialUi.current.portModalState);
  const [partyModalOpen, setPartyModalOpen] = useState(initialUi.current.partyModalOpen);
  const [dailyMarketOpen, setDailyMarketOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [renamingShipId, setRenamingShipId] = useState<string | null>(null);
  const [renameShipDraft, setRenameShipDraft] = useState('');
  const [labelSettings, setLabelSettings] = useState<MapLabelSettings>(() =>
    loadMapLabelSettings()
  );
  const handleUpdateLabelSettings = useCallback((next: MapLabelSettings) => {
    setLabelSettings(next);
    saveMapLabelSettings(next);
  }, []);
  const [activeEventModal, setActiveEventModal] = useState<ActiveMaritimeEvent | null>(null);
  const [coastalBuildMode, setCoastalBuildMode] = useState(false);
  const [pendingCoastPoint, setPendingCoastPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [coastalName, setCoastalName] = useState('');
  const [coastalTier, setCoastalTier] = useState<PortTier>('small');
  const [coastalBusy, setCoastalBusy] = useState(false);
  const [rigBuildMode, setRigBuildMode] = useState(false);
  const [pendingRigPoint, setPendingRigPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [rigName, setRigName] = useState('');
  const [rigBusy, setRigBusy] = useState(false);
  const [fuelBuildMode, setFuelBuildMode] = useState(false);
  const [pendingFuelPoint, setPendingFuelPoint] = useState<{ lon: number; lat: number } | null>(null);
  const [fuelName, setFuelName] = useState('');
  const [fuelBusy, setFuelBusy] = useState(false);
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

  // Restore active session on page load / browser refresh so user stays on their screen
  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      const isStaticGithubPages =
        typeof window !== 'undefined' && /\.github\.io$/i.test(window.location.hostname);

      const tryRestoreLocal = () => {
        const localSession = getLocalActiveSession();
        if (!cancelled && localSession) {
          setIsLocalMode(true);
          setToken(localSession.token);
          setUser(localSession.user);
          setCompany(localSession.company);
          setParty(localSession.party || null);
          setPortMarkets(localSession.portMarkets || []);
        }
      };

      if (isStaticGithubPages) {
        tryRestoreLocal();
        if (!cancelled) setAuthChecking(false);
        return;
      }

      try {
        const res = await fetch('/api/auth/me', {
          method: 'GET',
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          tryRestoreLocal();
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.token && data?.user && data?.company) {
            setIsLocalMode(false);
            setToken(data.token);
            setUser(data.user);
            setCompany(data.company);
            setParty(data.party || null);
            setPortMarkets(data.portMarkets || []);
          }
        }
      } catch {
        tryRestoreLocal();
      } finally {
        if (!cancelled) {
          setAuthChecking(false);
        }
      }
    }

    restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist current screen / tab / selection so browser refresh stays on the same screen
  useEffect(() => {
    if (!token || !user) return;
    try {
      const uiState: SavedUiState = {
        sidebarTab,
        selectedShipId,
        selectedPortId,
        shipyardState,
        portModalState,
        partyModalOpen,
      };
      localStorage.setItem(UI_STATE_KEY, JSON.stringify(uiState));
    } catch {
      // ignore storage quota errors
    }
  }, [token, user, sidebarTab, selectedShipId, selectedPortId, shipyardState, portModalState, partyModalOpen]);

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
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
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

  const handleRenameShip = async (shipId: string, name: string) => {
    await apiPost('/api/game/ship/rename', { shipId, name });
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

  const handleBuyMarketGood = async (
    shipId: string,
    goodId: string,
    amount: number | 'max'
  ) => {
    await apiPost('/api/game/market/buy', { shipId, goodId, amount });
  };

  const handleSellMarketGood = async (
    shipId: string,
    goodId: string,
    amount: number | 'max'
  ) => {
    await apiPost('/api/game/market/sell', { shipId, goodId, amount });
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

  const handleBuildCustomRig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingRigPoint || !rigName.trim()) return;
    setRigBusy(true);
    try {
      const data = await apiPost('/api/game/rig/custom/build', {
        name: rigName.trim(),
        lon: pendingRigPoint.lon,
        lat: pendingRigPoint.lat,
      });
      setRigBuildMode(false);
      setPendingRigPoint(null);
      setRigName('');
      if (data?.customRig?.id) {
        setSelectedPortId(data.customRig.id);
      }
    } catch {
      // handled in apiPost
    } finally {
      setRigBusy(false);
    }
  };

  const handleBuildCustomFuelStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingFuelPoint || !fuelName.trim()) return;
    setFuelBusy(true);
    try {
      const data = await apiPost('/api/game/fuel-station/custom/build', {
        name: fuelName.trim(),
        lon: pendingFuelPoint.lon,
        lat: pendingFuelPoint.lat,
      });
      setFuelBuildMode(false);
      setPendingFuelPoint(null);
      setFuelName('');
      if (data?.customFuelStation?.id) {
        setSelectedPortId(data.customFuelStation.id);
      }
    } catch {
      // handled in apiPost
    } finally {
      setFuelBusy(false);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen w-full bg-[#f4f7fa] dark:bg-[#09131d] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-400 border-b-2 border-amber-600 flex items-center justify-center shadow-sm animate-pulse">
            <Anchor className="w-6 h-6 text-slate-950" />
          </div>
          <div className="text-sm font-bold tracking-wide">Commandobrug herladen...</div>
        </div>
      </div>
    );
  }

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
      {/* Playful Maritime Command Header */}
      <header className="w-full h-15 px-5 border-b-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0d1a26] flex items-center justify-between gap-4 shrink-0">
        {/* Zone 1: Playful Brand Crest */}
        <button
          type="button"
          onClick={() => setSidebarTab('route')}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
        >
          <div className="w-9 h-9 rounded-xl bg-amber-400 border-b-2 border-amber-600 flex items-center justify-center shadow-sm group-hover:-rotate-6 transition-transform">
            <Anchor className="w-5 h-5 text-slate-950" />
          </div>
          <div className="text-left">
            <div
              className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-none"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              VRACHTLINE
            </div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 mt-0.5">
              Rederij Command
            </div>
          </div>
        </button>

        {/* Zone 2: Playful Tactile Nav Pills */}
        <nav className="flex items-center gap-2 overflow-x-auto py-1">
          <button
            type="button"
            onClick={() => setSidebarTab('route')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:translate-y-[1px] cursor-pointer ${
              sidebarTab === 'route'
                ? 'bg-amber-400 text-slate-950 border-b-2 border-amber-600 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-amber-100 dark:hover:bg-slate-700'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Routeplanner</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setPortModalState({ open: true, portId: selectedPortId, section: 'ports' })
            }
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-500/25 border border-emerald-200 dark:border-emerald-500/30 transition-all active:translate-y-[1px] cursor-pointer"
          >
            <Anchor className="w-3.5 h-3.5" />
            <span>Havens ({Object.keys(company.ports || {}).length})</span>
          </button>
          <button
            type="button"
            onClick={() => setDailyMarketOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 bg-violet-50 dark:bg-violet-500/15 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-500/25 border border-violet-200 dark:border-violet-500/30 transition-all active:translate-y-[1px] cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Dagmarkt</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setShipyardState({ open: true, tab: 'buy', shipId: selectedShip?.id || null })
            }
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-500/25 border border-sky-200 dark:border-sky-500/30 transition-all active:translate-y-[1px] cursor-pointer"
          >
            <Ship className="w-3.5 h-3.5" />
            <span>Scheepswerf</span>
          </button>
          <button
            type="button"
            onClick={() => setPartyModalOpen(true)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-all active:translate-y-[1px] cursor-pointer ${
              party
                ? 'bg-emerald-400 text-slate-950 border-emerald-600 border-b-2 shadow-sm'
                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{party ? `Party · ${party.code}` : 'Party'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-all active:translate-y-[1px] cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Instellingen</span>
          </button>
        </nav>

        {/* Zone 3: Exit Action */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => {
              if (isLocalMode) {
                localLogout();
              } else {
                fetch('/api/auth/logout', {
                  method: 'POST',
                  credentials: 'include',
                  headers: {
                    'X-Requested-With': 'XMLHttpRequest',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                  },
                }).catch(() => {});
              }
              try {
                localStorage.removeItem(UI_STATE_KEY);
              } catch {
                // ignore storage errors
              }
              setToken(null);
              setUser(null);
              setCompany(null);
              setParty(null);
              setSidebarTab('route');
              setShipyardState({ open: false, tab: 'buy', shipId: null });
              setPortModalState({ open: false, portId: null, section: 'ports' });
              setPartyModalOpen(false);
            }}
            className="px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 border border-slate-200 dark:border-slate-700 rounded-xl flex items-center gap-1.5 transition-all active:translate-y-[1px] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Uitloggen</span>
          </button>
        </div>
      </header>

      {/* Playful KPI Command Strip */}
      <div className="px-5 py-2 border-b border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#0b1622] flex items-center justify-between gap-3 flex-wrap shrink-0 text-xs tabular-nums">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-3 py-1 rounded-xl bg-white dark:bg-[#0f1c29] border border-slate-200 dark:border-slate-700/80 font-extrabold text-slate-900 dark:text-white shadow-2xs">
            {company.companyName}
          </span>

          <span className="px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <strong className="font-mono text-emerald-700 dark:text-emerald-300">
              {formatEur(company.balance)}
            </strong>
          </span>

          <span className="px-2.5 py-1 rounded-xl bg-sky-50 dark:bg-sky-500/15 border border-sky-200 dark:border-sky-500/30 flex items-center gap-1.5">
            <Ship className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <strong className="font-mono text-sky-800 dark:text-sky-200">
              {company.ships.length}/
              {(company.standplaatsen?.small || 0) +
                (company.standplaatsen?.medium || 0) +
                (company.standplaatsen?.large || 0)}
            </strong>
            <span className="text-sky-700/80 dark:text-sky-300/80 font-medium">standplaatsen</span>
          </span>

          <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 flex items-center gap-1.5">
            <Star className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            <strong className="font-mono text-amber-700 dark:text-amber-300">
              {company.reputation}
            </strong>
            <span className="text-amber-700/80 dark:text-amber-300/80 font-medium">rep</span>
          </span>

          <span className="px-2.5 py-1 rounded-xl bg-violet-50 dark:bg-violet-500/15 border border-violet-200 dark:border-violet-500/30 text-violet-800 dark:text-violet-300 font-bold">
            Speldag {getGameDayNumber(company.simElapsedHours || 0)}
          </span>

          <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#0f1c29] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-medium">
            {party
              ? `Party: ${party.name} (${party.mode === 'fresh_start' ? 'Start bij nul' : 'Eigen vloot'})`
              : 'Solo Rederij'}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {company.activeEvents.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveEventModal(company.activeEvents[0])}
              className="px-3 py-1.5 bg-rose-500 hover:bg-rose-400 border-b-2 border-rose-700 text-white font-bold rounded-xl flex items-center gap-1.5 animate-pulse cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>
                {company.activeEvents.length}{' '}
                {company.activeEvents.length === 1 ? 'Alarm!' : 'Alarmen!'}
              </span>
            </button>
          )}

          <div className="flex items-center gap-1.5 bg-white dark:bg-[#09131d] px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-800">
            <Clock className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
            <div className="flex items-center gap-1">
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
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold transition-all cursor-pointer ${
                    currentTimeScale === s.val
                      ? 'bg-amber-400 text-slate-950 border-b-2 border-amber-600'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40'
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
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#09131d] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 text-[11px] font-bold transition-all active:translate-y-[1px] cursor-pointer whitespace-nowrap"
            title={theme === 'dark' ? 'Schakel menu naar licht thema' : 'Schakel menu naar donker thema'}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span>Licht menu</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-600" />
                <span>Donker menu</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Split Viewport: 2D Interactive World Map + Command Sidebar */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Dominant Focal Anchor: 2D World Map (always light atlas theme) */}
        <div className="flex-1 relative min-h-[340px]">
          <WorldMap2D
            ships={company.ships}
            builtPorts={company.ports || EMPTY_BUILT_PORTS}
            customPorts={company.customPorts || EMPTY_PORTS}
            customRigs={company.customRigs || EMPTY_RIGS}
            customFuelStations={company.customFuelStations || EMPTY_FUELS}
            rigFoodTracker={company.rigFoodTracker || EMPTY_TRACKER}
            selectedShipId={selectedShip?.id || null}
            selectedPortId={selectedPortId}
            previewWaypoints={previewWaypoints}
            portMarkets={portMarkets}
            party={party}
            currentUserId={user.id}
            activePirateShipIds={activePirateShipIds}
            labelSettings={labelSettings}
            coastalBuildMode={coastalBuildMode}
            rigBuildMode={rigBuildMode}
            fuelBuildMode={fuelBuildMode}
            onToggleCoastalBuildMode={() => {
              setCoastalBuildMode((prev) => !prev);
              setRigBuildMode(false);
              setFuelBuildMode(false);
              setPendingCoastPoint(null);
              setPendingRigPoint(null);
              setPendingFuelPoint(null);
            }}
            onToggleRigBuildMode={() => {
              setRigBuildMode((prev) => !prev);
              setCoastalBuildMode(false);
              setFuelBuildMode(false);
              setPendingCoastPoint(null);
              setPendingRigPoint(null);
              setPendingFuelPoint(null);
            }}
            onToggleFuelBuildMode={() => {
              setFuelBuildMode((prev) => !prev);
              setCoastalBuildMode(false);
              setRigBuildMode(false);
              setPendingCoastPoint(null);
              setPendingRigPoint(null);
              setPendingFuelPoint(null);
            }}
            onPickCoastPoint={(lon, lat) => {
              setPendingCoastPoint({ lon, lat });
              setCoastalName('');
              setCoastalTier('small');
            }}
            onPickWaterPoint={(lon, lat) => {
              setPendingRigPoint({ lon, lat });
              setRigName('');
            }}
            onPickFuelPoint={(lon, lat) => {
              setPendingFuelPoint({ lon, lat });
              setFuelName('');
            }}
            onSelectPort={(pid) => {
              setSelectedPortId(pid);
              setSidebarTab('route');
            }}
            onSelectShip={(sid) => {
              setSelectedShipId(sid);
              setSidebarTab('route');
            }}
          />

          {toastError && (
            <div className="absolute bottom-4 right-4 z-30 px-4 py-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/95 border-2 border-rose-300 dark:border-rose-500 text-xs font-semibold text-rose-800 dark:text-rose-100 shadow-lg max-w-sm">
              {toastError}
            </div>
          )}
        </div>

        {/* Right Playful Command Sidebar */}
        <aside className="w-full lg:w-[415px] border-t lg:border-t-0 lg:border-l-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f1c29] flex flex-col min-h-0 max-h-[48vh] lg:max-h-none shrink-0">
          {/* Playful Dock Tabs */}
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1622] shrink-0">
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-[#09131d] border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'route', label: 'Route', icon: Compass },
                  { id: 'fleet', label: `Vloot (${company.ships.length})`, icon: Ship },
                  { id: 'logs', label: 'Logboek', icon: ScrollText },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = sidebarTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSidebarTab(t.id)}
                    className={`py-2 px-2.5 text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-b-2 border-amber-600 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {sidebarTab === 'route' && (
              <>
                {/* Ship Switcher */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 dark:text-slate-300 font-bold">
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
                      className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-700 dark:text-amber-300 font-bold cursor-pointer"
                    >
                      + Schip kopen
                    </button>
                  </div>
                  <select
                    value={selectedShip?.id || ''}
                    onChange={(e) => setSelectedShipId(e.target.value)}
                    className="w-full px-3 py-2.5 text-xs font-semibold bg-slate-50 dark:bg-[#09131d] border-2 border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-amber-400"
                  >
                    {company.ships.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} —{' '}
                        {s.voyage
                          ? `Onderweg (${Math.round(s.voyage.progress * 100)}%)`
                          : s.currentPortId
                            ? `In ${
                                getLocationById(
                                  s.currentPortId,
                                  company.customPorts,
                                  company.customRigs,
                                  company.customFuelStations
                                )?.name || 'Locatie'
                              }`
                            : 'Wacht op eerste haven'}
                      </option>
                    ))}
                  </select>
                </div>

                <RoutePlannerPanel
                  ship={selectedShip}
                  balance={company.balance}
                  simElapsedHours={company.simElapsedHours || 0}
                  builtPorts={company.ports || EMPTY_BUILT_PORTS}
                  customPorts={company.customPorts || EMPTY_PORTS}
                  customRigs={company.customRigs || EMPTY_RIGS}
                  customFuelStations={company.customFuelStations || EMPTY_FUELS}
                  rigFoodTracker={company.rigFoodTracker || EMPTY_TRACKER}
                  portMarkets={portMarkets}
                  activeEvents={company.activeEvents}
                  selectedPortId={selectedPortId}
                  onPreviewWaypoints={setPreviewWaypoints}
                  onRefuel={handleRefuel}
                  onStartVoyage={handleStartVoyage}
                  onOpenUpgrade={(shipId) =>
                    setShipyardState({ open: true, tab: 'upgrade', shipId })
                  }
                  onOpenPortManager={(portId, section = 'ports') =>
                    setPortModalState({ open: true, portId: portId || selectedPortId, section })
                  }
                  onStartCoastalBuild={() => {
                    setCoastalBuildMode(true);
                    setRigBuildMode(false);
                    setFuelBuildMode(false);
                    setPendingCoastPoint(null);
                    setPendingRigPoint(null);
                    setPendingFuelPoint(null);
                  }}
                  onStartRigBuild={() => {
                    setRigBuildMode(true);
                    setCoastalBuildMode(false);
                    setFuelBuildMode(false);
                    setPendingCoastPoint(null);
                    setPendingRigPoint(null);
                    setPendingFuelPoint(null);
                  }}
                  onStartFuelBuild={() => {
                    setFuelBuildMode(true);
                    setCoastalBuildMode(false);
                    setRigBuildMode(false);
                    setPendingCoastPoint(null);
                    setPendingRigPoint(null);
                    setPendingFuelPoint(null);
                  }}
                  onOpenEvent={(evt) => setActiveEventModal(evt)}
                  onOpenDailyMarket={() => setDailyMarketOpen(true)}
                />
              </>
            )}

            {sidebarTab === 'fleet' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Jouw Containervloot ({company.ships.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() =>
                      setShipyardState({ open: true, tab: 'buy', shipId: selectedShip?.id || null })
                    }
                    className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 border-b-2 border-amber-600 text-slate-950 text-xs font-bold rounded-xl active:translate-y-[1px] cursor-pointer"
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
                      className={`p-3.5 rounded-2xl border-2 cursor-pointer transition-all ${
                        s.id === selectedShip?.id
                          ? 'bg-amber-50 dark:bg-[#132537] border-amber-400 shadow-sm'
                          : 'bg-slate-50 dark:bg-[#0b1622] border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <div
                            className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                            style={{ backgroundColor: `${spec.color}22` }}
                          >
                            <Ship className="w-4 h-4 shrink-0" style={{ color: spec.color }} />
                          </div>
                          {renamingShipId === s.id ? (
                            <form
                              onSubmit={async (e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const clean = renameShipDraft.trim();
                                if (clean.length < 2) return;
                                await handleRenameShip(s.id, clean);
                                setRenamingShipId(null);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1 flex-1 min-w-0"
                            >
                              <input
                                type="text"
                                value={renameShipDraft}
                                onChange={(e) => setRenameShipDraft(e.target.value)}
                                maxLength={32}
                                autoFocus
                                className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg bg-white dark:bg-[#09131d] border border-amber-400 text-slate-900 dark:text-white focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={renameShipDraft.trim().length < 2}
                                className="p-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-white cursor-pointer"
                                title="Opslaan"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingShipId(null);
                                }}
                                className="p-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                                title="Annuleren"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </form>
                          ) : (
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {s.name}
                            </span>
                          )}
                        </div>
                        {renamingShipId !== s.id && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRenameShipDraft(s.name);
                                setRenamingShipId(s.id);
                              }}
                              className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                              title="Naam aanpassen"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShipyardState({ open: true, tab: 'upgrade', shipId: s.id });
                              }}
                              className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                              title="Upgraden & Beveiligen"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between tabular-nums">
                        <span>
                          {spec.name} · {getShipMaxContainers(s)}/{spec.maxContainers} TEU ·{' '}
                          {Math.round(s.fuelLiters).toLocaleString('nl-NL')}/
                          {getShipTankCapacity(s).toLocaleString('nl-NL')}L
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800 font-semibold text-slate-700 dark:text-slate-200">
                          {s.voyage
                            ? `${Math.round(s.voyage.progress * 100)}% (${formatDurationHours(s.voyage.durationHours)})`
                            : s.activity === 'loading'
                              ? `Laden ${Math.round((s.activityProgress || 0) * 100)}%`
                              : s.activity === 'unloading'
                                ? `Ontladen ${Math.round((s.activityProgress || 0) * 100)}%`
                                : s.activity === 'queued_load'
                                  ? 'Wachtrij laden'
                                  : s.activity === 'queued_unload'
                                    ? 'Wachtrij ontladen'
                                    : s.currentPortId
                                      ? getLocationById(
                                          s.currentPortId,
                                          company.customPorts,
                                          company.customRigs,
                                          company.customFuelStations
                                        )?.name || 'Locatie'
                                      : 'Geen thuishaven'}
                        </span>
                      </div>

                      {isAlert && (
                        <div className="mt-2 text-[11px] text-rose-600 dark:text-rose-400 font-bold">
                          Piratenalarm actief! Klik om te verdedigen.
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Standplaatsen Summary */}
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-2 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      Standplaatsen Vloot
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPortModalState({ open: true, portId: selectedPortId, section: 'standplaatsen' })
                      }
                      className="text-amber-600 dark:text-amber-400 hover:text-amber-500 dark:hover:text-amber-300 font-bold cursor-pointer"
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
                          className="p-2.5 rounded-xl bg-white dark:bg-[#09131d] border border-slate-200 dark:border-slate-800"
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

                <div className="grid grid-cols-2 gap-3 text-xs tabular-nums">
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">Afgeleverd</div>
                    <div className="text-sm font-extrabold font-mono text-slate-900 dark:text-white mt-0.5">
                      {company.totalContainersDelivered.toLocaleString('nl-NL')} TEU
                    </div>
                  </div>
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">Piraten afgeslagen</div>
                    <div className="text-sm font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {company.piratesRepelled}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {sidebarTab === 'logs' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Scheepsjournaal
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPartyModalOpen(true)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Party Lobby</span>
                  </button>
                </div>
                {company.logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-mono tabular-nums">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                      <span>{new Date(entry.timestampMs).toLocaleTimeString('nl-NL')}</span>
                    </div>
                    <div className="text-slate-800 dark:text-slate-200 mt-1 leading-snug">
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
          customRigs={company.customRigs || []}
          customFuelStations={company.customFuelStations || []}
          standplaatsen={company.standplaatsen || { small: 1, medium: 0, large: 0 }}
          initialTab={shipyardState.tab}
          initialShipId={shipyardState.shipId}
          onClose={() => setShipyardState({ open: false, tab: 'buy', shipId: null })}
          onBuyShip={handleBuyShip}
          onSellShip={handleSellShip}
          onRenameShip={handleRenameShip}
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
          standplaatsen={company.standplaatsen || { small: 1, medium: 0, large: 0 }}
          ships={company.ships}
          initialPortId={portModalState.portId}
          initialSection={portModalState.section}
          onClose={() => setPortModalState({ open: false, portId: null, section: 'ports' })}
          onBuildPort={handleBuildPort}
          onStartCoastalBuild={() => {
            setPortModalState({ open: false, portId: null, section: 'ports' });
            setCoastalBuildMode(true);
            setRigBuildMode(false);
            setFuelBuildMode(false);
            setPendingCoastPoint(null);
            setPendingRigPoint(null);
            setPendingFuelPoint(null);
          }}
          onUpgradePort={handleUpgradePort}
          onBuyStation={handleBuyStation}
          onUpgradeStation={handleUpgradeStation}
          onBuyStationCrane={handleBuyStationCrane}
          onUpgradePortDepth={handleUpgradePortDepth}
          onHirePortStaff={handleHirePortStaff}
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

      {dailyMarketOpen && (
        <DailyMarketModal
          balance={company.balance}
          simElapsedHours={company.simElapsedHours || 0}
          ship={selectedShip}
          customPorts={company.customPorts || EMPTY_PORTS}
          initialPortId={selectedShip?.currentPortId || selectedPortId}
          onBuyGood={handleBuyMarketGood}
          onSellGood={handleSellMarketGood}
          onSelectDestination={(portId) => {
            setSelectedPortId(portId);
            setSidebarTab('route');
          }}
          onClose={() => setDailyMarketOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={labelSettings}
          party={party}
          currentUserId={user.id}
          onChange={handleUpdateLabelSettings}
          onClose={() => setSettingsOpen(false)}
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

      {pendingRigPoint && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleBuildCustomRig}
            className="w-full max-w-md bg-white dark:bg-[#0f1c29] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
                  <img
                    src="./assets/aistudio/image_83e9bbb3.png"
                    alt="Boorplatform"
                    className="w-6 h-6 object-contain mix-blend-multiply"
                  />
                </div>
                <div>
                  <h2
                    className="text-base font-bold text-slate-900 dark:text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Eigen Boorplatform Bouwen op Zee
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {pendingRigPoint.lat.toFixed(2)}° N/Z, {pendingRigPoint.lon.toFixed(2)}° O/W
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingRigPoint(null)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/40 text-xs text-amber-900 dark:text-amber-200 leading-relaxed space-y-1">
                <div>
                  • Schepen tanken op je eigen platform voor{' '}
                  <strong className="font-mono">{formatEur(OWNED_REFUEL_PRICE_PER_LITER)}/L</strong> (normale
                  spelerprijs i.p.v. {formatEur(MAP_REFUEL_PRICE_PER_LITER)}/L).
                </div>
                <div>
                  • Koop ruwe olie in voor{' '}
                  <strong className="font-mono">{formatEur(OIL_RIG_OIL_BUY_PRICE_PER_CONTAINER)}/TEU</strong> en
                  verkoop die met winst in een haven.
                </div>
                <div className="text-amber-700 dark:text-amber-300">
                  • Let op: op een eigen boorplatform kun je geen voedselmiddelen verkopen.
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Naam van je Boorplatform
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={28}
                  value={rigName}
                  onChange={(e) => setRigName(e.target.value)}
                  placeholder="Bijv. Noordzee Alpha, Atlantis Rig..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1622] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingRigPoint(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="submit"
                disabled={rigBusy || rigName.trim().length < 2 || company.balance < OIL_RIG_BUILD_COST}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-amber-400 hover:bg-amber-300 border-b-2 border-amber-600 text-slate-950 disabled:opacity-40 cursor-pointer"
              >
                {rigBusy ? 'Bouwen...' : `Bouwen (${formatEur(OIL_RIG_BUILD_COST)})`}
              </button>
            </div>
          </form>
        </div>
      )}

      {pendingFuelPoint && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleBuildCustomFuelStation}
            className="w-full max-w-md bg-white dark:bg-[#0f1c29] border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-100 border border-sky-300 flex items-center justify-center shrink-0">
                  <img
                    src="./assets/fuel_station_icon.svg"
                    alt="Fuel Station"
                    className="w-6 h-6 object-contain"
                  />
                </div>
                <div>
                  <h2
                    className="text-base font-bold text-slate-900 dark:text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Eigen Fuel Station Bouwen aan het Water
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {pendingFuelPoint.lat.toFixed(2)}° N/Z, {pendingFuelPoint.lon.toFixed(2)}° O/W
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingFuelPoint(null)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-700/40 text-xs text-sky-900 dark:text-sky-200 leading-relaxed space-y-1">
                <div>
                  • Je eigen fuel station staat op het land in contact met het water zodat schepen veilig
                  kunnen aanmeren.
                </div>
                <div>
                  • Vul je eigen boten hier bij voor de speciale eigenaarsprijs van{' '}
                  <strong className="font-mono">{formatEur(OWNED_REFUEL_PRICE_PER_LITER)}/L</strong> i.p.v.{' '}
                  <strong className="font-mono">{formatEur(MAP_REFUEL_PRICE_PER_LITER)}/L</strong>.
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Naam van je Fuel Station
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={28}
                  value={fuelName}
                  onChange={(e) => setFuelName(e.target.value)}
                  placeholder="Bijv. Tankpunt Maasmond, Bunkerkaai Oost..."
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-[#09131d] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0b1622] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingFuelPoint(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
              >
                Annuleren
              </button>
              <button
                type="submit"
                disabled={
                  fuelBusy || fuelName.trim().length < 2 || company.balance < FUEL_STATION_BUILD_COST
                }
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-sky-500 hover:bg-sky-400 border-b-2 border-sky-700 text-white disabled:opacity-40 cursor-pointer"
              >
                {fuelBusy ? 'Bouwen...' : `Bouwen (${formatEur(FUEL_STATION_BUILD_COST)})`}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
