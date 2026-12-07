import * as planck from 'planck';
import { describe, expect, it, vi } from 'vitest';
import { COLORBLIND_PALETTES, getAccessibility } from './accessibility';
import { decodeBlueprintCode, encodeBlueprintCode, escapeHtml } from './blueprintShare';
import {
  CURATED_ARTIFACTS,
  getCatalogEntryByNumber,
  getCuratedArtifactById,
  MOON_DUST_EXHIBIT,
  PAINT_FLECK_EXHIBIT,
  TEACHING_RELICS,
} from './catalog';
import { getDebrisSvgMarkup } from './svgAssets';
import { createInitialLaunchSites, getMoonWorldPos, SCALE_PRESETS } from './config';
import {
  createDefaultRingCleanup,
  evaluateMissionNewspaper,
  RING_CLEAN_TARGET,
} from './newspaper';
import {
  computeCraftStats,
  computeJointStressReport,
  computePartConnections,
  doesPartOverlapBlueprint,
  estimateFlightPlan,
  getAttachedSubtreeUids,
} from './craftPhysics';
import {
  abandonActiveContract,
  acceptContractOffer,
  advanceContractLaunches,
  buildBandAgencyOffer,
  buildLockdownEmergencyContract,
  CONTRACT_DEFAULT_LAUNCHES,
  CONTRACT_DURATION_MS,
  ensureContractOffers,
  evaluateContractsAfterMission,
  getAvailableContractShells,
  getContractExpectedShellId,
  getContractPlaystyle,
  shellIdToFlightPlanId,
  SKY_LOCKDOWN_INSURANCE_MUL,
  MUSEUM_CONTRACT_LAUNCHES,
  OFFER_POOL_SIZE,
  pruneExpiredContracts,
} from './contracts';
import {
  createBootstrapBlueprint,
  createStarterScoopBlueprint,
  getEffectiveTechResearchCost,
  getMissingTechPrereqs,
  getUnlockedPassives,
  isTechFieldGoalMet,
  isTechResearchable,
  PART_GROUPS,
  PARTS,
  TECH_TREE,
} from './parts';
import { FlightSimulation, LiveDebris } from './simulation';
import {
  createEmptyTutorialBlueprint,
  evaluateTutorialBuildStep,
  getTutorialTargetPlacement,
  isFlightplanTutorialStep,
  TUTORIAL_PLAN_SPECS,
} from './tutorial';
import { GameState, MissionSummary } from './types';
import { getSpeedTrailStyle } from './worldArt';

function makeTestState(scale: 'compact' | 'earth' = 'compact'): GameState {
  return {
    cash: 1200,
    research: 0,
    missionCount: 0,
    unlockedTechIds: [],
    recoveredCatalog: [],
    persistentPlayerDebris: [],
    contracts: [],
    launchSites: createInitialLaunchSites(),
    scaleConfig: JSON.parse(JSON.stringify(SCALE_PRESETS[scale])),
    currentBlueprint: createStarterScoopBlueprint(),
    currentFlightPlan: {
      targetShellId: 'vleo',
      orbitLoops: 0.95,
      stayInLowestRing: true,
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.18,
    },
    totalDebrisCleared: 0,
    kesslerIndex: 10,
  };
}

