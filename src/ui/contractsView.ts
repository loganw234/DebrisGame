import { getCuratedArtifactById } from '../game/catalog';
import {
  abandonActiveContract,
  acceptContractOffer,
  ensureContractOffers,
  formatContractRemaining,
  getContractExpectedShellId,
  MAX_ACTIVE_CONTRACTS,
  pruneExpiredContracts,
} from '../game/contracts';
import { getDebrisSvgMarkup, UI_ICONS } from '../game/svgAssets';
import { ActiveContract, GameState } from '../game/types';

const SHELL_BADGE: Record<string, { code: string; cls: string }> = {
  vleo: { code: 'VLEO', cls: 'cyan' },
  leo: { code: 'LEO', cls: 'cyan' },
  sso: { code: 'SSO-X', cls: 'amber' },
  meo: { code: 'MEO', cls: 'amber' },
  geo: { code: 'GEO', cls: 'red' },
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
  private timerId = 0;

  constructor(root: HTMLElement, state: GameState, callbacks: ContractsViewCallbacks) {
    this.root = root;
    this.state = state;
    this.callbacks = callbacks;
    if (pruneExpiredContracts(this.state)) {
      this.callbacks.onUpdate();
    }
    this.render();
    this.timerId = window.setInterval(() => this.tickTimers(), 1000);
  }

  public destroy(): void {
    window.clearInterval(this.timerId);
  }

  private tickTimers(): void {
    const now = Date.now();
    if (pruneExpiredContracts(this.state, now)) {
      this.callbacks.onUpdate();
      this.render();
      return;
    }
    this.root.querySelectorAll<HTMLElement>('[data-expires-at]').forEach((el) => {
      const ts = Number(el.getAttribute('data-expires-at'));
      el.textContent = formatContractRemaining(ts, now);
    });
  }

  private render(): void {
    const now = Date.now();
    const active = this.state.contracts.filter((c) => !c.completed);
    const completed = this.state.contracts.filter((c) => c.completed);
    const offers = this.state.contractOffers ?? [];
    const slotsFull = active.length >= MAX_ACTIVE_CONTRACTS;

    const activeHtml = active.length
      ? active.map((c) => this.renderActiveCard(c, now)).join('')
      : `<div class="card" style="grid-column:1/-1;"><div class="part-desc">No active contracts right now. Pick any Agency cleanup job or Museum Curator acquisition commission below — every contract has a relaxed 1-hour realtime timer with zero failure penalty!</div></div>`;

    const offersHtml = offers.length
      ? offers.map((o) => this.renderOfferCard(o, now, slotsFull)).join('')
      : `<div class="card"><div class="part-desc">Click <strong>Refresh Offers</strong> to pull new contracts.</div></div>`;

    const completedHtml = completed.length
      ? completed
          .slice()
          .reverse()
          .slice(0, 12)
          .map((c) => {
            const shell = SHELL_BADGE[getContractExpectedShellId(c)] ?? { code: 'VLEO', cls: 'cyan' };
            return `
              <div class="card unlocked">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>${c.title}</strong>
                  <span class="badge green">COMPLETED</span>
                </div>
                <div class="part-desc">${c.description}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;" class="mono">
                  <span class="badge ${shell.cls}">${shell.code}</span>
                  <span class="val-green">Paid +$${c.rewardCash} · +${c.rewardResearch} RP</span>
                </div>
              </div>
            `;
          })
          .join('')
      : `<div class="card"><div class="part-desc">Completed contracts will be archived here.</div></div>`;

    this.root.innerHTML = `
      <div class="page-scroll">
        <div class="contracts-hero">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="color:var(--green);display:inline-flex;">${UI_ICONS.contracts}</span>
                <span class="mono" style="font-size:11px;letter-spacing:0.12em;color:var(--green);text-transform:uppercase;">Orbital Agency &amp; Museum Commissions</span>
              </div>
              <h2 style="font-size:20px;margin-top:4px;">Mission Contracts Board</h2>
              <p class="part-desc" style="margin-top:3px;max-width:740px;">
                Choose your own Agency cleanup contracts and Museum Curator acquisition commissions.
                Accepted contracts carry a <strong>1-hour realtime expiration</strong> with <strong>no penalty for failure or dismissal</strong> — expired contracts simply rotate out for fresh offers.
              </p>
            </div>
            <div class="museum-stats-row">
              <div class="museum-stat">
                <span class="k">ACTIVE SLOTS</span>
                <span class="v ${slotsFull ? 'val-amber' : 'val-cyan'}">${active.length} / ${MAX_ACTIVE_CONTRACTS}</span>
              </div>
              <div class="museum-stat">
                <span class="k">BOARD OFFERS</span>
                <span class="v val-green">${offers.length}</span>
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
            <span class="mono muted" style="font-size:10.5px;">Active targets &amp; expected orbital bands appear directly on your Flightplan map!</span>
          </div>
          <div class="card-grid">${activeHtml}</div>
        </div>

        <!-- Section 2: Available Offers -->
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
            <div class="section-title" style="font-size:13px;margin:0;">Available Contract Offers (Choose up to ${MAX_ACTIVE_CONTRACTS} Active)</div>
            <div class="museum-filters">
              <button class="btn primary" id="btn-refresh-offers">↻ Refresh Offers (Free)</button>
              <button class="btn" id="btn-go-museum">${UI_ICONS.museum} Open Museum</button>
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

  private renderActiveCard(c: ActiveContract, now: number): string {
    const isMuseum = c.source === 'museum';
    const shellId = getContractExpectedShellId(c);
    const shell = SHELL_BADGE[shellId] ?? { code: 'VLEO', cls: 'cyan' };
    const pct = Math.min(100, Math.round((c.progress / Math.max(1, c.targetCount)) * 100));
    const curated = c.targetCatalogId ? getCuratedArtifactById(c.targetCatalogId) : undefined;

    return `
      <div class="card contract-card ${isMuseum ? 'museum-accent' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:5px;">
            <span class="badge ${isMuseum ? 'amber' : 'cyan'}">${isMuseum ? '★ MUSEUM' : 'AGENCY'}</span>
            <span class="badge ${shell.cls}">BAND: ${shell.code}</span>
          </div>
          <span class="mono contract-timer" title="1-hour realtime expiration — zero penalty on expiry">
            ⏱ <span data-expires-at="${c.expiresAtMs ?? now + 3600000}">${formatContractRemaining(c.expiresAtMs, now)}</span>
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
            <button class="btn" data-abandon-contract="${c.id}" style="padding:4px 8px;font-size:11px;" title="Dismiss with zero penalty">Dismiss</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderOfferCard(o: ActiveContract, now: number, slotsFull: boolean): string {
    const isMuseum = o.source === 'museum';
    const shellId = getContractExpectedShellId(o);
    const shell = SHELL_BADGE[shellId] ?? { code: 'VLEO', cls: 'cyan' };
    const curated = o.targetCatalogId ? getCuratedArtifactById(o.targetCatalogId) : undefined;

    return `
      <div class="card contract-card offer ${isMuseum ? 'museum-accent' : ''}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:5px;">
            <span class="badge ${isMuseum ? 'amber' : 'cyan'}">${isMuseum ? '★ MUSEUM OFFER' : 'AGENCY OFFER'}</span>
            <span class="badge ${shell.cls}">BAND: ${shell.code}</span>
          </div>
          <span class="mono muted" style="font-size:10px;">
            Expires <span data-expires-at="${o.offerExpiresAtMs ?? now + 3600000}">${formatContractRemaining(o.offerExpiresAtMs, now)}</span>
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
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:auto;padding-top:4px;">
          <span class="mono val-green" style="font-size:11.5px;">Reward: +$${o.rewardCash} · +${o.rewardResearch} RP</span>
          <button
            class="btn ${slotsFull ? '' : 'success'}"
            data-accept-offer="${o.id}"
            ${slotsFull ? 'disabled' : ''}
            style="padding:5px 10px;font-size:11px;"
          >
            ${slotsFull ? 'Slots Full (5/5)' : '+ Accept (1h)'}
          </button>
        </div>
      </div>
    `;
  }
}
