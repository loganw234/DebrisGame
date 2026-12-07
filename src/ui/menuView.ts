import { getAccessibility, getColorblindPalette } from '../game/accessibility';
import { escapeHtml } from '../game/blueprintShare';
import { computePartConnections, PartConnectionSeam } from '../game/craftPhysics';
import {
  createBootstrapBlueprint,
  createStarterScoopBlueprint,
  PARTS,
} from '../game/parts';
import {
  drawPartConnectionSeam,
  drawSchematicPanel,
  drawSchematicTruss,
  getDebrisSvgMarkup,
  getPartSprite,
  UI_ICONS,
} from '../game/svgAssets';
import { CraftBlueprint, GameState } from '../game/types';

export interface MenuViewCallbacks {
  onContinueOrStart: () => void;
  onNewCampaign: () => void;
  onOpenSandbox?: () => void;
  onOpenSettings: () => void;
  onWatchIntro: () => void;
  onWatchTrailer?: () => void;
}

interface IdleDustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  kind: 'dust' | 'fleck' | 'bolt';
  twinklePhase: number;
}

interface IdleSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface IdleCruiser {
  blueprint: CraftBlueprint;
  seams: PartConnectionSeam[];
  isPlayerDesign: boolean;
  x: number;
  y: number;
  laneYFrac: number;
  speedPx: number;
  dir: 1 | -1; // +1 left-to-right, -1 right-to-left
  ppm: number; // scale pixels per meter
  bobPhase: number;
  pitchTilt: number; // radians offset for slight curved orbital flight
  dustSwept: number;
  embeddedSpecks: { lx: number; ly: number; color: string; size: number }[];
  collectorZones: { lx: number; ly: number; radius: number; isAerogel: boolean }[];
  hasMagnet: boolean;
  magnetLocal: { x: number; y: number } | null;
  tractorBeamTarget: { x: number; y: number; ttl: number } | null;
}

function createShowcaseHarvesterBlueprint(): CraftBlueprint {
  return {
    id: 'bp_menu_harvester',
    name: 'Aerogel Harvester Mk2',
    advancedStaging: false,
    isBootstrap: false,
    parts: [
      { uid: 'mh1', defId: 'pod_starter', x: 0, y: 2.1, rotation: 0, stage: 2 },
      { uid: 'mh2', defId: 'tank_small', x: 0, y: 0.25, rotation: 0, stage: 0 },
      { uid: 'mh3', defId: 'engine_ion', x: 0, y: -1.4, rotation: 0, stage: 0 },
      { uid: 'mh4', defId: 'cork_bumper', x: 0, y: 3.2, rotation: 0, stage: 1 },
      { uid: 'mh5', defId: 'magnet_coil', x: 1.0, y: 2.0, rotation: 0, stage: 1 },
      { uid: 'mh6', defId: 'chute_basic', x: -0.95, y: 2.05, rotation: Math.PI / 2, stage: 2 },
    ],
    trusses: [
      { uid: 'mht1', a: { x: -0.8, y: 0.9 }, b: { x: -2.4, y: 4.7 } },
      { uid: 'mht2', a: { x: 0.8, y: 0.9 }, b: { x: 2.4, y: 4.7 } },
    ],
    panels: [
      { uid: 'mhp1', a: { x: -1.2, y: 3.2 }, b: { x: -2.4, y: 4.7 }, material: 'aerogel', thickness: 0.26 },
      { uid: 'mhp2', a: { x: 1.2, y: 3.2 }, b: { x: 2.4, y: 4.7 }, material: 'aerogel', thickness: 0.26 },
    ],
  };
}

