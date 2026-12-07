import * as planck from 'planck';

// Raise Box2D's default 2.0 m/step (120 m/s at 60Hz) speed cap so orbital velocities,
// overspeed thermal heating, kinetic bullets, and 1:1 Earth-scale orbits run unclamped!
planck.Settings.maxTranslation = 250;
import { getAccessibility } from './accessibility';
import { sfx } from './audio';
import {
  createPlayerDebrisCatalogEntry,
  getCatalogEntryByNumber,
  getCuratedArtifactsForShell,
  PAINT_FLECK_EXHIBIT,
  TOTAL_CATALOG_OBJECTS,
} from './catalog';
import {
  getCircularSpeed,
  getGravitationalParameter,
  getMoonWorldPos,
  getPropulsionScale,
  getSurfaceZoneAtAngle,
  normalizeAngle,
  PANEL_MATERIALS,
} from './config';
import { SKY_LOCKDOWN_INSURANCE_MUL } from './contracts';
import {
  computeCraftStats,
  computeJointStressReport,
  computePartConnections,
  estimateFlightPlan,
  findStructurallyConnectedUids,
  getPanelMassAndCost,
  getTrussMassAndCost,
  PartConnectionSeam,
  StructuralNode,
} from './craftPhysics';
import { createStarterScoopBlueprint, getUnlockedPassives, PARTS, TechPassives } from './parts';
import {
  AccessibilitySettings,
  BounceEscapeEvent,
  CatalogEntry,
  CatchMapSummary,
  CraftBlueprint,
  DebrisTier,
  FixtureCatchRecord,
  FlightPlan,
  FlightPlanEstimate,
  GameState,
  HazardBehavior,
  MissionSummary,
  PanelMaterialId,
  PersistentOrbitDebris,
  ScaleConfig,
  SurfaceZone,
} from './types';

export interface FlightInput {
  throttleUp: boolean;
  throttleDown: boolean;
  rotateLeft: boolean;
  rotateRight: boolean;
  fireGun: boolean;
  magnetActive: boolean;
  grappleActive?: boolean;
  slowMode?: boolean;
  aimWorldX: number;
  aimWorldY: number;
}

export interface LiveGrappleState {
  phase: 'shooting' | 'latched' | 'retracting';
  mountWorldX: number;
  mountWorldY: number;
  headX: number;
  headY: number;
  headVx: number;
  headVy: number;
  cableLength: number;
  maxRange: number;
  maxTension: number;
  tensionRatio: number; // 0..1 (> 1 snaps!)
  target: LiveDebris | null;
  autoGrab?: boolean;
}

export interface LiveLaserBeam {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  hitting: boolean;
  targetName?: string;
}

export interface CraftFixtureMeta {
  kind: 'part' | 'panel' | 'truss';
  uid: string;
  defId?: string;
  material?: PanelMaterialId;
  thickness?: number;
  hp: number;
  maxHp: number;
  unitCost: number;
  dryMass: number;
  embedCount: number;
  maxEmbed: number;
  dustCount: number;
  maxDust: number;
  dustValue: number;
  microCount: number;
  smallCount: number;
  bouncedCount?: number;
  baseLoadPerG?: number;
  padStressSec?: number;
  storedCargoMass: number;
  broken: boolean;
  stage: number;
  // Local geometry for rendering
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
  a?: { x: number; y: number };
  b?: { x: number; y: number };
}

export interface EmbeddedSpeck {
  fixtureUid: string;
  lx: number;
  ly: number;
  size: number;
  color: string;
  tier: 'micro' | 'small';
  mass: number;
  value: number;
}

export interface ClampedObject {
  id: string;
  fixtureUid: string;
  slotIndex: number;
  lx: number;
  ly: number;
  localAngle: number;
  radius: number;
  mass: number;
  tier: DebrisTier;
  material: string;
  color: string;
  catalog?: CatalogEntry;
  sourceDebrisId: string;
  originMissionNumber?: number;
  originHeadline?: string;
  attachedFixture: planck.Fixture;
}

export interface LiveDebris {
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
  color: string;
  catalog?: CatalogEntry;
  originMissionNumber?: number;
  originHeadline?: string;
  body: planck.Body | null; // promoted to Box2D when inside active bubble
  ejectedCreditGiven: boolean;
  dragSailDeployed?: boolean;
  netted?: boolean;
  laserHeat?: number;
  autoGrabIgnoreUntilSec?: number;
  hazardBehavior?: HazardBehavior;
  spinDeflectCooldownUntil?: number;
  removed: boolean;
}

export interface LiveBullet {
  id: number;
  body: planck.Body;
  ttl: number;
  mass: number;
}

export interface LiveAutoCraft {
  id: string;
  siteId: string;
  siteName: string;
  callsign: string;
  blueprintName: string;
  blueprint: CraftBlueprint;
  partSeams: PartConnectionSeam[];
  halfW: number;
  halfH: number;
  padAngle: number;
  targetShellId: string;
  targetAlt: number;
  speedFactor: number;
  x: number; // float64 planet-centered meters
  y: number;
  vx: number;
  vy: number;
  angle: number; // body nose angle (0 = +Y)
  omega: number;
  mass: number;
  radius: number;
  hp: number;
  maxHp: number;
  phase: 'pad' | 'ascent' | 'orbit' | 'deorbit' | 'landed' | 'damaged' | 'destroyed';
  throttle: number;
  elapsedOrbitSec: number;
  maxOrbitSec: number;
  body: planck.Body | null;
  damagedByPlayer: boolean;
  destroyed: boolean;
  collisionCooldown: number;
  waypoints: { x: number; y: number }[];
}

export interface LiveConjunctionAlert {
  id: string;
  shellId: string;
  debrisIdA: string;
  debrisIdB: string;
  timeRemainingSec: number;
  resolved: boolean;
  prevented: boolean;
}

export interface SparkParticle {
  x: number; // world meters
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

export interface KesslerShockwave {
  x: number; // world meters
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  color: string;
}

export interface ImpactFocus {
  localX: number; // craft-local meters so zoom locks smoothly onto the exact hit/shear spot!
  localY: number;
  label: string;
  severity: 'hit' | 'shear' | 'heat';
  remainingRealSec: number;
  durationRealSec: number;
  timeScale: number;
  suppressCameraLunge?: boolean;
}

export interface HudToast {
  id: number;
  text: string;
  tone: 'good' | 'warn' | 'bad' | 'rare' | 'info';
  ttl: number;
  mergeKey?: string;
  shearMeta?: { segments: number; cargoLost: number; reasons: string[] };
  grabMeta?: { items: number; value: number; lastLabel: string };
}

export interface VisualAudioCue {
  id: number;
  icon: string;
  text: string;
  tone: 'info' | 'good' | 'warn' | 'bad' | 'rare';
  ttl: number;
}

interface PendingEmbed {
  debris: LiveDebris;
  fixtureMeta: CraftFixtureMeta;
  hitLocalX: number;
  hitLocalY: number;
  relVx: number;
  relVy: number;
}

interface PendingBulletHit {
  bullet: LiveBullet;
  debris: LiveDebris;
  hitWorldX: number;
  hitWorldY: number;
  relVx: number;
  relVy: number;
}

interface PendingPanelDamage {
  meta: CraftFixtureMeta;
  damage: number;
  hitWorldX: number;
  hitWorldY: number;
  debris: LiveDebris;
  relSpeed: number;
}

interface PendingAutoCollision {
  autoCraft: LiveAutoCraft;
  craftMeta: CraftFixtureMeta | null; // null if struck by stray player bullet
  relSpeed: number;
  hitWorldX: number;
  hitWorldY: number;
  fromBullet: boolean;
}

export class FlightSimulation {
  public readonly scaleCfg: ScaleConfig;
  public readonly blueprint: CraftBlueprint;
  public readonly flightPlan: FlightPlan;
  public readonly planEstimate: FlightPlanEstimate;
  public readonly mu: number;

  // Floating-origin Box2D world (craft-centered local meters)
  public world: planck.World;
  public originX = 0;
  public originY = 0;
  public craftBody!: planck.Body;
  public fixtures: { fixture: planck.Fixture; meta: CraftFixtureMeta }[] = [];

  // Craft runtime state
  public throttle = 0; // 0..1 commanded throttle
  public effectiveThrottle = 0; // 0..1 actual thrust output (0 when fuel is empty or no active engine)
  public fuel = 0;
  public maxFuel = 0;
  public ammo = 0;
  public maxAmmo = 0;
  public dragSailCharges = 0;
  public maxDragSailCharges = 0;
  public netCharges = 0;
  public maxNetCharges = 0;
  public gunCooldown = 0;
  public passives: TechPassives;
  public grappleState: LiveGrappleState | null = null;
  public grappleCatches = 0;
  public laserBeam: LiveLaserBeam | null = null;
  public thermalWarningSurvived = false;
  public chuteDeployed = false;
  public currentStage = 0;
  public thermalStress = 0; // 0..100
  public maxThermalStressReached = 0; // tracks peak thermal load for persistent in-flight hull scorch marks
  public thermalAutoBraking = false;
  public craftDestroyed = false;
  public elapsedSec = 0;
  public timeWarp = 1;
  public paused = false;
  public slowModeActive = false;
  public autoSlowRemainingSec = 0;
  public autoSlowReason = '';
  public effectiveTimeScale = 1;
  public launched = false;
  public finished = false;
  public summary: MissionSummary | null = null;

  // Guidance Autopilot, SAS Stability Assist, Auto Point-Defense & Auto-Grab Assist
  public guidanceEnabled = true;
  public sasEnabled = true;
  public autoDefenseEnabled = true;
  public autoGrabEnabled = true;
  public pdTarget: LiveDebris | null = null;
  public pdMountWorld: { x: number; y: number } | null = null;
  public manualOverrideTimer = 0;
  public guidancePhase: 'pad' | 'ascent' | 'cruise' | 'deorbit' | 'landing' | 'override' | 'manual' = 'pad';
  public angleSwept = 0;
  private lastOrbitTheta = 0;
  private ascentDone = false;
  private enteredDeorbit = false;

  // Entities
  public debris: LiveDebris[] = [];
  public autoCrafts: LiveAutoCraft[] = [];
  public bullets: LiveBullet[] = [];
  public sparks: SparkParticle[] = [];
  public embeddedSpecks: EmbeddedSpeck[] = [];
  public clampedObjects: ClampedObject[] = [];
  public partSeams: PartConnectionSeam[] = [];
  public toasts: HudToast[] = [];
  public audioCues: VisualAudioCue[] = [];
  public bounceEvents: BounceEscapeEvent[] = [];
  private bouncedDebrisIds = new Set<string>();
  private autoSlowSeenIds = new Set<string>();
  private lowFuelCueFired = false;
  private paintFleckAligned = false;
  private wasManualMagnet = false;
  private winchCreditedMicro = 0;
  private winchCreditedSmall = 0;
  private winchCreditedCatalog = 0;
  private acc: AccessibilitySettings;
  public paintFleckEmbedded = false;
  public autoDroneCollisions = 0;
  public impactFocus: ImpactFocus | null = null;
  public currentHazardRating = 0;
  private impactCooldownRealSec = 0;
  private heatWarningArmed = true;
  private outerHazardBoltTimer = 1.6;
  private warnedOuterShellId: string | null = null;

  // Predicted trajectory & guideline telemetry
  public predictedArc: { x: number; y: number }[] = [];
  public predictedLandingAngle: number | null = null;
  public predictedLandingZone: SurfaceZone | null = null;
  public nearestGuidelinePoint: { x: number; y: number } | null = null;
  public guidelineOffsetMeters = 0;
  public speedStatus: 'low' | 'nominal' | 'high' | 'surface' = 'surface';
  public currentAltitude = 0;
  public maxAltitudeReached = 0;
  public currentSpeed = 0;
  public targetOrbitalSpeed = 0;

  // Counters
  public dustCaptured = 0;
  public dustSalvageValue = 0;
  public currentDustDensity = 0;
  public effectiveCaptureSpan = 0;
  public tractorTarget: LiveDebris | null = null;
  public tractorMountWorld: { x: number; y: number } | null = null;
  public tractorAimWorld: { x: number; y: number } | null = null;
  public tractorBeamActive = false;
  public tractorAutoActive = false;
  public winchSalvageValue = 0;
  public winchSecuredCount = 0;
  public winchSecuredCatalog: CatalogEntry[] = [];
  public microCaptured = 0;
  public smallCaptured = 0;
  public debrisVaporized = 0;
  public debrisEjected = 0;
  public catalogDeorbited: CatalogEntry[] = [];
  public catalogExited: CatalogEntry[] = [];
  public kesslerEvents = 0;
  public liveKesslerIndex = 0;
  public kesslerCascadeActive = false;
  public kesslerCascadeTriggered = false;
  public kesslerShockwaves: KesslerShockwave[] = [];
  public volatileDetonatedCount = 0;
  private kesslerCascadeWavesLeft = 0;
  private kesslerCascadeWaveTimer = 0;
  private kesslerCascadeTailSec = 0;
  public liveBountyEarned = 0;

  // Target lock, conjunction alert, Moon discovery, impact shake & ring cleanup telemetry
  public lockedTargetId: string | null = null;
  public activeConjunction: LiveConjunctionAlert | null = null;
  public conjunctionsPrevented = 0;
  public moonDiscoveredNow = false;
  public corkWornAway = false;
  public shakeIntensity = 0;
  public currentAirDensity = 0;
  public ringCleanupGained: Record<string, number> = { vleo: 0, leo: 0, shrapnel: 0, meo: 0, geo: 0 };

  private conjunctionSpawnedThisRun = false;

  private dustAccumulator = 0;
  private maxDustCapacity = 0;
  private checkedLiftoffConnectivity = false;
  private autoCraftsLaunched = false;

  private launchCostPaid: number;
  private missionNumber: number;
  private nextToastId = 1;
  private nextBulletId = 1;
  private kesslerTimer = 0;
  private predictTimer = 0;
  private pendingEmbeds: PendingEmbed[] = [];
  private pendingBulletHits: PendingBulletHit[] = [];
  private pendingDamages: PendingPanelDamage[] = [];
  private pendingAutoCollisions: PendingAutoCollision[] = [];
  private removedDebrisIds = new Set<string>();
  private stateRef: GameState;
  private propulsionScale: { ispMul: number; thrustMul: number };
  private baseDryMass = 0;
  private cargoMass = 0;
  private lastMassSyncFuel = 0;
  private baseHullHp = 0;
  private craftBottomOffset = 1.5;

  constructor(state: GameState) {
    this.stateRef = state;
    this.scaleCfg = state.scaleConfig;
    this.blueprint = JSON.parse(JSON.stringify(state.currentBlueprint)) as CraftBlueprint;
    this.flightPlan = { ...state.currentFlightPlan };
    this.planEstimate = estimateFlightPlan(this.blueprint, this.flightPlan, this.scaleCfg);
    this.mu = getGravitationalParameter(this.scaleCfg);
    this.propulsionScale = getPropulsionScale(this.scaleCfg);
    this.passives = getUnlockedPassives(state.unlockedTechIds);
    this.acc = getAccessibility(state);
    const isGuidedTutorial =
      state.tutorialStep === 'flight_ignite' || state.tutorialStep === 'flight_watch';
    this.autoGrabEnabled = this.acc.autoGrabEnabled;
    this.guidanceEnabled = isGuidedTutorial ? true : this.acc.defaultGuidance;
    this.sasEnabled = isGuidedTutorial ? true : this.acc.defaultSas;
    this.autoDefenseEnabled = isGuidedTutorial ? true : this.acc.defaultAutoDefense;
    this.missionNumber = state.missionCount + 1;
    this.liveKesslerIndex = Math.max(0, Math.min(100, state.kesslerIndex ?? 12));

    const stats = computeCraftStats(this.blueprint, this.scaleCfg, state.unlockedTechIds);
    this.launchCostPaid = state.isSandbox
      ? 0
      : state.skyLockdownActive
        ? Math.round(stats.totalCost * SKY_LOCKDOWN_INSURANCE_MUL)
        : stats.totalCost;
    this.maxFuel = stats.fuelMass;
    this.fuel = stats.fuelMass;
    this.lastMassSyncFuel = this.fuel;
    this.baseDryMass = stats.dryMass;
    this.targetOrbitalSpeed = this.planEstimate.targetOrbitalSpeed;

    // Count ammo across guns, drag-sail charges & capture net canisters
    let ammoTotal = 0;
    let sailTotal = 0;
    let netTotal = 0;
    for (const p of this.blueprint.parts) {
      const def = PARTS[p.defId];
      if (def?.ammoCapacity) ammoTotal += def.ammoCapacity;
      if (def?.dragSailCharges) sailTotal += def.dragSailCharges;
      if (def?.netCharges) netTotal += def.netCharges;
    }
    this.maxAmmo = ammoTotal;
    this.ammo = ammoTotal;
    this.maxDragSailCharges = sailTotal;
    this.dragSailCharges = sailTotal;
    this.maxNetCharges = netTotal;
    this.netCharges = netTotal;

    this.world = new planck.World({ gravity: planck.Vec2(0, 0) });
    this.setupCraftBody();
    this.setupCollisionListeners();
    this.populateOrbitalDebris();
    this.populateAutonomousCrafts();
    this.updatePrediction();
    this.pushToast(
      this.guidanceEnabled
        ? `Guidance Autopilot ARMED. Press [G] (or click Auto-Launch) to fly the line hands-free while aiming with Mouse, or press [W/A/D] to override manually.`
        : `Manual Flight ARMED (Full Manual defaults). Press [W]/[Z] to ignite, [A/D] to steer, or [G] to engage Guidance Autopilot.`,
      'info'
    );
  }

  public syncAccessibility(): void {
    this.acc = getAccessibility(this.stateRef);
  }

  public toWorld(lx: number, ly: number): { x: number; y: number } {
    return { x: this.originX + lx, y: this.originY + ly };
  }

  public toLocal(wx: number, wy: number): { x: number; y: number } {
    return { x: wx - this.originX, y: wy - this.originY };
  }

  public getCraftWorldPos(): { x: number; y: number } {
    const p = this.craftBody.getPosition();
    return this.toWorld(p.x, p.y);
  }

  public getCraftWorldVel(): { x: number; y: number } {
    const v = this.craftBody.getLinearVelocity();
    return { x: v.x, y: v.y };
  }

  public getImpactFocusWorldPos(): { x: number; y: number } | null {
    if (!this.impactFocus) return null;
    const loc = this.craftBody.getWorldPoint(
      planck.Vec2(this.impactFocus.localX, this.impactFocus.localY)
    );
    return { x: this.originX + loc.x, y: this.originY + loc.y };
  }

  public pushToast(text: string, tone: HudToast['tone'] = 'info'): void {
    this.toasts.push({ id: this.nextToastId++, text, tone, ttl: 4.2 });
    if (this.toasts.length > 5) this.toasts.shift();
  }

  public pushAudioCue(
    icon: string,
    text: string,
    tone: VisualAudioCue['tone'] = 'info'
  ): void {
    this.audioCues.push({ id: this.nextToastId++, icon, text, tone, ttl: 3.4 });
    if (this.audioCues.length > 3) this.audioCues.shift();
  }

  /**
   * Collapses rapid structural shears / cargo loss alerts into one clean, readable summary toast
   * instead of stacking 2-4 spammy boxes during a collision or abrasion cascade.
   */
  private pushShearLossToast(segments: number, cargoLost: number, reason: string): void {
    const cleanReason = reason.trim();
    const existing = this.toasts.find((t) => t.mergeKey === 'shear_loss' && t.shearMeta);
    if (existing && existing.shearMeta) {
      existing.shearMeta.segments += segments;
      existing.shearMeta.cargoLost += cargoLost;
      if (cleanReason && !existing.shearMeta.reasons.includes(cleanReason)) {
        existing.shearMeta.reasons.push(cleanReason);
      }
      const m = existing.shearMeta;
      const segText = m.segments === 1 ? '1 segment sheared' : `${m.segments} segments sheared`;
      const reasonText = m.reasons.slice(0, 3).join(', ');
      const cargoText = m.cargoLost > 0 ? ` · ${m.cargoLost} captured cargo lost` : '';
      existing.text = `⚠ Hull Loss: ${segText} (${reasonText})${cargoText}`;
      existing.ttl = 5.0;
      return;
    }

    const segText = segments === 1 ? '1 segment sheared' : `${segments} segments sheared`;
    const cargoText = cargoLost > 0 ? ` · ${cargoLost} captured cargo lost` : '';
    this.toasts.push({
      id: this.nextToastId++,
      text: `⚠ Hull Loss: ${segText} (${cleanReason})${cargoText}`,
      tone: 'bad',
      ttl: 5.0,
      mergeKey: 'shear_loss',
      shearMeta: {
        segments,
        cargoLost,
        reasons: cleanReason ? [cleanReason] : [],
      },
    });
    if (this.toasts.length > 5) this.toasts.shift();
  }

  private pushGrabSecureToast(label: string, value: number): void {
    const existing = this.toasts.find((t) => t.mergeKey === 'grab_secure' && t.grabMeta);
    if (existing && existing.grabMeta) {
      existing.grabMeta.items += 1;
      existing.grabMeta.value += value;
      existing.grabMeta.lastLabel = label;
      existing.text = `✓ Secured ${existing.grabMeta.items} items (latest: ${label} · +$${Math.round(existing.grabMeta.value)})`;
      existing.ttl = 4.2;
      return;
    }

    this.toasts.push({
      id: this.nextToastId++,
      text: `✓ Secured ${label} (+$${Math.round(value)})`,
      tone: 'good',
      ttl: 4.2,
      mergeKey: 'grab_secure',
      grabMeta: { items: 1, value, lastLabel: label },
    });
    if (this.toasts.length > 5) this.toasts.shift();
  }

  /**
   * Returns approximate bounding radius of the intact ship (meters) used to ensure
   * Auto-Grab never tries to snatch objects larger than the ship itself.
   */
  public getCraftSpanRadius(): number {
    let maxR = 2.0;
    for (const f of this.fixtures) {
      if (f.meta.broken) continue;
      if (f.meta.a && f.meta.b) {
        const ra = Math.hypot(f.meta.a.x, f.meta.a.y);
        const rb = Math.hypot(f.meta.b.x, f.meta.b.y);
        if (ra > maxR) maxR = ra;
        if (rb > maxR) maxR = rb;
      } else {
        const r = Math.hypot(f.meta.cx, f.meta.cy) + Math.max(f.meta.w, f.meta.h) * 0.5;
        if (r > maxR) maxR = r;
      }
    }
    return maxR;
  }

  public isDebrisLargerThanShip(d: LiveDebris): boolean {
    const shipRadius = this.getCraftSpanRadius();
    const shipMass = Math.max(120, this.craftBody.getMass());
    return d.radius >= shipRadius * 0.72 || d.mass >= shipMass * 0.38;
  }

  private isSmallSecurableItem(d: LiveDebris): boolean {
    if (d.tier === 'micro' || d.tier === 'small') return true;
    // Compact historical/comical relics (e.g. EVA glove, spatula, camera, tool bag) fit right in the winch bay!
    if (d.tier === 'catalog' && d.radius <= 0.75 && d.mass <= 25) return true;
    return false;
  }

  private hasOpenMagClampSlot(): boolean {
    return this.clampedObjects.length < this.getTotalMagClampCapacity();
  }

  private getNearestOpenMagClampWorld(fromX: number, fromY: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestDist = Infinity;
    for (const f of this.fixtures) {
      if (f.meta.broken || f.meta.kind !== 'part' || !f.meta.defId) continue;
      const cap = PARTS[f.meta.defId]?.magClampCapacity ?? 0;
      if (cap <= 0) continue;
      const occupied = new Set(
        this.clampedObjects.filter((c) => c.fixtureUid === f.meta.uid).map((c) => c.slotIndex)
      );
      for (let slot = 0; slot < cap; slot++) {
        if (occupied.has(slot)) continue;
        const localOX = cap === 2 ? (slot === 0 ? -0.68 : 0.68) : 0;
        const localOY = f.meta.h * 0.5 + 0.72;
        const c = Math.cos(f.meta.rotation);
        const s = Math.sin(f.meta.rotation);
        const lx = f.meta.cx + localOX * c - localOY * s;
        const ly = f.meta.cy + localOX * s + localOY * c;
        const wLocal = this.craftBody.getWorldPoint(planck.Vec2(lx, ly));
        const wx = this.originX + wLocal.x;
        const wy = this.originY + wLocal.y;
        const dist = Math.hypot(wx - fromX, wy - fromY);
        if (dist < bestDist) {
          bestDist = dist;
          best = { x: wx, y: wy };
        }
      }
    }
    return best;
  }

  /**
   * Secures a reeled-in small debris item (or compact relic) directly into the craft's recovery bay.
   */
  private secureSmallDebris(d: LiveDebris): void {
    if (d.removed) return;
    d.removed = true;
    if (d.body) {
      this.world.destroyBody(d.body);
      d.body = null;
    }
    if (this.tractorTarget && this.tractorTarget.id === d.id) {
      this.tractorTarget = null;
    }

    const shell = this.scaleCfg.shells.find((s) => s.id === d.shellId);
    const mult = shell?.bountyMultiplier ?? 1;

    let itemVal = 0;
    if (d.catalog) {
      if (d.catalog.catalogId === 'EDU-0002') {
        this.paintFleckEmbedded = true;
      }
      this.winchSecuredCatalog.push(d.catalog);
      itemVal = Math.round(d.catalog.salvageValue * mult);
      this.addRingCleanup(d.shellId, 4.5);
      this.winchCreditedCatalog += 1;
    } else if (d.tier === 'micro') {
      this.microCaptured += 1;
      itemVal = Math.round(18 * mult);
      this.winchSalvageValue += itemVal;
      this.addRingCleanup(d.shellId, 0.55);
      this.winchCreditedMicro += 1;
    } else {
      this.smallCaptured += 1;
      itemVal = Math.round(44 * mult);
      this.winchSalvageValue += itemVal;
      this.addRingCleanup(d.shellId, 1.15);
      this.winchCreditedSmall += 1;
    }

    this.winchSecuredCount += 1;
    this.cargoMass += Math.min(25, Math.max(0.5, d.mass));
    this.syncCraftMass();
    sfx.playMagLatch();
    this.pushAudioCue('🧲', `Secured ${d.catalog?.catalogId ?? d.material}`, 'good');
    this.spawnSparkBurst(d.x, d.y, '#3ce396', 10);
    this.pushGrabSecureToast(d.catalog?.catalogId ?? d.material, itemVal);
  }

  public toggleAutoGrab(): boolean {
    this.autoGrabEnabled = !this.autoGrabEnabled;
    if (this.stateRef.accessibility) {
      this.stateRef.accessibility.autoGrabEnabled = this.autoGrabEnabled;
    }
    if (!this.autoGrabEnabled) {
      this.tractorAutoActive = false;
      if (this.grappleState?.autoGrab) {
        this.grappleState.target = null;
        this.grappleState.phase = 'retracting';
        this.grappleState.autoGrab = false;
      }
    }
    this.pushToast(
      this.autoGrabEnabled
        ? 'Auto-Grab Assist: ON (automatically reels in & secures manageable items)'
        : 'Auto-Grab Assist: OFF (manual [RMB]/[E] aiming only)',
      'info'
    );
    return this.autoGrabEnabled;
  }

  public hasGrabberMounted(): boolean {
    return this.fixtures.some(
      (f) =>
        !f.meta.broken &&
        f.meta.kind === 'part' &&
        f.meta.defId &&
        (PARTS[f.meta.defId]?.toolType === 'grapple' || PARTS[f.meta.defId]?.toolType === 'magnet')
    );
  }

