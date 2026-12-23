import { feature, merge } from 'topojson-client';
import countries50m from 'world-atlas/countries-50m.json';

interface LandPolygon {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  rings: [number, number][][];
}

export interface CoastlineRing {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  ring: [number, number][];
}

function unwrapRing(ring: [number, number][]): [number, number][] {
  if (ring.length === 0) return ring;
  const out: [number, number][] = [[ring[0][0], ring[0][1]]];
  let prevLon = ring[0][0];
  for (let i = 1; i < ring.length; i++) {
    let lon = ring[i][0];
    while (lon - prevLon > 180) lon -= 360;
    while (lon - prevLon < -180) lon += 360;
    out.push([lon, ring[i][1]]);
    prevLon = lon;
  }
  return out;
}

function pointInRing(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

let cachedLandPolygons: LandPolygon[] | null = null;

function getLandPolygons(): LandPolygon[] {
  if (cachedLandPolygons) return cachedLandPolygons;
  const geo = feature(countries50m as any, (countries50m as any).objects.countries) as any;
  const features = geo.type === 'FeatureCollection' ? geo.features : [geo];
  const polygons: LandPolygon[] = [];

  for (const f of features) {
    const id = String(f.id ?? f.properties?.name ?? '');
    const name = String(f.properties?.name ?? id);
    if (id === '010' || name === 'Antarctica') continue;
    const geom = f.geometry;
    if (!geom) continue;
    const polyCoords: [number, number][][][] =
      geom.type === 'Polygon'
        ? [geom.coordinates]
        : geom.type === 'MultiPolygon'
          ? geom.coordinates
          : [];

    for (const poly of polyCoords) {
      const rings: [number, number][][] = [];
      let minLon = Infinity;
      let maxLon = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;

      for (const rawRing of poly) {
        if (!rawRing || rawRing.length < 3) continue;
        const ring = unwrapRing(rawRing);
        rings.push(ring);
        if (rings.length === 1) {
          for (const [lon, lat] of ring) {
            if (lon < minLon) minLon = lon;
            if (lon > maxLon) maxLon = lon;
            if (lat < minLat) minLat = lat;
            if (lat > maxLat) maxLat = lat;
          }
        }
      }
      if (rings.length > 0 && Number.isFinite(minLon)) {
        polygons.push({ minLon, maxLon, minLat, maxLat, rings });
      }
    }
  }

  cachedLandPolygons = polygons;
  return polygons;
}

export function isPointOnLand(lon: number, lat: number): boolean {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return true;
  const polys = getLandPolygons();
  // Check shifted longitudes (-360, 0, +360) for polygons unwrapped across the antimeridian
  for (const poly of polys) {
    if (lat < poly.minLat || lat > poly.maxLat) continue;
    for (const shift of [0, -360, 360]) {
      const testLon = lon + shift;
      if (testLon < poly.minLon || testLon > poly.maxLon) continue;
      if (!pointInRing(testLon, lat, poly.rings[0])) continue;
      // Exclude interior holes (lakes/inland seas)
      let inHole = false;
      for (let h = 1; h < poly.rings.length; h++) {
        if (pointInRing(testLon, lat, poly.rings[h])) {
          inHole = true;
          break;
        }
      }
      if (!inHole) return true;
    }
  }
  return false;
}

export function isPointOnWater(lon: number, lat: number): boolean {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  if (lat < -65 || lat > 78 || lon < -180 || lon > 180) return false;
  return !isPointOnLand(lon, lat);
}

function sampleOffsets(lon: number, lat: number, radiusDeg: number): [number, number][] {
  const dirs = 8;
  const pts: [number, number][] = [];
  for (let i = 0; i < dirs; i++) {
    const a = (i * Math.PI * 2) / dirs;
    let nLon = lon + Math.cos(a) * radiusDeg;
    if (nLon > 180) nLon -= 360;
    if (nLon < -180) nLon += 360;
    const nLat = Math.max(-65, Math.min(78, lat + Math.sin(a) * radiusDeg));
    pts.push([nLon, nLat]);
  }
  return pts;
}

/**
 * Controleert of een punt op land ligt (of direct op de kustlijn) en contact maakt met water.
 * Alleen geschikt voor kustgebouwen zoals brandstofstations.
 */
export function isPointCoastalLand(lon: number, lat: number): boolean {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  if (lat < -65 || lat > 78 || lon < -180 || lon > 180) return false;

  // 1. Moet op land liggen (met hele kleine 0.08° marge voor exacte kustlijn-vertices)
  const directLand = isPointOnLand(lon, lat);
  const nearLand =
    directLand || sampleOffsets(lon, lat, 0.08).some(([x, y]) => isPointOnLand(x, y));
  if (!nearLand) return false;

  // 2. Moet direct contact hebben met water (binnen ~0.35° rond het punt)
  const nearWater =
    !directLand ||
    sampleOffsets(lon, lat, 0.16).some(([x, y]) => !isPointOnLand(x, y)) ||
    sampleOffsets(lon, lat, 0.35).some(([x, y]) => !isPointOnLand(x, y));

  return nearLand && nearWater;
}

let cachedOceanCoastRings: CoastlineRing[] | null = null;

/**
 * Geeft alleen de echte buitenste kustlijnen terug waar land direct grenst aan zee/oceaan.
 * Gedeelde landgrenzen tussen landen (zoals NL-DE of FR-BE) worden door TopoJSON merge verwijderd,
 * en afgesloten binnenzeeën (zoals de Kaspische Zee) vallen buiten de buitenste ringen.
 */
export function getOceanCoastlineRings(): CoastlineRing[] {
  if (cachedOceanCoastRings) return cachedOceanCoastRings;

  const topo = countries50m as any;
  const geoms = (topo.objects?.countries?.geometries || []).filter((g: any) => {
    const id = String(g.id ?? g.properties?.name ?? '');
    const name = String(g.properties?.name ?? id);
    return id !== '010' && name !== 'Antarctica';
  });

  const merged = merge(topo, geoms) as any;
  const out: CoastlineRing[] = [];
  const polys: [number, number][][][] = merged?.coordinates || [];

  for (const poly of polys) {
    const rawOuter = poly?.[0];
    if (!rawOuter || rawOuter.length < 3) continue;
    const ring = unwrapRing(rawOuter);
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of ring) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    if (Number.isFinite(minLon)) {
      out.push({ minLon, maxLon, minLat, maxLat, ring });
    }
  }

  cachedOceanCoastRings = out;
  return out;
}

