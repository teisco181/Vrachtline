export type MarketStatus = 'overschot' | 'hoog_vraag' | 'normaal';
export type MarketTrend = 'up' | 'down' | 'stable';

export interface TradeGoodSpec {
  id: string;
  name: string;
  category: string;
  basePrice: number; // basisprijs per container in euro's
}

export interface PortGoodQuote {
  goodId: string;
  goodName: string;
  category: string;
  portId: string;
  portName: string;
  basePrice: number;
  factor: number; // 0.65 (overschot), 1.00 (normaal), 1.40 (veel vraag)
  randomMultiplier: number; // 0.90 .. 1.10
  marketPrice: number; // basisprijs * factor * randomMultiplier
  buyPrice: number; // marketPrice * 1.05
  sellPrice: number; // marketPrice * 0.95
  supply: number; // indicatie 0..100
  demand: number; // indicatie 0..100
  availableContainers: number;
  status: MarketStatus;
  statusLabel: 'Goedkoop' | 'Veel vraag' | 'Normaal';
  trend: MarketTrend; // t.o.v. vorige speldag
  deltaPct: number; // % prijsverschil t.o.v. vorige speldag
}

export interface DailyTradeDeal {
  goodId: string;
  goodName: string;
  category: string;
  originPortId: string;
  originPortName: string;
  originSupply: number;
  originStatus: MarketStatus;
  destPortId: string;
  destPortName: string;
  destDemand: number;
  destStatus: MarketStatus;
  buyPrice: number;
  sellPrice: number;
  marginPerContainer: number;
  marginPct: number;
  availableContainers: number;
  distanceKmApprox: number;
  distanceNmApprox: number;
}

export interface DailyMarketHeadline {
  id: string;
  type: 'hoog_vraag' | 'overschot';
  goodName: string;
  portId: string;
  portName: string;
  message: string;
  pctDiff: number;
}

export const TRADE_GOODS: TradeGoodSpec[] = [
  { id: 'landbouw', name: 'Landbouw', category: 'Voedsel & Agrarisch', basePrice: 800 },
  { id: 'veeteelt_vis', name: 'Veeteelt en vis', category: 'Voedsel & Agrarisch', basePrice: 1200 },
  { id: 'verwerkt_voedsel', name: 'Verwerkt voedsel en dranken', category: 'Voedsel & Agrarisch', basePrice: 1000 },
  { id: 'hout', name: 'Hout', category: 'Grondstoffen', basePrice: 900 },
  { id: 'steen_bouw', name: 'Steen en bouwmaterialen', category: 'Grondstoffen', basePrice: 600 },
  { id: 'metalen', name: 'Metalen', category: 'Grondstoffen', basePrice: 2000 },
  { id: 'olie_gas', name: 'Olie en gas', category: 'Energie & Grondstoffen', basePrice: 1800 },
  { id: 'overige_grondstoffen', name: 'Overige grondstoffen', category: 'Grondstoffen', basePrice: 700 },
  { id: 'chemicalien', name: 'Chemicaliën', category: 'Industrie', basePrice: 1500 },
  { id: 'textiel_kleding', name: 'Textiel en kleding', category: 'Consument', basePrice: 1600 },
  { id: 'kleine_apparaten', name: 'Kleine apparaten', category: 'Consument', basePrice: 2500 },
  { id: 'grote_apparaten', name: 'Grote elektrische apparaten', category: 'Consument', basePrice: 3500 },
  { id: 'elektronica', name: 'Elektronica', category: 'Technologie', basePrice: 6000 },
  { id: 'voertuigen', name: 'Voertuigen en onderdelen', category: 'Industrie', basePrice: 5000 },
  { id: 'machines_gereedschap', name: 'Machines en gereedschap', category: 'Industrie', basePrice: 4500 },
  { id: 'meubels', name: 'Meubels en huishoudartikelen', category: 'Consument', basePrice: 1700 },
  { id: 'medisch', name: 'Medische goederen', category: 'Zorg', basePrice: 5500 },
  { id: 'luxegoederen', name: 'Luxegoederen', category: 'Luxe', basePrice: 8000 },
];

export interface MarketPortRef {
  id: string;
  name: string;
  lon: number;
  lat: number;
  isSmallPort?: boolean;
}

export const OVERSUPPLY_COUNT_PER_PORT = 3;
export const HIGH_DEMAND_COUNT_PER_PORT = 3;
export const OVERSUPPLY_FACTOR = 0.65;
export const HIGH_DEMAND_FACTOR = 1.4;
export const NORMAL_FACTOR = 1.0;
export const BUY_SPREAD_MULTIPLIER = 1.05;
export const SELL_SPREAD_MULTIPLIER = 0.95;

