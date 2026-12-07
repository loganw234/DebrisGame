import { CURATED_ARTIFACTS, getCuratedArtifactById } from './catalog';
import { ActiveContract, GameState } from './types';

export const CONTRACT_DURATION_MS = 60 * 60 * 1000; // Legacy constant retained for backwards compatibility
export const CONTRACT_DEFAULT_LAUNCHES = 5; // Contracts expire by completed launches, not wall-clock time!
export const MUSEUM_CONTRACT_LAUNCHES = 6;
export const MAX_ACTIVE_CONTRACTS = 5;
export const OFFER_POOL_SIZE = 6;
export const SKY_LOCKDOWN_INSURANCE_MUL = 1.35; // +35% launch insurance surcharge during Sky Lockdown

export function buildLockdownEmergencyContract(nowMs = Date.now()): ActiveContract {
  return {
    id: `emergency_corridor_${nowMs.toString(36)}`,
    title: 'EMERGENCY CORRIDOR CLEARANCE (SKY LOCKDOWN)',
    description:
      'Punch an orbital corridor through the Kessler Lockdown: clear 12 debris fragments or derelicts in any active shell to restore commercial launch insurance and lift Sky Lockdown.',
    kind: 'eject_debris',
    targetCount: 12,
    progress: 0,
    targetShellId: 'leo',
    rewardCash: 1650,
    rewardResearch: 65,
    completed: false,
    source: 'agency',
    isEmergencyLockdown: true,
    remainingLaunches: 99,
    acceptedAtMs: nowMs,
  };
}

type ShellId = 'vleo' | 'leo' | 'sso' | 'meo' | 'geo';

const SHELL_LABEL: Record<ShellId, string> = {
  vleo: 'VLEO',
  leo: 'LEO',
  sso: 'SSO-X',
  meo: 'MEO',
  geo: 'GEO',
};

let offerSeq = 1;

function nextOfferId(prefix: string, nowMs: number): string {
  offerSeq += 1;
  return `${prefix}_${nowMs.toString(36)}_${offerSeq}`;
}

/**
 * Resolves the expected orbital ring for any contract (Agency or Museum).
 */
export function getContractExpectedShellId(c: ActiveContract): ShellId {
  if (c.targetShellId) return c.targetShellId;
  if (c.targetCatalogId) {
    const curated = getCuratedArtifactById(c.targetCatalogId);
    if (curated?.preferredShellId) return curated.preferredShellId;
  }
  return 'vleo';
}

export function formatContractRemainingLaunches(remainingLaunches?: number): string {
  const n = remainingLaunches ?? CONTRACT_DEFAULT_LAUNCHES;
  if (n <= 0) return 'EXPIRED';
  return n === 1 ? '1 launch left' : `${n} launches left`;
}

export function formatContractRemaining(expiresAtMs: number | undefined, nowMs = Date.now()): string {
  if (!expiresAtMs) return `${CONTRACT_DEFAULT_LAUNCHES} launches left`;
  const remSec = Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000));
  if (remSec <= 0) return 'EXPIRED';
  const mins = Math.floor(remSec / 60);
  const secs = remSec % 60;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

/**
 * Builds a curated Museum Acquisition offer targeting an un-exhibited artifact
 * (avoiding duplicates already active or on the offer board).
 */
