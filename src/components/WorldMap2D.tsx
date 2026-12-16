import React, { useEffect, useMemo, useRef, useState } from 'react';
import { feature } from 'topojson-client';
import landAtlas from 'world-atlas/land-110m.json';
import { Anchor, Compass, Maximize2, Minus, Plus, X } from 'lucide-react';
import {
  type BuiltPort,
  computePortOccupancy,
  formatEurDecimal,
  getAllPorts,
  getRefuelPricePerLiter,
  interpolateShipPosition,
  OFFSHORE_REFUEL_STATIONS,
  PartyFullState,
  PlayerShip,
  PORT_TIER_SPECS,
  PortCity,
  PortMarket,
  type RefuelStation,
  SHIP_CLASSES,
  WEATHER_LABELS,
  WeatherCell,
} from '../shared/maritime';

interface WorldMap2DProps {
  theme: 'light' | 'dark';
  ships: PlayerShip[];
  builtPorts: Record<string, BuiltPort>;
  customPorts: PortCity[];
  ownedRefuelStations: Record<string, boolean>;
  selectedShipId: string | null;
  selectedPortId: string | null;
  previewWaypoints: [number, number][] | null;
  weatherCells: WeatherCell[];
  portMarkets: PortMarket[];
  party: PartyFullState | null;
  currentUserId: string;
  activePirateShipIds: string[];
  coastalBuildMode: boolean;
  onToggleCoastalBuildMode: () => void;
  onPickCoastPoint: (lon: number, lat: number) => void;
  onSelectPort: (portId: string) => void;
  onSelectShip: (shipId: string) => void;
  onSelectRefuelStation: (stationId: string) => void;
}

interface LandPolygon {
  rings: [number, number][][];
}

