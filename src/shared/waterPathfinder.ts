import { isPointOnWater, rasterizeWaterGrid } from '../data/worldWaterCheck.ts';

const STEP_DEG = 0.5;
const LON_MIN = -180;
const LAT_MIN = -64;
const COLS = 360 / STEP_DEG; // 720
const ROWS = 288; // covers -64..+80
const TOTAL = COLS * ROWS;

// Exacte smalle kanalen & zeestraten (4-connected ingeslepen in het 0.5° grid)
const GRID_CANAL_PATHS: [number, number][][] = [
  // Suezkanaal -> Golf van Suez -> Rode Zee
  [
    [32.35, 31.4],
    [32.35, 30.8],
    [32.42, 30.25],
    [32.55, 29.75],
    [32.85, 29.15],
    [33.25, 28.5],
    [33.65, 27.85],
    [34.1, 27.2],
  ],
  // Bab-el-Mandeb -> Golf van Aden
  [
    [42.2, 14.5],
    [42.6, 13.7],
    [43.0, 13.0],
    [43.4, 12.55],
    [43.8, 12.25],
    [44.5, 12.15],
  ],
  // Strait of Juan de Fuca -> Vancouver
  [
    [-125.2, 48.55],
    [-124.3, 48.35],
    [-123.5, 48.25],
    [-123.2, 48.55],
    [-123.25, 49.15],
  ],
  // Panamakanaal
  [
    [-79.92, 9.48],
    [-79.82, 9.3],
    [-79.7, 9.1],
    [-79.55, 8.85],
    [-79.45, 8.5],
  ],
  // Straat van Gibraltar
  [
    [-6.2, 35.95],
    [-5.55, 35.96],
    [-4.9, 36.02],
  ],
  // Nauw van Calais (Dover)
  [
    [1.1, 50.8],
    [1.45, 51.02],
    [1.85, 51.28],
  ],
  // Bosporus
  [
    [28.85, 40.95],
    [29.05, 41.15],
    [29.2, 41.32],
  ],
  // Straat van Hormuz
  [
    [56.1, 26.45],
    [56.55, 26.5],
    [57.0, 26.25],
  ],
  // Straat Malakka -> Singapore
  [
    [100.2, 3.6],
    [100.9, 2.95],
    [101.6, 2.35],
    [102.3, 1.85],
    [103.1, 1.35],
    [103.65, 1.15],
    [104.25, 1.32],
  ],
  // Straat van Sunda
  [
    [105.45, -6.15],
    [105.8, -5.9],
    [106.15, -5.7],
  ],
  // Elbe -> Hamburg
  [
    [8.0, 53.9],
    [8.6, 53.9],
  ],
  // Theems -> Londen
  [
    [1.4, 51.52],
    [0.5, 51.48],
  ],
  // La Plata -> Buenos Aires
  [
    [-57.4, -35.05],
    [-58.2, -34.6],
  ],
];

// Alleen de extreem smalle echte landdoorsteken waar 50m-kustlijnen soms 0.05°–0.25° sluiten
const STRICT_CANAL_BUFFERS: { points: [number, number][]; radiusDeg: number }[] = [
  {
    points: [
      [32.3, 31.35],
      [32.35, 30.8],
      [32.42, 30.3],
      [32.55, 29.85],
    ],
    radiusDeg: 0.22,
  },
  {
    points: [
      [-79.92, 9.48],
      [-79.82, 9.3],
      [-79.7, 9.1],
      [-79.55, 8.85],
    ],
    radiusDeg: 0.22,
  },
  {
    points: [
      [-5.95, 35.95],
      [-5.55, 35.96],
      [-5.15, 36.0],
    ],
    radiusDeg: 0.18,
  },
  {
    points: [
      [1.2, 50.86],
      [1.45, 51.02],
      [1.75, 51.22],
    ],
    radiusDeg: 0.2,
  },
  {
    points: [
      [28.88, 40.98],
      [29.05, 41.15],
      [29.18, 41.28],
    ],
    radiusDeg: 0.18,
  },
  {
    points: [
      [42.9, 13.15],
      [43.4, 12.55],
      [43.9, 12.25],
    ],
    radiusDeg: 0.22,
  },
  {
    points: [
      [-124.8, 48.48],
      [-124.0, 48.3],
      [-123.25, 48.32],
    ],
    radiusDeg: 0.2,
  },
  {
    points: [
      [102.95, 1.45],
      [103.45, 1.2],
      [104.0, 1.25],
    ],
    radiusDeg: 0.22,
  },
  {
    points: [
      [105.55, -6.08],
      [105.8, -5.9],
      [106.05, -5.78],
    ],
    radiusDeg: 0.18,
  },
];

