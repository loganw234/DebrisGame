import { CraftBlueprint, GameState, PartDefinition, PartSet, TechNode } from './types';

export interface TechPassives {
  corkWearMul: number; // < 1 means slower cork abrasion wear
  corkCostMul: number; // < 1 means cheaper cork panels/pads
  recoveryFeeMul: number; // < 1 reduces surface landing recovery fee
  partReuseBonus: number; // additive bonus to landing part reuse ratio
  conjunctionBonusMul: number; // multiplier to conjunction prevention bonus
  discoveryRpMul: number; // multiplier to catalog discovery RP
  radarRelicRangeMul: number; // earlier ★ museum relic highlight range
  thermalRateMul: number; // global hull thermal heating multiplier
  orbitalDvMul: number; // passive effective Isp efficiency boost
  fleetCycleSpeedMul: number; // faster autonomous pad turnaround
  fleetCleanupMul: number; // higher passive ring cleanup per autonomous cycle
}

export function getUnlockedPassives(unlockedTechIds: string[]): TechPassives {
  const has = (id: string) => unlockedTechIds.includes(id);
  return {
    corkWearMul: has('tech_cork_plus') ? 0.65 : 1.0,
    corkCostMul: has('tech_cork_plus') ? 0.75 : 1.0,
    recoveryFeeMul: has('tech_logistics') ? 0.72 : 1.0,
    partReuseBonus: has('tech_logistics') ? 0.08 : 0.0,
    conjunctionBonusMul: has('tech_radar') ? 1.25 : 1.0,
    discoveryRpMul: has('tech_radar') ? 1.18 : 1.0,
    radarRelicRangeMul: has('tech_radar') ? 1.45 : 1.0,
    thermalRateMul: has('tech_heatshield') ? 0.8 : 1.0,
    orbitalDvMul: has('tech_ion') ? 1.12 : 1.0,
    fleetCycleSpeedMul: has('tech_fleet_ops') ? 1.35 : 1.0,
    fleetCleanupMul: has('tech_fleet_ops') ? 1.35 : 1.0,
  };
}