export class MenuView {
  private root: HTMLElement;
  private state: GameState;
  private callbacks: MenuViewCallbacks;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private rafId = 0;
  private lastTs = performance.now();
  private animSec = 0;
  private fleetPool: { blueprint: CraftBlueprint; isPlayerDesign: boolean }[] = [];
  private fleetCursor = 0;
  private cruisers: IdleCruiser[] = [];
  private dust: IdleDustParticle[] = [];
  private sparks: IdleSpark[] = [];
  private stars: { fx: number; fy: number; r: number; a: number; tw: number }[] = [];
  private totalIdleSwept = 0;
  private elTickerText: HTMLElement | null = null;
  private lastTickerUpdate = 0;
  private width = 1280;
  private height = 720;

  constructor(root: HTMLElement, state: GameState, callbacks: MenuViewCallbacks) {
    this.root = root;
    this.state = state;
    this.callbacks = callbacks;

    this.buildFleetPool();
    this.buildStars();
    this.renderShell();
    this.handleResize();
    this.seedDustAndCruisers();
    window.addEventListener('resize', this.handleResize);
    this.startLoop();
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
  }

  private buildFleetPool(): void {
    const seen = new Set<string>();
    const addBp = (bp: CraftBlueprint | undefined, isPlayerDesign: boolean) => {
      if (!bp || !Array.isArray(bp.parts) || bp.parts.length < 3) return;
      const key = `${bp.name}_${bp.parts.length}_${bp.panels.length}`;
      if (seen.has(key)) return;
      seen.add(key);
      this.fleetPool.push({
        blueprint: JSON.parse(JSON.stringify(bp)) as CraftBlueprint,
        isPlayerDesign,
      });
    };

    // Prioritize player's active craft & saved Hangar designs so they see their own contraptions sweeping!
    addBp(this.state.currentBlueprint, !this.state.currentBlueprint.isBootstrap);
    for (const saved of this.state.savedBlueprints ?? []) {
      addBp(saved, saved.id !== 'bp_bootstrap' && saved.id !== 'bp_scoop_mk1');
    }
    // Always include iconic default ships so the sky is lively even on a fresh save
    addBp(createStarterScoopBlueprint(), false);
    addBp(createBootstrapBlueprint(), false);
    addBp(createShowcaseHarvesterBlueprint(), false);
  }

  private buildStars(): void {
    this.stars = [];
    for (let i = 0; i < 150; i++) {
      this.stars.push({
        fx: Math.random(),
        fy: Math.random(),
        r: 0.6 + Math.random() * 1.45,
        a: 0.18 + Math.random() * 0.65,
        tw: Math.random() * Math.PI * 2,
      });
    }
  }

