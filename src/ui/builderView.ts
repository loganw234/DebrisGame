import { getAccessibility, getColorblindPalette } from '../game/accessibility';
import { sfx } from '../game/audio';
import {
  decodeBlueprintCode,
  encodeBlueprintCode,
  escapeHtml,
  sanitizeBlueprintName,
} from '../game/blueprintShare';
import { PANEL_MATERIALS } from '../game/config';
import {
  computeCraftStats,
  computeJointStressReport,
  computePartConnections,
  CraftStressReport,
  doesPartOverlapBlueprint,
  getAttachedSubtreeUids,
  getBlueprintAnchors,
  getPanelMassAndCost,
  getTrussMassAndCost,
  isDuplicateSpan,
  rotatePoint,
} from '../game/craftPhysics';
import {
  createBootstrapBlueprint,
  createStarterScoopBlueprint,
  getUnlockedPassives,
  PART_GROUPS,
  PARTS,
} from '../game/parts';
import {
  drawPartConnectionSeam,
  drawSchematicPanel,
  drawSchematicTruss,
  getPartSprite,
  getPartSvgMarkup,
  UI_ICONS,
} from '../game/svgAssets';
import {
  evaluateTutorialBuildStep,
  getTutorialTargetPlacement,
  isBuilderTutorialStep,
  TUTORIAL_BUILD_SPECS,
  TutorialBuildSpec,
} from '../game/tutorial';
import {
  AnchorRef,
  CraftBlueprint,
  GameState,
  PanelMaterialId,
} from '../game/types';

type BuilderTool =
  | { kind: 'select' }
  | { kind: 'part'; defId: string }
  | { kind: 'truss' }
  | { kind: 'panel' }
  | { kind: 'delete' };

interface MovingSubtree {
  rootUid: string;
  rootDefId: string;
  uids: Set<string>;
  originRootX: number;
  originRootY: number;
  originRootRot: number;
  deltaRot: number;
  origParts: { uid: string; x: number; y: number; rotation: number }[];
  origTrusses: { uid: string; a: AnchorRef; b: AnchorRef }[];
  origPanels: { uid: string; a: AnchorRef; b: AnchorRef }[];
}

export interface BuilderCallbacks {
  onChange: () => void;
  onGoFlightplan: () => void;
  onGoFlightplanTour?: () => void;
  onLaunchGuided?: () => void;
  onSkipTutorial?: () => void;
}

export class BuilderView {
  private root: HTMLElement;
  private state: GameState;
  private callbacks: BuilderCallbacks;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;

  private activeTab: 'rocket' | 'collector' | 'freeform' = 'rocket';
  private openPartGroups = new Set<string>(
    PART_GROUPS.filter((g) => g.defaultOpen).map((g) => g.id)
  );
  private tool: BuilderTool = { kind: 'select' };
  private partRotation = 0;
  private panelMaterial: PanelMaterialId = 'cork';
  private panelThickness = 0.28;
  private dragStartAnchor: AnchorRef | null = null;
  private movingSubtree: MovingSubtree | null = null;
  private mirrorSymmetry = false;
  private showStressOverlay = true;
  private shakeTest: {
    elapsed: number;
    duration: number;
    report: CraftStressReport;
    snappedPlayed: boolean;
  } | null = null;
  private lastShakeResult: { passed: boolean; text: string } | null = null;
  private shareFeedback: { tone: 'good' | 'warn' | 'bad'; text: string } | null = null;
  private cachedStressReport: CraftStressReport | null = null;
  private stressDirty = true;
  private lastDrawTs = performance.now();
  private hoverWorld: { x: number; y: number } | null = null;
  private rafId = 0;
  private pxPerMeter = 46;
  private camX = 0;
  private camY = 1.6;
  private uidCounter = 100;

  constructor(root: HTMLElement, state: GameState, callbacks: BuilderCallbacks) {
    this.root = root;
    this.state = state;
    this.callbacks = callbacks;
    this.syncTutorialState(false);
    this.renderShell();
    this.bindCanvasEvents();
    this.startLoop();
  }

  private isGuidedBuild(): boolean {
    return isBuilderTutorialStep(this.state.tutorialStep);
  }

  private syncTutorialState(playChime: boolean): void {
    if (!this.isGuidedBuild()) return;
    const prev = this.state.tutorialStep;
    const next = evaluateTutorialBuildStep(this.state.currentBlueprint, this.state.tutorialStep);
    this.state.tutorialStep = next;
    // Keep the player's guided starter prototype free ($0 launch cost)
    this.state.currentBlueprint.isBootstrap = true;

    if (next !== 'launch_ready' && next in TUTORIAL_BUILD_SPECS) {
      const spec = TUTORIAL_BUILD_SPECS[next as TutorialBuildSpec['step']];
      const target = getTutorialTargetPlacement(this.state.currentBlueprint, next);
      this.activeTab = spec.tab;
      this.tool = { kind: 'part', defId: spec.defId };
      this.partRotation = target?.rotation ?? 0;
    } else if (next === 'launch_ready') {
      this.tool = { kind: 'select' };
      this.partRotation = 0;
    }

    if (playChime && next !== prev) {
      if (next === 'launch_ready') sfx.playEjectPing();
      else sfx.playMagLatch();
    }
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('resize', this.handleResize);
  }

  private nextUid(prefix: string): string {
    this.uidCounter += 1;
    return `${prefix}_${Date.now().toString(36)}_${this.uidCounter}`;
  }