export function buildMuseumOffer(
  state: GameState,
  nowMs: number,
  excludeCatalogIds: Set<string>,
  preferIndexOffset = 0
): ActiveContract {
  const exhibitedIds = new Set(
    state.recoveredCatalog.filter((r) => r.method === 'museum').map((r) => r.catalogId)
  );
  const hasArmor =
    state.unlockedTechIds.includes('tech_whipple') || state.unlockedTechIds.includes('tech_defense');
  const shellOrder: ShellId[] = hasArmor
    ? ['vleo', 'leo', 'sso', 'meo', 'geo']
    : ['vleo', 'leo', 'sso', 'meo', 'geo'];

  const pool = CURATED_ARTIFACTS.filter(
    (a) => !exhibitedIds.has(a.catalogId) && !excludeCatalogIds.has(a.catalogId)
  ).sort((a, b) => {
    const sa = shellOrder.indexOf(a.preferredShellId ?? 'vleo');
    const sb = shellOrder.indexOf(b.preferredShellId ?? 'vleo');
    if (sa !== sb) return sa - sb;
    return a.catalogNumber - b.catalogNumber;
  });

  // Gently prioritize reachable VLEO/LEO relics early while keeping higher rings visible
  const reachable = hasArmor
    ? pool
    : pool.filter((a) => a.preferredShellId === 'vleo' || a.preferredShellId === 'leo');
  const pickPool = reachable.length > 0 ? reachable : pool;
  const pick = pickPool.length > 0 ? pickPool[preferIndexOffset % pickPool.length] : null;

  if (!pick) {
    return {
      id: nextOfferId('offer_museum_open', nowMs),
      title: 'Curator Annex Grant: Any Intact Artifact',
      description:
        'Bring any tracked orbital relic home intact on a Mag-Lock Salvage Clamp for the rotating Museum annex.',
      kind: 'museum_maglock',
      targetCount: 1,
      progress: 0,
      targetShellId: 'vleo',
      rewardCash: 720,
      rewardResearch: 34,
      completed: false,
      source: 'museum',
      offerExpiresAtMs: nowMs + CONTRACT_DURATION_MS,
    };
  }

  const shellId: ShellId = pick.preferredShellId ?? 'vleo';
  const shellCode = SHELL_LABEL[shellId];
  const wingText = pick.origin === 'comical' ? 'Oddities Wing' : 'Historical Wing';
  return {
    id: nextOfferId(`offer_museum_${pick.catalogId}`, nowMs),
    title: `Museum Request: ${pick.name}`,
    description: `Locate ${pick.catalogId} in ${shellCode} and bring it home safely affixed to a Mag-Lock Salvage Clamp for the ${wingText}.`,
    kind: 'museum_maglock',
    targetCount: 1,
    progress: 0,
    targetShellId: shellId,
    targetCatalogId: pick.catalogId,
    rewardCash: Math.round(pick.salvageValue * 0.9 + 260),
    rewardResearch: Math.round(pick.researchValue * 0.75 + 14),
    completed: false,
    source: 'museum',
    offerExpiresAtMs: nowMs + CONTRACT_DURATION_MS,
  };
}

