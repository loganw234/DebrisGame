import { sfx } from '../game/audio';

interface IntroSat {
  id: string;
  orbitR: number;
  angle: number;
  omega: number;
  color: string;
  rogue: boolean;
  rogueStartSec: number;
  rogueDr: number;
  rogueDomega: number;
  alive: boolean;
  trail: { x: number; y: number }[];
}

interface IntroDebris {
  r: number;
  angle: number;
  omega: number;
  dr: number;
  color: string;
  size: number;
  sparklePhase: number;
}

interface IntroShockwave {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  label: string;
}

interface CoffeeDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  landed: boolean;
}

interface ElectricArc {
  x: number;
  y: number;
  age: number;
  maxAge: number;
  pts: { x: number; y: number }[];
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  maxAge: number;
}

export interface IntroAnimatorCallbacks {
  onCaptureCascadePhoto: (dataUrl: string) => void;
  onSequenceComplete: () => void;
}

/**
 * 60 fps HTML5 Canvas animated opening sequence ("1. The Incident"):
 * Control-room orbital tracker console -> steaming coffee mug wobbles & tips onto the keypad ->
 * electric short-circuit -> satellites veer off orbit into a glittering Kessler cascade ->
 * crowded orbital map -> connection spinner gives up -> "NO SIGNAL".
 */
export class IncidentIntroAnimator {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: IntroAnimatorCallbacks;
  private rafId = 0;
  private lastTs = 0;
  private t = 0;
  private destroyed = false;

  // Logical canvas coordinate space (scaled crisply with DPR)
  private readonly W = 920;
  private readonly H = 520;
  private readonly CX = 556;
  private readonly CY = 234;
  private readonly EARTH_R = 50;

  private sats: IntroSat[] = [];
  private debris: IntroDebris[] = [];
  private shockwaves: IntroShockwave[] = [];
  private coffeeDrops: CoffeeDrop[] = [];
  private arcs: ElectricArc[] = [];
  private smoke: SmokePuff[] = [];
  private stars: { x: number; y: number; r: number; a: number; phase: number }[] = [];
  private logs: { t: number; text: string; tone: 'ok' | 'warn' | 'err' }[] = [];

  private shake = 0;
  private puddleRadius = 0;
  private satsOnline = 842;
  private nextCollisionIdx = 0;
  private firedZaps = new Set<number>();
  private firedSpillDrops = false;
  private capturedCascade = false;
  private firedDisconnectTone = false;
  private finishedSequence = false;

  private readonly collisionPlan = [
    { t: 3.95, angle: -0.75, r: 84, label: 'SAT-14 ✕ NET-09', lost: 148 },
    { t: 4.55, angle: 0.65, r: 108, label: 'GPS-07 ✕ RELAY-04', lost: 186 },
    { t: 5.10, angle: 2.35, r: 92, label: 'COM-11 ✕ MET-02', lost: 194 },
    { t: 5.60, angle: -2.15, r: 132, label: 'NAV-03 ✕ TEL-18', lost: 162 },
    { t: 6.10, angle: 1.55, r: 78, label: 'LEO-05 ✕ SYNC-08', lost: 104 },
    { t: 6.60, angle: -0.15, r: 118, label: 'KESSLER CASCADE', lost: 48 },
  ];

  private readonly scriptedLogs: { t: number; text: string; tone: 'ok' | 'warn' | 'err' }[] = [
    { t: 0.1, text: '08:41:02 SYS: TRACKER ONLINE', tone: 'ok' },
    { t: 0.5, text: '08:41:04 LINK: 842 SATS NOMINAL', tone: 'ok' },
    { t: 1.1, text: '08:41:07 PING: 14 ms · 5/5 BARS', tone: 'ok' },
    { t: 2.55, text: '08:41:11 > KEY_IN: ;;;;OVRD;;;', tone: 'warn' },
    { t: 2.85, text: '08:41:11 ERR: LIQUID ON BUS 02', tone: 'err' },
    { t: 3.15, text: '08:41:12 > EXEC: SHIFT_ALL MAX', tone: 'err' },
    { t: 3.45, text: '08:41:13 WARN: 7 SATS OFF-TRACK', tone: 'warn' },
    { t: 3.98, text: '08:41:14 ⚠ COLLISION SAT-14/09', tone: 'err' },
    { t: 4.58, text: '08:41:15 ⚠ COLLISION GPS-07/04', tone: 'err' },
    { t: 5.12, text: '08:41:16 ⚠ DEBRIS CLOUD +14,200', tone: 'err' },
    { t: 5.65, text: '08:41:17 ⚠ KESSLER CASCADE!!', tone: 'err' },
    { t: 6.20, text: '08:41:18 ⚠ +80,000 TRACKED OBJS', tone: 'err' },
    { t: 6.80, text: '08:41:19 ERR: UPLINK LOST (0%)', tone: 'err' },
    { t: 7.80, text: '08:41:21 RETRYING HANDSHAKE...', tone: 'warn' },
    { t: 9.55, text: '08:41:24 FAIL: NO SIGNAL', tone: 'err' },
  ];

  constructor(canvas: HTMLCanvasElement, callbacks: IntroAnimatorCallbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.callbacks = callbacks;
    this.initCanvasDpr();
    this.seedScene();
    this.lastTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
  }