  private renderShell(): void {
    const s = this.state;
    const hasProgress = s.missionCount > 0 || Boolean(s.introSeen) || s.totalDebrisCleared > 0;
    const museumCount = s.recoveredCatalog.filter((r) => r.method === 'museum').length;
    const playerFleetNames = this.fleetPool
      .filter((f) => f.isPlayerDesign)
      .map((f) => f.blueprint.name);

    const statusStripHtml = hasProgress
      ? `
        <div class="menu-save-strip">
          <div class="menu-save-head">
            <span class="badge cyan">SAVED CAMPAIGN</span>
            <span class="mono muted" style="font-size:10px;">Mission #${s.missionCount} · ${escapeHtml(s.currentBlueprint.name)}</span>
          </div>
          <div class="menu-save-stats mono">
            <span class="val-green">$${Math.round(s.cash).toLocaleString()}</span>
            <span class="val-violet">${Math.round(s.research)} RP</span>
            <span class="val-cyan">${s.totalDebrisCleared} Cleared</span>
            <span class="val-amber">${museumCount} Exhibits</span>
          </div>
        </div>
      `
      : `
        <div class="menu-save-strip">
          <div class="menu-save-head">
            <span class="badge green">READY FOR LAUNCH</span>
            <span class="mono muted" style="font-size:10px;">Guided First Build + Free $0 Starter Rig</span>
          </div>
          <div class="part-desc" style="font-size:11px;margin:0;">
            Build contraptions from rocket parts, trusses &amp; cork scoops, sweep real orbital debris, and cure a coffee-induced Kessler cascade.
          </div>
        </div>
      `;

    this.root.innerHTML = `
      <div class="menu-screen">
        <canvas class="menu-bg-canvas" id="menu-bg-canvas"></canvas>

        <div class="menu-overlay">
          <section class="menu-card" aria-label="Main Menu">
            <div class="menu-corner tl"></div>
            <div class="menu-corner tr"></div>
            <div class="menu-corner bl"></div>
            <div class="menu-corner br"></div>

            <div class="menu-brand-row">
              <div class="menu-mark">DG</div>
              <div>
                <div class="menu-kicker mono">ORBITAL CLEANUP &amp; SALVAGE · v0.1</div>
                <h1 class="menu-title">DEBRISGAME</h1>
              </div>
            </div>

            <p class="menu-quote">
              “The important thing is that the debris comes down. Ideally with the spacecraft.”
            </p>

            ${statusStripHtml}

            <div class="menu-actions">
              <button class="btn success menu-primary-btn" id="menu-btn-play">
                ${UI_ICONS.launch}
                <span>${hasProgress ? 'CONTINUE CAMPAIGN' : 'START NEW CAMPAIGN'}</span>
              </button>

              ${
                this.callbacks.onOpenSandbox
                  ? `
                    <button class="btn violet menu-action-btn" id="menu-btn-sandbox" title="All 19 Techs unlocked, unlimited cash, live Kessler slider &amp; chaos spawner (separate from Campaign save)">
                      <span>🧪 SANDBOX / CHAOS MODE</span>
                    </button>
                  `
                  : ''
              }

              <button class="btn primary menu-action-btn" id="menu-btn-settings">
                ${UI_ICONS.settings}
                <span>SETTINGS &amp; ACCESSIBILITY</span>
              </button>

              <div class="menu-sub-actions">
                <button class="btn menu-action-btn" id="menu-btn-intro">
                  ${UI_ICONS.newspaper}
                  <span>Opening Incident</span>
                </button>
                ${
                  this.callbacks.onWatchTrailer
                    ? `
                      <button class="btn menu-action-btn" id="menu-btn-trailer">
                        <span>🎬 Watch Trailer</span>
                      </button>
                    `
                    : ''
                }
                ${
                  hasProgress
                    ? `
                      <button class="btn amber menu-action-btn" id="menu-btn-new">
                        <span>✦ New Campaign</span>
                      </button>
                    `
                    : ''
                }
              </div>
            </div>

            <div class="menu-footnote mono muted">
              <span>${playerFleetNames.length > 0 ? `Idle fleet featuring your Hangar (${escapeHtml(playerFleetNames.slice(0, 2).join(', '))})` : 'Idle fleet showcasing stock orbital sweepers'}</span>
            </div>
          </section>

          <div class="menu-live-ticker mono" id="menu-live-ticker">
            <span class="menu-ticker-dot"></span>
            <span id="menu-ticker-text">LIVE ORBITAL FEED · SWEEPING VLEO MICRO-DUST</span>
          </div>
        </div>
      </div>
    `;

    this.canvas = this.root.querySelector('#menu-bg-canvas') as HTMLCanvasElement;
    this.ctx = this.canvas.getContext('2d')!;
    this.elTickerText = this.root.querySelector('#menu-ticker-text');

    this.root.querySelector('#menu-btn-play')?.addEventListener('click', () => {
      this.callbacks.onContinueOrStart();
    });
    this.root.querySelector('#menu-btn-sandbox')?.addEventListener('click', () => {
      this.callbacks.onOpenSandbox?.();
    });
    this.root.querySelector('#menu-btn-settings')?.addEventListener('click', () => {
      this.callbacks.onOpenSettings();
    });
    this.root.querySelector('#menu-btn-intro')?.addEventListener('click', () => {
      this.callbacks.onWatchIntro();
    });
    this.root.querySelector('#menu-btn-trailer')?.addEventListener('click', () => {
      this.callbacks.onWatchTrailer?.();
    });
    this.root.querySelector('#menu-btn-new')?.addEventListener('click', () => {
      if (
        window.confirm(
          'Start a brand-new campaign from Mission #0? (Your Accessibility, Colorblind, UI Scale & Audio settings will be preserved!)'
        )
      ) {
        this.callbacks.onNewCampaign();
      }
    });
  }