function wrapLon(lon: number): number {
  let x = lon;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

function deltaLonShortest(lon1: number, lon2: number): number {
  let d = lon2 - lon1;
  while (d > 180) d -= 360;
  while (d < -180) d += 360;
  return d;
}

function haversineNmFast(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = deltaLonShortest(lon1, lon2) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 3440.065 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a))));
}

function pointToSegDistDeg(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = deltaLonShortest(ax, bx);
  const dy = by - ay;
  const lx = deltaLonShortest(ax, px);
  const ly = py - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-10) return Math.hypot(lx, ly);
  const t = Math.max(0, Math.min(1, (lx * dx + ly * dy) / lenSq));
  return Math.hypot(lx - dx * t, ly - dy * t);
}

function isInStrictCanalBuffer(lon: number, lat: number): boolean {
  for (const buf of STRICT_CANAL_BUFFERS) {
    const pts = buf.points;
    for (let i = 0; i < pts.length - 1; i++) {
      if (pointToSegDistDeg(lon, lat, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]) <= buf.radiusDeg) {
        return true;
      }
    }
  }
  return false;
}

export function isNavigableWater(lon: number, lat: number): boolean {
  if (lat < LAT_MIN || lat > 78) return false;
  const wLon = wrapLon(lon);
  if (isPointOnWater(wLon, lat)) return true;
  return isInStrictCanalBuffer(wLon, lat);
}

interface MarineGrid {
  water: Uint8Array;
  coastPenalty: Float32Array;
}

let cachedGrid: MarineGrid | null = null;

function cellLon(col: number): number {
  return LON_MIN + (col + 0.5) * STEP_DEG;
}

function cellLat(row: number): number {
  return LAT_MIN + (row + 0.5) * STEP_DEG;
}

function lonToCol(lon: number): number {
  const w = wrapLon(lon);
  return Math.max(0, Math.min(COLS - 1, Math.floor((w - LON_MIN) / STEP_DEG)));
}

function latToRow(lat: number): number {
  return Math.max(0, Math.min(ROWS - 1, Math.floor((lat - LAT_MIN) / STEP_DEG)));
}

function carveStaircaseCell(water: Uint8Array, r1: number, c1: number, r2: number, c2: number) {
  let r = r1;
  let c = c1;
  water[r * COLS + c] = 1;
  let guard = 0;
  while ((r !== r2 || c !== c2) && guard++ < 64) {
    if (Math.abs(r2 - r) >= Math.abs(c2 - c) && r !== r2) {
      r += r2 > r ? 1 : -1;
    } else if (c !== c2) {
      const dc = c2 - c;
      if (Math.abs(dc) > COLS / 2) {
        c = (c + (dc > 0 ? -1 : 1) + COLS) % COLS;
      } else {
        c = (c + (dc > 0 ? 1 : -1) + COLS) % COLS;
      }
    }
    water[r * COLS + c] = 1;
  }
}