export function WorldMap2D({
  theme,
  ships,
  builtPorts,
  customPorts,
  ownedRefuelStations,
  selectedShipId,
  selectedPortId,
  previewWaypoints,
  weatherCells,
  party,
  currentUserId,
  activePirateShipIds,
  coastalBuildMode,
  onToggleCoastalBuildMode,
  onPickCoastPoint,
  onSelectPort,
  onSelectShip,
  onSelectRefuelStation,
}: WorldMap2DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [zoom, setZoom] = useState(1.15);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: -20, y: 35 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean }>({
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
    moved: false,
  });

  const [hoveredPort, setHoveredPort] = useState<{ port: PortCity; x: number; y: number } | null>(null);
  const [hoveredStation, setHoveredStation] = useState<{
    station: RefuelStation;
    x: number;
    y: number;
  } | null>(null);
  const [hoveredCoast, setHoveredCoast] = useState<{
    lon: number;
    lat: number;
    x: number;
    y: number;
  } | null>(null);

  const allPorts = useMemo(() => getAllPorts(customPorts), [customPorts]);

  // Extract world land geometry once from world-atlas
  const landPolygons = useMemo<LandPolygon[]>(() => {
    const topo = landAtlas as any;
    const geo = feature(topo, topo.objects.land) as any;
    const polys: LandPolygon[] = [];
    const features = geo.type === 'FeatureCollection' ? geo.features : [geo];
    for (const f of features) {
      const geom = f.geometry;
      if (!geom) continue;
      if (geom.type === 'Polygon') {
        polys.push({ rings: geom.coordinates });
      } else if (geom.type === 'MultiPolygon') {
        for (const poly of geom.coordinates) {
          polys.push({ rings: poly });
        }
      }
    }
    return polys;
  }, []);

  // Equirectangular projection helpers
  const project = (lon: number, lat: number, width: number, height: number) => {
    const baseW = width * zoom;
    const baseH = baseW * 0.5;
    const cx = width / 2 + pan.x;
    const cy = height / 2 + pan.y;
    const x = cx + (lon / 180) * (baseW / 2);
    const y = cy - (lat / 90) * (baseH / 2);
    return { x, y };
  };

  const unproject = (mx: number, my: number, width: number, height: number) => {
    const baseW = width * zoom;
    const baseH = baseW * 0.5;
    const cx = width / 2 + pan.x;
    const cy = height / 2 + pan.y;
    const lon = ((mx - cx) / (baseW / 2)) * 180;
    const lat = -((my - cy) / (baseH / 2)) * 90;
    return { lon, lat };
  };

  const findNearestCoast = (
    mx: number,
    my: number,
    width: number,
    height: number
  ): { lon: number; lat: number; x: number; y: number } | null => {
    const cursor = unproject(mx, my, width, height);
    if (cursor.lon < -180 || cursor.lon > 180 || cursor.lat < -65 || cursor.lat > 78) {
      return null;
    }
    let bestDistPx = Infinity;
    let bestPt: { lon: number; lat: number; x: number; y: number } | null = null;
    for (const poly of landPolygons) {
      for (const ring of poly.rings) {
        for (let i = 0; i < ring.length; i++) {
          const [lon, lat] = ring[i];
          if (lat < -62 || lat > 76) continue;
          const pt = project(lon, lat, width, height);
          const dPx = Math.hypot(mx - pt.x, my - pt.y);
          if (dPx < bestDistPx) {
            bestDistPx = dPx;
            bestPt = { lon, lat, x: pt.x, y: pt.y };
          }
        }
      }
    }
    return bestPt && bestDistPx <= 42 ? bestPt : null;
  };

  const drawGeoPolyline = (
    ctx: CanvasRenderingContext2D,
    waypoints: [number, number][],
    width: number,
    height: number
  ) => {
    if (waypoints.length < 2) return;
    ctx.beginPath();
    let p0 = project(waypoints[0][0], waypoints[0][1], width, height);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < waypoints.length; i++) {
      const [lon1] = waypoints[i - 1];
      const [lon2, lat2] = waypoints[i];
      const p2 = project(lon2, lat2, width, height);
      // Split across antimeridian instead of drawing a line across the globe
      if (Math.abs(lon2 - lon1) > 180) {
        ctx.moveTo(p2.x, p2.y);
      } else {
        ctx.lineTo(p2.x, p2.y);
      }
    }
    ctx.stroke();
  };

  useEffect(() => {
    let animId = 0;
    const render = (timeMs: number) => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;

      const dpr = window.devicePixelRatio || 1;
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) return;

      if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      const isDark = theme === 'dark';

      // 1. Ocean Gradient
      const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
      if (isDark) {
        bgGrad.addColorStop(0, '#091522');
        bgGrad.addColorStop(0.5, '#0d1e2f');
        bgGrad.addColorStop(1, '#08121d');
      } else {
        bgGrad.addColorStop(0, '#dceaf5');
        bgGrad.addColorStop(0.5, '#cfe2f2');
        bgGrad.addColorStop(1, '#c3daec');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Subtle Nautical Graticule Grid
      ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.07)' : 'rgba(15, 23, 42, 0.08)';
      ctx.lineWidth = 1;
      for (let lon = -150; lon <= 150; lon += 30) {
        const top = project(lon, 85, width, height);
        const bot = project(lon, -80, width, height);
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(bot.x, bot.y);
        ctx.stroke();
      }
      for (let lat = -60; lat <= 75; lat += 30) {
        const left = project(-180, lat, width, height);
        const right = project(180, lat, width, height);
        ctx.beginPath();
        ctx.moveTo(left.x, left.y);
        ctx.lineTo(right.x, right.y);
        ctx.stroke();
      }

      // 3. Continents & Coastlines
      ctx.fillStyle = isDark ? '#1b2e28' : '#e4eadf';
      ctx.strokeStyle = isDark ? '#335247' : '#8fa698';
      ctx.lineWidth = 1;
      for (const poly of landPolygons) {
        ctx.beginPath();
        for (const ring of poly.rings) {
          for (let i = 0; i < ring.length; i++) {
            const [lon, lat] = ring[i];
            const pt = project(lon, lat, width, height);
            if (i === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.closePath();
        }
        ctx.fill('evenodd');
        ctx.stroke();
      }

      // 4. Real-Time Weather Cells
      const degPx = (width * zoom) / 360;
      for (const cell of weatherCells) {
        const pt = project(cell.lon, cell.lat, width, height);
        const r = Math.max(18, cell.radiusDeg * degPx);
        const info = WEATHER_LABELS[cell.type];

        const grad = ctx.createRadialGradient(pt.x, pt.y, r * 0.1, pt.x, pt.y, r);
        if (cell.type === 'typhoon') {
          grad.addColorStop(0, 'rgba(239, 68, 68, 0.32)');
          grad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        } else if (cell.type === 'storm') {
          grad.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
          grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        } else if (cell.type === 'tailwind') {
          grad.addColorStop(0, 'rgba(16, 185, 129, 0.2)');
          grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        } else {
          grad.addColorStop(0, 'rgba(148, 163, 184, 0.22)');
          grad.addColorStop(1, 'rgba(148, 163, 184, 0)');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();

        // Subtle animated storm swirl arc
        if (cell.type === 'storm' || cell.type === 'typhoon') {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate((timeMs / 2400) * (cell.type === 'typhoon' ? 1.8 : 1));
          ctx.strokeStyle = cell.type === 'typhoon' ? 'rgba(239,68,68,0.45)' : 'rgba(245,158,11,0.35)';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.48, 0, Math.PI * 0.85);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.48, Math.PI, Math.PI * 1.85);
          ctx.stroke();
          ctx.restore();
        }

        if (zoom >= 1.0) {
          ctx.fillStyle = info.color;
          ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(info.label, pt.x, pt.y - r * 0.45);
        }
      }

      // 5. Planned Route Preview (dashed amber)
      if (previewWaypoints && previewWaypoints.length >= 2) {
        ctx.save();
        ctx.strokeStyle = isDark ? 'rgba(245, 158, 11, 0.85)' : 'rgba(217, 119, 6, 0.92)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -(timeMs / 75);
        drawGeoPolyline(ctx, previewWaypoints, width, height);
        ctx.restore();
      }

      // 6. Active Ship Routes & Refuel Diversions
      for (const ship of ships) {
        if (ship.refuelDivert) {
          ctx.save();
          ctx.strokeStyle = isDark ? 'rgba(16, 185, 129, 0.85)' : 'rgba(5, 150, 105, 0.9)';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          drawGeoPolyline(
            ctx,
            [
              [ship.refuelDivert.fromLon, ship.refuelDivert.fromLat],
              [ship.refuelDivert.toLon, ship.refuelDivert.toLat],
            ],
            width,
            height
          );
          ctx.restore();
        }
        if (!ship.voyage) continue;
        const isSelected = ship.id === selectedShipId;
        ctx.save();
        ctx.strokeStyle = isSelected
          ? isDark
            ? 'rgba(56, 189, 248, 0.9)'
            : 'rgba(2, 132, 199, 0.92)'
          : isDark
            ? 'rgba(56, 189, 248, 0.35)'
            : 'rgba(2, 132, 199, 0.42)';
        ctx.lineWidth = isSelected ? 2 : 1.2;
        ctx.setLineDash([4, 4]);
        drawGeoPolyline(ctx, ship.voyage.waypoints, width, height);
        ctx.restore();
      }

      // 6b. Offshore Sea-Lane Refuel Stations
      for (const st of OFFSHORE_REFUEL_STATIONS) {
        const pt = project(st.lon, st.lat, width, height);
        const isOwned = Boolean(ownedRefuelStations[st.id]);
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = isOwned ? '#10B981' : '#0284C7';
        ctx.strokeStyle = isDark ? '#09131d' : '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.fillRect(-4, -4, 8, 8);
        ctx.strokeRect(-4, -4, 8, 8);
        ctx.restore();

        if (zoom >= 1.1) {
          ctx.font = '500 9.5px "Plus Jakarta Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = isOwned
            ? isDark
              ? '#6EE7B7'
              : '#047857'
            : isDark
              ? '#7DD3FC'
              : '#0369A1';
          ctx.fillText(isOwned ? 'Tank (€0,60)' : 'Tank (€3)', pt.x, pt.y + 14);
        }
      }

      // 7. World Ports & Custom Coastal Ports (Own vs Stadshaven)
      for (const port of allPorts) {
        const pt = project(port.lon, port.lat, width, height);
        const isSelected = port.id === selectedPortId;
        const built = builtPorts[port.id];
        const occ = built ? computePortOccupancy(built, ships) : null;
        const dockedCount = ships.filter((s) => !s.voyage && s.currentPortId === port.id).length;

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 12, 0, Math.PI * 2);
          ctx.fillStyle = isDark ? 'rgba(245, 158, 11, 0.24)' : 'rgba(217, 119, 6, 0.24)';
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
          ctx.strokeStyle = port.isCustom ? '#FEF08A' : isDark ? '#09131d' : '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.stroke();
        } else {
          // Open municipal city port (Stadshaven)
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, isSelected ? 4.8 : 3.8, 0, Math.PI * 2);
          ctx.fillStyle = isDark ? '#334155' : '#ffffff';
          ctx.fill();
          ctx.strokeStyle = port.pirateRiskZone
            ? isDark
              ? '#FB7185'
              : '#E11D48'
            : isDark
              ? '#94A3B8'
              : '#475569';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        // Port name label
        ctx.font = built
          ? '600 10.5px "Plus Jakarta Sans", sans-serif'
          : '400 10px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'left';
        const tierTag = built
          ? ` [${PORT_TIER_SPECS[built.tier].shortBadge} ${occ?.totalUsed}/${occ?.totalBought}]`
          : '';
        const shipTag = dockedCount > 0 ? ` · ${dockedCount}s` : '';
        const labelText = `${port.name}${tierTag}${shipTag}`;
        ctx.fillStyle = isDark ? 'rgba(9, 19, 29, 0.82)' : 'rgba(255, 255, 255, 0.9)';
        const textW = ctx.measureText(labelText).width;
        ctx.fillRect(pt.x + 7, pt.y - 8, textW + 6, 14);
        ctx.fillStyle = isSelected
          ? isDark
            ? '#FCD34D'
            : '#B45309'
          : built
            ? isDark
              ? '#F1F5F9'
              : '#0F172A'
            : isDark
              ? '#94A3B8'
              : '#475569';
        ctx.fillText(labelText, pt.x + 10, pt.y + 2);
      }

      // 7b. Coastal build mode preview pin
      if (coastalBuildMode && hoveredCoast) {
        const pt = project(hoveredCoast.lon, hoveredCoast.lat, width, height);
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
        ctx.fillStyle = isDark ? '#6EE7B7' : '#047857';
        ctx.fillText('Klik om hier Kusthaven te bouwen', pt.x, pt.y - 16);
        ctx.restore();
      }

      // 8. Party Rival Ships (if in multiplayer party)
      if (party) {
        for (const member of party.members) {
          if (member.userId === currentUserId) continue;
          for (const rShip of member.ships) {
            if (!rShip.inVoyage) continue;
            const pt = project(rShip.lon, rShip.lat, width, height);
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

            ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
            ctx.fillStyle = member.color;
            ctx.textAlign = 'center';
            ctx.fillText(`${member.username}: ${rShip.name}`, pt.x, pt.y + 16);
          }
        }
      }

      // 9. Player Ships at Sea (voyage or refuelDivert)
      for (const ship of ships) {
        if (!ship.voyage && !ship.refuelDivert) continue;
        const pos = ship.refuelDivert
          ? interpolateShipPosition(
              [
                [ship.refuelDivert.fromLon, ship.refuelDivert.fromLat],
                [ship.refuelDivert.toLon, ship.refuelDivert.toLat],
              ],
              ship.refuelDivert.progress
            )
          : interpolateShipPosition(ship.voyage!.waypoints, ship.voyage!.progress);
        const pt = project(pos.lon, pos.lat, width, height);
        const isSelected = ship.id === selectedShipId;
        const hasPirateAlert = activePirateShipIds.includes(ship.id);
        const spec = SHIP_CLASSES[ship.classId];

        if (hasPirateAlert) {
          const pulse = 10 + Math.sin(timeMs / 160) * 4;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pulse, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (ship.refuelDivert) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
          ctx.lineWidth = 1.8;
          ctx.stroke();
        } else if (isSelected) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 12, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Draw crisp vessel hull chevron
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate((pos.headingDeg * Math.PI) / 180);
        ctx.fillStyle = hasPirateAlert ? '#EF4444' : ship.refuelDivert ? '#10B981' : spec.color;
        ctx.strokeStyle = isDark ? '#09131d' : '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, -9);
        ctx.lineTo(6, 7);
        ctx.lineTo(0, 4);
        ctx.lineTo(-6, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();

        // Ship badge label
        ctx.font = '600 10.5px "Plus Jakarta Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = hasPirateAlert
          ? isDark
            ? '#FCA5A5'
            : '#B91C1C'
          : ship.refuelDivert
            ? isDark
              ? '#6EE7B7'
              : '#047857'
            : isDark
              ? '#F8FAFC'
              : '#0F172A';
        const badgeText = ship.refuelDivert
          ? `${ship.name} (Bijtanken ${Math.round(ship.refuelDivert.progress * 100)}%)`
          : `${ship.name} (${Math.round(ship.voyage!.progress * 100)}%)`;
        ctx.fillText(badgeText, pt.x, pt.y - 13);
      }

      ctx.restore();
      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [
    theme,
    landPolygons,
    zoom,
    pan,
    ships,
    builtPorts,
    allPorts,
    ownedRefuelStations,
    selectedShipId,
    selectedPortId,
    previewWaypoints,
    weatherCells,
    party,
    currentUserId,
    activePirateShipIds,
    coastalBuildMode,
    hoveredCoast,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (dragging) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 4) {
        dragStartRef.current.moved = true;
      }
      setPan({
        x: dragStartRef.current.panX + dx,
        y: dragStartRef.current.panY + dy,
      });
      setHoveredPort(null);
      setHoveredStation(null);
      setHoveredCoast(null);
      return;
    }

    if (coastalBuildMode) {
      setHoveredPort(null);
      setHoveredStation(null);
      setHoveredCoast(findNearestCoast(mx, my, rect.width, rect.height));
      return;
    }
    setHoveredCoast(null);

    // Check port hover
    let foundPort: { port: PortCity; x: number; y: number } | null = null;
    for (const p of allPorts) {
      const pt = project(p.lon, p.lat, rect.width, rect.height);
      if (Math.hypot(mx - pt.x, my - pt.y) < 13) {
        foundPort = { port: p, x: pt.x, y: pt.y };
        break;
      }
    }
    setHoveredPort(foundPort);

    if (!foundPort) {
      let foundSt: { station: RefuelStation; x: number; y: number } | null = null;
      for (const st of OFFSHORE_REFUEL_STATIONS) {
        const pt = project(st.lon, st.lat, rect.width, rect.height);
        if (Math.hypot(mx - pt.x, my - pt.y) < 13) {
          foundSt = { station: st, x: pt.x, y: pt.y };
          break;
        }
      }
      setHoveredStation(foundSt);
    } else {
      setHoveredStation(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setDragging(false);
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

    // Prioritize clicking ships at sea
    for (const ship of ships) {
      if (!ship.voyage && !ship.refuelDivert) continue;
      const pos = ship.refuelDivert
        ? interpolateShipPosition(
            [
              [ship.refuelDivert.fromLon, ship.refuelDivert.fromLat],
              [ship.refuelDivert.toLon, ship.refuelDivert.toLat],
            ],
            ship.refuelDivert.progress
          )
        : interpolateShipPosition(ship.voyage!.waypoints, ship.voyage!.progress);
      const pt = project(pos.lon, pos.lat, rect.width, rect.height);
      if (Math.hypot(mx - pt.x, my - pt.y) < 16) {
        onSelectShip(ship.id);
        return;
      }
    }

    // Check clicking ports
    for (const p of allPorts) {
      const pt = project(p.lon, p.lat, rect.width, rect.height);
      if (Math.hypot(mx - pt.x, my - pt.y) < 14) {
        onSelectPort(p.id);
        return;
      }
    }

    // Check clicking offshore refuel stations
    for (const st of OFFSHORE_REFUEL_STATIONS) {
      const pt = project(st.lon, st.lat, rect.width, rect.height);
      if (Math.hypot(mx - pt.x, my - pt.y) < 14) {
        onSelectRefuelStation(st.id);
        return;
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1.12 : 0.89;
    setZoom((z) => Math.max(0.85, Math.min(4.2, Number((z * delta).toFixed(2)))));
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[#dbeaf5] dark:bg-[#091522] select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setDragging(false);
          setHoveredPort(null);
          setHoveredStation(null);
          setHoveredCoast(null);
        }}
        onWheel={handleWheel}
        className={`w-full h-full block ${
          dragging
            ? 'cursor-grabbing'
            : coastalBuildMode
              ? hoveredCoast
                ? 'cursor-crosshair'
                : 'cursor-copy'
              : hoveredPort || hoveredStation
                ? 'cursor-pointer'
                : 'cursor-grab'
        }`}
      />

      {/* Map Controls */}
      <div className="absolute bottom-4 left-4 flex flex-col gap-1.5 bg-white/95 dark:bg-[#0f1c29]/90 border border-slate-300 dark:border-slate-700/80 rounded-lg p-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(4.2, Number((z * 1.2).toFixed(2))))}
          className="p-2 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors cursor-pointer"
          title="Inzoomen"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.85, Number((z * 0.83).toFixed(2))))}
          className="p-2 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors cursor-pointer"
          title="Uitzoomen"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1.15);
            setPan({ x: -20, y: 35 });
          }}
          className="p-2 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors cursor-pointer"
          title="Wereldoverzicht herstellen"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Map Legend + Coastal Build Toggle */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-3 pointer-events-none">
        <div className="hidden sm:flex items-center gap-4 px-3.5 py-2 bg-white/95 dark:bg-[#0f1c29]/90 border border-slate-300 dark:border-slate-700/80 rounded-lg text-xs text-slate-700 dark:text-slate-300 pointer-events-auto shadow-sm">
          <span className="flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>Sleep om te navigeren</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>Ruit = Refuel Station (€3/L · €0,60/L eigen)</span>
          <span aria-hidden="true">·</span>
          <span>Grijs/Wit = Stadshaven · Goud/Groen = Eigen</span>
        </div>

        <button
          type="button"
          onClick={onToggleCoastalBuildMode}
          className={`pointer-events-auto px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-colors shadow-sm cursor-pointer ${
            coastalBuildMode
              ? 'bg-emerald-500 text-slate-950 border-emerald-500 dark:border-emerald-400'
              : 'bg-white/95 dark:bg-[#0f1c29]/95 hover:bg-slate-100 dark:hover:bg-slate-800 text-amber-700 dark:text-amber-300 border-slate-300 dark:border-slate-700'
          }`}
        >
          {coastalBuildMode ? (
            <>
              <X className="w-3.5 h-3.5" />
              <span>Kustplaatsing Annuleren</span>
            </>
          ) : (
            <>
              <Anchor className="w-3.5 h-3.5" />
              <span>Kusthaven Bouwen</span>
            </>
          )}
        </button>
      </div>

      {coastalBuildMode && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 px-4 py-2 rounded-lg bg-emerald-50/95 dark:bg-emerald-950/95 border border-emerald-400 dark:border-emerald-500/80 text-xs text-emerald-900 dark:text-emerald-100 shadow-lg text-center max-w-md">
          Beweeg langs een kustlijn tot het groene baken verschijnt en klik om daar uw eigen haven aan te leggen.
        </div>
      )}

      {/* Port Hover Tooltip */}
      {hoveredPort && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-2 rounded-lg bg-white/95 dark:bg-[#0f1c29]/95 border border-slate-300 dark:border-slate-700 text-xs shadow-lg max-w-xs"
          style={{
            left: Math.min(hoveredPort.x + 14, (containerRef.current?.clientWidth || 600) - 260),
            top: Math.max(12, hoveredPort.y - 55),
          }}
        >
          <div className="font-semibold text-slate-900 dark:text-white">
            {hoveredPort.port.name}
            {hoveredPort.port.isCustom ? ' (Eigen Kusthaven)' : `, ${hoveredPort.port.country}`}
          </div>
          {builtPorts[hoveredPort.port.id] ? (
            <div className="text-emerald-700 dark:text-emerald-400 font-medium mt-0.5">
              Eigen Haven ({PORT_TIER_SPECS[builtPorts[hoveredPort.port.id].tier].label}) ·{' '}
              {computePortOccupancy(builtPorts[hoveredPort.port.id], ships).totalUsed}/
              {computePortOccupancy(builtPorts[hoveredPort.port.id], ships).totalBought} stations · Goedkoop laden/lossen
            </div>
          ) : (
            <div className="text-sky-700 dark:text-sky-300 mt-0.5">
              Publieke Stadshaven (direct bevaarbaar · hogere inlaad-/ontlaadkosten)
            </div>
          )}
          <div className="text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
            Brandstof:{' '}
            <span
              className={`font-mono ${
                ownedRefuelStations[hoveredPort.port.id]
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {formatEurDecimal(
                getRefuelPricePerLiter(hoveredPort.port.id, ownedRefuelStations)
              )}
              /L {ownedRefuelStations[hoveredPort.port.id] ? '(Eigen)' : '(Map)'}
            </span>{' '}
            · Havengeld: €{hoveredPort.port.portFee.toLocaleString('nl-NL')}
          </div>
          {hoveredPort.port.pirateRiskZone && (
            <div className="text-rose-600 dark:text-rose-400 font-medium mt-0.5">
              Verhoogd piratenrisico in regio
            </div>
          )}
        </div>
      )}

      {/* Offshore Refuel Station Tooltip */}
      {hoveredStation && !hoveredPort && (
        <div
          className="pointer-events-none absolute z-20 px-3 py-2 rounded-lg bg-white/95 dark:bg-[#0f1c29]/95 border border-slate-300 dark:border-slate-700 text-xs shadow-lg max-w-xs"
          style={{
            left: Math.min(hoveredStation.x + 14, (containerRef.current?.clientWidth || 600) - 250),
            top: Math.max(12, hoveredStation.y - 45),
          }}
        >
          <div className="font-semibold text-slate-900 dark:text-white">
            {hoveredStation.station.name}
          </div>
          <div className="text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
            Tarief:{' '}
            <span
              className={`font-mono font-semibold ${
                ownedRefuelStations[hoveredStation.station.id]
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {formatEurDecimal(
                getRefuelPricePerLiter(hoveredStation.station.id, ownedRefuelStations)
              )}
              /L{' '}
              {ownedRefuelStations[hoveredStation.station.id]
                ? '(Eigen · 20%)'
                : '(Map · €3,00/L)'}
            </span>
          </div>
          {!ownedRefuelStations[hoveredStation.station.id] && (
            <div className="text-[11px] text-sky-700 dark:text-sky-300 mt-0.5">
              Klik om eigen refuel station te kopen
            </div>
          )}
        </div>
      )}
    </div>
  );
}
