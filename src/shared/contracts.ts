import {
  BUY_SPREAD_MULTIPLIER,
  HIGH_DEMAND_FACTOR,
  OVERSUPPLY_FACTOR,
  SELL_SPREAD_MULTIPLIER,
  SMALL_PORT_HIGH_DEMAND_FACTOR,
  SMALL_PORT_OVERSUPPLY_FACTOR,
  SMALL_PORT_PRICE_SCALE,
  TRADE_GOODS,
} from './dailyMarket';
import {
  canPortHandleShip,
  type CompanyState,
  computePortCargoFees,
  computeVoyagePlan,
  getAllPorts,
  getShipMaxContainers,
  getShipTankCapacity,
  MAP_REFUEL_PRICE_PER_LITER,
  type PlayerShip,
  type PortCity,
  SHIP_CLASSES,
  createStarterShip,
} from './maritime';

export type ShippingContractStatus = 'open' | 'picked_up';

export interface ShippingContract {
  id: string;
  goodId: string;
  goodName: string;
  category: string;
  containers: number;
  originPortId: string;
  originPortName: string;
  destPortId: string;
  destPortName: string;
  distanceNm: number;
  rewardEur: number; // vast uitbetaalbedrag bij afleveren in destPortId
  estimatedCostsEur: number; // indicatie brandstof + havenkosten
  estimatedMarketNetProfitEur: number; // indicatie nettowinst goede dagmarkt-rit
  bonusPct: number; // +20..+40% t.o.v. goede dagmarkt-rit
  status: ShippingContractStatus;
  assignedShipId: string | null;
  createdAtMs: number;
  pickedUpAtMs: number | null;
}

export const MAX_ACTIVE_CONTRACTS = 3;
export const CONTRACT_INTERVAL_MS = 3 * 60 * 60 * 1000; // 3 echte uren
export const CONTRACT_REWARD_MIN_MULT = 1.2; // +20%
export const CONTRACT_REWARD_MAX_MULT = 1.4; // +40%
export const CONTRACT_MAX_REWARD_EUR = 650000; // hard maximum per contract
export const CONTRACT_MAX_REWARD_PER_TEU = 6500; // extra cap per container zodat beloningen eerlijk blijven

export function getShipContractCargo(ship: PlayerShip): number {
  const cc = ship.contractCargo;
  if (!cc || typeof cc !== 'object') return 0;
  let sum = 0;
  for (const rawQty of Object.values(cc)) {
    const qty = Number(rawQty);
    if (Number.isFinite(qty) && qty > 0) sum += Math.floor(qty);
  }
  return Math.max(0, sum);
}

export function sanitizeContractCargo(
  raw: unknown,
  validContractIds?: Set<string>
): Record<string, number> {
  const clean: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return clean;
  for (const [contractId, rawQty] of Object.entries(raw as Record<string, unknown>)) {
    if (validContractIds && !validContractIds.has(contractId)) continue;
    const qty = Math.floor(Number(rawQty));
    if (Number.isFinite(qty) && qty > 0) {
      clean[contractId] = qty;
    }
  }
  return clean;
}

export interface ContractRewardBreakdown {
  goodTradeGrossMarginEur: number;
  fuelCostEur: number;
  loadingFeeEur: number;
  unloadingFeeEur: number;
  totalCostsEur: number;
  goodTradeNetProfitEur: number;
  bonusPct: number;
  targetContractNetProfitEur: number;
  rewardEur: number;
  capped: boolean;
}

/**
 * Berekent een eerlijke vaste beloning voor een contract:
 * ongeveer 20% tot 40% meer nettowinst (na brandstof- en havenkosten) dan een goede
 * handelsrit op de dagmarkt met dezelfde afstand, hetzelfde schip en hetzelfde aantal containers.
 * Voorzien van een hard maximum (CONTRACT_MAX_REWARD_EUR en CONTRACT_MAX_REWARD_PER_TEU).
 */