export const SMALL_PORT_OVERSUPPLY_FACTOR = 0.86;
export const SMALL_PORT_HIGH_DEMAND_FACTOR = 1.14;
export const SMALL_PORT_PRICE_SCALE = 0.9;
export const SMALL_PORT_MIN_CONTAINERS = 4;
export const SMALL_PORT_MAX_CONTAINERS = 18;

export const DISTANCE_SALE_BONUS_MAX_PCT = 15;
export const DISTANCE_SALE_BONUS_FULL_NM = 6000;

export function getDistanceSaleBonusPct(distanceNm: number): number {
  if (!Number.isFinite(distanceNm) || distanceNm <= 0) return 0;
  const pct = (distanceNm / DISTANCE_SALE_BONUS_FULL_NM) * DISTANCE_SALE_BONUS_MAX_PCT;
  return Math.min(DISTANCE_SALE_BONUS_MAX_PCT, Math.round(pct * 10) / 10);
}

export function applyDistanceSaleBonus(
  basePrice: number,
  distanceNm: number
): { finalPrice: number; bonusPct: number; multiplier: number } {
  const bonusPct = getDistanceSaleBonusPct(distanceNm);
  const multiplier = 1 + bonusPct / 100;
  return {
    finalPrice: Math.round(basePrice * multiplier),
    bonusPct,
    multiplier,
  };
}

export function getGameDayNumber(simElapsedHours: number = 0): number {
  const safeHours = Number.isFinite(simElapsedHours) ? Math.max(0, simElapsedHours) : 0;
  return Math.floor(safeHours / 24) + 1;
}

export function getHoursUntilNextGameDay(simElapsedHours: number = 0): number {
  const safeHours = Number.isFinite(simElapsedHours) ? Math.max(0, simElapsedHours) : 0;
  const intoDay = safeHours % 24;
  return Math.max(0, 24 - intoDay);
}

export function getGameDayKey(gameDay: number): string {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(gameDay) ? gameDay : 1));
  return `speldag-${safeDay}`;
}

export function getMarketDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function getPreviousMarketDayKey(dayKey: string): string {
  const match = /^speldag-(\d+)$/.exec(dayKey);
  if (match) {
    const n = Math.max(1, Number(match[1]) - 1);
    return `speldag-${n}`;
  }
  const dt = new Date(`${dayKey}T12:00:00Z`);
  if (!Number.isFinite(dt.getTime())) return dayKey;
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function getMarketDayLabel(dayKey: string): string {
  const match = /^speldag-(\d+)$/.exec(dayKey);
  if (match) {
    return `Speldag ${match[1]}`;
  }
  try {
    const dt = new Date(`${dayKey}T12:00:00Z`);
    return dt.toLocaleDateString('nl-NL', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return dayKey;
  }
}

export function getMsUntilNextMarketDay(nowMs: number = Date.now()): number {
  const now = new Date(nowMs);
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(0, nextUtcMidnight - nowMs);
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function approxDistanceNm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  let dLon = lon2 - lon1;
  while (dLon > 180) dLon -= 360;
  while (dLon < -180) dLon += 360;
  dLon *= toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  const gc = 3440.065 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a))));
  return Math.round(gc * 1.24);
}

function statusToLabel(status: MarketStatus): 'Goedkoop' | 'Veel vraag' | 'Normaal' {
  if (status === 'overschot') return 'Goedkoop';
  if (status === 'hoog_vraag') return 'Veel vraag';
  return 'Normaal';
}

interface PortDayAssignment {
  oversupplyIds: Set<string>;
  highDemandIds: Set<string>;
}

const ASSIGNMENT_CACHE = new Map<string, PortDayAssignment>();

function getPortDayAssignment(portId: string, dayKey: string): PortDayAssignment {
  const key = `${dayKey}::${portId}`;
  const cached = ASSIGNMENT_CACHE.get(key);
  if (cached) return cached;

  // Fisher-Yates shuffle with deterministic seed per port & game day
  const ids = TRADE_GOODS.map((g) => g.id);
  const rng = mulberry32(hashString(`vrachtline-assign:${dayKey}:${portId}`));
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = ids[i];
    ids[i] = ids[j];
    ids[j] = tmp;
  }

  const oversupplyIds = new Set(ids.slice(0, OVERSUPPLY_COUNT_PER_PORT));
  const highDemandIds = new Set(
    ids.slice(OVERSUPPLY_COUNT_PER_PORT, OVERSUPPLY_COUNT_PER_PORT + HIGH_DEMAND_COUNT_PER_PORT)
  );

  const assignment: PortDayAssignment = { oversupplyIds, highDemandIds };
  if (ASSIGNMENT_CACHE.size > 4000) ASSIGNMENT_CACHE.clear();
  ASSIGNMENT_CACHE.set(key, assignment);
  return assignment;
}