describe('DebrisGame core physics & catalog', () => {
  it('makes Bootstrap craft free ($0) and flight-capable with positive reserve in VLEO', () => {
    const bp = createBootstrapBlueprint();
    const stats = computeCraftStats(bp, SCALE_PRESETS.compact);
    expect(stats.totalCost).toBe(0);
    expect(stats.twr).toBeGreaterThan(1.5);
    expect(stats.deltaV).toBeGreaterThan(220);

    const est = estimateFlightPlan(
      bp,
      {
        targetShellId: 'vleo',
        orbitLoops: 0.85,
        stayInLowestRing: true,
        landingZoneId: 'spaceport_home',
        landingAngle: 0,
        speedBandTolerance: 0.18,
      },
      SCALE_PRESETS.compact
    );
    expect(est.feasible).toBe(true);
    expect(est.waypoints.length).toBeGreaterThan(50);
  });

  it('generates unique deterministic ~80k catalog entries with stories', () => {
    const a = getCatalogEntryByNumber(1);
    const b = getCatalogEntryByNumber(41892);
    const c = getCatalogEntryByNumber(80000);
    expect(a.catalogId).toBe('OBJ-00001');
    expect(b.catalogId).toBe('OBJ-41892');
    expect(c.catalogId).toBe('OBJ-80000');
    expect(b.story.length).toBeGreaterThan(15);
    expect(getCatalogEntryByNumber(41892)).toEqual(b);
  });

  it('launches under throttle, burns fuel, applies real cannon recoil, and logs stranded PLY debris', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    const initialFuel = sim.fuel;

    // Ascend for ~4 seconds at full throttle
    for (let i = 0; i < 240; i++) {
      sim.step(1 / 60, {
        throttleUp: true,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2500,
      });
    }

    expect(sim.launched).toBe(true);
    expect(sim.currentAltitude).toBeGreaterThan(45);
    expect(sim.fuel).toBeLessThan(initialFuel);

    // Fire kinetic cannon to the right (+X) -> craft velocity X should recoil left (-X)
    const vxBefore = sim.getCraftWorldVel().x;
    const pos = sim.getCraftWorldPos();
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: true,
      magnetActive: false,
      aimWorldX: pos.x + 100,
      aimWorldY: pos.y,
    });
    const vxAfter = sim.getCraftWorldVel().x;
    expect(sim.ammo).toBeLessThan(sim.maxAmmo);
    expect(vxAfter).toBeLessThan(vxBefore);

    // Climb above atmosphere then mark stranded -> persistent PLY debris created
    for (let i = 0; i < 360; i++) {
      sim.step(1 / 60, {
        throttleUp: true,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 3000,
      });
    }
    expect(sim.currentAltitude).toBeGreaterThan(state.scaleConfig.atmosphereHeight * 0.75);
    sim.abortAndFinish();
    expect(sim.summary?.outcome).toBe('stranded');
    expect(sim.summary?.playerDebrisCreated?.catalogId).toMatch(/^PLY-/);
    expect(state.persistentPlayerDebris.length).toBe(1);
  });

  it('supports 1:1 Earth scale (6,371 km) with floating-origin recentering without NaN', () => {
    const state = makeTestState('earth');
    const sim = new FlightSimulation(state);
    for (let i = 0; i < 180; i++) {
      sim.step(1 / 60, {
        throttleUp: true,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 6_400_000,
      });
    }
    const localPos = sim.craftBody.getPosition();
    expect(Number.isFinite(sim.originY)).toBe(true);
    expect(sim.currentAltitude).toBeGreaterThan(100);
    // Floating origin must keep Box2D local coords bounded!
    expect(Math.hypot(localPos.x, localPos.y)).toBeLessThan(95);
  });

  it('physically embeds slow micro-debris into thick cork pads', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    const craftPos = sim.getCraftWorldPos();

    // Inject a slow micro-debris particle directly above the cork nose pad drifting gently downward into it
    sim.debris.push({
      id: 'test_micro_cork',
      tier: 'micro',
      shellId: 'vleo',
      x: craftPos.x,
      y: craftPos.y + 4.3,
      vx: 0,
      vy: -8,
      angle: 0,
      omega: 0,
      mass: 0.2,
      radius: 0.22,
      material: 'paint fleck',
      color: '#9ed5ff',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    });

    for (let i = 0; i < 45; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }

    expect(sim.microCaptured).toBeGreaterThanOrEqual(1);
    expect(sim.embeddedSpecks.length).toBeGreaterThanOrEqual(1);
  });

  it('does not trigger false touchdown while sitting idle or gently spooling throttle on pad', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    for (let i = 0; i < 600; i++) {
      sim.step(1 / 60, {
        throttleUp: i === 540, // brief tiny throttle tap after 9s idle
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }
    expect(sim.finished).toBe(false);
    expect(sim.summary).toBeNull();
  });

  it('flies a complete hands-free mission on Guidance Autopilot and lands safely at Home Spaceport', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    // Clear nearby random debris so we test clean autopilot guidance deterministically
    sim.debris = [];
    sim.igniteAutopilot();

    let reachedOrbit = false;
    // Simulate up to 220 seconds of real-physics flight at 60Hz
    for (let i = 0; i < 220 * 60; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
      if (sim.currentAltitude > 220) reachedOrbit = true;
      if (sim.finished) break;
    }

    expect(reachedOrbit).toBe(true);
    expect(sim.finished).toBe(true);
    expect(sim.summary?.outcome).toBe('landed');
    expect(sim.summary?.landingZone?.id).toBe('spaceport_home');
    expect(sim.fuel).toBeGreaterThan(20);
    // Passive cork micro-dust sweep across VLEO should generate modest, reliable early profit & RP (not an exploit!)
    expect(sim.summary?.dustCaptured).toBeGreaterThan(30);
    expect(sim.summary?.netCash).toBeGreaterThan(10);
    expect(sim.summary?.netCash).toBeLessThan(320);
    expect(sim.summary?.researchEarned).toBeGreaterThan(4);
    // Cork pads should visibly suffer abrasion wear from capturing orbital dust
    const corkFixtures = sim.fixtures.filter((f) => f.meta.material === 'cork');
    expect(corkFixtures.some((f) => f.meta.hp < f.meta.maxHp * 0.88)).toBe(true);
  });

  it('severs downstream disconnected segments and strips their captured particles when a root segment breaks', () => {
    const state = makeTestState('compact');
    // Unbraced 2-panel cantilever arm extending right from cork bumper
    state.currentBlueprint.panels.push(
      { uid: 'arm_root', a: { x: 1.2, y: 3.3 }, b: { x: 4.0, y: 3.3 }, material: 'aluminum', thickness: 0.2 },
      { uid: 'arm_tip_cork', a: { x: 4.0, y: 3.3 }, b: { x: 6.5, y: 4.5 }, material: 'cork', thickness: 0.24 }
    );
    const sim = new FlightSimulation(state);
    const tip = sim.fixtures.find((f) => f.meta.uid === 'arm_tip_cork')!;
    expect(tip).toBeDefined();

    // Simulate captured dust + embedded micro speck sitting on the outer cork tip
    tip.meta.dustCount = 12;
    tip.meta.dustValue = 24;
    tip.meta.microCount = 1;
    tip.meta.storedCargoMass = 1.2;
    sim.dustCaptured = 12;
    sim.dustSalvageValue = 24;
    sim.microCaptured = 1;
    sim.embeddedSpecks.push({
      fixtureUid: 'arm_tip_cork',
      lx: 5.2,
      ly: 3.9,
      size: 0.1,
      color: '#ffd88a',
      tier: 'micro',
      mass: 0.4,
      value: 14,
    });

    // Sever ONLY arm_root -> BFS must disconnect arm_tip_cork AND remove its captured particles & dust!
    const severed = sim.severFixtureByUid('arm_root', 'test impact');
    expect(severed).toBe(2);
    expect(sim.fixtures.find((f) => f.meta.uid === 'arm_root')!.meta.broken).toBe(true);
    expect(tip.meta.broken).toBe(true);
    expect(sim.embeddedSpecks.filter((s) => s.fixtureUid === 'arm_tip_cork').length).toBe(0);
    expect(sim.dustCaptured).toBe(0);
    expect(sim.dustSalvageValue).toBe(0);
    expect(sim.microCaptured).toBe(0);
  });

  it('keeps an outer wing attached when a structural truss braces it after its primary root shears', () => {
    const state = makeTestState('compact');
    // Same 2-panel arm, EXCEPT braced from the tank to the tip with a real Truss Strut!
    state.currentBlueprint.panels.push(
      { uid: 'arm_root', a: { x: 1.2, y: 3.3 }, b: { x: 4.0, y: 3.3 }, material: 'aluminum', thickness: 0.2 },
      { uid: 'arm_tip_cork', a: { x: 4.0, y: 3.3 }, b: { x: 6.5, y: 4.5 }, material: 'cork', thickness: 0.24 }
    );
    state.currentBlueprint.trusses.push({
      uid: 'brace_tip',
      a: { x: 0.8, y: 1.0 },
      b: { x: 6.5, y: 4.5 },
    });
    const sim = new FlightSimulation(state);

    const severed = sim.severFixtureByUid('arm_root', 'test impact');
    expect(severed).toBe(1);
    expect(sim.fixtures.find((f) => f.meta.uid === 'arm_root')!.meta.broken).toBe(true);
    expect(sim.fixtures.find((f) => f.meta.uid === 'arm_tip_cork')!.meta.broken).toBe(false);
  });

  it('prevents mega-wide cork wings from exploiting thousands of dollars in one VLEO launch', () => {
    const state = makeTestState('compact');
    // Bolt 4 wide extra cork wings (16m+ span!) braced with trusses
    state.currentBlueprint.panels.push(
      { uid: 'w1', a: { x: -2.5, y: 5.0 }, b: { x: -7.5, y: 5.0 }, material: 'cork', thickness: 0.22 },
      { uid: 'w2', a: { x: 2.5, y: 5.0 }, b: { x: 7.5, y: 5.0 }, material: 'cork', thickness: 0.22 },
      { uid: 'w3', a: { x: -7.5, y: 5.0 }, b: { x: -12.0, y: 5.5 }, material: 'cork', thickness: 0.22 },
      { uid: 'w4', a: { x: 7.5, y: 5.0 }, b: { x: 12.0, y: 5.5 }, material: 'cork', thickness: 0.22 }
    );
    const sim = new FlightSimulation(state);
    sim.debris = [];
    sim.igniteAutopilot();
    for (let i = 0; i < 220 * 60; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
      if (sim.finished) break;
    }
    expect(sim.finished).toBe(true);
    // Bounded, reasonable payout — never thousands of dollars!
    expect(sim.summary!.netCash).toBeLessThan(500);
  });

  it('provides snappy SAS angular damping when manual rotation keys are released', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.sasEnabled = true;
    sim.launched = true;
    sim.originY += 260; // place in orbital flight off the pad clamp
    sim.debris = []; // isolate SAS damping from random debris collisions

    // Spin craft manually with D for 0.4s
    for (let i = 0; i < 24; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: true,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }
    const peakSpin = Math.abs(sim.craftBody.getAngularVelocity());
    expect(peakSpin).toBeGreaterThan(1.2);

    // Release rotation keys for 0.6s -> SAS should brake angular velocity cleanly near zero
    for (let i = 0; i < 36; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }
    expect(Math.abs(sim.craftBody.getAngularVelocity())).toBeLessThan(0.25);
  });

  it('prevents stacking parts inside existing parts while allowing flush-snapped 1x1 connector blocks', () => {
    const bp = createStarterScoopBlueprint();
    // Stacking a tank dead-center inside existing tank_small (0, 0.35) must be rejected
    expect(doesPartOverlapBlueprint(bp, 'tank_small', 0, 0.35, 0)).toBe(true);
    // Placing a 1x1 connector_cube flush on the right side of tank_small (width 1.6 -> edge 0.8, cube half 0.5 -> x=1.3) must be allowed!
    expect(doesPartOverlapBlueprint(bp, 'connector_cube', 1.3, 0.35, 0)).toBe(false);
    // Placing it 0.3m inside the tank (x=1.0) must be rejected
    expect(doesPartOverlapBlueprint(bp, 'connector_cube', 1.0, 0.35, 0)).toBe(true);
  });

  it('gently pulls debris with RMB magnetic tractor beam without instantaneously halting momentum', () => {
    const state = makeTestState('compact');
    // Mount a magnet_coil flush on right of tank via connector_cube
    state.currentBlueprint.parts.push(
      { uid: 'conn1', defId: 'connector_cube', x: 1.3, y: 0.35, rotation: 0, stage: 1 },
      { uid: 'mag1', defId: 'magnet_coil', x: 2.45, y: 0.35, rotation: 0, stage: 1 }
    );
    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.autoDefenseEnabled = false;
    sim.launched = true;
    sim.originY += 260;
    sim.debris = [];

    const craftPos = sim.getCraftWorldPos();
    const targetDebris = {
      id: 'tractor_test_bolt',
      tier: 'small' as const,
      shellId: 'vleo',
      x: craftPos.x + 12,
      y: craftPos.y + 4,
      vx: 0,
      vy: 28, // moving upward quickly — tractor should curve it, NOT instantly freeze it!
      angle: 0,
      omega: 0,
      mass: 2.5,
      radius: 0.35,
      material: 'steel bolt',
      color: '#f5b942',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    sim.debris.push(targetDebris);

    // Pull leftward (-X) toward craft for 0.1s -> must still retain most of its upward vy momentum!
    for (let i = 0; i < 6; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: true,
        aimWorldX: i < 2 ? targetDebris.x : craftPos.x,
        aimWorldY: i < 2 ? targetDebris.y : craftPos.y + 4,
      });
    }
    expect(sim.tractorTarget?.id).toBe('tractor_test_bolt');
    expect(targetDebris.vy).toBeGreaterThan(18); // momentum preserved, not insta-stopped!

    // Continue pulling for ~0.6s -> vx visibly accelerates toward the cursor (-X)
    for (let i = 0; i < 36; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: true,
        aimWorldX: craftPos.x,
        aimWorldY: targetDebris.y,
      });
    }
    expect(targetDebris.vx).toBeLessThan(-4);
  });

  it('automatically tracks and fires Point-Defense cannon at fast incoming impact threats', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.autoDefenseEnabled = true;
    sim.launched = true;
    sim.originY += 260;
    sim.debris = [];

    const craftPos = sim.getCraftWorldPos();
    // High-speed incoming bolt heading directly into the craft from 34m away
    const threat = {
      id: 'pd_threat_bolt',
      tier: 'small' as const,
      shellId: 'vleo',
      x: craftPos.x + 34,
      y: craftPos.y + 1.5,
      vx: -36,
      vy: 0,
      angle: 0,
      omega: 4,
      mass: 1.4,
      radius: 0.38,
      material: 'hypervelocity bolt',
      color: '#ff6f7d',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    sim.debris.push(threat);

    const startAmmo = sim.ammo;
    let lockedThreat = false;
    for (let i = 0; i < 55; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false, // hands-off — Point-Defense must fire automatically!
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
      if (sim.pdTarget?.id === 'pd_threat_bolt') lockedThreat = true;
    }

    expect(lockedThreat).toBe(true);
    expect(sim.ammo).toBeLessThan(startAmmo);
    // Point-Defense intercept should slow the incoming bolt down significantly (vx less negative than -36)
    expect(threat.vx).toBeGreaterThan(-32);
  });

  it('affixes large catalog objects to Mag-Lock Salvage Clamps, shifts CoM/mass, and releases cleanly on [J] or shear', () => {
    const state = makeTestState('compact');
    // Mount a 1x1 connector + Mag-Lock Clamp on the right flank (asymmetric!)
    state.currentBlueprint.parts.push(
      { uid: 'conn_r', defId: 'connector_cube', x: 1.3, y: 0.35, rotation: 0, stage: 1 },
      { uid: 'clamp_r', defId: 'mag_clamp', x: 2.5, y: 0.35, rotation: 0, stage: 2 }
    );
    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.autoDefenseEnabled = false;
    sim.launched = true;
    sim.originY += 260;
    sim.debris = [];

    const massBefore = sim.craftBody.getMass();
    const comBeforeX = sim.craftBody.getLocalCenter().x;

    const catEntry = getCatalogEntryByNumber(12345);
    const craftPos = sim.getCraftWorldPos();
    // Place catalog derelict gently next to the right-side Mag-Lock Clamp pocket
    sim.debris.push({
      id: `cat_${catEntry.catalogId}`,
      tier: 'catalog',
      shellId: 'vleo',
      x: craftPos.x + 2.5,
      y: craftPos.y + 1.5,
      vx: 0,
      vy: 0,
      angle: 0,
      omega: 0,
      mass: catEntry.mass,
      radius: catEntry.radius,
      material: catEntry.material,
      color: '#b191ff',
      catalog: catEntry,
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    });

    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: 0,
      aimWorldY: 2000,
    });

    expect(sim.clampedObjects.length).toBe(1);
    expect(sim.clampedObjects[0].catalog?.catalogId).toBe(catEntry.catalogId);
    // Real physics: craft mass grew by the derelict's mass & CoM shifted right (+X)!
    expect(sim.craftBody.getMass()).toBeGreaterThan(massBefore + catEntry.mass * 0.85);
    expect(sim.craftBody.getLocalCenter().x).toBeGreaterThan(comBeforeX + 0.15);

    // Release clamps with [J] -> returns object cleanly back into free-floating debris & restores craft mass!
    const released = sim.releaseMagClamps();
    expect(released).toBe(1);
    expect(sim.clampedObjects.length).toBe(0);
    expect(sim.craftBody.getMass()).toBeLessThan(massBefore + 25);
    expect(sim.debris.some((d) => !d.removed && d.catalog?.catalogId === catEntry.catalogId)).toBe(true);
  });

  it('deploys a Drag-Sail [V] onto a nearby derelict, credits de-orbit bounty, and brakes it continuously', () => {
    const state = makeTestState('compact');
    state.currentBlueprint.parts.push({
      uid: 'sail_pod',
      defId: 'dragsail_launcher',
      x: -1.35,
      y: 0.35,
      rotation: 0,
      stage: 1,
    });
    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.autoDefenseEnabled = false;
    sim.launched = true;
    sim.originY += 260;
    sim.debris = [];

    const catEntry = getCatalogEntryByNumber(55555);
    const craftPos = sim.getCraftWorldPos();
    const derelict = {
      id: `cat_${catEntry.catalogId}`,
      tier: 'catalog' as const,
      shellId: 'vleo',
      x: craftPos.x + 22,
      y: craftPos.y + 4,
      vx: 118,
      vy: 0,
      angle: 0,
      omega: 0,
      mass: catEntry.mass,
      radius: catEntry.radius,
      material: catEntry.material,
      color: '#b191ff',
      catalog: catEntry,
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    sim.debris.push(derelict);

    expect(sim.dragSailCharges).toBe(4);
    const ok = sim.deployDragSail();
    expect(ok).toBe(true);
    expect(sim.dragSailCharges).toBe(3);
    expect(sim.catalogDeorbited.some((c) => c.catalogId === catEntry.catalogId)).toBe(true);
    expect(sim.liveBountyEarned).toBeGreaterThan(0);

    // Step 1 second -> deployed drag-sail visibly brakes orbital velocity!
    for (let i = 0; i < 60; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }
    expect(derelict.vx).toBeLessThan(115);
  });

  it('triggers Impact Slow-Mo Cam on structural shear and respects the disable setting', () => {
    const state = makeTestState('compact');
    state.scaleConfig.impactSlowMoEnabled = true;
    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.originY += 260;

    sim.severFixtureByUid('pan1', 'impact fracture');
    expect(sim.impactFocus).not.toBeNull();
    expect(sim.impactFocus?.severity).toBe('shear');

    // Verify time slows significantly (elapsed sim time << real wall-clock time during slow-mo)
    const simTimeBefore = sim.elapsedSec;
    for (let i = 0; i < 30; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }
    const simDelta = sim.elapsedSec - simTimeBefore;
    expect(simDelta).toBeLessThan(0.18); // 0.5s real time ran at ~0.14x -> ~0.07s sim time!

    // When disabled in Scale Settings, shearing should NOT activate slow-mo
    const stateOff = makeTestState('compact');
    stateOff.scaleConfig.impactSlowMoEnabled = false;
    const simOff = new FlightSimulation(stateOff);
    simOff.launched = true;
    simOff.originY += 260;
    simOff.severFixtureByUid('pan1', 'impact fracture');
    expect(simOff.impactFocus).toBeNull();
  });

  it('computes interstage connection seams between flush rocket/block parts and drops seams when parts shear', () => {
    const bp = createStarterScoopBlueprint();
    const seams = computePartConnections(bp.parts);
    // Pod->Tank1, Tank1->Tank2, Tank2->Engine, Pod->CorkBumper should all form seams!
    expect(seams.length).toBeGreaterThanOrEqual(4);
    expect(seams.some((s) => s.kind === 'fuel_collar')).toBe(true);
    expect(seams.some((s) => s.kind === 'mount_collar')).toBe(true);

    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    const initialSeams = sim.partSeams.length;
    expect(initialSeams).toBeGreaterThanOrEqual(4);
    // Shearing cork_bumper (p6) should immediately drop its connection seam with pod_starter!
    sim.severFixtureByUid('p6', 'test shear');
    expect(sim.partSeams.length).toBeLessThan(initialSeams);
  });

  it('triggers slow-mo thermal warning cam when heat buildup crosses threshold so player can react', () => {
    const state = makeTestState('compact');
    state.scaleConfig.impactSlowMoEnabled = true;
    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.launched = true;
    sim.originY += 260;
    sim.debris = [];

    // Push craft well above safe speed band under active thrust to cause real overspeed thermal buildup
    sim.craftBody.setLinearVelocity(planck.Vec2(190, 0));
    sim.throttle = 0.8;
    let heatSlowMoSeen = false;
    for (let i = 0; i < 180; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
      if (sim.impactFocus?.severity === 'heat') {
        heatSlowMoSeen = true;
        break;
      }
    }
    expect(heatSlowMoSeen).toBe(true);
    expect(sim.impactFocus?.timeScale).toBeLessThan(0.35);
  });

  it('provides centered side hardpoints on fuel tanks and keeps side connection seams flush vertical', () => {
    for (const tankId of ['tank_small', 'tank_large', 'tank_jumbo']) {
      const hps = PARTS[tankId].hardpoints;
      expect(hps.some((h) => h.id === 'ml' && h.y === 0 && h.x < 0)).toBe(true);
      expect(hps.some((h) => h.id === 'mr' && h.y === 0 && h.x > 0)).toBe(true);
    }

    // Mounting a 1x1 connector on the upper-left hardpoint (tl, y=+0.65) of tank_small must produce a flush vertical collar!
    const seams = computePartConnections([
      { uid: 'tank', defId: 'tank_small', x: 0, y: 0, rotation: 0 },
      { uid: 'cube', defId: 'connector_cube', x: -1.3, y: 0.65, rotation: 0 },
    ]);
    expect(seams.length).toBe(1);
    // Seam runs vertically (|cos(angle)| ~ 0, |sin(angle)| ~ 1)
    expect(Math.abs(Math.cos(seams[0].angle))).toBeLessThan(0.01);
  });

  it('extracts a part and its attached downstream subtree when moving in Blueprint Bench', () => {
    const bp = createStarterScoopBlueprint();
    // Attach a side branch: connector_cube -> mag_clamp + panel on the right flank of tank p2
    bp.parts.push(
      { uid: 'side_conn', defId: 'connector_cube', x: 1.3, y: 0.35, rotation: 0, stage: 1 },
      { uid: 'side_clamp', defId: 'mag_clamp', x: 2.5, y: 0.35, rotation: 0, stage: 2 }
    );
    bp.panels.push({
      uid: 'side_wing',
      a: { x: 1.3, y: 0.85 },
      b: { x: 2.8, y: 2.2 },
      material: 'cork',
      thickness: 0.24,
    });

    const sub = getAttachedSubtreeUids(bp, 'side_conn');
    expect(sub.has('side_conn')).toBe(true);
    expect(sub.has('side_clamp')).toBe(true);
    expect(sub.has('side_wing')).toBe(true);
    // Main rocket core stays stationary!
    expect(sub.has('p1')).toBe(false);
    expect(sub.has('p2')).toBe(false);
  });

  it('makes outer orbital rings (SSO-X / GEO) lethal to unarmored starter craft while Whipple/Bulkheads mitigate damage', () => {
    const makeSeededRng = (seedStart: number) => {
      let s = seedStart;
      return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 0x100000000;
      };
    };

    const randSpy = vi.spyOn(Math, 'random').mockImplementation(makeSeededRng(424242));
    try {
      const stateStarter = makeTestState('compact');
      stateStarter.currentFlightPlan.stayInLowestRing = false;
      stateStarter.currentFlightPlan.targetShellId = 'geo';
      const simStarter = new FlightSimulation(stateStarter);
      simStarter.guidanceEnabled = false;
      simStarter.autoDefenseEnabled = false;
      simStarter.launched = true;
      // Place starter craft directly into GEO graveyard
      simStarter.originY = stateStarter.scaleConfig.planetRadius + stateStarter.scaleConfig.shells[4].targetAlt;
      simStarter.debris = [];

      const startHullStarter = simStarter.getHullHealthRatio();
      const startDebrisCount = simStarter.debris.length;
      for (let i = 0; i < 6 * 60; i++) {
        simStarter.step(1 / 60, {
          throttleUp: false,
          throttleDown: false,
          rotateLeft: false,
          rotateRight: false,
          fireGun: false,
          magnetActive: false,
          aimWorldX: 0,
          aimWorldY: 4000,
        });
      }
      const starterDamageTaken = startHullStarter - simStarter.getHullHealthRatio();
      expect(starterDamageTaken).toBeGreaterThan(0.05); // unarmored starter craft is rapidly shredded
      expect(simStarter.debris.length).toBeGreaterThan(startDebrisCount); // cross-orbit hypervelocity bolts spawned!

      // Reset to identical RNG stream so armored craft faces the exact same storm!
      randSpy.mockImplementation(makeSeededRng(424242));

      // Compare with Whipple + Bulkhead + Rotary PD armored craft (all structurally attached!)
      const stateArmored = makeTestState('compact');
      stateArmored.currentBlueprint.parts.push(
        { uid: 'arm_bulk', defId: 'bulkhead_2x1', x: 0, y: 3.98, rotation: 0, stage: 1 },
        { uid: 'arm_pd', defId: 'pd_rotary', x: 1.3, y: 2.2, rotation: 0, stage: 1 }
      );
      // Anchor symmetric Whipple shields properly from tank p3 flanks to truss tips
      stateArmored.currentBlueprint.panels.push(
        {
          uid: 'arm_whip_r',
          a: { x: 0.8, y: -1.85 },
          b: { x: 2.5, y: 5.0 },
          material: 'whipple',
          thickness: 0.32,
        },
        {
          uid: 'arm_whip_l',
          a: { x: -0.8, y: -1.85 },
          b: { x: -2.5, y: 5.0 },
          material: 'whipple',
          thickness: 0.32,
        }
      );
      const simArmored = new FlightSimulation(stateArmored);
      simArmored.guidanceEnabled = false;
      simArmored.autoDefenseEnabled = true;
      simArmored.launched = true;
      simArmored.originY = stateArmored.scaleConfig.planetRadius + stateArmored.scaleConfig.shells[4].targetAlt;
      simArmored.debris = [];

      const startHullArmored = simArmored.getHullHealthRatio();
      for (let i = 0; i < 6 * 60; i++) {
        simArmored.step(1 / 60, {
          throttleUp: false,
          throttleDown: false,
          rotateLeft: false,
          rotateRight: false,
          fireGun: false,
          magnetActive: false,
          aimWorldX: 0,
          aimWorldY: 4000,
        });
      }
      const armoredDamageTaken = startHullArmored - simArmored.getHullHealthRatio();
      expect(armoredDamageTaken).toBeLessThan(starterDamageTaken * 0.5);
    } finally {
      randSpy.mockRestore();
    }
  });

  it('scales moving debris trail length and color tier smoothly by relative speed', () => {
    const calm = getSpeedTrailStyle(6, 12);
    const brisk = getSpeedTrailStyle(28, 12);
    const fast = getSpeedTrailStyle(68, 12);
    const ejected = getSpeedTrailStyle(45, 12, true);

    expect(calm.tier).toBe('calm');
    expect(brisk.tier).toBe('brisk');
    expect(fast.tier).toBe('fast');
    expect(brisk.lengthPx).toBeGreaterThan(calm.lengthPx);
    expect(fast.lengthPx).toBeGreaterThan(brisk.lengthPx);
    expect(fast.alpha).toBeGreaterThan(calm.alpha);
    expect(ejected.rgb).toBe('60, 227, 150');
  });

  it('launches active autonomous missions concurrently with the player and applies mutual damage on collision', () => {
    const state = makeTestState('compact');
    // Unlock and activate Pad 02 (Steppe Autonomous Range)
    const pad2 = state.launchSites.find((ls) => ls.id === 'pad_east')!;
    pad2.unlocked = true;
    pad2.active = true;
    pad2.assignedBlueprintName = 'AutoNav Sweeper Mk1';
    pad2.assignedTargetShellId = 'vleo';
    pad2.provenCashPerCycle = 380;

    const sim = new FlightSimulation(state);
    expect(sim.autoCrafts.length).toBe(1);
    const ac = sim.autoCrafts[0];
    expect(ac.phase).toBe('pad');
    expect(ac.waypoints.length).toBeGreaterThan(20);

    // Ignite player launch -> autonomous drone must launch concurrently and climb into orbit!
    sim.igniteAutopilot();
    for (let i = 0; i < 16 * 60; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }
    const autoAlt = Math.hypot(ac.x, ac.y) - state.scaleConfig.planetRadius;
    expect(ac.phase === 'ascent' || ac.phase === 'orbit').toBe(true);
    expect(autoAlt).toBeGreaterThan(150);

    // Now test a direct mid-air collision between player craft and the autonomous drone!
    sim.guidanceEnabled = false;
    sim.debris = [];
    const craftPos = sim.getCraftWorldPos();
    const craftVel = sim.getCraftWorldVel();
    // Place AUTO-02 right ahead along +X closing at 42 m/s toward player craft
    ac.x = craftPos.x + 12;
    ac.y = craftPos.y;
    ac.vx = craftVel.x - 42;
    ac.vy = craftVel.y;
    if (ac.body) {
      sim.world.destroyBody(ac.body);
      ac.body = null;
    }

    const hullBefore = sim.getHullHealthRatio();
    const autoHpBefore = ac.hp;
    for (let i = 0; i < 60; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
      if (sim.autoDroneCollisions > 0) break;
    }

    expect(sim.autoDroneCollisions).toBeGreaterThanOrEqual(1);
    expect(ac.damagedByPlayer).toBe(true);
    expect(ac.hp).toBeLessThan(autoHpBefore);
    expect(sim.getHullHealthRatio()).toBeLessThan(hullBefore);

    // Debrief must record the collision repair cost & damaged site ID
    sim.abortAndFinish();
    expect(sim.summary).not.toBeNull();
    expect(sim.summary!.autoDroneCollisions).toBeGreaterThanOrEqual(1);
    expect(sim.summary!.autoDroneDamageCost).toBeGreaterThan(0);
    expect(sim.summary!.damagedAutoSiteIds).toContain('pad_east');
  });

  it('populates curated historical and comical artifacts with educational facts, comedic notes, and SVG sprites', () => {
    expect(CURATED_ARTIFACTS.length).toBeGreaterThanOrEqual(20);
    expect(CURATED_ARTIFACTS.some((a) => a.origin === 'historical')).toBe(true);
    expect(CURATED_ARTIFACTS.some((a) => a.origin === 'comical')).toBe(true);

    for (const art of CURATED_ARTIFACTS) {
      const resolved = getCatalogEntryByNumber(art.catalogNumber);
      expect(resolved.catalogId).toBe(art.catalogId);
      expect(resolved.educationalFact && resolved.educationalFact.length > 30).toBe(true);
      expect(resolved.comedicNote && resolved.comedicNote.length > 15).toBe(true);
      const svg = getDebrisSvgMarkup(art.shape);
      expect(svg.startsWith('<svg')).toBe(true);
    }

    // Previously de-orbited curated objects can still spawn for Museum capture,
    // while already-exhibited Museum items are excluded from re-spawning!
    const state = makeTestState('compact');
    const glove = getCuratedArtifactById('OBJ-01390')!;
    state.recoveredCatalog.push({
      catalogId: glove.catalogId,
      name: glove.name,
      category: glove.category,
      story: glove.story,
      method: 'museum',
      rewardCash: glove.salvageValue,
      rewardResearch: glove.researchValue,
      missionNumber: 1,
    });
    const sim = new FlightSimulation(state);
    expect(sim.debris.some((d) => d.catalog?.catalogId === 'OBJ-01390')).toBe(false);
    expect(sim.debris.some((d) => d.catalog?.origin === 'historical' || d.catalog?.origin === 'comical')).toBe(true);
  });

  it('credits forced orbital exit as a Discovery payout and places Mag-Lock home returns into Museum exhibits', () => {
    const state = makeTestState('compact');
    state.currentBlueprint.parts.push({
      uid: 'clamp1',
      defId: 'mag_clamp',
      x: 1.4,
      y: 0.35,
      rotation: 0,
      stage: 1,
    });

    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.launched = true;
    sim.debris = [];

    // 1. Place Ed White's Glove on an outward escape trajectory -> must pay out & log catalogExited!
    const glove = getCuratedArtifactById('OBJ-01390')!;
    const rOrb = state.scaleConfig.planetRadius + 300;
    const vEsc = Math.sqrt((2 * sim.mu) / rOrb) * 1.15;
    sim.debris.push({
      id: 'cat_OBJ-01390',
      tier: 'catalog',
      shellId: 'vleo',
      x: 0,
      y: rOrb,
      vx: 0,
      vy: vEsc, // straight outward above escape velocity!
      angle: 0,
      omega: 0.4,
      mass: glove.mass,
      radius: glove.radius,
      material: glove.material,
      color: '#c8b2ff',
      catalog: { ...glove },
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    });

    // 2. Place Launchpad Lawn Flamingo right in front of the Mag-Lock clamp jaws to affix it!
    const flamingo = getCuratedArtifactById('OBJ-77701')!;
    sim.originY = state.scaleConfig.planetRadius + 2.0; // low hover right above Home Pad
    sim.craftBody.setLinearVelocity(planck.Vec2(0, 0));
    const craftPos = sim.getCraftWorldPos();
    sim.debris.push({
      id: 'cat_OBJ-77701',
      tier: 'catalog',
      shellId: 'vleo',
      x: craftPos.x + 1.4,
      y: craftPos.y + 1.5,
      vx: 0,
      vy: 0,
      angle: 0,
      omega: 0,
      mass: flamingo.mass,
      radius: flamingo.radius,
      material: flamingo.material,
      color: '#ff9de2',
      catalog: { ...flamingo },
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    });

    for (let i = 0; i < 6; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }

    // Glove boosted out of orbit must credit bounty + Discovery entry!
    expect(sim.catalogExited.some((c) => c.catalogId === 'OBJ-01390')).toBe(true);
    expect(sim.liveBountyEarned).toBeGreaterThan(0);

    // Flamingo must be affixed to the Mag-Lock Clamp!
    expect(sim.clampedObjects.some((c) => c.catalog?.catalogId === 'OBJ-77701')).toBe(true);

    // Finish safe landing on pad -> Flamingo goes into catalogMuseumReturned!
    sim.abortAndFinish();
    expect(sim.summary?.outcome).toBe('landed');
    expect(sim.summary?.catalogMuseumReturned.some((c) => c.catalogId === 'OBJ-77701')).toBe(true);
    expect(sim.summary?.catalogExited.some((c) => c.catalogId === 'OBJ-01390')).toBe(true);
  });

  it('enforces linked 19-node tech tree prerequisites, Field-Data RP discounts, passives, and complete Builder part groups', () => {
    expect(TECH_TREE.length).toBe(19);
    // Verify every node occupies a unique (col, row) grid coordinate
    const coords = new Set(TECH_TREE.map((t) => `${t.col},${t.row}`));
    expect(coords.size).toBe(TECH_TREE.length);

    const corkPlus = TECH_TREE.find((t) => t.id === 'tech_cork_plus')!;
    const grapple = TECH_TREE.find((t) => t.id === 'tech_grapple')!;
    const aerogel = TECH_TREE.find((t) => t.id === 'tech_aerogel')!;
    const whipple = TECH_TREE.find((t) => t.id === 'tech_whipple')!;
    const defense = TECH_TREE.find((t) => t.id === 'tech_defense')!;
    const autopilot = TECH_TREE.find((t) => t.id === 'tech_autopilot')!;
    const heavyLift = TECH_TREE.find((t) => t.id === 'tech_heavy_lift')!;

    // Tier 1 branches off starter root -> immediately researchable
    expect(isTechResearchable(corkPlus, [])).toBe(true);
    expect(isTechResearchable(grapple, [])).toBe(true);

    // Tier 2 Aerogel requires Reinforced Cork first; Tier 3 Whipple requires Aerogel
    expect(isTechResearchable(aerogel, [])).toBe(false);
    expect(getMissingTechPrereqs(aerogel, []).map((m) => m.id)).toEqual(['tech_cork_plus']);
    expect(isTechResearchable(aerogel, ['tech_cork_plus'])).toBe(true);
    expect(isTechResearchable(whipple, ['tech_cork_plus', 'tech_aerogel'])).toBe(true);

    // Tier 4 Autonomous Fleet requires BOTH Whipple AND Defense
    expect(isTechResearchable(autopilot, ['tech_cork_plus', 'tech_aerogel', 'tech_whipple'])).toBe(false);
    expect(
      getMissingTechPrereqs(autopilot, ['tech_cork_plus', 'tech_aerogel', 'tech_whipple']).map((m) => m.id)
    ).toEqual([defense.id]);
    expect(
      isTechResearchable(autopilot, ['tech_cork_plus', 'tech_aerogel', 'tech_whipple', 'tech_defense'])
    ).toBe(true);

    // Tier 5 Heavy Lift requires Heat Shield + Ion Propulsion
    expect(getMissingTechPrereqs(heavyLift, []).map((m) => m.id)).toEqual(['tech_heatshield', 'tech_ion']);

    // Field-Data Research Goals discount effective RP cost when earned
    const state = makeTestState('compact');
    expect(isTechFieldGoalMet('tech_cork_plus', state)).toBe(false);
    expect(getEffectiveTechResearchCost(corkPlus, state)).toBe(corkPlus.researchCost);
    state.fieldMilestones = ['cork_worn', 'grapple_catch'];
    expect(isTechFieldGoalMet('tech_cork_plus', state)).toBe(true);
    expect(getEffectiveTechResearchCost(corkPlus, state)).toBeLessThan(corkPlus.researchCost);

    // Passive upgrades scale properly & Cork cost discount reflects in computeCraftStats
    const passives = getUnlockedPassives(['tech_cork_plus', 'tech_ion', 'tech_fleet_ops']);
    expect(passives.corkWearMul).toBeLessThan(1);
    expect(passives.orbitalDvMul).toBeGreaterThan(1);
    expect(passives.fleetCycleSpeedMul).toBeGreaterThan(1);

    const bp = createStarterScoopBlueprint();
    const baseStats = computeCraftStats(bp, state.scaleConfig, []);
    const upgradedStats = computeCraftStats(bp, state.scaleConfig, ['tech_cork_plus', 'tech_ion']);
    expect(upgradedStats.totalCost).toBeLessThan(baseStats.totalCost);
    expect(upgradedStats.deltaV).toBeGreaterThan(baseStats.deltaV);

    // Every Rocket & Collector part belongs to exactly one collapsible Builder PART_GROUP!
    const groupedIds = PART_GROUPS.flatMap((g) => g.partIds);
    const allPartIds = Object.keys(PARTS);
    expect(new Set(groupedIds).size).toBe(groupedIds.length);
    for (const pid of allPartIds) {
      expect(groupedIds).toContain(pid);
    }
  });

  it('supports selectable contracts that expire by launches flown (never wall-clock!) with zero penalty and guarantees requested Museum artifacts spawn', () => {
    const state = makeTestState('compact');
    const t0 = 1_700_000_000_000;
    ensureContractOffers(state, t0, true);
    expect(state.contractOffers!.length).toBe(OFFER_POOL_SIZE);
    expect(state.contractOffers!.some((o) => o.source === 'museum')).toBe(true);
    expect(state.contractOffers!.some((o) => o.source === 'agency')).toBe(true);

    // Accept a Museum offer -> sets launch-based window (6 launches) & refills board
    const museumOffer = state.contractOffers!.find((o) => o.source === 'museum' && o.targetCatalogId)!;
    const targetCatId = museumOffer.targetCatalogId!;
    const expectedShell = getContractExpectedShellId(museumOffer);
    expect(acceptContractOffer(state, museumOffer.id, t0)).toBe(true);
    expect(state.contracts.length).toBe(1);
    expect(state.contracts[0].remainingLaunches).toBe(MUSEUM_CONTRACT_LAUNCHES);
    expect(state.contractOffers!.length).toBe(OFFER_POOL_SIZE);

    // Launching with this active Museum contract guarantees the requested artifact spawns in its orbital band!
    state.currentFlightPlan.targetShellId = expectedShell;
    state.currentFlightPlan.stayInLowestRing = expectedShell === 'vleo';
    const sim = new FlightSimulation(state);
    expect(sim.debris.some((d) => d.catalog?.catalogId === targetCatId && d.shellId === expectedShell)).toBe(true);

    // Closing the tab for hours / days NEVER expires contracts via wall-clock!
    const cashBefore = state.cash;
    const rpBefore = state.research;
    pruneExpiredContracts(state, t0 + CONTRACT_DURATION_MS * 48);
    expect(state.contracts.length).toBe(1);

    // Advancing completed launches counts down cleanly and quietly expires at 0 with ZERO penalty!
    for (let i = 0; i < MUSEUM_CONTRACT_LAUNCHES; i++) {
      advanceContractLaunches(state, t0 + i * 1000);
    }
    expect(state.contracts.length).toBe(0);
    expect(state.cash).toBe(cashBefore);
    expect(state.research).toBe(rpBefore);

    // Accepting an agency offer uses 5-launch window and dismissing incurs zero penalty
    const agencyOffer = state.contractOffers!.find((o) => o.source === 'agency')!;
    expect(acceptContractOffer(state, agencyOffer.id, t0 + 50000)).toBe(true);
    expect(state.contracts[0].remainingLaunches).toBe(CONTRACT_DEFAULT_LAUNCHES);
    expect(abandonActiveContract(state, agencyOffer.id)).toBe(true);
    expect(state.contracts.length).toBe(0);
    expect(state.cash).toBe(cashBefore);
  });

  it('launches actual blueprinted craft on autonomous pads and respects paused pads', () => {
    const state = makeTestState('compact');
    const customBp = createStarterScoopBlueprint();
    customBp.name = 'Wide-Wing Custom Tug';
    customBp.parts.push({
      uid: 'custom_mag',
      defId: 'mag_clamp',
      x: 1.4,
      y: 0.35,
      rotation: 0,
      stage: 1,
    });

    const padEast = state.launchSites.find((ls) => ls.id === 'pad_east')!;
    padEast.unlocked = true;
    padEast.active = true;
    padEast.paused = false;
    padEast.assignedBlueprintName = customBp.name;
    padEast.assignedBlueprint = JSON.parse(JSON.stringify(customBp));
    padEast.assignedTargetShellId = 'vleo';

    const padWest = state.launchSites.find((ls) => ls.id === 'pad_west')!;
    padWest.unlocked = true;
    padWest.active = true;
    padWest.paused = true; // paused pad should NOT launch!
    padWest.assignedBlueprintName = 'Paused Drone';
    padWest.assignedBlueprint = createBootstrapBlueprint();
    padWest.assignedTargetShellId = 'leo';

    const sim = new FlightSimulation(state);
    expect(sim.autoCrafts.length).toBe(1);
    const ac = sim.autoCrafts[0];
    expect(ac.blueprint.name).toBe('Wide-Wing Custom Tug');
    expect(ac.blueprint.parts.some((p) => p.defId === 'mag_clamp')).toBe(true);
    expect(ac.partSeams.length).toBeGreaterThanOrEqual(4);
    expect(ac.halfW).toBeGreaterThan(1.5);
  });

  it('thins orbital debris and softens outer hazards as persistent ringCleanup rises, and credits ringCleanupGained', () => {
    const dirtyState = makeTestState('compact');
    dirtyState.ringCleanup = createDefaultRingCleanup();
    const simDirty = new FlightSimulation(dirtyState);
    const dirtyVleoCount = simDirty.debris.filter((d) => d.shellId === 'vleo' && !d.catalog).length;

    const cleanState = makeTestState('compact');
    cleanState.ringCleanup = { vleo: 90, leo: 0, shrapnel: 0, meo: 0, geo: 85 };
    const simClean = new FlightSimulation(cleanState);
    const cleanVleoCount = simClean.debris.filter((d) => d.shellId === 'vleo' && !d.catalog).length;
    expect(cleanVleoCount).toBeLessThan(dirtyVleoCount * 0.65);

    // Crediting haul-home dust & fragments adds to ringCleanupGained on safe landing
    simDirty.launched = true;
    simDirty.dustCaptured = 30;
    simDirty.smallCaptured = 4;
    simDirty.originY = dirtyState.scaleConfig.planetRadius + 1.5;
    simDirty.craftBody.setLinearVelocity(planck.Vec2(0, 0));
    simDirty.abortAndFinish();
    expect(simDirty.summary?.outcome).toBe('landed');
    expect(simDirty.summary?.ringCleanupGained.vleo).toBeGreaterThan(5);
  });

  it('discovers the far-outskirts Moon Easter Egg when flying out to it and unlocks the Moon Dust exhibit', () => {
    const state = makeTestState('compact');
    const moon = getMoonWorldPos(state.scaleConfig);
    const outerMaxAlt = state.scaleConfig.shells[state.scaleConfig.shells.length - 1].maxAlt;
    // Moon sits far past GEO on the outskirts
    expect(Math.hypot(moon.x, moon.y)).toBeGreaterThan(state.scaleConfig.planetRadius + outerMaxAlt * 2.8);
    expect(MOON_DUST_EXHIBIT.catalogId).toBe('LUN-0001');
    expect(getDebrisSvgMarkup(MOON_DUST_EXHIBIT.shape).startsWith('<svg')).toBe(true);

    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.launched = true;
    sim.debris = [];
    // Position craft right off the Moon's cratered limb
    sim.originX = moon.x - moon.radius - 40;
    sim.originY = moon.y;
    sim.craftBody.setPosition(planck.Vec2(0, 0));
    sim.craftBody.setLinearVelocity(planck.Vec2(0, 0));

    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: moon.x,
      aimWorldY: moon.y,
    });

    expect(sim.moonDiscoveredNow).toBe(true);
    sim.abortAndFinish();
    expect(sim.summary?.moonDiscoveredNow).toBe(true);
  });

  it('generates reactive Orbital Gazette headlines for breakups, Wi-Fi return, Moon dust, and Victory finale', () => {
    const state = makeTestState('compact');
    state.ringCleanup = createDefaultRingCleanup();
    state.seenStoryEvents = [];
    state.newspapers = [];

    const baseSummary = {
      missionNumber: 1,
      outcome: 'crashed' as const,
      landingZone: null,
      touchdownSpeed: 40,
      durationSec: 45,
      dustCaptured: 0,
      microCaptured: 0,
      smallCaptured: 0,
      debrisVaporized: 0,
      debrisEjected: 0,
      catalogReturned: [],
      catalogMuseumReturned: [],
      catalogDeorbited: [],
      catalogExited: [],
      bountyEarnings: 0,
      salvageEarnings: 0,
      catalogBonus: 0,
      contractBonus: 0,
      partReuseRefund: 0,
      recoveryCost: 0,
      saltwaterPenalty: 0,
      restrictedFine: 0,
      autoDroneCollisions: 0,
      autoDroneDamageCost: 0,
      damagedAutoSiteIds: [],
      launchCostPaid: 200,
      netCash: -200,
      researchEarned: 0,
      playerDebrisCreated: null,
      kesslerEvents: 0,
      eligibleForAutomation: false,
      blueprintName: 'Cork Scoop Mk1',
      targetShellId: 'vleo',
      corkWornAway: false,
      conjunctionsPrevented: 0,
      moonDiscoveredNow: false,
      ringCleanupGained: createDefaultRingCleanup(),
    };

    // 1. First breakup -> "CLEANUP CREW LOCATES NEW SOURCE OF DEBRIS"
    const breakupIssue = evaluateMissionNewspaper(state, baseSummary, createDefaultRingCleanup());
    expect(breakupIssue?.headline).toContain('NEW SOURCE OF DEBRIS');

    // 2. VLEO crosses clean-patch threshold -> "INTERNET RETURNS FOR 11 SECONDS"
    const prev = { ...createDefaultRingCleanup(), vleo: 15 };
    state.ringCleanup = { ...createDefaultRingCleanup(), vleo: 40 };
    const wifiIssue = evaluateMissionNewspaper(
      state,
      { ...baseSummary, missionNumber: 2, outcome: 'landed' },
      prev
    );
    expect(wifiIssue?.headline).toContain('11 SECONDS');

    // 3. Moon discovered -> "CLEANERS DISPATCHED TO MOON"
    const moonIssue = evaluateMissionNewspaper(
      state,
      { ...baseSummary, missionNumber: 3, outcome: 'landed', moonDiscoveredNow: true },
      state.ringCleanup
    );
    expect(moonIssue?.headline).toContain('MOON');
    expect(moonIssue?.tag).toBe('moon');

    // 4. All 5 rings >= 80% -> Victory Finale "ORBIT CLEARED — WORLD'S WI-FI RESTORED"
    state.ringCleanup = {
      vleo: RING_CLEAN_TARGET,
      leo: RING_CLEAN_TARGET,
      shrapnel: RING_CLEAN_TARGET,
      meo: RING_CLEAN_TARGET,
      geo: RING_CLEAN_TARGET,
    };
    const victoryIssue = evaluateMissionNewspaper(
      state,
      { ...baseSummary, missionNumber: 12, outcome: 'landed' },
      prev
    );
    expect(victoryIssue?.tag).toBe('finale');
    expect(victoryIssue?.headline).toContain("WI-FI RESTORED");
  });

  it('guides a new player step-by-step through building the free 5-part Cork-Dart and flies it hands-free on Autopilot to safe touchdown', () => {
    const bp = createEmptyTutorialBlueprint();
    expect(bp.isBootstrap).toBe(true);
    expect(bp.parts.length).toBe(0);

    let step = evaluateTutorialBuildStep(bp, 'build_pod');
    expect(step).toBe('build_pod');

    const expectedOrder = ['build_pod', 'build_tank', 'build_engine', 'build_chute', 'build_cork'] as const;
    for (const s of expectedOrder) {
      expect(step).toBe(s);
      const target = getTutorialTargetPlacement(bp, step)!;
      expect(target).not.toBeNull();
      // Every guided placement target must be flush & non-overlapping in BuilderView!
      expect(doesPartOverlapBlueprint(bp, target.defId, target.x, target.y, target.rotation)).toBe(false);
      bp.parts.push({
        uid: `tut_${s}`,
        defId: target.defId,
        x: target.x,
        y: target.y,
        rotation: target.rotation,
        stage: PARTS[target.defId].defaultStage ?? 1,
      });
      step = evaluateTutorialBuildStep(bp, step);
    }

    expect(step).toBe('launch_ready');

    // Verify 3-stop Flightplan Map tour steps chain cleanly into guided launch
    expect(isFlightplanTutorialStep('plan_map')).toBe(true);
    expect(TUTORIAL_PLAN_SPECS.plan_map.nextStep).toBe('plan_route');
    expect(TUTORIAL_PLAN_SPECS.plan_route.nextStep).toBe('plan_fuel');
    expect(TUTORIAL_PLAN_SPECS.plan_fuel.nextStep).toBe('flight_ignite');
    expect(evaluateTutorialBuildStep(bp, 'plan_route')).toBe('plan_route');

    const state = makeTestState('compact');
    state.tutorialStep = 'flight_ignite';
    state.currentBlueprint = bp;
    state.currentFlightPlan = {
      targetShellId: 'vleo',
      orbitLoops: 0.78,
      stayInLowestRing: true,
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.18,
    };

    const stats = computeCraftStats(bp, state.scaleConfig);
    expect(stats.totalCost).toBe(0); // $0 free prototype!
    expect(stats.hasPod).toBe(true);
    expect(stats.hasEngine).toBe(true);
    expect(stats.hasChute).toBe(true);
    expect(stats.twr).toBeGreaterThan(1.4);

    // Hands-free Autopilot flight from pad -> VLEO dust sweep -> parachute landing!
    let rngState = 13371337;
    const randSpy = vi.spyOn(Math, 'random').mockImplementation(() => {
      rngState = (rngState * 1664525 + 1013904223) >>> 0;
      return rngState / 0x100000000;
    });
    try {
      const sim = new FlightSimulation(state);
      sim.igniteAutopilot();
      for (let i = 0; i < 240 * 60 && !sim.finished; i++) {
        sim.step(1 / 60, {
          throttleUp: false,
          throttleDown: false,
          rotateLeft: false,
          rotateRight: false,
          fireGun: false,
          magnetActive: false,
          aimWorldX: 0,
          aimWorldY: 2000,
        });
      }

      expect(sim.finished).toBe(true);
      expect(sim.summary?.outcome).toBe('landed');
      expect(sim.maxAltitudeReached).toBeGreaterThan(200);
      expect(sim.dustCaptured).toBeGreaterThan(0);
      expect(sim.chuteDeployed).toBe(true);
    } finally {
      randSpy.mockRestore();
    }
  });

  it('fires Mechanical Cable Harpoon Winch, latches onto debris, reels inward with reaction force, and snaps if over-strained', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_grapple');
    const bp = createStarterScoopBlueprint();
    bp.parts.push({
      uid: 'winch_1',
      defId: 'grapple_winch',
      x: 0.9,
      y: 0.9,
      rotation: 0,
      stage: 1,
    });
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    // Place craft calmly in orbit
    const rOrb = state.scaleConfig.planetRadius + 240;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();

    // Place a medium salvage target 16m directly to the right (+X) moving with craft
    const targetId = 'harpoon_test_target';
    sim.debris.push({
      id: targetId,
      tier: 'medium',
      shellId: 'vleo',
      x: cp.x + 16,
      y: cp.y,
      vx: vCirc,
      vy: 0,
      angle: 0,
      omega: 0,
      mass: 28,
      radius: 0.9,
      material: 'Test booster casing',
      color: '#b8cce0',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    });

    // Step with RMB/E grapple active aiming right at target
    for (let i = 0; i < 65; i++) {
      const nowPos = sim.getCraftWorldPos();
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: true,
        grappleActive: true,
        aimWorldX: nowPos.x + 20,
        aimWorldY: nowPos.y,
      });
    }

    expect(sim.grappleCatches).toBeGreaterThanOrEqual(1);
    const target = sim.debris.find((d) => d.id === targetId)!;
    const distAfterReel = Math.hypot(target.x - sim.getCraftWorldPos().x, target.y - sim.getCraftWorldPos().y);
    expect(distAfterReel).toBeLessThan(13.5);

    // Now simulate an extreme over-strain impulse on the latched target -> cable must snap!
    if (sim.grappleState?.phase === 'latched' && sim.grappleState.target) {
      const t = sim.grappleState.target;
      if (t.body) {
        t.body.setLinearVelocity(planck.Vec2(vCirc + 160, 0));
      } else {
        t.vx = vCirc + 160;
      }
      for (let i = 0; i < 12; i++) {
        sim.step(1 / 60, {
          throttleUp: false,
          throttleDown: false,
          rotateLeft: false,
          rotateRight: false,
          fireGun: false,
          magnetActive: true,
          grappleActive: true,
          aimWorldX: t.x,
          aimWorldY: t.y,
        });
      }
      expect(sim.grappleState?.phase !== 'latched').toBe(true);
    }
  });

  it('vaporizes small debris with zero-ammo Laser Ablation Nudger and stabilizes tumbling derelicts with Capture Net [N]', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_grapple', 'tech_magnet', 'tech_laser', 'tech_net');
    const bp = createBootstrapBlueprint();
    bp.isBootstrap = false;
    bp.parts = bp.parts.filter((p) => p.defId !== 'kinetic_gun');
    bp.parts.push(
      { uid: 'laser_1', defId: 'laser_nudger', x: 0.9, y: 1.0, rotation: 0, stage: 1 },
      { uid: 'net_1', defId: 'net_launcher', x: -0.9, y: 1.0, rotation: 0, stage: 1 }
    );
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    expect(sim.maxAmmo).toBe(0);
    expect(sim.netCharges).toBe(3);

    // Place craft calmly in VLEO orbit so debris doesn't hit the planet surface
    const rOrb = state.scaleConfig.planetRadius + 240;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();
    const smallId = 'laser_small_1';
    const medId = 'net_med_1';
    sim.debris.push(
      {
        id: smallId,
        tier: 'small',
        shellId: 'vleo',
        x: cp.x + 22,
        y: cp.y,
        vx: vCirc,
        vy: 0,
        angle: 0,
        omega: 0,
        mass: 2,
        radius: 0.4,
        material: 'aluminum shard',
        color: '#88c0f0',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      },
      {
        id: medId,
        tier: 'medium',
        shellId: 'vleo',
        x: cp.x - 18,
        y: cp.y + 4,
        vx: vCirc + 14,
        vy: -6,
        angle: 0,
        omega: 8.5,
        mass: 45,
        radius: 1.1,
        material: 'tumbling upper stage',
        color: '#f5b942',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      }
    );

    // Fire zero-ammo laser at small shard -> vaporizes cleanly!
    for (let i = 0; i < 25; i++) {
      const targetNow = sim.debris.find((d) => d.id === smallId);
      const aimX = targetNow ? targetNow.x : sim.getCraftWorldPos().x + 22;
      const aimY = targetNow ? targetNow.y : sim.getCraftWorldPos().y;
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: true,
        magnetActive: false,
        aimWorldX: aimX,
        aimWorldY: aimY,
      });
    }
    const smallAfter = sim.debris.find((d) => d.id === smallId);
    expect(!smallAfter || smallAfter.removed).toBe(true);
    expect(sim.debrisVaporized).toBeGreaterThanOrEqual(1);

    // Deploy Weighted Capture Net [N] -> catches nearby tumbling medium derelict, arrests spin & drift!
    const deployed = sim.deployCaptureNet();
    expect(deployed).toBe(true);
    expect(sim.netCharges).toBe(2);
    const netted = sim.debris.find((d) => d.id === medId)!;
    expect(netted.netted).toBe(true);
    expect(Math.abs(netted.omega)).toBeLessThan(1.0);
  });

  it('slashing atmospheric heating rate with Ablative Heat Shield and Ceramic Coating passives', () => {
    const makeDescendSim = (withShield: boolean) => {
      const state = makeTestState('compact');
      const bp = createStarterScoopBlueprint();
      if (withShield) {
        state.unlockedTechIds.push('tech_heatshield');
        bp.parts.push({
          uid: 'shield_1',
          defId: 'heat_shield',
          x: 0,
          y: -1.8,
          rotation: 0,
          stage: 2,
        });
      }
      state.currentBlueprint = bp;
      const sim = new FlightSimulation(state);
      sim.launched = true;
      sim.guidanceEnabled = false;
      // Place craft in upper atmosphere on a steep fast re-entry plunge to trigger real heating
      const rAtmo = state.scaleConfig.planetRadius + state.scaleConfig.atmosphereHeight * 0.78;
      sim.craftBody.setTransform(planck.Vec2(0, rAtmo - sim.originY), 0);
      sim.craftBody.setLinearVelocity(planck.Vec2(sim.targetOrbitalSpeed * 1.4, -36));
      for (let i = 0; i < 45 && !sim.finished; i++) {
        sim.step(1 / 60, {
          throttleUp: false,
          throttleDown: false,
          rotateLeft: false,
          rotateRight: false,
          fireGun: false,
          magnetActive: false,
          aimWorldX: 0,
          aimWorldY: 2000,
        });
      }
      return sim;
    };

    const unshielded = makeDescendSim(false);
    const shielded = makeDescendSim(true);
    expect(unshielded.thermalStress).toBeGreaterThan(5);
    expect(shielded.thermalStress).toBeLessThan(unshielded.thermalStress * 0.35);
  });

  it('supports Tactical Pause [Space] and 0.25x Precision Slow-Mo [Shift]', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 240;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));

    // Normal 1x step
    const baseInput = {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: 0,
      aimWorldY: 2000,
    };
    sim.step(0.1, baseInput);
    expect(sim.elapsedSec).toBeCloseTo(0.1, 4);
    expect(sim.effectiveTimeScale).toBe(1);

    // Pause freezes simulation clock & craft coordinates completely
    sim.togglePause();
    expect(sim.paused).toBe(true);
    const posBeforePause = sim.getCraftWorldPos();
    const elapsedBeforePause = sim.elapsedSec;
    sim.step(0.5, { ...baseInput, throttleUp: true });
    expect(sim.elapsedSec).toBe(elapsedBeforePause);
    expect(sim.effectiveTimeScale).toBe(0);
    expect(sim.getCraftWorldPos().x).toBe(posBeforePause.x);
    expect(sim.getCraftWorldPos().y).toBe(posBeforePause.y);

    // Resume + hold Shift (slowMode: true) -> runs at exactly 0.25x even when timeWarp is 4x!
    sim.togglePause();
    expect(sim.paused).toBe(false);
    sim.timeWarp = 4;
    const elapsedBeforeSlow = sim.elapsedSec;
    sim.step(0.2, { ...baseInput, slowMode: true });
    expect(sim.slowModeActive).toBe(true);
    expect(sim.effectiveTimeScale).toBe(0.25);
    expect(sim.elapsedSec - elapsedBeforeSlow).toBeCloseTo(0.05, 4);

    // Releasing Shift returns cleanly to configured timeWarp
    const elapsedAfterSlow = sim.elapsedSec;
    sim.step(0.05, { ...baseInput, slowMode: false });
    expect(sim.slowModeActive).toBe(false);
    expect(sim.effectiveTimeScale).toBe(4);
    expect(sim.elapsedSec - elapsedAfterSlow).toBeCloseTo(0.2, 4);
  });

  it('auto-grabs & secures small items via Cable Harpoon while ignoring objects larger than the ship', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_grapple');
    state.accessibility = {
      ...getAccessibility(state),
      autoGrabEnabled: true,
    };
    const bp = createBootstrapBlueprint();
    bp.parts = bp.parts.filter((p) => p.defId !== 'kinetic_gun');
    bp.parts.push({ uid: 'winch_auto', defId: 'grapple_winch', x: 0.9, y: 0.9, rotation: 0, stage: 1 });
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 240;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();

    // Clear nearby random debris so we test our two exact targets deterministically
    sim.debris = [];

    const giantTarget = {
      id: 'giant_booster_1',
      tier: 'medium' as const,
      shellId: 'vleo',
      x: cp.x + 10,
      y: cp.y,
      vx: vCirc,
      vy: 0,
      angle: 0,
      omega: 0,
      mass: 1400,
      radius: 3.4,
      material: 'massive spent booster',
      color: '#ff5c6c',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    const smallTarget = {
      id: 'small_scrap_1',
      tier: 'small' as const,
      shellId: 'vleo',
      x: cp.x - 14,
      y: cp.y + 1,
      vx: vCirc,
      vy: 0,
      angle: 0,
      omega: 0,
      mass: 3,
      radius: 0.35,
      material: 'titanium bolt cluster',
      color: '#88c0f0',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    sim.debris.push(giantTarget, smallTarget);

    expect(sim.isDebrisLargerThanShip(giantTarget)).toBe(true);
    expect(sim.isDebrisLargerThanShip(smallTarget)).toBe(false);

    // Hands-free (no RMB/E held): Auto-Grab skips the giant booster, catches & reels in the small item, and secures it!
    for (let i = 0; i < 150; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        grappleActive: false,
        aimWorldX: cp.x,
        aimWorldY: cp.y + 50,
      });
    }

    expect(sim.winchSecuredCount).toBeGreaterThanOrEqual(1);
    expect(sim.smallCaptured).toBeGreaterThanOrEqual(1);
    expect(sim.winchSalvageValue).toBeGreaterThan(0);
    // Giant object was NEVER grabbed or secured!
    expect(sim.debris.some((d) => d.id === 'giant_booster_1' && !d.removed)).toBe(true);
    expect(sim.debris.some((d) => d.id === 'small_scrap_1' && !d.removed)).toBe(false);

    // Toggling Auto-Grab OFF returns cleanly to full manual (won't fire automatically!)
    sim.toggleAutoGrab();
    expect(sim.autoGrabEnabled).toBe(false);
    sim.debris.push({
      ...smallTarget,
      id: 'small_scrap_manual_only',
      x: sim.getCraftWorldPos().x + 12,
      y: sim.getCraftWorldPos().y,
      removed: false,
      body: null,
    });
    for (let i = 0; i < 30; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        grappleActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }
    expect(sim.grappleState).toBeNull();
  });

  it('auto-grabs & secures small items via Magnetic Tractor Beam when Auto-Grab Assist is enabled', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_grapple', 'tech_magnet');
    state.accessibility = { ...getAccessibility(state), autoGrabEnabled: true };
    const bp = createBootstrapBlueprint();
    bp.parts = bp.parts.filter((p) => p.defId !== 'kinetic_gun');
    bp.parts.push({ uid: 'mag_auto', defId: 'magnet_coil', x: 0.9, y: 0.9, rotation: 0, stage: 1 });
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 240;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();

    sim.debris = [
      {
        id: 'mag_small_1',
        tier: 'small',
        shellId: 'vleo',
        x: cp.x + 12,
        y: cp.y,
        vx: vCirc,
        vy: 0,
        angle: 0,
        omega: 0,
        mass: 2.5,
        radius: 0.34,
        material: 'alloy clamp',
        color: '#88c0f0',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      },
    ];

    for (let i = 0; i < 160; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }

    expect(sim.winchSecuredCount).toBeGreaterThanOrEqual(1);
    expect(sim.smallCaptured).toBeGreaterThanOrEqual(1);
  });

  it('collapses multiple rapid shear and cargo-loss alerts into a single clean summary toast', () => {
    const state = makeTestState('compact');
    const bp = createStarterScoopBlueprint();
    bp.parts.push(
      { uid: 'extra_cork_a', defId: 'cork_bumper', x: -1.6, y: 0.5, rotation: 0, stage: 1 },
      { uid: 'extra_cork_b', defId: 'cork_bumper', x: 1.6, y: 0.5, rotation: 0, stage: 1 },
      { uid: 'extra_cork_c', defId: 'cork_bumper', x: 0, y: 2.8, rotation: 0, stage: 1 }
    );
    state.currentBlueprint = bp;
    const sim = new FlightSimulation(state);
    sim.toasts = [];

    // Seed captured dust on each cork piece before shearing them in quick succession
    for (const uid of ['extra_cork_a', 'extra_cork_b', 'extra_cork_c']) {
      const f = sim.fixtures.find((x) => x.meta.uid === uid)!;
      f.meta.dustCount = 5;
      sim.dustCaptured += 5;
    }

    sim.severFixtureByUid('extra_cork_a', 'cork abrasion wear');
    sim.severFixtureByUid('extra_cork_b', 'impact');
    sim.severFixtureByUid('extra_cork_c', 'cork abrasion wear');

    const shearToasts = sim.toasts.filter((t) => t.mergeKey === 'shear_loss');
    expect(shearToasts.length).toBe(1);
    expect(shearToasts[0].shearMeta?.segments).toBe(3);
    expect(shearToasts[0].shearMeta?.cargoLost).toBe(15);
    expect(shearToasts[0].text).toContain('3 segments sheared');
    expect(shearToasts[0].text).toContain('15 captured cargo lost');
  });

  it('provides distinct Colorblind palettes and suppresses sudden Impact Slow-Mo camera lunges under Reduced Motion', () => {
    for (const mode of ['none', 'deuteranopia', 'protanopia', 'tritanopia', 'high_contrast'] as const) {
      const pal = COLORBLIND_PALETTES[mode];
      expect(new Set([pal.good, pal.warn, pal.bad]).size).toBe(3);
      expect(pal.shellColors.length).toBe(5);
    }

    const state = makeTestState('compact');
    state.accessibility = {
      ...getAccessibility(state),
      reducedMotion: true,
      screenShakeIntensity: 0,
    };
    const bp = createStarterScoopBlueprint();
    bp.parts.push({ uid: 'rm_cork', defId: 'cork_bumper', x: 0, y: 2.8, rotation: 0, stage: 1 });
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.severFixtureByUid('rm_cork', 'impact');
    // Under Reduced Motion, slow-mo reaction time stays active while camera zoom lunge/pan is suppressed!
    expect(sim.impactFocus).not.toBeNull();
    expect(sim.impactFocus?.suppressCameraLunge).toBe(true);
  });

  it('computes Bench Joint Stress scaling with thrust/width and relieved by truss bracing or gentler engines', () => {
    const state = makeTestState('compact');
    // Build an unbraced wide cantilevered scoop with a massive Titan Heavy Booster!
    const wideHeavyBp = createStarterScoopBlueprint();
    const eng = wideHeavyBp.parts.find((p) => p.defId === 'engine_starter')!;
    eng.defId = 'engine_heavy';
    wideHeavyBp.trusses = [];
    wideHeavyBp.panels = [
      { uid: 'wide_L', a: { x: -0.7, y: 1.5 }, b: { x: -4.9, y: 2.1 }, material: 'cork', thickness: 0.34 },
      { uid: 'wide_R', a: { x: 0.7, y: 1.5 }, b: { x: 4.9, y: 2.1 }, material: 'cork', thickness: 0.34 },
    ];

    const unbracedStress = computeJointStressReport(wideHeavyBp, state.scaleConfig);
    expect(unbracedStress.maxLoadRatio).toBeGreaterThan(0.95);
    expect(unbracedStress.overloadedUids.length).toBeGreaterThan(0);

    // Archetype 1: Add truss triangulation bracing -> dramatically cuts joint load!
    const bracedBp = JSON.parse(JSON.stringify(wideHeavyBp));
    bracedBp.trusses.push(
      { uid: 'tr_L1', a: { x: -0.7, y: 0.2 }, b: { x: -3.8, y: 1.9 } },
      { uid: 'tr_L2', a: { x: -0.7, y: 1.0 }, b: { x: -4.6, y: 2.0 } },
      { uid: 'tr_R1', a: { x: 0.7, y: 0.2 }, b: { x: 3.8, y: 1.9 } },
      { uid: 'tr_R2', a: { x: 0.7, y: 1.0 }, b: { x: 4.6, y: 2.0 } }
    );
    const bracedStress = computeJointStressReport(bracedBp, state.scaleConfig);
    expect(bracedStress.maxLoadRatio).toBeLessThan(unbracedStress.maxLoadRatio * 0.5);

    // Archetype 2: Swap heavy booster for gentler starter/ion engine -> significantly lowers launch G load!
    const gentleBp = JSON.parse(JSON.stringify(wideHeavyBp));
    gentleBp.parts.find((p: { defId: string }) => p.defId === 'engine_heavy')!.defId = 'engine_starter';
    const gentleStress = computeJointStressReport(gentleBp, state.scaleConfig);
    expect(gentleStress.launchG).toBeLessThan(unbracedStress.launchG);
    expect(gentleStress.maxLoadRatio).toBeLessThan(unbracedStress.maxLoadRatio);
  });

  it('encodes and decodes compact shareable DG1 blueprint codes and validates R&D locks', () => {
    const bp = createStarterScoopBlueprint();
    bp.name = 'Cork-Scoop Deluxe';
    const code = encodeBlueprintCode(bp);
    expect(code.startsWith('DG1:')).toBe(true);

    const decoded = decodeBlueprintCode(code, []);
    expect(decoded.error).toBeUndefined();
    expect(decoded.lockedParts).toEqual([]);
    expect(decoded.blueprint?.name).toBe('Cork-Scoop Deluxe');
    expect(decoded.blueprint?.parts.length).toBe(bp.parts.length);
    expect(decoded.blueprint?.panels.length).toBe(bp.panels.length);

    // Blueprint with an un-researched part reports lockedParts cleanly
    const techBp = JSON.parse(JSON.stringify(bp));
    techBp.parts.push({ uid: 'net_share', defId: 'net_launcher', x: 1.2, y: 1.2, rotation: 0, stage: 1 });
    const techCode = encodeBlueprintCode(techBp);
    const lockCheck = decodeBlueprintCode(techCode, []);
    expect(lockCheck.lockedParts).toContain(PARTS.net_launcher.name);
    const unlockedCheck = decodeBlueprintCode(techCode, ['tech_net']);
    expect(unlockedCheck.lockedParts).toEqual([]);

    // Malformed codes fail safely
    expect(decodeBlueprintCode('INVALID:123').error).toBeDefined();
  });

  it('records Post-Flight Catch Map panel stats & bounced escapes and spawns Marked Vanguard Paint Fleck (EDU-0002)', () => {
    expect(TEACHING_RELICS.length).toBe(4);
    const state = makeTestState('compact');
    state.tutorialStep = 'completed';
    const bp = createStarterScoopBlueprint();
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    // Marked Paint Fleck (EDU-0002) spawns in VLEO when not yet exhibited!
    expect(sim.debris.some((d) => d.catalog?.catalogId === PAINT_FLECK_EXHIBIT.catalogId)).toBe(true);

    // Place craft in orbit and fire a metal-bouncing fragment straight into the metal fuel tank + embed Paint Fleck
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 240;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();

    const tankFixture = sim.fixtures.find((f) => f.meta.defId === 'tank_small')!;
    const tankWorld = sim.craftBody.getWorldPoint(planck.Vec2(tankFixture.meta.cx, tankFixture.meta.cy));
    sim.debris = [
      {
        id: 'bounce_test_1',
        tier: 'small',
        shellId: 'vleo',
        x: sim.originX + tankWorld.x + 2.0,
        y: sim.originY + tankWorld.y,
        vx: vCirc - 10,
        vy: 0,
        angle: 0,
        omega: 0,
        mass: 2,
        radius: 0.35,
        material: 'bouncing bolt',
        color: '#88c0f0',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      },
    ];

    for (let i = 0; i < 30; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: cp.x,
        aimWorldY: cp.y,
      });
    }

    expect(sim.bounceEvents.length).toBeGreaterThanOrEqual(1);
    sim.abortAndFinish();
    expect(sim.summary?.catchMap).toBeDefined();
    expect(sim.summary!.catchMap!.fixtures.length).toBe(sim.fixtures.length);
    expect(sim.summary!.catchMap!.bounces.length).toBeGreaterThanOrEqual(1);
  });

  it('triggers Auto-Slow (0.5x) on ★ Relic approach, Auto-Deploy tactical assists, and Visual Audio Cues', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_dragsail');
    state.accessibility = {
      ...getAccessibility(state),
      autoSlowOnRelic: true,
      autoDeployTactical: true,
      visualAudioCues: true,
      physicsTolerance: 1.4,
    };
    const bp = createStarterScoopBlueprint();
    bp.parts.push({ uid: 'sail_auto', defId: 'dragsail_launcher', x: 0.9, y: 0.9, rotation: 0, stage: 1 });
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    sim.timeWarp = 4;
    const rOrb = state.scaleConfig.planetRadius + 240;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();

    // Place a curated historical relic within 45m -> triggers 0.5x Auto-Slow + visual audio cue!
    const glove = getCuratedArtifactById('OBJ-01390')!;
    sim.debris = [
      {
        id: 'relic_autoslow_1',
        tier: 'catalog',
        shellId: 'vleo',
        x: cp.x + 36,
        y: cp.y,
        vx: vCirc,
        vy: 0,
        angle: 0,
        omega: 0.2,
        mass: glove.mass,
        radius: glove.radius,
        material: glove.material,
        color: '#f5d073',
        catalog: { ...glove },
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      },
    ];

    sim.step(0.05, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: cp.x,
      aimWorldY: cp.y,
    });

    expect(sim.autoSlowRemainingSec).toBeGreaterThan(2.0);
    expect(sim.audioCues.length).toBeGreaterThanOrEqual(1);

    // Next step runs at gently capped 0.5x despite timeWarp === 4!
    sim.step(0.05, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: cp.x,
      aimWorldY: cp.y,
    });
    expect(sim.effectiveTimeScale).toBe(0.5);
  });

  it('auto-brakes an overspeeding craft back to safe speed and cools off when throttle is killed', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = true; // verify killThrottle() holds throttle at 0 even with autopilot enabled

    const rOrb = state.scaleConfig.planetRadius + state.scaleConfig.shells[0].targetAlt;
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    // Start well above maxSafeSpeed with existing thermal stress
    const initialOverspeed = sim.planEstimate.maxSafeSpeed * 1.55;
    sim.craftBody.setLinearVelocity(planck.Vec2(initialOverspeed, 0));
    sim.thermalStress = 52;
    sim.killThrottle();

    let sawAutoBraking = false;
    for (let i = 0; i < 300 && !sim.finished; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: rOrb,
      });
      if (sim.thermalAutoBraking) sawAutoBraking = true;
    }

    expect(sim.finished).toBe(false);
    expect(sawAutoBraking).toBe(true);
    expect(sim.currentSpeed).toBeLessThanOrEqual(sim.planEstimate.maxSafeSpeed);
    expect(sim.thermalStress).toBeLessThan(40);
  });

  it('cuts effectiveThrottle to 0 when fuel runs dry even while throttle lever stays on', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + state.scaleConfig.shells[0].targetAlt;
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(sim.targetOrbitalSpeed, 0));

    // With fuel present and throttle at 100%, effectiveThrottle reflects live thrust
    sim.throttle = 1;
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: 0,
      aimWorldY: rOrb,
    });
    expect(sim.effectiveThrottle).toBeGreaterThan(0.5);

    // Once propellant is empty, effectiveThrottle immediately drops to 0 so engine sound stops
    sim.fuel = 0;
    sim.throttle = 1;
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: 0,
      aimWorldY: rOrb,
    });
    expect(sim.throttle).toBe(1);
    expect(sim.effectiveThrottle).toBe(0);
    // Normal orbital coasting with zero fuel should NOT trigger thermal auto-braking
    expect(sim.thermalAutoBraking).toBe(false);
  });

  it('sanitizes XSS names and rejects prototype/invalid part & material IDs in blueprint share codes', () => {
    const bp = createStarterScoopBlueprint();
    bp.name = '<img src=x onerror=alert(1)>My Rig';
    const encoded = encodeBlueprintCode(bp);
    const decoded = decodeBlueprintCode(encoded);
    expect(decoded.error).toBeUndefined();
    expect(decoded.blueprint?.name).not.toContain('<');
    expect(decoded.blueprint?.name).not.toContain('>');
    expect(escapeHtml('<script>"test"</script>')).toBe('&lt;script&gt;&quot;test&quot;&lt;/script&gt;');

    // Craft a malicious DG1 payload with prototype key "toString" as part ID
    const protoPartPayload = btoa(
      JSON.stringify({ v: 1, n: 'Bad', a: false, p: [['toString', 0, 0, 0, 1]], t: [], f: [] })
    );
    expect(decodeBlueprintCode(`DG1:${protoPartPayload}`).error).toBeTruthy();

    // Craft a DG1 payload with an invalid panel material (must reject, not silently default to cork!)
    const badMatPayload = btoa(
      JSON.stringify({
        v: 1,
        n: 'BadMat',
        a: false,
        p: [['pod_starter', 0, 0, 0, 1]],
        t: [],
        f: [[-1, 1, -2, 2, 'unobtanium', 0.25]],
      })
    );
    expect(decodeBlueprintCode(`DG1:${badMatPayload}`).error).toContain('Unknown panel material');
  });

  it('rates stock Cork-Scoop Mk1 safe on Bench and collapses unbraced mega-wings under real liftoff G-load', () => {
    const state = makeTestState('compact');
    const stockScoop = createStarterScoopBlueprint();
    const stockStress = computeJointStressReport(stockScoop, state.scaleConfig);
    expect(stockStress.maxLoadRatio).toBeLessThan(0.75);
    expect(stockStress.overloadedUids.length).toBe(0);

    // Unbraced mega-wide cork wings on a Titan Heavy Booster MUST snap on real high-G liftoff!
    const fragileBp = createStarterScoopBlueprint();
    fragileBp.parts.find((p) => p.defId === 'engine_starter')!.defId = 'engine_heavy';
    fragileBp.trusses = [];
    fragileBp.panels = [
      { uid: 'mega_L', a: { x: -0.7, y: 1.5 }, b: { x: -4.9, y: 2.1 }, material: 'cork', thickness: 0.34 },
      { uid: 'mega_R', a: { x: 0.7, y: 1.5 }, b: { x: 4.9, y: 2.1 }, material: 'cork', thickness: 0.34 },
    ];
    state.currentBlueprint = fragileBp;
    const sim = new FlightSimulation(state);
    sim.guidanceEnabled = false;
    sim.launched = true;
    sim.throttle = 1.0;

    for (let i = 0; i < 60 && !sim.finished; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 0,
        aimWorldY: 2000,
      });
    }
    const brokenPanels = sim.fixtures.filter((f) => f.meta.kind === 'panel' && f.meta.broken);
    expect(brokenPanels.length).toBeGreaterThanOrEqual(1);
  });

  it('phase-aligns Marked Vanguard Paint Fleck (EDU-0002) ahead of VLEO cruise so a course nudge reaches it', () => {
    const state = makeTestState('compact');
    state.tutorialStep = 'completed';
    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;

    const vleo = state.scaleConfig.shells[0];
    const rCraft = state.scaleConfig.planetRadius + vleo.targetAlt;
    const vCirc = Math.sqrt(sim.mu / rCraft);
    // Simulate arriving at VLEO partway around the planet (far from initial spawn angle!)
    const theta = 1.1;
    sim.craftBody.setTransform(
      planck.Vec2(rCraft * Math.sin(theta) - sim.originX, rCraft * Math.cos(theta) - sim.originY),
      0
    );
    sim.craftBody.setLinearVelocity(planck.Vec2(Math.cos(theta) * vCirc, -Math.sin(theta) * vCirc));

    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: 0,
      aimWorldY: rCraft,
    });

    const fleck = sim.debris.find((d) => !d.removed && d.catalog?.catalogId === 'EDU-0002');
    expect(fleck).toBeTruthy();
    const cp = sim.getCraftWorldPos();
    const dist = Math.hypot(fleck!.x - cp.x, fleck!.y - cp.y);
    expect(dist).toBeGreaterThan(70);
    expect(dist).toBeLessThan(135);
  });

  it('deploys Auto-Sail/Auto-Net onto the exact triggering conjunction/relic rather than closer random scrap', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_dragsail');
    state.accessibility = {
      ...getAccessibility(state),
      autoDeployTactical: true,
    };
    const bp = createStarterScoopBlueprint();
    bp.parts.push({ uid: 'sail1', defId: 'dragsail_launcher', x: 1.0, y: 0.4, rotation: 0, stage: 1 });
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 265;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();

    const closerScrap: LiveDebris = {
      id: 'closer_scrap',
      tier: 'medium',
      shellId: 'vleo',
      x: cp.x + 12,
      y: cp.y,
      vx: vCirc,
      vy: 0,
      angle: 0,
      omega: 0.1,
      mass: 22,
      radius: 0.8,
      material: 'panel scrap',
      color: '#b5cce0',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    const conjTarget: LiveDebris = {
      id: 'conj_target_a',
      tier: 'catalog',
      shellId: 'vleo',
      x: cp.x + 30,
      y: cp.y,
      vx: vCirc,
      vy: 0,
      angle: 0,
      omega: 0.4,
      mass: 35,
      radius: 1.0,
      material: 'derelict stage',
      color: '#c8b2ff',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    const conjTargetB: LiveDebris = {
      id: 'conj_target_b',
      tier: 'catalog',
      shellId: 'vleo',
      x: cp.x + 85,
      y: cp.y + 10,
      vx: vCirc * 0.9,
      vy: 0,
      angle: 0,
      omega: 0.3,
      mass: 30,
      radius: 0.9,
      material: 'derelict stage B',
      color: '#c8b2ff',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    sim.debris = [closerScrap, conjTarget, conjTargetB];
    sim.activeConjunction = {
      id: 'conj_test',
      shellId: 'vleo',
      debrisIdA: 'conj_target_a',
      debrisIdB: 'conj_target_b',
      timeRemainingSec: 12,
      resolved: false,
      prevented: false,
    };

    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: cp.x,
      aimWorldY: cp.y,
    });

    expect(conjTarget.dragSailDeployed).toBe(true);
    expect(closerScrap.dragSailDeployed).toBeFalsy();
  });

  it('allows manual Tractor sling release under Auto-Grab without re-grabbing and avoids double cleanup credit', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_magnet');
    state.accessibility = {
      ...getAccessibility(state),
      autoGrabEnabled: true,
    };
    const bp = createStarterScoopBlueprint();
    bp.parts.push({ uid: 'mag1', defId: 'magnet_coil', x: 1.0, y: 0.8, rotation: 0, stage: 1 });
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 265;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();

    // Put a small scrap on a suborbital decay velocity held manually by Tractor Beam
    const slung: LiveDebris = {
      id: 'slung_scrap',
      tier: 'small',
      shellId: 'vleo',
      x: cp.x + 12,
      y: cp.y,
      vx: 10, // far below circular -> perigee drops straight into atmosphere!
      vy: -25,
      angle: 0,
      omega: 0,
      mass: 2.5,
      radius: 0.4,
      material: 'bolt',
      color: '#f5b942',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    sim.debris = [slung];

    // Step 1: hold manual magnet to promote & hold target
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: true,
      aimWorldX: slung.x,
      aimWorldY: slung.y,
    });
    sim.tractorTarget = slung;
    // Step 2: still holding manual magnet
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: true,
      aimWorldX: slung.x,
      aimWorldY: slung.y,
    });
    // Step 3: release manual magnet while Auto-Grab is ON!
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: slung.x,
      aimWorldY: slung.y,
    });
    expect(sim.tractorTarget).toBeNull();
    expect(slung.ejectedCreditGiven).toBe(true);
    expect((slung.autoGrabIgnoreUntilSec ?? 0)).toBeGreaterThan(sim.elapsedSec);
  });

  it('respects thermalAutoBrake opt-out and Full Manual per-flight assist defaults', () => {
    const state = makeTestState('compact');
    state.tutorialStep = 'completed';
    state.accessibility = {
      ...getAccessibility(state),
      thermalAutoBrake: false,
      defaultGuidance: false,
      defaultSas: false,
      defaultAutoDefense: false,
      autoGrabEnabled: false,
    };
    const sim = new FlightSimulation(state);
    expect(sim.guidanceEnabled).toBe(false);
    expect(sim.sasEnabled).toBe(false);
    expect(sim.autoDefenseEnabled).toBe(false);
    expect(sim.autoGrabEnabled).toBe(false);

    sim.launched = true;
    const rOrb = state.scaleConfig.planetRadius + 265;
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(sim.planEstimate.maxSafeSpeed * 1.4, 0));
    sim.killThrottle();
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: 0,
      aimWorldY: rOrb,
    });
    expect(sim.thermalAutoBraking).toBe(false);
  });

  it('credits ringCleanupGained only once when winch-secured small items return safely to landing', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_magnet');
    state.accessibility = { ...getAccessibility(state), autoGrabEnabled: true };
    const bp = createStarterScoopBlueprint();
    bp.parts.push({ uid: 'mag1', defId: 'magnet_coil', x: 1.0, y: 0.8, rotation: 0, stage: 1 });
    state.currentBlueprint = bp;

    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 265;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.craftBody.setTransform(planck.Vec2(0, rOrb - sim.originY), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
    const cp = sim.getCraftWorldPos();

    // Place a single small bolt right next to the magnet mount so Auto-Grab secures it immediately
    sim.debris = [
      {
        id: 'single_bolt',
        tier: 'small',
        shellId: 'vleo',
        x: cp.x + 2.4,
        y: cp.y + 0.8,
        vx: vCirc,
        vy: 0,
        angle: 0,
        omega: 0,
        mass: 2.0,
        radius: 0.3,
        material: 'bolt',
        color: '#f5b942',
        body: null,
        ejectedCreditGiven: false,
        removed: false,
      },
    ];

    for (let i = 0; i < 40 && sim.winchSecuredCount === 0; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: cp.x,
        aimWorldY: cp.y,
      });
    }
    expect(sim.winchSecuredCount).toBe(1);
    const midFlightCleanup = sim.ringCleanupGained['vleo'] ?? 0;
    expect(midFlightCleanup).toBeCloseTo(1.15, 2);

    // Trigger safe landing with zero additional dust/fragments — ringCleanupGained must NOT double!
    sim.dustCaptured = 0;
    sim.maxAltitudeReached = 265;
    sim.debris = [];
    const padR = state.scaleConfig.planetRadius + 0.05;
    sim.originX = 0;
    sim.originY = padR;
    sim.craftBody.setTransform(planck.Vec2(0, 0), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(0, -3));
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: 0,
      aimWorldY: padR,
    });
    expect(sim.summary?.outcome).toBe('landed');
    expect(sim.summary?.ringCleanupGained['vleo']).toBeCloseTo(midFlightCleanup, 2);
  });

  it('disperses heavy derelicts on head-on hypervelocity impact and triggers Kessler 100% Cascade + Gazette edition', () => {
    const state = makeTestState('compact');
    state.scaleConfig.impactSlowMoEnabled = false;
    state.kesslerIndex = 96; // near critical threshold!
    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 445;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.originX = 0;
    sim.originY = rOrb;
    sim.craftBody.setTransform(planck.Vec2(0, 0), -Math.PI / 2);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc + 25, 0));

    // Place a heavy derelict dead ahead on a high-speed head-on impact vector
    const heavyDerelict: LiveDebris = {
      id: 'heavy_headon',
      tier: 'catalog',
      shellId: 'leo',
      x: 10,
      y: rOrb,
      vx: vCirc - 55, // ~80 m/s relative closing speed!
      vy: 0,
      angle: 0.4,
      omega: 1.2,
      mass: 140,
      radius: 1.6,
      material: 'Upper Booster Stage',
      color: '#c8b2ff',
      catalog: { ...CURATED_ARTIFACTS[2] },
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    const bystander: LiveDebris = {
      id: 'cascade_bystander',
      tier: 'catalog',
      shellId: 'leo',
      x: 35,
      y: rOrb + 15,
      vx: vCirc,
      vy: 0,
      angle: 0,
      omega: 0.5,
      mass: 80,
      radius: 1.2,
      material: 'comm bus',
      color: '#ff7a90',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    sim.debris = [heavyDerelict, bystander];

    for (let i = 0; i < 65 && !sim.finished; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: false,
        magnetActive: false,
        aimWorldX: 10,
        aimWorldY: rOrb,
      });
    }

    // Impact shattered the heavy derelict into shards & pushed live Kessler to 100% Cascade!
    expect(heavyDerelict.removed).toBe(true);
    expect(sim.kesslerEvents).toBeGreaterThanOrEqual(2);
    expect(sim.kesslerCascadeTriggered).toBe(true);
    expect(sim.liveKesslerIndex).toBe(100);
    expect(sim.debris.some((d) => d.material === 'Kessler shrapnel')).toBe(true);

    // Verify Gazette generates the dedicated Sky Lockdown 100% emergency front page
    const paper = evaluateMissionNewspaper(
      { ...state, seenStoryEvents: ['campaign_victory', 'moon_discovered', 'museum_opened'] },
      {
        missionNumber: 8,
        outcome: 'crashed',
        landingZone: null,
        touchdownSpeed: 0,
        durationSec: 40,
        dustCaptured: 0,
        microCaptured: 0,
        smallCaptured: 0,
        debrisVaporized: 0,
        debrisEjected: 0,
        catalogReturned: [],
        catalogMuseumReturned: [],
        catalogDeorbited: [],
        catalogExited: [],
        bountyEarnings: 0,
        salvageEarnings: 0,
        catalogBonus: 0,
        contractBonus: 0,
        partReuseRefund: 0,
        recoveryCost: 0,
        saltwaterPenalty: 0,
        restrictedFine: 0,
        autoDroneCollisions: 0,
        autoDroneDamageCost: 0,
        damagedAutoSiteIds: [],
        launchCostPaid: 0,
        netCash: 0,
        researchEarned: 0,
        playerDebrisCreated: null,
        kesslerEvents: sim.kesslerEvents,
        kesslerCascadeTriggered: true,
        eligibleForAutomation: false,
        blueprintName: 'Reckless Rammer',
        targetShellId: 'leo',
        corkWornAway: false,
        conjunctionsPrevented: 0,
        moonDiscoveredNow: false,
        ringCleanupGained: {},
      },
      createDefaultRingCleanup()
    );
    expect(paper?.headline).toContain('KESSLER CASCADE HITS 100%');
  });

  it('computes Center of Thrust (CoT), torque offset warning, and Atmospheric Drag rating on the bench', () => {
    const balanced = createStarterScoopBlueprint();
    const bStats = computeCraftStats(balanced, SCALE_PRESETS.compact);
    expect(bStats.thrustTorqueOffset).toBeLessThan(0.15);
    expect(['Sleek', 'Moderate']).toContain(bStats.dragRating);

    // Offset the engine laterally and add giant barn-door cork wings -> flags both CoT torque & Flying Barn drag!
    const skewed = JSON.parse(JSON.stringify(balanced));
    const eng = skewed.parts.find((p: { defId: string }) => p.defId === 'engine_starter')!;
    eng.x = 1.6;
    skewed.panels.push(
      { uid: 'barn_l', a: { x: -1.2, y: 3.3 }, b: { x: -8.5, y: 3.5 }, material: 'cork', thickness: 0.45 },
      { uid: 'barn_r', a: { x: 1.2, y: 3.3 }, b: { x: 8.5, y: 3.5 }, material: 'cork', thickness: 0.45 }
    );
    const sStats = computeCraftStats(skewed, SCALE_PRESETS.compact);
    expect(sStats.thrustTorqueOffset).toBeGreaterThan(0.35);
    expect(sStats.dragRating).toBe('Flying Barn');
    expect(sStats.warnings.some((w) => w.includes('Center of Thrust'))).toBe(true);
    expect(sStats.warnings.some((w) => w.includes('atmospheric drag'))).toBe(true);
  });

  it('predicts orbital Closest-Approach (CA) intercept distance and time for locked targets', () => {
    const state = makeTestState('compact');
    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 240;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.originX = 0;
    sim.originY = rOrb;
    sim.craftBody.setTransform(planck.Vec2(0, 0), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));

    // Place target 120 m ahead moving 15 m/s slower -> closest approach should occur in ~8s near ~0-15 m!
    const target = {
      id: 'ca_target',
      tier: 'catalog' as const,
      shellId: 'vleo',
      x: 120,
      y: rOrb,
      vx: vCirc - 15,
      vy: 0,
      angle: 0,
      omega: 0,
      mass: 60,
      radius: 1.2,
      material: 'aluminum',
      color: '#c8b2ff',
      body: null,
      ejectedCreditGiven: false,
      removed: false,
    };
    const ca = sim.predictClosestApproach(target, 28, 0.5);
    expect(ca.timeSec).toBeGreaterThanOrEqual(4);
    expect(ca.timeSec).toBeLessThanOrEqual(12);
    expect(ca.dist).toBeLessThan(35);
  });

  it('enforces multi-behavior derelict hazards: laser detonates volatile tanks and high-spin arrays require Capture Net before Mag-Lock', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_laser', 'tech_net', 'tech_mag_storage');
    const bp = createStarterScoopBlueprint();
    bp.parts.push(
      { uid: 'lz1', defId: 'laser_nudger', x: -1.1, y: 2.0, rotation: 0, stage: 1 },
      { uid: 'nt1', defId: 'net_launcher', x: 1.1, y: 2.0, rotation: 0, stage: 1 },
      { uid: 'mc1', defId: 'mag_clamp', x: 0, y: 3.9, rotation: 0, stage: 1 }
    );
    state.currentBlueprint = bp;
    const sim = new FlightSimulation(state);
    sim.launched = true;
    sim.guidanceEnabled = false;
    sim.autoDefenseEnabled = false;
    const rOrb = state.scaleConfig.planetRadius + 380;
    const vCirc = Math.sqrt(sim.mu / rOrb);
    sim.originX = 0;
    sim.originY = rOrb;
    sim.craftBody.setTransform(planck.Vec2(0, 0), 0);
    sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));

    // 1. Spawn Volatile Hydrazine Tank via Sandbox spawner & shoot it with Laser -> detonates into 7 shards!
    const vol = sim.spawnSandboxHazard('volatile_tank');
    expect(sim.lockedTargetId).toBe(vol.id);
    for (let i = 0; i < 18 && !vol.removed; i++) {
      sim.step(1 / 60, {
        throttleUp: false,
        throttleDown: false,
        rotateLeft: false,
        rotateRight: false,
        fireGun: true,
        magnetActive: false,
        aimWorldX: vol.x,
        aimWorldY: vol.y,
      });
    }
    expect(vol.removed).toBe(true);
    expect(sim.volatileDetonatedCount).toBe(1);
    expect(sim.debris.some((d) => d.material === 'tank shrapnel')).toBe(true);

    // 2. Spawn High-Spin Comms Array right at the Mag-Lock clamp pocket -> deflects until Capture Net [N] stabilizes it!
    const spin = sim.spawnSandboxHazard('high_spin');
    const cp = sim.getCraftWorldPos();
    const cv = sim.getCraftWorldVel();
    spin.x = cp.x;
    spin.y = cp.y + 4.9;
    spin.vx = cv.x;
    spin.vy = cv.y;
    spin.omega = 5.2;
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: cp.x,
      aimWorldY: cp.y + 10,
    });
    expect(sim.clampedObjects.length).toBe(0); // Deflected while spinning fast!

    // Deploy Capture Net [N] to arrest spin, place back at clamp pocket -> clamps cleanly!
    expect(sim.deployCaptureNet(spin)).toBe(true);
    expect(spin.netted).toBe(true);
    const cp2 = sim.getCraftWorldPos();
    const cv2 = sim.getCraftWorldVel();
    spin.x = cp2.x;
    spin.y = cp2.y + 4.9;
    spin.vx = cv2.x;
    spin.vy = cv2.y;
    if (spin.body) {
      spin.body.setTransform(planck.Vec2(spin.x - sim.originX, spin.y - sim.originY), spin.angle);
      spin.body.setLinearVelocity(planck.Vec2(cv2.x, cv2.y));
    }
    sim.step(1 / 60, {
      throttleUp: false,
      throttleDown: false,
      rotateLeft: false,
      rotateRight: false,
      fireGun: false,
      magnetActive: false,
      aimWorldX: cp2.x,
      aimWorldY: cp2.y + 10,
    });
    expect(sim.clampedObjects.length).toBe(1);
  });

  it('applies +35% launch insurance during Sky Lockdown, $0 cost in Sandbox, and prints SKIES REOPENED when lifted', () => {
    const bp = createStarterScoopBlueprint();
    const baseCost = computeCraftStats(bp, SCALE_PRESETS.compact).totalCost;

    const lockdownState = makeTestState('compact');
    lockdownState.currentBlueprint = bp;
    lockdownState.skyLockdownActive = true;
    const lockSim = new FlightSimulation(lockdownState);
    lockSim.abortAndFinish();
    expect(lockSim.summary?.launchCostPaid).toBe(Math.round(baseCost * SKY_LOCKDOWN_INSURANCE_MUL));

    const sandboxState = makeTestState('compact');
    sandboxState.currentBlueprint = bp;
    sandboxState.isSandbox = true;
    sandboxState.skyLockdownActive = true;
    const sbxSim = new FlightSimulation(sandboxState);
    sbxSim.abortAndFinish();
    expect(sbxSim.summary?.launchCostPaid).toBe(0);

    const emergency = buildLockdownEmergencyContract();
    expect(emergency.isEmergencyLockdown).toBe(true);
    expect(emergency.rewardCash).toBeGreaterThanOrEqual(1500);

    const reopenedPaper = evaluateMissionNewspaper(
      { ...lockdownState, seenStoryEvents: ['campaign_victory', 'moon_discovered', 'museum_opened'] },
      {
        ...lockSim.summary!,
        lockdownLiftedNow: true,
        kesslerCascadeTriggered: false,
      },
      createDefaultRingCleanup()
    );
    expect(reopenedPaper?.headline).toContain('SKIES REOPENED');
  });

  it('generates band-tailored, tech-aware contracts with guaranteed Salvage + Disposal + Tactical + Any-Method variety', () => {
    const midState = makeTestState('compact');
    midState.missionCount = 4;
    midState.unlockedTechIds.push('tech_whipple', 'tech_net', 'tech_mag_storage', 'tech_dragsail');
    const shells = getAvailableContractShells(midState);
    expect(shells).toContain('sso');
    expect(shellIdToFlightPlanId('sso')).toBe('shrapnel');

    ensureContractOffers(midState, 1_700_000_000_000, true);
    const offers = midState.contractOffers ?? [];
    expect(offers.length).toBe(8);
    const agencyOffers = offers.filter((o) => o.source === 'agency');
    const styles = new Set(agencyOffers.map((o) => getContractPlaystyle(o)));
    expect(styles.has('salvage')).toBe(true);
    expect(styles.has('disposal')).toBe(true);
    expect(styles.has('tactical')).toBe(true);
    expect(styles.has('any')).toBe(true);

    // Frontier band (meo here because tech_whipple unlocks meo) offers BOTH intact salvage & de-orbit disposal!
    const frontier = shells[shells.length - 1];
    const frontierOffers = agencyOffers.filter((o) => getContractExpectedShellId(o) === frontier);
    expect(frontierOffers.some((o) => getContractPlaystyle(o) === 'salvage')).toBe(true);
    expect(frontierOffers.some((o) => getContractPlaystyle(o) === 'disposal')).toBe(true);

    // Tech-aware titles adapt cleanly across bands
    const ssoNetOffer = buildBandAgencyOffer(midState, 'sso', 'salvage', 1_700_000_000_000, 0);
    expect(ssoNetOffer.title).toContain('High-Spin');
    const geoDisposal = buildBandAgencyOffer(midState, 'geo', 'disposal', 1_700_000_000_000, 0);
    expect(geoDisposal.kind).toBe('deorbit_catalog');
    expect(geoDisposal.rewardCash).toBeGreaterThan(ssoNetOffer.rewardCash);
  });

  it('evaluates Intact Salvage, De-Orbit Disposal, Flexible, Zero-Shear, and Safe-Hazard contracts with band-tier matching', () => {
    const state = makeTestState('compact');
    state.unlockedTechIds.push('tech_mag_storage', 'tech_whipple');
    const intactC = buildBandAgencyOffer(state, 'leo', 'salvage', 1000, 0); // return_intact_catalog
    const deorbitC = buildBandAgencyOffer(state, 'leo', 'disposal', 1000, 0); // deorbit_catalog
    const flexC = buildBandAgencyOffer(state, 'sso', 'any', 1000, 0); // flexible_clearance (SSO-X)
    const zeroShearC = buildBandAgencyOffer(state, 'sso', 'tactical', 1000, 0); // armored_no_shear (SSO-X)
    const safeHazC = buildBandAgencyOffer(state, 'meo', 'tactical', 1000, 0); // safe_hazard_ops (MEO)
    state.contracts = [intactC, deorbitC, flexC, zeroShearC, safeHazC];

    const sampleCat = getCatalogEntryByNumber(42);
    const makeSummary = (overrides: Partial<MissionSummary>): MissionSummary => ({
      missionNumber: 5,
      outcome: 'landed',
      landingZone: null,
      touchdownSpeed: 4,
      durationSec: 70,
      dustCaptured: 0,
      microCaptured: 0,
      smallCaptured: 0,
      debrisVaporized: 0,
      debrisEjected: 0,
      catalogReturned: [],
      catalogMuseumReturned: [],
      catalogDeorbited: [],
      catalogExited: [],
      bountyEarnings: 0,
      salvageEarnings: 0,
      catalogBonus: 0,
      contractBonus: 0,
      partReuseRefund: 0,
      recoveryCost: 0,
      saltwaterPenalty: 0,
      restrictedFine: 0,
      autoDroneCollisions: 0,
      autoDroneDamageCost: 0,
      damagedAutoSiteIds: [],
      launchCostPaid: 0,
      netCash: 0,
      researchEarned: 0,
      playerDebrisCreated: null,
      kesslerEvents: 0,
      eligibleForAutomation: false,
      blueprintName: 'Test Rig',
      targetShellId: 'shrapnel',
      corkWornAway: false,
      conjunctionsPrevented: 0,
      volatileDetonatedCount: 0,
      shearedSegmentCount: 0,
      moonDiscoveredNow: false,
      ringCleanupGained: {},
      ...overrides,
    });

    // 1. Flying SSO-X ('shrapnel') with a de-orbit + 0 shears completes deorbitC (LEO<=SSO) & zeroShearC,
    // advances flexC, does NOT advance intactC (was de-orbited, not returned intact), and does NOT advance MEO safeHazC!
    evaluateContractsAfterMission(
      state,
      makeSummary({
        targetShellId: 'shrapnel',
        catalogDeorbited: [sampleCat],
        debrisVaporized: 10,
        shearedSegmentCount: 0,
      })
    );
    expect(deorbitC.completed).toBe(true);
    expect(zeroShearC.completed).toBe(true);
    expect(intactC.progress).toBe(0);
    expect(flexC.progress).toBe(11);
    expect(safeHazC.progress).toBe(0);

    // 2. Flying MEO and detonating a volatile tank gives ZERO progress on safeHazC, while intact return completes intactC!
    evaluateContractsAfterMission(
      state,
      makeSummary({
        targetShellId: 'meo',
        catalogReturned: [sampleCat],
        volatileDetonatedCount: 1,
      })
    );
    expect(intactC.completed).toBe(true);
    expect(safeHazC.progress).toBe(0);

    // 3. Flying MEO cleanly with 0 volatile detonations completes safeHazC!
    evaluateContractsAfterMission(
      state,
      makeSummary({
        targetShellId: 'meo',
        catalogDeorbited: [sampleCat, sampleCat],
        volatileDetonatedCount: 0,
      })
    );
    expect(safeHazC.completed).toBe(true);
  });
});