function getGrid(): MarineGrid {
  if (cachedGrid) return cachedGrid;

  const water = rasterizeWaterGrid(COLS, ROWS, LON_MIN, LAT_MIN, STEP_DEG);

  // Slijp smalle echte zeestraten/kanalen 4-connected open zodat er nergens diagonaal over land gesprongen wordt
  for (const path of GRID_CANAL_PATHS) {
    for (let i = 0; i < path.length - 1; i++) {
      const [lon1, lat1] = path[i];
      const [lon2, lat2] = path[i + 1];
      const steps = Math.max(4, Math.ceil(Math.hypot(deltaLonShortest(lon1, lon2), lat2 - lat1) / 0.15));
      let prevR = latToRow(lat1);
      let prevC = lonToCol(lon1);
      water[prevR * COLS + prevC] = 1;
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const lon = wrapLon(lon1 + deltaLonShortest(lon1, lon2) * t);
        const lat = lat1 + (lat2 - lat1) * t;
        const r = latToRow(lat);
        const c = lonToCol(lon);
        carveStaircaseCell(water, prevR, prevC, r, c);
        prevR = r;
        prevC = c;
      }
    }
  }

  // BFS afstand tot land (0 = land, 1..4 = water) voor natuurlijke ruime bochten langs kusten & kapen
  const dist = new Uint8Array(TOTAL);
  dist.fill(255);
  const queue = new Int32Array(TOTAL);
  let qHead = 0;
  let qTail = 0;

  for (let i = 0; i < TOTAL; i++) {
    if (!water[i]) {
      dist[i] = 0;
      queue[qTail++] = i;
    }
  }

  while (qHead < qTail) {
    const curr = queue[qHead++];
    const cd = dist[curr];
    if (cd >= 4) continue;
    const r = Math.floor(curr / COLS);
    const c = curr - r * COLS;
    const nd = cd + 1;

    // 4-connected BFS
    if (r > 0) {
      const n = (r - 1) * COLS + c;
      if (dist[n] > nd) {
        dist[n] = nd;
        queue[qTail++] = n;
      }
    }
    if (r + 1 < ROWS) {
      const n = (r + 1) * COLS + c;
      if (dist[n] > nd) {
        dist[n] = nd;
        queue[qTail++] = n;
      }
    }
    const left = r * COLS + ((c - 1 + COLS) % COLS);
    if (dist[left] > nd) {
      dist[left] = nd;
      queue[qTail++] = left;
    }
    const right = r * COLS + ((c + 1) % COLS);
    if (dist[right] > nd) {
      dist[right] = nd;
      queue[qTail++] = right;
    }
  }

  const coastPenalty = new Float32Array(TOTAL);
  for (let i = 0; i < TOTAL; i++) {
    if (!water[i]) continue;
    const d = dist[i];
    if (d <= 1) coastPenalty[i] = 2.15;
    else if (d === 2) coastPenalty[i] = 1.32;
    else if (d === 3) coastPenalty[i] = 1.07;
    else coastPenalty[i] = 1.0;
  }

  cachedGrid = { water, coastPenalty };
  return cachedGrid;
}

function nearestWaterCell(lon: number, lat: number, water: Uint8Array): { col: number; row: number } {
  const wLon = wrapLon(lon);
  const baseCol = lonToCol(wLon);
  const baseRow = latToRow(lat);
  if (water[baseRow * COLS + baseCol]) return { col: baseCol, row: baseRow };

  let bestCol = baseCol;
  let bestRow = baseRow;
  let bestDist = Infinity;

  for (let rad = 1; rad <= 12; rad++) {
    let found = false;
    for (let dr = -rad; dr <= rad; dr++) {
      const nr = baseRow + dr;
      if (nr < 0 || nr >= ROWS) continue;
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
        const nc = (baseCol + dc + COLS) % COLS;
        if (!water[nr * COLS + nc]) continue;
        const d = haversineNmFast(wLon, lat, cellLon(nc), cellLat(nr));
        if (d < bestDist) {
          bestDist = d;
          bestCol = nc;
          bestRow = nr;
          found = true;
        }
      }
    }
    if (found) break;
  }

  return { col: bestCol, row: bestRow };
}