  private setupCraftBody(): void {
    // Compute lowest Y in craft blueprint so it sits cleanly on the launch pad at (0, +R)
    let minY = 0;
    for (const p of this.blueprint.parts) {
      const def = PARTS[p.defId];
      if (!def) continue;
      minY = Math.min(minY, p.y - def.height * 0.5);
    }
    for (const pan of this.blueprint.panels) {
      minY = Math.min(minY, pan.a.y, pan.b.y);
    }

    this.craftBottomOffset = Math.max(1.0, -minY + 0.15);
    this.originX = 0;
    this.originY = this.scaleCfg.planetRadius + this.craftBottomOffset;

    this.craftBody = this.world.createDynamicBody({
      position: planck.Vec2(0, 0),
      angle: 0,
      bullet: true,
      linearDamping: 0,
      angularDamping: 0.35,
    });

    this.fixtures = [];
    let totalHp = 0;

    for (const p of this.blueprint.parts) {
      const def = PARTS[p.defId];
      if (!def) continue;
      const area = Math.max(0.2, def.width * def.height);
      const partMass = def.mass + (def.fuelCapacity ?? 0);
      const shape = planck.Box(
        def.width * 0.5,
        def.height * 0.5,
        planck.Vec2(p.x, p.y),
        p.rotation
      );
      const mat = def.captureMaterial ? PANEL_MATERIALS[def.captureMaterial] : null;
      const fixture = this.craftBody.createFixture(shape, {
        density: partMass / area,
        friction: mat ? mat.friction : 0.5,
        restitution: mat ? mat.restitution : 0.25,
      });
      const maxEmbed = mat ? Math.round(def.width * mat.maxCapacityPerMeter * 1.4) : 0;
      const meta: CraftFixtureMeta = {
        kind: 'part',
        uid: p.uid,
        defId: def.id,
        material: def.captureMaterial,
        hp: def.hp,
        maxHp: def.hp,
        unitCost: def.cost,
        dryMass: def.mass,
        embedCount: 0,
        maxEmbed,
        dustCount: 0,
        maxDust: mat ? Math.round(def.width * (def.captureMaterial === 'aerogel' ? 52 : 34)) : 0,
        dustValue: 0,
        microCount: 0,
        smallCount: 0,
        storedCargoMass: 0,
        broken: false,
        stage: p.stage,
        cx: p.x,
        cy: p.y,
        w: def.width,
        h: def.height,
        rotation: p.rotation,
      };
      fixture.setUserData(meta);
      this.fixtures.push({ fixture, meta });
      totalHp += def.hp;
    }

    for (const t of this.blueprint.trusses) {
      const { length, mass, cost } = getTrussMassAndCost(t.a, t.b);
      if (length < 0.2) continue;
      const cx = (t.a.x + t.b.x) * 0.5;
      const cy = (t.a.y + t.b.y) * 0.5;
      const rot = Math.atan2(t.b.y - t.a.y, t.b.x - t.a.x);
      const shape = planck.Box(length * 0.5, 0.09, planck.Vec2(cx, cy), rot);
      const fixture = this.craftBody.createFixture(shape, {
        density: mass / Math.max(0.1, length * 0.18),
        friction: 0.4,
        restitution: 0.25,
      });
      const meta: CraftFixtureMeta = {
        kind: 'truss',
        uid: t.uid,
        hp: 150,
        maxHp: 150,
        unitCost: cost,
        dryMass: mass,
        embedCount: 0,
        maxEmbed: 0,
        dustCount: 0,
        maxDust: 0,
        dustValue: 0,
        microCount: 0,
        smallCount: 0,
        storedCargoMass: 0,
        broken: false,
        stage: 1,
        cx,
        cy,
        w: length,
        h: 0.18,
        rotation: rot,
        a: { ...t.a },
        b: { ...t.b },
      };
      fixture.setUserData(meta);
      this.fixtures.push({ fixture, meta });
      totalHp += 150;
    }

    for (const pan of this.blueprint.panels) {
      const { length, mass, cost, maxHp } = getPanelMassAndCost(pan.a, pan.b, pan.material, pan.thickness);
      if (length < 0.2) continue;
      const mat = PANEL_MATERIALS[pan.material];
      const cx = (pan.a.x + pan.b.x) * 0.5;
      const cy = (pan.a.y + pan.b.y) * 0.5;
      const rot = Math.atan2(pan.b.y - pan.a.y, pan.b.x - pan.a.x);
      const shape = planck.Box(length * 0.5, pan.thickness * 0.5, planck.Vec2(cx, cy), rot);
      const fixture = this.craftBody.createFixture(shape, {
        density: mass / Math.max(0.1, length * pan.thickness),
        friction: mat.friction,
        restitution: mat.restitution,
      });
      const maxEmbed = Math.round(length * mat.maxCapacityPerMeter * (0.7 + pan.thickness * 2.2));
      const maxDust =
        mat.captureKind === 'embed'
          ? Math.round(length * (pan.material === 'aerogel' ? 48 : 28) * (0.55 + pan.thickness * 2.4))
          : 0;
      const meta: CraftFixtureMeta = {
        kind: 'panel',
        uid: pan.uid,
        material: pan.material,
        thickness: pan.thickness,
        hp: maxHp,
        maxHp,
        unitCost: cost,
        dryMass: mass,
        embedCount: 0,
        maxEmbed,
        dustCount: 0,
        maxDust,
        dustValue: 0,
        microCount: 0,
        smallCount: 0,
        storedCargoMass: 0,
        broken: false,
        stage: 1,
        cx,
        cy,
        w: length,
        h: pan.thickness,
        rotation: rot,
        a: { ...pan.a },
        b: { ...pan.b },
      };
      fixture.setUserData(meta);
      this.fixtures.push({ fixture, meta });
      totalHp += maxHp;
    }

    this.baseHullHp = Math.max(1, totalHp);
    this.refreshPartSeams();

    // Wire Bench Joint Stress model directly into liftoff physics (base load per Earth-G per fixture!)
    const stressReport = computeJointStressReport(
      this.blueprint,
      this.scaleCfg,
      this.stateRef.unlockedTechIds
    );
    const refG = Math.max(0.5, stressReport.launchG);
    const loadPerGByUid = new Map<string, number>();
    for (const j of stressReport.joints) {
      const perG = j.loadRatio / refG;
      loadPerGByUid.set(j.uid, Math.max(loadPerGByUid.get(j.uid) ?? 0, perG));
    }
    for (const f of this.fixtures) {
      f.meta.baseLoadPerG = loadPerGByUid.get(f.meta.uid) ?? 0;
      f.meta.padStressSec = 0;
    }
  }

  private refreshPartSeams(): void {
    const intactParts = this.fixtures
      .filter((f) => !f.meta.broken && f.meta.kind === 'part' && f.meta.defId)
      .map((f) => ({
        uid: f.meta.uid,
        defId: f.meta.defId!,
        x: f.meta.cx,
        y: f.meta.cy,
        rotation: f.meta.rotation,
      }));
    this.partSeams = computePartConnections(intactParts);
  }

  private setupCollisionListeners(): void {
    this.world.on('pre-solve', (contact) => {
      const fa = contact.getFixtureA();
      const fb = contact.getFixtureB();
      const ba = fa.getBody();
      const bb = fb.getBody();

      const ua = fa.getUserData() as
        | CraftFixtureMeta
        | { kind: 'debris'; debris: LiveDebris }
        | { kind: 'bullet'; bullet: LiveBullet }
        | { kind: 'auto_craft'; autoCraft: LiveAutoCraft }
        | null;
      const ub = fb.getUserData() as
        | CraftFixtureMeta
        | { kind: 'debris'; debris: LiveDebris }
        | { kind: 'bullet'; bullet: LiveBullet }
        | { kind: 'auto_craft'; autoCraft: LiveAutoCraft }
        | null;
      if (!ua || !ub) return;

      // Bullet vs Autonomous Craft (friendly fire!)
      if (ua.kind === 'bullet' && ub.kind === 'auto_craft') {
        contact.setEnabled(false);
        if (ua.bullet.ttl > 0 && !ub.autoCraft.destroyed) {
          ua.bullet.ttl = 0;
          const bp = ba.getPosition();
          const bv = ba.getLinearVelocity();
          const av = bb.getLinearVelocity();
          this.pendingAutoCollisions.push({
            autoCraft: ub.autoCraft,
            craftMeta: null,
            relSpeed: Math.hypot(bv.x - av.x, bv.y - av.y),
            hitWorldX: this.originX + bp.x,
            hitWorldY: this.originY + bp.y,
            fromBullet: true,
          });
        }
        return;
      }
      if (ub.kind === 'bullet' && ua.kind === 'auto_craft') {
        contact.setEnabled(false);
        if (ub.bullet.ttl > 0 && !ua.autoCraft.destroyed) {
          ub.bullet.ttl = 0;
          const bp = bb.getPosition();
          const bv = bb.getLinearVelocity();
          const av = ba.getLinearVelocity();
          this.pendingAutoCollisions.push({
            autoCraft: ua.autoCraft,
            craftMeta: null,
            relSpeed: Math.hypot(bv.x - av.x, bv.y - av.y),
            hitWorldX: this.originX + bp.x,
            hitWorldY: this.originY + bp.y,
            fromBullet: true,
          });
        }
        return;
      }

      // Player Craft Fixture vs Autonomous Fleet Craft (real rigid-body collision + mutual damage!)
      let hitAuto: LiveAutoCraft | null = null;
      let hitAutoBody: planck.Body | null = null;
      let hitPlayerMeta: CraftFixtureMeta | null = null;
      if ((ua.kind === 'part' || ua.kind === 'panel' || ua.kind === 'truss') && ub.kind === 'auto_craft') {
        hitPlayerMeta = ua;
        hitAuto = ub.autoCraft;
        hitAutoBody = bb;
      } else if ((ub.kind === 'part' || ub.kind === 'panel' || ub.kind === 'truss') && ua.kind === 'auto_craft') {
        hitPlayerMeta = ub;
        hitAuto = ua.autoCraft;
        hitAutoBody = ba;
      }
      if (hitPlayerMeta && hitAuto && hitAutoBody && !hitPlayerMeta.broken && !hitAuto.destroyed) {
        if (hitAuto.collisionCooldown <= 0) {
          const wm = contact.getWorldManifold(null);
          const pt = wm && wm.points.length > 0 ? wm.points[0] : hitAutoBody.getPosition();
          const vCraft = this.craftBody.getLinearVelocityFromWorldPoint(pt);
          const vAuto = hitAutoBody.getLinearVelocity();
          const relSpeed = Math.hypot(vAuto.x - vCraft.x, vAuto.y - vCraft.y);
          this.pendingAutoCollisions.push({
            autoCraft: hitAuto,
            craftMeta: hitPlayerMeta,
            relSpeed,
            hitWorldX: this.originX + pt.x,
            hitWorldY: this.originY + pt.y,
            fromBullet: false,
          });
        }
        return;
      }

      // Bullet vs Debris
      if (ua.kind === 'bullet' && ub.kind === 'debris') {
        this.queueBulletCollision(ua.bullet, ub.debris, ba, bb, contact);
        return;
      }
      if (ub.kind === 'bullet' && ua.kind === 'debris') {
        this.queueBulletCollision(ub.bullet, ua.debris, bb, ba, contact);
        return;
      }
      // Ignore bullet vs own craft
      if (
        (ua.kind === 'bullet' && (ub.kind === 'part' || ub.kind === 'panel' || ub.kind === 'truss')) ||
        (ub.kind === 'bullet' && (ua.kind === 'part' || ua.kind === 'panel' || ua.kind === 'truss'))
      ) {
        contact.setEnabled(false);
        return;
      }

      // Craft fixture vs Debris
      let craftMeta: CraftFixtureMeta | null = null;
      let deb: LiveDebris | null = null;
      let debBody: planck.Body | null = null;
      if ((ua.kind === 'part' || ua.kind === 'panel' || ua.kind === 'truss') && ub.kind === 'debris') {
        craftMeta = ua;
        deb = ub.debris;
        debBody = bb;
      } else if ((ub.kind === 'part' || ub.kind === 'panel' || ub.kind === 'truss') && ua.kind === 'debris') {
        craftMeta = ub;
        deb = ua.debris;
        debBody = ba;
      }

      if (!craftMeta || !deb || !debBody || deb.removed || craftMeta.broken) return;

      // Let small items actively being reeled in by the Cable Harpoon (or Auto-Grab Tractor)
      // glide cleanly into the recovery bay instead of bouncing off hull tanks!
      if (
        this.isSmallSecurableItem(deb) &&
        ((this.grappleState?.phase === 'latched' && this.grappleState.target?.id === deb.id) ||
          (this.tractorAutoActive && this.tractorTarget?.id === deb.id))
      ) {
        contact.setEnabled(false);
        return;
      }

      const wm = contact.getWorldManifold(null);
      const pt = wm && wm.points.length > 0 ? wm.points[0] : debBody.getPosition();
      const vCraft = this.craftBody.getLinearVelocityFromWorldPoint(pt);
      const vDeb = debBody.getLinearVelocity();
      const relVx = vDeb.x - vCraft.x;
      const relVy = vDeb.y - vCraft.y;
      const relSpeed = Math.hypot(relVx, relVy);

      const mat = craftMeta.material ? PANEL_MATERIALS[craftMeta.material] : null;

      // Whipple shield vaporizes incoming small/micro hypervelocity debris cleanly!
      if (mat?.captureKind === 'shield' && (deb.tier === 'micro' || deb.tier === 'small')) {
        contact.setEnabled(false);
        this.pendingDamages.push({
          meta: craftMeta,
          damage: relSpeed * deb.mass * 0.05,
          hitWorldX: this.originX + pt.x,
          hitWorldY: this.originY + pt.y,
          debris: deb,
          relSpeed,
        });
        deb.removed = true;
        this.debrisVaporized += 1;
        this.liveBountyEarned += deb.tier === 'micro' ? 14 : 32;
        return;
      }

      // Cork / Aerogel physical embedding for micro & small debris (including marked Paint Fleck EDU-0002!)
      const isMarkedFleck = deb.catalog?.catalogId === 'EDU-0002';
      if (
        mat?.captureKind === 'embed' &&
        (deb.tier === 'micro' || deb.tier === 'small') &&
        (isMarkedFleck || craftMeta.embedCount < craftMeta.maxEmbed) &&
        relSpeed <= mat.maxEmbedSpeed * this.acc.physicsTolerance
      ) {
        contact.setEnabled(false);
        const localPt = this.craftBody.getLocalPoint(pt);
        this.pendingEmbeds.push({
          debris: deb,
          fixtureMeta: craftMeta,
          hitLocalX: localPt.x,
          hitLocalY: localPt.y,
          relVx,
          relVy,
        });
        return;
      }

      // Record bounced & escaped debris hits for the Post-Flight Catch Map so builders see what escaped!
      if (!this.bouncedDebrisIds.has(deb.id) && relSpeed >= 2.2) {
        this.bouncedDebrisIds.add(deb.id);
        craftMeta.bouncedCount = (craftMeta.bouncedCount ?? 0) + 1;
        if (this.bounceEvents.length < 44) {
          const localPt = this.craftBody.getLocalPoint(pt);
          const craftAng = this.craftBody.getAngle();
          const c = Math.cos(-craftAng);
          const s = Math.sin(-craftAng);
          const outVx = -(relVx * c - relVy * s);
          const outVy = -(relVx * s + relVy * c);
          const reason: BounceEscapeEvent['reason'] =
            mat?.captureKind === 'embed' && craftMeta.embedCount >= craftMeta.maxEmbed
              ? 'saturated'
              : mat?.captureKind === 'embed'
                ? 'too_fast'
                : 'hard_surface';
          this.bounceEvents.push({
            lx: localPt.x,
            ly: localPt.y,
            outVx,
            outVy,
            tier: deb.tier,
            reason,
          });
        }
      }

      // High-energy physical strike damage
      const kineticEnergy = 0.5 * deb.mass * relSpeed * relSpeed;
      if (relSpeed > 18 && kineticEnergy > 140) {
        const dmg = Math.min(180, kineticEnergy * 0.015);
        this.pendingDamages.push({
          meta: craftMeta,
          damage: dmg,
          hitWorldX: this.originX + pt.x,
          hitWorldY: this.originY + pt.y,
          debris: deb,
          relSpeed,
        });
      }
    });
  }

  private queueBulletCollision(
    bullet: LiveBullet,
    debris: LiveDebris,
    bBody: planck.Body,
    dBody: planck.Body,
    contact: planck.Contact
  ): void {
    contact.setEnabled(false);
    if (bullet.ttl <= 0 || debris.removed) return;
    bullet.ttl = 0;
    const bp = bBody.getPosition();
    const bv = bBody.getLinearVelocity();
    const dv = dBody.getLinearVelocity();
    this.pendingBulletHits.push({
      bullet,
      debris,
      hitWorldX: this.originX + bp.x,
      hitWorldY: this.originY + bp.y,
      relVx: bv.x - dv.x,
      relVy: bv.y - dv.y,
    });
  }

  private populateOrbitalDebris(): void {
    const exhibitedSet = new Set(
      this.stateRef.recoveredCatalog.filter((r) => r.method === 'museum').map((r) => r.catalogId)
    );
    const recoveredSet = new Set(this.stateRef.recoveredCatalog.map((r) => r.catalogId));
    const R = this.scaleCfg.planetRadius;

    // 1. Add persistent player-created debris (PLY-####) from past missions!
    for (const pd of this.stateRef.persistentPlayerDebris) {
      this.debris.push({
        ...pd,
        color: '#ff5c6c',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      });
    }

    // 2. Populate procedural micro/small/medium & seeded ~80k catalog objects across shells
    let idSeq = 1;
    const baseSeed = (this.missionNumber * 7919 + 1337) % TOTAL_CATALOG_OBJECTS;

    for (let sIdx = 0; sIdx < this.scaleCfg.shells.length; sIdx++) {
      const shell = this.scaleCfg.shells[sIdx];
      const isTargetShell =
        shell.id === this.flightPlan.targetShellId ||
        (this.flightPlan.stayInLowestRing && sIdx === 0);

      // Denser in target shell & lower shells for rich physical gameplay right away,
      // visibly thinning out as the player cleans up that orbital band!
      const cleanPct = this.stateRef.ringCleanup?.[shell.id] ?? 0;
      const cleanFactor = Math.max(0.22, 1 - (cleanPct / 100) * 0.78);
      const lockdownBoost =
        this.stateRef.skyLockdownActive && (shell.id === 'leo' || shell.id === 'sso') ? 1.32 : 1.0;
      const countScale = (isTargetShell ? 1.15 : 0.45) * cleanFactor * lockdownBoost;
      const smallCount = Math.round(shell.smallDebrisCount * countScale);
      const catCount = Math.round(shell.catalogObjectCount * (isTargetShell ? 1.0 : 0.45) * Math.max(0.45, cleanFactor));

      for (let i = 0; i < smallCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const alt = shell.minAlt + Math.random() * (shell.maxAlt - shell.minAlt);
        const r = R + alt;
        const vCirc = getCircularSpeed(this.scaleCfg, alt);
        const isGuidedVleo =
          shell.id === 'vleo' &&
          (this.stateRef.tutorialStep === 'flight_ignite' || this.stateRef.tutorialStep === 'flight_watch');
        const retro = !isGuidedVleo && Math.random() < shell.retrogradeFraction ? -1 : 1;
        // Slight velocity/eccentricity spread creates organic relative sweep speeds!
        const speedJitter = 1 + (Math.random() - 0.5) * 2 * shell.eccentricitySpread;
        const v = vCirc * speedJitter;
        // Tangent clockwise direction at angle theta is (cos(theta), -sin(theta))
        const tx = Math.cos(angle) * retro;
        const ty = -Math.sin(angle) * retro;

        const roll = Math.random();
        let tier: DebrisTier = 'micro';
        let mass = 0.08 + Math.random() * 0.25;
        let radius = 0.14 + Math.random() * 0.12; // visibly schematic 1mm–1cm representation
        let material = 'paint/foil';
        let color = '#9ed5ff';

        if (roll > 0.62 && (roll <= 0.90 || isGuidedVleo)) {
          tier = 'small';
          mass = 0.7 + Math.random() * 2.8;
          radius = 0.28 + Math.random() * 0.22; // 1cm–10cm bolt/shard
          material = Math.random() < 0.5 ? 'aluminum bolt' : 'steel fragment';
          color = retro < 0 ? '#ff6f7d' : '#f5b942';
        } else if (roll > 0.90) {
          tier = 'medium';
          mass = 12 + Math.random() * 26;
          radius = 0.58 + Math.random() * 0.34;
          material = 'panel/strut scrap';
          color = '#b5cce0';
        }

        this.debris.push({
          id: `d_${idSeq++}`,
          tier,
          shellId: shell.id,
          x: r * Math.sin(angle),
          y: r * Math.cos(angle),
          vx: tx * v,
          vy: ty * v,
          angle: Math.random() * Math.PI * 2,
          omega: (Math.random() - 0.5) * 3.5,
          mass,
          radius,
          material,
          color,
          body: null,
          ejectedCreditGiven: false,
          removed: false,
        });
      }

      // 2a. Curated Real-World Historical Debris & Comical Orbital Oddities for this shell!
      // Any artifact requested by an active Museum contract in this shell is ALWAYS prioritized first!
      const requestedIds = new Set(
        this.stateRef.contracts
          .filter((c) => !c.completed && c.targetCatalogId)
          .map((c) => c.targetCatalogId!)
      );
      const curatedPool = getCuratedArtifactsForShell(shell.id).filter(
        (c) => !exhibitedSet.has(c.catalogId)
      );
      const prioritizedRequested = curatedPool.filter((c) => requestedIds.has(c.catalogId));
      const others = curatedPool.filter((c) => !requestedIds.has(c.catalogId));
      const rotatedOthers = others.map((_, idx) => others[(this.missionNumber + idx) % others.length]);
      const orderedPool = [...prioritizedRequested, ...rotatedOthers];

      const curatedSpawnCount = Math.min(orderedPool.length, Math.max(prioritizedRequested.length, isTargetShell ? 3 : 2));
      const spawnedCuratedIds = new Set<string>();
      for (let ci = 0; ci < curatedSpawnCount; ci++) {
        const entry = orderedPool[ci];
        if (!entry || spawnedCuratedIds.has(entry.catalogId)) continue;
        spawnedCuratedIds.add(entry.catalogId);

        const angle = ((ci + 0.22 + Math.random() * 0.35) / Math.max(1, curatedSpawnCount)) * Math.PI * 2;
        const alt = shell.minAlt + (0.25 + Math.random() * 0.5) * (shell.maxAlt - shell.minAlt);
        const r = R + alt;
        const vCirc = getCircularSpeed(this.scaleCfg, alt);
        const tx = Math.cos(angle);
        const ty = -Math.sin(angle);

        this.debris.push({
          id: `cat_${entry.catalogId}`,
          tier: 'catalog',
          shellId: shell.id,
          x: r * Math.sin(angle),
          y: r * Math.cos(angle),
          vx: tx * vCirc,
          vy: ty * vCirc,
          angle: Math.random() * Math.PI * 2,
          omega: (Math.random() - 0.5) * 1.4,
          mass: entry.mass,
          radius: entry.radius,
          material: entry.material,
          color: entry.origin === 'comical' ? '#ff9de2' : '#c8b2ff',
          catalog: { ...entry },
          body: null,
          ejectedCreditGiven: false,
          removed: false,
        });
      }

      // 2a-teach. Early Teaching Relic: Marked Vanguard Paint Fleck (EDU-0002)
      // Initially phased behind the pad and auto-aligned cleanly ahead of VLEO cruise so nudging
      // your course off-center reliably embeds it right into your cork pad on every real flight!
      const isGuidedTutorialFlight =
        this.stateRef.tutorialStep === 'flight_ignite' ||
        this.stateRef.tutorialStep === 'flight_watch';
      if (
        shell.id === 'vleo' &&
        !isGuidedTutorialFlight &&
        !exhibitedSet.has(PAINT_FLECK_EXHIBIT.catalogId) &&
        !spawnedCuratedIds.has(PAINT_FLECK_EXHIBIT.catalogId)
      ) {
        const fleckAngle = -0.26;
        const fleckAlt = Math.min(shell.maxAlt - 10, shell.targetAlt + 14);
        const fleckR = R + fleckAlt;
        const fleckV = getCircularSpeed(this.scaleCfg, fleckAlt);
        const fleckId = `cat_${PAINT_FLECK_EXHIBIT.catalogId}`;
        this.debris.push({
          id: fleckId,
          tier: 'small',
          shellId: 'vleo',
          x: fleckR * Math.sin(fleckAngle),
          y: fleckR * Math.cos(fleckAngle),
          vx: Math.cos(fleckAngle) * fleckV,
          vy: -Math.sin(fleckAngle) * fleckV,
          angle: 0,
          omega: 1.1,
          mass: PAINT_FLECK_EXHIBIT.mass,
          radius: Math.max(0.36, PAINT_FLECK_EXHIBIT.radius),
          material: 'Vanguard paint fleck',
          color: '#ffe98a',
          catalog: { ...PAINT_FLECK_EXHIBIT },
          body: null,
          ejectedCreditGiven: false,
          removed: false,
        });
        const hasFleckContract = this.stateRef.contracts.some(
          (c) => !c.completed && c.targetCatalogId === PAINT_FLECK_EXHIBIT.catalogId
        );
        if (hasFleckContract && !this.lockedTargetId) {
          this.lockedTargetId = fleckId;
        }
      }

      // 2b. Seeded unique Catalog ID objects (out of 80,000!)
      for (let i = 0; i < catCount; i++) {
        const catNum = ((baseSeed + sIdx * 13577 + i * 313) % TOTAL_CATALOG_OBJECTS) + 1;
        const entry = getCatalogEntryByNumber(catNum);
        if (recoveredSet.has(entry.catalogId) || spawnedCuratedIds.has(entry.catalogId)) continue;

        const angle = ((i + 0.35 + Math.random() * 0.4) / catCount) * Math.PI * 2;
        const alt = shell.minAlt + (0.15 + Math.random() * 0.7) * (shell.maxAlt - shell.minAlt);
        const r = R + alt;
        const vCirc = getCircularSpeed(this.scaleCfg, alt);
        const retro = Math.random() < shell.retrogradeFraction * 0.5 ? -1 : 1;
        const tx = Math.cos(angle) * retro;
        const ty = -Math.sin(angle) * retro;

        // Assign distinct hazardous / multi-behavior derelict personalities in LEO and outer bands!
        let hazardBehavior: HazardBehavior | undefined;
        let omega = (Math.random() - 0.5) * 1.6;
        let mass = entry.mass;
        let radius = entry.radius;
        let color = '#b191ff';
        const clonedEntry: CatalogEntry = { ...entry };
        if (sIdx >= 1) {
          if (i % 6 === 0) {
            hazardBehavior = 'volatile_tank';
            clonedEntry.name = `Pressurized Hydrazine Tank (${entry.catalogId})`;
            clonedEntry.category = 'Volatile Tank · Avoid Laser/Gun';
            clonedEntry.shape = 'booster';
            clonedEntry.bountyValue = Math.round(entry.bountyValue * 1.5);
            clonedEntry.salvageValue = Math.round(entry.salvageValue * 1.5);
            clonedEntry.researchValue = entry.researchValue + 8;
            color = '#ffb045';
          } else if (i % 6 === 2) {
            hazardBehavior = 'high_spin';
            clonedEntry.name = `High-Spin Comms Array (${entry.catalogId})`;
            clonedEntry.category = 'High-Spin Hazard · Net [N] Before Clamp';
            clonedEntry.shape = 'satellite';
            clonedEntry.salvageValue = Math.round(entry.salvageValue * 1.65);
            clonedEntry.researchValue = entry.researchValue + 10;
            omega = (i % 4 === 0 ? 1 : -1) * 4.8;
            color = '#ff85a2';
          } else if (i % 6 === 4 && sIdx >= 2) {
            hazardBehavior = 'multi_module';
            clonedEntry.name = `Multi-Module Station Wreck (${entry.catalogId})`;
            clonedEntry.category = 'Heavy Multi-Module · 1.85× Salvage';
            clonedEntry.shape = 'wreck';
            mass = Math.round(entry.mass * 1.55);
            radius = Number((entry.radius * 1.25).toFixed(2));
            clonedEntry.mass = mass;
            clonedEntry.radius = radius;
            clonedEntry.salvageValue = Math.round(entry.salvageValue * 1.85);
            clonedEntry.researchValue = entry.researchValue + 14;
            color = '#f5d073';
          }
        }

        this.debris.push({
          id: `cat_${entry.catalogId}`,
          tier: 'catalog',
          shellId: shell.id,
          x: r * Math.sin(angle),
          y: r * Math.cos(angle),
          vx: tx * vCirc,
          vy: ty * vCirc,
          angle: Math.random() * Math.PI * 2,
          omega,
          mass,
          radius,
          material: clonedEntry.material,
          color,
          catalog: clonedEntry,
          hazardBehavior,
          body: null,
          ejectedCreditGiven: false,
          removed: false,
        });
      }
    }
  }

  private populateAutonomousCrafts(): void {
    this.autoCrafts = [];
    const R = this.scaleCfg.planetRadius;
    const activeSites = this.stateRef.launchSites.filter(
      (ls) => ls.unlocked && ls.active && !ls.paused && ls.id !== 'pad_home'
    );

    activeSites.forEach((site, idx) => {
      const shellId = site.assignedTargetShellId ?? this.scaleCfg.shells[0].id;
      const shell =
        this.scaleCfg.shells.find((s) => s.id === shellId) ?? this.scaleCfg.shells[0];

      // Resolve the ACTUAL blueprinted craft assigned to this autonomous pad!
      const bpSource: CraftBlueprint =
        site.assignedBlueprint ??
        (this.stateRef.savedBlueprints ?? []).find((b) => b.name === site.assignedBlueprintName) ??
        createStarterScoopBlueprint();
      const autoBp: CraftBlueprint = JSON.parse(JSON.stringify(bpSource));
      const autoStats = computeCraftStats(autoBp, this.scaleCfg);
      const autoSeams = computePartConnections(autoBp.parts);

      // Compute true bounding half-extents from the blueprinted parts & panels
      let maxAbsX = 1.1;
      let maxAbsY = 2.3;
      for (const p of autoBp.parts) {
        const def = PARTS[p.defId];
        if (!def) continue;
        maxAbsX = Math.max(maxAbsX, Math.abs(p.x) + def.width * 0.5);
        maxAbsY = Math.max(maxAbsY, Math.abs(p.y) + def.height * 0.5);
      }
      for (const pan of autoBp.panels) {
        maxAbsX = Math.max(maxAbsX, Math.abs(pan.a.x), Math.abs(pan.b.x));
        maxAbsY = Math.max(maxAbsY, Math.abs(pan.a.y), Math.abs(pan.b.y));
      }
      const halfW = Math.min(4.2, Math.max(1.0, maxAbsX * 0.72));
      const halfH = Math.min(5.5, Math.max(2.0, maxAbsY * 0.65));

      // Slight radial corridor offset & speed differential so concurrent autonomous missions
      // visibly overtake or get overtaken by the player inside the orbital band without
      // colliding with a hands-free autopilot staying squarely on its centerline!
      const bandHalf = (shell.maxAlt - shell.minAlt) * 0.28;
      const isAhead = site.angle > 0.05 && site.angle < Math.PI;
      const altOffset = (idx % 2 === 0 ? 1 : -1) * Math.min(26, Math.max(15, bandHalf));
      const targetAlt = Math.max(
        this.scaleCfg.atmosphereHeight + 25,
        shell.targetAlt + altOffset
      );
      // Pads ahead of Home Pad cruise slightly slower so player naturally catches up;
      // pads behind Home Pad cruise slightly brisker so they catch up into view!
      const speedFactor = isAhead ? 0.86 : 1.12;

      const padR = R + Math.max(2.6, halfH);
      const x = padR * Math.sin(site.angle);
      const y = padR * Math.cos(site.angle);
      const ux = Math.sin(site.angle);
      const uy = Math.cos(site.angle);
      const upAngle = Math.atan2(-ux, uy);

      const numMatch = site.name.match(/\d+/);
      const callsign = numMatch ? `AUTO-${numMatch[0]}` : `AUTO-0${idx + 2}`;

      // Plot a clear reference corridor arc for the Map & Orbit Radar
      const waypoints: { x: number; y: number }[] = [];
      const loops = site.assignedOrbitLoops ?? 0.95;
      const totalRad = Math.PI * 2 * loops;
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        let alt = targetAlt;
        if (f < 0.14) {
          const t = f / 0.14;
          alt = targetAlt * (1 - (1 - t) * (1 - t));
        } else if (f > 0.88) {
          const t = (1 - f) / 0.12;
          alt = targetAlt * (t * t);
        }
        const th = site.angle + f * totalRad;
        const rr = R + alt;
        waypoints.push({ x: rr * Math.sin(th), y: rr * Math.cos(th) });
      }

      const vCirc = getCircularSpeed(this.scaleCfg, targetAlt);
      const loopSec = (2 * Math.PI * (R + targetAlt)) / Math.max(10, vCirc * speedFactor);

      this.autoCrafts.push({
        id: `auto_${site.id}_${this.missionNumber}`,
        siteId: site.id,
        siteName: site.name,
        callsign,
        blueprintName: autoBp.name || site.assignedBlueprintName || 'AutoNav Sweeper',
        blueprint: autoBp,
        partSeams: autoSeams,
        halfW,
        halfH,
        padAngle: site.angle,
        targetShellId: shell.id,
        targetAlt,
        speedFactor,
        x,
        y,
        vx: 0,
        vy: 0,
        angle: upAngle,
        omega: 0,
        mass: Math.max(260, Math.round(autoStats.wetMass)),
        radius: Math.max(2.2, Math.hypot(halfW, halfH) * 0.68),
        hp: 260,
        maxHp: 260,
        phase: 'pad',
        throttle: 0,
        elapsedOrbitSec: 0,
        maxOrbitSec: Math.max(45, loopSec * Math.max(0.75, loops)),
        body: null,
        damagedByPlayer: false,
        destroyed: false,
        collisionCooldown: 0,
        waypoints,
      });
    });
  }