export const TECH_TREE: TechNode[] = [
  // === TIER 0: ROOT PROGRAM (PRE-UNLOCKED) ===
  {
    id: 'tech_starter',
    tier: 0,
    col: 0,
    row: 1,
    branch: 'core',
    requires: [],
    name: 'Mk1 Orbital Cleanup Program',
    description:
      'Foundational launch hardware: Recovery Pod with line-following guidance, cork capture scoops, starter thrusters, and Point-Defense cannon.',
    researchCost: 0,
    cashCost: 0,
    unlocksSummary: 'Mk1 Pod · Cork Scoops · Kinetic PD Cannon · Structural Connectors',
    previewPartIds: ['pod_starter', 'cork_bumper', 'kinetic_gun'],
  },

  // === TIER 1 (COL 1): FOUR BRANCH OPENERS ===
  {
    id: 'tech_grapple',
    tier: 1,
    col: 1,
    row: 0,
    branch: 'capture',
    requires: ['tech_starter'],
    name: 'Cable Harpoon Winch',
    description:
      'Mechanical spring-tether harpoon ([RMB]/[E]): shoots a claw on a steel cable up to 42 m and reels latched debris back toward your scoop—careful not to snap the line on heavy derelicts!',
    researchCost: 16,
    cashCost: 300,
    unlocksSummary: 'Cable Harpoon Winch (Physical Tether Grabber)',
    fieldGoalLabel: 'Complete 1 safe landing',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['grapple_winch'],
  },
  {
    id: 'tech_cork_plus',
    tier: 1,
    col: 1,
    row: 1,
    branch: 'materials',
    requires: ['tech_starter'],
    name: 'Reinforced Cork & Framing',
    description:
      'Resin-bonded aerospace cork laminate that lasts 50% longer against micro-dust abrasion and cuts cork replacement costs.',
    researchCost: 16,
    cashCost: 320,
    unlocksSummary: 'Passive Upgrade: Reinforced Cork Laminate',
    passiveSummary: '+50% Cork Wear Life · -25% Cork Replacement Cost',
    fieldGoalLabel: 'Wear down cork in orbit once',
    fieldGoalDiscount: 0.3,
    previewPartIds: ['cork_bumper', 'girder_2x1'],
  },
  {
    id: 'tech_logistics',
    tier: 1,
    col: 1,
    row: 2,
    branch: 'propulsion',
    requires: ['tech_starter'],
    name: 'Recovery Logistics & Sealed Bay',
    description:
      'Streamlined crane crews & waterproof salvage bays: reduces all landing recovery fees, boosts intact part reuse refunds, and eliminates ocean saltwater corrosion.',
    researchCost: 18,
    cashCost: 350,
    unlocksSummary: 'Sealed Salvage Pod + Ground Refurbishment Crew',
    passiveSummary: '-28% Recovery Fees · +8% Intact Part Reuse Refund',
    fieldGoalLabel: 'Complete 2 launches',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['sealed_bay'],
  },
  {
    id: 'tech_radar',
    tier: 1,
    col: 1,
    row: 3,
    branch: 'fleet',
    requires: ['tech_starter'],
    name: 'Deep-Space Debris Radar',
    description:
      'Upgraded tracking optics highlight ★ Museum Relics earlier, increase Research from catalog discoveries, and boost Conjunction prevention bounties.',
    researchCost: 18,
    cashCost: 360,
    unlocksSummary: 'Passive Upgrade: Orbital Tracking Telemetry',
    passiveSummary: '+25% Conjunction Bonus · +18% Discovery RP · +45% Relic Callout Range',
    fieldGoalLabel: 'Clear 25 total debris objects',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['kinetic_gun'],
  },

  // === TIER 2 (COL 2): MID-EARLY SPECIALIZATION ===
  {
    id: 'tech_magnet',
    tier: 2,
    col: 2,
    row: 0,
    branch: 'capture',
    requires: ['tech_grapple'],
    name: 'Magnetic Tractor Beam',
    description:
      'Contactless directional electromagnetic beam ([RMB]/[E]): guides scrap smoothly into your scoop or Mag-Lock clamps with zero cable snap risk.',
    researchCost: 30,
    cashCost: 600,
    unlocksSummary: 'Magnetic Tractor Beam Emitter',
    fieldGoalLabel: 'Reel in debris with Cable Harpoon',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['magnet_coil'],
  },
  {
    id: 'tech_aerogel',
    tier: 2,
    col: 2,
    row: 1,
    branch: 'materials',
    requires: ['tech_cork_plus'],
    name: 'Silica Aerogel Capture',
    description:
      'Featherlight capture foam blocks & panel material: 1.55× micro-dust sweep rate and 3× slower abrasion wear than standard cork.',
    researchCost: 32,
    cashCost: 620,
    unlocksSummary: 'Silica Aerogel Matrix + Aerogel Panel Material',
    fieldGoalLabel: 'Reach 25% VLEO cleanup',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['aerogel_block'],
  },
  {
    id: 'tech_mag_storage',
    tier: 2,
    col: 2,
    row: 2,
    branch: 'propulsion',
    requires: ['tech_logistics'],
    name: 'Mag-Lock Clamps & Heavy Gyro',
    description:
      'Affix large Catalog Objects (OBJ-#####) & Museum Relics directly to your hull to bring them home intact for permanent Museum exhibition!',
    researchCost: 34,
    cashCost: 680,
    unlocksSummary: 'Mag-Lock Salvage Clamp + Heavy Gyro Stabilizer',
    fieldGoalLabel: 'Log 1 tracked catalog discovery',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['mag_clamp', 'gyro_heavy'],
  },
  {
    id: 'tech_dragsail',
    tier: 2,
    col: 2,
    row: 3,
    branch: 'fleet',
    requires: ['tech_radar'],
    name: 'Drag-Sail Tagger Pod',
    description:
      'Deployable inflatable drag-sails ([V]): slap a kite sail onto massive derelicts within 42 m to brake them into atmospheric decay for full bounties.',
    researchCost: 32,
    cashCost: 640,
    unlocksSummary: 'Drag-Sail Tagger Pod (4 Charges)',
    fieldGoalLabel: 'Clear 60 total debris objects',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['dragsail_launcher'],
  },

  // === TIER 3 (COL 3): OUTER-RING READINESS ===
  {
    id: 'tech_laser',
    tier: 3,
    col: 3,
    row: 0,
    branch: 'capture',
    requires: ['tech_magnet'],
    name: 'Laser Ablation Nudger',
    description:
      'Zero-ammo continuous optical beam ([LMB] or Auto-PD): vaporizes incoming micro-shards and applies steady thermal retrograde thrust to de-orbit distant derelicts!',
    researchCost: 54,
    cashCost: 1100,
    unlocksSummary: 'Laser Ablation Nudger (82 m Zero-Ammo Beam)',
    fieldGoalLabel: 'De-orbit or exit 2 catalog objects',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['laser_nudger'],
  },
  {
    id: 'tech_whipple',
    tier: 3,
    col: 3,
    row: 1,
    branch: 'materials',
    requires: ['tech_aerogel'],
    name: 'Whipple Armor & Bulkheads',
    description:
      'Spaced hypervelocity armor panels + 520 HP Reinforced 2×1 Bulkheads essential for surviving cross-orbit shrapnel storms in SSO-X, MEO & GEO.',
    researchCost: 54,
    cashCost: 1050,
    unlocksSummary: 'Whipple Shield Panel Material + Reinforced 2×1 Bulkhead',
    fieldGoalLabel: 'Complete a safe flight in LEO or higher',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['bulkhead_2x1'],
  },
  {
    id: 'tech_recovery',
    tier: 3,
    col: 3,
    row: 2,
    branch: 'propulsion',
    requires: ['tech_mag_storage'],
    name: 'Orbital Propulsion & Heavy Chutes',
    description:
      'High-Isp Valkyrie vacuum engine, Long-Range Orbital Tank, and triple-canopy Heavy Cluster Chute rated to land overloaded salvage haulers safely.',
    researchCost: 58,
    cashCost: 1150,
    unlocksSummary: 'Valkyrie Vacuum Bell · Long-Range Tank · Heavy Cluster Chute',
    fieldGoalLabel: 'Exhibit 1 relic in the Orbital Museum',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['engine_orbital', 'tank_large', 'chute_heavy'],
  },
  {
    id: 'tech_defense',
    tier: 3,
    col: 3,
    row: 3,
    branch: 'fleet',
    requires: ['tech_dragsail'],
    name: 'Rotary CIWS Point-Defense',
    description:
      'Rapid-fire 180-round twin-link point-defense turret with extended 76 m radar lock for shredding hypervelocity outer-ring bolts.',
    researchCost: 52,
    cashCost: 980,
    unlocksSummary: 'Rotary PD Auto-Turret (180 rds · 76 m radar)',
    fieldGoalLabel: 'Prevent a Conjunction OR clear 120 debris',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['pd_rotary'],
  },

  // === TIER 4 (COL 4): DEEP-ORBIT SPECIALISTS & AUTONOMOUS FLEET ===
  {
    id: 'tech_net',
    tier: 4,
    col: 4,
    row: 0,
    branch: 'capture',
    requires: ['tech_laser'],
    name: 'Weighted Capture Net Pod',
    description:
      'Press [N] to launch an expanding weighted Kevlar net within 48 m: immediately arrests tumbling derelicts and corrals nearby scrap for effortless clamping!',
    researchCost: 78,
    cashCost: 1650,
    unlocksSummary: 'Weighted Capture Net Pod (3 Charges · [N])',
    fieldGoalLabel: 'Exhibit 3 relics in the Orbital Museum',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['net_launcher'],
  },
  {
    id: 'tech_heatshield',
    tier: 4,
    col: 4,
    row: 1,
    branch: 'materials',
    requires: ['tech_whipple'],
    name: 'Ablative Thermal Heat Shield',
    description:
      'Heavy carbon-phenolic re-entry shield (-75% heating while mounted) plus fleet-wide ceramic thermal paint (-20% passive heat buildup).',
    researchCost: 76,
    cashCost: 1550,
    unlocksSummary: 'Ablative Re-Entry Heat Shield + Ceramic Coating',
    passiveSummary: '-20% Global Thermal Buildup Rate',
    fieldGoalLabel: 'Survive a Thermal Warning in flight',
    fieldGoalDiscount: 0.3,
    previewPartIds: ['heat_shield'],
  },
  {
    id: 'tech_ion',
    tier: 4,
    col: 4,
    row: 2,
    branch: 'propulsion',
    requires: ['tech_recovery'],
    name: 'Hall-Effect Ion Tug Thruster',
    description:
      'Ultra-high-Isp electric ring thruster built for deep-orbit MEO, GEO, and far-outskirts expeditions, plus global propulsion efficiency tuning.',
    researchCost: 84,
    cashCost: 1750,
    unlocksSummary: 'Hall-Effect Ion Thruster (Isp 2900)',
    passiveSummary: '+12% Global Orbital Δv Efficiency',
    fieldGoalLabel: 'Complete a safe flight in SSO-X or higher',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['engine_ion'],
  },
  {
    id: 'tech_autopilot',
    tier: 4,
    col: 4,
    row: 3,
    branch: 'fleet',
    requires: ['tech_defense', 'tech_whipple'],
    name: 'Autonomous Fleet Avionics',
    description:
      'Certifies craft for unmanned launches, unlocking secondary Launch Sites that fly your actual blueprinted ships concurrently around the planet.',
    researchCost: 88,
    cashCost: 1800,
    unlocksSummary: 'AutoNav Fleet Core + Secondary Autonomous Launch Pads',
    fieldGoalLabel: 'Certify any orbital band clean (≥80%)',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['pod_auto'],
  },

  // === TIER 5 (COL 5): CAMPAIGN CAPSTONES ===
  {
    id: 'tech_heavy_lift',
    tier: 5,
    col: 5,
    row: 1,
    branch: 'propulsion',
    requires: ['tech_heatshield', 'tech_ion'],
    name: 'Deep-Orbit Heavy Lifter & Dual Rack',
    description:
      'Massive Titan Heavy Booster, Jumbo Deep-Orbit Tank, and balanced Dual Mag-Dock Rack capable of hauling two GEO derelicts home at once.',
    researchCost: 130,
    cashCost: 2600,
    unlocksSummary: 'Titan Heavy Booster · Jumbo Tank · Dual Mag-Dock Rack',
    fieldGoalLabel: 'Complete a safe flight in MEO or GEO',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['engine_heavy', 'tank_jumbo', 'mag_rack_dual'],
  },
  {
    id: 'tech_fleet_ops',
    tier: 5,
    col: 5,
    row: 3,
    branch: 'fleet',
    requires: ['tech_autopilot'],
    name: 'Autonomous Fleet Coordination',
    description:
      'Orbital slot scheduling and automated pad refurbishment dramatically accelerate secondary autonomous launch pads and their ring cleanup output.',
    researchCost: 120,
    cashCost: 2400,
    unlocksSummary: 'Passive Upgrade: Multi-Pad Autonomous Network',
    passiveSummary: '+35% Faster Fleet Turnaround · +35% Autonomous Ring Cleanup',
    fieldGoalLabel: 'Activate at least 1 autonomous launch pad',
    fieldGoalDiscount: 0.25,
    previewPartIds: ['pod_auto'],
  },
];

