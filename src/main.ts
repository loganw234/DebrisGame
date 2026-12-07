import './styles.css';
import {
  applyAccessibilityDocumentAttrs,
  createDefaultAccessibility,
  getAccessibility,
} from './game/accessibility';
import { sfx } from './game/audio';
import { sanitizeBlueprintName } from './game/blueprintShare';
import {
  FIRST_DUST_JAR_EXHIBIT,
  MOON_DUST_EXHIBIT,
  OWN_WRECK_EXHIBIT,
  PAINT_FLECK_EXHIBIT,
  WORN_CORK_EXHIBIT,
} from './game/catalog';
import { createInitialLaunchSites, SCALE_PRESETS } from './game/config';
import {
  advanceContractLaunches,
  buildLockdownEmergencyContract,
  buildMuseumOffer,
  CONTRACT_DEFAULT_LAUNCHES,
  ensureContractOffers,
  MUSEUM_CONTRACT_LAUNCHES,
  pruneExpiredContracts,
  SKY_LOCKDOWN_INSURANCE_MUL,
} from './game/contracts';
import { computeCraftStats } from './game/craftPhysics';
import {
  createDefaultRingCleanup,
  createFleetDoubledNewspaper,
  createIncidentNewspaper,
  evaluateMissionNewspaper,
} from './game/newspaper';
import { createStarterScoopBlueprint, getUnlockedPassives, TECH_TREE } from './game/parts';
import { preloadAllSprites, UI_ICONS } from './game/svgAssets';
import {
  createEmptyTutorialBlueprint,
  isFlightplanTutorialStep,
  isTutorialActive,
} from './game/tutorial';
import { ActiveContract, CraftBlueprint, GameState, MissionSummary, NewspaperIssue } from './game/types';
import { MenuView } from './ui/menuView';
import {
  showGazetteArchiveModal,
  showIncidentIntroModal,
  showNewspaperModal,
  showVictoryFinaleModal,
} from './ui/newspaperView';

const IS_FRESH_CAPTURE =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('fresh') === '1';
const SAVE_KEY = IS_FRESH_CAPTURE ? 'debris_game_v01_fresh_capture' : 'debris_game_v01_save';
const SANDBOX_SAVE_KEY = 'debris_game_v01_sandbox_save';

type Screen = 'menu' | 'builder' | 'flightplan' | 'flight' | 'tech' | 'contracts' | 'museum' | 'settings';

function createInitialContracts(nowMs = Date.now()): ActiveContract[] {
  return [
    {
      id: 'c_micro_1',
      title: 'Cork Pad Shakeout',
      description: 'Capture 12 small/micro fragments or dust batches in VLEO and return safely.',
      kind: 'bulk_small',
      targetCount: 12,
      progress: 0,
      targetShellId: 'vleo',
      rewardCash: 350,
      rewardResearch: 15,
      completed: false,
      source: 'agency',
      remainingLaunches: CONTRACT_DEFAULT_LAUNCHES,
      acceptedAtMs: nowMs,
    },
    {
      id: 'c_eject_1',
      title: 'Kinetic Sweeper',
      description: 'Vaporize or eject 10 debris objects into atmospheric re-entry or orbital exit.',
      kind: 'eject_debris',
      targetCount: 10,
      progress: 0,
      targetShellId: 'vleo',
      rewardCash: 420,
      rewardResearch: 18,
      completed: false,
      source: 'agency',
      remainingLaunches: CONTRACT_DEFAULT_LAUNCHES,
      acceptedAtMs: nowMs,
    },
    {
      id: 'c_museum_opening',
      title: 'Museum Request: Marked Vanguard Paint Fleck',
      description:
        'Nudge your course slightly off-center in VLEO to embed the marked Paint Fleck (EDU-0002) right into your cork pad and bring it home safely — no extra tech required!',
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
      acceptedAtMs: nowMs,
    },
  ];
}

function createFreshState(): GameState {
  const now = Date.now();
  const starterBp = createStarterScoopBlueprint();
  const state: GameState = {
    cash: 1200,
    research: 0,
    missionCount: 0,
    unlockedTechIds: [],
    fieldMilestones: [],
    recoveredCatalog: [],
    persistentPlayerDebris: [],
    contracts: createInitialContracts(now),
    contractOffers: [],
    launchSites: createInitialLaunchSites(),
    scaleConfig: JSON.parse(JSON.stringify(SCALE_PRESETS.compact)),
    currentBlueprint: createEmptyTutorialBlueprint(),
    savedBlueprints: [JSON.parse(JSON.stringify(starterBp)) as CraftBlueprint],
    provenShellIds: [],
    ringCleanup: createDefaultRingCleanup(),
    newspapers: [createIncidentNewspaper(1)],
    seenStoryEvents: [],
    introSeen: false,
    tutorialStep: 'build_pod',
    victoryTriggered: false,
    cycleCount: 1,
    moonDiscovered: false,
    audioMuted: false,
    audioVolume: 0.75,
    accessibility: createDefaultAccessibility(),
    currentFlightPlan: {
      targetShellId: 'vleo',
      orbitLoops: 0.78,
      stayInLowestRing: true,
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.18,
    },
    totalDebrisCleared: 0,
    kesslerIndex: 12,
  };
  ensureContractOffers(state, now, true);
  return state;
}