class MinHeap {
  private indices: number[] = [];
  private scores: number[] = [];

  get size(): number {
    return this.indices.length;
  }

  clear() {
    this.indices.length = 0;
    this.scores.length = 0;
  }

  push(idx: number, fScore: number) {
    this.indices.push(idx);
    this.scores.push(fScore);
    let i = this.indices.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): number {
    const top = this.indices[0];
    const lastIdx = this.indices.pop()!;
    const lastScore = this.scores.pop()!;
    if (this.indices.length > 0) {
      this.indices[0] = lastIdx;
      this.scores[0] = lastScore;
      let i = 0;
      const n = this.indices.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let s = i;
        if (l < n && this.scores[l] < this.scores[s]) s = l;
        if (r < n && this.scores[r] < this.scores[s]) s = r;
        if (s === i) break;
        this.swap(i, s);
        i = s;
      }
    }
    return top;
  }

  private swap(a: number, b: number) {
    const ti = this.indices[a];
    this.indices[a] = this.indices[b];
    this.indices[b] = ti;
    const ts = this.scores[a];
    this.scores[a] = this.scores[b];
    this.scores[b] = ts;
  }
}

export function isSegmentOnWater(
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
  skipEndpoints = false
): boolean {
  const dLon = deltaLonShortest(lon1, lon2);
  const dLat = lat2 - lat1;
  const distDeg = Math.hypot(dLon, dLat);
  const samples = Math.max(4, Math.ceil(distDeg / 0.16));
  const start = skipEndpoints ? 1 : 0;
  const end = skipEndpoints ? samples - 1 : samples;
  for (let i = start; i <= end; i++) {
    const t = i / samples;
    const lon = wrapLon(lon1 + dLon * t);
    const lat = lat1 + dLat * t;
    if (!isNavigableWater(lon, lat)) return false;
  }
  return true;
}

function simplifyWaterPath(pts: [number, number][]): [number, number][] {
  if (pts.length <= 2) return pts;
  const out: [number, number][] = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let best = i + 1;
    // Alleen inkorten als het HELE segment dicht bemonsterd (0.16°) volledig over water ligt
    for (let j = Math.min(pts.length - 1, i + 18); j > i + 1; j--) {
      const skipEnd = i === 0 || j === pts.length - 1;
      if (isSegmentOnWater(pts[i][0], pts[i][1], pts[j][0], pts[j][1], skipEnd)) {
        best = j;
        break;
      }
    }
    out.push(pts[best]);
    i = best;
  }
  return out;
}

function unwrapWaypoints(pts: [number, number][]): [number, number][] {
  if (pts.length === 0) return [];
  const out: [number, number][] = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length; i++) {
    const prevLon = out[i - 1][0];
    const nextLon = prevLon + deltaLonShortest(prevLon, pts[i][0]);
    out.push([nextLon, pts[i][1]]);
  }
  return out;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/**
 * Rondt de route af met vloeiende Catmull-Rom bogen.
 * Elk micro-segment wordt streng gecontroleerd op echt water (0.16° resolutie):
 * als een boog land zou raken wordt die automatisch teruggetrokken naar de veilige waterlijn.
 */
