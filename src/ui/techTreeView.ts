import { escapeHtml } from '../game/blueprintShare';
import { computeCraftStats } from '../game/craftPhysics';
import {
  getEffectiveTechResearchCost,
  getMissingTechPrereqs,
  isTechFieldGoalMet,
  isTechResearchable,
  isTechUnlocked,
  PARTS,
  TECH_TREE,
} from '../game/parts';
import { getPartSvgMarkup, UI_ICONS } from '../game/svgAssets';
import { CraftBlueprint, GameState, TechNode } from '../game/types';

export class TechTreeView {
  private root: HTMLElement;
  private state: GameState;
  private onUpdate: () => void;
  private onFleetActivated?: (padName: string, bpName: string) => void;
  private resizeRaf = 0;

  constructor(
    root: HTMLElement,
    state: GameState,
    onUpdate: () => void,
    onFleetActivated?: (padName: string, bpName: string) => void
  ) {
    this.root = root;
    this.state = state;
    this.onUpdate = onUpdate;
    this.onFleetActivated = onFleetActivated;
    this.render();
    window.addEventListener('resize', this.handleResize);
  }

  public destroy(): void {
    window.removeEventListener('resize', this.handleResize);
    cancelAnimationFrame(this.resizeRaf);
  }

  private handleResize = (): void => {
    cancelAnimationFrame(this.resizeRaf);
    this.resizeRaf = requestAnimationFrame(() => this.drawConnectors());
  };

