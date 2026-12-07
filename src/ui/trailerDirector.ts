import * as planck from 'planck';
import { applyAccessibilityDocumentAttrs, createDefaultAccessibility } from '../game/accessibility';
import { sfx } from '../game/audio';
import {
  CURATED_ARTIFACTS,
  FIRST_DUST_JAR_EXHIBIT,
  MOON_DUST_EXHIBIT,
  OWN_WRECK_EXHIBIT,
  PAINT_FLECK_EXHIBIT,
  WORN_CORK_EXHIBIT,
} from '../game/catalog';
import { createInitialLaunchSites, getCircularSpeed, SCALE_PRESETS } from '../game/config';
import { CONTRACT_DEFAULT_LAUNCHES, MUSEUM_CONTRACT_LAUNCHES } from '../game/contracts';
import {
  createDefaultRingCleanup,
  createIncidentNewspaper,
  evaluateMissionNewspaper,
} from '../game/newspaper';
import { createBootstrapBlueprint, createStarterScoopBlueprint, TECH_TREE } from '../game/parts';
import { LiveDebris } from '../game/simulation';
import { CraftBlueprint, GameState, MissionSummary, NewspaperIssue } from '../game/types';
import { BuilderView } from './builderView';
import { FlightplanView } from './flightplanView';
import { FlightView } from './flightView';
import { MenuView } from './menuView';
import { renderScaleSettingsView } from './metaViews';
import { renderMuseumView } from './museumView';
import { showIncidentIntroModal, showNewspaperModal } from './newspaperView';
import { TechTreeView } from './techTreeView';

export interface TrailerAudioCue {
  t: number;
  kind:
    | 'whoosh'
    | 'coffee_drop'
    | 'alarm'
    | 'clank'
    | 'snap'
    | 'impact'
    | 'laser'
    | 'harpoon'
    | 'latch'
    | 'gazette'
    | 'kessler_100'
    | 'chime'
    | 'fanfare';
}

declare global {
  interface Window {
    __TRAILER_DONE__?: boolean;
    __TRAILER_PROGRESS__?: { elapsed: number; total: number; scene: string };
    __TRAILER_AUDIO_LOG__?: TrailerAudioCue[];
  }
}

interface TrailerScene {
  id: string;
  duration: number;
  kicker?: string;
  headline?: string;
  subtitle?: string;
  centerCard?: boolean;
  beatSlate?: 'cyan' | 'amber' | 'red';
  onEnter: () => void;
  onTick?: (sceneSec: number, dt: number) => void;
  onExit?: () => void;
}

function makeOverconfidentWideBlueprint(): CraftBlueprint {
  return {
    id: 'bp_trailer_wide',
    name: 'Overconfident Wide-Boy',
    advancedStaging: false,
    isBootstrap: false,
    parts: [
      { uid: 'w1', defId: 'pod_starter', x: 0, y: 2.2, rotation: 0, stage: 2 },
      { uid: 'w2', defId: 'tank_small', x: 0, y: 0.35, rotation: 0, stage: 0 },
      { uid: 'w3', defId: 'tank_small', x: 0, y: -1.85, rotation: 0, stage: 0 },
      { uid: 'w4', defId: 'engine_heavy', x: 0, y: -3.75, rotation: 0, stage: 0 },
      { uid: 'w5', defId: 'cork_bumper', x: 0, y: 3.3, rotation: 0, stage: 1 },
      { uid: 'w6', defId: 'chute_basic', x: 1.2, y: 2.2, rotation: -Math.PI / 2, stage: 2 },
    ],
    trusses: [],
    panels: [
      { uid: 'wpan_L', a: { x: -1.1, y: 3.3 }, b: { x: -5.2, y: 4.1 }, material: 'cork', thickness: 0.36 },
      { uid: 'wpan_R', a: { x: 1.1, y: 3.3 }, b: { x: 5.2, y: 4.1 }, material: 'cork', thickness: 0.36 },
    ],
  };
}

function makeRecklessRammerBlueprint(): CraftBlueprint {
  return {
    id: 'bp_trailer_rammer',
    name: 'Reckless Rammer Mk0',
    advancedStaging: false,
    isBootstrap: false,
    parts: [
      { uid: 'r1', defId: 'pod_starter', x: 0, y: 2.35, rotation: 0, stage: 2 },
      { uid: 'r2', defId: 'tank_large', x: 0, y: 0.0, rotation: 0, stage: 0 },
      { uid: 'r3', defId: 'engine_heavy', x: 0, y: -2.4, rotation: 0, stage: 0 },
      { uid: 'r4', defId: 'cork_bumper', x: 0, y: 3.45, rotation: 0, stage: 1 },
      { uid: 'r5', defId: 'rcs_block', x: -0.95, y: 2.1, rotation: 0, stage: 1 },
      { uid: 'r6', defId: 'rcs_block', x: 0.95, y: 2.1, rotation: 0, stage: 1 },
    ],
    trusses: [
      { uid: 'rt1', a: { x: -0.9, y: 0.8 }, b: { x: -2.3, y: 4.1 } },
      { uid: 'rt2', a: { x: 0.9, y: 0.8 }, b: { x: 2.3, y: 4.1 } },
    ],
    panels: [
      { uid: 'rpan1', a: { x: -1.1, y: 3.45 }, b: { x: -2.3, y: 4.1 }, material: 'aluminum', thickness: 0.24 },
      { uid: 'rpan2', a: { x: 1.1, y: 3.45 }, b: { x: 2.3, y: 4.1 }, material: 'aluminum', thickness: 0.24 },
    ],
  };
}

function makeArsenalTugBlueprint(): CraftBlueprint {
  return {
    id: 'bp_trailer_tug',
    name: 'Orbital Harvester Mk3',
    advancedStaging: false,
    isBootstrap: false,
    parts: [
      { uid: 'a1', defId: 'pod_auto', x: 0, y: 2.35, rotation: 0, stage: 2 },
      { uid: 'a2', defId: 'tank_large', x: 0, y: 0.0, rotation: 0, stage: 0 },
      { uid: 'a3', defId: 'engine_orbital', x: 0, y: -2.3, rotation: 0, stage: 0 },
      { uid: 'a4', defId: 'mag_clamp', x: 0, y: 3.525, rotation: 0, stage: 1 },
      { uid: 'a5', defId: 'grapple_winch', x: 1.4, y: 2.35, rotation: 0, stage: 1 },
      { uid: 'a6', defId: 'laser_nudger', x: -1.4, y: 2.35, rotation: 0, stage: 1 },
      { uid: 'a7', defId: 'net_launcher', x: -1.35, y: 0.45, rotation: 0, stage: 1 },
      { uid: 'a8', defId: 'dragsail_launcher', x: 1.35, y: 0.45, rotation: 0, stage: 1 },
      { uid: 'a9', defId: 'chute_heavy', x: 1.35, y: -0.95, rotation: -Math.PI / 2, stage: 2 },
    ],
    trusses: [
      { uid: 'at1', a: { x: -0.9, y: -0.5 }, b: { x: -2.6, y: 3.7 } },
      { uid: 'at2', a: { x: 0.9, y: -0.5 }, b: { x: 2.6, y: 3.7 } },
    ],
    panels: [
      { uid: 'ap1', a: { x: -1.4, y: 2.95 }, b: { x: -2.6, y: 3.7 }, material: 'whipple', thickness: 0.28 },
      { uid: 'ap2', a: { x: 1.4, y: 2.95 }, b: { x: 2.6, y: 3.7 }, material: 'aerogel', thickness: 0.28 },
    ],
  };
}

