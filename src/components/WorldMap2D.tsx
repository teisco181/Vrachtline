import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Anchor, Compass, Crosshair, Maximize2, Minus, Plus, X } from 'lucide-react';
import oilRigIconUrl from '../assets/oil_rig_icon.svg';
import {
  type BuiltPort,
  computePortOccupancy,
  FUEL_BOAT_MAX_RANGE_NM,
  FUEL_STATION_BUILD_COST,
  type FuelBoat,
  type FuelStation,
  getAllFuelStations,
  getAllOilRigs,
  getAllPorts,
  getFuelBoatWorldPosition,
  getLocationById,
  getRemainingRigFoodQuota,
  interpolateShipPosition,
  MAP_REFUEL_PRICE_PER_LITER,
  OIL_RIG_BUILD_COST,
  type OilRig,
  OWNED_REFUEL_PRICE_PER_LITER,
  PartyFullState,
  PlayerShip,
  PORT_TIER_SPECS,
  PortCity,
  PortMarket,
  type RigFoodTrackerEntry,
  SHIP_CLASSES,
} from '../shared/maritime';
import {
  ATLAS_LABELS,
  getAtlasCountries,
  latToNormY,
  LIGHT_ATLAS_COLORS,
  LIGHT_OCEAN_LABEL,
  lonToNormX,
  normYToLat,
} from '../data/worldAtlasMeta';
import {
  getOceanCoastlineRings,
  isPointCoastalLand,
  isPointOnWater,
} from '../data/worldWaterCheck';
import {
  DEFAULT_MAP_LABEL_SETTINGS,
  getFriendLabelSettings,
  type MapLabelSettings,
} from '../shared/mapLabels';

interface WorldMap2DProps {
  ships: PlayerShip[];
  builtPorts: Record<string, BuiltPort>;
  customPorts: PortCity[];
  customRigs: OilRig[];
  customFuelStations: FuelStation[];
  fuelBoats?: FuelBoat[];
  rigFoodTracker: Record<string, RigFoodTrackerEntry>;
  selectedShipId: string | null;
  selectedPortId: string | null;
  previewWaypoints: [number, number][] | null;
  portMarkets: PortMarket[];
  party: PartyFullState | null;
  currentUserId: string;
  activePirateShipIds: string[];
  coastalBuildMode: boolean;
  rigBuildMode: boolean;
  fuelBuildMode: boolean;
  onToggleCoastalBuildMode: () => void;
  onToggleRigBuildMode: () => void;
  onToggleFuelBuildMode: () => void;
  onPickCoastPoint: (lon: number, lat: number) => void;
  onPickWaterPoint: (lon: number, lat: number) => void;
  onPickFuelPoint: (lon: number, lat: number) => void;
  onSelectPort: (portId: string) => void;
  onSelectShip: (shipId: string) => void;
  labelSettings?: MapLabelSettings;
  highlightAllRoutes?: boolean;
}

interface CameraState {
  zoom: number;
  panX: number;
  panY: number;
}

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 28;
const DEFAULT_ZOOM = 0.9;
const DEFAULT_PAN = { x: 0, y: 45 };

// Station pictograms (oil rigs & coastal fuel stations) scale down as you zoom out and disappear below this threshold
const STATION_ICON_HIDE_ZOOM = 1.4;
const STATION_ICON_FADE_END_ZOOM = 1.9;
const STATION_ICON_FULL_ZOOM = 2.8;

function getStationIconMetrics(zoom: number): {
  showIcon: boolean;
  scale: number;
  alpha: number;
} {
  if (zoom < STATION_ICON_HIDE_ZOOM) {
    return { showIcon: false, scale: 0, alpha: 0 };
  }
  const scaleT = Math.min(
    1,
    (zoom - STATION_ICON_HIDE_ZOOM) / (STATION_ICON_FULL_ZOOM - STATION_ICON_HIDE_ZOOM)
  );
  const scale = 0.45 + 0.55 * scaleT;
  const alpha = Math.min(
    1,
    (zoom - STATION_ICON_HIDE_ZOOM) / (STATION_ICON_FADE_END_ZOOM - STATION_ICON_HIDE_ZOOM)
  );
  return { showIcon: true, scale, alpha };
}

type MapCenterId = 'europe' | 'asia' | 'usa';

const MAP_CENTER_KEY = 'vrachtline_map_center';

const MAP_CENTERS: { id: MapCenterId; label: string; shortLabel: string; centerLon: number }[] = [
  { id: 'europe', label: 'Europa', shortLabel: 'Europa', centerLon: 10 },
  { id: 'asia', label: 'Azië', shortLabel: 'Azië', centerLon: 105 },
  { id: 'usa', label: 'Verenigde Staten', shortLabel: 'VS', centerLon: -98 },
];

