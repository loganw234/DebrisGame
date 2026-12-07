export type PartSet = 'rocket' | 'collector';

export type PartCategory =
  | 'pod'
  | 'tank'
  | 'engine'
  | 'recovery'
  | 'rcs'
  | 'decoupler'
  | 'capture'
  | 'tool'
  | 'armor'
  | 'bay';

export type PanelMaterialId = 'cork' | 'aluminum' | 'steel' | 'aerogel' | 'whipple';

export interface PanelMaterialSpec {
  id: PanelMaterialId;
  name: string;
  description: string;
  densityPerMeter: number; // kg per meter length per 0.1m thickness
  costPerMeter: number;
  hpPerThickness: number;
  captureKind: 'embed' | 'bounce' | 'shield';
  maxEmbedSpeed: number; // m/s relative speed for safe embedding
  restitution: number;
  friction: number;
  maxCapacityPerMeter: number; // max micro-debris pieces embedded per meter
  unlockTechId?: string;
  stroke: string;
  fill: string;
  hatch: 'dots' | 'diag' | 'cross' | 'foam' | 'double';
}

export interface Hardpoint {
  id: string;
  x: number; // meters relative to part center (craft local: +x right, +y up/nose)
  y: number;
  accepts: ('rocket' | 'collector' | 'structure')[];
}

export interface PartDefinition {
  id: string;
  name: string;
  set: PartSet;
  category: PartCategory;
  description: string;
  width: number; // meters
  height: number; // meters
  mass: number; // dry mass kg
  cost: number;
  hp: number;
  unlockTechId?: string;
  fuelCapacity?: number; // kg propellant
  thrust?: number; // N (scaled by scaleConfig propulsion multiplier)
  isp?: number; // effective exhaust velocity m/s
  rcsTorque?: number; // N*m
  chuteDrag?: number;
  ammoCapacity?: number;
  toolType?: 'gun' | 'magnet' | 'grapple' | 'laser' | 'net' | 'dragsail';
  pdRange?: number; // point-defense intercept range (m)
  pdCooldown?: number; // seconds between shots
  grappleRange?: number; // mechanical cable harpoon reach (m)
  grappleMaxTension?: number; // cable break threshold
  laserRange?: number; // thermal ablation beam reach (m)
  netCharges?: number; // weighted Kevlar capture net canisters
  heatShieldFactor?: number; // thermal heating multiplier when mounted (e.g. 0.25 = -75% heat)
  magClampCapacity?: number; // number of large cataloged/medium objects that can affix to this block
  dragSailCharges?: number; // deployable drag-sail de-orbit kits
  captureMaterial?: PanelMaterialId;
  sealed?: boolean; // prevents ocean saltwater corrosion penalty
  autopilotCapable?: boolean;
  defaultStage?: number; // 0 = launch, 1 = upper/collector, 2 = recovery
  hardpoints: Hardpoint[];
}

export interface PlacedPart {
  uid: string;
  defId: string;
  x: number; // craft-local meters (+y is nose/up, +x is right)
  y: number;
  rotation: number; // radians
  stage: number; // used in Advanced Mode staging
}

export interface AnchorRef {
  x: number;
  y: number;
}

export interface TrussMember {
  uid: string;
  a: AnchorRef;
  b: AnchorRef;
}

export interface CustomPanel {
  uid: string;
  a: AnchorRef;
  b: AnchorRef;
  material: PanelMaterialId;
  thickness: number; // 0.12 to 0.55 meters
}

export interface CraftBlueprint {
  id: string;
  name: string;
  parts: PlacedPart[];
  trusses: TrussMember[];
  panels: CustomPanel[];
  advancedStaging: boolean;
  isBootstrap?: boolean;
}

export interface CraftStats {
  dryMass: number;
  fuelMass: number;
  wetMass: number;
  totalThrust: number;
  effectiveIsp: number;
  deltaV: number; // m/s (Tsiolkovsky)
  twr: number;
  totalCost: number;
  comX: number;
  comY: number;
  cotX: number;
  cotY: number;
  thrustDirX: number;
  thrustDirY: number;
  thrustTorqueOffset: number; // perpendicular meters between CoM and net thrust axis
  dragIndex: number; // normalized frontal atmospheric drag rating (1.0 = stock slim rocket)
  dragRating: 'Sleek' | 'Moderate' | 'High Drag' | 'Flying Barn';
  hasPod: boolean;
  hasEngine: boolean;
  hasChute: boolean;
  hasGun: boolean;
  hasMagnet: boolean;
  hasSealedBay: boolean;
  autopilotCapable: boolean;
  warnings: string[];
}

export type SurfaceZoneKind = 'spaceport' | 'plains' | 'ocean' | 'mountains' | 'restricted';