  private initCanvasDpr(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.W * dpr);
    this.canvas.height = Math.round(this.H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private seedScene(): void {
    // Deep-space starfield inside tracker screen
    for (let i = 0; i < 85; i++) {
      this.stars.push({
        x: 282 + ((i * 197) % 586),
        y: 60 + ((i * 131) % 346),
        r: 0.7 + (i % 3) * 0.45,
        a: 0.18 + (i % 5) * 0.1,
        phase: i * 0.7,
      });
    }

    // 16 orbital satellites across 4 orbital rings
    const rings = [78, 102, 126, 150];
    const names = [
      'SAT-14', 'NET-09', 'GPS-07', 'RELAY-04', 'COM-11', 'MET-02', 'NAV-03', 'TEL-18',
      'LEO-05', 'SYNC-08', 'SKY-02', 'ARC-12', 'ORB-19', 'DAT-06', 'GEO-01', 'WEB-10',
    ];
    for (let i = 0; i < 16; i++) {
      const r = rings[i % rings.length];
      const baseOmega = (0.62 - (i % rings.length) * 0.1) * (i % 7 === 0 ? -1 : 1);
      const isRogue = i < 8;
      this.sats.push({
        id: names[i],
        orbitR: r,
        angle: (i / 16) * Math.PI * 2 + (i % 3) * 0.25,
        omega: baseOmega,
        color: '#3ce396',
        rogue: isRogue,
        rogueStartSec: 3.05 + (i % 4) * 0.18,
        rogueDr: (i % 2 === 0 ? -1 : 1) * (16 + (i % 3) * 7),
        rogueDomega: (i % 2 === 0 ? -1.4 : 1.1),
        alive: true,
        trail: [],
      });
    }
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;
    this.update(dt);
    this.draw();
    if (!this.destroyed) {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private update(dt: number): void {
    this.t += dt;

    // Decay monitor shake smoothly
    this.shake = Math.max(0, this.shake - dt * 16);

    // Append scripted terminal logs at exact timestamps
    for (const entry of this.scriptedLogs) {
      if (this.t >= entry.t && !this.logs.includes(entry)) {
        this.logs.push(entry);
      }
    }

    // Spawn ballistic coffee splash droplets as mug tips at t = 2.42s
    if (this.t >= 2.42 && !this.firedSpillDrops) {
      this.firedSpillDrops = true;
      for (let i = 0; i < 48; i++) {
        const spread = (i / 48) * 1.1;
        this.coffeeDrops.push({
          x: 804 - (i % 5) * 3,
          y: 388 + (i % 4) * 2,
          vx: -85 - spread * 145 - (i % 7) * 11,
          vy: -40 - (i % 6) * 18,
          r: 2.2 + (i % 4) * 1.1,
          landed: false,
        });
      }
    }

    // Update coffee droplets & puddle growth
    if (this.t >= 2.52) {
      const targetPuddle = Math.min(1, (this.t - 2.52) / 1.4);
      this.puddleRadius += (targetPuddle - this.puddleRadius) * Math.min(1, dt * 3.8);
    }
    for (const d of this.coffeeDrops) {
      if (d.landed) continue;
      d.vy += 420 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.y >= 446 + ((d.x * 0.13) % 18)) {
        d.landed = true;
      }
    }

    // Electric short-circuit arcs & smoke puffs crackling off the wet keypad!
    const zapTimes = [2.72, 3.12, 3.55, 4.18, 4.85];
    zapTimes.forEach((zt, idx) => {
      if (this.t >= zt && !this.firedZaps.has(idx)) {
        this.firedZaps.add(idx);
        sfx.playElectricZap();
        this.shake = Math.max(this.shake, 3.2);
        const kx = 678 + (idx % 3) * 32;
        const ky = 442 + (idx % 2) * 14;
        for (let b = 0; b < 3; b++) {
          const pts: { x: number; y: number }[] = [{ x: kx, y: ky }];
          let cx = kx;
          let cy = ky;
          for (let s = 0; s < 5; s++) {
            cx += (Math.random() - 0.5) * 34;
            cy -= 6 + Math.random() * 14;
            pts.push({ x: cx, y: cy });
          }
          this.arcs.push({ x: kx, y: ky, age: 0, maxAge: 0.24, pts });
        }
        for (let s = 0; s < 4; s++) {
          this.smoke.push({
            x: kx + (Math.random() - 0.5) * 16,
            y: ky - 4,
            vx: (Math.random() - 0.5) * 14,
            vy: -22 - Math.random() * 18,
            r: 5 + Math.random() * 4,
            age: 0,
            maxAge: 1.5,
          });
        }
      }
    });

    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i].age += dt;
      if (this.arcs[i].age >= this.arcs[i].maxAge) this.arcs.splice(i, 1);
    }
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const sm = this.smoke[i];
      sm.age += dt;
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      sm.r += dt * 7;
      if (sm.age >= sm.maxAge) this.smoke.splice(i, 1);
    }

