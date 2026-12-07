import {
  applyAccessibilityDocumentAttrs,
  COLORBLIND_PALETTES,
  getAccessibility,
} from '../game/accessibility';
import { sfx } from '../game/audio';
import { escapeHtml } from '../game/blueprintShare';
import { TOTAL_CATALOG_OBJECTS } from '../game/catalog';
import { makeShellsForRadius, SCALE_PRESETS } from '../game/config';
import { PARTS, TECH_TREE } from '../game/parts';
import { getPartSvgMarkup } from '../game/svgAssets';
import { ColorblindMode, GameState } from '../game/types';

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
                    <span class="k">Repeating Mission</span><span class="v val-cyan">${escapeHtml(ls.assignedBlueprintName ?? 'Assigned Craft')}</span>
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
            <strong>${escapeHtml(r.name)}</strong>
            <div class="part-desc">${escapeHtml(r.story)}</div>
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
              <span class="mono val-red">${escapeHtml(pw.catalog?.catalogId ?? pw.id)}</span>
              <span class="badge red">ORBITING HAZARD</span>
            </div>
            <strong>${escapeHtml(pw.catalog?.name ?? 'Stranded Craft')}</strong>
            <div class="part-desc">${escapeHtml(pw.catalog?.story ?? '')}</div>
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
  const acc = getAccessibility(state);
  state.accessibility = acc;
  const shakePct = Math.round(acc.screenShakeIntensity * 100);
  const uiScalePct = Math.round(acc.uiScale * 100);
  const tolPct = Math.round(acc.physicsTolerance * 100);
  const tolLabel =
    tolPct >= 125 ? `${tolPct}% (Relaxed)` : tolPct <= 80 ? `${tolPct}% (Hardcore)` : `${tolPct}% (Standard)`;
  const activePal = COLORBLIND_PALETTES[acc.colorblindMode];

  const cbModes: ColorblindMode[] = ['none', 'deuteranopia', 'protanopia', 'tritanopia', 'high_contrast'];
  const cbButtonsHtml = cbModes
    .map((m) => {
      const p = COLORBLIND_PALETTES[m];
      return `<button class="btn ${acc.colorblindMode === m ? 'primary' : ''}" data-cb-mode="${m}">${p.label}</button>`;
    })
    .join('');

  root.innerHTML = `
    <div class="page-scroll" style="max-width:780px;">
      <div class="card" style="border-color:rgba(56, 217, 245, 0.42);">
        <div class="section-title" style="font-size:13px;">
          <span>Accessibility &amp; Flight Assists</span>
          <span class="badge cyan">TWEAKABLE ANYTIME</span>
        </div>
        <div class="part-desc">
          Tune capture assists, visual density, camera motion, and colorblind palettes to match your comfort level—or switch back to full manual anytime.
        </div>

        <div class="btn-row" style="margin-top:6px;">
          <button class="btn success" data-assist-preset="relaxed">Preset: Relaxed Assisted</button>
          <button class="btn primary" data-assist-preset="standard">Preset: Standard</button>
          <button class="btn amber" data-assist-preset="manual">Preset: Full Manual</button>
        </div>

        <div class="divider"></div>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:2px;">
          <input type="checkbox" id="cfg-autograb" ${acc.autoGrabEnabled ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>Auto-Grab Assist (Cable Harpoon &amp; Magnetic Tractor)</strong><br/>
            <span class="muted">Automatically latches, reels in, and secures nearby manageable debris &amp; small relics within range (never grabs objects larger than your ship). You can always override manually with <strong>[RMB]/[E]</strong> or toggle mid-flight with <strong>[U]</strong>.</span>
          </span>
        </label>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:6px;">
          <input type="checkbox" id="cfg-autotactical" ${acc.autoDeployTactical ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>Auto-Sail / Auto-Net Assist</strong><br/>
            <span class="muted">Automatically deploys a <strong>[V] Drag-Sail</strong> or <strong>[N] Capture Net</strong> onto converging Conjunction derelicts or tumbling relics inside range (keeps manual [V]/[N] available too).</span>
          </span>
        </label>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:6px;">
          <input type="checkbox" id="cfg-autoslow" ${acc.autoSlowOnRelic ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>Auto-Slow on ★ Relic &amp; Conjunction Approach</strong><br/>
            <span class="muted">Gently eases simulation speed to <strong>0.5×</strong> for 3 seconds (without sudden camera zoom) when a Museum Relic or Conjunction threat enters capture range so you never zip past at high warp.</span>
          </span>
        </label>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:6px;">
          <input type="checkbox" id="cfg-thermal-autobrake" ${acc.thermalAutoBrake ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>Thermal Overspeed Auto-Brake on Throttle Cut</strong><br/>
            <span class="muted">When you kill throttle <strong>[X]</strong> while overspeeding or diving hot, automatically bleeds excess speed back into the safe thermal band. Turn OFF for pure Newtonian speed management.</span>
          </span>
        </label>

        <div class="divider"></div>
        <div class="mono muted" style="font-size:10px;letter-spacing:0.06em;">FLIGHT START DEFAULTS (TOGGLEABLE MID-FLIGHT WITH [G] / [F] / [C])</div>
        <div class="btn-row" style="gap:12px;margin-top:2px;">
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="cfg-def-guidance" ${acc.defaultGuidance ? 'checked' : ''} />
            <span>Guidance Autopilot [G]</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="cfg-def-sas" ${acc.defaultSas ? 'checked' : ''} />
            <span>SAS Stability [F]</span>
          </label>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" id="cfg-def-autopd" ${acc.defaultAutoDefense ? 'checked' : ''} />
            <span>Auto Point-Defense [C]</span>
          </label>
        </div>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:6px;">
          <input type="checkbox" id="cfg-slowmo-toggle" ${acc.slowMoToggleMode ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>Toggle Slow-Mo Mode (One-Handed Friendly)</strong><br/>
            <span class="muted">Tap <strong>[Shift]</strong> (or click the <strong>0.25×</strong> HUD button) to toggle Precision Slow-Mo on/off instead of holding Shift down while aiming.</span>
          </span>
        </label>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:6px;">
          <input type="checkbox" id="cfg-simple-hud" ${acc.simpleHud ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>Simple Flight HUD</strong><br/>
            <span class="muted">Reduces visual density in flight by hiding secondary instruments (Attitude Dial, Speed Envelope bar, Capture Span, and extra button rows) while keeping essential flight telemetry &amp; Pause/Slow-Mo front and center.</span>
          </span>
        </label>

        <div class="divider"></div>

        <div class="field">
          <div class="field-label">
            <span>Hull &amp; Landing Forgiveness (Physics Tolerance)</span>
            <span class="val-cyan" id="cfg-tol-label">${tolLabel}</span>
          </div>
          <input type="range" id="cfg-tol" min="50" max="150" step="10" value="${tolPct}" />
          <div class="part-desc">Higher % increases safe touchdown speed tolerance and slows cork abrasion wear for a cozier cleanup experience; lower % tightens tolerances for hardcore runs.</div>
        </div>

        <div class="field" style="margin-top:6px;">
          <div class="field-label">
            <span>Camera Shake Intensity</span>
            <span class="val-cyan" id="cfg-shake-label">${acc.reducedMotion ? 'OFF (Reduced Motion)' : `${shakePct}%`}</span>
          </div>
          <input type="range" id="cfg-shake" min="0" max="100" step="5" value="${shakePct}" ${acc.reducedMotion ? 'disabled' : ''} />
        </div>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:4px;">
          <input type="checkbox" id="cfg-reduced-motion" ${acc.reducedMotion ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>Reduced Motion</strong><br/>
            <span class="muted">Disables camera shake, sudden camera zoom lunges &amp; pans, expanding shockwave flashes, and pulsing UI animations while keeping helpful slow-mo reaction time intact.</span>
          </span>
        </label>

        <div class="divider"></div>

        <div class="field">
          <div class="field-label">
            <span>Text / UI Scale</span>
            <span class="val-cyan" id="cfg-uiscale-label">${uiScalePct}%</span>
          </div>
          <input type="range" id="cfg-uiscale" min="90" max="125" step="5" value="${uiScalePct}" />
        </div>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:6px;">
          <input type="checkbox" id="cfg-readable-font" ${acc.readableFont ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>High-Legibility Sans Telemetry (Dyslexia-Friendly)</strong><br/>
            <span class="muted">Replaces condensed monospace labels with clean, wider-spaced sans-serif text across telemetry, contracts, and Tech Tree cards.</span>
          </span>
        </label>

        <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;margin-top:6px;">
          <input type="checkbox" id="cfg-visual-cues" ${acc.visualAudioCues ? 'checked' : ''} style="margin-top:2px;" />
          <span>
            <strong>Visual Audio Cues &amp; Alert Captions</strong><br/>
            <span class="muted">Shows crisp on-screen sound caption pills (Conjunction Alarm, Relic Ping, Low Fuel Chime, Thermal Warning, Mag-Lock Latch) for muted or deaf/hard-of-hearing play.</span>
          </span>
        </label>

        <div class="divider"></div>

        <div class="field">
          <div class="field-label">
            <span>Colorblind &amp; High-Contrast Palette</span>
            <span class="val-cyan">${activePal.label}</span>
          </div>
          <div class="btn-row" style="margin-top:4px;">${cbButtonsHtml}</div>
          <div class="part-desc" style="margin-top:4px;">${activePal.description}</div>
          <div class="cb-swatch-row mono">
            <span class="cb-swatch"><i style="background:${activePal.good};"></i> Safe / Prograde</span>
            <span class="cb-swatch"><i style="background:${activePal.warn};"></i> Caution / Retro</span>
            <span class="cb-swatch"><i style="background:${activePal.bad};"></i> Hazard / Shear</span>
            <span class="cb-swatch"><i style="background:${activePal.cyan};"></i> Nav / Info</span>
            <span class="cb-swatch"><i style="background:${activePal.violet};"></i> Catalog / Mag</span>
          </div>
        </div>
      </div>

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

  root.querySelectorAll('[data-assist-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.getAttribute('data-assist-preset');
      // Never silently turn Reduced Motion off when applying a flight-assist preset!
      const keepReducedMotion = acc.reducedMotion;
      if (preset === 'relaxed') {
        acc.autoGrabEnabled = true;
        acc.autoDeployTactical = true;
        acc.autoSlowOnRelic = true;
        acc.thermalAutoBrake = true;
        acc.defaultGuidance = true;
        acc.defaultSas = true;
        acc.defaultAutoDefense = true;
        acc.slowMoToggleMode = true;
        acc.simpleHud = true;
        acc.screenShakeIntensity = keepReducedMotion ? 0 : 0.35;
        acc.physicsTolerance = 1.35;
        acc.visualAudioCues = true;
      } else if (preset === 'standard') {
        acc.autoGrabEnabled = true;
        acc.autoDeployTactical = false;
        acc.autoSlowOnRelic = true;
        acc.thermalAutoBrake = true;
        acc.defaultGuidance = true;
        acc.defaultSas = true;
        acc.defaultAutoDefense = true;
        acc.slowMoToggleMode = false;
        acc.simpleHud = false;
        acc.screenShakeIntensity = keepReducedMotion ? 0 : 1.0;
        acc.physicsTolerance = 1.0;
      } else if (preset === 'manual') {
        acc.autoGrabEnabled = false;
        acc.autoDeployTactical = false;
        acc.autoSlowOnRelic = false;
        acc.thermalAutoBrake = false;
        acc.defaultGuidance = false;
        acc.defaultSas = false;
        acc.defaultAutoDefense = false;
        acc.slowMoToggleMode = false;
        acc.simpleHud = false;
        acc.screenShakeIntensity = keepReducedMotion ? 0 : 1.0;
        acc.physicsTolerance = 1.0;
      }
      acc.reducedMotion = keepReducedMotion;
      state.accessibility = { ...acc };
      applyAccessibilityDocumentAttrs(state.accessibility);
      onUpdate();
    });
  });

  root.querySelector('#cfg-autograb')?.addEventListener('change', (e) => {
    acc.autoGrabEnabled = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelector('#cfg-autotactical')?.addEventListener('change', (e) => {
    acc.autoDeployTactical = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelector('#cfg-autoslow')?.addEventListener('change', (e) => {
    acc.autoSlowOnRelic = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelector('#cfg-thermal-autobrake')?.addEventListener('change', (e) => {
    acc.thermalAutoBrake = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelector('#cfg-def-guidance')?.addEventListener('change', (e) => {
    acc.defaultGuidance = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelector('#cfg-def-sas')?.addEventListener('change', (e) => {
    acc.defaultSas = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelector('#cfg-def-autopd')?.addEventListener('change', (e) => {
    acc.defaultAutoDefense = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelector('#cfg-slowmo-toggle')?.addEventListener('change', (e) => {
    acc.slowMoToggleMode = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelector('#cfg-simple-hud')?.addEventListener('change', (e) => {
    acc.simpleHud = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    applyAccessibilityDocumentAttrs(state.accessibility);
    onUpdate();
  });

  root.querySelector('#cfg-tol')?.addEventListener('input', (e) => {
    const pct = Number((e.target as HTMLInputElement).value);
    acc.physicsTolerance = pct / 100;
    state.accessibility = { ...acc };
    const lbl = root.querySelector('#cfg-tol-label');
    if (lbl) {
      lbl.textContent = pct >= 125 ? `${pct}% (Relaxed)` : pct <= 80 ? `${pct}% (Hardcore)` : `${pct}% (Standard)`;
    }
  });
  root.querySelector('#cfg-tol')?.addEventListener('change', () => onUpdate());

  root.querySelector('#cfg-shake')?.addEventListener('input', (e) => {
    const v = Number((e.target as HTMLInputElement).value) / 100;
    acc.screenShakeIntensity = v;
    state.accessibility = { ...acc };
    const lbl = root.querySelector('#cfg-shake-label');
    if (lbl) lbl.textContent = `${Math.round(v * 100)}%`;
  });
  root.querySelector('#cfg-shake')?.addEventListener('change', () => onUpdate());

  root.querySelector('#cfg-reduced-motion')?.addEventListener('change', (e) => {
    acc.reducedMotion = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    applyAccessibilityDocumentAttrs(state.accessibility);
    onUpdate();
  });

  root.querySelector('#cfg-uiscale')?.addEventListener('input', (e) => {
    const pct = Number((e.target as HTMLInputElement).value);
    acc.uiScale = pct / 100;
    state.accessibility = { ...acc };
    applyAccessibilityDocumentAttrs(state.accessibility);
    const lbl = root.querySelector('#cfg-uiscale-label');
    if (lbl) lbl.textContent = `${pct}%`;
  });
  root.querySelector('#cfg-uiscale')?.addEventListener('change', () => onUpdate());

  root.querySelector('#cfg-readable-font')?.addEventListener('change', (e) => {
    acc.readableFont = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    applyAccessibilityDocumentAttrs(state.accessibility);
    onUpdate();
  });

  root.querySelector('#cfg-visual-cues')?.addEventListener('change', (e) => {
    acc.visualAudioCues = (e.target as HTMLInputElement).checked;
    state.accessibility = { ...acc };
    onUpdate();
  });

  root.querySelectorAll('[data-cb-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      acc.colorblindMode = btn.getAttribute('data-cb-mode') as ColorblindMode;
      state.accessibility = { ...acc };
      applyAccessibilityDocumentAttrs(state.accessibility);
      onUpdate();
    });
  });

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
