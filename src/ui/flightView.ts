import {
  applyAccessibilityDocumentAttrs,
  getAccessibility,
  getColorblindPalette,
} from '../game/accessibility';
import { sfx } from '../game/audio';
import { escapeHtml } from '../game/blueprintShare';
import { getMoonWorldPos, SURFACE_ZONES } from '../game/config';
import { PARTS } from '../game/parts';
import { FlightInput, FlightSimulation } from '../game/simulation';
import {
  drawPartConnectionSeam,
  drawSchematicPanel,
  drawSchematicTruss,
  getDebrisSprite,
  getPartSprite,
  UI_ICONS,
} from '../game/svgAssets';
import {
  drawGlimmeringOrbitalDust,
  drawOutskirtsMoon,
  drawPlanetWorld,
  drawSpaceBackdrop,
  drawSparklingMovingDebris,
  drawSpeedMotionTrail,
  drawTrackedMapObjectIcon,
  getDaylightFactorAtWorldPos,
} from '../game/worldArt';
import { GameState, MissionSummary } from '../game/types';

export interface FlightViewCallbacks {
  onMissionComplete: (summary: MissionSummary) => void;
  onReturnToBuilder: () => void;
  onOpenMuseum?: () => void;
  onReadNewspaper?: () => void;
  onRelaunch: () => void;
  onAssignAutomation: (summary: MissionSummary) => void;
  onSkipTutorial?: () => void;
}

export class FlightView {
  private root: HTMLElement;
  private state: GameState;
  private callbacks: FlightViewCallbacks;
  public sim: FlightSimulation;

  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private rafId = 0;
  private lastTs = 0;
  private animSec = 0;
  private debriefShown = false;

  // Camera state: pxPerMeter smoothly eases toward targetPxPerMeter
  private camMode: 'close' | 'sweep' | 'map' = 'close';
  private pxPerMeter = 18;
  private targetPxPerMeter = 18;

  // Input state
  private keys = new Set<string>();
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private scriptedInputOverride: Partial<FlightInput> | null = null;

  // Cached HUD DOM refs
  private elAlt!: HTMLElement;
  private elShell!: HTMLElement;
  private elSpeed!: HTMLElement;
  private elSpeedStatus!: HTMLElement;
  private elSpeedSafe!: HTMLElement;
  private elSpeedNeedle!: HTMLElement;
  private elFuelTxt!: HTMLElement;
  private elFuelBar!: HTMLElement;
  private elAmmoTxt!: HTMLElement;
  private elAmmoBar!: HTMLElement;
  private elHullBar!: HTMLElement;
  private elThermalWrap!: HTMLElement;
  private elThermalBar!: HTMLElement;
  private elHaul!: HTMLElement;
  private elPredZone!: HTMLElement;
  private elFeed!: HTMLElement;
  private elWarpBtn!: HTMLButtonElement;
  private elWarpVal!: HTMLElement;
  private elSlowBtn!: HTMLButtonElement;
  private elPauseBtn!: HTMLButtonElement;
  private elAudioCues!: HTMLElement;
  private slowMoToggled = false;
  private elStageBtn!: HTMLButtonElement;
  private elGuidanceBtn!: HTMLButtonElement;
  private elSasBtn!: HTMLButtonElement;
  private elPdBtn!: HTMLButtonElement;
  private elAutoGrabBtn!: HTMLButtonElement;
  private elHudModeBtn!: HTMLButtonElement;
  private elClampBtn!: HTMLButtonElement;
  private elSailBtn!: HTMLButtonElement;
  private elNetBtn!: HTMLButtonElement;
  private elGuidanceBadge!: HTMLElement;
  private elAutoLaunchBanner!: HTMLElement;
  private elThrottleFill!: HTMLElement;
  private elThrottlePct!: HTMLElement;
  private elAttitudeSvg!: HTMLElement;
  private elTargetBtn!: HTMLButtonElement;
  private elConjunctionBanner!: HTMLElement;
  private elFleetPill!: HTMLElement;
  private elTutorialFlightCard!: HTMLElement;
  private guidedFlightMode = false;
  private wasGuidedTutorialFlight = false;
  private lastTutorialFlightKey = '';

  // Live prior-run snapshot capture for The Orbital Gazette
  private snapshotDataUrl: string | undefined;
  private snapshotCaption: string | undefined;
  private snapshotPriority = 0;
  private lastClampedCount = 0;
  private lastImpactLabel = '';
  private snapshotCanvas: HTMLCanvasElement | null = null;

  constructor(root: HTMLElement, state: GameState, callbacks: FlightViewCallbacks) {
    this.root = root;
    this.state = state;
    this.callbacks = callbacks;
    this.guidedFlightMode =
      state.tutorialStep === 'flight_ignite' ||
      state.tutorialStep === 'flight_watch' ||
      state.tutorialStep === 'launch_ready' ||
      state.tutorialStep === 'plan_fuel';
    this.wasGuidedTutorialFlight = this.guidedFlightMode;
    if (this.guidedFlightMode) {
      this.state.tutorialStep = 'flight_ignite';
    }
    this.sim = new FlightSimulation(state);
    this.renderShell();
    this.bindEvents();
    this.lastTs = performance.now();
    this.startLoop();
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    sfx.stopFlightAmbience();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('mouseup', this.onMouseUp);
  }