export function isTechFieldGoalMet(nodeId: string, state: GameState): boolean {
  const ms = new Set(state.fieldMilestones ?? []);
  const proven = new Set(state.provenShellIds ?? []);
  const exhibited = state.recoveredCatalog.filter((r) => r.method === 'museum').length;
  const deorbitedOrExited = state.recoveredCatalog.filter(
    (r) => r.method === 'deorbited' || r.method === 'exited'
  ).length;
  const maxRingClean = Math.max(0, ...Object.values(state.ringCleanup ?? { vleo: 0 }));

  switch (nodeId) {
    case 'tech_grapple':
      return proven.size >= 1 || ms.has('safe_landing');
    case 'tech_cork_plus':
      return ms.has('cork_worn');
    case 'tech_logistics':
      return state.missionCount >= 2;
    case 'tech_radar':
      return state.totalDebrisCleared >= 25;
    case 'tech_magnet':
      return ms.has('grapple_catch');
    case 'tech_aerogel':
      return (state.ringCleanup?.vleo ?? 0) >= 25;
    case 'tech_mag_storage':
      return state.recoveredCatalog.length >= 1;
    case 'tech_dragsail':
      return state.totalDebrisCleared >= 60;
    case 'tech_laser':
      return deorbitedOrExited >= 2;
    case 'tech_whipple':
      return proven.has('leo') || proven.has('shrapnel') || proven.has('meo') || proven.has('geo');
    case 'tech_recovery':
      return exhibited >= 1;
    case 'tech_defense':
      return ms.has('conjunction_prevented') || state.totalDebrisCleared >= 120;
    case 'tech_net':
      return exhibited >= 3;
    case 'tech_heatshield':
      return ms.has('thermal_survived');
    case 'tech_ion':
      return proven.has('shrapnel') || proven.has('meo') || proven.has('geo');
    case 'tech_autopilot':
      return maxRingClean >= 80;
    case 'tech_heavy_lift':
      return proven.has('meo') || proven.has('geo');
    case 'tech_fleet_ops':
      return state.launchSites.some((s) => s.id !== 'pad_home' && s.unlocked && s.active);
    default:
      return false;
  }
}