function loadState(): GameState {
  if (IS_FRESH_CAPTURE) {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // ignore
    }
    return createFreshState();
  }
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createFreshState();
    const parsed = JSON.parse(raw) as Partial<GameState>;
    const fresh = createFreshState();
    const mergedScale = {
      ...fresh.scaleConfig,
      ...(parsed.scaleConfig ?? {}),
    };
    // Hydrate saved orbital shells against the matching preset so newly added fields
    // (such as hazardRating / hazardLabel) are always present on existing saves!
    const refPreset =
      mergedScale.presetId === 'medium'
        ? SCALE_PRESETS.medium
        : mergedScale.presetId === 'earth'
          ? SCALE_PRESETS.earth
          : SCALE_PRESETS.compact;
    mergedScale.shells = (mergedScale.shells ?? refPreset.shells).map((s, idx) => {
      const ref = refPreset.shells.find((r) => r.id === s.id) ?? refPreset.shells[idx] ?? refPreset.shells[0];
      return {
        ...ref,
        ...s,
        hazardRating: s.hazardRating ?? ref.hazardRating,
        hazardLabel: s.hazardLabel ?? ref.hazardLabel,
      };
    });
    const missionCount = parsed.missionCount ?? 0;
    const rawCleanup = parsed.ringCleanup ?? {};
    const mergedCleanup: Record<string, number> = {
      ...createDefaultRingCleanup(),
      ...rawCleanup,
    };
    if (typeof rawCleanup['sso'] === 'number' && !mergedCleanup['shrapnel']) {
      mergedCleanup['shrapnel'] = rawCleanup['sso'];
    }
    const hydratedBp = parsed.currentBlueprint ?? fresh.currentBlueprint;
    hydratedBp.name = sanitizeBlueprintName(hydratedBp.name, 'Orbital Rig');
    const hydratedSavedBps =
      parsed.savedBlueprints && parsed.savedBlueprints.length > 0
        ? parsed.savedBlueprints.map((sb) => ({
            ...sb,
            name: sanitizeBlueprintName(sb.name, 'Saved Rig'),
          }))
        : [JSON.parse(JSON.stringify(hydratedBp)) as CraftBlueprint];
    const hydratedSites = parsed.launchSites ?? fresh.launchSites;
    for (const ls of hydratedSites) {
      if (ls.assignedBlueprintName) {
        ls.assignedBlueprintName = sanitizeBlueprintName(ls.assignedBlueprintName, 'Assigned Craft');
      }
      if (ls.assignedBlueprint) {
        ls.assignedBlueprint.name = sanitizeBlueprintName(ls.assignedBlueprint.name, 'Assigned Craft');
      }
    }
    const defaultProven = new Set<string>(parsed.provenShellIds ?? []);
    if (defaultProven.size === 0 && missionCount > 0) {
      defaultProven.add('vleo');
    }
    for (const ls of hydratedSites) {
      if (ls.assignedTargetShellId) defaultProven.add(ls.assignedTargetShellId);
    }
    const hydratedPapers =
      parsed.newspapers && parsed.newspapers.length > 0
        ? parsed.newspapers
        : [
            {
              ...createIncidentNewspaper(parsed.cycleCount ?? 1),
              read: missionCount > 0,
            },
          ];

    const hydrated: GameState = {
      ...fresh,
      ...parsed,
      scaleConfig: mergedScale,
      currentBlueprint: hydratedBp,
      savedBlueprints: hydratedSavedBps,
      provenShellIds: [...defaultProven],
      ringCleanup: mergedCleanup,
      newspapers: hydratedPapers,
      seenStoryEvents: parsed.seenStoryEvents ?? [],
      fieldMilestones: parsed.fieldMilestones ?? [],
      introSeen: parsed.introSeen ?? missionCount > 0,
      tutorialStep: parsed.tutorialStep ?? (missionCount > 0 || hydratedBp.parts.length >= 4 ? 'completed' : 'build_pod'),
      victoryTriggered: Boolean(parsed.victoryTriggered),
      cycleCount: parsed.cycleCount ?? 1,
      moonDiscovered: Boolean(parsed.moonDiscovered),
      audioMuted: Boolean(parsed.audioMuted),
      audioVolume: parsed.audioVolume ?? 0.75,
      accessibility: getAccessibility(parsed),
      currentFlightPlan: parsed.currentFlightPlan ?? fresh.currentFlightPlan,
      launchSites: hydratedSites,
      contracts: parsed.contracts ?? fresh.contracts,
      contractOffers: parsed.contractOffers ?? [],
    };
    const now = Date.now();
    // Ensure existing saves receive a live Museum Acquisition Contract & fresh offer pool
    if (!hydrated.contracts.some((c) => c.source === 'museum')) {
      const mOffer = buildMuseumOffer(hydrated, now, new Set());
      hydrated.contracts.push({
        ...mOffer,
        remainingLaunches: MUSEUM_CONTRACT_LAUNCHES,
        acceptedAtMs: now,
      });
    }
    pruneExpiredContracts(hydrated, now);
    ensureContractOffers(hydrated, now, false);
    return hydrated;
  } catch {
    return createFreshState();
  }
}

function createSandboxState(preserved?: GameState): GameState {
  const now = Date.now();
  const base = createFreshState();
  const scoop = createStarterScoopBlueprint();
  const harvester: CraftBlueprint = {
    id: 'bp_sandbox_harvester',
    name: 'Sandbox Orbital Harvester',
    advancedStaging: false,
    isBootstrap: false,
    parts: [
      { uid: 'sh1', defId: 'pod_auto', x: 0, y: 2.35, rotation: 0, stage: 2 },
      { uid: 'sh2', defId: 'tank_large', x: 0, y: 0.0, rotation: 0, stage: 0 },
      { uid: 'sh3', defId: 'engine_orbital', x: 0, y: -2.3, rotation: 0, stage: 0 },
      { uid: 'sh4', defId: 'mag_clamp', x: 0, y: 3.525, rotation: 0, stage: 1 },
      { uid: 'sh5', defId: 'grapple_winch', x: 1.4, y: 2.35, rotation: 0, stage: 1 },
      { uid: 'sh6', defId: 'laser_nudger', x: -1.4, y: 2.35, rotation: 0, stage: 1 },
      { uid: 'sh7', defId: 'net_launcher', x: -1.35, y: 0.45, rotation: 0, stage: 1 },
      { uid: 'sh8', defId: 'dragsail_launcher', x: 1.35, y: 0.45, rotation: 0, stage: 1 },
      { uid: 'sh9', defId: 'chute_heavy', x: 1.35, y: -0.95, rotation: -Math.PI / 2, stage: 2 },
    ],
    trusses: [
      { uid: 'sht1', a: { x: -0.9, y: -0.5 }, b: { x: -2.6, y: 3.7 } },
      { uid: 'sht2', a: { x: 0.9, y: -0.5 }, b: { x: 2.6, y: 3.7 } },
    ],
    panels: [
      { uid: 'shp1', a: { x: -1.4, y: 2.95 }, b: { x: -2.6, y: 3.7 }, material: 'whipple', thickness: 0.28 },
      { uid: 'shp2', a: { x: 1.4, y: 2.95 }, b: { x: 2.6, y: 3.7 }, material: 'aerogel', thickness: 0.28 },
    ],
  };
  const sites = createInitialLaunchSites().map((s) => ({ ...s, unlocked: true }));
  const sb: GameState = {
    ...base,
    isSandbox: true,
    cash: 999_999,
    research: 9999,
    unlockedTechIds: TECH_TREE.map((t) => t.id),
    fieldMilestones: ['safe_landing', 'cork_worn', 'grapple_catch', 'conjunction_prevented', 'thermal_survived'],
    launchSites: sites,
    provenShellIds: ['vleo', 'leo', 'sso', 'meo', 'geo'],
    currentBlueprint: JSON.parse(JSON.stringify(harvester)) as CraftBlueprint,
    savedBlueprints: [
      JSON.parse(JSON.stringify(harvester)) as CraftBlueprint,
      JSON.parse(JSON.stringify(scoop)) as CraftBlueprint,
    ],
    tutorialStep: 'completed',
    introSeen: true,
    kesslerIndex: 28,
    skyLockdownActive: false,
    accessibility: preserved ? { ...getAccessibility(preserved) } : createDefaultAccessibility(),
    audioVolume: preserved?.audioVolume ?? 0.75,
    audioMuted: Boolean(preserved?.audioMuted),
    currentFlightPlan: {
      targetShellId: 'leo',
      orbitLoops: 0.9,
      stayInLowestRing: false,
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.2,
    },
  };
  ensureContractOffers(sb, now, true);
  return sb;
}