export interface SurfaceZone {
  id: string;
  name: string;
  kind: SurfaceZoneKind;
  startAngle: number; // radians (0 = +y north / initial spaceport, increases clockwise)
  endAngle: number;
  salvageMultiplier: number; // e.g. 1.0 spaceport, 0.85 ocean
  recoveryFee: number; // flat base cost
  partReuseRatio: number; // fraction of intact craft cost refunded
  finePerImpact: number; // penalty for dropping debris / landing in restricted zone
  color: string;
}

export interface OrbitalShell {
  id: string;
  name: string;
  code: string;
  minAlt: number; // meters above surface
  maxAlt: number;
  targetAlt: number;
  smallDebrisCount: number;
  catalogObjectCount: number;
  dustDensity: number; // relative density of untracked <1cm micro-dust across this orbital band
  hazardRating: number; // 0 = starter safe .. 1.6+ = extreme lethal shrapnel environment
  hazardLabel: string;
  retrogradeFraction: number; // fraction moving opposite / high relative speed
  eccentricitySpread: number;
  bountyMultiplier: number;
  color: string;
}

export interface ScaleConfig {
  presetId: 'compact' | 'medium' | 'earth' | 'custom';
  label: string;
  planetRadius: number; // meters
  surfaceGravity: number; // m/s^2
  atmosphereHeight: number; // meters
  autoScalePropulsion: boolean; // scales engine Isp/thrust for Earth-scale reachability
  impactSlowMoEnabled: boolean; // slow time & zoom into heavy impacts / structural breakups
  maxTimeWarp: number;
  shells: OrbitalShell[];
}

export interface FlightPlan {
  targetShellId: string;
  orbitLoops: number; // e.g. 0.45 (sub-orbital skim) to 2.0 loops
  stayInLowestRing: boolean; // keeps flight envelope inside VLEO/selected ring
  landingZoneId: string;
  landingAngle: number; // radians on planet circumference
  speedBandTolerance: number; // +/- fraction around target orbital speed (e.g. 0.16)
}

export interface FlightPlanEstimate {
  requiredDeltaV: number;
  availableDeltaV: number;
  reserveDeltaV: number;
  fuelUsedRatio: number; // 0..2+
  reservePercent: number; // can be negative if over budget
  targetOrbitalSpeed: number;
  minSafeSpeed: number;
  maxSafeSpeed: number;
  estimatedDurationSec: number;
  totalSweep: number; // total clockwise radians from launch pad to chosen landing angle
  feasible: boolean;
  waypoints: { x: number; y: number; phase: 'ascent' | 'cruise' | 'descent' }[];
}

export type DebrisTier = 'micro' | 'small' | 'medium' | 'catalog' | 'player';

export type HazardBehavior = 'volatile_tank' | 'high_spin' | 'multi_module';

export type ArtifactOrigin = 'historical' | 'comical' | 'procedural' | 'player';

export type DebrisShapeId =
  | 'booster'
  | 'satellite'
  | 'fairing'
  | 'panel'
  | 'toolbag'
  | 'probe'
  | 'wreck'
  | 'glove'
  | 'spatula'
  | 'roadster'
  | 'camera'
  | 'toaster'
  | 'flamingo'
  | 'jar';

export interface CatalogEntry {
  catalogId: string; // e.g. OBJ-00005 or PLY-0001
  name: string;
  category: string;
  year: number;
  story: string;
  origin?: ArtifactOrigin;
  preferredShellId?: 'vleo' | 'leo' | 'sso' | 'meo' | 'geo';
  agencyOrNation?: string;
  realOrbitNote?: string;
  educationalFact?: string;
  comedicNote?: string;
  mass: number; // kg
  radius: number; // meters
  material: 'aluminum' | 'titanium' | 'composite' | 'gold-foil' | 'steel';
  shape: DebrisShapeId;
  bountyValue: number;
  salvageValue: number;
  researchValue: number;
  isPlayerDebris?: boolean;
}

export interface PersistentOrbitDebris {
  id: string;
  tier: DebrisTier;
  shellId: string;
  x: number; // float64 planet-centered meters
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  mass: number;
  radius: number;
  material: string;
  catalog?: CatalogEntry;
  originMissionNumber?: number;
  originHeadline?: string;
}

export type CatalogRecoveryMethod = 'museum' | 'returned' | 'deorbited' | 'exited';

export interface RecoveredCatalogRecord {
  catalogId: string;
  name: string;
  category: string;
  story: string;
  year?: number;
  origin?: ArtifactOrigin;
  shape?: DebrisShapeId;
  agencyOrNation?: string;
  realOrbitNote?: string;
  educationalFact?: string;
  comedicNote?: string;
  gazetteHeadline?: string;
  method: CatalogRecoveryMethod;
  rewardCash: number;
  rewardResearch: number;
  missionNumber: number;
}

