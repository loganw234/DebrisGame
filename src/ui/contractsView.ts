import { getCuratedArtifactById } from '../game/catalog';
import {
  abandonActiveContract,
  acceptContractOffer,
  CONTRACT_DEFAULT_LAUNCHES,
  ContractShellId,
  ensureContractOffers,
  formatContractRemainingLaunches,
  getAvailableContractShells,
  getContractExpectedShellId,
  getContractPlaystyle,
  MAX_ACTIVE_CONTRACTS,
  MUSEUM_CONTRACT_LAUNCHES,
  pruneExpiredContracts,
} from '../game/contracts';
import { getDebrisSvgMarkup, UI_ICONS } from '../game/svgAssets';
import { ActiveContract, ContractPlaystyle, GameState } from '../game/types';

const SHELL_BADGE: Record<string, { code: string; cls: string }> = {
  vleo: { code: 'VLEO', cls: 'cyan' },
  leo: { code: 'LEO', cls: 'cyan' },
  sso: { code: 'SSO-X', cls: 'amber' },
  meo: { code: 'MEO', cls: 'amber' },
  geo: { code: 'GEO', cls: 'red' },
};

const PLAYSTYLE_META: Record<ContractPlaystyle, { label: string; cls: string; tip: string }> = {
  salvage: {
    label: '📦 INTACT SALVAGE',
    cls: 'green',
    tip: 'Haul dust, fragments, or intact derelicts safely home to the surface',
  },
  disposal: {
    label: '🔥 DE-ORBIT / CLEAR',
    cls: 'amber',
    tip: 'Vaporize, Drag-Sail, Laser-ablate, or boost debris out of orbit — no return haul needed',
  },
  tactical: {
    label: '⚡ TACTICAL / HAZARD',
    cls: 'violet',
    tip: 'Conjunction intercepts, zero-shear armored sweeps, or zero-detonation hazard ops',
  },
  any: {
    label: '✦ ANY METHOD',
    cls: 'cyan',
    tip: 'Return intact, vaporize, or de-orbit — every cleanup style counts equally',
  },
};

export interface ContractsViewCallbacks {
  onUpdate: () => void;
  onPlanFlightForShell: (shellId: string) => void;
  onOpenMuseum: () => void;
}

export class ContractsView {
  private root: HTMLElement;
  private state: GameState;
  private callbacks: ContractsViewCallbacks;
  private playstyleFilter: 'all' | ContractPlaystyle = 'all';
  private bandFilter: 'all' | ContractShellId = 'all';

  constructor(root: HTMLElement, state: GameState, callbacks: ContractsViewCallbacks) {
    this.root = root;
    this.state = state;
    this.callbacks = callbacks;
    if (pruneExpiredContracts(this.state)) {
      this.callbacks.onUpdate();
    }
    this.render();
  }

  public destroy(): void {
    // Launch-based expiration needs no background wall-clock timer
  }