export function getEffectiveTechResearchCost(node: TechNode, state: GameState): number {
  if (node.researchCost <= 0) return 0;
  if (node.fieldGoalDiscount && isTechFieldGoalMet(node.id, state)) {
    return Math.max(1, Math.round(node.researchCost * (1 - node.fieldGoalDiscount)));
  }
  return node.researchCost;
}

export interface PartGroupSpec {
  id: string;
  set: PartSet;
  label: string;
  partIds: string[];
  defaultOpen?: boolean;
}

export const PART_GROUPS: PartGroupSpec[] = [
  // Rocket Tab Dropdown Groups
  {
    id: 'rocket_command',
    set: 'rocket',
    label: 'Command & Attitude',
    partIds: ['pod_starter', 'pod_auto', 'rcs_block', 'gyro_heavy'],
    defaultOpen: true,
  },
  {
    id: 'rocket_tanks',
    set: 'rocket',
    label: 'Propellant Tanks',
    partIds: ['tank_small', 'tank_radial', 'tank_large', 'tank_jumbo'],
    defaultOpen: true,
  },
  {
    id: 'rocket_engines',
    set: 'rocket',
    label: 'Engines & Thrusters',
    partIds: ['engine_starter', 'engine_orbital', 'engine_ion', 'engine_heavy'],
    defaultOpen: true,
  },
  {
    id: 'rocket_recovery',
    set: 'rocket',
    label: 'Recovery, Staging & Heat',
    partIds: ['chute_basic', 'chute_heavy', 'heat_shield', 'decoupler_inline'],
    defaultOpen: false,
  },
  // Collector Tab Dropdown Groups
  {
    id: 'col_capture',
    set: 'collector',
    label: 'Capture Pads & Bays',
    partIds: ['cork_bumper', 'aerogel_block', 'sealed_bay'],
    defaultOpen: true,
  },
  {
    id: 'col_grabbers',
    set: 'collector',
    label: 'Grabbers, Clamps & Nets',
    partIds: ['grapple_winch', 'magnet_coil', 'mag_clamp', 'mag_rack_dual', 'net_launcher'],
    defaultOpen: true,
  },
  {
    id: 'col_defense',
    set: 'collector',
    label: 'Defense & De-Orbit Tools',
    partIds: ['kinetic_gun', 'pd_rotary', 'laser_nudger', 'dragsail_launcher'],
    defaultOpen: false,
  },
  {
    id: 'col_structure',
    set: 'collector',
    label: 'Structure & Armor Blocks',
    partIds: ['connector_cube', 'girder_2x1', 'bulkhead_2x1', 'hardpoint_boom'],
    defaultOpen: false,
  },
];

export function isTechUnlocked(techId: string, unlockedTechIds: string[]): boolean {
  if (techId === 'tech_starter') return true;
  return unlockedTechIds.includes(techId);
}

export function getMissingTechPrereqs(node: TechNode, unlockedTechIds: string[]): TechNode[] {
  const missing: TechNode[] = [];
  for (const reqId of node.requires) {
    if (!isTechUnlocked(reqId, unlockedTechIds)) {
      const found = TECH_TREE.find((t) => t.id === reqId);
      if (found) missing.push(found);
    }
  }
  return missing;
}

export function isTechResearchable(node: TechNode, unlockedTechIds: string[]): boolean {
  if (isTechUnlocked(node.id, unlockedTechIds)) return false;
  return getMissingTechPrereqs(node, unlockedTechIds).length === 0;
}

