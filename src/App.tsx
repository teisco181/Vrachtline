import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import oilRigIconUrl from './assets/oil_rig_icon.svg';
import {
  Anchor,
  Award,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ClipboardList,
  Coins,
  Compass,
  Fuel,
  LayoutGrid,
  LogOut,
  Map as MapIcon,
  Moon,
  Navigation,
  Pencil,
  ScrollText,
  Settings,
  ShieldAlert,
  Ship,
  Star,
  Sun,
  TrendingUp,
  Trophy,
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
  getLocationById,
  getShipMaxContainers,
  getShipTankCapacity,
  getTotalCompanyLigplaatsen,
  getTotalUsedLigplaatsen,
  hasFreeLigplaatsAtPort,
  isShipParkedInStation,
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
import { PirateDefenseModal } from './components/PirateDefenseModal';
import { MobileMenuDrawer } from './components/MobileMenuDrawer';

const ShipyardModal = lazy(() =>
  import('./components/ShipyardModal').then((m) => ({ default: m.ShipyardModal }))
);
const PartyModal = lazy(() =>
  import('./components/PartyModal').then((m) => ({ default: m.PartyModal }))
);
const PortManagerModal = lazy(() =>
  import('./components/PortManagerModal').then((m) => ({ default: m.PortManagerModal }))
);
const DailyMarketModal = lazy(() =>
  import('./components/DailyMarketModal').then((m) => ({ default: m.DailyMarketModal }))
);
const ContractsModal = lazy(() =>
  import('./components/ContractsModal').then((m) => ({ default: m.ContractsModal }))
);
const FuelBoatsModal = lazy(() =>
  import('./components/FuelBoatsModal').then((m) => ({ default: m.FuelBoatsModal }))
);
const RanksModal = lazy(() =>
  import('./components/RanksModal').then((m) => ({ default: m.RanksModal }))
);
const AchievementsModal = lazy(() =>
  import('./components/AchievementsModal').then((m) => ({ default: m.AchievementsModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const TutorialModal = lazy(() =>
  import('./components/TutorialModal').then((m) => ({ default: m.TutorialModal }))
);
const UltraAnnouncementModal = lazy(() =>
  import('./components/UltraAnnouncementModal').then((m) => ({ default: m.UltraAnnouncementModal }))
);
import {
  loadMapLabelSettings,
  type MapLabelSettings,
  saveMapLabelSettings,
} from './shared/mapLabels';
import { getGameDayNumber } from './shared/dailyMarket';
import { getRankProgress } from './shared/ranks';
import { getAchievementSummary, ULTRA_ACHIEVEMENT_ID } from './shared/achievements';
import {
  getLocalJoinedParties,
  getLocalMultiPartySyncPayloads,
  type JoinedCloudPartyEntry,
  leaveCloudPartyLocal,
  localDeleteAccount,
  localGameAction,
  localLogout,
  restoreCloudSessionUser,
  tickLocalSimulation,
  updateLocalJoinedPartyMeta,
} from './lib/localBackend';
import {
  cloudRestoreSession,
  isSyncing,
  publishUltraAnnouncement,
  queuePartyMemberSync,
  subscribeToCloudParty,
  subscribeToUltraAnnouncements,
  type UltraAnnouncement,
} from './lib/cloud';

type SidebarTab = 'route' | 'routes' | 'fleet' | 'logs';

const UI_STATE_KEY = 'vrachtline_ui_state';
const EMPTY_BUILT_PORTS: CompanyState['ports'] = {};
const EMPTY_PORTS: CompanyState['customPorts'] = [];
const EMPTY_RIGS: CompanyState['customRigs'] = [];
const EMPTY_FUELS: CompanyState['customFuelStations'] = [];
const EMPTY_FUEL_BOATS: NonNullable<CompanyState['fuelBoats']> = [];
const EMPTY_TRACKER: CompanyState['rigFoodTracker'] = {};

interface SavedUiState {
  sidebarTab: SidebarTab;
  mobilePane: 'map' | 'panel';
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
  dailyMarketOpen: boolean;
  contractsOpen: boolean;
  fuelBoatsOpen: boolean;
  ranksOpen: boolean;
  achievementsOpen: boolean;
  settingsOpen: boolean;
  tutorialOpen: boolean;
}

function loadSavedUiState(): SavedUiState {
  const defaults: SavedUiState = {
    sidebarTab: 'route',
    mobilePane: 'map',
    selectedShipId: null,
    selectedPortId: null,
    shipyardState: { open: false, tab: 'buy', shipId: null },
    portModalState: { open: false, portId: null, section: 'ports' },
    partyModalOpen: false,
    dailyMarketOpen: false,
    contractsOpen: false,
    fuelBoatsOpen: false,
    ranksOpen: false,
    achievementsOpen: false,
    settingsOpen: false,
    tutorialOpen: false,
  };
  try {
    const raw = localStorage.getItem(UI_STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SavedUiState>;
    const sidebarTab: SidebarTab =
      parsed.sidebarTab === 'routes' ||
      parsed.sidebarTab === 'fleet' ||
      parsed.sidebarTab === 'logs'
        ? parsed.sidebarTab
        : 'route';
    return {
      sidebarTab,
      mobilePane: parsed.mobilePane === 'panel' ? 'panel' : 'map',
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
      dailyMarketOpen: Boolean(parsed.dailyMarketOpen),
      contractsOpen: Boolean(parsed.contractsOpen),
      fuelBoatsOpen: Boolean(parsed.fuelBoatsOpen),
      ranksOpen: Boolean(parsed.ranksOpen),
      achievementsOpen: Boolean(parsed.achievementsOpen),
      settingsOpen: Boolean(parsed.settingsOpen),
      tutorialOpen: Boolean(parsed.tutorialOpen),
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
  const [activePartyCode, setActivePartyCode] = useState<string | null>(null);
  const [joinedParties, setJoinedParties] = useState<JoinedCloudPartyEntry[]>([]);
  const [ultraAnnouncements, setUltraAnnouncements] = useState<UltraAnnouncement[]>([]);
  const [ultraBroadcastBusy, setUltraBroadcastBusy] = useState(false);
  const [ultraBroadcastError, setUltraBroadcastError] = useState<string | null>(null);
  const memberColorsRef = useRef<Record<string, string>>({});
  const activePartyCodeRef = useRef<string | null>(null);
  activePartyCodeRef.current = activePartyCode;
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
  const [mobilePane, setMobilePane] = useState<'map' | 'panel'>(initialUi.current.mobilePane);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const desktopMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!desktopMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (desktopMenuRef.current && !desktopMenuRef.current.contains(e.target as Node)) {
        setDesktopMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDesktopMenuOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [desktopMenuOpen]);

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
  const [dailyMarketOpen, setDailyMarketOpen] = useState(initialUi.current.dailyMarketOpen);
  const [contractsOpen, setContractsOpen] = useState(initialUi.current.contractsOpen);
  const [fuelBoatsOpen, setFuelBoatsOpen] = useState(initialUi.current.fuelBoatsOpen);
  const [ranksOpen, setRanksOpen] = useState(initialUi.current.ranksOpen);
  const [achievementsOpen, setAchievementsOpen] = useState(initialUi.current.achievementsOpen);
  const [settingsOpen, setSettingsOpen] = useState(initialUi.current.settingsOpen);
  const [tutorialOpen, setTutorialOpen] = useState(initialUi.current.tutorialOpen);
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
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [isLocalMode, setIsLocalMode] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('vrachtline_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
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

  // Restore active session on page load / browser refresh so user stays logged in on their screen
  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      const isStaticGithubPages =
        typeof window !== 'undefined' && /\.github\.io$/i.test(window.location.hostname);

      try {
        const cloudSession = await cloudRestoreSession();
        if (!cancelled && cloudSession) {
          const restored = restoreCloudSessionUser(
            cloudSession.uid,
            cloudSession.email,
            cloudSession.saved,
            cloudSession.sessionMatches
          );
          if (restored) {
            setIsLocalMode(true);
            setToken(restored.token);
            setUser(restored.user);
            setCompany(restored.company);
            setParty(restored.party || null);
            setActivePartyCode(restored.activePartyCode ?? null);
            setJoinedParties(
              (restored as any).joinedParties || getLocalJoinedParties(restored.user.id)
            );
            setPortMarkets(restored.portMarkets || []);
            return;
          }
        }

        if (isStaticGithubPages) {
          return;
        }

        const res = await fetch('/api/auth/me', {
          method: 'GET',
          credentials: 'include',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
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
        // stay on login screen if no session can be restored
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

  // Persist current screen / tab / modal / selection so browser refresh stays on the same screen
  useEffect(() => {
    if (!token || !user) return;
    try {
      const uiState: SavedUiState = {
        sidebarTab,
        mobilePane,
        selectedShipId,
        selectedPortId,
        shipyardState,
        portModalState,
        partyModalOpen,
        dailyMarketOpen,
        contractsOpen,
        fuelBoatsOpen,
        ranksOpen,
        achievementsOpen,
        settingsOpen,
        tutorialOpen,
      };
      localStorage.setItem(UI_STATE_KEY, JSON.stringify(uiState));
    } catch {
      // ignore storage quota errors
    }
  }, [
    token,
    user,
    sidebarTab,
    mobilePane,
    selectedShipId,
    selectedPortId,
    shipyardState,
    portModalState,
    partyModalOpen,
    dailyMarketOpen,
    contractsOpen,
    fuelBoatsOpen,
    ranksOpen,
    achievementsOpen,
    settingsOpen,
    tutorialOpen,
  ]);

  const resetUiStateToDefaults = useCallback(() => {
    setSidebarTab('route');
    setMobilePane('map');
    setMobileMenuOpen(false);
    setShipyardState({ open: false, tab: 'buy', shipId: null });
    setPortModalState({ open: false, portId: null, section: 'ports' });
    setPartyModalOpen(false);
    setDailyMarketOpen(false);
    setContractsOpen(false);
    setFuelBoatsOpen(false);
    setRanksOpen(false);
    setAchievementsOpen(false);
    setSettingsOpen(false);
    setTutorialOpen(false);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const toastTimerRef = useRef<number | null>(null);
  const showError = useCallback((msg: string) => {
    setToastError(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastError((curr) => (curr === msg ? null : curr));
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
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
      const syncNow = () => {
        const res = tickLocalSimulation(user.id);
        if (res) {
          setCompany({ ...res.company });
          if (!res.useCloudParty) {
            setParty(res.party);
          } else {
            // Live-sync ALL joined parties simultaneously (keep_fleet parties share singleplayer fleet; fresh_start stay isolated)
            const payloads = getLocalMultiPartySyncPayloads(user.id, memberColorsRef.current);
            for (const item of payloads) {
              queuePartyMemberSync(item.code, item.summary, item.joinedAtMs);
            }
          }
          setPortMarkets([...res.portMarkets]);
        }
      };

      const onVisibilityOrFocus = () => {
        syncNow();
      };

      syncNow();
      const timer = window.setInterval(syncNow, 1000);
      window.addEventListener('visibilitychange', onVisibilityOrFocus);
      window.addEventListener('focus', onVisibilityOrFocus);
      window.addEventListener('pagehide', onVisibilityOrFocus);
      return () => {
        clearInterval(timer);
        window.removeEventListener('visibilitychange', onVisibilityOrFocus);
        window.removeEventListener('focus', onVisibilityOrFocus);
        window.removeEventListener('pagehide', onVisibilityOrFocus);
      };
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

    const onServerResume = () => {
      if (document.visibilityState === 'hidden') return;
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'auth', token }));
      } else if (!closedByUser) {
        if (reconnectTimer) clearTimeout(reconnectTimer);
        connect();
      }
    };

    connect();
    window.addEventListener('visibilitychange', onServerResume);
    window.addEventListener('focus', onServerResume);

    return () => {
      closedByUser = true;
      window.removeEventListener('visibilitychange', onServerResume);
      window.removeEventListener('focus', onServerResume);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) wsRef.current.close();
    };
  }, [token, user, isLocalMode]);

  // Live Firestore subscription for party state, members, ship positions & chat (cross-device!)
  useEffect(() => {
    if (!user || !isLocalMode || !activePartyCode || !isSyncing(user.id)) {
      return;
    }

    const unsubscribe = subscribeToCloudParty(
      activePartyCode,
      (liveParty) => {
        if (!liveParty) {
          const restored = leaveCloudPartyLocal(user.id, activePartyCode);
          if (restored) setCompany({ ...restored });
          setJoinedParties(getLocalJoinedParties(user.id));
          setActivePartyCode(null);
          setParty(null);
          showError('De party bestaat niet meer. Je speelt weer verder in singleplayer.');
          return;
        }
        const me = liveParty.members.find((m) => m.userId === user.id);
        if (me?.color) {
          memberColorsRef.current[liveParty.code] = me.color;
        }
        updateLocalJoinedPartyMeta(user.id, liveParty.code, {
          name: liveParty.name,
          color: me?.color,
          mode: liveParty.mode,
        });
        setJoinedParties((prev) => {
          const idx = prev.findIndex((p) => p.code === liveParty.code);
          if (idx < 0) return getLocalJoinedParties(user.id);
          const cur = prev[idx];
          if (
            cur.name === liveParty.name &&
            cur.mode === liveParty.mode &&
            cur.color === (me?.color ?? cur.color)
          ) {
            return prev;
          }
          const next = [...prev];
          next[idx] = {
            ...cur,
            name: liveParty.name,
            mode: liveParty.mode,
            color: me?.color ?? cur.color,
          };
          return next;
        });
        setParty(liveParty);
      },
      (err) => {
        console.error('Party listener error:', err);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [user, isLocalMode, activePartyCode, showError]);

  // Live Firestore subscription for one-time global Ultra-Achievement winner pop-ups
  useEffect(() => {
    if (!user || !isLocalMode || !isSyncing(user.id)) {
      setUltraAnnouncements([]);
      return;
    }
    const unsubscribe = subscribeToUltraAnnouncements(
      (items) => {
        setUltraAnnouncements(items);
      },
      () => {
        // Silently ignore if Firestore rules for ultraAnnouncements are not deployed yet
      }
    );
    return () => {
      unsubscribe();
    };
  }, [user, isLocalMode]);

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
        if ('party' in localRes.data && !isSyncing(user.id)) setParty(localRes.data.party);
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

  const handleBuyStandplaats = async (portId: string, size: ShipSizeCategory) => {
    await apiPost('/api/game/standplaats/buy', { portId, size });
  };

  const handleMoveToLigplaats = async (shipId: string) => {
    await apiPost('/api/game/ship/move-to-ligplaats', { shipId });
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

  const handlePickupContract = async (contractId: string, shipId: string) => {
    await apiPost('/api/game/contract/pickup', { contractId, shipId });
  };

  const handleDeliverContract = async (contractId: string, shipId: string) => {
    await apiPost('/api/game/contract/deliver', { contractId, shipId });
  };

  const handleRejectContract = async (contractId: string) => {
    await apiPost('/api/game/contract/reject', { contractId });
  };

  const handleStartVoyage = async (
    shipId: string,
    destinationPortId: string,
    selectedOfferIds: string[],
    afterUnloadAction: 'ligplaats' | 'stay_station' = 'ligplaats'
  ) => {
    await apiPost('/api/game/voyage/start', {
      shipId,
      destinationPortId,
      selectedOfferIds,
      afterUnloadAction,
    });
    setPreviewWaypoints(null);
  };

  const handleRerouteVoyage = async (
    shipId: string,
    destinationPortId: string,
    mode: 'new_destination' | 'stopover'
  ) => {
    await apiPost('/api/game/voyage/reroute', { shipId, destinationPortId, mode });
    setPreviewWaypoints(null);
  };

  const handleResumeVoyage = async (shipId: string) => {
    await apiPost('/api/game/voyage/resume', { shipId });
    setPreviewWaypoints(null);
  };

  const handleCancelPausedVoyage = async (shipId: string) => {
    await apiPost('/api/game/voyage/cancel-paused', { shipId });
  };

  const handleScheduleAddStop = async (shipId: string, destinationPortId: string) => {
    await apiPost('/api/game/voyage/schedule/add', { shipId, destinationPortId });
  };

  const handleScheduleRemoveStop = async (shipId: string, index: number) => {
    await apiPost('/api/game/voyage/schedule/remove', { shipId, index });
  };

  const handleScheduleMoveStop = async (
    shipId: string,
    index: number,
    direction: 'up' | 'down'
  ) => {
    await apiPost('/api/game/voyage/schedule/move', { shipId, index, direction });
  };

  const handleScheduleClear = async (shipId: string) => {
    await apiPost('/api/game/voyage/schedule/clear', { shipId });
  };

  const handleScheduleToggleAuto = async (shipId: string, autoFollow: boolean) => {
    await apiPost('/api/game/voyage/schedule/toggle-auto', { shipId, autoFollow });
  };

  const handleScheduleStartNext = async (shipId: string) => {
    await apiPost('/api/game/voyage/schedule/next', { shipId });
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

  const handleUpgradePortFuel = async (portId: string) => {
    await apiPost('/api/game/port/fuel/upgrade', { portId });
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

  const handleBuyFuelBoatSlot = async (stationId: string) => {
    await apiPost('/api/game/fuelboat/slot/buy', { stationId });
  };

  const handleBuyFuelBoat = async (stationId: string, name: string) => {
    await apiPost('/api/game/fuelboat/buy', { stationId, name });
  };

  const handleFillFuelBoat = async (boatId: string, tank: 'propulsion' | 'cargo' | 'both') => {
    await apiPost('/api/game/fuelboat/fill', { boatId, tank });
  };

  const handleSendFuelBoat = async (boatId: string, targetShipId: string) => {
    await apiPost('/api/game/fuelboat/send', { boatId, targetShipId });
  };

  const handleClaimAchievement = async (achievementId: string) => {
    await apiPost('/api/game/achievements/claim', { achievementId });
  };

  const handleClaimAllAchievements = async () => {
    await apiPost('/api/game/achievements/claim-all', {});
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
        initialMode={authInitialMode}
        notice={authNotice}
        onDismissNotice={() => setAuthNotice(null)}
        onAuthenticated={(payload) => {
          setAuthNotice(null);
          setAuthInitialMode('login');
          setIsLocalMode(Boolean(payload.isLocalMode));
          setToken(payload.token);
          setUser(payload.user);
          setCompany(payload.company);
          setParty(payload.party);
          setActivePartyCode((payload as any).activePartyCode ?? null);
          setJoinedParties(
            (payload as any).joinedParties ||
              (payload.isLocalMode ? getLocalJoinedParties(payload.user.id) : [])
          );
          setPortMarkets(payload.portMarkets || []);
        }}
      />
    );
  }

  const selectedShip = company.ships.find((s) => s.id === selectedShipId) || company.ships[0];
  const activePirateShipIds = company.activeEvents
    .filter((e) => e.type === 'pirate_attack')
    .map((e) => e.shipId);

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-[#e8f4fb] dark:bg-[#0d1c2e] text-slate-900 dark:text-sky-50 overflow-hidden transition-colors">
      {/* Header: untouched compact single row on phone; unified calm 56px bar on laptop/desktop */}
      <header className="relative z-30 w-full px-3 sm:px-5 lg:px-5 py-1.5 lg:py-0 lg:h-14 border-b-2 lg:border-b border-sky-200 lg:border-slate-200/90 dark:border-sky-800/80 lg:dark:border-slate-800 bg-white/95 dark:bg-[#0f1f32]/95 backdrop-blur-md flex flex-row items-center justify-between gap-2 lg:gap-4 shrink-0 shadow-[0_4px_16px_rgba(14,74,116,0.08)] lg:shadow-[0_1px_8px_rgba(15,23,42,0.05)]">
        {/* Left: Brand Crest + Desktop live inline status */}
        <div className="flex items-center gap-3 lg:shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => {
              setSidebarTab('route');
              setMobilePane('map');
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-2 shrink-0 cursor-pointer group min-h-[40px] lg:min-h-0"
          >
            <div className="w-8 h-8 rounded-xl bg-amber-400 lg:bg-sky-950 lg:dark:bg-amber-400 border-b-4 lg:border-b-0 border-amber-600 flex items-center justify-center shadow-sm group-hover:-rotate-6 lg:group-hover:rotate-0 transition-transform">
              <Anchor className="w-4 h-4 text-slate-950 lg:text-amber-300 lg:dark:text-slate-950" />
            </div>
            <span
              className="text-lg font-bold tracking-tight text-sky-950 dark:text-white leading-none whitespace-nowrap"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Vrachtline
            </span>
          </button>

          {/* Desktop inline key stats (clean unboxed typography, no duplicate HUD bar!) */}
          <div className="hidden lg:flex items-center gap-2.5 pl-3 border-l border-slate-200 dark:border-slate-700/80 text-xs tabular-nums whitespace-nowrap">
            <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
              {formatEur(company.balance)}
            </span>
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            {(() => {
              const rp = getRankProgress(company.xp || 0);
              return (
                <button
                  type="button"
                  onClick={() => setRanksOpen(true)}
                  className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 hover:text-sky-950 dark:hover:text-white font-bold cursor-pointer transition-colors"
                  title={`${rp.current.title} · ${rp.xp.toLocaleString('nl-NL')} XP (klik voor rangen)`}
                >
                  <span
                    className="inline-flex items-center justify-center min-w-[20px] h-[20px] px-1 rounded-md text-[10px] font-extrabold text-white"
                    style={{ backgroundColor: rp.current.badgeColor }}
                  >
                    {rp.current.level}
                  </span>
                  <span className="hidden xl:inline">{rp.current.title}</span>
                  <span className="hidden 2xl:inline-block w-12 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${rp.pct}%`, backgroundColor: rp.current.badgeColor }}
                    />
                  </span>
                </button>
              );
            })()}
            <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
            <span className="font-semibold text-slate-600 dark:text-slate-300">
              Dag {getGameDayNumber(company.simElapsedHours || 0)}
            </span>
            {party && (
              <>
                <span className="text-slate-300 dark:text-slate-700 hidden xl:inline" aria-hidden="true">·</span>
                <span className="hidden xl:inline font-semibold text-pink-700 dark:text-pink-300 max-w-[120px] truncate">
                  {party.name}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Phone-only compact status bar (balance, rank, alarm) — UNCHANGED */}
        <div className="flex items-center gap-1.5 lg:hidden shrink-0">
          <button
            type="button"
            onClick={() => setRanksOpen(true)}
            className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 text-[11px] font-extrabold text-amber-900 dark:text-amber-200 tabular-nums whitespace-nowrap cursor-pointer"
            title="Bekijk rangen & XP"
          >
            <Award className="w-3.5 h-3.5" />
            <span>R{getRankProgress(company.xp || 0).current.level}</span>
          </button>
          <span className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums whitespace-nowrap">
            {formatEur(company.balance)}
          </span>
          {company.activeEvents.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveEventModal(company.activeEvents[0])}
              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-xl bg-rose-500 border-b-2 border-rose-700 text-white cursor-pointer"
              aria-label={`${company.activeEvents.length} alarm`}
            >
              <ShieldAlert className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Center: Clean unified desktop workspace actions (no rainbow clutter, zero overflow!) */}
        <nav
          aria-label="Hoofdmenu"
          className="hidden lg:flex items-center gap-0.5 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 shrink-0"
        >
          <button
            type="button"
            onClick={() =>
              setPortModalState({ open: true, portId: selectedPortId, section: 'ports' })
            }
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#17304c] hover:text-sky-950 dark:hover:text-white hover:shadow-xs transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Anchor className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Havens</span>
            <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-400 tabular-nums">
              {Object.keys(company.ports || {}).length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setDailyMarketOpen(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#17304c] hover:text-sky-950 dark:hover:text-white hover:shadow-xs transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Dagmarkt</span>
          </button>
          <button
            type="button"
            onClick={() => setContractsOpen(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#17304c] hover:text-sky-950 dark:hover:text-white hover:shadow-xs transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <ClipboardList className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Contracten</span>
            <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-400 tabular-nums">
              {company.contracts?.length ?? 0}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFuelBoatsOpen(true)}
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#17304c] hover:text-sky-950 dark:hover:text-white hover:shadow-xs transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Fuel className="w-3.5 h-3.5 text-amber-500 dark:text-amber-300" />
            <span>Fuelboten</span>
            <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-400 tabular-nums">
              {company.fuelBoats?.length ?? 0}
            </span>
          </button>
          <button
            type="button"
            onClick={() =>
              setShipyardState({ open: true, tab: 'buy', shipId: selectedShip?.id || null })
            }
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-[#17304c] hover:text-sky-950 dark:hover:text-white hover:shadow-xs transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Ship className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
            <span>Werf</span>
          </button>
        </nav>

        {/* Right: Alarm (conditional), Prestaties, Party, and clean Meer dropdown */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          {company.activeEvents.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveEventModal(company.activeEvents[0])}
              className="px-2.5 py-1.5 bg-rose-500 hover:bg-rose-600 text-white text-xs font-extrabold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-xs transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>
                {company.activeEvents.length}{' '}
                {company.activeEvents.length === 1 ? 'Alarm' : 'Alarmen'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setAchievementsOpen(true)}
            className="relative px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            title="Bekijk prestaties"
          >
            <Trophy className="w-3.5 h-3.5 text-amber-500" />
            <span>Prestaties</span>
            {(() => {
              const claimable = getAchievementSummary(company).claimableCount;
              return claimable > 0 ? (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-500 text-white text-[10px] font-extrabold tabular-nums">
                  {claimable}
                </span>
              ) : null;
            })()}
          </button>

          <button
            type="button"
            onClick={() => setPartyModalOpen(true)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors border ${
              party
                ? 'bg-pink-500 hover:bg-pink-600 text-white border-pink-600'
                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border-slate-200/90 dark:border-slate-700/80'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>
              {party
                ? party.code
                : joinedParties.length > 0
                  ? `Party (${joinedParties.length})`
                  : 'Party'}
            </span>
          </button>

          <div ref={desktopMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setDesktopMenuOpen((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/90 dark:border-slate-700/80 flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
              aria-expanded={desktopMenuOpen}
              aria-haspopup="menu"
            >
              <span>Meer</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${desktopMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {desktopMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-64 rounded-2xl bg-white dark:bg-[#11243a] border border-slate-200 dark:border-slate-700 shadow-xl py-2 z-50"
              >
                {/* Company summary */}
                <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div
                    className="text-sm font-bold text-sky-950 dark:text-white truncate"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {company.companyName}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums flex items-center gap-1.5">
                    <span>
                      {(() => {
                        const lpTot = getTotalCompanyLigplaatsen(company.ports || {});
                        return `${company.ships.length} ${company.ships.length === 1 ? 'schip' : 'schepen'} · ${lpTot.small + lpTot.medium + lpTot.large} ligpl.`;
                      })()}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {company.reputation}
                    </span>
                  </div>
                </div>

                <div className="py-1 px-1.5 space-y-0.5 text-xs font-bold">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDesktopMenuOpen(false);
                      setRanksOpen(true);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Award className="w-4 h-4 text-amber-500" />
                    <span>Rangen &amp; XP</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDesktopMenuOpen(false);
                      setSettingsOpen(true);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                    <span>Instellingen</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDesktopMenuOpen(false);
                      setTutorialOpen(true);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <span>Tutorial</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      toggleTheme();
                    }}
                    className="w-full px-3 py-2 rounded-xl text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {theme === 'dark' ? (
                        <Sun className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Moon className="w-4 h-4 text-indigo-500" />
                      )}
                      <span>Thema</span>
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {theme === 'dark' ? 'Avond' : 'Zonnig'}
                    </span>
                  </button>
                </div>

                <div className="pt-1 mt-1 px-1.5 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDesktopMenuOpen(false);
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
                      setActivePartyCode(null);
                      setJoinedParties([]);
                      memberColorsRef.current = {};
                      resetUiStateToDefaults();
                    }}
                    className="w-full px-3 py-2 rounded-xl text-left text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2.5 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Uitloggen</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Split Viewport: Full-height toggle on phone, side-by-side on desktop */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Dominant Focal Anchor: 2D World Map (always light atlas theme) */}
        <div
          className={`flex-1 relative min-h-0 ${
            mobilePane === 'panel' ? 'hidden lg:block' : 'block'
          }`}
        >
          <WorldMap2D
            ships={company.ships}
            builtPorts={company.ports || EMPTY_BUILT_PORTS}
            customPorts={company.customPorts || EMPTY_PORTS}
            customRigs={company.customRigs || EMPTY_RIGS}
            customFuelStations={company.customFuelStations || EMPTY_FUELS}
            fuelBoats={company.fuelBoats || EMPTY_FUEL_BOATS}
            rigFoodTracker={company.rigFoodTracker || EMPTY_TRACKER}
            selectedShipId={selectedShip?.id || null}
            selectedPortId={selectedPortId}
            previewWaypoints={previewWaypoints}
            portMarkets={portMarkets}
            party={party}
            currentUserId={user.id}
            activePirateShipIds={activePirateShipIds}
            labelSettings={labelSettings}
            highlightAllRoutes={sidebarTab === 'routes'}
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
            <div className="absolute bottom-16 lg:bottom-4 left-3 right-3 lg:left-auto lg:right-4 z-30 px-4 py-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/95 border-2 border-rose-300 dark:border-rose-500 text-xs font-semibold text-rose-800 dark:text-rose-100 shadow-lg lg:max-w-sm">
              {toastError}
            </div>
          )}

          {/* Mobile quick-action chip for selected ship/port */}
          {!coastalBuildMode && !rigBuildMode && !fuelBuildMode && selectedShip && (
            <button
              type="button"
              onClick={() => {
                setSidebarTab('route');
                setMobilePane('panel');
              }}
              className="lg:hidden absolute bottom-3 right-3 z-20 max-w-[calc(100%-82px)] px-3.5 py-2.5 rounded-2xl bg-white/95 dark:bg-[#11243a]/95 border-2 border-amber-400 border-b-4 border-b-amber-600 shadow-lg flex items-center gap-2 text-left cursor-pointer"
            >
              <Compass className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold text-sky-950 dark:text-white truncate leading-tight">
                  {selectedShip.name}
                </div>
                <div className="text-[10px] font-bold text-slate-600 dark:text-sky-300 truncate leading-tight">
                  {selectedPortId
                    ? `Route → ${
                        getLocationById(
                          selectedPortId,
                          company.customPorts,
                          company.customRigs,
                          company.customFuelStations
                        )?.name || 'Haven'
                      }`
                    : selectedShip.voyage
                      ? `Onderweg (${Math.round(selectedShip.voyage.progress * 100)}%)`
                      : 'Tik voor bediening'}
                </div>
              </div>
            </button>
          )}
        </div>

        {/* Right Command Sidebar (Full-screen tab on phone, sleek refined panel on laptop/desktop) */}
        <aside
          className={`w-full lg:w-[392px] flex-1 lg:flex-none border-t-2 lg:border-t-0 lg:border-l border-sky-200 lg:border-slate-200/90 dark:border-sky-800 lg:dark:border-slate-800 bg-[#fffef9] lg:bg-white dark:bg-[#0f1f32] flex-col min-h-0 shrink-0 shadow-[-6px_0_24px_rgba(14,74,116,0.08)] lg:shadow-none ${
            mobilePane === 'panel' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {/* Mobile panel title header with quick back-to-map button — UNCHANGED */}
          <div className="lg:hidden px-3 py-2 border-b-2 border-sky-200/80 dark:border-sky-800/80 bg-sky-50/90 dark:bg-[#0f2238] flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-sky-950 dark:text-white truncate">
                {sidebarTab === 'route'
                  ? 'Route plannen'
                  : sidebarTab === 'routes'
                    ? `Actieve routes (${company.ships.filter((s) => Boolean(s.voyage)).length})`
                    : sidebarTab === 'fleet'
                      ? `Mijn vloot (${company.ships.length})`
                      : 'Scheepsjournaal'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobilePane('map')}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#17304c] border border-sky-200 dark:border-sky-700 text-xs font-extrabold text-sky-900 dark:text-sky-100 flex items-center gap-1 cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Kaart</span>
            </button>
          </div>

          {/* Sleek segmented dock tabs on desktop (mobile uses bottom nav bar) */}
          <div className="hidden lg:block px-3.5 pt-3 pb-2.5 border-b border-slate-100 dark:border-slate-800/80 shrink-0">
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-800/70">
              {(
                [
                  { id: 'route', label: 'Route', icon: Compass },
                  { id: 'routes', label: `Routes`, icon: Navigation, count: company.ships.filter((s) => Boolean(s.voyage)).length },
                  { id: 'fleet', label: 'Vloot', icon: Ship },
                  { id: 'logs', label: 'Journaal', icon: ScrollText },
                ] as { id: SidebarTab; label: string; icon: React.ComponentType<{ className?: string }>; count?: number }[]
              ).map((t) => {
                const Icon = t.icon;
                const active = sidebarTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSidebarTab(t.id)}
                    className={`py-1.5 px-1.5 text-[11px] font-bold rounded-lg flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer transition-all ${
                      active
                        ? 'bg-white dark:bg-[#17304c] text-sky-950 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-slate-700'
                        : 'text-slate-600 dark:text-slate-400 hover:text-sky-950 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.label}</span>
                    {typeof t.count === 'number' && t.count > 0 && (
                      <span className="text-[10px] font-extrabold text-cyan-600 dark:text-cyan-400 tabular-nums">
                        {t.count}
                      </span>
                    )}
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
                    <span
                      className="text-sky-950 dark:text-white font-bold text-sm"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      Jouw schip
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
                      className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800 font-bold transition-colors cursor-pointer"
                    >
                      + Nieuw schip
                    </button>
                  </div>
                  <select
                    value={selectedShip?.id || ''}
                    onChange={(e) => setSelectedShipId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-[#09131d] border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-none focus:border-sky-500"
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
                  allShips={company.ships}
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
                  onRerouteVoyage={handleRerouteVoyage}
                  onResumeVoyage={handleResumeVoyage}
                  onCancelPausedVoyage={handleCancelPausedVoyage}
                  onScheduleAddStop={handleScheduleAddStop}
                  onScheduleRemoveStop={handleScheduleRemoveStop}
                  onScheduleMoveStop={handleScheduleMoveStop}
                  onScheduleClear={handleScheduleClear}
                  onScheduleToggleAuto={handleScheduleToggleAuto}
                  onScheduleStartNextStop={handleScheduleStartNext}
                  onMoveShipToLigplaats={handleMoveToLigplaats}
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
                    setMobilePane('map');
                  }}
                  onStartRigBuild={() => {
                    setRigBuildMode(true);
                    setCoastalBuildMode(false);
                    setFuelBuildMode(false);
                    setPendingCoastPoint(null);
                    setPendingRigPoint(null);
                    setPendingFuelPoint(null);
                    setMobilePane('map');
                  }}
                  onStartFuelBuild={() => {
                    setFuelBuildMode(true);
                    setCoastalBuildMode(false);
                    setRigBuildMode(false);
                    setPendingCoastPoint(null);
                    setPendingRigPoint(null);
                    setPendingFuelPoint(null);
                    setMobilePane('map');
                  }}
                  onOpenEvent={(evt) => setActiveEventModal(evt)}
                  onOpenDailyMarket={() => setDailyMarketOpen(true)}
                />
              </>
            )}

            {sidebarTab === 'routes' &&
              (() => {
                const sailingShips = company.ships
                  .filter((s): s is typeof s & { voyage: NonNullable<typeof s.voyage> } =>
                    Boolean(s.voyage)
                  )
                  .map((s) => {
                    const progress = Math.max(0, Math.min(1, s.voyage.progress));
                    const remHours = Math.max(0, s.voyage.durationHours * (1 - progress));
                    const remMinutes = Math.max(0, Math.ceil(remHours * 60));
                    const pct = Math.round(progress * 100);
                    return { ship: s, remHours, remMinutes, pct };
                  })
                  .sort((a, b) => a.remMinutes - b.remMinutes);

                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-sky-950 dark:text-white">
                          Actieve routes ({sailingShips.length})
                        </h3>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-sky-300">
                          Alle varende routes staan op de kaart uitgelicht. Tik op een schip om terug te gaan naar Route.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMobilePane('map')}
                        className="lg:hidden px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 border-b-2 border-cyan-600 text-slate-950 text-[11px] font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Op kaart
                      </button>
                    </div>

                    {sailingShips.length === 0 ? (
                      <div className="p-5 rounded-2xl bg-sky-50/70 dark:bg-[#0e2035] border-2 border-dashed border-sky-200 dark:border-sky-800 text-center space-y-2.5">
                        <div className="text-xs font-bold text-sky-900 dark:text-sky-100">
                          Geen schepen onderweg
                        </div>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-sky-300">
                          Stuur een schip naar een haven om de route en aankomsttijd hier te volgen.
                        </p>
                        <button
                          type="button"
                          onClick={() => setSidebarTab('route')}
                          className="playful-btn px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 border-b-4 border-amber-600 text-slate-950 text-xs font-extrabold cursor-pointer"
                        >
                          Naar Route
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {sailingShips.map(({ ship: s, remHours, remMinutes, pct }) => {
                          const fromLoc = getLocationById(
                            s.voyage.originPortId,
                            company.customPorts,
                            company.customRigs,
                            company.customFuelStations
                          );
                          const toLoc = getLocationById(
                            s.voyage.destinationPortId,
                            company.customPorts,
                            company.customRigs,
                            company.customFuelStations
                          );
                          const isAlert = activePirateShipIds.includes(s.id);
                          const isSelected = s.id === selectedShip?.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => {
                                setSelectedShipId(s.id);
                                setSidebarTab('route');
                              }}
                              className={`w-full text-left p-3.5 rounded-2xl border-2 transition cursor-pointer ${
                                isAlert
                                  ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-400 dark:border-rose-500 hover:border-rose-500'
                                  : isSelected
                                    ? 'bg-cyan-50 dark:bg-cyan-950/35 border-cyan-500 dark:border-cyan-400 shadow-sm'
                                    : 'bg-sky-50/70 dark:bg-[#0e2035] border-sky-200 dark:border-sky-800 hover:border-cyan-400 dark:hover:border-cyan-500'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-extrabold text-sm text-sky-950 dark:text-white truncate">
                                      {s.name}
                                    </span>
                                    {s.voyage.isStopoverLeg && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-amber-200/90 dark:bg-amber-900/60 text-amber-950 dark:text-amber-200 text-[10px] font-bold">
                                        Tussenstop
                                      </span>
                                    )}
                                    {isAlert && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-rose-200 dark:bg-rose-900/70 text-rose-900 dark:text-rose-100 text-[10px] font-bold">
                                        Piraten!
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-semibold text-slate-600 dark:text-sky-300 mt-0.5 truncate">
                                    {fromLoc?.name || 'Onbekend'} → {toLoc?.name || 'Onbekend'}
                                  </div>
                                </div>

                                <div className="text-right tabular-nums shrink-0">
                                  <div className="text-sm font-extrabold text-sky-950 dark:text-white leading-tight">
                                    {remMinutes} min
                                  </div>
                                  <div className="text-xs font-extrabold text-cyan-700 dark:text-cyan-300 leading-tight mt-0.5">
                                    {pct}%
                                  </div>
                                  {remMinutes >= 60 && (
                                    <div className="text-[10px] font-semibold text-slate-500 dark:text-sky-400 leading-tight mt-0.5">
                                      {formatDurationHours(remHours)}
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="mt-2.5 h-2 rounded-full bg-sky-200/80 dark:bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    isAlert ? 'bg-rose-500' : 'bg-cyan-500'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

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
                    className="px-3 py-1.5 bg-sky-50 hover:bg-sky-100 dark:bg-sky-950/60 dark:hover:bg-sky-900/60 border border-sky-200/80 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-xs font-bold rounded-lg transition-colors cursor-pointer"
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

                      {isShipParkedInStation(s) && s.currentPortId && (() => {
                        const bp = company.ports?.[s.currentPortId];
                        const canMove = bp ? hasFreeLigplaatsAtPort(bp, company.ships, s.classId) : false;
                        return (
                          <div className="mt-2 flex items-center justify-between gap-2 text-[11px] bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-2.5 py-1.5">
                            <span className="font-bold text-rose-700 dark:text-rose-300">
                              Ligt stil in laadstation!
                            </span>
                            <button
                              type="button"
                              disabled={!canMove}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleMoveToLigplaats(s.id).catch(() => {});
                              }}
                              className="px-2 py-0.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:bg-slate-200 disabled:text-slate-500 text-slate-950 font-extrabold text-[10px] cursor-pointer"
                            >
                              {canMove ? 'Naar ligplaats' : 'Vol'}
                            </button>
                          </div>
                        );
                      })()}

                      {isAlert && (
                        <div className="mt-2 text-[11px] text-rose-600 dark:text-rose-400 font-bold">
                          Piratenalarm actief! Klik om te verdedigen.
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Ligplaatsen per haven Summary */}
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#0b1622] border border-slate-200 dark:border-slate-800 space-y-2 text-xs tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 dark:text-slate-300">
                      Ligplaatsen (alle havens)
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
                      const used = getTotalUsedLigplaatsen(company.ports || {}, company.ships)[sz];
                      const cap = getTotalCompanyLigplaatsen(company.ports || {})[sz];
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
                  <h3
                    className="text-sm font-bold text-sky-950 dark:text-white"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    Scheepsjournaal
                  </h3>
                  <button
                    type="button"
                    onClick={() => setPartyModalOpen(true)}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>Party</span>
                  </button>
                </div>
                {company.logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-slate-50/90 dark:bg-[#0b1929] border border-slate-200/80 dark:border-slate-800 text-xs"
                  >
                    <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 tabular-nums">
                      {new Date(entry.timestampMs).toLocaleTimeString('nl-NL')}
                    </div>
                    <div className="text-slate-700 dark:text-sky-100 font-semibold mt-0.5 leading-snug">
                      {entry.message}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Bottom Navigation Bar (5 ergonomic thumb tabs, lg:hidden) */}
      <nav
        aria-label="Mobiele navigatie"
        className="lg:hidden grid grid-cols-5 gap-1 px-1.5 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] border-t-2 border-sky-200 dark:border-sky-800 bg-white/98 dark:bg-[#11243a]/98 shrink-0 shadow-[0_-4px_16px_rgba(14,74,116,0.08)]"
      >
        {(() => {
          const activeVoyagesCount = company.ships.filter((s) => Boolean(s.voyage)).length;
          const claimableCount = getAchievementSummary(company).claimableCount;
          const items = [
            {
              key: 'map',
              label: 'Kaart',
              icon: MapIcon,
              badge: 0,
              active: !mobileMenuOpen && mobilePane === 'map',
              onClick: () => {
                setMobileMenuOpen(false);
                setMobilePane('map');
              },
            },
            {
              key: 'route',
              label: 'Route',
              icon: Compass,
              badge: 0,
              active: !mobileMenuOpen && mobilePane === 'panel' && sidebarTab === 'route',
              onClick: () => {
                setMobileMenuOpen(false);
                setSidebarTab('route');
                setMobilePane('panel');
              },
            },
            {
              key: 'routes',
              label: 'Routes',
              icon: Navigation,
              badge: activeVoyagesCount,
              active: !mobileMenuOpen && mobilePane === 'panel' && sidebarTab === 'routes',
              onClick: () => {
                setMobileMenuOpen(false);
                setSidebarTab('routes');
                setMobilePane('panel');
              },
            },
            {
              key: 'fleet',
              label: 'Vloot',
              icon: Ship,
              badge: company.ships.length,
              active: !mobileMenuOpen && mobilePane === 'panel' && sidebarTab === 'fleet',
              onClick: () => {
                setMobileMenuOpen(false);
                setSidebarTab('fleet');
                setMobilePane('panel');
              },
            },
            {
              key: 'menu',
              label: 'Menu',
              icon: LayoutGrid,
              badge: claimableCount,
              isAlertBadge: claimableCount > 0,
              active: mobileMenuOpen,
              onClick: () => setMobileMenuOpen((v) => !v),
            },
          ];

          return items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                className={`relative min-h-[54px] py-1.5 px-1 rounded-2xl text-[10.5px] font-extrabold flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  item.active
                    ? 'bg-amber-400 text-slate-950 border-b-4 border-amber-600 shadow-sm'
                    : 'text-sky-800 dark:text-sky-200 hover:bg-sky-50 dark:hover:bg-sky-900/40'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="truncate max-w-full">{item.label}</span>
                {item.badge > 0 && (
                  <span
                    className={`absolute top-1 right-1.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-extrabold flex items-center justify-center tabular-nums ${
                      'isAlertBadge' in item && item.isAlertBadge
                        ? 'bg-emerald-500 text-white'
                        : item.active
                          ? 'bg-slate-950 text-amber-300'
                          : 'bg-sky-600 text-white'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          });
        })()}
      </nav>

      {/* Mobile Bottom-Sheet Menu Drawer (lg:hidden) */}
      {mobileMenuOpen && (() => {
        const ach = getAchievementSummary(company);
        return (
          <MobileMenuDrawer
            company={company}
            party={party}
            joinedPartyCount={joinedParties.length}
            theme={theme}
            achievementsUnlocked={ach.unlockedCount}
            achievementsTotal={ach.total}
            achievementsClaimable={ach.claimableCount}
            onClose={() => setMobileMenuOpen(false)}
            onOpenPorts={() =>
              setPortModalState({ open: true, portId: selectedPortId, section: 'ports' })
            }
            onOpenDailyMarket={() => setDailyMarketOpen(true)}
            onOpenContracts={() => setContractsOpen(true)}
            onOpenFuelBoats={() => setFuelBoatsOpen(true)}
            onOpenShipyard={() =>
              setShipyardState({ open: true, tab: 'buy', shipId: selectedShip?.id || null })
            }
            onOpenAchievements={() => setAchievementsOpen(true)}
            onOpenRanks={() => setRanksOpen(true)}
            onOpenLogs={() => {
              setSidebarTab('logs');
              setMobilePane('panel');
            }}
            onOpenParty={() => setPartyModalOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenTutorial={() => setTutorialOpen(true)}
            onToggleTheme={toggleTheme}
            onLogout={() => {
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
              setActivePartyCode(null);
              setJoinedParties([]);
              memberColorsRef.current = {};
              resetUiStateToDefaults();
            }}
          />
        );
      })()}

      {/* Modals (lazy-loaded on demand for faster phone startup) */}
      <Suspense fallback={null}>
      {shipyardState.open && (
        <ShipyardModal
          balance={company.balance}
          xp={company.xp || 0}
          ships={company.ships}
          builtPorts={company.ports || {}}
          customPorts={company.customPorts || []}
          customRigs={company.customRigs || []}
          customFuelStations={company.customFuelStations || []}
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
          xp={company.xp || 0}
          builtPorts={company.ports || {}}
          customPorts={company.customPorts || []}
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
          onUpgradePortFuel={handleUpgradePortFuel}
          onHirePortStaff={handleHirePortStaff}
          onBuyStandplaats={handleBuyStandplaats}
          onMoveShipToLigplaats={handleMoveToLigplaats}
        />
      )}

      {partyModalOpen && (
        <PartyModal
          token={token}
          currentUserId={user.id}
          currentUsername={user.username}
          party={party}
          activePartyCode={activePartyCode}
          joinedParties={joinedParties}
          isLocalMode={isLocalMode}
          onClose={() => setPartyModalOpen(false)}
          onPartyUpdated={(data) => {
            if (data.company) setCompany({ ...data.company });
            setParty(data.party);
            if ('activePartyCode' in data) {
              setActivePartyCode(data.activePartyCode ?? null);
            }
            if ('joinedParties' in data && data.joinedParties) {
              setJoinedParties(data.joinedParties);
            }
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

      {contractsOpen && (
        <ContractsModal
          contracts={company.contracts || []}
          nextContractAtMs={company.nextContractAtMs ?? null}
          ships={company.ships}
          selectedShipId={selectedShipId}
          onPickup={handlePickupContract}
          onDeliver={handleDeliverContract}
          onReject={handleRejectContract}
          onPlanRoute={(shipId, destPortId) => {
            if (shipId) setSelectedShipId(shipId);
            setSelectedPortId(destPortId);
            setSidebarTab('route');
            setMobilePane('panel');
          }}
          onClose={() => setContractsOpen(false)}
        />
      )}

      {fuelBoatsOpen && (
        <FuelBoatsModal
          balance={company.balance}
          xp={company.xp || 0}
          customFuelStations={company.customFuelStations || EMPTY_FUELS}
          fuelBoats={company.fuelBoats || EMPTY_FUEL_BOATS}
          ships={company.ships}
          onClose={() => setFuelBoatsOpen(false)}
          onStartFuelBuild={() => {
            setFuelBuildMode(true);
            setCoastalBuildMode(false);
            setRigBuildMode(false);
            setPendingCoastPoint(null);
            setPendingRigPoint(null);
            setPendingFuelPoint(null);
            setMobilePane('map');
          }}
          onBuySlot={handleBuyFuelBoatSlot}
          onBuyBoat={handleBuyFuelBoat}
          onFillBoat={handleFillFuelBoat}
          onSendBoat={handleSendFuelBoat}
        />
      )}

      {ranksOpen && (
        <RanksModal xp={company.xp || 0} onClose={() => setRanksOpen(false)} />
      )}

      {achievementsOpen && (
        <AchievementsModal
          company={company}
          onClaim={handleClaimAchievement}
          onClaimAll={handleClaimAllAchievements}
          onClose={() => setAchievementsOpen(false)}
        />
      )}

      {(() => {
        const hasClaimedUltra = Boolean(
          company.claimedAchievements?.includes(ULTRA_ACHIEVEMENT_ID)
        );
        const needsUltraChoice = hasClaimedUltra && !company.ultraAnnouncementChoiceMade;
        if (needsUltraChoice) {
          const rankLvl = getRankProgress(company.xp || 0).current.level;
          return (
            <UltraAnnouncementModal
              mode="choice"
              username={user.username}
              companyName={company.companyName}
              rankLevel={rankLvl}
              busy={ultraBroadcastBusy}
              error={ultraBroadcastError}
              onBroadcast={async () => {
                setUltraBroadcastError(null);
                setUltraBroadcastBusy(true);
                try {
                  if (isLocalMode && isSyncing(user.id)) {
                    await publishUltraAnnouncement({
                      username: user.username,
                      companyName: company.companyName,
                      rankLevel: rankLvl,
                    });
                  }
                  await apiPost('/api/game/ultra/choice', { broadcast: true });
                } catch (err: any) {
                  setUltraBroadcastError(
                    err?.code === 'permission-denied'
                      ? 'Kan aankondiging niet versturen (controleer of de nieuwe Firestore-regels live staan).'
                      : err?.message || 'Versturen mislukt.'
                  );
                } finally {
                  setUltraBroadcastBusy(false);
                }
              }}
              onKeepPrivate={async () => {
                setUltraBroadcastError(null);
                setUltraBroadcastBusy(true);
                try {
                  await apiPost('/api/game/ultra/choice', { broadcast: false });
                } finally {
                  setUltraBroadcastBusy(false);
                }
              }}
            />
          );
        }

        const seenKey = `vrachtline_seen_ultra_${user.id}`;
        let localSeen: string[] = [];
        try {
          const raw = localStorage.getItem(seenKey);
          if (raw) localSeen = JSON.parse(raw);
        } catch {
          // ignore
        }
        const seenSet = new Set([
          ...(company.seenUltraAnnouncementIds || []),
          ...(Array.isArray(localSeen) ? localSeen : []),
        ]);
        const nextAnnouncement = ultraAnnouncements.find(
          (a) => a.userId !== user.id && !seenSet.has(a.id)
        );
        if (!nextAnnouncement) return null;
        return (
          <UltraAnnouncementModal
            mode="broadcast"
            announcement={nextAnnouncement}
            onDismiss={async () => {
              try {
                const updated = Array.from(new Set([...localSeen, nextAnnouncement.id])).slice(-100);
                localStorage.setItem(seenKey, JSON.stringify(updated));
              } catch {
                // ignore
              }
              await apiPost('/api/game/ultra/seen', {
                announcementId: nextAnnouncement.id,
              });
            }}
          />
        );
      })()}

      {settingsOpen && (
        <SettingsModal
          settings={labelSettings}
          party={party}
          currentUserId={user.id}
          username={user.username}
          onChange={handleUpdateLabelSettings}
          onDeleteAccount={async (confirmPhrase: string) => {
            if (isLocalMode) {
              const res = localDeleteAccount(user.id, confirmPhrase);
              if (!res.ok) {
                throw new Error(res.error || 'Account verwijderen mislukt.');
              }
            } else {
              const res = await fetch('/api/auth/delete-account', {
                method: 'POST',
                credentials: 'include',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Requested-With': 'XMLHttpRequest',
                  ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                  confirmReset: true,
                  confirmPhrase,
                }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) {
                throw new Error(data.error || 'Account verwijderen mislukt.');
              }
            }

            try {
              localStorage.removeItem(UI_STATE_KEY);
            } catch {
              // ignore storage errors
            }
            if (wsRef.current) {
              try {
                wsRef.current.close();
              } catch {
                // ignore
              }
              wsRef.current = null;
            }
            resetUiStateToDefaults();
            setSelectedShipId(null);
            setSelectedPortId(null);
            setToken(null);
            setUser(null);
            setCompany(null);
            setParty(null);
            setActivePartyCode(null);
            setJoinedParties([]);
            memberColorsRef.current = {};
            setAuthInitialMode('register');
            setAuthNotice(
              'Je account is definitief verwijderd! Je kunt nu meteen een nieuw account aanmaken (ook met dezelfde gebruikersnaam en wachtwoord) om helemaal opnieuw te beginnen.'
            );
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {tutorialOpen && (
        <TutorialModal
          onClose={() => setTutorialOpen(false)}
          onOpenSection={(action) => {
            if (action === 'ports') {
              setPortModalState({ open: true, portId: selectedPortId, section: 'ports' });
            } else if (action === 'ligplaatsen') {
              setPortModalState({ open: true, portId: selectedPortId, section: 'standplaatsen' });
            } else if (action === 'market') {
              setDailyMarketOpen(true);
            } else if (action === 'shipyard') {
              setShipyardState({ open: true, tab: 'upgrade', shipId: selectedShip?.id || null });
            } else if (action === 'party') {
              setPartyModalOpen(true);
            } else if (action === 'settings') {
              setSettingsOpen(true);
            }
          }}
        />
      )}
      </Suspense>

      {pendingCoastPoint && (
        <div className="fixed inset-0 z-50 bg-sky-950/55 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleBuildCustomPort}
            className="modal-pop w-full max-w-md bg-[#fffef9] dark:bg-[#11243a] border-2 border-emerald-300 dark:border-emerald-600/60 rounded-[28px] shadow-[0_20px_50px_rgba(14,74,116,0.28)] overflow-hidden"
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
        <div className="fixed inset-0 z-50 bg-sky-950/55 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleBuildCustomRig}
            className="modal-pop w-full max-w-md bg-[#fffef9] dark:bg-[#11243a] border-2 border-amber-300 dark:border-amber-600/60 rounded-[28px] shadow-[0_20px_50px_rgba(14,74,116,0.28)] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300 flex items-center justify-center shrink-0">
                  <img
                    src={oilRigIconUrl}
                    alt="Boorplatform"
                    className="w-6 h-6 object-contain"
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
        <div className="fixed inset-0 z-50 bg-sky-950/55 dark:bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleBuildCustomFuelStation}
            className="modal-pop w-full max-w-md bg-[#fffef9] dark:bg-[#11243a] border-2 border-sky-300 dark:border-sky-600/60 rounded-[28px] shadow-[0_20px_50px_rgba(14,74,116,0.28)] overflow-hidden"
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