function buildAgencyOffer(state: GameState, nowMs: number, variantIdx: number): ActiveContract {
  const hasArmor =
    state.unlockedTechIds.includes('tech_whipple') || state.unlockedTechIds.includes('tech_defense');
  const hasDeepLift =
    state.unlockedTechIds.includes('tech_whipple') || state.unlockedTechIds.includes('tech_heavy_lift');

  const availableShells: ShellId[] = hasDeepLift
    ? ['vleo', 'leo', 'sso', 'meo', 'geo']
    : hasArmor
      ? ['vleo', 'leo', 'sso', 'meo']
      : ['vleo', 'leo'];

  const shellId = availableShells[variantIdx % availableShells.length];
  const code = SHELL_LABEL[shellId];
  const shellMul =
    shellId === 'geo' ? 2.4 : shellId === 'meo' ? 1.9 : shellId === 'sso' ? 1.55 : shellId === 'leo' ? 1.25 : 1.0;

  const template = variantIdx % 5;
  if (template === 0) {
    const qty = Math.round(18 + shellMul * 12);
    return {
      id: nextOfferId('offer_dust', nowMs),
      title: `${code} Particulate Sweep`,
      description: `Sweep and safely return ${qty} grains of <1 cm orbital micro-dust using Cork or Aerogel panels in ${code}.`,
      kind: 'sweep_dust',
      targetCount: qty,
      progress: 0,
      targetShellId: shellId,
      rewardCash: Math.round(310 * shellMul),
      rewardResearch: Math.round(14 * shellMul),
      completed: false,
      source: 'agency',
      offerExpiresAtMs: nowMs + CONTRACT_DURATION_MS,
    };
  }
  if (template === 1) {
    const qty = Math.round(8 + shellMul * 5);
    return {
      id: nextOfferId('offer_eject', nowMs),
      title: `${code} Orbital De-Orbit Clearance`,
      description: `Vaporize or eject ${qty} debris pieces into atmospheric re-entry or orbital exit during missions in ${code}.`,
      kind: 'eject_debris',
      targetCount: qty,
      progress: 0,
      targetShellId: shellId,
      rewardCash: Math.round(420 * shellMul),
      rewardResearch: Math.round(18 * shellMul),
      completed: false,
      source: 'agency',
      offerExpiresAtMs: nowMs + CONTRACT_DURATION_MS,
    };
  }
  if (template === 2) {
    const qty = shellId === 'vleo' || shellId === 'leo' ? 1 : 2;
    return {
      id: nextOfferId('offer_cat', nowMs),
      title: `${code} Tracked Derelict Disposal`,
      description: `Force into re-entry, exit from orbit, or return ${qty} tracked purple catalog object${qty > 1 ? 's' : ''} (OBJ-#####) from ${code}.`,
      kind: 'return_catalog',
      targetCount: qty,
      progress: 0,
      targetShellId: shellId,
      rewardCash: Math.round(540 * shellMul * (qty > 1 ? 1.35 : 1)),
      rewardResearch: Math.round(24 * shellMul),
      completed: false,
      source: 'agency',
      offerExpiresAtMs: nowMs + CONTRACT_DURATION_MS,
    };
  }
  if (template === 3) {
    const qty = Math.round(10 + shellMul * 5);
    return {
      id: nextOfferId('offer_bulk', nowMs),
      title: `${code} Cork & Fragment Sample Haul`,
      description: `Embed and safely return ${qty} micro/small fragments (or dust batches) from ${code} back to the surface.`,
      kind: 'bulk_small',
      targetCount: qty,
      progress: 0,
      targetShellId: shellId,
      rewardCash: Math.round(370 * shellMul),
      rewardResearch: Math.round(16 * shellMul),
      completed: false,
      source: 'agency',
      offerExpiresAtMs: nowMs + CONTRACT_DURATION_MS,
    };
  }
  return {
    id: nextOfferId('offer_land', nowMs),
    title: `Precision Home Pad Touchdown (${code})`,
    description: `Complete a clean orbital mission through ${code} and land safely back at Home Spaceport for hull refurbishment.`,
    kind: 'clean_landing',
    targetCount: 1,
    progress: 0,
    targetShellId: shellId,
    rewardCash: Math.round(320 * shellMul),
    rewardResearch: Math.round(12 * shellMul),
    completed: false,
    source: 'agency',
    offerExpiresAtMs: nowMs + CONTRACT_DURATION_MS,
  };
}

/**
 * Migrates legacy timestamped contracts to launch-based expiry, prunes any uncompleted
 * contracts with 0 launches left (ZERO penalty!), and ensures the offer pool is stocked.
 * Never expires contracts based on wall-clock time while a tab is closed!
 */
export function pruneExpiredContracts(state: GameState, nowMs = Date.now()): boolean {
  let changed = false;

  // 1. Migrate any legacy active contract missing remainingLaunches
  for (const c of state.contracts) {
    if (!c.completed && typeof c.remainingLaunches !== 'number') {
      c.remainingLaunches = c.source === 'museum' ? MUSEUM_CONTRACT_LAUNCHES : CONTRACT_DEFAULT_LAUNCHES;
      changed = true;
    }
  }

  // 2. Quietly remove any uncompleted active contracts at <= 0 launches left (zero consequence!)
  const beforeActive = state.contracts.length;
  state.contracts = state.contracts.filter((c) => {
    if (c.completed) return true;
    if (typeof c.remainingLaunches === 'number' && c.remainingLaunches <= 0) return false;
    return true;
  });
  if (state.contracts.length !== beforeActive) {
    changed = true;
  }

  // 3. Ensure available board offers are stocked
  if (!state.contractOffers || state.contractOffers.length < OFFER_POOL_SIZE) {
    ensureContractOffers(state, nowMs, false);
    changed = true;
  }

  return changed;
}