  private isTechUnlocked(techId?: string): boolean {
    if (!techId) return true;
    return this.state.unlockedTechIds.includes(techId);
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="workbench">
        <aside class="sidebar" id="builder-left"></aside>
        <div class="canvas-pane" id="builder-canvas-wrap">
          <div class="builder-toolbar" id="builder-toolbar"></div>
          <div class="tutorial-guide-host" id="builder-tutorial-host"></div>
          <canvas id="builder-canvas"></canvas>
          <div class="builder-banner" id="builder-banner">
            Empty Hand: LMB Click Part to Move Subtree · RMB Empty: Deselect · RMB Part: Delete · [R] Rotate · [X] Mirror Symmetry
          </div>
        </div>
        <aside class="sidebar right" id="builder-right"></aside>
      </div>
    `;

    this.canvas = this.root.querySelector('#builder-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);

    this.renderLeftSidebar();
    this.renderToolbar();
    this.renderTutorialGuide();
    this.renderRightSidebar();
  }

  private renderTutorialGuide(): void {
    const host = this.root.querySelector('#builder-tutorial-host') as HTMLElement | null;
    const banner = this.root.querySelector('#builder-banner') as HTMLElement | null;
    if (!host) return;
    if (!this.isGuidedBuild()) {
      host.innerHTML = '';
      if (banner) {
        banner.textContent =
          'Empty Hand: LMB Click Part to Move Subtree · RMB Empty: Deselect · RMB Part: Delete · [R] Rotate · [X] Mirror Symmetry';
      }
      return;
    }

    const step = this.state.tutorialStep!;
    if (banner) {
      banner.textContent =
        step === 'launch_ready'
          ? 'Guided Onboarding: Your free prototype is ready! Click Launch First Mission to let Autopilot fly your first orbit.'
          : 'Guided Build: Left-click directly on the pulsing cyan outline to snap each part onto your free prototype.';
    }

    if (step === 'launch_ready') {
      host.innerHTML = `
        <div class="tutorial-card ready">
          <div class="tutorial-card-top">
            <span class="badge green">PROTOTYPE READY · $0 LAUNCH</span>
            <button class="btn" id="tut-skip-btn" style="padding:2px 8px;font-size:10px;">Skip Tutorial</button>
          </div>
          <div class="tutorial-card-title">Free Cork-Dart Assembled!</div>
          <div class="tutorial-card-body">
            A recovery pod, a rocket, a parachute, and a piece of cork. Next, let's take a quick 3-step tour of the <strong>Flightplan Map</strong> to see your planned orbit and launch checklist!
          </div>
          <div class="tutorial-card-actions">
            <button class="btn success" id="tut-launch-now" style="padding:8px 16px;font-size:12.5px;">
              ▶ NEXT: FLIGHTPLAN MAP →
            </button>
          </div>
        </div>
      `;
      host.querySelector('#tut-launch-now')?.addEventListener('click', () => {
        if (this.callbacks.onGoFlightplanTour) this.callbacks.onGoFlightplanTour();
        else this.callbacks.onGoFlightplan();
      });
      host.querySelector('#tut-skip-btn')?.addEventListener('click', () => {
        this.callbacks.onSkipTutorial?.();
      });
      return;
    }

    const spec = TUTORIAL_BUILD_SPECS[step as TutorialBuildSpec['step']];
    if (!spec) {
      host.innerHTML = '';
      return;
    }
    const dots = [1, 2, 3, 4, 5]
      .map(
        (n) =>
          `<span class="tut-dot ${n < spec.stepNum ? 'done' : n === spec.stepNum ? 'active' : ''}"></span>`
      )
      .join('');

    host.innerHTML = `
      <div class="tutorial-card">
        <div class="tutorial-card-top">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="badge cyan">GUIDED BUILD · ${spec.stepNum}/${spec.totalSteps}</span>
            <div class="tut-dots">${dots}</div>
          </div>
          <button class="btn" id="tut-skip-btn" style="padding:2px 8px;font-size:10px;">Skip Tutorial</button>
        </div>
        <div class="tutorial-card-title">${spec.title}</div>
        <div class="tutorial-card-body">${spec.instruction}</div>
        <div class="tutorial-gc-quote">GROUND CONTROL: “${spec.groundControlNote}”</div>
      </div>
    `;
    host.querySelector('#tut-skip-btn')?.addEventListener('click', () => {
      this.callbacks.onSkipTutorial?.();
    });
  }

  private handleResize = (): void => {
    if (!this.canvas) return;
    const parent = this.canvas.parentElement!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.max(1, Math.floor(parent.clientWidth * dpr));
    this.canvas.height = Math.max(1, Math.floor(parent.clientHeight * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (document.activeElement?.tagName === 'INPUT') return;
    if (e.key === 'r' || e.key === 'R') {
      if (this.movingSubtree) {
        this.movingSubtree.deltaRot = (this.movingSubtree.deltaRot - Math.PI / 4) % (Math.PI * 2);
        if (this.hoverWorld) this.updateMovingSubtreePosition(this.hoverWorld);
      } else {
        this.partRotation = (this.partRotation - Math.PI / 4) % (Math.PI * 2);
      }
    } else if (e.key === 'x' || e.key === 'X') {
      this.mirrorSymmetry = !this.mirrorSymmetry;
      this.renderToolbar();
    } else if (e.key === 'Escape') {
      if (this.movingSubtree) {
        this.cancelMovingSubtree();
      } else {
        this.dragStartAnchor = null;
        this.tool = { kind: 'select' };
        this.renderLeftSidebar();
        this.renderToolbar();
      }
    }
  };

  private renderToolbar(): void {
    const tb = this.root.querySelector('#builder-toolbar') as HTMLElement;
    if (this.isGuidedBuild()) {
      tb.style.display = 'none';
      return;
    }
    tb.style.display = 'flex';
    tb.innerHTML = `
      <button class="btn ${this.tool.kind === 'select' ? 'primary' : ''}" data-act="mode-select">${UI_ICONS.autopilot}<span>Move</span></button>
      <button class="btn ${this.tool.kind === 'part' ? 'primary' : ''}" data-act="mode-part">${UI_ICONS.parts}<span>Parts</span></button>
      <button class="btn ${this.tool.kind === 'truss' ? 'primary' : ''}" data-act="mode-truss">${UI_ICONS.truss}<span>Truss</span></button>
      <button class="btn ${this.tool.kind === 'panel' ? 'primary' : ''}" data-act="mode-panel">${UI_ICONS.panel}<span>Panel</span></button>
      <button class="btn ${this.tool.kind === 'delete' ? 'danger' : ''}" data-act="mode-delete">${UI_ICONS.trash}<span>Delete</span></button>
      <button class="btn" data-act="rotate">${UI_ICONS.rotate}<span>Rotate [R]</span></button>
      <button class="btn ${this.mirrorSymmetry ? 'primary' : ''}" data-act="symmetry">${UI_ICONS.symmetry}<span>Mirror [X]: ${this.mirrorSymmetry ? 'ON' : 'OFF'}</span></button>
      <button class="btn ${this.showStressOverlay ? 'primary' : ''}" data-act="stress" title="Color joints by predicted launch bending load"><span>Stress: ${this.showStressOverlay ? 'ON' : 'OFF'}</span></button>
      <button class="btn amber" data-act="shake-test" title="Run a free 2-second launch thrust & vibration test on the bench!"><span>⚡ ${this.shakeTest ? 'Testing…' : 'Shake Test'}</span></button>
    `;
    tb.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.getAttribute('data-act');
        if (act === 'symmetry') {
          this.mirrorSymmetry = !this.mirrorSymmetry;
          this.renderToolbar();
          return;
        }
        if (act === 'stress') {
          this.showStressOverlay = !this.showStressOverlay;
          this.renderToolbar();
          return;
        }
        if (act === 'shake-test') {
          this.startShakeTest();
          return;
        }
        if (this.movingSubtree) this.cancelMovingSubtree();
        this.dragStartAnchor = null;
        if (act === 'mode-select') {
          this.tool = { kind: 'select' };
        } else if (act === 'mode-part') {
          this.tool = { kind: 'part', defId: 'cork_bumper' };
        } else if (act === 'mode-truss') {
          this.activeTab = 'freeform';
          this.tool = { kind: 'truss' };
        } else if (act === 'mode-panel') {
          this.activeTab = 'freeform';
          this.tool = { kind: 'panel' };
        } else if (act === 'mode-delete') {
          this.tool = { kind: 'delete' };
        } else if (act === 'rotate') {
          this.partRotation = (this.partRotation - Math.PI / 4) % (Math.PI * 2);
        }
        this.renderLeftSidebar();
        this.renderToolbar();
      });
    });
  }

  private getStressReport(): CraftStressReport {
    if (this.stressDirty || !this.cachedStressReport) {
      this.cachedStressReport = computeJointStressReport(
        this.state.currentBlueprint,
        this.state.scaleConfig,
        this.state.unlockedTechIds
      );
      this.stressDirty = false;
    }
    return this.cachedStressReport;
  }

  private markBlueprintModified(clearShake = true): void {
    this.stressDirty = true;
    if (clearShake) {
      this.lastShakeResult = null;
      if (this.shakeTest) {
        this.shakeTest = null;
        this.renderToolbar();
      }
    }
    this.callbacks.onChange();
  }

  public triggerShakeTest(): void {
    this.startShakeTest();
  }

  public setStressOverlay(enabled: boolean): void {
    this.showStressOverlay = enabled;
    this.renderToolbar();
  }

  public refreshFromState(): void {
    this.stressDirty = true;
    this.lastShakeResult = null;
    this.shakeTest = null;
    this.renderToolbar();
    this.renderLeftSidebar();
    this.renderRightSidebar();
  }

  private startShakeTest(): void {
    const bp = this.state.currentBlueprint;
    if (bp.parts.length === 0) return;
    this.stressDirty = true;
    const report = this.getStressReport();
    this.shakeTest = {
      elapsed: 0,
      duration: 2.2,
      report,
      snappedPlayed: false,
    };
    this.lastShakeResult = null;
    sfx.playMetalClank(false);
    this.renderToolbar();
  }

  private renderLeftSidebar(): void {
    const el = this.root.querySelector('#builder-left') as HTMLElement;

    if (this.isGuidedBuild()) {
      const step = this.state.tutorialStep!;
      const orderedSteps: TutorialBuildSpec['step'][] = [
        'build_pod',
        'build_tank',
        'build_engine',
        'build_chute',
        'build_cork',
      ];
      const activeSpec =
        step !== 'launch_ready' ? TUTORIAL_BUILD_SPECS[step as TutorialBuildSpec['step']] : null;
      const activeDef = activeSpec ? PARTS[activeSpec.defId] : null;

      const checklistHtml = orderedSteps
        .map((st) => {
          const sp = TUTORIAL_BUILD_SPECS[st];
          const def = PARTS[sp.defId];
          const done = step === 'launch_ready' || (activeSpec ? sp.stepNum < activeSpec.stepNum : false);
          const current = activeSpec?.step === st;
          return `
            <div class="tut-check-row ${done ? 'done' : current ? 'current' : ''}">
              <span class="mono">${done ? '✓' : current ? '▶' : '○'}</span>
              <span>${def?.name ?? sp.defId}</span>
            </div>
          `;
        })
        .join('');

      el.innerHTML = `
        <div class="panel-section">
          <div class="section-title">Free Prototype Parts</div>
          <div class="part-desc">
            We've narrowed the bench to just the 5 parts needed for your first cleanup dart. Full custom parts, wings, and freeform tools unlock right after launch #1!
          </div>
          ${
            activeDef
              ? `
                <div class="part-card selected" style="border-color:var(--cyan);box-shadow:0 0 12px rgba(56,217,245,0.2);">
                  <div class="part-thumb">${getPartSvgMarkup(activeDef.id)}</div>
                  <div class="part-meta">
                    <div class="part-name">
                      <span>${activeDef.name}</span>
                      <span class="badge green">IN HAND</span>
                    </div>
                    <div class="part-desc">${activeDef.description}</div>
                    <div class="part-tags">FREE PROTOTYPE PART</div>
                  </div>
                </div>
              `
              : `<div class="feed-toast good" style="width:100%;">✓ All 5 prototype parts bolted on!</div>`
          }
        </div>
        <div class="panel-section">
          <div class="section-title">Assembly Checklist</div>
          <div style="display:flex;flex-direction:column;gap:5px;">
            ${checklistHtml}
          </div>
        </div>
      `;
      return;
    }

    const passives = getUnlockedPassives(this.state.unlockedTechIds);

    const renderPartCard = (p: (typeof PARTS)[string]) => {
      const unlocked = this.isTechUnlocked(p.unlockTechId);
      const selected = this.tool.kind === 'part' && this.tool.defId === p.id;
      const effectiveCost =
        p.id === 'cork_bumper' ? Math.round(p.cost * passives.corkCostMul) : p.cost;
      const tag = p.fuelCapacity
        ? `Fuel ${p.fuelCapacity}kg · $${effectiveCost}`
        : p.thrust
          ? `Thrust ${(p.thrust / 1000).toFixed(0)}kN · Isp ${p.isp} · $${effectiveCost}`
          : p.grappleRange
            ? `${p.grappleRange}m Tether Winch [RMB/E] · $${effectiveCost}`
            : p.laserRange
              ? `${p.laserRange}m Laser (0 Ammo) · $${effectiveCost}`
              : p.netCharges
                ? `${p.netCharges} Capture Nets [N] · $${effectiveCost}`
                : p.heatShieldFactor
                  ? `-${Math.round((1 - p.heatShieldFactor) * 100)}% Re-Entry Heat · $${effectiveCost}`
                  : p.magClampCapacity
                    ? `Clamps ${p.magClampCapacity} large obj · $${effectiveCost}`
                    : p.dragSailCharges
                      ? `${p.dragSailCharges} Drag-Sails [V] · $${effectiveCost}`
                      : p.ammoCapacity
                        ? `${p.ammoCapacity} rds · ${p.pdRange ?? 58}m PD · $${effectiveCost}`
                        : p.chuteDrag
                          ? `Chute drag ${p.chuteDrag} · $${effectiveCost}`
                          : p.rcsTorque && p.category === 'rcs'
                            ? `Torque ${(p.rcsTorque / 1000).toFixed(1)}k · $${effectiveCost}`
                            : p.captureMaterial
                              ? `Capture (${p.captureMaterial}) · $${effectiveCost}`
                              : `HP ${p.hp} · ${p.mass}kg · $${effectiveCost}`;
      return `
        <div class="part-card ${selected ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-part="${p.id}">
          <div class="part-thumb">${getPartSvgMarkup(p.id)}</div>
          <div class="part-meta">
            <div class="part-name">
              <span>${p.name}</span>
              ${unlocked ? '' : '<span class="badge violet">R&amp;D</span>'}
            </div>
            <div class="part-desc">${p.description}</div>
            <div class="part-tags">${tag}</div>
          </div>
        </div>
      `;
    };

    const renderGroupedParts = (setName: 'rocket' | 'collector'): string => {
      const groups = PART_GROUPS.filter((g) => g.set === setName);
      // Ensure whichever group holds the currently selected part is expanded
      if (this.tool.kind === 'part') {
        const owner = groups.find((g) => g.partIds.includes((this.tool as { kind: 'part'; defId: string }).defId));
        if (owner) this.openPartGroups.add(owner.id);
      }
      return `
        <div class="part-groups">
          ${groups
            .map((g) => {
              const items = g.partIds.map((id) => PARTS[id]).filter(Boolean);
              const unlockedCount = items.filter((p) => this.isTechUnlocked(p.unlockTechId)).length;
              const isOpen = this.openPartGroups.has(g.id);
              const hasSelected =
                this.tool.kind === 'part' && g.partIds.includes(this.tool.defId);
              return `
                <div class="part-group ${isOpen ? 'open' : ''} ${hasSelected ? 'has-selected' : ''}">
                  <button class="part-group-hdr" type="button" data-toggle-group="${g.id}">
                    <span class="part-group-chevron">${isOpen ? '▾' : '▸'}</span>
                    <span class="part-group-title">${g.label}</span>
                    <span class="part-group-count mono">${unlockedCount}/${items.length}</span>
                  </button>
                  ${
                    isOpen
                      ? `<div class="part-group-body"><div class="part-list">${items.map(renderPartCard).join('')}</div></div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      `;
    };

    let bodyHtml = '';
    if (this.activeTab === 'rocket') {
      bodyHtml = renderGroupedParts('rocket');
    } else if (this.activeTab === 'collector') {
      bodyHtml = renderGroupedParts('collector');
    } else {
      const matCards = Object.values(PANEL_MATERIALS)
        .map((m) => {
          const unlocked = this.isTechUnlocked(m.unlockTechId);
          const sel = this.panelMaterial === m.id;
          return `
            <div class="part-card ${sel ? 'selected' : ''} ${unlocked ? '' : 'locked'}" data-mat="${m.id}">
              <div class="part-thumb" style="border-color:${m.stroke};background:${m.fill};color:${m.stroke};font-family:var(--font-mono);font-size:10px;font-weight:700;">
                ${m.id.slice(0, 4).toUpperCase()}
              </div>
              <div class="part-meta">
                <div class="part-name">
                  <span>${m.name}</span>
                  ${unlocked ? '' : '<span class="badge violet">R&amp;D</span>'}
                </div>
                <div class="part-desc">${m.description}</div>
                <div class="part-tags">$${m.costPerMeter}/m · HP ${m.hpPerThickness}</div>
              </div>
            </div>
          `;
        })
        .join('');

      bodyHtml = `
        <div class="panel-section">
          <div class="section-title">Freeform Mode</div>
          <div class="btn-row">
            <button class="btn ${this.tool.kind === 'truss' ? 'primary' : ''}" data-free="truss">Truss Strut</button>
            <button class="btn ${this.tool.kind === 'panel' ? 'primary' : ''}" data-free="panel">Scoop Panel</button>
          </div>
          <div class="part-desc">
            Click any hardpoint/anchor dot, then click a second anchor or constrained grid point (max 4.5 m span) to bridge struts or angled scoop walls.
          </div>
        </div>
        <div class="panel-section">
          <div class="section-title">Panel Thickness <span>${(this.panelThickness * 100).toFixed(0)} cm</span></div>
          <input type="range" id="panel-thick-slider" min="0.14" max="0.50" step="0.02" value="${this.panelThickness}" />
          <div class="part-desc">Thicker panels absorb harder strikes &amp; hold more embedded micro-debris, at higher mass and cost.</div>
        </div>
        <div class="panel-section">
          <div class="section-title">Panel Material</div>
          <div class="part-list">${matCards}</div>
        </div>
      `;
    }

    el.innerHTML = `
      <div class="panel-section">
        <div class="section-title">Hybrid Part Sets</div>
        <div class="btn-row">
          <button class="btn ${this.activeTab === 'rocket' ? 'primary' : ''}" data-tab="rocket">Rocket</button>
          <button class="btn ${this.activeTab === 'collector' ? 'primary' : ''}" data-tab="collector">Collector</button>
          <button class="btn ${this.activeTab === 'freeform' ? 'primary' : ''}" data-tab="freeform">Freeform</button>
        </div>
      </div>
      ${bodyHtml}
      <div class="panel-section">
        <div class="section-title">Starter Presets</div>
        <div class="btn-row">
          <button class="btn amber" data-preset="bootstrap">Free Bootstrap ($0)</button>
        </div>
        <div class="btn-row">
          <button class="btn" data-preset="scoop">Cork-Scoop Mk1</button>
          <button class="btn danger" data-preset="clear">Clear</button>
        </div>
      </div>
    `;

    el.querySelectorAll('[data-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        this.activeTab = b.getAttribute('data-tab') as 'rocket' | 'collector' | 'freeform';
        if (this.activeTab === 'freeform' && this.tool.kind === 'part') {
          this.tool = { kind: 'panel' };
        }
        this.renderLeftSidebar();
        this.renderToolbar();
      });
    });

    el.querySelectorAll('[data-toggle-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gid = btn.getAttribute('data-toggle-group')!;
        if (this.openPartGroups.has(gid)) {
          this.openPartGroups.delete(gid);
        } else {
          this.openPartGroups.add(gid);
        }
        this.renderLeftSidebar();
      });
    });

    el.querySelectorAll('[data-part]').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.getAttribute('data-part')!;
        const def = PARTS[id];
        if (!def || !this.isTechUnlocked(def.unlockTechId)) return;
        if (this.movingSubtree) this.cancelMovingSubtree();
        this.tool = { kind: 'part', defId: id };
        this.dragStartAnchor = null;
        this.renderLeftSidebar();
        this.renderToolbar();
      });
    });

    el.querySelectorAll('[data-free]').forEach((b) => {
      b.addEventListener('click', () => {
        if (this.movingSubtree) this.cancelMovingSubtree();
        const k = b.getAttribute('data-free') as 'truss' | 'panel';
        this.tool = { kind: k };
        this.dragStartAnchor = null;
        this.renderLeftSidebar();
        this.renderToolbar();
      });
    });

    el.querySelectorAll('[data-mat]').forEach((card) => {
      card.addEventListener('click', () => {
        const m = card.getAttribute('data-mat') as PanelMaterialId;
        if (!this.isTechUnlocked(PANEL_MATERIALS[m].unlockTechId)) return;
        if (this.movingSubtree) this.cancelMovingSubtree();
        this.panelMaterial = m;
        this.tool = { kind: 'panel' };
        this.renderLeftSidebar();
        this.renderToolbar();
      });
    });

    const slider = el.querySelector('#panel-thick-slider') as HTMLInputElement | null;
    if (slider) {
      slider.addEventListener('input', () => {
        this.panelThickness = Number(slider.value);
        this.renderLeftSidebar();
      });
    }

    el.querySelectorAll('[data-preset]').forEach((b) => {
      b.addEventListener('click', () => {
        this.movingSubtree = null;
        const p = b.getAttribute('data-preset');
        if (p === 'bootstrap') {
          this.state.currentBlueprint = createBootstrapBlueprint();
        } else if (p === 'scoop') {
          this.state.currentBlueprint = createStarterScoopBlueprint();
        } else if (p === 'clear') {
          this.state.currentBlueprint = {
            id: this.nextUid('bp'),
            name: 'Custom Rig',
            advancedStaging: this.state.currentBlueprint.advancedStaging,
            isBootstrap: false,
            parts: [{ uid: this.nextUid('p'), defId: 'pod_starter', x: 0, y: 1.5, rotation: 0, stage: 2 }],
            trusses: [],
            panels: [],
          };
        }
        this.dragStartAnchor = null;
        this.markBlueprintModified(true);
        this.renderRightSidebar();
      });
    });
  }

  private renderRightSidebar(): void {
    const el = this.root.querySelector('#builder-right') as HTMLElement;
    const bp = this.state.currentBlueprint;
    const stats = computeCraftStats(bp, this.state.scaleConfig, this.state.unlockedTechIds);

    if (this.isGuidedBuild()) {
      const ready = this.state.tutorialStep === 'launch_ready';
      el.innerHTML = `
        <div class="panel-section">
          <div class="section-title">First Prototype Telemetry</div>
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>${escapeHtml(bp.name)}</strong>
            <span class="badge amber">$0 FREE</span>
          </div>
          <div class="kv-grid" style="margin-top:4px;">
            <span class="k">Parts Installed</span>
            <span class="v val-cyan">${bp.parts.length} / 5</span>
            <span class="k">Liftoff TWR</span>
            <span class="v ${stats.twr >= 1.15 ? 'val-green' : 'muted'}">${stats.hasEngine ? stats.twr.toFixed(2) : '—'}</span>
            <span class="k">Orbital Reach (Δv)</span>
            <span class="v val-cyan">${stats.fuelMass > 0 ? `${Math.round(stats.deltaV)} m/s` : '—'}</span>
            <span class="k">Launch Cost</span>
            <span class="v val-green">$0 (Free)</span>
          </div>
        </div>
        <div class="panel-section">
          <div class="section-title">First Flight Brief</div>
          <div class="part-desc">
            <strong>Autopilot</strong> is already set up to fly a gentle loop through Very Low Earth Orbit (VLEO), sweep gleaming dust onto your cork nose, and bring you safely down under parachute.
          </div>
          ${
            ready
              ? `<button class="btn success" id="tut-right-launch" style="padding:11px;font-size:12.5px;margin-top:4px;">▶ NEXT: FLIGHTPLAN MAP →</button>`
              : `<div class="feed-toast info" style="width:100%;">Follow the pulsing cyan guide on the canvas to finish assembling your rocket.</div>`
          }
        </div>
      `;
      el.querySelector('#tut-right-launch')?.addEventListener('click', () => {
        if (this.callbacks.onGoFlightplanTour) this.callbacks.onGoFlightplanTour();
        else this.callbacks.onGoFlightplan();
      });
      return;
    }

    const stress = this.getStressReport();
    const stressWarnings = [...stats.warnings];
    if (stress.maxLoadRatio > 0.95) {
      stressWarnings.push(
        `Peak launch joint stress ${Math.round(stress.maxLoadRatio * 100)}% @ ${stress.launchG.toFixed(1)}G — brace wide wings with trusses or use a gentler engine!`
      );
    }

    const warningsHtml = stressWarnings.length
      ? stressWarnings.map((w) => `<div class="feed-toast warn" style="width:100%">⚠ ${escapeHtml(w)}</div>`).join('')
      : `<div class="feed-toast good" style="width:100%">✓ Flight-ready geometry, thrust &amp; joint stress</div>`;

    const shakeBannerHtml = this.lastShakeResult
      ? `<div class="feed-toast ${this.lastShakeResult.passed ? 'good' : 'bad'}" style="width:100%;">${escapeHtml(this.lastShakeResult.text)}</div>`
      : '';
    const shareBannerHtml = this.shareFeedback
      ? `<div class="feed-toast ${this.shareFeedback.tone}" style="width:100%;">${escapeHtml(this.shareFeedback.text)}</div>`
      : '';

    const stagingListHtml = bp.advancedStaging
      ? `
        <div class="divider"></div>
        <div class="part-desc">Assign stage order (0 = Launch, 1 = Orbital, 2 = Recovery):</div>
        <div style="display:flex;flex-direction:column;gap:4px;max-height:170px;overflow-y:auto;">
          ${bp.parts
            .map((p) => {
              const def = PARTS[p.defId];
              return `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-family:var(--font-mono);font-size:10.5px;">
                  <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${def?.name ?? p.defId}</span>
                  <select data-stage-uid="${p.uid}" style="padding:2px 4px;font-size:10px;">
                    <option value="0" ${p.stage === 0 ? 'selected' : ''}>S0 Launch</option>
                    <option value="1" ${p.stage === 1 ? 'selected' : ''}>S1 Orbit</option>
                    <option value="2" ${p.stage === 2 ? 'selected' : ''}>S2 Chute</option>
                  </select>
                </div>
              `;
            })
            .join('')}
        </div>
      `
      : `<div class="part-desc">Simple Mode handles ascent burn and atmospheric chute deployment cleanly so you can focus on contraption shape and debris sweeping.</div>`;

    const savedList = this.state.savedBlueprints ?? [];
    const hangarHtml = savedList.length
      ? savedList
          .map((sb) => {
            const st = computeCraftStats(sb, this.state.scaleConfig);
            const active = sb.id === bp.id;
            return `
              <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;padding:4px 6px;border:1px solid ${active ? 'var(--cyan)' : 'var(--border)'};border-radius:4px;background:rgba(8,15,24,0.75);">
                <div style="min-width:0;flex:1;">
                  <div class="mono" style="font-size:10.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${active ? 'var(--cyan)' : 'var(--text)'};">${escapeHtml(sb.name)}</div>
                  <div class="mono muted" style="font-size:9.5px;">$${st.totalCost} · ${Math.round(st.deltaV)} m/s${st.autopilotCapable ? ' · AUTO' : ''}</div>
                </div>
                <button class="btn ${active ? '' : 'primary'}" data-load-bp="${escapeHtml(sb.id)}" style="padding:2px 6px;font-size:10px;">Load</button>
                <button class="btn danger" data-del-bp="${escapeHtml(sb.id)}" style="padding:2px 5px;font-size:10px;" title="Delete saved blueprint">×</button>
              </div>
            `;
          })
          .join('')
      : `<div class="part-desc" style="font-size:10.5px;">Save multiple specialized craft (e.g. VLEO Sweeper, GEO Armored Tug) — saved ships can also be assigned to Autonomous Launch Pads!</div>`;

    el.innerHTML = `
      <div class="panel-section">
        <div class="section-title">Craft Identity &amp; Hangar</div>
        <input id="bp-name-input" type="text" value="${escapeHtml(bp.name)}" style="background:var(--bg);color:var(--text);border:1px solid var(--border-bright);border-radius:4px;padding:6px 8px;font-family:var(--font-mono);font-size:12px;" />
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          ${bp.isBootstrap ? '<span class="badge amber">Free Bootstrap ($0)</span>' : '<span class="badge cyan">Custom Design</span>'}
          <div style="display:flex;gap:4px;">
            <button class="btn primary" id="btn-save-bp" style="padding:3px 7px;font-size:10px;">Save</button>
            <button class="btn" id="btn-save-new-bp" style="padding:3px 7px;font-size:10px;" title="Save a separate copy in Hangar">Save Copy</button>
          </div>
        </div>
        <div class="btn-row" style="margin-top:2px;">
          <button class="btn" id="btn-copy-bp-code" style="padding:3px 7px;font-size:10px;flex:1;" title="Copy a compact DG1:... blueprint share code to clipboard">📋 Copy Code</button>
          <button class="btn" id="btn-import-bp-code" style="padding:3px 7px;font-size:10px;flex:1;" title="Paste a DG1:... blueprint code from another player">📥 Import Code</button>
        </div>
        ${shareBannerHtml}
        <div style="display:flex;flex-direction:column;gap:4px;max-height:122px;overflow-y:auto;margin-top:2px;">
          ${hangarHtml}
        </div>
      </div>

      <div class="panel-section">
        <div class="section-title">Engineering Telemetry</div>
        <div class="field">
          <div class="field-label"><span>Liftoff Thrust-to-Weight (TWR)</span><span class="${stats.twr < 1.15 ? 'val-red' : 'val-green'}">${stats.twr.toFixed(2)}</span></div>
          <div class="bar-track"><div class="bar-fill ${stats.twr < 1.15 ? 'red' : stats.twr < 1.7 ? 'amber' : 'green'}" style="width:${Math.min(100, Math.round((stats.twr / 3.5) * 100))}%;"></div></div>
        </div>
        <div class="field">
          <div class="field-label"><span>Orbital Reach (Δv Budget)</span><span class="val-cyan">${Math.round(stats.deltaV)} m/s</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.round((stats.deltaV / 650) * 100))}%;"></div></div>
        </div>
        <div class="field">
          <div class="field-label">
            <span>Peak Launch Joint Load (${stress.launchG.toFixed(1)}G)</span>
            <span class="${stress.maxLoadRatio > 0.95 ? 'val-red' : stress.maxLoadRatio >= 0.55 ? 'val-amber' : 'val-green'}">${Math.round(stress.maxLoadRatio * 100)}%</span>
          </div>
          <div class="bar-track"><div class="bar-fill ${stress.maxLoadRatio > 0.95 ? 'red' : stress.maxLoadRatio >= 0.55 ? 'amber' : 'green'}" style="width:${Math.min(100, Math.round(stress.maxLoadRatio * 100))}%;"></div></div>
          <div class="mono muted" style="font-size:9.5px;margin-top:2px;">Archetype: ${stress.archetypeLabel}</div>
        </div>
        <div class="kv-grid">
          <span class="k">${this.state.skyLockdownActive && !this.state.isSandbox ? 'Launch Cost (+35% Ins)' : 'Build Cost'}</span>
          <span class="v ${!this.state.isSandbox && Math.round(stats.totalCost * (this.state.skyLockdownActive ? 1.35 : 1)) > this.state.cash ? 'val-red' : 'val-green'}">${this.state.isSandbox ? `$0 (Sandbox)` : `$${Math.round(stats.totalCost * (this.state.skyLockdownActive ? 1.35 : 1))}`}</span>
          <span class="k">Wet / Dry Mass</span>
          <span class="v">${Math.round(stats.wetMass)} / ${Math.round(stats.dryMass)} kg</span>
          <span class="k">Propellant</span>
          <span class="v val-cyan">${Math.round(stats.fuelMass)} kg</span>
          <span class="k">CoM Offset X</span>
          <span class="v ${Math.abs(stats.comX) > 0.65 ? 'val-amber' : ''}">${stats.comX.toFixed(2)} m</span>
          <span class="k">CoT Torque Arm</span>
          <span class="v ${stats.thrustTorqueOffset > 0.35 ? 'val-red' : stats.thrustTorqueOffset > 0.16 ? 'val-amber' : 'val-green'}">${stats.hasEngine ? `${stats.thrustTorqueOffset.toFixed(2)} m` : '—'}</span>
          <span class="k">Aero Drag</span>
          <span class="v ${stats.dragRating === 'Flying Barn' ? 'val-red' : stats.dragRating === 'High Drag' ? 'val-amber' : stats.dragRating === 'Sleek' ? 'val-green' : 'val-cyan'}">${stats.dragRating} (${stats.dragIndex.toFixed(2)}×)</span>
          <span class="k">Parts / Trusses / Panels</span>
          <span class="v">${bp.parts.length} / ${bp.trusses.length} / ${bp.panels.length}</span>
          <span class="k">Autopilot Rated</span>
          <span class="v ${stats.autopilotCapable ? 'val-violet' : 'muted'}">${stats.autopilotCapable ? 'YES' : 'No'}</span>
        </div>
      </div>

      <div class="panel-section">
        <div class="section-title">Staging Mode</div>
        <div class="btn-row">
          <button class="btn ${!bp.advancedStaging ? 'primary' : ''}" data-stg="simple">Simple</button>
          <button class="btn ${bp.advancedStaging ? 'primary' : ''}" data-stg="advanced">Advanced</button>
        </div>
        ${stagingListHtml}
      </div>

      <div class="panel-section">
        <div class="section-title">Preflight &amp; Shake Checks</div>
        ${shakeBannerHtml}
        ${warningsHtml}
      </div>

      <button class="btn success" id="btn-to-flightplan" style="padding:10px;font-size:12px;">
        NEXT: FLIGHTPLAN &amp; LAUNCH →
      </button>
    `;

    const nameInput = el.querySelector('#bp-name-input') as HTMLInputElement;
    nameInput.addEventListener('input', () => {
      bp.name = sanitizeBlueprintName(nameInput.value, 'Unnamed Rig');
      bp.isBootstrap = false;
      this.callbacks.onChange();
    });

    const saveCurrentBp = (asNew: boolean) => {
      if (!this.state.savedBlueprints) this.state.savedBlueprints = [];
      const clone: CraftBlueprint = JSON.parse(JSON.stringify(this.state.currentBlueprint));
      if (asNew || clone.id === 'bp_bootstrap' || clone.id === 'bp_scoop_mk1') {
        clone.id = this.nextUid('bp');
        this.state.currentBlueprint.id = clone.id;
      }
      const existingIdx = this.state.savedBlueprints.findIndex((x) => x.id === clone.id);
      if (existingIdx >= 0) {
        this.state.savedBlueprints[existingIdx] = clone;
      } else {
        this.state.savedBlueprints.push(clone);
      }
      this.callbacks.onChange();
      this.renderRightSidebar();
    };

    el.querySelector('#btn-save-bp')?.addEventListener('click', () => saveCurrentBp(false));
    el.querySelector('#btn-save-new-bp')?.addEventListener('click', () => saveCurrentBp(true));

    el.querySelector('#btn-copy-bp-code')?.addEventListener('click', async () => {
      const code = encodeBlueprintCode(this.state.currentBlueprint);
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(code);
          this.shareFeedback = { tone: 'good', text: `✓ Copied blueprint code (${code.length} chars) to clipboard!` };
        } else {
          window.prompt('Copy your DebrisGame blueprint share code:', code);
          this.shareFeedback = { tone: 'good', text: '✓ Blueprint code ready to copy!' };
        }
      } catch {
        window.prompt('Copy your DebrisGame blueprint share code:', code);
        this.shareFeedback = { tone: 'good', text: '✓ Blueprint code shown for manual copy.' };
      }
      this.renderRightSidebar();
    });

    el.querySelector('#btn-import-bp-code')?.addEventListener('click', () => {
      const raw = window.prompt('Paste a DebrisGame blueprint code (DG1:...):');
      if (!raw) return;
      const res = decodeBlueprintCode(raw, this.state.unlockedTechIds);
      if (res.error || !res.blueprint) {
        this.shareFeedback = { tone: 'bad', text: `⚠ ${res.error ?? 'Invalid blueprint code.'}` };
        this.renderRightSidebar();
        return;
      }
      if (res.lockedParts && res.lockedParts.length > 0) {
        this.shareFeedback = {
          tone: 'warn',
          text: `⚠ Requires un-researched R&D parts: ${res.lockedParts.slice(0, 3).join(', ')}`,
        };
        this.renderRightSidebar();
        return;
      }
      if (
        this.state.currentBlueprint.parts.length > 0 &&
        !window.confirm(
          `Replace current bench craft "${this.state.currentBlueprint.name}" with imported "${res.blueprint.name}"? (Tip: Click Save in Hangar first if you want to keep your current craft.)`
        )
      ) {
        return;
      }
      this.movingSubtree = null;
      this.dragStartAnchor = null;
      this.state.currentBlueprint = res.blueprint;
      this.shareFeedback = { tone: 'good', text: `✓ Imported "${res.blueprint.name}" onto the bench!` };
      this.markBlueprintModified(true);
      this.renderRightSidebar();
    });

    el.querySelectorAll('[data-load-bp]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-load-bp')!;
        const found = (this.state.savedBlueprints ?? []).find((x) => x.id === id);
        if (!found) return;
        this.movingSubtree = null;
        this.dragStartAnchor = null;
        this.state.currentBlueprint = JSON.parse(JSON.stringify(found));
        this.markBlueprintModified(true);
        this.renderRightSidebar();
      });
    });

    el.querySelectorAll('[data-del-bp]').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.getAttribute('data-del-bp')!;
        this.state.savedBlueprints = (this.state.savedBlueprints ?? []).filter((x) => x.id !== id);
        this.callbacks.onChange();
        this.renderRightSidebar();
      });
    });

    el.querySelectorAll('[data-stg]').forEach((b) => {
      b.addEventListener('click', () => {
        bp.advancedStaging = b.getAttribute('data-stg') === 'advanced';
        this.markBlueprintModified(false);
        this.renderRightSidebar();
      });
    });

    el.querySelectorAll('[data-stage-uid]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const uid = sel.getAttribute('data-stage-uid')!;
        const found = bp.parts.find((p) => p.uid === uid);
        if (found) {
          found.stage = Number((sel as HTMLSelectElement).value);
          this.markBlueprintModified(false);
        }
      });
    });

    el.querySelector('#btn-to-flightplan')!.addEventListener('click', () => {
      this.callbacks.onGoFlightplan();
    });
  }

  private screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const hw = rect.width * 0.5;
    const hh = rect.height * 0.5;
    return {
      x: this.camX + (sx - hw) / this.pxPerMeter,
      y: this.camY - (sy - hh) / this.pxPerMeter,
    };
  }

  private snapPoint(raw: { x: number; y: number }, preferAnchor: boolean): { x: number; y: number; snappedAnchor: boolean } {
    const anchors = getBlueprintAnchors(this.state.currentBlueprint);
    let bestDist = preferAnchor ? 0.55 : 0.42;
    let best: { x: number; y: number } | null = null;
    for (const a of anchors) {
      const d = Math.hypot(a.x - raw.x, a.y - raw.y);
      if (d < bestDist) {
        bestDist = d;
        best = { x: a.x, y: a.y };
      }
    }
    if (best) return { ...best, snappedAnchor: true };
    // Constrained 0.25m schematic sub-grid
    return {
      x: Math.round(raw.x * 4) / 4,
      y: Math.round(raw.y * 4) / 4,
      snappedAnchor: false,
    };
  }

  private findClosestAnchorToCenter(
    raw: { x: number; y: number },
    defId: string,
    rotation = this.partRotation,
    ignoreUids?: Set<string>
  ): { x: number; y: number } {
    if (this.isGuidedBuild() && this.state.tutorialStep) {
      const target = getTutorialTargetPlacement(this.state.currentBlueprint, this.state.tutorialStep);
      if (target && target.defId === defId && Math.hypot(raw.x - target.x, raw.y - target.y) <= 1.85) {
        return { x: target.x, y: target.y };
      }
    }
    const def = PARTS[defId];
    const anchors = getBlueprintAnchors(this.state.currentBlueprint, ignoreUids);
    if (!def || anchors.length === 0) {
      return { x: Math.round(raw.x * 4) / 4, y: Math.round(raw.y * 4) / 4 };
    }
    // Prefer non-overlapping hardpoint alignments so parts cleanly snap flush outside parent blocks
    let bestValidDist = 0.78;
    let bestValidPos: { x: number; y: number } | null = null;
    let bestAnyDist = 0.72;
    let bestAnyPos: { x: number; y: number } | null = null;

    for (const target of anchors) {
      for (const myHp of def.hardpoints) {
        const c = Math.cos(rotation);
        const s = Math.sin(rotation);
        const rx = myHp.x * c - myHp.y * s;
        const ry = myHp.x * s + myHp.y * c;
        const candX = Number((target.x - rx).toFixed(2));
        const candY = Number((target.y - ry).toFixed(2));
        const d = Math.hypot(candX - raw.x, candY - raw.y);
        if (d < bestValidDist && !doesPartOverlapBlueprint(this.state.currentBlueprint, def.id, candX, candY, rotation, ignoreUids)) {
          bestValidDist = d;
          bestValidPos = { x: candX, y: candY };
        }
        if (d < bestAnyDist) {
          bestAnyDist = d;
          bestAnyPos = { x: candX, y: candY };
        }
      }
    }

    if (bestValidPos) return bestValidPos;
    if (bestAnyPos) return bestAnyPos;
    return { x: Math.round(raw.x * 4) / 4, y: Math.round(raw.y * 4) / 4 };
  }

  private findPartAt(w: { x: number; y: number }): CraftBlueprint['parts'][number] | null {
    const bp = this.state.currentBlueprint;
    for (let i = bp.parts.length - 1; i >= 0; i--) {
      const part = bp.parts[i];
      const def = PARTS[part.defId];
      if (!def) continue;
      // Exact oriented box hit check
      const rel = rotatePoint(w.x - part.x, w.y - part.y, -part.rotation);
      if (Math.abs(rel.x) <= def.width * 0.5 + 0.1 && Math.abs(rel.y) <= def.height * 0.5 + 0.1) {
        return part;
      }
    }
    return null;
  }

  private startMovingSubtree(rootPart: CraftBlueprint['parts'][number]): void {
    const bp = this.state.currentBlueprint;
    const uids = getAttachedSubtreeUids(bp, rootPart.uid);
    this.movingSubtree = {
      rootUid: rootPart.uid,
      rootDefId: rootPart.defId,
      uids,
      originRootX: rootPart.x,
      originRootY: rootPart.y,
      originRootRot: rootPart.rotation,
      deltaRot: 0,
      origParts: bp.parts
        .filter((p) => uids.has(p.uid))
        .map((p) => ({ uid: p.uid, x: p.x, y: p.y, rotation: p.rotation })),
      origTrusses: bp.trusses
        .filter((t) => uids.has(t.uid))
        .map((t) => ({ uid: t.uid, a: { ...t.a }, b: { ...t.b } })),
      origPanels: bp.panels
        .filter((p) => uids.has(p.uid))
        .map((p) => ({ uid: p.uid, a: { ...p.a }, b: { ...p.b } })),
    };
  }

  private cancelMovingSubtree(): void {
    const m = this.movingSubtree;
    if (!m) return;
    const bp = this.state.currentBlueprint;
    for (const orig of m.origParts) {
      const p = bp.parts.find((x) => x.uid === orig.uid);
      if (p) {
        p.x = orig.x;
        p.y = orig.y;
        p.rotation = orig.rotation;
      }
    }
    for (const orig of m.origTrusses) {
      const t = bp.trusses.find((x) => x.uid === orig.uid);
      if (t) {
        t.a = { ...orig.a };
        t.b = { ...orig.b };
      }
    }
    for (const orig of m.origPanels) {
      const pan = bp.panels.find((x) => x.uid === orig.uid);
      if (pan) {
        pan.a = { ...orig.a };
        pan.b = { ...orig.b };
      }
    }
    this.movingSubtree = null;
  }

  private updateMovingSubtreePosition(w: { x: number; y: number }): void {
    const m = this.movingSubtree;
    if (!m) return;
    const bp = this.state.currentBlueprint;
    const newRootRot = m.originRootRot + m.deltaRot;
    const targetPos = this.findClosestAnchorToCenter(w, m.rootDefId, newRootRot, m.uids);

    const transformPt = (ox: number, oy: number) => {
      const rel = rotatePoint(ox - m.originRootX, oy - m.originRootY, m.deltaRot);
      return {
        x: Number((targetPos.x + rel.x).toFixed(2)),
        y: Number((targetPos.y + rel.y).toFixed(2)),
      };
    };

    for (const orig of m.origParts) {
      const p = bp.parts.find((x) => x.uid === orig.uid);
      if (!p) continue;
      const np = transformPt(orig.x, orig.y);
      p.x = np.x;
      p.y = np.y;
      p.rotation = orig.rotation + m.deltaRot;
    }
    for (const orig of m.origTrusses) {
      const t = bp.trusses.find((x) => x.uid === orig.uid);
      if (!t) continue;
      t.a = transformPt(orig.a.x, orig.a.y);
      t.b = transformPt(orig.b.x, orig.b.y);
    }
    for (const orig of m.origPanels) {
      const pan = bp.panels.find((x) => x.uid === orig.uid);
      if (!pan) continue;
      pan.a = transformPt(orig.a.x, orig.a.y);
      pan.b = transformPt(orig.b.x, orig.b.y);
    }
  }

  private isMovingSubtreeOverlapping(): boolean {
    const m = this.movingSubtree;
    if (!m) return false;
    const bp = this.state.currentBlueprint;
    for (const p of bp.parts) {
      if (!m.uids.has(p.uid)) continue;
      if (doesPartOverlapBlueprint(bp, p.defId, p.x, p.y, p.rotation, m.uids)) {
        return true;
      }
    }
    return false;
  }

  private deleteAt(w: { x: number; y: number }): boolean {
    const bp = this.state.currentBlueprint;
    // Check panels first (point-to-segment distance)
    for (let i = bp.panels.length - 1; i >= 0; i--) {
      const p = bp.panels[i];
      if (pointToSegmentDist(w.x, w.y, p.a.x, p.a.y, p.b.x, p.b.y) < Math.max(0.32, p.thickness)) {
        bp.panels.splice(i, 1);
        bp.isBootstrap = false;
        return true;
      }
    }
    // Trusses
    for (let i = bp.trusses.length - 1; i >= 0; i--) {
      const t = bp.trusses[i];
      if (pointToSegmentDist(w.x, w.y, t.a.x, t.a.y, t.b.x, t.b.y) < 0.28) {
        bp.trusses.splice(i, 1);
        bp.isBootstrap = false;
        return true;
      }
    }
    // Parts (keep at least 1 part)
    if (bp.parts.length > 1) {
      const hit = this.findPartAt(w);
      if (hit) {
        const idx = bp.parts.findIndex((p) => p.uid === hit.uid);
        if (idx >= 0) {
          bp.parts.splice(idx, 1);
          bp.isBootstrap = false;
          return true;
        }
      }
    }
    return false;
  }

  private bindCanvasEvents(): void {
    this.canvas.addEventListener('mousemove', (e) => {
      this.hoverWorld = this.screenToWorld(e.clientX, e.clientY);
      if (this.movingSubtree) {
        this.updateMovingSubtreePosition(this.hoverWorld);
      }
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.hoverWorld = null;
    });

    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.9 : 1.1;
      this.pxPerMeter = Math.max(22, Math.min(95, this.pxPerMeter * factor));
    });

    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      // 1. Cancel active subtree move
      if (this.movingSubtree) {
        this.cancelMovingSubtree();
        return;
      }
      // 2. Cancel active truss/panel drag
      if (this.dragStartAnchor) {
        this.dragStartAnchor = null;
        return;
      }
      const w = this.screenToWorld(e.clientX, e.clientY);
      // 3. RMB on existing item deletes it; RMB on empty space deselects whatever is in hand!
      if (this.deleteAt(w)) {
        if (this.mirrorSymmetry && Math.abs(w.x) >= 0.2) {
          this.deleteAt({ x: -w.x, y: w.y });
        }
        if (this.isGuidedBuild()) {
          this.syncTutorialState(false);
          this.renderLeftSidebar();
          this.renderTutorialGuide();
        }
        this.markBlueprintModified(true);
        this.renderRightSidebar();
      } else if (this.tool.kind !== 'select' && !this.isGuidedBuild()) {
        this.tool = { kind: 'select' };
        this.renderLeftSidebar();
        this.renderToolbar();
      }
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const w = this.screenToWorld(e.clientX, e.clientY);
      const bp = this.state.currentBlueprint;

      // Empty hand (Select/Move mode): pick up or drop a part + its attached downstream parts!
      if (this.tool.kind === 'select') {
        if (this.movingSubtree) {
          if (this.isMovingSubtreeOverlapping()) return; // block dropping into overlap
          this.movingSubtree = null;
          bp.isBootstrap = false;
          this.markBlueprintModified(true);
          this.renderRightSidebar();
        } else {
          const hitPart = this.findPartAt(w);
          if (hitPart) {
            this.startMovingSubtree(hitPart);
          }
        }
        return;
      }

      if (this.tool.kind === 'delete') {
        if (this.deleteAt(w)) {
          if (this.mirrorSymmetry && Math.abs(w.x) >= 0.2) {
            this.deleteAt({ x: -w.x, y: w.y });
          }
          this.markBlueprintModified(true);
          this.renderRightSidebar();
        }
        return;
      }

      if (this.tool.kind === 'part') {
        const def = PARTS[this.tool.defId];
        if (!def) return;
        const pos = this.findClosestAnchorToCenter(w, def.id);
        if (doesPartOverlapBlueprint(bp, def.id, pos.x, pos.y, this.partRotation)) {
          return; // block stacking parts inside existing parts
        }
        bp.parts.push({
          uid: this.nextUid('p'),
          defId: def.id,
          x: pos.x,
          y: pos.y,
          rotation: this.partRotation,
          stage: def.defaultStage ?? 1,
        });
        // Mirror Symmetry [X]: place mirrored twin across x = 0 if off-center and non-overlapping!
        if (!this.isGuidedBuild() && this.mirrorSymmetry && Math.abs(pos.x) >= 0.2) {
          const mx = Number((-pos.x).toFixed(2));
          const mRot = -this.partRotation;
          if (!doesPartOverlapBlueprint(bp, def.id, mx, pos.y, mRot)) {
            bp.parts.push({
              uid: this.nextUid('p'),
              defId: def.id,
              x: mx,
              y: pos.y,
              rotation: mRot,
              stage: def.defaultStage ?? 1,
            });
          }
        }
        if (this.isGuidedBuild()) {
          bp.isBootstrap = true;
          this.syncTutorialState(true);
          this.renderLeftSidebar();
          this.renderTutorialGuide();
        } else {
          bp.isBootstrap = false;
        }
        this.markBlueprintModified(true);
        this.renderRightSidebar();
        return;
      }

      if (this.tool.kind === 'truss' || this.tool.kind === 'panel') {
        const snapped = this.snapPoint(w, true);
        if (!this.dragStartAnchor) {
          this.dragStartAnchor = { x: snapped.x, y: snapped.y };
        } else {
          const dist = Math.hypot(snapped.x - this.dragStartAnchor.x, snapped.y - this.dragStartAnchor.y);
          const dup =
            this.tool.kind === 'truss'
              ? isDuplicateSpan(bp.trusses, this.dragStartAnchor, snapped)
              : isDuplicateSpan(bp.panels, this.dragStartAnchor, snapped);
          if (dist >= 0.4 && dist <= 5.5 && !dup) {
            const addSpan = (a: AnchorRef, b: AnchorRef) => {
              if (this.tool.kind === 'truss') {
                if (!isDuplicateSpan(bp.trusses, a, b)) {
                  bp.trusses.push({ uid: this.nextUid('t'), a: { ...a }, b: { ...b } });
                }
              } else if (!isDuplicateSpan(bp.panels, a, b)) {
                bp.panels.push({
                  uid: this.nextUid('pan'),
                  a: { ...a },
                  b: { ...b },
                  material: this.panelMaterial,
                  thickness: this.panelThickness,
                });
              }
            };
            addSpan(this.dragStartAnchor, snapped);
            if (this.mirrorSymmetry && (Math.abs(this.dragStartAnchor.x) > 0.12 || Math.abs(snapped.x) > 0.12)) {
              addSpan(
                { x: Number((-this.dragStartAnchor.x).toFixed(2)), y: this.dragStartAnchor.y },
                { x: Number((-snapped.x).toFixed(2)), y: snapped.y }
              );
            }
            bp.isBootstrap = false;
            this.dragStartAnchor = null;
            this.markBlueprintModified(true);
            this.renderRightSidebar();
          } else {
            this.dragStartAnchor = null;
          }
        }
      }
    });
  }

  private startLoop(): void {
    const tick = () => {
      this.draw();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private draw(): void {
    const ctx = this.ctx;
    const rect = this.canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    const hw = w * 0.5;
    const hh = h * 0.5;
    const ppm = this.pxPerMeter;

    // 1. Blueprint grid
    ctx.save();
    const minX = Math.floor(this.camX - hw / ppm) - 1;
    const maxX = Math.ceil(this.camX + hw / ppm) + 1;
    const minY = Math.floor(this.camY - hh / ppm) - 1;
    const maxY = Math.ceil(this.camY + hh / ppm) + 1;

    ctx.strokeStyle = 'rgba(56, 217, 245, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = minX; gx <= maxX; gx++) {
      const sx = hw + (gx - this.camX) * ppm;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
    }
    for (let gy = minY; gy <= maxY; gy++) {
      const sy = hh - (gy - this.camY) * ppm;
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
    }
    ctx.stroke();

    // Center symmetry line (glows bright cyan when Mirror Symmetry [X] is enabled!)
    const zeroX = hw - this.camX * ppm;
    ctx.strokeStyle = this.mirrorSymmetry ? 'rgba(56, 217, 245, 0.72)' : 'rgba(56, 217, 245, 0.22)';
    ctx.lineWidth = this.mirrorSymmetry ? 1.8 : 1;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(zeroX, 0);
    ctx.lineTo(zeroX, h);
    ctx.stroke();
    ctx.setLineDash([]);
    if (this.mirrorSymmetry) {
      ctx.font = 'bold 10px "Cascadia Code", monospace';
      ctx.fillStyle = '#38d9f5';
      ctx.fillText('MIRROR AXIS [X]', zeroX + 8, 56);
    }
    ctx.restore();

    // Transform into blueprint meter coordinates (y-up flipped for schematic helpers)
    ctx.save();
    ctx.translate(hw - this.camX * ppm, hh + this.camY * ppm);
    ctx.scale(ppm, -ppm);

    const nowTs = performance.now();
    const dtDraw = Math.min(0.05, Math.max(0.001, (nowTs - this.lastDrawTs) / 1000));
    this.lastDrawTs = nowTs;
    const acc = getAccessibility(this.state);
    const pal = getColorblindPalette(acc.colorblindMode);

    // Advance active 2-second bench Shake Test simulation
    if (this.shakeTest) {
      this.shakeTest.elapsed += dtDraw;
      if (
        !this.shakeTest.snappedPlayed &&
        this.shakeTest.elapsed >= 0.85 &&
        this.shakeTest.report.overloadedUids.length > 0
      ) {
        this.shakeTest.snappedPlayed = true;
        sfx.playMetalClank(true);
      }
      if (this.shakeTest.elapsed >= this.shakeTest.duration) {
        const rep = this.shakeTest.report;
        const failed = rep.overloadedUids.length > 0;
        this.lastShakeResult = failed
          ? {
              passed: false,
              text: `⚠ PAD COLLAPSE PREDICTED (${Math.round(rep.maxLoadRatio * 100)}% load @ ${rep.launchG.toFixed(1)}G) — Add truss bracing or use a gentler engine!`,
            }
          : {
              passed: true,
              text: `✓ SHAKE TEST PASSED (Peak joint load ${Math.round(rep.maxLoadRatio * 100)}% @ ${rep.launchG.toFixed(1)}G)`,
            };
        this.shakeTest = null;
        this.renderToolbar();
        this.renderRightSidebar();
      }
    }

    const bp = this.state.currentBlueprint;
    const needStress = Boolean(this.shakeTest || (this.showStressOverlay && !this.isGuidedBuild()));
    const stressReport = this.shakeTest
      ? this.shakeTest.report
      : needStress
        ? this.getStressReport()
        : null;
    const overloadedSet = new Set(stressReport?.overloadedUids ?? []);
    const shakeElapsed = this.shakeTest?.elapsed ?? 0;
    const shakeFailureT = this.shakeTest && shakeElapsed >= 0.85 ? shakeElapsed - 0.85 : 0;
    const shakeVibScale = this.shakeTest && !acc.reducedMotion ? Math.min(1, shakeElapsed * 3) : 0;

    // Draw trusses
    for (const t of bp.trusses) {
      drawSchematicTruss(ctx, t.a.x, t.a.y, t.b.x, t.b.y);
    }

    // Draw custom panels (with Shake Test vibration / predicted shear drop!)
    for (const p of bp.panels) {
      const isOver = overloadedSet.has(p.uid);
      const dropY = isOver && shakeFailureT > 0 ? -3.4 * shakeFailureT * shakeFailureT : 0;
      const dropX = isOver && shakeFailureT > 0 ? Math.sign((p.a.x + p.b.x) * 0.5 || 1) * 1.1 * shakeFailureT : 0;
      const vib = shakeVibScale > 0 ? Math.sin(nowTs * 0.06 + p.a.x * 5) * (isOver ? 0.08 : 0.025) * shakeVibScale : 0;
      ctx.save();
      ctx.translate(dropX + vib, dropY);
      drawSchematicPanel(ctx, p.a.x, p.a.y, p.b.x, p.b.y, p.thickness, p.material);
      ctx.restore();
    }

    // Draw placed parts using generative SVG sprites
    const movingOverlap = this.movingSubtree ? this.isMovingSubtreeOverlapping() : false;
    const hoverSelectPart =
      this.tool.kind === 'select' && !this.movingSubtree && this.hoverWorld
        ? this.findPartAt(this.hoverWorld)
        : null;

    for (const part of bp.parts) {
      const def = PARTS[part.defId];
      if (!def) continue;
      const isMoving = Boolean(this.movingSubtree?.uids.has(part.uid));
      const isHoverPick = hoverSelectPart?.uid === part.uid;
      const isOver = overloadedSet.has(part.uid);
      const dropY = isOver && shakeFailureT > 0 ? -3.6 * shakeFailureT * shakeFailureT : 0;
      const dropX = isOver && shakeFailureT > 0 ? Math.sign(part.x || 1) * 1.2 * shakeFailureT : 0;
      const spin = isOver && shakeFailureT > 0 ? Math.sign(part.x || 1) * -1.8 * shakeFailureT : 0;
      const vib =
        shakeVibScale > 0
          ? Math.sin(nowTs * 0.065 + part.x * 4 + part.y * 3) * (isOver ? 0.09 : 0.025) * shakeVibScale
          : 0;

      ctx.save();
      if (isMoving) ctx.globalAlpha = movingOverlap ? 0.55 : 0.85;
      ctx.translate(part.x + dropX + vib, part.y + dropY);
      ctx.rotate(part.rotation + spin);
      ctx.scale(1, -1); // SVG is y-down
      const sprite = getPartSprite(part.defId);
      if (sprite) {
        ctx.drawImage(sprite, -def.width * 0.5, -def.height * 0.5, def.width, def.height);
      } else {
        ctx.fillStyle = '#183047';
        ctx.strokeStyle = '#38d9f5';
        ctx.lineWidth = 0.06;
        ctx.fillRect(-def.width * 0.5, -def.height * 0.5, def.width, def.height);
        ctx.strokeRect(-def.width * 0.5, -def.height * 0.5, def.width, def.height);
      }
      // Animated Shake Test launch exhaust plume beneath active engines!
      if (this.shakeTest && def.thrust && def.thrust > 0 && !isOver) {
        const flicker = 0.82 + 0.35 * Math.sin(nowTs * 0.09 + part.x * 7);
        const plumeH = (0.75 + Math.min(1.2, def.thrust / 36000)) * flicker;
        ctx.fillStyle = def.id === 'engine_ion' ? 'rgba(124, 232, 255, 0.72)' : 'rgba(245, 185, 66, 0.78)';
        ctx.beginPath();
        ctx.moveTo(-def.width * 0.28, def.height * 0.48);
        ctx.lineTo(def.width * 0.28, def.height * 0.48);
        ctx.lineTo(0, def.height * 0.48 + plumeH);
        ctx.closePath();
        ctx.fill();
      }
      if (isMoving) {
        ctx.strokeStyle = movingOverlap ? '#ff5c6c' : '#3ce396';
        ctx.lineWidth = 0.08;
        ctx.strokeRect(-def.width * 0.5 - 0.05, -def.height * 0.5 - 0.05, def.width + 0.1, def.height + 0.1);
      } else if (isHoverPick) {
        ctx.strokeStyle = 'rgba(56, 217, 245, 0.85)';
        ctx.lineWidth = 0.07;
        ctx.setLineDash([0.18, 0.12]);
        ctx.strokeRect(-def.width * 0.5 - 0.06, -def.height * 0.5 - 0.06, def.width + 0.12, def.height + 0.12);
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // Draw machined interstage connection collars bridging flush-attached rocket & block parts
    const seams = computePartConnections(bp.parts);
    for (const seam of seams) {
      const joinsMovingToStatic =
        this.movingSubtree &&
        !movingOverlap &&
        this.movingSubtree.uids.has(seam.uidA) !== this.movingSubtree.uids.has(seam.uidB);
      drawPartConnectionSeam(
        ctx,
        seam.x,
        seam.y,
        seam.angle,
        seam.spanWidth,
        seam.kind,
        Boolean(joinsMovingToStatic)
      );
    }

    // Joint Stress Heatmap Overlay (green = safe, amber = strained, crimson = predicted failure!)
    const stressLabels: { sx: number; sy: number; text: string; color: string }[] = [];
    if (stressReport && (this.showStressOverlay || this.shakeTest) && !this.isGuidedBuild()) {
      for (const j of stressReport.joints) {
        const col =
          j.severity === 'critical' ? pal.bad : j.severity === 'strained' ? pal.warn : pal.good;
        const rDot = j.severity === 'critical' ? 0.21 : j.severity === 'strained' ? 0.17 : 0.12;
        ctx.save();
        ctx.fillStyle = col;
        ctx.globalAlpha = j.severity === 'safe' ? 0.55 : 0.92;
        ctx.beginPath();
        ctx.arc(j.x, j.y, rDot, 0, Math.PI * 2);
        ctx.fill();
        if (j.severity !== 'safe') {
          ctx.strokeStyle = col;
          ctx.lineWidth = 0.055;
          ctx.beginPath();
          ctx.arc(j.x, j.y, rDot + 0.12, 0, Math.PI * 2);
          ctx.stroke();
          stressLabels.push({
            sx: hw + (j.x - this.camX) * ppm,
            sy: hh - (j.y - this.camY) * ppm,
            text: `${Math.round(j.loadRatio * 100)}%`,
            color: col,
          });
        }
        ctx.restore();
      }
    }

    // Draw hardpoint & anchor nodes
    const anchors = getBlueprintAnchors(bp);
    for (const a of anchors) {
      ctx.fillStyle = a.source === 'hardpoint' ? 'rgba(56, 217, 245, 0.85)' : 'rgba(245, 185, 66, 0.85)';
      ctx.beginPath();
      ctx.arc(a.x, a.y, 0.11, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw Center of Mass (amber) & Center of Thrust + vector arrow (violet) when parts exist
    if (bp.parts.length > 0) {
      const stats = computeCraftStats(bp, this.state.scaleConfig);

      // Center of Thrust reticle + thrust axis line
      if (stats.hasEngine) {
        ctx.save();
        ctx.translate(stats.cotX, stats.cotY);
        const ax = stats.thrustDirX;
        const ay = stats.thrustDirY;
        const arrowLen = 1.45;
        // Faint extended thrust axis line so CoM alignment is immediately legible!
        ctx.strokeStyle =
          stats.thrustTorqueOffset > 0.35
            ? 'rgba(255, 92, 108, 0.55)'
            : 'rgba(192, 132, 252, 0.48)';
        ctx.lineWidth = 0.045;
        ctx.setLineDash([0.16, 0.12]);
        ctx.beginPath();
        ctx.moveTo(-ax * 0.9, -ay * 0.9);
        ctx.lineTo(ax * 4.2, ay * 4.2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Solid CoT vector arrow
        ctx.strokeStyle = '#c084fc';
        ctx.fillStyle = '#c084fc';
        ctx.lineWidth = 0.075;
        ctx.beginPath();
        ctx.arc(0, 0, 0.22, 0, Math.PI * 2);
        ctx.moveTo(0, 0);
        ctx.lineTo(ax * arrowLen, ay * arrowLen);
        ctx.stroke();

        // Arrowhead pointing in net thrust direction
        const headAng = Math.atan2(ay, ax);
        ctx.translate(ax * arrowLen, ay * arrowLen);
        ctx.rotate(headAng);
        ctx.beginPath();
        ctx.moveTo(0.24, 0);
        ctx.lineTo(-0.14, 0.15);
        ctx.lineTo(-0.14, -0.15);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Center of Mass marker (amber crosshair)
      ctx.save();
      ctx.translate(stats.comX, stats.comY);
      ctx.strokeStyle = '#f5b942';
      ctx.lineWidth = 0.065;
      ctx.beginPath();
      ctx.arc(0, 0, 0.26, 0, Math.PI * 2);
      ctx.moveTo(-0.38, 0);
      ctx.lineTo(0.38, 0);
      ctx.moveTo(0, -0.38);
      ctx.lineTo(0, 0.38);
      ctx.stroke();
      ctx.restore();
    }

    // Guided Onboarding pulsing target slot silhouette!
    let tutLabelPos: { sx: number; sy: number; text: string } | null = null;
    if (this.isGuidedBuild() && this.state.tutorialStep) {
      const target = getTutorialTargetPlacement(bp, this.state.tutorialStep);
      const tDef = target ? PARTS[target.defId] : null;
      if (target && tDef) {
        const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.0055);
        ctx.save();
        ctx.translate(target.x, target.y);
        ctx.rotate(target.rotation);
        ctx.scale(1, -1);
        ctx.globalAlpha = 0.22 + pulse * 0.18;
        const spr = getPartSprite(tDef.id);
        if (spr) {
          ctx.drawImage(spr, -tDef.width * 0.5, -tDef.height * 0.5, tDef.width, tDef.height);
        }
        ctx.globalAlpha = 0.72 + pulse * 0.28;
        ctx.strokeStyle = '#38d9f5';
        ctx.lineWidth = 0.09;
        ctx.setLineDash([0.22, 0.14]);
        const pad = 0.1 + pulse * 0.08;
        ctx.strokeRect(
          -tDef.width * 0.5 - pad,
          -tDef.height * 0.5 - pad,
          tDef.width + pad * 2,
          tDef.height + pad * 2
        );
        ctx.setLineDash([]);
        ctx.restore();
        tutLabelPos = {
          sx: hw + (target.x + tDef.width * 0.5 + 0.35 - this.camX) * ppm,
          sy: hh - (target.y - this.camY) * ppm,
          text: `◀ CLICK TO ATTACH ${tDef.name.toUpperCase()}`,
        };
      }
    }

    // Draw hover ghost preview
    if (this.hoverWorld) {
      if (this.tool.kind === 'part') {
        const def = PARTS[this.tool.defId];
        if (def) {
          const pos = this.findClosestAnchorToCenter(this.hoverWorld, def.id);
          const overlapping = doesPartOverlapBlueprint(bp, def.id, pos.x, pos.y, this.partRotation);
          ctx.save();
          ctx.globalAlpha = overlapping ? 0.45 : 0.65;
          ctx.translate(pos.x, pos.y);
          ctx.rotate(this.partRotation);
          ctx.scale(1, -1);
          const sprite = getPartSprite(def.id);
          if (sprite) {
            ctx.drawImage(sprite, -def.width * 0.5, -def.height * 0.5, def.width, def.height);
          }
          if (overlapping) {
            ctx.fillStyle = 'rgba(255, 92, 108, 0.35)';
            ctx.strokeStyle = '#ff5c6c';
            ctx.lineWidth = 0.08;
            ctx.fillRect(-def.width * 0.5, -def.height * 0.5, def.width, def.height);
            ctx.strokeRect(-def.width * 0.5, -def.height * 0.5, def.width, def.height);
          }
          ctx.restore();

          // Preview new glowing emerald interstage connection seam(s) that will weld on click!
          if (!overlapping) {
            const previewSeams = computePartConnections([
              ...bp.parts,
              { uid: '__preview__', defId: def.id, x: pos.x, y: pos.y, rotation: this.partRotation },
            ]).filter((s) => s.uidA === '__preview__' || s.uidB === '__preview__');
            for (const ps of previewSeams) {
              drawPartConnectionSeam(ctx, ps.x, ps.y, ps.angle, ps.spanWidth, ps.kind, true);
            }
          }

          // Mirror Symmetry [X] ghost preview across x = 0!
          if (this.mirrorSymmetry && Math.abs(pos.x) >= 0.2) {
            const mx = Number((-pos.x).toFixed(2));
            const mRot = -this.partRotation;
            const mOverlap = doesPartOverlapBlueprint(bp, def.id, mx, pos.y, mRot);
            ctx.save();
            ctx.globalAlpha = mOverlap ? 0.28 : 0.48;
            ctx.translate(mx, pos.y);
            ctx.rotate(mRot);
            ctx.scale(1, -1);
            const sprite = getPartSprite(def.id);
            if (sprite) {
              ctx.drawImage(sprite, -def.width * 0.5, -def.height * 0.5, def.width, def.height);
            }
            ctx.restore();
          }

          if (overlapping) {
            ctx.restore();
            const sx = hw + (pos.x - this.camX) * ppm;
            const sy = hh - (pos.y - this.camY) * ppm;
            ctx.font = '11px "Cascadia Code", monospace';
            ctx.fillStyle = '#ff5c6c';
            ctx.fillText('OVERLAP — blocked', sx + 12, sy - 10);
            return;
          }
        }
      } else if (this.tool.kind === 'truss' || this.tool.kind === 'panel') {
        const snapped = this.snapPoint(this.hoverWorld, true);
        ctx.fillStyle = '#3ce396';
        ctx.beginPath();
        ctx.arc(snapped.x, snapped.y, 0.15, 0, Math.PI * 2);
        ctx.fill();

        if (this.dragStartAnchor) {
          const dist = Math.hypot(snapped.x - this.dragStartAnchor.x, snapped.y - this.dragStartAnchor.y);
          const dup =
            this.tool.kind === 'truss'
              ? isDuplicateSpan(bp.trusses, this.dragStartAnchor, snapped)
              : isDuplicateSpan(bp.panels, this.dragStartAnchor, snapped);
          const valid = dist >= 0.4 && dist <= 5.5 && !dup;
          ctx.save();
          ctx.globalAlpha = valid ? 0.78 : 0.35;
          if (this.tool.kind === 'truss') {
            drawSchematicTruss(
              ctx,
              this.dragStartAnchor.x,
              this.dragStartAnchor.y,
              snapped.x,
              snapped.y,
              valid ? '#3ce396' : '#ff5c6c'
            );
            if (this.mirrorSymmetry && (Math.abs(this.dragStartAnchor.x) > 0.12 || Math.abs(snapped.x) > 0.12)) {
              drawSchematicTruss(
                ctx,
                -this.dragStartAnchor.x,
                this.dragStartAnchor.y,
                -snapped.x,
                snapped.y,
                valid ? '#38d9f5' : '#ff5c6c'
              );
            }
          } else {
            drawSchematicPanel(
              ctx,
              this.dragStartAnchor.x,
              this.dragStartAnchor.y,
              snapped.x,
              snapped.y,
              this.panelThickness,
              this.panelMaterial,
              valid ? 0 : 1
            );
            if (this.mirrorSymmetry && (Math.abs(this.dragStartAnchor.x) > 0.12 || Math.abs(snapped.x) > 0.12)) {
              drawSchematicPanel(
                ctx,
                -this.dragStartAnchor.x,
                this.dragStartAnchor.y,
                -snapped.x,
                snapped.y,
                this.panelThickness,
                this.panelMaterial,
                valid ? 0 : 1
              );
            }
          }
          ctx.restore();

          // Live length/cost label in screen space
          ctx.restore();
          const midX = hw + ((this.dragStartAnchor.x + snapped.x) * 0.5 - this.camX) * ppm;
          const midY = hh - ((this.dragStartAnchor.y + snapped.y) * 0.5 - this.camY) * ppm;
          const info =
            this.tool.kind === 'truss'
              ? getTrussMassAndCost(this.dragStartAnchor, snapped)
              : getPanelMassAndCost(this.dragStartAnchor, snapped, this.panelMaterial, this.panelThickness);
          ctx.font = '11px "Cascadia Code", monospace';
          ctx.fillStyle = valid ? '#3ce396' : '#ff5c6c';
          ctx.fillText(
            `${info.length.toFixed(1)}m · ${Math.round(info.mass)}kg · $${info.cost}${valid ? '' : ' (max 5.5m)'}`,
            midX + 10,
            midY - 8
          );
          return;
        }
      }
    }

    ctx.restore();

    if (stressLabels.length > 0) {
      ctx.save();
      ctx.font = 'bold 10px "Cascadia Code", monospace';
      for (const sl of stressLabels) {
        ctx.fillStyle = 'rgba(8, 15, 24, 0.85)';
        ctx.fillRect(sl.sx + 8, sl.sy - 12, 34, 15);
        ctx.fillStyle = sl.color;
        ctx.fillText(sl.text, sl.sx + 10, sl.sy - 1);
      }
      ctx.restore();
    }

    if (this.shakeTest) {
      const rep = this.shakeTest.report;
      const collapsing = this.shakeTest.elapsed >= 0.85 && rep.overloadedUids.length > 0;
      const accent = collapsing ? pal.bad : pal.warn;
      const msg = collapsing
        ? `⚠ PREDICTED PAD COLLAPSE (${Math.round(rep.maxLoadRatio * 100)}% LOAD @ ${rep.launchG.toFixed(1)}G) — ADD TRUSSES OR GENTLER ENGINE!`
        : `⚡ BENCH SHAKE TEST · ${rep.launchG.toFixed(1)}G LAUNCH LOAD · PEAK ${Math.round(rep.maxLoadRatio * 100)}%`;
      ctx.save();
      ctx.font = 'bold 11px "Cascadia Code", monospace';
      const pillW = Math.min(w - 32, Math.max(260, ctx.measureText(msg).width + 28));
      const pillX = (w - pillW) * 0.5;
      ctx.fillStyle = 'rgba(10, 18, 28, 0.92)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(pillX, 58, pillW, 26, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.fillText(msg, w * 0.5, 75);
      ctx.textAlign = 'left';
      ctx.restore();
    }

    if (tutLabelPos) {
      ctx.save();
      ctx.font = 'bold 11px "Cascadia Code", monospace';
      ctx.fillStyle = '#38d9f5';
      ctx.fillText(tutLabelPos.text, tutLabelPos.sx, tutLabelPos.sy + 4);
      ctx.restore();
    }
  }
}

function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