    // Update orbital satellites
    for (const sat of this.sats) {
      if (!sat.alive) continue;
      if (sat.rogue && this.t >= sat.rogueStartSec) {
        sat.orbitR = Math.max(66, Math.min(162, sat.orbitR + sat.rogueDr * dt));
        sat.omega += (sat.rogueDomega - sat.omega) * Math.min(1, dt * 1.4);
        sat.color = '#ff7b54';
      }
      sat.angle += sat.omega * dt;
      const sx = this.CX + Math.cos(sat.angle) * sat.orbitR;
      const sy = this.CY + Math.sin(sat.angle) * sat.orbitR;
      sat.trail.push({ x: sx, y: sy });
      if (sat.trail.length > 16) sat.trail.shift();
    }

    // Trigger choreographed chain-reaction mid-orbit collisions!
    while (
      this.nextCollisionIdx < this.collisionPlan.length &&
      this.t >= this.collisionPlan[this.nextCollisionIdx].t
    ) {
      const col = this.collisionPlan[this.nextCollisionIdx];
      this.nextCollisionIdx += 1;
      const ix = this.CX + Math.cos(col.angle) * col.r;
      const iy = this.CY + Math.sin(col.angle) * col.r;
      this.shockwaves.push({ x: ix, y: iy, age: 0, maxAge: 1.35, label: col.label });
      this.shake = Math.min(10, this.shake + 5.8);
      this.satsOnline = Math.max(0, this.satsOnline - col.lost);
      if (this.nextCollisionIdx % 2 === 1) sfx.playAlertBeep();
      else sfx.playMetalClank(true);

      // Kill 2 satellites per hit and burst into glittering orbital debris!
      let killed = 0;
      for (const s of this.sats) {
        if (s.alive && killed < 2) {
          s.alive = false;
          killed++;
        }
      }
      const palette = ['#ff5c6c', '#f5b942', '#c8b2ff', '#38d9f5', '#ffffff'];
      for (let k = 0; k < 38; k++) {
        const spreadA = col.angle + (Math.random() - 0.5) * 0.45;
        const spreadR = Math.max(66, Math.min(164, col.r + (Math.random() - 0.5) * 34));
        const dir = Math.random() < 0.3 ? -1 : 1;
        this.debris.push({
          r: spreadR,
          angle: spreadA,
          omega: dir * (0.32 + Math.random() * 0.85),
          dr: (Math.random() - 0.5) * 9,
          color: palette[k % palette.length],
          size: 1.1 + Math.random() * 1.9,
          sparklePhase: Math.random() * Math.PI * 2,
        });
      }
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].age += dt;
      if (this.shockwaves[i].age >= this.shockwaves[i].maxAge) this.shockwaves.splice(i, 1);
    }

    // Swirl glittering orbital Kessler cloud around Earth!
    for (const d of this.debris) {
      d.angle += d.omega * dt;
      d.r = Math.max(65, Math.min(166, d.r + d.dr * dt));
      d.dr *= Math.pow(0.45, dt);
    }

    // Capture a live snapshot of the crowded orbital cascade right before the NO SIGNAL dialog covers it!
    if (this.t >= 7.55 && !this.capturedCascade) {
      this.capturedCascade = true;
      this.captureTrackerSnapshot();
    }

    // Disconnect sad tone right as spinner fails -> NO SIGNAL
    if (this.t >= 9.45 && !this.firedDisconnectTone) {
      this.firedDisconnectTone = true;
      sfx.playDisconnectTone();
    }

    // Transition smoothly to The Orbital Gazette front page slamming onto the desk!
    if (this.t >= 11.4 && !this.finishedSequence) {
      this.finishedSequence = true;
      this.callbacks.onSequenceComplete();
    }
  }

  private captureTrackerSnapshot(): void {
    try {
      const dpr = this.canvas.width / this.W;
      const out = document.createElement('canvas');
      out.width = 480;
      out.height = 270;
      const octx = out.getContext('2d');
      if (!octx) return;
      // Crop crisply onto the glowing circular orbital map (centered on Earth & Kessler rings)
      const cropW = 540;
      const cropH = Math.round((cropW * 270) / 480);
      const sx = (this.CX - cropW * 0.5) * dpr;
      const sy = (this.CY - cropH * 0.5) * dpr;
      octx.fillStyle = '#07111b';
      octx.fillRect(0, 0, 480, 270);
      octx.drawImage(this.canvas, sx, sy, cropW * dpr, cropH * dpr, 0, 0, 480, 270);
      this.callbacks.onCaptureCascadePhoto(out.toDataURL('image/jpeg', 0.8));
    } catch {
      // ignore
    }
  }

  private draw(): void {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;

    ctx.clearRect(0, 0, W, H);

    const isAlarm = this.t >= 3.2 && this.t < 7.6;
    const isShort = this.t >= 2.6 && this.t < 4.5;
    const alarmPulse = isAlarm ? 0.5 + 0.5 * Math.sin(this.t * 14) : 0;

    // 1. Atmospheric control-room dark wall & desk surface
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#050a11');
    bgGrad.addColorStop(0.76, '#0a131f');
    bgGrad.addColorStop(0.77, '#18222e');
    bgGrad.addColorStop(1, '#101720');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Ambient screen glow spilling onto the desk surface (cyan -> flickering red during cascade!)
    const deskGlow = ctx.createRadialGradient(W * 0.5, 420, 40, W * 0.5, 430, 480);
    if (isAlarm) {
      deskGlow.addColorStop(0, `rgba(255, 76, 92, ${0.12 + alarmPulse * 0.14})`);
    } else if (isShort) {
      deskGlow.addColorStop(0, 'rgba(245, 185, 66, 0.15)');
    } else {
      deskGlow.addColorStop(0, 'rgba(56, 217, 245, 0.12)');
    }
    deskGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = deskGlow;
    ctx.fillRect(0, 380, W, 140);

    // Apply subtle impact camera shake only to the monitor & console
    const shX = this.shake > 0.1 ? Math.sin(this.t * 68) * this.shake : 0;
    const shY = this.shake > 0.1 ? Math.cos(this.t * 59) * this.shake * 0.7 : 0;

    ctx.save();
    ctx.translate(shX, shY);

    // 2. Aerospace Monitor Housing & Bezel
    this.drawMonitorHousing(ctx, isAlarm, alarmPulse);

    // 3. Clipped Monitor Glass Screen (x: 42..878, y: 54..414)
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(42, 54, 836, 360, 6);
    ctx.clip();

    // Screen deep-space background
    const scrGrad = ctx.createRadialGradient(this.CX, this.CY, 30, this.CX, this.CY, 320);
    scrGrad.addColorStop(0, '#0d1f33');
    scrGrad.addColorStop(0.65, '#07111d');
    scrGrad.addColorStop(1, '#040911');
    ctx.fillStyle = scrGrad;
    ctx.fillRect(42, 54, 836, 360);

    // Twinkling stars
    for (const st of this.stars) {
      const tw = 0.65 + 0.35 * Math.sin(this.t * 2.2 + st.phase);
      ctx.fillStyle = `rgba(206, 232, 255, ${(st.a * tw).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle left terminal divider & log feed
    this.drawTerminalSidebar(ctx, isAlarm, alarmPulse);

    // Main Orbital Radar & Earth
    this.drawOrbitalTracker(ctx, isAlarm, alarmPulse);

    // Connecting / NO SIGNAL modal overlay over the crowded map (t >= 7.7s)
    if (this.t >= 7.7) {
      this.drawConnectionOverlay(ctx);
    }

    // Subtle CRT scanlines + glass edge sheen
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let y = 54; y < 414; y += 4) {
      ctx.fillRect(42, y, 836, 1);
    }
    const sheen = ctx.createLinearGradient(42, 54, 240, 260);
    sheen.addColorStop(0, 'rgba(180, 230, 255, 0.055)');
    sheen.addColorStop(1, 'rgba(180, 230, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(42, 54, 836, 360);

    ctx.restore(); // end screen clip

    // 4. Foreground Control-Room Keypad, Coffee Puddle, Electric Sparks & Animated Steaming Mug!
    this.drawForegroundConsoleAndMug(ctx);

    ctx.restore(); // end shake

    // 5. Subtle cinematic timeline progress strip along very bottom
    const prog = Math.min(1, this.t / 11.4);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(0, H - 3, W, 3);
    ctx.fillStyle = isAlarm ? '#ff5c6c' : '#38d9f5';
    ctx.fillRect(0, H - 3, W * prog, 3);
  }

  private drawMonitorHousing(ctx: CanvasRenderingContext2D, isAlarm: boolean, alarmPulse: number): void {
    // Outer monitor chassis
    ctx.fillStyle = '#15202d';
    ctx.strokeStyle = isAlarm ? `rgba(255, 92, 108, ${0.45 + alarmPulse * 0.45})` : '#2b4764';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(26, 16, 868, 416, 12);
    ctx.fill();
    ctx.stroke();

    // Inner recessed bezel frame
    ctx.strokeStyle = '#09111a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(41, 53, 838, 362, 7);
    ctx.stroke();

    // Monitor header status strip
    ctx.font = 'bold 11px "Cascadia Code", monospace';
    ctx.fillStyle = '#7ea8cc';
    ctx.fillText('GLOBAL SATELLITE NETWORK TRACKER · OPS DESK 04', 46, 39);

    // Live satellite counter & ping
    const pingText =
      this.t < 3.4
        ? 'PING: 14 ms'
        : this.t < 5.5
          ? `PING: ${Math.round(180 + (this.t - 3.4) * 1900)} ms`
          : 'PING: TIMEOUT';
    ctx.fillStyle = this.satsOnline > 600 ? '#3ce396' : this.satsOnline > 0 ? '#f5b942' : '#ff5c6c';
    ctx.textAlign = 'right';
    ctx.fillText(`SATS ONLINE: ${this.satsOnline} / 842   ·   ${pingText}`, 796, 39);
    ctx.textAlign = 'left';

    // Three physical bezel LED indicators
    const leds = [
      { x: 822, col: this.t < 2.7 ? '#3ce396' : '#324452' },
      { x: 840, col: this.t >= 2.7 && this.t < 7.7 ? '#f5b942' : '#324452' },
      { x: 858, col: this.t >= 3.4 ? (Math.sin(this.t * 16) > 0 || this.t >= 7.7 ? '#ff5c6c' : '#581b24') : '#324452' },
    ];
    for (const led of leds) {
      ctx.fillStyle = led.col;
      ctx.beginPath();
      ctx.arc(led.x, 35, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawTerminalSidebar(ctx: CanvasRenderingContext2D, isAlarm: boolean, alarmPulse: number): void {
    ctx.fillStyle = 'rgba(7, 15, 24, 0.88)';
    ctx.fillRect(42, 54, 224, 360);
    ctx.strokeStyle = 'rgba(56, 217, 245, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(266, 54);
    ctx.lineTo(266, 414);
    ctx.stroke();

    // Terminal header bar
    ctx.fillStyle = isAlarm ? `rgba(255, 92, 108, ${0.18 + alarmPulse * 0.16})` : 'rgba(56, 217, 245, 0.1)';
    ctx.fillRect(42, 54, 224, 24);
    ctx.font = 'bold 10px "Cascadia Code", monospace';
    ctx.fillStyle = isAlarm ? '#ff8b96' : '#38d9f5';
    ctx.fillText(isAlarm ? '⚠ CASCADE EVENT LOG' : 'TELEMETRY STREAM', 52, 70);

    // Live scrolling log lines
    const visible = this.logs.slice(-13);
    ctx.font = '10px "Cascadia Code", monospace';
    visible.forEach((entry, idx) => {
      const y = 96 + idx * 21;
      ctx.fillStyle =
        entry.tone === 'err' ? '#ff7482' : entry.tone === 'warn' ? '#f5c762' : '#7ae7b7';
      ctx.fillText(entry.text, 52, y);
    });

    // Signal strength bar meter at bottom of sidebar
    ctx.strokeStyle = 'rgba(56, 217, 245, 0.2)';
    ctx.strokeRect(52, 374, 204, 28);
    ctx.font = 'bold 9.5px "Cascadia Code", monospace';
    ctx.fillStyle = '#7ea8cc';
    ctx.fillText('NETWORK', 60, 391);

    const bars = this.satsOnline > 700 ? 5 : this.satsOnline > 450 ? 3 : this.satsOnline > 150 ? 2 : this.satsOnline > 0 ? 1 : 0;
    for (let b = 0; b < 5; b++) {
      const bh = 5 + b * 3;
      ctx.fillStyle = b < bars ? (bars >= 4 ? '#3ce396' : bars >= 2 ? '#f5b942' : '#ff5c6c') : 'rgba(127,157,184,0.2)';
      ctx.fillRect(190 + b * 11, 396 - bh, 7, bh);
    }
  }

  private drawOrbitalTracker(ctx: CanvasRenderingContext2D, isAlarm: boolean, alarmPulse: number): void {
    const cx = this.CX;
    const cy = this.CY;

    // Rotating radar sweep beam wedge
    const sweepAngle = (this.t * 0.95) % (Math.PI * 2);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sweepAngle);
    const swGrad = ctx.createLinearGradient(0, 0, 165, -45);
    swGrad.addColorStop(0, isAlarm ? 'rgba(255, 92, 108, 0.18)' : 'rgba(56, 217, 245, 0.14)');
    swGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = swGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 166, -0.45, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = isAlarm ? 'rgba(255, 92, 108, 0.55)' : 'rgba(56, 217, 245, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(166, 0);
    ctx.stroke();
    ctx.restore();

    // Subtle polar crosshair axes
    ctx.strokeStyle = 'rgba(56, 217, 245, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 176, cy);
    ctx.lineTo(cx + 176, cy);
    ctx.moveTo(cx, cy - 170);
    ctx.lineTo(cx, cy + 170);
    ctx.stroke();

    // Orbital rings (VLEO, LEO, SSO-X, MEO)
    const ringMeta = [
      { r: 78, col: '#38d9f5', code: 'VLEO' },
      { r: 102, col: '#4ea8ff', code: 'LEO' },
      { r: 126, col: '#f5b942', code: 'SSO-X' },
      { r: 150, col: '#c48eff', code: 'MEO' },
    ];
    for (const rm of ringMeta) {
      ctx.beginPath();
      ctx.arc(cx, cy, rm.r, 0, Math.PI * 2);
      ctx.strokeStyle = rm.col;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([4, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.55;
      ctx.font = '9px "Cascadia Code", monospace';
      ctx.fillStyle = rm.col;
      ctx.fillText(rm.code, cx + 4, cy - rm.r + 3);
    }
    ctx.globalAlpha = 1;

    // Atmosphere glow around Earth
    const atmo = ctx.createRadialGradient(cx, cy, this.EARTH_R * 0.85, cx, cy, this.EARTH_R + 15);
    atmo.addColorStop(0, 'rgba(56, 217, 245, 0.34)');
    atmo.addColorStop(1, 'rgba(56, 217, 245, 0)');
    ctx.fillStyle = atmo;
    ctx.beginPath();
    ctx.arc(cx, cy, this.EARTH_R + 15, 0, Math.PI * 2);
    ctx.fill();

    // Stylized Earth disc with subtle rotating landmasses
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, this.EARTH_R, 0, Math.PI * 2);
    ctx.clip();
    const ocean = ctx.createRadialGradient(cx - 16, cy - 16, 6, cx, cy, this.EARTH_R);
    ocean.addColorStop(0, '#1c5d87');
    ocean.addColorStop(0.7, '#103552');
    ocean.addColorStop(1, '#091f33');
    ctx.fillStyle = ocean;
    ctx.fillRect(cx - this.EARTH_R, cy - this.EARTH_R, this.EARTH_R * 2, this.EARTH_R * 2);

    // Subtle landmass shapes rotating slowly
    const rot = this.t * 0.04;
    ctx.fillStyle = 'rgba(68, 158, 114, 0.52)';
    const patches = [
      { a: rot + 0.4, d: 18, rx: 19, ry: 11, tilt: 0.3 },
      { a: rot + 2.4, d: 22, rx: 22, ry: 13, tilt: -0.4 },
      { a: rot + 4.3, d: 16, rx: 16, ry: 9, tilt: 0.5 },
    ];
    for (const p of patches) {
      ctx.save();
      ctx.translate(cx + Math.cos(p.a) * p.d, cy + Math.sin(p.a) * p.d);
      ctx.rotate(p.tilt);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(104, 216, 248, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, this.EARTH_R, 0, Math.PI * 2);
    ctx.stroke();

    // Swirling Kessler debris cloud (sparkles & tiny speed-streaks!)
    for (const d of this.debris) {
      const dx = cx + Math.cos(d.angle) * d.r;
      const dy = cy + Math.sin(d.angle) * d.r;
      const tx = -Math.sin(d.angle) * Math.sign(d.omega);
      const ty = Math.cos(d.angle) * Math.sign(d.omega);
      const streak = Math.min(12, Math.abs(d.omega) * 10);
      const spark = 0.55 + 0.45 * Math.sin(this.t * 8 + d.sparklePhase);

      ctx.strokeStyle = d.color;
      ctx.globalAlpha = 0.35 * spark;
      ctx.lineWidth = Math.max(0.9, d.size * 0.7);
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(dx - tx * streak, dy - ty * streak);
      ctx.stroke();

      ctx.fillStyle = d.color;
      ctx.globalAlpha = 0.55 + 0.45 * spark;
      ctx.beginPath();
      ctx.arc(dx, dy, d.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Live orbital satellites with solar wings & uplink beams
    for (const sat of this.sats) {
      if (!sat.alive) continue;
      const sx = cx + Math.cos(sat.angle) * sat.orbitR;
      const sy = cy + Math.sin(sat.angle) * sat.orbitR;

      // Motion trail
      if (sat.trail.length > 2) {
        ctx.strokeStyle = sat.rogue && this.t >= sat.rogueStartSec ? 'rgba(255, 110, 82, 0.5)' : 'rgba(60, 227, 150, 0.28)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let i = 0; i < sat.trail.length; i++) {
          const pt = sat.trail[i];
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      // Faint green uplink beam during nominal operations
      if (this.t < 3.15 && Math.sin(this.t * 3 + sat.angle) > 0.35) {
        ctx.strokeStyle = 'rgba(60, 227, 150, 0.16)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(cx + Math.cos(sat.angle) * this.EARTH_R, cy + Math.sin(sat.angle) * this.EARTH_R);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Satellite icon (tiny bus + twin solar panels)
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(sat.angle + Math.PI * 0.5);
      // Thruster misfire flare when rogue!
      if (sat.rogue && this.t >= sat.rogueStartSec) {
        ctx.fillStyle = '#ff9838';
        ctx.beginPath();
        ctx.moveTo(-2.5, 3);
        ctx.lineTo(0, 11 + Math.sin(this.t * 45) * 3);
        ctx.lineTo(2.5, 3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = '#38d9f5';
      ctx.fillRect(-7, -1.3, 4.5, 2.6);
      ctx.fillRect(2.5, -1.3, 4.5, 2.6);
      ctx.fillStyle = sat.color;
      ctx.fillRect(-2.2, -2.6, 4.4, 5.2);
      ctx.restore();
    }

    // Expanding mid-orbit collision shockwaves & pinned alert callouts
    for (const sw of this.shockwaves) {
      const p = sw.age / sw.maxAge;
      const alpha = Math.max(0, 1 - p);
      // Initial white-gold blast flash
      if (p < 0.22) {
        const fAlpha = (1 - p / 0.22) * 0.9;
        const flash = ctx.createRadialGradient(sw.x, sw.y, 1, sw.x, sw.y, 28);
        flash.addColorStop(0, `rgba(255, 250, 210, ${fAlpha})`);
        flash.addColorStop(0.5, `rgba(255, 108, 72, ${fAlpha * 0.6})`);
        flash.addColorStop(1, 'rgba(255, 92, 108, 0)');
        ctx.fillStyle = flash;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, 28, 0, Math.PI * 2);
        ctx.fill();
      }
      // Expanding crimson radar ring
      ctx.strokeStyle = `rgba(255, 92, 108, ${alpha})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, 6 + p * 44, 0, Math.PI * 2);
      ctx.stroke();

      // Callout badge
      ctx.save();
      ctx.globalAlpha = Math.min(1, alpha * 1.4);
      const bx = sw.x > cx ? sw.x + 14 : sw.x - 134;
      const by = sw.y - 24;
      ctx.fillStyle = 'rgba(42, 11, 16, 0.92)';
      ctx.strokeStyle = '#ff5c6c';
      ctx.lineWidth = 1.2;
      ctx.fillRect(bx, by, 122, 18);
      ctx.strokeRect(bx, by, 122, 18);
      ctx.font = 'bold 9.5px "Cascadia Code", monospace';
      ctx.fillStyle = '#ffb5be';
      ctx.fillText(`✕ ${sw.label}`, bx + 5, by + 12.5);
      ctx.restore();
    }

    // Emergency crimson vignette border on tracker during cascade
    if (isAlarm) {
      ctx.strokeStyle = `rgba(255, 76, 92, ${0.22 + alarmPulse * 0.35})`;
      ctx.lineWidth = 8;
      ctx.strokeRect(270, 58, 604, 352);
    }
  }

  private drawConnectionOverlay(ctx: CanvasRenderingContext2D): void {
    const fade = Math.min(1, (this.t - 7.7) / 0.45);
    const failed = this.t >= 9.45;
    const cx = this.CX;
    const cy = this.CY;

    ctx.save();
    ctx.globalAlpha = fade;

    // Subtle dark glass backdrop over the crowded orbital map (map still visible swirling behind!)
    ctx.fillStyle = 'rgba(5, 11, 19, 0.72)';
    ctx.fillRect(267, 54, 611, 360);

    // Centered crisp modal card
    const bw = 370;
    const bh = 164;
    const bx = cx - bw * 0.5;
    const by = cy - bh * 0.5;
    ctx.fillStyle = 'rgba(10, 20, 33, 0.96)';
    ctx.strokeStyle = failed ? '#ff5c6c' : '#38d9f5';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    // Spinner or crimson X icon
    const iy = by + 48;
    if (!failed) {
      ctx.strokeStyle = 'rgba(56, 217, 245, 0.22)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, iy, 18, 0, Math.PI * 2);
      ctx.stroke();

      const a = this.t * 5.2;
      ctx.strokeStyle = '#38d9f5';
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, iy, 18, a, a + 1.8);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = 'bold 14px "Cascadia Code", monospace';
      ctx.fillStyle = '#e4f1fc';
      ctx.fillText('RECONNECTING TO SATELLITES…', cx, by + 98);

      // Jittery stalled progress bar
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(cx - 110, by + 114, 220, 7);
      const stallPct = 0.08 + Math.sin(this.t * 11) * 0.015;
      ctx.fillStyle = '#38d9f5';
      ctx.fillRect(cx - 110, by + 114, 220 * stallPct, 7);

      ctx.font = '10.5px "Cascadia Code", monospace';
      ctx.fillStyle = '#7ea8cc';
      ctx.fillText('Attempting orbital handshake (0/842 responding)…', cx, by + 140);
    } else {
      ctx.strokeStyle = '#ff5c6c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, iy, 20, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 8, iy - 8);
      ctx.lineTo(cx + 8, iy + 8);
      ctx.moveTo(cx + 8, iy - 8);
      ctx.lineTo(cx - 8, iy + 8);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = '900 22px "Cascadia Code", monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('NO SIGNAL', cx, by + 104);

      ctx.font = '12px "Cascadia Code", monospace';
      ctx.fillStyle = '#b4cee4';
      ctx.fillText('Please check your satellites and try again.', cx, by + 132);
    }

    ctx.textAlign = 'left';
    ctx.restore();
  }

  private drawForegroundConsoleAndMug(ctx: CanvasRenderingContext2D): void {
    // 1. Angled control-room thruster override keypad deck (x: 615..838, y: 424..496)
    ctx.save();
    ctx.fillStyle = '#1b2836';
    ctx.strokeStyle = '#34516e';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(628, 424);
    ctx.lineTo(828, 424);
    ctx.lineTo(844, 496);
    ctx.lineTo(612, 496);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Recessed illuminated keypad buttons
    const keys = [
      { x: 636, y: 434, w: 42, h: 18, lbl: 'TRACK', col: '#38d9f5' },
      { x: 684, y: 434, w: 42, h: 18, lbl: 'ORBIT', col: '#38d9f5' },
      { x: 732, y: 434, w: 46, h: 18, lbl: 'OVRD', col: '#f5b942' },
      { x: 636, y: 460, w: 42, h: 18, lbl: 'SYNC', col: '#3ce396' },
      { x: 684, y: 460, w: 42, h: 18, lbl: 'RETRO', col: '#ff5c6c' },
      { x: 732, y: 460, w: 46, h: 18, lbl: 'BURN', col: '#ff5c6c' },
    ];
    const shorted = this.t >= 2.65;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const glitchLit = shorted && Math.sin(this.t * 28 + i * 2.1) > 0;
      ctx.fillStyle = glitchLit ? 'rgba(255, 92, 108, 0.55)' : '#0f1822';
      ctx.strokeStyle = glitchLit ? '#ff7c8a' : k.col;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(k.x, k.y, k.w, k.h, 3);
      ctx.fill();
      ctx.stroke();
      ctx.font = 'bold 8.5px "Cascadia Code", monospace';
      ctx.fillStyle = glitchLit ? '#ffffff' : k.col;
      ctx.fillText(k.lbl, k.x + 6, k.y + 12);
    }

    // 2. Organically expanding glossy dark coffee puddle soaking across the keypad!
    if (this.puddleRadius > 0.01) {
      const pr = this.puddleRadius;
      ctx.save();
      ctx.fillStyle = 'rgba(54, 27, 11, 0.88)';
      ctx.beginPath();
      ctx.ellipse(736, 456, 78 * pr, 26 * pr, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(694, 466, 54 * pr, 19 * pr, 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(782, 444, 46 * pr, 16 * pr, -0.18, 0, Math.PI * 2);
      ctx.fill();
      // Glossy liquid specular highlight
      ctx.fillStyle = 'rgba(225, 175, 130, 0.22)';
      ctx.beginPath();
      ctx.ellipse(722, 449, 34 * pr, 6 * pr, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Airborne coffee droplets splashing out of mug
    ctx.fillStyle = '#47230e';
    for (const d of this.coffeeDrops) {
      if (d.landed) continue;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Electric short-circuit arcs & rising wisps of keypad smoke
    for (const sm of this.smoke) {
      const a = Math.max(0, (1 - sm.age / sm.maxAge) * 0.34);
      ctx.fillStyle = `rgba(175, 200, 224, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const arc of this.arcs) {
      const a = Math.max(0, 1 - arc.age / arc.maxAge);
      ctx.strokeStyle = `rgba(130, 238, 255, ${a.toFixed(3)})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      arc.pts.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 4. Steaming Ceramic Coffee Mug (with wobble -> tip -> bounce physics!)
    let mugAngle = 0;
    let mugShiftX = 0;
    let mugShiftY = 0;
    if (this.t >= 1.45 && this.t < 2.25) {
      // Growing unstable wobble before tipping
      const wProg = (this.t - 1.45) / 0.8;
      mugAngle = Math.sin(wProg * Math.PI * 4.5) * (0.06 + wProg * 0.14);
    } else if (this.t >= 2.25) {
      const tipT = this.t - 2.25;
      if (tipT < 0.42) {
        const u = tipT / 0.42;
        mugAngle = -u * u * 1.54; // accelerating fall to ~-88 deg
      } else {
        // Gentle damped bounce settle on its side!
        const b = tipT - 0.42;
        mugAngle = -1.54 + Math.sin(b * 18) * 0.085 * Math.exp(-b * 6.5);
      }
      const settle = Math.min(1, tipT / 0.42);
      mugShiftX = -14 * settle;
      mugShiftY = 12 * settle;
    }

    // Rising curling steam ribbons before mug empties
    const steamAlpha = this.t < 2.5 ? 1 : Math.max(0, 1 - (this.t - 2.5) / 1.4);
    if (steamAlpha > 0.02) {
      ctx.save();
      for (let s = 0; s < 4; s++) {
        const phase = (this.t * 0.75 + s * 0.27) % 1;
        const sx0 = 834 + s * 9 + mugShiftX * 0.4;
        const sy0 = 374 - phase * 62;
        const wave = Math.sin(phase * Math.PI * 2.5 + s) * 8;
        ctx.strokeStyle = `rgba(220, 236, 250, ${(Math.sin(phase * Math.PI) * 0.24 * steamAlpha).toFixed(3)})`;
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx0, sy0 + 18);
        ctx.quadraticCurveTo(sx0 + wave, sy0 + 8, sx0 - wave * 0.7, sy0 - 8);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Pivot around lower-left base corner of mug (816, 444)
    ctx.save();
    ctx.translate(816 + mugShiftX, 444 + mugShiftY);
    ctx.rotate(mugAngle);

    // Drop shadow under mug
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(28, 3, 30, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Curved ceramic handle on right side
    ctx.strokeStyle = '#d4c3a7';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(54, -34, 15, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.strokeStyle = '#3b2e22';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(54, -34, 18.5, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.stroke();

    // 3D-shaded cylindrical mug body
    const mugGrad = ctx.createLinearGradient(0, -68, 56, -68);
    mugGrad.addColorStop(0, '#c8b698');
    mugGrad.addColorStop(0.28, '#f5ecdb');
    mugGrad.addColorStop(0.72, '#e2d2b7');
    mugGrad.addColorStop(1, '#ad9a7d');
    ctx.fillStyle = mugGrad;
    ctx.strokeStyle = '#382c20';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(0, -68, 56, 68, [4, 4, 8, 8]);
    ctx.fill();
    ctx.stroke();

    // Top rim + glossy dark coffee inside
    ctx.fillStyle = '#efe5d2';
    ctx.beginPath();
    ctx.ellipse(28, -68, 28, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3d1f0d';
    ctx.beginPath();
    ctx.ellipse(28, -67.5, 22, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Printed mug label
    ctx.fillStyle = '#3b2c1f';
    ctx.font = 'bold 9px "Cascadia Code", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('#1 ORBIT', 28, -36);
    ctx.font = '7.5px "Cascadia Code", monospace';
    ctx.fillStyle = '#6c533c';
    ctx.fillText('TRACKER', 28, -25);
    ctx.textAlign = 'left';

    ctx.restore();
    ctx.restore();
  }
}