function pointToSegmentDistDeg(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cosLat: number
): number {
  const dx = (bx - ax) * cosLat;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return Math.hypot((px - ax) * cosLat, py - ay);
  }
  const t = Math.max(0, Math.min(1, (((px - ax) * cosLat) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + (bx - ax) * t;
  const projY = ay + (by - ay) * t;
  return Math.hypot((px - projX) * cosLat, py - projY);
}

/**
 * Controleert of een punt op een echte land-water kustlijn ligt (dus aan zee/oceaan,
 * en NIET op een binnenlandse grens tussen twee landen).
 */
export function isPointOnOceanCoastline(lon: number, lat: number, maxDistDeg = 0.25): boolean {
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  if (lat < -65 || lat > 78 || lon < -180 || lon > 180) return false;

  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const lonPad = maxDistDeg / cosLat;
  const rings = getOceanCoastlineRings();

  let onCoast = false;
  for (const cr of rings) {
    if (lat < cr.minLat - maxDistDeg || lat > cr.maxLat + maxDistDeg) continue;
    for (const shift of [0, -360, 360]) {
      const testLon = lon + shift;
      if (testLon < cr.minLon - lonPad || testLon > cr.maxLon + lonPad) continue;
      const r = cr.ring;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const d = pointToSegmentDistDeg(testLon, lat, r[j][0], r[j][1], r[i][0], r[i][1], cosLat);
        if (d <= maxDistDeg) {
          onCoast = true;
          break;
        }
      }
      if (onCoast) break;
    }
    if (onCoast) break;
  }

  if (!onCoast) return false;

  // Extra garantie: aan de andere kant moet daadwerkelijk water liggen (geen smal stukje tussen twee landen)
  if (!isPointOnLand(lon, lat)) return true;
  return (
    sampleOffsets(lon, lat, 0.12).some(([x, y]) => isPointOnWater(x, y)) ||
    sampleOffsets(lon, lat, 0.28).some(([x, y]) => isPointOnWater(x, y))
  );
}

function collectScanlineIntersections(ring: [number, number][], lat: number, out: number[]) {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i][1];
    const yj = ring[j][1];
    if ((yi > lat) !== (yj > lat)) {
      const xi = ring[i][0];
      const xj = ring[j][0];
      out.push(xi + ((lat - yi) * (xj - xi)) / (yj - yi));
    }
  }
}