function computeRawPrices(
  good: TradeGoodSpec,
  portId: string,
  dayKey: string,
  isSmallPort: boolean = false
): {
  factor: number;
  randomMultiplier: number;
  marketPrice: number;
  buyPrice: number;
  sellPrice: number;
  supply: number;
  demand: number;
  availableContainers: number;
  status: MarketStatus;
  statusLabel: 'Goedkoop' | 'Veel vraag' | 'Normaal';
} {
  const assignment = getPortDayAssignment(portId, dayKey);
  let status: MarketStatus = 'normaal';
  let factor = NORMAL_FACTOR;
  if (assignment.oversupplyIds.has(good.id)) {
    status = 'overschot';
    factor = isSmallPort ? SMALL_PORT_OVERSUPPLY_FACTOR : OVERSUPPLY_FACTOR;
  } else if (assignment.highDemandIds.has(good.id)) {
    status = 'hoog_vraag';
    factor = isSmallPort ? SMALL_PORT_HIGH_DEMAND_FACTOR : HIGH_DEMAND_FACTOR;
  }

  const rng = mulberry32(hashString(`vrachtline-price:${dayKey}:${portId}:${good.id}`));
  // Willekeurig getal tussen 0,9 en 1,1
  const randomMultiplier = Number((0.9 + rng() * 0.2).toFixed(4));
  const scale = isSmallPort ? SMALL_PORT_PRICE_SCALE : 1.0;
  const marketPrice = good.basePrice * factor * randomMultiplier * scale;
  const buyPrice = Math.max(1, Math.round(marketPrice * BUY_SPREAD_MULTIPLIER));
  const sellPrice = Math.max(1, Math.round(marketPrice * SELL_SPREAD_MULTIPLIER));

  let supply: number;
  let demand: number;
  if (status === 'overschot') {
    supply = Math.round(80 + rng() * 18);
    demand = Math.round(12 + rng() * 20);
  } else if (status === 'hoog_vraag') {
    supply = Math.round(12 + rng() * 20);
    demand = Math.round(80 + rng() * 18);
  } else {
    supply = Math.round(42 + rng() * 20);
    demand = Math.round(40 + rng() * 20);
  }

  const availableContainers = isSmallPort
    ? Math.max(
        SMALL_PORT_MIN_CONTAINERS,
        Math.min(SMALL_PORT_MAX_CONTAINERS, Math.round(4 + supply * 0.14))
      )
    : Math.max(10, Math.min(160, Math.round(16 + supply * 1.3)));

  return {
    factor,
    randomMultiplier,
    marketPrice: Math.round(marketPrice),
    buyPrice,
    sellPrice,
    supply,
    demand,
    availableContainers,
    status,
    statusLabel: statusToLabel(status),
  };
}

export function getPortGoodQuote(
  port: MarketPortRef,
  goodId: string,
  dayKey: string = getGameDayKey(1)
): PortGoodQuote {
  const good = TRADE_GOODS.find((g) => g.id === goodId) ?? TRADE_GOODS[0];
  const isSmallPort = Boolean(port.isSmallPort);
  const today = computeRawPrices(good, port.id, dayKey, isSmallPort);
  const prevKey = getPreviousMarketDayKey(dayKey);
  const yesterday =
    prevKey === dayKey ? today : computeRawPrices(good, port.id, prevKey, isSmallPort);

  const deltaPct =
    yesterday.marketPrice > 0
      ? Math.round(((today.marketPrice - yesterday.marketPrice) / yesterday.marketPrice) * 100)
      : 0;
  const trend: MarketTrend = deltaPct >= 4 ? 'up' : deltaPct <= -4 ? 'down' : 'stable';

  return {
    goodId: good.id,
    goodName: good.name,
    category: good.category,
    portId: port.id,
    portName: port.name,
    basePrice: good.basePrice,
    ...today,
    trend,
    deltaPct,
  };
}

export function getPortDailyMarket(
  port: MarketPortRef,
  dayKey: string = getGameDayKey(1)
): PortGoodQuote[] {
  return TRADE_GOODS.map((g) => getPortGoodQuote(port, g.id, dayKey));
}

export function getGoodWorldQuotes(
  goodId: string,
  ports: MarketPortRef[],
  dayKey: string = getGameDayKey(1)
): {
  good: TradeGoodSpec;
  cheapestToBuy: PortGoodQuote[];
  highestToSell: PortGoodQuote[];
  allQuotes: PortGoodQuote[];
} {
  const good = TRADE_GOODS.find((g) => g.id === goodId) ?? TRADE_GOODS[0];
  const allQuotes = ports.map((p) => getPortGoodQuote(p, good.id, dayKey));
  const cheapestToBuy = [...allQuotes].sort((a, b) => a.buyPrice - b.buyPrice);
  const highestToSell = [...allQuotes].sort((a, b) => b.sellPrice - a.sellPrice);
  return { good, cheapestToBuy, highestToSell, allQuotes };
}