function loadSandboxState(preserved?: GameState): GameState {
  try {
    const raw = localStorage.getItem(SANDBOX_SAVE_KEY);
    if (!raw) return createSandboxState(preserved);
    const parsed = JSON.parse(raw) as Partial<GameState>;
    const fresh = createSandboxState(preserved);
    return {
      ...fresh,
      ...parsed,
      isSandbox: true,
      cash: Math.max(999_999, parsed.cash ?? 999_999),
      research: Math.max(9999, parsed.research ?? 9999),
      unlockedTechIds: TECH_TREE.map((t) => t.id),
      tutorialStep: 'completed',
      introSeen: true,
      accessibility: preserved ? { ...getAccessibility(preserved) } : getAccessibility(parsed),
    };
  } catch {
    return createSandboxState(preserved);
  }
}

class DebrisGameApp {
  private state: GameState;
  private screen: Screen = 'menu';
  private root: HTMLElement;
  private shellEl!: HTMLElement;
  private stageEl!: HTMLElement;
  private activeView: { destroy?: () => void } | null = null;
  private autoInterval = 0;
  private mountGen = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    this.state = loadState();
    applyAccessibilityDocumentAttrs(getAccessibility(this.state));
    sfx.setAudioSettings(this.state.audioVolume ?? 0.75, Boolean(this.state.audioMuted));
    preloadAllSprites();
    this.renderAppShell();
    this.mountScreen('menu');
    this.startAutomationTicker();
  }

  private resetCampaignPreservingSettings(): void {
    const preservedAccessibility = { ...getAccessibility(this.state) };
    const preservedVolume = this.state.audioVolume ?? 0.75;
    const preservedMuted = Boolean(this.state.audioMuted);
    localStorage.removeItem(SAVE_KEY);
    this.state = createFreshState();
    this.state.accessibility = preservedAccessibility;
    this.state.audioVolume = preservedVolume;
    this.state.audioMuted = preservedMuted;
    applyAccessibilityDocumentAttrs(this.state.accessibility);
    sfx.setAudioSettings(preservedVolume, preservedMuted);
    this.save();
    this.mountScreen('builder');
    this.playOpeningIncident();
  }

  private enterSandboxMode(): void {
    // Save current Campaign state cleanly before switching to the isolated Sandbox save!
    if (!this.state.isSandbox) {
      this.save();
    }
    this.state = loadSandboxState(this.state);
    applyAccessibilityDocumentAttrs(getAccessibility(this.state));
    sfx.setAudioSettings(this.state.audioVolume ?? 0.75, Boolean(this.state.audioMuted));
    this.save();
    this.mountScreen('builder');
  }

  private exitSandboxMode(): void {
    if (this.state.isSandbox) {
      this.save();
    }
    const preservedAcc = { ...getAccessibility(this.state) };
    const preservedVol = this.state.audioVolume ?? 0.75;
    const preservedMuted = Boolean(this.state.audioMuted);
    this.state = loadState();
    this.state.isSandbox = false;
    this.state.accessibility = preservedAcc;
    this.state.audioVolume = preservedVol;
    this.state.audioMuted = preservedMuted;
    applyAccessibilityDocumentAttrs(preservedAcc);
    sfx.setAudioSettings(preservedVol, preservedMuted);
    this.mountScreen('menu');
  }

  private openMenuSettingsModal(): void {
    const existing = this.root.querySelector('.menu-settings-backdrop');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.className = 'menu-settings-backdrop';
    backdrop.innerHTML = `
      <div class="menu-settings-modal" role="dialog" aria-modal="true" aria-label="Settings and Accessibility">
        <div class="menu-settings-header">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="val-cyan">${UI_ICONS.settings}</span>
            <strong style="font-size:13px;letter-spacing:0.06em;">PRE-GAME SETTINGS &amp; ACCESSIBILITY</strong>
          </div>
          <button class="btn primary" id="menu-settings-close">✓ Done</button>
        </div>
        <div class="menu-settings-body" id="menu-settings-body"></div>
      </div>
    `;
    this.root.appendChild(backdrop);

    const body = backdrop.querySelector('#menu-settings-body') as HTMLElement;
    const close = () => {
      window.removeEventListener('keydown', onKey);
      backdrop.remove();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    backdrop.querySelector('#menu-settings-close')?.addEventListener('click', close);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });

    void import('./ui/metaViews').then(({ renderScaleSettingsView }) => {
      if (!backdrop.isConnected) return;
      const renderBody = () => {
        const prevScroll = body.scrollTop;
        renderScaleSettingsView(
          body,
          this.state,
          () => {
            applyAccessibilityDocumentAttrs(getAccessibility(this.state));
            this.save();
            renderBody();
          },
          () => {
            close();
            this.resetCampaignPreservingSettings();
          },
          () => {
            close();
            this.playOpeningIncident();
          },
          () => {
            close();
            this.replayGuidedTutorial();
          }
        );
        body.scrollTop = prevScroll;
      };
      renderBody();
    });
  }

  private playOpeningIncident(): void {
    const papers = this.state.newspapers ?? [];
    const opening = papers.find((p) => p.tag === 'incident') ?? createIncidentNewspaper(this.state.cycleCount ?? 1);
    if (!papers.includes(opening)) {
      papers.unshift(opening);
      this.state.newspapers = papers;
    }
    showIncidentIntroModal(this.root, opening, () => {
      this.state.introSeen = true;
      opening.read = true;
      this.save();
      this.updateTopbarTelemetry();
    });
  }

  private openLatestNewspaper(issue?: NewspaperIssue): void {
    const papers = this.state.newspapers ?? [];
    const target = issue ?? papers[papers.length - 1];
    if (!target) {
      this.openGazetteArchive();
      return;
    }
    target.read = true;
    this.save();
    this.updateTopbarTelemetry();
    showNewspaperModal(
      this.root,
      target,
      () => {},
      () => this.openGazetteArchive()
    );
  }

  private openGazetteArchive(): void {
    const papers = this.state.newspapers ?? [];
    for (const p of papers) p.read = true;
    this.save();
    this.updateTopbarTelemetry();
    showGazetteArchiveModal(
      this.root,
      papers,
      () => {},
      () => this.playOpeningIncident()
    );
  }

  private startNewCycle(): void {
    const nextCycle = (this.state.cycleCount ?? 1) + 1;
    this.state.cycleCount = nextCycle;
    this.state.ringCleanup = createDefaultRingCleanup();
    this.state.kesslerIndex = 18;
    this.state.victoryTriggered = false;
    this.state.persistentPlayerDebris = [];
    const freshIncident = createIncidentNewspaper(nextCycle);
    this.state.newspapers = [...(this.state.newspapers ?? []), freshIncident];
    this.save();
    this.updateTopbarTelemetry();
    this.mountScreen('builder');
    showIncidentIntroModal(this.root, freshIncident, () => {
      freshIncident.read = true;
      this.save();
      this.updateTopbarTelemetry();
    });
  }

  private triggerFleetDoubledHeadline(padName: string, bpName: string): void {
    this.state.seenStoryEvents = this.state.seenStoryEvents ?? [];
    if (this.state.seenStoryEvents.includes('fleet_doubled')) return;
    this.state.seenStoryEvents.push('fleet_doubled');
    const issue = createFleetDoubledNewspaper(this.state, padName, bpName);
    this.pushNewspaper(issue);
    this.openLatestNewspaper(issue);
  }

  private pushNewspaper(issue: NewspaperIssue): void {
    this.state.newspapers = this.state.newspapers ?? [];
    this.state.newspapers.push(issue);
    // Keep snapshot thumbnails on the latest 12 editions so localStorage stays compact
    const maxSnapKeep = 12;
    if (this.state.newspapers.length > maxSnapKeep) {
      for (let i = 0; i < this.state.newspapers.length - maxSnapKeep; i++) {
        delete this.state.newspapers[i].snapshotDataUrl;
      }
    }
    this.save();
    this.updateTopbarTelemetry();
  }

  private skipTutorial(): void {
    this.state.tutorialStep = 'completed';
    if (this.state.currentBlueprint.parts.length < 3) {
      this.state.currentBlueprint = createStarterScoopBlueprint();
    }
    this.save();
    this.updateTopbarTelemetry();
    if (this.screen === 'builder' || this.screen === 'flightplan') {
      this.mountScreen(this.screen);
    }
  }

  private openGuidedFlightplanTour(): void {
    this.state.tutorialStep = 'plan_map';
    this.state.currentBlueprint.isBootstrap = true;
    this.state.currentFlightPlan = {
      targetShellId: 'vleo',
      orbitLoops: 0.78,
      stayInLowestRing: true,
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.18,
    };
    this.save();
    this.mountScreen('flightplan');
  }

  private replayGuidedTutorial(): void {
    // Preserve player's current craft in Hangar so replaying onboarding never loses custom builds!
    if (this.state.currentBlueprint.parts.length >= 3) {
      this.state.savedBlueprints = this.state.savedBlueprints ?? [];
      const exists = this.state.savedBlueprints.some(
        (b) => b.id === this.state.currentBlueprint.id && b.name === this.state.currentBlueprint.name
      );
      if (!exists) {
        this.state.savedBlueprints.push(JSON.parse(JSON.stringify(this.state.currentBlueprint)));
      }
    }
    this.state.currentBlueprint = createEmptyTutorialBlueprint();
    this.state.tutorialStep = 'build_pod';
    this.state.currentFlightPlan = {
      targetShellId: 'vleo',
      orbitLoops: 0.78,
      stayInLowestRing: true,
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.18,
    };
    this.save();
    this.mountScreen('builder');
  }

  private launchGuidedTutorialMission(): void {
    this.state.tutorialStep = 'flight_ignite';
    this.state.currentBlueprint.isBootstrap = true;
    this.state.currentFlightPlan = {
      targetShellId: 'vleo',
      orbitLoops: 0.78,
      stayInLowestRing: true,
      landingZoneId: 'spaceport_home',
      landingAngle: 0,
      speedBandTolerance: 0.18,
    };
    this.save();
    this.mountScreen('flight');
  }

  private save(): void {
    const key = this.state.isSandbox ? SANDBOX_SAVE_KEY : SAVE_KEY;
    if (this.state.isSandbox) {
      this.state.cash = Math.max(999_999, this.state.cash);
      this.state.research = Math.max(9999, this.state.research);
    }
    try {
      localStorage.setItem(key, JSON.stringify(this.state));
    } catch {
      // Fallback: strip older snapshots if localStorage quota is tight
      if (this.state.newspapers) {
        for (let i = 0; i < Math.max(0, this.state.newspapers.length - 4); i++) {
          delete this.state.newspapers[i].snapshotDataUrl;
        }
        try {
          localStorage.setItem(key, JSON.stringify(this.state));
        } catch {
          // ignore
        }
      }
    }
  }

  private startAutomationTicker(): void {
    this.autoInterval = window.setInterval(() => {
      let changed = false;
      const passives = getUnlockedPassives(this.state.unlockedTechIds);
      for (const site of this.state.launchSites) {
        if (!site.unlocked || !site.active || site.paused) continue;
        site.cycleProgressSec += 1 * passives.fleetCycleSpeedMul;
        if (site.cycleProgressSec >= site.cycleDurationSec) {
          site.cycleProgressSec = 0;
          this.state.cash += site.provenCashPerCycle;
          this.state.research += site.provenResearchPerCycle;
          this.state.totalDebrisCleared += site.provenDebrisCleared;
          this.state.kesslerIndex = Math.max(2, this.state.kesslerIndex - 0.5);
          const band = site.assignedTargetShellId ?? 'vleo';
          this.state.ringCleanup = this.state.ringCleanup ?? createDefaultRingCleanup();
          this.state.ringCleanup[band] = Math.min(
            100,
            (this.state.ringCleanup[band] ?? 0) + 1.4 * passives.fleetCleanupMul
          );
          changed = true;
        }
      }
      if (pruneExpiredContracts(this.state)) {
        changed = true;
      }
      if (changed) {
        this.save();
        this.updateTopbarTelemetry();
        if (this.screen === 'tech') {
          this.mountScreen('tech');
        }
      }
    }, 1000);
  }

  private renderAppShell(): void {
    this.root.innerHTML = `
      <div class="app-shell" id="app-shell">
        <header class="topbar">
          <div class="brand clickable" id="brand-home" title="Return to Main Menu">
            <div class="brand-mark">DG</div>
            <div>
              <div class="brand-title">DebrisGame</div>
              <div class="brand-sub">v0.1 · Physics Orbital Cleanup</div>
            </div>
          </div>

          <nav class="nav-tabs" id="nav-tabs">
            <button class="nav-tab" data-nav="builder">${UI_ICONS.blueprint}<span>Blueprint</span></button>
            <button class="nav-tab" data-nav="flightplan">${UI_ICONS.orbit}<span>Flightplan</span></button>
            <button class="nav-tab" data-nav="tech">${UI_ICONS.research}<span>Tech Tree</span></button>
            <button class="nav-tab" data-nav="contracts">${UI_ICONS.contracts}<span>Contracts</span><span class="badge cyan" id="top-contracts-count" style="display:none;margin-left:2px;">0</span></button>
            <button class="nav-tab" data-nav="museum">${UI_ICONS.museum}<span>Museum</span><span class="badge amber" id="top-museum-count" style="display:none;margin-left:2px;">0</span></button>
            <button class="nav-tab" id="btn-gazette-open" title="The Orbital Gazette — Headlines &amp; Run Snapshots">${UI_ICONS.newspaper}<span>Gazette</span><span class="badge amber" id="top-news-count" style="display:none;margin-left:2px;">0</span></button>
            <button class="nav-tab" data-nav="settings">${UI_ICONS.settings}<span>Settings</span></button>
            <button class="nav-tab launch-cta" data-nav="launch">${UI_ICONS.launch}<span>Launch</span></button>
          </nav>

          <div class="telemetry-strip">
            <button class="lockdown-topbar-pill mono" id="top-lockdown-pill" style="display:none;" title="Sky Lockdown active: +35% launch insurance until Emergency Corridor Clearance completes">☢ SKY LOCKDOWN (+35%)</button>
            <div class="sandbox-topbar-bar mono" id="top-sandbox-bar" style="display:none;">
              <span class="badge violet">SANDBOX</span>
              <label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;">
                <span class="muted">Kessler</span>
                <input type="range" id="top-sandbox-kessler" min="0" max="100" step="1" value="28" />
              </label>
              <button class="btn" id="top-sandbox-exit" style="padding:2px 7px;font-size:10px;">Exit Sandbox</button>
            </div>
            <div class="stat-pill"><span class="val-green">${UI_ICONS.funds}</span><span class="stat-label">Funds</span><span class="stat-val val-green" id="top-cash">$0</span></div>
            <div class="stat-pill"><span class="val-violet">${UI_ICONS.research}</span><span class="stat-label">RP</span><span class="stat-val val-violet" id="top-rp">0 RP</span></div>
            <div class="stat-pill"><span class="val-cyan">${UI_ICONS.cleared}</span><span class="stat-label">Cleared</span><span class="stat-val val-cyan" id="top-cleared">0</span></div>
            <div class="stat-pill"><span class="val-amber">${UI_ICONS.kessler}</span><span class="stat-label">Kessler</span><span class="stat-val val-amber" id="top-kessler">12%</span></div>
          </div>
        </header>
        <main class="stage" id="stage"></main>
      </div>
    `;

    this.shellEl = this.root.querySelector('#app-shell') as HTMLElement;
    this.stageEl = this.root.querySelector('#stage') as HTMLElement;
    this.root.querySelector('#brand-home')?.addEventListener('click', () => {
      this.mountScreen('menu');
    });
    this.root.querySelector('#top-lockdown-pill')?.addEventListener('click', () => {
      this.mountScreen('contracts');
    });
    this.root.querySelector('#top-sandbox-exit')?.addEventListener('click', () => {
      this.exitSandboxMode();
    });
    const sbxSlider = this.root.querySelector('#top-sandbox-kessler') as HTMLInputElement | null;
    sbxSlider?.addEventListener('input', () => {
      const val = Math.max(0, Math.min(100, Number(sbxSlider.value) || 0));
      this.state.kesslerIndex = val;
      this.save();
      this.updateTopbarTelemetry();
    });
    this.root.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nav = btn.getAttribute('data-nav')!;
        if (nav === 'launch') {
          this.launchMission();
        } else {
          this.mountScreen(nav as Screen);
        }
      });
    });

    this.root.querySelector('#btn-gazette-open')?.addEventListener('click', () => {
      this.openGazetteArchive();
    });

    this.updateTopbarTelemetry();
  }

  private updateTopbarTelemetry(): void {
    (this.root.querySelector('#top-cash') as HTMLElement).textContent = this.state.isSandbox
      ? '∞ SANDBOX'
      : `$${Math.round(this.state.cash).toLocaleString()}`;
    (this.root.querySelector('#top-rp') as HTMLElement).textContent = this.state.isSandbox
      ? '∞ RP'
      : `${Math.round(this.state.research)} RP`;
    (this.root.querySelector('#top-cleared') as HTMLElement).textContent = `${this.state.totalDebrisCleared}`;
    const kEl = this.root.querySelector('#top-kessler') as HTMLElement;
    kEl.textContent = `${Math.round(this.state.kesslerIndex)}%`;
    kEl.className = `stat-val ${this.state.kesslerIndex > 55 ? 'val-red' : this.state.kesslerIndex > 25 ? 'val-amber' : 'val-green'}`;

    const lockPill = this.root.querySelector('#top-lockdown-pill') as HTMLElement | null;
    if (lockPill) {
      lockPill.style.display = this.state.skyLockdownActive && !this.state.isSandbox ? 'inline-flex' : 'none';
    }
    const sbxBar = this.root.querySelector('#top-sandbox-bar') as HTMLElement | null;
    if (sbxBar) {
      sbxBar.style.display = this.state.isSandbox ? 'flex' : 'none';
    }
    const sbxSlider = this.root.querySelector('#top-sandbox-kessler') as HTMLInputElement | null;
    if (sbxSlider && document.activeElement !== sbxSlider) {
      sbxSlider.value = String(Math.round(this.state.kesslerIndex));
    }

    const cBadge = this.root.querySelector('#top-contracts-count') as HTMLElement | null;
    if (cBadge) {
      const cCount = this.state.contracts.filter((c) => !c.completed).length;
      cBadge.textContent = `${cCount}`;
      cBadge.style.display = cCount > 0 ? 'inline-block' : 'none';
    }

    const mBadge = this.root.querySelector('#top-museum-count') as HTMLElement | null;
    if (mBadge) {
      const mCount = this.state.recoveredCatalog.filter((r) => r.method === 'museum').length;
      mBadge.textContent = `${mCount}`;
      mBadge.style.display = mCount > 0 ? 'inline-block' : 'none';
    }

    const nBadge = this.root.querySelector('#top-news-count') as HTMLElement | null;
    if (nBadge) {
      const unread = (this.state.newspapers ?? []).filter((p) => !p.read).length;
      nBadge.textContent = `${unread}`;
      nBadge.style.display = unread > 0 ? 'inline-block' : 'none';
    }

    const tutorialOn = isTutorialActive(this.state);
    const step = this.state.tutorialStep;
    const flightplanRevealed =
      !tutorialOn ||
      step === 'launch_ready' ||
      isFlightplanTutorialStep(step) ||
      step === 'flight_ignite' ||
      step === 'flight_watch';
    const hiddenDuringTutorial = new Set(['tech', 'contracts', 'museum']);
    if (!flightplanRevealed) hiddenDuringTutorial.add('flightplan');

    this.root.querySelectorAll('[data-nav]').forEach((btn) => {
      const nav = btn.getAttribute('data-nav') ?? '';
      btn.classList.toggle('active', nav === this.screen);
      const el = btn as HTMLButtonElement;
      if (tutorialOn && hiddenDuringTutorial.has(nav)) {
        el.style.display = 'none';
      } else {
        el.style.display = '';
      }
      if (nav === 'launch') {
        el.disabled = tutorialOn && step !== 'plan_fuel' && step !== 'launch_ready';
      }
    });
  }

  private mountScreen(next: Screen): void {
    const gen = ++this.mountGen;
    if (this.activeView?.destroy) {
      this.activeView.destroy();
    }
    this.activeView = null;
    this.screen = next;
    this.shellEl?.classList.toggle('menu-mode', next === 'menu');
    this.stageEl.innerHTML = '';
    this.updateTopbarTelemetry();

    if (next === 'menu') {
      // If returning to menu from Sandbox, show Campaign summary on card while offering instant Sandbox re-entry
      if (this.state.isSandbox) {
        const preservedAcc = { ...getAccessibility(this.state) };
        const preservedVol = this.state.audioVolume ?? 0.75;
        const preservedMuted = Boolean(this.state.audioMuted);
        this.save();
        this.state = loadState();
        this.state.isSandbox = false;
        this.state.accessibility = preservedAcc;
        this.state.audioVolume = preservedVol;
        this.state.audioMuted = preservedMuted;
        this.updateTopbarTelemetry();
      }
      this.activeView = new MenuView(this.stageEl, this.state, {
        onContinueOrStart: () => {
          this.mountScreen('builder');
          if (!this.state.introSeen) {
            this.playOpeningIncident();
          }
        },
        onNewCampaign: () => {
          this.resetCampaignPreservingSettings();
        },
        onOpenSandbox: () => {
          this.enterSandboxMode();
        },
        onOpenSettings: () => {
          this.openMenuSettingsModal();
        },
        onWatchIntro: () => {
          this.playOpeningIncident();
        },
        onWatchTrailer: () => {
          void import('./ui/trailerDirector').then(({ TrailerDirector }) => {
            if (this.activeView?.destroy) this.activeView.destroy();
            this.activeView = null;
            const director = new TrailerDirector(this.root, false, () => {
              this.renderAppShell();
              this.mountScreen('menu');
            });
            this.activeView = director;
          });
        },
      });
    } else if (next === 'builder') {
      void import('./ui/builderView').then(({ BuilderView }) => {
        if (gen !== this.mountGen) return;
        this.activeView = new BuilderView(this.stageEl, this.state, {
          onChange: () => {
            this.save();
            this.updateTopbarTelemetry();
          },
          onGoFlightplan: () => this.mountScreen('flightplan'),
          onGoFlightplanTour: () => this.openGuidedFlightplanTour(),
          onLaunchGuided: () => this.launchGuidedTutorialMission(),
          onSkipTutorial: () => this.skipTutorial(),
        });
      });
    } else if (next === 'flightplan') {
      pruneExpiredContracts(this.state);
      if (this.state.tutorialStep === 'launch_ready') {
        this.state.tutorialStep = 'plan_map';
        this.save();
        this.updateTopbarTelemetry();
      }
      void import('./ui/flightplanView').then(({ FlightplanView }) => {
        if (gen !== this.mountGen) return;
        this.activeView = new FlightplanView(this.stageEl, this.state, {
          onChange: () => {
            this.save();
            this.updateTopbarTelemetry();
          },
          onLaunch: () => this.launchMission(),
          onBackToBuilder: () => this.mountScreen('builder'),
          onOpenContracts: () => this.mountScreen('contracts'),
          onLaunchGuided: () => this.launchGuidedTutorialMission(),
          onSkipTutorial: () => this.skipTutorial(),
        });
      });
    } else if (next === 'flight') {
      void import('./ui/flightView').then(({ FlightView }) => {
        if (gen !== this.mountGen) return;
        this.activeView = new FlightView(this.stageEl, this.state, {
          onMissionComplete: (summary) => this.applyMissionSummary(summary),
          onReturnToBuilder: () => this.mountScreen('builder'),
          onOpenMuseum: () => this.mountScreen('museum'),
          onReadNewspaper: () => this.openLatestNewspaper(),
          onRelaunch: () => this.launchMission(),
          onAssignAutomation: (summary) => this.assignProvenMissionToPad(summary),
          onSkipTutorial: () => this.skipTutorial(),
        });
      });
    } else if (next === 'tech') {
      void import('./ui/techTreeView').then(({ TechTreeView }) => {
        if (gen !== this.mountGen) return;
        this.activeView = new TechTreeView(
          this.stageEl,
          this.state,
          () => {
            this.save();
            this.updateTopbarTelemetry();
            this.mountScreen('tech');
          },
          (padName, bpName) => this.triggerFleetDoubledHeadline(padName, bpName)
        );
      });
    } else if (next === 'contracts') {
      void import('./ui/contractsView').then(({ ContractsView }) => {
        if (gen !== this.mountGen) return;
        this.activeView = new ContractsView(this.stageEl, this.state, {
          onUpdate: () => {
            this.save();
            this.updateTopbarTelemetry();
          },
          onPlanFlightForShell: (shellId) => {
            this.state.currentFlightPlan.targetShellId = shellId;
            this.state.currentFlightPlan.stayInLowestRing =
              shellId === this.state.scaleConfig.shells[0].id;
            this.save();
            this.mountScreen('flightplan');
          },
          onOpenMuseum: () => this.mountScreen('museum'),
        });
      });
    } else if (next === 'museum') {
      pruneExpiredContracts(this.state);
      void import('./ui/museumView').then(({ renderMuseumView }) => {
        if (gen !== this.mountGen) return;
        renderMuseumView(this.stageEl, this.state, () => {
          this.save();
          this.updateTopbarTelemetry();
          this.mountScreen('museum');
        });
      });
    } else if (next === 'settings') {
      void import('./ui/metaViews').then(({ renderScaleSettingsView }) => {
        if (gen !== this.mountGen) return;
        renderScaleSettingsView(
          this.stageEl,
          this.state,
          () => {
            applyAccessibilityDocumentAttrs(getAccessibility(this.state));
            this.save();
            this.mountScreen('settings');
          },
          () => {
            this.resetCampaignPreservingSettings();
          },
          () => this.playOpeningIncident(),
          () => this.replayGuidedTutorial()
        );
      });
    }
  }

  private launchMission(): void {
    if (isTutorialActive(this.state)) {
      if (this.state.tutorialStep === 'plan_fuel') {
        this.launchGuidedTutorialMission();
      } else if (this.state.tutorialStep === 'launch_ready') {
        this.openGuidedFlightplanTour();
      } else if (isFlightplanTutorialStep(this.state.tutorialStep)) {
        this.mountScreen('flightplan');
      } else {
        this.mountScreen('builder');
      }
      return;
    }
    const stats = computeCraftStats(
      this.state.currentBlueprint,
      this.state.scaleConfig,
      this.state.unlockedTechIds
    );
    const effectiveCost = this.state.isSandbox
      ? 0
      : this.state.skyLockdownActive
        ? Math.round(stats.totalCost * SKY_LOCKDOWN_INSURANCE_MUL)
        : stats.totalCost;
    if (!stats.hasPod || !stats.hasEngine || effectiveCost > this.state.cash) {
      this.mountScreen('flightplan');
      return;
    }
    this.mountScreen('flight');
  }

  private applyMissionSummary(s: MissionSummary): void {
    this.state.missionCount += 1;
    // Completing the first flight unlocks the full workbench & all menus!
    if (isTutorialActive(this.state)) {
      this.state.tutorialStep = 'completed';
    }

    // Prune expired contracts (zero failure penalty) & evaluate remaining active contracts
    pruneExpiredContracts(this.state);
    let contractCash = 0;
    let contractRp = 0;
    for (const c of this.state.contracts) {
      if (c.completed) continue;
      if (c.kind === 'bulk_small' && s.outcome === 'landed') {
        c.progress += s.microCaptured + s.smallCaptured + Math.floor(s.dustCaptured / 5);
      } else if (c.kind === 'sweep_dust' && s.outcome === 'landed') {
        c.progress += s.dustCaptured;
      } else if (c.kind === 'eject_debris') {
        c.progress += s.debrisVaporized + s.debrisEjected;
      } else if (c.kind === 'clean_landing' && s.outcome === 'landed' && s.landingZone?.kind === 'spaceport') {
        c.progress += 1;
      } else if (c.kind === 'return_catalog') {
        c.progress += s.catalogReturned.length + s.catalogDeorbited.length + s.catalogExited.length;
      } else if (c.kind === 'museum_maglock' && s.outcome === 'landed') {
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
      }
    }

    s.contractBonus = contractCash;
    s.netCash += contractCash;
    s.researchEarned += contractRp;

    this.state.cash = Math.max(0, this.state.cash + s.netCash);
    this.state.research += s.researchEarned;
    const clearedNow =
      (s.outcome === 'landed'
        ? s.microCaptured + s.smallCaptured + Math.floor(s.dustCaptured / 4) + s.catalogReturned.length
        : 0) +
      s.debrisVaporized +
      s.debrisEjected;
    this.state.totalDebrisCleared += clearedNow;

    // Kessler index moves up on collisions/stranded wrecks (or 100% cascade) and down as you clean!
    const emergencyCompleted = this.state.contracts.some((c) => c.isEmergencyLockdown && c.completed);
    this.state.kesslerIndex = s.kesslerCascadeTriggered
      ? 100
      : Math.max(
          0,
          Math.min(
            100,
            this.state.kesslerIndex +
              s.kesslerEvents * 6 +
              (s.playerDebrisCreated ? 5 : 0) -
              clearedNow * 0.25
          )
        );

    // Systemic Kessler 100% Sky Lockdown state (campaign only):
    // Hitting 100% activates +35% launch insurance & posts an Emergency Corridor Clearance contract!
    if (!this.state.isSandbox) {
      if (this.state.skyLockdownActive && (emergencyCompleted || this.state.kesslerIndex <= 75)) {
        this.state.skyLockdownActive = false;
        this.state.kesslerIndex = Math.min(this.state.kesslerIndex, 72);
        s.lockdownLiftedNow = true;
      } else if (s.kesslerCascadeTriggered || this.state.kesslerIndex >= 100) {
        this.state.skyLockdownActive = true;
        if (!this.state.contracts.some((c) => c.isEmergencyLockdown && !c.completed)) {
          this.state.contracts.unshift(buildLockdownEmergencyContract(Date.now()));
        }
      }
    }

    // Advance launch-based contract countdowns (zero wall-clock expiry, zero penalty on rotation!)
    advanceContractLaunches(this.state);

    // Log & upgrade catalog recoveries (Mag-Lock returns enter the Museum; re-entry / orbital exit log Discoveries!)
    const upsertRecord = (
      c: MissionSummary['catalogReturned'][number],
      method: 'museum' | 'returned' | 'deorbited' | 'exited',
      rewardCash: number,
      rewardResearch: number,
      gazetteHeadline?: string
    ) => {
      const existing = this.state.recoveredCatalog.find((r) => r.catalogId === c.catalogId);
      if (existing) {
        // Never downgrade a permanent Museum exhibit back to a Discovery sighting!
        if (existing.method === 'museum') return;
        if (method === 'museum') {
          existing.method = 'museum';
          existing.rewardCash = rewardCash;
          existing.rewardResearch = rewardResearch;
          existing.missionNumber = s.missionNumber;
          existing.year = c.year;
          existing.origin = c.origin;
          existing.shape = c.shape;
          existing.agencyOrNation = c.agencyOrNation;
          existing.realOrbitNote = c.realOrbitNote;
          existing.educationalFact = c.educationalFact;
          existing.comedicNote = c.comedicNote;
          if (gazetteHeadline) existing.gazetteHeadline = gazetteHeadline;
        }
        return;
      }
      this.state.recoveredCatalog.push({
        catalogId: c.catalogId,
        name: c.name,
        category: c.category,
        story: c.story,
        year: c.year,
        origin: c.origin,
        shape: c.shape,
        agencyOrNation: c.agencyOrNation,
        realOrbitNote: c.realOrbitNote,
        educationalFact: c.educationalFact,
        comedicNote: c.comedicNote,
        gazetteHeadline,
        method,
        rewardCash,
        rewardResearch,
        missionNumber: s.missionNumber,
      });
    };

    const museumIds = new Set(s.catalogMuseumReturned.map((c) => c.catalogId));
    for (const c of s.catalogMuseumReturned) {
      upsertRecord(c, 'museum', c.salvageValue, c.researchValue);
    }
    for (const c of s.catalogReturned) {
      if (museumIds.has(c.catalogId)) continue;
      upsertRecord(c, 'returned', c.salvageValue, c.researchValue);
    }
    for (const c of s.catalogDeorbited) {
      upsertRecord(c, 'deorbited', c.bountyValue, Math.max(2, Math.round(c.researchValue * 0.35)));
    }
    for (const c of s.catalogExited) {
      upsertRecord(c, 'exited', c.bountyValue, Math.max(2, Math.round(c.researchValue * 0.35)));
    }

    // Record proven orbital band on any safe human landing (satisfies autonomous pad band assignment!)
    if (s.outcome === 'landed' && s.targetShellId) {
      this.state.provenShellIds = this.state.provenShellIds ?? [];
      if (!this.state.provenShellIds.includes(s.targetShellId)) {
        this.state.provenShellIds.push(s.targetShellId);
      }
    }

    // Record Field-Data Research Milestones earned on this mission (discounts matching Tech Tree nodes!)
    this.state.fieldMilestones = this.state.fieldMilestones ?? [];
    const addFieldMilestone = (id: string) => {
      if (!this.state.fieldMilestones!.includes(id)) {
        this.state.fieldMilestones!.push(id);
      }
    };
    if (s.outcome === 'landed') addFieldMilestone('safe_landing');
    if (s.corkWornAway) addFieldMilestone('cork_worn');
    if ((s.grappleCatches ?? 0) > 0) addFieldMilestone('grapple_catch');
    if ((s.conjunctionsPrevented ?? 0) > 0) addFieldMilestone('conjunction_prevented');
    if (s.thermalWarningSurvived) addFieldMilestone('thermal_survived');

    // Accumulate persistent per-ring cleanup progression (0..100%)
    this.state.ringCleanup = {
      ...createDefaultRingCleanup(),
      ...(this.state.ringCleanup ?? {}),
    };
    const prevRingCleanup = { ...this.state.ringCleanup };
    for (const [bandId, gain] of Object.entries(s.ringCleanupGained ?? {})) {
      if (gain > 0) {
        this.state.ringCleanup[bandId] = Math.min(100, (this.state.ringCleanup[bandId] ?? 0) + gain);
      }
    }

    // Early Teaching Relics: each teaches one core verb naturally!
    if (s.outcome === 'landed') {
      if (s.dustCaptured >= 1) {
        upsertRecord(
          FIRST_DUST_JAR_EXHIBIT,
          'museum',
          FIRST_DUST_JAR_EXHIBIT.salvageValue,
          FIRST_DUST_JAR_EXHIBIT.researchValue
        );
      }
      if (s.paintFleckEmbedded) {
        upsertRecord(
          PAINT_FLECK_EXHIBIT,
          'museum',
          PAINT_FLECK_EXHIBIT.salvageValue,
          PAINT_FLECK_EXHIBIT.researchValue
        );
      }
      if (s.wornCorkReturned || s.corkWornAway) {
        upsertRecord(
          WORN_CORK_EXHIBIT,
          'museum',
          WORN_CORK_EXHIBIT.salvageValue,
          WORN_CORK_EXHIBIT.researchValue
        );
      }
      if (
        s.ownWreckReturned ||
        s.catalogReturned.some((c) => c.isPlayerDebris) ||
        s.catalogMuseumReturned.some((c) => c.isPlayerDebris)
      ) {
        // Attach the exact Orbital Gazette headline from when that wreck was stranded/broken up!
        const papers = this.state.newspapers ?? [];
        const exactMissionPaper =
          s.ownWreckOriginMissionNumber !== undefined
            ? papers.find((n) => n.missionNumber === s.ownWreckOriginMissionNumber)
            : undefined;
        const wreckPaper =
          exactMissionPaper ??
          papers
            .slice()
            .reverse()
            .find(
              (n) =>
                n.headline.includes('NEW SOURCE OF DEBRIS') ||
                n.headline.includes('EXPANDS COLLECTION') ||
                n.headline.includes('BREAKUP') ||
                n.headline.includes('STRANDED') ||
                n.headline.includes('SHED')
            );
        const clipHeadline =
          s.ownWreckOriginHeadline ??
          wreckPaper?.headline ??
          'CLEANUP CREW LOCATES NEW SOURCE OF DEBRIS';
        upsertRecord(
          OWN_WRECK_EXHIBIT,
          'museum',
          OWN_WRECK_EXHIBIT.salvageValue,
          OWN_WRECK_EXHIBIT.researchValue,
          clipHeadline
        );
      }
    }

    // Moon Easter Egg discovery: unlock the secret "Moon Dust? (Probably)" exhibit in Museum!
    if (s.moonDiscoveredNow) {
      this.state.moonDiscovered = true;
      upsertRecord(
        MOON_DUST_EXHIBIT,
        'museum',
        MOON_DUST_EXHIBIT.salvageValue,
        MOON_DUST_EXHIBIT.researchValue
      );
    }

    // Reset turnaround progress on any autonomous pad whose drone was struck in flight
    if (s.damagedAutoSiteIds && s.damagedAutoSiteIds.length > 0) {
      for (const site of this.state.launchSites) {
        if (s.damagedAutoSiteIds.includes(site.id)) {
          site.cycleProgressSec = 0;
        }
      }
    }

    // Generate reactive front-page Orbital Gazette issue with the player's actual run snapshot!
    const issue = evaluateMissionNewspaper(this.state, s, prevRingCleanup);
    if (issue) {
      // Stamp the actual front-page headline directly onto any wreck logged during this mission!
      if (s.playerDebrisCreated) {
        const pd = this.state.persistentPlayerDebris.find(
          (w) => w.catalog?.catalogId === s.playerDebrisCreated?.catalogId
        );
        if (pd) {
          pd.originHeadline = issue.headline;
          pd.originMissionNumber = s.missionNumber;
        }
      }
      this.pushNewspaper(issue);

      if (issue.tag === 'finale') {
        this.state.victoryTriggered = true;
        this.save();
        window.setTimeout(() => {
          showVictoryFinaleModal(
            this.root,
            issue,
            () => {
              issue.read = true;
              this.save();
              this.updateTopbarTelemetry();
            },
            () => this.startNewCycle()
          );
        }, 350);
      } else if (
        issue.tag === 'milestone' ||
        issue.tag === 'museum' ||
        issue.tag === 'moon' ||
        this.state.missionCount <= 2
      ) {
        // Automatically land major story/milestone newspapers right onto the desk!
        window.setTimeout(() => {
          this.openLatestNewspaper(issue);
        }, 350);
      }
    } else {
      this.save();
      this.updateTopbarTelemetry();
    }
  }

  private assignProvenMissionToPad(s: MissionSummary): void {
    const pad =
      this.state.launchSites.find((ls) => ls.unlocked && ls.id !== 'pad_home' && !ls.active) ??
      this.state.launchSites.find((ls) => ls.unlocked && ls.id !== 'pad_home');
    if (!pad) return;
    const bandId =
      s.targetShellId ||
      (this.state.currentFlightPlan.stayInLowestRing ? 'vleo' : this.state.currentFlightPlan.targetShellId);
    this.state.provenShellIds = this.state.provenShellIds ?? [];
    if (!this.state.provenShellIds.includes(bandId)) {
      this.state.provenShellIds.push(bandId);
    }
    const wasActive = pad.active;
    pad.assignedBlueprint = JSON.parse(JSON.stringify(this.state.currentBlueprint)) as CraftBlueprint;
    pad.assignedBlueprintName = s.blueprintName;
    pad.assignedTargetShellId = bandId;
    pad.assignedOrbitLoops = this.state.currentFlightPlan.orbitLoops;
    pad.provenCashPerCycle = Math.max(120, Math.round(s.netCash * 0.75));
    pad.provenResearchPerCycle = Math.max(3, Math.round(s.researchEarned * 0.5));
    pad.provenDebrisCleared = Math.max(
      4,
      s.microCaptured + s.smallCaptured + s.debrisVaporized + s.debrisEjected
    );
    pad.cycleDurationSec = Math.max(24, Math.min(60, Math.round(s.durationSec * 0.65)));
    pad.cycleProgressSec = 0;
    pad.active = true;
    pad.paused = false;
    this.save();
    if (!wasActive) {
      this.triggerFleetDoubledHeadline(pad.name, s.blueprintName);
    }
  }
}

const appRoot = document.getElementById('app')!;
const bootParams = new URLSearchParams(window.location.search);
if (bootParams.get('trailer') === '1') {
  preloadAllSprites();
  void import('./ui/trailerDirector').then(({ TrailerDirector }) => {
    new TrailerDirector(appRoot, bootParams.get('record') === '1', () => {
      window.history.replaceState({}, '', window.location.pathname);
      new DebrisGameApp(appRoot);
    });
  });
} else {
  new DebrisGameApp(appRoot);
}