  private updateAutoCrafts(dt: number, craftPos: { x: number; y: number }): void {
    if (this.autoCrafts.length === 0) return;

    // Launch all active autonomous missions concurrently the moment the player lifts off!
    if (this.launched && !this.autoCraftsLaunched) {
      this.autoCraftsLaunched = true;
      const launchedNames: string[] = [];
      for (const ac of this.autoCrafts) {
        if (ac.phase === 'pad') {
          ac.phase = 'ascent';
          launchedNames.push(ac.callsign);
        }
      }
      if (launchedNames.length > 0) {
        this.pushToast(
          `Autonomous Fleet launched concurrently (${launchedNames.join(', ')}) — watch Map & Radar for traffic!`,
          'warn'
        );
      }
    }

    const R = this.scaleCfg.planetRadius;
    const promoteDist = 180;
    const demoteDist = 240;
    const maxThrustAcc = 34 * this.propulsionScale.thrustMul;

    for (const ac of this.autoCrafts) {
      if (ac.collisionCooldown > 0) {
        ac.collisionCooldown = Math.max(0, ac.collisionCooldown - dt);
      }

      if (ac.destroyed) {
        if (ac.body) {
          this.world.destroyBody(ac.body);
          ac.body = null;
        }
        continue;
      }

      // Sync from Box2D if currently promoted
      if (ac.body) {
        const bp = ac.body.getPosition();
        const bv = ac.body.getLinearVelocity();
        ac.x = this.originX + bp.x;
        ac.y = this.originY + bp.y;
        ac.vx = bv.x;
        ac.vy = bv.y;
        ac.angle = ac.body.getAngle();
        ac.omega = ac.body.getAngularVelocity();
      }

      const dist = Math.hypot(ac.x - craftPos.x, ac.y - craftPos.y);

      // Promote/demote Box2D rigid body around player for real physical collisions!
      if (!ac.body && dist < promoteDist && ac.phase !== 'landed') {
        const loc = this.toLocal(ac.x, ac.y);
        const body = this.world.createDynamicBody({
          position: planck.Vec2(loc.x, loc.y),
          angle: ac.angle,
          linearVelocity: planck.Vec2(ac.vx, ac.vy),
          angularVelocity: ac.omega,
          bullet: true,
          linearDamping: 0,
          angularDamping: 0.4,
        });
        const area = Math.max(2.0, ac.halfW * 2 * ac.halfH * 2);
        const fix = body.createFixture(planck.Box(ac.halfW, ac.halfH), {
          density: ac.mass / area,
          friction: 0.45,
          restitution: 0.35,
        });
        fix.setUserData({ kind: 'auto_craft', autoCraft: ac });
        ac.body = body;
      } else if (ac.body && dist > demoteDist) {
        this.world.destroyBody(ac.body);
        ac.body = null;
      }

      // Still armed on pad waiting for player launch
      if (ac.phase === 'pad' || ac.phase === 'landed') {
        ac.throttle = 0;
        if (ac.body) {
          ac.body.setLinearVelocity(planck.Vec2(0, 0));
          ac.body.setAngularVelocity(0);
        }
        continue;
      }

      const r = Math.max(1, Math.hypot(ac.x, ac.y));
      const alt = r - R;
      const ux = ac.x / r;
      const uy = ac.y / r;
      const tx = uy; // clockwise prograde tangent
      const ty = -ux;
      const g = this.mu / (r * r);

      let ax = 0;
      let ay = 0;

      if (ac.phase === 'damaged') {
        // Engine flamed out after collision — free-fall tumbling under real gravity!
        ac.throttle = 0;
        if (dist < 260 && Math.random() < dt * 10) {
          this.sparks.push({
            x: ac.x,
            y: ac.y,
            vx: ac.vx + (Math.random() - 0.5) * 14,
            vy: ac.vy + (Math.random() - 0.5) * 14,
            life: 0.4,
            maxLife: 0.4,
            color: '#ff6f59',
            size: 2.4,
          });
        }
        if (alt <= 2.6) {
          this.destroyAutoCraftIntoWreckage(ac, 'surface impact after collision');
          continue;
        }
      } else {
        const vr = ac.vx * ux + ac.vy * uy;
        const vt = ac.vx * tx + ac.vy * ty;
        const vCirc = getCircularSpeed(this.scaleCfg, ac.targetAlt);
        const vTarget = vCirc * ac.speedFactor;

        let desVr = 0;
        let desVt = vTarget;

        if (ac.phase === 'ascent') {
          const altErr = ac.targetAlt - alt;
          desVr = Math.max(0, Math.min(vCirc * 0.46, altErr * 0.44 + 4));
          const climbFrac = Math.max(0, Math.min(1, alt / Math.max(20, ac.targetAlt)));
          desVt = vTarget * (0.12 + 0.88 * Math.pow(climbFrac, 0.72));
          if (alt >= ac.targetAlt * 0.88 && vt >= vTarget * 0.78) {
            ac.phase = 'orbit';
          }
        } else if (ac.phase === 'orbit') {
          ac.elapsedOrbitSec += dt;
          const altErr = ac.targetAlt - alt;
          desVr = Math.max(-20, Math.min(20, altErr * 0.38));
          desVt = vTarget;
          if (ac.elapsedOrbitSec >= ac.maxOrbitSec) {
            ac.phase = 'deorbit';
          }
        } else if (ac.phase === 'deorbit') {
          desVr = alt > 30 ? -16 : -6;
          desVt = alt > 40 ? vt * 0.92 : 0;
          if (alt <= 2.8) {
            ac.phase = 'landed';
            ac.vx = 0;
            ac.vy = 0;
            ac.throttle = 0;
            if (ac.body) {
              this.world.destroyBody(ac.body);
              ac.body = null;
            }
            continue;
          }
        }

        const aRadBase = g - (vt * vt) / r;
        const aRad = aRadBase + (desVr - vr) * 1.45;
        const aTan = (desVt - vt) * 1.15;
        ax = ux * aRad + tx * aTan;
        ay = uy * aRad + ty * aTan;
        const aMag = Math.hypot(ax, ay);
        if (aMag > maxThrustAcc) {
          ax = (ax / aMag) * maxThrustAcc;
          ay = (ay / aMag) * maxThrustAcc;
        }
        ac.throttle = Math.min(1, aMag / Math.max(1, maxThrustAcc * 0.75));

        // Orient nose smoothly along thrust vector during burns, or prograde during cruise
        const desiredAngle =
          ac.phase === 'ascent' || ac.phase === 'deorbit' || aMag > 4.5
            ? Math.atan2(-ax, ay)
            : Math.atan2(-tx, ty);
        let diff = desiredAngle - ac.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ac.omega = Math.max(-2.6, Math.min(2.6, diff * 4.5));
        if (ac.body) {
          ac.body.setAngularVelocity(ac.omega);
        } else {
          ac.angle += ac.omega * dt;
        }

        // Visible turquoise-amber thruster exhaust sparks when in visual range!
        if (ac.throttle > 0.18 && dist < 240 && Math.random() < 0.65) {
          const nx = -Math.sin(ac.angle);
          const ny = Math.cos(ac.angle);
          this.sparks.push({
            x: ac.x - nx * 2.5,
            y: ac.y - ny * 2.5,
            vx: ac.vx - nx * (22 + Math.random() * 14),
            vy: ac.vy - ny * (22 + Math.random() * 14),
            life: 0.2,
            maxLife: 0.2,
            color: ac.phase === 'ascent' ? '#f5b942' : '#2ef2c4',
            size: 2.0,
          });
        }
      }

      // Apply gravity + thrust to Box2D body or float64 state
      if (ac.body) {
        const bm = ac.body.getMass();
        ac.body.applyForceToCenter(planck.Vec2((ax - ux * g) * bm, (ay - uy * g) * bm), true);
      } else {
        ac.vx += (ax - ux * g) * dt;
        ac.vy += (ay - uy * g) * dt;
        ac.x += ac.vx * dt;
        ac.y += ac.vy * dt;
      }
    }
  }

  private destroyAutoCraftIntoWreckage(ac: LiveAutoCraft, reason: string): void {
    if (ac.destroyed) return;
    ac.destroyed = true;
    ac.hp = 0;
    ac.phase = 'destroyed';
    ac.throttle = 0;
    if (ac.body) {
      this.world.destroyBody(ac.body);
      ac.body = null;
    }

    this.kesslerEvents += 1;
    this.spawnSparkBurst(ac.x, ac.y, '#ff5c6c', 22);
    sfx.playTouchdown(false);

    // Scatter real physical alloy wreckage shards into orbit!
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + Math.random() * 0.5;
      const kick = 6 + Math.random() * 16;
      this.debris.push({
        id: `auto_wreck_${ac.callsign}_${Date.now()}_${i}`,
        tier: i === 0 ? 'medium' : 'small',
        shellId: ac.targetShellId,
        x: ac.x + Math.cos(a) * 1.4,
        y: ac.y + Math.sin(a) * 1.4,
        vx: ac.vx + Math.cos(a) * kick,
        vy: ac.vy + Math.sin(a) * kick,
        angle: Math.random() * Math.PI * 2,
        omega: (Math.random() - 0.5) * 9,
        mass: i === 0 ? 48 : 4.5,
        radius: i === 0 ? 0.85 : 0.36,
        material: `${ac.callsign} hull wreckage`,
        color: '#ff7a59',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      });
    }

