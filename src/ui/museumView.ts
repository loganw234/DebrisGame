import { escapeHtml } from '../game/blueprintShare';
import {
  CURATED_ARTIFACTS,
  getCuratedArtifactById,
  MOON_DUST_EXHIBIT,
  TEACHING_RELICS,
} from '../game/catalog';
import { MUSEUM_CONTRACT_LAUNCHES } from '../game/contracts';
import { getDebrisSvgMarkup, UI_ICONS } from '../game/svgAssets';
import { ActiveContract, CatalogEntry, GameState, RecoveredCatalogRecord } from '../game/types';

type MuseumFilter = 'all' | 'historical' | 'comical' | 'exhibited' | 'field';

const SHELL_BADGE: Record<string, { code: string; cls: string }> = {
  vleo: { code: 'VLEO', cls: 'cyan' },
  leo: { code: 'LEO', cls: 'cyan' },
  sso: { code: 'SSO-X', cls: 'amber' },
  meo: { code: 'MEO', cls: 'amber' },
  geo: { code: 'GEO', cls: 'red' },
};

function methodLabel(method: RecoveredCatalogRecord['method']): { text: string; cls: string } {
  if (method === 'museum') return { text: 'ON DISPLAY · MAG-LOCK', cls: 'green' };
  if (method === 'exited') return { text: 'DISCOVERED · ORBITAL EXIT', cls: 'cyan' };
  if (method === 'deorbited') return { text: 'DISCOVERED · RE-ENTRY', cls: 'cyan' };
  return { text: 'DISCOVERED · LOOSE SCOOP', cls: 'amber' };
}

/**
 * Generates a fresh Museum Acquisition Contract targeting an un-exhibited curated artifact
 * so the Museum naturally grows into an ongoing source of curated recovery missions!
 */
export function createNextMuseumContract(state: GameState): ActiveContract | null {
  const exhibitedIds = new Set(
    state.recoveredCatalog.filter((r) => r.method === 'museum').map((r) => r.catalogId)
  );
  const activeMuseumTargets = new Set(
    state.contracts
      .filter((c) => !c.completed && c.source === 'museum' && c.targetCatalogId)
      .map((c) => c.targetCatalogId!)
  );

  // Pick the earliest-shell un-exhibited curated artifact (VLEO -> LEO -> SSO -> MEO -> GEO)
  const shellOrder = ['vleo', 'leo', 'sso', 'meo', 'geo'];
  const candidates = CURATED_ARTIFACTS.filter(
    (a) => !exhibitedIds.has(a.catalogId) && !activeMuseumTargets.has(a.catalogId)
  ).sort(
    (a, b) =>
      shellOrder.indexOf(a.preferredShellId ?? 'vleo') -
      shellOrder.indexOf(b.preferredShellId ?? 'vleo')
  );

  const nowMs = Date.now();
  const pick = candidates[0];
  if (!pick) {
    // Fallback open curator acquisition contract if all 20 curated exhibits are already on display!
    const seq = state.contracts.filter((c) => c.source === 'museum').length + 1;
    return {
      id: `c_museum_open_${nowMs}_${seq}`,
      title: `Curator Grant #${seq}: Intact Orbital Relic`,
      description:
        'Bring any tracked orbital object home intact on a Mag-Lock Salvage Clamp for the rotating Museum annex.',
      kind: 'museum_maglock',
      targetCount: 1,
      progress: 0,
      targetShellId: 'vleo',
      rewardCash: 680,
      rewardResearch: 32,
      completed: false,
      source: 'museum',
      remainingLaunches: MUSEUM_CONTRACT_LAUNCHES,
      acceptedAtMs: nowMs,
    };
  }

  const shellId = pick.preferredShellId ?? 'vleo';
  const shellCode = SHELL_BADGE[shellId]?.code ?? 'VLEO';
  return {
    id: `c_museum_${pick.catalogId}_${nowMs}`,
    title: `Curator Request: ${pick.name}`,
    description: `Locate ${pick.catalogId} in ${shellCode} and bring it home safely affixed to a Mag-Lock Salvage Clamp for permanent Museum exhibition.`,
    kind: 'museum_maglock',
    targetCount: 1,
    progress: 0,
    targetShellId: shellId,
    targetCatalogId: pick.catalogId,
    rewardCash: Math.round(pick.salvageValue * 0.9 + 250),
    rewardResearch: Math.round(pick.researchValue * 0.75 + 12),
    completed: false,
    source: 'museum',
    remainingLaunches: MUSEUM_CONTRACT_LAUNCHES,
    acceptedAtMs: nowMs,
  };
}