function smoothWaterCurve(rawPts: [number, number][]): [number, number][] {
  if (rawPts.length < 2) return rawPts;
  if (rawPts.length === 2) {
    const [lon1, lat1] = rawPts[0];
    const [lon2, lat2] = rawPts[1];
    const dLon = deltaLonShortest(lon1, lon2);
    const dLat = lat2 - lat1;
    const distDeg = Math.hypot(dLon, dLat);
    if (distDeg < 4) return rawPts;
    const steps = Math.min(20, Math.max(6, Math.ceil(distDeg / 2.0)));
    const arc: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      arc.push([wrapLon(lon1 + dLon * t), lat1 + dLat * t]);
    }
    return arc;
  }

  const pts = unwrapWaypoints(rawPts);
  const out: [number, number][] = [[wrapLon(pts[0][0]), pts[0][1]]];

  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const segDist = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const subs = Math.max(4, Math.min(14, Math.ceil(segDist / 1.4)));
    const isFirstSeg = i === 0;
    const isLastSeg = i === pts.length - 2;

    let chosen: [number, number][] | null = null;
    for (const tension of [1.0, 0.72, 0.45, 0.2, 0.0]) {
      const candidate: [number, number][] = [];
      let safe = true;
      let prevX = wrapLon(p1[0]);
      let prevY = p1[1];
      for (let s = 1; s <= subs; s++) {
        const t = s / subs;
        const linX = p1[0] + (p2[0] - p1[0]) * t;
        const linY = p1[1] + (p2[1] - p1[1]) * t;
        const crX = catmullRom(p0[0], p1[0], p2[0], p3[0], t);
        const crY = catmullRom(p0[1], p1[1], p2[1], p3[1], t);
        const x = wrapLon(linX + (crX - linX) * tension);
        const y = Math.max(-64, Math.min(78, linY + (crY - linY) * tension));

        const skipStart = isFirstSeg && s === 1;
        const skipEnd = isLastSeg && s === subs;
        if (!skipStart && !skipEnd) {
          if (!isNavigableWater(x, y) || !isSegmentOnWater(prevX, prevY, x, y, true)) {
            safe = false;
            break;
          }
        }
        candidate.push([x, y]);
        prevX = x;
        prevY = y;
      }
      if (safe) {
        chosen = candidate;
        break;
      }
    }

    if (chosen) {
      out.push(...chosen);
    } else {
      out.push([wrapLon(p2[0]), p2[1]]);
    }
  }

  out[0] = [wrapLon(rawPts[0][0]), rawPts[0][1]];
  out[out.length - 1] = [wrapLon(rawPts[rawPts.length - 1][0]), rawPts[rawPts.length - 1][1]];
  return out;
}

// Herbruikbare A*-buffers voor snelle berekening zonder geheugendruk
const gScoreBuf = new Float32Array(TOTAL);
const cameFromBuf = new Int32Array(TOTAL);
const gGenBuf = new Uint32Array(TOTAL);
const closedGenBuf = new Uint32Array(TOTAL);
const openHeap = new MinHeap();
let searchGen = 0;

const routeCache = new Map<string, { waypoints: [number, number][]; distanceNm: number }>();