/**
 * Advances launch-based contract timers after each completed mission!
 * Decrements remainingLaunches on uncompleted active contracts, quietly retires any hitting 0
 * with ZERO penalty, and refreshes available board offers naturally.
 */
export function advanceContractLaunches(state: GameState, nowMs = Date.now()): boolean {
  let changed = false;
  for (const c of state.contracts) {
    if (c.completed) continue;
    const prev = typeof c.remainingLaunches === 'number'
      ? c.remainingLaunches
      : c.source === 'museum'
        ? MUSEUM_CONTRACT_LAUNCHES
        : CONTRACT_DEFAULT_LAUNCHES;
    c.remainingLaunches = prev - 1;
    changed = true;
  }
  const pruned = pruneExpiredContracts(state, nowMs);
  return changed || pruned;
}

/**
 * Fills (or force-refreshes) the selectable Available Offers pool (2 Museum + 4 Agency offers).
 */
export function ensureContractOffers(state: GameState, nowMs = Date.now(), forceRefresh = false): void {
  if (forceRefresh || !state.contractOffers) {
    state.contractOffers = [];
  }

  const usedCatalogIds = new Set<string>();
  for (const c of state.contracts) {
    if (!c.completed && c.targetCatalogId) usedCatalogIds.add(c.targetCatalogId);
  }
  for (const o of state.contractOffers) {
    if (o.targetCatalogId) usedCatalogIds.add(o.targetCatalogId);
  }

  // Ensure at least 2 Museum Acquisition Offers on the board
  let museumOfferCount = state.contractOffers.filter((o) => o.source === 'museum').length;
  let mIdx = Math.floor(nowMs / 1000) % 7;
  while (museumOfferCount < 2 && state.contractOffers.length < OFFER_POOL_SIZE) {
    const offer = buildMuseumOffer(state, nowMs, usedCatalogIds, mIdx++);
    if (offer.targetCatalogId) usedCatalogIds.add(offer.targetCatalogId);
    state.contractOffers.push(offer);
    museumOfferCount += 1;
  }

  // Fill remaining slots with varied Agency Orbital Cleanup offers
  let seed = (Math.floor(nowMs / 1000) + state.missionCount * 3 + offerSeq) % 25;
  while (state.contractOffers.length < OFFER_POOL_SIZE) {
    const offer = buildAgencyOffer(state, nowMs, seed++);
    state.contractOffers.push(offer);
  }
}

export function acceptContractOffer(state: GameState, offerId: string, nowMs = Date.now()): boolean {
  const activeCount = state.contracts.filter((c) => !c.completed).length;
  if (activeCount >= MAX_ACTIVE_CONTRACTS) return false;
  const offers = state.contractOffers ?? [];
  const idx = offers.findIndex((o) => o.id === offerId);
  if (idx === -1) return false;

  const [picked] = offers.splice(idx, 1);
  const launches = picked.source === 'museum' ? MUSEUM_CONTRACT_LAUNCHES : CONTRACT_DEFAULT_LAUNCHES;
  state.contracts.push({
    ...picked,
    remainingLaunches: picked.remainingLaunches ?? launches,
    acceptedAtMs: nowMs,
    expiresAtMs: undefined,
    offerExpiresAtMs: undefined,
  });
  ensureContractOffers(state, nowMs, false);
  return true;
}

export function abandonActiveContract(state: GameState, contractId: string): boolean {
  const idx = state.contracts.findIndex((c) => c.id === contractId && !c.completed);
  if (idx === -1) return false;
  state.contracts.splice(idx, 1);
  return true;
}