export function getTopDailyTradeDeals(
  ports: MarketPortRef[],
  dayKey: string = getGameDayKey(1),
  limit: number = 14
): DailyTradeDeal[] {
  if (ports.length < 2) return [];
  const deals: DailyTradeDeal[] = [];

  for (const good of TRADE_GOODS) {
    const quotes = ports.map((p) => ({
      port: p,
      q: getPortGoodQuote(p, good.id, dayKey),
    }));
    const bestBuys = [...quotes].sort((a, b) => a.q.buyPrice - b.q.buyPrice).slice(0, 3);
    const bestSells = [...quotes].sort((a, b) => b.q.sellPrice - a.q.sellPrice).slice(0, 3);

    for (const buy of bestBuys) {
      for (const sell of bestSells) {
        if (buy.port.id === sell.port.id) continue;
        const margin = sell.q.sellPrice - buy.q.buyPrice;
        if (margin <= 0) continue;
        const nm = approxDistanceNm(buy.port.lon, buy.port.lat, sell.port.lon, sell.port.lat);
        deals.push({
          goodId: good.id,
          goodName: good.name,
          category: good.category,
          originPortId: buy.port.id,
          originPortName: buy.port.name,
          originSupply: buy.q.supply,
          originStatus: buy.q.status,
          destPortId: sell.port.id,
          destPortName: sell.port.name,
          destDemand: sell.q.demand,
          destStatus: sell.q.status,
          buyPrice: buy.q.buyPrice,
          sellPrice: sell.q.sellPrice,
          marginPerContainer: margin,
          marginPct: Math.round((margin / buy.q.buyPrice) * 100),
          availableContainers: buy.q.availableContainers,
          distanceNmApprox: nm,
          distanceKmApprox: Math.round(nm * 1.852),
        });
      }
    }
  }

  return deals
    .sort((a, b) => b.marginPerContainer - a.marginPerContainer)
    .slice(0, limit);
}

export function getDailyMarketHeadlines(
  ports: MarketPortRef[],
  dayKey: string = getGameDayKey(1)
): DailyMarketHeadline[] {
  if (ports.length === 0) return [];
  const all: PortGoodQuote[] = [];
  for (const good of TRADE_GOODS) {
    for (const p of ports) {
      all.push(getPortGoodQuote(p, good.id, dayKey));
    }
  }

  const highDemand = all
    .filter((q) => q.status === 'hoog_vraag')
    .sort((a, b) => b.sellPrice / b.basePrice - a.sellPrice / a.basePrice);

  const surpluses = all
    .filter((q) => q.status === 'overschot')
    .sort((a, b) => a.buyPrice / a.basePrice - b.buyPrice / b.basePrice);

  const headlines: DailyMarketHeadline[] = [];
  if (highDemand[0]) {
    const q = highDemand[0];
    const pct = Math.round(((q.sellPrice - q.basePrice) / q.basePrice) * 100);
    headlines.push({
      id: `demand-${q.goodId}-${q.portId}`,
      type: 'hoog_vraag',
      goodName: q.goodName,
      portId: q.portId,
      portName: q.portName,
      pctDiff: pct,
      message: `Veel vraag: ${q.goodName} in ${q.portName} (+${pct}%)`,
    });
  }
  if (surpluses[0]) {
    const q = surpluses[0];
    const pct = Math.round(((q.basePrice - q.buyPrice) / q.basePrice) * 100);
    headlines.push({
      id: `surp-${q.goodId}-${q.portId}`,
      type: 'overschot',
      goodName: q.goodName,
      portId: q.portId,
      portName: q.portName,
      pctDiff: pct,
      message: `Goedkoop: ${q.goodName} in ${q.portName} (-${pct}%)`,
    });
  }
  const secondDemand = highDemand.find(
    (s) => s.goodId !== highDemand[0]?.goodId && s.portId !== highDemand[0]?.portId
  );
  if (secondDemand) {
    const pct = Math.round(((secondDemand.sellPrice - secondDemand.basePrice) / secondDemand.basePrice) * 100);
    headlines.push({
      id: `demand2-${secondDemand.goodId}-${secondDemand.portId}`,
      type: 'hoog_vraag',
      goodName: secondDemand.goodName,
      portId: secondDemand.portId,
      portName: secondDemand.portName,
      pctDiff: pct,
      message: `Veel vraag: ${secondDemand.goodName} in ${secondDemand.portName} (+${pct}%)`,
    });
  }

  return headlines;
}