  private handleResize = (): void => {
    const rect = this.root.getBoundingClientRect();
    this.width = Math.max(320, Math.round(rect.width || window.innerWidth));
    this.height = Math.max(320, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private makeCruiser(laneIdx: number, staggerFrac: number): IdleCruiser {
    const pick = this.fleetPool[this.fleetCursor % this.fleetPool.length];
    this.fleetCursor += 1;
    const bp = pick.blueprint;
    const seams = computePartConnections(bp.parts);

    const lanePresets = [
      { yFrac: 0.21, dir: 1 as const, speed: 62, ppm: 16.5 },
      { yFrac: 0.48, dir: 1 as const, speed: 78, ppm: 20.5 },
      { yFrac: 0.74, dir: 1 as const, speed: 52, ppm: 14.5 },
    ];
    const lane = lanePresets[laneIdx % lanePresets.length];

    const collectorZones: IdleCruiser['collectorZones'] = [];
    let magnetLocal: { x: number; y: number } | null = null;
    for (const p of bp.parts) {
      const def = PARTS[p.defId];
      if (!def) continue;
      if (def.captureMaterial === 'cork' || def.captureMaterial === 'aerogel') {
        collectorZones.push({
          lx: p.x,
          ly: p.y,
          radius: Math.max(def.width, def.height) * 0.68,
          isAerogel: def.captureMaterial === 'aerogel',
        });
      }
      if (def.toolType === 'magnet' || def.toolType === 'grapple') {
        magnetLocal = { x: p.x, y: p.y };
      }
    }
    for (const pan of bp.panels) {
      if (pan.material === 'cork' || pan.material === 'aerogel') {
        const mx = (pan.a.x + pan.b.x) * 0.5;
        const my = (pan.a.y + pan.b.y) * 0.5;
        const span = Math.hypot(pan.b.x - pan.a.x, pan.b.y - pan.a.y);
        collectorZones.push({
          lx: mx,
          ly: my,
          radius: Math.max(0.9, span * 0.56),
          isAerogel: pan.material === 'aerogel',
        });
      }
    }
    if (collectorZones.length === 0) {
      collectorZones.push({ lx: 0, ly: 2.2, radius: 1.8, isAerogel: false });
    }

    const startX = -160 + staggerFrac * (this.width + 320);
    return {
      blueprint: bp,
      seams,
      isPlayerDesign: pick.isPlayerDesign,
      x: startX,
      y: this.height * lane.yFrac,
      laneYFrac: lane.yFrac,
      speedPx: lane.speed + (Math.random() - 0.5) * 10,
      dir: lane.dir,
      ppm: lane.ppm,
      bobPhase: Math.random() * Math.PI * 2,
      pitchTilt: -0.04 + (Math.random() - 0.5) * 0.06,
      dustSwept: 0,
      embeddedSpecks: [],
      collectorZones,
      hasMagnet: Boolean(magnetLocal),
      magnetLocal,
      tractorBeamTarget: null,
    };
  }

  private spawnDustParticle(randomX: boolean): IdleDustParticle {
    const roll = Math.random();
    const kind: IdleDustParticle['kind'] = roll > 0.88 ? 'bolt' : roll > 0.62 ? 'fleck' : 'dust';
    return {
      x: randomX ? Math.random() * this.width : this.width + 20 + Math.random() * 160,
      y: this.height * (0.08 + Math.random() * 0.82),
      vx: -(16 + Math.random() * 28),
      vy: (Math.random() - 0.5) * 4.5,
      size: kind === 'bolt' ? 2.6 : kind === 'fleck' ? 1.9 : 1.35,
      color: kind === 'bolt' ? '#d8e6f4' : kind === 'fleck' ? '#ffe08a' : '#8ed9ff',
      alpha: 0.45 + Math.random() * 0.45,
      kind,
      twinklePhase: Math.random() * Math.PI * 2,
    };
  }

  private seedDustAndCruisers(): void {
    this.dust = [];
    for (let i = 0; i < 110; i++) {
      this.dust.push(this.spawnDustParticle(true));
    }
    this.cruisers = [
      this.makeCruiser(0, 0.25),
      this.makeCruiser(1, 0.68),
      this.makeCruiser(2, 0.48),
    ];
  }

  private startLoop(): void {
    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;
      this.update(rawDt);
      this.draw();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    const acc = getAccessibility(this.state);
    const motionScale = acc.reducedMotion ? 0.32 : 1.0;
    const stepDt = dt * motionScale;
    this.animSec += stepDt;

    // Drift orbital dust & flecks across screen
    for (let i = 0; i < this.dust.length; i++) {
      const p = this.dust[i];
      p.x += p.vx * stepDt;
      p.y += p.vy * stepDt;
      if (p.x < -30 || p.y < -30 || p.y > this.height + 30) {
        this.dust[i] = this.spawnDustParticle(false);
      }
    }

    // Advance cruising ships & physically sweep intersecting dust grains onto cork/aerogel pads!
    for (let ci = 0; ci < this.cruisers.length; ci++) {
      const ship = this.cruisers[ci];
      ship.x += ship.dir * ship.speedPx * stepDt;
      const baseY = this.height * ship.laneYFrac;
      // Gentle orbital curve across the horizon
      const normX = ship.x / Math.max(1, this.width) - 0.5;
      const arcOffset = normX * normX * 42;
      ship.y = baseY + arcOffset + Math.sin(this.animSec * 0.9 + ship.bobPhase) * (acc.reducedMotion ? 2 : 7);

      // Ship heading faces its travel direction (+X = nose pointing right -> canvas angle +PI/2)
      const curveSlope = 2 * normX * (42 / Math.max(1, this.width));
      const shipCanvasRot = (ship.dir > 0 ? Math.PI / 2 : -Math.PI / 2) + curveSlope * 1.4 + ship.pitchTilt;
      const cosR = Math.cos(shipCanvasRot);
      const sinR = Math.sin(shipCanvasRot);

      // Local craft meters (x right, y up) -> screen canvas offset (sx, sy)
      const localToScreen = (lx: number, ly: number) => {
        // In local craft render, we rotate(shipCanvasRot) then scale(ppm, -ppm)
        const sxLocal = lx * ship.ppm;
        const syLocal = -ly * ship.ppm;
        return {
          x: ship.x + sxLocal * cosR - syLocal * sinR,
          y: ship.y + sxLocal * sinR + syLocal * cosR,
        };
      };

      if (ship.tractorBeamTarget) {
        ship.tractorBeamTarget.ttl -= dt;
        if (ship.tractorBeamTarget.ttl <= 0) ship.tractorBeamTarget = null;
      }

      // Sweep dust particles contacting any cork/aerogel collector pad!
      for (let di = 0; di < this.dust.length; di++) {
        const d = this.dust[di];
        // Quick broadphase reject
        if (Math.abs(d.x - ship.x) > 130 || Math.abs(d.y - ship.y) > 130) continue;

        let caught = false;
        for (const zone of ship.collectorZones) {
          const zp = localToScreen(zone.lx, zone.ly);
          const hitR = zone.radius * ship.ppm + 7;
          if (Math.hypot(d.x - zp.x, d.y - zp.y) <= hitR) {
            caught = true;
            ship.dustSwept += 1;
            this.totalIdleSwept += 1;
            if (ship.embeddedSpecks.length < 34) {
              ship.embeddedSpecks.push({
                lx: zone.lx + (Math.random() - 0.5) * zone.radius * 0.95,
                ly: zone.ly + (Math.random() - 0.5) * zone.radius * 0.55,
                color: zone.isAerogel ? '#7ee8ff' : '#ffd88a',
                size: 0.08 + Math.random() * 0.06,
              });
            }
            // Crisp golden/cyan catch glint right on the cork pad
            if (!acc.reducedMotion) {
              for (let sp = 0; sp < 3; sp++) {
                this.sparks.push({
                  x: d.x,
                  y: d.y,
                  vx: ship.speedPx * 0.3 + (Math.random() - 0.5) * 44,
                  vy: (Math.random() - 0.5) * 44,
                  life: 0.35 + Math.random() * 0.2,
                  maxLife: 0.55,
                  color: zone.isAerogel ? '#6ce8ff' : '#ffd88a',
                  size: 1.9,
                });
              }
            }
            this.dust[di] = this.spawnDustParticle(false);
            break;
          }
        }

        // Occasional gentle cyan tractor pulse pulling passing bolts toward ships with Magnet/Harpoon
        if (!caught && ship.hasMagnet && ship.magnetLocal && d.kind === 'bolt') {
          const mp = localToScreen(ship.magnetLocal.x, ship.magnetLocal.y);
          const distM = Math.hypot(d.x - mp.x, d.y - mp.y);
          if (distM < 105 && distM > 14) {
            d.x += ((mp.x - d.x) / distM) * 42 * stepDt;
            d.y += ((mp.y - d.y) / distM) * 42 * stepDt;
            ship.tractorBeamTarget = { x: d.x, y: d.y, ttl: 0.14 };
          }
        }
      }

      // Subtle thruster exhaust particles
      if (!acc.reducedMotion && Math.random() < 0.45) {
        const tail = localToScreen(0, -3.5);
        const hasIon = ship.blueprint.parts.some((p) => p.defId === 'engine_ion');
        this.sparks.push({
          x: tail.x,
          y: tail.y,
          vx: -ship.dir * (38 + Math.random() * 24),
          vy: (Math.random() - 0.5) * 14,
          life: 0.28,
          maxLife: 0.28,
          color: hasIon ? '#7ce8ff' : '#f5b942',
          size: 2.1,
        });
      }

      // Wrap off-screen and cycle through the fleet roster
      if (ship.x > this.width + 210) {
        this.cruisers[ci] = this.makeCruiser(ci, 0);
        this.cruisers[ci].x = -170;
      }
    }

    // Update glint & exhaust sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      if (sp.life <= 0) this.sparks.splice(i, 1);
    }

    // Refresh bottom-right live ticker smoothly ~2x/sec
    if (this.elTickerText && this.animSec - this.lastTickerUpdate > 0.45) {
      this.lastTickerUpdate = this.animSec;
      const activeNames = [...new Set(this.cruisers.map((c) => c.blueprint.name))].slice(0, 3);
      this.elTickerText.textContent = `LIVE ORBITAL FEED · ${activeNames.join(' · ')} · ${this.totalIdleSwept} DUST GRAINS SWEPT`;
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const acc = getAccessibility(this.state);
    const pal = getColorblindPalette(acc.colorblindMode);

    // 1. Deep orbital space backdrop gradient
    const bg = ctx.createRadialGradient(w * 0.68, h * 1.15, 60, w * 0.55, h * 0.55, Math.max(w, h) * 1.1);
    bg.addColorStop(0, '#0f2842');
    bg.addColorStop(0.38, '#091727');
    bg.addColorStop(1, '#050b13');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 2. Subtle schematic blueprint coordinate grid
    ctx.strokeStyle = 'rgba(56, 217, 245, 0.045)';
    ctx.lineWidth = 1;
    const gridStep = 48;
    for (let gx = 0; gx < w; gx += gridStep) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = 0; gy < h; gy += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // 3. Twinkling starfield
    for (const st of this.stars) {
      const tw = acc.reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(this.animSec * 1.8 + st.tw);
      ctx.fillStyle = `rgba(218, 238, 255, ${(st.a * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.fx * w, st.fy * h, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Curved planet limb & luminous atmosphere horizon along the bottom-right
    const planetR = Math.max(w, h) * 1.12;
    const planetCX = w * 0.64;
    const planetCY = h + planetR * 0.84;

    // Atmospheric outer halo
    const atmoGrad = ctx.createRadialGradient(
      planetCX,
      planetCY,
      planetR * 0.985,
      planetCX,
      planetCY,
      planetR * 1.075
    );
    atmoGrad.addColorStop(0, 'rgba(56, 217, 245, 0.34)');
    atmoGrad.addColorStop(0.42, 'rgba(38, 152, 230, 0.14)');
    atmoGrad.addColorStop(1, 'rgba(10, 26, 46, 0)');
    ctx.fillStyle = atmoGrad;
    ctx.beginPath();
    ctx.arc(planetCX, planetCY, planetR * 1.075, 0, Math.PI * 2);
    ctx.fill();

    // Dashed orbital shell guide arcs arching across the sky
    ctx.save();
    ctx.setLineDash([6, 8]);
    ctx.lineWidth = 1;
    const shellOffsets = [1.13, 1.24, 1.37];
    shellOffsets.forEach((mul, idx) => {
      ctx.strokeStyle =
        idx === 0
          ? 'rgba(56, 217, 245, 0.16)'
          : idx === 1
            ? 'rgba(60, 227, 150, 0.12)'
            : 'rgba(245, 185, 66, 0.09)';
      ctx.beginPath();
      ctx.arc(planetCX, planetCY, planetR * mul, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.restore();

    // Solid dark-blue planet body with crisp horizon rim
    const surfGrad = ctx.createRadialGradient(
      planetCX - planetR * 0.18,
      planetCY - planetR * 0.92,
      40,
      planetCX,
      planetCY,
      planetR
    );
    surfGrad.addColorStop(0, '#16466d');
    surfGrad.addColorStop(0.45, '#0c2742');
    surfGrad.addColorStop(1, '#06111e');
    ctx.fillStyle = surfGrad;
    ctx.beginPath();
    ctx.arc(planetCX, planetCY, planetR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 228, 255, 0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 5. Drifting orbital dust grains, flecks & bolts
    for (const p of this.dust) {
      const shimmer = acc.reducedMotion ? 1 : 0.7 + 0.3 * Math.sin(this.animSec * 4.2 + p.twinklePhase);
      ctx.save();
      ctx.globalAlpha = p.alpha * shimmer;
      // Faint orbital motion streak
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.kind === 'bolt' ? 1.4 : 1;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.22, p.y - p.vy * 0.22);
      ctx.stroke();

      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 6. Cruising blueprinted ships (default & saved player designs!)
    for (const ship of this.cruisers) {
      const normX = ship.x / Math.max(1, w) - 0.5;
      const curveSlope = 2 * normX * (42 / Math.max(1, w));
      const shipCanvasRot = (ship.dir > 0 ? Math.PI / 2 : -Math.PI / 2) + curveSlope * 1.4 + ship.pitchTilt;
      const cosR = Math.cos(shipCanvasRot);
      const sinR = Math.sin(shipCanvasRot);
      const localToScreen = (lx: number, ly: number) => {
        const sxLocal = lx * ship.ppm;
        const syLocal = -ly * ship.ppm;
        return {
          x: ship.x + sxLocal * cosR - syLocal * sinR,
          y: ship.y + sxLocal * sinR + syLocal * cosR,
        };
      };

      // Subtle tractor beam shimmer if actively pulling a passing bolt
      if (ship.tractorBeamTarget && ship.magnetLocal) {
        const mp = localToScreen(ship.magnetLocal.x, ship.magnetLocal.y);
        ctx.save();
        ctx.strokeStyle = pal.cyan;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(mp.x, mp.y);
        ctx.lineTo(ship.tractorBeamTarget.x, ship.tractorBeamTarget.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(ship.x, ship.y);
      ctx.rotate(shipCanvasRot);
      ctx.scale(ship.ppm, -ship.ppm);

      // Engine thruster plumes behind active engines
      for (const part of ship.blueprint.parts) {
        const def = PARTS[part.defId];
        if (!def || !def.thrust) continue;
        const pulse = acc.reducedMotion ? 0.9 : 0.78 + 0.32 * Math.sin(this.animSec * 24 + ship.bobPhase);
        const flameLen = (1.1 + Math.min(1.6, def.thrust / 28000)) * pulse;
        const flameW = Math.max(0.28, def.width * 0.32);
        ctx.save();
        ctx.translate(part.x, part.y);
        ctx.rotate(part.rotation);
        ctx.fillStyle = def.id === 'engine_ion' ? 'rgba(110, 232, 255, 0.75)' : 'rgba(245, 185, 66, 0.78)';
        ctx.beginPath();
        ctx.moveTo(-flameW, -def.height * 0.48);
        ctx.lineTo(0, -def.height * 0.48 - flameLen);
        ctx.lineTo(flameW, -def.height * 0.48);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Trusses
      for (const t of ship.blueprint.trusses) {
        drawSchematicTruss(ctx, t.a.x, t.a.y, t.b.x, t.b.y);
      }

      // Custom Panels
      for (const p of ship.blueprint.panels) {
        drawSchematicPanel(ctx, p.a.x, p.a.y, p.b.x, p.b.y, p.thickness, p.material, 0);
      }

      // Modular SVG Parts
      for (const part of ship.blueprint.parts) {
        const def = PARTS[part.defId];
        if (!def) continue;
        ctx.save();
        ctx.translate(part.x, part.y);
        ctx.rotate(part.rotation);
        ctx.scale(1, -1);
        const spr = getPartSprite(def.id);
        if (spr) {
          ctx.drawImage(spr, -def.width * 0.5, -def.height * 0.5, def.width, def.height);
        }
        ctx.restore();
      }

      // Interstage connection seams
      for (const seam of ship.seams) {
        drawPartConnectionSeam(ctx, seam.x, seam.y, seam.angle, seam.spanWidth, seam.kind);
      }

      // Visually embedded golden/cyan dust flecks collected on this pass!
      for (const sp of ship.embeddedSpecks) {
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.lx, sp.ly, sp.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // Subtle schematic craft callout tag
      ctx.save();
      ctx.font = 'bold 10px "Cascadia Code", monospace';
      const label = `${ship.isPlayerDesign ? '★ ' : ''}${ship.blueprint.name.toUpperCase()} · ${ship.dustSwept} gr`;
      const lx = ship.x - 42;
      const ly = ship.y - 44;
      ctx.fillStyle = 'rgba(7, 15, 25, 0.72)';
      const tw = ctx.measureText(label).width + 10;
      ctx.fillRect(lx - 5, ly - 10, tw, 15);
      ctx.strokeStyle = ship.isPlayerDesign ? pal.warn : 'rgba(56, 217, 245, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx - 5, ly - 10, tw, 15);
      ctx.fillStyle = ship.isPlayerDesign ? pal.warn : pal.cyan;
      ctx.fillText(label, lx, ly + 1);
      ctx.restore();
    }

    // 7. Catch glint & exhaust sparks
    for (const sp of this.sparks) {
      const a = Math.max(0, sp.life / sp.maxLife);
      ctx.fillStyle = sp.color;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// Keep unused icon import clean if needed later
void getDebrisSvgMarkup;