function wrapRelLon(lon: number, centerLon: number): number {
  let d = lon - centerLon;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

function relLonToNormX(lon: number, centerLon: number): number {
  return wrapRelLon(lon, centerLon) / 180;
}

function clampPanX(panX: number, baseW: number, viewW: number): number {
  const sidePadding = viewW * 0.35;
  const maxOffset = Math.max(sidePadding, (baseW - viewW) / 2 + sidePadding);
  return Math.max(-maxOffset, Math.min(maxOffset, panX));
}

function clampPanY(panY: number, baseW: number, viewH: number): number {
  const maxOffset = Math.max(80, baseW * 0.46);
  return Math.max(-maxOffset, Math.min(maxOffset, panY));
}

function formatScaleDistance(meters: number): string {
  if (meters >= 1000) {
    const km = meters / 1000;
    return `${km >= 100 ? Math.round(km).toLocaleString('nl-NL') : km.toFixed(0)} km`;
  }
  return `${Math.round(meters)} m`;
}

function drawOilRigGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number
) {
  const s = size / 120;
  const ox = cx - size / 2;
  const oy = cy - size / 2;
  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(s, s);
  ctx.fillStyle = '#0F172A';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Beacon & crown
  ctx.beginPath();
  ctx.arc(37, 18, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(26, 28, 22, 7);
  // Derrick tower
  ctx.beginPath();
  ctx.moveTo(30, 36);
  ctx.lineTo(23, 73);
  ctx.moveTo(44, 36);
  ctx.lineTo(51, 73);
  ctx.moveTo(28, 46);
  ctx.lineTo(46, 46);
  ctx.moveTo(28, 46);
  ctx.lineTo(48, 59);
  ctx.moveTo(46, 46);
  ctx.lineTo(26, 59);
  ctx.moveTo(26, 59);
  ctx.lineTo(48, 59);
  ctx.moveTo(26, 59);
  ctx.lineTo(50, 72);
  ctx.moveTo(48, 59);
  ctx.lineTo(24, 72);
  ctx.stroke();
  // Storage blocks
  ctx.fillRect(59, 46, 18, 9);
  ctx.fillRect(59, 58, 18, 15);
  ctx.fillRect(82, 52, 18, 9);
  ctx.fillRect(82, 64, 18, 9);
  // Hull & pontoons
  ctx.beginPath();
  ctx.moveTo(11, 77);
  ctx.lineTo(109, 77);
  ctx.lineTo(109, 85);
  ctx.quadraticCurveTo(109, 97, 95, 97);
  ctx.lineTo(25, 97);
  ctx.quadraticCurveTo(11, 97, 11, 85);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(23, 101, 25, 10);
  ctx.fillRect(72, 101, 25, 10);
  ctx.restore();
}

export function WorldMap2D({
  ships,
  builtPorts,
  customPorts,
  customRigs,
  customFuelStations,
  rigFoodTracker,
  selectedShipId,
  selectedPortId,
  previewWaypoints,
  party,
  currentUserId,
  activePirateShipIds,
  coastalBuildMode,
  rigBuildMode,
  fuelBuildMode,
  onToggleCoastalBuildMode,
  onToggleRigBuildMode,
  onToggleFuelBuildMode,
  onPickCoastPoint,
  onPickWaterPoint,
  onPickFuelPoint,
  onSelectPort,
  onSelectShip,
  labelSettings = DEFAULT_MAP_LABEL_SETTINGS,
  highlightAllRoutes = false,
  fuelBoats = [],
}: WorldMap2DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rigIconRef = useRef<HTMLImageElement | null>(null);
  const fuelIconRef = useRef<HTMLImageElement | null>(null);

  // Smooth Google Earth camera refs (60fps animation without React re-render lag)
  const camRef = useRef<CameraState>({
    zoom: DEFAULT_ZOOM,
    panX: DEFAULT_PAN.x,
    panY: DEFAULT_PAN.y,
  });
  const targetCamRef = useRef<CameraState>({
    zoom: DEFAULT_ZOOM,
    panX: DEFAULT_PAN.x,
    panY: DEFAULT_PAN.y,
  });
  const velocityRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const lastMoveTimeRef = useRef<number>(0);

  // UI HUD readouts synced smoothly
  const [hudState, setHudState] = useState<{
    zoom: number;
    centerLat: number;
    scaleKmLabel: string;
    scaleNmLabel: string;
    scaleWidthPx: number;
    altitudeKm: number;
  }>({
    zoom: DEFAULT_ZOOM,
    centerLat: 15,
    scaleKmLabel: '2.000 km',
    scaleNmLabel: '1.080 nm',
    scaleWidthPx: 92,
    altitudeKm: 11200,
  });
  const [cursorCoords, setCursorCoords] = useState<{ lon: number; lat: number } | null>(null);

  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStateRef = useRef<{ dist: number; midX: number; midY: number } | null>(null);
  const dragStartRef = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  }>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
  });

  const [mapCenter, setMapCenter] = useState<MapCenterId>(() => {
    try {
      const saved = localStorage.getItem(MAP_CENTER_KEY);
      if (saved === 'europe' || saved === 'asia' || saved === 'usa') return saved;
    } catch {
      // ignore storage errors
    }
    return 'europe';
  });
  const centerLon =
    MAP_CENTERS.find((m) => m.id === mapCenter)?.centerLon ?? MAP_CENTERS[0].centerLon;
  const centerLonRef = useRef(centerLon);
  centerLonRef.current = centerLon;
  const displayProgressRef = useRef<Map<string, number>>(new Map());

  const [hoveredPort, setHoveredPort] = useState<{ port: PortCity; x: number; y: number } | null>(null);
  const [hoveredRig, setHoveredRig] = useState<{ rig: OilRig; x: number; y: number } | null>(null);
  const [hoveredFuel, setHoveredFuel] = useState<{ fuel: FuelStation; x: number; y: number } | null>(null);
  const [hoveredCoast, setHoveredCoast] = useState<{
    lon: number;
    lat: number;
    x: number;
    y: number;
  } | null>(null);
  const [hoveredWaterCheck, setHoveredWaterCheck] = useState<{
    lon: number;
    lat: number;
    x: number;
    y: number;
    valid: boolean;
  } | null>(null);
  const [hoveredFuelBuildCheck, setHoveredFuelBuildCheck] = useState<{
    lon: number;
    lat: number;
    x: number;
    y: number;
    valid: boolean;
  } | null>(null);

  const allPorts = useMemo(() => getAllPorts(customPorts), [customPorts]);
  const allRigs = useMemo(() => getAllOilRigs(customRigs), [customRigs]);
  const allFuelStations = useMemo(
    () => getAllFuelStations(customFuelStations),
    [customFuelStations]
  );

  // Load bundled SVG oil rig icon & fuel station SVG icon safely (onload before src)
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      rigIconRef.current = img;
    };
    img.src = oilRigIconUrl;
    if (img.complete && img.naturalWidth > 0) {
      rigIconRef.current = img;
    }

    const fuelImg = new Image();
    fuelImg.onload = () => {
      fuelIconRef.current = fuelImg;
    };
    fuelImg.src = './assets/fuel_station_icon.svg';
    if (fuelImg.complete && fuelImg.naturalWidth > 0) {
      fuelIconRef.current = fuelImg;
    }
  }, []);

  // Pre-warm 110m atlas immediately and 50m lazily when zoomed in
  const countriesLow = useMemo(() => getAtlasCountries(false), []);

  // Latest props ref so the 60fps canvas loop never needs teardown/re-creation on camera movement
  const latestPropsRef = useRef({
    ships,
    builtPorts,
    allPorts,
    allRigs,
    allFuelStations,
    rigFoodTracker,
    selectedShipId,
    selectedPortId,
    previewWaypoints,
    party,
    currentUserId,
    activePirateShipIds,
    coastalBuildMode,
    rigBuildMode,
    fuelBuildMode,
    hoveredCoast,
    hoveredWaterCheck,
    hoveredFuelBuildCheck,
    labelSettings,
    highlightAllRoutes,
    fuelBoats,
  });
  latestPropsRef.current = {
    ships,
    builtPorts,
    allPorts,
    allRigs,
    allFuelStations,
    rigFoodTracker,
    selectedShipId,
    selectedPortId,
    previewWaypoints,
    party,
    currentUserId,
    activePirateShipIds,
    coastalBuildMode,
    rigBuildMode,
    fuelBuildMode,
    hoveredCoast,
    hoveredWaterCheck,
    hoveredFuelBuildCheck,
    labelSettings,
    highlightAllRoutes,
    fuelBoats,
  };

  // Web Mercator projection helpers using a specific camera snapshot (single map, no infinite wrap)
  const projectWithCam = (
    lon: number,
    lat: number,
    width: number,
    height: number,
    cam: CameraState
  ) => {
    const baseW = width * cam.zoom;
    const scale = baseW / 2;
    const cx = width / 2 + cam.panX;
    const cy = height / 2 + cam.panY;
    const nx = relLonToNormX(lon, centerLonRef.current);
    const ny = -latToNormY(lat);
    return { x: cx + nx * scale, y: cy + ny * scale };
  };

  const unprojectWithCam = (
    mx: number,
    my: number,
    width: number,
    height: number,
    cam: CameraState
  ) => {
    const baseW = width * cam.zoom;
    const scale = baseW / 2;
    const cx = width / 2 + cam.panX;
    const cy = height / 2 + cam.panY;
    let lon = centerLonRef.current + ((mx - cx) / scale) * 180;
    while (lon > 180) lon -= 360;
    while (lon < -180) lon += 360;
    const yNorm = -(my - cy) / scale;
    const lat = normYToLat(yNorm);
    return { lon, lat };
  };

  const zoomAtPoint = (
    factor: number,
    anchorX: number,
    anchorY: number,
    instant = false
  ) => {
    const container = containerRef.current;
    if (!container) return;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width <= 0 || height <= 0) return;

    velocityRef.current = { vx: 0, vy: 0 };
    const t = targetCamRef.current;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, t.zoom * factor));
    const oldScale = (width * t.zoom) / 2;
    const newScale = (width * nextZoom) / 2;

    // Keep exact geographic point under (anchorX, anchorY) fixed
    const oldCx = width / 2 + t.panX;
    const oldCy = height / 2 + t.panY;
    const nx = (anchorX - oldCx) / oldScale;
    const ny = (anchorY - oldCy) / oldScale;

    const newCx = anchorX - nx * newScale;
    const newCy = anchorY - ny * newScale;

    const nextBaseW = width * nextZoom;
    const nextPanX = clampPanX(newCx - width / 2, nextBaseW, width);
    const nextPanY = clampPanY(newCy - height / 2, nextBaseW, height);

    targetCamRef.current = { zoom: nextZoom, panX: nextPanX, panY: nextPanY };
    if (instant) {
      camRef.current = { ...targetCamRef.current };
    }
  };

  const flyToLocation = (lon: number, lat: number, targetZoom: number) => {
    const container = containerRef.current;
    if (!container) return;
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width <= 0 || height <= 0) return;

    velocityRef.current = { vx: 0, vy: 0 };
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, targetZoom));
    const baseW = width * nextZoom;
    const scale = baseW / 2;
    const nx = relLonToNormX(lon, centerLonRef.current);
    const ny = -latToNormY(lat);

    targetCamRef.current = {
      zoom: nextZoom,
      panX: clampPanX(-nx * scale, baseW, width),
      panY: clampPanY(-ny * scale, baseW, height),
    };
  };

  const handleSelectMapCenter = (nextId: MapCenterId) => {
    const preset = MAP_CENTERS.find((m) => m.id === nextId);
    if (!preset) return;
    setMapCenter(nextId);
    centerLonRef.current = preset.centerLon;
    try {
      localStorage.setItem(MAP_CENTER_KEY, nextId);
    } catch {
      // ignore storage errors
    }
    velocityRef.current = { vx: 0, vy: 0 };
    targetCamRef.current = {
      zoom: DEFAULT_ZOOM,
      panX: 0,
      panY: DEFAULT_PAN.y,
    };
    camRef.current = { ...targetCamRef.current };
    setHoveredPort(null);
    setHoveredRig(null);
    setHoveredFuel(null);
    setHoveredCoast(null);
  };

  const handleFlyToSelection = () => {
    const selShip = ships.find((s) => s.id === selectedShipId) || ships[0];
    if (selShip?.voyage) {
      const pos = interpolateShipPosition(selShip.voyage.waypoints, selShip.voyage.progress);
      flyToLocation(pos.lon, pos.lat, Math.max(4.5, targetCamRef.current.zoom));
      return;
    }
    const loc =
      getLocationById(selectedPortId, customPorts, customRigs, customFuelStations) ||
      getLocationById(selShip?.currentPortId, customPorts, customRigs, customFuelStations);
    if (loc) {
      flyToLocation(loc.lon, loc.lat, Math.max(5.2, targetCamRef.current.zoom));
    }
  };

  const handleResetView = () => {
    velocityRef.current = { vx: 0, vy: 0 };
    targetCamRef.current = {
      zoom: DEFAULT_ZOOM,
      panX: DEFAULT_PAN.x,
      panY: DEFAULT_PAN.y,
    };
  };

  const findNearestCoast = (
    mx: number,
    my: number,
    width: number,
    height: number
  ): { lon: number; lat: number; x: number; y: number } | null => {
    const cam = camRef.current;
    const cursor = unprojectWithCam(mx, my, width, height, cam);
    if (cursor.lat < -65 || cursor.lat > 78) return null;

    // Gebruik uitsluitend samengevoegde buitenste kustlijnen (land <-> water),
    // zodat gedeelde landgrenzen tussen landen nooit worden geselecteerd.
    const coastRings = getOceanCoastlineRings();
    const baseW = width * cam.zoom;
    const scale = baseW / 2;
    const cx = width / 2 + cam.panX;
    const cy = height / 2 + cam.panY;

    const maxPx = 42;
    const degPerPxLat = 180 / baseW;
    const latMargin = Math.max(0.5, maxPx * degPerPxLat * 2.5);
    const cosLat = Math.max(0.2, Math.cos((cursor.lat * Math.PI) / 180));
    const lonMargin = latMargin / cosLat;

    let bestDistPx = Infinity;
    let bestPt: { lon: number; lat: number; x: number; y: number } | null = null;

    for (const cr of coastRings) {
      if (cursor.lat < cr.minLat - latMargin || cursor.lat > cr.maxLat + latMargin) continue;

      let matchesLon = false;
      for (const shift of [0, -360, 360]) {
        const testLon = cursor.lon + shift;
        if (testLon >= cr.minLon - lonMargin && testLon <= cr.maxLon + lonMargin) {
          matchesLon = true;
          break;
        }
      }
      if (!matchesLon) continue;

      const ring = cr.ring;
      const step = ring.length > 800 && cam.zoom < 3.5 ? 2 : 1;
      for (let i = 0; i < ring.length; i += step) {
        let lon = ring[i][0];
        const lat = ring[i][1];
        if (lat < -62 || lat > 76) continue;
        while (lon > 180) lon -= 360;
        while (lon < -180) lon += 360;

        // Snelle check met dichtstbijzijnde wereldtegel
        const ny = latToNormY(lat);
        const py = cy - ny * scale;
        if (Math.abs(my - py) > maxPx + 4) continue;

        const nx = relLonToNormX(lon, centerLonRef.current);
        const bestX = cx + nx * scale;
        const bestDx = Math.abs(mx - bestX);
        if (bestDx > maxPx + 4) continue;

        const dPx = Math.hypot(mx - bestX, my - py);
        if (dPx < bestDistPx) {
          bestDistPx = dPx;
          bestPt = { lon, lat, x: bestX, y: py };
        }
      }
    }
    return bestPt && bestDistPx <= maxPx ? bestPt : null;
  };

  // Main 60fps Canvas Render + Google Earth Camera Loop
  useEffect(() => {
    let animId = 0;
    let lastHudSyncMs = 0;

    const drawGeoPolyline = (
      ctx: CanvasRenderingContext2D,
      waypoints: [number, number][],
      width: number,
      height: number,
      cam: CameraState
    ) => {
      if (waypoints.length < 2) return;
      const baseW = width * cam.zoom;
      const scale = baseW / 2;
      const cx = width / 2 + cam.panX;
      const cy = height / 2 + cam.panY;

      // Draw once inside the single world map, breaking cleanly across the left/right seam
      ctx.beginPath();
      const curCenterLon = centerLonRef.current;
      let prevNx = relLonToNormX(waypoints[0][0], curCenterLon);
      ctx.moveTo(cx + prevNx * scale, cy - latToNormY(waypoints[0][1]) * scale);
      for (let i = 1; i < waypoints.length; i++) {
        const nx = relLonToNormX(waypoints[i][0], curCenterLon);
        const y = cy - latToNormY(waypoints[i][1]) * scale;
        if (Math.abs(nx - prevNx) > 1.0) {
          ctx.moveTo(cx + nx * scale, y);
        } else {
          ctx.lineTo(cx + nx * scale, y);
        }
        prevNx = nx;
      }
      ctx.stroke();
    };

    const render = (timeMs: number) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) {
        animId = requestAnimationFrame(render);
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) {
        animId = requestAnimationFrame(render);
        return;
      }

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      // 1. Update camera inertia & smooth interpolation
      const cam = camRef.current;
      const tgt = targetCamRef.current;
      const vel = velocityRef.current;

      if (!draggingRef.current && (Math.abs(vel.vx) > 0.15 || Math.abs(vel.vy) > 0.15)) {
        const baseW = width * tgt.zoom;
        tgt.panX = clampPanX(tgt.panX + vel.vx, baseW, width);
        tgt.panY = clampPanY(tgt.panY + vel.vy, baseW, height);
        vel.vx *= 0.9;
        vel.vy *= 0.9;
      } else if (!draggingRef.current) {
        vel.vx = 0;
        vel.vy = 0;
      }

      const ease = draggingRef.current ? 0.65 : 0.24;
      cam.zoom += (tgt.zoom - cam.zoom) * ease;
      if (Math.abs(tgt.zoom - cam.zoom) < 0.001) cam.zoom = tgt.zoom;

      const baseW = width * cam.zoom;
      cam.panX = clampPanX(cam.panX + (tgt.panX - cam.panX) * ease, baseW, width);
      cam.panY = clampPanY(cam.panY + (tgt.panY - cam.panY) * ease, baseW, height);

      // Sync HUD readouts ~10x/sec to keep React lightweight
      if (timeMs - lastHudSyncMs > 100) {
        lastHudSyncMs = timeMs;
        const centerGeo = unprojectWithCam(width / 2, height / 2, width, height, cam);
        const metersPerDegLon = 111320 * Math.max(0.2, Math.cos((centerGeo.lat * Math.PI) / 180));
        const pxPerDegLon = baseW / 360;
        const metersPerPx = metersPerDegLon / pxPerDegLon;
        const targetMeters = metersPerPx * 96;
        const niceSteps = [
          5000000, 3000000, 2000000, 1000000, 500000, 250000, 100000, 50000, 25000, 10000, 5000,
        ];
        const chosenMeters =
          niceSteps.find((s) => s <= targetMeters * 1.15) || niceSteps[niceSteps.length - 1];
        const barPx = Math.max(44, Math.min(130, Math.round(chosenMeters / metersPerPx)));
        const nm = Math.round(chosenMeters / 1852);
        const altitudeKm = Math.max(45, Math.round(12800 / cam.zoom));

        setHudState((prev) => {
          if (
            Math.abs(prev.zoom - cam.zoom) < 0.02 &&
            prev.scaleWidthPx === barPx &&
            prev.altitudeKm === altitudeKm
          ) {
            return prev;
          }
          return {
            zoom: cam.zoom,
            centerLat: centerGeo.lat,
            scaleKmLabel: formatScaleDistance(chosenMeters),
            scaleNmLabel: `${nm.toLocaleString('nl-NL')} nm`,
            scaleWidthPx: barPx,
            altitudeKm,
          };
        });
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const {
        ships: curShips,
        builtPorts: curBuiltPorts,
        allPorts: curAllPorts,
        allRigs: curAllRigs,
        allFuelStations: curAllFuelStations,
        rigFoodTracker: curFoodTracker,
        selectedShipId: curSelShipId,
        selectedPortId: curSelPortId,
        previewWaypoints: curPreview,
        party: curParty,
        currentUserId: curUserId,
        activePirateShipIds: curPirateIds,
        coastalBuildMode: curCoastMode,
        rigBuildMode: curRigMode,
        fuelBuildMode: curFuelMode,
        hoveredCoast: curHoveredCoast,
        hoveredWaterCheck: curHoveredWater,
        hoveredFuelBuildCheck: curHoveredFuelBuild,
        labelSettings: curLabels,
        highlightAllRoutes: curHighlightAllRoutes,
        fuelBoats: curFuelBoats,
      } = latestPropsRef.current;

      // Map is strictly rendered in light atlas theme
      const isDark = false;
      const scale = baseW / 2;
      const cx = width / 2 + cam.panX;
      const cy = height / 2 + cam.panY;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Ocean Gradient (Light Atlas Sky Blue)
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      bgGrad.addColorStop(0, '#d2ecfc');
      bgGrad.addColorStop(0.5, '#bee2f8');
      bgGrad.addColorStop(1, '#b1daf5');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Adaptive Nautical Graticule Grid & Tropics (single clipped world map)
      const curCenterLon = centerLonRef.current;
      const mapLeft = cx - scale;
      const gridStepDeg = cam.zoom >= 5 ? 5 : cam.zoom >= 1.9 ? 15 : 30;

      ctx.save();
      ctx.beginPath();
      ctx.rect(mapLeft, 0, baseW, height);
      ctx.clip();

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(20, 82, 125, 0.12)';

      // Horizontal parallels (-75..75)
      for (let lat = -75; lat <= 75; lat += gridStepDeg) {
        const y = cy - latToNormY(lat) * scale;
        if (y < -2 || y > height + 2) continue;
        ctx.beginPath();
        ctx.moveTo(mapLeft, y);
        ctx.lineTo(mapLeft + baseW, y);
        ctx.stroke();
      }

      // Vertical meridians (drawn once on the single world map)
      for (let lon = -180; lon < 180; lon += gridStepDeg) {
        const x = cx + relLonToNormX(lon, curCenterLon) * scale;
        if (x < -2 || x > width + 2) continue;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }

      // Equator & Tropics dashed reference lines
      ctx.save();
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(14, 116, 168, 0.34)';
      for (const specialLat of [0, 23.44, -23.44, 66.56]) {
        const y = cy - latToNormY(specialLat) * scale;
        if (y >= 0 && y <= height) {
          ctx.beginPath();
          ctx.moveTo(mapLeft, y);
          ctx.lineTo(mapLeft + baseW, y);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 3. Vector Political World Atlas (single map centered on Europe, Asia, or USA)
      const useHighDetail = cam.zoom >= 2.1;
      const countries = useHighDetail ? getAtlasCountries(true) : countriesLow;
      const palette = LIGHT_ATLAS_COLORS;
      const viewNormMinY = (0 - cy) / scale;
      const viewNormMaxY = (height - cy) / scale;
      const baseShiftNorm = -curCenterLon / 180;

      for (const wrapShift of [-2, 0, 2]) {
        const tileCx = cx + (baseShiftNorm + wrapShift) * scale;
        if (tileCx + scale < mapLeft - 2 || tileCx - scale > mapLeft + baseW + 2) continue;

        const viewNormMinX = (Math.max(0, mapLeft) - tileCx) / scale;
        const viewNormMaxX = (Math.min(width, mapLeft + baseW) - tileCx) / scale;

        ctx.save();
        ctx.translate(tileCx, cy);
        ctx.scale(scale, scale);

        // Pass A: Soft shoreline coastal halo
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(92, 164, 212, 0.5)';
        ctx.lineWidth = (cam.zoom >= 3 ? 2.6 : 2.0) / scale;
        for (const c of countries) {
          if (
            c.maxX < viewNormMinX ||
            c.minX > viewNormMaxX ||
            c.maxY < viewNormMinY ||
            c.minY > viewNormMaxY
          ) {
            continue;
          }
          ctx.stroke(c.path2d);
        }

        // Pass B: Country fills & crisp political borders
        ctx.lineWidth = (cam.zoom >= 4 ? 1.05 : 0.85) / scale;
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.48)';
        for (const c of countries) {
          if (
            c.maxX < viewNormMinX ||
            c.minX > viewNormMaxX ||
            c.maxY < viewNormMinY ||
            c.minY > viewNormMaxY
          ) {
            continue;
          }
          ctx.fillStyle = palette[c.colorIndex];
          ctx.fill(c.path2d, 'evenodd');
          ctx.stroke(c.path2d);
        }

        ctx.restore();
      }

      // 3b. Atlas Country, Sea & Ocean Labels (drawn once on single map)
      for (const lbl of ATLAS_LABELS) {
        if (cam.zoom < lbl.minZoom) continue;
        if (lbl.maxZoom && cam.zoom > lbl.maxZoom) continue;

        const lx = cx + relLonToNormX(lbl.lon, curCenterLon) * scale;
        const ly = cy - latToNormY(lbl.lat) * scale;
        if (lx < -120 || lx > width + 120 || ly < -40 || ly > height + 40) continue;

        const lines = lbl.text.split('\n');
        if (lbl.kind === 'ocean') {
          ctx.font = `600 ${Math.min(13, 9.5 + cam.zoom * 0.7)}px "Plus Jakarta Sans", sans-serif`;
          ctx.fillStyle = LIGHT_OCEAN_LABEL;
          ctx.textAlign = 'center';
          lines.forEach((line, idx) => {
            const spaced = lbl.letterSpacing ? line.split('').join(' ') : line;
            ctx.fillText(spaced, lx, ly + idx * 14);
          });
        } else if (lbl.kind === 'sea') {
          ctx.font = 'italic 600 9.5px "Plus Jakarta Sans", sans-serif';
          ctx.fillStyle = 'rgba(26, 94, 140, 0.78)';
          ctx.textAlign = 'center';
          ctx.fillText(lbl.text, lx, ly);
        } else {
          const fontSize = Math.min(12.5, Math.max(8.5, 8 + cam.zoom * 0.65));
          ctx.font = `700 ${fontSize.toFixed(1)}px "Plus Jakarta Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
          ctx.strokeText(lbl.text, lx, ly);
          ctx.fillText(lbl.text, lx, ly);
        }
      }

      ctx.restore();

      // Helper: split a waypoint polyline at progress t (0..1) for distinct traveled / remaining styling
      const sliceWaypoints = (
        pts: [number, number][],
        tStart: number,
        tEnd: number
      ): [number, number][] => {
        if (pts.length < 2 || tEnd <= tStart) return [];
        const samples = Math.max(12, Math.min(90, Math.round(pts.length * (tEnd - tStart) * 1.4)));
        const out: [number, number][] = [];
        for (let i = 0; i <= samples; i++) {
          const t = tStart + (tEnd - tStart) * (i / samples);
          const p = interpolateShipPosition(pts, t);
          out.push([p.lon, p.lat]);
        }
        return out;
      };

      // 4. Planned Route Preview (glowing curved amber lane + animated direction marker)
      if (curPreview && curPreview.length >= 2) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Soft glowing shipping corridor halo
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
        ctx.lineWidth = 7.5;
        ctx.setLineDash([]);
        drawGeoPolyline(ctx, curPreview, width, height, cam);

        // Animated marching dashed route arc
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.96)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([10, 7]);
        ctx.lineDashOffset = -(timeMs / 48);
        drawGeoPolyline(ctx, curPreview, width, height, cam);

        // Animated pulse dot gliding along the preview curve to show direction
        const previewT = (timeMs / 4800) % 1;
        const pPos = interpolateShipPosition(curPreview, previewT);
        const pPt = projectWithCam(pPos.lon, pPos.lat, width, height, cam);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(pPt.x, pPt.y, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pPt.x, pPt.y, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Pulsing destination ring
        const destCoord = curPreview[curPreview.length - 1];
        const destPt = projectWithCam(destCoord[0], destCoord[1], width, height, cam);
        const destPulse = 8 + Math.sin(timeMs / 260) * 3.2;
        ctx.beginPath();
        ctx.arc(destPt.x, destPt.y, destPulse, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.72)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }

      // 5. Active Ship Routes (traveled solid trail + remaining animated curved dashes)
      const smoothProgMap = displayProgressRef.current;
      const activeIds = new Set<string>();
      for (const ship of curShips) {
        if (!ship.voyage) continue;
        activeIds.add(ship.id);
        const targetProg = Math.max(0, Math.min(1, ship.voyage.progress));
        const prevDisp = smoothProgMap.get(ship.id);
        const dispProg =
          prevDisp === undefined || targetProg < prevDisp - 0.1 || Math.abs(targetProg - prevDisp) > 0.25
            ? targetProg
            : prevDisp + (targetProg - prevDisp) * 0.08;
        smoothProgMap.set(ship.id, dispProg);

        const isSelected = ship.id === curSelShipId;
        const emphasize = isSelected || curHighlightAllRoutes;
        const way = ship.voyage.waypoints;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        // Soft traveled wake path (behind ship)
        if (dispProg > 0.005) {
          const pastPts = sliceWaypoints(way, 0, dispProg);
          if (pastPts.length >= 2) {
            ctx.strokeStyle = emphasize ? 'rgba(14, 165, 233, 0.5)' : 'rgba(14, 165, 233, 0.24)';
            ctx.lineWidth = emphasize ? 4.4 : 2.5;
            ctx.setLineDash([]);
            drawGeoPolyline(ctx, pastPts, width, height, cam);
          }
        }

        // Remaining curved sea lane (ahead of ship)
        const aheadPts = sliceWaypoints(way, dispProg, 1);
        if (aheadPts.length >= 2) {
          if (emphasize) {
            ctx.strokeStyle = isSelected ? 'rgba(2, 132, 199, 0.22)' : 'rgba(6, 182, 212, 0.22)';
            ctx.lineWidth = 6.4;
            ctx.setLineDash([]);
            drawGeoPolyline(ctx, aheadPts, width, height, cam);
          }
          ctx.strokeStyle = emphasize
            ? isSelected
              ? 'rgba(2, 132, 199, 0.98)'
              : 'rgba(8, 145, 178, 0.95)'
            : 'rgba(2, 132, 199, 0.52)';
          ctx.lineWidth = emphasize ? 2.5 : 1.4;
          ctx.setLineDash(emphasize ? [7, 6] : [4, 5]);
          ctx.lineDashOffset = -(timeMs / 65);
          drawGeoPolyline(ctx, aheadPts, width, height, cam);
        }
        ctx.restore();
      }
      for (const id of Array.from(smoothProgMap.keys())) {
        if (!activeIds.has(id)) smoothProgMap.delete(id);
      }

      // 7. World Ports & Custom Coastal Ports (with smart label collision decluttering)
      const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
      // Sort ports so selected, owned, and active-ship ports get label priority; small ports come last
      const orderedPorts = [...curAllPorts].sort((a, b) => {
        const aScore =
          (a.id === curSelPortId ? 100 : 0) +
          (curBuiltPorts[a.id] ? 50 : 0) +
          (curShips.some((s) => !s.voyage && s.currentPortId === a.id) ? 25 : 0) +
          (a.isSmallPort ? -15 : 0);
        const bScore =
          (b.id === curSelPortId ? 100 : 0) +
          (curBuiltPorts[b.id] ? 50 : 0) +
          (curShips.some((s) => !s.voyage && s.currentPortId === b.id) ? 25 : 0) +
          (b.isSmallPort ? -15 : 0);
        return bScore - aScore;
      });

      for (const port of orderedPorts) {
        const pt = projectWithCam(port.lon, port.lat, width, height, cam);
        if (pt.x < -30 || pt.x > width + 30 || pt.y < -30 || pt.y > height + 30) continue;

        const isSelected = port.id === curSelPortId;
        const built = curBuiltPorts[port.id];
        const occ = built ? computePortOccupancy(built, curShips) : null;
        const dockedCount = curShips.filter((s) => !s.voyage && s.currentPortId === port.id).length;

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, port.isSmallPort ? 9 : 12, 0, Math.PI * 2);
          ctx.fillStyle = isDark ? 'rgba(245, 158, 11, 0.28)' : 'rgba(217, 119, 6, 0.24)';
          ctx.fill();
        }

        if (built) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelected ? 6.5 : 5.4, 0, Math.PI * 2);
          ctx.fillStyle =
            built.tier === 'large'
              ? '#F59E0B'
              : built.tier === 'medium'
                ? '#0284C7'
                : '#10B981';
          ctx.fill();
          ctx.strokeStyle = built.hasFuelStation
            ? '#38BDF8'
            : port.isCustom
              ? '#FEF08A'
              : isDark
                ? '#09131d'
                : '#ffffff';
          ctx.lineWidth = built.hasFuelStation ? 2.1 : 1.7;
          ctx.stroke();
        } else if (port.isSmallPort) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelected ? 4.4 : 2.6, 0, Math.PI * 2);
          ctx.fillStyle = isSelected ? '#FDE68A' : isDark ? '#CBD5E1' : '#F8FAFC';
          ctx.fill();
          ctx.strokeStyle = port.pirateRiskZone ? '#E11D48' : '#64748B';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelected ? 5.2 : port.hasFuel ? 4.8 : 3.8, 0, Math.PI * 2);
          ctx.fillStyle = port.hasFuel ? '#0EA5E9' : '#ffffff';
          ctx.fill();
          ctx.strokeStyle = port.hasFuel
            ? '#0369A1'
            : port.pirateRiskZone
              ? '#E11D48'
              : '#1E293B';
          ctx.lineWidth = port.hasFuel ? 1.8 : 1.5;
          ctx.stroke();
        }

        // Port label (gated separately for own vs public ports; small ports show when zoomed in or active)
        const showSmallLabel =
          !port.isSmallPort || cam.zoom >= 1.6 || isSelected || dockedCount > 0;
        const showPortLabel =
          showSmallLabel && (built || port.isCustom ? curLabels.ownPorts : curLabels.publicPorts);
        if (showPortLabel) {
          ctx.font = port.isSmallPort
            ? '500 9px "Plus Jakarta Sans", sans-serif'
            : built || port.hasFuel
              ? '600 10.5px "Plus Jakarta Sans", sans-serif'
              : '500 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'left';
          const tierTag = built
            ? ` [${PORT_TIER_SPECS[built.tier].shortBadge} ${occ?.totalUsed}/${occ?.totalBought}${
                built.hasFuelStation ? ' · Tank' : ''
              }]`
            : port.hasFuel
              ? ' [Tank]'
              : '';
          const shipTag = dockedCount > 0 ? ` · ${dockedCount}s` : '';
          const labelText = `${port.name}${tierTag}${shipTag}`;
          const textW = ctx.measureText(labelText).width;
          const pillH = port.isSmallPort ? 12 : 14;
          const offsetX = port.isSmallPort ? 5 : 7;
          const box = {
            x1: pt.x + offsetX,
            y1: pt.y - (port.isSmallPort ? 6 : 8),
            x2: pt.x + offsetX + textW + (port.isSmallPort ? 6 : 8),
            y2: pt.y + (port.isSmallPort ? 6 : 6),
          };

          const overlaps =
            cam.zoom < 3.0 &&
            !isSelected &&
            !built &&
            placedBoxes.some(
              (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
            );

          if (!overlaps) {
            placedBoxes.push(box);
            ctx.fillStyle = isDark
              ? port.isSmallPort
                ? 'rgba(9, 19, 29, 0.72)'
                : 'rgba(9, 19, 29, 0.84)'
              : port.isSmallPort
                ? 'rgba(255, 255, 255, 0.84)'
                : 'rgba(255, 255, 255, 0.92)';
            ctx.fillRect(box.x1, box.y1, textW + (port.isSmallPort ? 4 : 6), pillH);
            ctx.strokeStyle = isDark ? 'rgba(51, 65, 85, 0.4)' : 'rgba(148, 163, 184, 0.4)';
            ctx.lineWidth = 0.7;
            ctx.strokeRect(box.x1, box.y1, textW + (port.isSmallPort ? 4 : 6), pillH);

            ctx.fillStyle = isSelected
              ? isDark
                ? '#FCD34D'
                : '#B45309'
              : built
                ? isDark
                  ? '#F1F5F9'
                  : '#0F172A'
                : port.isSmallPort
                  ? isDark
                    ? '#94A3B8'
                    : '#475569'
                  : isDark
                    ? '#CBD5E1'
                    : '#1E293B';
            ctx.fillText(labelText, pt.x + (port.isSmallPort ? 7 : 10), pt.y + 2);
          }
        }
      }

      const stationMetrics = getStationIconMetrics(cam.zoom);

      // 7b. Oil Rigs (boorplatformen op open water)
      for (const rig of curAllRigs) {
        const pt = projectWithCam(rig.lon, rig.lat, width, height, cam);
        if (pt.x < -30 || pt.x > width + 30 || pt.y < -30 || pt.y > height + 30) continue;

        const isSelected = rig.id === curSelPortId;
        const dockedCount = curShips.filter((s) => !s.voyage && s.currentPortId === rig.id).length;
        const keepCompactDot = isSelected || dockedCount > 0 || rig.isCustom;

        if (!stationMetrics.showIcon) {
          if (!keepCompactDot) continue;
          if (isSelected) {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelected ? 4.2 : 3.2, 0, Math.PI * 2);
          ctx.fillStyle = rig.isCustom ? '#F59E0B' : '#475569';
          ctx.fill();
          ctx.strokeStyle = isDark ? '#09131d' : '#FFFFFF';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          continue;
        }

        const iconScale = stationMetrics.scale;
        const badgeRadius = 11.5 * iconScale;
        const iconSize = 16 * iconScale;
        const iconAlpha = isSelected || dockedCount > 0 ? Math.max(0.75, stationMetrics.alpha) : stationMetrics.alpha;

        ctx.save();
        ctx.globalAlpha = iconAlpha;

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 16 * iconScale, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
          ctx.fill();
        }

        // Circular badge under oil rig icon
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, badgeRadius, 0, Math.PI * 2);
        ctx.fillStyle = rig.isCustom ? '#FEF3C7' : 'rgba(255, 255, 255, 0.94)';
        ctx.fill();
        ctx.strokeStyle = rig.isCustom ? '#D97706' : '#0F172A';
        ctx.lineWidth = (rig.isCustom ? 2.1 : 1.5) * Math.max(0.65, iconScale);
        ctx.stroke();

        if (rigIconRef.current && rigIconRef.current.complete && rigIconRef.current.naturalWidth > 0) {
          ctx.drawImage(rigIconRef.current, pt.x - iconSize / 2, pt.y - iconSize / 2, iconSize, iconSize);
        } else {
          drawOilRigGlyph(ctx, pt.x, pt.y, iconSize);
        }

        // Rig label (gated separately for own vs public oil rigs; hidden when far zoomed out)
        const showRigLabel =
          (cam.zoom >= 1.6 || isSelected || dockedCount > 0) &&
          (rig.isCustom ? curLabels.ownRigs : curLabels.publicRigs);
        if (showRigLabel) {
          const quota = rig.isCustom ? null : getRemainingRigFoodQuota(rig.id, curFoodTracker);
          const shipTag = dockedCount > 0 ? ` · ${dockedCount}s` : '';
          const infoTag = rig.isCustom
            ? ' [Eigen]'
            : quota
              ? ` [${quota.remaining}/${quota.max}]`
              : '';
          const labelText = `${rig.name}${infoTag}${shipTag}`;
          const labelOffset = badgeRadius + 2.5;
          ctx.font = rig.isCustom
            ? '700 10px "Plus Jakarta Sans", sans-serif'
            : '600 9.5px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'left';
          const textW = ctx.measureText(labelText).width;
          const box = {
            x1: pt.x + labelOffset,
            y1: pt.y - 7,
            x2: pt.x + labelOffset + textW + 8,
            y2: pt.y + 7,
          };
          const overlaps =
            cam.zoom < 3.0 &&
            !isSelected &&
            !rig.isCustom &&
            placedBoxes.some(
              (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
            );

          if (!overlaps) {
            placedBoxes.push(box);
            ctx.fillStyle = rig.isCustom ? 'rgba(255, 251, 235, 0.94)' : 'rgba(255, 255, 255, 0.92)';
            ctx.fillRect(box.x1, box.y1, textW + 6, 14);
            ctx.strokeStyle = rig.isCustom ? 'rgba(217, 119, 6, 0.55)' : 'rgba(148, 163, 184, 0.55)';
            ctx.lineWidth = 0.85;
            ctx.strokeRect(box.x1, box.y1, textW + 6, 14);

            ctx.fillStyle = isSelected ? '#B45309' : rig.isCustom ? '#92400E' : '#1E293B';
            ctx.fillText(labelText, box.x1 + 3, pt.y + 2.5);
          }
        }
        ctx.restore();
      }

      // 7c. Coastal Fuel Stations (brandstofstations aan het water)
      for (const fs of curAllFuelStations) {
        const pt = projectWithCam(fs.lon, fs.lat, width, height, cam);
        if (pt.x < -30 || pt.x > width + 30 || pt.y < -30 || pt.y > height + 30) continue;

        const isSelected = fs.id === curSelPortId;
        const dockedCount = curShips.filter((s) => !s.voyage && s.currentPortId === fs.id).length;
        const keepCompactDot = isSelected || dockedCount > 0 || fs.isCustom;

        if (!stationMetrics.showIcon) {
          if (!keepCompactDot) continue;
          if (isSelected) {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelected ? 4.2 : 3.2, 0, Math.PI * 2);
          ctx.fillStyle = fs.isCustom ? '#10B981' : '#0284C7';
          ctx.fill();
          ctx.strokeStyle = isDark ? '#09131d' : '#FFFFFF';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          continue;
        }

        const iconScale = stationMetrics.scale;
        const badgeRadius = 11 * iconScale;
        const iconSize = 16 * iconScale;
        const iconAlpha = isSelected || dockedCount > 0 ? Math.max(0.75, stationMetrics.alpha) : stationMetrics.alpha;

        ctx.save();
        ctx.globalAlpha = iconAlpha;

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 16 * iconScale, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, badgeRadius, 0, Math.PI * 2);
        ctx.fillStyle = fs.isCustom ? '#D1FAE5' : 'rgba(255, 255, 255, 0.95)';
        ctx.fill();
        ctx.strokeStyle = fs.isCustom ? '#059669' : '#0284C7';
        ctx.lineWidth = (fs.isCustom ? 2.1 : 1.5) * Math.max(0.65, iconScale);
        ctx.stroke();

        if (fuelIconRef.current) {
          ctx.drawImage(fuelIconRef.current, pt.x - iconSize / 2, pt.y - iconSize / 2, iconSize, iconSize);
        } else {
          ctx.fillStyle = '#0284C7';
          ctx.fillRect(pt.x - 3 * iconScale, pt.y - 5 * iconScale, 6 * iconScale, 10 * iconScale);
        }

        const showFuelLabel =
          (cam.zoom >= 1.6 || isSelected || dockedCount > 0) &&
          (fs.isCustom ? curLabels.ownFuelStations : curLabels.publicFuelStations);
        if (showFuelLabel) {
          const shipTag = dockedCount > 0 ? ` · ${dockedCount}s` : '';
          const priceTag = fs.isCustom
            ? ` [Eigen €${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2).replace('.', ',')}]`
            : ` [€${MAP_REFUEL_PRICE_PER_LITER.toFixed(2).replace('.', ',')}/L]`;
          const labelText = `${fs.name}${priceTag}${shipTag}`;
          const labelOffset = badgeRadius + 2.5;
          ctx.font = fs.isCustom
            ? '700 10px "Plus Jakarta Sans", sans-serif'
            : '600 9.5px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'left';
          const textW = ctx.measureText(labelText).width;
          const box = {
            x1: pt.x + labelOffset,
            y1: pt.y - 7,
            x2: pt.x + labelOffset + textW + 8,
            y2: pt.y + 7,
          };
          const overlaps =
            cam.zoom < 3.0 &&
            !isSelected &&
            !fs.isCustom &&
            placedBoxes.some(
              (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
            );

          if (!overlaps) {
            placedBoxes.push(box);
            ctx.fillStyle = fs.isCustom ? 'rgba(236, 253, 245, 0.95)' : 'rgba(240, 249, 255, 0.93)';
            ctx.fillRect(box.x1, box.y1, textW + 6, 14);
            ctx.strokeStyle = fs.isCustom ? 'rgba(5, 150, 105, 0.55)' : 'rgba(2, 132, 199, 0.45)';
            ctx.lineWidth = 0.85;
            ctx.strokeRect(box.x1, box.y1, textW + 6, 14);

            ctx.fillStyle = isSelected ? '#047857' : fs.isCustom ? '#065F46' : '#0369A1';
            ctx.fillText(labelText, box.x1 + 3, pt.y + 2.5);
          }
        }
        ctx.restore();
      }

      // 7d. Coastal port build mode preview pin
      if (curCoastMode && curHoveredCoast) {
        const pt = projectWithCam(curHoveredCoast.lon, curHoveredCoast.lat, width, height, cam);
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
        ctx.fill();
        ctx.strokeStyle = '#10B981';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#F59E0B';
        ctx.fill();

        ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#047857';
        ctx.fillText('Klik om hier Kusthaven te bouwen', pt.x, pt.y - 16);
        ctx.restore();
      }

      // 7e. Oil Rig build mode preview pin (Alleen op water)
      if (curRigMode && curHoveredWater) {
        const pt = projectWithCam(curHoveredWater.lon, curHoveredWater.lat, width, height, cam);
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 14, 0, Math.PI * 2);
        ctx.fillStyle = curHoveredWater.valid
          ? 'rgba(16, 185, 129, 0.26)'
          : 'rgba(239, 68, 68, 0.25)';
        ctx.fill();
        ctx.strokeStyle = curHoveredWater.valid ? '#10B981' : '#EF4444';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        ctx.globalAlpha = curHoveredWater.valid ? 0.95 : 0.45;
        if (rigIconRef.current && rigIconRef.current.complete && rigIconRef.current.naturalWidth > 0) {
          ctx.drawImage(rigIconRef.current, pt.x - 9, pt.y - 9, 18, 18);
        } else {
          drawOilRigGlyph(ctx, pt.x, pt.y, 18);
        }
        ctx.globalAlpha = 1;

        ctx.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = curHoveredWater.valid ? '#047857' : '#B91C1C';
        ctx.fillText(
          curHoveredWater.valid
            ? `Klik op open water voor Boorplatform (€${OIL_RIG_BUILD_COST.toLocaleString('nl-NL')})`
            : 'Alleen op open water plaatsen!',
          pt.x,
          pt.y - 19
        );
        ctx.restore();
      }

      // 7f. Fuel Station build mode preview pin (Alleen op land in contact met water)
      if (curFuelMode && curHoveredFuelBuild) {
        const pt = projectWithCam(
          curHoveredFuelBuild.lon,
          curHoveredFuelBuild.lat,
          width,
          height,
          cam
        );
        ctx.save();
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 14, 0, Math.PI * 2);
        ctx.fillStyle = curHoveredFuelBuild.valid
          ? 'rgba(16, 185, 129, 0.26)'
          : 'rgba(239, 68, 68, 0.25)';
        ctx.fill();
        ctx.strokeStyle = curHoveredFuelBuild.valid ? '#10B981' : '#EF4444';
        ctx.lineWidth = 2.2;
        ctx.stroke();

        if (fuelIconRef.current) {
          ctx.globalAlpha = curHoveredFuelBuild.valid ? 0.95 : 0.45;
          ctx.drawImage(fuelIconRef.current, pt.x - 9, pt.y - 9, 18, 18);
          ctx.globalAlpha = 1;
        }

        ctx.font = '700 10.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = curHoveredFuelBuild.valid ? '#047857' : '#B91C1C';
        ctx.fillText(
          curHoveredFuelBuild.valid
            ? `Klik op kustland voor Fuel Station (€${FUEL_STATION_BUILD_COST.toLocaleString('nl-NL')})`
            : 'Alleen op land aan het water bouwen!',
          pt.x,
          pt.y - 19
        );
        ctx.restore();
      }

      // 8. Party Rival Ships
      if (curParty) {
        for (const member of curParty.members) {
          if (member.userId === curUserId) continue;
          const fLabels = getFriendLabelSettings(curLabels, member.userId);

          // Party friend's custom ports
          for (const fp of member.ports || []) {
            const pt = projectWithCam(fp.lon, fp.lat, width, height, cam);
            if (pt.x < -30 || pt.x > width + 30 || pt.y < -30 || pt.y > height + 30) continue;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = member.color;
            ctx.fill();
            ctx.strokeStyle = '#FFFFFF';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            if (fLabels.ports) {
              ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
              ctx.fillStyle = member.color;
              ctx.textAlign = 'left';
              ctx.fillText(`${member.username}: ${fp.name}`, pt.x + 8, pt.y + 3);
            }
          }

          // Party friend's custom oil rigs
          if (stationMetrics.showIcon) {
            const fScale = stationMetrics.scale;
            const fRadius = 9 * fScale;
            const fIconSize = 12 * fScale;

            for (const fr of member.rigs || []) {
              const pt = projectWithCam(fr.lon, fr.lat, width, height, cam);
              if (pt.x < -30 || pt.x > width + 30 || pt.y < -30 || pt.y > height + 30) continue;
              ctx.save();
              ctx.globalAlpha = stationMetrics.alpha;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, fRadius, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
              ctx.fill();
              ctx.strokeStyle = member.color;
              ctx.lineWidth = 1.8 * Math.max(0.65, fScale);
              ctx.stroke();
              if (rigIconRef.current && rigIconRef.current.complete && rigIconRef.current.naturalWidth > 0) {
                ctx.drawImage(rigIconRef.current, pt.x - fIconSize / 2, pt.y - fIconSize / 2, fIconSize, fIconSize);
              } else {
                drawOilRigGlyph(ctx, pt.x, pt.y, fIconSize);
              }
              if (fLabels.rigs && cam.zoom >= 1.6) {
                ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
                ctx.fillStyle = member.color;
                ctx.textAlign = 'left';
                ctx.fillText(`${member.username}: ${fr.name}`, pt.x + fRadius + 3, pt.y + 3);
              }
              ctx.restore();
            }

            // Party friend's custom fuel stations
            for (const ff of member.fuelStations || []) {
              const pt = projectWithCam(ff.lon, ff.lat, width, height, cam);
              if (pt.x < -30 || pt.x > width + 30 || pt.y < -30 || pt.y > height + 30) continue;
              ctx.save();
              ctx.globalAlpha = stationMetrics.alpha;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, fRadius, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
              ctx.fill();
              ctx.strokeStyle = member.color;
              ctx.lineWidth = 1.8 * Math.max(0.65, fScale);
              ctx.stroke();
              if (fuelIconRef.current) {
                ctx.drawImage(fuelIconRef.current, pt.x - fIconSize / 2, pt.y - fIconSize / 2, fIconSize, fIconSize);
              }
              if (fLabels.fuelStations && cam.zoom >= 1.6) {
                ctx.font = '600 9.5px "Plus Jakarta Sans", sans-serif';
                ctx.fillStyle = member.color;
                ctx.textAlign = 'left';
                ctx.fillText(`${member.username}: ${ff.name}`, pt.x + fRadius + 3, pt.y + 3);
              }
              ctx.restore();
            }
          }

          // Party friend's ships at sea
          for (const rShip of member.ships) {
            if (!rShip.inVoyage) continue;
            const pt = projectWithCam(rShip.lon, rShip.lat, width, height, cam);
            ctx.save();
            ctx.translate(pt.x, pt.y);
            ctx.rotate((rShip.headingDeg * Math.PI) / 180);
            ctx.fillStyle = member.color;
            ctx.beginPath();
            ctx.moveTo(0, -7);
            ctx.lineTo(5, 5);
            ctx.lineTo(-5, 5);
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            if (fLabels.ships) {
              ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
              ctx.fillStyle = member.color;
              ctx.textAlign = 'center';
              ctx.fillText(`${member.username}: ${rShip.name}`, pt.x, pt.y + 16);
            }
          }
        }
      }

      // 9. Player Ships at Sea (smooth gliding along curved water routes + foaming wake + vessel silhouette)
      for (let sIdx = 0; sIdx < curShips.length; sIdx++) {
        const ship = curShips[sIdx];
        if (!ship.voyage) continue;
        const way = ship.voyage.waypoints;
        const prog = displayProgressRef.current.get(ship.id) ?? ship.voyage.progress;
        const pos = interpolateShipPosition(way, prog);
        const posBack = interpolateShipPosition(way, Math.max(0, prog - 0.006));
        const posAhead = interpolateShipPosition(way, Math.min(1, prog + 0.006));

        const pt = projectWithCam(pos.lon, pos.lat, width, height, cam);
        const ptBack = projectWithCam(posBack.lon, posBack.lat, width, height, cam);
        const ptAhead = projectWithCam(posAhead.lon, posAhead.lat, width, height, cam);
        const dx = ptAhead.x - ptBack.x;
        const dy = ptAhead.y - ptBack.y;
        const baseHeadingRad =
          Math.hypot(dx, dy) > 0.2 ? Math.atan2(dx, -dy) : (pos.headingDeg * Math.PI) / 180;
        const waveSway = Math.sin(timeMs / 460 + sIdx * 1.9) * 0.055;
        const bobOffset = Math.sin(timeMs / 380 + sIdx * 1.3) * 0.8;

        const isSelected = ship.id === curSelShipId;
        const hasPirateAlert = curPirateIds.includes(ship.id);
        const spec = SHIP_CLASSES[ship.classId];

        if (hasPirateAlert) {
          const pulse = 13 + Math.sin(timeMs / 160) * 4.5;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pulse, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
          ctx.lineWidth = 2.4;
          ctx.stroke();
        } else if (isSelected) {
          const pulse = 14.5 + Math.sin(timeMs / 420) * 2.2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pulse, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.9)';
          ctx.lineWidth = 1.9;
          ctx.stroke();
        }

        // Animated V-shaped foaming wake + realistic top-down cargo ship hull
        ctx.save();
        ctx.translate(pt.x, pt.y + bobOffset);
        ctx.rotate(baseHeadingRad + waveSway);

        const wakeRipple = (timeMs / 240 + sIdx) % 1;
        const wakeLen = 14 + wakeRipple * 10;
        const wakeSpread = 5 + wakeRipple * 5.5;
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.82 - wakeRipple * 0.55).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2.5, 6);
        ctx.lineTo(-wakeSpread, 6 + wakeLen);
        ctx.moveTo(2.5, 6);
        ctx.lineTo(wakeSpread, 6 + wakeLen);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(0, 7);
        ctx.lineTo(0, 13 + wakeRipple * 5);
        ctx.stroke();

        // Drop shadow under hull for depth on ocean water
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.beginPath();
        ctx.moveTo(0, -10.5);
        ctx.quadraticCurveTo(6.2, -5.5, 5.5, 7.5);
        ctx.lineTo(3.8, 10);
        ctx.lineTo(-3.8, 10);
        ctx.lineTo(-5.5, 7.5);
        ctx.quadraticCurveTo(-6.2, -5.5, 0, -10.5);
        ctx.closePath();
        ctx.fill();

        // Vessel hull
        ctx.fillStyle = hasPirateAlert ? '#EF4444' : spec.color;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -11.5);
        ctx.quadraticCurveTo(5.6, -6.2, 4.9, 6.2);
        ctx.lineTo(3.4, 8.6);
        ctx.lineTo(-3.4, 8.6);
        ctx.lineTo(-4.9, 6.2);
        ctx.quadraticCurveTo(-5.6, -6.2, 0, -11.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Cargo container deck blocks + white bridge cabin
        ctx.fillStyle = 'rgba(245, 158, 11, 0.92)';
        ctx.fillRect(-2.6, -5.2, 5.2, 3.2);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.9)';
        ctx.fillRect(-2.6, -1.3, 5.2, 3.0);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-3.0, 2.7, 6.0, 2.8);
        ctx.restore();

        // Ship badge label (always shown when highlighting all active routes)
        if (curLabels.ownShips || curHighlightAllRoutes) {
          ctx.save();
          ctx.font = curHighlightAllRoutes
            ? '700 11px "Plus Jakarta Sans", sans-serif'
            : '600 10.5px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          const badgeText = `${ship.name} (${Math.round(ship.voyage.progress * 100)}%)`;
          if (curHighlightAllRoutes) {
            const metrics = ctx.measureText(badgeText);
            const padX = 6;
            const boxW = metrics.width + padX * 2;
            const boxH = 18;
            const boxX = pt.x - boxW / 2;
            const boxY = pt.y - 16 - boxH + 4;
            ctx.fillStyle = hasPirateAlert
              ? 'rgba(254, 226, 226, 0.96)'
              : 'rgba(255, 255, 255, 0.96)';
            ctx.strokeStyle = hasPirateAlert ? '#DC2626' : '#0891B2';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(boxX, boxY, boxW, boxH, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = hasPirateAlert ? '#991B1B' : '#0C4A6E';
            ctx.fillText(badgeText, pt.x, pt.y - 16);
          } else {
            ctx.lineWidth = 3;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
            ctx.fillStyle = hasPirateAlert ? '#B91C1C' : '#0F172A';
            ctx.strokeText(badgeText, pt.x, pt.y - 16);
            ctx.fillText(badgeText, pt.x, pt.y - 16);
          }
          ctx.restore();
        }
      }

      // 9b. Fuel boat range rings (around own fuel stations that have at least 1 fuel boat) & active fuel boats
      if (curFuelBoats.length > 0) {
        const stationIdsWithBoats = new Set(curFuelBoats.map((b) => b.stationId));
        for (const st of curAllFuelStations) {
          if (!st.isCustom || !stationIdsWithBoats.has(st.id)) continue;
          const pts: [number, number][] = [];
          const latRad = (st.lat * Math.PI) / 180;
          const latDeg = FUEL_BOAT_MAX_RANGE_NM / 60;
          const lonDeg = FUEL_BOAT_MAX_RANGE_NM / Math.max(12, 60 * Math.cos(latRad));
          const steps = 48;
          for (let i = 0; i <= steps; i++) {
            const ang = (i / steps) * Math.PI * 2;
            const pLat = Math.max(-80, Math.min(80, st.lat + Math.sin(ang) * latDeg));
            const pLon = st.lon + Math.cos(ang) * lonDeg;
            pts.push([pLon, pLat]);
          }
          ctx.save();
          ctx.strokeStyle = 'rgba(234, 179, 8, 0.36)';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([6, 6]);
          drawGeoPolyline(ctx, pts, width, height, cam);
          ctx.restore();
        }

        for (const boat of curFuelBoats) {
          if (!boat.mission) continue;
          const m = boat.mission;
          const st = curAllFuelStations.find((f) => f.id === boat.stationId);
          const pos = getFuelBoatWorldPosition(boat, st);
          if (!pos) continue;

          const startCoord: [number, number] =
            m.phase === 'outbound' ? [m.originLon, m.originLat] : [m.targetLon, m.targetLat];
          const endCoord: [number, number] =
            m.phase === 'outbound' ? [m.targetLon, m.targetLat] : [m.originLon, m.originLat];
          ctx.save();
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 5]);
          ctx.lineDashOffset = -(timeMs / 55);
          drawGeoPolyline(ctx, [startCoord, endCoord], width, height, cam);
          ctx.restore();

          const bPt = projectWithCam(pos.lon, pos.lat, width, height, cam);
          if (bPt.x < -40 || bPt.x > width + 40 || bPt.y < -40 || bPt.y > height + 40) continue;
          ctx.save();
          ctx.fillStyle = '#F59E0B';
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(bPt.x, bPt.y, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          const label = `${boat.name} (${Math.round(m.progress * 100)}%)`;
          ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
          ctx.fillStyle = '#92400E';
          ctx.strokeText(label, bPt.x, bPt.y - 11);
          ctx.fillText(label, bPt.x, bPt.y - 11);
          ctx.restore();
        }
      }

      // 10. Subtle Coordinate Ticks along Viewport Edges (Atlas Frame feel)
      ctx.font = '500 9px "JetBrains Mono", monospace';
      ctx.fillStyle = isDark ? 'rgba(148, 163, 184, 0.55)' : 'rgba(30, 58, 95, 0.65)';
      ctx.textAlign = 'left';
      for (const latTick of [-60, -30, 0, 30, 60]) {
        const y = cy - latToNormY(latTick) * scale;
        if (y > 54 && y < height - 45) {
          const lbl = latTick === 0 ? '0°' : latTick > 0 ? `${latTick}°N` : `${Math.abs(latTick)}°Z`;
          ctx.fillText(lbl, 8, y - 3);
        }
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [countriesLow]);

  // Non-passive wheel listener for cursor-anchored Google Earth zoom without console warnings
  const zoomAtPointRef = useRef(zoomAtPoint);
  zoomAtPointRef.current = zoomAtPoint;
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const intensity = Math.min(0.35, Math.abs(e.deltaY) * 0.0022);
      const factor = e.deltaY < 0 ? 1 + intensity : 1 / (1 + intensity);
      zoomAtPointRef.current(factor, mx, my);
    };
    canvas.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onNativeWheel);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    velocityRef.current = { vx: 0, vy: 0 };

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const rect = e.currentTarget.getBoundingClientRect();
      pinchStateRef.current = {
        dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y),
        midX: (pts[0].x + pts[1].x) / 2 - rect.left,
        midY: (pts[0].y + pts[1].y) / 2 - rect.top,
      };
      draggingRef.current = true;
      setDragging(true);
      return;
    }

    pinchStateRef.current = null;
    draggingRef.current = true;
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: targetCamRef.current.panX,
      panY: targetCamRef.current.panY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
    lastMoveTimeRef.current = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Pinch-to-zoom on multi-touch
    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const newMidX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const newMidY = (pts[0].y + pts[1].y) / 2 - rect.top;

      if (pinchStateRef.current.dist > 5) {
        const factor = newDist / pinchStateRef.current.dist;
        zoomAtPoint(factor, newMidX, newMidY, true);
      }
      const mdx = newMidX - pinchStateRef.current.midX;
      const mdy = newMidY - pinchStateRef.current.midY;
      const baseW = rect.width * targetCamRef.current.zoom;
      targetCamRef.current.panX = clampPanX(targetCamRef.current.panX + mdx, baseW, rect.width);
      targetCamRef.current.panY = clampPanY(targetCamRef.current.panY + mdy, baseW, rect.height);
      camRef.current = { ...targetCamRef.current };

      pinchStateRef.current = { dist: newDist, midX: newMidX, midY: newMidY };
      return;
    }

    // Update live cursor coordinates readout
    const curGeo = unprojectWithCam(mx, my, rect.width, rect.height, camRef.current);
    setCursorCoords(curGeo);

    if (dragging) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 4) {
        dragStartRef.current.moved = true;
      }

      const stepX = e.clientX - dragStartRef.current.lastX;
      const stepY = e.clientY - dragStartRef.current.lastY;
      const now = performance.now();
      const dt = Math.max(8, now - lastMoveTimeRef.current);
      velocityRef.current = {
        vx: Math.max(-35, Math.min(35, (stepX / dt) * 16)),
        vy: Math.max(-35, Math.min(35, (stepY / dt) * 16)),
      };
      dragStartRef.current.lastX = e.clientX;
      dragStartRef.current.lastY = e.clientY;
      lastMoveTimeRef.current = now;

      const baseW = rect.width * targetCamRef.current.zoom;
      const nextPanX = clampPanX(dragStartRef.current.panX + dx, baseW, rect.width);
      const nextPanY = clampPanY(dragStartRef.current.panY + dy, baseW, rect.height);
      targetCamRef.current = { ...targetCamRef.current, panX: nextPanX, panY: nextPanY };
      camRef.current = { ...targetCamRef.current };

      setHoveredPort(null);
      setHoveredRig(null);
      setHoveredFuel(null);
      setHoveredCoast(null);
      setHoveredWaterCheck(null);
      setHoveredFuelBuildCheck(null);
      return;
    }

    if (coastalBuildMode) {
      setHoveredPort(null);
      setHoveredRig(null);
      setHoveredFuel(null);
      setHoveredWaterCheck(null);
      setHoveredFuelBuildCheck(null);
      setHoveredCoast(findNearestCoast(mx, my, rect.width, rect.height));
      return;
    }
    setHoveredCoast(null);

    if (rigBuildMode) {
      setHoveredPort(null);
      setHoveredRig(null);
      setHoveredFuel(null);
      setHoveredFuelBuildCheck(null);
      setHoveredWaterCheck({
        lon: curGeo.lon,
        lat: curGeo.lat,
        x: mx,
        y: my,
        valid: isPointOnWater(curGeo.lon, curGeo.lat),
      });
      return;
    }
    setHoveredWaterCheck(null);

    if (fuelBuildMode) {
      setHoveredPort(null);
      setHoveredRig(null);
      setHoveredFuel(null);
      setHoveredFuelBuildCheck({
        lon: curGeo.lon,
        lat: curGeo.lat,
        x: mx,
        y: my,
        valid: isPointCoastalLand(curGeo.lon, curGeo.lat),
      });
      return;
    }
    setHoveredFuelBuildCheck(null);

    let foundPort: { port: PortCity; x: number; y: number } | null = null;
    for (const p of allPorts) {
      const pt = projectWithCam(p.lon, p.lat, rect.width, rect.height, camRef.current);
      if (Math.hypot(mx - pt.x, my - pt.y) < 13) {
        foundPort = { port: p, x: pt.x, y: pt.y };
        break;
      }
    }
    setHoveredPort(foundPort);

    if (foundPort) {
      setHoveredRig(null);
      setHoveredFuel(null);
      return;
    }

    const stationMetrics = getStationIconMetrics(camRef.current.zoom);
    const stationHitRadius = stationMetrics.showIcon ? Math.max(9, 15 * stationMetrics.scale) : 9;

    let foundRig: { rig: OilRig; x: number; y: number } | null = null;
    for (const r of allRigs) {
      const hasCompactDot =
        r.isCustom ||
        r.id === selectedPortId ||
        ships.some((s) => !s.voyage && s.currentPortId === r.id);
      if (!stationMetrics.showIcon && !hasCompactDot) continue;
      const pt = projectWithCam(r.lon, r.lat, rect.width, rect.height, camRef.current);
      if (Math.hypot(mx - pt.x, my - pt.y) < stationHitRadius) {
        foundRig = { rig: r, x: pt.x, y: pt.y };
        break;
      }
    }
    setHoveredRig(foundRig);

    if (foundRig) {
      setHoveredFuel(null);
      return;
    }

    let foundFuel: { fuel: FuelStation; x: number; y: number } | null = null;
    for (const fs of allFuelStations) {
      const hasCompactDot =
        fs.isCustom ||
        fs.id === selectedPortId ||
        ships.some((s) => !s.voyage && s.currentPortId === fs.id);
      if (!stationMetrics.showIcon && !hasCompactDot) continue;
      const pt = projectWithCam(fs.lon, fs.lat, rect.width, rect.height, camRef.current);
      if (Math.hypot(mx - pt.x, my - pt.y) < stationHitRadius) {
        foundFuel = { fuel: fs, x: pt.x, y: pt.y };
        break;
      }
    }
    setHoveredFuel(foundFuel);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      draggingRef.current = false;
      setDragging(false);
    }

    if (performance.now() - lastMoveTimeRef.current > 90) {
      velocityRef.current = { vx: 0, vy: 0 };
    }

    if (dragStartRef.current.moved) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (coastalBuildMode) {
      const snapped = findNearestCoast(mx, my, rect.width, rect.height);
      if (snapped) {
        onPickCoastPoint(snapped.lon, snapped.lat);
      }
      return;
    }

    if (rigBuildMode) {
      const geo = unprojectWithCam(mx, my, rect.width, rect.height, camRef.current);
      if (isPointOnWater(geo.lon, geo.lat)) {
        onPickWaterPoint(geo.lon, geo.lat);
      }
      return;
    }

    if (fuelBuildMode) {
      const geo = unprojectWithCam(mx, my, rect.width, rect.height, camRef.current);
      if (isPointCoastalLand(geo.lon, geo.lat)) {
        onPickFuelPoint(geo.lon, geo.lat);
      }
      return;
    }

    for (const ship of ships) {
      if (!ship.voyage) continue;
      const pos = interpolateShipPosition(ship.voyage.waypoints, ship.voyage.progress);
      const pt = projectWithCam(pos.lon, pos.lat, rect.width, rect.height, camRef.current);
      if (Math.hypot(mx - pt.x, my - pt.y) < 16) {
        onSelectShip(ship.id);
        return;
      }
    }

    for (const p of allPorts) {
      const pt = projectWithCam(p.lon, p.lat, rect.width, rect.height, camRef.current);
      if (Math.hypot(mx - pt.x, my - pt.y) < 14) {
        onSelectPort(p.id);
        return;
      }
    }

    const stationMetrics = getStationIconMetrics(camRef.current.zoom);
    const stationHitRadius = stationMetrics.showIcon ? Math.max(9, 15 * stationMetrics.scale) : 9;

    for (const r of allRigs) {
      const hasCompactDot =
        r.isCustom ||
        r.id === selectedPortId ||
        ships.some((s) => !s.voyage && s.currentPortId === r.id);
      if (!stationMetrics.showIcon && !hasCompactDot) continue;
      const pt = projectWithCam(r.lon, r.lat, rect.width, rect.height, camRef.current);
      if (Math.hypot(mx - pt.x, my - pt.y) < stationHitRadius) {
        onSelectPort(r.id);
        return;
      }
    }

    for (const fs of allFuelStations) {
      const hasCompactDot =
        fs.isCustom ||
        fs.id === selectedPortId ||
        ships.some((s) => !s.voyage && s.currentPortId === fs.id);
      if (!stationMetrics.showIcon && !hasCompactDot) continue;
      const pt = projectWithCam(fs.lon, fs.lat, rect.width, rect.height, camRef.current);
      if (Math.hypot(mx - pt.x, my - pt.y) < stationHitRadius) {
        onSelectPort(fs.id);
        return;
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (coastalBuildMode || rigBuildMode || fuelBuildMode) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    zoomAtPoint(2.1, e.clientX - rect.left, e.clientY - rect.top);
  };

  const zoomCenter = (factor: number) => {
    const container = containerRef.current;
    if (!container) return;
    zoomAtPoint(factor, container.clientWidth / 2, container.clientHeight / 2);
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[#bee2f8] select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => {
          activePointersRef.current.clear();
          pinchStateRef.current = null;
          draggingRef.current = false;
          setDragging(false);
        }}
        onPointerLeave={() => {
          if (activePointersRef.current.size === 0) {
            draggingRef.current = false;
            setDragging(false);
          }
          setHoveredPort(null);
          setHoveredRig(null);
          setHoveredFuel(null);
          setHoveredCoast(null);
          setHoveredWaterCheck(null);
          setHoveredFuelBuildCheck(null);
          setCursorCoords(null);
        }}
        onDoubleClick={handleDoubleClick}
        className={`w-full h-full block touch-none ${
          dragging
            ? 'cursor-grabbing'
            : coastalBuildMode
              ? hoveredCoast
                ? 'cursor-crosshair'
                : 'cursor-copy'
              : rigBuildMode
                ? hoveredWaterCheck?.valid
                  ? 'cursor-crosshair'
                  : 'cursor-not-allowed'
                : fuelBuildMode
                  ? hoveredFuelBuildCheck?.valid
                    ? 'cursor-crosshair'
                    : 'cursor-not-allowed'
                  : hoveredPort || hoveredRig || hoveredFuel
                    ? 'cursor-pointer'
                    : 'cursor-grab'
        }`}
      />

      {/* Google Earth Style Navigation Controls (Bottom-Left) */}
      <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 flex flex-col gap-1 bg-white/95 border border-slate-300 rounded-xl p-1 sm:p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => zoomCenter(1.45)}
          className="min-w-[42px] min-h-[42px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2.5 sm:p-2 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          title="Inzoomen (scrollwiel of dubbelklik)"
        >
          <Plus className="w-4 h-4" />
        </button>
        <div className="text-[10px] font-mono font-semibold text-center text-slate-600 py-0.5 tabular-nums border-y border-slate-200">
          {hudState.zoom.toFixed(1)}×
        </div>
        <button
          type="button"
          onClick={() => zoomCenter(1 / 1.45)}
          className="min-w-[42px] min-h-[42px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2.5 sm:p-2 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-lg sm:rounded transition-colors cursor-pointer"
          title="Uitzoomen"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleFlyToSelection}
          className="min-w-[42px] min-h-[42px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2.5 sm:p-2 text-amber-600 hover:text-amber-700 hover:bg-slate-100 rounded-lg sm:rounded transition-colors cursor-pointer"
          title="Vlieg naar geselecteerd schip of haven"
        >
          <Crosshair className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={handleResetView}
          className="min-w-[42px] min-h-[42px] sm:min-w-0 sm:min-h-0 flex items-center justify-center p-2.5 sm:p-2 text-slate-700 hover:text-slate-950 hover:bg-slate-100 rounded-lg sm:rounded transition-colors cursor-pointer"
          title="Wereldoverzicht herstellen"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Google Earth Style Scale Bar & Coordinates (Bottom-Right) */}
      <div className="pointer-events-none absolute bottom-4 right-4 hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-white/92 border border-slate-300 text-[11px] text-slate-700 shadow-sm tabular-nums">
        {cursorCoords && (
          <>
            <span className="font-mono">
              {Math.abs(cursorCoords.lat).toFixed(2)}°{cursorCoords.lat >= 0 ? 'N' : 'Z'},{' '}
              {Math.abs(cursorCoords.lon).toFixed(2)}°{cursorCoords.lon >= 0 ? 'O' : 'W'}
            </span>
            <span className="text-slate-300" aria-hidden="true">
              |
            </span>
          </>
        )}
        <span className="text-slate-500">
          Ooghoogte <strong className="font-mono text-slate-800">{hudState.altitudeKm.toLocaleString('nl-NL')} km</strong>
        </span>
        <span className="text-slate-300" aria-hidden="true">
          |
        </span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono font-semibold">{hudState.scaleKmLabel}</span>
          <div
            className="h-1.5 border-x-2 border-b-2 border-slate-700"
            style={{ width: `${hudState.scaleWidthPx}px` }}
          />
          <span className="font-mono text-slate-500">{hudState.scaleNmLabel}</span>
        </div>
      </div>

      {/* Atlas Cartouche + Map Legend + Coastal Build Toggle */}
      <div className="absolute top-2.5 left-2.5 right-2.5 sm:top-4 sm:left-4 sm:right-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 pointer-events-none">
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto overflow-x-auto no-scrollbar">
          <div
            className="hidden sm:block px-3 py-2 bg-slate-800/90 border border-slate-700 rounded-lg text-xs font-bold tracking-widest text-white shadow-sm whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            DE WERELD
          </div>
          <div
            className="flex items-center gap-1 p-1 bg-white/95 border border-slate-300 rounded-xl shadow-sm shrink-0"
            role="group"
            aria-label="Kaart centreren"
          >
            {MAP_CENTERS.map((preset) => {
              const active = mapCenter === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectMapCenter(preset.id)}
                  title={`${preset.label} in het midden zetten`}
                  className={`px-2.5 py-2 sm:py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-sky-500 text-white shadow-sm'
                      : 'text-slate-700 hover:bg-sky-50 hover:text-sky-800'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>
          <div className="hidden xl:flex items-center gap-2 px-3 py-2 bg-white/95 border border-slate-300 rounded-xl text-xs text-slate-700 shadow-sm shrink-0">
            <Compass className="w-3.5 h-3.5 text-amber-600" />
            <span>Sleep, scroll of dubbelklik</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto overflow-x-auto no-scrollbar sm:flex-wrap sm:justify-end">
          <button
            type="button"
            onClick={onToggleRigBuildMode}
            className={`px-3 py-2 rounded-xl border-b-2 text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm active:translate-y-[1px] cursor-pointer whitespace-nowrap shrink-0 ${
              rigBuildMode
                ? 'bg-emerald-500 text-slate-950 border-emerald-700'
                : 'bg-white hover:bg-amber-50 text-slate-900 border-slate-300'
            }`}
          >
            {rigBuildMode ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Annuleer</span>
              </>
            ) : (
              <>
                <img
                  src={oilRigIconUrl}
                  alt=""
                  className="w-4 h-4 object-contain"
                />
                <span className="sm:hidden">Boor</span>
                <span className="hidden sm:inline">Boorplatform</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleFuelBuildMode}
            className={`px-3 py-2 rounded-xl border-b-2 text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm active:translate-y-[1px] cursor-pointer whitespace-nowrap shrink-0 ${
              fuelBuildMode
                ? 'bg-emerald-500 text-slate-950 border-emerald-700'
                : 'bg-white hover:bg-sky-50 text-slate-900 border-slate-300'
            }`}
          >
            {fuelBuildMode ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Annuleer</span>
              </>
            ) : (
              <>
                <img
                  src="./assets/fuel_station_icon.svg"
                  alt=""
                  className="w-4 h-4 object-contain"
                />
                <span className="sm:hidden">Fuel</span>
                <span className="hidden sm:inline">Fuel Station</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleCoastalBuildMode}
            className={`px-3 sm:px-3.5 py-2 rounded-xl border-b-2 text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm active:translate-y-[1px] cursor-pointer whitespace-nowrap shrink-0 ${
              coastalBuildMode
                ? 'bg-emerald-500 text-slate-950 border-emerald-700'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950 border-amber-600'
            }`}
          >
            {coastalBuildMode ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Annuleer</span>
              </>
            ) : (
              <>
                <Anchor className="w-3.5 h-3.5" />
                <span className="sm:hidden">Kusthaven</span>
                <span className="hidden sm:inline">Kusthaven Bouwen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {coastalBuildMode && (
        <div className="pointer-events-none absolute top-24 sm:top-16 left-1/2 -translate-x-1/2 px-3.5 sm:px-4 py-2 rounded-xl bg-emerald-50/95 border border-emerald-400 text-[11px] sm:text-xs font-medium text-emerald-900 shadow-lg text-center w-[calc(100%-24px)] sm:w-auto sm:max-w-md">
          Beweeg langs een kustlijn <strong>aan water</strong> (niet langs een landgrens) tot het groene baken verschijnt en tik om daar uw eigen haven aan te leggen.
        </div>
      )}

      {rigBuildMode && (
        <div className="pointer-events-none absolute top-24 sm:top-16 left-1/2 -translate-x-1/2 px-3.5 sm:px-4 py-2 rounded-xl bg-amber-50/95 border border-amber-400 text-[11px] sm:text-xs font-medium text-amber-950 shadow-lg text-center w-[calc(100%-24px)] sm:w-auto sm:max-w-md">
          Tik op <strong>open water</strong> om uw eigen boorplatform te bouwen (€
          {OIL_RIG_BUILD_COST.toLocaleString('nl-NL')}). Niet toegestaan op land.
        </div>
      )}

      {fuelBuildMode && (
        <div className="pointer-events-none absolute top-24 sm:top-16 left-1/2 -translate-x-1/2 px-3.5 sm:px-4 py-2 rounded-xl bg-sky-50/95 border border-sky-400 text-[11px] sm:text-xs font-medium text-sky-950 shadow-lg text-center w-[calc(100%-24px)] sm:w-auto sm:max-w-md">
          Tik op het <strong>land direct aan het water</strong> om uw eigen Fuel Station te bouwen (€
          {FUEL_STATION_BUILD_COST.toLocaleString('nl-NL')}).
        </div>
      )}

      {/* Port Hover Tooltip */}
      {hoveredPort && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-2 rounded-xl bg-white/95 border border-slate-300 text-xs shadow-lg max-w-[calc(100vw-24px)] sm:max-w-xs"
          style={{
            left: Math.max(8, Math.min(hoveredPort.x + 14, (containerRef.current?.clientWidth || 600) - 240)),
            top: Math.max(12, hoveredPort.y - 55),
          }}
        >
          <div className="font-semibold text-slate-900">
            {hoveredPort.port.name}
            {hoveredPort.port.isCustom
              ? ' (Eigen Kusthaven)'
              : hoveredPort.port.isSmallPort
                ? ' (Kleine haven)'
                : `, ${hoveredPort.port.country}`}
          </div>
          {builtPorts[hoveredPort.port.id] ? (
            <div className="text-emerald-700 font-medium mt-0.5">
              Eigen Haven ({PORT_TIER_SPECS[builtPorts[hoveredPort.port.id].tier].label}) ·{' '}
              {computePortOccupancy(builtPorts[hoveredPort.port.id], ships).totalUsed}/
              {computePortOccupancy(builtPorts[hoveredPort.port.id], ships).totalBought} stations ·{' '}
              {builtPorts[hoveredPort.port.id].hasFuelStation
                ? `Tankstation €${OWNED_REFUEL_PRICE_PER_LITER.toFixed(2).replace('.', ',')}/L`
                : 'Geen tankstation-upgrade'}
            </div>
          ) : hoveredPort.port.isSmallPort ? (
            <div className="text-amber-700 mt-0.5">
              1 kraan · Langere wachttijd · Lage opbrengst · Geen tankstation
            </div>
          ) : (
            <div className="text-sky-700 mt-0.5">
              {hoveredPort.port.hasFuel
                ? `Handelshaven · Tanken mogelijk (€${MAP_REFUEL_PRICE_PER_LITER.toFixed(2).replace('.', ',')}/L)`
                : 'Handelshaven (alleen goederenruil)'}
            </div>
          )}
          <div className="text-slate-600 mt-0.5 tabular-nums">
            Havengeld: €{hoveredPort.port.portFee.toLocaleString('nl-NL')}
          </div>
        </div>
      )}

      {/* Oil Rig Hover Tooltip */}
      {hoveredRig && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-2 rounded-xl bg-white/95 border border-amber-300 text-xs shadow-lg max-w-[calc(100vw-24px)] sm:max-w-xs"
          style={{
            left: Math.max(8, Math.min(hoveredRig.x + 14, (containerRef.current?.clientWidth || 600) - 240)),
            top: Math.max(12, hoveredRig.y - 62),
          }}
        >
          <div className="flex items-center gap-1.5 font-bold text-slate-900">
            <img
              src={oilRigIconUrl}
              alt=""
              className="w-4 h-4 object-contain"
            />
            <span>
              {hoveredRig.rig.name} {hoveredRig.rig.isCustom ? '(Eigen)' : '(Publiek)'}
            </span>
          </div>
          {hoveredRig.rig.isCustom ? (
            <div className="text-amber-800 mt-1 space-y-0.5">
              <div>Brandstof: €{OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L (eigenaarsprijs)</div>
              <div>Ruwe olie inkopen (€{hoveredRig.rig.oilBuyPricePerContainer}/TEU)</div>
              <div className="text-[11px] text-slate-500">Geen voedselverkoop mogelijk</div>
            </div>
          ) : (
            (() => {
              const q = getRemainingRigFoodQuota(hoveredRig.rig.id, rigFoodTracker);
              return (
                <div className="text-slate-700 mt-1 space-y-0.5">
                  <div>Brandstof: €{MAP_REFUEL_PRICE_PER_LITER.toFixed(2)}/L (normaal)</div>
                  <div className="text-emerald-700 font-semibold">
                    Voedselmiddelen nodig: {q.remaining}/{q.max} TEU
                    {q.resetHours > 0 ? ` · reset over ${q.resetHours.toFixed(1)}u` : ''}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* Fuel Station Hover Tooltip */}
      {hoveredFuel && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-2 rounded-xl bg-white/95 border border-sky-300 text-xs shadow-lg max-w-[calc(100vw-24px)] sm:max-w-xs"
          style={{
            left: Math.max(8, Math.min(hoveredFuel.x + 14, (containerRef.current?.clientWidth || 600) - 240)),
            top: Math.max(12, hoveredFuel.y - 60),
          }}
        >
          <div className="flex items-center gap-1.5 font-bold text-slate-900">
            <img src="./assets/fuel_station_icon.svg" alt="" className="w-4 h-4 object-contain" />
            <span>
              {hoveredFuel.fuel.name} {hoveredFuel.fuel.isCustom ? '(Eigen)' : '(Publiek)'}
            </span>
          </div>
          <div className="mt-1 text-slate-700">
            {hoveredFuel.fuel.isCustom ? (
              <span className="text-emerald-700 font-semibold">
                Eigenaarsprijs tanken: €{OWNED_REFUEL_PRICE_PER_LITER.toFixed(2)}/L
              </span>
            ) : (
              <span>Normaal tanktarief: €{MAP_REFUEL_PRICE_PER_LITER.toFixed(2)}/L</span>
            )}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Klik om route hierheen in te stellen
          </div>
        </div>
      )}
    </div>
  );
}