  private render(): void {
    const state = this.state;
    const researchableNodes = TECH_TREE.filter((t) => t.tier > 0);
    const unlockedCount = researchableNodes.filter((t) =>
      isTechUnlocked(t.id, state.unlockedTechIds)
    ).length;
    const autoUnlocked = isTechUnlocked('tech_autopilot', state.unlockedTechIds);

    const colHeaders = [
      'TIER 0 · BASELINE',
      'TIER 1 · FIELD GEAR',
      'TIER 2 · MAGNETICS & RECOVERY',
      'TIER 3 · ARMOR & LASERS',
      'TIER 4 · DEEP-ORBIT TECH',
      'TIER 5 · CAPSTONES',
    ];

    const nodesHtml = TECH_TREE.map((node) => this.renderNodeCard(node)).join('');

    const blueprintChoices: CraftBlueprint[] = [state.currentBlueprint];
    for (const saved of state.savedBlueprints ?? []) {
      if (!blueprintChoices.some((b) => b.id === saved.id && b.name === saved.name)) {
        blueprintChoices.push(saved);
      }
    }
    const provenSet = new Set(state.provenShellIds ?? []);

    const sitesHtml = state.launchSites
      .map((ls) => {
        if (ls.id === 'pad_home') {
          return `
            <div class="card unlocked">
              <div style="display:flex;justify-content:space-between;">
                <strong>${ls.name}</strong>
                <span class="badge green">MANUAL HQ</span>
              </div>
              <div class="part-desc">Primary human-piloted launch &amp; refurbishment spaceport. Completing a safe flight in any orbital band unlocks that band for your autonomous fleet.</div>
            </div>
          `;
        }
        const canUnlock = !ls.unlocked && autoUnlocked && state.cash >= ls.unlockCost;
        const pct = ls.active ? Math.min(100, Math.round((ls.cycleProgressSec / ls.cycleDurationSec) * 100)) : 0;
        const selectedShell = ls.assignedTargetShellId ?? [...provenSet][0] ?? state.scaleConfig.shells[0].id;
        const selectedBpName = ls.assignedBlueprint?.name ?? ls.assignedBlueprintName ?? state.currentBlueprint.name;
        const hasAnyProvenBand = provenSet.size > 0 || Boolean(ls.assignedTargetShellId);

        const bpOpts = blueprintChoices
          .map(
            (bp, idx) =>
              `<option value="${idx}" ${bp.name === selectedBpName ? 'selected' : ''}>${escapeHtml(bp.name)}${idx === 0 ? ' (Current Bench)' : ''}</option>`
          )
          .join('');

        const shellOpts = state.scaleConfig.shells
          .map((sh) => {
            const isProven = provenSet.has(sh.id) || ls.assignedTargetShellId === sh.id;
            return `<option value="${sh.id}" ${sh.id === selectedShell ? 'selected' : ''} ${isProven ? '' : 'disabled'}>${sh.code} — ${sh.name}${isProven ? ' ✓ Proven' : ' (Complete 1 manual flight first)'}</option>`;
          })
          .join('');

        const statusBadge = !ls.unlocked
          ? '<span class="badge amber">LOCKED</span>'
          : ls.active && !ls.paused
            ? '<span class="badge green">LAUNCHING</span>'
            : ls.active && ls.paused
              ? '<span class="badge amber">PAUSED</span>'
              : '<span class="badge cyan">READY</span>';

        return `
          <div class="card ${ls.unlocked ? 'unlocked' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong>${ls.name}</strong>
              ${statusBadge}
            </div>
            ${
              !ls.unlocked
                ? `
                  <div class="part-desc">Requires <strong>Autonomous Fleet Avionics</strong> (Tier 4) + build capital. Launches your actual blueprinted craft concurrently on every manual run!</div>
                  <button class="btn ${canUnlock ? 'primary' : ''}" data-unlock-pad="${ls.id}" ${canUnlock ? '' : 'disabled'}>
                    Build Launch Site ($${ls.unlockCost})
                  </button>
                `
                : `
                  <div class="field" style="margin-top:4px;">
                    <div class="field-label"><span>Assigned Blueprinted Craft</span></div>
                    <select data-pad-bp="${ls.id}">${bpOpts}</select>
                  </div>
                  <div class="field">
                    <div class="field-label"><span>Target Orbital Band (Human-Proven)</span></div>
                    <select data-pad-shell="${ls.id}">${shellOpts}</select>
                  </div>
                  ${
                    ls.active
                      ? `
                        <div class="kv-grid">
                          <span class="k">Active Craft</span><span class="v val-cyan">${escapeHtml(ls.assignedBlueprint?.name ?? ls.assignedBlueprintName ?? 'Assigned Craft')}</span>
                          <span class="k">Yield / Cycle</span><span class="v val-green">+$${ls.provenCashPerCycle} · +${ls.provenResearchPerCycle} RP</span>
                        </div>
                        <div class="bar-track"><div class="bar-fill ${ls.paused ? 'amber' : 'green'}" style="width:${pct}%;"></div></div>
                      `
                      : `<div class="part-desc">${hasAnyProvenBand ? 'Select any blueprinted ship & proven orbital band, then dispatch this pad!' : 'Safely land one manual flight in any band (e.g. VLEO) to certify that band for autonomous launches.'}</div>`
                  }
                  <div class="btn-row" style="margin-top:4px;">
                    <button class="btn ${ls.active ? (ls.paused ? 'success' : 'amber') : 'primary'}" data-pad-dispatch="${ls.id}" ${!hasAnyProvenBand && !ls.active ? 'disabled' : ''}>
                      ${!ls.active ? '▶ Dispatch Blueprinted Craft' : ls.paused ? '▶ Resume Launches' : '⏸ Pause Pad'}
                    </button>
                  </div>
                  <div class="part-desc" style="color:var(--cyan);font-size:10.5px;">Launches your actual blueprinted ship alongside every manual run — watch Map &amp; Radar for traffic!</div>
                `
            }
          </div>
        `;
      })
      .join('');

    this.root.innerHTML = `
      <div class="page-scroll">
        <div class="tech-hero">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="color:var(--cyan);display:inline-flex;">${UI_ICONS.research}</span>
                <span class="mono" style="font-size:11px;letter-spacing:0.12em;color:var(--cyan);text-transform:uppercase;">Orbital Engineering R&amp;D Tree</span>
              </div>
              <h2 style="font-size:20px;margin-top:4px;">Research &amp; Technology Tree</h2>
              <p class="part-desc" style="margin-top:3px;">
                Follow four specialized engineering tracks from mechanical cable harpoons &amp; reinforced cork up to thermal ablation lasers, capture nets, ion propulsion, and coordinated autonomous fleets. Complete in-flight <strong>Field-Data Goals</strong> to cut node RP costs by 25–30%!
              </p>
            </div>
            <div class="museum-stats-row">
              <div class="museum-stat">
                <span class="k">NODES UNLOCKED</span>
                <span class="v val-green">${unlockedCount} / ${researchableNodes.length}</span>
              </div>
              <div class="museum-stat">
                <span class="k">AVAILABLE RP</span>
                <span class="v val-violet">${Math.round(state.research)} RP</span>
              </div>
              <div class="museum-stat">
                <span class="k">FUNDS</span>
                <span class="v val-green">$${Math.round(state.cash).toLocaleString()}</span>
              </div>
            </div>
          </div>
          <div class="tech-legend mono">
            <span><i class="tl-dot unlocked"></i> Unlocked</span>
            <span><i class="tl-dot ready"></i> Available</span>
            <span><i class="tl-dot locked"></i> Locked</span>
            <span class="tl-sep">|</span>
            <span class="tl-branch-chip capture">Capture</span>
            <span class="tl-branch-chip materials">Materials</span>
            <span class="tl-branch-chip propulsion">Propulsion</span>
            <span class="tl-branch-chip defense">Defense &amp; Fleet</span>
          </div>
        </div>

        <!-- Linked Interactive Tech Tree Graph -->
        <div class="tech-tree-scroll">
          <div class="tech-tree-board" id="tech-tree-board">
            <svg class="tech-tree-svg" id="tech-tree-svg"></svg>
            <div class="tech-col-headers">
              ${colHeaders.map((h) => `<div class="tech-col-hdr mono">${h}</div>`).join('')}
            </div>
            <div class="tech-tree-grid" id="tech-tree-grid">
              ${nodesHtml}
            </div>
          </div>
        </div>

        <div>
          <div class="section-title" style="font-size:13px;margin-bottom:8px;">Autonomous Launch Sites &amp; Fleet Hangar</div>
          <div class="card-grid">${sitesHtml}</div>
        </div>
      </div>
    `;

    this.root.querySelectorAll('[data-buy-tech]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-buy-tech')!;
        const node = TECH_TREE.find((t) => t.id === id);
        if (!node || !isTechResearchable(node, state.unlockedTechIds)) return;
        const effectiveRp = getEffectiveTechResearchCost(node, state);
        if (state.cash < node.cashCost || state.research < effectiveRp) return;
        state.cash -= node.cashCost;
        state.research -= effectiveRp;
        state.unlockedTechIds.push(id);
        this.onUpdate();
      });
    });

    this.root.querySelectorAll('[data-unlock-pad]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-unlock-pad')!;
        const site = state.launchSites.find((s) => s.id === id);
        if (!site || site.unlocked || !autoUnlocked || state.cash < site.unlockCost) return;
        state.cash -= site.unlockCost;
        site.unlocked = true;
        this.onUpdate();
      });
    });

    const syncPadAssignment = (siteId: string, activateIfIdle: boolean) => {
      const site = state.launchSites.find((s) => s.id === siteId);
      if (!site || !site.unlocked) return;
      const bpSel = this.root.querySelector(`[data-pad-bp="${siteId}"]`) as HTMLSelectElement | null;
      const shSel = this.root.querySelector(`[data-pad-shell="${siteId}"]`) as HTMLSelectElement | null;
      const bpIdx = bpSel ? Number(bpSel.value) : 0;
      const chosenBp = blueprintChoices[bpIdx] ?? state.currentBlueprint;
      const chosenShellId = shSel?.value ?? [...provenSet][0] ?? state.scaleConfig.shells[0].id;
      const shell = state.scaleConfig.shells.find((s) => s.id === chosenShellId) ?? state.scaleConfig.shells[0];
      const stats = computeCraftStats(chosenBp, state.scaleConfig, state.unlockedTechIds);

      site.assignedBlueprint = JSON.parse(JSON.stringify(chosenBp)) as CraftBlueprint;
      site.assignedBlueprintName = chosenBp.name;
      site.assignedTargetShellId = shell.id;
      site.assignedOrbitLoops = 0.95;
      // Compute realistic autonomous cycle yield from ship capability + shell bounty multiplier
      const panelSpan = chosenBp.panels.reduce(
        (sum, pan) => sum + Math.hypot(pan.b.x - pan.a.x, pan.b.y - pan.a.y),
        0
      );
      const baseCash = Math.round((130 + panelSpan * 24 + stats.deltaV * 0.14) * shell.bountyMultiplier);
      site.provenCashPerCycle = Math.max(120, Math.min(1800, baseCash));
      site.provenResearchPerCycle = Math.max(4, Math.round(6 * shell.bountyMultiplier));
      site.provenDebrisCleared = Math.max(5, Math.round(5 + panelSpan * 1.2 + chosenBp.parts.length * 0.4));

      if (activateIfIdle) {
        const wasActive = site.active;
        site.active = true;
        site.paused = false;
        site.cycleProgressSec = 0;
        if (!wasActive) {
          this.onFleetActivated?.(site.name, chosenBp.name);
        }
      }
      this.onUpdate();
    };

    this.root.querySelectorAll('[data-pad-bp]').forEach((sel) => {
      sel.addEventListener('change', () => {
        syncPadAssignment(sel.getAttribute('data-pad-bp')!, false);
      });
    });
    this.root.querySelectorAll('[data-pad-shell]').forEach((sel) => {
      sel.addEventListener('change', () => {
        syncPadAssignment(sel.getAttribute('data-pad-shell')!, false);
      });
    });
    this.root.querySelectorAll('[data-pad-dispatch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-pad-dispatch')!;
        const site = state.launchSites.find((s) => s.id === id);
        if (!site || !site.unlocked) return;
        if (!site.active) {
          syncPadAssignment(id, true);
        } else {
          site.paused = !site.paused;
          this.onUpdate();
        }
      });
    });

    // Draw pixel-accurate curved SVG dependency connectors once DOM layout settles
    requestAnimationFrame(() => this.drawConnectors());
  }

  private renderNodeCard(node: TechNode): string {
    const owned = isTechUnlocked(node.id, this.state.unlockedTechIds);
    const missing = getMissingTechPrereqs(node, this.state.unlockedTechIds);
    const researchable = isTechResearchable(node, this.state.unlockedTechIds);
    const goalMet = isTechFieldGoalMet(node.id, this.state);
    const effectiveRp = getEffectiveTechResearchCost(node, this.state);
    const discounted = goalMet && effectiveRp < node.researchCost;
    const canAfford = this.state.cash >= node.cashCost && this.state.research >= effectiveRp;
    const canBuy = researchable && canAfford;

    const statusCls = owned ? 'unlocked' : researchable ? 'available' : 'locked';
    const branchCls = node.branch ? `branch-${node.branch}` : '';
    const branchLabelMap: Record<string, string> = {
      core: 'CORE PROGRAM',
      capture: 'CAPTURE',
      materials: 'MATERIALS',
      propulsion: 'PROPULSION',
      fleet: 'DEFENSE & FLEET',
    };
    const branchTag = node.branch ? branchLabelMap[node.branch] ?? '' : '';

    const badgeHtml =
      node.tier === 0
        ? `<span class="badge green">BASELINE</span>`
        : owned
          ? `<span class="badge green">UNLOCKED</span>`
          : researchable
            ? `<span class="badge cyan">AVAILABLE</span>`
            : `<span class="badge amber">LOCKED</span>`;

    const previews = node.previewPartIds
      .map((pid) => {
        const def = PARTS[pid];
        return `<div class="part-thumb" title="${def?.name ?? pid}">${getPartSvgMarkup(pid)}</div>`;
      })
      .join('');

    const reqPills = node.requires
      .filter((r) => r !== 'tech_starter')
      .map((reqId) => {
        const parent = TECH_TREE.find((t) => t.id === reqId);
        const met = isTechUnlocked(reqId, this.state.unlockedTechIds);
        return `<span class="tech-req-pill ${met ? 'met' : 'unmet'}">${met ? '✓' : '🔒'} ${parent?.name.split('&')[0].trim() ?? reqId}</span>`;
      })
      .join('');

    const passiveHtml = node.passiveSummary
      ? `<div class="tech-passive-pill mono">✦ ${node.passiveSummary}</div>`
      : '';

    const discountPct = Math.round((node.fieldGoalDiscount ?? 0.25) * 100);
    const goalHtml =
      !owned && node.fieldGoalLabel
        ? `<div class="tech-goal-pill ${goalMet ? 'met' : ''} mono">${
            goalMet
              ? `✓ FIELD GOAL MET (-${discountPct}% RP)`
              : `Goal: ${node.fieldGoalLabel} (-${discountPct}% RP)`
          }</div>`
        : '';

    let actionHtml = '';
    if (node.tier === 0) {
      actionHtml = `<div class="mono val-green" style="font-size:10.5px;">✓ Active Starter Hardware</div>`;
    } else if (owned) {
      actionHtml = `<div class="mono val-green" style="font-size:10.5px;">✓ Researched &amp; Active</div>`;
    } else if (missing.length > 0) {
      actionHtml = `<button class="btn" disabled style="width:100%;">Requires: ${missing.map((m) => m.name.split('&')[0].trim()).join(' + ')}</button>`;
    } else {
      const rpLabel = discounted
        ? `<s style="opacity:0.65;">${node.researchCost}</s> <strong>${effectiveRp} RP</strong>`
        : `${effectiveRp} RP`;
      actionHtml = `
        <button class="btn ${canBuy ? 'primary' : ''}" data-buy-tech="${node.id}" ${canBuy ? '' : 'disabled'} style="width:100%;">
          Research: $${node.cashCost} + ${rpLabel}
        </button>
      `;
    }

    const hasOutgoing = TECH_TREE.some((other) => other.requires.includes(node.id));

    return `
      <div
        class="tech-node ${statusCls} ${branchCls}"
        data-tech-node="${node.id}"
        style="grid-column:${node.col + 1};grid-row:${node.row + 1};"
      >
        ${node.requires.length > 0 ? '<span class="tech-port in"></span>' : ''}
        ${hasOutgoing ? '<span class="tech-port out"></span>' : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <strong style="font-size:12px;line-height:1.25;">${node.name}</strong>
          ${badgeHtml}
        </div>
        ${branchTag ? `<div class="tech-branch-tag mono">${branchTag} · T${node.tier}</div>` : ''}
        ${previews ? `<div style="display:flex;gap:6px;align-items:center;">${previews}</div>` : ''}
        <div class="part-desc" style="font-size:11px;">${node.description}</div>
        <div class="mono" style="font-size:9.8px;color:var(--cyan);">Unlocks: ${node.unlocksSummary}</div>
        ${passiveHtml}
        ${goalHtml}
        ${reqPills ? `<div class="tech-req-row">${reqPills}</div>` : ''}
        <div style="margin-top:auto;padding-top:4px;">${actionHtml}</div>
      </div>
    `;
  }

  private drawConnectors(): void {
    const board = this.root.querySelector('#tech-tree-board') as HTMLElement | null;
    const svg = this.root.querySelector('#tech-tree-svg') as SVGSVGElement | null;
    if (!board || !svg) return;

    const bRect = board.getBoundingClientRect();
    const w = Math.max(1, board.scrollWidth);
    const h = Math.max(1, board.scrollHeight);
    svg.setAttribute('width', `${w}`);
    svg.setAttribute('height', `${h}`);
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

    const paths: string[] = [];
    for (const node of TECH_TREE) {
      const childEl = board.querySelector(`[data-tech-node="${node.id}"]`) as HTMLElement | null;
      if (!childEl) continue;
      const cRect = childEl.getBoundingClientRect();
      const x2 = cRect.left - bRect.left;
      const y2 = cRect.top - bRect.top + cRect.height * 0.5;
      const childOwned = isTechUnlocked(node.id, this.state.unlockedTechIds);
      const childReady = isTechResearchable(node, this.state.unlockedTechIds);

      for (const reqId of node.requires) {
        const parentEl = board.querySelector(`[data-tech-node="${reqId}"]`) as HTMLElement | null;
        if (!parentEl) continue;
        const pRect = parentEl.getBoundingClientRect();
        const x1 = pRect.right - bRect.left;
        const y1 = pRect.top - bRect.top + pRect.height * 0.5;
        const parentOwned = isTechUnlocked(reqId, this.state.unlockedTechIds);

        const dx = Math.max(24, (x2 - x1) * 0.52);
        const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;

        let stroke = '#2b4a69';
        let strokeW = 1.8;
        let dash = '6,5';
        let glow = '';
        if (parentOwned && childOwned) {
          stroke = '#3ce396';
          strokeW = 2.8;
          dash = '';
          glow = `<path d="${d}" fill="none" stroke="rgba(60,227,150,0.22)" stroke-width="7" stroke-linecap="round"/>`;
        } else if (parentOwned && childReady) {
          stroke = '#38d9f5';
          strokeW = 2.4;
          dash = '';
          glow = `<path d="${d}" fill="none" stroke="rgba(56,217,245,0.18)" stroke-width="6" stroke-linecap="round"/>`;
        } else if (parentOwned) {
          stroke = '#568bb8';
          strokeW = 2.0;
          dash = '5,4';
        }

        paths.push(
          `${glow}<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${strokeW}" ${dash ? `stroke-dasharray="${dash}"` : ''} stroke-linecap="round"/>`
        );
        // Terminal endpoint dot on child input port
        paths.push(`<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3.4" fill="${stroke}"/>`);
      }
    }

    svg.innerHTML = paths.join('');
  }
}
