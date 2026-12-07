import { sfx } from '../game/audio';
import { escapeHtml } from '../game/blueprintShare';
import { getCuratedArtifactById, getCuratedArtifactsForShell } from '../game/catalog';
import {
  getSurfaceZoneAtAngle,
  normalizeAngle,
} from '../game/config';
import {
  CONTRACT_DEFAULT_LAUNCHES,
  formatContractRemainingLaunches,
  getContractExpectedShellId,
  MUSEUM_CONTRACT_LAUNCHES,
} from '../game/contracts';
import { computeCraftStats, estimateFlightPlan } from '../game/craftPhysics';
import { RING_CLEAN_TARGET } from '../game/newspaper';
import { isFlightplanTutorialStep, TUTORIAL_PLAN_SPECS } from '../game/tutorial';
import { drawPlanetWorld, drawSpaceBackdrop, drawTrackedMapObjectIcon } from '../game/worldArt';
import { GameState } from '../game/types';

export interface FlightplanCallbacks {
  onChange: () => void;
  onLaunch: () => void;
  onBackToBuilder: () => void;
  onOpenContracts?: () => void;
  onLaunchGuided?: () => void;
  onSkipTutorial?: () => void;
}

export class FlightplanView {
  private root: HTMLElement;
  private state: GameState;
  private callbacks: FlightplanCallbacks;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private draggingLanding = false;
  private rafId = 0;
  private animT = 0;

  constructor(root: HTMLElement, state: GameState, callbacks: FlightplanCallbacks) {
    this.root = root;
    this.state = state;
    this.callbacks = callbacks;
    this.renderShell();
    this.bindEvents();
    this.startLoop();
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
  }