/**
 * Rasteriseert een wereldwijd land/water-grid exact vanaf countries-50m.json via scanline-fill.
 * Retourneert Uint8Array waar 1 = water en 0 = land.
 */
export function rasterizeWaterGrid(
  cols: number,
  rows: number,
  lonMin: number,
  latMin: number,
  stepDeg: number
): Uint8Array {
  const water = new Uint8Array(cols * rows);
  water.fill(1);
  const polys = getLandPolygons();
  const outerXs: number[] = [];
  const holeXs: number[] = [];
  const rowLand = new Uint8Array(cols);

  for (let r = 0; r < rows; r++) {
    const lat = latMin + (r + 0.5) * stepDeg;
    if (lat < -65 || lat > 78) {
      for (let c = 0; c < cols; c++) water[r * cols + c] = 0;
      continue;
    }

    rowLand.fill(0);

    for (let p = 0; p < polys.length; p++) {
      const poly = polys[p];
      if (lat < poly.minLat || lat > poly.maxLat) continue;

      outerXs.length = 0;
      collectScanlineIntersections(poly.rings[0], lat, outerXs);
      if (outerXs.length < 2) continue;
      outerXs.sort((a, b) => a - b);

      const hasHoles = poly.rings.length > 1;
      if (hasHoles) {
        holeXs.length = 0;
        for (let h = 1; h < poly.rings.length; h++) {
          collectScanlineIntersections(poly.rings[h], lat, holeXs);
        }
        if (holeXs.length >= 2) holeXs.sort((a, b) => a - b);
      }

      for (const shift of [0, -360, 360]) {
        const sMin = poly.minLon + shift;
        const sMax = poly.maxLon + shift;
        if (sMax < lonMin || sMin > lonMin + cols * stepDeg) continue;

        for (let k = 0; k + 1 < outerXs.length; k += 2) {
          const xStart = outerXs[k] + shift;
          const xEnd = outerXs[k + 1] + shift;
          const cStart = Math.max(0, Math.ceil((xStart - lonMin) / stepDeg - 0.5));
          const cEnd = Math.min(cols - 1, Math.floor((xEnd - lonMin) / stepDeg - 0.5));
          for (let c = cStart; c <= cEnd; c++) {
            if (hasHoles && holeXs.length >= 2) {
              const lonUnshifted = lonMin + (c + 0.5) * stepDeg - shift;
              let insideHole = false;
              for (let hk = 0; hk + 1 < holeXs.length; hk += 2) {
                if (lonUnshifted >= holeXs[hk] && lonUnshifted <= holeXs[hk + 1]) {
                  insideHole = true;
                  break;
                }
              }
              if (insideHole) continue;
            }
            rowLand[c] = 1;
          }
        }
      }
    }

    const rowOffset = r * cols;
    for (let c = 0; c < cols; c++) {
      if (rowLand[c]) water[rowOffset + c] = 0;
    }
  }

  return water;
}