  private render(): void {
    const active = this.state.contracts.filter((c) => !c.completed);
    const completed = this.state.contracts.filter((c) => c.completed);
    const allOffers = this.state.contractOffers ?? [];
    const availableShells = getAvailableContractShells(this.state);
    const slotsFull = active.length >= MAX_ACTIVE_CONTRACTS;

    const filteredOffers = allOffers.filter((o) => {
      if (this.playstyleFilter !== 'all' && getContractPlaystyle(o) !== this.playstyleFilter) {
        return false;
      }
      if (this.bandFilter !== 'all' && getContractExpectedShellId(o) !== this.bandFilter) {
        return false;
      }
      return true;
    });

    const activeHtml = active.length
      ? active.map((c) => this.renderActiveCard(c)).join('')
      : `<div class="card" style="grid-column:1/-1;"><div class="part-desc">No active contracts right now. Pick any Intact Salvage, De-Orbit Disposal, Tactical, or Any-Method contract below — contracts expire by <strong>launches flown</strong> (never while away) with zero failure penalty!</div></div>`;

    const offersHtml = filteredOffers.length
      ? filteredOffers.map((o) => this.renderOfferCard(o, slotsFull)).join('')
      : `<div class="card" style="grid-column:1/-1;"><div class="part-desc">No offers match this filter right now. Clear filters or click <strong>Refresh Offers (Free)</strong> to roll a fresh board.</div></div>`;

    const completedHtml = completed.length
      ? completed
          .slice()
          .reverse()
          .slice(0, 12)
          .map((c) => {
            const shell = SHELL_BADGE[getContractExpectedShellId(c)] ?? { code: 'VLEO', cls: 'cyan' };
            const style = PLAYSTYLE_META[getContractPlaystyle(c)];
            return `
              <div class="card unlocked">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>${c.title}</strong>
                  <span class="badge green">COMPLETED</span>
                </div>
                <div class="part-desc">${c.description}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;gap:6px;flex-wrap:wrap;" class="mono">
                  <div style="display:flex;gap:5px;">
                    <span class="badge ${shell.cls}">${shell.code}</span>
                    <span class="badge ${style.cls}">${style.label}</span>
                  </div>
                  <span class="val-green">Paid +$${c.rewardCash} · +${c.rewardResearch} RP</span>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="card"><div class="part-desc">Completed contracts will be archived here.</div></div>`;

    const playstyleButtons: { id: 'all' | ContractPlaystyle; label: string }[] = [
      { id: 'all', label: `All Styles (${allOffers.length})` },
      { id: 'salvage', label: '📦 Intact Salvage' },
      { id: 'disposal', label: '🔥 De-Orbit / Clear' },
      { id: 'tactical', label: '⚡ Tactical & Hazards' },
      { id: 'any', label: '✦ Any Method' },
    ];

    const bandButtons: { id: 'all' | ContractShellId; label: string }[] = [
      { id: 'all', label: 'All Bands' },
      ...availableShells.map((s) => ({ id: s, label: SHELL_BADGE[s]?.code ?? s.toUpperCase() })),
    ];

    this.root.innerHTML = `
      <div class="page-scroll">
        <div class="contracts-hero">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="color:var(--green);display:inline-flex;">${UI_ICONS.contracts}</span>
                <span class="mono" style="font-size:11px;letter-spacing:0.12em;color:var(--green);text-transform:uppercase;">Band-Tailored &amp; Playstyle-Flexible Commissions</span>
              </div>
              <h2 style="font-size:20px;margin-top:4px;">Mission Contracts Board</h2>
              <p class="part-desc" style="margin-top:3px;max-width:780px;">
                Every orbital band offers contracts tailored to its hazards and your current R&amp;D — and the board always pairs <strong>Intact Salvage</strong>, <strong>De-Orbit / Disposal</strong>, <strong>Tactical</strong>, and <strong>Any-Method</strong> jobs so you can fly however you like. Contracts count down by <strong>launches flown</strong> with zero penalty for dismissal.
              </p>
            </div>
            <div class="museum-stats-row">
              <div class="museum-stat">
                <span class="k">ACTIVE SLOTS</span>
                <span class="v ${slotsFull ? 'val-amber' : 'val-cyan'}">${active.length} / ${MAX_ACTIVE_CONTRACTS}</span>
              </div>
              <div class="museum-stat">
                <span class="k">ACTIVE BANDS</span>
                <span class="v val-green">${availableShells.map((s) => SHELL_BADGE[s]?.code).join(' · ')}</span>
              </div>
              <div class="museum-stat">
                <span class="k">COMPLETED</span>
                <span class="v val-violet">${completed.length}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Section 1: Active Contracts -->
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
            <div class="section-title" style="font-size:13px;margin:0;">Active Contracts (${active.length} / ${MAX_ACTIVE_CONTRACTS})</div>
            <span class="mono muted" style="font-size:10.5px;">Flying your target band OR any deeper orbital shell counts toward contract progress!</span>
          </div>
          <div class="card-grid">${activeHtml}</div>
        </div>

        <!-- Section 2: Available Offers -->
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
            <div class="section-title" style="font-size:13px;margin:0;">Available Contract Offers (${filteredOffers.length} shown · Choose up to ${MAX_ACTIVE_CONTRACTS} Active)</div>
            <div class="museum-filters">
              <button class="btn primary" id="btn-refresh-offers">↻ Refresh Offers (Free)</button>
              <button class="btn" id="btn-go-museum">${UI_ICONS.museum} Open Museum</button>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div class="museum-filters">
              ${playstyleButtons
                .map(
                  (b) =>
                    `<button class="btn ${this.playstyleFilter === b.id ? 'primary' : ''}" data-filter-style="${b.id}" style="padding:4px 9px;font-size:11px;">${b.label}</button>`
                )
                .join('')}
            </div>
            <div class="museum-filters">
              ${bandButtons
                .map(
                  (b) =>
                    `<button class="btn ${this.bandFilter === b.id ? 'primary' : ''}" data-filter-band="${b.id}" style="padding:4px 8px;font-size:10.5px;">${b.label}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="card-grid">${offersHtml}</div>
        </div>

        <!-- Section 3: Completed Archive -->
        <div>
          <div class="section-title" style="font-size:13px;margin-bottom:8px;">Completed Contracts (${completed.length})</div>
          <div class="card-grid">${completedHtml}</div>
        </div>
      </div>
    `;

    this.root.querySelector('#btn-refresh-offers')?.addEventListener('click', () => {
      ensureContractOffers(this.state, Date.now(), true);
      this.callbacks.onUpdate();
      this.render();
    });

    this.root.querySelector('#btn-go-museum')?.addEventListener('click', () => {
      this.callbacks.onOpenMuseum();
    });

    this.root.querySelectorAll('[data-filter-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.playstyleFilter = btn.getAttribute('data-filter-style') as 'all' | ContractPlaystyle;
        this.render();
      });
    });

    this.root.querySelectorAll('[data-filter-band]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.bandFilter = btn.getAttribute('data-filter-band') as 'all' | ContractShellId;
        this.render();
      });
    });

    this.root.querySelectorAll('[data-accept-offer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-accept-offer')!;
        if (acceptContractOffer(this.state, id, Date.now())) {
          this.callbacks.onUpdate();
          this.render();
        }
      });
    });

    this.root.querySelectorAll('[data-abandon-contract]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-abandon-contract')!;
        if (abandonActiveContract(this.state, id)) {
          this.callbacks.onUpdate();
          this.render();
        }
      });
    });

    this.root.querySelectorAll('[data-plan-shell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const shellId = btn.getAttribute('data-plan-shell')!;
        this.callbacks.onPlanFlightForShell(shellId);
      });
    });
  }

  private renderActiveCard(c: ActiveContract): string {
    const isMuseum = c.source === 'museum';
    const shellId = getContractExpectedShellId(c);
    const shell = SHELL_BADGE[shellId] ?? { code: 'VLEO', cls: 'cyan' };
    const style = PLAYSTYLE_META[getContractPlaystyle(c)];
    const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.targetCount)) * 100));
    const curated = c.targetCatalogId ? getCuratedArtifactById(c.targetCatalogId) : undefined;
    const remLaunches = c.remainingLaunches ?? (isMuseum ? MUSEUM_CONTRACT_LAUNCHES : CONTRACT_DEFAULT_LAUNCHES);

    return `
      <div class="card contract-card ${isMuseum ? 'museum-accent' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span class="badge ${c.isEmergencyLockdown ? 'red' : isMuseum ? 'amber' : 'cyan'}">${c.isEmergencyLockdown ? '☢ EMERGENCY' : isMuseum ? '★ MUSEUM' : 'AGENCY'}</span>
            <span class="badge ${shell.cls}">BAND: ${shell.code}</span>
            <span class="badge ${style.cls}" title="${style.tip}">${style.label}</span>
          </div>
          <span class="mono contract-timer" title="Expires after remaining launches — never ticks down while away, zero penalty">
            ${c.isEmergencyLockdown ? '🔒 Until Cleared' : `🚀 <span>${formatContractRemainingLaunches(remLaunches)}</span>`}
          </span>
        </div>

        <div style="display:flex;gap:10px;align-items:center;">
          ${
            curated
              ? `<div class="part-thumb" style="width:46px;height:46px;flex:none;" title="${curated.name}">${getDebrisSvgMarkup(curated.shape)}</div>`
              : ''
          }
          <div style="min-width:0;">
            <strong style="font-size:13px;">${c.title}</strong>
            <div class="part-desc" style="margin-top:2px;">${c.description}</div>
            ${c.recommendedTech ? `<div class="mono muted" style="font-size:9.5px;margin-top:3px;">Suggested gear: ${c.recommendedTech}</div>` : ''}
          </div>
        </div>

        <div style="display:flex;align-items:center;gap:8px;">
          <div class="bar-track" style="flex:1;height:7px;">
            <div class="bar-fill ${isMuseum ? 'amber' : 'green'}" style="width:${pct}%;"></div>
          </div>
          <span class="mono" style="font-size:10.5px;">${c.progress} / ${c.targetCount}</span>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:auto;">
          <span class="mono val-green" style="font-size:11px;">+$${c.rewardCash} · +${c.rewardResearch} RP</span>
          <div style="display:flex;gap:6px;">
            <button class="btn primary" data-plan-shell="${shellId}" style="padding:4px 8px;font-size:11px;">Plan ${shell.code} →</button>
            ${c.isEmergencyLockdown ? '' : `<button class="btn" data-abandon-contract="${c.id}" style="padding:4px 8px;font-size:11px;" title="Dismiss with zero penalty">Dismiss</button>`}
          </div>
        </div>
      </div>
    `;
  }

  private renderOfferCard(o: ActiveContract, slotsFull: boolean): string {
    const isMuseum = o.source === 'museum';
    const shellId = getContractExpectedShellId(o);
    const shell = SHELL_BADGE[shellId] ?? { code: 'VLEO', cls: 'cyan' };
    const style = PLAYSTYLE_META[getContractPlaystyle(o)];
    const curated = o.targetCatalogId ? getCuratedArtifactById(o.targetCatalogId) : undefined;
    const launchWindow = isMuseum ? MUSEUM_CONTRACT_LAUNCHES : CONTRACT_DEFAULT_LAUNCHES;

    return `
      <div class="card contract-card offer ${isMuseum ? 'museum-accent' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span class="badge ${isMuseum ? 'amber' : 'cyan'}">${isMuseum ? '★ MUSEUM' : 'AGENCY'}</span>
            <span class="badge ${shell.cls}">BAND: ${shell.code}</span>
            <span class="badge ${style.cls}" title="${style.tip}">${style.label}</span>
          </div>
          <span class="mono muted" style="font-size:10px;">
            ${launchWindow} launches
          </span>
        </div>

        <div style="display:flex;gap:10px;align-items:center;">
          ${
            curated
              ? `<div class="part-thumb" style="width:46px;height:46px;flex:none;" title="${curated.name}">${getDebrisSvgMarkup(curated.shape)}</div>`
              : ''
          }
          <div style="min-width:0;">
            <strong style="font-size:13px;">${o.title}</strong>
            <div class="part-desc" style="margin-top:2px;">${o.description}</div>
            ${o.recommendedTech ? `<div class="mono muted" style="font-size:9.5px;margin-top:3px;">Suggested gear: ${o.recommendedTech}</div>` : ''}
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:auto;">
          <span class="mono val-green" style="font-size:11px;">+$${o.rewardCash} · +${o.rewardResearch} RP</span>
          <button
            class="btn ${slotsFull ? '' : 'success'}"
            data-accept-offer="${o.id}"
            ${slotsFull ? 'disabled title="Active contract slots full (5/5) — dismiss or finish one first"' : ''}
            style="padding:5px 10px;font-size:11px;"
          >
            ${slotsFull ? 'Slots Full (5/5)' : '+ Accept Contract'}
          </button>
        </div>
      </div>
    `;
  }
}