export function renderMuseumView(
  root: HTMLElement,
  state: GameState,
  onUpdate: () => void,
  initialFilter: MuseumFilter = 'all'
): void {
  let activeFilter: MuseumFilter = initialFilter;

  const draw = () => {
    const recordMap = new Map<string, RecoveredCatalogRecord>();
    for (const r of state.recoveredCatalog) {
      recordMap.set(r.catalogId, r);
    }

    // Include the Early Teaching Relics + secret Lunar Oddity ("Moon Dust? — Probably") once discovered!
    const teachingUnlocked = TEACHING_RELICS.filter((t) => recordMap.has(t.catalogId)).length;
    const visibleCurated: CatalogEntry[] =
      state.moonDiscovered || recordMap.has(MOON_DUST_EXHIBIT.catalogId)
        ? [...CURATED_ARTIFACTS, MOON_DUST_EXHIBIT]
        : CURATED_ARTIFACTS;

    const teachingCardsHtml = TEACHING_RELICS.map((art) => {
      const rec = recordMap.get(art.catalogId);
      const earned = rec?.method === 'museum';
      const verbHintMap: Record<string, string> = {
        'EDU-0001': 'Verb: Sweep & Return — Land safely with any cork dust swept from VLEO.',
        'EDU-0002': 'Verb: Course Nudge — Nudge off centerline in VLEO to embed the marked Paint Fleck in cork.',
        'EDU-0003': 'Verb: Wear & Refurbish — Return home with a visibly worn cork pad (<55% HP).',
        'EDU-0004': 'Verb: Clean Your Own Mess — Recover a fragment of your own PLY-#### wreck.',
      };
      return `
        <div class="card ${earned ? 'unlocked' : ''}" style="border-color:${earned ? 'rgba(60,227,150,0.52)' : 'rgba(56,217,245,0.28)'};">
          <div style="display:flex;gap:9px;align-items:center;">
            <div class="part-thumb" style="width:44px;height:44px;flex:none;opacity:${earned ? 1 : 0.45};">${getDebrisSvgMarkup(art.shape)}</div>
            <div style="min-width:0;flex:1;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                <span class="mono val-cyan" style="font-size:10px;">${art.catalogId}</span>
                <span class="badge ${earned ? 'green' : 'amber'}">${earned ? 'ON DISPLAY' : 'FIELD GOAL'}</span>
              </div>
              <strong style="font-size:12.5px;">${art.name}</strong>
            </div>
          </div>
          <div class="part-desc" style="font-size:11px;">${earned ? art.story : verbHintMap[art.catalogId] ?? art.story}</div>
          ${
            earned && rec?.gazetteHeadline
              ? `<div class="museum-quirk" style="font-size:10.5px;margin-top:2px;"><strong>Gazette Clipping:</strong> “${escapeHtml(rec.gazetteHeadline)}”</div>`
              : earned && art.comedicNote
                ? `<div class="museum-quirk" style="font-size:10.5px;margin-top:2px;">“${escapeHtml(art.comedicNote)}”</div>`
                : ''
          }
        </div>
      `;
    }).join('');

    const exhibitedCurated = visibleCurated.filter(
      (a) => recordMap.get(a.catalogId)?.method === 'museum'
    );
    const exhibitedHistorical = exhibitedCurated.filter((a) => a.origin === 'historical').length;
    const exhibitedComical = exhibitedCurated.filter((a) => a.origin === 'comical').length;
    const totalHistorical = visibleCurated.filter((a) => a.origin === 'historical').length;
    const totalComical = visibleCurated.filter((a) => a.origin === 'comical').length;

    const allExhibitedRecords = state.recoveredCatalog.filter((r) => r.method === 'museum');
    const allDiscoveredOnly = state.recoveredCatalog.filter((r) => r.method !== 'museum');
    const fieldRecords = state.recoveredCatalog.filter((r) => !getCuratedArtifactById(r.catalogId));

    const pctCurated = Math.round((exhibitedCurated.length / visibleCurated.length) * 100);

    // Curator Acquisition Contracts section
    const museumContracts = state.contracts.filter((c) => c.source === 'museum');
    const hasOpenMuseumContract = museumContracts.some((c) => !c.completed);

    const contractsHtml = museumContracts.length
      ? museumContracts
          .slice()
          .reverse()
          .slice(0, 4)
          .map(
            (c) => `
            <div class="card ${c.completed ? 'unlocked' : ''}" style="border-color:${c.completed ? 'rgba(60,227,150,0.45)' : 'rgba(245,185,66,0.42)'};">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong>${c.title}</strong>
                <span class="badge ${c.completed ? 'green' : 'amber'}">${c.completed ? 'ACQUIRED' : `${c.progress}/${c.targetCount}`}</span>
              </div>
              <div class="part-desc">${c.description}</div>
              <div class="mono" style="font-size:11px;color:var(--green);">Museum Grant: +$${c.rewardCash} · +${c.rewardResearch} RP</div>
            </div>
          `
          )
          .join('')
      : `<div class="card"><div class="part-desc">No active Curator Requests yet. Request an acquisition commission to earn bonus grants for Mag-Lock recoveries!</div></div>`;

    // Build Exhibit Cards based on active filter
    let galleryHtml = '';

    if (activeFilter === 'field') {
      if (fieldRecords.length === 0) {
        galleryHtml = `
          <div class="card" style="grid-column:1/-1;">
            <div class="part-desc">
              No procedural or self-salvaged field objects logged yet. Any <strong>OBJ-#####</strong> or <strong>PLY-####</strong> brought home on a <strong>Mag-Lock Clamp</strong> receives its own display case here, while forced re-entries and orbital exits appear as Field Discoveries.
            </div>
          </div>
        `;
      } else {
        galleryHtml = fieldRecords
          .slice()
          .reverse()
          .map((rec) => renderFieldRecordCard(rec))
          .join('');
      }
    } else {
      let curatedList = visibleCurated.slice();
      if (activeFilter === 'historical') {
        curatedList = curatedList.filter((a) => a.origin === 'historical');
      } else if (activeFilter === 'comical') {
        curatedList = curatedList.filter((a) => a.origin === 'comical');
      } else if (activeFilter === 'exhibited') {
        curatedList = curatedList.filter((a) => recordMap.get(a.catalogId)?.method === 'museum');
      }

      // Sort: On Display first -> Discovered Sightings -> Undiscovered by shell order
      const shellOrder = ['vleo', 'leo', 'sso', 'meo', 'geo'];
      curatedList.sort((a, b) => {
        const ra = recordMap.get(a.catalogId);
        const rb = recordMap.get(b.catalogId);
        const rank = (r?: RecoveredCatalogRecord) => (!r ? 2 : r.method === 'museum' ? 0 : 1);
        const diff = rank(ra) - rank(rb);
        if (diff !== 0) return diff;
        return (
          shellOrder.indexOf(a.preferredShellId ?? 'vleo') -
          shellOrder.indexOf(b.preferredShellId ?? 'vleo')
        );
      });

      const fieldExhibitedExtra =
        activeFilter === 'exhibited'
          ? fieldRecords
              .filter((r) => r.method === 'museum')
              .slice()
              .reverse()
              .map((rec) => renderFieldRecordCard(rec))
              .join('')
          : '';

      if (curatedList.length === 0 && !fieldExhibitedExtra) {
        galleryHtml = `
          <div class="card" style="grid-column:1/-1;">
            <div class="part-desc">
              No artifacts are on permanent display yet! Unlock and bolt a <strong>Mag-Lock Salvage Clamp</strong> onto your rocket in Blueprint Bench, affix a tracked purple object in orbit, and land safely home to unveil your first Museum Exhibit.
            </div>
          </div>
        `;
      } else {
        galleryHtml =
          curatedList.map((art) => renderCuratedPedestalCard(art, recordMap.get(art.catalogId))).join('') +
          fieldExhibitedExtra;
      }
    }

    root.innerHTML = `
      <div class="page-scroll">
        <!-- Museum Hero Banner -->
        <div class="museum-hero">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;">
            <div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="color:var(--amber);display:inline-flex;">${UI_ICONS.museum}</span>
                <span class="mono" style="font-size:11px;letter-spacing:0.12em;color:var(--amber);text-transform:uppercase;">Orbital Heritage Collection · Public Exhibition Hall</span>
              </div>
              <h2 style="font-size:20px;margin-top:4px;letter-spacing:0.03em;">Orbital Heritage Museum</h2>
              <p class="part-desc" style="max-width:740px;margin-top:4px;">
                Real-world space history and improbable orbital oddities preserved for the public.
                Forcing tracked objects into <strong>atmospheric re-entry</strong> or <strong>orbital exit</strong> pays out bounties and logs a <strong>Discovery Entry</strong> — bring them home safely affixed to a <strong>Mag-Lock Salvage Clamp</strong> to mount them here on permanent display!
              </p>
            </div>
            <div class="museum-stats-row">
              <div class="museum-stat">
                <span class="k">CURATED EXHIBITS</span>
                <span class="v val-amber">${exhibitedCurated.length} / ${visibleCurated.length}</span>
              </div>
              <div class="museum-stat">
                <span class="k">HISTORICAL WING</span>
                <span class="v val-cyan">${exhibitedHistorical} / ${totalHistorical}</span>
              </div>
              <div class="museum-stat">
                <span class="k">ODDITIES WING</span>
                <span class="v val-violet">${exhibitedComical} / ${totalComical}</span>
              </div>
              <div class="museum-stat">
                <span class="k">DISCOVERIES</span>
                <span class="v val-green">${allDiscoveredOnly.length}</span>
              </div>
            </div>
          </div>
          <div style="margin-top:10px;display:flex;align-items:center;gap:10px;">
            <div class="bar-track" style="flex:1;height:8px;">
              <div class="bar-fill" style="width:${pctCurated}%;background:linear-gradient(90deg,var(--amber),var(--green));"></div>
            </div>
            <span class="mono" style="font-size:11px;color:var(--amber);">${pctCurated}% Curated Hall Complete (${allExhibitedRecords.length} total exhibits)</span>
          </div>
        </div>

        <!-- Early Field Milestones (4 Teaching Relics) -->
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
            <div class="section-title" style="font-size:13px;margin:0;">First-Steps Gallery — Field Craft Milestones (${teachingUnlocked} / ${TEACHING_RELICS.length})</div>
            <span class="mono muted" style="font-size:10.5px;">Each early relic teaches one core cleanup skill — no late-game tech required!</span>
          </div>
          <div class="card-grid">${teachingCardsHtml}</div>
        </div>

        <!-- Curator's Acquisition Wing (Museum Contracts Hook) -->
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
            <div class="section-title" style="font-size:13px;margin:0;">Curator's Acquisition Desk (Museum Contracts)</div>
            <button class="btn ${hasOpenMuseumContract ? '' : 'primary'}" id="btn-new-museum-contract" ${hasOpenMuseumContract ? 'disabled' : ''}>
              ${hasOpenMuseumContract ? 'Curator Request Active' : '+ Accept New Curator Acquisition Request'}
            </button>
          </div>
          <div class="card-grid">${contractsHtml}</div>
        </div>

        <!-- Gallery Wing Filter Tabs -->
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div class="section-title" style="font-size:13px;margin:0;">Exhibition Gallery &amp; Discovery Registry</div>
          <div class="museum-filters">
            <button class="btn ${activeFilter === 'all' ? 'primary' : ''}" data-mfilter="all">All Curated (${visibleCurated.length})</button>
            <button class="btn ${activeFilter === 'historical' ? 'primary' : ''}" data-mfilter="historical">Historical Wing (${totalHistorical})</button>
            <button class="btn ${activeFilter === 'comical' ? 'primary' : ''}" data-mfilter="comical">Oddities &amp; Comedy (${totalComical})</button>
            <button class="btn ${activeFilter === 'exhibited' ? 'primary' : ''}" data-mfilter="exhibited">On Display (${allExhibitedRecords.length})</button>
            <button class="btn ${activeFilter === 'field' ? 'primary' : ''}" data-mfilter="field">Field Salvage (${fieldRecords.length})</button>
          </div>
        </div>

        <div class="museum-grid">${galleryHtml}</div>
      </div>
    `;

    root.querySelectorAll('[data-mfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.getAttribute('data-mfilter') as MuseumFilter;
        draw();
      });
    });

    const newContractBtn = root.querySelector('#btn-new-museum-contract');
    if (newContractBtn) {
      newContractBtn.addEventListener('click', () => {
        const next = createNextMuseumContract(state);
        if (next) {
          state.contracts.push(next);
          onUpdate();
        }
      });
    }
  };

  draw();
}

