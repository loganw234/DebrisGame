import { sfx } from '../game/audio';
import { TOTAL_CATALOG_OBJECTS } from '../game/catalog';
import { makeShellsForRadius, SCALE_PRESETS } from '../game/config';
import { PARTS, TECH_TREE } from '../game/parts';
import { getPartSvgMarkup } from '../game/svgAssets';
import { GameState } from '../game/types';

export function renderRdAndCatalogView(
  root: HTMLElement,
  state: GameState,
  onUpdate: () => void
): void {
  const autoUnlocked = state.unlockedTechIds.includes('tech_autopilot');

  const tierTitles: Record<1 | 2 | 3, string> = {
    1: 'Tier 1 — Early Cleanup, Tractor Pull & Mag-Lock Salvage',
    2: 'Tier 2 — Heavy Salvage, Point-Defense & Orbital Propulsion',
    3: 'Tier 3 — Deep-Orbit Heavy Lift & Autonomous Launch Sites',
  };

  const techTiersHtml = ([1, 2, 3] as const)
    .map((tier) => {
      const nodes = TECH_TREE.filter((t) => t.tier === tier);
      const cards = nodes
        .map((t) => {
          const owned = state.unlockedTechIds.includes(t.id);
          const canBuy = !owned && state.cash >= t.cashCost && state.research >= t.researchCost;
          const previews = t.previewPartIds
            .map((pid) => {
              const def = PARTS[pid];
              return `<div class="part-thumb" title="${def?.name ?? pid}">${getPartSvgMarkup(pid)}</div>`;
            })
            .join('');
          return `
            <div class="card ${owned ? 'unlocked' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong>${t.name}</strong>
                ${owned ? '<span class="badge green">UNLOCKED</span>' : `<span class="badge violet">TIER ${t.tier}</span>`}
              </div>
              <div style="display:flex;gap:6px;align-items:center;">${previews}</div>
              <div class="part-desc">${t.description}</div>
              <div class="mono" style="font-size:10.5px;color:var(--cyan);">Unlocks: ${t.unlocksSummary}</div>
              ${
                owned
                  ? ''
                  : `<button class="btn ${canBuy ? 'primary' : ''}" data-buy-tech="${t.id}" ${canBuy ? '' : 'disabled'}>
                      Research: $${t.cashCost} + ${t.researchCost} RP
                    </button>`
              }
            </div>
          `;
        })
        .join('');
      return `
        <div style="margin-bottom:12px;">
          <div class="mono muted" style="font-size:11px;margin-bottom:6px;letter-spacing:0.04em;">${tierTitles[tier]}</div>
          <div class="card-grid">${cards}</div>
        </div>
      `;
    })
    .join('');

  const sitesHtml = state.launchSites
    .map((ls) => {
      if (ls.id === 'pad_home') {
        return `
          <div class="card unlocked">
            <div style="display:flex;justify-content:space-between;">
              <strong>${ls.name}</strong>
              <span class="badge green">MANUAL HQ</span>
            </div>
            <div class="part-desc">Primary human-piloted launch &amp; refurbishment spaceport.</div>
          </div>
        `;
      }
      const canUnlock = !ls.unlocked && autoUnlocked && state.cash >= ls.unlockCost;
      const pct = ls.active ? Math.min(100, Math.round((ls.cycleProgressSec / ls.cycleDurationSec) * 100)) : 0;
      return `
        <div class="card ${ls.unlocked ? 'unlocked' : ''}">
          <div style="display:flex;justify-content:space-between;">
            <strong>${ls.name}</strong>
            <span class="badge ${ls.unlocked ? 'cyan' : 'amber'}">${ls.unlocked ? (ls.active ? 'RUNNING' : 'IDLE') : 'LOCKED'}</span>
          </div>
          ${
            !ls.unlocked
              ? `
                <div class="part-desc">Requires Autonomous Flight Avionics (craft capable of surviving autonomous launches) + build capital.</div>
                <button class="btn ${canUnlock ? 'primary' : ''}" data-unlock-pad="${ls.id}" ${canUnlock ? '' : 'disabled'}>
                  Build Launch Site ($${ls.unlockCost})
                </button>
              `
              : ls.active
                ? `
                  <div class="kv-grid">
                    <span class="k">Repeating Mission</span><span class="v val-cyan">${ls.assignedBlueprintName}</span>
                    <span class="k">Yield / Cycle</span><span class="v val-green">+$${ls.provenCashPerCycle} · +${ls.provenResearchPerCycle} RP</span>
                  </div>
                  <div class="bar-track"><div class="bar-fill green" style="width:${pct}%;"></div></div>
                  <div class="part-desc" style="color:var(--cyan);">Launches concurrently alongside every manual launch — marked as a teal diamond on Map &amp; Radar (avoid mid-air collisions!).</div>
                `
                : `<div class="part-desc">Fly &amp; land a profitable mission with an <strong>AutoNav Fleet Core</strong>, then assign it on the Debrief screen to start autonomous launches!</div>`
          }
        </div>
      `;
    })
    .join('');

  const contractsHtml = state.contracts
    .map(
      (c) => `
      <div class="card ${c.completed ? 'unlocked' : ''}">
        <div style="display:flex;justify-content:space-between;">
          <strong>${c.title}</strong>
          <span class="badge ${c.completed ? 'green' : 'amber'}">${c.completed ? 'DONE' : `${c.progress}/${c.targetCount}`}</span>
        </div>
        <div class="part-desc">${c.description}</div>
        <div class="mono" style="font-size:11px;color:var(--green);">Reward: +$${c.rewardCash} · +${c.rewardResearch} RP</div>
      </div>
    `
    )
    .join('');

  const catListHtml = state.recoveredCatalog.length
    ? state.recoveredCatalog
        .slice()
        .reverse()
        .slice(0, 30)
        .map(
          (r) => `
          <div class="card">
            <div style="display:flex;justify-content:space-between;">
              <span class="mono val-violet">${r.catalogId}</span>
              <span class="badge ${r.method === 'museum' ? 'green' : r.method === 'returned' ? 'amber' : 'cyan'}">${
                r.method === 'museum'
                  ? 'MUSEUM EXHIBIT'
                  : r.method === 'exited'
                    ? 'ORBITAL EXIT'
                    : r.method === 'deorbited'
                      ? 'RE-ENTRY'
                      : 'RETURNED'
              }</span>
            </div>
            <strong>${r.name}</strong>
            <div class="part-desc">${r.story}</div>
            <div class="mono muted" style="font-size:10.5px;">Mission #${r.missionNumber} · +$${r.rewardCash} · +${r.rewardResearch} RP</div>
          </div>
        `
        )
        .join('')
    : `<div class="card"><div class="part-desc">No tracked catalog objects recovered yet. Launch into VLEO/LEO and scoop or de-orbit purple <strong>OBJ-#####</strong> targets!</div></div>`;

  const playerWrecksHtml = state.persistentPlayerDebris.length
    ? state.persistentPlayerDebris
        .map(
          (pw) => `
          <div class="card" style="border-color:rgba(255,92,108,0.5);">
            <div style="display:flex;justify-content:space-between;">
              <span class="mono val-red">${pw.catalog?.catalogId ?? pw.id}</span>
              <span class="badge red">ORBITING HAZARD</span>
            </div>
            <strong>${pw.catalog?.name ?? 'Stranded Craft'}</strong>
            <div class="part-desc">${pw.catalog?.story ?? ''}</div>
          </div>
        `
        )
        .join('')
    : `<div class="card"><div class="part-desc">Zero player-created orbital wreckage. Clean skies so far!</div></div>`;

  root.innerHTML = `
    <div class="page-scroll">
      <div>
        <div class="section-title" style="font-size:13px;margin-bottom:8px;">R&amp;D Tech Tree (${state.unlockedTechIds.length}/${TECH_TREE.length} Researched)</div>
        ${techTiersHtml}
      </div>

      <div>
        <div class="section-title" style="font-size:13px;margin-bottom:8px;">Launch Sites &amp; Autonomous Fleet</div>
        <div class="card-grid">${sitesHtml}</div>
      </div>

      <div>
        <div class="section-title" style="font-size:13px;margin-bottom:8px;">Active Cleanup Contracts</div>
        <div class="card-grid">${contractsHtml}</div>
      </div>

      <div>
        <div class="section-title" style="font-size:13px;margin-bottom:8px;">
          Orbital Salvage Catalog (${state.recoveredCatalog.length} / ${TOTAL_CATALOG_OBJECTS.toLocaleString()} Tracked Objects Logged)
        </div>
        <div class="card-grid">${catListHtml}</div>
      </div>

      <div>
        <div class="section-title" style="font-size:13px;margin-bottom:8px;">
          Self-Inflicted Player Debris (${state.persistentPlayerDebris.length} Active Hazards)
        </div>
        <div class="card-grid">${playerWrecksHtml}</div>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-buy-tech]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-buy-tech')!;
      const node = TECH_TREE.find((t) => t.id === id);
      if (!node || state.unlockedTechIds.includes(id)) return;
      if (state.cash < node.cashCost || state.research < node.researchCost) return;
      state.cash -= node.cashCost;
      state.research -= node.researchCost;
      state.unlockedTechIds.push(id);
      onUpdate();
    });
  });

  root.querySelectorAll('[data-unlock-pad]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-unlock-pad')!;
      const site = state.launchSites.find((s) => s.id === id);
      if (!site || site.unlocked || state.cash < site.unlockCost) return;
      state.cash -= site.unlockCost;
      site.unlocked = true;
      onUpdate();
    });
  });
}

export function renderScaleSettingsView(
  root: HTMLElement,
  state: GameState,
  onUpdate: () => void,
  onResetSave: () => void,
  onReplayIntro?: () => void,
  onReplayTutorial?: () => void
): void {
  const cfg = state.scaleConfig;
  const volPct = Math.round((state.audioVolume ?? 0.75) * 100);
  const muted = Boolean(state.audioMuted);

  root.innerHTML = `
    <div class="page-scroll" style="max-width:760px;">
      <div class="card">
        <div class="section-title" style="font-size:13px;">World Scale &amp; Physics Tuning</div>
        <div class="part-desc">
          DebrisGame runs a floating-origin float64 orbital integrator paired with craft-local Box2D physics — so you can tune from snappy 60–120 s compact orbits all the way up to 1:1 Earth radius (6,371 km).
        </div>

        <div class="btn-row" style="margin-top:6px;">
          <button class="btn ${cfg.presetId === 'compact' ? 'primary' : ''}" data-scale="compact">Compact (60–120s)</button>
          <button class="btn ${cfg.presetId === 'medium' ? 'primary' : ''}" data-scale="medium">Medium (9 km)</button>
          <button class="btn ${cfg.presetId === 'earth' ? 'primary' : ''}" data-scale="earth">Earth Scale (6,371 km)</button>
        </div>

        <div class="divider"></div>

        <div class="field">
          <div class="field-label">
            <span>Planet Radius</span>
            <span class="val-cyan">${cfg.planetRadius >= 1000 ? `${(cfg.planetRadius / 1000).toFixed(1)} km` : `${cfg.planetRadius} m`}</span>
          </div>
          <input type="range" id="cfg-radius" min="900" max="20000" step="100" value="${Math.min(20000, cfg.planetRadius)}" />
        </div>

        <div class="field">
          <div class="field-label">
            <span>Surface Gravity</span>
            <span class="val-cyan">${cfg.surfaceGravity.toFixed(2)} m/s²</span>
          </div>
          <input type="range" id="cfg-grav" min="3.0" max="15.0" step="0.2" value="${cfg.surfaceGravity}" />
        </div>

        <div class="field">
          <div class="field-label">
            <span>Atmosphere Ceiling</span>
            <span class="val-cyan">${cfg.atmosphereHeight >= 1000 ? `${(cfg.atmosphereHeight / 1000).toFixed(1)} km` : `${cfg.atmosphereHeight} m`}</span>
          </div>
          <input type="range" id="cfg-atmo" min="80" max="1500" step="10" value="${Math.min(1500, cfg.atmosphereHeight)}" />
        </div>

        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-top:4px;">
          <input type="checkbox" id="cfg-autoscale" ${cfg.autoScalePropulsion ? 'checked' : ''} />
          <span>Auto-scale engine Isp &amp; thrust to planet scale (keeps starter rockets launchable at Earth Scale)</span>
        </label>

        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-top:4px;">
          <input type="checkbox" id="cfg-slowmo" ${cfg.impactSlowMoEnabled ? 'checked' : ''} />
          <span>Impact &amp; Thermal Slow-Mo Cam (briefly slow time &amp; zoom in on major impacts, critical heat buildup, and breakups)</span>
        </label>
      </div>

      <div class="card">
        <div class="section-title">Configured Orbital Shells</div>
        <div class="kv-grid">
          ${cfg.shells
            .map(
              (s) => `
              <span class="k" style="color:${s.color};">${s.code} — ${s.name}</span>
              <span class="v">${fmtDist(s.minAlt)} – ${fmtDist(s.maxAlt)} (${s.bountyMultiplier}× bounty)</span>
            `
            )
            .join('')}
        </div>
      </div>

      <div class="card">
        <div class="section-title">Audio &amp; Story Cutscenes</div>
        <div class="field">
          <div class="field-label">
            <span>Master Volume</span>
            <span class="val-cyan" id="cfg-vol-label">${muted ? 'MUTED' : `${volPct}%`}</span>
          </div>
          <input type="range" id="cfg-vol" min="0" max="100" step="5" value="${volPct}" ${muted ? 'disabled' : ''} />
        </div>
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-top:4px;">
          <input type="checkbox" id="cfg-mute" ${muted ? 'checked' : ''} />
          <span>Mute all procedural sound effects &amp; thruster ambience</span>
        </label>
        <div class="btn-row" style="margin-top:8px;">
          <button class="btn" id="cfg-test-sfx">Test Audio Chime</button>
          ${onReplayIntro ? `<button class="btn primary" id="cfg-replay-intro">Replay Opening Coffee-Mug Incident</button>` : ''}
          ${onReplayTutorial ? `<button class="btn amber" id="cfg-replay-tutorial">Replay Guided Build &amp; Launch Tutorial</button>` : ''}
        </div>
      </div>

      <div class="card">
        <div class="section-title">Save Data</div>
        <div class="btn-row">
          <button class="btn danger" id="cfg-reset">Reset Campaign Progress</button>
        </div>
      </div>
    </div>
  `;

  root.querySelectorAll('[data-scale]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-scale') as 'compact' | 'medium' | 'earth';
      const keepSlowMo = state.scaleConfig.impactSlowMoEnabled;
      state.scaleConfig = JSON.parse(JSON.stringify(SCALE_PRESETS[id]));
      state.scaleConfig.impactSlowMoEnabled = keepSlowMo;
      onUpdate();
    });
  });

  root.querySelector('#cfg-radius')!.addEventListener('input', (e) => {
    const r = Number((e.target as HTMLInputElement).value);
    state.scaleConfig.presetId = 'custom';
    state.scaleConfig.planetRadius = r;
    state.scaleConfig.atmosphereHeight = Math.round(r * 0.086);
    state.scaleConfig.shells = makeShellsForRadius(r);
    onUpdate();
  });

  root.querySelector('#cfg-grav')!.addEventListener('input', (e) => {
    state.scaleConfig.presetId = 'custom';
    state.scaleConfig.surfaceGravity = Number((e.target as HTMLInputElement).value);
    onUpdate();
  });

  root.querySelector('#cfg-atmo')!.addEventListener('input', (e) => {
    state.scaleConfig.presetId = 'custom';
    state.scaleConfig.atmosphereHeight = Number((e.target as HTMLInputElement).value);
    onUpdate();
  });

  root.querySelector('#cfg-autoscale')!.addEventListener('change', (e) => {
    state.scaleConfig.autoScalePropulsion = (e.target as HTMLInputElement).checked;
    onUpdate();
  });

  root.querySelector('#cfg-slowmo')!.addEventListener('change', (e) => {
    state.scaleConfig.impactSlowMoEnabled = (e.target as HTMLInputElement).checked;
    onUpdate();
  });

  root.querySelector('#cfg-vol')?.addEventListener('input', (e) => {
    const v = Number((e.target as HTMLInputElement).value) / 100;
    state.audioVolume = v;
    sfx.setAudioSettings(state.audioVolume, Boolean(state.audioMuted));
    const lbl = root.querySelector('#cfg-vol-label');
    if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
  });
  root.querySelector('#cfg-vol')?.addEventListener('change', () => onUpdate());

  root.querySelector('#cfg-mute')?.addEventListener('change', (e) => {
    state.audioMuted = (e.target as HTMLInputElement).checked;
    sfx.setAudioSettings(state.audioVolume ?? 0.75, state.audioMuted);
    onUpdate();
  });

  root.querySelector('#cfg-test-sfx')?.addEventListener('click', () => {
    sfx.playNewspaper();
  });

  root.querySelector('#cfg-replay-intro')?.addEventListener('click', () => {
    onReplayIntro?.();
  });

  root.querySelector('#cfg-replay-tutorial')?.addEventListener('click', () => {
    onReplayTutorial?.();
  });

  root.querySelector('#cfg-reset')!.addEventListener('click', () => {
    onResetSave();
  });
}

function fmtDist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}
