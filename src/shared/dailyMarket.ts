export type MarketStatus = 'overschot' | 'tekort' | 'hoog_vraag' | 'normaal';
export type MarketTrend = 'up' | 'down' | 'stable';

export interface TradeGoodSpec {
  id: string;
  name: string;
  category: string;
  basePrice: number; // gemiddelde basisprijs per TEU (€)
  volatility: number; // hoe sterk vraag & aanbod schommelen
}

export interface PortGoodQuote {
  goodId: string;
  goodName: string;
  category: string;
  portId: string;
  portName: string;
  supply: number; // 0..100 (hoog = veel aanbod = goedkoop inkopen)
  demand: number; // 0..100 (hoog = veel vraag = duur verkopen)
  buyPrice: number; // € per TEU om hier in te kopen
  sellPrice: number; // € per TEU om hier te verkopen
  availableContainers: number;
  status: MarketStatus;
  trend: MarketTrend; // t.o.v. gisteren
  deltaPct: number; // % prijsverschil t.o.v. gisteren (verkoopprijs)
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
  type: 'tekort' | 'overschot';
  goodName: string;
  portId: string;
  portName: string;
  message: string;
  pctDiff: number;
}

export const TRADE_GOODS: TradeGoodSpec[] = [
  { id: 'elektronica', name: 'Consumentenelektronica', category: 'Technologie', basePrice: 820, volatility: 0.48 },
  { id: 'auto', name: 'Auto-onderdelen', category: 'Industrie', basePrice: 680, volatility: 0.42 },
  { id: 'koffie', name: 'Koffie & Cacao', category: 'Voeding', basePrice: 540, volatility: 0.52 },
  { id: 'medisch', name: 'Medische Apparatuur', category: 'Gezondheidszorg', basePrice: 980, volatility: 0.55 },
  { id: 'machines', name: 'Landbouwmachines', category: 'Zwaar Materieel', basePrice: 740, volatility: 0.44 },
  { id: 'zonnepanelen', name: 'Zonnepanelen & Accu’s', category: 'Energie', basePrice: 880, volatility: 0.50 },
  { id: 'textiel', name: 'Textiel & Kleding', category: 'Retail', basePrice: 510, volatility: 0.46 },
  { id: 'chemie', name: 'Chemische Grondstoffen', category: 'Chemie', basePrice: 710, volatility: 0.47 },
];

export interface MarketPortRef {
  id: string;
  name: string;
  lon: number;
  lat: number;
}

/**
 * Geeft de huidige marktdag terug (UTC YYYY-MM-DD) zodat server en browser
 * altijd exact dezelfde dagelijkse vraag & aanbod tonen.
 */