export function computeContractRewardBreakdown(params: {
  goodBasePrice: number;
  containers: number;
  originPort: PortCity;
  destPort: PortCity;
  fuelLiters: number;
  isOwnOrigin: boolean;
  isOwnDest: boolean;
  customPorts?: PortCity[];
  bonusRatio?: number; // 0..1 -> 1.20..1.40
}): ContractRewardBreakdown {
  const containers = Math.max(1, Math.round(params.containers));
  const originSmall = Boolean(params.originPort.isSmallPort);
  const destSmall = Boolean(params.destPort.isSmallPort);

  // "Goede handelsrit" referentie: kopen bij overschot in haven A, verkopen bij hoge vraag in haven B.
  const buyMult = originSmall
    ? SMALL_PORT_OVERSUPPLY_FACTOR * SMALL_PORT_PRICE_SCALE * BUY_SPREAD_MULTIPLIER
    : OVERSUPPLY_FACTOR * BUY_SPREAD_MULTIPLIER;
  const sellMult = destSmall
    ? SMALL_PORT_HIGH_DEMAND_FACTOR * SMALL_PORT_PRICE_SCALE * SELL_SPREAD_MULTIPLIER
    : HIGH_DEMAND_FACTOR * SELL_SPREAD_MULTIPLIER;

  const refBuyPerTeu = Math.round(params.goodBasePrice * buyMult);
  const refSellPerTeu = Math.round(params.goodBasePrice * sellMult);
  const spreadPerTeu = Math.max(220, refSellPerTeu - refBuyPerTeu);
  const goodTradeGrossMarginEur = containers * spreadPerTeu;

  const fuelCostEur = Math.round(Math.max(0, params.fuelLiters) * MAP_REFUEL_PRICE_PER_LITER);
  const originFees = computePortCargoFees(
    params.originPort.id,
    containers,
    params.isOwnOrigin,
    params.customPorts
  );
  const destFees = computePortCargoFees(
    params.destPort.id,
    containers,
    params.isOwnDest,
    params.customPorts
  );
  const loadingFeeEur = originFees.loadingFee;
  const unloadingFeeEur = destFees.unloadingFee;
  const totalCostsEur = fuelCostEur + loadingFeeEur + unloadingFeeEur;

  // Nettowinst van de vergelijkbare goede dagmarkt-rit (ondergrens €250/TEU bij hele korte/goedkope rit)
  const goodTradeNetProfitEur = Math.max(
    containers * 250,
    goodTradeGrossMarginEur - totalCostsEur
  );

  const clampedRatio =
    typeof params.bonusRatio === 'number' && Number.isFinite(params.bonusRatio)
      ? Math.max(0, Math.min(1, params.bonusRatio))
      : Math.random();
  const multiplier =
    CONTRACT_REWARD_MIN_MULT +
    clampedRatio * (CONTRACT_REWARD_MAX_MULT - CONTRACT_REWARD_MIN_MULT);
  const bonusPct = Math.round((multiplier - 1) * 100);

  const rawTargetNet = Math.round(goodTradeNetProfitEur * multiplier);
  const rawReward = totalCostsEur + rawTargetNet;

  // Harde bovengrens (per contract én per TEU) zodat grote schepen niet ontsporen
  const perTeuCap = containers * CONTRACT_MAX_REWARD_PER_TEU;
  const maxAllowed = Math.min(CONTRACT_MAX_REWARD_EUR, perTeuCap);
  const clampedReward = Math.min(maxAllowed, rawReward);
  const capped = rawReward > maxAllowed;

  // Rond af op €50 voor een nette weergave (blijft altijd <= maxAllowed)
  const roundedReward = Math.min(
    maxAllowed,
    Math.max(0, Math.round(clampedReward / 50) * 50)
  );

  return {
    goodTradeGrossMarginEur,
    fuelCostEur,
    loadingFeeEur,
    unloadingFeeEur,
    totalCostsEur,
    goodTradeNetProfitEur,
    bonusPct,
    targetContractNetProfitEur: Math.max(0, roundedReward - totalCostsEur),
    rewardEur: roundedReward,
    capped,
  };
}

function randomPick<T>(items: T[], rng: () => number): T {
  return items[Math.floor(rng() * items.length)];
}

/**
 * Genereert 1 nieuw vrachtcontract met alleen havens en containeraantallen
 * die de speler met zijn huidige vloot écht kan bereiken en vervoeren.
 */