  private renderShell(): void {
    const isAdv = this.sim.blueprint.advancedStaging;
    const guided = this.guidedFlightMode;
    const acc = getAccessibility(this.state);
    const simple = guided || acc.simpleHud;
    this.root.innerHTML = `
      <div class="canvas-pane" style="width:100%;height:100%;">
        <canvas id="flight-canvas"></canvas>
        <div class="hud-layer">
          <div class="hud-row">
            <div class="hud-box" style="width:${simple ? '238px' : '272px'};" id="hud-telemetry-box">
              <div class="section-title" style="margin-bottom:6px;">
                <span>FLIGHT TELEMETRY</span>
                <div style="display:flex;align-items:center;gap:5px;">
                  ${
                    !guided
                      ? `<button class="btn" id="btn-hud-mode" style="padding:1px 6px;font-size:9.5px;" title="Toggle Simple / Full Flight HUD">${acc.simpleHud ? 'Full HUD' : 'Simple HUD'}</button>`
                      : ''
                  }
                  <span id="hud-shell" class="badge cyan">PAD</span>
                </div>
              </div>
              <div class="flight-instrument-row">
                <div class="attitude-dial" id="hud-attitude-svg" style="${acc.simpleHud && !guided ? 'display:none;' : ''}" title="Attitude & Horizon Indicator (Prograde / Retrograde)"></div>
                <div class="throttle-col" title="Engine Throttle">
                  <div class="throttle-track"><div class="throttle-fill" id="hud-thr-fill" style="height:0%;"></div></div>
                  <span class="mono muted" id="hud-thr-pct" style="font-size:9px;">0%</span>
                </div>
                <div class="kv-grid">
                  <span class="k">Altitude</span>
                  <span class="v val-cyan" id="hud-alt">0 m</span>
                  <span class="k">Speed</span>
                  <span class="v" id="hud-speed">0 m/s</span>
                  <span class="k">Hull</span>
                  <span class="v val-green" id="hud-hull-txt">100%</span>
                </div>
              </div>
              <div style="margin-bottom:8px;${simple ? 'display:none;' : ''}" id="hud-speed-env-wrap">
                <div class="field-label" style="margin-bottom:3px;">
                  <span>Speed Envelope</span>
                  <span id="hud-speed-status" class="val-green">SURFACE</span>
                </div>
                <div class="speed-band-track">
                  <div class="speed-band-safe" id="hud-speed-safe"></div>
                  <div class="speed-band-marker" id="hud-speed-needle"></div>
                </div>
              </div>
              <div class="field" style="margin-bottom:6px;">
                <div class="field-label"><span>Propellant</span><span id="hud-fuel-txt">0 / 0 kg</span></div>
                <div class="bar-track"><div class="bar-fill" id="hud-fuel-bar"></div></div>
              </div>
              <div class="field" style="margin-bottom:6px;${simple ? 'display:none;' : ''}" id="hud-ammo-wrap">
                <div class="field-label"><span>PD Cannon Ammo</span><span id="hud-ammo-txt">0 / 0</span></div>
                <div class="bar-track"><div class="bar-fill amber" id="hud-ammo-bar"></div></div>
              </div>
              <div class="field" style="margin-bottom:4px;">
                <div class="field-label"><span>Hull / Cork Integrity</span></div>
                <div class="bar-track"><div class="bar-fill green" id="hud-hull-bar"></div></div>
              </div>
              <div class="field" id="hud-thermal-wrap" style="display:none;margin-top:4px;">
                <div class="field-label"><span class="val-red">Thermal Buildup</span><span class="val-red" id="hud-thermal-txt">0%</span></div>
                <div class="bar-track"><div class="bar-fill red" id="hud-thermal-bar"></div></div>
              </div>
            </div>

            <div class="hud-center-stack">
              ${
                this.state.isSandbox
                  ? `
                    <div class="sandbox-chaos-bar" id="hud-sandbox-bar">
                      <span class="badge violet">SANDBOX</span>
                      <button class="btn danger" id="sbx-kessler-100" title="Instantly push Kessler Index to 100% and unleash multi-wave orbital shockwaves!">☢ Kessler 100%</button>
                      <button class="btn amber" id="sbx-spawn-volatile" title="Spawn Pressurized Hydrazine Tank 34 m ahead">+ Volatile Tank</button>
                      <button class="btn" id="sbx-spawn-spin" title="Spawn High-Spin Comms Array 34 m ahead">+ High-Spin</button>
                      <button class="btn" id="sbx-spawn-multi" title="Spawn Multi-Module Wreck 34 m ahead">+ Multi-Module</button>
                    </div>
                  `
                  : ''
              }
              <div id="hud-tutorial-flight" style="display:${guided ? 'block' : 'none'};pointer-events:auto;"></div>
              <div class="conjunction-banner" id="hud-conjunction-banner" style="display:none;"></div>
              <div class="fleet-status-pill" id="hud-fleet-pill" style="display:none;"></div>
              <div class="audio-cue-stack" id="hud-audio-cues"></div>
              <div class="hud-feed" id="hud-feed"></div>
            </div>

            <!-- Top right reserved for embedded Orbital Radar inset drawn on canvas -->
            <div style="width:190px;height:190px;pointer-events:none;"></div>
          </div>

          <div class="hud-row bottom">
            <div class="hud-box" style="width:${simple ? '238px' : '265px'};" id="hud-haul-box">
              <div class="section-title" style="margin-bottom:5px;">${simple ? 'SALVAGE &amp; LANDING' : 'HAUL &amp; LANDING PREDICTION'}</div>
              <div class="kv-grid" id="hud-haul"></div>
              <div class="divider" style="margin:6px 0;"></div>
              <div class="kv-grid">
                <span class="k">Predicted Zone</span>
                <span class="v" id="hud-pred-zone">—</span>
              </div>
            </div>

            <div class="hud-box" style="min-width:${simple ? '320px' : '372px'};" id="hud-controls-box">
              <div id="hud-autolaunch-banner" style="margin-bottom:7px;">
                <button class="btn success" id="btn-auto-launch" style="width:100%;padding:9px;font-size:12.5px;">
                  ${guided ? '▶ AUTO-LAUNCH &amp; FLY FIRST ORBIT [G]' : '▶ AUTO-LAUNCH &amp; TRACK LINE [G]'}
                </button>
              </div>
              <div class="btn-row" style="margin-bottom:6px;align-items:center;">
                <button class="btn primary" id="btn-guidance">Guidance: ON [G]</button>
                <button class="btn primary" id="btn-autograb" style="display:none;" title="Toggle Auto-Grab for Harpoon &amp; Magnet [U]">Auto-Grab: ON [U]</button>
                <button class="btn primary" id="btn-sas" style="${simple ? 'display:none;' : ''}">SAS: ON [F]</button>
                <button class="btn primary" id="btn-pd" style="${simple ? 'display:none;' : ''}">Auto-PD: ON [C]</button>
                <span class="badge cyan" id="hud-guidance-badge">PAD</span>
              </div>
              <div class="btn-row" style="margin-bottom:6px;">
                <button class="btn" id="btn-cam-close" style="${simple ? 'display:none;' : ''}">1: Close</button>
                <button class="btn" id="btn-cam-sweep" style="${simple ? 'display:none;' : ''}">2: Sweep</button>
                <button class="btn" id="btn-cam-map">${simple ? 'Map [M]' : '3: Map [M]'}</button>
                <button class="btn" id="btn-target" style="${guided ? 'display:none;' : ''}" title="Cycle Target Lock [T] (or click tracked object on Map)">${UI_ICONS.target}<span>Target [T]</span></button>
                <button class="btn" id="btn-pause" title="Toggle Tactical Pause [Space]">⏸ Pause [Space]</button>
                <button class="btn" id="btn-slowmo" title="Toggle 0.25× Precision Slow-Mo (or hold/tap [Shift])">⏱ 0.25×</button>
                <button class="btn" id="btn-warp" title="Cycle Time Warp [.]">Warp <span id="hud-warp">1x</span></button>
                ${guided ? `<button class="btn" id="btn-show-full-hud" style="margin-left:auto;font-size:10px;">Full HUD</button>` : ''}
              </div>
              <div class="btn-row" id="hud-adv-actions-row" style="margin-bottom:6px;${guided ? 'display:none;' : ''}">
                <button class="btn" id="btn-stage">${isAdv ? 'Next Stage [B]' : 'Deploy Chute [P]'}</button>
                <button class="btn amber" id="btn-clamps" style="display:none;">Release Clamps [J]</button>
                <button class="btn amber" id="btn-sail" style="display:none;">Drag-Sail [V]</button>
                <button class="btn primary" id="btn-net" style="display:none;">Net [N]</button>
                <button class="btn danger" id="btn-abort">End / Stranded</button>
              </div>
              <div class="controls-hint" id="hud-controls-hint">
                ${
                  simple
                    ? `<span class="kbd">G</span> Autopilot · <span class="kbd">Space</span> Pause · <span class="kbd">Shift</span> 0.25× Slow · <span class="kbd">U</span> Auto-Grab · <span class="kbd">.</span> Warp`
                    : `<span class="kbd">Space</span> Pause · <span class="kbd">Shift</span> 0.25× Slow · <span class="kbd">G</span> Guide · <span class="kbd">U</span> Auto-Grab · <span class="kbd">RMB/E</span> Grabber · <span class="kbd">N</span> Net · <span class="kbd">V</span> Sail`
                }
              </div>
            </div>
          </div>
        </div>
        <div id="debrief-host"></div>
      </div>
    `;

    this.canvas = this.root.querySelector('#flight-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;

    this.elAlt = this.root.querySelector('#hud-alt')!;
    this.elShell = this.root.querySelector('#hud-shell')!;
    this.elSpeed = this.root.querySelector('#hud-speed')!;
    this.elSpeedStatus = this.root.querySelector('#hud-speed-status')!;
    this.elSpeedSafe = this.root.querySelector('#hud-speed-safe')!;
    this.elSpeedNeedle = this.root.querySelector('#hud-speed-needle')!;
    this.elFuelTxt = this.root.querySelector('#hud-fuel-txt')!;
    this.elFuelBar = this.root.querySelector('#hud-fuel-bar')!;
    this.elAmmoTxt = this.root.querySelector('#hud-ammo-txt')!;
    this.elAmmoBar = this.root.querySelector('#hud-ammo-bar')!;
    this.elHullBar = this.root.querySelector('#hud-hull-bar')!;
    this.elThermalWrap = this.root.querySelector('#hud-thermal-wrap')!;
    this.elThermalBar = this.root.querySelector('#hud-thermal-bar')!;
    this.elHaul = this.root.querySelector('#hud-haul')!;
    this.elPredZone = this.root.querySelector('#hud-pred-zone')!;
    this.elFeed = this.root.querySelector('#hud-feed')!;
    this.elAudioCues = this.root.querySelector('#hud-audio-cues')!;
    this.elWarpBtn = this.root.querySelector('#btn-warp') as HTMLButtonElement;
    this.elWarpVal = this.root.querySelector('#hud-warp')!;
    this.elSlowBtn = this.root.querySelector('#btn-slowmo') as HTMLButtonElement;
    this.elPauseBtn = this.root.querySelector('#btn-pause') as HTMLButtonElement;
    this.elStageBtn = this.root.querySelector('#btn-stage') as HTMLButtonElement;
    this.elGuidanceBtn = this.root.querySelector('#btn-guidance') as HTMLButtonElement;
    this.elSasBtn = this.root.querySelector('#btn-sas') as HTMLButtonElement;
    this.elPdBtn = this.root.querySelector('#btn-pd') as HTMLButtonElement;
    this.elAutoGrabBtn = this.root.querySelector('#btn-autograb') as HTMLButtonElement;
    this.elHudModeBtn = this.root.querySelector('#btn-hud-mode') as HTMLButtonElement;
    this.elClampBtn = this.root.querySelector('#btn-clamps') as HTMLButtonElement;
    this.elSailBtn = this.root.querySelector('#btn-sail') as HTMLButtonElement;
    this.elNetBtn = this.root.querySelector('#btn-net') as HTMLButtonElement;
    this.elGuidanceBadge = this.root.querySelector('#hud-guidance-badge')!;
    this.elAutoLaunchBanner = this.root.querySelector('#hud-autolaunch-banner')!;
    this.elThrottleFill = this.root.querySelector('#hud-thr-fill')!;
    this.elThrottlePct = this.root.querySelector('#hud-thr-pct')!;
    this.elAttitudeSvg = this.root.querySelector('#hud-attitude-svg')!;
    this.elTargetBtn = this.root.querySelector('#btn-target') as HTMLButtonElement;
    this.elConjunctionBanner = this.root.querySelector('#hud-conjunction-banner')!;
    this.elFleetPill = this.root.querySelector('#hud-fleet-pill')!;
    this.elTutorialFlightCard = this.root.querySelector('#hud-tutorial-flight')!;

    this.onResize();
  }

  private getMapZoomPxPerMeter(): number {
    const rect = this.canvas.getBoundingClientRect();
    const maxR =
      this.sim.scaleCfg.planetRadius +
      this.sim.scaleCfg.shells[this.sim.scaleCfg.shells.length - 1].maxAlt * 1.18;
    return (Math.min(rect.width, rect.height) * 0.45) / maxR;
  }

  public getSimulation(): FlightSimulation {
    return this.sim;
  }

  public setScriptedInput(override: Partial<FlightInput> | null): void {
    this.scriptedInputOverride = override;
  }

  public setZoomTarget(ppm: number, immediate = false): void {
    this.targetPxPerMeter = ppm;
    if (immediate) this.pxPerMeter = ppm;
  }

  public setCameraMode(mode: 'close' | 'sweep' | 'map'): void {
    this.camMode = mode;
    if (mode === 'close') this.targetPxPerMeter = 20;
    else if (mode === 'sweep') this.targetPxPerMeter = 8.5;
    else this.targetPxPerMeter = this.getMapZoomPxPerMeter();
  }

  public presentSummaryDebrief(summary: MissionSummary): void {
    this.debriefShown = true;
    this.showDebrief(summary);
  }

  private cycleTimeWarp(): void {
    const maxW = this.sim.scaleCfg.maxTimeWarp;
    const steps = [1, 2, 4, 8, 20, 60, 120].filter((s) => s <= maxW);
    const idx = steps.indexOf(this.sim.timeWarp);
    this.sim.timeWarp = steps[(idx + 1) % steps.length];
    this.elWarpVal.textContent = `${this.sim.timeWarp}x`;
  }

  private onResize = (): void => {
    if (!this.canvas) return;
    const parent = this.canvas.parentElement!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.floor(parent.clientWidth * dpr));
    this.canvas.height = Math.max(1, Math.floor(parent.clientHeight * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.camMode === 'map') {
      this.targetPxPerMeter = this.getMapZoomPxPerMeter();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    this.keys.add(k);
    if (k === ' ') {
      e.preventDefault();
      if (!e.repeat && !this.sim.finished) {
        if (document.activeElement instanceof HTMLButtonElement) {
          document.activeElement.blur();
        }
        this.sim.togglePause();
      }
      return;
    }
    if (k === 'shift' && !e.repeat && getAccessibility(this.state).slowMoToggleMode) {
      this.slowMoToggled = !this.slowMoToggled;
      return;
    }
    if (k === 'x') this.sim.killThrottle();
    else if (k === 'z') this.sim.fullThrottle();
    else if (k === 'g') this.sim.toggleGuidance();
    else if (k === 'f') this.sim.toggleSas();
    else if (k === 'c') this.sim.toggleAutoDefense();
    else if (k === 'u') this.sim.toggleAutoGrab();
    else if (k === 'j') this.sim.releaseMagClamps();
    else if (k === 'v') this.sim.deployDragSail();
    else if (k === 'n') this.sim.deployCaptureNet();
    else if (k === 'p') this.sim.triggerChute();
    else if (k === 'b') this.sim.triggerNextStage();
    else if (k === '1') this.setCameraMode('close');
    else if (k === '2') this.setCameraMode('sweep');
    else if (k === '3') this.setCameraMode('map');
    else if (k === 'm') this.setCameraMode(this.camMode === 'map' ? 'close' : 'map');
    else if (k === 't') this.sim.cycleTargetLock();
    else if (k === '.' || k === ',') this.cycleTimeWarp();
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onWindowBlur = (): void => {
    this.keys.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDownLeft = false;
    if (e.button === 2) this.mouseDownRight = false;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('mouseup', this.onMouseUp);

    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseScreenX = e.clientX - rect.left;
      this.mouseScreenY = e.clientY - rect.top;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseScreenX = e.clientX - rect.left;
      this.mouseScreenY = e.clientY - rect.top;
      if (e.button === 0) {
        // Click directly on a tracked/catalog/conjunction object on Map (or Alt-click anywhere) to lock rendezvous target!
        // Leave Shift+LMB free so players can fire weapons/lasers smoothly in 0.25x slow mode!
        const hasManualWeapon = this.sim.fixtures.some(
          (f) =>
            !f.meta.broken &&
            (f.meta.defId === 'kinetic_gun' || f.meta.defId === 'pd_rotary' || f.meta.defId === 'laser_nudger')
        );
        if (this.camMode === 'map' || e.altKey || !hasManualWeapon) {
          if (this.tryPickTargetAtScreen(this.mouseScreenX, this.mouseScreenY)) {
            return;
          }
        }
        this.mouseDownLeft = true;
      }
      if (e.button === 2) this.mouseDownRight = true;
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      // Fully zooming out lets the Moon's edge peek quietly at the far upper-right outskirts
      const mapMin = this.getMapZoomPxPerMeter() * 0.72;
      const factor = e.deltaY > 0 ? 0.84 : 1.18;
      this.targetPxPerMeter = Math.max(mapMin, Math.min(44, this.targetPxPerMeter * factor));
      this.camMode = this.targetPxPerMeter <= mapMin * 2.4 ? 'map' : this.targetPxPerMeter < 12 ? 'sweep' : 'close';
    });

    this.root.querySelector('#btn-auto-launch')!.addEventListener('click', () => this.sim.igniteAutopilot());
    this.elGuidanceBtn.addEventListener('click', () => this.sim.toggleGuidance());
    this.elSasBtn.addEventListener('click', () => this.sim.toggleSas());
    this.elPdBtn.addEventListener('click', () => this.sim.toggleAutoDefense());
    this.elAutoGrabBtn.addEventListener('click', () => this.sim.toggleAutoGrab());
    this.elHudModeBtn?.addEventListener('click', () => this.toggleSimpleHudInFlight());
    this.elClampBtn.addEventListener('click', () => this.sim.releaseMagClamps());
    this.elSailBtn.addEventListener('click', () => this.sim.deployDragSail());
    this.elNetBtn.addEventListener('click', () => this.sim.deployCaptureNet());
    this.root.querySelector('#btn-cam-close')!.addEventListener('click', () => this.setCameraMode('close'));
    this.root.querySelector('#btn-cam-sweep')!.addEventListener('click', () => this.setCameraMode('sweep'));
    this.root.querySelector('#btn-cam-map')!.addEventListener('click', () => this.setCameraMode('map'));
    this.elTargetBtn.addEventListener('click', () => this.sim.cycleTargetLock());
    this.elPauseBtn.addEventListener('click', () => {
      this.elPauseBtn.blur();
      this.sim.togglePause();
    });
    this.elSlowBtn.addEventListener('click', () => {
      this.elSlowBtn.blur();
      this.slowMoToggled = !this.slowMoToggled;
    });
    this.elWarpBtn.addEventListener('click', () => this.cycleTimeWarp());
    this.elStageBtn.addEventListener('click', () => this.sim.triggerNextStage());
    this.root.querySelector('#btn-abort')!.addEventListener('click', () => this.sim.abortAndFinish());
    this.root.querySelector('#btn-show-full-hud')?.addEventListener('click', () => this.revealFullHud());
    this.root.querySelector('#sbx-kessler-100')?.addEventListener('click', () => {
      this.sim.triggerKesslerCascadeEvent();
    });
    this.root.querySelector('#sbx-spawn-volatile')?.addEventListener('click', () => {
      this.sim.spawnSandboxHazard('volatile_tank');
    });
    this.root.querySelector('#sbx-spawn-spin')?.addEventListener('click', () => {
      this.sim.spawnSandboxHazard('high_spin');
    });
    this.root.querySelector('#sbx-spawn-multi')?.addEventListener('click', () => {
      this.sim.spawnSandboxHazard('multi_module');
    });
  }

  private toggleSimpleHudInFlight(): void {
    const acc = getAccessibility(this.state);
    acc.simpleHud = !acc.simpleHud;
    this.state.accessibility = acc;
    applyAccessibilityDocumentAttrs(acc);
    const simple = this.guidedFlightMode || acc.simpleHud;
    const toggleSel = (sel: string, show: boolean) => {
      const n = this.root.querySelector(sel) as HTMLElement | null;
      if (n) n.style.display = show ? '' : 'none';
    };
    toggleSel('#hud-attitude-svg', !acc.simpleHud || this.guidedFlightMode);
    toggleSel('#hud-speed-env-wrap', !simple);
    toggleSel('#hud-ammo-wrap', !simple);
    toggleSel('#btn-sas', !simple);
    toggleSel('#btn-pd', !simple);
    toggleSel('#btn-cam-close', !simple);
    toggleSel('#btn-cam-sweep', !simple);
    const tBox = this.root.querySelector('#hud-telemetry-box') as HTMLElement | null;
    if (tBox) tBox.style.width = simple ? '238px' : '272px';
    const hBox = this.root.querySelector('#hud-haul-box') as HTMLElement | null;
    if (hBox) hBox.style.width = simple ? '238px' : '265px';
    if (this.elHudModeBtn) {
      this.elHudModeBtn.textContent = acc.simpleHud ? 'Full HUD' : 'Simple HUD';
    }
    const hint = this.root.querySelector('#hud-controls-hint');
    if (hint) {
      hint.innerHTML = simple
        ? '<span class="kbd">G</span> Autopilot · <span class="kbd">Space</span> Pause · <span class="kbd">Shift</span> 0.25× Slow · <span class="kbd">U</span> Auto-Grab · <span class="kbd">.</span> Warp'
        : '<span class="kbd">Space</span> Pause · <span class="kbd">Shift</span> 0.25× Slow · <span class="kbd">G</span> Guide · <span class="kbd">U</span> Auto-Grab · <span class="kbd">RMB/E</span> Grabber · <span class="kbd">N</span> Net · <span class="kbd">V</span> Sail';
    }
  }

  private revealFullHud(): void {
    this.guidedFlightMode = false;
    this.elTutorialFlightCard.style.display = 'none';
    const ids = [
      '#hud-speed-env-wrap',
      '#hud-ammo-wrap',
      '#btn-sas',
      '#btn-pd',
      '#btn-cam-close',
      '#btn-cam-sweep',
      '#btn-target',
      '#hud-adv-actions-row',
    ];
    for (const sel of ids) {
      const node = this.root.querySelector(sel) as HTMLElement | null;
      if (node) node.style.display = '';
    }
    const hint = this.root.querySelector('#hud-controls-hint');
    if (hint) {
      hint.innerHTML =
        '<span class="kbd">Space</span> Pause · <span class="kbd">Shift</span> 0.25× Slow · <span class="kbd">G</span> Guide · <span class="kbd">W/S/A/D</span> Manual · <span class="kbd">RMB/E</span> Grabber · <span class="kbd">N</span> Net · <span class="kbd">V</span> Sail · <span class="kbd">.</span> Warp';
    }
    const showFullBtn = this.root.querySelector('#btn-show-full-hud') as HTMLElement | null;
    if (showFullBtn) showFullBtn.style.display = 'none';
  }

  private tryPickTargetAtScreen(sx: number, sy: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    const cam = this.getCameraCenterWorld();
    const ppm = this.pxPerMeter;
    const hw = rect.width * 0.5;
    const hh = rect.height * 0.5;
    let bestId: string | null = null;
    let bestDistPx = 19;
    const conj = this.sim.activeConjunction;
    for (const d of this.sim.debris) {
      if (d.removed) continue;
      const isConj = conj && (d.id === conj.debrisIdA || d.id === conj.debrisIdB);
      if (!d.catalog && d.tier !== 'player' && !isConj) continue;
      const dx = hw + (d.x - cam.x) * ppm - sx;
      const dy = hh - (d.y - cam.y) * ppm - sy;
      const distPx = Math.hypot(dx, dy);
      if (distPx < bestDistPx) {
        bestDistPx = distPx;
        bestId = d.id;
      }
    }
    if (bestId !== null) {
      this.sim.setTargetLock(bestId === this.sim.lockedTargetId ? null : bestId);
      return true;
    }
    return false;
  }

  private captureRunSnapshot(
    priority: number,
    caption: string,
    focusWorld?: { x: number; y: number }
  ): void {
    if (priority < this.snapshotPriority) return;
    if (!this.canvas || this.canvas.width < 10 || this.canvas.height < 10) return;
    try {
      if (!this.snapshotCanvas) {
        this.snapshotCanvas = document.createElement('canvas');
        this.snapshotCanvas.width = 480;
        this.snapshotCanvas.height = 270;
      }
      const sctx = this.snapshotCanvas.getContext('2d');
      if (!sctx) return;

      const rect = this.canvas.getBoundingClientRect();
      const cw = this.canvas.width;
      const ch = this.canvas.height;
      const dpr = cw / Math.max(1, rect.width);
      const targetAspect = 480 / 270;

      // Center telephoto crop directly on the craft, impact site, or featured target!
      const cam = this.getCameraCenterWorld();
      const subject = focusWorld ?? this.sim.getImpactFocusWorldPos() ?? this.sim.getCraftWorldPos();
      const subCssX = rect.width * 0.5 + (subject.x - cam.x) * this.pxPerMeter;
      const subCssY = rect.height * 0.5 - (subject.y - cam.y) * this.pxPerMeter;

      // Tight telephoto framing (~20-26m field of view in flight; ~38% width max when zoomed out)
      const targetMeters = priority >= 4 ? 19 : priority === 3 ? 22 : 26;
      const minCropCss = Math.min(rect.width * 0.36, 210);
      const maxCropCss = Math.min(rect.width * 0.52, 540);
      let cropCssW = Math.max(minCropCss, Math.min(maxCropCss, targetMeters * this.pxPerMeter));
      let cropCssH = cropCssW / targetAspect;
      if (cropCssH > rect.height * 0.85) {
        cropCssH = rect.height * 0.85;
        cropCssW = cropCssH * targetAspect;
      }

      const sw = Math.min(cw, cropCssW * dpr);
      const sh = Math.min(ch, cropCssH * dpr);
      const fx = subCssX * dpr;
      const fy = subCssY * dpr;
      const sx = Math.max(0, Math.min(cw - sw, fx - sw * 0.5));
      const sy = Math.max(0, Math.min(ch - sh, fy - sh * 0.5));

      sctx.fillStyle = '#060c14';
      sctx.fillRect(0, 0, 480, 270);
      sctx.imageSmoothingEnabled = true;
      sctx.imageSmoothingQuality = 'high';
      sctx.drawImage(this.canvas, sx, sy, sw, sh, 0, 0, 480, 270);
      this.snapshotDataUrl = this.snapshotCanvas.toDataURL('image/jpeg', 0.78);
      this.snapshotCaption = caption;
      this.snapshotPriority = priority;
    } catch {
      // Ignore canvas capture failures on restricted contexts
    }
  }

  private getCameraCenterWorld(): { x: number; y: number } {
    const mapZoom = this.getMapZoomPxPerMeter();
    const craft = this.sim.getCraftWorldPos();
    const impWorld = this.sim.getImpactFocusWorldPos();
    const suppressLunge =
      Boolean(this.sim.impactFocus?.suppressCameraLunge) || getAccessibility(this.state).reducedMotion;
    if (impWorld && !suppressLunge) {
      return {
        x: craft.x * 0.35 + impWorld.x * 0.65,
        y: craft.y * 0.35 + impWorld.y * 0.65,
      };
    }
    // Smoothly blend camera center from craft to planet origin when zoomed out to map scale
    const t = Math.max(0, Math.min(1, (this.pxPerMeter - mapZoom * 1.1) / (mapZoom * 4)));
    return {
      x: craft.x * t,
      y: craft.y * t,
    };
  }

  private screenToWorld(sx: number, sy: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const cam = this.getCameraCenterWorld();
    return {
      x: cam.x + (sx - rect.width * 0.5) / this.pxPerMeter,
      y: cam.y - (sy - rect.height * 0.5) / this.pxPerMeter,
    };
  }

  private startLoop(): void {
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.animSec += dt;

      // Smooth exponential zoom (zooms right into damage site during Impact Slow-Mo Cam unless Reduced Motion is ON!)
      const accNow = getAccessibility(this.state);
      const desiredZoom =
        this.sim.impactFocus && !accNow.reducedMotion
          ? this.sim.impactFocus.severity === 'shear'
            ? 34
            : 30
          : this.targetPxPerMeter;
      const zoomLerp = this.sim.impactFocus && !accNow.reducedMotion ? 12 : 8;
      this.pxPerMeter += (desiredZoom - this.pxPerMeter) * Math.min(1, dt * zoomLerp);

      const aim = this.screenToWorld(this.mouseScreenX, this.mouseScreenY);
      const useToggleSlow = accNow.slowMoToggleMode;
      const slowActive = useToggleSlow
        ? this.slowMoToggled
        : this.slowMoToggled || this.keys.has('shift');
      const input: FlightInput = {
        throttleUp: this.keys.has('w') || this.keys.has('arrowup'),
        throttleDown: this.keys.has('s') || this.keys.has('arrowdown'),
        rotateLeft: this.keys.has('a') || this.keys.has('arrowleft'),
        rotateRight: this.keys.has('d') || this.keys.has('arrowright'),
        fireGun: this.mouseDownLeft && this.camMode !== 'map',
        magnetActive: this.mouseDownRight || this.keys.has('e'),
        grappleActive: this.keys.has('e'),
        slowMode: slowActive,
        aimWorldX: aim.x,
        aimWorldY: aim.y,
        ...(this.scriptedInputOverride ?? {}),
      };

      this.sim.step(dt, input);
      sfx.updateFlightAmbience(
        this.sim.effectiveThrottle,
        this.sim.currentAirDensity,
        this.sim.currentSpeed,
        this.sim.launched && !this.sim.finished && !this.sim.paused
      );
      this.draw();
      this.maybeCaptureSnapshot();
      this.updateHud();

      if (this.sim.finished && !this.debriefShown && this.sim.summary) {
        this.debriefShown = true;
        sfx.stopFlightAmbience();
        if (!this.snapshotDataUrl) {
          this.captureRunSnapshot(0, `Telemetry archive frame — ${this.sim.blueprint.name}.`);
        }
        this.sim.summary.snapshotDataUrl = this.snapshotDataUrl;
        this.sim.summary.snapshotCaption = this.snapshotCaption;
        this.callbacks.onMissionComplete(this.sim.summary);
        this.showDebrief(this.sim.summary);
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private maybeCaptureSnapshot(): void {
    if (this.sim.moonDiscoveredNow && this.snapshotPriority < 5) {
      const moon = getMoonWorldPos(this.sim.scaleCfg);
      const cp = this.sim.getCraftWorldPos();
      this.captureRunSnapshot(5, 'Deep-space telemetry confirms an unexpectedly dusty lunar horizon.', {
        x: cp.x * 0.55 + moon.x * 0.45,
        y: cp.y * 0.55 + moon.y * 0.45,
      });
      return;
    }
    if (this.sim.impactFocus && this.sim.impactFocus.label !== this.lastImpactLabel) {
      const progress = 1 - this.sim.impactFocus.remainingRealSec / Math.max(0.01, this.sim.impactFocus.durationRealSec);
      // Let Impact Cam zoom in ~12% before snapping the shutter so the shockwave & craft fill the photo!
      if (progress >= 0.12 || this.pxPerMeter >= 22) {
        this.lastImpactLabel = this.sim.impactFocus.label;
        const cap =
          this.sim.impactFocus.severity === 'shear'
            ? 'High-speed telephoto catches structural separation in progress.'
            : this.sim.impactFocus.severity === 'heat'
              ? 'Atmospheric plasma glow wraps the hull during rapid descent.'
              : 'Orbital debris impact recorded on telemetry camera.';
        this.captureRunSnapshot(4, cap, this.sim.getImpactFocusWorldPos() ?? undefined);
      }
      return;
    }
    if (this.sim.clampedObjects.length > this.lastClampedCount) {
      this.lastClampedCount = this.sim.clampedObjects.length;
      const latest = this.sim.clampedObjects[this.sim.clampedObjects.length - 1];
      this.captureRunSnapshot(
        3,
        latest?.catalog
          ? `Mag-Lock clamps secure ${latest.catalog.catalogId} (${latest.catalog.name}) for return.`
          : 'Mag-Lock clamps secure salvaged orbital wreckage for return.'
      );
      return;
    }
    if (this.sim.activeConjunction && this.snapshotPriority < 2) {
      this.captureRunSnapshot(2, 'Tracking radar flags a live orbital conjunction hazard.');
      return;
    }
    if (
      this.sim.launched &&
      this.sim.elapsedSec > 8.5 &&
      this.sim.currentAltitude > this.sim.scaleCfg.atmosphereHeight * 0.65 &&
      this.snapshotPriority < 1
    ) {
      this.captureRunSnapshot(1, `${this.sim.blueprint.name} sweeping the orbital corridor.`);
    }
  }

  private updateHud(): void {
    const alt = this.sim.currentAltitude;
    this.elAlt.textContent = alt >= 1000 ? `${(alt / 1000).toFixed(2)} km` : `${Math.round(alt)} m`;
    this.elSpeed.textContent = `${Math.round(this.sim.currentSpeed)} m/s`;

    // Determine active orbital shell badge
    let shellLabel = alt < this.sim.scaleCfg.atmosphereHeight ? 'ATMO' : 'SPACE';
    for (const s of this.sim.scaleCfg.shells) {
      if (alt >= s.minAlt && alt <= s.maxAlt) {
        shellLabel = s.code;
        break;
      }
    }
    this.elShell.textContent = shellLabel;

    // Speed envelope bar (0 .. 1.55 * targetOrbitalSpeed)
    const maxBarSpeed = Math.max(40, this.sim.targetOrbitalSpeed * 1.55);
    const minPct = (this.sim.planEstimate.minSafeSpeed / maxBarSpeed) * 100;
    const maxPct = (this.sim.planEstimate.maxSafeSpeed / maxBarSpeed) * 100;
    const curPct = Math.max(0, Math.min(100, (this.sim.currentSpeed / maxBarSpeed) * 100));
    this.elSpeedSafe.style.left = `${minPct}%`;
    this.elSpeedSafe.style.width = `${Math.max(4, maxPct - minPct)}%`;
    this.elSpeedNeedle.style.left = `calc(${curPct}% - 1.5px)`;

    if (this.sim.thermalAutoBraking) {
      this.elSpeedStatus.textContent = 'AUTO-BRAKING';
      this.elSpeedStatus.className = 'val-amber';
    } else if (this.sim.speedStatus === 'surface') {
      this.elSpeedStatus.textContent = 'ATMO / PAD';
      this.elSpeedStatus.className = 'val-cyan';
    } else if (this.sim.speedStatus === 'nominal') {
      this.elSpeedStatus.textContent = 'NOMINAL BAND';
      this.elSpeedStatus.className = 'val-green';
    } else if (this.sim.speedStatus === 'low') {
      this.elSpeedStatus.textContent = 'SLOW · UNDERSHOOT';
      this.elSpeedStatus.className = 'val-amber';
    } else {
      this.elSpeedStatus.textContent = 'OVERSPEED RISK';
      this.elSpeedStatus.className = 'val-red';
    }

    const fuelPct = this.sim.maxFuel > 0 ? (this.sim.fuel / this.sim.maxFuel) * 100 : 0;
    this.elFuelTxt.textContent = `${Math.round(this.sim.fuel)} / ${Math.round(this.sim.maxFuel)} kg`;
    this.elFuelBar.style.width = `${fuelPct}%`;
    this.elFuelBar.className = `bar-fill ${fuelPct < 15 ? 'red' : fuelPct < 35 ? 'amber' : ''}`;

    const ammoPct = this.sim.maxAmmo > 0 ? (this.sim.ammo / this.sim.maxAmmo) * 100 : 0;
    this.elAmmoTxt.textContent = `${this.sim.ammo} / ${this.sim.maxAmmo}`;
    this.elAmmoBar.style.width = `${ammoPct}%`;

    const hullPct = Math.round(this.sim.getHullHealthRatio() * 100);
    this.elHullBar.style.width = `${hullPct}%`;
    this.elHullBar.className = `bar-fill ${hullPct < 35 ? 'red' : hullPct < 65 ? 'amber' : 'green'}`;
    const hullTxt = this.root.querySelector('#hud-hull-txt');
    if (hullTxt) hullTxt.textContent = `${hullPct}%`;

    // Live vertical throttle meter & schematic SVG Attitude/Horizon Dial
    const thrPct = Math.round(this.sim.throttle * 100);
    const fuelDryWithThrottle = this.sim.fuel <= 0 && this.sim.throttle > 0.01;
    this.elThrottleFill.style.height = `${thrPct}%`;
    this.elThrottleFill.style.opacity = fuelDryWithThrottle ? '0.28' : '1';
    this.elThrottlePct.textContent = fuelDryWithThrottle ? 'DRY' : `${thrPct}%`;
    this.updateAttitudeDial();

    if (this.sim.thermalStress > 1) {
      this.elThermalWrap.style.display = 'flex';
      this.elThermalBar.style.width = `${Math.min(100, this.sim.thermalStress)}%`;
      const tTxt = this.root.querySelector('#hud-thermal-txt');
      if (tTxt) {
        tTxt.textContent = this.sim.thermalAutoBraking
          ? `${Math.round(this.sim.thermalStress)}% · BRAKING`
          : `${Math.round(this.sim.thermalStress)}%`;
      }
    } else {
      this.elThermalWrap.style.display = 'none';
    }

    const acc = getAccessibility(this.state);
    const simple = this.guidedFlightMode || acc.simpleHud;
    const clampCap = this.sim.getTotalMagClampCapacity();
    const clampedMass = this.sim.clampedObjects.reduce((s, c) => s + c.mass, 0);
    const totalSalvageEst = Math.round(this.sim.dustSalvageValue + this.sim.winchSalvageValue);

    if (simple) {
      this.elHaul.innerHTML = `
        <span class="k">Salvage Collected</span>
        <span class="v val-amber">${this.sim.dustCaptured + this.sim.microCaptured + this.sim.smallCaptured} pcs (~$${totalSalvageEst})</span>
        ${
          clampCap > 0
            ? `<span class="k">Clamped Relics</span><span class="v val-violet">${this.sim.clampedObjects.length} / ${clampCap}</span>`
            : ''
        }
        <span class="k">Live Bounties</span>
        <span class="v val-green">+$${Math.round(this.sim.liveBountyEarned)}</span>
      `;
    } else {
      this.elHaul.innerHTML = `
        <span class="k">Dust Swept (Cork/Gel)</span>
        <span class="v val-amber">${this.sim.dustCaptured} gr (~$${Math.round(this.sim.dustSalvageValue)})</span>
        <span class="k">Active Capture Span</span>
        <span class="v val-cyan">${this.sim.effectiveCaptureSpan.toFixed(1)} m</span>
        ${
          clampCap > 0
            ? `<span class="k">Mag-Locked Cargo</span><span class="v val-violet">${this.sim.clampedObjects.length} / ${clampCap} (+${Math.round(clampedMass)} kg)</span>`
            : ''
        }
        <span class="k">Fragments / Winch</span>
        <span class="v val-amber">${this.sim.microCaptured + this.sim.smallCaptured} pcs${this.sim.winchSecuredCount > 0 ? ` (${this.sim.winchSecuredCount} secured)` : ''}</span>
        <span class="k">Vaporized / Ejected</span>
        <span class="v val-green">${this.sim.debrisVaporized} / ${this.sim.debrisEjected}</span>
        <span class="k">Live Bounties</span>
        <span class="v val-green">+$${Math.round(this.sim.liveBountyEarned)}</span>
        <span class="k">Guideline Offset</span>
        <span class="v ${this.sim.guidelineOffsetMeters > 60 ? 'val-amber' : 'val-cyan'}">${Math.round(this.sim.guidelineOffsetMeters)} m</span>
      `;
    }

    // Dynamic Auto-Grab button whenever a Cable Harpoon or Magnetic Tractor is mounted
    if (this.sim.hasGrabberMounted() && !this.guidedFlightMode) {
      this.elAutoGrabBtn.style.display = 'inline-flex';
      this.elAutoGrabBtn.innerHTML = `${UI_ICONS.grapple}<span>Auto-Grab: ${this.sim.autoGrabEnabled ? 'ON' : 'OFF'} [U]</span>`;
      this.elAutoGrabBtn.className = `btn ${this.sim.autoGrabEnabled ? 'primary' : ''}`;
    } else {
      this.elAutoGrabBtn.style.display = 'none';
    }

    // Show Clamp & Drag-Sail controls dynamically when installed
    if (clampCap > 0) {
      this.elClampBtn.style.display = 'inline-block';
      this.elClampBtn.textContent = `Release Clamps (${this.sim.clampedObjects.length}/${clampCap}) [J]`;
      this.elClampBtn.disabled = this.sim.clampedObjects.length === 0;
    } else {
      this.elClampBtn.style.display = 'none';
    }
    if (this.sim.maxDragSailCharges > 0) {
      this.elSailBtn.style.display = 'inline-block';
      this.elSailBtn.textContent = `Drag-Sail (${this.sim.dragSailCharges}) [V]`;
      this.elSailBtn.disabled = this.sim.dragSailCharges <= 0;
    } else {
      this.elSailBtn.style.display = 'none';
    }
    if (this.sim.maxNetCharges > 0) {
      this.elNetBtn.style.display = 'inline-block';
      this.elNetBtn.disabled = this.sim.netCharges <= 0;
    } else {
      this.elNetBtn.style.display = 'none';
    }

    if (this.sim.predictedLandingZone) {
      this.elPredZone.textContent = this.sim.predictedLandingZone.name;
      this.elPredZone.style.color = this.sim.predictedLandingZone.color;
    } else {
      this.elPredZone.textContent = 'STABLE ORBIT';
      this.elPredZone.style.color = '#38d9f5';
    }

    this.elFeed.innerHTML = this.guidedFlightMode
      ? ''
      : this.sim.toasts
          .map((t) => `<div class="feed-toast ${t.tone}">${t.text}</div>`)
          .join('');

    if (this.guidedFlightMode) {
      if (this.sim.launched && this.state.tutorialStep === 'flight_ignite') {
        this.state.tutorialStep = 'flight_watch';
      }
      const phaseKey = !this.sim.launched ? 'pad' : this.sim.guidancePhase;
      if (phaseKey !== this.lastTutorialFlightKey) {
        this.lastTutorialFlightKey = phaseKey;
        let badge = 'FIRST FLIGHT · AUTOPILOT ARMED';
        let badgeCls = 'cyan';
        let title = 'Ready on Pad — Click Auto-Launch!';
        let body =
          'Your free Cork-Dart is pre-programmed for Very Low Earth Orbit (VLEO). Click the green <strong>Auto-Launch [G]</strong> button below and let Autopilot fly your first orbit automatically.';
        if (phaseKey === 'ascent') {
          badge = 'PHASE 1/3 · ASCENT';
          badgeCls = 'green';
          title = 'Liftoff! Climbing Into Orbit';
          body =
            'Autopilot is pitching cleanly into Very Low Earth Orbit (VLEO). Sit back and watch, or click <strong>Warp</strong> to speed up the ascent.';
        } else if (phaseKey === 'cruise') {
          badge = 'PHASE 2/3 · ORBITAL SWEEP';
          badgeCls = 'green';
          title = 'Sweeping Micro-Dust in VLEO';
          body =
            'Gleaming &lt;1 cm dust grains are sticking to your cork nose! Watch your haul climb bottom-left — Autopilot will fire the return burn automatically.';
        } else if (phaseKey === 'deorbit' || phaseKey === 'landing') {
          badge = 'PHASE 3/3 · RETURN & LANDING';
          badgeCls = 'amber';
          title = 'Coming Home Under Parachute';
          body =
            'Retrograde burn underway — your parachute will pop automatically for a gentle touchdown back at Home Spaceport.';
        } else if (phaseKey === 'override' || phaseKey === 'manual') {
          badge = 'MANUAL CONTROL';
          badgeCls = 'amber';
          title = 'You Have the Stick!';
          body =
            'Press <strong>[G]</strong> anytime to hand steering back to Autopilot, or fly manually with <strong>W / S / A / D</strong>.';
        }
        this.elTutorialFlightCard.innerHTML = `
          <div class="tutorial-card compact">
            <div class="tutorial-card-top">
              <span class="badge ${badgeCls}">${badge}</span>
              <button class="btn" id="tut-flight-skip" style="padding:2px 7px;font-size:10px;">Skip Guide</button>
            </div>
            <div class="tutorial-card-title">${title}</div>
            <div class="tutorial-card-body">${body}</div>
          </div>
        `;
        this.elTutorialFlightCard.querySelector('#tut-flight-skip')?.addEventListener('click', () => {
          this.revealFullHud();
          this.callbacks.onSkipTutorial?.();
        });
      }
    }

    // Live Conjunction Alert Banner
    const conj = this.sim.activeConjunction;
    if (conj) {
      this.elConjunctionBanner.style.display = 'flex';
      this.elConjunctionBanner.innerHTML = `
        <span class="conj-dot"></span>
        <span><strong>CONJUNCTION IN ${Math.max(1, Math.ceil(conj.timeRemainingSec))}s</strong> · Deflect, Sail-Tag, or Capture a Converging Derelict (+$320)</span>
      `;
    } else {
      this.elConjunctionBanner.style.display = 'none';
    }

    // Live Airborne Autonomous Fleet Pill
    const activeAuto = this.sim.autoCrafts.filter((ac) => !ac.destroyed && ac.phase !== 'landed');
    if (activeAuto.length > 0) {
      this.elFleetPill.style.display = 'flex';
      this.elFleetPill.innerHTML = `
        <span class="fleet-dot"></span>
        <span>FLEET: ${activeAuto.map((ac) => `<strong>${escapeHtml(ac.callsign)}</strong> (${escapeHtml(ac.blueprint.name)} · ${ac.phase.toUpperCase()})`).join(' · ')}</span>
      `;
    } else {
      this.elFleetPill.style.display = 'none';
    }

    // Visual Audio Cues / Sound Captions when enabled
    if (acc.visualAudioCues && this.sim.audioCues.length > 0) {
      this.elAudioCues.innerHTML = this.sim.audioCues
        .map((c) => `<div class="audio-cue-pill ${c.tone}"><span>🔊 ${c.icon}</span><span>${escapeHtml(c.text)}</span></div>`)
        .join('');
    } else {
      this.elAudioCues.innerHTML = '';
    }

    // Pause & Slow-Mo HUD controls state
    this.elPauseBtn.className = `btn ${this.sim.paused ? 'amber' : ''}`;
    this.elPauseBtn.textContent = this.sim.paused ? '▶ Resume [Space]' : '⏸ Pause [Space]';
    this.elSlowBtn.className = `btn ${this.sim.slowModeActive ? 'primary' : ''}`;
    this.elSlowBtn.textContent = this.sim.slowModeActive ? '⏱ 0.25× ON' : '⏱ 0.25×';
    if (this.sim.paused) {
      this.elWarpVal.textContent = '0x';
      this.elWarpBtn.className = 'btn';
    } else if (this.sim.slowModeActive) {
      this.elWarpVal.textContent = '0.25x';
      this.elWarpBtn.className = 'btn primary';
    } else if (this.sim.autoSlowRemainingSec > 0) {
      this.elWarpVal.textContent = '0.5x';
      this.elWarpBtn.className = 'btn primary';
    } else {
      this.elWarpVal.textContent = `${this.sim.timeWarp}x`;
      this.elWarpBtn.className = `btn ${this.sim.timeWarp > 1 ? 'amber' : ''}`;
    }

    // Target Lock button label
    const locked = this.sim.getLockedTargetDebris();
    this.elTargetBtn.className = `btn ${locked ? 'amber' : ''}`;
    this.elTargetBtn.innerHTML = `${UI_ICONS.target}<span>${locked ? (locked.catalog?.catalogId ?? 'LOCKED') : 'Target [T]'}</span>`;

    // Update Guidance, SAS & Auto-PD buttons with crisp schematic icons
    this.elAutoLaunchBanner.style.display = this.sim.launched ? 'none' : 'block';
    this.elGuidanceBtn.innerHTML = `${UI_ICONS.autopilot}<span>Guide: ${this.sim.guidanceEnabled ? 'ON' : 'OFF'} [G]</span>`;
    this.elGuidanceBtn.className = `btn ${this.sim.guidanceEnabled ? 'primary' : ''}`;
    this.elSasBtn.innerHTML = `${UI_ICONS.rotate}<span>SAS: ${this.sim.sasEnabled ? 'ON' : 'OFF'} [F]</span>`;
    this.elSasBtn.className = `btn ${this.sim.sasEnabled ? 'primary' : ''}`;
    this.elPdBtn.innerHTML = `${UI_ICONS.shield}<span>Auto-PD: ${this.sim.autoDefenseEnabled ? 'ON' : 'OFF'} [C]</span>`;
    this.elPdBtn.className = `btn ${this.sim.autoDefenseEnabled ? 'primary' : ''}`;
    if (clampCap > 0) {
      this.elClampBtn.innerHTML = `${UI_ICONS.clamp}<span>Clamps (${this.sim.clampedObjects.length}/${clampCap}) [J]</span>`;
    }
    if (this.sim.maxDragSailCharges > 0) {
      this.elSailBtn.innerHTML = `${UI_ICONS.sail}<span>Sail (${this.sim.dragSailCharges}) [V]</span>`;
    }
    if (this.sim.maxNetCharges > 0) {
      this.elNetBtn.innerHTML = `${UI_ICONS.net}<span>Net (${this.sim.netCharges}) [N]</span>`;
    }

    const phaseLabels: Record<typeof this.sim.guidancePhase, { text: string; cls: string }> = {
      pad: { text: 'ARMED', cls: 'cyan' },
      ascent: { text: 'AUTO · ASCENT', cls: 'green' },
      cruise: { text: 'AUTO · CRUISE', cls: 'green' },
      deorbit: { text: 'AUTO · DE-ORBIT', cls: 'amber' },
      landing: { text: 'AUTO · LANDING', cls: 'green' },
      override: { text: 'MANUAL OVERRIDE', cls: 'amber' },
      manual: { text: 'FULL MANUAL', cls: 'cyan' },
    };
    const pl = phaseLabels[this.sim.guidancePhase];
    this.elGuidanceBadge.textContent = pl.text;
    this.elGuidanceBadge.className = `badge ${pl.cls}`;
  }

  private updateAttitudeDial(): void {
    const pos = this.sim.getCraftWorldPos();
    const vel = this.sim.getCraftWorldVel();
    const r = Math.max(1, Math.hypot(pos.x, pos.y));
    const ux = pos.x / r;
    const uy = pos.y / r;
    // Local zenith (up away from planet) angle in standard physics coords (nose=0 is +Y)
    const upAngle = Math.atan2(-ux, uy);
    const craftAngle = this.sim.craftBody.getAngle();
    // Relative nose angle from local UP (positive = clockwise right on dial)
    const relNoseDeg = (-(craftAngle - upAngle) * 180) / Math.PI;

    const pal = getColorblindPalette(getAccessibility(this.state).colorblindMode);
    const spd = Math.hypot(vel.x, vel.y);
    let proMarker = '';
    let retMarker = '';
    if (spd > 6) {
      const proAngle = Math.atan2(-vel.x, vel.y);
      const relProRad = -(proAngle - upAngle);
      const px = 37 + Math.sin(relProRad) * 26;
      const py = 37 - Math.cos(relProRad) * 26;
      const rx = 37 - Math.sin(relProRad) * 26;
      const ry = 37 + Math.cos(relProRad) * 26;
      proMarker = `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.4" fill="${pal.good}" stroke="#06131c" stroke-width="1"/>`;
      retMarker = `<circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="3.2" fill="${pal.warn}" stroke="#06131c" stroke-width="1"/>`;
    }

    this.elAttitudeSvg.innerHTML = `
      <svg viewBox="0 0 74 74" width="72" height="72">
        <!-- Sky / Ground horizon reference -->
        <path d="M5,37 A32,32 0 0,0 69,37 Z" fill="rgba(43,124,196,0.22)"/>
        <line x1="7" y1="37" x2="67" y2="37" stroke="#335c82" stroke-width="1.2" stroke-dasharray="3,2"/>
        <line x1="37" y1="6" x2="37" y2="14" stroke="${pal.cyan}" stroke-width="1.3"/>
        ${proMarker}
        ${retMarker}
        <!-- Craft nose pointer -->
        <g transform="translate(37,37) rotate(${relNoseDeg.toFixed(1)})">
          <polygon points="0,-22 6,10 0,5 -6,10" fill="rgba(56,217,245,0.28)" stroke="${pal.cyan}" stroke-width="1.6"/>
          <circle cx="0" cy="0" r="2.2" fill="#ffffff"/>
        </g>
      </svg>
    `;
  }

  private draw(): void {
    const ctx = this.ctx;
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    const acc = getAccessibility(this.state);
    const pal = getColorblindPalette(acc.colorblindMode);
    const ppm = this.pxPerMeter;
    const cam = this.getCameraCenterWorld();
    const shakeScale = acc.reducedMotion ? 0 : acc.screenShakeIntensity;
    const shakeAmp = this.sim.shakeIntensity > 0.02 ? this.sim.shakeIntensity * 7.5 * shakeScale : 0;
    const shakeX = shakeAmp > 0 ? Math.sin(this.animSec * 67) * shakeAmp : 0;
    const shakeY = shakeAmp > 0 ? Math.cos(this.animSec * 53) * shakeAmp : 0;
    const hw = w * 0.5 + shakeX;
    const hh = h * 0.5 + shakeY;

    const toSX = (wx: number) => hw + (wx - cam.x) * ppm;
    const toSY = (wy: number) => hh - (wy - cam.y) * ppm;

    const cfg = this.sim.scaleCfg;
    const craftPos = this.sim.getCraftWorldPos();
    const craftVel = this.sim.getCraftWorldVel();
    const craftAngle = this.sim.craftBody.getAngle();

    // 0. Subtle Space Backdrop (nebula washes, parallax starfield & atmospheric sky veil)
    drawSpaceBackdrop(ctx, {
      width: w,
      height: h,
      camX: cam.x,
      camY: cam.y,
      timeSec: this.animSec,
      altitude: this.sim.currentAltitude,
      atmosphereHeight: cfg.atmosphereHeight,
    });

    // 0b. Far-outskirts Moon Easter Egg (quiet, unlabeled, barely peeks in at max zoom-out or deep beyond GEO)
    const moon = getMoonWorldPos(cfg);
    drawOutskirtsMoon(ctx, toSX(moon.x), toSY(moon.y), moon.radius * ppm, w, h);

    // 1. Subtle schematic spatial coordinate grid in zoomed-in flight
    if (ppm > 3.5) {
      const gridStep = ppm > 12 ? 10 : 25;
      const startX = Math.floor((cam.x - hw / ppm) / gridStep) * gridStep;
      const endX = cam.x + hw / ppm + gridStep;
      const startY = Math.floor((cam.y - hh / ppm) / gridStep) * gridStep;
      const endY = cam.y + hh / ppm + gridStep;
      ctx.strokeStyle = 'rgba(56, 217, 245, 0.048)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = startX; gx <= endX; gx += gridStep) {
        const sx = toSX(gx);
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
      }
      for (let gy = startY; gy <= endY; gy += gridStep) {
        const sy = toSY(gy);
        ctx.moveTo(0, sy);
        ctx.lineTo(w, sy);
      }
      ctx.stroke();
    }

    // 2. Planet & Orbital Shells (rendered safely at any zoom level!)
    const pCenterSX = toSX(0);
    const pCenterSY = toSY(0);
    const planetRadPx = cfg.planetRadius * ppm;

    // Orbital shell rings (respecting active Colorblind / High-Contrast palette!)
    for (let sIdx = 0; sIdx < cfg.shells.length; sIdx++) {
      const s = cfg.shells[sIdx];
      const rMid = (cfg.planetRadius + s.targetAlt) * ppm;
      const bandW = (s.maxAlt - s.minAlt) * ppm;
      if (rMid > 300_000 && ppm > 2) continue; // avoid canvas huge-arc precision artifacts at Earth scale close-up
      ctx.beginPath();
      ctx.arc(pCenterSX, pCenterSY, rMid, 0, Math.PI * 2);
      ctx.strokeStyle =
        acc.colorblindMode === 'none' ? s.color : pal.shellColors[sIdx % pal.shellColors.length];
      ctx.globalAlpha = acc.colorblindMode === 'high_contrast' ? 0.14 : 0.08;
      ctx.lineWidth = Math.max(1.5, bandW);
      ctx.stroke();
      ctx.globalAlpha = acc.colorblindMode === 'high_contrast' ? 0.5 : 0.28;
      ctx.lineWidth = acc.colorblindMode === 'high_contrast' ? 1.6 : 1;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Textured Planet Surface, Biomes (Spaceport, City, Mountains, Plains, Ocean) & Atmosphere
    drawPlanetWorld(ctx, {
      width: w,
      height: h,
      planetCenterSX: pCenterSX,
      planetCenterSY: pCenterSY,
      planetRadPx,
      planetRadiusM: cfg.planetRadius,
      atmosphereHeightM: cfg.atmosphereHeight,
      ppm,
      timeSec: this.animSec,
      camX: cam.x,
      camY: cam.y,
      craftPos,
      altitude: this.sim.currentAltitude,
      launchSites: this.state.launchSites,
      isMapView: this.camMode === 'map',
    });

    // 3. Flightplan Guideline Spline (dashed cyan)
    const wps = this.sim.planEstimate.waypoints;
    if (wps.length > 1) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < wps.length; i++) {
        const sx = toSX(wps[i].x);
        const sy = toSY(wps[i].y);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = 'rgba(56, 217, 245, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 4. Live Predicted Trajectory Arc
    if (this.sim.predictedArc.length > 1) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < this.sim.predictedArc.length; i++) {
        const p = this.sim.predictedArc[i];
        const sx = toSX(p.x);
        const sy = toSY(p.y);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      const hitsChosen =
        this.sim.predictedLandingZone &&
        this.sim.predictedLandingZone.id === this.sim.flightPlan.landingZoneId;
      ctx.strokeStyle = hitsChosen
        ? pal.good
        : this.sim.predictedLandingZone
          ? pal.warn
          : pal.cyan;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = acc.colorblindMode === 'high_contrast' ? 2.4 : 1.8;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // 5. Chosen Landing Target Crosshair
    const landR = cfg.planetRadius;
    const landX = landR * Math.sin(this.sim.flightPlan.landingAngle);
    const landY = landR * Math.cos(this.sim.flightPlan.landingAngle);
    const lSX = toSX(landX);
    const lSY = toSY(landY);
    if (lSX > -40 && lSX < w + 40 && lSY > -40 && lSY < h + 40) {
      ctx.strokeStyle = pal.good;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(lSX, lSY, 9, 0, Math.PI * 2);
      ctx.moveTo(lSX - 13, lSY);
      ctx.lineTo(lSX + 13, lSY);
      ctx.moveTo(lSX, lSY - 13);
      ctx.lineTo(lSX, lSY + 13);
      ctx.stroke();
    }

    // 6. Ambient Orbital Micro-Dust Particulate Field (<1cm flecks with delicate solar glimmer/sparkle!)
    drawGlimmeringOrbitalDust(ctx, {
      width: w,
      height: h,
      camX: cam.x,
      camY: cam.y,
      ppm,
      timeSec: this.animSec,
      currentDustDensity: this.sim.currentDustDensity,
      currentSpeed: this.sim.currentSpeed,
      craftVel,
      toSX,
      toSY,
    });

    // 6b. Orbital Debris (sparkling micro/small shards, beveled medium plates, ~80k cataloged objects, and PLY-#### wrecks!)
    // Use craft-relative vectors ONLY when zoomed into the local craft neighborhood (where planet curvature is flat);
    // when zoomed out (via mouse wheel OR Map mode) or far around the globe, follow true orbital velocity tangents!
    const canUseLocalRelative = ppm >= 3.5 && this.sim.launched;
    for (const d of this.sim.debris) {
      if (d.removed) continue;
      const sx = toSX(d.x);
      const sy = toSY(d.y);
      if (sx < -60 || sx > w + 60 || sy < -60 || sy > h + 60) continue;

      const distToCraft = Math.hypot(d.x - craftPos.x, d.y - craftPos.y);
      const useLocalRel = canUseLocalRelative && distToCraft < 280;
      let trailVx: number;
      let trailVy: number;
      let colorSpeedOverride: number | undefined;

      if (useLocalRel) {
        trailVx = d.vx - craftVel.x;
        trailVy = d.vy - craftVel.y;
      } else {
        // True orbital velocity direction (always tangent to the object's actual orbit!)
        trailVx = d.vx;
        trailVy = d.vy;
        // Color/length by speed deviation from a calm prograde circular orbit at this altitude
        // (calm prograde flows softly in cyan; retrograde/cross-orbit hazards streak long & crimson!)
        const dr = Math.max(1, Math.hypot(d.x, d.y));
        const vCirc = Math.sqrt(this.sim.mu / dr);
        const tx = d.y / dr;
        const ty = -d.x / dr;
        const excessSpeed = Math.hypot(d.vx - tx * vCirc, d.vy - ty * vCirc);
        colorSpeedOverride = Math.max(10, excessSpeed);
      }

      if (d.catalog) {
        drawSpeedMotionTrail(
          ctx,
          sx,
          sy,
          trailVx,
          trailVy,
          ppm,
          d.ejectedCreditGiven,
          ppm < 3.5 ? 0.6 : 0.9,
          colorSpeedOverride
        );
        const sizePx = Math.max(7, d.radius * 2 * ppm);
        const isCurated = d.catalog.origin === 'historical' || d.catalog.origin === 'comical';
        const relicDetailPpm = isCurated ? 3.5 / this.sim.passives.radarRelicRangeMul : 3.5;
        if (ppm > relicDetailPpm) {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(-d.angle);
          const spr = getDebrisSprite(d.catalog.shape);
          if (spr) {
            ctx.drawImage(spr, -sizePx * 0.5, -sizePx * 0.5, sizePx, sizePx);
          } else {
            ctx.strokeStyle = d.color;
            ctx.strokeRect(-sizePx * 0.5, -sizePx * 0.5, sizePx, sizePx);
          }
          ctx.restore();
          // Crisp sunlit specular metallic glint when tumbling on the day hemisphere!
          const daylight = getDaylightFactorAtWorldPos(d.x, d.y);
          const glint = daylight * Math.pow(Math.max(0, Math.cos(d.angle * 2 + 0.7)), 10);
          if (glint > 0.25 && ppm > 5) {
            const gArm = Math.min(14, sizePx * 0.52) * glint;
            const gx = sx - sizePx * 0.16;
            const gy = sy - sizePx * 0.16;
            ctx.save();
            ctx.strokeStyle = `rgba(255, 250, 232, ${(0.85 * glint).toFixed(3)})`;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(gx - gArm, gy);
            ctx.lineTo(gx + gArm, gy);
            ctx.moveTo(gx, gy - gArm);
            ctx.lineTo(gx, gy + gArm);
            ctx.stroke();
            ctx.restore();
          }
          // Catalog ID tag (highlight curated Museum-worthy historical & comical artifacts with ★!)
          ctx.font = isCurated ? 'bold 10px "Cascadia Code", monospace' : '10px "Cascadia Code", monospace';
          ctx.fillStyle =
            d.tier === 'player'
              ? '#ff5c6c'
              : d.catalog.origin === 'comical'
                ? '#ff9de2'
                : d.catalog.origin === 'historical'
                  ? '#f5d073'
                  : '#c8b2ff';
          ctx.fillText(`${isCurated ? '★ ' : ''}${d.catalog.catalogId}`, sx + sizePx * 0.5 + 4, sy - 2);
          if (ppm > 10 / this.sim.passives.radarRelicRangeMul) {
            ctx.fillStyle = isCurated ? '#cde4f7' : '#7f9db8';
            ctx.fillText(isCurated ? d.catalog.name : d.catalog.category, sx + sizePx * 0.5 + 4, sy + 9);
          }
          // Hazardous & Multi-Behavior Derelict visual rings + tactical hints!
          if (d.hazardBehavior === 'volatile_tank') {
            const hzR = Math.max(12, sizePx * 0.76);
            const pulse = 0.5 + 0.5 * Math.sin(this.animSec * 7.5);
            ctx.save();
            ctx.strokeStyle = `rgba(255, 160, 56, ${(0.55 + pulse * 0.4).toFixed(2)})`;
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 3]);
            ctx.beginPath();
            ctx.arc(sx, sy, hzR, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = 'bold 9px "Cascadia Code", monospace';
            ctx.fillStyle = '#ffb045';
            ctx.fillText('☣ VOLATILE · NO LASER/GUN', sx + sizePx * 0.5 + 4, sy + 20);
            ctx.restore();
          } else if (d.hazardBehavior === 'high_spin' && !d.netted && Math.abs(d.omega) > 1.8) {
            const spR = Math.max(13, sizePx * 0.8);
            const rotA = this.animSec * Math.sign(d.omega) * 5.2;
            ctx.save();
            ctx.strokeStyle = 'rgba(255, 133, 162, 0.88)';
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(sx, sy, spR, rotA, rotA + Math.PI * 0.65);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(sx, sy, spR, rotA + Math.PI, rotA + Math.PI * 1.65);
            ctx.stroke();
            ctx.font = 'bold 9px "Cascadia Code", monospace';
            ctx.fillStyle = '#ff85a2';
            ctx.fillText('⟳ HIGH-SPIN · NET [N]', sx + sizePx * 0.5 + 4, sy + 20);
            ctx.restore();
          } else if (d.hazardBehavior === 'multi_module') {
            const mmR = Math.max(13, sizePx * 0.78);
            ctx.save();
            ctx.strokeStyle = 'rgba(245, 208, 115, 0.72)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(sx, sy - mmR);
            ctx.lineTo(sx + mmR, sy);
            ctx.lineTo(sx, sy + mmR);
            ctx.lineTo(sx - mmR, sy);
            ctx.closePath();
            ctx.stroke();
            ctx.font = 'bold 9px "Cascadia Code", monospace';
            ctx.fillStyle = '#f5d073';
            ctx.fillText('❖ MULTI-MODULE · 1.8×', sx + sizePx * 0.5 + 4, sy + 20);
            ctx.restore();
          }
          // Weighted Kevlar Capture Net overlay (spin-arrested & tethered for clean recovery!)
          if (d.netted) {
            const netR = Math.max(12, sizePx * 0.78);
            ctx.save();
            ctx.translate(sx, sy);
            ctx.fillStyle = 'rgba(60, 227, 150, 0.14)';
            ctx.strokeStyle = '#3ce396';
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.arc(0, 0, netR, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            // Crisscross Kevlar diamond mesh
            ctx.strokeStyle = 'rgba(130, 250, 195, 0.65)';
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(-netR * 0.7, -netR * 0.7);
            ctx.lineTo(netR * 0.7, netR * 0.7);
            ctx.moveTo(netR * 0.7, -netR * 0.7);
            ctx.lineTo(-netR * 0.7, netR * 0.7);
            ctx.moveTo(-netR, 0);
            ctx.lineTo(netR, 0);
            ctx.moveTo(0, -netR);
            ctx.lineTo(0, netR);
            ctx.stroke();
            // Four amber corner tether weights
            ctx.fillStyle = '#f5b942';
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2 + Math.PI / 4;
              ctx.beginPath();
              ctx.arc(Math.cos(a) * netR, Math.sin(a) * netR, 2.3, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          } else if (this.sim.netCharges > 0 && distToCraft <= 48 && !d.dragSailDeployed) {
            ctx.save();
            ctx.strokeStyle = 'rgba(60, 227, 150, 0.72)';
            ctx.setLineDash([4, 3]);
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.arc(sx, sy, sizePx * 0.65 + 9, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = '9.5px "Cascadia Code", monospace';
            ctx.fillStyle = '#3ce396';
            ctx.fillText('[N] NET', sx - 20, sy + sizePx * 0.65 + 19);
            ctx.restore();
          }
          // Deployed orange kite Drag-Sail schematic overlay
          if (d.dragSailDeployed) {
            const sailR = Math.max(14, sizePx * 1.15);
            ctx.save();
            ctx.translate(sx, sy);
            ctx.fillStyle = 'rgba(255, 155, 106, 0.24)';
            ctx.strokeStyle = '#ff9b6a';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(0, -sailR);
            ctx.lineTo(sailR, 0);
            ctx.lineTo(0, sailR);
            ctx.lineTo(-sailR, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          } else if (this.sim.dragSailCharges > 0) {
            // Intuitive proximity cue when a derelict is within [V] Drag-Sail range (42m)
            if (distToCraft <= 42) {
              ctx.save();
              ctx.strokeStyle = 'rgba(255, 155, 106, 0.72)';
              ctx.setLineDash([4, 3]);
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.arc(sx, sy, sizePx * 0.65 + 6, 0, Math.PI * 2);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.font = '9.5px "Cascadia Code", monospace';
              ctx.fillStyle = '#ff9b6a';
              ctx.fillText('[V] TAG SAIL', sx - 28, sy - sizePx * 0.65 - 9);
              ctx.restore();
            }
          }
        } else {
          drawTrackedMapObjectIcon(ctx, sx, sy, d.tier === 'player', Boolean(d.dragSailDeployed));
        }
      } else {
        const rPx = Math.max(d.tier === 'micro' ? 1.5 : 2.3, d.radius * ppm);
        drawSparklingMovingDebris(ctx, {
          sx,
          sy,
          rPx,
          tier: d.tier === 'medium' ? 'medium' : d.tier === 'small' ? 'small' : 'micro',
          id: d.id,
          angle: d.angle,
          relVx: trailVx,
          relVy: trailVy,
          colorSpeedOverride,
          ppm,
          timeSec: this.animSec,
          color: d.color,
          ejected: d.ejectedCreditGiven,
        });
        if (d.netted && ppm > 3.5) {
          const netR = Math.max(9, rPx * 1.55);
          ctx.save();
          ctx.translate(sx, sy);
          ctx.fillStyle = 'rgba(60, 227, 150, 0.14)';
          ctx.strokeStyle = '#3ce396';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, netR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // 6c. Concurrent Autonomous Fleet Craft (actual blueprinted ships, clearly marked so they can be avoided!)
    this.drawAutonomousCrafts(ctx, w, h, ppm, craftPos, craftVel, toSX, toSY);

    // 6d. Live Conjunction Alert Corridor & Predicted Collision Reticle
    this.drawConjunctionOverlay(ctx, w, h, toSX, toSY);

    // 6e. Locked Rendezvous Target Reticle & Off-Screen Guidance Chevron
    this.drawTargetLockOverlay(ctx, w, h, ppm, craftPos, craftVel, toSX, toSY);

    // 7. Kinetic Cannon Pellets
    ctx.fillStyle = '#ffdf7a';
    for (const b of this.sim.bullets) {
      const bp = b.body.getPosition();
      const bx = toSX(this.sim.originX + bp.x);
      const by = toSY(this.sim.originY + bp.y);
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(2.2, 0.16 * ppm), 0, Math.PI * 2);
      ctx.fill();
    }

    // 8. Sparks & Thruster Particles
    for (const sp of this.sim.sparks) {
      const alpha = Math.max(0, sp.life / sp.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(toSX(sp.x), toSY(sp.y), sp.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 9. Player Craft (Exact Schematic Parts, Trusses, Hatched Panels & Embedded Cork Flecks!)
    const craftSX = toSX(craftPos.x);
    const craftSY = toSY(craftPos.y);

    if (ppm > 2.2) {
      // Magnetic Tractor Beam schematic rendering (RMB / E drag)
      if (this.sim.tractorBeamActive && this.sim.tractorMountWorld) {
        const mSX = toSX(this.sim.tractorMountWorld.x);
        const mSY = toSY(this.sim.tractorMountWorld.y);

        ctx.save();
        if (this.sim.tractorTarget && !this.sim.tractorTarget.removed) {
          const tSX = toSX(this.sim.tractorTarget.x);
          const tSY = toSY(this.sim.tractorTarget.y);

          // Cone beam from magnet mount to grabbed debris
          const dx = tSX - mSX;
          const dy = tSY - mSY;
          const len = Math.max(1, Math.hypot(dx, dy));
          const nx = -dy / len;
          const ny = dx / len;
          const endHalfW = Math.max(8, this.sim.tractorTarget.radius * ppm * 1.45);

          ctx.fillStyle = 'rgba(177, 145, 255, 0.14)';
          ctx.beginPath();
          ctx.moveTo(mSX, mSY);
          ctx.lineTo(tSX + nx * endHalfW, tSY + ny * endHalfW);
          ctx.lineTo(tSX - nx * endHalfW, tSY - ny * endHalfW);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#b191ff';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(mSX, mSY);
          ctx.lineTo(tSX, tSY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Pulsing tractor rings along beam
          const phase = (performance.now() * 0.004) % 1;
          for (let k = 0; k < 3; k++) {
            const u = (k / 3 + phase) % 1;
            const rx = mSX + dx * u;
            const ry = mSY + dy * u;
            const ringR = 4 + u * endHalfW * 0.85;
            ctx.strokeStyle = `rgba(56, 217, 245, ${0.7 - u * 0.45})`;
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            ctx.arc(rx, ry, ringR, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Target lock reticle + drag handle leash (cursor for manual, AUTO-GRAB tag when assisted!)
          ctx.strokeStyle = pal.cyan;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(tSX, tSY, Math.max(10, this.sim.tractorTarget.radius * ppm + 6), 0, Math.PI * 2);
          ctx.stroke();

          if (this.sim.tractorAutoActive) {
            ctx.font = 'bold 9.5px "Cascadia Code", monospace';
            ctx.fillStyle = pal.good;
            ctx.fillText('AUTO-GRAB', (mSX + tSX) * 0.5 - 26, (mSY + tSY) * 0.5 - 8);
          } else {
            ctx.strokeStyle = pal.good;
            ctx.globalAlpha = 0.7;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(tSX, tSY);
            ctx.lineTo(this.mouseScreenX, this.mouseScreenY);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.globalAlpha = 1;
          }
        } else {
          // Scanning beam toward cursor while searching for lock
          const dx = this.mouseScreenX - mSX;
          const dy = this.mouseScreenY - mSY;
          const dist = Math.hypot(dx, dy);
          const maxPx = 48 * ppm;
          const scale = dist > maxPx && dist > 1 ? maxPx / dist : 1;
          const ex = mSX + dx * scale;
          const ey = mSY + dy * scale;

          ctx.strokeStyle = 'rgba(177, 145, 255, 0.6)';
          ctx.setLineDash([5, 5]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(mSX, mSY);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.strokeStyle = 'rgba(177, 145, 255, 0.75)';
          ctx.beginPath();
          ctx.arc(ex, ey, Math.max(12, 14 * ppm * 0.35), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Mechanical Cable Harpoon / Tether Winch rendering (steel cable, tension glow & 3-prong claw!)
      if (this.sim.grappleState) {
        const g = this.sim.grappleState;
        const mSX = toSX(g.mountWorldX);
        const mSY = toSY(g.mountWorldY);
        const hSX = toSX(g.headX);
        const hSY = toSY(g.headY);
        const tension = Math.max(0, Math.min(1.2, g.tensionRatio));
        const cableColor =
          tension > 0.78 ? pal.bad : tension > 0.45 ? pal.warn : '#d2e4f7';

        ctx.save();
        // Steel tether line (slight slack wave when shooting/retracting, razor taut when pulling!)
        ctx.strokeStyle = cableColor;
        ctx.lineWidth = tension > 0.7 ? 2.4 : 1.8;
        ctx.beginPath();
        ctx.moveTo(mSX, mSY);
        if (g.phase === 'latched' && tension > 0.15) {
          ctx.lineTo(hSX, hSY);
        } else {
          const midX = (mSX + hSX) * 0.5;
          const midY = (mSY + hSY) * 0.5;
          const dx = hSX - mSX;
          const dy = hSY - mSY;
          const len = Math.max(1, Math.hypot(dx, dy));
          const sag = Math.sin(this.animSec * 22) * Math.min(8, len * 0.06);
          ctx.quadraticCurveTo(midX + (-dy / len) * sag, midY + (dx / len) * sag, hSX, hSY);
        }
        ctx.stroke();

        // Articulated 3-prong mechanical steel claw at harpoon tip
        const clawAng = Math.atan2(hSY - mSY, hSX - mSX);
        ctx.translate(hSX, hSY);
        ctx.rotate(clawAng);
        ctx.strokeStyle = g.phase === 'latched' ? '#7ce8ff' : '#e6f2ff';
        ctx.fillStyle = '#20364c';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Three grappling jaws
        const spread = g.phase === 'latched' ? 0.52 : 0.78;
        for (const sign of [-1, 0, 1]) {
          ctx.beginPath();
          ctx.moveTo(2, 0);
          ctx.lineTo(9, sign * 7 * spread);
          ctx.lineTo(6.5, sign * 9.5 * spread);
          ctx.stroke();
        }
        ctx.restore();

        // Tension & status callout near cable midpoint
        const midX = (mSX + hSX) * 0.5;
        const midY = (mSY + hSY) * 0.5 - 8;
        ctx.save();
        ctx.font = 'bold 9.5px "Cascadia Code", monospace';
        ctx.fillStyle = cableColor;
        const prefix = g.autoGrab ? 'AUTO · ' : '';
        const label =
          g.phase === 'latched'
            ? tension > 0.78
              ? `⚠ TENSION ${Math.round(tension * 100)}%`
              : `${prefix}REELING · ${Math.round(tension * 100)}%`
            : g.phase === 'shooting'
              ? `${prefix}HARPOON`
              : 'RETRACTING';
        ctx.fillText(label, midX - 28, midY);
        ctx.restore();
      }

      // Zero-Ammo Laser Ablation Beam rendering
      if (this.sim.laserBeam) {
        const lb = this.sim.laserBeam;
        const fSX = toSX(lb.fromX);
        const fSY = toSY(lb.fromY);
        const tSX = toSX(lb.toX);
        const tSY = toSY(lb.toY);
        ctx.save();
        // Outer violet optical halo
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.32)';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(fSX, fSY);
        ctx.lineTo(tSX, tSY);
        ctx.stroke();
        // Bright cyan-violet laser core
        ctx.strokeStyle = '#f0abfc';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(fSX, fSY);
        ctx.lineTo(tSX, tSY);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(fSX, fSY);
        ctx.lineTo(tSX, tSY);
        ctx.stroke();

        // Thermal ablation plasma flare on target contact!
        if (lb.hitting) {
          const pulse = 6 + Math.sin(this.animSec * 45) * 2.5;
          const grad = ctx.createRadialGradient(tSX, tSY, 1, tSX, tSY, pulse * 2.2);
          grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
          grad.addColorStop(0.4, 'rgba(232, 121, 249, 0.72)');
          grad.addColorStop(1, 'rgba(192, 132, 252, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(tSX, tSY, pulse * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Open parachute canopy drawn trailing opposite velocity!
      if (this.sim.chuteDeployed) {
        const spd = Math.hypot(craftVel.x, craftVel.y);
        const dirX = spd > 1 ? -craftVel.x / spd : craftPos.x / Math.hypot(craftPos.x, craftPos.y);
        const dirY = spd > 1 ? -craftVel.y / spd : craftPos.y / Math.hypot(craftPos.x, craftPos.y);
        const chuteDist = 5.5;
        const chSX = toSX(craftPos.x + dirX * chuteDist);
        const chSY = toSY(craftPos.y + dirY * chuteDist);
        const ang = Math.atan2(-(dirY), dirX);
        ctx.save();
        ctx.strokeStyle = 'rgba(60, 227, 150, 0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(craftSX, craftSY);
        ctx.lineTo(chSX, chSY);
        ctx.stroke();
        ctx.translate(chSX, chSY);
        ctx.rotate(ang + Math.PI / 2);
        ctx.fillStyle = 'rgba(60, 227, 150, 0.25)';
        ctx.strokeStyle = '#3ce396';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(12, 2.8 * ppm), Math.PI, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Draw composite craft in exact Box2D local meters!
      ctx.save();
      ctx.translate(craftSX, craftSY);
      ctx.rotate(-craftAngle);
      ctx.scale(ppm, -ppm);

      // Trusses first
      for (const f of this.sim.fixtures) {
        if (f.meta.broken || f.meta.kind !== 'truss' || !f.meta.a || !f.meta.b) continue;
        drawSchematicTruss(ctx, f.meta.a.x, f.meta.a.y, f.meta.b.x, f.meta.b.y);
      }

      // Custom Material Panels
      for (const f of this.sim.fixtures) {
        if (f.meta.broken || f.meta.kind !== 'panel' || !f.meta.a || !f.meta.b || !f.meta.material) continue;
        drawSchematicPanel(
          ctx,
          f.meta.a.x,
          f.meta.a.y,
          f.meta.b.x,
          f.meta.b.y,
          f.meta.thickness ?? 0.25,
          f.meta.material,
          1 - f.meta.hp / f.meta.maxHp
        );
      }

      // Rocket & Collector SVG Parts (with live in-flight cork abrasion pitting & thermal scorch marks!)
      const peakScorch = Math.max(0, Math.min(1, (this.sim.maxThermalStressReached - 26) / 68));
      const liveHeat = Math.max(0, Math.min(1, (this.sim.thermalStress - 24) / 70));
      for (const f of this.sim.fixtures) {
        if (f.meta.broken || f.meta.kind !== 'part' || !f.meta.defId) continue;
        const def = PARTS[f.meta.defId];
        if (!def) continue;
        const wearRatio = Math.max(0, Math.min(1, 1 - f.meta.hp / Math.max(1, f.meta.maxHp)));
        ctx.save();
        ctx.translate(f.meta.cx, f.meta.cy);
        ctx.rotate(f.meta.rotation);
        ctx.scale(1, -1);
        const spr = getPartSprite(def.id);
        if (spr) {
          ctx.drawImage(spr, -def.width * 0.5, -def.height * 0.5, def.width, def.height);
        }
        // Visible abrasion pitting & worn gouges on cork/aerogel capture blocks or damaged hull parts
        if (wearRatio > 0.14) {
          ctx.fillStyle =
            def.captureMaterial === 'cork'
              ? `rgba(28, 16, 8, ${(0.18 + wearRatio * 0.45).toFixed(2)})`
              : `rgba(14, 22, 34, ${(0.14 + wearRatio * 0.38).toFixed(2)})`;
          ctx.fillRect(-def.width * 0.46, -def.height * 0.44, def.width * 0.92, def.height * (0.28 + wearRatio * 0.35));
          // Deterministic wear gouges along the leading face
          const notches = Math.min(6, Math.max(2, Math.round(wearRatio * 6)));
          ctx.strokeStyle =
            wearRatio > 0.55 ? 'rgba(255, 138, 86, 0.72)' : 'rgba(18, 12, 8, 0.65)';
          ctx.lineWidth = 0.055;
          for (let k = 0; k < notches; k++) {
            const nx = ((k + 0.5) / notches - 0.5) * def.width * 0.76;
            const ny = -def.height * 0.35 + (k % 2) * def.height * 0.18;
            ctx.beginPath();
            ctx.moveTo(nx - 0.12, ny - 0.08);
            ctx.lineTo(nx + 0.11, ny + 0.1);
            ctx.stroke();
          }
        }
        // Persistent charred thermal scorch streaks on heat shields & leading nose modules
        if (peakScorch > 0.05 && (def.heatShieldFactor || def.category === 'pod' || def.captureMaterial)) {
          const sAlpha = (def.heatShieldFactor ? 0.55 : 0.32) * peakScorch;
          ctx.fillStyle = `rgba(14, 10, 10, ${sAlpha.toFixed(2)})`;
          ctx.fillRect(-def.width * 0.48, -def.height * 0.48, def.width * 0.96, def.height * 0.42);
          if (liveHeat > 0.08) {
            ctx.strokeStyle = `rgba(255, 148, 66, ${(liveHeat * 0.85).toFixed(2)})`;
            ctx.lineWidth = 0.08;
            ctx.strokeRect(-def.width * 0.47, -def.height * 0.47, def.width * 0.94, def.height * 0.94);
          }
        }
        ctx.restore();
      }

      // Machined interstage connection collars bridging flush-attached parts!
      for (const seam of this.sim.partSeams) {
        drawPartConnectionSeam(ctx, seam.x, seam.y, seam.angle, seam.spanWidth, seam.kind);
      }

      // Open Mag-Lock Clamp docking pocket visual cues when a large derelict is nearby!
      const hasNearbyLarge = this.sim.debris.some(
        (d) =>
          !d.removed &&
          (d.tier === 'catalog' || d.tier === 'player' || d.tier === 'medium') &&
          Math.hypot(d.x - craftPos.x, d.y - craftPos.y) < 30
      );
      if (hasNearbyLarge) {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);
        for (const f of this.sim.fixtures) {
          if (f.meta.broken || f.meta.kind !== 'part' || !f.meta.defId) continue;
          const cap = PARTS[f.meta.defId]?.magClampCapacity ?? 0;
          if (cap <= 0) continue;
          const occupied = new Set(
            this.sim.clampedObjects.filter((c) => c.fixtureUid === f.meta.uid).map((c) => c.slotIndex)
          );
          for (let slot = 0; slot < cap; slot++) {
            if (occupied.has(slot)) continue;
            const localOX = cap === 2 ? (slot === 0 ? -0.68 : 0.68) : 0;
            const localOY = f.meta.h * 0.5 + 0.72;
            const c = Math.cos(f.meta.rotation);
            const s = Math.sin(f.meta.rotation);
            const px = f.meta.cx + localOX * c - localOY * s;
            const py = f.meta.cy + localOX * s + localOY * c;
            ctx.save();
            ctx.strokeStyle = `rgba(56, 217, 245, ${0.35 + pulse * 0.45})`;
            ctx.lineWidth = 0.09;
            ctx.setLineDash([0.22, 0.18]);
            ctx.beginPath();
            ctx.arc(px, py, 0.75 + pulse * 0.14, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // Physically Embedded Cork / Aerogel Debris Flecks!
      for (const sp of this.sim.embeddedSpecks) {
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.lx, sp.ly, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Mag-Locked Large Catalog / Salvage Objects affixed right onto the craft!
      for (const c of this.sim.clampedObjects) {
        ctx.save();
        ctx.translate(c.lx, c.ly);
        ctx.rotate(c.localAngle);
        ctx.scale(1, -1);
        const sz = c.radius * 2;
        if (c.catalog) {
          const spr = getDebrisSprite(c.catalog.shape);
          if (spr) {
            ctx.drawImage(spr, -sz * 0.5, -sz * 0.5, sz, sz);
          }
        } else {
          ctx.fillStyle = 'rgba(181, 204, 224, 0.35)';
          ctx.strokeStyle = '#b5cce0';
          ctx.lineWidth = 0.08;
          ctx.fillRect(-sz * 0.5, -sz * 0.35, sz, sz * 0.7);
          ctx.strokeRect(-sz * 0.5, -sz * 0.35, sz, sz * 0.7);
        }
        // Glowing cyan magnetic lock brackets around affixed object
        ctx.strokeStyle = '#38d9f5';
        ctx.lineWidth = 0.1;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius * 1.05, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Directional thermal plasma shock-cone facing craft velocity when heating!
      if (this.sim.thermalStress > 8) {
        const spdNow = Math.hypot(craftVel.x, craftVel.y);
        const heatRatio = Math.min(1, this.sim.thermalStress / 100);
        if (spdNow > 5) {
          const velWorldAngle = Math.atan2(craftVel.y, craftVel.x);
          const localVelAngle = velWorldAngle - craftAngle;
          ctx.save();
          ctx.rotate(localVelAngle);
          ctx.strokeStyle = `rgba(255, ${Math.round(180 - heatRatio * 120)}, 66, ${0.35 + heatRatio * 0.6})`;
          ctx.lineWidth = 0.25 + heatRatio * 0.28;
          ctx.beginPath();
          ctx.arc(0, 0, 4.1, -Math.PI * 0.36, Math.PI * 0.36);
          ctx.stroke();
          ctx.strokeStyle = `rgba(255, 235, 160, ${heatRatio * 0.65})`;
          ctx.lineWidth = 0.14;
          ctx.beginPath();
          ctx.arc(0, 0, 3.7, -Math.PI * 0.26, Math.PI * 0.26);
          ctx.stroke();
          ctx.restore();
        }
      }

      ctx.restore();

      // Auto Point-Defense Threat Lock & Intercept Sightline
      if (this.sim.pdTarget && !this.sim.pdTarget.removed && this.sim.pdMountWorld) {
        const pdSX = toSX(this.sim.pdTarget.x);
        const pdSY = toSY(this.sim.pdTarget.y);
        const gmSX = toSX(this.sim.pdMountWorld.x);
        const gmSY = toSY(this.sim.pdMountWorld.y);
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 92, 108, 0.55)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(gmSX, gmSY);
        ctx.lineTo(pdSX, pdSY);
        ctx.stroke();
        ctx.setLineDash([]);

        // Diamond threat bracket around incoming hazard
        const r = Math.max(9, this.sim.pdTarget.radius * ppm + 5);
        ctx.strokeStyle = '#ff5c6c';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(pdSX, pdSY - r);
        ctx.lineTo(pdSX + r, pdSY);
        ctx.lineTo(pdSX, pdSY + r);
        ctx.lineTo(pdSX - r, pdSY);
        ctx.closePath();
        ctx.stroke();
        ctx.font = '9.5px "Cascadia Code", monospace';
        ctx.fillStyle = '#ff5c6c';
        ctx.fillText('PD LOCK', pdSX + r + 4, pdSY + 3);
        ctx.restore();
      }

      // Manual kinetic cannon sightline (only shown while firing LMB or when Auto-PD is turned OFF)
      if (
        (this.mouseDownLeft || !this.sim.autoDefenseEnabled) &&
        this.sim.ammo > 0 &&
        this.sim.fixtures.some((f) => !f.meta.broken && f.meta.defId === 'kinetic_gun')
      ) {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 185, 66, 0.35)';
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(craftSX, craftSY);
        ctx.lineTo(this.mouseScreenX, this.mouseScreenY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#f5b942';
        ctx.beginPath();
        ctx.arc(this.mouseScreenX, this.mouseScreenY, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Prograde / Retrograde directional vector cues around craft
      const spd = Math.hypot(craftVel.x, craftVel.y);
      if (spd > 8) {
        const px = craftVel.x / spd;
        const py = craftVel.y / spd;
        const cueR = 68;
        this.drawNavChevron(ctx, craftSX + px * cueR, craftSY - py * cueR, Math.atan2(-py, px), pal.good, 'PRO');
        this.drawNavChevron(ctx, craftSX - px * cueR, craftSY + py * cueR, Math.atan2(py, -px), pal.warn, 'RET');
      }

      // Return-to-Guideline Arrow when player deviates off-line!
      const offThreshold = Math.max(38, cfg.planetRadius * 0.02);
      if (this.sim.nearestGuidelinePoint && this.sim.guidelineOffsetMeters > offThreshold) {
        const gdx = this.sim.nearestGuidelinePoint.x - craftPos.x;
        const gdy = this.sim.nearestGuidelinePoint.y - craftPos.y;
        const gLen = Math.hypot(gdx, gdy);
        if (gLen > 1) {
          const gx = gdx / gLen;
          const gy = gdy / gLen;
          const arR = 92;
          this.drawNavChevron(
            ctx,
            craftSX + gx * arR,
            craftSY - gy * arR,
            Math.atan2(-gy, gx),
            pal.cyan,
            `LINE ${Math.round(gLen)}m`
          );
        }
      }
    } else {
      // Map-zoom craft icon
      ctx.fillStyle = '#38d9f5';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(craftSX, craftSY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 9b. Kessler 100% Cascade & Fragmentation Expanding Shockwaves (visible up close AND on Orbital Map!)
    if (this.sim.kesslerShockwaves.length > 0) {
      ctx.save();
      for (const sw of this.sim.kesslerShockwaves) {
        const swX = toSX(sw.x);
        const swY = toSY(sw.y);
        const radPx = Math.max(4, sw.r * ppm);
        ctx.strokeStyle = sw.color;
        ctx.globalAlpha = sw.alpha * 0.88;
        ctx.lineWidth = radPx > 40 ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.arc(swX, swY, radPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = sw.alpha * 0.16;
        ctx.fillStyle = sw.color;
        ctx.beginPath();
        ctx.arc(swX, swY, radPx * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Kessler 100% Red-Alert Top Banner
    if (this.sim.kesslerCascadeActive) {
      ctx.save();
      const pulse = acc.reducedMotion ? 0.9 : 0.72 + 0.28 * Math.sin(this.animSec * 12);
      const alertTxt = `☢ KESSLER CASCADE ${Math.round(this.sim.liveKesslerIndex)}% · CHAIN FRAGMENTATION IN PROGRESS!`;
      ctx.font = 'bold 12px "Cascadia Code", monospace';
      const bw = Math.min(w - 32, ctx.measureText(alertTxt).width + 36);
      const bx = (w - bw) * 0.5;
      const by = 14;
      ctx.fillStyle = `rgba(92, 14, 24, ${(0.88 * pulse).toFixed(2)})`;
      ctx.strokeStyle = '#ff5c6c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 30, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffd5d9';
      ctx.textAlign = 'center';
      ctx.fillText(alertTxt, w * 0.5, by + 19);
      ctx.textAlign = 'left';
      ctx.restore();
    }

    // 10. Impact Slow-Mo Cam Schematic Highlight & Shockwave Overlay
    const impWorldNow = this.sim.getImpactFocusWorldPos();
    if (this.sim.impactFocus && impWorldNow) {
      const imp = this.sim.impactFocus;
      const impSX = toSX(impWorldNow.x);
      const impSY = toSY(impWorldNow.y);
      const progress = 1 - imp.remainingRealSec / imp.durationRealSec;
      const ringR = 14 + progress * 72;
      const alpha = Math.max(0, 1 - progress);
      const accent = imp.severity === 'shear' ? '#ff5c6c' : imp.severity === 'heat' ? '#ff8b3d' : '#f5b942';
      const camTitle = imp.severity === 'heat' ? 'THERMAL WARN' : 'IMPACT CAM';

      ctx.save();
      // Subtle vignette border framing slow-mo focus
      ctx.strokeStyle =
        imp.severity === 'shear'
          ? 'rgba(255, 92, 108, 0.35)'
          : imp.severity === 'heat'
            ? 'rgba(255, 139, 61, 0.4)'
            : 'rgba(245, 185, 66, 0.28)';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);

      // Expanding schematic shockwave ring (suppressed under Reduced Motion) + steady impact crosshair
      ctx.strokeStyle = accent;
      if (!imp.suppressCameraLunge && !acc.reducedMotion) {
        ctx.globalAlpha = alpha * 0.9;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(impSX, impSY, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.globalAlpha = 0.92;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(impSX, impSY, 14, 0, Math.PI * 2);
      ctx.moveTo(impSX - 20, impSY);
      ctx.lineTo(impSX - 8, impSY);
      ctx.moveTo(impSX + 8, impSY);
      ctx.lineTo(impSX + 20, impSY);
      ctx.moveTo(impSX, impSY - 20);
      ctx.lineTo(impSX, impSY - 8);
      ctx.moveTo(impSX, impSY + 8);
      ctx.lineTo(impSX, impSY + 20);
      ctx.stroke();

      // Technical callout leader line + damage/heat tag
      ctx.beginPath();
      ctx.moveTo(impSX + 12, impSY - 12);
      ctx.lineTo(impSX + 34, impSY - 32);
      ctx.lineTo(impSX + 42, impSY - 32);
      ctx.stroke();

      ctx.font = '700 11px "Cascadia Code", monospace';
      ctx.fillStyle = accent;
      ctx.fillText(imp.label, impSX + 46, impSY - 28);

      // Cinematic slow-mo telemetry badge
      ctx.fillStyle = 'rgba(10, 18, 28, 0.85)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.fillRect(hw - 102, 14, 204, 24);
      ctx.strokeRect(hw - 102, 14, 204, 24);
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.fillText(`${camTitle} · ${imp.timeScale.toFixed(2)}x`, hw, 30);
      ctx.textAlign = 'left';
      ctx.restore();
    }

    // 11. Top-Right Embedded Mini-Orbit Radar Inset (always gives planet-wide orientation!)
    this.drawMiniRadar(ctx, w - 104, 104, 84);

    // 12. Tactical Pause [Space], Precision 0.25x Slow-Mo [Shift] & Gentle 0.5x Auto-Slow Overlay
    if (this.sim.paused || this.sim.slowModeActive || this.sim.autoSlowRemainingSec > 0) {
      ctx.save();
      const isPaused = this.sim.paused;
      const isManualSlow = !isPaused && this.sim.slowModeActive;
      const accent = isPaused ? pal.warn : isManualSlow ? pal.cyan : pal.violet;

      // Subtle viewport frame glow so time-dilation state is unmistakable without blocking view
      ctx.strokeStyle = accent;
      ctx.globalAlpha = isPaused ? 0.55 : isManualSlow ? 0.35 : 0.24;
      ctx.lineWidth = isPaused ? 4 : 3;
      ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.globalAlpha = 1;

      if (isPaused) {
        ctx.fillStyle = 'rgba(6, 13, 22, 0.22)';
        ctx.fillRect(0, 0, w, h);
      }

      const slowHint = acc.slowMoToggleMode ? 'TAP SHIFT OR 0.25×' : 'HOLD SHIFT OR 0.25×';
      const pillText = isPaused
        ? '⏸ PAUSED · [SPACE] RESUME · ZOOM, MAP [M] & TARGET [T] ACTIVE'
        : isManualSlow
          ? `⏱ SLOW-MO · 0.25× PRECISION TIME (${slowHint})`
          : `★ AUTO-SLOW · 0.5× (${this.sim.autoSlowReason || 'RELIC APPROACH'})`;
      ctx.font = '700 11px "Cascadia Code", monospace';
      const pillW = Math.min(w - 32, Math.max(260, ctx.measureText(pillText).width + 32));
      const pillX = (w - pillW) * 0.5;
      const pillY = this.sim.impactFocus ? 44 : 14;

      ctx.fillStyle = 'rgba(10, 18, 28, 0.9)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillW, 26, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.fillText(pillText, w * 0.5, pillY + 17);
      ctx.textAlign = 'left';
      ctx.restore();
    }
  }

  private drawAutonomousCrafts(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    ppm: number,
    craftPos: { x: number; y: number },
    craftVel: { x: number; y: number },
    toSX: (wx: number) => number,
    toSY: (wy: number) => number
  ): void {
    if (this.sim.autoCrafts.length === 0) return;

    const pulse = 0.5 + 0.5 * Math.sin(this.animSec * 4.5);

    for (const ac of this.sim.autoCrafts) {
      if (ac.destroyed) continue;

      const isDamaged = ac.phase === 'damaged';
      const dist = Math.hypot(ac.x - craftPos.x, ac.y - craftPos.y);
      const relVx = ac.vx - craftVel.x;
      const relVy = ac.vy - craftVel.y;
      const relSpeed = Math.hypot(relVx, relVy);
      const isCloseThreat = !isDamaged && ac.phase !== 'pad' && ac.phase !== 'landed' && dist < 115;

      // 1. Planned autonomous corridor arc (always clear on Map view, subtle in Sweep view)
      if (ac.waypoints.length > 1 && !isDamaged && (this.camMode === 'map' || ppm < 9)) {
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < ac.waypoints.length; i++) {
          const sxp = toSX(ac.waypoints[i].x);
          const syp = toSY(ac.waypoints[i].y);
          if (i === 0) ctx.moveTo(sxp, syp);
          else ctx.lineTo(sxp, syp);
        }
        ctx.strokeStyle = this.camMode === 'map' ? 'rgba(46, 242, 196, 0.42)' : 'rgba(46, 242, 196, 0.22)';
        ctx.lineWidth = this.camMode === 'map' ? 1.6 : 1.2;
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      const sx = toSX(ac.x);
      const sy = toSY(ac.y);
      const onScreen = sx >= -40 && sx <= w + 40 && sy >= -40 && sy <= h + 40;

      if (onScreen) {
        const accent = isDamaged ? '#ff5c6c' : isCloseThreat ? '#f5b942' : '#2ef2c4';

        // Motion trail behind autonomous craft (local relative when zoomed in close, true orbital when zoomed out)
        const useAutoRel = ppm >= 3.5 && this.sim.launched && dist < 280;
        const tvx = useAutoRel ? relVx : ac.vx;
        const tvy = useAutoRel ? relVy : ac.vy;
        const autoColorSpeed = useAutoRel ? undefined : 14;
        drawSpeedMotionTrail(ctx, sx, sy, tvx, tvy, ppm, false, ppm < 3.5 ? 0.65 : 1.0, autoColorSpeed);

        if (ppm > 2.2) {
          // Render the ACTUAL blueprinted craft (trusses, panels, SVG parts, seams & live engine plumes!)
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(-ac.angle);
          ctx.scale(ppm, -ppm);

          const dmgRatio = Math.max(0, Math.min(1, 1 - ac.hp / Math.max(1, ac.maxHp)));

          // Live thruster plumes behind each engine part in the blueprint when burning
          if (ac.throttle > 0.12 && !isDamaged) {
            for (const p of ac.blueprint.parts) {
              const def = PARTS[p.defId];
              if (!def || !def.thrust || def.thrust <= 0) continue;
              const flameLen = 1.4 + ac.throttle * 2.5 + pulse * 0.55;
              const flameW = Math.max(0.32, def.width * 0.34);
              ctx.save();
              ctx.translate(p.x, p.y);
              ctx.rotate(p.rotation);
              ctx.fillStyle = ac.phase === 'ascent' ? 'rgba(245, 185, 66, 0.8)' : 'rgba(46, 242, 196, 0.76)';
              ctx.beginPath();
              ctx.moveTo(-flameW, -def.height * 0.5);
              ctx.lineTo(0, -def.height * 0.5 - flameLen);
              ctx.lineTo(flameW, -def.height * 0.5);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          }

          // Blueprint Trusses
          for (const tr of ac.blueprint.trusses) {
            drawSchematicTruss(ctx, tr.a.x, tr.a.y, tr.b.x, tr.b.y);
          }

          // Blueprint Material Panels
          for (const pan of ac.blueprint.panels) {
            drawSchematicPanel(ctx, pan.a.x, pan.a.y, pan.b.x, pan.b.y, pan.thickness, pan.material, dmgRatio);
          }

          // Blueprint Rocket & Collector Parts
          for (const p of ac.blueprint.parts) {
            const def = PARTS[p.defId];
            if (!def) continue;
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rotation);
            ctx.scale(1, -1);
            const spr = getPartSprite(def.id);
            if (spr) {
              ctx.drawImage(spr, -def.width * 0.5, -def.height * 0.5, def.width, def.height);
            }
            ctx.restore();
          }

          // Machined interstage seams bridging flush parts
          for (const seam of ac.partSeams) {
            drawPartConnectionSeam(ctx, seam.x, seam.y, seam.angle, seam.spanWidth, seam.kind);
          }

          ctx.restore();
        }

        // Crisp Map & Traffic Avoidance Diamond Marker (always visible so player can spot & avoid!)
        const bracketR = ppm > 2.2 ? Math.max(14, ac.radius * ppm + 7) : 7.5 + pulse * 2.2;
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = isCloseThreat || isDamaged ? 1.9 : 1.4;
        if (ppm <= 2.2) {
          // Solid bright inner diamond on planetary map view
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.moveTo(sx, sy - 4.8);
          ctx.lineTo(sx + 4.8, sy);
          ctx.lineTo(sx, sy + 4.8);
          ctx.lineTo(sx - 4.8, sy);
          ctx.closePath();
          ctx.fill();
        }
        // Outer diamond bracket
        ctx.globalAlpha = isCloseThreat || isDamaged ? 0.65 + pulse * 0.35 : 0.72;
        ctx.beginPath();
        ctx.moveTo(sx, sy - bracketR);
        ctx.lineTo(sx + bracketR, sy);
        ctx.lineTo(sx, sy + bracketR);
        ctx.lineTo(sx - bracketR, sy);
        ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Crisp callsign, blueprint name & proximity telemetry tag
        ctx.font = 'bold 10px "Cascadia Code", monospace';
        ctx.fillStyle = accent;
        const label = isDamaged
          ? `⚠ ${ac.callsign} DAMAGED`
          : isCloseThreat
            ? `⚠ TRAFFIC ${ac.callsign} · ${Math.round(dist)}m (${Math.round(relSpeed)} m/s)`
            : ppm <= 2.2
              ? `${ac.callsign} · ${ac.blueprint.name} [${ac.phase.toUpperCase()}]`
              : `${ac.callsign} · ${ac.blueprint.name} (${Math.round(dist)}m)`;
        ctx.fillText(label, sx + bracketR + 5, sy + 3);

        // Mini HP bar when damaged
        if (ac.hp < ac.maxHp) {
          const bw = 42;
          const bx = sx + bracketR + 5;
          const by = sy + 8;
          ctx.fillStyle = 'rgba(8, 15, 24, 0.85)';
          ctx.fillRect(bx, by, bw, 4);
          ctx.fillStyle = '#ff5c6c';
          ctx.fillRect(bx, by, bw * Math.max(0, ac.hp / ac.maxHp), 4);
        }
        ctx.restore();
      } else if (this.camMode !== 'map' && dist < 380 && ac.phase !== 'landed') {
        // Off-screen edge-of-viewport directional traffic indicator so you see incoming autonomous ships early!
        const ang = Math.atan2(sy - h * 0.5, sx - w * 0.5);
        const padX = Math.min(w * 0.44, w * 0.5 - 52);
        const padY = Math.min(h * 0.42, h * 0.5 - 56);
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const tEdge = Math.min(
          Math.abs(cosA) > 1e-4 ? padX / Math.abs(cosA) : 1e6,
          Math.abs(sinA) > 1e-4 ? padY / Math.abs(sinA) : 1e6
        );
        const ex = w * 0.5 + cosA * tEdge;
        const ey = h * 0.5 + sinA * tEdge;
        const accent = isDamaged ? '#ff5c6c' : dist < 170 ? '#f5b942' : '#2ef2c4';
        this.drawNavChevron(ctx, ex, ey, ang, accent, `${ac.callsign} ${Math.round(dist)}m`);
      }
    }
  }

  private drawConjunctionOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    toSX: (wx: number) => number,
    toSY: (wy: number) => number
  ): void {
    const conj = this.sim.activeConjunction;
    if (!conj) return;
    const da = this.sim.debris.find((d) => d.id === conj.debrisIdA && !d.removed);
    const db = this.sim.debris.find((d) => d.id === conj.debrisIdB && !d.removed);
    if (!da || !db) return;

    const aSX = toSX(da.x);
    const aSY = toSY(da.y);
    const bSX = toSX(db.x);
    const bSY = toSY(db.y);
    const iSX = toSX((da.x + db.x) * 0.5);
    const iSY = toSY((da.y + db.y) * 0.5);
    const pulse = 0.5 + 0.5 * Math.sin(this.animSec * 7);

    ctx.save();
    ctx.strokeStyle = `rgba(255, 139, 61, ${0.55 + pulse * 0.35})`;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(aSX, aSY);
    ctx.lineTo(iSX, iSY);
    ctx.lineTo(bSX, bSY);
    ctx.stroke();
    ctx.setLineDash([]);

    if (iSX >= -40 && iSX <= w + 40 && iSY >= -40 && iSY <= h + 40) {
      const r = 10 + pulse * 5;
      ctx.strokeStyle = '#ff5c6c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(iSX, iSY, r, 0, Math.PI * 2);
      ctx.moveTo(iSX - 7, iSY - 7);
      ctx.lineTo(iSX + 7, iSY + 7);
      ctx.moveTo(iSX + 7, iSY - 7);
      ctx.lineTo(iSX - 7, iSY + 7);
      ctx.stroke();

      ctx.font = 'bold 10px "Cascadia Code", monospace';
      ctx.fillStyle = '#ff8b3d';
      ctx.fillText(`⚠ CONJUNCTION ${Math.max(1, Math.ceil(conj.timeRemainingSec))}s`, iSX + r + 5, iSY + 3);
    }
    ctx.restore();
  }

  private drawTargetLockOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    ppm: number,
    craftPos: { x: number; y: number },
    craftVel: { x: number; y: number },
    toSX: (wx: number) => number,
    toSY: (wy: number) => number
  ): void {
    const locked = this.sim.getLockedTargetDebris();
    if (!locked) return;

    const dx = locked.x - craftPos.x;
    const dy = locked.y - craftPos.y;
    const dist = Math.hypot(dx, dy);
    const relVx = locked.vx - craftVel.x;
    const relVy = locked.vy - craftVel.y;
    const closing = -((dx * relVx + dy * relVy) / Math.max(1, dist));
    const distTxt = dist >= 1000 ? `${(dist / 1000).toFixed(2)}km` : `${Math.round(dist)}m`;
    const speedTxt = `${closing >= 0 ? 'CLOSING' : 'OPENING'} ${Math.abs(Math.round(closing))} m/s`;
    const tag = locked.catalog ? locked.catalog.catalogId : 'TARGET';
    const accent = '#f5b942';

    const sx = toSX(locked.x);
    const sy = toSY(locked.y);
    const onScreen = sx >= 18 && sx <= w - 18 && sy >= 18 && sy <= h - 18;
    const pulse = 0.5 + 0.5 * Math.sin(this.animSec * 5.2);

    if (onScreen) {
      const boxR = Math.max(13, locked.radius * ppm + 8 + pulse * 2.5);
      const corner = 6;
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      // Four crisp corner lock brackets
      ctx.beginPath();
      ctx.moveTo(sx - boxR, sy - boxR + corner);
      ctx.lineTo(sx - boxR, sy - boxR);
      ctx.lineTo(sx - boxR + corner, sy - boxR);

      ctx.moveTo(sx + boxR - corner, sy - boxR);
      ctx.lineTo(sx + boxR, sy - boxR);
      ctx.lineTo(sx + boxR, sy - boxR + corner);

      ctx.moveTo(sx + boxR, sy + boxR - corner);
      ctx.lineTo(sx + boxR, sy + boxR);
      ctx.lineTo(sx + boxR - corner, sy + boxR);

      ctx.moveTo(sx - boxR + corner, sy + boxR);
      ctx.lineTo(sx - boxR, sy + boxR);
      ctx.lineTo(sx - boxR, sy + boxR - corner);
      ctx.stroke();

      // Relative intercept vector stub when close enough for rendezvous
      if (ppm > 2.5 && dist < 240) {
        const craftSX = toSX(craftPos.x);
        const craftSY = toSY(craftPos.y);
        ctx.strokeStyle = 'rgba(245, 185, 66, 0.32)';
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(craftSX, craftSY);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.font = 'bold 10px "Cascadia Code", monospace';
      ctx.fillStyle = accent;
      ctx.fillText(`LOCK ${tag} · ${distTxt}`, sx + boxR + 6, sy - 4);
      ctx.font = '9.5px "Cascadia Code", monospace';
      ctx.fillStyle = closing >= 0 ? '#3ce396' : '#f5b942';
      ctx.fillText(speedTxt, sx + boxR + 6, sy + 8);
      ctx.restore();
    } else {
      // HUD-safe screen-edge directional rendezvous chevron (stays clear of Telemetry & Radar boxes!)
      const ang = Math.atan2(sy - h * 0.5, sx - w * 0.5);
      const minX = w > 720 ? 302 : 42;
      const maxX = w > 720 ? w - 208 : w - 42;
      const minY = 58;
      const maxY = h > 520 ? h - 188 : h - 48;
      const cx0 = w * 0.5;
      const cy0 = h * 0.5;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      let tEdge = 1e6;
      if (cosA > 1e-4) tEdge = Math.min(tEdge, (maxX - cx0) / cosA);
      else if (cosA < -1e-4) tEdge = Math.min(tEdge, (minX - cx0) / cosA);
      if (sinA > 1e-4) tEdge = Math.min(tEdge, (maxY - cy0) / sinA);
      else if (sinA < -1e-4) tEdge = Math.min(tEdge, (minY - cy0) / sinA);
      tEdge = Math.max(40, tEdge);
      const ex = cx0 + cosA * tEdge;
      const ey = cy0 + sinA * tEdge;
      this.drawNavChevron(ctx, ex, ey, ang, accent, `${tag} ${distTxt} (${closing >= 0 ? '-' : '+'}${Math.abs(Math.round(closing))}m/s)`, ex > w * 0.65);
    }

    // KSP-style Closest-Approach intercept marker pair (shown when approaching within 28s horizon!)
    if (this.sim.launched && dist > 14) {
      const ca = this.sim.predictClosestApproach(locked, 28, 0.5);
      if (ca.timeSec >= 0.5 && ca.dist < dist * 0.96) {
        const cSX = toSX(ca.craftX);
        const cSY = toSY(ca.craftY);
        const tSX = toSX(ca.targetX);
        const tSY = toSY(ca.targetY);
        const caVisible =
          (cSX >= -20 && cSX <= w + 20 && cSY >= -20 && cSY <= h + 20) ||
          (tSX >= -20 && tSX <= w + 20 && tSY >= -20 && tSY <= h + 20);
        if (caVisible) {
          const caColor = ca.dist <= 35 ? '#3ce396' : ca.dist <= 120 ? '#f5b942' : '#38d9f5';
          ctx.save();
          ctx.strokeStyle = caColor;
          ctx.lineWidth = 1.3;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(cSX, cSY);
          ctx.lineTo(tSX, tSY);
          ctx.stroke();
          ctx.setLineDash([]);

          // Craft-position & target-position twin intercept diamonds
          for (const pt of [
            { x: cSX, y: cSY, filled: false },
            { x: tSX, y: tSY, filled: true },
          ]) {
            ctx.beginPath();
            ctx.moveTo(pt.x, pt.y - 5.5);
            ctx.lineTo(pt.x + 5.5, pt.y);
            ctx.lineTo(pt.x, pt.y + 5.5);
            ctx.lineTo(pt.x - 5.5, pt.y);
            ctx.closePath();
            if (pt.filled) {
              ctx.fillStyle = caColor;
              ctx.fill();
            } else {
              ctx.strokeStyle = caColor;
              ctx.stroke();
            }
          }

          const caDistTxt = ca.dist >= 1000 ? `${(ca.dist / 1000).toFixed(2)}km` : `${Math.round(ca.dist)}m`;
          const midX = (cSX + tSX) * 0.5;
          const midY = (cSY + tSY) * 0.5 - 8;
          ctx.font = 'bold 9.5px "Cascadia Code", monospace';
          ctx.fillStyle = caColor;
          ctx.fillText(`CA ${caDistTxt} · T-${ca.timeSec.toFixed(0)}s`, midX + 7, midY);
          ctx.restore();
        }
      }
    }
  }

  private drawNavChevron(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angleRad: number,
    color: string,
    label: string,
    alignRight = false
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angleRad);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-4, -5);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.font = 'bold 9.5px "Cascadia Code", monospace';
    ctx.fillStyle = color;
    ctx.textAlign = alignRight ? 'right' : 'left';
    ctx.fillText(label, alignRight ? x - 11 : x + 11, y + 3);
    ctx.restore();
  }

  private drawMiniRadar(ctx: CanvasRenderingContext2D, cx: number, cy: number, radiusPx: number): void {
    const cfg = this.sim.scaleCfg;
    const maxR = cfg.planetRadius + cfg.shells[cfg.shells.length - 1].maxAlt * 1.05;
    const s = (radiusPx - 8) / maxR;

    ctx.save();
    ctx.fillStyle = 'rgba(10, 18, 28, 0.88)';
    ctx.strokeStyle = '#335c82';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radiusPx - 2, 0, Math.PI * 2);
    ctx.clip();

    // Planet & surface zones
    const pR = cfg.planetRadius * s;
    ctx.fillStyle = '#0e2236';
    ctx.beginPath();
    ctx.arc(cx, cy, pR, 0, Math.PI * 2);
    ctx.fill();

    for (const z of SURFACE_ZONES) {
      ctx.beginPath();
      ctx.arc(cx, cy, pR, z.startAngle - Math.PI / 2, z.endAngle - Math.PI / 2);
      ctx.strokeStyle = z.color;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Guideline spline
    const wps = this.sim.planEstimate.waypoints;
    if (wps.length > 1) {
      ctx.beginPath();
      for (let i = 0; i < wps.length; i++) {
        const px = cx + wps[i].x * s;
        const py = cy - wps[i].y * s;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(56, 217, 245, 0.55)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Live predicted arc
    if (this.sim.predictedArc.length > 1) {
      ctx.beginPath();
      for (let i = 0; i < this.sim.predictedArc.length; i++) {
        const p = this.sim.predictedArc[i];
        const px = cx + p.x * s;
        const py = cy - p.y * s;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = '#3ce396';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Target landing dot
    const tx = cx + cfg.planetRadius * s * Math.sin(this.sim.flightPlan.landingAngle);
    const ty = cy - cfg.planetRadius * s * Math.cos(this.sim.flightPlan.landingAngle);
    ctx.fillStyle = '#3ce396';
    ctx.beginPath();
    ctx.arc(tx, ty, 3, 0, Math.PI * 2);
    ctx.fill();

    // Autonomous fleet craft corridors & clear diamond beacons on Orbit Radar!
    for (const ac of this.sim.autoCrafts) {
      if (ac.destroyed) continue;
      if (ac.waypoints.length > 1 && ac.phase !== 'damaged') {
        ctx.beginPath();
        for (let i = 0; i < ac.waypoints.length; i++) {
          const p = ac.waypoints[i];
          const px = cx + p.x * s;
          const py = cy - p.y * s;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(46, 242, 196, 0.34)';
        ctx.setLineDash([2, 3]);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      const ax = cx + ac.x * s;
      const ay = cy - ac.y * s;
      const acColor = ac.phase === 'damaged' ? '#ff5c6c' : '#2ef2c4';
      ctx.save();
      ctx.translate(ax, ay);
      ctx.fillStyle = acColor;
      ctx.strokeStyle = '#07121c';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, -4.4);
      ctx.lineTo(4.4, 0);
      ctx.lineTo(0, 4.4);
      ctx.lineTo(-4.4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Highlight locked rendezvous target on Orbit Radar
    const locked = this.sim.getLockedTargetDebris();
    if (locked) {
      const lx = cx + locked.x * s;
      const ly = cy - locked.y * s;
      ctx.strokeStyle = '#f5b942';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(lx, ly, 5.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Highlight active conjunction alert on Orbit Radar
    if (this.sim.activeConjunction) {
      const da = this.sim.debris.find((d) => d.id === this.sim.activeConjunction!.debrisIdA && !d.removed);
      const db = this.sim.debris.find((d) => d.id === this.sim.activeConjunction!.debrisIdB && !d.removed);
      if (da && db) {
        const jx = cx + ((da.x + db.x) * 0.5) * s;
        const jy = cy - ((da.y + db.y) * 0.5) * s;
        ctx.strokeStyle = '#ff5c6c';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(jx - 4, jy - 4);
        ctx.lineTo(jx + 4, jy + 4);
        ctx.moveTo(jx + 4, jy - 4);
        ctx.lineTo(jx - 4, jy + 4);
        ctx.stroke();
      }
    }

    // Highlight Kessler Cascade shockwaves on Orbit Radar!
    for (const sw of this.sim.kesslerShockwaves) {
      ctx.strokeStyle = `rgba(255, 92, 108, ${(sw.alpha * 0.95).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx + sw.x * s, cy - sw.y * s, Math.max(2.5, sw.r * s), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Craft dot
    const cp = this.sim.getCraftWorldPos();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx + cp.x * s, cy - cp.y * s, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.font = '9.5px "Cascadia Code", monospace';
    ctx.fillStyle = '#7f9db8';
    ctx.textAlign = 'center';
    ctx.fillText('ORBIT RADAR', cx, cy + radiusPx + 12);
    ctx.textAlign = 'left';
  }

  private showDebrief(s: MissionSummary): void {
    const host = this.root.querySelector('#debrief-host') as HTMLElement;
    const badgeClass = s.outcome === 'landed' ? 'green' : s.outcome === 'stranded' ? 'amber' : 'red';
    const titleMap: Record<MissionSummary['outcome'], string> = {
      landed: 'SAFE TOUCHDOWN & RECOVERY',
      crashed: 'CRAFT LOST ON IMPACT',
      stranded: 'CRAFT STRANDED IN ORBIT',
      burned_up: 'THERMAL / OVERSPEED BREAKUP',
      escaped: 'CRAFT LOST TO ESCAPE VELOCITY',
    };

    const museumIds = new Set(s.catalogMuseumReturned.map((c) => c.catalogId));
    const museumBannerHtml = s.catalogMuseumReturned.length
      ? `
        <div class="feed-toast rare" style="width:100%;border-color:rgba(245,185,66,0.6);color:#fce3a4;">
          <strong>NEW MUSEUM EXHIBIT${s.catalogMuseumReturned.length > 1 ? 'S' : ''}!</strong>
          ${s.catalogMuseumReturned.map((c) => `${escapeHtml(c.catalogId)} (${escapeHtml(c.name)})`).join(', ')} brought home intact via Mag-Lock and placed on display in the <strong>Orbital Heritage Museum</strong>!
        </div>
      `
      : '';

    const moonBannerHtml = s.moonDiscoveredNow
      ? `
        <div class="feed-toast rare" style="width:100%;border-color:rgba(195,220,255,0.65);color:#dceeff;">
          <strong>LUNAR OUTSKIRTS REACHED!</strong>
          Sample jar <strong>LUN-0001 ("Moon Dust? — Probably")</strong> has been logged for the Museum Oddities Wing!
        </div>
      `
      : '';

    const catItems: { entry: MissionSummary['catalogReturned'][number]; tag: string; tagCls: string }[] = [
      ...s.catalogMuseumReturned.map((entry) => ({ entry, tag: 'MUSEUM EXHIBIT', tagCls: 'green' })),
      ...s.catalogReturned
        .filter((c) => !museumIds.has(c.catalogId))
        .map((entry) => ({ entry, tag: 'RETURNED (LOOSE)', tagCls: 'amber' })),
      ...s.catalogDeorbited.map((entry) => ({ entry, tag: 'DISCOVERY · RE-ENTRY', tagCls: 'cyan' })),
      ...s.catalogExited.map((entry) => ({ entry, tag: 'DISCOVERY · ORBITAL EXIT', tagCls: 'cyan' })),
    ];

    const catHtml = catItems.length
      ? `
        <div class="panel-section">
          <div class="section-title">Catalog Artifacts &amp; Discoveries Logged (${catItems.length})</div>
          ${catItems
            .map(
              ({ entry: c, tag, tagCls }) => `
              <div style="border-left:2px solid ${tagCls === 'green' ? 'var(--amber)' : 'var(--violet)'};padding-left:8px;margin-bottom:6px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span class="mono" style="font-size:11px;color:${tagCls === 'green' ? 'var(--amber)' : 'var(--violet)'};">${escapeHtml(c.catalogId)} — ${escapeHtml(c.name)}</span>
                  <span class="badge ${tagCls}">${tag}</span>
                </div>
                <div class="part-desc">${escapeHtml(c.story)}</div>
              </div>
            `
            )
            .join('')}
        </div>
      `
      : '';

    const tutorialCompleteBannerHtml = this.wasGuidedTutorialFlight
      ? `
        <div class="feed-toast good" style="width:100%;border-color:rgba(60,227,150,0.65);color:#bdf7db;">
          <strong>✓ FIRST TEST FLIGHT COMPLETE!</strong>
          Full <strong>Blueprint Bench</strong> (wings, cannons, trusses, mirror symmetry &amp; hangar), <strong>Flightplan</strong>, <strong>Tech Tree</strong>, <strong>Contracts</strong>, and the <strong>Orbital Museum</strong> are now unlocked!
        </div>
      `
      : '';

    const plyHtml = s.playerDebrisCreated
      ? `
        <div class="feed-toast bad" style="width:100%;">
          ⚠ New Player Debris Logged: <strong>${escapeHtml(s.playerDebrisCreated.catalogId)}</strong> (${escapeHtml(s.playerDebrisCreated.name)}) now orbits at your last trajectory and can fragment if struck!
        </div>
      `
      : '';

    const catchMapHtml = s.catchMap
      ? (() => {
          const cm = s.catchMap;
          const totalCaughtPanels = cm.fixtures.reduce(
            (sum, f) => sum + f.dustCount + f.microCount + f.smallCount,
            0
          );
          const totalBounced = cm.bounces.length;
          const shearedCount = cm.fixtures.filter((f) => f.broken).length;
          const topCollector = cm.fixtures
            .slice()
            .sort(
              (a, b) =>
                b.dustCount + b.microCount * 4 + b.smallCount * 6 -
                (a.dustCount + a.microCount * 4 + a.smallCount * 6)
            )[0];
          const topScore = topCollector
            ? topCollector.dustCount + topCollector.microCount + topCollector.smallCount
            : 0;
          const hardBounces = cm.bounces.filter((b) => b.reason === 'hard_surface').length;
          const fastBounces = cm.bounces.filter((b) => b.reason === 'too_fast').length;
          const satBounces = cm.bounces.filter((b) => b.reason === 'saturated').length;

          let tip = 'Balanced catch profile — experiment with angled wings or aerogel to sweep even more!';
          if (shearedCount > 0) {
            tip = `${shearedCount} segment${shearedCount > 1 ? 's' : ''} sheared off — brace wide wings with trusses, upgrade to Reinforced Cork, or run a Shake Test on the bench!`;
          } else if (hardBounces >= 2) {
            tip = `${hardBounces} objects bounced off hard metal surfaces — add cork/aerogel panels over exposed flanks to trap them!`;
          } else if (fastBounces >= 2) {
            tip = `${fastBounces} fragments hit too fast to embed — match orbital speed closer to the green envelope or add Aerogel!`;
          } else if (satBounces >= 1) {
            tip = `A capture panel saturated full — add thicker panels or extra scoop surface area!`;
          } else if (topCollector && topScore > 0) {
            tip = `Top earner: ${topCollector.label} (${topCollector.dustCount} dust · ${topCollector.microCount + topCollector.smallCount} fragments)${totalBounced === 0 ? ' · Zero escapes!' : ''}`;
          }

          return `
            <div class="panel-section">
              <div class="section-title">
                <span>Post-Flight Catch Map (Shape Feedback)</span>
                <span class="mono muted" style="font-size:10px;">${totalCaughtPanels} caught · ${totalBounced} bounced${cm.securedViaWinch > 0 ? ` · ${cm.securedViaWinch} winch` : ''}</span>
              </div>
              <canvas id="deb-catch-map" width="460" height="215" style="width:100%;height:auto;border:1px solid var(--border);border-radius:5px;background:#07111c;display:block;"></canvas>
              <div class="cb-swatch-row mono" style="margin-top:6px;font-size:10px;">
                <span class="cb-swatch"><i style="background:var(--green);"></i> Caught Dust/Scrap</span>
                <span class="cb-swatch"><i style="background:var(--amber);"></i> High Wear</span>
                <span class="cb-swatch"><i style="background:var(--red);"></i> Bounced ↗ / Sheared ✕</span>
              </div>
              <div class="part-desc" style="margin-top:5px;color:var(--cyan);">💡 <strong>Builder Note:</strong> ${tip}</div>
            </div>
          `;
        })()
      : '';

    const canAutomateSite =
      s.eligibleForAutomation && this.state.launchSites.some((ls) => ls.unlocked && ls.id !== 'pad_home');

    host.innerHTML = `
      <div class="debrief-overlay">
        <div class="debrief-card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div class="mono muted" style="font-size:11px;">MISSION #${s.missionNumber} · ${escapeHtml(s.blueprintName)}</div>
              <h2 style="font-size:18px;margin-top:2px;">${titleMap[s.outcome]}</h2>
            </div>
            <span class="badge ${badgeClass}">${s.outcome.toUpperCase()}</span>
          </div>

          ${tutorialCompleteBannerHtml}
          ${museumBannerHtml}
          ${moonBannerHtml}
          ${plyHtml}
          ${catchMapHtml}

          <div class="panel-section">
            <div class="section-title">Flight &amp; Recovery Breakdown</div>
            <div class="kv-grid">
              <span class="k">Landing Zone</span>
              <span class="v" style="color:${s.landingZone?.color ?? '#7f9db8'};">${s.landingZone?.name ?? 'None (Orbital Loss)'}</span>
              <span class="k">Duration / Touchdown Speed</span>
              <span class="v">${Math.round(s.durationSec)} s · ${s.touchdownSpeed.toFixed(1)} m/s</span>
              <span class="k">Micro-Dust Swept (Cork/Gel)</span>
              <span class="v val-amber">${s.dustCaptured} grains</span>
              <span class="k">Fragments Captured (Micro / Small)</span>
              <span class="v val-amber">${s.microCaptured} / ${s.smallCaptured} pcs</span>
              <span class="k">Vaporized / Ejected to Decay</span>
              <span class="v val-green">${s.debrisVaporized} / ${s.debrisEjected} pcs</span>
              ${(s.ringCleanupGained?.[s.targetShellId] ?? 0) > 0 ? `<span class="k">Orbital Shell Cleanup (${s.targetShellId.toUpperCase()})</span><span class="v val-cyan">+${(s.ringCleanupGained[s.targetShellId] ?? 0).toFixed(1)}%</span>` : ''}
              ${s.conjunctionsPrevented > 0 ? `<span class="k">Conjunctions Prevented</span><span class="v val-green">${s.conjunctionsPrevented} prevented!</span>` : ''}
              <span class="k">Cleanup Bounties</span>
              <span class="v val-green">+$${s.bountyEarnings}</span>
              <span class="k">Haul-Home Salvage &amp; Catalog</span>
              <span class="v val-green">+$${s.salvageEarnings}</span>
              <span class="k">Intact Part Reuse Refund</span>
              <span class="v val-cyan">+$${s.partReuseRefund}</span>
              ${s.contractBonus > 0 ? `<span class="k">Contract Rewards</span><span class="v val-green">+$${s.contractBonus}</span>` : ''}
              <span class="k">Launch Cost Paid</span>
              <span class="v muted">-$${s.launchCostPaid}</span>
              <span class="k">Landing Recovery Fee</span>
              <span class="v val-amber">-$${s.recoveryCost}</span>
              ${s.saltwaterPenalty > 0 ? `<span class="k">Ocean Saltwater Corrosion</span><span class="v val-amber">-$${s.saltwaterPenalty}</span>` : ''}
              ${s.restrictedFine > 0 ? `<span class="k">Restricted Zone Fine</span><span class="v val-red">-$${s.restrictedFine}</span>` : ''}
              ${s.autoDroneDamageCost > 0 ? `<span class="k">Autonomous Fleet Collision Repair (${s.autoDroneCollisions})</span><span class="v val-red">-$${s.autoDroneDamageCost}</span>` : ''}
              <span class="k" style="padding-top:6px;border-top:1px solid var(--border);">NET PROFIT / LOSS</span>
              <span class="v ${s.netCash >= 0 ? 'val-green' : 'val-red'}" style="padding-top:6px;border-top:1px solid var(--border);font-size:14px;">
                ${s.netCash >= 0 ? '+' : ''}$${s.netCash}
              </span>
              <span class="k">Research Points Earned</span>
              <span class="v val-violet">+${s.researchEarned} RP</span>
            </div>
          </div>

          ${catHtml}

          ${
            canAutomateSite
              ? `<button class="btn primary" id="deb-auto">★ Assign Proven Mission to Autonomous Launch Site</button>`
              : ''
          }

          <div class="btn-row">
            <button class="btn success" id="deb-relaunch">Relaunch Same Craft</button>
            ${
              this.callbacks.onReadNewspaper
                ? `<button class="btn amber" id="deb-news">${UI_ICONS.newspaper}<span>Read Orbital Gazette</span></button>`
                : ''
            }
            ${
              s.catalogMuseumReturned.length > 0 && this.callbacks.onOpenMuseum
                ? `<button class="btn primary" id="deb-museum">Visit Museum</button>`
                : ''
            }
            <button class="btn" id="deb-builder">Return to Blueprint Bench</button>
          </div>
        </div>
      </div>
    `;

    host.querySelector('#deb-relaunch')!.addEventListener('click', () => this.callbacks.onRelaunch());
    const catchCanvas = host.querySelector('#deb-catch-map') as HTMLCanvasElement | null;
    if (catchCanvas && s.catchMap) {
      this.drawCatchMapCanvas(catchCanvas, s);
    }

    host.querySelector('#deb-builder')!.addEventListener('click', () => this.callbacks.onReturnToBuilder());
    const newsBtn = host.querySelector('#deb-news');
    if (newsBtn && this.callbacks.onReadNewspaper) {
      newsBtn.addEventListener('click', () => this.callbacks.onReadNewspaper!());
    }
    const museumBtn = host.querySelector('#deb-museum');
    if (museumBtn && this.callbacks.onOpenMuseum) {
      museumBtn.addEventListener('click', () => this.callbacks.onOpenMuseum!());
    }
    const autoBtn = host.querySelector('#deb-auto');
    if (autoBtn) {
      autoBtn.addEventListener('click', () => {
        this.callbacks.onAssignAutomation(s);
        autoBtn.textContent = '✓ Assigned to Autonomous Launch Site!';
        (autoBtn as HTMLButtonElement).disabled = true;
      });
    }
  }

  /**
   * Renders the Post-Flight Catch Map schematic on the debrief modal:
   * - Highlights every panel/part by what it caught (dust + embedded fragments)
   * - Draws dashed crimson deflection arrows where debris bounced off & escaped
   * - Marks sheared segments clearly so players immediately know how to iterate in Builder!
   */
  private drawCatchMapCanvas(canvas: HTMLCanvasElement, s: MissionSummary): void {
    const cm = s.catchMap;
    if (!cm || cm.fixtures.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pal = getColorblindPalette(getAccessibility(this.state).colorblindMode);
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Compute tight bounding box across all fixtures & bounce events
    let minX = -2;
    let maxX = 2;
    let minY = -2;
    let maxY = 2;
    for (const f of cm.fixtures) {
      if (f.a && f.b) {
        minX = Math.min(minX, f.a.x, f.b.x);
        maxX = Math.max(maxX, f.a.x, f.b.x);
        minY = Math.min(minY, f.a.y, f.b.y);
        maxY = Math.max(maxY, f.a.y, f.b.y);
      } else {
        minX = Math.min(minX, f.cx - f.w * 0.5);
        maxX = Math.max(maxX, f.cx + f.w * 0.5);
        minY = Math.min(minY, f.cy - f.h * 0.5);
        maxY = Math.max(maxY, f.cy + f.h * 0.5);
      }
    }
    for (const b of cm.bounces) {
      minX = Math.min(minX, b.lx - 0.6);
      maxX = Math.max(maxX, b.lx + 0.6);
      minY = Math.min(minY, b.ly - 0.6);
      maxY = Math.max(maxY, b.ly + 0.6);
    }

    const spanX = Math.max(3.5, maxX - minX + 1.8);
    const spanY = Math.max(3.5, maxY - minY + 1.8);
    const ppm = Math.min((w - 40) / spanX, (h - 32) / spanY, 34);
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const toX = (lx: number) => w * 0.5 + (lx - midX) * ppm;
    const toY = (ly: number) => h * 0.5 - (ly - midY) * ppm;

    // Subtle blueprint grid
    ctx.strokeStyle = 'rgba(56, 217, 245, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < w; gx += 24) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy < h; gy += 24) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Draw craft geometry in schematic meters
    ctx.save();
    ctx.translate(w * 0.5 - midX * ppm, h * 0.5 + midY * ppm);
    ctx.scale(ppm, -ppm);

    for (const f of cm.fixtures) {
      const caught = f.dustCount + f.microCount + f.smallCount;
      const hpFrac = f.maxHp > 0 ? f.hp / f.maxHp : 1;

      if (f.kind === 'truss' && f.a && f.b) {
        ctx.save();
        if (f.broken) ctx.globalAlpha = 0.35;
        drawSchematicTruss(ctx, f.a.x, f.a.y, f.b.x, f.b.y, f.broken ? pal.bad : undefined);
        ctx.restore();
      } else if (f.kind === 'panel' && f.a && f.b && f.material) {
        ctx.save();
        if (f.broken) ctx.globalAlpha = 0.35;
        drawSchematicPanel(ctx, f.a.x, f.a.y, f.b.x, f.b.y, f.thickness ?? 0.25, f.material, 1 - hpFrac);
        // Catch performance halo
        if (f.broken || caught > 0 || f.bouncedCount > 0) {
          ctx.strokeStyle = f.broken ? pal.bad : caught > 0 ? pal.good : pal.warn;
          ctx.lineWidth = 0.14;
          if (f.broken) ctx.setLineDash([0.2, 0.15]);
          ctx.beginPath();
          ctx.moveTo(f.a.x, f.a.y);
          ctx.lineTo(f.b.x, f.b.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      } else if (f.kind === 'part' && f.defId) {
        const def = PARTS[f.defId];
        if (!def) continue;
        ctx.save();
        ctx.translate(f.cx, f.cy);
        ctx.rotate(f.rotation);
        ctx.scale(1, -1);
        ctx.globalAlpha = f.broken ? 0.3 : 0.92;
        const spr = getPartSprite(def.id);
        if (spr) {
          ctx.drawImage(spr, -def.width * 0.5, -def.height * 0.5, def.width, def.height);
        }
        if (f.broken) {
          ctx.strokeStyle = pal.bad;
          ctx.lineWidth = 0.1;
          ctx.setLineDash([0.18, 0.14]);
          ctx.strokeRect(-def.width * 0.5 - 0.06, -def.height * 0.5 - 0.06, def.width + 0.12, def.height + 0.12);
          ctx.setLineDash([]);
        } else if (caught > 0) {
          ctx.strokeStyle = hpFrac < 0.55 ? pal.warn : pal.good;
          ctx.lineWidth = 0.11;
          ctx.strokeRect(-def.width * 0.5 - 0.06, -def.height * 0.5 - 0.06, def.width + 0.12, def.height + 0.12);
        }
        ctx.restore();
      }
    }
    ctx.restore();

    // Draw screen-space Catch Counts, Bounced Escape Counts, & Sheared Badges (clamped & collision-free!)
    ctx.save();
    ctx.font = 'bold 9.5px "Cascadia Code", monospace';
    const placedBoxes: { x: number; y: number; w: number; h: number }[] = [];
    const drawBadgePill = (rawX: number, rawY: number, txt: string, color: string) => {
      const tw = ctx.measureText(txt).width + 8;
      const th = 14;
      const bx = Math.max(4, Math.min(w - tw - 4, rawX - tw * 0.5));
      let by = Math.max(4, Math.min(h - th - 4, rawY - th * 0.5));
      // Nudge vertically if overlapping an existing badge pill
      for (let attempt = 0; attempt < 6; attempt++) {
        const hit = placedBoxes.find(
          (pb) => bx < pb.x + pb.w + 2 && bx + tw + 2 > pb.x && by < pb.y + pb.h + 2 && by + th + 2 > pb.y
        );
        if (!hit) break;
        const nextDown = hit.y + hit.h + 3;
        const nextUp = hit.y - th - 3;
        if (nextDown + th <= h - 4) by = nextDown;
        else if (nextUp >= 4) by = nextUp;
        else break;
      }
      placedBoxes.push({ x: bx, y: by, w: tw, h: th });
      ctx.fillStyle = 'rgba(7, 17, 28, 0.92)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.fillRect(bx, by, tw, th);
      ctx.strokeRect(bx, by, tw, th);
      ctx.fillStyle = color;
      ctx.fillText(txt, bx + 4, by + 10);
    };

    for (const f of cm.fixtures) {
      const caught = f.dustCount + f.microCount + f.smallCount;
      const sx = toX(f.cx);
      const sy = toY(f.cy);
      if (f.broken) {
        drawBadgePill(sx, sy - 6, '✕ SHEARED', pal.bad);
      } else if (caught > 0) {
        const partsTxt = [
          f.dustCount > 0 ? `${f.dustCount}gr` : '',
          f.microCount + f.smallCount > 0 ? `${f.microCount + f.smallCount}pc` : '',
          f.bouncedCount > 0 ? `↩${f.bouncedCount}` : '',
        ]
          .filter(Boolean)
          .join(' · ');
        drawBadgePill(sx, sy - 4, partsTxt, pal.good);
      } else if (f.bouncedCount > 0) {
        drawBadgePill(sx, sy - 4, `↩${f.bouncedCount} escaped`, pal.warn);
      }
    }

    // Bounce / Escape deflection vectors
    for (const b of cm.bounces.slice(0, 18)) {
      const bx = toX(b.lx);
      const by = toY(b.ly);
      const len = Math.max(0.1, Math.hypot(b.outVx, b.outVy));
      const dx = (b.outVx / len) * 22;
      const dy = -(b.outVy / len) * 22;

      ctx.strokeStyle = pal.bad;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + dx, by + dy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Impact ring + arrowhead
      ctx.fillStyle = pal.bad;
      ctx.beginPath();
      ctx.arc(bx, by, 2.8, 0, Math.PI * 2);
      ctx.fill();
      const ang = Math.atan2(dy, dx);
      ctx.beginPath();
      ctx.moveTo(bx + dx, by + dy);
      ctx.lineTo(bx + dx - Math.cos(ang - 0.5) * 6, by + dy - Math.sin(ang - 0.5) * 6);
      ctx.lineTo(bx + dx - Math.cos(ang + 0.5) * 6, by + dy - Math.sin(ang + 0.5) * 6);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