export const PARTS: Record<string, PartDefinition> = {
  // === ROCKET PARTS SET ===
  pod_starter: {
    id: 'pod_starter',
    name: 'Mk1 Recovery Pod',
    set: 'rocket',
    category: 'pod',
    description: 'Command core with SAS damping & line-following flight guidance (override manually anytime).',
    width: 1.6,
    height: 1.5,
    mass: 160,
    cost: 120,
    hp: 260,
    rcsTorque: 1900,
    defaultStage: 2,
    hardpoints: [
      { id: 'top', x: 0, y: 0.75, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -0.75, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.8, y: 0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'right', x: 0.8, y: 0, accepts: ['collector', 'structure', 'rocket'] },
    ],
  },
  pod_auto: {
    id: 'pod_auto',
    name: 'AutoNav Fleet Core',
    set: 'rocket',
    category: 'pod',
    description: 'Unmanned-certified avionics required to unlock & run autonomous secondary Launch Sites.',
    width: 1.8,
    height: 1.5,
    mass: 195,
    cost: 420,
    hp: 360,
    rcsTorque: 4200,
    autopilotCapable: true,
    unlockTechId: 'tech_autopilot',
    defaultStage: 2,
    hardpoints: [
      { id: 'top', x: 0, y: 0.75, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -0.75, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.9, y: 0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'right', x: 0.9, y: 0, accepts: ['collector', 'structure', 'rocket'] },
    ],
  },
  tank_small: {
    id: 'tank_small',
    name: 'Compact Propellant Tank',
    set: 'rocket',
    category: 'tank',
    description: 'Light cylindrical fuel tank with six side hardpoints (top, center, and bottom on each flank).',
    width: 1.6,
    height: 2.2,
    mass: 95,
    fuelCapacity: 320,
    cost: 90,
    hp: 220,
    defaultStage: 0,
    hardpoints: [
      { id: 'top', x: 0, y: 1.1, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -1.1, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'tl', x: -0.8, y: 0.65, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'tr', x: 0.8, y: 0.65, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'ml', x: -0.8, y: 0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'mr', x: 0.8, y: 0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'bl', x: -0.8, y: -0.65, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'br', x: 0.8, y: -0.65, accepts: ['collector', 'structure', 'rocket'] },
    ],
  },
  tank_radial: {
    id: 'tank_radial',
    name: 'Radial Side Tank',
    set: 'rocket',
    category: 'tank',
    description: 'Slim side-mounted fuel tank designed to bolt onto 1×1 Connector Blocks or tank flanks.',
    width: 0.95,
    height: 1.8,
    mass: 56,
    fuelCapacity: 210,
    cost: 68,
    hp: 190,
    defaultStage: 0,
    hardpoints: [
      { id: 'top', x: 0, y: 0.9, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -0.9, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.475, y: 0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'right', x: 0.475, y: 0, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  tank_large: {
    id: 'tank_large',
    name: 'Long-Range Orbital Tank',
    set: 'rocket',
    category: 'tank',
    description: 'High-capacity tank built for MEO/GEO climbs and generous off-line fuel excess.',
    width: 1.8,
    height: 3.2,
    mass: 155,
    fuelCapacity: 680,
    cost: 240,
    hp: 280,
    unlockTechId: 'tech_recovery',
    defaultStage: 0,
    hardpoints: [
      { id: 'top', x: 0, y: 1.6, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -1.6, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'tl', x: -0.9, y: 1.0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'tr', x: 0.9, y: 1.0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'ml', x: -0.9, y: 0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'mr', x: 0.9, y: 0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'bl', x: -0.9, y: -1.0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'br', x: 0.9, y: -1.0, accepts: ['collector', 'structure', 'rocket'] },
    ],
  },
  tank_jumbo: {
    id: 'tank_jumbo',
    name: 'Jumbo Deep-Orbit Tank',
    set: 'rocket',
    category: 'tank',
    description: 'Enormous propellant reservoir built for hauling multiple heavy GEO derelicts all the way home.',
    width: 2.2,
    height: 4.0,
    mass: 240,
    fuelCapacity: 1250,
    cost: 490,
    hp: 360,
    unlockTechId: 'tech_heavy_lift',
    defaultStage: 0,
    hardpoints: [
      { id: 'top', x: 0, y: 2.0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -2.0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'tl', x: -1.1, y: 1.2, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'tr', x: 1.1, y: 1.2, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'ml', x: -1.1, y: 0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'mr', x: 1.1, y: 0, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'bl', x: -1.1, y: -1.2, accepts: ['collector', 'structure', 'rocket'] },
      { id: 'br', x: 1.1, y: -1.2, accepts: ['collector', 'structure', 'rocket'] },
    ],
  },
  engine_starter: {
    id: 'engine_starter',
    name: 'Kestrel-1 Thruster',
    set: 'rocket',
    category: 'engine',
    description: 'Reliable throttleable bipropellant engine with good launch punch.',
    width: 1.4,
    height: 1.2,
    mass: 110,
    cost: 110,
    hp: 210,
    thrust: 32000,
    isp: 760,
    defaultStage: 0,
    hardpoints: [
      { id: 'top', x: 0, y: 0.6, accepts: ['rocket'] },
      { id: 'left', x: -0.7, y: 0.2, accepts: ['structure', 'collector'] },
      { id: 'right', x: 0.7, y: 0.2, accepts: ['structure', 'collector'] },
    ],
  },
  engine_orbital: {
    id: 'engine_orbital',
    name: 'Valkyrie Vacuum Bell',
    set: 'rocket',
    category: 'engine',
    description: 'High-efficiency orbital engine delivering huge delta-v margins for deep shells.',
    width: 1.6,
    height: 1.4,
    mass: 135,
    cost: 340,
    hp: 240,
    thrust: 42000,
    isp: 1150,
    unlockTechId: 'tech_recovery',
    defaultStage: 0,
    hardpoints: [
      { id: 'top', x: 0, y: 0.7, accepts: ['rocket'] },
      { id: 'left', x: -0.8, y: 0.2, accepts: ['structure', 'collector'] },
      { id: 'right', x: 0.8, y: 0.2, accepts: ['structure', 'collector'] },
    ],
  },
  engine_ion: {
    id: 'engine_ion',
    name: 'Hall-Effect Ion Thruster',
    set: 'rocket',
    category: 'engine',
    description: 'Ultra-high-Isp electric thruster (Isp 2900!) built for deep GEO sweeps and far-outskirts expeditions on minimal fuel.',
    width: 1.2,
    height: 1.1,
    mass: 68,
    cost: 440,
    hp: 195,
    thrust: 14500,
    isp: 2900,
    unlockTechId: 'tech_ion',
    defaultStage: 1,
    hardpoints: [
      { id: 'top', x: 0, y: 0.55, accepts: ['rocket', 'structure'] },
      { id: 'left', x: -0.6, y: 0.15, accepts: ['structure', 'collector'] },
      { id: 'right', x: 0.6, y: 0.15, accepts: ['structure', 'collector'] },
    ],
  },
  engine_heavy: {
    id: 'engine_heavy',
    name: 'Titan Heavy Booster',
    set: 'rocket',
    category: 'engine',
    description: 'High-thrust deep-orbit engine capable of lifting jumbo tanks & twin clamped satellites.',
    width: 2.0,
    height: 1.6,
    mass: 215,
    cost: 620,
    hp: 340,
    thrust: 74000,
    isp: 1180,
    unlockTechId: 'tech_heavy_lift',
    defaultStage: 0,
    hardpoints: [
      { id: 'top', x: 0, y: 0.8, accepts: ['rocket'] },
      { id: 'left', x: -1.0, y: 0.2, accepts: ['structure', 'collector'] },
      { id: 'right', x: 1.0, y: 0.2, accepts: ['structure', 'collector'] },
    ],
  },
  rcs_block: {
    id: 'rcs_block',
    name: 'RCS Attitude Pod',
    set: 'rocket',
    category: 'rcs',
    description: 'Adds snappy rotational authority to counter off-center debris hits.',
    width: 0.8,
    height: 0.8,
    mass: 28,
    cost: 70,
    hp: 150,
    rcsTorque: 3000,
    defaultStage: 1,
    hardpoints: [
      { id: 'center', x: 0, y: 0, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  gyro_heavy: {
    id: 'gyro_heavy',
    name: 'Heavy Gyro Stabilizer',
    set: 'rocket',
    category: 'rcs',
    description: 'High-torque reaction wheel inline ring — keeps craft steady even with an asymmetric satellite clamped to one flank.',
    width: 1.6,
    height: 0.7,
    mass: 64,
    cost: 185,
    hp: 240,
    rcsTorque: 9500,
    unlockTechId: 'tech_mag_storage',
    defaultStage: 1,
    hardpoints: [
      { id: 'top', x: 0, y: 0.35, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -0.35, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.8, y: 0, accepts: ['collector', 'structure'] },
      { id: 'right', x: 0.8, y: 0, accepts: ['collector', 'structure'] },
    ],
  },
  chute_basic: {
    id: 'chute_basic',
    name: 'Drogue + Main Chute',
    set: 'rocket',
    category: 'recovery',
    description: 'Deploys in atmosphere (key [P] or auto in Simple Mode) for safe touchdown.',
    width: 1.2,
    height: 0.8,
    mass: 42,
    cost: 65,
    hp: 170,
    chuteDrag: 46,
    defaultStage: 2,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.4, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'top', x: 0, y: 0.4, accepts: ['collector', 'structure'] },
    ],
  },
  chute_heavy: {
    id: 'chute_heavy',
    name: 'Heavy Cluster Parachute',
    set: 'rocket',
    category: 'recovery',
    description: 'Triple-canopy heavy recovery chute rated to land overloaded salvage haulers safely.',
    width: 1.5,
    height: 0.9,
    mass: 84,
    cost: 210,
    hp: 250,
    chuteDrag: 118,
    unlockTechId: 'tech_recovery',
    defaultStage: 2,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.45, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'top', x: 0, y: 0.45, accepts: ['collector', 'structure'] },
    ],
  },
  heat_shield: {
    id: 'heat_shield',
    name: 'Ablative Heat Shield',
    set: 'rocket',
    category: 'recovery',
    description: 'Carbon-phenolic thermal shield (-75% atmospheric & overspeed heating) for aggressive deep-orbit re-entries.',
    width: 2.2,
    height: 0.7,
    mass: 95,
    cost: 260,
    hp: 460,
    heatShieldFactor: 0.25,
    unlockTechId: 'tech_heatshield',
    defaultStage: 2,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.35, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'top', x: 0, y: 0.35, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  decoupler_inline: {
    id: 'decoupler_inline',
    name: 'Stage Decoupler',
    set: 'rocket',
    category: 'decoupler',
    description: 'Separates lower tanks/engines cleanly in Advanced Mode staging.',
    width: 1.6,
    height: 0.45,
    mass: 24,
    cost: 55,
    hp: 160,
    defaultStage: 1,
    hardpoints: [
      { id: 'top', x: 0, y: 0.225, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -0.225, accepts: ['rocket'] },
    ],
  },

  // === COLLECTOR & STRUCTURE PARTS SET ===
  cork_bumper: {
    id: 'cork_bumper',
    name: 'Thick Cork Capture Pad',
    set: 'collector',
    category: 'capture',
    description: 'Thick layered cork nose/wing pad that physically catches & embeds 1 mm–10 cm debris.',
    width: 2.4,
    height: 0.7,
    mass: 52,
    cost: 55,
    hp: 210,
    captureMaterial: 'cork',
    defaultStage: 1,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.35, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -1.2, y: 0, accepts: ['collector', 'structure'] },
      { id: 'right', x: 1.2, y: 0, accepts: ['collector', 'structure'] },
    ],
  },
  aerogel_block: {
    id: 'aerogel_block',
    name: 'Silica Aerogel Matrix',
    set: 'collector',
    category: 'capture',
    description: 'Featherlight high-capacity capture block that traps faster micro-shrapnel intact.',
    width: 2.6,
    height: 0.9,
    mass: 24,
    cost: 190,
    hp: 180,
    captureMaterial: 'aerogel',
    unlockTechId: 'tech_aerogel',
    defaultStage: 1,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.45, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -1.3, y: 0, accepts: ['collector', 'structure'] },
      { id: 'right', x: 1.3, y: 0, accepts: ['collector', 'structure'] },
    ],
  },
  kinetic_gun: {
    id: 'kinetic_gun',
    name: 'Point-Defense Kinetic Cannon',
    set: 'collector',
    category: 'tool',
    description: 'Auto-firing defensive CIWS turret ([C] toggle, [LMB] manual). Intercepts & slows fast incoming debris before impact. Real recoil!',
    width: 1.0,
    height: 1.0,
    mass: 58,
    cost: 115,
    hp: 190,
    ammoCapacity: 90,
    pdRange: 58,
    pdCooldown: 0.16,
    toolType: 'gun',
    defaultStage: 1,
    hardpoints: [
      { id: 'mount', x: 0, y: -0.45, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  pd_rotary: {
    id: 'pd_rotary',
    name: 'Rotary PD Auto-Turret',
    set: 'collector',
    category: 'tool',
    description: 'Rapid-fire 180-round twin-link point-defense turret with extended 76 m threat-tracking radar.',
    width: 1.25,
    height: 1.15,
    mass: 92,
    cost: 310,
    hp: 260,
    ammoCapacity: 180,
    pdRange: 76,
    pdCooldown: 0.09,
    toolType: 'gun',
    unlockTechId: 'tech_defense',
    defaultStage: 1,
    hardpoints: [
      { id: 'mount', x: 0, y: -0.55, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  mag_clamp: {
    id: 'mag_clamp',
    name: 'Mag-Lock Salvage Clamp',
    set: 'collector',
    category: 'bay',
    description: 'Affixes 1 large Catalog Object (OBJ-##### / PLY-####) or chunk directly to your hull on gentle contact to haul home! [J] releases.',
    width: 1.4,
    height: 0.85,
    mass: 72,
    cost: 220,
    hp: 270,
    magClampCapacity: 1,
    unlockTechId: 'tech_mag_storage',
    defaultStage: 2,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.425, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.7, y: 0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'right', x: 0.7, y: 0, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  mag_rack_dual: {
    id: 'mag_rack_dual',
    name: 'Dual Mag-Dock Rack',
    set: 'collector',
    category: 'bay',
    description: 'Heavy reinforced docking beam holding up to 2 large Cataloged Derelicts simultaneously for multi-salvage hauls. [J] releases.',
    width: 2.6,
    height: 0.95,
    mass: 145,
    cost: 480,
    hp: 360,
    magClampCapacity: 2,
    unlockTechId: 'tech_heavy_lift',
    defaultStage: 2,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.475, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -1.3, y: 0, accepts: ['collector', 'structure'] },
      { id: 'right', x: 1.3, y: 0, accepts: ['collector', 'structure'] },
    ],
  },
  dragsail_launcher: {
    id: 'dragsail_launcher',
    name: 'Drag-Sail Tagger Pod',
    set: 'collector',
    category: 'tool',
    description: 'Press [V] within 42 m of a large Catalog Object to slap on an inflatable drag-sail, forcing it into atmospheric decay for full Bounty + RP!',
    width: 1.1,
    height: 1.0,
    mass: 64,
    cost: 280,
    hp: 210,
    toolType: 'dragsail',
    dragSailCharges: 4,
    unlockTechId: 'tech_dragsail',
    defaultStage: 1,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.5, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  grapple_winch: {
    id: 'grapple_winch',
    name: 'Cable Harpoon Winch',
    set: 'collector',
    category: 'tool',
    description: 'Hold [RMB] or [E] to shoot a tethered claw up to 42 m and reel caught debris back to your scoop or clamps! Real cable tension—watch out for heavy satellites!',
    width: 1.1,
    height: 0.95,
    mass: 54,
    cost: 145,
    hp: 210,
    toolType: 'grapple',
    grappleRange: 42,
    grappleMaxTension: 2100,
    unlockTechId: 'tech_grapple',
    defaultStage: 1,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.475, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.55, y: 0, accepts: ['structure', 'collector'] },
      { id: 'right', x: 0.55, y: 0, accepts: ['structure', 'collector'] },
    ],
  },
  laser_nudger: {
    id: 'laser_nudger',
    name: 'Laser Ablation Nudger',
    set: 'collector',
    category: 'tool',
    description: 'Zero-ammo 82 m continuous thermal beam ([LMB] or Auto-PD [C]): vaporizes micro-shards and steadily pushes distant derelicts retrograde into re-entry!',
    width: 1.15,
    height: 1.05,
    mass: 84,
    cost: 360,
    hp: 230,
    toolType: 'laser',
    laserRange: 82,
    unlockTechId: 'tech_laser',
    defaultStage: 1,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.525, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  net_launcher: {
    id: 'net_launcher',
    name: 'Weighted Capture Net Pod',
    set: 'collector',
    category: 'tool',
    description: 'Press [N] within 48 m to fire an expanding weighted Kevlar net: stops tumbling derelicts dead in their tracks and corrals nearby scrap!',
    width: 1.25,
    height: 1.0,
    mass: 78,
    cost: 340,
    hp: 240,
    toolType: 'net',
    netCharges: 3,
    unlockTechId: 'tech_net',
    defaultStage: 1,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.5, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  magnet_coil: {
    id: 'magnet_coil',
    name: 'Magnetic Tractor Beam',
    set: 'collector',
    category: 'tool',
    description: 'Hold [RMB] or [E] to gently pull debris toward your cursor — respects momentum, so align with scrap to guide it into your scoop!',
    width: 1.3,
    height: 0.9,
    mass: 76,
    cost: 240,
    hp: 220,
    toolType: 'magnet',
    unlockTechId: 'tech_magnet',
    defaultStage: 1,
    hardpoints: [
      { id: 'bottom', x: 0, y: -0.45, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.65, y: 0, accepts: ['structure', 'collector'] },
      { id: 'right', x: 0.65, y: 0, accepts: ['structure', 'collector'] },
    ],
  },
  connector_cube: {
    id: 'connector_cube',
    name: '1×1 Connector Block',
    set: 'collector',
    category: 'armor',
    description: 'Rigid 1×1 m structural hub with face & corner attachment points for branching tanks, booms, and scoops.',
    width: 1.0,
    height: 1.0,
    mass: 24,
    cost: 35,
    hp: 220,
    defaultStage: 1,
    hardpoints: [
      { id: 'top', x: 0, y: 0.5, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -0.5, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.5, y: 0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'right', x: 0.5, y: 0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'tl', x: -0.5, y: 0.5, accepts: ['collector', 'structure'] },
      { id: 'tr', x: 0.5, y: 0.5, accepts: ['collector', 'structure'] },
      { id: 'bl', x: -0.5, y: -0.5, accepts: ['collector', 'structure'] },
      { id: 'br', x: 0.5, y: -0.5, accepts: ['collector', 'structure'] },
    ],
  },
  sealed_bay: {
    id: 'sealed_bay',
    name: 'Sealed Salvage Pod',
    set: 'collector',
    category: 'bay',
    description: 'Waterproofed containment pod: prevents saltwater salvage penalty on ocean splashdowns.',
    width: 1.8,
    height: 1.4,
    mass: 92,
    cost: 220,
    hp: 290,
    sealed: true,
    unlockTechId: 'tech_logistics',
    defaultStage: 2,
    hardpoints: [
      { id: 'top', x: 0, y: 0.7, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -0.7, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'left', x: -0.9, y: 0, accepts: ['collector', 'structure'] },
      { id: 'right', x: 0.9, y: 0, accepts: ['collector', 'structure'] },
    ],
  },
  girder_2x1: {
    id: 'girder_2x1',
    name: '2×1 Structural Girder',
    set: 'collector',
    category: 'armor',
    description: 'Lightweight 2 m truss beam with 6 mounting nodes for cleanly spacing out side tanks, clamps, and scoop arms.',
    width: 2.0,
    height: 0.75,
    mass: 32,
    cost: 48,
    hp: 210,
    defaultStage: 1,
    hardpoints: [
      { id: 'left', x: -1.0, y: 0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'right', x: 1.0, y: 0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'tl', x: -0.5, y: 0.375, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'tr', x: 0.5, y: 0.375, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bl', x: -0.5, y: -0.375, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'br', x: 0.5, y: -0.375, accepts: ['rocket', 'collector', 'structure'] },
    ],
  },
  bulkhead_2x1: {
    id: 'bulkhead_2x1',
    name: 'Reinforced 2×1 Bulkhead',
    set: 'collector',
    category: 'armor',
    description: 'Armored steel structural frame (520 HP) that shrugs off severe shrapnel hits and protects vital wing roots.',
    width: 2.0,
    height: 0.9,
    mass: 88,
    cost: 145,
    hp: 520,
    unlockTechId: 'tech_whipple',
    defaultStage: 1,
    hardpoints: [
      { id: 'left', x: -1.0, y: 0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'right', x: 1.0, y: 0, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'top', x: 0, y: 0.45, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'bottom', x: 0, y: -0.45, accepts: ['rocket', 'collector', 'structure'] },
      { id: 'tl', x: -0.65, y: 0.45, accepts: ['collector', 'structure'] },
      { id: 'tr', x: 0.65, y: 0.45, accepts: ['collector', 'structure'] },
    ],
  },
  hardpoint_boom: {
    id: 'hardpoint_boom',
    name: 'Collector Outrigger Node',
    set: 'collector',
    category: 'armor',
    description: 'Compact structural hub for anchoring wide custom scoop panels and trusses.',
    width: 0.7,
    height: 0.7,
    mass: 18,
    cost: 30,
    hp: 190,
    defaultStage: 1,
    hardpoints: [
      { id: 'center', x: 0, y: 0, accepts: ['collector', 'structure', 'rocket'] },
    ],
  },
};

export function createBootstrapBlueprint(): CraftBlueprint {
  return {
    id: 'bp_bootstrap',
    name: 'Bootstrap Cork-Dart (Free)',
    advancedStaging: false,
    isBootstrap: true,
    parts: [
      { uid: 'p1', defId: 'pod_starter', x: 0, y: 2.0, rotation: 0, stage: 2 },
      { uid: 'p2', defId: 'tank_small', x: 0, y: 0.15, rotation: 0, stage: 0 },
      { uid: 'p3', defId: 'engine_starter', x: 0, y: -1.55, rotation: 0, stage: 0 },
      { uid: 'p4', defId: 'chute_basic', x: 0.85, y: 2.0, rotation: -Math.PI / 2, stage: 2 },
      { uid: 'p5', defId: 'cork_bumper', x: 0, y: 3.1, rotation: 0, stage: 1 },
      { uid: 'p6', defId: 'kinetic_gun', x: -0.95, y: 2.0, rotation: 0, stage: 1 },
    ],
    trusses: [
      { uid: 't1', a: { x: -0.8, y: 0.8 }, b: { x: -1.2, y: 3.1 } },
      { uid: 't2', a: { x: 0.8, y: 0.8 }, b: { x: 1.2, y: 3.1 } },
    ],
    panels: [],
  };
}

export function createStarterScoopBlueprint(): CraftBlueprint {
  return {
    id: 'bp_scoop_mk1',
    name: 'Cork-Scoop Mk1',
    advancedStaging: false,
    isBootstrap: false,
    parts: [
      { uid: 'p1', defId: 'pod_starter', x: 0, y: 2.2, rotation: 0, stage: 2 },
      { uid: 'p2', defId: 'tank_small', x: 0, y: 0.35, rotation: 0, stage: 0 },
      { uid: 'p3', defId: 'tank_small', x: 0, y: -1.85, rotation: 0, stage: 0 },
      { uid: 'p4', defId: 'engine_starter', x: 0, y: -3.55, rotation: 0, stage: 0 },
      { uid: 'p5', defId: 'chute_basic', x: 0.9, y: 2.1, rotation: -Math.PI / 2, stage: 2 },
      { uid: 'p6', defId: 'cork_bumper', x: 0, y: 3.3, rotation: 0, stage: 1 },
      { uid: 'p7', defId: 'kinetic_gun', x: -1.0, y: 2.2, rotation: 0, stage: 1 },
      { uid: 'p8', defId: 'rcs_block', x: -0.9, y: -1.6, rotation: 0, stage: 1 },
      { uid: 'p9', defId: 'rcs_block', x: 0.9, y: -1.6, rotation: 0, stage: 1 },
    ],
    trusses: [
      { uid: 't1', a: { x: -0.8, y: 1.0 }, b: { x: -2.5, y: 5.0 } },
      { uid: 't2', a: { x: 0.8, y: 1.0 }, b: { x: 2.5, y: 5.0 } },
    ],
    panels: [
      {
        uid: 'pan1',
        a: { x: -1.2, y: 3.3 },
        b: { x: -2.5, y: 5.0 },
        material: 'cork',
        thickness: 0.28,
      },
      {
        uid: 'pan2',
        a: { x: 1.2, y: 3.3 },
        b: { x: 2.5, y: 5.0 },
        material: 'cork',
        thickness: 0.28,
      },
    ],
  };
}