export function createSingleShippingContract(
  company: CompanyState,
  nowMs: number = Date.now(),
  rng: () => number = Math.random
): ShippingContract | null {
  const allPorts = getAllPorts(company.customPorts);
  if (allPorts.length < 2) return null;

  const fleet =
    company.ships.length > 0
      ? company.ships
      : [createStarterShip('ref-ship', 'Referentie', allPorts[0].id)];

  const activeContracts = Array.isArray(company.contracts) ? company.contracts : [];
  const usedPairs = new Set(activeContracts.map((c) => `${c.originPortId}::${c.destPortId}::${c.goodId}`));

  // Kies een referentieschip (voorkeur voor een bestaand schip)
  const chosenShip = randomPick(fleet, rng);
  const shipMaxCap = Math.max(1, getShipMaxContainers(chosenShip));
  const shipMaxFuel = getShipTankCapacity(chosenShip) * 0.9;

  // Zoek geschikte ophaalhaven (sterke voorkeur voor de haven waar een schip ligt)
  const dockedPortIds = fleet
    .map((s) => s.currentPortId)
    .filter((pid): pid is string => Boolean(pid && allPorts.some((p) => p.id === pid)));

  const candidateOrigins = allPorts.filter((p) => {
    const built = company.ports[p.id];
    if (built && !canPortHandleShip(built, chosenShip.classId)) return false;
    return true;
  });
  if (candidateOrigins.length < 2) return null;

  // Probeer enkele keren een goed bereikbaar paar (origin, dest) te vinden
  let chosenPair: {
    origin: PortCity;
    dest: PortCity;
    plan: ReturnType<typeof computeVoyagePlan>;
  } | null = null;

  const tryOrigins = [...candidateOrigins];
  const prioritizedOrigin =
    dockedPortIds.length > 0 && rng() < 0.72
      ? allPorts.find((p) => p.id === randomPick(dockedPortIds, rng))
      : null;

  for (let attempt = 0; attempt < 24 && !chosenPair; attempt++) {
    const origin =
      attempt < 6 && prioritizedOrigin
        ? prioritizedOrigin
        : randomPick(tryOrigins, rng);

    const destCandidates = allPorts.filter((d) => {
      if (d.id === origin.id) return false;
      const builtDest = company.ports[d.id];
      if (builtDest && !canPortHandleShip(builtDest, chosenShip.classId)) return false;
      return true;
    });
    if (destCandidates.length === 0) continue;

    // Beperk tot normale stadshavens (80%) zodat de beloning realistisch is, of bereikbare kleine havens (20%)
    const cityDests = destCandidates.filter((d) => !d.isSmallPort);
    const pool = cityDests.length > 0 && rng() < 0.8 ? cityDests : destCandidates;
    const shuffled = [...pool].sort(() => rng() - 0.5).slice(0, 10);

    for (const dest of shuffled) {
      const plan = computeVoyagePlan(
        origin.id,
        dest.id,
        chosenShip,
        [],
        company.customPorts,
        company.customRigs,
        company.customFuelStations
      );
      if (!plan.withinShipRange) continue;
      if (plan.distanceNm < 20) continue;
      if (plan.fuelLiters > shipMaxFuel) continue;
      // Vermijd extreem dure routes waarbij zelfs dure goederen de brandstof niet terugverdienen
      const estFuelCost = plan.fuelLiters * MAP_REFUEL_PRICE_PER_LITER;
      const maxPossibleSpread = 8000 * 0.6475 * shipMaxCap; // Luxegoederen op volle capaciteit
      if (estFuelCost > maxPossibleSpread * 0.72) continue;
      chosenPair = { origin, dest, plan };
      break;
    }
  }

  // Fallback: kies dichtstbijzijnde geldige haven voor de Kustvaarder
  if (!chosenPair) {
    const fallbackOrigin =
      allPorts.find((p) => p.id === chosenShip.currentPortId) || allPorts[0];
    const sorted = allPorts
      .filter((d) => d.id !== fallbackOrigin.id)
      .map((dest) => ({
        dest,
        plan: computeVoyagePlan(
          fallbackOrigin.id,
          dest.id,
          chosenShip,
          [],
          company.customPorts,
          company.customRigs,
          company.customFuelStations
        ),
      }))
      .filter((x) => x.plan.withinShipRange && x.plan.fuelLiters <= shipMaxFuel)
      .sort((a, b) => a.plan.distanceNm - b.plan.distanceNm);
    if (sorted.length === 0) return null;
    chosenPair = {
      origin: fallbackOrigin,
      dest: sorted[0].dest,
      plan: sorted[0].plan,
    };
  }

  // Containeraantal: altijd binnen wat het schip écht kan vervoeren (40%..100% van capaciteit)
  const minContainers = Math.max(1, Math.round(shipMaxCap * 0.4));
  const containers = Math.min(
    shipMaxCap,
    Math.max(1, minContainers + Math.floor(rng() * (shipMaxCap - minContainers + 1)))
  );

  // Kies een goed waarvan de goede dagmarkt-rit rendabel genoeg is voor de afstand
  const isOwnOrigin = Boolean(company.ports[chosenPair.origin.id]);
  const isOwnDest = Boolean(company.ports[chosenPair.dest.id]);
  const estimatedFuelCost = Math.round(chosenPair.plan.fuelLiters * MAP_REFUEL_PRICE_PER_LITER);
  const estOriginFee = computePortCargoFees(
    chosenPair.origin.id,
    containers,
    isOwnOrigin,
    company.customPorts
  ).loadingFee;
  const estDestFee = computePortCargoFees(
    chosenPair.dest.id,
    containers,
    isOwnDest,
    company.customPorts
  ).unloadingFee;
  const estTotalCost = estimatedFuelCost + estOriginFee + estDestFee;

  const spreadFactor =
    chosenPair.origin.isSmallPort || chosenPair.dest.isSmallPort ? 0.16 : 0.6475;
  const viableGoods = TRADE_GOODS.filter((g) => {
    const key = `${chosenPair!.origin.id}::${chosenPair!.dest.id}::${g.id}`;
    if (usedPairs.has(key)) return false;
    return g.basePrice * spreadFactor * containers >= estTotalCost * 1.1;
  });
  const goodPool =
    viableGoods.length > 0
      ? viableGoods
      : [...TRADE_GOODS].sort((a, b) => b.basePrice - a.basePrice).slice(0, 6);
  const good = randomPick(goodPool, rng);

  const breakdown = computeContractRewardBreakdown({
    goodBasePrice: good.basePrice,
    containers,
    originPort: chosenPair.origin,
    destPort: chosenPair.dest,
    fuelLiters: chosenPair.plan.fuelLiters,
    isOwnOrigin,
    isOwnDest,
    customPorts: company.customPorts,
    bonusRatio: rng(),
  });

  const id = `ctr-${nowMs.toString(36)}-${Math.floor(rng() * 1e6).toString(36)}`;
  return {
    id,
    goodId: good.id,
    goodName: good.name,
    category: good.category,
    containers,
    originPortId: chosenPair.origin.id,
    originPortName: chosenPair.origin.name,
    destPortId: chosenPair.dest.id,
    destPortName: chosenPair.dest.name,
    distanceNm: chosenPair.plan.distanceNm,
    rewardEur: breakdown.rewardEur,
    estimatedCostsEur: breakdown.totalCostsEur,
    estimatedMarketNetProfitEur: breakdown.goodTradeNetProfitEur,
    bonusPct: breakdown.bonusPct,
    status: 'open',
    assignedShipId: null,
    createdAtMs: nowMs,
    pickedUpAtMs: null,
  };
}

