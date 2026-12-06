import { sfx } from '../game/audio';
import { NewspaperIssue } from '../game/types';
import { IncidentIntroAnimator } from './introAnimator';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getEditorialIllustrationSvg(issue: NewspaperIssue): string {
  if (issue.tag === 'incident') {
    return `
      <svg viewBox="0 0 360 150" class="gazette-illo" aria-hidden="true">
        <rect width="360" height="150" fill="#18222c"/>
        <circle cx="130" cy="76" r="32" fill="#1e3c54" stroke="#6aa5c7" stroke-width="1.5"/>
        <ellipse cx="130" cy="76" rx="58" ry="20" fill="none" stroke="#85a6be" stroke-width="1" stroke-dasharray="4 3"/>
        <ellipse cx="130" cy="76" rx="76" ry="34" fill="none" stroke="#c96b59" stroke-width="1.2" stroke-dasharray="5 4"/>
        <circle cx="88" cy="60" r="3" fill="#ff7369"/>
        <circle cx="176" cy="54" r="3.5" fill="#ff7369"/>
        <circle cx="155" cy="105" r="2.5" fill="#f5b942"/>
        <g transform="translate(244,44) rotate(26)">
          <rect x="0" y="0" width="38" height="44" rx="5" fill="#e8dcc5" stroke="#2d261e" stroke-width="2.5"/>
          <path d="M38 10 C52 10 52 34 38 34" fill="none" stroke="#e8dcc5" stroke-width="5"/>
          <path d="M38 10 C52 10 52 34 38 34" fill="none" stroke="#2d261e" stroke-width="2"/>
          <path d="M2 44 C-16 58 -36 74 -58 84 C-22 92 22 92 50 76 Z" fill="#4a2b17" opacity="0.88"/>
        </g>
        <text x="16" y="22" fill="#e0675c" font-family="monospace" font-size="10" font-weight="bold">⚠ SIGNAL LOST · 0/842 SATELLITES</text>
      </svg>
    `;
  }
  if (issue.tag === 'fleet') {
    return `
      <svg viewBox="0 0 360 150" class="gazette-illo" aria-hidden="true">
        <rect width="360" height="150" fill="#17232d"/>
        <line x1="20" y1="122" x2="340" y2="122" stroke="#6aa5c7" stroke-width="1.5"/>
        <g transform="translate(115,48)">
          <polygon points="0,0 14,32 -14,32" fill="#c7d8e6" stroke="#18222c" stroke-width="1.5"/>
          <rect x="-11" y="32" width="22" height="36" fill="#d7e4ef" stroke="#18222c" stroke-width="1.5"/>
          <polygon points="-14,68 14,68 20,76 -20,76" fill="#f5b942"/>
        </g>
        <g transform="translate(245,38)">
          <polygon points="0,0 14,32 -14,32" fill="#8be8d0" stroke="#18222c" stroke-width="1.5"/>
          <rect x="-11" y="32" width="22" height="36" fill="#b4f2e1" stroke="#18222c" stroke-width="1.5"/>
          <polygon points="-14,68 14,68 20,76 -20,76" fill="#38d9f5"/>
          <text x="-30" y="-10" fill="#8be8d0" font-family="monospace" font-size="9">AUTO-02</text>
        </g>
        <text x="18" y="22" fill="#8be8d0" font-family="monospace" font-size="10" font-weight="bold">STAFF ROSTER: 2 (50% AUTONOMOUS)</text>
      </svg>
    `;
  }
  if (issue.tag === 'finale') {
    return `
      <svg viewBox="0 0 360 150" class="gazette-illo" aria-hidden="true">
        <rect width="360" height="150" fill="#132331"/>
        <circle cx="180" cy="112" r="56" fill="#1f536e" stroke="#7fe4b8" stroke-width="2"/>
        <path d="M135 56 A62 62 0 0 1 225 56" fill="none" stroke="#7fe4b8" stroke-width="4" stroke-linecap="round"/>
        <path d="M152 72 A38 38 0 0 1 208 72" fill="none" stroke="#7fe4b8" stroke-width="4" stroke-linecap="round"/>
        <path d="M167 86 A18 18 0 0 1 193 86" fill="none" stroke="#7fe4b8" stroke-width="4" stroke-linecap="round"/>
        <circle cx="180" cy="96" r="4.5" fill="#7fe4b8"/>
        <text x="18" y="24" fill="#7fe4b8" font-family="monospace" font-size="10" font-weight="bold">SIGNAL: 5/5 BARS · ORBITAL CORRIDORS CLEAR</text>
      </svg>
    `;
  }
  return `
    <svg viewBox="0 0 360 150" class="gazette-illo" aria-hidden="true">
      <rect width="360" height="150" fill="#17222c"/>
      <circle cx="180" cy="155" r="95" fill="#1c3c55" stroke="#6aa5c7" stroke-width="2"/>
      <ellipse cx="180" cy="155" rx="145" ry="122" fill="none" stroke="#7294ad" stroke-width="1" stroke-dasharray="4 4"/>
      <circle cx="120" cy="48" r="2.5" fill="#d9ecff"/>
      <circle cx="242" cy="42" r="2" fill="#f5d073"/>
      <circle cx="275" cy="76" r="1.8" fill="#d9ecff"/>
      <text x="16" y="22" fill="#b4cce0" font-family="monospace" font-size="10">ORBITAL TELEMETRY ARCHIVE PHOTO</text>
    </svg>
  `;
}