export function getMarketDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function getPreviousMarketDayKey(dayKey: string): string {
  const dt = new Date(`${dayKey}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function getMarketDayLabel(dayKey: string): string {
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

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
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

function computeRawPrices(
  good: TradeGoodSpec,
  portId: string,
  dayKey: string
): {
  supply: number;
  demand: number;
  buyPrice: number;
  sellPrice: number;
  availableContainers: number;
  status: MarketStatus;
} {
  const rng = mulberry32(hashString(`vrachtline-market:${dayKey}:${portId}:${good.id}`));
  // Dagelijkse markt-swing op wereldniveau per goed
  const globalRng = mulberry32(hashString(`vrachtline-global:${dayKey}:${good.id}`));
  const globalTightness = (globalRng() - 0.5) * 0.24; // -0.12..+0.12

  // Geef ~20% van de haven/goed-combinaties een uitgesproken overschot en ~20% een acuut tekort
  const roll = rng();
  let supply: number;
  let demand: number;

  if (roll < 0.2) {
    // Groot overschot -> goedkoop inkopen!
    supply = Math.round(78 + rng() * 21); // 78..99
    demand = Math.round(12 + rng() * 24); // 12..36
  } else if (roll < 0.4) {
    // Acuut tekort -> duur verkopen!
    supply = Math.round(8 + rng() * 22); // 8..30
    demand = Math.round(76 + rng() * 23); // 76..99
  } else if (roll < 0.62) {
    // Hoge vraag
    supply = Math.round(30 + rng() * 28); // 30..58
    demand = Math.round(64 + rng() * 24); // 64..88
  } else {
    // Normale gebalanceerde markt
    supply = Math.round(35 + rng() * 35); // 35..70
    demand = Math.round(32 + rng() * 34); // 32..66
  }

  // Netto schaarste: positief = schaars/duur, negatief = overschot/goedkoop
  const imbalance = (demand - supply) / 100; // -0.87 .. +0.91
  const noise = (rng() - 0.5) * 0.08;

  const buyFactor = clamp(
    0.92 + imbalance * good.volatility * 0.95 + globalTightness + noise,
    0.46,
    1.45
  );
  const sellFactor = clamp(
    1.08 + imbalance * good.volatility * 1.15 + globalTightness + noise,
    0.62,
    1.85
  );

  const buyPrice = Math.max(120, Math.round((good.basePrice * buyFactor) / 5) * 5);
  const sellPrice = Math.max(buyPrice + 25, Math.round((good.basePrice * sellFactor) / 5) * 5);

  const availableContainers = Math.max(
    10,
    Math.min(140, Math.round(12 + supply * 1.15 + rng() * 14))
  );

  let status: MarketStatus = 'normaal';
  if (supply >= 74 && demand <= 40) status = 'overschot';
  else if (demand >= 74 && supply <= 34) status = 'tekort';
  else if (demand - supply >= 22) status = 'hoog_vraag';

  return { supply, demand, buyPrice, sellPrice, availableContainers, status };
}

export function getPortGoodQuote(
  port: MarketPortRef,
  goodId: string,
  dayKey: string = getMarketDayKey()
): PortGoodQuote {
  const good = TRADE_GOODS.find((g) => g.id === goodId) ?? TRADE_GOODS[0];
  const today = computeRawPrices(good, port.id, dayKey);
  const yesterday = computeRawPrices(good, port.id, getPreviousMarketDayKey(dayKey));

  const deltaPct =
    yesterday.sellPrice > 0
      ? Math.round(((today.sellPrice - yesterday.sellPrice) / yesterday.sellPrice) * 100)
      : 0;
  const trend: MarketTrend = deltaPct >= 4 ? 'up' : deltaPct <= -4 ? 'down' : 'stable';

  return {
    goodId: good.id,
    goodName: good.name,
    category: good.category,
    portId: port.id,
    portName: port.name,
    ...today,
    trend,
    deltaPct,
  };
}

export function getPortDailyMarket(
  port: MarketPortRef,
  dayKey: string = getMarketDayKey()
): PortGoodQuote[] {
  return TRADE_GOODS.map((g) => getPortGoodQuote(port, g.id, dayKey));
}

export function getGoodWorldQuotes(
  goodId: string,
  ports: MarketPortRef[],
  dayKey: string = getMarketDayKey()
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
  dayKey: string = getMarketDayKey(),
  limit: number = 12
): DailyTradeDeal[] {
  if (ports.length < 2) return [];
  const deals: DailyTradeDeal[] = [];

  for (const good of TRADE_GOODS) {
    const quotes = ports.map((p) => ({
      port: p,
      q: getPortGoodQuote(p, good.id, dayKey),
    }));
    const bestBuys = [...quotes].sort((a, b) => a.q.buyPrice - b.q.buyPrice).slice(0, 4);
    const bestSells = [...quotes].sort((a, b) => b.q.sellPrice - a.q.sellPrice).slice(0, 4);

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
  dayKey: string = getMarketDayKey()
): DailyMarketHeadline[] {
  if (ports.length === 0) return [];
  const all: PortGoodQuote[] = [];
  for (const good of TRADE_GOODS) {
    for (const p of ports) {
      all.push(getPortGoodQuote(p, good.id, dayKey));
    }
  }

  const shortages = all
    .filter((q) => q.status === 'tekort')
    .sort((a, b) => {
      const ba = TRADE_GOODS.find((g) => g.id === a.goodId)?.basePrice || 1;
      const bb = TRADE_GOODS.find((g) => g.id === b.goodId)?.basePrice || 1;
      return b.sellPrice / bb - a.sellPrice / ba;
    });

  const surpluses = all
    .filter((q) => q.status === 'overschot')
    .sort((a, b) => {
      const ba = TRADE_GOODS.find((g) => g.id === a.goodId)?.basePrice || 1;
      const bb = TRADE_GOODS.find((g) => g.id === b.goodId)?.basePrice || 1;
      return a.buyPrice / ba - b.buyPrice / bb;
    });

  const headlines: DailyMarketHeadline[] = [];
  if (shortages[0]) {
    const q = shortages[0];
    const base = TRADE_GOODS.find((g) => g.id === q.goodId)?.basePrice || q.sellPrice;
    const pct = Math.round(((q.sellPrice - base) / base) * 100);
    headlines.push({
      id: `short-${q.goodId}-${q.portId}`,
      type: 'tekort',
      goodName: q.goodName,
      portId: q.portId,
      portName: q.portName,
      pctDiff: pct,
      message: `Tekort aan ${q.goodName} in ${q.portName} (+${pct}%)`,
    });
  }
  if (surpluses[0]) {
    const q = surpluses[0];
    const base = TRADE_GOODS.find((g) => g.id === q.goodId)?.basePrice || q.buyPrice;
    const pct = Math.round(((base - q.buyPrice) / base) * 100);
    headlines.push({
      id: `surp-${q.goodId}-${q.portId}`,
      type: 'overschot',
      goodName: q.goodName,
      portId: q.portId,
      portName: q.portName,
      pctDiff: pct,
      message: `Overschot ${q.goodName} in ${q.portName} (-${pct}%)`,
    });
  }
  const secondShort = shortages.find(
    (s) => s.goodId !== shortages[0]?.goodId && s.portId !== shortages[0]?.portId
  );
  if (secondShort) {
    const base = TRADE_GOODS.find((g) => g.id === secondShort.goodId)?.basePrice || secondShort.sellPrice;
    const pct = Math.round(((secondShort.sellPrice - base) / base) * 100);
    headlines.push({
      id: `short2-${secondShort.goodId}-${secondShort.portId}`,
      type: 'tekort',
      goodName: secondShort.goodName,
      portId: secondShort.portId,
      portName: secondShort.portName,
      pctDiff: pct,
      message: `Hoge vraag naar ${secondShort.goodName} in ${secondShort.portName} (+${pct}%)`,
    });
  }

  return headlines;
}