const DIRS: [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

export function computeWaterRoute(
  startLon: number,
  startLat: number,
  endLon: number,
  endLat: number
): { waypoints: [number, number][]; distanceNm: number } {
  const key = `${startLon.toFixed(2)},${startLat.toFixed(2)}>${endLon.toFixed(2)},${endLat.toFixed(2)}`;
  const hit = routeCache.get(key);
  if (hit) {
    return {
      waypoints: hit.waypoints.map((p) => [p[0], p[1]]),
      distanceNm: hit.distanceNm,
    };
  }

  // Snelle directe route als de hele lijn zonder enige aanraking over open water ligt
  if (
    haversineNmFast(startLon, startLat, endLon, endLat) < 1400 &&
    isSegmentOnWater(startLon, startLat, endLon, endLat, true)
  ) {
    const waypoints = smoothWaterCurve([
      [startLon, startLat],
      [endLon, endLat],
    ]);
    let dist = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      dist += haversineNmFast(
        waypoints[i][0],
        waypoints[i][1],
        waypoints[i + 1][0],
        waypoints[i + 1][1]
      );
    }
    const result = { waypoints, distanceNm: Math.round(dist) };
    if (routeCache.size > 550) routeCache.clear();
    routeCache.set(key, result);
    return {
      waypoints: result.waypoints.map((p) => [p[0], p[1]]),
      distanceNm: result.distanceNm,
    };
  }

  const { water, coastPenalty } = getGrid();
  const startCell = nearestWaterCell(startLon, startLat, water);
  const endCell = nearestWaterCell(endLon, endLat, water);
  const startIdx = startCell.row * COLS + startCell.col;
  const endIdx = endCell.row * COLS + endCell.col;
  const endCLon = cellLon(endCell.col);
  const endCLat = cellLat(endCell.row);

  searchGen++;
  if (searchGen >= 0xfffffff0) {
    gGenBuf.fill(0);
    closedGenBuf.fill(0);
    searchGen = 1;
  }
  const gen = searchGen;

  openHeap.clear();
  gGenBuf[startIdx] = gen;
  gScoreBuf[startIdx] = 0;
  cameFromBuf[startIdx] = -1;
  openHeap.push(startIdx, haversineNmFast(cellLon(startCell.col), cellLat(startCell.row), endCLon, endCLat));

  let found = false;
  while (openHeap.size > 0) {
    const curr = openHeap.pop();
    if (closedGenBuf[curr] === gen) continue;
    closedGenBuf[curr] = gen;
    if (curr === endIdx) {
      found = true;
      break;
    }

    const r = Math.floor(curr / COLS);
    const c = curr - r * COLS;
    const cLon = cellLon(c);
    const cLat = cellLat(r);
    const currG = gScoreBuf[curr];

    for (let d = 0; d < DIRS.length; d++) {
      const dr = DIRS[d][0];
      const dc = DIRS[d][1];
      const nr = r + dr;
      if (nr < 0 || nr >= ROWS) continue;
      const nc = (c + dc + COLS) % COLS;
      const nIdx = nr * COLS + nc;
      if (!water[nIdx] || closedGenBuf[nIdx] === gen) continue;

      // Strikte hoekcontrole: nooit diagonaal langs een landcel heen snijden
      if (dr !== 0 && dc !== 0) {
        if (!water[r * COLS + nc] || !water[nr * COLS + c]) continue;
      }

      const nLon = cellLon(nc);
      const nLat = cellLat(nr);
      const stepNm = haversineNmFast(cLon, cLat, nLon, nLat);
      const tentativeG = currG + stepNm * coastPenalty[nIdx];
      if (gGenBuf[nIdx] !== gen || tentativeG < gScoreBuf[nIdx]) {
        gGenBuf[nIdx] = gen;
        cameFromBuf[nIdx] = curr;
        gScoreBuf[nIdx] = tentativeG;
        const h = haversineNmFast(nLon, nLat, endCLon, endCLat);
        openHeap.push(nIdx, tentativeG + h * 1.08);
      }
    }
  }

  let rawWaypoints: [number, number][];
  if (found) {
    const chain: [number, number][] = [];
    let cur = endIdx;
    while (cur !== -1) {
      const rr = Math.floor(cur / COLS);
      const cc = cur - rr * COLS;
      chain.push([cellLon(cc), cellLat(rr)]);
      if (cur === startIdx) break;
      cur = cameFromBuf[cur];
    }
    chain.reverse();
    rawWaypoints = [[startLon, startLat], ...chain, [endLon, endLat]];
  } else {
    rawWaypoints = [
      [startLon, startLat],
      [endLon, endLat],
    ];
  }

  const simplified = simplifyWaterPath(rawWaypoints);
  const smoothed = smoothWaterCurve(simplified);

  let totalNm = 0;
  for (let i = 0; i < smoothed.length - 1; i++) {
    totalNm += haversineNmFast(
      smoothed[i][0],
      smoothed[i][1],
      smoothed[i + 1][0],
      smoothed[i + 1][1]
    );
  }

  const result = { waypoints: smoothed, distanceNm: Math.round(totalNm) };
  if (routeCache.size > 550) routeCache.clear();
  routeCache.set(key, result);

  return {
    waypoints: result.waypoints.map((p) => [p[0], p[1]]),
    distanceNm: result.distanceNm,
  };
}