function createTrailerState(): GameState {
  const allTechIds = TECH_TREE.map((t) => t.id);
  const scoop = createStarterScoopBlueprint();
  const tug = makeArsenalTugBlueprint();
  const boot = createBootstrapBlueprint();
  const launchSites = createInitialLaunchSites();
  for (let i = 1; i < launchSites.length; i++) {
    launchSites[i].unlocked = true;
    launchSites[i].active = true;
    launchSites[i].paused = false;
    launchSites[i].assignedBlueprint = JSON.parse(JSON.stringify(i === 1 ? scoop : tug));
    launchSites[i].assignedBlueprintName = i === 1 ? scoop.name : tug.name;
    launchSites[i].assignedTargetShellId = i === 1 ? 'vleo' : 'leo';
    launchSites[i].provenCashPerCycle = 420;
    launchSites[i].provenResearchPerCycle = 18;
    launchSites[i].provenDebrisCleared = 22;
  }

  const featuredArtifacts = [
    FIRST_DUST_JAR_EXHIBIT,
    PAINT_FLECK_EXHIBIT,
    WORN_CORK_EXHIBIT,
    OWN_WRECK_EXHIBIT,
    MOON_DUST_EXHIBIT,
    ...CURATED_ARTIFACTS.slice(0, 5),
  ];

  const acc = createDefaultAccessibility();
  acc.reducedMotion = false;
  acc.screenShakeIntensity = 0.85;
  acc.autoGrabEnabled = true;
  acc.autoSlowOnRelic = false; // trailer controls slow-mo timing explicitly
  acc.visualAudioCues = true;
  acc.uiScale = 1.0;

  return {
    cash: 6420,
    research: 340,
    missionCount: 11,
    unlockedTechIds: allTechIds,
    fieldMilestones: ['safe_landing', 'cork_worn', 'grapple_catch', 'conjunction_prevented', 'thermal_survived'],
    recoveredCatalog: featuredArtifacts.map((art, idx) => ({
      catalogId: art.catalogId,
      name: art.name,
      category: art.category,
      story: art.story,
      year: art.year,
      origin: art.origin,
      shape: art.shape,
      agencyOrNation: art.agencyOrNation,
      realOrbitNote: art.realOrbitNote,
      educationalFact: art.educationalFact,
      comedicNote: art.comedicNote,
      gazetteHeadline:
        art.catalogId === 'EDU-0004' ? 'CLEANUP CREW LOCATES NEW SOURCE OF DEBRIS' : undefined,
      method: 'museum',
      rewardCash: art.salvageValue,
      rewardResearch: art.researchValue,
      missionNumber: idx + 1,
    })),
    persistentPlayerDebris: [],
    contracts: [
      {
        id: 'tr_c1',
        title: 'Museum Request: Marked Vanguard Paint Fleck',
        description: 'Nudge off-center in VLEO to embed EDU-0002 right into your cork pad.',
        kind: 'museum_maglock',
        targetCount: 1,
        progress: 0,
        targetShellId: 'vleo',
        targetCatalogId: 'EDU-0002',
        rewardCash: 480,
        rewardResearch: 24,
        completed: false,
        source: 'museum',
        remainingLaunches: MUSEUM_CONTRACT_LAUNCHES,
      },
      {
        id: 'tr_c2',
        title: 'LEO Shrapnel Sweeper',
        description: 'Sweep or vaporize 18 fragments in LEO before conjunction risk climbs.',
        kind: 'bulk_small',
        targetCount: 18,
        progress: 6,
        targetShellId: 'leo',
        rewardCash: 560,
        rewardResearch: 22,
        completed: false,
        source: 'agency',
        remainingLaunches: CONTRACT_DEFAULT_LAUNCHES,
      },
    ],
    contractOffers: [],
    launchSites,
    scaleConfig: JSON.parse(JSON.stringify(SCALE_PRESETS.compact)),
    currentBlueprint: JSON.parse(JSON.stringify(scoop)),
    savedBlueprints: [
      JSON.parse(JSON.stringify(scoop)),
      JSON.parse(JSON.stringify(tug)),
      JSON.parse(JSON.stringify(boot)),
    ],
    provenShellIds: ['vleo', 'leo', 'shrapnel'],
    ringCleanup: {
      ...createDefaultRingCleanup(),
      vleo: 72,
      leo: 48,
      shrapnel: 24,
      meo: 10,
      geo: 0,
    },
    newspapers: [createIncidentNewspaper(1)],
    seenStoryEvents: [],
    introSeen: true,
    tutorialStep: 'completed',
    victoryTriggered: false,
    cycleCount: 1,
    moonDiscovered: true,
    audioMuted: false,
    audioVolume: 0.68,
    accessibility: acc,
    currentFlightPlan: {
      targetShellId: 'vleo',
      orbitLoops: 0.9,
      stayInLowestRing: true,
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.18,
    },
    totalDebrisCleared: 284,
    kesslerIndex: 18,
  };
}

/**
 * Self-contained, deterministic scripted showcase director for DebrisGame (~3m 12s).
 * Runs completely isolated from localStorage (never touches user saves) and supports both:
 *  - Live interactive viewing (`?trailer=1` or Main Menu "Watch Trailer")
 *  - Deterministic headless 1080p MP4 capture (`?trailer=1&record=1`)
 */
export class TrailerDirector {
  private root: HTMLElement;
  private onExit?: () => void;
  private isRecordMode: boolean;
  private state: GameState;

  private stageEl!: HTMLElement;
  private topbarEl!: HTMLElement;
  private fadeEl!: HTMLElement;
  private captionEl!: HTMLElement;
  private titleCardEl!: HTMLElement;
  private progressFillEl!: HTMLElement;
  private kesslerValEl!: HTMLElement;

  private activeView: { destroy?: () => void } | null = null;
  private activeFlight: FlightView | null = null;
  private activeBuilder: BuilderView | null = null;

  private scenes: TrailerScene[] = [];
  private sceneIdx = -1;
  private sceneElapsed = 0;
  private totalElapsed = 0;
  private totalDuration = 0;
  private rafId = 0;
  private lastTs = performance.now();
  private finished = false;
  private destroyed = false;
  private audioLog: TrailerAudioCue[] = [];

  // Shared artifacts captured between trailer scenes
  private sweepSummary: MissionSummary | null = null;
  private sweepSnapshotUrl: string | undefined;
  private ramSnapshotUrl: string | undefined;
  private kesslerSnapshotUrl: string | undefined;

  constructor(root: HTMLElement, isRecordMode: boolean, onExit?: () => void) {
    this.root = root;
    this.isRecordMode = isRecordMode;
    this.onExit = onExit;
    this.state = createTrailerState();

    applyAccessibilityDocumentAttrs(this.state.accessibility!);
    sfx.setAudioSettings(this.state.audioVolume ?? 0.68, isRecordMode);
    window.__TRAILER_DONE__ = false;
    window.__TRAILER_AUDIO_LOG__ = this.audioLog;

    this.renderChrome();
    const allScenes = this.buildStoryboard();
    const sceneFilter = new URLSearchParams(window.location.search).get('scene')?.trim();
    if (sceneFilter) {
      const matched = allScenes.filter((s) => s.id === sceneFilter || s.id.includes(sceneFilter));
      this.scenes = matched.length > 0 ? matched : allScenes;
    } else {
      this.scenes = allScenes;
    }
    this.totalDuration = this.scenes.reduce((sum, s) => sum + s.duration, 0);

    window.addEventListener('keydown', this.onKeyDown);
    this.enterScene(0);
    this.startLoop();
  }