export interface TechNode {
  id: string;
  tier: 0 | 1 | 2 | 3 | 4 | 5;
  col: number; // tree column (0 = root, 1..5 = tiers)
  row: number; // branch lane row (0 = capture, 1 = materials, 2 = propulsion, 3 = defense/fleet)
  branch: 'core' | 'capture' | 'materials' | 'propulsion' | 'fleet';
  requires: string[]; // prerequisite tech node IDs
  name: string;
  description: string;
  researchCost: number;
  cashCost: number;
  unlocksSummary: string;
  passiveSummary?: string;
  fieldGoalLabel?: string;
  fieldGoalDiscount?: number; // fraction RP discount (e.g. 0.25 = -25% RP)
  previewPartIds: string[];
}

export type ContractPlaystyle = 'salvage' | 'disposal' | 'tactical' | 'any';

export type ContractKind =
  | 'bulk_small'
  | 'eject_debris'
  | 'return_catalog'
  | 'clean_landing'
  | 'museum_maglock'
  | 'sweep_dust'
  | 'return_intact_catalog'
  | 'deorbit_catalog'
  | 'flexible_clearance'
  | 'avert_conjunction'
  | 'safe_hazard_ops'
  | 'armored_no_shear'
  | 'grapple_haul';

export interface ActiveContract {
  id: string;
  title: string;
  description: string;
  kind: ContractKind;
  playstyle?: ContractPlaystyle;
  recommendedTech?: string; // optional helpful gear hint (never a hard requirement!)
  targetCount: number;
  progress: number;
  targetShellId?: 'vleo' | 'leo' | 'sso' | 'meo' | 'geo';
  targetCatalogId?: string;
  rewardCash: number;
  rewardResearch: number;
  completed: boolean;
  source?: 'agency' | 'museum';
  isEmergencyLockdown?: boolean; // special high-payout corridor clearance posted during Sky Lockdown
  remainingLaunches?: number; // expires after N completed launches (zero penalty!)
  acceptedAtMs?: number;
  expiresAtMs?: number; // legacy field retained for save migration
  offerExpiresAtMs?: number;
}

export interface AutomatedLaunchSite {
  id: string;
  name: string;
  angle: number; // radians on planet ring
  unlocked: boolean;
  unlockCost: number;
  assignedBlueprintName: string | null;
  assignedBlueprint?: CraftBlueprint;
  assignedTargetShellId?: string;
  assignedOrbitLoops?: number;
  provenCashPerCycle: number;
  provenResearchPerCycle: number;
  provenDebrisCleared: number;
  cycleDurationSec: number;
  cycleProgressSec: number;
  active: boolean;
  paused?: boolean;
}

export interface NewspaperIssue {
  id: string;
  editionNumber: number;
  missionNumber: number;
  dateLabel: string;
  headline: string;
  subhead: string;
  body: string;
  quoteSpeaker?: string;
  quoteText?: string;
  tag: 'incident' | 'milestone' | 'mission' | 'museum' | 'fleet' | 'moon' | 'finale';
  snapshotDataUrl?: string;
  snapshotCaption?: string;
  read?: boolean;
}

export interface FixtureCatchRecord {
  uid: string;
  kind: 'part' | 'panel' | 'truss';
  defId?: string;
  material?: PanelMaterialId;
  label: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
  a?: { x: number; y: number };
  b?: { x: number; y: number };
  thickness?: number;
  broken: boolean;
  hp: number;
  maxHp: number;
  dustCount: number;
  microCount: number;
  smallCount: number;
  bouncedCount: number;
}

export interface BounceEscapeEvent {
  lx: number;
  ly: number;
  outVx: number;
  outVy: number;
  tier: DebrisTier;
  reason: 'too_fast' | 'hard_surface' | 'saturated';
}

export interface CatchMapSummary {
  fixtures: FixtureCatchRecord[];
  bounces: BounceEscapeEvent[];
  securedViaWinch: number;
  clampedCount: number;
}

