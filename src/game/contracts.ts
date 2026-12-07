import { CURATED_ARTIFACTS, getCuratedArtifactById } from './catalog';
import { ActiveContract, ContractPlaystyle, GameState, MissionSummary } from './types';

export const CONTRACT_DURATION_MS = 60 * 60 * 1000; // Legacy constant retained for backwards compatibility
export const CONTRACT_DEFAULT_LAUNCHES = 5; // Contracts expire by completed launches, not wall-clock time!
export const MUSEUM_CONTRACT_LAUNCHES = 6;
export const MAX_ACTIVE_CONTRACTS = 5;
export const OFFER_POOL_SIZE = 8; // 2 Museum + 6 balanced Agency offers spanning playstyles & bands
export const SKY_LOCKDOWN_INSURANCE_MUL = 1.35; // +35% launch insurance surcharge during Sky Lockdown

export type ContractShellId = 'vleo' | 'leo' | 'sso' | 'meo' | 'geo';

const SHELL_LABEL: Record<ContractShellId, string> = {
  vleo: 'VLEO',
  leo: 'LEO',
  sso: 'SSO-X',
  meo: 'MEO',
  geo: 'GEO',
};

const SHELL_RANK: Record<ContractShellId, number> = {
  vleo: 0,
  leo: 1,
  sso: 2,
  meo: 3,
  geo: 4,
};

let offerSeq = 1;

function nextOfferId(prefix: string, nowMs: number): string {
  offerSeq += 1;
  return `${prefix}_${nowMs.toString(36)}_${offerSeq}`;
}

export function normalizeContractShellId(shellId?: string): ContractShellId {
  if (!shellId) return 'vleo';
  const low = shellId.toLowerCase();
  if (low === 'shrapnel' || low === 'sso' || low === 'sso-x') return 'sso';
  if (low === 'leo' || low === 'meo' || low === 'geo' || low === 'vleo') return low;
  return 'vleo';
}

export function shellIdToFlightPlanId(shellId: string): string {
  const norm = normalizeContractShellId(shellId);
  return norm === 'sso' ? 'shrapnel' : norm;
}

export function getShellTierRank(shellId?: string): number {
  return SHELL_RANK[normalizeContractShellId(shellId)];
}

export function getContractPlaystyle(c: ActiveContract): ContractPlaystyle {
  if (c.playstyle) return c.playstyle;
  if (c.source === 'museum') return 'salvage';
  switch (c.kind) {
    case 'sweep_dust':
    case 'bulk_small':
    case 'return_intact_catalog':
    case 'grapple_haul':
    case 'museum_maglock':
      return 'salvage';
    case 'eject_debris':
    case 'deorbit_catalog':
      return 'disposal';
    case 'avert_conjunction':
    case 'safe_hazard_ops':
    case 'armored_no_shear':
    case 'clean_landing':
      return 'tactical';
    case 'return_catalog':
    case 'flexible_clearance':
    default:
      return 'any';
  }
}