  public destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown);
    this.clearStage();
    sfx.stopFlightAmbience();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && !this.isRecordMode && this.onExit) {
      this.destroy();
      this.onExit();
    }
  };

  private logAudio(kind: TrailerAudioCue['kind']): void {
    this.audioLog.push({ t: Number(this.totalElapsed.toFixed(3)), kind });
  }

  private renderChrome(): void {
    this.root.innerHTML = `
      <div class="trailer-shell">
        <header class="topbar trailer-topbar" id="tr-topbar" style="display:none;">
          <div class="brand">
            <div class="brand-mark">DG</div>
            <div>
              <div class="brand-title">DebrisGame</div>
              <div class="brand-sub">v0.1 · Physics Orbital Cleanup</div>
            </div>
          </div>
          <div class="telemetry-strip">
            <div class="stat-pill"><span class="stat-label">Funds</span><span class="stat-val val-green" id="tr-cash">$6,420</span></div>
            <div class="stat-pill"><span class="stat-label">RP</span><span class="stat-val val-violet" id="tr-rp">340 RP</span></div>
            <div class="stat-pill"><span class="stat-label">Cleared</span><span class="stat-val val-cyan" id="tr-cleared">284</span></div>
            <div class="stat-pill"><span class="stat-label">Kessler</span><span class="stat-val val-amber" id="tr-kessler">18%</span></div>
          </div>
        </header>
        <main class="stage trailer-stage" id="tr-stage"></main>

        <div class="trailer-caption" id="tr-caption" style="opacity:0;"></div>
        <div class="trailer-title-card" id="tr-title-card" style="opacity:0;"></div>
        <div class="trailer-fade" id="tr-fade" style="opacity:1;"></div>

        ${
          !this.isRecordMode
            ? `
              <div class="trailer-controls">
                <div class="trailer-progress-track"><div class="trailer-progress-fill" id="tr-prog-fill"></div></div>
                <button class="btn" id="tr-exit-btn" style="padding:4px 10px;font-size:10.5px;">✕ Exit Trailer [Esc]</button>
              </div>
            `
            : `<div style="display:none;"><div id="tr-prog-fill"></div></div>`
        }
      </div>
    `;

    this.topbarEl = this.root.querySelector('#tr-topbar') as HTMLElement;
    this.stageEl = this.root.querySelector('#tr-stage') as HTMLElement;
    this.fadeEl = this.root.querySelector('#tr-fade') as HTMLElement;
    this.captionEl = this.root.querySelector('#tr-caption') as HTMLElement;
    this.titleCardEl = this.root.querySelector('#tr-title-card') as HTMLElement;
    this.progressFillEl = this.root.querySelector('#tr-prog-fill') as HTMLElement;
    this.kesslerValEl = this.root.querySelector('#tr-kessler') as HTMLElement;

    this.root.querySelector('#tr-exit-btn')?.addEventListener('click', () => {
      if (this.onExit) {
        this.destroy();
        this.onExit();
      }
    });
  }

  private setTopbarVisible(visible: boolean): void {
    this.topbarEl.style.display = visible ? 'flex' : 'none';
  }

  private setKesslerReadout(pct: number): void {
    const p = Math.round(Math.max(0, Math.min(100, pct)));
    this.state.kesslerIndex = p;
    this.kesslerValEl.textContent = `${p}%`;
    this.kesslerValEl.className = `stat-val ${p >= 65 ? 'val-red' : p >= 30 ? 'val-amber' : 'val-green'}`;
  }

  private clearStage(): void {
    if (this.activeView?.destroy) {
      this.activeView.destroy();
    }
    this.activeView = null;
    this.activeFlight = null;
    this.activeBuilder = null;
    // Remove any open modals attached to root (Gazette / Opening Incident / Cutscenes)
    this.root
      .querySelectorAll('.gazette-overlay, .gazette-backdrop, .incident-backdrop, .debrief-overlay')
      .forEach((el) => el.remove());
    this.stageEl.innerHTML = '';
    sfx.stopFlightAmbience();
  }

  private grabCanvasSnapshot(): string | undefined {
    const c = this.stageEl.querySelector('canvas');
    if (!c) return undefined;
    try {
      return c.toDataURL('image/jpeg', 0.86);
    } catch {
      return undefined;
    }
  }

  private mountLiveFlight(bp: CraftBlueprint, shellId: string, opts?: { stayLow?: boolean }): FlightView {
    this.clearStage();
    this.setTopbarVisible(true);
    this.state.currentBlueprint = JSON.parse(JSON.stringify(bp));
    this.state.currentFlightPlan = {
      targetShellId: shellId,
      orbitLoops: 0.9,
      stayInLowestRing: opts?.stayLow ?? shellId === 'vleo',
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.2,
    };
    const fv = new FlightView(this.stageEl, this.state, {
      onMissionComplete: () => {},
      onReturnToBuilder: () => {},
      onOpenMuseum: () => {},
      onReadNewspaper: () => {},
      onRelaunch: () => {},
      onAssignAutomation: () => {},
    });
    this.activeView = fv;
    this.activeFlight = fv;
    return fv;
  }

  private buildStoryboard(): TrailerScene[] {
    let flags: Record<string, boolean> = {};

    const makeBeat = (
      id: string,
      duration: number,
      headline: string,
      subtitle?: string,
      tone: 'cyan' | 'amber' | 'red' = 'cyan',
      cue: TrailerAudioCue['kind'] = 'whoosh'
    ): TrailerScene => ({
      id,
      duration,
      centerCard: true,
      beatSlate: tone,
      headline,
      subtitle,
      onEnter: () => {
        this.clearStage();
        this.setTopbarVisible(false);
        this.logAudio(cue);
      },
    });

    return [
      // SCENE 1: Main Menu Living Sky & Title Reveal
      {
        id: '01_title_menu',
        duration: 8.5,
        centerCard: true,
        kicker: '2D PHYSICS ORBITAL CLEANUP & SALVAGE',
        headline: 'DEBRISGAME',
        subtitle: '“The important thing is that the debris comes down. Ideally with the spacecraft.”',
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(false);
          this.logAudio('whoosh');
          this.activeView = new MenuView(this.stageEl, this.state, {
            onContinueOrStart: () => {},
            onNewCampaign: () => {},
            onOpenSettings: () => {},
            onWatchIntro: () => {},
          });
          // Hide the interactive left card cleanly so the full-bleed sweeping ships shine behind the title card
          const card = this.stageEl.querySelector('.menu-card') as HTMLElement | null;
          if (card) card.style.opacity = '0';
        },
      },

      makeBeat('b1_incident', 1.9, 'ONE SPILLED MUG.', '80,000 PIECES OF ORBITING SCRAP.', 'cyan'),

      // SCENE 2: Animated Coffee-Mug Kessler Incident (100% unobstructed)
      {
        id: '02_coffee_incident',
        duration: 19.0,
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(false);
          this.logAudio('coffee_drop');
          const incident = createIncidentNewspaper(1);
          showIncidentIntroModal(this.root, incident, () => {});
          flags = {};
        },
        onTick: (sec) => {
          if (sec > 7.2 && !flags.alarm) {
            flags.alarm = true;
            this.logAudio('alarm');
          }
          if (sec > 14.5 && !flags.paper) {
            flags.paper = true;
            this.logAudio('gazette');
          }
        },
      },

      makeBeat('b2_build', 1.7, 'BUILD. BRACE. STRESS-TEST.', undefined, 'cyan'),

      // SCENE 3A: Bench Joint Stress & Shake Test Failure
      {
        id: '03a_bench_shake_fail',
        duration: 9.5,
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(true);
          this.setKesslerReadout(18);
          this.state.currentBlueprint = makeOverconfidentWideBlueprint();
          const bv = new BuilderView(this.stageEl, this.state, {
            onChange: () => {},
            onGoFlightplan: () => {},
          });
          bv.setStressOverlay(true);
          this.activeView = bv;
          this.activeBuilder = bv;
          flags = {};
        },
        onTick: (sec) => {
          if (sec >= 2.2 && !flags.shake) {
            flags.shake = true;
            this.activeBuilder?.triggerShakeTest();
            this.logAudio('clank');
          }
          if (sec >= 3.2 && !flags.snap) {
            flags.snap = true;
            this.logAudio('snap');
          }
        },
      },

      makeBeat('b3_launch_anyway', 1.7, '...OR LAUNCH IT ANYWAY.', undefined, 'amber'),

      // SCENE 3B: COMEDY — Launching the Overconfident Wide-Boy Anyway -> Pad Collapse!
      {
        id: '03b_live_pad_collapse',
        duration: 11.5,
        onEnter: () => {
          const fv = this.mountLiveFlight(makeOverconfidentWideBlueprint(), 'vleo');
          const sim = fv.getSimulation();
          sim.guidanceEnabled = false;
          fv.setZoomTarget(24, true);
          flags = {};
        },
        onTick: (sec) => {
          const fv = this.activeFlight;
          if (!fv) return;
          const sim = fv.getSimulation();
          if (sec >= 1.2 && !flags.ignited) {
            flags.ignited = true;
            sim.launched = true;
            sim.throttle = 1.0;
            this.logAudio('whoosh');
          }
          if (!flags.snapped && sim.fixtures.some((f) => f.meta.kind === 'panel' && f.meta.broken)) {
            flags.snapped = true;
            this.logAudio('snap');
          }
          if (sec >= 6.8 && !flags.cut) {
            flags.cut = true;
            sim.throttle = 0;
          }
        },
      },

      makeBeat('b4_engineer', 1.8, 'ENGINEER IT RIGHT.', 'SWEEP EVERY GRAIN.', 'cyan'),

      // SCENE 4A: Truss-Braced Cork-Scoop Mk1 Passes Shake Test
      {
        id: '04a_bench_truss_pass',
        duration: 8.0,
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(true);
          this.state.currentBlueprint = createStarterScoopBlueprint();
          const bv = new BuilderView(this.stageEl, this.state, {
            onChange: () => {},
            onGoFlightplan: () => {},
          });
          bv.setStressOverlay(true);
          this.activeView = bv;
          this.activeBuilder = bv;
          flags = {};
        },
        onTick: (sec) => {
          if (sec >= 1.6 && !flags.shake) {
            flags.shake = true;
            this.activeBuilder?.triggerShakeTest();
            this.logAudio('clank');
          }
          if (sec >= 4.0 && !flags.pass) {
            flags.pass = true;
            this.logAudio('chime');
          }
        },
      },

      // SCENE 4B: Interactive Flightplan Map & Launch-Based Contracts
      {
        id: '04b_flightplan',
        duration: 7.5,
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(true);
          this.state.currentBlueprint = createStarterScoopBlueprint();
          this.activeView = new FlightplanView(this.stageEl, this.state, {
            onChange: () => {},
            onLaunch: () => {},
            onBackToBuilder: () => {},
            onOpenContracts: () => {},
          });
          this.logAudio('whoosh');
        },
      },

      // SCENE 5A: Live VLEO Sweep + Marked Vanguard Paint Fleck (EDU-0002)
      {
        id: '05a_vleo_sweep_fleck',
        duration: 12.5,
        onEnter: () => {
          const fv = this.mountLiveFlight(createStarterScoopBlueprint(), 'vleo');
          const sim = fv.getSimulation();
          sim.launched = true;
          sim.guidanceEnabled = false;
          sim.sasEnabled = true;
          const R = sim.scaleCfg.planetRadius;
          const alt = sim.scaleCfg.shells[0].targetAlt;
          const rOrb = R + alt;
          const vCirc = getCircularSpeed(sim.scaleCfg, alt);
          sim.originX = 0;
          sim.originY = rOrb;
          sim.craftBody.setTransform(planck.Vec2(0, 0), -Math.PI / 2); // nose pointing +X prograde
          sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
          fv.setZoomTarget(25, true);

          // Seed a glistening stream of micro-flecks + Marked Paint Fleck EDU-0002 right ahead in cork scoop path!
          const extra: LiveDebris[] = [];
          for (let i = 0; i < 16; i++) {
            const ahead = 14 + i * 7.5;
            extra.push({
              id: `tr_micro_${i}`,
              tier: i % 4 === 0 ? 'small' : 'micro',
              shellId: 'vleo',
              x: ahead,
              y: rOrb + (Math.sin(i * 1.3) * 1.4),
              vx: vCirc - 14,
              vy: 0,
              angle: i,
              omega: 1.5,
              mass: 0.25,
              radius: i % 4 === 0 ? 0.26 : 0.16,
              material: 'paint/foil',
              color: i % 2 === 0 ? '#ffd88a' : '#9ed5ff',
              body: null,
              ejectedCreditGiven: false,
              removed: false,
            });
          }
          // Add one fast glancing aluminum bolt to populate a real Catch Map bounce deflection arrow too!
          extra.push({
            id: 'tr_bounce_bolt',
            tier: 'small',
            shellId: 'vleo',
            x: 78,
            y: rOrb - 2.3,
            vx: vCirc - 58,
            vy: 3,
            angle: 0.4,
            omega: 3,
            mass: 1.8,
            radius: 0.3,
            material: 'fast aluminum bolt',
            color: '#ff8a65',
            body: null,
            ejectedCreditGiven: false,
            removed: false,
          });
          // Marked Paint Fleck EDU-0002 right on our gentle upward nudge line
          const existingFleck = sim.debris.find((d) => d.catalog?.catalogId === 'EDU-0002');
          if (existingFleck) existingFleck.removed = true;
          extra.push({
            id: 'cat_EDU-0002',
            tier: 'small',
            shellId: 'vleo',
            x: 112,
            y: rOrb + 0.6,
            vx: vCirc - 15,
            vy: 0,
            angle: 0,
            omega: 1.2,
            mass: PAINT_FLECK_EXHIBIT.mass,
            radius: 0.42,
            material: 'Vanguard paint fleck',
            color: '#ffe98a',
            catalog: { ...PAINT_FLECK_EXHIBIT },
            body: null,
            ejectedCreditGiven: false,
            removed: false,
          });
          sim.debris = [...extra, ...sim.debris];
          sim.lockedTargetId = 'cat_EDU-0002';
          flags = {};
        },
        onTick: (sec) => {
          const fv = this.activeFlight;
          if (!fv) return;
          const sim = fv.getSimulation();
          // Keep gentle dust flux flowing & capture snapshot at peak action
          if (sec >= 6.5 && !flags.snap) {
            flags.snap = true;
            this.sweepSnapshotUrl = this.grabCanvasSnapshot();
          }
          if (sim.paintFleckEmbedded && !flags.fleckSfx) {
            flags.fleckSfx = true;
            this.logAudio('chime');
          }
          if (sec >= 11.8 && !flags.buildSum) {
            flags.buildSum = true;
            // Trigger clean landed summary with real Catch Map data from this flight!
            sim.maxAltitudeReached = 265;
            const padR = sim.scaleCfg.planetRadius + 0.05;
            sim.originX = 0;
            sim.originY = padR;
            sim.craftBody.setTransform(planck.Vec2(0, 0), 0);
            sim.craftBody.setLinearVelocity(planck.Vec2(0, -4));
          }
        },
        onExit: () => {
          const fv = this.activeFlight;
          if (fv?.getSimulation().summary) {
            this.sweepSummary = fv.getSimulation().summary;
          }
        },
      },

      // SCENE 5B: Post-Flight Catch Map Debrief -> Shareable Orbital Gazette Front Page!
      {
        id: '05b_catch_map_and_gazette',
        duration: 12.5,
        onEnter: () => {
          const fv = this.mountLiveFlight(createStarterScoopBlueprint(), 'vleo');
          const sim = fv.getSimulation();
          sim.paused = true;
          const fallbackSummary: MissionSummary = this.sweepSummary ?? {
            missionNumber: 12,
            outcome: 'landed',
            landingZone: {
              id: 'spaceport_home',
              name: 'Home Spaceport',
              kind: 'spaceport',
              startAngle: -0.22,
              endAngle: 0.22,
              salvageMultiplier: 1,
              recoveryFee: 40,
              partReuseRatio: 0.9,
              finePerImpact: 0,
              color: '#3ce396',
            },
            touchdownSpeed: 4.2,
            durationSec: 68,
            dustCaptured: 46,
            microCaptured: 9,
            smallCaptured: 4,
            debrisVaporized: 3,
            debrisEjected: 2,
            catalogReturned: [PAINT_FLECK_EXHIBIT],
            catalogMuseumReturned: [PAINT_FLECK_EXHIBIT],
            catalogDeorbited: [],
            catalogExited: [],
            bountyEarnings: 240,
            salvageEarnings: 580,
            catalogBonus: 260,
            contractBonus: 480,
            partReuseRefund: 920,
            recoveryCost: 40,
            saltwaterPenalty: 0,
            restrictedFine: 0,
            autoDroneCollisions: 0,
            autoDroneDamageCost: 0,
            damagedAutoSiteIds: [],
            launchCostPaid: 1067,
            netCash: 1113,
            researchEarned: 42,
            playerDebrisCreated: null,
            kesslerEvents: 0,
            eligibleForAutomation: false,
            blueprintName: 'Cork-Scoop Mk1',
            targetShellId: 'vleo',
            corkWornAway: false,
            conjunctionsPrevented: 0,
            paintFleckEmbedded: true,
            moonDiscoveredNow: false,
            ringCleanupGained: { vleo: 9.4 },
            catchMap: {
              fixtures: sim.fixtures.map((f) => ({
                uid: f.meta.uid,
                kind: f.meta.kind,
                defId: f.meta.defId,
                material: f.meta.material,
                label: f.meta.defId ?? 'Cork panel',
                cx: f.meta.cx,
                cy: f.meta.cy,
                w: f.meta.w,
                h: f.meta.h,
                rotation: f.meta.rotation,
                a: f.meta.a,
                b: f.meta.b,
                thickness: f.meta.thickness,
                broken: false,
                hp: f.meta.maxHp * 0.72,
                maxHp: f.meta.maxHp,
                dustCount: f.meta.material === 'cork' ? 16 : 0,
                microCount: f.meta.material === 'cork' ? 3 : 0,
                smallCount: f.meta.defId === 'cork_bumper' ? 2 : 0,
                bouncedCount: f.meta.defId === 'tank_small' ? 2 : 0,
              })),
              bounces: [
                { lx: -0.95, ly: 0.4, outVx: -14, outVy: 8, tier: 'small', reason: 'hard_surface' },
                { lx: 1.8, ly: 4.3, outVx: 12, outVy: 11, tier: 'small', reason: 'too_fast' },
              ],
              securedViaWinch: 0,
              clampedCount: 0,
            },
          };
          this.sweepSummary = fallbackSummary;
          fv.presentSummaryDebrief(fallbackSummary);
          // Scroll debrief card gently so the schematic Post-Flight Catch Map canvas sits center-frame
          const debriefCard = this.stageEl.querySelector('.debrief-card') as HTMLElement | null;
          if (debriefCard) debriefCard.scrollTop = 70;
          this.logAudio('chime');
          flags = {};
        },
        onTick: (sec) => {
          if (sec >= 6.8 && !flags.gazette) {
            flags.gazette = true;
            this.logAudio('gazette');
            const issue: NewspaperIssue = {
              id: 'tr_paper_sweep',
              editionNumber: 12,
              missionNumber: 12,
              dateLabel: 'DAY 14 · ORBITAL DESK',
              headline: 'CORK SCOOP BRINGS HOME VANGUARD PAINT FLECK',
              subhead: 'Curators delighted; engineers quietly inspect two bounced bolts on the Catch Map.',
              body: 'A truss-braced Cork-Scoop Mk1 swept dozens of micro-grains across VLEO before nudging off-corridor to embed the historic EDU-0002 paint fleck intact into its nose pad.',
              quoteSpeaker: 'CHIEF ENGINEER',
              quoteText: 'The Catch Map never lies. Next time we widen the aerogel lip by forty centimeters.',
              tag: 'museum',
              snapshotDataUrl: this.sweepSnapshotUrl,
              snapshotCaption: 'VLEO telephoto: Cork-Scoop Mk1 sweeping micro-dust & EDU-0002.',
              read: false,
            };
            showNewspaperModal(this.root, issue, () => {}, () => {});
          }
        },
      },

      makeBeat('b5_speed', 1.7, 'WATCH YOUR CLOSING SPEED.', undefined, 'amber'),

      // SCENE 6: COMEDY #2 — Going Headfirst Far Too Fast Into a Heavy Object -> Fragment Dispersion!
      {
        id: '06_headfirst_shatter',
        duration: 14.5,
        onEnter: () => {
          const fv = this.mountLiveFlight(makeRecklessRammerBlueprint(), 'leo');
          const sim = fv.getSimulation();
          sim.launched = true;
          sim.guidanceEnabled = false;
          sim.sasEnabled = true;
          // Harden ONLY the cockpit core so the nose & wings shear off and the booster shatters
          // into fragments right in front of camera without a debrief modal immediately covering the explosion!
          const podFix = sim.fixtures.find((f) => f.meta.defId === 'pod_starter');
          if (podFix) {
            podFix.meta.hp = 1200;
            podFix.meta.maxHp = 1200;
          }
          const R = sim.scaleCfg.planetRadius;
          const alt = sim.scaleCfg.shells[1].targetAlt;
          const rOrb = R + alt;
          const vCirc = getCircularSpeed(sim.scaleCfg, alt);
          sim.originX = 0;
          sim.originY = rOrb;
          sim.craftBody.setTransform(planck.Vec2(0, 0), -Math.PI / 2);
          sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
          sim.throttle = 0.22; // bright engine plume while staying safely inside LEO thermal speed envelope!
          sim.thermalStress = 0;
          fv.setZoomTarget(18, true);

          // Place a heavy retrograde derelict booster dead ahead (~2.2s approach at ~94 m/s closing speed!)
          const heavyTarget: LiveDebris = {
            id: 'tr_heavy_stage',
            tier: 'catalog',
            shellId: 'leo',
            x: 215,
            y: rOrb,
            vx: vCirc - 94,
            vy: 0,
            angle: 0.5,
            omega: 1.9,
            mass: 165,
            radius: 1.85,
            material: 'Upper Booster Stage',
            color: '#c8b2ff',
            catalog: { ...CURATED_ARTIFACTS[2] },
            body: null,
            ejectedCreditGiven: false,
            removed: false,
          };
          sim.debris = [heavyTarget, ...sim.debris.slice(0, 40)];
          sim.lockedTargetId = heavyTarget.id;
          flags = {};
        },
        onTick: (sec) => {
          const fv = this.activeFlight;
          if (!fv) return;
          const sim = fv.getSimulation();
          // Keep thermal stress zeroed so the collision is pure kinetic shrapnel dispersion (never thermal breakup)
          sim.thermalStress = 0;
          // Keep the heavy retrograde booster aligned onto a dead-center head-on intercept before impact
          if (!flags.hit && sec < 3.4) {
            const tgt = sim.debris.find((d) => d.id === 'tr_heavy_stage' && !d.removed);
            if (tgt) {
              const cp = sim.getCraftWorldPos();
              const cv = sim.getCraftWorldVel();
              const dx = cp.x - tgt.x;
              const dy = cp.y - tgt.y;
              const dist = Math.hypot(dx, dy);
              if (dist > 4) {
                const closeSpeed = 94;
                const desiredVx = cv.x + (dx / dist) * closeSpeed;
                const desiredVy = cv.y + (dy / dist) * closeSpeed;
                tgt.vx = desiredVx;
                tgt.vy = desiredVy;
                if (tgt.body) {
                  tgt.body.setLinearVelocity(planck.Vec2(desiredVx, desiredVy));
                }
              }
            }
          }
          if (sim.kesslerEvents > 0 && !flags.hit) {
            flags.hit = true;
            flags.hitTime = true;
            sim.throttle = 0;
            // Pull back slightly after impact so viewers see all 9 dispersed fragments scattering wide!
            fv.setZoomTarget(14, false);
            this.logAudio('impact');
          }
          if (flags.hit && !flags.snap && sec >= 3.3) {
            flags.snap = true;
            this.ramSnapshotUrl = this.grabCanvasSnapshot();
          }
          if (sec >= 9.2 && !flags.gazette) {
            flags.gazette = true;
            sim.paused = true;
            this.logAudio('gazette');
            const crashPaper: NewspaperIssue = {
              id: 'tr_paper_ram',
              editionNumber: 13,
              missionNumber: 13,
              dateLabel: 'DAY 15 · BREAKING',
              headline: 'CLEANUP CREW LOCATES NEW SOURCE OF DEBRIS',
              subhead: 'It was their own ship, arriving 92 m/s too enthusiastically.',
              body: 'Telemetry confirms Reckless Rammer Mk0 struck a 165 kg derelict stage headfirst in LEO, dispersing the booster into nine glowing shrapnel pieces and gently raising the global Kessler Index.',
              quoteSpeaker: 'GROUND CONTROL',
              quoteText: 'We gave them a Magnetic Tractor Beam and a Capture Net. They chose kinetic enthusiasm.',
              tag: 'mission',
              snapshotDataUrl: this.ramSnapshotUrl,
              snapshotCaption: 'High-speed telephoto: heavy derelict dispersing into fragments on impact.',
              read: false,
            };
            showNewspaperModal(this.root, crashPaper, () => {}, () => {});
          }
        },
      },

      makeBeat('b6_arsenal', 1.8, 'HARPOON. LASER. NET. CLAMP.', 'ORBITAL SALVAGE ARSENAL', 'cyan'),

      // SCENE 7A: Harpoon Winch + Zero-Ammo Laser Ablation Nudger
      {
        id: '07a_harpoon_laser',
        duration: 11.5,
        onEnter: () => {
          const fv = this.mountLiveFlight(makeArsenalTugBlueprint(), 'leo');
          const sim = fv.getSimulation();
          sim.launched = true;
          sim.guidanceEnabled = false;
          sim.autoGrabEnabled = true;
          sim.autoDefenseEnabled = true;
          const R = sim.scaleCfg.planetRadius;
          const alt = sim.scaleCfg.shells[1].targetAlt;
          const rOrb = R + alt;
          const vCirc = getCircularSpeed(sim.scaleCfg, alt);
          sim.originX = 0;
          sim.originY = rOrb;
          sim.craftBody.setTransform(planck.Vec2(0, 0), 0);
          sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
          fv.setZoomTarget(22, true);

          // Spawn reachable harpoon salvage on the right + fast incoming bolts on the left for Auto-Laser!
          const custom: LiveDebris[] = [
            {
              id: 'tr_harp_1',
              tier: 'small',
              shellId: 'leo',
              x: 16,
              y: rOrb + 6,
              vx: vCirc - 2,
              vy: -1,
              angle: 0.3,
              omega: 1.5,
              mass: 3.2,
              radius: 0.45,
              material: 'titanium bracket',
              color: '#f5b942',
              body: null,
              ejectedCreditGiven: false,
              removed: false,
            },
            {
              id: 'tr_harp_2',
              tier: 'small',
              shellId: 'leo',
              x: 24,
              y: rOrb - 5,
              vx: vCirc - 3,
              vy: 1,
              angle: 1.1,
              omega: -1.8,
              mass: 2.8,
              radius: 0.42,
              material: 'solar latch pin',
              color: '#ffe08a',
              body: null,
              ejectedCreditGiven: false,
              removed: false,
            },
            {
              id: 'tr_laser_1',
              tier: 'small',
              shellId: 'leo',
              x: -36,
              y: rOrb + 4,
              vx: vCirc + 22,
              vy: -1.5,
              angle: 0,
              omega: 4,
              mass: 1.5,
              radius: 0.34,
              material: 'incoming bolt',
              color: '#ff5c6c',
              body: null,
              ejectedCreditGiven: false,
              removed: false,
            },
            {
              id: 'tr_laser_2',
              tier: 'small',
              shellId: 'leo',
              x: -56,
              y: rOrb + 12,
              vx: vCirc + 26,
              vy: -4,
              angle: 0,
              omega: 5,
              mass: 1.5,
              radius: 0.34,
              material: 'incoming shard',
              color: '#ff5c6c',
              body: null,
              ejectedCreditGiven: false,
              removed: false,
            },
          ];
          sim.debris = [...custom, ...sim.debris.slice(0, 30)];
          flags = {};
        },
        onTick: () => {
          const sim = this.activeFlight?.getSimulation();
          if (!sim) return;
          if (sim.grappleState && !flags.harp) {
            flags.harp = true;
            this.logAudio('harpoon');
          }
          if (sim.laserBeam?.hitting && !flags.laser) {
            flags.laser = true;
            this.logAudio('laser');
          }
          if (sim.winchSecuredCount > 0 && !flags.sec) {
            flags.sec = true;
            this.logAudio('latch');
          }
        },
      },

      // SCENE 7B: 0.25x Precision Slow-Mo + Capture Net [N] + Mag-Lock Clamp on Museum Relic!
      {
        id: '07b_slowmo_net_magclamp',
        duration: 17.5,
        onEnter: () => {
          const fv = this.mountLiveFlight(makeArsenalTugBlueprint(), 'leo');
          const sim = fv.getSimulation();
          sim.launched = true;
          sim.guidanceEnabled = false;
          sim.autoGrabEnabled = false;
          const R = sim.scaleCfg.planetRadius;
          const alt = sim.scaleCfg.shells[1].targetAlt;
          const rOrb = R + alt;
          const vCirc = getCircularSpeed(sim.scaleCfg, alt);
          sim.originX = 0;
          sim.originY = rOrb;
          sim.craftBody.setTransform(planck.Vec2(0, 0), 0);
          sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
          fv.setZoomTarget(25, true);

          // Place Ed White's Thermal EVA Glove spinning wildly just above the Mag-Lock Clamp!
          const glove = CURATED_ARTIFACTS[0];
          const relicObj: LiveDebris = {
            id: `cat_${glove.catalogId}`,
            tier: 'catalog',
            shellId: 'leo',
            x: 0.4,
            y: rOrb + 16,
            vx: vCirc,
            vy: -2.4,
            angle: 0,
            omega: 6.5, // wild tumble!
            mass: glove.mass,
            radius: glove.radius,
            material: glove.material,
            color: '#f5d073',
            catalog: { ...glove },
            body: null,
            ejectedCreditGiven: false,
            removed: false,
          };
          sim.debris = [relicObj, ...sim.debris.slice(0, 25)];
          sim.lockedTargetId = relicObj.id;
          flags = {};
        },
        onTick: (sec) => {
          const fv = this.activeFlight;
          if (!fv) return;
          const sim = fv.getSimulation();
          // Engage 0.25x precision slow-mo between 2.2s and 6.2s!
          const inSlow = sec >= 2.0 && sec <= 6.2;
          fv.setScriptedInput({ slowMode: inSlow });
          if (sec >= 3.2 && !flags.net) {
            flags.net = true;
            sim.deployCaptureNet();
            this.logAudio('chime');
          }
          // After netting stops the spin, gently close into the Mag-Lock Clamp pocket!
          if (sec >= 6.4 && sim.clampedObjects.length === 0) {
            const relic = sim.debris.find((d) => !d.removed && d.catalog);
            if (relic && relic.body) {
              const cp = sim.getCraftWorldPos();
              const cv = sim.getCraftWorldVel();
              const dx = cp.x - relic.x;
              const dy = cp.y + 4.0 - relic.y;
              relic.body.setLinearVelocity(planck.Vec2(cv.x + dx * 0.9, cv.y + dy * 0.9));
            }
          }
          if (sim.clampedObjects.length > 0 && !flags.clamped) {
            flags.clamped = true;
            this.logAudio('latch');
          }
        },
      },

      makeBeat('b7_kessler', 2.0, "DON'T LET KESSLER HIT 100%.", 'CRITICAL ORBITAL CASCADE', 'red', 'alarm'),

      // SCENE 8: KESSLER SYNDROME 100% CASCADE EVENT!
      {
        id: '08_kessler_100_cascade',
        duration: 20.5,
        onEnter: () => {
          this.setKesslerReadout(78);
          const fv = this.mountLiveFlight(makeArsenalTugBlueprint(), 'shrapnel', { stayLow: false });
          const sim = fv.getSimulation();
          sim.launched = true;
          sim.guidanceEnabled = false;
          sim.autoDefenseEnabled = true;
          sim.liveKesslerIndex = 82;
          const R = sim.scaleCfg.planetRadius;
          const alt = sim.scaleCfg.shells[2].targetAlt;
          const rOrb = R + alt;
          const vCirc = getCircularSpeed(sim.scaleCfg, alt);
          sim.originX = 0;
          sim.originY = rOrb;
          sim.craftBody.setTransform(planck.Vec2(0, 0), -Math.PI / 2);
          sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
          fv.setZoomTarget(14, true);

          // Cluster several large derelicts nearby so Wave 1 erupts spectacularly on screen!
          const extras: LiveDebris[] = [];
          const offsets = [
            { dx: 26, dy: 14 },
            { dx: 42, dy: -18 },
            { dx: -28, dy: 20 },
          ];
          offsets.forEach((o, i) => {
            extras.push({
              id: `tr_kess_tgt_${i}`,
              tier: 'catalog',
              shellId: 'shrapnel',
              x: o.dx,
              y: rOrb + o.dy,
              vx: vCirc * 0.92,
              vy: (i - 1) * 4,
              angle: i,
              omega: 2.2,
              mass: 90,
              radius: 1.4,
              material: 'derelict comm bus',
              color: '#ff7a90',
              body: null,
              ejectedCreditGiven: false,
              removed: false,
            });
          });
          sim.debris = [...extras, ...sim.debris];
          flags = {};
        },
        onTick: (sec) => {
          const fv = this.activeFlight;
          if (!fv) return;
          const sim = fv.getSimulation();
          // Ramp topbar Kessler meter dramatically 82% -> 94% -> 100%!
          if (sec < 2.2) {
            this.setKesslerReadout(82 + sec * 8.2);
          } else if (!flags.cascade) {
            flags.cascade = true;
            this.setKesslerReadout(100);
            sim.triggerKesslerCascadeEvent();
            this.logAudio('kessler_100');
          }
          // Smoothly pull out to full Orbital Map at 6.5s so planetary cascade shockwaves ripple around the globe!
          if (sec >= 6.5 && !flags.mapZoom) {
            flags.mapZoom = true;
            fv.setCameraMode('map');
            this.logAudio('alarm');
          }
          if (sec >= 9.0 && !flags.snap) {
            flags.snap = true;
            this.kesslerSnapshotUrl = this.grabCanvasSnapshot();
          }
          if (sec >= 14.5 && !flags.paper) {
            flags.paper = true;
            sim.paused = true;
            this.logAudio('gazette');
            const kPaper = evaluateMissionNewspaper(
              { ...this.state, seenStoryEvents: ['campaign_victory', 'moon_discovered', 'museum_opened'] },
              {
                missionNumber: 14,
                outcome: 'landed',
                landingZone: null,
                touchdownSpeed: 0,
                durationSec: 80,
                dustCaptured: 0,
                microCaptured: 0,
                smallCaptured: 0,
                debrisVaporized: 12,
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
                kesslerEvents: 15,
                kesslerCascadeTriggered: true,
                eligibleForAutomation: false,
                blueprintName: 'Orbital Harvester Mk3',
                targetShellId: 'shrapnel',
                corkWornAway: false,
                conjunctionsPrevented: 0,
                moonDiscoveredNow: false,
                ringCleanupGained: {},
                snapshotDataUrl: this.kesslerSnapshotUrl,
              },
              this.state.ringCleanup!
            );
            if (kPaper) {
              showNewspaperModal(this.root, kPaper, () => {}, () => {});
            }
          }
        },
      },

      makeBeat('b8_fleet', 1.8, 'UPGRADE. AUTOMATE. CURATE.', 'TECH TREE · AUTONOMOUS FLEET · MUSEUM', 'cyan'),

      // SCENE 9A: 19-Node Linked Tech Tree & Field-Data Discounts
      {
        id: '09a_tech_tree',
        duration: 6.5,
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(true);
          this.setKesslerReadout(22);
          this.activeView = new TechTreeView(this.stageEl, this.state, () => {});
          this.logAudio('whoosh');
        },
        onTick: (sec) => {
          const scroller = this.stageEl.querySelector('.tech-tree-scroll') as HTMLElement | null;
          if (scroller) {
            const maxX = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
            scroller.scrollLeft = Math.min(maxX, Math.max(0, (sec - 0.8) / 4.8) * maxX);
          }
        },
      },

      // SCENE 9B: Autonomous Blueprinted Fleet + Drag-Sail Conjunction Intercept!
      {
        id: '09b_fleet_conjunction',
        duration: 8.5,
        onEnter: () => {
          const fv = this.mountLiveFlight(makeArsenalTugBlueprint(), 'leo');
          const sim = fv.getSimulation();
          sim.launched = true;
          sim.guidanceEnabled = false;
          const R = sim.scaleCfg.planetRadius;
          const alt = sim.scaleCfg.shells[1].targetAlt;
          const rOrb = R + alt;
          const vCirc = getCircularSpeed(sim.scaleCfg, alt);
          sim.originX = 0;
          sim.originY = rOrb;
          sim.craftBody.setTransform(planck.Vec2(0, 0), -Math.PI / 2);
          sim.craftBody.setLinearVelocity(planck.Vec2(vCirc, 0));
          fv.setZoomTarget(16, true);

          // Position one live autonomous drone flying wingman right nearby!
          if (sim.autoCrafts[0]) {
            const ac = sim.autoCrafts[0];
            ac.phase = 'orbit';
            ac.x = -26;
            ac.y = rOrb + 18;
            ac.vx = vCirc * 1.01;
            ac.vy = 0;
            ac.angle = -Math.PI / 2;
            ac.throttle = 0.65;
          }
          // Stage a live Conjunction right ahead to tag with [V] Drag-Sail!
          const conjA: LiveDebris = {
            id: 'tr_conj_a',
            tier: 'catalog',
            shellId: 'leo',
            x: 24,
            y: rOrb + 4,
            vx: vCirc - 4,
            vy: 0,
            angle: 0.4,
            omega: 1.5,
            mass: 55,
            radius: 1.2,
            material: 'defunct relay',
            color: '#c8b2ff',
            catalog: { ...CURATED_ARTIFACTS[1] },
            body: null,
            ejectedCreditGiven: false,
            removed: false,
          };
          const conjB: LiveDebris = {
            id: 'tr_conj_b',
            tier: 'catalog',
            shellId: 'leo',
            x: 78,
            y: rOrb + 10,
            vx: vCirc - 18,
            vy: -2,
            angle: 1.2,
            omega: -1.2,
            mass: 48,
            radius: 1.1,
            material: 'fairing half',
            color: '#ff9de2',
            body: null,
            ejectedCreditGiven: false,
            removed: false,
          };
          sim.debris = [conjA, conjB, ...sim.debris.slice(0, 25)];
          sim.activeConjunction = {
            id: 'tr_conj_live',
            shellId: 'leo',
            debrisIdA: conjA.id,
            debrisIdB: conjB.id,
            timeRemainingSec: 11,
            resolved: false,
            prevented: false,
          };
          sim.lockedTargetId = conjA.id;
          flags = {};
        },
        onTick: (sec) => {
          const sim = this.activeFlight?.getSimulation();
          if (!sim) return;
          if (sec >= 3.2 && !flags.sail) {
            flags.sail = true;
            const t = sim.debris.find((d) => d.id === 'tr_conj_a');
            sim.deployDragSail(t);
            this.logAudio('chime');
          }
        },
      },

      // SCENE 9C: Orbital Heritage Museum (First-Steps + Space History + Moon Dust!)
      {
        id: '09c_museum',
        duration: 7.0,
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(true);
          renderMuseumView(this.stageEl, this.state, () => {});
          this.logAudio('whoosh');
        },
        onTick: (sec) => {
          const scroller = this.stageEl.querySelector('.page-scroll') as HTMLElement | null;
          if (scroller) {
            const maxY = Math.max(0, Math.min(540, scroller.scrollHeight - scroller.clientHeight));
            scroller.scrollTop = Math.min(maxY, Math.max(0, (sec - 1.0) / 5.2) * maxY);
          }
        },
      },

      // SCENE 10A: Accessibility & Flight Assists Suite
      {
        id: '10a_accessibility',
        duration: 5.5,
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(true);
          renderScaleSettingsView(this.stageEl, this.state, () => {}, () => {});
          this.logAudio('whoosh');
        },
      },

      // SCENE 10B (3:11 - 3:19): Closing End Card over Peaceful Sweeping Sky
      {
        id: '10b_outro',
        duration: 8.5,
        centerCard: true,
        kicker: 'PLAY FREE IN YOUR BROWSER',
        headline: 'DEBRISGAME',
        subtitle: 'Build · Stress-Test · Sweep · Salvage  ·  loganw234.github.io/DebrisGame',
        onEnter: () => {
          this.clearStage();
          this.setTopbarVisible(false);
          this.logAudio('fanfare');
          this.activeView = new MenuView(this.stageEl, this.state, {
            onContinueOrStart: () => {},
            onNewCampaign: () => {},
            onOpenSettings: () => {},
            onWatchIntro: () => {},
          });
          const card = this.stageEl.querySelector('.menu-card') as HTMLElement | null;
          if (card) card.style.opacity = '0';
        },
      },
    ];
  }

  private enterScene(idx: number): void {
    if (this.sceneIdx >= 0 && this.scenes[this.sceneIdx]?.onExit) {
      this.scenes[this.sceneIdx].onExit!();
    }
    this.sceneIdx = idx;
    this.sceneElapsed = 0;

    if (idx >= this.scenes.length) {
      this.finished = true;
      window.__TRAILER_DONE__ = true;
      this.fadeEl.style.opacity = '1';
      if (!this.isRecordMode && this.onExit) {
        window.setTimeout(() => {
          if (!this.destroyed) {
            this.destroy();
            this.onExit!();
          }
        }, 650);
      }
      return;
    }

    const sc = this.scenes[idx];
    sc.onEnter();

    if (sc.centerCard && sc.headline) {
      this.captionEl.style.opacity = '0';
      this.titleCardEl.className = sc.beatSlate
        ? `trailer-title-card beat-slate beat-${sc.beatSlate}`
        : 'trailer-title-card';
      this.titleCardEl.innerHTML = `
        ${sc.kicker ? `<div class="tr-tc-kicker mono">${sc.kicker}</div>` : ''}
        <div class="tr-tc-title">${sc.headline}</div>
        ${sc.beatSlate ? '<div class="tr-tc-rule"></div>' : ''}
        ${sc.subtitle ? `<div class="tr-tc-sub">${sc.subtitle}</div>` : ''}
      `;
    } else if (sc.headline) {
      this.titleCardEl.style.opacity = '0';
      this.captionEl.innerHTML = `
        <div class="tr-cap-kicker mono">${sc.kicker ?? ''}</div>
        <div class="tr-cap-title">${sc.headline}</div>
        <div class="tr-cap-sub">${sc.subtitle ?? ''}</div>
      `;
    } else {
      this.captionEl.style.opacity = '0';
      this.titleCardEl.style.opacity = '0';
    }
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;

      if (!this.finished && this.sceneIdx >= 0 && this.sceneIdx < this.scenes.length) {
        const sc = this.scenes[this.sceneIdx];
        this.sceneElapsed += dt;
        this.totalElapsed += dt;

        sc.onTick?.(this.sceneElapsed, dt);

        // Snappy fades on short intertitle beat cards (0.22s), smooth crossfades on gameplay scenes (0.38s)
        const fadeInDur = sc.beatSlate ? 0.22 : 0.38;
        const fadeOutDur = sc.beatSlate ? 0.22 : 0.38;
        const rem = sc.duration - this.sceneElapsed;
        let fadeAlpha = 0;
        if (this.sceneElapsed < fadeInDur) {
          fadeAlpha = 1 - this.sceneElapsed / fadeInDur;
        } else if (rem < fadeOutDur) {
          fadeAlpha = 1 - Math.max(0, rem) / fadeOutDur;
        }
        this.fadeEl.style.opacity = fadeAlpha.toFixed(3);

        if (sc.beatSlate) {
          // Beat slates stay fully crisp underneath the fade veil for punchy trailer pacing
          this.titleCardEl.style.opacity = '1';
          this.captionEl.style.opacity = '0';
        } else if (sc.centerCard) {
          const capIn = Math.min(1, Math.max(0, (this.sceneElapsed - 0.45) / 0.4));
          const capOut = Math.min(1, Math.max(0, (rem - 0.45) / 0.4));
          this.titleCardEl.style.opacity = Math.min(capIn, capOut).toFixed(3);
          this.captionEl.style.opacity = '0';
        } else if (sc.headline) {
          const capIn = Math.min(1, Math.max(0, (this.sceneElapsed - 0.45) / 0.4));
          const capOut = Math.min(1, Math.max(0, (rem - 0.45) / 0.4));
          this.captionEl.style.opacity = Math.min(capIn, capOut).toFixed(3);
          this.titleCardEl.style.opacity = '0';
        } else {
          this.titleCardEl.style.opacity = '0';
          this.captionEl.style.opacity = '0';
        }

        const pct = Math.min(100, (this.totalElapsed / Math.max(1, this.totalDuration)) * 100);
        this.progressFillEl.style.width = `${pct.toFixed(2)}%`;

        window.__TRAILER_PROGRESS__ = {
          elapsed: Number(this.totalElapsed.toFixed(2)),
          total: Number(this.totalDuration.toFixed(2)),
          scene: sc.id,
        };

        if (this.sceneElapsed >= sc.duration) {
          this.enterScene(this.sceneIdx + 1);
        }
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