    this.pushToast(
      `⚠ ${ac.callsign} (${ac.blueprintName}) DESTROYED (${reason})! Wreckage scattered in orbit.`,
      'bad'
    );
  }

  public getHullHealthRatio(): number {
    let cur = 0;
    for (const f of this.fixtures) {
      if (!f.meta.broken) cur += Math.max(0, f.meta.hp);
    }
    return Math.max(0, Math.min(1, cur / this.baseHullHp));
  }

  public triggerChute(): void {
    if (this.chuteDeployed) return;
    const hasChute = this.fixtures.some((f) => !f.meta.broken && f.meta.defId && PARTS[f.meta.defId]?.chuteDrag);
    if (!hasChute) {
      this.pushToast('No intact parachute installed!', 'warn');
      return;
    }
    if (this.currentAltitude > this.scaleCfg.atmosphereHeight * 1.05) {
      this.pushToast('Too high for parachute — wait for atmosphere entry.', 'warn');
      return;
    }
    this.chuteDeployed = true;
    this.pushToast('Parachute deployed!', 'good');
  }

  public triggerNextStage(): void {
    if (!this.blueprint.advancedStaging) {
      this.triggerChute();
      return;
    }
    this.currentStage += 1;
    // In Advanced Mode, advancing stage decouples lower-stage fixtures cleanly
    let detached = 0;
    for (const item of this.fixtures) {
      if (!item.meta.broken && item.meta.stage < this.currentStage && item.meta.kind === 'part') {
        const def = item.meta.defId ? PARTS[item.meta.defId] : null;
        if (def && (def.category === 'decoupler' || def.category === 'engine' || def.category === 'tank')) {
          this.detachSingleFixture(item, true);
          detached += 1;
        }
      }
    }
    if (detached > 0) {
      detached += this.pruneDisconnectedFixtures('stage separation').disconnected;
      this.syncCraftMass();
    }
    if (this.currentStage >= 2 && this.currentAltitude < this.scaleCfg.atmosphereHeight) {
      this.triggerChute();
    }
    this.pushToast(
      detached > 0
        ? `Stage ${this.currentStage} triggered (${detached} lower parts jettisoned)`
        : `Stage ${this.currentStage} armed`,
      'info'
    );
  }

  public igniteAutopilot(): void {
    if (this.finished) return;
    this.guidanceEnabled = true;
    this.manualOverrideTimer = 0;
    if (!this.launched) {
      this.launched = true;
      this.pushToast('Autopilot IGNITION! Tracking flightplan line — use Mouse for tools or [W/A/D] to override.', 'good');
    } else {
      this.pushToast('Guidance Autopilot RE-ENGAGED — steering back onto flightplan line.', 'good');
    }
  }

  public killThrottle(): void {
    if (this.finished) return;
    this.throttle = 0;
    this.manualOverrideTimer = Math.max(this.manualOverrideTimer, 3.2);
    this.guidancePhase = this.guidanceEnabled ? 'override' : 'manual';
  }

  public fullThrottle(): void {
    if (this.finished) return;
    this.throttle = 1;
    if (!this.launched) this.launched = true;
    this.manualOverrideTimer = Math.max(this.manualOverrideTimer, 2.2);
    this.guidancePhase = this.guidanceEnabled ? 'override' : 'manual';
  }

  public toggleGuidance(): void {
    if (this.finished) return;
    if (!this.launched) {
      this.igniteAutopilot();
      return;
    }
    this.guidanceEnabled = !this.guidanceEnabled;
    if (this.guidanceEnabled) {
      this.manualOverrideTimer = 0;
      this.pushToast('Guidance Autopilot ON — steering back onto flightplan line.', 'good');
    } else {
      this.pushToast('Guidance OFF — Full Manual Flight (SAS active).', 'warn');
    }
  }

  public toggleSas(): void {
    this.sasEnabled = !this.sasEnabled;
    this.pushToast(
      this.sasEnabled ? 'SAS Attitude Damping ON (crisp manual steering)' : 'SAS OFF (raw Newtonian spin)',
      'info'
    );
  }

  public toggleAutoDefense(): void {
    this.autoDefenseEnabled = !this.autoDefenseEnabled;
    if (!this.autoDefenseEnabled) {
      this.pdTarget = null;
      this.pdMountWorld = null;
    }
    this.pushToast(
      this.autoDefenseEnabled
        ? 'Point-Defense Cannon: AUTO-INTERCEPT ON (counters incoming fast impacts)'
        : 'Point-Defense Cannon: MANUAL ONLY ([LMB] to fire)',
      'info'
    );
  }

  public setTargetLock(debrisId: string | null): void {
    this.lockedTargetId = debrisId;
  }

  public getLockedTargetDebris(): LiveDebris | null {
    if (!this.lockedTargetId) return null;
    const found = this.debris.find((d) => !d.removed && d.id === this.lockedTargetId);
    if (!found) {
      this.lockedTargetId = null;
      return null;
    }
    return found;
  }

  /**
   * Forward-propagates both craft and locked target under central orbital gravity
   * to locate the closest-approach intercept point over the next 28 seconds.
   */
  public predictClosestApproach(
    target: LiveDebris,
    horizonSec = 28,
    stepSec = 0.5
  ): {
    dist: number;
    timeSec: number;
    craftX: number;
    craftY: number;
    targetX: number;
    targetY: number;
  } {
    const cp = this.getCraftWorldPos();
    const cv = this.getCraftWorldVel();
    let cx = cp.x;
    let cy = cp.y;
    let cvx = cv.x;
    let cvy = cv.y;
    let tx = target.x;
    let ty = target.y;
    let tvx = target.vx;
    let tvy = target.vy;

    let bestDist = Math.hypot(tx - cx, ty - cy);
    let bestTime = 0;
    let bestCX = cx;
    let bestCY = cy;
    let bestTX = tx;
    let bestTY = ty;

    const minR = this.scaleCfg.planetRadius * 0.95;
    const steps = Math.max(1, Math.round(horizonSec / stepSec));
    for (let s = 1; s <= steps; s++) {
      const cr = Math.max(minR, Math.hypot(cx, cy));
      const cg = this.mu / (cr * cr);
      cvx -= (cx / cr) * cg * stepSec;
      cvy -= (cy / cr) * cg * stepSec;
      cx += cvx * stepSec;
      cy += cvy * stepSec;

      const tr = Math.max(minR, Math.hypot(tx, ty));
      const tg = this.mu / (tr * tr);
      tvx -= (tx / tr) * tg * stepSec;
      tvy -= (ty / tr) * tg * stepSec;
      tx += tvx * stepSec;
      ty += tvy * stepSec;

      const d = Math.hypot(tx - cx, ty - cy);
      if (d < bestDist) {
        bestDist = d;
        bestTime = s * stepSec;
        bestCX = cx;
        bestCY = cy;
        bestTX = tx;
        bestTY = ty;
      }
      if (cr < this.scaleCfg.planetRadius) break;
    }

    return {
      dist: bestDist,
      timeSec: bestTime,
      craftX: bestCX,
      craftY: bestCY,
      targetX: bestTX,
      targetY: bestTY,
    };
  }

  /**
   * Cycles Target Lock through active Conjunction derelicts, Museum-requested relics,
   * catalog objects, and player wrecks sorted by proximity!
   */
  public cycleTargetLock(): LiveDebris | null {
    const pos = this.getCraftWorldPos();
    const candidates = this.debris
      .filter((d) => !d.removed && (d.catalog || d.tier === 'player' || d.id === this.activeConjunction?.debrisIdA || d.id === this.activeConjunction?.debrisIdB))
      .sort((a, b) => Math.hypot(a.x - pos.x, a.y - pos.y) - Math.hypot(b.x - pos.x, b.y - pos.y));
    if (candidates.length === 0) {
      this.lockedTargetId = null;
      return null;
    }
    const idx = candidates.findIndex((c) => c.id === this.lockedTargetId);
    const next = candidates[(idx + 1) % candidates.length];
    this.lockedTargetId = next.id;
    this.pushToast(
      `TARGET LOCK: ${next.catalog ? `${next.catalog.catalogId} (${next.catalog.name})` : next.material}`,
      'info'
    );
    return next;
  }

  private getShellIdAtAltitude(alt: number): string {
    for (const s of this.scaleCfg.shells) {
      if (alt >= s.minAlt - 25 && alt <= s.maxAlt + 25) return s.id;
    }
    if (alt > this.scaleCfg.shells[this.scaleCfg.shells.length - 1].maxAlt) {
      return this.scaleCfg.shells[this.scaleCfg.shells.length - 1].id;
    }
    return this.scaleCfg.shells[0].id;
  }

  private addRingCleanup(shellId: string, deltaPct: number): void {
    if (!shellId || deltaPct <= 0) return;
    this.ringCleanupGained[shellId] = (this.ringCleanupGained[shellId] ?? 0) + deltaPct;
  }

  public getTotalMagClampCapacity(): number {
    let cap = 0;
    for (const f of this.fixtures) {
      if (f.meta.broken || f.meta.kind !== 'part' || !f.meta.defId) continue;
      cap += PARTS[f.meta.defId]?.magClampCapacity ?? 0;
    }
    return cap;
  }

  /**
   * Releases all clamped catalog/medium objects cleanly into orbit with a gentle push-off.
   * Useful both for emergency weight-shedding and for retrograde de-orbit slinging!
   */
  public releaseMagClamps(): number {
    if (this.clampedObjects.length === 0) {
      this.pushToast('No objects currently affixed to Mag-Lock Clamps.', 'info');
      return 0;
    }
    const released = this.clampedObjects.slice();
    let ejectedCount = 0;
    for (const obj of released) {
      const d = this.releaseSingleClampedObject(obj, 5.5);
      if (d && !d.ejectedCreditGiven) {
        const perigeeAlt = this.computePerigeeAltitude(d.x, d.y, d.vx, d.vy);
        if (perigeeAlt < this.scaleCfg.atmosphereHeight * 0.78) {
          this.creditDeorbitedDebris(d, 'deorbited');
          ejectedCount += 1;
        } else if (this.isEscapeTrajectory(d.x, d.y, d.vx, d.vy)) {
          this.creditDeorbitedDebris(d, 'exited');
          ejectedCount += 1;
        }
      }
    }
    this.syncCraftMass();
    sfx.playMetalClank(false);
    this.pushToast(
      ejectedCount > 0
        ? `Mag-Clamps released (${released.length} object(s) — ${ejectedCount} entered re-entry decay!)`
        : `Mag-Clamps released (${released.length} object(s) detached).`,
      ejectedCount > 0 ? 'good' : 'warn'
    );
    return released.length;
  }

  /**
   * Fires a deployable drag-sail onto the nearest untagged large Catalog/Player/Medium derelict
   * within 42 m, forcing it into continuous retrograde decay for immediate De-orbit Bounty + RP.
   */
  public deployDragSail(preferredTarget?: LiveDebris): boolean {
    if (this.dragSailCharges <= 0) {
      this.pushToast('No Drag-Sail charges available (install a Drag-Sail Tagger Pod).', 'warn');
      return false;
    }
    const craftPos = this.getCraftWorldPos();
    let best: LiveDebris | null = null;
    if (
      preferredTarget &&
      !preferredTarget.removed &&
      !preferredTarget.dragSailDeployed &&
      (preferredTarget.tier === 'catalog' ||
        preferredTarget.tier === 'player' ||
        preferredTarget.tier === 'medium') &&
      Math.hypot(preferredTarget.x - craftPos.x, preferredTarget.y - craftPos.y) <= 44
    ) {
      best = preferredTarget;
    } else {
      let bestDist = 42;
      for (const d of this.debris) {
        if (d.removed || d.dragSailDeployed) continue;
        if (d.tier !== 'catalog' && d.tier !== 'player' && d.tier !== 'medium') continue;
        const dist = Math.hypot(d.x - craftPos.x, d.y - craftPos.y);
        if (dist < bestDist) {
          bestDist = dist;
          best = d;
        }
      }
    }
    if (!best) {
      this.pushToast('No large derelict within 42 m to tag with a Drag-Sail.', 'warn');
      return false;
    }

    this.dragSailCharges -= 1;
    best.dragSailDeployed = true;
    if (!best.ejectedCreditGiven) {
      this.creditDeorbitedDebris(best);
    }
    sfx.playEjectPing();
    this.spawnSparkBurst(best.x, best.y, '#ff9b6a', 12);
    this.pushToast(
      `Drag-Sail deployed on ${best.catalog?.catalogId ?? best.material}! De-orbiting for bounty.`,
      'good'
    );
    return true;
  }

  /**
   * Weighted Capture Net Pod [N]: fires an expanding Kevlar net onto the nearest large/medium
   * derelict within 48 m — immediately kills spin, matches craft drift, and snares nearby scrap!
   */
  public deployCaptureNet(preferredTarget?: LiveDebris): boolean {
    if (this.finished || this.netCharges <= 0) return false;
    const craftPos = this.getCraftWorldPos();
    const craftVel = this.getCraftWorldVel();

    let best: LiveDebris | null = null;
    if (
      preferredTarget &&
      !preferredTarget.removed &&
      !preferredTarget.netted &&
      (preferredTarget.tier === 'catalog' ||
        preferredTarget.tier === 'player' ||
        preferredTarget.tier === 'medium') &&
      Math.hypot(preferredTarget.x - craftPos.x, preferredTarget.y - craftPos.y) <= 50
    ) {
      best = preferredTarget;
    } else {
      let bestDist = 48;
      for (const d of this.debris) {
        if (d.removed || d.netted) continue;
        if (d.tier !== 'catalog' && d.tier !== 'player' && d.tier !== 'medium') continue;
        const dist = Math.hypot(d.x - craftPos.x, d.y - craftPos.y);
        if (dist < bestDist) {
          bestDist = dist;
          best = d;
        }
      }
    }
    if (!best) {
      this.pushToast('No large/medium derelict within 48 m to snare with a Capture Net.', 'warn');
      return false;
    }

    this.netCharges -= 1;
    best.netted = true;
    best.omega = 0;
    best.vx = best.vx * 0.22 + craftVel.x * 0.78;
    best.vy = best.vy * 0.22 + craftVel.y * 0.78;
    if (best.body) {
      best.body.setAngularVelocity(0);
      best.body.setLinearVelocity(planck.Vec2(best.vx, best.vy));
    }

    // Corral smaller nearby fragments within 12 m into the same calm net cluster!
    let snaredExtras = 0;
    for (const d of this.debris) {
      if (d.removed || d.id === best.id || d.netted) continue;
      if (d.tier !== 'micro' && d.tier !== 'small') continue;
      if (Math.hypot(d.x - best.x, d.y - best.y) <= 12) {
        d.netted = true;
        d.omega = 0;
        d.vx = best.vx;
        d.vy = best.vy;
        if (d.body) {
          d.body.setAngularVelocity(0);
          d.body.setLinearVelocity(planck.Vec2(d.vx, d.vy));
        }
        snaredExtras += 1;
      }
    }

    sfx.playMagLatch();
    this.spawnSparkBurst(best.x, best.y, '#3ce396', 14);
    this.pushToast(
      `Capture Net snared ${best.catalog?.catalogId ?? best.material}${snaredExtras > 0 ? ` + ${snaredExtras} fragments` : ''}! Spin arrested—safe to clamp or winch.`,
      'good'
    );
    return true;
  }

  public abortAndFinish(): void {
    if (this.finished) return;
    const alt = this.currentAltitude;
    if (alt > this.scaleCfg.atmosphereHeight * 0.7) {
      this.finishMission('stranded', null, this.currentSpeed);
    } else if (alt <= 2.5 && this.currentSpeed < 16) {
      const pos = this.getCraftWorldPos();
      const zone = getSurfaceZoneAtAngle(Math.atan2(pos.x, pos.y));
      this.finishMission('landed', zone, this.currentSpeed);
    } else {
      this.finishMission('crashed', null, this.currentSpeed);
    }
  }

  public togglePause(): boolean {
    if (this.finished) return this.paused;
    this.paused = !this.paused;
    if (this.paused) {
      this.effectiveTimeScale = 0;
      this.slowModeActive = false;
    }
    return this.paused;
  }

  public step(realDt: number, input: FlightInput): void {
    if (this.finished) return;
    if (this.paused) {
      this.effectiveTimeScale = 0;
      this.slowModeActive = false;
      return;
    }

    // Update toast lifetimes, visual audio cues, auto-slow timer & impact slow-mo timers in real wall-clock time
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].ttl -= realDt;
      if (this.toasts[i].ttl <= 0) this.toasts.splice(i, 1);
    }
    for (let i = this.audioCues.length - 1; i >= 0; i--) {
      this.audioCues[i].ttl -= realDt;
      if (this.audioCues[i].ttl <= 0) this.audioCues.splice(i, 1);
    }
    if (this.autoSlowRemainingSec > 0) {
      this.autoSlowRemainingSec = Math.max(0, this.autoSlowRemainingSec - realDt);
      if (this.autoSlowRemainingSec <= 0) this.autoSlowReason = '';
    }
    if (this.impactCooldownRealSec > 0) {
      this.impactCooldownRealSec = Math.max(0, this.impactCooldownRealSec - realDt);
    }

    // Clamp timewarp safely when thrusting, shooting, or near ground
    let effectiveWarp = this.timeWarp;
    if (this.throttle > 0.05 || input.fireGun || this.currentAltitude < this.scaleCfg.atmosphereHeight * 0.6) {
      effectiveWarp = Math.min(effectiveWarp, 2);
    }

    // Gentle Auto-Slow (0.5x for 3s, zero camera zoom!) when a ★ Museum Relic or Conjunction approaches
    if (this.autoSlowRemainingSec > 0) {
      effectiveWarp = Math.min(effectiveWarp, 0.5);
    }

    // Hold/Toggle Precision Slow Mode ([Shift] -> 0.25x speed)
    this.slowModeActive = Boolean(input.slowMode);
    if (this.slowModeActive) {
      effectiveWarp = 0.25;
    }

    // Impact / Thermal Slow-Mo Cam time dilation (brief dramatic slow-down, then smooth ease back to 1.0x)
    if (this.impactFocus) {
      this.impactFocus.remainingRealSec -= realDt;
      if (this.impactFocus.remainingRealSec <= 0) {
        this.impactFocus = null;
      } else {
        const progress = 1 - this.impactFocus.remainingRealSec / this.impactFocus.durationRealSec;
        const baseScale = this.impactFocus.severity === 'heat' ? 0.24 : 0.14;
        const slowScale = progress < 0.7 ? baseScale : baseScale + ((progress - 0.7) / 0.3) * (1 - baseScale);
        this.impactFocus.timeScale = slowScale;
        effectiveWarp = this.slowModeActive ? Math.min(0.25, slowScale) : slowScale;
      }
    }

    this.effectiveTimeScale = effectiveWarp;

    const totalSimDt = Math.min(0.25, realDt * effectiveWarp);
    const subSteps = Math.max(1, Math.min(16, Math.ceil(totalSimDt / (1 / 60))));
    const dt = totalSimDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this.stepPhysicsSubstep(dt, input);
      if (this.finished) break;
    }

    // Recompute trajectory prediction ~8 times/sec (faster during closed-loop deorbit burn!)
    this.predictTimer += realDt;
    const predInterval = this.guidancePhase === 'deorbit' ? 0.04 : 0.11;
    if (this.predictTimer >= predInterval) {
      this.predictTimer = 0;
      this.updatePrediction();
    }
  }

  private steerTowardAngle(targetAngle: number, maxTorque: number): number {
    const curAngle = this.craftBody.getAngle();
    const curOmega = this.craftBody.getAngularVelocity();
    const inertia = Math.max(25, this.craftBody.getInertia());
    let err = targetAngle - curAngle;
    while (err > Math.PI) err -= Math.PI * 2;
    while (err < -Math.PI) err += Math.PI * 2;

    // Critically-damped PD attitude controller scaled to craft moment of inertia
    const desiredOmega = Math.max(-3.0, Math.min(3.0, err * 4.4));
    const torqueCmd = (desiredOmega - curOmega) * inertia * 7.5;
    const clamped = Math.max(-maxTorque, Math.min(maxTorque, torqueCmd));
    this.craftBody.applyTorque(clamped, true);
    return Math.abs(err);
  }

  private applyGuidanceControl(
    dt: number,
    ux: number,
    uy: number,
    gMag: number,
    craftVel: { x: number; y: number },
    activeThrust: number,
    craftMass: number,
    maxTorque: number
  ): void {
    const cfg = this.scaleCfg;
    const targetShell =
      cfg.shells.find((s) => s.id === this.flightPlan.targetShellId) ?? cfg.shells[0];
    const targetAlt = this.flightPlan.stayInLowestRing ? cfg.shells[0].targetAlt : targetShell.targetAlt;
    const vCirc = getCircularSpeed(cfg, targetAlt);
    const alt = this.currentAltitude;

    // Unit clockwise tangent (prograde)
    const tx = uy;
    const ty = -ux;
    const vr = craftVel.x * ux + craftVel.y * uy;
    const vt = craftVel.x * tx + craftVel.y * ty;
    const speed = Math.hypot(craftVel.x, craftVel.y);
    const maxAcc = Math.max(0.1, activeThrust / Math.max(1, craftMass));

    const remainingSweep = this.planEstimate.totalSweep - this.angleSwept;
    const deorbitLeadArc = Math.min(1.25, Math.max(0.85, this.planEstimate.totalSweep * 0.22));

    if (alt >= targetAlt * 0.88 && vt >= vCirc * 0.94) {
      this.ascentDone = true;
    }

    // Phase transitions
    if (this.enteredDeorbit && alt < cfg.atmosphereHeight * 0.72 && vr < -2) {
      this.guidancePhase = 'landing';
    } else if (
      this.enteredDeorbit ||
      (this.ascentDone && remainingSweep <= deorbitLeadArc)
    ) {
      this.enteredDeorbit = true;
      this.guidancePhase = 'deorbit';
    } else if (!this.ascentDone) {
      this.guidancePhase = 'ascent';
    } else {
      this.guidancePhase = 'cruise';
    }

    if (this.guidancePhase === 'ascent') {
      // Fuel-efficient gravity turn: ballistic vertical energy to targetAlt + crisp prograde acceleration
      const altErr = Math.max(0, targetAlt - alt);
      const centAcc = (vt * vt) / Math.max(1, cfg.planetRadius + alt);
      const gEff = Math.max(0.5, gMag - centAcc);
      // Exact vertical speed needed to coast cleanly to targetAlt with minimal gravity loss
      const vrDes = Math.min(vCirc * 0.62, Math.sqrt(2 * gEff * altErr) * 0.92);
      // Start pitching smoothly into prograde right after clearing the pad
      const turnBlend = alt < 15 ? 0 : Math.min(1, Math.pow((alt - 15) / Math.max(30, targetAlt * 0.42), 0.75));
      const vtDes = vCirc * turnBlend;

      const dvR = vrDes - vr;
      const dvT = vtDes - vt;
      const ax = ux * (dvR * 2.4 + gEff * 0.45) + tx * (dvT * 2.4);
      const ay = uy * (dvR * 2.4 + gEff * 0.45) + ty * (dvT * 2.4);
      const aMag = Math.hypot(ax, ay);

      const targetAngle = Math.atan2(-ax, ay);
      const angErr = this.steerTowardAngle(targetAngle, maxTorque);
      const align = Math.max(0, Math.cos(angErr));
      const desiredThr = angErr < 0.72 ? Math.min(1, (aMag / maxAcc) * align) : 0;
      this.throttle += (desiredThr - this.throttle) * Math.min(1, dt * 16);
      return;
    }

    if (this.guidancePhase === 'cruise') {
      // Fuel-frugal orbital cruise: coast fuel-free with cork scoop pointed prograde inside the corridor,
      // and use crisp tangential/slight-radial burns only when actually outside the corridor!
      const altErr = targetAlt - alt;
      const altDeadband = Math.max(28, targetAlt * 0.11);
      const spdDeadband = Math.max(4.5, vCirc * 0.04);

      const needCorrection =
        Math.abs(altErr) > altDeadband || Math.abs(vCirc - vt) > spdDeadband || Math.abs(vr) > vCirc * 0.12;

      if (!needCorrection) {
        // Pure zero-fuel orbital coast with nose & cork scoop aimed straight prograde!
        this.throttle = 0;
        const progradeAngle = Math.atan2(-tx, ty);
        this.steerTowardAngle(progradeAngle, maxTorque);
      } else {
        const vrDes = Math.max(-vCirc * 0.14, Math.min(vCirc * 0.14, altErr * 0.18));
        // In orbital mechanics, raising speed slightly raises opposite-side altitude cleanly
        const vtDes = vCirc + Math.max(-vCirc * 0.08, Math.min(vCirc * 0.08, altErr * 0.06));
        const dvR = vrDes - vr;
        const dvT = vtDes - vt;
        const ax = ux * dvR * 0.75 + tx * dvT * 1.4;
        const ay = uy * dvR * 0.75 + ty * dvT * 1.4;
        const aMag = Math.hypot(ax, ay);
        const targetAngle = Math.atan2(-ax, ay);
        const angErr = this.steerTowardAngle(targetAngle, maxTorque);
        const desiredThr = angErr < 0.35 ? Math.min(0.8, (aMag / maxAcc) * 0.9) : 0;
        this.throttle += (desiredThr - this.throttle) * Math.min(1, dt * 12);
      }
      return;
    }

    if (this.guidancePhase === 'deorbit') {
      // Closed-loop landing-spot burn using live predictedLandingAngle!
      const targetLand = normalizeAngle(this.flightPlan.landingAngle);
      let needRetro = false;
      let needPro = false;
      let burnStrength = 0.65;

      if (this.predictedLandingAngle === null) {
        needRetro = true;
        burnStrength = 0.75;
      } else {
        let err = normalizeAngle(this.predictedLandingAngle - targetLand);
        if (err > Math.PI) err -= Math.PI * 2;
        if (err > 0.05) {
          needRetro = true;
          burnStrength = Math.min(0.85, 0.25 + err * 1.8);
        } else if (err < -0.09 && alt > cfg.atmosphereHeight * 0.85) {
          needPro = true;
          burnStrength = Math.min(0.55, 0.2 + Math.abs(err) * 1.4);
        }
      }

      if (needRetro && speed > 4) {
        const retroAngle = Math.atan2(craftVel.x, -craftVel.y);
        const angErr = this.steerTowardAngle(retroAngle, maxTorque);
        const desiredThr = angErr < 0.38 ? burnStrength : 0;
        this.throttle += (desiredThr - this.throttle) * Math.min(1, dt * 12);
      } else if (needPro && speed > 4) {
        const proAngle = Math.atan2(-craftVel.x, craftVel.y);
        const angErr = this.steerTowardAngle(proAngle, maxTorque);
        const desiredThr = angErr < 0.38 ? burnStrength : 0;
        this.throttle += (desiredThr - this.throttle) * Math.min(1, dt * 12);
      } else {
        // Right on target landing zone — coast upright into atmosphere!
        this.throttle = 0;
        const upAngle = Math.atan2(-ux, uy);
        this.steerTowardAngle(upAngle, maxTorque);
      }
      return;
    }

    // 'landing' phase: chute + soft retro cushion if descending too fast
    if (!this.chuteDeployed && alt < cfg.atmosphereHeight * 0.65) {
      const hasChute = this.fixtures.some((f) => !f.meta.broken && f.meta.defId && PARTS[f.meta.defId]?.chuteDrag);
      if (hasChute) this.triggerChute();
    }
    const upAngle = Math.atan2(-ux, uy);
    const angErr = this.steerTowardAngle(upAngle, maxTorque);
    const safeTouchdownTarget = this.chuteDeployed ? -9.5 : -6.5;
    if (vr < safeTouchdownTarget && alt < cfg.atmosphereHeight * 0.45 && angErr < 0.45 && this.fuel > 0) {
      const brakeAcc = (-vr + safeTouchdownTarget) * 1.2 + gMag;
      this.throttle = Math.min(0.95, brakeAcc / maxAcc);
    } else {
      this.throttle = 0;
    }
  }

  private stepPhysicsSubstep(dt: number, input: FlightInput): void {
    this.elapsedSec += dt;

    const craftPos = this.getCraftWorldPos();
    const craftVel = this.getCraftWorldVel();
    const r = Math.hypot(craftPos.x, craftPos.y);
    const alt = Math.max(0, r - this.scaleCfg.planetRadius - this.craftBottomOffset);
    this.currentAltitude = alt;
    if (alt > this.maxAltitudeReached) this.maxAltitudeReached = alt;
    const speed = Math.hypot(craftVel.x, craftVel.y);
    this.currentSpeed = speed;

    // Track cumulative clockwise orbital sweep angle around planet
    const thetaNow = normalizeAngle(Math.atan2(craftPos.x, craftPos.y));
    let dTheta = thetaNow - this.lastOrbitTheta;
    if (dTheta < -Math.PI) dTheta += Math.PI * 2;
    if (dTheta > Math.PI) dTheta -= Math.PI * 2;
    if (this.launched && alt > 20) {
      this.angleSwept = Math.max(0, this.angleSwept + dTheta);
    }
    this.lastOrbitTheta = thetaNow;

    // 2. Gravity on craft
    const ux = craftPos.x / Math.max(1, r);
    const uy = craftPos.y / Math.max(1, r);
    const gMag = this.mu / (r * r);
    const craftMass = this.craftBody.getMass();
    this.craftBody.applyForceToCenter(planck.Vec2(-ux * gMag * craftMass, -uy * gMag * craftMass), true);

    // 3. Gather active propulsion, torque, chutes, tools
    const craftAngle = this.craftBody.getAngle();
    const noseX = -Math.sin(craftAngle);
    const noseY = Math.cos(craftAngle);

    let activeThrust = 0;
    let activeIspWeight = 0;
    let totalTorqueAuthority = 0;
    let totalChuteDrag = 0;
    let heatShieldMul = 1.0;
    let hasIonEngineActive = false;
    const gunMounts: { x: number; y: number; range: number; cooldown: number }[] = [];
    const magnetMounts: { x: number; y: number }[] = [];
    const grappleMounts: { x: number; y: number; range: number; maxTension: number }[] = [];
    const laserMounts: { x: number; y: number; range: number }[] = [];

    for (const item of this.fixtures) {
      if (item.meta.broken || item.meta.kind !== 'part' || !item.meta.defId) continue;
      const def = PARTS[item.meta.defId];
      if (!def) continue;
      const stageActive = !this.blueprint.advancedStaging || item.meta.stage >= this.currentStage;
      if (def.thrust && def.isp && stageActive) {
        const t = def.thrust * this.propulsionScale.thrustMul;
        const isp = def.isp * this.propulsionScale.ispMul * this.passives.orbitalDvMul;
        activeThrust += t;
        activeIspWeight += t * isp;
        if (def.id === 'engine_ion') hasIonEngineActive = true;
      }
      if (def.rcsTorque) totalTorqueAuthority += def.rcsTorque;
      if (def.chuteDrag) totalChuteDrag += def.chuteDrag;
      if (def.heatShieldFactor && def.heatShieldFactor < heatShieldMul) {
        heatShieldMul = def.heatShieldFactor;
      }
      if (def.toolType === 'gun') {
        gunMounts.push({
          x: item.meta.cx,
          y: item.meta.cy,
          range: def.pdRange ?? 58,
          cooldown: def.pdCooldown ?? 0.16,
        });
      }
      if (def.toolType === 'magnet') magnetMounts.push({ x: item.meta.cx, y: item.meta.cy });
      if (def.toolType === 'grapple') {
        grappleMounts.push({
          x: item.meta.cx,
          y: item.meta.cy,
          range: def.grappleRange ?? 42,
          maxTension: def.grappleMaxTension ?? 2100,
        });
      }
      if (def.toolType === 'laser') {
        laserMounts.push({
          x: item.meta.cx,
          y: item.meta.cy,
          range: def.laserRange ?? 82,
        });
      }
    }
    // Prefer upgraded Rotary PD if multiple cannons mounted
    gunMounts.sort((a, b) => b.range - a.range);

    const inertia = Math.max(25, this.craftBody.getInertia());
    const maxTorque = Math.max(inertia * 9.0, totalTorqueAuthority * 2.5);

    // 4. Flight Controls: Manual Override vs. Line-Following Guidance Autopilot + Crisp SAS Damping
    const manualKeyActive =
      input.throttleUp || input.throttleDown || input.rotateLeft || input.rotateRight;

    if (manualKeyActive) {
      this.manualOverrideTimer = 2.2; // hold manual authority briefly after releasing keys
      if (input.throttleUp) this.throttle = Math.min(1, this.throttle + dt * 2.4);
      if (input.throttleDown) this.throttle = Math.max(0, this.throttle - dt * 3.2);
      if (this.throttle > 0.02 && !this.launched) this.launched = true;
      this.guidancePhase = this.guidanceEnabled ? 'override' : 'manual';
    } else if (this.manualOverrideTimer > 0) {
      this.manualOverrideTimer = Math.max(0, this.manualOverrideTimer - dt);
      this.guidancePhase = this.guidanceEnabled ? 'override' : 'manual';
    }

    const autopilotControlling =
      this.launched && this.guidanceEnabled && !manualKeyActive && this.manualOverrideTimer <= 0;

    if (!this.launched) {
      this.guidancePhase = 'pad';
    } else {
      if (!this.checkedLiftoffConnectivity) {
        this.checkedLiftoffConnectivity = true;
        const loose = this.pruneDisconnectedFixtures('unattached at liftoff');
        if (loose.disconnected > 0) {
          this.syncCraftMass();
          this.pushShearLossToast(loose.disconnected, loose.lostCargo, 'unattached at liftoff');
        }
      }
      if (autopilotControlling) {
        this.applyGuidanceControl(dt, ux, uy, gMag, craftVel, activeThrust, craftMass, maxTorque);
      } else {
        if (!this.guidanceEnabled) this.guidancePhase = 'manual';
        // Crisp, responsive inertia-scaled manual rotation + SAS angular velocity damping!
        const curOmega = this.craftBody.getAngularVelocity();
        if (input.rotateLeft || input.rotateRight) {
          const targetOmega = input.rotateLeft ? 2.5 : -2.5;
          const torqueCmd = Math.max(-maxTorque, Math.min(maxTorque, (targetOmega - curOmega) * inertia * 9.5));
          this.craftBody.applyTorque(torqueCmd, true);
        } else if (this.sasEnabled) {
          // SAS stops rotational drift crisply when keys are released!
          const dampTorque = Math.max(-maxTorque, Math.min(maxTorque, -curOmega * inertia * 8.5));
          this.craftBody.applyTorque(dampTorque, true);
        }
      }
    }

    // Apply engine thrust & propellant burn
    this.effectiveThrottle = 0;
    if (this.throttle > 0.01 && this.fuel > 0 && activeThrust > 0) {
      const effIsp = activeIspWeight / activeThrust;
      const fMag = activeThrust * this.throttle;
      const burnKg = (fMag / Math.max(1, effIsp)) * dt;
      const actualBurn = Math.min(this.fuel, burnKg);
      this.fuel -= actualBurn;
      if (this.fuel < 1e-4) this.fuel = 0;

      const scale = actualBurn / Math.max(1e-6, burnKg);
      this.effectiveThrottle = this.throttle * scale;
      this.craftBody.applyForceToCenter(
        planck.Vec2(noseX * fMag * scale, noseY * fMag * scale),
        true
      );

      // Exhaust schematic sparks
      if (Math.random() < 0.75) {
        const tailLocal = this.craftBody.getWorldPoint(planck.Vec2(0, -2.6));
        this.sparks.push({
          x: this.originX + tailLocal.x,
          y: this.originY + tailLocal.y,
          vx: craftVel.x - noseX * (32 + Math.random() * 20) + (Math.random() - 0.5) * 6,
          vy: craftVel.y - noseY * (32 + Math.random() * 20) + (Math.random() - 0.5) * 6,
          life: 0.22,
          maxLife: 0.22,
          color: hasIonEngineActive ? '#7ce8ff' : '#f5b942',
          size: 2.3,
        });
      }
    }

    // 4b. Real Liftoff G-Load Structural Stress (matches Bench Stress & Shake Test!)
    // Overloaded unbraced wide wings snap right off if slammed at high G, while gentle throttle or truss bracing holds!
    if (this.launched && this.effectiveThrottle > 0.25 && alt < this.scaleCfg.atmosphereHeight * 0.55) {
      const liveG =
        (activeThrust * this.effectiveThrottle) /
        Math.max(
          1,
          craftMass * this.scaleCfg.surfaceGravity * Math.max(1, this.propulsionScale.thrustMul)
        );
      const padCollapsedUids: string[] = [];
      for (const f of this.fixtures) {
        if (f.meta.broken || !f.meta.baseLoadPerG || f.meta.baseLoadPerG <= 0) continue;
        const liveLoad = f.meta.baseLoadPerG * liveG;
        if (liveLoad > 1.05) {
          f.meta.padStressSec = (f.meta.padStressSec ?? 0) + dt * Math.min(3.5, liveLoad - 0.95);
          if (f.meta.padStressSec >= 0.45) {
            padCollapsedUids.push(f.meta.uid);
          }
        } else if ((f.meta.padStressSec ?? 0) > 0) {
          f.meta.padStressSec = Math.max(0, (f.meta.padStressSec ?? 0) - dt * 0.8);
        }
      }
      for (const uid of padCollapsedUids) {
        this.severFixtureByUid(uid, 'launch G-load structural collapse');
        if (this.finished) return;
      }
    }

    // 4c. Phase-align Marked Vanguard Paint Fleck (EDU-0002) ahead of VLEO cruise so a gentle course nudge reaches it!
    if (this.launched && !this.paintFleckAligned) {
      const vleo = this.scaleCfg.shells[0];
      if (vleo && alt >= vleo.minAlt * 0.82 && alt <= vleo.maxAlt * 1.15) {
        const fleck = this.debris.find((d) => !d.removed && d.catalog?.catalogId === 'EDU-0002');
        if (fleck) {
          this.paintFleckAligned = true;
          const distNow = Math.hypot(fleck.x - craftPos.x, fleck.y - craftPos.y);
          if (distNow > 135) {
            const craftTheta = Math.atan2(craftPos.x, craftPos.y);
            const R = this.scaleCfg.planetRadius;
            // Place 105m ahead along prograde arc, offset +14m radially off-corridor so a real course nudge catches it!
            const rawAlt = alt + 14;
            const fleckAlt = Math.max(
              vleo.minAlt + 8,
              Math.min(vleo.maxAlt - 8, rawAlt > vleo.maxAlt - 8 ? alt - 14 : rawAlt)
            );
            const fleckR = R + fleckAlt;
            const leadAngle = 105 / Math.max(100, fleckR);
            const targetTheta = craftTheta + leadAngle;
            const vTarget = getCircularSpeed(this.scaleCfg, fleckAlt) * 0.9;
            fleck.x = fleckR * Math.sin(targetTheta);
            fleck.y = fleckR * Math.cos(targetTheta);
            fleck.vx = Math.cos(targetTheta) * vTarget;
            fleck.vy = -Math.sin(targetTheta) * vTarget;
            if (fleck.body) {
              const loc = this.toLocal(fleck.x, fleck.y);
              fleck.body.setTransform(planck.Vec2(loc.x, loc.y), fleck.angle);
              fleck.body.setLinearVelocity(planck.Vec2(fleck.vx, fleck.vy));
            }
            const hasFleckContract = this.stateRef.contracts.some(
              (c) => !c.completed && c.targetCatalogId === 'EDU-0002'
            );
            if (hasFleckContract && !this.lockedTargetId) {
              this.lockedTargetId = fleck.id;
            }
            const altDir = fleckAlt >= alt ? `+${Math.round(fleckAlt - alt)}m higher` : `${Math.round(fleckAlt - alt)}m lower`;
            this.pushToast(
              `★ EDU-0002 Marked Paint Fleck ahead (~105m, ${altDir}) — nudge off-center to embed it in cork!`,
              'rare'
            );
          }
        }
      }
    }

    // Smooth mass update when fuel/cargo shifts noticeably
    if (Math.abs(this.fuel - this.lastMassSyncFuel) > Math.max(8, this.maxFuel * 0.025)) {
      this.syncCraftMass();
      this.lastMassSyncFuel = this.fuel;
    }

    // 5. Point-Defense Kinetic Cannon (Manual [LMB] OR Automatic Defensive Intercept!)
    if (this.gunCooldown > 0) this.gunCooldown -= dt;
    this.pdTarget = null;
    this.pdMountWorld = null;
    if (gunMounts.length > 0 && this.ammo > 0) {
      if (input.fireGun) {
        if (this.gunCooldown <= 0) {
          this.fireKineticCannon(gunMounts[0], input.aimWorldX, input.aimWorldY);
        }
      } else if (this.autoDefenseEnabled && this.launched) {
        this.runAutoPointDefense(gunMounts[0], craftPos, craftVel);
      }
    }

    // 5b. Zero-Ammo Laser Ablation Nudger (Manual [LMB] OR Automatic Defensive Vaporizer!)
    this.laserBeam = null;
    if (laserMounts.length > 0) {
      this.updateLaserNudger(dt, input, laserMounts[0], craftPos, craftVel);
    }

    // 6. Grabber Tools: Magnetic Tractor Beam (Tier 2+) & Mechanical Cable Harpoon Winch (Tier 1+)
    // Manual [RMB]/[E] always takes priority; when idle and Auto-Grab Assist is ON, grabbers
    // automatically acquire & secure nearby manageable targets (ignoring anything larger than the ship!).
    const manualMagnet = input.magnetActive && magnetMounts.length > 0;
    const manualGrapple =
      grappleMounts.length > 0 &&
      (Boolean(input.grappleActive) || (input.magnetActive && magnetMounts.length === 0));
    const canAutoGrab = this.autoGrabEnabled && this.launched && !this.finished;
    const autoMagnetAllowed = !manualMagnet && magnetMounts.length > 0 && canAutoGrab;

    // Handle explicit manual [RMB] release EVEN while Auto-Grab is enabled so players can still
    // sling debris into atmospheric decay without Auto-Grab immediately snatching it back!
    const justReleasedManualMagnet = this.wasManualMagnet && !manualMagnet;
    this.wasManualMagnet = manualMagnet;
    if (justReleasedManualMagnet && this.tractorTarget) {
      const released = this.tractorTarget;
      released.autoGrabIgnoreUntilSec = this.elapsedSec + 4.5;
      if (!released.removed && !released.ejectedCreditGiven) {
        const perigeeAlt = this.computePerigeeAltitude(released.x, released.y, released.vx, released.vy);
        if (perigeeAlt < this.scaleCfg.atmosphereHeight * 0.78) {
          this.creditDeorbitedDebris(released);
          sfx.playEjectPing();
          this.pushToast(
            `Tractor sling ejected ${released.catalog?.catalogId ?? released.material} into re-entry orbit!`,
            'good'
          );
        }
      }
      this.tractorTarget = null;
      this.tractorBeamActive = false;
      this.tractorAutoActive = false;
      this.tractorMountWorld = null;
      this.tractorAimWorld = null;
    }

    if (manualMagnet || (autoMagnetAllowed && !justReleasedManualMagnet)) {
      const mLocal = this.craftBody.getWorldPoint(planck.Vec2(magnetMounts[0].x, magnetMounts[0].y));
      const mWorldX = this.originX + mLocal.x;
      const mWorldY = this.originY + mLocal.y;
      const maxRange = 46;
      const isAuto = !manualMagnet;
      this.tractorAutoActive = isAuto;

      // Validate existing lock
      if (this.tractorTarget) {
        const t = this.tractorTarget;
        const distFromMount = Math.hypot(t.x - mWorldX, t.y - mWorldY);
        const relSpd = Math.hypot(t.vx - craftVel.x, t.vy - craftVel.y);
        const invalidAuto =
          isAuto &&
          (t.dragSailDeployed ||
            (t.autoGrabIgnoreUntilSec ?? 0) > this.elapsedSec ||
            this.isDebrisLargerThanShip(t) ||
            relSpd > 38 ||
            (!this.isSmallSecurableItem(t) && !this.hasOpenMagClampSlot()));
        if (t.removed || !t.body || distFromMount > maxRange + 6 || invalidAuto) {
          this.tractorTarget = null;
        }
      }

      // Acquire target: near mouse cursor (manual) OR best manageable debris in range (Auto-Grab!)
      if (!this.tractorTarget) {
        if (manualMagnet) {
          let bestDist = 14;
          let bestDebris: LiveDebris | null = null;
          for (const d of this.debris) {
            if (d.removed || !d.body) continue;
            const distMount = Math.hypot(d.x - mWorldX, d.y - mWorldY);
            if (distMount > maxRange) continue;
            const distCursor = Math.hypot(d.x - input.aimWorldX, d.y - input.aimWorldY);
            if (distCursor < bestDist + d.radius) {
              bestDist = distCursor;
              bestDebris = d;
            }
          }
          this.tractorTarget = bestDebris;
        } else {
          let bestScore = Infinity;
          let bestDebris: LiveDebris | null = null;
          const hasClamp = this.hasOpenMagClampSlot();
          for (const d of this.debris) {
            if (d.removed || !d.body || d.dragSailDeployed) continue;
            if ((d.autoGrabIgnoreUntilSec ?? 0) > this.elapsedSec) continue;
            if (this.isDebrisLargerThanShip(d)) continue;
            const smallOk = this.isSmallSecurableItem(d);
            if (!smallOk && !hasClamp) continue;
            const distMount = Math.hypot(d.x - mWorldX, d.y - mWorldY);
            if (distMount > maxRange - 2) continue;
            const relSpd = Math.hypot(d.vx - craftVel.x, d.vy - craftVel.y);
            if (relSpd > 34) continue;
            const priorityBias = d.catalog ? -12 : d.tier === 'small' ? -4 : 0;
            const score = distMount + priorityBias;
            if (score < bestScore) {
              bestScore = score;
              bestDebris = d;
            }
          }
          this.tractorTarget = bestDebris;
        }
      }

      const targetBody = this.tractorTarget?.body ?? null;
      if (this.tractorTarget && targetBody) {
        const target = this.tractorTarget;
        this.tractorMountWorld = { x: mWorldX, y: mWorldY };
        this.tractorBeamActive = true;

        // Pull target toward cursor (manual) OR toward open Mag-Lock Clamp / mount capture pocket (Auto-Grab!)
        let dragWX = input.aimWorldX;
        let dragWY = input.aimWorldY;
        if (isAuto) {
          const clampSpot = !this.isSmallSecurableItem(target)
            ? this.getNearestOpenMagClampWorld(target.x, target.y)
            : null;
          dragWX = clampSpot ? clampSpot.x : mWorldX;
          dragWY = clampSpot ? clampSpot.y : mWorldY;
        } else {
          const aimDx = dragWX - mWorldX;
          const aimDy = dragWY - mWorldY;
          const aimDist = Math.hypot(aimDx, aimDy);
          if (aimDist > maxRange - 2) {
            dragWX = mWorldX + (aimDx / aimDist) * (maxRange - 2);
            dragWY = mWorldY + (aimDy / aimDist) * (maxRange - 2);
          }
        }
        this.tractorAimWorld = { x: dragWX, y: dragWY };

        // Auto-secure small items once smoothly pulled right up to the mount!
        const distNow = Math.hypot(target.x - mWorldX, target.y - mWorldY);
        const relSpdNow = Math.hypot(target.vx - craftVel.x, target.vy - craftVel.y);
        if (this.isSmallSecurableItem(target) && distNow <= 3.4 && relSpdNow <= 24) {
          this.secureSmallDebris(target);
        } else {
          const dragLocal = this.toLocal(dragWX, dragWY);
          const dp = targetBody.getPosition();
          const dv = targetBody.getLinearVelocity();
          const ex = dragLocal.x - dp.x;
          const ey = dragLocal.y - dp.y;
          const eDist = Math.hypot(ex, ey);
          const rvx = dv.x - craftVel.x;
          const rvy = dv.y - craftVel.y;

          // Momentum-respecting magnetic pull: smooth bounded acceleration toward target point
          const dirX = eDist > 0.2 ? ex / eDist : 0;
          const dirY = eDist > 0.2 ? ey / eDist : 0;
          const ramp = Math.min(1, eDist / (isAuto ? 4.0 : 6.0));
          const maxAccelForSmall = isAuto ? 24.0 : 18.0;
          const maxEmitterForce = 260;
          const pullMag = Math.min(maxEmitterForce, target.mass * maxAccelForSmall * ramp);

          const dampCoeff = isAuto ? 1.45 : 0.55;
          const dampMag = Math.min(maxEmitterForce * 0.35, target.mass * dampCoeff);
          const fx = dirX * pullMag - rvx * dampMag;
          const fy = dirY * pullMag - rvy * dampMag;

          targetBody.applyForceToCenter(planck.Vec2(fx, fy), true);
          // Newton's 3rd Law: equal & opposite reaction force at magnet mount!
          this.craftBody.applyForce(planck.Vec2(-fx * 0.65, -fy * 0.65), mLocal, true);
        }
      } else if (manualMagnet) {
        this.tractorMountWorld = { x: mWorldX, y: mWorldY };
        this.tractorAimWorld = { x: input.aimWorldX, y: input.aimWorldY };
        this.tractorBeamActive = true;
      } else {
        this.tractorBeamActive = false;
        this.tractorAutoActive = false;
        this.tractorMountWorld = null;
        this.tractorAimWorld = null;
      }
    } else {
      // Check if a released debris object was slung into atmospheric decay!
      if (this.tractorTarget && !this.tractorTarget.removed && !this.tractorTarget.ejectedCreditGiven) {
        const t = this.tractorTarget;
        const perigeeAlt = this.computePerigeeAltitude(t.x, t.y, t.vx, t.vy);
        if (perigeeAlt < this.scaleCfg.atmosphereHeight * 0.78) {
          this.creditDeorbitedDebris(t);
          sfx.playEjectPing();
          this.pushToast(
            `Tractor sling ejected ${t.catalog?.catalogId ?? t.material} into re-entry orbit!`,
            'good'
          );
        }
      }
      this.tractorTarget = null;
      this.tractorBeamActive = false;
      this.tractorAutoActive = false;
      this.tractorMountWorld = null;
      this.tractorAimWorld = null;
    }

    // 6b. Mechanical Cable Harpoon Winch (physical shooting claw, spring-tension reel-in, small-item securing & Auto-Grab!)
    if (grappleMounts.length > 0) {
      this.updateCableGrapple(
        dt,
        manualGrapple,
        canAutoGrab && !manualMagnet,
        grappleMounts[0],
        input.aimWorldX,
        input.aimWorldY,
        craftVel
      );
    } else {
      this.grappleState = null;
    }

    // 7. Atmosphere Drag, Auto-Chute (Simple Mode), & Speed Envelope Thermal Stress
    if (alt < this.scaleCfg.atmosphereHeight && this.launched) {
      const hRatio = Math.max(0, 1 - alt / this.scaleCfg.atmosphereHeight);
      const airDensity = hRatio * hRatio;
      const radialSpeed = craftVel.x * ux + craftVel.y * uy;

      if (
        !this.blueprint.advancedStaging &&
        !this.chuteDeployed &&
        totalChuteDrag > 0 &&
        radialSpeed < -6 &&
        alt < this.scaleCfg.atmosphereHeight * 0.62
      ) {
        this.chuteDeployed = true;
        this.pushToast('Simple Mode: Parachute auto-deployed for touchdown!', 'good');
      }

      // Wide scoops create real aerodynamic drag penalty during ascent & re-entry
      let minLX = 0;
      let maxLX = 0;
      for (const f of this.fixtures) {
        if (f.meta.broken) continue;
        if (f.meta.a && f.meta.b) {
          minLX = Math.min(minLX, f.meta.a.x, f.meta.b.x);
          maxLX = Math.max(maxLX, f.meta.a.x, f.meta.b.x);
        } else {
          minLX = Math.min(minLX, f.meta.cx - f.meta.w * 0.5);
          maxLX = Math.max(maxLX, f.meta.cx + f.meta.w * 0.5);
        }
      }
      const craftSpanX = Math.max(1.6, maxLX - minLX);
      const aeroDragCoeff = 0.28 + craftSpanX * 0.045;

      const rawDragForce = this.chuteDeployed
        ? totalChuteDrag * 2.4 * airDensity * speed * speed
        : aeroDragCoeff * 0.085 * airDensity * speed * speed;
      const maxBrakeForce = ((speed * craftMass) / Math.max(dt, 1e-4)) * 0.65;
      const dragForce = Math.min(rawDragForce, maxBrakeForce);
      if (speed > 0.1) {
        this.craftBody.applyForceToCenter(
          planck.Vec2(-(craftVel.x / speed) * dragForce, -(craftVel.y / speed) * dragForce),
          true
        );
      }

      // Gently align craft upright under open parachute
      if (this.chuteDeployed) {
        const upAngle = Math.atan2(-ux, uy);
        let diff = upAngle - craftAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.craftBody.applyTorque(diff * 2200 - this.craftBody.getAngularVelocity() * 900, true);
      }
    }

    // Speed envelope evaluation, steep re-entry heating, passive overspeed auto-braking, & thermal slow-mo reaction warning
    const prevThermal = this.thermalStress;
    const radialVelNow = craftVel.x * ux + craftVel.y * uy;
    const throttleCut = this.throttle <= 0.02 || this.effectiveThrottle <= 0.01;
    const steepReentryHeat =
      this.launched &&
      alt < this.scaleCfg.atmosphereHeight * 0.85 &&
      radialVelNow < -16 &&
      speed > this.targetOrbitalSpeed * 0.82 &&
      !this.chuteDeployed;

    // Passive Thermal Safety Governor (optional assist — enabled by default, disabled in Full Manual):
    // When the player kills throttle (or runs out of thrust) while overspeeding or diving hot,
    // smoothly bleed excess speed down to a safe envelope on its own!
    this.thermalAutoBraking = false;
    if (this.acc.thermalAutoBrake && this.launched && throttleCut && speed > 1) {
      const orbitalSafeTarget = this.planEstimate.maxSafeSpeed * 0.96;
      const reentrySafeTarget = Math.min(orbitalSafeTarget, this.targetOrbitalSpeed * 0.78);
      const heatUrgency = Math.max(0, Math.min(1, this.thermalStress / 55));
      let brakeTarget: number | null = null;
      let brakeRate = 0;
      let brakeFloor = 0;

      if (steepReentryHeat && speed > reentrySafeTarget) {
        brakeTarget = reentrySafeTarget;
        brakeRate = 0.32 + heatUrgency * 0.55;
        brakeFloor = this.targetOrbitalSpeed * (0.03 + heatUrgency * 0.05);
      } else if (
        alt >= this.scaleCfg.atmosphereHeight * 0.7 &&
        speed > orbitalSafeTarget &&
        (speed > this.planEstimate.maxSafeSpeed || this.thermalStress > 1)
      ) {
        brakeTarget = orbitalSafeTarget;
        brakeRate = 0.24 + heatUrgency * 0.96;
        brakeFloor = this.targetOrbitalSpeed * (0.025 + heatUrgency * 0.065);
      }

      if (brakeTarget !== null) {
        const excess = speed - brakeTarget;
        const decel = Math.min(excess / Math.max(dt, 1e-3), excess * brakeRate + brakeFloor);
        const brakeForce = decel * craftMass;
        this.craftBody.applyForceToCenter(
          planck.Vec2(-(craftVel.x / speed) * brakeForce, -(craftVel.y / speed) * brakeForce),
          true
        );
        this.thermalAutoBraking = true;
        if (this.guidanceEnabled && this.manualOverrideTimer > 0 && this.manualOverrideTimer < 0.5) {
          this.manualOverrideTimer = 0.5;
        }

        // Visible retro-vent braking wisps ahead of the craft so auto-deceleration reads clearly
        if (Math.random() < 0.45) {
          const vxDir = craftVel.x / speed;
          const vyDir = craftVel.y / speed;
          this.sparks.push({
            x: craftPos.x + vxDir * 2.4 + (Math.random() - 0.5) * 1.4,
            y: craftPos.y + vyDir * 2.4 + (Math.random() - 0.5) * 1.4,
            vx: craftVel.x + vxDir * (18 + Math.random() * 14),
            vy: craftVel.y + vyDir * (18 + Math.random() * 14),
            life: 0.24,
            maxLife: 0.24,
            color: '#9ee8ff',
            size: 2.0,
          });
        }
      }
    }

    const totalThermalMul = heatShieldMul * this.passives.thermalRateMul;
    if (!this.launched || alt < this.scaleCfg.atmosphereHeight * 0.7) {
      this.speedStatus = 'surface';
      if (steepReentryHeat) {
        const reentryCoastScale = throttleCut && this.thermalStress >= 55 ? 0.35 : 1.0;
        const heatRate =
          (18 + ((speed - this.targetOrbitalSpeed * 0.82) / Math.max(1, this.targetOrbitalSpeed)) * 60) *
          totalThermalMul *
          reentryCoastScale;
        this.thermalStress += dt * heatRate;
      } else {
        this.thermalStress = Math.max(0, this.thermalStress - dt * (throttleCut ? 20 : 16));
      }
    } else if (speed > this.planEstimate.maxSafeSpeed) {
      this.speedStatus = 'high';
      const excessRatio = (speed - this.planEstimate.maxSafeSpeed) / Math.max(1, this.targetOrbitalSpeed);
      if (excessRatio > 0.1) {
        const coastHeatScale = !throttleCut ? 1.0 : this.thermalStress >= 50 ? 0.24 : 0.92;
        this.thermalStress += dt * (14 + excessRatio * 58) * totalThermalMul * coastHeatScale;
      } else if (throttleCut) {
        this.thermalStress = Math.max(0, this.thermalStress - dt * 18);
      }
    } else if (speed < this.planEstimate.minSafeSpeed) {
      this.speedStatus = 'low';
      this.thermalStress = Math.max(0, this.thermalStress - dt * (throttleCut ? 18 : 10));
    } else {
      this.speedStatus = 'nominal';
      this.thermalStress = Math.max(0, this.thermalStress - dt * (throttleCut ? 22 : 14));
    }

    if (this.thermalStress > this.maxThermalStressReached) {
      this.maxThermalStressReached = this.thermalStress;
    }

    if (this.thermalStress < 22) {
      this.heatWarningArmed = true;
    } else if (this.heatWarningArmed && this.thermalStress >= 42 && this.thermalStress > prevThermal) {
      this.heatWarningArmed = false;
      this.thermalWarningSurvived = true;
      this.pushAudioCue('🔥', 'THERMAL WARNING — CUT THROTTLE [X]', 'bad');
      this.pushToast('THERMAL BUILDUP CRITICAL! Cut throttle [X] to auto-brake to safe speed, or deploy chute!', 'bad');
      this.triggerImpactSlowMo(
        0,
        1.4,
        `THERMAL CRITICAL · ${Math.round(this.thermalStress)}% — CUT THROTTLE [X]!`,
        'heat'
      );
    }

    if (this.thermalStress >= 100) {
      this.finishMission('burned_up', null, speed);
      return;
    }

    // Decay camera impact shake smoothly
    if (this.shakeIntensity > 0.01) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 18);
    } else {
      this.shakeIntensity = 0;
    }

    // Track current air density for subtle flight ambience soundscape
    this.currentAirDensity =
      alt < this.scaleCfg.atmosphereHeight
        ? Math.pow(Math.max(0, 1 - alt / this.scaleCfg.atmosphereHeight), 2)
        : 0;

    // Moon Easter Egg: physically flying out to the quiet lunar body on the far outskirts beyond GEO!
    const moon = getMoonWorldPos(this.scaleCfg);
    const distToMoon = Math.hypot(craftPos.x - moon.x, craftPos.y - moon.y);
    if (
      this.launched &&
      distToMoon <= moon.radius + Math.max(140, this.scaleCfg.planetRadius * 0.09) &&
      !this.stateRef.moonDiscovered &&
      !this.moonDiscoveredNow
    ) {
      this.moonDiscoveredNow = true;
      sfx.playNewspaper();
      this.pushToast(
        '🌙 MOON DISCOVERED! Sampled a jar of "Moon dust? (Probably)" — unlocked for the Museum!',
        'rare'
      );
    }

    // Escape check (far enough beyond the outskirts Moon so curious pilots can reach it without early cutoff!)
    const outerMaxAlt = this.scaleCfg.shells[this.scaleCfg.shells.length - 1].maxAlt;
    const vEscape = Math.sqrt((2 * this.mu) / Math.max(1, r));
    if (alt > outerMaxAlt * 4.35 && speed > vEscape * 0.98) {
      this.finishMission('escaped', null, speed);
      return;
    }

    // 8. Surface Ground Contact / Launch Pad Support / Touchdown Detection
    if (alt <= 0.12) {
      const radialVel = craftVel.x * ux + craftVel.y * uy;
      if (!this.launched || this.maxAltitudeReached < 25) {
        // Resting / spooling up on Home Pad
        const padR = this.scaleCfg.planetRadius + this.craftBottomOffset;
        const clampedLocal = this.toLocal(ux * padR, uy * padR);
        this.craftBody.setPosition(planck.Vec2(clampedLocal.x, clampedLocal.y));
        if (radialVel < 0) {
          this.craftBody.setLinearVelocity(planck.Vec2(craftVel.x - ux * radialVel, craftVel.y - uy * radialVel));
        }
        this.craftBody.setAngularVelocity(0);
      } else if (radialVel <= 0) {
        // Touchdown! (Forgiveness / Physics Tolerance slider scales safe impact speed cleanly)
        const landAngle = normalizeAngle(Math.atan2(craftPos.x, craftPos.y));
        const zone = getSurfaceZoneAtAngle(landAngle);
        const tol = this.acc.physicsTolerance;
        const safeSpeed = (this.chuteDeployed ? 22 : 15) * tol;
        if (speed <= safeSpeed) {
          sfx.playTouchdown(true);
          this.finishMission('landed', zone, speed);
        } else {
          sfx.playTouchdown(false);
          this.finishMission('crashed', zone, speed);
        }
        return;
      }
    }

    // 9. Update orbital debris + autonomous fleet launches + conjunctions + assists + micro-dust + outer-shell hazards + Mag-Lock Clamps
    this.updateDebrisBubbleAndGravity(dt, craftPos);
    this.updateAutoCrafts(dt, craftPos);
    this.updateConjunctionEvent(dt, alt, craftPos, craftVel);
    this.updateFlightAccessibilityAssists(craftPos);
    this.updateMicroDustFlux(dt, alt, craftVel);
    this.updateOuterShellHazards(dt, alt, craftPos, craftVel);
    this.updateMagClamps();

    // 10. Step Box2D world
    this.world.step(dt, 8, 3);

    // 11. Process queued collision outcomes safely outside Box2D callbacks
    this.processPendingCollisions();

    // 12. Update active bullets
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.ttl -= dt;
      if (b.ttl <= 0) {
        this.world.destroyBody(b.body);
        this.bullets.splice(i, 1);
      }
    }

    // 13. Floating-origin recentering (keeps Box2D coordinates inside [-80m, +80m] even at Earth scale!)
    const localPos = this.craftBody.getPosition();
    if (Math.hypot(localPos.x, localPos.y) > 80) {
      this.shiftFloatingOrigin(localPos.x, localPos.y);
    }

    // 14. Update sparks, Kessler 100% Cascade shockwaves & background checks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= dt;
      if (sp.life <= 0) this.sparks.splice(i, 1);
    }

    this.updateKesslerCascade(dt, craftPos);

    this.kesslerTimer += dt;
    if (this.kesslerTimer >= 1.5) {
      this.kesslerTimer = 0;
      this.checkKesslerFragmentation();
    }

    // 15. Guideline offset tracking
    this.updateGuidelineOffset(craftPos);
  }

  /**
   * Dynamic orbital event: occasionally spawns a converging pair of medium derelicts ahead of the craft!
   * Deflecting, drag-sailing, capturing, or vaporizing one prevents a Kessler cloud and pays a bonus + cleanup boost.
   */
  private updateConjunctionEvent(
    dt: number,
    alt: number,
    craftPos: { x: number; y: number },
    craftVel: { x: number; y: number }
  ): void {
    const cfg = this.scaleCfg;
    if (!this.launched || alt < cfg.atmosphereHeight * 1.05) return;

    // Spawn at most one dynamic conjunction per mission once cruising in orbit
    if (!this.activeConjunction && !this.conjunctionSpawnedThisRun && this.elapsedSec > 24 && this.missionNumber >= 2) {
      const speed = Math.hypot(craftVel.x, craftVel.y);
      if (speed > 20) {
        this.conjunctionSpawnedThisRun = true;
        const shellId = this.getShellIdAtAltitude(alt);
        const fwdX = craftVel.x / speed;
        const fwdY = craftVel.y / speed;
        const rightX = -fwdY;
        const rightY = fwdX;

        const leadDist = 115;
        const meetX = craftPos.x + fwdX * leadDist;
        const meetY = craftPos.y + fwdY * leadDist;
        const countdown = 26;
        const closeSpeed = 3.2; // each approaches meeting point at 3.2 m/s laterally
        const sep = closeSpeed * countdown;

        const idA = `conjA_${Date.now()}`;
        const idB = `conjB_${Date.now()}`;

        this.debris.push(
          {
            id: idA,
            tier: 'medium',
            shellId,
            x: meetX + rightX * sep,
            y: meetY + rightY * sep,
            vx: craftVel.x - rightX * closeSpeed,
            vy: craftVel.y - rightY * closeSpeed,
            angle: 0.3,
            omega: 1.4,
            mass: 42,
            radius: 0.95,
            material: 'Conjunction Tank A',
            color: '#ff9b6a',
            body: null,
            ejectedCreditGiven: false,
            removed: false,
          },
          {
            id: idB,
            tier: 'medium',
            shellId,
            x: meetX - rightX * sep,
            y: meetY - rightY * sep,
            vx: craftVel.x + rightX * closeSpeed,
            vy: craftVel.y + rightY * closeSpeed,
            angle: 1.1,
            omega: -1.2,
            mass: 44,
            radius: 0.95,
            material: 'Conjunction Bus B',
            color: '#ff9b6a',
            body: null,
            ejectedCreditGiven: false,
            removed: false,
          }
        );

        this.activeConjunction = {
          id: `conj_${Date.now()}`,
          shellId,
          debrisIdA: idA,
          debrisIdB: idB,
          timeRemainingSec: countdown,
          resolved: false,
          prevented: false,
        };
        if (!this.lockedTargetId) this.lockedTargetId = idA;
        sfx.playAlertBeep();
        this.pushAudioCue('⚠', `CONJUNCTION ALARM (${shellId.toUpperCase()})`, 'bad');
        this.pushToast(
          `⚠ CONJUNCTION ALERT (${shellId.toUpperCase()}): Two derelicts converging in ${countdown}s — deflect, drag-sail, or capture one (+$320)!`,
          'warn'
        );
      }
      return;
    }

    const conj = this.activeConjunction;
    if (!conj || conj.resolved) return;

    conj.timeRemainingSec = Math.max(0, conj.timeRemainingSec - dt);
    const dA = this.debris.find((d) => !d.removed && d.id === conj.debrisIdA);
    const dB = this.debris.find((d) => !d.removed && d.id === conj.debrisIdB);

    // Prevented if either derelict was captured/clamped/removed/drag-sailed/netted/ejected, OR deflected onto a diverging course!
    let prevented = false;
    if (
      !dA ||
      !dB ||
      dA.dragSailDeployed ||
      dB.dragSailDeployed ||
      dA.netted ||
      dB.netted ||
      dA.ejectedCreditGiven ||
      dB.ejectedCreditGiven
    ) {
      prevented = true;
    } else {
      const rx = dB.x - dA.x;
      const ry = dB.y - dA.y;
      const distAB = Math.hypot(rx, ry);
      const rvx = dB.vx - dA.vx;
      const rvy = dB.vy - dA.vy;
      // Closing rate < 0 means approaching; >= +1.5 means pushed apart / diverging cleanly!
      const closing = (rx * rvx + ry * rvy) / Math.max(1, distAB);
      if (closing > 1.5 && distAB > 12) {
        prevented = true;
      }
    }

    if (prevented) {
      conj.resolved = true;
      conj.prevented = true;
      this.conjunctionsPrevented += 1;
      const conjBonus = Math.round(320 * this.passives.conjunctionBonusMul);
      this.liveBountyEarned += conjBonus;
      this.addRingCleanup(conj.shellId, 6.5);
      sfx.playEjectPing();
      this.pushToast(
        `✓ CONJUNCTION PREVENTED in ${conj.shellId.toUpperCase()}! (+$${conjBonus} bonus · Kessler cascade averted)`,
        'good'
      );
      this.activeConjunction = null;
      return;
    }

    // Countdown expired -> hypervelocity collision into a shrapnel cloud!
    if (conj.timeRemainingSec <= 0 && dA && dB) {
      conj.resolved = true;
      conj.prevented = false;
      this.fragmentDebris(dA, 5, 'conjunction collision');
      dB.removed = true;
      this.shakeIntensity = Math.min(10, this.shakeIntensity + 4);
      this.pushToast(
        `⚠ CONJUNCTION COLLISION in ${conj.shellId.toUpperCase()}! Derelicts shattered into new shrapnel!`,
        'bad'
      );
      this.activeConjunction = null;
    }
  }

  /**
   * Outer orbital shells (SSO-X, MEO, GEO) are genuinely lethal to fragile starter rigs:
   * - Unshielded starter cork/aluminum/pods suffer rapid hypervelocity micrometeoroid erosion
   * - High-speed cross-orbit shrapnel bolts periodically streak into the flight path
   * Upgrading to Whipple Shields, Reinforced Bulkheads, and Rotary PD counters these threats!
   */
  private updateOuterShellHazards(
    dt: number,
    alt: number,
    craftPos: { x: number; y: number },
    craftVel: { x: number; y: number }
  ): void {
    const cfg = this.scaleCfg;
    if (!this.launched || alt < cfg.atmosphereHeight) {
      this.currentHazardRating = 0;
      return;
    }

    let activeShell = null;
    for (const s of cfg.shells) {
      if (alt >= s.minAlt - 20 && alt <= s.maxAlt + 20) {
        activeShell = s;
        break;
      }
    }
    // Beyond outer rings stays extreme
    if (!activeShell && alt > cfg.shells[2].minAlt) {
      activeShell = cfg.shells[cfg.shells.length - 1];
    }

    const baseHazard = activeShell?.hazardRating ?? 0;
    const cleanPct = activeShell ? this.stateRef.ringCleanup?.[activeShell.id] ?? 0 : 0;
    // Cleaning up an outer ring visibly lowers its ambient shrapnel & cross-orbit hazard!
    const hazard = baseHazard * Math.max(0.28, 1 - (cleanPct / 100) * 0.72);
    this.currentHazardRating = hazard;
    if (!activeShell || baseHazard < 0.65) return;

    const hasWhipple = this.fixtures.some((f) => !f.meta.broken && f.meta.material === 'whipple');
    const hasBulkhead = this.fixtures.some((f) => !f.meta.broken && f.meta.defId === 'bulkhead_2x1');
    const hasRotaryPd = this.fixtures.some((f) => !f.meta.broken && f.meta.defId === 'pd_rotary');

    if (this.warnedOuterShellId !== activeShell.id) {
      this.warnedOuterShellId = activeShell.id;
      if (!hasWhipple && !hasBulkhead) {
        this.pushToast(
          `⚠ ${activeShell.code} HAZARD (${activeShell.hazardLabel}): Unarmored starter hull taking hypervelocity shrapnel!`,
          'bad'
        );
      } else {
        this.pushToast(`Entered ${activeShell.code} — armor & point-defense absorbing cross-orbit flux.`, 'warn');
      }
    }

    // 1. Ambient hypervelocity micrometeoroid pitting on unarmored/fragile fixtures
    // Whipple armor + reinforced bulkheads mitigate 85%+ of ambient shrapnel wear!
    const armorMitigation = hasWhipple && hasBulkhead ? 0.12 : hasWhipple ? 0.24 : hasBulkhead ? 0.42 : 1.0;
    const erosionPool = hazard * 12.5 * armorMitigation * dt;
    const exposed = this.fixtures.filter(
      (f) => !f.meta.broken && f.meta.material !== 'whipple' && f.meta.defId !== 'bulkhead_2x1'
    );
    if (exposed.length > 0 && erosionPool > 0) {
      // Fragile cork/aluminum panels & outer parts bear the brunt of unshielded hypervelocity pitting
      const target = exposed[Math.floor(Math.random() * exposed.length)];
      const fragMul =
        target.meta.material === 'cork' || target.meta.material === 'aluminum'
          ? 2.2
          : target.meta.defId === 'pod_starter'
            ? 1.15
            : 1.0;
      target.meta.hp -= erosionPool * fragMul;
      if (Math.random() < hazard * dt * 6) {
        const wLoc = this.craftBody.getWorldPoint(planck.Vec2(target.meta.cx, target.meta.cy));
        this.sparks.push({
          x: this.originX + wLoc.x,
          y: this.originY + wLoc.y,
          vx: craftVel.x + (Math.random() - 0.5) * 30,
          vy: craftVel.y + (Math.random() - 0.5) * 30,
          life: 0.25,
          maxLife: 0.25,
          color: '#ff6f7d',
          size: 2.4,
        });
      }
      if (target.meta.hp <= 0) {
        this.severFixtureByUid(target.meta.uid, `${activeShell.code} hypervelocity shrapnel`);
        if (this.finished) return;
      }
    }

    // 2. Real physical cross-orbit hypervelocity bolts streaking into the path!
    // Rotary PD (76m range) + Whipple armor counter them; starter rigs get shredded!
    this.outerHazardBoltTimer -= dt;
    if (this.outerHazardBoltTimer <= 0) {
      const interval = Math.max(1.4, (3.8 - hazard * 1.15) * (hasRotaryPd ? 1.1 : 1.0));
      this.outerHazardBoltTimer = interval * (0.75 + Math.random() * 0.5);

      const spd = Math.hypot(craftVel.x, craftVel.y);
      const fwdX = spd > 5 ? craftVel.x / spd : 1;
      const fwdY = spd > 5 ? craftVel.y / spd : 0;
      const rightX = -fwdY;
      const rightY = fwdX;

      const spawnDist = 66 + Math.random() * 14;
      const sideOffset = (Math.random() - 0.5) * 22;
      const sx = craftPos.x + fwdX * spawnDist + rightX * sideOffset;
      const sy = craftPos.y + fwdY * spawnDist + rightY * sideOffset;

      // Aim across the craft's path with slight scatter so some threaten direct hits and others graze wide scoops
      const aimOff = (Math.random() - 0.5) * 5.2;
      const tx = craftPos.x + rightX * aimOff;
      const ty = craftPos.y + rightY * aimOff;
      const dx = tx - sx;
      const dy = ty - sy;
      const dLen = Math.max(1, Math.hypot(dx, dy));
      const closingSpeed = 52 + hazard * 24 + Math.random() * 16;

      this.debris.push({
        id: `haz_${Date.now()}_${Math.random()}`,
        tier: 'small',
        shellId: activeShell.id,
        x: sx,
        y: sy,
        vx: craftVel.x + (dx / dLen) * closingSpeed,
        vy: craftVel.y + (dy / dLen) * closingSpeed,
        angle: Math.random() * Math.PI * 2,
        omega: (Math.random() - 0.5) * 14,
        mass: 2.2 + hazard * 1.8,
        radius: 0.34,
        material: `${activeShell.code} hypervelocity shard`,
        color: '#ff5c6c',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      });
    }
  }

  private updateMicroDustFlux(dt: number, alt: number, craftVel: { x: number; y: number }): void {
    const cfg = this.scaleCfg;
    if (!this.launched || alt < cfg.atmosphereHeight * 0.92) {
      this.currentDustDensity = 0;
      this.effectiveCaptureSpan = 0;
      return;
    }

    // Determine ambient untracked <1cm particulate dust density at current orbital altitude
    let density = 0.25; // faint background orbital dust between bands
    let bountyMul = 1.0;
    const bandFringe = Math.max(25, cfg.planetRadius * 0.015);
    for (const s of cfg.shells) {
      if (alt >= s.minAlt - bandFringe && alt <= s.maxAlt + bandFringe) {
        const inside = alt >= s.minAlt && alt <= s.maxAlt;
        const dVal = inside ? s.dustDensity : s.dustDensity * 0.55;
        if (dVal > density) {
          density = dVal;
          bountyMul = s.bountyMultiplier;
        }
      }
    }
    this.currentDustDensity = density;

    const speed = Math.hypot(craftVel.x, craftVel.y);
    if (speed < 8) {
      this.effectiveCaptureSpan = 0;
      return;
    }

    // Transform craft velocity direction into craft-local coordinates to compute exact projected capture width
    const craftAngle = this.craftBody.getAngle();
    const cosA = Math.cos(-craftAngle);
    const sinA = Math.sin(-craftAngle);
    const vxNorm = craftVel.x / speed;
    const vyNorm = craftVel.y / speed;
    const flowLocalX = vxNorm * cosA - vyNorm * sinA;
    const flowLocalY = vxNorm * sinA + vyNorm * cosA;

    const candidates: { meta: CraftFixtureMeta; weight: number; materialMul: number }[] = [];
    let totalSpan = 0;
    let totalCap = 0;

    for (const item of this.fixtures) {
      const m = item.meta;
      if (m.broken || !m.material) continue;
      const matSpec = PANEL_MATERIALS[m.material];
      if (!matSpec || matSpec.captureKind !== 'embed') continue;

      totalCap += m.maxDust;
      // Saturated fixture can't absorb additional micro-dust
      if (m.dustCount >= m.maxDust) continue;

      let projSpan = 0;
      if (m.kind === 'panel' && m.a && m.b) {
        const dx = m.b.x - m.a.x;
        const dy = m.b.y - m.a.y;
        // Cross product magnitude gives exact width perpendicular to orbital airflow!
        projSpan = Math.abs(dx * flowLocalY - dy * flowLocalX);
      } else {
        // Rectangular capture pad (cork_bumper / aerogel_block) projected onto airflow normal
        const c = Math.cos(m.rotation);
        const s = Math.sin(m.rotation);
        const wCross = Math.abs(m.w * (c * flowLocalY - s * flowLocalX));
        const hCross = Math.abs(m.h * (-s * flowLocalY - c * flowLocalX));
        projSpan = wCross + hCross * 0.55;
      }

      if (projSpan > 0.08) {
        const materialMul = m.material === 'aerogel' ? 1.55 : 1.0;
        totalSpan += projSpan;
        candidates.push({ meta: m, weight: projSpan * materialMul, materialMul });
      }
    }

    this.effectiveCaptureSpan = totalSpan;
    this.maxDustCapacity = totalCap;
    if (candidates.length === 0 || this.dustCaptured >= totalCap) return;

    const rawWeightedSpan = candidates.reduce((acc, c) => acc + c.weight, 0);
    // Wake/self-shielding diminishing return past 6m prevents infinite mega-wing farming exploits
    const effectiveWeightedSpan =
      rawWeightedSpan <= 6.0 ? rawWeightedSpan : 6.0 + Math.sqrt((rawWeightedSpan - 6.0) * 5.0);
    const speedFactor = Math.min(1.5, speed / Math.max(20, this.targetOrbitalSpeed));
    const grainsPerSec = density * effectiveWeightedSpan * speedFactor * 0.19;
    this.dustAccumulator += grainsPerSec * dt;

    const erodedUids: string[] = [];

    while (this.dustAccumulator >= 1) {
      this.dustAccumulator -= 1;
      const available = candidates.filter((c) => !c.meta.broken && c.meta.hp > 0 && c.meta.dustCount < c.meta.maxDust);
      if (available.length === 0) break;

      const availWeight = available.reduce((acc, c) => acc + c.weight, 0);
      let roll = Math.random() * availWeight;
      let picked = available[0];
      for (const c of available) {
        roll -= c.weight;
        if (roll <= 0) {
          picked = c;
          break;
        }
      }

      const grainVal = 1.95 * bountyMul * (picked.meta.material === 'aerogel' ? 1.25 : 1.0);
      this.dustCaptured += 1;
      this.dustSalvageValue += grainVal;
      this.cargoMass += 0.04;
      sfx.playDustTick();

      picked.meta.dustCount += 1;
      picked.meta.dustValue += grainVal;
      picked.meta.storedCargoMass += 0.04;

      // Real particulate abrasion wear on cork (Reinforced Cork tech & Forgiveness Tolerance slow wear!)
      const tol = this.acc.physicsTolerance;
      const wearPerGrain =
        picked.meta.material === 'aerogel' ? 0.45 / tol : (1.45 * this.passives.corkWearMul) / tol;
      picked.meta.hp -= wearPerGrain;
      if (picked.meta.hp <= 0) {
        erodedUids.push(picked.meta.uid);
        continue;
      }

      // Pick a visual spot directly on that cork/aerogel fixture
      let lx = picked.meta.cx;
      let ly = picked.meta.cy;
      if (picked.meta.kind === 'panel' && picked.meta.a && picked.meta.b) {
        const t = 0.08 + Math.random() * 0.84;
        const jitter = (Math.random() - 0.5) * (picked.meta.thickness ?? 0.22) * 0.65;
        const dx = picked.meta.b.x - picked.meta.a.x;
        const dy = picked.meta.b.y - picked.meta.a.y;
        const len = Math.max(0.1, Math.hypot(dx, dy));
        lx = picked.meta.a.x + dx * t + (-dy / len) * jitter;
        ly = picked.meta.a.y + dy * t + (dx / len) * jitter;
      } else {
        const rx = (Math.random() - 0.5) * picked.meta.w * 0.84;
        const ry = (Math.random() - 0.5) * picked.meta.h * 0.72;
        const c = Math.cos(picked.meta.rotation);
        const s = Math.sin(picked.meta.rotation);
        lx = picked.meta.cx + rx * c - ry * s;
        ly = picked.meta.cy + rx * s + ry * c;
      }

      if (this.embeddedSpecks.length < 150) {
        this.embeddedSpecks.push({
          fixtureUid: picked.meta.uid,
          lx,
          ly,
          size: 0.055 + Math.random() * 0.035,
          color: picked.meta.material === 'aerogel' ? '#7ee8ff' : '#ffd88a',
          tier: 'micro',
          mass: 0.04,
          value: 0, // value tracked accurately per-fixture in meta.dustValue
        });
      }

      // Subtle glint spark right on the cork pad
      const wLoc = this.craftBody.getWorldPoint(planck.Vec2(lx, ly));
      this.sparks.push({
        x: this.originX + wLoc.x,
        y: this.originY + wLoc.y,
        vx: craftVel.x * 0.85 + (Math.random() - 0.5) * 8,
        vy: craftVel.y * 0.85 + (Math.random() - 0.5) * 8,
        life: 0.18,
        maxLife: 0.18,
        color: picked.meta.material === 'aerogel' ? '#6ce8ff' : '#f5b942',
        size: 1.6,
      });
    }

    for (const uid of erodedUids) {
      this.severFixtureByUid(uid, 'cork abrasion wear');
    }
  }

  /**
   * Optional Accessibility Assists during flight:
   * - Auto-Slow (0.5x for 3s, zero camera zoom) on ★ Relic or Conjunction approach
   * - Auto-Sail / Auto-Net on urgent Conjunctions or tumbling ★ Relics inside range
   * - Low-Fuel visual audio cue caption
   */
  private updateFlightAccessibilityAssists(craftPos: { x: number; y: number }): void {
    if (!this.launched || this.finished) return;
    const acc = this.acc;

    // Low-fuel caption chime (once per flight)
    if (!this.lowFuelCueFired && this.maxFuel > 0 && this.fuel / this.maxFuel < 0.15) {
      this.lowFuelCueFired = true;
      this.pushAudioCue('⛽', 'LOW PROPELLANT (<15%)', 'warn');
    }

    const conj = this.activeConjunction;
    for (const d of this.debris) {
      if (d.removed) continue;
      const isConj = Boolean(conj && (d.id === conj.debrisIdA || d.id === conj.debrisIdB));
      const isCuratedRelic = Boolean(
        d.catalog && (d.catalog.origin === 'historical' || d.catalog.origin === 'comical')
      );
      if (!isConj && !isCuratedRelic) continue;

      const dist = Math.hypot(d.x - craftPos.x, d.y - craftPos.y);

      // 1. Auto-Slow on ★ Relic or Conjunction approach (once per object per flight)
      if (acc.autoSlowOnRelic && dist <= 62 && !this.autoSlowSeenIds.has(d.id)) {
        this.autoSlowSeenIds.add(d.id);
        this.autoSlowRemainingSec = 3.0;
        this.autoSlowReason = isConj
          ? 'CONJUNCTION APPROACH'
          : `★ ${d.catalog?.catalogId ?? 'RELIC'} NEARBY`;
        this.pushAudioCue('★', `${this.autoSlowReason} · 0.5× AUTO-SLOW`, 'rare');
      }

      // 2. Auto-Deploy Tactical Drag-Sail / Capture Net directly onto the triggering target
      if (acc.autoDeployTactical) {
        if (isConj && !d.dragSailDeployed && this.dragSailCharges > 0 && dist <= 40) {
          this.deployDragSail(d);
        } else if (
          (isConj || (isCuratedRelic && Math.abs(d.omega) > 0.8)) &&
          !d.netted &&
          !d.dragSailDeployed &&
          this.netCharges > 0 &&
          dist <= 45
        ) {
          this.deployCaptureNet(d);
        }
      }
    }
  }

  /**
   * Tier-1 Mechanical Cable Harpoon / Tether Winch:
   * Fires a steel claw along the aim vector (Manual [RMB]/[E] OR Auto-Grab Assist on manageable targets),
   * latches on impact, reels targets back under real spring-damper physics, and secures small items
   * directly into the craft's recovery bay once retracted!
   */
  private updateCableGrapple(
    dt: number,
    manualActive: boolean,
    autoGrabAllowed: boolean,
    mount: { x: number; y: number; range: number; maxTension: number },
    aimWorldX: number,
    aimWorldY: number,
    craftVel: { x: number; y: number }
  ): void {
    const mLocal = this.craftBody.getWorldPoint(planck.Vec2(mount.x, mount.y));
    const mWorldX = this.originX + mLocal.x;
    const mWorldY = this.originY + mLocal.y;

    if (!this.grappleState) {
      let launchAimX = aimWorldX;
      let launchAimY = aimWorldY;
      let isAutoShot = false;

      if (!manualActive) {
        if (!autoGrabAllowed) return;
        // Auto-Grab: scan for best manageable target smaller than the ship within winch range
        const hasClamp = this.hasOpenMagClampSlot();
        let bestTarget: LiveDebris | null = null;
        let bestScore = Infinity;
        for (const d of this.debris) {
          if (d.removed || d.dragSailDeployed) continue;
          if ((d.autoGrabIgnoreUntilSec ?? 0) > this.elapsedSec) continue;
          if (this.tractorTarget && d.id === this.tractorTarget.id) continue;
          if (this.isDebrisLargerThanShip(d)) continue;
          const smallOk = this.isSmallSecurableItem(d);
          if (!smallOk && !hasClamp) continue;
          const dist = Math.hypot(d.x - mWorldX, d.y - mWorldY);
          if (dist < 2.2 || dist > mount.range - 2) continue;
          const relSpd = Math.hypot(d.vx - craftVel.x, d.vy - craftVel.y);
          if (relSpd > 28) continue;
          const priorityBias = d.catalog ? -14 : d.tier === 'small' ? -5 : 0;
          const score = dist + priorityBias;
          if (score < bestScore) {
            bestScore = score;
            bestTarget = d;
          }
        }
        if (!bestTarget) return;
        // Lead target slightly for crisp automated harpoon catches
        const dist = Math.hypot(bestTarget.x - mWorldX, bestTarget.y - mWorldY);
        const tFlight = dist / 88;
        launchAimX = bestTarget.x + (bestTarget.vx - craftVel.x) * tFlight;
        launchAimY = bestTarget.y + (bestTarget.vy - craftVel.y) * tFlight;
        isAutoShot = true;
      }

      let dx = launchAimX - mWorldX;
      let dy = launchAimY - mWorldY;
      const len = Math.hypot(dx, dy);
      if (len < 0.05) {
        const a = this.craftBody.getAngle();
        dx = -Math.sin(a);
        dy = Math.cos(a);
      } else {
        dx /= len;
        dy /= len;
      }
      const launchSpeed = 88;
      this.grappleState = {
        phase: 'shooting',
        mountWorldX: mWorldX,
        mountWorldY: mWorldY,
        headX: mWorldX + dx * 1.4,
        headY: mWorldY + dy * 1.4,
        headVx: craftVel.x + dx * launchSpeed,
        headVy: craftVel.y + dy * launchSpeed,
        cableLength: 1.4,
        maxRange: mount.range,
        maxTension: mount.maxTension,
        tensionRatio: 0,
        target: null,
        autoGrab: isAutoShot,
      };
      sfx.playMetalClank(false);
      this.spawnSparkBurst(mWorldX + dx * 1.2, mWorldY + dy * 1.2, '#e2effc', 4);
      return;
    }

    const g = this.grappleState;
    g.mountWorldX = mWorldX;
    g.mountWorldY = mWorldY;
    // Manual hold smoothly takes over an active auto-grab tether
    if (manualActive) g.autoGrab = false;
    const active = manualActive || (Boolean(g.autoGrab) && autoGrabAllowed);

    if (g.phase === 'shooting') {
      g.headX += g.headVx * dt;
      g.headY += g.headVy * dt;
      const distFromMount = Math.hypot(g.headX - mWorldX, g.headY - mWorldY);
      g.cableLength = distFromMount;

      // Check for claw impact with any debris object (auto-grab skips items larger than the ship!)
      let hitTarget: LiveDebris | null = null;
      let bestScore = Infinity;
      for (const d of this.debris) {
        if (d.removed) continue;
        if (g.autoGrab && this.isDebrisLargerThanShip(d)) continue;
        const distHead = Math.hypot(d.x - g.headX, d.y - g.headY);
        const catchRadius = d.radius + 3.1;
        if (distHead <= catchRadius) {
          const priorityBias = d.catalog || d.tier === 'player' ? -1.8 : d.tier === 'medium' ? -0.9 : 0;
          const score = distHead + priorityBias;
          if (score < bestScore) {
            bestScore = score;
            hitTarget = d;
          }
        }
      }

      if (hitTarget) {
        g.phase = 'latched';
        g.target = hitTarget;
        g.headX = hitTarget.x;
        g.headY = hitTarget.y;
        g.cableLength = Math.max(2.2, Math.hypot(hitTarget.x - mWorldX, hitTarget.y - mWorldY));
        g.tensionRatio = 0.14;
        this.grappleCatches += 1;
        sfx.playMagLatch();
        this.spawnSparkBurst(hitTarget.x, hitTarget.y, '#7ce8ff', 8);
        if (!g.autoGrab) {
          this.pushToast(
            `Harpoon latched onto ${hitTarget.catalog?.catalogId ?? hitTarget.material} — reeling in!`,
            'good'
          );
        }
        return;
      }

      if (!active || distFromMount >= g.maxRange) {
        g.phase = 'retracting';
      }
      return;
    }

    if (g.phase === 'latched') {
      const t = g.target;
      if (!active || !t || t.removed) {
        // Check if a released harpooned object was slung into atmospheric decay!
        if (t && !t.removed && !t.ejectedCreditGiven) {
          const perigeeAlt = this.computePerigeeAltitude(t.x, t.y, t.vx, t.vy);
          if (perigeeAlt < this.scaleCfg.atmosphereHeight * 0.78) {
            this.creditDeorbitedDebris(t);
            sfx.playEjectPing();
            this.pushToast(
              `Harpoon sling ejected ${t.catalog?.catalogId ?? t.material} into re-entry orbit!`,
              'good'
            );
          }
        }
        g.target = null;
        g.phase = 'retracting';
        g.tensionRatio = 0;
        return;
      }

      g.headX = t.x;
      g.headY = t.y;
      const dx = t.x - mWorldX;
      const dy = t.y - mWorldY;
      const actualDist = Math.hypot(dx, dy);
      const cWorld = this.getCraftWorldPos();
      const craftDist = Math.hypot(t.x - cWorld.x, t.y - cWorld.y);

      // Once a small item (or compact relic) is reeled all the way back to the winch/hull, SECURE it cleanly!
      if (
        this.isSmallSecurableItem(t) &&
        (actualDist <= 3.6 || craftDist <= this.getCraftSpanRadius() + 1.0)
      ) {
        this.secureSmallDebris(t);
        g.target = null;
        this.grappleState = null;
        return;
      }

      // Steadily reel winch cable inward (auto-grab modulates reel speed gently under load to avoid accidental snaps)
      const reelSpeed = g.autoGrab && g.tensionRatio > 0.62 ? 4.5 : 13.5; // m/s
      g.cableLength = Math.max(1.8, g.cableLength - reelSpeed * dt);

      if (actualDist > g.cableLength && actualDist > 0.15) {
        // Unit vector pulling target toward the ship's winch mount
        const nx = -dx / actualDist;
        const ny = -dy / actualDist;
        const rvx = t.vx - craftVel.x;
        const rvy = t.vy - craftVel.y;
        // Positive separating speed when target is moving away from winch
        const sepSpeed = -(rvx * nx + rvy * ny);
        const stretch = actualDist - g.cableLength;
        const springK = 220;
        const dampC = 44;
        const tension = Math.max(0, stretch * springK + Math.max(0, sepSpeed) * dampC);
        g.tensionRatio = tension / Math.max(100, g.maxTension);
        if (g.tensionRatio > 0.55) {
          sfx.playCableCreak(g.tensionRatio);
        }

        // Snap the steel tether if strain exceeds rated limit or range is violently overrun!
        if (g.tensionRatio > 1.0 || actualDist > g.maxRange + 10) {
          sfx.playMetalClank(true);
          this.spawnSparkBurst((mWorldX + t.x) * 0.5, (mWorldY + t.y) * 0.5, '#ff6b78', 12);
          this.pushToast(
            `⚠ HARPOON CABLE SNAPPED under excessive tension on ${t.catalog?.catalogId ?? t.material}!`,
            'bad'
          );
          g.target = null;
          g.phase = 'retracting';
          g.tensionRatio = 0;
          return;
        }

        const pullF = Math.min(tension, g.maxTension);
        // Add gentle transverse damping on light securable items so they reel cleanly into the winch bay
        const smallDamp = this.isSmallSecurableItem(t) ? t.mass * 2.4 : 0;
        const fx = nx * pullF - rvx * smallDamp;
        const fy = ny * pullF - rvy * smallDamp;
        if (t.body) {
          t.body.applyForceToCenter(planck.Vec2(fx, fy), true);
        } else {
          const invM = 1 / Math.max(1, t.mass);
          t.vx += fx * invM * dt;
          t.vy += fy * invM * dt;
        }
        // Newton's 3rd Law: equal & opposite pull + torque applied right at the winch mount!
        this.craftBody.applyForce(planck.Vec2(-nx * pullF * 0.8, -ny * pullF * 0.8), mLocal, true);
      } else {
        g.tensionRatio = Math.max(0.05, g.tensionRatio - dt * 2.5);
      }
      return;
    }

    // 'retracting' phase: rapidly zip empty claw back into the winch drum
    const rx = mWorldX - g.headX;
    const ry = mWorldY - g.headY;
    const rDist = Math.hypot(rx, ry);
    if (rDist <= 2.4) {
      this.grappleState = null;
      return;
    }
    const retractSpeed = 115;
    g.headX += (craftVel.x + (rx / rDist) * retractSpeed) * dt;
    g.headY += (craftVel.y + (ry / rDist) * retractSpeed) * dt;
    g.cableLength = Math.max(0, rDist - retractSpeed * dt);
    g.tensionRatio = 0;
  }

  /**
   * Tier-3 Zero-Ammo Laser Ablation Nudger:
   * Fires a continuous focused optical beam (Manual [LMB] OR automatic defense on threats):
   * - Vaporizes micro/small debris cleanly with zero projectile ammo
   * - Applies steady retrograde thermal ablation delta-v to medium/catalog derelicts to nudge them into re-entry!
   */
  private updateLaserNudger(
    dt: number,
    input: FlightInput,
    mount: { x: number; y: number; range: number },
    craftPos: { x: number; y: number },
    craftVel: { x: number; y: number }
  ): void {
    const mLocal = this.craftBody.getWorldPoint(planck.Vec2(mount.x, mount.y));
    const mWX = this.originX + mLocal.x;
    const mWY = this.originY + mLocal.y;
    const maxRange = mount.range;

    let hitTarget: LiveDebris | null = null;
    let endX = mWX;
    let endY = mWY;

    if (input.fireGun) {
      let dx = input.aimWorldX - mWX;
      let dy = input.aimWorldY - mWY;
      const len = Math.hypot(dx, dy);
      if (len < 0.05) {
        const a = this.craftBody.getAngle();
        dx = -Math.sin(a);
        dy = Math.cos(a);
      } else {
        dx /= len;
        dy /= len;
      }
      endX = mWX + dx * maxRange;
      endY = mWY + dy * maxRange;

      // Find closest debris intersecting the laser ray within range
      let bestAlong = maxRange + 1;
      for (const d of this.debris) {
        if (d.removed) continue;
        const rx = d.x - mWX;
        const ry = d.y - mWY;
        const along = rx * dx + ry * dy;
        if (along < 1.2 || along > maxRange) continue;
        const perp = Math.abs(rx * dy - ry * dx);
        if (perp <= d.radius + 2.4 && along < bestAlong) {
          bestAlong = along;
          hitTarget = d;
        }
      }
    } else if (this.autoDefenseEnabled && this.launched) {
      // Automatically intercept incoming hypervelocity micro/small hazards within laser range
      let bestDist = maxRange + 1;
      for (const d of this.debris) {
        if (d.removed) continue;
        if (d.hazardBehavior === 'volatile_tank') continue; // Auto-PD never shoots pressurized tanks!
        if (this.tractorTarget && d.id === this.tractorTarget.id) continue;
        if (this.grappleState?.target && d.id === this.grappleState.target.id) continue;
        const rx = d.x - craftPos.x;
        const ry = d.y - craftPos.y;
        const dist = Math.hypot(rx, ry);
        if (dist < 2.5 || dist > maxRange) continue;
        const rvx = d.vx - craftVel.x;
        const rvy = d.vy - craftVel.y;
        const relSpd = Math.hypot(rvx, rvy);
        if (relSpd < 14) continue;
        const dot = rx * rvx + ry * rvy;
        if (dot >= 0) continue; // moving away
        if (dist < bestDist) {
          bestDist = dist;
          hitTarget = d;
        }
      }
      if (!hitTarget) return;
    } else {
      return;
    }

    if (hitTarget) {
      endX = hitTarget.x;
      endY = hitTarget.y;
    }

    this.laserBeam = {
      fromX: mWX,
      fromY: mWY,
      toX: endX,
      toY: endY,
      hitting: Boolean(hitTarget),
      targetName: hitTarget ? (hitTarget.catalog?.catalogId ?? hitTarget.material) : undefined,
    };

    if (!hitTarget) return;

    if (hitTarget.tier === 'micro' || hitTarget.tier === 'small') {
      hitTarget.laserHeat = (hitTarget.laserHeat ?? 0) + dt;
      const vaporTime = hitTarget.tier === 'micro' ? 0.07 : 0.16;
      if (Math.random() < 0.65) {
        this.sparks.push({
          x: hitTarget.x,
          y: hitTarget.y,
          vx: hitTarget.vx + (Math.random() - 0.5) * 18,
          vy: hitTarget.vy + (Math.random() - 0.5) * 18,
          life: 0.18,
          maxLife: 0.18,
          color: '#c084fc',
          size: 2.0,
        });
      }
      if (hitTarget.laserHeat >= vaporTime) {
        hitTarget.removed = true;
        if (hitTarget.body) {
          this.world.destroyBody(hitTarget.body);
          hitTarget.body = null;
        }
        const shell = this.scaleCfg.shells.find((s) => s.id === hitTarget.shellId);
        const mult = shell?.bountyMultiplier ?? 1;
        this.debrisVaporized += 1;
        this.liveBountyEarned += Math.round((hitTarget.tier === 'small' ? 32 : 14) * mult);
        this.addRingCleanup(hitTarget.shellId, hitTarget.tier === 'small' ? 1.1 : 0.45);
        this.spawnSparkBurst(hitTarget.x, hitTarget.y, '#d8b4fe', 9);
      }
      return;
    }

    // Volatile Pressurized Hydrazine Tank: laser heating causes violent detonation!
    if (hitTarget.hazardBehavior === 'volatile_tank') {
      hitTarget.laserHeat = (hitTarget.laserHeat ?? 0) + dt;
      this.spawnSparkBurst(hitTarget.x, hitTarget.y, '#ff9f43', 3);
      if (hitTarget.laserHeat >= 0.14) {
        this.detonateVolatileTank(hitTarget, 'laser ablation ignition');
      }
      return;
    }

    // Medium / Catalog / Player derelicts: steady retrograde thermal ablation impulse!
    const spd = Math.hypot(hitTarget.vx, hitTarget.vy);
    if (spd > 1.0) {
      const retroX = -hitTarget.vx / spd;
      const retroY = -hitTarget.vy / spd;
      const ablationForce = 420; // N optical ablation plasma jet push
      if (hitTarget.body) {
        hitTarget.body.applyForceToCenter(planck.Vec2(retroX * ablationForce, retroY * ablationForce), true);
      } else {
        const accel = ablationForce / Math.max(8, hitTarget.mass);
        hitTarget.vx += retroX * accel * dt;
        hitTarget.vy += retroY * accel * dt;
      }

      if (Math.random() < 0.55) {
        this.sparks.push({
          x: hitTarget.x,
          y: hitTarget.y,
          vx: hitTarget.vx - retroX * 22 + (Math.random() - 0.5) * 8,
          vy: hitTarget.vy - retroY * 22 + (Math.random() - 0.5) * 8,
          life: 0.22,
          maxLife: 0.22,
          color: '#e879f9',
          size: 2.1,
        });
      }

      if (!hitTarget.ejectedCreditGiven) {
        const perigeeAlt = this.computePerigeeAltitude(hitTarget.x, hitTarget.y, hitTarget.vx, hitTarget.vy);
        if (perigeeAlt < this.scaleCfg.atmosphereHeight * 0.78) {
          this.creditDeorbitedDebris(hitTarget);
          sfx.playEjectPing();
          this.pushToast(
            `Laser ablation nudged ${hitTarget.catalog?.catalogId ?? hitTarget.material} into re-entry!`,
            'good'
          );
        }
      }
    }
  }

  private runAutoPointDefense(
    mount: { x: number; y: number; range: number; cooldown: number },
    craftPos: { x: number; y: number },
    craftVel: { x: number; y: number }
  ): void {
    const mountLocal = this.craftBody.getWorldPoint(planck.Vec2(mount.x, mount.y));
    const mountWX = this.originX + mountLocal.x;
    const mountWY = this.originY + mountLocal.y;
    const maxPdRange = mount.range;
    const muzzleSpeed = 175 * Math.sqrt(this.propulsionScale.ispMul);

    // Estimate craft bounding danger radius so wide scoops are also protected
    let craftDangerR = 4.2;
    for (const f of this.fixtures) {
      if (f.meta.broken) continue;
      const rExt = Math.hypot(f.meta.cx, f.meta.cy) + Math.max(f.meta.w, f.meta.h) * 0.5;
      if (rExt > craftDangerR) craftDangerR = rExt;
    }

    let bestThreat: LiveDebris | null = null;
    let bestTca = Infinity;

    for (const d of this.debris) {
      if (d.removed || !d.body) continue;
      // Don't shoot debris we are actively pulling with the tractor beam or cable harpoon!
      if (this.tractorTarget && d.id === this.tractorTarget.id) continue;
      if (this.grappleState?.target && d.id === this.grappleState.target.id) continue;

      const rx = d.x - craftPos.x;
      const ry = d.y - craftPos.y;
      const dist = Math.hypot(rx, ry);
      if (dist < 2.2 || dist > maxPdRange) continue;

      const rvx = d.vx - craftVel.x;
      const rvy = d.vy - craftVel.y;
      const relSpeedSq = rvx * rvx + rvy * rvy;
      const relSpeed = Math.sqrt(relSpeedSq);
      // Only engage genuinely fast / hazardous incoming objects (let slow friendly scrap reach cork/scoop!)
      if (relSpeed < 16) continue;

      const dot = rx * rvx + ry * rvy;
      if (dot >= 0) continue; // moving away, not closing

      const tCpa = -dot / relSpeedSq;
      if (tCpa < 0.04 || tCpa > 2.4) continue;

      const missX = rx + rvx * tCpa;
      const missY = ry + rvy * tCpa;
      const missDist = Math.hypot(missX, missY);
      if (missDist > craftDangerR + d.radius + 3.0) continue;

      if (tCpa < bestTca) {
        bestTca = tCpa;
        bestThreat = d;
      }
    }

    if (!bestThreat) return;

    this.pdTarget = bestThreat;
    this.pdMountWorld = { x: mountWX, y: mountWY };

    if (this.gunCooldown <= 0) {
      // Ballistic linear lead prediction for intercept
      const distMount = Math.hypot(bestThreat.x - mountWX, bestThreat.y - mountWY);
      const tFlight = distMount / Math.max(40, muzzleSpeed);
      const leadX = bestThreat.x + (bestThreat.vx - craftVel.x) * tFlight;
      const leadY = bestThreat.y + (bestThreat.vy - craftVel.y) * tFlight;
      this.fireKineticCannon(mount, leadX, leadY);
    }
  }

  private fireKineticCannon(
    mount: { x: number; y: number; cooldown?: number },
    aimWorldX: number,
    aimWorldY: number
  ): void {
    this.ammo -= 1;
    this.gunCooldown = mount.cooldown ?? 0.16;
    sfx.playCannon();

    const mountLocal = this.craftBody.getWorldPoint(planck.Vec2(mount.x, mount.y));
    const mountWorldX = this.originX + mountLocal.x;
    const mountWorldY = this.originY + mountLocal.y;

    let dx = aimWorldX - mountWorldX;
    let dy = aimWorldY - mountWorldY;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) {
      const a = this.craftBody.getAngle();
      dx = -Math.sin(a);
      dy = Math.cos(a);
    } else {
      dx /= len;
      dy /= len;
    }

    const muzzleSpeed = 175 * Math.sqrt(this.propulsionScale.ispMul);
    const pelletMass = 0.35;
    const craftVel = this.craftBody.getLinearVelocity();

    const bBody = this.world.createDynamicBody({
      position: planck.Vec2(mountLocal.x + dx * 1.1, mountLocal.y + dy * 1.1),
      linearVelocity: planck.Vec2(craftVel.x + dx * muzzleSpeed, craftVel.y + dy * muzzleSpeed),
      bullet: true,
      fixedRotation: true,
    });
    const fix = bBody.createFixture(planck.Circle(0.15), {
      density: pelletMass / (Math.PI * 0.15 * 0.15),
      restitution: 0.2,
    });
    const bulletObj: LiveBullet = {
      id: this.nextBulletId++,
      body: bBody,
      ttl: 1.5,
      mass: pelletMass,
    };
    fix.setUserData({ kind: 'bullet', bullet: bulletObj });
    this.bullets.push(bulletObj);

    // Real conservation of momentum: recoil impulse applied right at the gun mount!
    const recoilJ = planck.Vec2(-dx * pelletMass * muzzleSpeed * 2.2, -dy * pelletMass * muzzleSpeed * 2.2);
    this.craftBody.applyLinearImpulse(recoilJ, mountLocal, true);

    // Muzzle flash sparks
    for (let i = 0; i < 4; i++) {
      this.sparks.push({
        x: mountWorldX + dx * 1.0,
        y: mountWorldY + dy * 1.0,
        vx: craftVel.x + dx * (30 + Math.random() * 35) + (Math.random() - 0.5) * 14,
        vy: craftVel.y + dy * (30 + Math.random() * 35) + (Math.random() - 0.5) * 14,
        life: 0.16,
        maxLife: 0.16,
        color: '#ffdf7a',
        size: 2.0,
      });
    }
  }

  private updateDebrisBubbleAndGravity(dt: number, craftPos: { x: number; y: number }): void {
    const promoteDist = 140;
    const demoteDist = 195;
    const burnAlt = this.scaleCfg.atmosphereHeight * 0.55;
    const R = this.scaleCfg.planetRadius;

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      if (d.removed) {
        if (d.body) {
          this.world.destroyBody(d.body);
          d.body = null;
        }
        this.debris.splice(i, 1);
        continue;
      }

      if (d.body) {
        const bp = d.body.getPosition();
        const bv = d.body.getLinearVelocity();
        d.x = this.originX + bp.x;
        d.y = this.originY + bp.y;
        d.vx = bv.x;
        d.vy = bv.y;
        d.angle = d.body.getAngle();
        d.omega = d.body.getAngularVelocity();
      }

      const r = Math.hypot(d.x, d.y);
      const alt = r - R;

      // Burn up in lower atmosphere (forced re-entry)!
      if (alt < burnAlt) {
        const distCraft = Math.hypot(d.x - craftPos.x, d.y - craftPos.y);
        // If NOT riding safely inside/right next to the player's craft, it burns up as de-orbited!
        if (distCraft > 9) {
          if (!d.ejectedCreditGiven) {
            this.creditDeorbitedDebris(d, 'deorbited');
            if (d.catalog) {
              this.pushToast(
                `${d.catalog.catalogId} (${d.catalog.name}) burned up on re-entry! Discovery logged + bounty paid.`,
                'good'
              );
            }
          }
          d.removed = true;
          continue;
        }
      }

      // Forced orbital exit (boosted above escape velocity or flung past outer graveyard)!
      const outerBoundaryAlt = this.scaleCfg.shells[this.scaleCfg.shells.length - 1].maxAlt;
      if (!d.ejectedCreditGiven && this.isEscapeTrajectory(d.x, d.y, d.vx, d.vy)) {
        const radialVel = (d.x * d.vx + d.y * d.vy) / Math.max(1, r);
        if (radialVel > 4 || alt > outerBoundaryAlt * 1.15) {
          this.creditDeorbitedDebris(d, 'exited');
          sfx.playEjectPing();
          if (d.catalog) {
            this.pushToast(
              `${d.catalog.catalogId} (${d.catalog.name}) forced out of orbit! Bounty paid + Discovery logged.`,
              'good'
            );
          }
        }
      }
      if (alt > outerBoundaryAlt * 1.85 && this.isEscapeTrajectory(d.x, d.y, d.vx, d.vy)) {
        d.removed = true;
        continue;
      }

      const ux = d.x / Math.max(1, r);
      const uy = d.y / Math.max(1, r);
      const g = this.mu / (r * r);
      const dist = Math.hypot(d.x - craftPos.x, d.y - craftPos.y);

      if (!d.body && dist < promoteDist) {
        // Promote into active Box2D rigid body!
        const loc = this.toLocal(d.x, d.y);
        const body = this.world.createDynamicBody({
          position: planck.Vec2(loc.x, loc.y),
          angle: d.angle,
          linearVelocity: planck.Vec2(d.vx, d.vy),
          angularVelocity: d.omega,
          bullet: d.tier === 'micro' || d.tier === 'small',
          linearDamping: 0,
          angularDamping: 0.05,
        });
        const area = Math.max(0.06, Math.PI * d.radius * d.radius);
        const shape =
          d.tier === 'catalog' || d.tier === 'medium'
            ? planck.Box(d.radius * 0.9, d.radius * 0.72)
            : planck.Circle(d.radius);
        const fix = body.createFixture(shape, {
          density: d.mass / area,
          friction: 0.55,
          restitution: 0.25,
        });
        fix.setUserData({ kind: 'debris', debris: d });
        d.body = body;
      } else if (d.body && dist > demoteDist) {
        // Demote back to lightweight float64 orbital body
        this.world.destroyBody(d.body);
        d.body = null;
      }

      if (d.body) {
        const bm = d.body.getMass();
        d.body.applyForceToCenter(planck.Vec2(-ux * g * bm, -uy * g * bm), true);
        // Deployed Drag-Sail applies continuous retrograde braking!
        if (d.dragSailDeployed) {
          const spd = Math.hypot(d.vx, d.vy);
          if (spd > 5) {
            const brakeF = bm * 4.5;
            d.body.applyForceToCenter(planck.Vec2(-(d.vx / spd) * brakeF, -(d.vy / spd) * brakeF), true);
          }
        }
      } else {
        // Lightweight symplectic Euler in float64
        d.vx -= ux * g * dt;
        d.vy -= uy * g * dt;
        if (d.dragSailDeployed) {
          const spd = Math.hypot(d.vx, d.vy);
          if (spd > 5) {
            d.vx -= (d.vx / spd) * 4.5 * dt;
            d.vy -= (d.vy / spd) * 4.5 * dt;
          }
        }
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.angle += d.omega * dt;
      }
    }
  }

  private updateMagClamps(): void {
    // Collect open docking slots across all intact Mag-Lock Clamps / Dual Mag-Dock Racks
    const openSlots: {
      fixtureUid: string;
      slotIndex: number;
      lx: number;
      ly: number;
      wx: number;
      wy: number;
      reach: number;
      rot: number;
    }[] = [];

    for (const f of this.fixtures) {
      if (f.meta.broken || f.meta.kind !== 'part' || !f.meta.defId) continue;
      const cap = PARTS[f.meta.defId]?.magClampCapacity ?? 0;
      if (cap <= 0) continue;

      const occupied = new Set(
        this.clampedObjects.filter((c) => c.fixtureUid === f.meta.uid).map((c) => c.slotIndex)
      );
      for (let slot = 0; slot < cap; slot++) {
        if (occupied.has(slot)) continue;
        // Compute local docking pocket offset right above the clamp jaws
        const localOffsetX = cap === 2 ? (slot === 0 ? -0.68 : 0.68) : 0;
        const localOffsetY = f.meta.h * 0.5 + 0.72;
        const c = Math.cos(f.meta.rotation);
        const s = Math.sin(f.meta.rotation);
        const lx = f.meta.cx + localOffsetX * c - localOffsetY * s;
        const ly = f.meta.cy + localOffsetX * s + localOffsetY * c;
        const wLocal = this.craftBody.getWorldPoint(planck.Vec2(lx, ly));
        openSlots.push({
          fixtureUid: f.meta.uid,
          slotIndex: slot,
          lx,
          ly,
          wx: this.originX + wLocal.x,
          wy: this.originY + wLocal.y,
          reach: Math.max(1.5, f.meta.w * 0.55),
          rot: f.meta.rotation,
        });
      }
    }

    if (openSlots.length === 0) return;

    for (const slot of openSlots) {
      for (const d of this.debris) {
        if (d.removed || d.dragSailDeployed) continue;
        if (d.tier !== 'catalog' && d.tier !== 'player' && d.tier !== 'medium') continue;

        const dist = Math.hypot(d.x - slot.wx, d.y - slot.wy);
        if (dist > slot.reach + d.radius + 0.85) continue;

        const wLocalSlot = this.craftBody.getWorldPoint(planck.Vec2(slot.lx, slot.ly));
        const vSlot = this.craftBody.getLinearVelocityFromWorldPoint(wLocalSlot);
        const relVx = d.vx - vSlot.x;
        const relVy = d.vy - vSlot.y;
        const relSpeed = Math.hypot(relVx, relVy);
        if (relSpeed > 30) continue; // too fast to safely clamp!

        // High-Spin Comms Array hazard: fast rotation deflects Mag-Lock clamps until stabilized with Capture Net [N]!
        if (d.hazardBehavior === 'high_spin' && !d.netted && Math.abs(d.omega) > 1.8) {
          if (this.elapsedSec >= (d.spinDeflectCooldownUntil ?? 0)) {
            d.spinDeflectCooldownUntil = this.elapsedSec + 1.1;
            const outDist = Math.max(0.5, dist);
            const ox = (d.x - slot.wx) / outDist;
            const oy = (d.y - slot.wy) / outDist;
            if (d.body) {
              d.body.applyLinearImpulse(planck.Vec2(ox * d.mass * 7.5, oy * d.mass * 7.5), d.body.getWorldCenter(), true);
            } else {
              d.vx += ox * 7.5;
              d.vy += oy * 7.5;
            }
            this.craftBody.applyLinearImpulse(planck.Vec2(-ox * 140, -oy * 140), wLocalSlot, true);
            sfx.playSpinDeflect();
            this.spawnSparkBurst((d.x + slot.wx) * 0.5, (d.y + slot.wy) * 0.5, '#ff85a2', 10);
            this.pushAudioCue('⟳', 'HIGH-SPIN DEFLECTED MAG-CLAMP — USE NET [N]', 'warn');
            this.pushToast(
              `⚠ HIGH-SPIN ARRAY (${Math.abs(d.omega).toFixed(1)} rad/s) deflected Mag-Lock! Stabilize with Capture Net [N] first!`,
              'warn'
            );
          }
          continue;
        }

        // CLUNK — AFFIX OBJECT DIRECTLY TO MAG-LOCK CLAMP!
        d.removed = true;
        if (this.tractorTarget && this.tractorTarget.id === d.id) {
          this.tractorTarget = null;
        }

        // Apply real capture momentum + torque impulse
        this.craftBody.applyLinearImpulse(
          planck.Vec2(d.mass * relVx * 0.85, d.mass * relVy * 0.85),
          wLocalSlot,
          true
        );

        const rColl = Math.max(0.4, d.radius * 0.72);
        const area = Math.PI * rColl * rColl;
        const attachedFix = this.craftBody.createFixture(
          planck.Circle(planck.Vec2(slot.lx, slot.ly), rColl),
          {
            density: d.mass / area,
            friction: 0.5,
            restitution: 0.2,
          }
        );
        attachedFix.setUserData({ kind: 'clamped', sourceId: d.id });

        this.clampedObjects.push({
          id: `clamp_${d.id}_${Date.now()}`,
          fixtureUid: slot.fixtureUid,
          slotIndex: slot.slotIndex,
          lx: slot.lx,
          ly: slot.ly,
          localAngle: d.angle - this.craftBody.getAngle(),
          radius: d.radius,
          mass: d.mass,
          tier: d.tier,
          material: d.material,
          color: d.color,
          catalog: d.catalog,
          sourceDebrisId: d.id,
          originMissionNumber: d.originMissionNumber,
          originHeadline: d.originHeadline,
          attachedFixture: attachedFix,
        });

        this.cargoMass += d.mass;
        this.syncCraftMass();
        sfx.playMagLatch();
        this.pushAudioCue('🧲', `MAG-LOCKED: ${d.catalog?.catalogId ?? d.material}`, 'rare');
        this.spawnSparkBurst(slot.wx, slot.wy, '#38d9f5', 14);
        this.pushToast(
          `MAG-LOCKED: ${d.catalog?.catalogId ?? d.material} (+${Math.round(d.mass)} kg) affixed! Press [J] to release.`,
          'rare'
        );
        break; // slot filled
      }
    }
  }

  private releaseSingleClampedObject(obj: ClampedObject, kickSpeed: number): LiveDebris | null {
    const idx = this.clampedObjects.findIndex((c) => c.id === obj.id);
    if (idx === -1) return null;
    this.clampedObjects.splice(idx, 1);

    this.craftBody.destroyFixture(obj.attachedFixture);
    this.cargoMass = Math.max(0, this.cargoMass - obj.mass);

    const wLocal = this.craftBody.getWorldPoint(planck.Vec2(obj.lx, obj.ly));
    const wVel = this.craftBody.getLinearVelocityFromWorldPoint(wLocal);
    const outAngle = Math.atan2(obj.ly, obj.lx) + this.craftBody.getAngle();
    const wx = this.originX + wLocal.x;
    const wy = this.originY + wLocal.y;

    const spawned: LiveDebris = {
      id: obj.sourceDebrisId,
      tier: obj.tier,
      shellId: this.flightPlan.targetShellId,
      x: wx + Math.cos(outAngle) * 1.1,
      y: wy + Math.sin(outAngle) * 1.1,
      vx: wVel.x + Math.cos(outAngle) * kickSpeed,
      vy: wVel.y + Math.sin(outAngle) * kickSpeed,
      angle: this.craftBody.getAngle() + obj.localAngle,
      omega: this.craftBody.getAngularVelocity() + (Math.random() - 0.5) * 1.8,
      mass: obj.mass,
      radius: obj.radius,
      material: obj.material,
      color: obj.color,
      catalog: obj.catalog,
      originMissionNumber: obj.originMissionNumber,
      originHeadline: obj.originHeadline,
      body: null,
      ejectedCreditGiven: false,
      autoGrabIgnoreUntilSec: this.elapsedSec + 5.0,
      removed: false,
    };
    this.debris.push(spawned);
    return spawned;
  }

  private processPendingCollisions(): void {
    // 1. Cork / Aerogel Embedding
    for (const emb of this.pendingEmbeds) {
      if (emb.debris.removed || emb.fixtureMeta.broken) continue;
      const isMarkedFleck = emb.debris.catalog?.catalogId === 'EDU-0002';
      if (!isMarkedFleck && emb.fixtureMeta.embedCount >= emb.fixtureMeta.maxEmbed) continue;

      emb.debris.removed = true;
      emb.fixtureMeta.embedCount += 1;
      if (emb.debris.catalog?.catalogId === 'EDU-0002') {
        this.paintFleckEmbedded = true;
        sfx.playEjectPing();
        this.pushAudioCue('★', 'Marked Paint Fleck Embedded in Cork!', 'rare');
        this.pushToast(
          '★ MARKED VANGUARD PAINT FLECK EMBEDDED IN CORK! Bring it home safely for the Museum!',
          'rare'
        );
      }
      // Noticeable cork wear per discrete micro/small impact
      const impactWear =
        emb.fixtureMeta.material === 'aerogel'
          ? emb.debris.tier === 'small' ? 5 : 1.5
          : emb.debris.tier === 'small' ? 16 : 5;
      emb.fixtureMeta.hp -= impactWear;

      // Apply exact inelastic momentum & torque impulse at impact point
      const worldLocalPt = this.craftBody.getWorldPoint(planck.Vec2(emb.hitLocalX, emb.hitLocalY));
      const jScale = Math.min(1, 0.85);
      this.craftBody.applyLinearImpulse(
        planck.Vec2(emb.debris.mass * emb.relVx * jScale, emb.debris.mass * emb.relVy * jScale),
        worldLocalPt,
        true
      );

      this.cargoMass += emb.debris.mass;
      emb.fixtureMeta.storedCargoMass += emb.debris.mass;
      if (emb.debris.tier === 'micro') {
        this.microCaptured += 1;
        emb.fixtureMeta.microCount += 1;
      } else {
        this.smallCaptured += 1;
        emb.fixtureMeta.smallCount += 1;
      }

      this.embeddedSpecks.push({
        fixtureUid: emb.fixtureMeta.uid,
        lx: emb.hitLocalX,
        ly: emb.hitLocalY,
        size: emb.debris.tier === 'small' ? 0.14 : 0.08,
        color: emb.debris.color,
        tier: emb.debris.tier === 'small' ? 'small' : 'micro',
        mass: emb.debris.mass,
        value: emb.debris.tier === 'small' ? 36 : 14,
      });

      if (emb.fixtureMeta.hp <= 0) {
        this.severFixtureByUid(emb.fixtureMeta.uid, 'cork saturation wear');
      }

      sfx.playCorkEmbed();
      this.sparks.push({
        x: this.originX + worldLocalPt.x,
        y: this.originY + worldLocalPt.y,
        vx: this.craftBody.getLinearVelocity().x + (Math.random() - 0.5) * 8,
        vy: this.craftBody.getLinearVelocity().y + (Math.random() - 0.5) * 8,
        life: 0.28,
        maxLife: 0.28,
        color: '#e3a857',
        size: 2.5,
      });
    }
    this.pendingEmbeds = [];

    // 2. Kinetic Cannon Hits (Mass-Ratio Impulse Physics!)
    for (const hit of this.pendingBulletHits) {
      const d = hit.debris;
      if (d.removed) continue;

      if (d.tier === 'micro') {
        d.removed = true;
        this.debrisVaporized += 1;
        this.liveBountyEarned += 15;
        sfx.playEjectPing();
        this.spawnSparkBurst(hit.hitWorldX, hit.hitWorldY, '#3ce396', 7);
        continue;
      }

      // Compute real momentum transfer Δv = (m_pellet * v_rel * transferFactor) / m_debris
      const impulseX = hit.bullet.mass * hit.relVx * 2.4;
      const impulseY = hit.bullet.mass * hit.relVy * 2.4;

      if (d.body) {
        d.body.applyLinearImpulse(planck.Vec2(impulseX, impulseY), d.body.getWorldCenter(), true);
        const nv = d.body.getLinearVelocity();
        d.vx = nv.x;
        d.vy = nv.y;
      } else {
        d.vx += impulseX / d.mass;
        d.vy += impulseY / d.mass;
      }

      if (d.hazardBehavior === 'volatile_tank') {
        this.detonateVolatileTank(d, 'kinetic cannon impact');
        continue;
      }

      if (d.tier === 'catalog' || d.tier === 'player') {
        // Large object — realistic tiny velocity bump, sparks off hull!
        sfx.playMetalClank(false);
        this.spawnSparkBurst(hit.hitWorldX, hit.hitWorldY, '#ff9b6a', 6);
        this.pushToast(
          `${d.catalog?.catalogId ?? 'Derelict'} too massive (${d.mass} kg) for kinetic gun — scoop or bump it!`,
          'warn'
        );
      } else {
        // Small / medium object: check if new perigee drops into atmospheric re-entry OR reaches orbital exit!
        const perigeeAlt = this.computePerigeeAltitude(d.x, d.y, d.vx, d.vy);
        if (perigeeAlt < this.scaleCfg.atmosphereHeight * 0.78 && !d.ejectedCreditGiven) {
          this.creditDeorbitedDebris(d, 'deorbited');
          sfx.playEjectPing();
          this.spawnSparkBurst(hit.hitWorldX, hit.hitWorldY, '#3ce396', 9);
          this.pushToast(`Ejected ${d.material} into re-entry orbit! (+$${d.tier === 'medium' ? 65 : 35})`, 'good');
        } else if (this.isEscapeTrajectory(d.x, d.y, d.vx, d.vy) && !d.ejectedCreditGiven) {
          this.creditDeorbitedDebris(d, 'exited');
          sfx.playEjectPing();
          this.spawnSparkBurst(hit.hitWorldX, hit.hitWorldY, '#38d9f5', 9);
          this.pushToast(`Boosted ${d.material} out of orbit (escape)! (+$${d.tier === 'medium' ? 65 : 35})`, 'good');
        } else {
          sfx.playMetalClank(false);
          this.spawnSparkBurst(hit.hitWorldX, hit.hitWorldY, '#f5b942', 5);
        }
      }
    }
    this.pendingBulletHits = [];

    // 3. Structural Impact Damage & Part/Panel Fracture
    for (const dmg of this.pendingDamages) {
      if (dmg.meta.broken) continue;
      dmg.meta.hp -= dmg.damage;
      sfx.playMetalClank(dmg.damage > 28);
      this.spawnSparkBurst(dmg.hitWorldX, dmg.hitWorldY, '#ff5c6c', 8);

      // High-energy collision with a heavy object visibly shatters & disperses it into flying fragments!
      if (
        dmg.relSpeed > 32 &&
        (dmg.debris.tier === 'catalog' || dmg.debris.tier === 'player' || dmg.debris.tier === 'medium')
      ) {
        const shards = dmg.debris.tier === 'medium' ? 6 : 9;
        this.fragmentDebris(dmg.debris, shards, 'high-speed head-on impact');
      }

      if (dmg.meta.hp <= 0) {
        this.severFixtureByUid(dmg.meta.uid, 'impact fracture');
        if (this.finished) return;
      } else if (dmg.damage >= 26) {
        this.shakeIntensity = Math.min(12, this.shakeIntensity + Math.min(7, dmg.damage * 0.08));
        const hitLocal = this.craftBody.getLocalPoint(
          planck.Vec2(dmg.hitWorldX - this.originX, dmg.hitWorldY - this.originY)
        );
        this.triggerImpactSlowMo(
          hitLocal.x,
          hitLocal.y,
          `IMPACT · -${Math.round(dmg.damage)} HP (${Math.round(dmg.relSpeed)} m/s)`,
          'hit'
        );
      }
    }
    this.pendingDamages = [];

    // 4. Collisions with Concurrent Autonomous Fleet Ships (mutual hull damage & wreckage!)
    for (const col of this.pendingAutoCollisions) {
      const ac = col.autoCraft;
      if (ac.destroyed) continue;

      if (col.fromBullet) {
        ac.hp -= 18;
        ac.damagedByPlayer = true;
        sfx.playMetalClank(false);
        this.spawnSparkBurst(col.hitWorldX, col.hitWorldY, '#ff9b6a', 9);
        if (ac.hp <= 0) {
          this.autoDroneCollisions += 1;
          this.destroyAutoCraftIntoWreckage(ac, 'friendly fire');
        } else {
          if (ac.hp < ac.maxHp * 0.65 && ac.phase !== 'damaged') {
            ac.phase = 'damaged';
          }
          this.pushToast(`⚠ FRIENDLY FIRE! Struck ${ac.callsign} (${Math.round(ac.hp)}/${ac.maxHp} HP left)!`, 'bad');
        }
        continue;
      }

      if (ac.collisionCooldown > 0) continue;
      ac.collisionCooldown = 0.65;
      this.autoDroneCollisions += 1;
      ac.damagedByPlayer = true;

      const playerDmg = Math.min(210, 28 + col.relSpeed * 4.4);
      const autoDmg = Math.min(ac.maxHp, 36 + col.relSpeed * 5.2);

      sfx.playMetalClank(true);
      this.spawnSparkBurst(col.hitWorldX, col.hitWorldY, '#ff5c6c', 16);

      // Damage autonomous craft (loss of control or full breakup!)
      ac.hp -= autoDmg;
      if (ac.hp <= 0) {
        this.destroyAutoCraftIntoWreckage(ac, 'mid-air collision');
      } else {
        ac.phase = 'damaged';
        ac.throttle = 0;
        const spinKick = (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.min(4, col.relSpeed * 0.12));
        if (ac.body) {
          ac.body.setAngularVelocity(ac.body.getAngularVelocity() + spinKick);
        } else {
          ac.omega += spinKick;
        }
        this.pushToast(
          `⚠ FLEET COLLISION! Struck ${ac.callsign} (${Math.round(col.relSpeed)} m/s) — mutual hull damage!`,
          'bad'
        );
      }

      // Apply reciprocal structural damage to the struck player craft fixture
      if (col.craftMeta && !col.craftMeta.broken) {
        col.craftMeta.hp -= playerDmg;
        if (col.craftMeta.hp <= 0) {
          this.severFixtureByUid(col.craftMeta.uid, `collision with ${ac.callsign}`);
          if (this.finished) break;
        } else {
          const hitLocal = this.craftBody.getLocalPoint(
            planck.Vec2(col.hitWorldX - this.originX, col.hitWorldY - this.originY)
          );
          this.triggerImpactSlowMo(
            hitLocal.x,
            hitLocal.y,
            `FLEET IMPACT · ${ac.callsign} (-${Math.round(playerDmg)} HP)`,
            'hit'
          );
        }
      }
    }
    this.pendingAutoCollisions = [];
  }

  private triggerImpactSlowMo(
    localX: number,
    localY: number,
    label: string,
    severity: 'hit' | 'shear' | 'heat'
  ): void {
    if (!this.scaleCfg.impactSlowMoEnabled) return;
    if (severity === 'hit' && this.impactCooldownRealSec > 0) return;
    if (severity === 'shear' && this.impactCooldownRealSec > 3.2) return;
    if (severity === 'heat' && this.impactCooldownRealSec > 1.5) return;

    const dur = severity === 'shear' ? 1.65 : severity === 'heat' ? 1.4 : 1.15;
    const baseScale = severity === 'heat' ? 0.24 : 0.14;
    this.impactFocus = {
      localX,
      localY,
      label,
      severity,
      remainingRealSec: dur,
      durationRealSec: dur,
      timeScale: baseScale,
      suppressCameraLunge: this.acc.reducedMotion,
    };
    this.impactCooldownRealSec = severity === 'shear' ? 4.8 : severity === 'heat' ? 6.0 : 4.2;
  }

  /**
   * Detaches one fixture from the craft, strips & scatters any particles/dust captured on it,
   * and spawns a real tumbling wreckage piece at its exact world velocity.
   */
  private detachSingleFixture(
    item: { fixture: planck.Fixture; meta: CraftFixtureMeta },
    spawnWreckage: boolean
  ): number {
    const m = item.meta;
    if (m.broken) return 0;
    m.broken = true;
    m.hp = 0;
    this.craftBody.destroyFixture(item.fixture);

    const wCenterLocal = this.craftBody.getWorldPoint(planck.Vec2(m.cx, m.cy));
    const wVel = this.craftBody.getLinearVelocityFromWorldPoint(wCenterLocal);
    const wX = this.originX + wCenterLocal.x;
    const wY = this.originY + wCenterLocal.y;

    // Remove all embedded specks attached to this destroyed/severed part and scatter them!
    let lostParticles = m.dustCount + m.microCount + m.smallCount;
    for (let i = this.embeddedSpecks.length - 1; i >= 0; i--) {
      const sp = this.embeddedSpecks[i];
      if (sp.fixtureUid === m.uid) {
        const spWorldLocal = this.craftBody.getWorldPoint(planck.Vec2(sp.lx, sp.ly));
        this.sparks.push({
          x: this.originX + spWorldLocal.x,
          y: this.originY + spWorldLocal.y,
          vx: wVel.x + (Math.random() - 0.5) * 18,
          vy: wVel.y + (Math.random() - 0.5) * 18,
          life: 0.65,
          maxLife: 0.65,
          color: sp.color,
          size: 2.2,
        });
        this.embeddedSpecks.splice(i, 1);
      }
    }

    // Release any Mag-Locked catalog/medium objects affixed to this destroyed/severed clamp!
    const attachedClamped = this.clampedObjects.filter((c) => c.fixtureUid === m.uid);
    for (const cObj of attachedClamped) {
      this.releaseSingleClampedObject(cObj, 4.0);
      lostParticles += 1;
    }

    // Deduct lost cargo stored on this broken/severed part
    this.dustCaptured = Math.max(0, this.dustCaptured - m.dustCount);
    this.dustSalvageValue = Math.max(0, this.dustSalvageValue - m.dustValue);
    this.microCaptured = Math.max(0, this.microCaptured - m.microCount);
    this.smallCaptured = Math.max(0, this.smallCaptured - m.smallCount);
    this.cargoMass = Math.max(0, this.cargoMass - m.storedCargoMass);
    this.baseDryMass = Math.max(40, this.baseDryMass - m.dryMass);

    m.dustCount = 0;
    m.dustValue = 0;
    m.microCount = 0;
    m.smallCount = 0;
    m.storedCargoMass = 0;
    this.refreshPartSeams();

    if (spawnWreckage) {
      const kickAngle = Math.atan2(m.cy, m.cx) + this.craftBody.getAngle();
      const kick = 3.5 + Math.random() * 5.5;
      this.debris.push({
        id: `wreck_${m.uid}_${Date.now()}_${Math.random()}`,
        tier: m.kind === 'truss' ? 'small' : 'medium',
        shellId: this.flightPlan.targetShellId,
        x: wX,
        y: wY,
        vx: wVel.x + Math.cos(kickAngle) * kick,
        vy: wVel.y + Math.sin(kickAngle) * kick,
        angle: this.craftBody.getAngle() + m.rotation,
        omega: this.craftBody.getAngularVelocity() + (Math.random() - 0.5) * 4.5,
        mass: Math.max(4, m.dryMass),
        radius: Math.max(0.32, Math.min(1.1, Math.max(m.w, m.h) * 0.38)),
        material: `sheared ${m.material ?? m.kind}`,
        color: '#ff6f7d',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      });
    }

    return lostParticles;
  }

  /**
   * BFS connectivity check from intact Command Pod(s):
   * any intact fixture no longer structurally reachable shears off along with its captured particles.
   */
  private pruneDisconnectedFixtures(_reason: string): { disconnected: number; lostCargo: number } {
    const intact = this.fixtures.filter((f) => !f.meta.broken);
    if (intact.length === 0) return { disconnected: 0, lostCargo: 0 };

    const nodes: StructuralNode[] = intact.map((f) => ({
      uid: f.meta.uid,
      isRoot: Boolean(f.meta.kind === 'part' && f.meta.defId && PARTS[f.meta.defId]?.category === 'pod'),
      kind: f.meta.kind,
      cx: f.meta.cx,
      cy: f.meta.cy,
      w: f.meta.w,
      h: f.meta.h,
      rotation: f.meta.rotation,
      a: f.meta.a,
      b: f.meta.b,
    }));

    // If no pod remains, everything is disconnected
    const hasRoot = nodes.some((n) => n.isRoot);
    if (!hasRoot) return { disconnected: 0, lostCargo: 0 };

    const connected = findStructurallyConnectedUids(nodes);
    let disconnected = 0;
    let lostCargo = 0;
    for (const item of intact) {
      if (!connected.has(item.meta.uid)) {
        lostCargo += this.detachSingleFixture(item, true);
        disconnected += 1;
      }
    }
    return { disconnected, lostCargo };
  }

  /**
   * Publicly callable structural break handler (used by impacts, cork erosion, and unit tests).
   * Severs the broken segment AND recursively detaches all segments disconnected from the Command Pod.
   */
  public severFixtureByUid(uid: string, reason = 'structural shear'): number {
    const target = this.fixtures.find((f) => f.meta.uid === uid && !f.meta.broken);
    if (!target) return 0;

    const wasPod = Boolean(
      target.meta.kind === 'part' && target.meta.defId && PARTS[target.meta.defId]?.category === 'pod'
    );
    const lostFromTarget = this.detachSingleFixture(target, true);

    if (wasPod) {
      this.craftDestroyed = true;
      sfx.playTouchdown(false);
      this.finishMission('crashed', null, this.currentSpeed);
      return 1;
    }

    const pruned = this.pruneDisconnectedFixtures(reason);
    this.refreshPartSeams();
    this.syncCraftMass();

    const totalSevered = 1 + pruned.disconnected;
    const totalLostCargo = lostFromTarget + pruned.lostCargo;
    if (target.meta.material === 'cork' || reason.toLowerCase().includes('cork')) {
      this.corkWornAway = true;
    }
    this.shakeIntensity = Math.min(14, this.shakeIntensity + 6.5);
    this.triggerImpactSlowMo(
      target.meta.cx,
      target.meta.cy,
      totalSevered > 1
        ? `STRUCTURAL SHEAR · ${totalSevered} SEGMENTS`
        : `PART SHEARED · ${reason.toUpperCase()}`,
      'shear'
    );
    this.pushShearLossToast(totalSevered, totalLostCargo, reason);
    return totalSevered;
  }

  private creditDeorbitedDebris(d: LiveDebris, mode: 'deorbited' | 'exited' = 'deorbited'): void {
    d.ejectedCreditGiven = true;
    const shell = this.scaleCfg.shells.find((s) => s.id === d.shellId);
    const mult = shell?.bountyMultiplier ?? 1;
    if (d.catalog) {
      if (mode === 'exited') {
        this.catalogExited.push(d.catalog);
      } else {
        this.catalogDeorbited.push(d.catalog);
      }
      this.liveBountyEarned += Math.round(d.catalog.bountyValue * mult);
      this.debrisEjected += 1;
      this.addRingCleanup(d.shellId, 4.5);
      if (d.tier === 'player') {
        this.removedDebrisIds.add(d.id);
      }
    } else {
      this.debrisEjected += 1;
      const base = d.tier === 'medium' ? 65 : d.tier === 'small' ? 35 : 14;
      this.liveBountyEarned += Math.round(base * mult);
      this.addRingCleanup(d.shellId, d.tier === 'medium' ? 2.4 : d.tier === 'small' ? 1.1 : 0.45);
    }
  }

  private isEscapeTrajectory(x: number, y: number, vx: number, vy: number): boolean {
    const r = Math.max(1, Math.hypot(x, y));
    const v2 = vx * vx + vy * vy;
    return 0.5 * v2 - this.mu / r >= 0;
  }

  private computePerigeeAltitude(x: number, y: number, vx: number, vy: number): number {
    const r = Math.hypot(x, y);
    const v2 = vx * vx + vy * vy;
    const energy = 0.5 * v2 - this.mu / r;
    if (energy >= 0) return Infinity;
    const h = Math.abs(x * vy - y * vx);
    const a = -this.mu / (2 * energy);
    const eSq = Math.max(0, 1 + (2 * energy * h * h) / (this.mu * this.mu));
    const e = Math.sqrt(eSq);
    const rPerigee = a * (1 - e);
    return rPerigee - this.scaleCfg.planetRadius;
  }

  /**
   * Violently ruptures a Pressurized Hydrazine Tank into glowing shrapnel, an expanding
   * shockwave, and a Kessler Index spike (triggered by Laser, Kinetic Cannon, or hard impact).
   */
  public detonateVolatileTank(d: LiveDebris, cause: string): void {
    if (d.removed) return;
    d.removed = true;
    if (d.body) {
      this.world.destroyBody(d.body);
      d.body = null;
    }
    if (this.tractorTarget && this.tractorTarget.id === d.id) {
      this.tractorTarget = null;
    }
    if (this.grappleState?.target && this.grappleState.target.id === d.id) {
      this.grappleState.target = null;
      this.grappleState.phase = 'retracting';
    }
    this.volatileDetonatedCount += 1;
    this.kesslerEvents += 1;
    this.liveKesslerIndex = Math.min(100, this.liveKesslerIndex + 6);
    sfx.playVolatileDetonation();
    this.spawnSparkBurst(d.x, d.y, '#ffb045', 22);
    this.kesslerShockwaves.push({
      x: d.x,
      y: d.y,
      r: 2.5,
      maxR: 48,
      alpha: 0.95,
      color: '#ff8a3d',
    });

    const shards = 7;
    for (let k = 0; k < shards; k++) {
      const ang = (k / shards) * Math.PI * 2 + Math.random() * 0.45;
      const spd = 18 + Math.random() * 18;
      this.debris.push({
        id: `vol_shard_${this.elapsedSec.toFixed(2)}_${k}_${Math.random().toString(36).slice(2, 5)}`,
        tier: 'small',
        shellId: d.shellId,
        x: d.x + Math.cos(ang) * 1.4,
        y: d.y + Math.sin(ang) * 1.4,
        vx: d.vx + Math.cos(ang) * spd,
        vy: d.vy + Math.sin(ang) * spd,
        angle: Math.random() * Math.PI * 2,
        omega: (Math.random() - 0.5) * 10,
        mass: 2.2,
        radius: 0.34,
        material: 'tank shrapnel',
        color: '#ff6f4c',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      });
    }

    this.pushAudioCue('💥', 'VOLATILE TANK DETONATED!', 'bad');
    this.pushToast(
      `💥 PRESSURIZED TANK DETONATED (${cause}) into ${shards} shrapnel shards! Use Drag-Sail [V] or gentle Tractor instead of weapons.`,
      'bad'
    );
    const cp = this.getCraftWorldPos();
    if (Math.hypot(d.x - cp.x, d.y - cp.y) < 120) {
      this.triggerImpactSlowMo(
        d.x - cp.x,
        d.y - cp.y,
        'VOLATILE TANK RUPTURE · SHRAPNEL CLOUD',
        'shear'
      );
    }
    if (this.liveKesslerIndex >= 100 && !this.kesslerCascadeTriggered) {
      this.triggerKesslerCascadeEvent();
    }
  }

  /**
   * Sandbox helper: spawns a live hazardous derelict ~34 m ahead of the player on matched
   * orbital velocity and locks onto it immediately for live tool & contraption testing.
   */
  public spawnSandboxHazard(kind: HazardBehavior): LiveDebris {
    const cp = this.getCraftWorldPos();
    const cv = this.getCraftWorldVel();
    const spd = Math.hypot(cv.x, cv.y);
    const a = this.craftBody.getAngle();
    const alt = Math.hypot(cp.x, cp.y) - this.scaleCfg.planetRadius;
    const inSpace = this.launched && alt >= this.scaleCfg.atmosphereHeight * 0.9;

    let spawnX: number;
    let spawnY: number;
    let spawnVx: number;
    let spawnVy: number;
    let locationNote: string;
    if (inSpace) {
      const dirX = spd > 8 ? cv.x / spd : -Math.sin(a);
      const dirY = spd > 8 ? cv.y / spd : Math.cos(a);
      spawnX = cp.x + dirX * 34;
      spawnY = cp.y + dirY * 34;
      spawnVx = cv.x;
      spawnVy = cv.y;
      locationNote = 'locked 34 m ahead';
    } else {
      // If clicked while still on the pad/in atmosphere, place cleanly in the target orbital shell!
      const shell =
        this.scaleCfg.shells.find((s) => s.id === this.flightPlan.targetShellId) ??
        this.scaleCfg.shells[1] ??
        this.scaleCfg.shells[0];
      const rOrb = this.scaleCfg.planetRadius + shell.targetAlt;
      const vCirc = getCircularSpeed(this.scaleCfg, shell.targetAlt);
      const theta = 0.25;
      spawnX = rOrb * Math.sin(theta);
      spawnY = rOrb * Math.cos(theta);
      spawnVx = Math.cos(theta) * vCirc;
      spawnVy = -Math.sin(theta) * vCirc;
      locationNote = `placed in ${shell.code} orbit & target-locked`;
    }

    const id = `sbx_${kind}_${Date.now().toString(36)}`;
    const isVolatile = kind === 'volatile_tank';
    const isSpin = kind === 'high_spin';
    const catalog: CatalogEntry = {
      catalogId: isVolatile ? 'HAZ-TANK' : isSpin ? 'HAZ-SPIN' : 'HAZ-WRECK',
      name: isVolatile
        ? 'Pressurized Hydrazine Tank'
        : isSpin
          ? 'High-Spin Comms Array'
          : 'Multi-Module Station Wreck',
      category: isVolatile
        ? 'Volatile Tank · Avoid Laser/Gun'
        : isSpin
          ? 'High-Spin Hazard · Net [N] Before Clamp'
          : 'Heavy Multi-Module · 1.85× Salvage',
      year: 2026,
      story: 'Spawned in Sandbox / Chaos test corridor.',
      origin: 'procedural',
      mass: isVolatile ? 85 : isSpin ? 72 : 175,
      radius: isVolatile ? 1.35 : isSpin ? 1.45 : 1.9,
      material: isVolatile ? 'aluminum' : isSpin ? 'gold-foil' : 'steel',
      shape: isVolatile ? 'booster' : isSpin ? 'satellite' : 'wreck',
      bountyValue: isVolatile ? 480 : isSpin ? 420 : 620,
      salvageValue: isVolatile ? 580 : isSpin ? 640 : 980,
      researchValue: isVolatile ? 22 : isSpin ? 26 : 36,
    };
    const spawned: LiveDebris = {
      id,
      tier: 'catalog',
      shellId: this.flightPlan.targetShellId,
      x: spawnX,
      y: spawnY,
      vx: spawnVx,
      vy: spawnVy,
      angle: 0,
      omega: isSpin ? 5.2 : 0.7,
      mass: catalog.mass,
      radius: catalog.radius,
      material: catalog.material,
      color: isVolatile ? '#ffb045' : isSpin ? '#ff85a2' : '#f5d073',
      catalog,
      hazardBehavior: kind,
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    this.debris.unshift(spawned);
    this.lockedTargetId = spawned.id;
    this.pushToast(`SANDBOX SPAWN: ${catalog.name} ${locationNote}!`, 'info');
    return spawned;
  }

  /**
   * Triggers a real runaway Kessler Syndrome 100% Cascade Event:
   * Multi-wave chained orbital fragmentations across shells with expanding shockwave rings & shrapnel clouds!
   */
  public triggerKesslerCascadeEvent(): void {
    if (this.kesslerCascadeTriggered) return;
    this.liveKesslerIndex = 100;
    this.kesslerCascadeTriggered = true;
    this.kesslerCascadeActive = true;
    this.kesslerCascadeWavesLeft = 5;
    this.kesslerCascadeWaveTimer = 0;
    this.kesslerCascadeTailSec = 3.2;
    this.shakeIntensity = Math.min(14, this.shakeIntensity + 8);
    sfx.playAlertBeep();
    sfx.playMetalClank(true);
    this.pushAudioCue('☢', 'KESSLER CASCADE 100% — CHAIN FRAGMENTATION!', 'bad');
    this.pushToast(
      '☢ KESSLER SYNDROME 100%! Runaway orbital chain fragmentation sweeping across active shells!',
      'bad'
    );
  }

  private updateKesslerCascade(dt: number, craftPos: { x: number; y: number }): void {
    for (let i = this.kesslerShockwaves.length - 1; i >= 0; i--) {
      const sw = this.kesslerShockwaves[i];
      sw.r += dt * Math.max(26, sw.maxR * 1.15);
      sw.alpha = Math.max(0, 1 - sw.r / Math.max(1, sw.maxR));
      if (sw.r >= sw.maxR) {
        this.kesslerShockwaves.splice(i, 1);
      }
    }

    if (!this.kesslerCascadeActive) return;

    if (this.kesslerCascadeWavesLeft > 0) {
      this.kesslerCascadeWaveTimer -= dt;
      if (this.kesslerCascadeWaveTimer <= 0) {
        this.kesslerCascadeWaveTimer = 0.62;
        this.kesslerCascadeWavesLeft -= 1;

        const candidates = this.debris.filter(
          (d) =>
            !d.removed &&
            (d.tier === 'catalog' || d.tier === 'medium' || d.tier === 'player') &&
            d.catalog?.catalogId !== 'EDU-0002'
        );
        // Sort so wave 1 hits near the camera, while subsequent waves ripple globally across the planet!
        const globalSpread = this.kesslerCascadeWavesLeft < 4;
        candidates.sort((a, b) => {
          const da = Math.hypot(a.x - craftPos.x, a.y - craftPos.y);
          const db = Math.hypot(b.x - craftPos.x, b.y - craftPos.y);
          return globalSpread ? Math.abs(da - 420) - Math.abs(db - 420) : da - db;
        });

        const waveTargets = candidates.slice(0, 3);
        for (const t of waveTargets) {
          this.fragmentDebris(t, 7, 'Kessler 100% chain cascade', true);
          this.kesslerShockwaves.push({
            x: t.x,
            y: t.y,
            r: 4,
            maxR: Math.max(240, this.scaleCfg.planetRadius * 0.22),
            alpha: 0.95,
            color: '#ff5c6c',
          });
        }
        if (waveTargets.length > 0) {
          this.shakeIntensity = Math.min(12, this.shakeIntensity + 4.5);
          sfx.playMetalClank(true);
        }
      }
    } else {
      this.kesslerCascadeTailSec -= dt;
      if (this.kesslerCascadeTailSec <= 0 && this.kesslerShockwaves.length === 0) {
        this.kesslerCascadeActive = false;
      }
    }
  }

  private fragmentDebris(target: LiveDebris, shards: number, reason: string, fromCascade = false): void {
    if (target.removed) return;
    target.removed = true;
    this.kesslerEvents += 1;
    this.liveKesslerIndex = Math.min(100, this.liveKesslerIndex + (fromCascade ? 2 : 7));
    if (target.tier === 'player') {
      this.removedDebrisIds.add(target.id);
    }
    this.spawnSparkBurst(target.x, target.y, '#ff7a5c', 18);
    this.kesslerShockwaves.push({
      x: target.x,
      y: target.y,
      r: 2,
      maxR: 36,
      alpha: 0.95,
      color: '#ff9b54',
    });
    if (!fromCascade) {
      this.pushToast(
        `KESSLER EVENT: ${target.catalog?.catalogId ?? target.material} fragmented (${reason}) into ${shards} shards!`,
        'bad'
      );
    }
    const shardPalette = ['#ff5c6c', '#ff9b54', '#ffd166', '#dce8f4'];
    for (let i = 0; i < shards; i++) {
      const ang = (i / shards) * Math.PI * 2 + Math.random() * 0.45;
      const kick = 10 + Math.random() * 24;
      this.debris.push({
        id: `kess_${Date.now()}_${i}_${Math.random()}`,
        tier: 'small',
        shellId: target.shellId,
        x: target.x + Math.cos(ang) * 2.0,
        y: target.y + Math.sin(ang) * 2.0,
        vx: target.vx + Math.cos(ang) * kick,
        vy: target.vy + Math.sin(ang) * kick,
        angle: Math.random() * Math.PI * 2,
        omega: (Math.random() - 0.5) * 9,
        mass: Math.max(1.2, Math.min(8, target.mass / (shards * 2))),
        radius: 0.34,
        material: 'Kessler shrapnel',
        color: shardPalette[i % shardPalette.length],
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      });
    }
    if (!fromCascade && this.liveKesslerIndex >= 100 && !this.kesslerCascadeTriggered) {
      this.triggerKesslerCascadeEvent();
    }
  }

  private checkKesslerFragmentation(): void {
    // Check stranded player wrecks for strikes against nearby fast debris
    const players = this.debris.filter((d) => !d.removed && d.tier === 'player');
    for (const pw of players) {
      for (const other of this.debris) {
        if (other === pw || other.removed) continue;
        const dist = Math.hypot(other.x - pw.x, other.y - pw.y);
        if (dist < pw.radius + other.radius + 2.2) {
          const vRel = Math.hypot(other.vx - pw.vx, other.vy - pw.vy);
          if (vRel > 18) {
            this.fragmentDebris(pw, 6, 'struck by orbital debris');
            break;
          }
        }
      }
    }
  }

  private shiftFloatingOrigin(dx: number, dy: number): void {
    this.originX += dx;
    this.originY += dy;
    const shiftBody = (b: planck.Body) => {
      const p = b.getPosition();
      b.setPosition(planck.Vec2(p.x - dx, p.y - dy));
    };
    shiftBody(this.craftBody);
    for (const d of this.debris) {
      if (d.body) shiftBody(d.body);
    }
    for (const ac of this.autoCrafts) {
      if (ac.body) shiftBody(ac.body);
    }
    for (const bul of this.bullets) {
      shiftBody(bul.body);
    }
  }

  private syncCraftMass(): void {
    // Recompute true composite mass, Center of Mass (including asymmetric clamped satellites!), and Moment of Inertia
    const fuelFrac = this.maxFuel > 0 ? Math.max(0, this.fuel / this.maxFuel) : 0;
    let totalMass = 0;
    let sumMX = 0;
    let sumMY = 0;

    const pieces: { m: number; x: number; y: number; r2: number }[] = [];

    for (const f of this.fixtures) {
      if (f.meta.broken) continue;
      const def = f.meta.defId ? PARTS[f.meta.defId] : null;
      const partFuel = def?.fuelCapacity ? def.fuelCapacity * fuelFrac : 0;
      const m = f.meta.dryMass + partFuel + f.meta.storedCargoMass;
      const r2 = (f.meta.w * f.meta.w + f.meta.h * f.meta.h) / 12;
      pieces.push({ m, x: f.meta.cx, y: f.meta.cy, r2 });
      totalMass += m;
      sumMX += m * f.meta.cx;
      sumMY += m * f.meta.cy;
    }

    for (const c of this.clampedObjects) {
      const r2 = 0.5 * c.radius * c.radius;
      pieces.push({ m: c.mass, x: c.lx, y: c.ly, r2 });
      totalMass += c.mass;
      sumMX += c.mass * c.lx;
      sumMY += c.mass * c.ly;
    }

    totalMass = Math.max(80, totalMass);
    const comX = sumMX / totalMass;
    const comY = sumMY / totalMass;

    let inertia = 0;
    for (const p of pieces) {
      const dx = p.x - comX;
      const dy = p.y - comY;
      inertia += p.m * (p.r2 + dx * dx + dy * dy);
    }

    this.craftBody.setMassData({
      mass: totalMass,
      center: planck.Vec2(comX, comY),
      I: Math.max(60, inertia),
    });
  }

  private spawnSparkBurst(wx: number, wy: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 8 + Math.random() * 28;
      this.sparks.push({
        x: wx,
        y: wy,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color,
        size: 2.2,
      });
    }
  }

  private updateGuidelineOffset(craftPos: { x: number; y: number }): void {
    let bestDist = Infinity;
    let bestPt: { x: number; y: number } | null = null;
    for (const pt of this.planEstimate.waypoints) {
      const d = Math.hypot(pt.x - craftPos.x, pt.y - craftPos.y);
      if (d < bestDist) {
        bestDist = d;
        bestPt = { x: pt.x, y: pt.y };
      }
    }
    this.nearestGuidelinePoint = bestPt;
    this.guidelineOffsetMeters = bestDist;
  }

  private updatePrediction(): void {
    const pos = this.getCraftWorldPos();
    const vel = this.getCraftWorldVel();
    const R = this.scaleCfg.planetRadius;
    const atmo = this.scaleCfg.atmosphereHeight;
    const craftMass = Math.max(80, this.craftBody.getMass());

    let totalChuteDrag = 0;
    for (const item of this.fixtures) {
      if (!item.meta.broken && item.meta.kind === 'part' && item.meta.defId) {
        totalChuteDrag += PARTS[item.meta.defId]?.chuteDrag ?? 0;
      }
    }

    let x = pos.x;
    let y = pos.y;
    let vx = vel.x;
    let vy = vel.y;
    let simChute = this.chuteDeployed;

    const pts: { x: number; y: number }[] = [{ x, y }];
    const baseStepDt = this.scaleCfg.planetRadius >= 500_000 ? 18 : 0.65;
    let landingAngle: number | null = null;

    for (let i = 0; i < 160; i++) {
      const r = Math.hypot(x, y);
      const alt = r - R - this.craftBottomOffset;
      if (alt <= 0.1) {
        landingAngle = normalizeAngle(Math.atan2(x, y));
        break;
      }
      const stepDt = alt < atmo ? Math.min(baseStepDt, 0.35) : baseStepDt;
      const g = this.mu / (r * r);
      const ux = x / r;
      const uy = y / r;
      vx -= ux * g * stepDt;
      vy -= uy * g * stepDt;

      if (alt < atmo) {
        const vr = vx * ux + vy * uy;
        if (!simChute && !this.blueprint.advancedStaging && totalChuteDrag > 0 && vr < -6 && alt < atmo * 0.62) {
          simChute = true;
        }
        const hRatio = Math.max(0, 1 - alt / atmo);
        const airDensity = hRatio * hRatio;
        const spd = Math.hypot(vx, vy);
        if (spd > 0.1) {
          const dragForce = simChute
            ? totalChuteDrag * 2.4 * airDensity * spd * spd
            : 0.42 * 0.085 * airDensity * spd * spd;
          const dragAcc = dragForce / craftMass;
          const factor = Math.max(0.25, 1 - (dragAcc * stepDt) / spd);
          vx *= factor;
          vy *= factor;
        }
      }

      x += vx * stepDt;
      y += vy * stepDt;
      pts.push({ x, y });
    }

    this.predictedArc = pts;
    this.predictedLandingAngle = landingAngle;
    this.predictedLandingZone = landingAngle !== null ? getSurfaceZoneAtAngle(landingAngle) : null;
  }

  private finishMission(
    outcome: MissionSummary['outcome'],
    landingZone: SurfaceZone | null,
    touchdownSpeed: number
  ): void {
    if (this.finished) return;
    this.finished = true;

    const craftPos = this.getCraftWorldPos();
    const craftVel = this.getCraftWorldVel();
    const stats = computeCraftStats(this.blueprint, this.scaleCfg, this.stateRef.unlockedTechIds);

    // Collect any debris physically trapped inside/riding along with the scoop at touchdown!
    const catalogReturned: CatalogEntry[] = [];
    const catalogMuseumReturned: CatalogEntry[] = [];
    let scoopSmallBonus = 0;
    let scoopMediumBonus = 0;
    let ownWreckOriginMissionNumber: number | undefined;
    let ownWreckOriginHeadline: string | undefined;

    if (outcome === 'landed') {
      // 1. All objects safely affixed to Mag-Lock Salvage Clamps -> Museum Exhibit quality!
      for (const c of this.clampedObjects) {
        if (c.catalog) {
          catalogReturned.push(c.catalog);
          catalogMuseumReturned.push(c.catalog);
          if (c.tier === 'player') {
            this.removedDebrisIds.add(c.sourceDebrisId);
            if (ownWreckOriginMissionNumber === undefined && c.originMissionNumber) {
              ownWreckOriginMissionNumber = c.originMissionNumber;
            }
            if (!ownWreckOriginHeadline && c.originHeadline) {
              ownWreckOriginHeadline = c.originHeadline;
            }
          }
        } else {
          scoopMediumBonus += 175;
          this.smallCaptured += 1;
        }
      }

      // 1b. Compact relics secured directly inside the Harpoon/Tractor recovery bay -> Museum quality!
      for (const cat of this.winchSecuredCatalog) {
        catalogReturned.push(cat);
        catalogMuseumReturned.push(cat);
      }

      // 2. Any loose debris physically riding inside the scoop at touchdown
      for (const d of this.debris) {
        if (d.removed) continue;
        const dist = Math.hypot(d.x - craftPos.x, d.y - craftPos.y);
        if (dist <= 9.5) {
          if (d.catalog) {
            catalogReturned.push(d.catalog);
            if (d.tier === 'player') {
              this.removedDebrisIds.add(d.id);
              if (ownWreckOriginMissionNumber === undefined && d.originMissionNumber) {
                ownWreckOriginMissionNumber = d.originMissionNumber;
              }
              if (!ownWreckOriginHeadline && d.originHeadline) {
                ownWreckOriginHeadline = d.originHeadline;
              }
            }
          } else if (d.tier === 'medium') {
            scoopMediumBonus += 145;
            this.smallCaptured += 1;
          } else {
            scoopSmallBonus += 48;
            this.smallCaptured += 1;
          }
        }
      }
    }

    // Salvage value from embedded cork/aerogel flecks + swept micro-dust + winch-secured items + scooped loose debris
    let rawSalvage = scoopSmallBonus + scoopMediumBonus + this.dustSalvageValue + this.winchSalvageValue;
    for (const sp of this.embeddedSpecks) {
      rawSalvage += sp.value;
    }

    let catalogBonus = 0;
    let researchEarned = 0;
    for (const c of catalogReturned) {
      catalogBonus += c.salvageValue;
      researchEarned += c.researchValue;
    }
    for (const c of this.catalogDeorbited) {
      researchEarned += Math.max(2, Math.round(c.researchValue * 0.35));
    }
    for (const c of this.catalogExited) {
      researchEarned += Math.max(2, Math.round(c.researchValue * 0.35));
    }
    // Research from bringing back embedded micro-dust & micro-debris samples
    if (outcome === 'landed') {
      researchEarned += Math.floor((this.microCaptured + this.smallCaptured) * 0.7 + this.dustCaptured * 0.12);
    }
    researchEarned = Math.round(researchEarned * this.passives.discoveryRpMul);

    let salvageEarnings = 0;
    let partReuseRefund = 0;
    let recoveryCost = 0;
    let saltwaterPenalty = 0;
    let restrictedFine = 0;

    if (outcome === 'landed' && landingZone) {
      const effectiveSalvageMul =
        landingZone.kind === 'ocean' && stats.hasSealedBay ? 0.94 : landingZone.salvageMultiplier;
      salvageEarnings = Math.round((rawSalvage + catalogBonus) * effectiveSalvageMul);
      if (landingZone.kind === 'ocean' && !stats.hasSealedBay && rawSalvage + catalogBonus > 0) {
        saltwaterPenalty = Math.round((rawSalvage + catalogBonus) * (1 - landingZone.salvageMultiplier));
      }
      recoveryCost = Math.round(landingZone.recoveryFee * this.passives.recoveryFeeMul);
      restrictedFine = landingZone.finePerImpact;
      // Per-fixture refurbishment refund: worn cork costs cork replacement, broken wings refund $0,
      // and undamaged rocket stages keep full refurbishment reuse (boosted by Recovery Logistics)!
      const effectiveReuseRatio = Math.min(0.98, landingZone.partReuseRatio + this.passives.partReuseBonus);
      if (this.launchCostPaid > 0) {
        let rawRefund = 0;
        for (const f of this.fixtures) {
          if (f.meta.broken) continue;
          const hpFrac = Math.max(0, Math.min(1, f.meta.hp / Math.max(1, f.meta.maxHp)));
          rawRefund += f.meta.unitCost * effectiveReuseRatio * hpFrac;
        }
        partReuseRefund = Math.min(this.launchCostPaid, Math.round(rawRefund));
      }
    } else {
      // Failed / stranded / burned up — lose cargo salvage, no part reuse
      catalogBonus = 0;
      salvageEarnings = 0;
      if (landingZone && landingZone.finePerImpact > 0) {
        restrictedFine = landingZone.finePerImpact;
      }
    }

    // Create persistent player-debris entry if craft was stranded or destroyed in orbit!
    let playerDebrisCreated: CatalogEntry | null = null;
    if ((outcome === 'stranded' || outcome === 'crashed') && this.currentAltitude > this.scaleCfg.atmosphereHeight * 0.6) {
      const nextSeq = this.stateRef.persistentPlayerDebris.length + 1 + this.missionNumber;
      const entry = createPlayerDebrisCatalogEntry(
        nextSeq,
        this.blueprint.name,
        this.craftBody.getMass(),
        outcome === 'stranded' ? 'stranded out of fuel' : 'orbital breakup'
      );
      playerDebrisCreated = entry;
      this.stateRef.persistentPlayerDebris.push({
        id: `ply_${entry.catalogId}_${Date.now()}`,
        tier: 'player',
        shellId: this.flightPlan.targetShellId,
        x: craftPos.x,
        y: craftPos.y,
        vx: craftVel.x,
        vy: craftVel.y,
        angle: this.craftBody.getAngle(),
        omega: this.craftBody.getAngularVelocity() || 0.8,
        mass: entry.mass,
        radius: entry.radius,
        material: entry.material,
        catalog: entry,
        originMissionNumber: this.missionNumber,
      });
    }

    // Remove any persistent player debris that was successfully cleaned up or fragmented
    if (this.removedDebrisIds.size > 0) {
      this.stateRef.persistentPlayerDebris = this.stateRef.persistentPlayerDebris.filter(
        (pd) => !this.removedDebrisIds.has(pd.id)
      );
    }

    const damagedAutos = this.autoCrafts.filter((ac) => ac.damagedByPlayer || ac.destroyed);
    const autoDroneDamageCost = damagedAutos.reduce((sum, ac) => sum + (ac.destroyed ? 520 : 240), 0);
    const damagedAutoSiteIds = damagedAutos.map((ac) => ac.siteId);

    const bountyEarnings = Math.round(this.liveBountyEarned);
    const gross = bountyEarnings + salvageEarnings + partReuseRefund;
    const netCash = gross - recoveryCost - restrictedFine - autoDroneDamageCost - this.launchCostPaid;

    const eligibleForAutomation =
      outcome === 'landed' &&
      stats.autopilotCapable &&
      landingZone !== null &&
      landingZone.kind !== 'restricted' &&
      netCash > 0;

    // Credit persistent ring cleanup progress for dust & embedded fragments safely hauled home!
    // Exclude items already credited immediately on winch/tractor secure to prevent double-counting.
    const targetShell = this.flightPlan.stayInLowestRing
      ? this.scaleCfg.shells[0].id
      : this.flightPlan.targetShellId;
    if (outcome === 'landed') {
      const uncreditedMicro = Math.max(0, this.microCaptured - this.winchCreditedMicro);
      const uncreditedSmall = Math.max(0, this.smallCaptured - this.winchCreditedSmall);
      const uncreditedCatalog = Math.max(0, catalogReturned.length - this.winchCreditedCatalog);
      const haulCleanup =
        this.dustCaptured * 0.14 +
        uncreditedMicro * 0.65 +
        uncreditedSmall * 1.2 +
        uncreditedCatalog * 5.0;
      this.addRingCleanup(targetShell, haulCleanup);
    }

    // Build Post-Flight Catch Map snapshot per fixture so builders can iterate on contraption shape!
    const catchFixtures: FixtureCatchRecord[] = this.fixtures.map((f) => {
      const m = f.meta;
      const def = m.defId ? PARTS[m.defId] : null;
      const label =
        m.kind === 'part'
          ? def?.name ?? m.defId ?? 'Part'
          : m.kind === 'panel'
            ? `${m.material ?? 'cork'} panel`
            : 'Truss strut';
      return {
        uid: m.uid,
        kind: m.kind,
        defId: m.defId,
        material: m.material,
        label,
        cx: m.cx,
        cy: m.cy,
        w: m.w,
        h: m.h,
        rotation: m.rotation,
        a: m.a ? { ...m.a } : undefined,
        b: m.b ? { ...m.b } : undefined,
        thickness: m.thickness,
        broken: m.broken,
        hp: m.hp,
        maxHp: m.maxHp,
        dustCount: m.dustCount,
        microCount: m.microCount,
        smallCount: m.smallCount,
        bouncedCount: m.bouncedCount ?? 0,
      };
    });
    const catchMap: CatchMapSummary = {
      fixtures: catchFixtures,
      bounces: this.bounceEvents.slice(),
      securedViaWinch: this.winchSecuredCount,
      clampedCount: this.clampedObjects.length,
    };

    const wornCorkReturned =
      outcome === 'landed' &&
      (this.corkWornAway ||
        this.fixtures.some(
          (f) => !f.meta.broken && f.meta.material === 'cork' && f.meta.hp / Math.max(1, f.meta.maxHp) < 0.55
        ));
    const ownWreckReturned =
      outcome === 'landed' &&
      (catalogReturned.some((c) => c.isPlayerDebris) || catalogMuseumReturned.some((c) => c.isPlayerDebris));

    this.summary = {
      missionNumber: this.missionNumber,
      outcome,
      landingZone,
      touchdownSpeed,
      durationSec: this.elapsedSec,
      dustCaptured: this.dustCaptured,
      microCaptured: this.microCaptured,
      smallCaptured: this.smallCaptured,
      debrisVaporized: this.debrisVaporized,
      debrisEjected: this.debrisEjected,
      catalogReturned,
      catalogMuseumReturned,
      catalogDeorbited: this.catalogDeorbited,
      catalogExited: this.catalogExited,
      bountyEarnings,
      salvageEarnings,
      catalogBonus: outcome === 'landed' ? catalogBonus : 0,
      contractBonus: 0,
      partReuseRefund,
      recoveryCost,
      saltwaterPenalty,
      restrictedFine,
      autoDroneCollisions: this.autoDroneCollisions,
      autoDroneDamageCost,
      damagedAutoSiteIds,
      launchCostPaid: this.launchCostPaid,
      netCash,
      researchEarned,
      playerDebrisCreated,
      kesslerEvents: this.kesslerEvents,
      kesslerCascadeTriggered: this.kesslerCascadeTriggered,
      eligibleForAutomation,
      blueprintName: this.blueprint.name,
      targetShellId: targetShell,
      corkWornAway: this.corkWornAway,
      conjunctionsPrevented: this.conjunctionsPrevented,
      grappleCatches: this.grappleCatches,
      volatileDetonatedCount: this.volatileDetonatedCount,
      shearedSegmentCount: this.fixtures.filter((f) => f.meta.broken).length,
      thermalWarningSurvived: this.thermalWarningSurvived && outcome === 'landed',
      paintFleckEmbedded: this.paintFleckEmbedded && outcome === 'landed',
      wornCorkReturned,
      ownWreckReturned,
      ownWreckOriginMissionNumber,
      ownWreckOriginHeadline,
      catchMap,
      moonDiscoveredNow: this.moonDiscoveredNow,
      ringCleanupGained: { ...this.ringCleanupGained },
    };
  }
}