/**
 * Herstelt eventuele vastgelopen contracten (bijv. schip verkocht of kwijt),
 * initialiseert 1 startcontract voor nieuwe spelers, en verwerkt de 3-uur timer (ook offline!).
 * Geeft terug of er iets gewijzigd is.
 */
export function syncCompanyContracts(
  company: CompanyState,
  nowMs: number = Date.now(),
  onNewContract?: (contract: ShippingContract) => void,
  onRecoveredContract?: (contract: ShippingContract) => void
): boolean {
  let changed = false;
  const firstInit = !Array.isArray(company.contracts);
  if (!Array.isArray(company.contracts)) {
    company.contracts = [];
    changed = true;
  }

  // Sanitize contractCargo op elk schip zodat verweesde entries verdwijnen
  const validIds = new Set(company.contracts.map((c) => c.id));
  for (const ship of company.ships) {
    const clean = sanitizeContractCargo(ship.contractCargo, validIds);
    const prevCount = Object.keys(ship.contractCargo || {}).length;
    const nextCount = Object.keys(clean).length;
    ship.contractCargo = clean;
    if (prevCount !== nextCount) changed = true;
  }

  // Zelfherstel: als een opgehaald contract geen geldig schip of geen contractlading meer heeft,
  // zet het veilig terug op 'open' zodat een contract NOOIT kan vastlopen.
  for (const contract of company.contracts) {
    if (contract.status === 'picked_up') {
      const ship = company.ships.find((s) => s.id === contract.assignedShipId);
      const carriedQty = ship?.contractCargo?.[contract.id] ?? 0;
      if (!ship || carriedQty <= 0) {
        contract.status = 'open';
        contract.assignedShipId = null;
        contract.pickedUpAtMs = null;
        if (ship?.contractCargo && contract.id in ship.contractCargo) {
          delete ship.contractCargo[contract.id];
        }
        changed = true;
        if (onRecoveredContract) onRecoveredContract(contract);
      }
    }
  }

  // Nieuwe speler (of eerste migratie van bestaande save): start meteen met 1 contract
  if (firstInit) {
    const initial = createSingleShippingContract(company, nowMs);
    if (initial) {
      company.contracts.push(initial);
      if (onNewContract) onNewContract(initial);
    }
    company.nextContractAtMs =
      company.contracts.length >= MAX_ACTIVE_CONTRACTS ? null : nowMs + CONTRACT_INTERVAL_MS;
    return true;
  }

  // Bij 3 contracten staat de timer stil
  if (company.contracts.length >= MAX_ACTIVE_CONTRACTS) {
    if (company.nextContractAtMs !== null) {
      company.nextContractAtMs = null;
      changed = true;
    }
    return changed;
  }

  // Minder dan 3 contracten: als timer stilstond (null) of ontbreekt, start nieuwe periode van 3 uur
  if (
    typeof company.nextContractAtMs !== 'number' ||
    !Number.isFinite(company.nextContractAtMs) ||
    company.nextContractAtMs <= 0
  ) {
    company.nextContractAtMs = nowMs + CONTRACT_INTERVAL_MS;
    return true;
  }

  // Elke verstreken 3 uur komt er 1 nieuw contract bij, tot maximaal 3
  let nextAt: number | null = company.nextContractAtMs;
  while (
    company.contracts.length < MAX_ACTIVE_CONTRACTS &&
    nextAt !== null &&
    nowMs >= nextAt
  ) {
    const nextCreatedAt: number = nextAt;
    const spawned = createSingleShippingContract(company, nextCreatedAt);
    if (!spawned) {
      nextAt = nowMs + CONTRACT_INTERVAL_MS;
      changed = true;
      break;
    }
    company.contracts.push(spawned);
    changed = true;
    if (onNewContract) onNewContract(spawned);

    if (company.contracts.length >= MAX_ACTIVE_CONTRACTS) {
      nextAt = null;
    } else {
      nextAt = nextCreatedAt + CONTRACT_INTERVAL_MS;
    }
  }
  company.nextContractAtMs = nextAt;

  return changed;
}

/**
 * Zet opgehaalde contracten van een verkocht schip automatisch terug naar 'open',
 * zodat ze nooit verloren gaan of vastlopen.
 */
export function releaseContractsForShip(
  company: CompanyState,
  shipId: string
): ShippingContract[] {
  if (!Array.isArray(company.contracts)) return [];
  const released: ShippingContract[] = [];
  for (const contract of company.contracts) {
    if (contract.status === 'picked_up' && contract.assignedShipId === shipId) {
      contract.status = 'open';
      contract.assignedShipId = null;
      contract.pickedUpAtMs = null;
      released.push(contract);
    }
  }
  return released;
}

export function formatContractCountdown(msRemaining: number): string {
  const safe = Math.max(0, Math.floor(msRemaining / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