function renderNewspaperSheetHtml(issue: NewspaperIssue): string {
  const tagLabels: Record<NewspaperIssue['tag'], string> = {
    incident: 'SPECIAL BULLETIN',
    milestone: 'ORBITAL MILESTONE',
    mission: 'DAILY DISPATCH',
    museum: 'ARTS & ARTIFACTS',
    fleet: 'BUSINESS DESK',
    moon: 'DEEP SPACE EXCLUSIVE',
    finale: 'HISTORIC EXTRA',
  };
  const photoHtml = issue.snapshotDataUrl
    ? `
      <figure class="gazette-photo-frame">
        <img src="${issue.snapshotDataUrl}" alt="Telemetry snapshot from prior flight" />
        <figcaption>${escapeHtml(issue.snapshotCaption ?? 'Telemetry camera snapshot from previous launch.')}</figcaption>
      </figure>
    `
    : `
      <figure class="gazette-photo-frame">
        ${getEditorialIllustrationSvg(issue)}
        <figcaption>${escapeHtml(issue.snapshotCaption ?? 'Orbital Gazette Archive Illustration.')}</figcaption>
      </figure>
    `;

  const quoteHtml = issue.quoteText
    ? `
      <blockquote class="gazette-quote">
        <span class="gazette-speaker">${escapeHtml(issue.quoteSpeaker ?? 'GROUND CONTROL')}:</span>
        “${escapeHtml(issue.quoteText)}”
      </blockquote>
    `
    : '';

  return `
    <article class="gazette-paper">
      <header class="gazette-masthead">
        <div class="gazette-meta-bar">
          <span>EDITION #${issue.editionNumber} · ${escapeHtml(issue.dateLabel)}</span>
          <span>${tagLabels[issue.tag]}</span>
          <span>${issue.missionNumber > 0 ? `POST-MISSION #${issue.missionNumber}` : 'GROUND DESK EDITION'}</span>
        </div>
        <div class="gazette-title">THE ORBITAL GAZETTE</div>
        <div class="gazette-motto">"All the Debris That's Fit to De-Orbit"</div>
      </header>

      <h1 class="gazette-headline">${escapeHtml(issue.headline)}</h1>
      <p class="gazette-subhead">${escapeHtml(issue.subhead)}</p>

      <div class="gazette-columns">
        <div class="gazette-col-media">
          ${photoHtml}
        </div>
        <div class="gazette-col-copy">
          <p class="gazette-body">${escapeHtml(issue.body)}</p>
          ${quoteHtml}
        </div>
      </div>
    </article>
  `;
}

/**
 * Displays a single Orbital Gazette front page modal over the app.
 */
export function showNewspaperModal(
  host: HTMLElement,
  issue: NewspaperIssue,
  onClose: () => void,
  onOpenArchive?: () => void
): void {
  const overlay = document.createElement('div');
  overlay.className = 'gazette-overlay';
  overlay.innerHTML = `
    <div class="gazette-modal-wrap">
      ${renderNewspaperSheetHtml(issue)}
      <div class="gazette-actions">
        ${onOpenArchive ? `<button class="btn" id="gz-archive">Past Issues Archive</button>` : ''}
        <button class="btn success" id="gz-close">Toss on Desk &amp; Continue →</button>
      </div>
    </div>
  `;
  host.appendChild(overlay);
  sfx.playNewspaper();

  const cleanup = () => {
    overlay.remove();
  };
  overlay.querySelector('#gz-close')!.addEventListener('click', () => {
    cleanup();
    onClose();
  });
  overlay.querySelector('#gz-archive')?.addEventListener('click', () => {
    cleanup();
    onOpenArchive?.();
  });
}

/**
 * Displays the searchable/browsable Gazette Archive of every front page & flight snapshot earned.
 */
export function showGazetteArchiveModal(
  host: HTMLElement,
  issues: NewspaperIssue[],
  onClose: () => void,
  onReplayIntro: () => void
): void {
  const overlay = document.createElement('div');
  overlay.className = 'gazette-overlay';

  const ordered = issues.slice().reverse();
  let selectedId = ordered[0]?.id ?? '';

  const render = () => {
    const activeIssue = ordered.find((i) => i.id === selectedId) ?? ordered[0];
    const listHtml = ordered.length
      ? ordered
          .map(
            (i) => `
            <button class="gazette-archive-item ${i.id === activeIssue?.id ? 'active' : ''}" data-issue-id="${i.id}">
              <div class="mono" style="font-size:9.5px;color:var(--amber);">EDITION #${i.editionNumber} · ${i.missionNumber > 0 ? `MISSION #${i.missionNumber}` : 'INCIDENT'}</div>
              <div class="gazette-archive-hl">${escapeHtml(i.headline)}</div>
            </button>
          `
          )
          .join('')
      : `<div class="part-desc">No editions printed yet. Launch your first mission!</div>`;

    overlay.innerHTML = `
      <div class="gazette-archive-shell">
        <div class="gazette-archive-head">
          <div>
            <div class="mono" style="font-size:10.5px;color:var(--amber);letter-spacing:0.1em;">NEWSSTAND ARCHIVE · ${issues.length} EDITION${issues.length === 1 ? '' : 'S'}</div>
            <h2 style="font-size:17px;margin-top:2px;">The Orbital Gazette — Collected Clippings</h2>
          </div>
          <div class="btn-row">
            <button class="btn" id="gz-replay-intro">Replay Opening Incident</button>
            <button class="btn primary" id="gz-arch-close">Close</button>
          </div>
        </div>
        <div class="gazette-archive-body">
          <div class="gazette-archive-list">${listHtml}</div>
          <div class="gazette-archive-preview">
            ${activeIssue ? renderNewspaperSheetHtml(activeIssue) : '<div class="part-desc">Select an issue to read.</div>'}
          </div>
        </div>
      </div>
    `;

    overlay.querySelector('#gz-arch-close')!.addEventListener('click', () => {
      overlay.remove();
      onClose();
    });
    overlay.querySelector('#gz-replay-intro')!.addEventListener('click', () => {
      overlay.remove();
      onReplayIntro();
    });
    overlay.querySelectorAll('[data-issue-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedId = btn.getAttribute('data-issue-id')!;
        render();
      });
    });
  };

  host.appendChild(overlay);
  render();
}

/**
 * Opening Story Cutscene: "1. The Incident"
 * Live 60 fps canvas animation: control-room tracker -> steaming coffee mug tips onto keypad ->
 * electric short-circuit -> Kessler satellite collision cascade -> crowded map -> NO SIGNAL ->
 * Opening Orbital Gazette slams onto the desk featuring a live captured frame from the cascade!
 */
export function showIncidentIntroModal(
  host: HTMLElement,
  openingIssue: NewspaperIssue,
  onComplete: () => void
): void {
  const overlay = document.createElement('div');
  overlay.className = 'gazette-overlay cutscene-bg';
  host.appendChild(overlay);

  let animator: IncidentIntroAnimator | null = null;
  const finish = () => {
    animator?.destroy();
    animator = null;
    overlay.remove();
    onComplete();
  };

  overlay.innerHTML = `
    <div class="incident-stage cinema" id="inc-stage">
      <div class="incident-cinema-wrap" id="inc-cinema-wrap">
        <button class="btn incident-skip-btn" id="inc-skip">Skip Intro →</button>
        <canvas id="inc-canvas" class="incident-canvas"></canvas>
      </div>

      <div class="incident-paper-drop" id="inc-paper-drop" style="display:none;"></div>
    </div>
  `;

  const cinemaWrap = overlay.querySelector('#inc-cinema-wrap') as HTMLElement;
  const paperDropEl = overlay.querySelector('#inc-paper-drop') as HTMLElement;
  const canvas = overlay.querySelector('#inc-canvas') as HTMLCanvasElement;

  const showOpeningPaper = () => {
    animator?.destroy();
    animator = null;
    cinemaWrap.style.display = 'none';
    paperDropEl.innerHTML = `
      ${renderNewspaperSheetHtml(openingIssue)}
      <div class="gazette-actions">
        <button class="btn success" id="inc-start-btn" style="padding:10px 22px;font-size:13px;">
          Accept First Cleanup Contract →
        </button>
      </div>
    `;
    paperDropEl.style.display = 'flex';
    paperDropEl.querySelector('#inc-start-btn')!.addEventListener('click', finish);
    sfx.playNewspaper();
  };

  overlay.querySelector('#inc-skip')!.addEventListener('click', finish);

  animator = new IncidentIntroAnimator(canvas, {
    onCaptureCascadePhoto: (dataUrl) => {
      openingIssue.snapshotDataUrl = dataUrl;
      openingIssue.snapshotCaption =
        'Global orbital tracking console moments before worldwide connectivity ceased.';
    },
    onSequenceComplete: () => {
      showOpeningPaper();
    },
  });
}

/**
 * Victory Epilogue: "7. The Sky Is Mostly Clean"
 * Final Orbital Gazette front page → player folds & tosses paper →
 * knocks coffee mug onto controls → tracker flashes → GROUND CONTROL: "...Oh, for—" →
 * Cut to black with choice to Continue in Cleaned-Up World or Begin New Cycle!
 */
export function showVictoryFinaleModal(
  host: HTMLElement,
  victoryIssue: NewspaperIssue,
  onContinue: () => void,
  onNewCycle: () => void
): void {
  const overlay = document.createElement('div');
  overlay.className = 'gazette-overlay cutscene-bg';
  host.appendChild(overlay);

  const timers: number[] = [];
  const cleanup = () => {
    for (const id of timers) clearTimeout(id);
    overlay.remove();
  };

  overlay.innerHTML = `
    <div class="gazette-modal-wrap" id="fin-paper-stage">
      ${renderNewspaperSheetHtml(victoryIssue)}
      <div class="gazette-actions">
        <button class="btn success" id="fin-fold-btn" style="padding:10px 20px;font-size:13px;">
          Fold Paper &amp; Toss Onto Desk
        </button>
      </div>
    </div>

    <div class="incident-stage" id="fin-epilogue-stage" style="display:none;">
      <div class="incident-console" id="fin-console">
        <div class="incident-topbar">
          <span class="mono" style="color:#3ce396;">GLOBAL SATELLITE TRACKER · ALL BANDS CLEAR</span>
          <span class="badge green" id="fin-badge">SIGNAL 100% · WI-FI RESTORED</span>
        </div>
        <div class="incident-screen">
          <svg viewBox="0 0 640 280" class="incident-tracker-svg">
            <rect width="640" height="280" fill="#07111b"/>
            <circle cx="290" cy="140" r="46" fill="#0f283d" stroke="#3ce396" stroke-width="1.6"/>
            <circle cx="290" cy="140" r="82" fill="none" stroke="rgba(60,227,150,0.32)" stroke-width="1"/>
            <circle cx="290" cy="140" r="118" fill="none" stroke="rgba(60,227,150,0.24)" stroke-width="1"/>
            <g id="fin-sats">
              <circle cx="290" cy="58" r="4" fill="#3ce396"/>
              <circle cx="372" cy="140" r="4" fill="#3ce396"/>
              <circle cx="208" cy="140" r="4" fill="#3ce396"/>
              <circle cx="290" cy="222" r="4" fill="#3ce396"/>
            </g>
            <!-- Folded paper flying in from left -->
            <rect id="fin-paper-fly" x="-120" y="162" width="90" height="24" rx="3" fill="#efe7d5" stroke="#2d261e" stroke-width="2"/>
            <!-- Familiar Coffee Mug -->
            <g id="fin-mug" transform="translate(496, 152)">
              <rect x="0" y="0" width="42" height="50" rx="6" fill="#e5d7be" stroke="#302820" stroke-width="2.5"/>
              <path d="M42 12 C56 12 56 36 42 36" fill="none" stroke="#e5d7be" stroke-width="5"/>
              <path d="M42 12 C56 12 56 36 42 36" fill="none" stroke="#302820" stroke-width="2"/>
            </g>
            <path id="fin-spill" d="M482 204 C448 202 424 220 412 246 C446 262 504 256 526 238 Z" fill="#4c2a14" opacity="0"/>
          </svg>
          <div class="incident-alerts" id="fin-alerts"></div>
        </div>
        <div class="incident-caption mono" id="fin-caption">
          You fold the Orbital Gazette with quiet satisfaction and toss it onto the desk…
        </div>
      </div>

      <div class="finale-blackout" id="fin-blackout" style="display:none;">
        <div class="finale-quote">GROUND CONTROL: “…Oh, for—”</div>
        <div class="finale-sub">OPERATION COMPLETE · ALL ORBITAL CORRIDORS CERTIFIED CLEAN</div>
        <div class="btn-row" style="justify-content:center;margin-top:20px;">
          <button class="btn primary" id="fin-continue" style="padding:10px 18px;font-size:13px;">
            Continue in Cleaned-Up World
          </button>
          <button class="btn amber" id="fin-new-cycle" style="padding:10px 18px;font-size:13px;">
            Begin New Cycle (NG+ · Keep Tech &amp; Museum)
          </button>
        </div>
      </div>
    </div>
  `;

  sfx.playNewspaper();

  const paperStage = overlay.querySelector('#fin-paper-stage') as HTMLElement;
  const epiStage = overlay.querySelector('#fin-epilogue-stage') as HTMLElement;
  const consoleEl = overlay.querySelector('#fin-console') as HTMLElement;
  const blackoutEl = overlay.querySelector('#fin-blackout') as HTMLElement;
  const paperFly = overlay.querySelector('#fin-paper-fly') as SVGRectElement;
  const mug = overlay.querySelector('#fin-mug') as SVGGElement;
  const spill = overlay.querySelector('#fin-spill') as SVGPathElement;
  const badge = overlay.querySelector('#fin-badge')!;
  const alerts = overlay.querySelector('#fin-alerts')!;
  const caption = overlay.querySelector('#fin-caption')!;

  overlay.querySelector('#fin-fold-btn')!.addEventListener('click', () => {
    paperStage.style.display = 'none';
    epiStage.style.display = 'flex';

    // Toss paper -> knock mug onto controls!
    timers.push(
      window.setTimeout(() => {
        paperFly.setAttribute('x', '418');
        mug.setAttribute('transform', 'translate(476, 178) rotate(-82)');
        spill.setAttribute('opacity', '0.92');
        caption.textContent = 'The folded newspaper slides directly into the familiar coffee mug…';
        sfx.playAlertBeep();
      }, 850)
    );

    // Tracker flashes red!
    timers.push(
      window.setTimeout(() => {
        badge.textContent = '⚠ COLLISION ALERT · SAT-01';
        badge.className = 'badge red';
        overlay.querySelectorAll('#fin-sats circle').forEach((c) => c.setAttribute('fill', '#ff5c6c'));
        alerts.innerHTML = `<div class="inc-alert">⚠ THRUSTER OVERRIDE · TRAJECTORY CONFLICT</div>`;
        caption.textContent = 'The freshly cleaned tracker begins flashing.';
        sfx.playAlertBeep();
      }, 1900)
    );

    // Cut to black: GROUND CONTROL: "...Oh, for—"
    timers.push(
      window.setTimeout(() => {
        consoleEl.style.display = 'none';
        blackoutEl.style.display = 'flex';
      }, 3300)
    );
  });

  overlay.querySelector('#fin-continue')!.addEventListener('click', () => {
    cleanup();
    onContinue();
  });
  overlay.querySelector('#fin-new-cycle')!.addEventListener('click', () => {
    cleanup();
    onNewCycle();
  });
}