  private renderShell(): void {
    this.root.innerHTML = `
      <div class="workbench two-col">
        <div class="canvas-pane">
          <div class="tutorial-guide-host" id="fp-tutorial-host"></div>
          <canvas id="fp-canvas"></canvas>
          <div class="zone-legend">
            <span class="zone-chip"><span class="zone-dot" style="background:#3ce396;"></span>Spaceport (100% · 92% reuse)</span>
            <span class="zone-chip"><span class="zone-dot" style="background:#88c973;"></span>Plains (92%)</span>
            <span class="zone-chip"><span class="zone-dot" style="background:#2b7cc4;"></span>Ocean (72% · Sealed 94%)</span>
            <span class="zone-chip"><span class="zone-dot" style="background:#8e8aa8;"></span>Mountains (78%)</span>
            <span class="zone-chip"><span class="zone-dot" style="background:#e5626e;"></span>Restricted (FINE)</span>
            <span class="zone-chip"><span style="color:#f5b942;font-weight:700;">★</span>Museum Req</span>
            <span class="zone-chip"><span style="color:#38d9f5;font-weight:700;">◆</span>Contract Band</span>
          </div>
          <div class="builder-banner">
            Click or drag anywhere on the planet ring to aim your Landing Zone · Dotted cyan arc = Launch &amp; Guided Return
          </div>
        </div>
        <aside class="sidebar right" id="fp-sidebar"></aside>
      </div>
    `;
    this.canvas = this.root.querySelector('#fp-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.renderTutorialGuide();
    this.renderSidebar();
  }

  private renderTutorialGuide(): void {
    const host = this.root.querySelector('#fp-tutorial-host') as HTMLElement | null;
    if (!host) return;
    if (!isFlightplanTutorialStep(this.state.tutorialStep)) {
      host.innerHTML = '';
      return;
    }

    const spec = TUTORIAL_PLAN_SPECS[this.state.tutorialStep];
    const dots = [1, 2, 3]
      .map(
        (n) =>
          `<span class="tut-dot ${n < spec.stepNum ? 'done' : n === spec.stepNum ? 'active' : ''}"></span>`
      )
      .join('');
    const isFinal = spec.step === 'plan_fuel';

    host.innerHTML = `
      <div class="tutorial-card ${isFinal ? 'ready' : ''}">
        <div class="tutorial-card-top">
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="badge ${isFinal ? 'green' : 'cyan'}">FLIGHTPLAN TOUR · ${spec.stepNum}/${spec.totalSteps}</span>
            <div class="tut-dots">${dots}</div>
          </div>
          <button class="btn" id="fp-tut-skip" style="padding:2px 8px;font-size:10px;">Skip Tutorial</button>
        </div>
        <div class="tutorial-card-title">${spec.title}</div>
        <div class="tutorial-card-body">${spec.body}</div>
        <div class="tutorial-gc-quote">GROUND CONTROL: “${spec.groundControlNote}”</div>
        <div class="tutorial-card-actions">
          <button class="btn ${isFinal ? 'success' : 'primary'}" id="fp-tut-next" style="padding:7px 15px;font-size:12px;">
            ${spec.ctaLabel}
          </button>
        </div>
      </div>
    `;

    host.querySelector('#fp-tut-skip')?.addEventListener('click', () => {
      this.callbacks.onSkipTutorial?.();
    });

    host.querySelector('#fp-tut-next')?.addEventListener('click', () => {
      sfx.playMagLatch();
      if (spec.nextStep === 'flight_ignite') {
        this.callbacks.onLaunchGuided?.();
      } else {
        this.state.tutorialStep = spec.nextStep;
        this.callbacks.onChange();
        this.renderTutorialGuide();
        this.renderSidebar();
      }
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

  private renderSidebar(): void {
    const el = this.root.querySelector('#fp-sidebar') as HTMLElement;
    const plan = this.state.currentFlightPlan;
    const cfg = this.state.scaleConfig;
    const bp = this.state.currentBlueprint;
    const stats = computeCraftStats(bp, cfg);
    const est = estimateFlightPlan(bp, plan, cfg);
    const zone = getSurfaceZoneAtAngle(plan.landingAngle);
    const canAfford = stats.totalCost <= this.state.cash;

    const reserveColor =
      est.reservePercent >= 18 ? 'val-green' : est.reservePercent >= 0 ? 'val-amber' : 'val-red';
    const barPct = Math.min(100, Math.round(est.fuelUsedRatio * 100));
    const barClass = est.fuelUsedRatio <= 0.8 ? 'green' : est.fuelUsedRatio <= 1.0 ? 'amber' : 'red';

    const activeShell = plan.stayInLowestRing
      ? cfg.shells[0]
      : cfg.shells.find((s) => s.id === plan.targetShellId) ?? cfg.shells[0];

    const ringCleanup = this.state.ringCleanup ?? {};
    const shellOptions = cfg.shells
      .map((s) => {
        const pct = Math.min(100, Math.round(ringCleanup[s.id] ?? 0));
        const doneTag = pct >= RING_CLEAN_TARGET ? ' ✓ CLEAN' : ` · ${pct}% clean`;
        return `<option value="${s.id}" ${plan.targetShellId === s.id ? 'selected' : ''}>${s.code} — ${s.name} (${formatAlt(s.targetAlt)})${doneTag}</option>`;
      })
      .join('');

    const cleanupBarsHtml = cfg.shells
      .map((s) => {
        const pct = Math.min(100, Math.round(ringCleanup[s.id] ?? 0));
        const isClean = pct >= RING_CLEAN_TARGET;
        const isSel = activeShell.id === s.id;
        return `
          <div class="fp-clean-row ${isSel ? 'selected' : ''}" data-fp-target-shell="${s.id}" title="Click to target ${s.code}">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:10.5px;">
              <span class="mono" style="color:${s.color};font-weight:700;">${s.code}</span>
              <span class="mono ${isClean ? 'val-green' : 'muted'}">${pct}%${isClean ? ' · CLEAN ✓' : ` / ${RING_CLEAN_TARGET}%`}</span>
            </div>
            <div class="bar-track" style="height:5px;margin-top:2px;">
              <div class="bar-fill ${isClean ? 'green' : ''}" style="width:${pct}%;background:${isClean ? 'var(--green)' : s.color};"></div>
            </div>
          </div>
        `;
      })
      .join('');

    const hasArmorOrPd =
      bp.panels.some((p) => p.material === 'whipple') ||
      bp.parts.some((p) => p.defId === 'bulkhead_2x1' || p.defId === 'pd_rotary');
    const hazardRating = activeShell.hazardRating ?? 0;
    const hazardLabel = activeShell.hazardLabel ?? 'LOW · SAFE';
    const hazardBadgeCls =
      hazardRating >= 1.2
        ? 'red'
        : hazardRating >= 0.65
          ? 'amber'
          : hazardRating > 0
            ? 'cyan'
            : 'green';
    const lethalStarterWarn =
      hazardRating >= 0.65 && !hasArmorOrPd
        ? `<div class="feed-toast bad" style="width:100%">⚠ ${activeShell.code} is lethal to starter hulls! Add Whipple panels, 2×1 Bulkheads, or Rotary PD first.</div>`
        : '';

    // Build Mission Targets & Expected Orbital Bands list (Active Museum + Agency Contracts + Relics in selected ring)
    const activeContracts = this.state.contracts.filter((c) => !c.completed);
    const hasMagClamp = bp.parts.some((p) => p.defId === 'mag_clamp' || p.defId === 'mag_rack_dual');
    const exhibitedIds = new Set(
      this.state.recoveredCatalog.filter((r) => r.method === 'museum').map((r) => r.catalogId)
    );
    const requestedCatalogIds = new Set(
      activeContracts.filter((c) => c.targetCatalogId).map((c) => c.targetCatalogId!)
    );

    const activeTargetsHtml = activeContracts.length
      ? activeContracts
          .map((c) => {
            const expectedId = getContractExpectedShellId(c);
            const expectedShell = cfg.shells.find((s) => s.id === expectedId) ?? cfg.shells[0];
            const isTargeted = activeShell.id === expectedShell.id;
            const isMuseum = c.source === 'museum';
            const remLaunches =
              c.remainingLaunches ??
              (isMuseum ? MUSEUM_CONTRACT_LAUNCHES : CONTRACT_DEFAULT_LAUNCHES);
            return `
              <div class="fp-target-row ${isMuseum ? 'museum' : ''}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                  <span class="badge ${isMuseum ? 'amber' : 'cyan'}">${isMuseum ? '★ MUSEUM' : '◆ CONTRACT'}</span>
                  <span class="mono muted" style="font-size:9.5px;">🚀 ${formatContractRemainingLaunches(remLaunches)}</span>
                </div>
                <strong style="font-size:11.5px;line-height:1.25;">${escapeHtml(c.title)}</strong>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span class="mono" style="font-size:10px;color:${isTargeted ? 'var(--green)' : 'var(--amber)'};">
                    Band: ${expectedShell.code} · ${c.progress}/${c.targetCount}
                  </span>
                  <button
                    class="btn ${isTargeted ? '' : 'primary'}"
                    data-fp-target-shell="${expectedShell.id}"
                    style="padding:2px 7px;font-size:10px;"
                    ${isTargeted ? 'disabled' : ''}
                  >
                    ${isTargeted ? 'Targeted ✓' : `Target ${expectedShell.code}`}
                  </button>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="part-desc">No active contracts selected. Pick Agency or Museum jobs on the <strong>Contracts</strong> page!</div>`;

    const shellRelics = getCuratedArtifactsForShell(activeShell.id).filter(
      (a) => !exhibitedIds.has(a.catalogId)
    );
    const relicListHtml = shellRelics.length
      ? `
        <div style="margin-top:4px;padding-top:6px;border-top:1px solid var(--border);">
          <div class="mono muted" style="font-size:10px;margin-bottom:4px;">
            MUSEUM RELICS EXPECTED IN ${activeShell.code} (${shellRelics.length}):
          </div>
          <div style="display:flex;flex-direction:column;gap:3px;">
            ${shellRelics
              .slice(0, 4)
              .map((a) => {
                const isReq = requestedCatalogIds.has(a.catalogId);
                return `
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:11px;">
                    <span style="color:${a.origin === 'comical' ? '#ff9de2' : '#f5d073'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                      ★ ${a.name}
                    </span>
                    ${isReq ? '<span class="badge amber">REQ</span>' : `<span class="mono muted" style="font-size:9.5px;">${a.catalogId}</span>`}
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : `<div class="mono val-green" style="font-size:10.5px;margin-top:4px;">✓ All curated ${activeShell.code} Museum relics already exhibited!</div>`;

    const needClampWarn =
      activeContracts.some(
        (c) =>
          c.kind === 'museum_maglock' &&
          c.targetCatalogId !== 'EDU-0002' &&
          getContractExpectedShellId(c) === activeShell.id
      ) && !hasMagClamp
        ? `<div class="feed-toast warn" style="width:100%;">Tip: Mount a <strong>Mag-Lock Salvage Clamp</strong> in Blueprint Bench to bring Museum relics home intact!</div>`
        : '';

    const playerDebrisList = this.state.persistentPlayerDebris;
    const playerDebrisHtml = playerDebrisList.length
      ? playerDebrisList
          .map((pw) => {
            const alt = Math.max(0, Math.hypot(pw.x, pw.y) - cfg.planetRadius);
            let nearestShell = cfg.shells.find((s) => s.id === pw.shellId) ?? cfg.shells[0];
            let bestDist = Infinity;
            for (const s of cfg.shells) {
              const d = Math.abs(alt - s.targetAlt);
              if (d < bestDist) {
                bestDist = d;
                nearestShell = s;
              }
            }
            const isTargeted = activeShell.id === nearestShell.id;
            return `
              <div class="fp-target-row hazard">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                  <span class="mono val-red" style="font-size:10.5px;font-weight:700;">${escapeHtml(pw.catalog?.catalogId ?? pw.id)}</span>
                  <span class="badge red">HAZARD · ${nearestShell.code}</span>
                </div>
                <strong style="font-size:11.5px;">${escapeHtml(pw.catalog?.name ?? 'Stranded Craft')}</strong>
                <div class="part-desc" style="font-size:10.5px;">${escapeHtml(pw.catalog?.story ?? 'Vulnerable to fragmentation until recovered or de-orbited.')}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <span class="mono muted" style="font-size:10px;">Alt: ${formatAlt(alt)}</span>
                  <button
                    class="btn ${isTargeted ? '' : 'primary'}"
                    data-fp-target-shell="${nearestShell.id}"
                    style="padding:2px 7px;font-size:10px;"
                    ${isTargeted ? 'disabled' : ''}
                  >
                    ${isTargeted ? 'Targeted ✓' : `Target ${nearestShell.code}`}
                  </button>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="mono val-green" style="font-size:10.5px;">✓ Clean skies — 0 stranded player wrecks in orbit.</div>`;

    // Progressive right-sidebar disclosure during the 3-stop Flightplan onboarding tour!
    const fpTutStep = isFlightplanTutorialStep(this.state.tutorialStep) ? this.state.tutorialStep : null;
    const sectionCls = (sec: string): string => {
      if (!fpTutStep) return '';
      if (fpTutStep === 'plan_map') {
        if (sec === 'landing') return 'fp-tut-spotlight';
        if (sec === 'route') return 'fp-tut-dim';
        return 'fp-tut-hidden';
      }
      if (fpTutStep === 'plan_route') {
        if (sec === 'route' || sec === 'cleanup' || sec === 'targets') return 'fp-tut-spotlight';
        return 'fp-tut-hidden';
      }
      // plan_fuel: reveal fuel, landing & launch highlighted; gently dim earlier route/cleanup/targets
      if (sec === 'wrecks') return 'fp-tut-hidden';
      if (sec === 'fuel' || sec === 'landing' || sec === 'launch') return 'fp-tut-spotlight';
      return 'fp-tut-dim';
    };

    const tutIntroBanner = fpTutStep
      ? `
        <div class="fp-tut-sidebar-note mono">
          ${
            fpTutStep === 'plan_map'
              ? 'TOUR 1/3 · Try dragging the green crosshair on the planet to see Landing Zone multipliers update!'
              : fpTutStep === 'plan_route'
                ? 'TOUR 2/3 · Highlighted: Orbital Ring, Cleanup % & Mission Targets'
                : 'TOUR 3/3 · Highlighted: Fuel Margin, Landing Zone & Launch'
          }
        </div>
      `
      : '';

    el.innerHTML = `
      ${tutIntroBanner}
      <div class="panel-section ${sectionCls('route')}" data-fp-section="route">
        <div class="section-title">Flightplan Route</div>
        <div class="field">
          <div class="field-label"><span>Target Orbital Ring</span></div>
          <select id="fp-shell" ${plan.stayInLowestRing ? 'disabled' : ''}>
            ${shellOptions}
          </select>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="mono muted" style="font-size:10.5px;">Ring Hazard</span>
          <span class="badge ${hazardBadgeCls}">${hazardLabel}</span>
        </div>
        ${lethalStarterWarn}

        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;">
          <input type="checkbox" id="fp-lowest" ${plan.stayInLowestRing ? 'checked' : ''} />
          <span>Stay in lowest ring (VLEO) whole flight</span>
        </label>

        <div class="field">
          <div class="field-label">
            <span>Planned Orbit Arc</span>
            <span class="val-cyan">${plan.orbitLoops.toFixed(2)} loops</span>
          </div>
          <input type="range" id="fp-loops" min="0.45" max="2.0" step="0.05" value="${plan.orbitLoops}" />
        </div>

        <div class="field">
          <div class="field-label">
            <span>Speed Envelope Tolerance</span>
            <span class="val-cyan">±${Math.round(plan.speedBandTolerance * 100)}%</span>
          </div>
          <input type="range" id="fp-tol" min="0.10" max="0.28" step="0.02" value="${plan.speedBandTolerance}" />
        </div>
      </div>

      <div class="panel-section ${sectionCls('cleanup')}" data-fp-section="cleanup">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div class="section-title" style="margin:0;">Orbital Cleanup Progress</div>
          <span class="mono muted" style="font-size:10px;">Goal: ${RING_CLEAN_TARGET}% / band</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;">
          ${cleanupBarsHtml}
        </div>
      </div>

      <div class="panel-section ${sectionCls('targets')}" data-fp-section="targets">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div class="section-title" style="margin:0;">Mission Targets &amp; Expected Bands</div>
          ${this.callbacks.onOpenContracts && !fpTutStep ? `<button class="btn" id="fp-open-contracts" style="padding:2px 7px;font-size:10px;">Contracts →</button>` : ''}
        </div>
        ${activeTargetsHtml}
        ${needClampWarn}
        ${relicListHtml}
      </div>

      <div class="panel-section ${sectionCls('wrecks')}" data-fp-section="wrecks">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div class="section-title" style="margin:0;">Self-Inflicted Player Debris</div>
          <span class="badge ${playerDebrisList.length > 0 ? 'red' : 'green'}">${playerDebrisList.length} ACTIVE</span>
        </div>
        ${playerDebrisHtml}
      </div>

      <div class="panel-section ${sectionCls('fuel')}" data-fp-section="fuel">
        <div class="section-title">Fuel Range &amp; Excess Budget</div>
        <div class="bar-track" style="height:10px;">
          <div class="bar-fill ${barClass}" style="width:${barPct}%;"></div>
        </div>
        <div class="kv-grid">
          <span class="k">Required Δv</span>
          <span class="v">${Math.round(est.requiredDeltaV)} m/s</span>
          <span class="k">Craft Available Δv</span>
          <span class="v val-cyan">${Math.round(est.availableDeltaV)} m/s</span>
          <span class="k">Fuel Excess / Reserve</span>
          <span class="v ${reserveColor}">${est.reservePercent >= 0 ? '+' : ''}${est.reservePercent}% (${Math.round(est.reserveDeltaV)} m/s)</span>
          <span class="k">Target Cruise Speed</span>
          <span class="v">${Math.round(est.targetOrbitalSpeed)} m/s</span>
          <span class="k">Safe Speed Band</span>
          <span class="v val-green">${Math.round(est.minSafeSpeed)}–${Math.round(est.maxSafeSpeed)} m/s</span>
          <span class="k">Est. Run Duration</span>
          <span class="v">~${est.estimatedDurationSec} s</span>
        </div>
        <div class="part-desc">
          ${
            est.reservePercent >= 18
              ? 'Healthy fuel excess for chasing off-line catalog objects and hauling heavy salvage home.'
              : est.reservePercent >= 0
                ? 'Tight fuel margin — heavy captured debris could pull you short of the landing zone.'
                : 'Over fuel budget! Stay in VLEO, shorten the orbit arc, or add another tank in Blueprint Bench.'
          }
        </div>
      </div>

      <div class="panel-section ${sectionCls('landing')}" data-fp-section="landing">
        <div class="section-title">Chosen Landing Zone</div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="color:${zone.color};">${zone.name}</strong>
          <span class="badge">${zone.kind}</span>
        </div>
        <div class="kv-grid">
          <span class="k">Salvage Multiplier</span>
          <span class="v">${Math.round(zone.salvageMultiplier * 100)}%</span>
          <span class="k">Recovery Fee</span>
          <span class="v val-amber">-$${zone.recoveryFee}</span>
          <span class="k">Intact Part Reuse</span>
          <span class="v val-green">${Math.round(zone.partReuseRatio * 100)}%</span>
          ${
            zone.finePerImpact > 0
              ? `<span class="k">Restricted Fine</span><span class="v val-red">-$${zone.finePerImpact}</span>`
              : ''
          }
        </div>
        <div class="btn-row">
          <button class="btn" id="fp-snap-home">Aim Home Spaceport</button>
          <button class="btn" id="fp-snap-ocean">Aim Ocean Corridor</button>
        </div>
      </div>

      <div class="panel-section ${sectionCls('launch')}" data-fp-section="launch">
        <div class="kv-grid">
          <span class="k">Craft</span>
          <span class="v">${escapeHtml(bp.name)}</span>
          <span class="k">Launch Cost</span>
          <span class="v ${canAfford ? 'val-green' : 'val-red'}">$${stats.totalCost}</span>
        </div>
        ${
          !canAfford
            ? `<div class="feed-toast bad" style="width:100%">Insufficient funds ($${Math.round(this.state.cash)}). Switch to the free Bootstrap preset in Builder!</div>`
            : ''
        }
        <button class="btn success" id="fp-launch" ${!canAfford || !stats.hasPod || !stats.hasEngine ? 'disabled' : ''} style="padding:11px;font-size:13px;">
          ${fpTutStep === 'plan_fuel' ? '▶ LAUNCH FIRST MISSION ($0)' : 'LAUNCH MISSION'}
        </button>
        <button class="btn" id="fp-back">← Back to Blueprint Bench</button>
      </div>
    `;

    // Smoothly scroll spotlighted sidebar sections into view when advancing the tour
    if (fpTutStep === 'plan_fuel') {
      requestAnimationFrame(() => {
        const fuelEl = el.querySelector('[data-fp-section="fuel"]') as HTMLElement | null;
        fuelEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else if (fpTutStep === 'plan_route' || fpTutStep === 'plan_map') {
      el.scrollTop = 0;
    }

    el.querySelector('#fp-shell')!.addEventListener('change', (e) => {
      plan.targetShellId = (e.target as HTMLSelectElement).value;
      this.callbacks.onChange();
      this.renderSidebar();
    });

    el.querySelector('#fp-lowest')!.addEventListener('change', (e) => {
      plan.stayInLowestRing = (e.target as HTMLInputElement).checked;
      if (plan.stayInLowestRing) plan.targetShellId = cfg.shells[0].id;
      this.callbacks.onChange();
      this.renderSidebar();
    });

    el.querySelector('#fp-loops')!.addEventListener('input', (e) => {
      plan.orbitLoops = Number((e.target as HTMLInputElement).value);
      this.callbacks.onChange();
      this.renderSidebar();
    });

    el.querySelector('#fp-tol')!.addEventListener('input', (e) => {
      plan.speedBandTolerance = Number((e.target as HTMLInputElement).value);
      this.callbacks.onChange();
      this.renderSidebar();
    });

    el.querySelector('#fp-snap-home')!.addEventListener('click', () => {
      plan.landingAngle = 0;
      plan.landingZoneId = 'spaceport_home';
      this.callbacks.onChange();
      this.renderSidebar();
    });

    el.querySelector('#fp-snap-ocean')!.addEventListener('click', () => {
      plan.landingAngle = 1.75;
      plan.landingZoneId = 'pacific_basin';
      this.callbacks.onChange();
      this.renderSidebar();
    });

    el.querySelector('#fp-launch')!.addEventListener('click', () => {
      if (isFlightplanTutorialStep(this.state.tutorialStep) && this.callbacks.onLaunchGuided) {
        this.callbacks.onLaunchGuided();
      } else {
        this.callbacks.onLaunch();
      }
    });

    el.querySelector('#fp-back')!.addEventListener('click', () => {
      this.callbacks.onBackToBuilder();
    });

    el.querySelector('#fp-open-contracts')?.addEventListener('click', () => {
      this.callbacks.onOpenContracts?.();
    });

    el.querySelectorAll('[data-fp-target-shell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-fp-target-shell')!;
        plan.targetShellId = targetId;
        plan.stayInLowestRing = targetId === cfg.shells[0].id;
        this.callbacks.onChange();
        this.renderSidebar();
      });
    });
  }

  private updateLandingFromPointer(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const cx = rect.width * 0.5;
    const cy = rect.height * 0.5;
    const dx = clientX - rect.left - cx;
    const dy = clientY - rect.top - cy;
    // Angle 0 is North (dx=0, dy<0), increasing clockwise: atan2(dx, -dy)
    const theta = normalizeAngle(Math.atan2(dx, -dy));
    this.state.currentFlightPlan.landingAngle = theta;
    this.state.currentFlightPlan.landingZoneId = getSurfaceZoneAtAngle(theta).id;
    this.callbacks.onChange();
    this.renderSidebar();
  }

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.draggingLanding) return;
    this.updateLandingFromPointer(e.clientX, e.clientY);
  };

  private handleMouseUp = (): void => {
    this.draggingLanding = false;
  };

  private bindEvents(): void {
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.draggingLanding = true;
      this.updateLandingFromPointer(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
  }

  private startLoop(): void {
    const tick = () => {
      this.animT += 0.008;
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

    const cfg = this.state.scaleConfig;
    const plan = this.state.currentFlightPlan;
    const est = estimateFlightPlan(this.state.currentBlueprint, plan, cfg);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxWorldR = cfg.planetRadius + cfg.shells[cfg.shells.length - 1].maxAlt * 1.12;
    const scale = (Math.min(w, h) * 0.45) / maxWorldR;
    const pRadPx = cfg.planetRadius * scale;
    const timeSec = this.animT * 2.1;

    // 0. Subtle deep-space starfield & nebula backdrop
    drawSpaceBackdrop(ctx, {
      width: w,
      height: h,
      camX: 0,
      camY: 0,
      timeSec,
      subtleMode: true,
    });

    // 1. Orbital Shells (highlight bands with Active Contracts & Museum Requested Artifacts!)
    const activeContracts = this.state.contracts.filter((c) => !c.completed);
    const exhibitedIds = new Set(
      this.state.recoveredCatalog.filter((r) => r.method === 'museum').map((r) => r.catalogId)
    );
    const targetPulse = 0.5 + 0.5 * Math.sin(timeSec * 3.0);

    for (let sIdx = 0; sIdx < cfg.shells.length; sIdx++) {
      const s = cfg.shells[sIdx];
      const rIn = (cfg.planetRadius + s.minAlt) * scale;
      const rOut = (cfg.planetRadius + s.maxAlt) * scale;
      const rMid = (rIn + rOut) * 0.5;
      const isSelected =
        (plan.stayInLowestRing && s.id === cfg.shells[0].id) ||
        (!plan.stayInLowestRing && s.id === plan.targetShellId);

      const shellContracts = activeContracts.filter((c) => getContractExpectedShellId(c) === s.id);
      const museumReqs = shellContracts.filter((c) => c.source === 'museum');
      const agencyReqs = shellContracts.filter((c) => c.source !== 'museum');

      ctx.beginPath();
      ctx.arc(cx, cy, rMid, 0, Math.PI * 2);
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = isSelected ? 0.24 : shellContracts.length > 0 ? 0.14 : 0.08;
      ctx.lineWidth = Math.max(2, rOut - rIn);
      ctx.stroke();

      ctx.globalAlpha = isSelected ? 0.85 : shellContracts.length > 0 ? 0.52 : 0.28;
      ctx.lineWidth = isSelected ? 1.35 : 1;
      ctx.beginPath();
      ctx.arc(cx, cy, rMid, 0, Math.PI * 2);
      ctx.stroke();

      // Subtle golden dashed ring accent when a Museum or Contract target is expected in this band!
      if (shellContracts.length > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rMid, 0, Math.PI * 2);
        ctx.strokeStyle = museumReqs.length > 0 ? '#f5b942' : '#38d9f5';
        ctx.globalAlpha = 0.26 + targetPulse * 0.22;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([5, 7]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.globalAlpha = isSelected ? 1 : shellContracts.length > 0 ? 0.85 : 0.55;
      ctx.fillStyle = s.color;
      ctx.font = '10px "Cascadia Code", monospace';
      const cleanPct = Math.min(100, Math.round(this.state.ringCleanup?.[s.id] ?? 0));
      const cleanSuffix = cleanPct >= RING_CLEAN_TARGET ? ' ✓' : cleanPct > 0 ? ` ${cleanPct}%` : '';
      const ringTag =
        museumReqs.length > 0 && agencyReqs.length > 0
          ? `${s.code}${cleanSuffix} ★◆`
          : museumReqs.length > 0
            ? `${s.code}${cleanSuffix} ★`
            : agencyReqs.length > 0
              ? `${s.code}${cleanSuffix} ◆`
              : `${s.code}${cleanSuffix}`;
      ctx.fillText(ringTag, cx + 6, cy - rMid + 3);
    }
    ctx.globalAlpha = 1;

    // 2–4. Textured Planet Disc, Biome Silhouettes (City, Mountains, Spaceport, Plains, Oceans) & Atmosphere
    drawPlanetWorld(ctx, {
      width: w,
      height: h,
      planetCenterSX: cx,
      planetCenterSY: cy,
      planetRadPx: pRadPx,
      planetRadiusM: cfg.planetRadius,
      atmosphereHeightM: cfg.atmosphereHeight,
      ppm: scale,
      timeSec,
      camX: 0,
      camY: 0,
      launchSites: this.state.launchSites,
      isMapView: true,
    });

    // 5. Launch Sites markers & concurrent Autonomous Fleet corridor previews
    const autoPulse = 0.5 + 0.5 * Math.sin(timeSec * 3.5);
    let autoIdx = 0;
    for (const site of this.state.launchSites) {
      const sx = cx + pRadPx * Math.sin(site.angle);
      const sy = cy - pRadPx * Math.cos(site.angle);
      const isAutoActive = site.unlocked && site.active && site.id !== 'pad_home';
      ctx.fillStyle = isAutoActive ? '#2ef2c4' : site.unlocked ? '#3ce396' : '#4a6580';
      ctx.beginPath();
      ctx.arc(sx, sy, isAutoActive ? 5.2 : site.unlocked ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();

      if (isAutoActive) {
        const shell =
          cfg.shells.find((s) => s.id === (site.assignedTargetShellId ?? cfg.shells[0].id)) ?? cfg.shells[0];
        const bandHalf = (shell.maxAlt - shell.minAlt) * 0.28;
        const altOff = (autoIdx % 2 === 0 ? 1 : -1) * Math.min(26, Math.max(15, bandHalf));
        const rOrbit = (cfg.planetRadius + Math.max(cfg.atmosphereHeight + 25, shell.targetAlt + altOff)) * scale;
        autoIdx += 1;

        // Faint teal dashed orbit ring showing where this autonomous ship launches concurrently!
        ctx.save();
        ctx.strokeStyle = 'rgba(46, 242, 196, 0.36)';
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(cx, cy, rOrbit, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Pulsing traffic diamond at the autonomous pad
        const dR = 7 + autoPulse * 2.5;
        ctx.strokeStyle = '#2ef2c4';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(sx, sy - dR);
        ctx.lineTo(sx + dR, sy);
        ctx.lineTo(sx, sy + dR);
        ctx.lineTo(sx - dR, sy);
        ctx.closePath();
        ctx.stroke();

        const numMatch = site.name.match(/\d+/);
        const tag = numMatch ? `AUTO-${numMatch[0]}` : 'AUTO';
        ctx.font = 'bold 9.5px "Cascadia Code", monospace';
        ctx.fillStyle = '#2ef2c4';
        ctx.fillText(tag, sx + 9, sy + 3);
        ctx.restore();
      }
    }

    // 6. Existing player-created stranded debris (with PLY-#### tag matching sidebar!)
    for (const pd of this.state.persistentPlayerDebris) {
      const dx = cx + pd.x * scale;
      const dy = cy - pd.y * scale;
      drawTrackedMapObjectIcon(ctx, dx, dy, true, false);
      ctx.font = 'bold 9px "Cascadia Code", monospace';
      ctx.fillStyle = '#ff7b88';
      ctx.fillText(pd.catalog?.catalogId ?? 'PLY', dx + 10, dy + 3);
    }

    // 6b. Plot Active Museum Requested Objects & Contract Band Markers inside their expected orbital rings!
    for (let sIdx = 0; sIdx < cfg.shells.length; sIdx++) {
      const s = cfg.shells[sIdx];
      const rMid = (cfg.planetRadius + s.targetAlt) * scale;
      const shellContracts = activeContracts.filter((c) => getContractExpectedShellId(c) === s.id);
      const museumContracts = shellContracts.filter((c) => c.source === 'museum');
      const agencyContracts = shellContracts.filter((c) => c.source !== 'museum');

      // Plot each Museum Requested artifact with a crisp dashed purple-gold icon + label!
      museumContracts.forEach((mc, mIdx) => {
        const ang = 0.95 + sIdx * 0.42 + mIdx * 0.55 + this.animT * 0.14;
        const mx = cx + rMid * Math.sin(ang);
        const my = cy - rMid * Math.cos(ang);
        drawTrackedMapObjectIcon(ctx, mx, my, false, false);
        ctx.save();
        ctx.strokeStyle = `rgba(245, 185, 66, ${(0.55 + targetPulse * 0.45).toFixed(2)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(mx, my, 9.5 + targetPulse * 2, 0, Math.PI * 2);
        ctx.stroke();
        const art = mc.targetCatalogId ? getCuratedArtifactById(mc.targetCatalogId) : null;
        const lbl = art ? `★ ${art.catalogId} (${s.code})` : `★ MUSEUM (${s.code})`;
        ctx.font = 'bold 9.5px "Cascadia Code", monospace';
        ctx.fillStyle = '#f5d073';
        ctx.fillText(lbl, mx + 12, my + 3);
        ctx.restore();
      });

      // Plot Agency Contract Band beacon on the opposite flank of the expected ring
      if (agencyContracts.length > 0) {
        const ang = 4.65 - sIdx * 0.34 + this.animT * 0.11;
        const ax = cx + rMid * Math.sin(ang);
        const ay = cy - rMid * Math.cos(ang);
        ctx.save();
        ctx.fillStyle = '#38d9f5';
        ctx.strokeStyle = '#07131e';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(ax, ay - 5.2);
        ctx.lineTo(ax + 5.2, ay);
        ctx.lineTo(ax, ay + 5.2);
        ctx.lineTo(ax - 5.2, ay);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.font = 'bold 9.5px "Cascadia Code", monospace';
        ctx.fillStyle = '#7ee8ff';
        const lbl =
          agencyContracts.length > 1
            ? `◆ ${agencyContracts.length} CONTRACTS (${s.code})`
            : `◆ CONTRACT (${s.code})`;
        ctx.textAlign = 'right';
        ctx.fillText(lbl, ax - 9, ay + 3);
        ctx.textAlign = 'left';
        ctx.restore();
      }

      // If this ring is selected and has un-exhibited Museum relics (not already plotted by a contract), show subtle ★ pins
      const isSelected =
        (plan.stayInLowestRing && s.id === cfg.shells[0].id) ||
        (!plan.stayInLowestRing && s.id === plan.targetShellId);
      if (isSelected && museumContracts.length === 0) {
        const unexhibited = getCuratedArtifactsForShell(s.id).filter(
          (a) => !exhibitedIds.has(a.catalogId)
        );
        unexhibited.slice(0, 2).forEach((art, idx) => {
          const ang = 1.35 + idx * 1.45 + this.animT * 0.12;
          const rx = cx + rMid * Math.sin(ang);
          const ry = cy - rMid * Math.cos(ang);
          drawTrackedMapObjectIcon(ctx, rx, ry, false, false);
          ctx.font = '9px "Cascadia Code", monospace';
          ctx.fillStyle = 'rgba(210, 190, 255, 0.85)';
          ctx.fillText(`★ ${art.catalogId}`, rx + 10, ry + 3);
        });
      }
    }

    // 7. Flightplan Spline Guideline
    if (est.waypoints.length > 1) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < est.waypoints.length; i++) {
        const pt = est.waypoints[i];
        const sx = cx + pt.x * scale;
        const sy = cy - pt.y * scale;
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = est.reserveDeltaV >= 0 ? '#38d9f5' : '#ff5c6c';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Animated marker moving along flightplan
      const idx = Math.floor((this.animT % 1) * (est.waypoints.length - 1));
      const p = est.waypoints[idx];
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx + p.x * scale, cy - p.y * scale, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Chosen Landing Target crosshair
    const landX = cx + pRadPx * Math.sin(plan.landingAngle);
    const landY = cy - pRadPx * Math.cos(plan.landingAngle);
    ctx.strokeStyle = '#3ce396';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(landX, landY, 9, 0, Math.PI * 2);
    ctx.moveTo(landX - 13, landY);
    ctx.lineTo(landX + 13, landY);
    ctx.moveTo(landX, landY - 13);
    ctx.lineTo(landX, landY + 13);
    ctx.stroke();

    // Label Home Spaceport & subtle biome hints inside the planet disc
    ctx.font = '11px "Cascadia Code", monospace';
    ctx.fillStyle = '#3ce396';
    ctx.textAlign = 'center';
    ctx.fillText('HOME PAD', cx, cy - pRadPx + 18);
    if (pRadPx >= 92) {
      ctx.font = '9px "Cascadia Code", monospace';
      const labelR = pRadPx - 20;
      const hints: { a: number; text: string; color: string }[] = [
        { a: 0.64, text: 'STEPPE', color: 'rgba(136, 201, 115, 0.72)' },
        { a: 1.8, text: 'OCEAN', color: 'rgba(98, 186, 250, 0.74)' },
        { a: 3.05, text: 'MOUNTAINS', color: 'rgba(176, 174, 212, 0.78)' },
        { a: 4.0, text: 'METRO', color: 'rgba(255, 130, 144, 0.85)' },
        { a: 5.0, text: 'SEA', color: 'rgba(98, 186, 250, 0.72)' },
      ];
      for (const hnt of hints) {
        ctx.fillStyle = hnt.color;
        ctx.fillText(hnt.text, cx + labelR * Math.sin(hnt.a), cy - labelR * Math.cos(hnt.a) + 3);
      }
    }
    ctx.font = '11px "Cascadia Code", monospace';
    ctx.fillStyle = '#7f9db8';
    ctx.fillText(`R = ${formatAlt(cfg.planetRadius)}`, cx, cy + 4);
    ctx.textAlign = 'left';
  }
}

function formatAlt(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} km`;
  return `${Math.round(m)} m`;
}