export interface MissionSummary {
  missionNumber: number;
  outcome: 'landed' | 'crashed' | 'stranded' | 'burned_up' | 'escaped';
  landingZone: SurfaceZone | null;
  touchdownSpeed: number;
  durationSec: number;
  dustCaptured: number; // untracked <1cm particulate grains swept by cork/aerogel
  microCaptured: number;
  smallCaptured: number;
  debrisVaporized: number;
  debrisEjected: number;
  catalogReturned: CatalogEntry[];
  catalogMuseumReturned: CatalogEntry[];
  catalogDeorbited: CatalogEntry[];
  catalogExited: CatalogEntry[];
  bountyEarnings: number;
  salvageEarnings: number;
  catalogBonus: number;
  contractBonus: number;
  partReuseRefund: number;
  recoveryCost: number;
  saltwaterPenalty: number;
  restrictedFine: number;
  autoDroneCollisions: number;
  autoDroneDamageCost: number;
  damagedAutoSiteIds: string[];
  launchCostPaid: number;
  netCash: number;
  researchEarned: number;
  playerDebrisCreated: CatalogEntry | null;
  kesslerEvents: number;
  kesslerCascadeTriggered?: boolean;
  lockdownLiftedNow?: boolean;
  eligibleForAutomation: boolean;
  blueprintName: string;
  targetShellId: string;
  corkWornAway: boolean;
  conjunctionsPrevented: number;
  grappleCatches?: number;
  volatileDetonatedCount?: number;
  shearedSegmentCount?: number;
  thermalWarningSurvived?: boolean;
  paintFleckEmbedded?: boolean;
  wornCorkReturned?: boolean;
  ownWreckReturned?: boolean;
  ownWreckOriginMissionNumber?: number;
  ownWreckOriginHeadline?: string;
  catchMap?: CatchMapSummary;
  moonDiscoveredNow: boolean;
  ringCleanupGained: Record<string, number>;
  snapshotDataUrl?: string;
  snapshotCaption?: string;
}

export type TutorialStep =
  | 'build_pod'
  | 'build_tank'
  | 'build_engine'
  | 'build_chute'
  | 'build_cork'
  | 'launch_ready'
  | 'plan_map'
  | 'plan_route'
  | 'plan_fuel'
  | 'flight_ignite'
  | 'flight_watch'
  | 'completed';

export type ColorblindMode = 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia' | 'high_contrast';

export interface AccessibilitySettings {
  autoGrabEnabled: boolean; // Auto-fire Harpoon / Magnet on eligible targets smaller than the ship
  autoDeployTactical: boolean; // Auto-deploy Drag-Sail [V] or Capture Net [N] on urgent conjunctions / relics
  autoSlowOnRelic: boolean; // Gently ease to 0.5x for 3s when a ★ Museum Relic or Conjunction approaches
  thermalAutoBrake: boolean; // Automatically bleed overspeed back to safe envelope when throttle is cut
  defaultGuidance: boolean; // Start flights with Guidance Autopilot [G] engaged by default
  defaultSas: boolean; // Start flights with SAS Attitude Damping [F] engaged by default
  defaultAutoDefense: boolean; // Start flights with Auto Point-Defense [C] engaged by default
  slowMoToggleMode: boolean; // Tap [Shift] (or HUD button) to toggle 0.25x Slow-Mo instead of holding
  screenShakeIntensity: number; // 0..1 multiplier for camera shake (0 = off)
  reducedMotion: boolean; // Suppresses camera zoom-lunge, shake, pulsing animations & flash effects (keeps slow-mo reaction time)
  simpleHud: boolean; // Lower-density flight HUD showing core instruments & actions
  colorblindMode: ColorblindMode; // Accessible palette across UI & flight canvas
  uiScale: number; // 0.9 .. 1.25 global UI readability scale
  readableFont: boolean; // Clean spaced sans-serif telemetry instead of dense monospace
  visualAudioCues: boolean; // On-screen directional caption pills for warning chimes & latches
  physicsTolerance: number; // 0.5 (Hardcore) .. 1.5 (Relaxed) landing impact & cork-wear forgiveness
}

export interface GameState {
  cash: number;
  research: number;
  missionCount: number;
  unlockedTechIds: string[];
  fieldMilestones?: string[]; // earned field-data research goals (unlocks RP discounts!)
  recoveredCatalog: RecoveredCatalogRecord[];
  persistentPlayerDebris: PersistentOrbitDebris[];
  contracts: ActiveContract[];
  contractOffers?: ActiveContract[];
  launchSites: AutomatedLaunchSite[];
  scaleConfig: ScaleConfig;
  currentBlueprint: CraftBlueprint;
  savedBlueprints?: CraftBlueprint[];
  provenShellIds?: string[];
  ringCleanup?: Record<string, number>; // 0..100 cleanup % per orbital band
  newspapers?: NewspaperIssue[];
  seenStoryEvents?: string[];
  introSeen?: boolean;
  tutorialStep?: TutorialStep;
  victoryTriggered?: boolean;
  cycleCount?: number;
  moonDiscovered?: boolean;
  audioMuted?: boolean;
  audioVolume?: number;
  accessibility?: AccessibilitySettings;
  currentFlightPlan: FlightPlan;
  totalDebrisCleared: number;
  kesslerIndex: number; // 0..100+
  skyLockdownActive?: boolean; // Systemic Sky Lockdown crisis state triggered at 100% Kessler
  isSandbox?: boolean; // Isolated Sandbox / Chaos mode (all tech unlocked, infinite cash, chaos controls)
}