function renderCuratedPedestalCard(
  art: CatalogEntry,
  rec?: RecoveredCatalogRecord
): string {
  const isExhibited = rec?.method === 'museum';
  const isDiscovered = Boolean(rec && rec.method !== 'museum');
  const shellInfo = SHELL_BADGE[art.preferredShellId ?? 'vleo'] ?? { code: 'VLEO', cls: 'cyan' };
  const wingLabel = art.origin === 'comical' ? 'ODDITIES WING' : 'HISTORICAL WING';
  const wingCls = art.origin === 'comical' ? 'amber' : 'cyan';

  if (isExhibited && rec) {
    return `
      <div class="museum-card exhibited">
        <div class="museum-pedestal">
          <div class="museum-specimen">${getDebrisSvgMarkup(art.shape)}</div>
          <span class="badge green museum-corner-badge">ON DISPLAY</span>
          <span class="badge ${wingCls} museum-wing-badge">${wingLabel}</span>
        </div>
        <div class="museum-card-body">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span class="mono val-violet" style="font-size:11px;">${art.catalogId} · ${art.year}</span>
            <span class="mono muted" style="font-size:10.5px;">${art.agencyOrNation ?? ''}</span>
          </div>
          <h3 class="museum-title">${art.name}</h3>
          ${art.realOrbitNote ? `<div class="museum-orbit-note">${art.realOrbitNote}</div>` : ''}
          <div class="museum-fact">
            <span class="museum-plaque-k">REAL-WORLD SCIENCE &amp; HISTORY</span>
            <p>${art.educationalFact ?? art.story}</p>
          </div>
          ${
            art.comedicNote
              ? `<div class="museum-quirk"><strong>Curator's Note:</strong> "${art.comedicNote}"</div>`
              : ''
          }
          <div class="museum-footer mono">
            <span>Recovered via Mag-Lock · Mission #${rec.missionNumber}</span>
            <span class="val-green">+$${rec.rewardCash} · +${rec.rewardResearch} RP</span>
          </div>
        </div>
      </div>
    `;
  }

  if (isDiscovered && rec) {
    const ml = methodLabel(rec.method);
    return `
      <div class="museum-card discovered">
        <div class="museum-pedestal discovered">
          <div class="museum-specimen discovered">${getDebrisSvgMarkup(art.shape)}</div>
          <span class="badge ${ml.cls} museum-corner-badge">${ml.text}</span>
          <span class="badge ${shellInfo.cls} museum-wing-badge">${shellInfo.code}</span>
        </div>
        <div class="museum-card-body">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span class="mono val-violet" style="font-size:11px;">${art.catalogId} · ${art.year}</span>
            <span class="mono muted" style="font-size:10.5px;">${art.agencyOrNation ?? ''}</span>
          </div>
          <h3 class="museum-title">${art.name}</h3>
          <p class="part-desc">${art.story}</p>
          <div class="museum-unlock-hint">
            Sighting logged &amp; bounty paid on Mission #${rec.missionNumber}. Bring intact home on a <strong>Mag-Lock Clamp</strong> to unlock the full educational plaque &amp; Curator's Note!
          </div>
        </div>
      </div>
    `;
  }

  // Undiscovered curated artifact pedestal (with intriguing silhouette & orbital band hint!)
  return `
    <div class="museum-card locked">
      <div class="museum-pedestal locked">
        <div class="museum-specimen locked">${getDebrisSvgMarkup(art.shape)}</div>
        <span class="badge ${shellInfo.cls} museum-corner-badge">TRACKED IN ${shellInfo.code}</span>
        <span class="badge ${wingCls} museum-wing-badge">${wingLabel}</span>
      </div>
      <div class="museum-card-body">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="mono muted" style="font-size:11px;">${art.catalogId} · ${art.year}</span>
          <span class="mono muted" style="font-size:10px;">${art.category}</span>
        </div>
        <h3 class="museum-title muted">Undiscovered Orbital Artifact</h3>
        <p class="part-desc">
          Radar signatures place this relic inside the <strong>${shellInfo.code}</strong> band. Force into re-entry / orbital exit for a Discovery entry, or return intact via <strong>Mag-Lock Clamp</strong> for Museum display.
        </p>
      </div>
    </div>
  `;
}

function renderFieldRecordCard(rec: RecoveredCatalogRecord): string {
  const isExhibited = rec.method === 'museum';
  const ml = methodLabel(rec.method);
  const shape = rec.shape ?? 'satellite';
  return `
    <div class="museum-card ${isExhibited ? 'exhibited' : 'discovered'}">
      <div class="museum-pedestal ${isExhibited ? '' : 'discovered'}">
        <div class="museum-specimen ${isExhibited ? '' : 'discovered'}">${getDebrisSvgMarkup(shape)}</div>
        <span class="badge ${ml.cls} museum-corner-badge">${ml.text}</span>
        <span class="badge cyan museum-wing-badge">${rec.category.toUpperCase()}</span>
      </div>
      <div class="museum-card-body">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="mono val-violet" style="font-size:11px;">${rec.catalogId}${rec.year ? ` · ${rec.year}` : ''}</span>
          <span class="mono muted" style="font-size:10.5px;">Mission #${rec.missionNumber}</span>
        </div>
        <h3 class="museum-title">${escapeHtml(rec.name)}</h3>
        <p class="part-desc">${escapeHtml(rec.story)}</p>
        ${
          isExhibited && rec.educationalFact
            ? `<div class="museum-fact"><span class="museum-plaque-k">ORBITAL DEBRIS BRIEF</span><p>${rec.educationalFact}</p></div>`
            : ''
        }
        ${
          isExhibited && rec.comedicNote
            ? `<div class="museum-quirk"><strong>Curator's Note:</strong> "${rec.comedicNote}"</div>`
            : ''
        }
        <div class="museum-footer mono">
          <span>${isExhibited ? 'Preserved via Mag-Lock' : 'Logged Discovery'}</span>
          <span class="val-green">+$${rec.rewardCash} · +${rec.rewardResearch} RP</span>
        </div>
      </div>
    </div>
  `;
}