export function buildLockdownEmergencyContract(nowMs = Date.now()): ActiveContract {
  return {
    id: `emergency_corridor_${nowMs.toString(36)}`,
    title: 'EMERGENCY CORRIDOR CLEARANCE (SKY LOCKDOWN)',
    description:
      'Punch an orbital corridor through the Kessler Lockdown: clear 12 debris fragments or derelicts by any method (return, vaporize, or de-orbit) in any shell to lift Sky Lockdown.',
    kind: 'flexible_clearance',
    playstyle: 'any',
    recommendedTech: 'Whipple Armor · Point-Defense · Any Tool',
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

/**
 * Resolves the expected orbital ring for any contract (Agency or Museum).
 */
export function getContractExpectedShellId(c: ActiveContract): ContractShellId {
  if (c.targetShellId) return normalizeContractShellId(c.targetShellId);
  if (c.targetCatalogId) {
    const curated = getCuratedArtifactById(c.targetCatalogId);
    if (curated?.preferredShellId) return normalizeContractShellId(curated.preferredShellId);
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
 * Determines which orbital bands should appear on the player's contract board
 * based on unlocked tech tier, proven shells, and mission count — ensuring midgame
 * naturally opens SSO-X, MEO, and GEO without stalling on VLEO repeats.
 */
export function getAvailableContractShells(state: GameState): ContractShellId[] {
  const has = (id: string) => state.unlockedTechIds.includes(id);
  const proven = new Set((state.provenShellIds ?? []).map((id) => normalizeContractShellId(id)));
  const shells: ContractShellId[] = ['vleo', 'leo'];

  const ssoReady =
    state.isSandbox ||
    has('tech_whipple') ||
    has('tech_defense') ||
    has('tech_laser') ||
    has('tech_net') ||
    has('tech_heatshield') ||
    has('tech_dragsail') ||
    proven.has('leo') ||
    proven.has('sso') ||
    state.missionCount >= 3;
  if (ssoReady) shells.push('sso');

  const meoReady =
    state.isSandbox ||
    has('tech_recovery') ||
    has('tech_ion') ||
    has('tech_heavy_lift') ||
    has('tech_whipple') ||
    proven.has('sso') ||
    proven.has('meo') ||
    state.missionCount >= 6;
  if (meoReady) shells.push('meo');

  const geoReady =
    state.isSandbox ||
    has('tech_ion') ||
    has('tech_heavy_lift') ||
    has('tech_autopilot') ||
    proven.has('meo') ||
    proven.has('geo') ||
    state.missionCount >= 9;
  if (geoReady) shells.push('geo');

  return shells;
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
  const availableShells = new Set(getAvailableContractShells(state));
  const shellOrder: ContractShellId[] = ['vleo', 'leo', 'sso', 'meo', 'geo'];

  const pool = CURATED_ARTIFACTS.filter(
    (a) => !exhibitedIds.has(a.catalogId) && !excludeCatalogIds.has(a.catalogId)
  ).sort((a, b) => {
    const sa = shellOrder.indexOf(normalizeContractShellId(a.preferredShellId));
    const sb = shellOrder.indexOf(normalizeContractShellId(b.preferredShellId));
    if (sa !== sb) return sa - sb;
    return a.catalogNumber - b.catalogNumber;
  });

  const reachable = pool.filter((a) => availableShells.has(normalizeContractShellId(a.preferredShellId)));
  const pickPool = reachable.length > 0 ? reachable : pool;
  const pick = pickPool.length > 0 ? pickPool[preferIndexOffset % pickPool.length] : null;

  if (!pick) {
    return {
      id: nextOfferId('offer_museum_open', nowMs),
      title: 'Curator Annex Grant: Any Intact Artifact',
      description:
        'Bring any tracked orbital relic home intact on a Mag-Lock Salvage Clamp for the rotating Museum annex.',
      kind: 'museum_maglock',
      playstyle: 'salvage',
      recommendedTech: 'Mag-Lock Salvage Clamp',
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

  const shellId: ContractShellId = normalizeContractShellId(pick.preferredShellId);
  const shellCode = SHELL_LABEL[shellId];
  const wingText = pick.origin === 'comical' ? 'Oddities Wing' : 'Historical Wing';
  return {
    id: nextOfferId(`offer_museum_${pick.catalogId}`, nowMs),
    title: `Museum Request: ${pick.name}`,
    description: `Locate ${pick.catalogId} in ${shellCode} and bring it home intact on a Mag-Lock Salvage Clamp for the ${wingText}.`,
    kind: 'museum_maglock',
    playstyle: 'salvage',
    recommendedTech: shellId === 'sso' || shellId === 'meo' || shellId === 'geo' ? 'Mag-Lock + Net / Armor' : 'Mag-Lock Salvage Clamp',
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

/**
 * Generates a band-tailored, tech-aware Agency contract suited to the chosen orbital ring
 * AND playstyle ('salvage' intact return, 'disposal' de-orbit/vaporize, 'tactical' hazards/ops,
 * or 'any' open-ended method) so players can always fly how they like without midgame monotony.
 */
export function buildBandAgencyOffer(
  state: GameState,
  shellId: ContractShellId,
  playstyle: ContractPlaystyle,
  nowMs: number,
  variantIdx = 0
): ActiveContract {
  const has = (id: string) => state.unlockedTechIds.includes(id);
  const code = SHELL_LABEL[shellId];
  const shellMul =
    shellId === 'geo' ? 2.6 : shellId === 'meo' ? 2.0 : shellId === 'sso' ? 1.6 : shellId === 'leo' ? 1.25 : 1.0;

  const base = {
    progress: 0,
    targetShellId: shellId,
    completed: false,
    source: 'agency' as const,
    playstyle,
    offerExpiresAtMs: nowMs + CONTRACT_DURATION_MS,
  };

  // === 1. VLEO (Dust Band · Tier 0-1: Cork, Aerogel, Starter Cannon, Cable Harpoon) ===
  if (shellId === 'vleo') {
    if (playstyle === 'salvage') {
      if (has('tech_grapple') && variantIdx % 2 === 1) {
        return {
          ...base,
          id: nextOfferId('vleo_grapple', nowMs),
          title: 'VLEO Cable Harpoon Recovery',
          description:
            'Reel in and secure 3 compact scrap pieces or flecks in VLEO using a Cable Harpoon Winch or Magnetic Tractor.',
          kind: 'grapple_haul',
          recommendedTech: 'Cable Harpoon Winch / Tractor',
          targetCount: 3,
          rewardCash: 410,
          rewardResearch: 19,
        };
      }
      const useAero = has('tech_aerogel');
      return {
        ...base,
        id: nextOfferId('vleo_dust', nowMs),
        title: useAero ? 'VLEO High-Yield Aerogel Dust Sweep' : 'VLEO Particulate Cork Sweep',
        description: useAero
          ? 'Sweep and return 40 grains of <1 cm orbital micro-dust from VLEO using Silica Aerogel or Cork pads.'
          : 'Sweep and safely return 26 grains of <1 cm orbital micro-dust using Thick Cork panels in VLEO.',
        kind: 'sweep_dust',
        recommendedTech: useAero ? 'Silica Aerogel / Cork' : 'Thick Cork Scoop',
        targetCount: useAero ? 40 : 26,
        rewardCash: useAero ? 430 : 320,
        rewardResearch: useAero ? 19 : 14,
      };
    }
    if (playstyle === 'disposal') {
      return {
        ...base,
        id: nextOfferId('vleo_burn', nowMs),
        title: 'VLEO Atmospheric Burn-Up Sweep',
        description:
          'Vaporize or knock 12 micro/small fragments into VLEO atmospheric re-entry using Kinetic PD, Laser, or retrograde nudges.',
        kind: 'eject_debris',
        recommendedTech: has('tech_laser') ? 'Laser Nudger / Kinetic PD' : 'Kinetic PD Cannon',
        targetCount: 12,
        rewardCash: 380,
        rewardResearch: 16,
      };
    }
    if (playstyle === 'tactical') {
      return {
        ...base,
        id: nextOfferId('vleo_clean_pad', nowMs),
        title: 'VLEO Clean-Hull Spaceport Return',
        description:
          'Complete a VLEO sweep and touch down safely at Home Spaceport with zero sheared hull segments.',
        kind: 'armored_no_shear',
        recommendedTech: 'Truss Bracing · Drogue Chute',
        targetCount: 1,
        rewardCash: 360,
        rewardResearch: 16,
      };
    }
    return {
      ...base,
      id: nextOfferId('vleo_flex', nowMs),
      title: 'VLEO Open Cleanup Drive (Any Method)',
      description:
        'Clear 16 debris items in VLEO however you prefer — cork/aerogel returns, cannon vaporizations, and de-orbits all count.',
      kind: 'flexible_clearance',
      recommendedTech: 'Any VLEO Rig',
      targetCount: 16,
      rewardCash: 370,
      rewardResearch: 16,
    };
  }

  // === 2. LEO (Comm Ring · Tier 1-2: Mag-Lock, Harpoon, Magnet, Laser, Aerogel, Nets) ===
  if (shellId === 'leo') {
    if (playstyle === 'salvage') {
      if (has('tech_mag_storage') && variantIdx % 2 === 0) {
        return {
          ...base,
          id: nextOfferId('leo_intact', nowMs),
          title: 'LEO Intact Satellite Salvage',
          description:
            'Bring 1 tracked LEO catalog derelict home intact on a Mag-Lock Salvage Clamp for full hardware teardown.',
          kind: 'return_intact_catalog',
          recommendedTech: 'Mag-Lock Clamp · Capture Net',
          targetCount: 1,
          rewardCash: 740,
          rewardResearch: 32,
        };
      }
      return {
        ...base,
        id: nextOfferId('leo_haul', nowMs),
        title: 'LEO Comm-Ring Fragment Haul',
        description:
          'Embed and safely return 16 fragments (or micro-dust batches) from the LEO Comm Ring back to surface recovery.',
        kind: 'bulk_small',
        recommendedTech: has('tech_aerogel') ? 'Silica Aerogel / Cork' : 'Reinforced Cork + Harpoon',
        targetCount: 16,
        rewardCash: 510,
        rewardResearch: 22,
      };
    }
    if (playstyle === 'disposal') {
      const hasTool = has('tech_dragsail') || has('tech_laser');
      if (variantIdx % 2 === 0) {
        return {
          ...base,
          id: nextOfferId('leo_deorbit_cat', nowMs),
          title: 'LEO Derelict De-Orbit Order',
          description:
            'Force 1 tracked LEO catalog object into atmospheric burn-up or orbital exit using Drag-Sails [V], Laser ablation, or Tractor slings — no haul-home needed.',
          kind: 'deorbit_catalog',
          recommendedTech: hasTool ? 'Drag-Sail [V] / Laser Nudger' : 'Tractor Sling / Retro-Push',
          targetCount: 1,
          rewardCash: 660,
          rewardResearch: 28,
        };
      }
      return {
        ...base,
        id: nextOfferId('leo_vaporize', nowMs),
        title: 'LEO Shrapnel Ablation & Clear',
        description:
          'Vaporize or de-orbit 15 debris pieces in LEO to keep commercial telecom corridors open.',
        kind: 'eject_debris',
        recommendedTech: has('tech_laser') ? 'Laser Ablation Nudger' : 'Kinetic PD Cannon',
        targetCount: 15,
        rewardCash: 540,
        rewardResearch: 24,
      };
    }
    if (playstyle === 'tactical') {
      if (variantIdx % 2 === 0) {
        return {
          ...base,
          id: nextOfferId('leo_conj', nowMs),
          title: 'LEO Conjunction Rapid Intercept',
          description:
            'Intercept and avert 1 live Conjunction Alert before countdown expires — deflect, net, Drag-Sail, or clamp either converging derelict.',
          kind: 'avert_conjunction',
          recommendedTech: 'Drag-Sail [V] / Net [N] / RCS',
          targetCount: 1,
          rewardCash: 720,
          rewardResearch: 34,
        };
      }
      return {
        ...base,
        id: nextOfferId('leo_haz', nowMs),
        title: 'LEO Safe Hazard Containment',
        description:
          'Clear or recover 2 tracked LEO derelicts (or 8 fragments) with ZERO pressurized hydrazine tank detonations.',
        kind: 'safe_hazard_ops',
        recommendedTech: 'Drag-Sail [V] / Tractor (Avoid Weapons on Tanks)',
        targetCount: 2,
        rewardCash: 680,
        rewardResearch: 30,
      };
    }
    return {
      ...base,
      id: nextOfferId('leo_flex', nowMs),
      title: 'LEO Comm Corridor Cleanup (Any Method)',
      description:
        'Remove 1 tracked LEO catalog derelict by ANY method — haul it home intact on a Mag-Lock OR push/Drag-Sail it into re-entry.',
      kind: 'return_catalog',
      recommendedTech: 'Mag-Lock, Drag-Sail, Laser, or Tractor',
      targetCount: 1,
      rewardCash: 640,
      rewardResearch: 28,
    };
  }

  // === 3. SSO-X (Cross-Orbit Shrapnel Belt · Tier 2-3: Whipple Armor, Rotary PD, Nets, Drag-Sails, Heat Shield) ===
  if (shellId === 'sso') {
    if (playstyle === 'salvage') {
      if (has('tech_mag_storage') && variantIdx % 2 === 0) {
        return {
          ...base,
          id: nextOfferId('sso_intact', nowMs),
          title: has('tech_net') ? 'SSO-X High-Spin & Wreck Intact Recovery' : 'SSO-X Armored Intact Salvage',
          description: has('tech_net')
            ? 'Stabilize tumbling cross-orbit hardware with a Capture Net [N] and bring 1 tracked SSO-X derelict home intact.'
            : 'Haul 1 tracked SSO-X catalog derelict home intact on a Mag-Lock Salvage Clamp through the shrapnel storm.',
          kind: 'return_intact_catalog',
          recommendedTech: has('tech_net') ? 'Capture Net [N] + Mag-Lock + Whipple' : 'Mag-Lock + Whipple Armor',
          targetCount: 1,
          rewardCash: 980,
          rewardResearch: 44,
        };
      }
      return {
        ...base,
        id: nextOfferId('sso_aero_haul', nowMs),
        title: 'SSO-X Hypervelocity Fragment Collection',
        description:
          'Trap and safely return 20 high-speed cross-orbit fragments or micro-dust batches from SSO-X.',
        kind: 'bulk_small',
        recommendedTech: 'Silica Aerogel + Whipple Shield',
        targetCount: 20,
        rewardCash: 780,
        rewardResearch: 34,
      };
    }
    if (playstyle === 'disposal') {
      if (variantIdx % 2 === 0) {
        return {
          ...base,
          id: nextOfferId('sso_deorbit', nowMs),
          title: 'SSO-X Drag-Sail & Laser De-Orbit Wave',
          description:
            'De-orbit or push out of orbit 2 tracked SSO-X derelicts using Drag-Sails [V] or Laser Ablation — skip heavy return mass.',
          kind: 'deorbit_catalog',
          recommendedTech: 'Drag-Sail Pod [V] / Laser Nudger',
          targetCount: 2,
          rewardCash: 1020,
          rewardResearch: 45,
        };
      }
      return {
        ...base,
        id: nextOfferId('sso_pd', nowMs),
        title: 'SSO-X Point-Defense Shrapnel Screen',
        description:
          'Vaporize or eject 22 cross-orbit bolts & fragments in SSO-X using Rotary PD, Kinetic Cannons, or Laser.',
        kind: 'eject_debris',
        recommendedTech: has('tech_defense') ? 'Rotary PD Auto-Turret / Laser' : 'Kinetic PD + Whipple',
        targetCount: 22,
        rewardCash: 820,
        rewardResearch: 36,
      };
    }
    if (playstyle === 'tactical') {
      if (variantIdx % 2 === 0) {
        return {
          ...base,
          id: nextOfferId('sso_armored', nowMs),
          title: 'SSO-X Zero-Shear Armored Sweep',
          description:
            'Fly a mission into the lethal SSO-X cross-orbit belt and land safely at surface with ZERO sheared parts or panels.',
          kind: 'armored_no_shear',
          recommendedTech: 'Whipple Shields · Bulkheads · Rotary PD',
          targetCount: 1,
          rewardCash: 890,
          rewardResearch: 40,
        };
      }
      return {
        ...base,
        id: nextOfferId('sso_conj', nowMs),
        title: 'SSO-X Conjunction Firebreak',
        description:
          'Prevent 1 live cross-orbit Conjunction Alert in SSO-X (or higher) before chain fragmentation triggers.',
        kind: 'avert_conjunction',
        recommendedTech: 'Drag-Sail [V] / Capture Net [N]',
        targetCount: 1,
        rewardCash: 960,
        rewardResearch: 44,
      };
    }
    return {
      ...base,
      id: nextOfferId('sso_flex', nowMs),
      title: 'SSO-X Shrapnel Belt Clearance (Any Method)',
      description:
        'Clear 24 debris objects or derelicts in SSO-X by any combination of intact capture, PD vaporization, or de-orbit.',
      kind: 'flexible_clearance',
      recommendedTech: 'Whipple Armor + Any Capture or Disposal Tool',
      targetCount: 24,
      rewardCash: 860,
      rewardResearch: 38,
    };
  }

  // === 4. MEO (Derelict Belt · Tier 3-4: Valkyrie/Ion, Dual Mag-Rack, Heat Shield, Drag-Sail) ===
  if (shellId === 'meo') {
    if (playstyle === 'salvage') {
      const wantTwo = has('tech_heavy_lift');
      return {
        ...base,
        id: nextOfferId('meo_salvage', nowMs),
        title: wantTwo ? 'MEO Dual-Clamp Heavy Salvage Haul' : 'MEO Intact Multi-Module Recovery',
        description: wantTwo
          ? 'Bring 2 tracked MEO derelicts or Multi-Module wrecks home intact across one or more flights for full heavy-salvage pay.'
          : 'Bring 1 heavy MEO derelict or Multi-Module Station Wreck home intact on a Mag-Lock Clamp & Heavy Chute.',
        kind: 'return_intact_catalog',
        recommendedTech: wantTwo ? 'Dual Mag-Dock Rack + Heat Shield' : 'Mag-Lock + Heavy Chute + Heat Shield',
        targetCount: wantTwo ? 2 : 1,
        rewardCash: wantTwo ? 1750 : 1220,
        rewardResearch: wantTwo ? 74 : 52,
      };
    }
    if (playstyle === 'disposal') {
      return {
        ...base,
        id: nextOfferId('meo_disposal', nowMs),
        title: 'MEO Graveyard De-Orbit & Escape Boost',
        description:
          'Dispose of 2 tracked MEO derelicts by pushing them into re-entry OR boosting them into orbital exit — zero return haul required.',
        kind: 'deorbit_catalog',
        recommendedTech: 'Ion Thruster · Laser Nudger · Drag-Sail [V]',
        targetCount: 2,
        rewardCash: 1340,
        rewardResearch: 56,
      };
    }
    if (playstyle === 'tactical') {
      return {
        ...base,
        id: nextOfferId('meo_haz', nowMs),
        title: 'MEO Volatile Tank Safe-Disposal Ops',
        description:
          'Dispose of or recover 2 tracked MEO derelicts with ZERO pressurized hydrazine tank detonations.',
        kind: 'safe_hazard_ops',
        recommendedTech: 'Drag-Sail [V] / Tractor / Capture Net [N]',
        targetCount: 2,
        rewardCash: 1290,
        rewardResearch: 58,
      };
    }
    return {
      ...base,
      id: nextOfferId('meo_flex', nowMs),
      title: 'MEO Derelict Belt Reduction (Any Method)',
      description:
        'Remove 2 tracked MEO catalog objects however you prefer — haul intact for salvage, Drag-Sail into re-entry, or boost to orbital exit.',
      kind: 'return_catalog',
      recommendedTech: 'Valkyrie / Ion · Any Disposal or Salvage Rig',
      targetCount: 2,
      rewardCash: 1260,
      rewardResearch: 54,
    };
  }

  // === 5. GEO (Graveyard Ring · Tier 4-5: Titan Heavy Booster, Jumbo Tank, Ion Thruster, Dual Mag-Rack) ===
  if (playstyle === 'salvage') {
    return {
      ...base,
      id: nextOfferId('geo_salvage', nowMs),
      title: 'GEO Heavy-Lift Historic Recovery',
      description:
        'Mount a deep-orbit heavy lifter and bring 2 tracked GEO graveyard satellites home intact through high-energy re-entry.',
      kind: 'return_intact_catalog',
      recommendedTech: 'Titan Booster / Jumbo Tank · Heat Shield · Dual Mag-Rack',
      targetCount: 2,
      rewardCash: Math.round(920 * shellMul),
      rewardResearch: Math.round(38 * shellMul),
    };
  }
  if (playstyle === 'disposal') {
    return {
      ...base,
      id: nextOfferId('geo_escape', nowMs),
      title: 'GEO Graveyard Escape & Disposal Mandate',
      description:
        'Push 3 tracked GEO graveyard derelicts out to orbital escape or down into atmospheric re-entry — ideal for nimble Ion / Laser / Drag-Sail rigs.',
      kind: 'deorbit_catalog',
      recommendedTech: 'Hall-Effect Ion · Laser Nudger · Drag-Sail [V]',
      targetCount: 3,
      rewardCash: Math.round(860 * shellMul),
      rewardResearch: Math.round(36 * shellMul),
    };
  }
  if (playstyle === 'tactical') {
    return {
      ...base,
      id: nextOfferId('geo_tactical', nowMs),
      title: 'GEO Zero-Shear Deep-Orbit Expedition',
      description:
        'Complete a full GEO graveyard sortie and return to Home Spaceport intact with zero sheared hull parts.',
      kind: 'armored_no_shear',
      recommendedTech: 'Ablative Heat Shield · Whipple Armor · Heavy Chute',
      targetCount: 1,
      rewardCash: Math.round(720 * shellMul),
      rewardResearch: Math.round(32 * shellMul),
    };
  }
  return {
    ...base,
    id: nextOfferId('geo_flex', nowMs),
    title: `${code} Graveyard Mandate (Any Method)`,
    description:
      'Clear 3 tracked GEO catalog objects by any mix of intact Mag-Lock recovery, re-entry de-orbit, or graveyard escape boost.',
    kind: 'return_catalog',
    recommendedTech: 'Any Deep-Orbit Salvage or Disposal Rig',
    targetCount: 3,
    rewardCash: Math.round(840 * shellMul),
    rewardResearch: Math.round(35 * shellMul),
  };
}

/**
 * Evaluates all active contracts against a completed MissionSummary with shell-tier awareness
 * (flying the target band OR any deeper/harder band counts cleanly; Lockdown contracts count anywhere).
 */
export function evaluateContractsAfterMission(
  state: GameState,
  s: MissionSummary
): { contractCash: number; contractRp: number; emergencyCompleted: boolean } {
  pruneExpiredContracts(state);
  let contractCash = 0;
  let contractRp = 0;
  let emergencyCompleted = false;

  const flownRank = getShellTierRank(s.targetShellId);
  const landed = s.outcome === 'landed';
  const catalogClearedTotal =
    (landed ? s.catalogReturned.length : 0) + s.catalogDeorbited.length + s.catalogExited.length;
  const debrisDisposedTotal = s.debrisVaporized + s.debrisEjected;
  const landedSmallTotal = landed ? s.microCaptured + s.smallCaptured + Math.floor(s.dustCaptured / 5) : 0;

  for (const c of state.contracts) {
    if (c.completed) continue;

    // Band match: Emergency Lockdown counts everywhere; other band contracts count at target ring OR deeper!
    const reqRank = c.isEmergencyLockdown ? 0 : getShellTierRank(getContractExpectedShellId(c));
    const bandMatches = c.isEmergencyLockdown || flownRank >= reqRank;
    if (!bandMatches && c.kind !== 'museum_maglock' && c.kind !== 'avert_conjunction') {
      continue;
    }

    if (c.kind === 'bulk_small' && landed) {
      c.progress += landedSmallTotal;
    } else if (c.kind === 'sweep_dust' && landed) {
      c.progress += s.dustCaptured;
    } else if (c.kind === 'eject_debris') {
      c.progress += debrisDisposedTotal;
    } else if (c.kind === 'clean_landing' && landed && s.landingZone?.kind === 'spaceport') {
      c.progress += 1;
    } else if (c.kind === 'return_catalog') {
      c.progress += catalogClearedTotal;
    } else if (c.kind === 'return_intact_catalog' && landed) {
      c.progress += s.catalogReturned.length;
    } else if (c.kind === 'deorbit_catalog') {
      c.progress += s.catalogDeorbited.length + s.catalogExited.length;
    } else if (c.kind === 'flexible_clearance') {
      c.progress += landedSmallTotal + debrisDisposedTotal + catalogClearedTotal;
    } else if (c.kind === 'avert_conjunction') {
      c.progress += s.conjunctionsPrevented;
    } else if (c.kind === 'safe_hazard_ops') {
      if ((s.volatileDetonatedCount ?? 0) === 0) {
        const safeHandled =
          catalogClearedTotal + Math.floor((debrisDisposedTotal + (landed ? s.smallCaptured : 0)) / 4);
        c.progress += safeHandled;
      }
    } else if (c.kind === 'armored_no_shear') {
      if (landed && (s.shearedSegmentCount ?? 0) === 0) {
        c.progress += 1;
      }
    } else if (c.kind === 'grapple_haul') {
      c.progress += s.grappleCatches ?? 0;
    } else if (c.kind === 'museum_maglock' && landed) {
      if (c.targetCatalogId === 'EDU-0002') {
        if (s.paintFleckEmbedded || s.catalogMuseumReturned.some((cat) => cat.catalogId === 'EDU-0002')) {
          c.progress += 1;
        }
      } else if (c.targetCatalogId) {
        const hit = s.catalogMuseumReturned.some((cat) => cat.catalogId === c.targetCatalogId);
        if (hit) c.progress += 1;
      } else {
        c.progress += s.catalogMuseumReturned.length;
      }
    }

    if (c.progress >= c.targetCount) {
      c.progress = c.targetCount;
      c.completed = true;
      contractCash += c.rewardCash;
      contractRp += c.rewardResearch;
      if (c.isEmergencyLockdown) {
        emergencyCompleted = true;
      }
    }
  }

  return { contractCash, contractRp, emergencyCompleted };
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
    if (c.isEmergencyLockdown) return true;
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
    if (c.completed || c.isEmergencyLockdown) continue;
    const prev =
      typeof c.remainingLaunches === 'number'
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
 * Fills (or force-refreshes) the selectable Available Offers pool (2 Museum + 6 Agency offers).
 * Guarantees balanced representation across ALL 4 playstyles ('salvage', 'disposal', 'tactical', 'any')
 * and always pairs both an intact Salvage option AND a De-Orbit/Disposal option on the player's
 * current frontier orbital band!
 */
export function ensureContractOffers(state: GameState, nowMs = Date.now(), forceRefresh = false): void {
  if (forceRefresh || !state.contractOffers) {
    state.contractOffers = [];
  }

  const usedCatalogIds = new Set<string>();
  const usedTitles = new Set<string>();
  for (const c of state.contracts) {
    if (!c.completed) {
      if (c.targetCatalogId) usedCatalogIds.add(c.targetCatalogId);
      usedTitles.add(c.title);
    }
  }
  for (const o of state.contractOffers) {
    if (o.targetCatalogId) usedCatalogIds.add(o.targetCatalogId);
    usedTitles.add(o.title);
  }

  // 1. Ensure 2 Museum Acquisition Offers on the board
  let museumOfferCount = state.contractOffers.filter((o) => o.source === 'museum').length;
  let mIdx = Math.floor(nowMs / 1000) % 7;
  while (museumOfferCount < 2 && state.contractOffers.length < OFFER_POOL_SIZE) {
    const offer = buildMuseumOffer(state, nowMs, usedCatalogIds, mIdx++);
    if (offer.targetCatalogId) usedCatalogIds.add(offer.targetCatalogId);
    state.contractOffers.push(offer);
    museumOfferCount += 1;
  }

  // 2. Fill remaining 6 Agency slots with guaranteed playstyle diversity across reachable orbital bands!
  const availableShells = getAvailableContractShells(state);
  const frontierShell = availableShells[availableShells.length - 1];
  const prevShell = availableShells[Math.max(0, availableShells.length - 2)];
  const seedBase = (Math.floor(nowMs / 1000) + state.missionCount * 3 + offerSeq) % 29;

  // Planned diverse roster: frontier band gets BOTH Salvage + Disposal choices, plus Tactical & Any Method across bands
  const desiredSlots: { shell: ContractShellId; playstyle: ContractPlaystyle }[] = [
    { shell: frontierShell, playstyle: 'salvage' },
    { shell: frontierShell, playstyle: 'disposal' },
    { shell: frontierShell, playstyle: 'tactical' },
    { shell: prevShell, playstyle: 'any' },
    { shell: availableShells[seedBase % availableShells.length], playstyle: 'salvage' },
    { shell: availableShells[(seedBase + 1) % availableShells.length], playstyle: 'disposal' },
  ];

  let slotCursor = 0;
  let guard = 0;
  while (state.contractOffers.length < OFFER_POOL_SIZE && guard < 24) {
    guard += 1;
    const plan = desiredSlots[slotCursor % desiredSlots.length];
    slotCursor += 1;
    const offer = buildBandAgencyOffer(state, plan.shell, plan.playstyle, nowMs, seedBase + guard);
    if (usedTitles.has(offer.title) && guard < 16) {
      // Try alternate band/variant to keep board fresh and duplicate-free
      const altShell = availableShells[(seedBase + guard) % availableShells.length];
      const alt = buildBandAgencyOffer(state, altShell, plan.playstyle, nowMs, seedBase + guard + 1);
      if (!usedTitles.has(alt.title)) {
        usedTitles.add(alt.title);
        state.contractOffers.push(alt);
        continue;
      }
    }
    usedTitles.add(offer.title);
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
