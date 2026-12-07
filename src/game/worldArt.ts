import { getSurfaceZoneAtAngle, normalizeAngle, SURFACE_ZONES } from './config';
import { AutomatedLaunchSite, SurfaceZone } from './types';

// Planet sunlight direction in world coordinates (+Y north/up, +X east/right):
// Daylight falls from upper-left (-0.64, +0.77), placing the night hemisphere on lower-right.
export const SUN_DIR_WORLD = { x: -0.64, y: 0.77 };

export function getDaylightFactorAtWorldPos(wx: number, wy: number): number {
  const len = Math.hypot(wx, wy);
  if (len < 1e-4) return 0.5;
  const dot = (wx / len) * SUN_DIR_WORLD.x + (wy / len) * SUN_DIR_WORLD.y;
  return clamp((dot + 0.25) / 0.5, 0, 1);
}

function hash2D(x: number, y: number, seed = 0): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

function hash1D(i: number, seed = 0): number {
  let h = Math.imul(i ^ seed, 1597334677);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}

function u01(h: number, shift = 0): number {
  return (((h >>> shift) & 0xfff) / 4096);
}

function shortestAngleDiff(a: number, b: number): number {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export interface SpaceBackdropOptions {
  width: number;
  height: number;
  camX: number;
  camY: number;
  timeSec: number;
  altitude?: number;
  atmosphereHeight?: number;
  subtleMode?: boolean;
}

/**
 * Renders a restrained, atmospheric deep-space backdrop:
 * - Soft low-contrast nebula washes with gentle parallax
 * - Two-depth pinpoint starfield that never competes with orbital debris
 * - Subtle distant crescent body for depth
 * - Twilight stratosphere tint when flying low inside the atmosphere
 */
export function drawSpaceBackdrop(ctx: CanvasRenderingContext2D, opts: SpaceBackdropOptions): void {
  const { width: w, height: h, camX, camY, timeSec } = opts;
  const alt = opts.altitude ?? 10000;
  const atmoH = opts.atmosphereHeight ?? 150;
  const subtle = opts.subtleMode ?? false;

  ctx.save();

  // 1. Base deep-navy space gradient
  const baseGrad = ctx.createLinearGradient(0, 0, w * 0.35, h);
  baseGrad.addColorStop(0, '#050a12');
  baseGrad.addColorStop(0.55, '#08111d');
  baseGrad.addColorStop(1, '#060c16');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Very subtle nebula / galactic dust band washes (slow parallax)
  const nebAlphaScale = subtle ? 0.72 : 1.0;
  const pX = -camX * 0.012;
  const pY = camY * 0.012;
  const wrapX = ((pX % (w * 1.4)) + w * 1.4) % (w * 1.4);
  const wrapY = ((pY % (h * 1.4)) + h * 1.4) % (h * 1.4);

  const nebulae = [
    {
      x: ((w * 0.24 + wrapX) % (w * 1.3)) - w * 0.15,
      y: ((h * 0.28 + wrapY) % (h * 1.3)) - h * 0.15,
      r: Math.max(w, h) * 0.42,
      inner: `rgba(28, 84, 122, ${(0.055 * nebAlphaScale).toFixed(3)})`,
      mid: `rgba(20, 52, 86, ${(0.025 * nebAlphaScale).toFixed(3)})`,
    },
    {
      x: ((w * 0.78 + wrapX * 0.7) % (w * 1.3)) - w * 0.15,
      y: ((h * 0.66 + wrapY * 0.7) % (h * 1.3)) - h * 0.15,
      r: Math.max(w, h) * 0.38,
      inner: `rgba(62, 46, 114, ${(0.048 * nebAlphaScale).toFixed(3)})`,
      mid: `rgba(34, 30, 74, ${(0.02 * nebAlphaScale).toFixed(3)})`,
    },
    {
      x: ((w * 0.56 + wrapX * 0.45) % (w * 1.35)) - w * 0.18,
      y: ((h * 0.18 + wrapY * 0.45) % (h * 1.35)) - h * 0.18,
      r: Math.max(w, h) * 0.3,
      inner: `rgba(92, 62, 84, ${(0.032 * nebAlphaScale).toFixed(3)})`,
      mid: `rgba(42, 34, 58, ${(0.014 * nebAlphaScale).toFixed(3)})`,
    },
  ];

  for (const n of nebulae) {
    const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
    g.addColorStop(0, n.inner);
    g.addColorStop(0.52, n.mid);
    g.addColorStop(1, 'rgba(6, 12, 20, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  // Faint diagonal galactic band across deep sky
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  ctx.rotate(-0.42);
  const bandGrad = ctx.createLinearGradient(0, -h * 0.32, 0, h * 0.32);
  bandGrad.addColorStop(0, 'rgba(30, 70, 108, 0)');
  bandGrad.addColorStop(0.5, `rgba(46, 98, 146, ${(0.032 * nebAlphaScale).toFixed(3)})`);
  bandGrad.addColorStop(1, 'rgba(30, 70, 108, 0)');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(-w, -h * 0.32, w * 2, h * 0.64);
  ctx.restore();

  // 3. Atmospheric sky visibility factor (dim stars softly near the surface pad)
  const skyFactor = atmoH > 0 ? clamp(1 - alt / (atmoH * 1.35), 0, 1) : 0;
  const starVis = (subtle ? 0.72 : 1.0) * (1 - skyFactor * 0.58);

  // 4. Two-layer parallax pinpoint starfield (kept dim so orbiting debris always dominates!)
  const layers = [
    { cell: 112, parallax: 0.016, maxAlpha: 0.28, minR: 0.65, maxR: 1.15, seed: 17 },
    { cell: 178, parallax: 0.038, maxAlpha: 0.36, minR: 0.85, maxR: 1.45, seed: 91 },
  ];
  const starTints = ['206, 228, 255', '252, 236, 206', '174, 224, 252', '224, 218, 255'];

  for (const layer of layers) {
    const ox = camX * layer.parallax;
    const oy = -camY * layer.parallax;
    const minGX = Math.floor(ox / layer.cell) - 1;
    const maxGX = Math.ceil((ox + w) / layer.cell) + 1;
    const minGY = Math.floor(oy / layer.cell) - 1;
    const maxGY = Math.ceil((oy + h) / layer.cell) + 1;

    for (let gx = minGX; gx <= maxGX; gx++) {
      for (let gy = minGY; gy <= maxGY; gy++) {
        const hVal = hash2D(gx, gy, layer.seed);
        if ((hVal & 0xff) > 152) continue; // ~60% cell occupancy -> clean, airy spacing

        const sx = gx * layer.cell + u01(hVal, 8) * layer.cell - ox;
        const sy = gy * layer.cell + u01(hVal, 20) * layer.cell - oy;
        if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) continue;

        const phase = u01(hVal, 4) * Math.PI * 2;
        const freq = 0.45 + u01(hVal, 12) * 0.85;
        const twinkle = 0.72 + 0.28 * Math.sin(timeSec * freq + phase);
        const alpha = (0.12 + u01(hVal, 16) * (layer.maxAlpha - 0.12)) * twinkle * starVis;
        const radius = layer.minR + u01(hVal, 24) * (layer.maxR - layer.minR);
        const rgb = starTints[hVal & 3];

        ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill();

        // Rare faint observatory cross-glint on the brightest mid-layer stars
        if (layer.seed === 91 && (hVal & 0x3f) === 0 && alpha > 0.16) {
          ctx.strokeStyle = `rgba(${rgb}, ${(alpha * 0.48).toFixed(3)})`;
          ctx.lineWidth = 0.75;
          const arm = radius * 3.1;
          ctx.beginPath();
          ctx.moveTo(sx - arm, sy);
          ctx.lineTo(sx + arm, sy);
          ctx.moveTo(sx, sy - arm);
          ctx.lineTo(sx, sy + arm);
          ctx.stroke();
        }
      }
    }
  }

  // 6. Soft low-altitude atmospheric sky tint when near surface/pad
  if (skyFactor > 0.01) {
    const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
    skyGrad.addColorStop(0, `rgba(12, 34, 62, ${(skyFactor * 0.16).toFixed(3)})`);
    skyGrad.addColorStop(0.55, `rgba(22, 64, 108, ${(skyFactor * 0.28).toFixed(3)})`);
    skyGrad.addColorStop(1, `rgba(38, 102, 152, ${(skyFactor * 0.36).toFixed(3)})`);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

export interface PlanetWorldOptions {
  width: number;
  height: number;
  planetCenterSX: number;
  planetCenterSY: number;
  planetRadPx: number;
  planetRadiusM: number;
  atmosphereHeightM: number;
  ppm: number;
  timeSec: number;
  camX: number;
  camY: number;
  craftPos?: { x: number; y: number };
  altitude?: number;
  launchSites?: AutomatedLaunchSite[];
  isMapView?: boolean;
}

/**
 * Renders the textured planet disc, atmospheric halo + drifting clouds,
 * biome crust bands, and procedural surface landmarks (spaceport gantry/VAB,
 * city skyline, snow-capped mountain ranges, rolling plains/wind turbines,
 * and ocean waves/ships) with seamless viewport culling and Earth-scale support.
 */
export function drawPlanetWorld(ctx: CanvasRenderingContext2D, opts: PlanetWorldOptions): void {
  const {
    width: w,
    height: h,
    planetCenterSX: cx,
    planetCenterSY: cy,
    planetRadPx,
    planetRadiusM,
    atmosphereHeightM,
    ppm,
    timeSec,
    camX,
    camY,
    isMapView = false,
  } = opts;

  if (planetRadPx >= 250_000) {
    drawEarthScaleHorizon(ctx, opts);
    return;
  }

  const atmoPx = atmosphereHeightM * ppm;
  const atmoR = planetRadPx + atmoPx;

  // Quick offscreen check for the whole planet + atmosphere + tallest features
  const maxExtR = atmoR + 40;
  const distToViewX = Math.max(0, Math.abs(cx - w * 0.5) - w * 0.5);
  const distToViewY = Math.max(0, Math.abs(cy - h * 0.5) - h * 0.5);
  if (Math.hypot(distToViewX, distToViewY) > maxExtR) return;

  // Compute visible angular span around the camera for fast O(1) biome culling!
  const camTheta = Math.atan2(camX, camY);
  const halfDiag = Math.hypot(w, h) * 0.65;
  const halfVisArc =
    planetRadPx < halfDiag * 1.15 ? Math.PI : Math.min(Math.PI, halfDiag / Math.max(1, planetRadPx) + 0.14);

  // Smoothly scale landmarks from real world meters (close-up) to clean stylized map silhouettes
  // Tucked cleanly inside the atmosphere halo below VLEO when zoomed out to map view!
  const meterToPx = isMapView
    ? Math.max(ppm, Math.min(1.12, planetRadPx * 0.0054))
    : Math.max(ppm, Math.min(1.22, planetRadPx * 0.0056));

  ctx.save();

  // 1. Layered Atmospheric Scattering Halo
  const atmoGrad = ctx.createRadialGradient(
    cx,
    cy,
    Math.max(1, planetRadPx - 2),
    cx,
    cy,
    Math.max(planetRadPx + 4, atmoR)
  );
  atmoGrad.addColorStop(0, 'rgba(68, 186, 250, 0.25)');
  atmoGrad.addColorStop(0.38, 'rgba(46, 146, 224, 0.11)');
  atmoGrad.addColorStop(0.78, 'rgba(38, 120, 198, 0.04)');
  atmoGrad.addColorStop(1, 'rgba(56, 217, 245, 0)');

  ctx.beginPath();
  ctx.arc(cx, cy, atmoR, 0, Math.PI * 2);
  ctx.fillStyle = atmoGrad;
  ctx.fill();

  // Crisp Kármán / atmosphere boundary dashed ring
  ctx.beginPath();
  ctx.arc(cx, cy, atmoR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(56, 217, 245, 0.24)';
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.setLineDash([]);

  // 2. Subtle Drifting Cloud Wisps in Mid-Atmosphere
  if (atmoPx >= 10) {
    drawAtmosphereClouds(ctx, cx, cy, planetRadPx, atmoPx, w, h, camTheta, halfVisArc, timeSec, isMapView);
  }

  // 3. Textured Planet Disc (clipped cleanly inside planetRadPx)
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, planetRadPx, 0, Math.PI * 2);
  ctx.clip();

  // Deep interior planetary gradient (subtle sunlit upper-left bias)
  const coreGrad = ctx.createRadialGradient(
    cx - planetRadPx * 0.22,
    cy - planetRadPx * 0.28,
    planetRadPx * 0.1,
    cx,
    cy,
    planetRadPx
  );
  coreGrad.addColorStop(0, '#13283d');
  coreGrad.addColorStop(0.62, '#0d1e2f');
  coreGrad.addColorStop(0.88, '#102437');
  coreGrad.addColorStop(1, '#163149');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(cx - planetRadPx - 2, cy - planetRadPx - 2, planetRadPx * 2 + 4, planetRadPx * 2 + 4);

  // Subsurface schematic topographic rings & faint meridian lines
  drawPlanetInteriorGraticule(ctx, cx, cy, planetRadPx, isMapView);

  // Biome crust wedge bands & interior terrain texture along the rim
  const crustDepth = Math.min(planetRadPx * 0.24, Math.max(22, 68 * meterToPx));
  for (const z of SURFACE_ZONES) {
    drawZoneCrustTexture(ctx, cx, cy, planetRadPx, crustDepth, z, camTheta, halfVisArc, timeSec, meterToPx);
  }

  // 3B. Day / Night Terminator Shadow + Warm Twilight Band + Twinkling Night-Side City Lights!
  // Screen-space sun vector: world (+Y up) maps to screen (-Y up), so screenSun = (-0.64, -0.77).
  const sunSX = SUN_DIR_WORLD.x;
  const sunSY = -SUN_DIR_WORLD.y;
  const termGrad = ctx.createLinearGradient(
    cx + sunSX * planetRadPx * 0.92,
    cy + sunSY * planetRadPx * 0.92,
    cx - sunSX * planetRadPx * 0.92,
    cy - sunSY * planetRadPx * 0.92
  );
  termGrad.addColorStop(0, 'rgba(130, 212, 255, 0.08)');
  termGrad.addColorStop(0.42, 'rgba(10, 20, 34, 0)');
  termGrad.addColorStop(0.51, 'rgba(235, 134, 72, 0.11)'); // subtle sunset/dawn terminator band
  termGrad.addColorStop(0.62, 'rgba(4, 9, 18, 0.44)');
  termGrad.addColorStop(1, 'rgba(2, 5, 12, 0.66)');
  ctx.fillStyle = termGrad;
  ctx.fillRect(cx - planetRadPx - 2, cy - planetRadPx - 2, planetRadPx * 2 + 4, planetRadPx * 2 + 4);

  // Night-side golden city-light clusters hugging the planetary crust
  const cityCount = isMapView ? 58 : Math.min(90, Math.max(36, Math.round(planetRadPx / 18)));
  for (let i = 0; i < cityCount; i++) {
    const hVal = hash1D(i, 709);
    const theta = u01(hVal, 0) * Math.PI * 2;
    if (Math.abs(shortestAngleDiff(theta, camTheta)) > halfVisArc + 0.1) continue;
    const zone = getSurfaceZoneAtAngle(theta);
    if (zone.kind === 'ocean') continue;
    // Only glow on the night / twilight side!
    const nxW = Math.sin(theta);
    const nyW = Math.cos(theta);
    const sunDot = nxW * SUN_DIR_WORLD.x + nyW * SUN_DIR_WORLD.y;
    if (sunDot > 0.08) continue;
    const nightWeight = clamp((0.08 - sunDot) / 0.35, 0, 1);
    const densityPass = zone.kind === 'restricted' ? 0.96 : zone.kind === 'plains' ? 0.65 : 0.32;
    if (u01(hVal, 12) > densityPass) continue;

    const radialInset = 3 + u01(hVal, 6) * Math.min(crustDepth * 0.62, 18);
    const rPx = planetRadPx - radialInset;
    const lx = cx + rPx * Math.sin(theta);
    const ly = cy - rPx * Math.cos(theta);
    if (lx < -12 || lx > w + 12 || ly < -12 || ly > h + 12) continue;

    const twinkle = 0.72 + 0.28 * Math.sin(timeSec * (1.2 + u01(hVal, 18) * 1.8) + i);
    const a = (zone.kind === 'restricted' ? 0.85 : 0.56) * nightWeight * twinkle;
    const dotR = zone.kind === 'restricted' ? 1.85 : 1.25;
    ctx.fillStyle = zone.kind === 'restricted' ? `rgba(255, 206, 118, ${a.toFixed(3)})` : `rgba(255, 224, 152, ${a.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(lx, ly, dotR, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore(); // end planet disc clip

  // 3C. Sunlit Day-Side Atmospheric Rim-Glow Arc (upper-left horizon)
  ctx.save();
  const sunArcCenter = Math.atan2(sunSY, sunSX);
  ctx.beginPath();
  ctx.arc(cx, cy, planetRadPx + 1.5, sunArcCenter - 1.15, sunArcCenter + 1.15);
  ctx.strokeStyle = 'rgba(155, 228, 255, 0.34)';
  ctx.lineWidth = isMapView ? 3.5 : Math.max(2.5, Math.min(6, ppm * 0.45));
  ctx.stroke();
  ctx.restore();

  // 4. Biome Surface Landmarks (Mountains, City Skyline, Spaceport, Plains, Ocean Ships)
  for (const z of SURFACE_ZONES) {
    drawZoneLandmarks(
      ctx,
      cx,
      cy,
      planetRadPx,
      planetRadiusM,
      z,
      w,
      h,
      camTheta,
      halfVisArc,
      meterToPx,
      ppm,
      timeSec,
      isMapView
    );
  }

  // 5. Secondary Launch Site Mini-Pads (excluding Home Spaceport which has its full complex)
  if (opts.launchSites) {
    for (const site of opts.launchSites) {
      if (Math.abs(shortestAngleDiff(site.angle, 0)) < 0.05) continue;
      if (Math.abs(shortestAngleDiff(site.angle, camTheta)) > halfVisArc) continue;
      const sx = cx + planetRadPx * Math.sin(site.angle);
      const sy = cy - planetRadPx * Math.cos(site.angle);
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;
      drawSecondaryLaunchPad(ctx, sx, sy, site.angle, meterToPx, site.unlocked, timeSec);
    }
  }

  // 6. Clean Biome Rim Accent Arc (keeps zone boundaries immediately legible for landing!)
  const rimWidth = isMapView ? 4.2 : Math.max(3.5, Math.min(8, ppm * 0.65));
  for (const z of SURFACE_ZONES) {
    const a0 = z.startAngle - Math.PI / 2;
    const a1 = z.endAngle - Math.PI / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, planetRadPx, a0, a1);
    ctx.strokeStyle = z.color;
    ctx.globalAlpha = z.kind === 'spaceport' ? 0.92 : 0.78;
    ctx.lineWidth = z.kind === 'spaceport' ? rimWidth * 1.25 : rimWidth;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.restore();
}

function drawPlanetInteriorGraticule(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  planetRadPx: number,
  isMapView: boolean
): void {
  ctx.save();
  ctx.strokeStyle = isMapView ? 'rgba(92, 168, 224, 0.085)' : 'rgba(72, 152, 210, 0.065)';
  ctx.lineWidth = 1;

  // Concentric subsurface geological contour rings
  const ringFracs = [0.28, 0.5, 0.72, 0.86, 0.94];
  for (const frac of ringFracs) {
    const rr = planetRadPx * frac;
    if (rr < 10) continue;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle meridian spokes every 22.5 degrees (only when full/partial globe is reasonably sized)
  if (planetRadPx < 8000) {
    const spokes = 16;
    ctx.beginPath();
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      ctx.moveTo(cx + Math.cos(a) * planetRadPx * 0.28, cy + Math.sin(a) * planetRadPx * 0.28);
      ctx.lineTo(cx + Math.cos(a) * planetRadPx, cy + Math.sin(a) * planetRadPx);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawZoneCrustTexture(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  planetRadPx: number,
  crustDepth: number,
  zone: SurfaceZone,
  camTheta: number,
  halfVisArc: number,
  timeSec: number,
  meterToPx: number
): void {
  const zMid = (zone.startAngle + zone.endAngle) * 0.5;
  const relCam = zMid + shortestAngleDiff(camTheta, zMid);
  if (halfVisArc < Math.PI) {
    if (relCam + halfVisArc < zone.startAngle || relCam - halfVisArc > zone.endAngle) return;
  }

  const a0 = zone.startAngle - Math.PI / 2;
  const a1 = zone.endAngle - Math.PI / 2;
  const innerR = Math.max(4, planetRadPx - crustDepth);

  // Biome-specific shallow crust fill
  const fills: Record<SurfaceZone['kind'], string> = {
    spaceport: 'rgba(28, 92, 84, 0.42)',
    plains: 'rgba(42, 98, 72, 0.36)',
    ocean: 'rgba(20, 88, 148, 0.54)',
    mountains: 'rgba(66, 68, 102, 0.46)',
    restricted: 'rgba(84, 42, 68, 0.44)',
  };

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, planetRadPx + 1, a0, a1);
  ctx.arc(cx, cy, innerR, a1, a0, true);
  ctx.closePath();
  ctx.fillStyle = fills[zone.kind];
  ctx.fill();

  // Sub-surface texture lines inside the crust band
  if (zone.kind === 'ocean') {
    // Subtle shimmering bathymetry & wave bands inside ocean crust
    ctx.strokeStyle = 'rgba(98, 186, 250, 0.16)';
    ctx.lineWidth = Math.max(1, Math.min(2.2, meterToPx * 0.25));
    const waveOffset = (timeSec * 8) % 24;
    ctx.setLineDash([12, 12]);
    ctx.lineDashOffset = -waveOffset;
    for (let k = 1; k <= 3; k++) {
      const rr = planetRadPx - crustDepth * (k * 0.24);
      if (rr <= 4) continue;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, a0, a1);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  } else if (zone.kind === 'plains') {
    // Subtle contour strata lines
    ctx.strokeStyle = 'rgba(136, 201, 115, 0.14)';
    ctx.lineWidth = 1;
    for (let k = 1; k <= 2; k++) {
      const rr = planetRadPx - crustDepth * (k * 0.33);
      if (rr <= 4) continue;
      ctx.beginPath();
      ctx.arc(cx, cy, rr, a0, a1);
      ctx.stroke();
    }
  } else if (zone.kind === 'mountains') {
    // Tectonic ridge strata
    ctx.strokeStyle = 'rgba(164, 168, 206, 0.16)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([5, 5]);
    const rr = planetRadPx - crustDepth * 0.36;
    if (rr > 4) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr, a0, a1);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  } else if (zone.kind === 'restricted') {
    // Metro foundation transit grid
    ctx.strokeStyle = 'rgba(255, 130, 146, 0.14)';
    ctx.lineWidth = 1;
    const rr = planetRadPx - crustDepth * 0.28;
    if (rr > 4) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr, a0, a1);
      ctx.stroke();
    }
  } else if (zone.kind === 'spaceport') {
    // Concrete pad sub-foundation stripe
    ctx.strokeStyle = 'rgba(60, 227, 150, 0.2)';
    ctx.lineWidth = 1.2;
    const rr = planetRadPx - crustDepth * 0.25;
    if (rr > 4) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr, a0, a1);
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawAtmosphereClouds(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  planetRadPx: number,
  atmoPx: number,
  w: number,
  h: number,
  camTheta: number,
  halfVisArc: number,
  timeSec: number,
  isMapView: boolean
): void {
  const cloudCount = 34;
  const drift = timeSec * 0.0028;
  ctx.save();
  for (let i = 0; i < cloudCount; i++) {
    const hv = hash1D(i, 701);
    const theta = normalizeAngle((i / cloudCount) * Math.PI * 2 + u01(hv, 0) * 0.14 + drift);
    if (halfVisArc < Math.PI && Math.abs(shortestAngleDiff(theta, camTheta)) > halfVisArc + 0.08) {
      continue;
    }
    const altFrac = 0.28 + u01(hv, 8) * 0.34;
    const r = planetRadPx + atmoPx * altFrac;
    const sx = cx + r * Math.sin(theta);
    const sy = cy - r * Math.cos(theta);
    const spanPx = isMapView
      ? 10 + u01(hv, 16) * 18
      : clamp(atmoPx * (0.12 + u01(hv, 16) * 0.18), 16, 130);
    const thickPx = spanPx * (0.16 + u01(hv, 20) * 0.08);
    if (sx < -spanPx || sx > w + spanPx || sy < -spanPx || sy > h + spanPx) continue;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(theta);
    ctx.fillStyle = `rgba(182, 224, 252, ${(0.09 + u01(hv, 12) * 0.08).toFixed(3)})`;
    // Soft multi-lobe schematic cloud wisp
    ctx.beginPath();
    ctx.ellipse(0, 0, spanPx * 0.5, thickPx * 0.55, 0, 0, Math.PI * 2);
    ctx.ellipse(-spanPx * 0.22, thickPx * 0.12, spanPx * 0.3, thickPx * 0.45, 0, 0, Math.PI * 2);
    ctx.ellipse(spanPx * 0.24, thickPx * 0.08, spanPx * 0.28, thickPx * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawZoneLandmarks(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  planetRadPx: number,
  planetRadiusM: number,
  zone: SurfaceZone,
  w: number,
  h: number,
  camTheta: number,
  halfVisArc: number,
  meterToPx: number,
  ppm: number,
  timeSec: number,
  isMapView: boolean
): void {
  const zStart = zone.startAngle;
  const zEnd = zone.endAngle;
  const zSpan = zEnd - zStart;
  const zMid = (zStart + zEnd) * 0.5;
  const relCam = zMid + shortestAngleDiff(camTheta, zMid);

  if (halfVisArc < Math.PI) {
    if (relCam + halfVisArc < zStart - 0.04 || relCam - halfVisArc > zEnd + 0.04) return;
  }

  // Special hero landmark: Home Spaceport right at theta = 0!
  if (zone.kind === 'spaceport') {
    const sx = cx + planetRadPx * Math.sin(0);
    const sy = cy - planetRadPx * Math.cos(0);
    const padMargin = Math.max(90, 45 * meterToPx);
    if (sx > -padMargin && sx < w + padMargin && sy > -padMargin && sy < h + padMargin) {
      drawHomeSpaceportComplex(ctx, sx, sy, 0, meterToPx, timeSec, isMapView);
    }
    // Add flanking spaceport tracking beacons & low rolling apron structures across the rest of the zone
    drawSpaceportOutskirts(ctx, cx, cy, planetRadPx, zStart, zEnd, w, h, relCam, halfVisArc, meterToPx, timeSec, isMapView);
    return;
  }

  // Determine deterministic slot density per zone (kept stable as you zoom via stride LOD!)
  const baseMetersPerSlot =
    zone.kind === 'restricted'
      ? 15
      : zone.kind === 'mountains'
        ? 22
        : zone.kind === 'plains'
          ? 28
          : 44; // ocean features (ships/buoys/waves)

  // Scale slot count gently with planet radius (capped so Medium scale stays super fast too)
  const effectiveArcM = Math.min(2800, zSpan * planetRadiusM);
  const totalSlots = Math.max(10, Math.round(effectiveArcM / baseMetersPerSlot));

  // Stride LOD when zoomed far out so buildings/peaks don't mush into solid noise on small globes
  const zoneArcPx = zSpan * planetRadPx;
  const minPxSpacing = zone.kind === 'restricted' ? 6.5 : zone.kind === 'mountains' ? 10 : 14;
  const maxReadableSlots = Math.max(6, Math.floor(zoneArcPx / minPxSpacing));
  const stride = Math.max(1, Math.ceil(totalSlots / maxReadableSlots));

  // Visible index window in O(1)
  const vMin = halfVisArc >= Math.PI ? zStart : Math.max(zStart, relCam - halfVisArc);
  const vMax = halfVisArc >= Math.PI ? zEnd : Math.min(zEnd, relCam + halfVisArc);
  if (vMin > vMax) return;

  const iStart = Math.max(0, Math.floor(((vMin - zStart) / zSpan) * totalSlots) - 1);
  const iEnd = Math.min(totalSlots - 1, Math.ceil(((vMax - zStart) / zSpan) * totalSlots) + 1);
  const margin = Math.max(60, 32 * meterToPx);

  for (let i = iStart; i <= iEnd; i++) {
    if (stride > 1 && i % stride !== 0) continue;
    const hv = hash1D(i + 1, zone.id.charCodeAt(0) * 131 + zone.id.charCodeAt(zone.id.length - 1) * 17);
    const frac = (i + 0.25 + u01(hv, 0) * 0.5) / totalSlots;
    const theta = zStart + frac * zSpan;
    const sx = cx + planetRadPx * Math.sin(theta);
    const sy = cy - planetRadPx * Math.cos(theta);
    if (sx < -margin || sx > w + margin || sy < -margin || sy > h + margin) continue;

    if (zone.kind === 'restricted') {
      drawMetroBuilding(ctx, sx, sy, theta, meterToPx, hv, timeSec, ppm, isMapView);
    } else if (zone.kind === 'mountains') {
      drawMountainPeak(ctx, sx, sy, theta, meterToPx, hv, isMapView);
    } else if (zone.kind === 'plains') {
      drawPlainsFeature(ctx, sx, sy, theta, meterToPx, hv, timeSec, isMapView);
    } else if (zone.kind === 'ocean') {
      drawOceanFeature(ctx, sx, sy, theta, meterToPx, hv, timeSec, isMapView);
    }
  }
}

function drawHomeSpaceportComplex(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  theta: number,
  s: number,
  timeSec: number,
  isMapView: boolean
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(theta);

  // 1. Concrete Launch Apron (centered under rocket at x = 0)
  const apronW = 16 * s;
  const apronH = Math.max(2.5, 1.3 * s);
  ctx.fillStyle = '#1b3142';
  ctx.strokeStyle = '#3ce396';
  ctx.lineWidth = Math.max(1, 0.08 * s);
  ctx.fillRect(-apronW * 0.5, -apronH * 0.45, apronW, apronH);
  ctx.strokeRect(-apronW * 0.5, -apronH * 0.45, apronW, apronH * 0.55);

  // Pad flame trench center grate & hazard stripes when close
  if (!isMapView && s > 3) {
    ctx.fillStyle = '#0d1a26';
    ctx.fillRect(-2.8 * s, -0.35 * s, 5.6 * s, 0.7 * s);
    ctx.fillStyle = '#f5b942';
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      ctx.fillRect((k * 1.9 - 0.35) * s, -0.42 * s, 0.7 * s, 0.22 * s);
    }
  }

  // 2. Launch Gantry / Umbilical Tower (offset left of rocket at x = -5.6m so rocket has clean clearance!)
  const gx = -5.8 * s;
  const gw = 2.0 * s;
  const gh = 13.5 * s;
  ctx.fillStyle = 'rgba(26, 46, 66, 0.85)';
  ctx.strokeStyle = '#73a4c9';
  ctx.lineWidth = Math.max(1, 0.1 * s);
  ctx.fillRect(gx - gw * 0.5, -gh, gw, gh);
  ctx.strokeRect(gx - gw * 0.5, -gh, gw, gh);

  // Lattice X-bracing on gantry tower
  const bays = isMapView ? 3 : 6;
  ctx.strokeStyle = 'rgba(130, 186, 224, 0.65)';
  ctx.lineWidth = Math.max(0.8, 0.07 * s);
  ctx.beginPath();
  for (let b = 0; b < bays; b++) {
    const y0 = -(b / bays) * gh;
    const y1 = -((b + 1) / bays) * gh;
    ctx.moveTo(gx - gw * 0.5, y0);
    ctx.lineTo(gx + gw * 0.5, y1);
    ctx.moveTo(gx + gw * 0.5, y0);
    ctx.lineTo(gx - gw * 0.5, y1);
    ctx.moveTo(gx - gw * 0.5, y1);
    ctx.lineTo(gx + gw * 0.5, y1);
  }
  ctx.stroke();

  // Umbilical swing arms reaching slightly toward pad
  ctx.strokeStyle = '#9ec5e6';
  ctx.lineWidth = Math.max(1, 0.12 * s);
  ctx.beginPath();
  ctx.moveTo(gx + gw * 0.5, -gh * 0.56);
  ctx.lineTo(gx + gw * 0.5 + 2.7 * s, -gh * 0.56);
  ctx.moveTo(gx + gw * 0.5, -gh * 0.82);
  ctx.lineTo(gx + gw * 0.5 + 2.3 * s, -gh * 0.82);
  ctx.stroke();

  // Pulsing top beacon on gantry mast
  const pulse = 0.45 + 0.55 * Math.sin(timeSec * 3.2);
  ctx.strokeStyle = '#9ec5e6';
  ctx.beginPath();
  ctx.moveTo(gx, -gh);
  ctx.lineTo(gx, -gh - 1.8 * s);
  ctx.stroke();
  ctx.fillStyle = `rgba(60, 227, 150, ${(0.45 + 0.55 * pulse).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(gx, -gh - 1.9 * s, Math.max(1.8, 0.28 * s), 0, Math.PI * 2);
  ctx.fill();

  // 3. Vehicle Assembly Building (VAB) to the left of the gantry
  const vx = -17.5 * s;
  const vw = 8.4 * s;
  const vh = 9.2 * s;
  ctx.fillStyle = '#142638';
  ctx.strokeStyle = '#5c8ab0';
  ctx.lineWidth = Math.max(1, 0.09 * s);
  ctx.fillRect(vx - vw * 0.5, -vh, vw, vh);
  ctx.strokeRect(vx - vw * 0.5, -vh, vw, vh);
  // Roof high-bay step
  ctx.fillStyle = '#1b344a';
  ctx.fillRect(vx - vw * 0.34, -vh - 1.5 * s, vw * 0.68, 1.5 * s);
  ctx.strokeRect(vx - vw * 0.34, -vh - 1.5 * s, vw * 0.68, 1.5 * s);

  if (!isMapView && s > 2.2) {
    // Tall roll-up rocket bay door & illuminated control room strip
    ctx.fillStyle = '#0c1824';
    ctx.fillRect(vx - 1.4 * s, -vh * 0.78, 2.8 * s, vh * 0.78);
    ctx.strokeStyle = 'rgba(56, 217, 245, 0.5)';
    ctx.strokeRect(vx - 1.4 * s, -vh * 0.78, 2.8 * s, vh * 0.78);
    ctx.fillStyle = 'rgba(245, 200, 108, 0.7)';
    ctx.fillRect(vx - vw * 0.38, -vh * 0.88, vw * 0.76, 0.45 * s);
  }

  // 4. Twin Cryogenic Propellant Spheres + Tracking Radar on the right flank
  const tankXs = [10.8 * s, 15.2 * s];
  const tankR = 1.85 * s;
  for (const tx of tankXs) {
    ctx.strokeStyle = '#4e7596';
    ctx.lineWidth = Math.max(0.8, 0.09 * s);
    ctx.beginPath();
    ctx.moveTo(tx - tankR * 0.6, 0);
    ctx.lineTo(tx - tankR * 0.4, -tankR * 1.1);
    ctx.moveTo(tx + tankR * 0.6, 0);
    ctx.lineTo(tx + tankR * 0.4, -tankR * 1.1);
    ctx.stroke();

    ctx.fillStyle = '#1e384f';
    ctx.strokeStyle = '#7eb8db';
    ctx.beginPath();
    ctx.arc(tx, -tankR * 1.45, tankR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Ground telemetry radar dish at +22.5m
  if (!isMapView || s > 1.1) {
    const rx = 22.5 * s;
    ctx.fillStyle = '#172c3f';
    ctx.strokeStyle = '#5c8ab0';
    ctx.lineWidth = Math.max(0.9, 0.08 * s);
    ctx.fillRect(rx - 1.3 * s, -3.2 * s, 2.6 * s, 3.2 * s);
    ctx.strokeRect(rx - 1.3 * s, -3.2 * s, 2.6 * s, 3.2 * s);
    // Curved parabolic dish aimed skyward
    const dishSwing = Math.sin(timeSec * 0.55) * 0.28;
    ctx.save();
    ctx.translate(rx, -3.6 * s);
    ctx.rotate(-0.55 + dishSwing);
    ctx.strokeStyle = '#38d9f5';
    ctx.lineWidth = Math.max(1.1, 0.14 * s);
    ctx.beginPath();
    ctx.arc(0, 0, 2.1 * s, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 2.1 * s);
    ctx.lineTo(0, 0.3 * s);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle approach runway lights on either side of the apron
  if (!isMapView && s > 2.5) {
    const blink = 0.4 + 0.6 * Math.abs(Math.sin(timeSec * 2.2));
    ctx.fillStyle = `rgba(60, 227, 150, ${blink.toFixed(2)})`;
    for (const lx of [-9.5, -7.8, 7.8, 9.5]) {
      ctx.beginPath();
      ctx.arc(lx * s, -0.55 * s, Math.max(1.5, 0.2 * s), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawSpaceportOutskirts(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  planetRadPx: number,
  zStart: number,
  zEnd: number,
  w: number,
  h: number,
  relCam: number,
  halfVisArc: number,
  meterToPx: number,
  timeSec: number,
  isMapView: boolean
): void {
  if (isMapView) return;
  const spots = [-0.18, -0.12, -0.07, 0.07, 0.12, 0.18];
  for (let i = 0; i < spots.length; i++) {
    const theta = spots[i];
    if (theta < zStart || theta > zEnd) continue;
    if (halfVisArc < Math.PI && Math.abs(shortestAngleDiff(theta, relCam)) > halfVisArc) continue;
    const sx = cx + planetRadPx * Math.sin(theta);
    const sy = cy - planetRadPx * Math.cos(theta);
    if (sx < -60 || sx > w + 60 || sy < -60 || sy > h + 60) continue;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(theta);
    // Low hangar or antenna mast
    if (i % 2 === 0) {
      const hw = 4.6 * meterToPx;
      const hh = 2.4 * meterToPx;
      ctx.fillStyle = '#132636';
      ctx.strokeStyle = '#3b6d8c';
      ctx.lineWidth = Math.max(0.9, 0.08 * meterToPx);
      ctx.beginPath();
      ctx.arc(0, 0, hw * 0.5, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Hangar door glow
      ctx.fillStyle = 'rgba(56, 217, 245, 0.25)';
      ctx.fillRect(-hw * 0.18, -hh * 0.45, hw * 0.36, hh * 0.45);
    } else {
      // Telemetry comms tower
      const th = 5.4 * meterToPx;
      ctx.strokeStyle = '#5382a6';
      ctx.lineWidth = Math.max(0.9, 0.08 * meterToPx);
      ctx.beginPath();
      ctx.moveTo(-0.7 * meterToPx, 0);
      ctx.lineTo(0, -th);
      ctx.lineTo(0.7 * meterToPx, 0);
      ctx.stroke();
      const pulse = 0.4 + 0.6 * Math.sin(timeSec * 2.8 + i);
      ctx.fillStyle = `rgba(245, 185, 66, ${pulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, -th, Math.max(1.5, 0.22 * meterToPx), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawMetroBuilding(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  theta: number,
  s: number,
  hv: number,
  timeSec: number,
  ppm: number,
  isMapView: boolean
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(theta);

  const style = hv & 3;
  const bw = (3.4 + u01(hv, 4) * 4.4) * s;
  const bh = (7.2 + u01(hv, 10) * 16.5) * s;

  // Background depth tower slightly offset behind for rich dense skyline!
  const bgW = bw * (0.72 + u01(hv, 16) * 0.35);
  const bgH = bh * (0.55 + u01(hv, 20) * 0.42);
  const bgOff = (u01(hv, 24) - 0.5) * bw * 0.9;
  ctx.fillStyle = '#182034';
  ctx.strokeStyle = 'rgba(92, 110, 152, 0.45)';
  ctx.lineWidth = Math.max(0.7, 0.06 * s);
  ctx.fillRect(bgOff - bgW * 0.5, -bgH, bgW, bgH + 1);
  ctx.strokeRect(bgOff - bgW * 0.5, -bgH, bgW, bgH);

  // Foreground primary tower
  ctx.fillStyle = style === 0 ? '#232a42' : style === 1 ? '#1e273d' : '#28263e';
  ctx.strokeStyle = style === 2 ? '#a87898' : '#7084ad';
  ctx.lineWidth = Math.max(0.85, 0.08 * s);

  if (style === 3) {
    // Domed civic / transit hall
    const domH = bh * 0.52;
    ctx.fillRect(-bw * 0.55, -domH * 0.65, bw * 1.1, domH * 0.65 + 1);
    ctx.strokeRect(-bw * 0.55, -domH * 0.65, bw * 1.1, domH * 0.65);
    ctx.beginPath();
    ctx.arc(0, -domH * 0.65, bw * 0.46, Math.PI, 0);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fillRect(-bw * 0.5, -bh, bw, bh + 1);
    ctx.strokeRect(-bw * 0.5, -bh, bw, bh);

    // Stepped crown or rooftop spire on tall buildings
    if (style === 0) {
      const capW = bw * 0.62;
      const capH = bh * 0.16;
      ctx.fillRect(-capW * 0.5, -bh - capH, capW, capH);
      ctx.strokeRect(-capW * 0.5, -bh - capH, capW, capH);
      // Spire antenna + aviation red beacon
      const spireH = bh * 0.24;
      ctx.beginPath();
      ctx.moveTo(0, -bh - capH);
      ctx.lineTo(0, -bh - capH - spireH);
      ctx.stroke();
      const blink = 0.35 + 0.65 * Math.max(0, Math.sin(timeSec * 2.4 + (hv & 31)));
      ctx.fillStyle = `rgba(255, 92, 108, ${blink.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, -bh - capH - spireH, Math.max(1.2, 0.22 * s), 0, Math.PI * 2);
      ctx.fill();
    } else if (style === 1) {
      // Slanted modern skyscraper roof
      ctx.beginPath();
      ctx.moveTo(-bw * 0.5, -bh);
      ctx.lineTo(bw * 0.5, -bh - bw * 0.32);
      ctx.lineTo(bw * 0.5, -bh);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // Glowing illuminated city window strips (crisp warm gold / cyan lights!)
  if (bw >= 3.2 && bh >= 6) {
    const cols = isMapView || ppm < 2.2 ? 2 : Math.min(4, Math.max(2, Math.floor(bw / (1.35 * s))));
    const rows = isMapView || ppm < 2.2 ? Math.min(4, Math.floor(bh / 3.5)) : Math.min(10, Math.max(3, Math.floor(bh / (1.8 * s))));
    const winW = (bw * 0.68) / Math.max(1, cols * 1.45);
    const winH = Math.max(1.0, (bh * 0.72) / Math.max(1, rows * 1.8));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const wh = hash2D(r + 1, c + 1, hv & 0xffff);
        if ((wh & 7) < 2) continue; // ~75% lit windows
        const wx = -bw * 0.36 + (cols === 1 ? bw * 0.3 : (c / (cols - 1)) * (bw * 0.72 - winW));
        const wy = -bh * 0.88 + (rows === 1 ? 0 : (r / Math.max(1, rows - 1)) * (bh * 0.72));
        const warm = (wh & 3) !== 0;
        ctx.fillStyle = warm ? 'rgba(255, 212, 126, 0.72)' : 'rgba(122, 223, 255, 0.62)';
        ctx.fillRect(wx, wy, Math.max(1, winW), Math.max(1, winH));
      }
    }
  }

  ctx.restore();
}

function drawMountainPeak(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  theta: number,
  s: number,
  hv: number,
  isMapView: boolean
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(theta);

  const baseW = (11 + u01(hv, 4) * 12) * s;
  const peakH = (9.5 + u01(hv, 10) * 14.5) * s;
  const skew = (u01(hv, 16) - 0.5) * baseW * 0.24;

  // Secondary background ridge peak for alpine range layering
  const bgW = baseW * 0.85;
  const bgH = peakH * (0.62 + u01(hv, 20) * 0.28);
  const bgX = (u01(hv, 24) > 0.5 ? 1 : -1) * baseW * 0.34;
  ctx.fillStyle = '#313752';
  ctx.strokeStyle = 'rgba(116, 124, 162, 0.55)';
  ctx.lineWidth = Math.max(0.8, 0.08 * s);
  ctx.beginPath();
  ctx.moveTo(bgX - bgW * 0.5, 1);
  ctx.lineTo(bgX, -bgH);
  ctx.lineTo(bgX + bgW * 0.5, 1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Foreground primary jagged alpine peak
  ctx.fillStyle = '#4e5575';
  ctx.strokeStyle = '#9ca3c4';
  ctx.lineWidth = Math.max(0.9, 0.09 * s);
  ctx.beginPath();
  ctx.moveTo(-baseW * 0.52, 1);
  ctx.lineTo(-baseW * 0.18 + skew * 0.4, -peakH * 0.58);
  ctx.lineTo(skew, -peakH);
  ctx.lineTo(baseW * 0.24 + skew * 0.3, -peakH * 0.52);
  ctx.lineTo(baseW * 0.52, 1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shaded right-side facet for clean 2.5D schematic depth
  ctx.fillStyle = 'rgba(18, 22, 38, 0.36)';
  ctx.beginPath();
  ctx.moveTo(skew, -peakH);
  ctx.lineTo(skew + baseW * 0.08, -peakH * 0.38);
  ctx.lineTo(baseW * 0.12, 1);
  ctx.lineTo(baseW * 0.52, 1);
  ctx.lineTo(baseW * 0.24 + skew * 0.3, -peakH * 0.52);
  ctx.closePath();
  ctx.fill();

  // Crisp snow-capped peak highlight
  if (peakH > 6) {
    const capFrac = 0.34;
    ctx.fillStyle = 'rgba(222, 238, 255, 0.78)';
    ctx.beginPath();
    ctx.moveTo(skew, -peakH);
    ctx.lineTo(skew - baseW * 0.16, -peakH * (1 - capFrac));
    ctx.lineTo(skew - baseW * 0.04, -peakH * (1 - capFrac * 0.72));
    ctx.lineTo(skew + baseW * 0.05, -peakH * (1 - capFrac * 1.06));
    ctx.lineTo(skew + baseW * 0.17, -peakH * (1 - capFrac * 0.88));
    ctx.closePath();
    ctx.fill();
  }

  // Fine ridge hatch line when zoomed in
  if (!isMapView && peakH > 22) {
    ctx.strokeStyle = 'rgba(202, 214, 240, 0.32)';
    ctx.lineWidth = Math.max(0.8, 0.06 * s);
    ctx.beginPath();
    ctx.moveTo(skew, -peakH);
    ctx.lineTo(skew + baseW * 0.08, -peakH * 0.38);
    ctx.lineTo(baseW * 0.04, 0);
    ctx.stroke();
  }

  ctx.restore();
}

function drawPlainsFeature(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  theta: number,
  s: number,
  hv: number,
  timeSec: number,
  isMapView: boolean
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(theta);

  const kind = hv % 5;

  // Gentle rolling foothill mound behind every plains slot
  const hillW = (14 + u01(hv, 4) * 12) * s;
  const hillH = (2.2 + u01(hv, 10) * 3.4) * s;
  ctx.fillStyle = 'rgba(40, 88, 66, 0.78)';
  ctx.strokeStyle = 'rgba(130, 202, 126, 0.55)';
  ctx.lineWidth = Math.max(0.8, 0.07 * s);
  ctx.beginPath();
  ctx.moveTo(-hillW * 0.5, 1);
  ctx.quadraticCurveTo(0, -hillH * 1.8, hillW * 0.5, 1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (kind === 0 || kind === 1) {
    // Stylized pine / steppe tree cluster
    const count = isMapView ? 2 : 3;
    for (let t = 0; t < count; t++) {
      const tx = (t - (count - 1) * 0.5) * 2.2 * s;
      const th = (2.8 + ((hv >> (t * 3)) & 3) * 0.75) * s;
      const tw = th * 0.55;
      ctx.fillStyle = '#255a45';
      ctx.strokeStyle = '#6ec287';
      ctx.lineWidth = Math.max(0.7, 0.06 * s);
      ctx.beginPath();
      ctx.moveTo(tx, -th - hillH * 0.45);
      ctx.lineTo(tx - tw * 0.5, -hillH * 0.35);
      ctx.lineTo(tx + tw * 0.5, -hillH * 0.35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === 2) {
    // Animated sleek wind turbine!
    const mastH = 7.4 * s;
    const baseY = -hillH * 0.55;
    ctx.strokeStyle = '#b4d6e8';
    ctx.lineWidth = Math.max(0.9, 0.1 * s);
    ctx.beginPath();
    ctx.moveTo(0, baseY);
    ctx.lineTo(0, baseY - mastH);
    ctx.stroke();

    const rotorY = baseY - mastH;
    const spin = timeSec * (1.4 + u01(hv, 16) * 0.8) + (hv & 15);
    const bladeLen = 2.6 * s;
    ctx.strokeStyle = '#dff2ff';
    ctx.lineWidth = Math.max(0.85, 0.085 * s);
    for (let b = 0; b < 3; b++) {
      const a = spin + (b * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, rotorY);
      ctx.lineTo(Math.cos(a) * bladeLen, rotorY + Math.sin(a) * bladeLen);
      ctx.stroke();
    }
  } else if (kind === 3 && !isMapView) {
    // Small rural dome / tracking outpost
    const baseY = -hillH * 0.45;
    const dw = 3.2 * s;
    ctx.fillStyle = '#1b3544';
    ctx.strokeStyle = '#7bb4c9';
    ctx.lineWidth = Math.max(0.8, 0.07 * s);
    ctx.beginPath();
    ctx.arc(0, baseY, dw * 0.5, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

function drawOceanFeature(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  theta: number,
  s: number,
  hv: number,
  timeSec: number,
  isMapView: boolean
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(theta);

  // Subtle animated ocean wave crest right on the waterline
  const waveW = (10 + u01(hv, 4) * 8) * s;
  const waveH = (1.0 + u01(hv, 10) * 0.9) * s;
  const bob = Math.sin(timeSec * 1.9 + (hv & 31)) * 0.25 * s;
  ctx.strokeStyle = 'rgba(110, 198, 255, 0.55)';
  ctx.lineWidth = Math.max(1, 0.1 * s);
  ctx.beginPath();
  ctx.moveTo(-waveW * 0.5, bob);
  ctx.quadraticCurveTo(-waveW * 0.22, -waveH + bob, 0, bob * 0.5);
  ctx.quadraticCurveTo(waveW * 0.22, -waveH * 0.85 - bob, waveW * 0.5, bob);
  ctx.stroke();

  // Occasional salvage / recovery vessel bobbing gently on the sea
  if ((hv % 6) === 0 && (!isMapView || s > 0.9)) {
    const shipW = 6.2 * s;
    const shipH = 1.6 * s;
    const tilt = Math.sin(timeSec * 1.6 + (hv & 15)) * 0.06;
    ctx.save();
    ctx.translate(0, bob - 0.15 * s);
    ctx.rotate(tilt);
    ctx.fillStyle = '#1c344a';
    ctx.strokeStyle = '#7ab8e6';
    ctx.lineWidth = Math.max(0.85, 0.08 * s);
    ctx.beginPath();
    ctx.moveTo(-shipW * 0.5, -shipH * 0.85);
    ctx.lineTo(shipW * 0.52, -shipH * 0.85);
    ctx.lineTo(shipW * 0.36, 0.2 * s);
    ctx.lineTo(-shipW * 0.42, 0.2 * s);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bridge superstructure + crane + tiny amber running light
    ctx.fillStyle = '#2c4c68';
    ctx.fillRect(-shipW * 0.34, -shipH * 1.8, shipW * 0.28, shipH * 0.95);
    ctx.strokeRect(-shipW * 0.34, -shipH * 1.8, shipW * 0.28, shipH * 0.95);
    ctx.fillStyle = '#f5b942';
    ctx.beginPath();
    ctx.arc(-shipW * 0.2, -shipH * 2.05, Math.max(1.1, 0.18 * s), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function drawSecondaryLaunchPad(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  theta: number,
  s: number,
  unlocked: boolean,
  timeSec: number
): void {
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(theta);
  const accent = unlocked ? '#3ce396' : '#58728c';
  ctx.fillStyle = '#17293a';
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(1, 0.09 * s);
  ctx.fillRect(-4 * s, -0.8 * s, 8 * s, 1.2 * s);
  ctx.strokeRect(-4 * s, -0.8 * s, 8 * s, 1.2 * s);

  // Compact mini-gantry
  ctx.strokeStyle = accent;
  ctx.beginPath();
  ctx.moveTo(-2.6 * s, -0.8 * s);
  ctx.lineTo(-2.6 * s, -6.5 * s);
  ctx.lineTo(-1.4 * s, -6.5 * s);
  ctx.lineTo(-1.4 * s, -0.8 * s);
  ctx.stroke();

  if (unlocked) {
    const pulse = 0.45 + 0.55 * Math.sin(timeSec * 3.0);
    ctx.fillStyle = `rgba(60, 227, 150, ${pulse.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(-2.0 * s, -7.1 * s, Math.max(1.8, 0.26 * s), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Local flat-tangent biome terrain renderer used when zoomed close to surface on 1:1 Earth scale.
 */
function drawEarthScaleHorizon(ctx: CanvasRenderingContext2D, opts: PlanetWorldOptions): void {
  const { width: w, height: h, planetRadiusM, atmosphereHeightM, ppm, timeSec, camX, camY, craftPos } = opts;
  const alt = opts.altitude ?? 0;
  if (!craftPos || alt > atmosphereHeightM * 1.4) return;

  const r = Math.max(1, Math.hypot(craftPos.x, craftPos.y));
  const ux = craftPos.x / r;
  const uy = craftPos.y / r;
  const surfX = ux * planetRadiusM;
  const surfY = uy * planetRadiusM;
  const theta = normalizeAngle(Math.atan2(craftPos.x, craftPos.y));
  const zone = getSurfaceZoneAtAngle(theta);

  const hw = w * 0.5;
  const hh = h * 0.5;
  const baseSX = hw + (surfX - camX) * ppm;
  const baseSY = hh - (surfY - camY) * ppm;

  ctx.save();
  ctx.translate(baseSX, baseSY);
  ctx.rotate(theta);

  const spanPx = Math.hypot(w, h) * 1.2;
  // Subsurface crust fill below y = 0
  const groundGrad = ctx.createLinearGradient(0, 0, 0, spanPx * 0.6);
  groundGrad.addColorStop(0, zone.kind === 'ocean' ? '#133c63' : zone.kind === 'mountains' ? '#252a42' : '#132a38');
  groundGrad.addColorStop(1, '#08131f');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(-spanPx, 0, spanPx * 2, spanPx);

  // Atmosphere horizon haze right above ground
  const hazeH = Math.min(260, Math.max(60, atmosphereHeightM * ppm * 0.08));
  const haze = ctx.createLinearGradient(0, 0, 0, -hazeH);
  haze.addColorStop(0, 'rgba(66, 178, 245, 0.22)');
  haze.addColorStop(1, 'rgba(66, 178, 245, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(-spanPx, -hazeH, spanPx * 2, hazeH);

  // Biome features along local tangent
  const arcCenterM = theta * planetRadiusM;
  if (zone.kind === 'spaceport' && Math.abs(shortestAngleDiff(theta, 0)) * planetRadiusM < 200) {
    const padOffsetM = -shortestAngleDiff(theta, 0) * planetRadiusM;
    drawHomeSpaceportComplex(ctx, padOffsetM * ppm, 0, 0, ppm, timeSec, false);
  } else {
    const stepM = zone.kind === 'restricted' ? 16 : zone.kind === 'mountains' ? 24 : 30;
    const halfWorldM = (spanPx / Math.max(0.1, ppm)) * 0.65;
    const iMin = Math.floor((arcCenterM - halfWorldM) / stepM);
    const iMax = Math.ceil((arcCenterM + halfWorldM) / stepM);
    for (let i = iMin; i <= iMax; i++) {
      const lx = (i * stepM - arcCenterM) * ppm;
      const hv = hash1D(i, 409);
      if (zone.kind === 'restricted') {
        drawMetroBuilding(ctx, lx, 0, 0, ppm, hv, timeSec, ppm, false);
      } else if (zone.kind === 'mountains') {
        drawMountainPeak(ctx, lx, 0, 0, ppm, hv, false);
      } else if (zone.kind === 'plains') {
        drawPlainsFeature(ctx, lx, 0, 0, ppm, hv, timeSec, false);
      } else if (zone.kind === 'ocean') {
        drawOceanFeature(ctx, lx, 0, 0, ppm, hv, timeSec, false);
      }
    }
  }

  // Crisp surface accent line
  ctx.strokeStyle = zone.color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-spanPx, 0);
  ctx.lineTo(spanPx, 0);
  ctx.stroke();

  ctx.restore();
}

export interface OrbitalDustOptions {
  width: number;
  height: number;
  camX: number;
  camY: number;
  ppm: number;
  timeSec: number;
  currentDustDensity: number;
  currentSpeed: number;
  craftVel: { x: number; y: number };
  toSX: (wx: number) => number;
  toSY: (wy: number) => number;
}

/**
 * Renders ambient <1cm orbital micro-dust particles with a delicate, solar-glint
 * glimmer/sparkle effect so tiny harvestable particulate clouds catch the eye cleanly.
 */
export function drawGlimmeringOrbitalDust(ctx: CanvasRenderingContext2D, opts: OrbitalDustOptions): void {
  const { width: w, height: h, camX, camY, ppm, timeSec, currentDustDensity, currentSpeed, craftVel, toSX, toSY } = opts;
  if (ppm <= 1.3 || currentDustDensity <= 0.05) return;

  const zoomFade = clamp((ppm - 1.3) / 1.8, 0.25, 1.0);
  const cell = ppm > 12 ? 9.5 : ppm > 4.5 ? 16.5 : 27;
  const hw = w * 0.5;
  const hh = h * 0.5;
  const minCX = Math.floor((camX - hw / ppm) / cell) - 1;
  const maxCX = Math.ceil((camX + hw / ppm) / cell) + 1;
  const minCY = Math.floor((camY - hh / ppm) / cell) - 1;
  const maxCY = Math.ceil((camY + hh / ppm) / cell) + 1;

  // Guard against overly huge cell loops if window is huge at awkward zoom
  if ((maxCX - minCX) * (maxCY - minCY) > 3600) return;

  const baseAlpha = Math.min(0.72, 0.22 + currentDustDensity * 0.26) * zoomFade;
  const streakScale = Math.min(0.032, 0.012 * (ppm / 18));
  const occThreshold = Math.min(0.94, currentDustDensity * 0.64);

  ctx.save();
  for (let cx = minCX; cx <= maxCX; cx++) {
    for (let cy = minCY; cy <= maxCY; cy++) {
      const hv = hash2D(cx, cy, 513);
      const u1 = u01(hv, 0);
      if (u1 > occThreshold) continue;
      const u2 = u01(hv, 12);

      const wx = (cx + u1) * cell;
      const wy = (cy + u2) * cell;
      const sx = toSX(wx);
      const sy = toSY(wy);
      if (sx < -12 || sx > w + 12 || sy < -12 || sy > h + 12) continue;

      // Per-grain solar twinkle / glimmer pulse (calm most of the time, crisp occasional sparkle!)
      const phase = u01(hv, 20) * Math.PI * 2;
      const freq = 1.6 + u01(hv, 6) * 2.4;
      const wave = 0.5 + 0.5 * Math.sin(timeSec * freq + phase);
      const glint = wave * wave * wave * wave; // delicate solar flash

      const tintSel = hv & 3;
      const rgb =
        tintSel === 0
          ? '255, 224, 148' // warm sunlit gold dust
          : tintSel === 1
            ? '150, 232, 255' // ice cyan aluminum fleck
            : tintSel === 2
              ? '232, 245, 255' // silver-white glint
              : '245, 200, 120'; // amber paint chip

      const dotAlpha = clamp(baseAlpha * (0.7 + glint * 0.72), 0.12, 0.96);
      const dotR = (0.9 + u01(hv, 16) * 0.55) * (1 + glint * 0.45);

      // Subtle motion micro-streak when cruising
      if (currentSpeed > 25) {
        ctx.strokeStyle = `rgba(${rgb}, ${(dotAlpha * 0.34).toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - craftVel.x * streakScale, sy + craftVel.y * streakScale);
        ctx.stroke();
      }

      // Soft glimmer halo + crisp 4-point specular sparkle when catching sunlight!
      if (glint > 0.22) {
        const sparkStrength = (glint - 0.22) / 0.78;
        const haloR = 2.6 + sparkStrength * 2.5;
        ctx.fillStyle = `rgba(${rgb}, ${(sparkStrength * 0.18 * zoomFade).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, haloR, 0, Math.PI * 2);
        ctx.fill();

        const arm = (2.5 + sparkStrength * 3.8) * (ppm > 8 ? 1 : 0.8);
        ctx.strokeStyle = `rgba(255, 252, 240, ${(sparkStrength * 0.64 * zoomFade).toFixed(3)})`;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      }

      // Crisp dust fleck core
      ctx.fillStyle = `rgba(${rgb}, ${dotAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Adds a very light tumbling specular glint to discrete micro-debris pieces
 * so tiny metallic fragments subtly catch sunlight as they spin.
 */
export function drawMicroDebrisGlint(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  rPx: number,
  angle: number,
  timeSec: number,
  seed: number
): void {
  const wave = 0.5 + 0.5 * Math.sin(angle * 2 + timeSec * 2.2 + seed);
  const glint = wave * wave * wave * wave;
  if (glint < 0.34) return;
  const strength = (glint - 0.34) / 0.66;
  const arm = Math.max(3.2, rPx * 2.2 + strength * 3.4);

  ctx.save();
  ctx.strokeStyle = `rgba(255, 248, 224, ${(strength * 0.68).toFixed(3)})`;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(sx - arm, sy);
  ctx.lineTo(sx + arm, sy);
  ctx.moveTo(sx, sy - arm);
  ctx.lineTo(sx, sy + arm);
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the subtle Easter-Egg Moon on the far outskirts beyond GEO.
 * Unlabeled and quiet so it looks like background atmosphere when its edge
 * peeks into the far corner of a zoomed-out map — until a curious pilot flies out to it!
 */
export function drawOutskirtsMoon(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  radPx: number,
  viewW: number,
  viewH: number
): void {
  if (radPx < 2 || sx + radPx < -20 || sx - radPx > viewW + 20 || sy + radPx < -20 || sy - radPx > viewH + 20) {
    return;
  }
  ctx.save();
  const grad = ctx.createRadialGradient(
    sx - radPx * 0.32,
    sy - radPx * 0.28,
    radPx * 0.08,
    sx,
    sy,
    radPx
  );
  grad.addColorStop(0, '#465264');
  grad.addColorStop(0.55, '#2b3340');
  grad.addColorStop(1, '#141b25');

  ctx.beginPath();
  ctx.arc(sx, sy, radPx, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(154, 174, 200, 0.26)';
  ctx.lineWidth = Math.max(1, Math.min(2.2, radPx * 0.02));
  ctx.stroke();

  // Subtle lunar maria & craters clipped inside the lunar limb
  ctx.clip();
  const craters = [
    { ox: -0.28, oy: -0.18, r: 0.22 },
    { ox: 0.16, oy: -0.32, r: 0.14 },
    { ox: 0.24, oy: 0.18, r: 0.26 },
    { ox: -0.12, oy: 0.34, r: 0.16 },
    { ox: -0.44, oy: 0.14, r: 0.12 },
    { ox: 0.02, oy: 0.04, r: 0.1 },
  ];
  for (const c of craters) {
    ctx.fillStyle = 'rgba(15, 22, 32, 0.34)';
    ctx.strokeStyle = 'rgba(176, 194, 218, 0.16)';
    ctx.lineWidth = Math.max(0.8, radPx * 0.012);
    ctx.beginPath();
    ctx.arc(sx + c.ox * radPx, sy + c.oy * radPx, c.r * radPx, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export interface SpeedTrailStyle {
  rgb: string;
  lengthPx: number;
  alpha: number;
  widthPx: number;
  tier: 'calm' | 'brisk' | 'fast';
}

/**
 * Computes trail color, length, and opacity purely from relative speed (m/s):
 * - Calm (< 16 m/s): short cool ice-cyan wisp (safe to scoop)
 * - Brisk (16–40 m/s): medium warm gold/amber streak (match velocity)
 * - Fast (>= 40 m/s): long hot orange-crimson razor trail (impact hazard!)
 */
export function getSpeedTrailStyle(speedMps: number, ppm: number, ejected = false): SpeedTrailStyle {
  const spd = Math.max(0, speedMps);
  const zoomScale = clamp(ppm / 11, 0.34, 1.2);
  const lengthPx = clamp((2.5 + spd * 0.46) * zoomScale, 2.5, 58);
  const alpha = clamp(0.18 + (spd / 72) * 0.56, 0.16, 0.8);
  const widthPx = clamp(0.95 + (spd / 85) * 1.15, 0.9, 2.3);

  if (ejected) {
    return { rgb: '60, 227, 150', lengthPx, alpha, widthPx, tier: spd >= 40 ? 'fast' : spd >= 16 ? 'brisk' : 'calm' };
  }

  if (spd < 16) {
    return { rgb: '142, 228, 255', lengthPx, alpha, widthPx, tier: 'calm' };
  }
  if (spd < 40) {
    const t = (spd - 16) / 24;
    const r = Math.round(142 + (255 - 142) * t);
    const g = Math.round(228 + (182 - 228) * t);
    const b = Math.round(255 + (82 - 255) * t);
    return { rgb: `${r}, ${g}, ${b}`, lengthPx, alpha, widthPx, tier: 'brisk' };
  }
  const t = clamp((spd - 40) / 48, 0, 1);
  const r = 255;
  const g = Math.round(162 + (68 - 162) * t);
  const b = Math.round(74 + (104 - 74) * t);
  return { rgb: `${r}, ${g}, ${b}`, lengthPx, alpha, widthPx, tier: 'fast' };
}

/**
 * Draws a tapered, speed-colored motion trail behind any moving orbital object.
 */
export function drawSpeedMotionTrail(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  vx: number,
  vy: number,
  ppm: number,
  ejected = false,
  lengthMul = 1.0,
  colorSpeedOverride?: number
): SpeedTrailStyle {
  const spd = Math.hypot(vx, vy);
  const styleSpeed = colorSpeedOverride !== undefined ? colorSpeedOverride : spd;
  const style = getSpeedTrailStyle(styleSpeed, ppm, ejected);
  if (spd < 2.2) return style;

  const len = style.lengthPx * lengthMul;
  if (len < 2.2) return style;

  // Screen-space velocity direction (+Y world is -Y screen)
  const dirX = vx / spd;
  const dirY = -vy / spd;
  const tx = sx - dirX * len;
  const ty = sy - dirY * len;

  const grad = ctx.createLinearGradient(sx, sy, tx, ty);
  grad.addColorStop(0, `rgba(${style.rgb}, ${style.alpha.toFixed(3)})`);
  grad.addColorStop(0.45, `rgba(${style.rgb}, ${(style.alpha * 0.36).toFixed(3)})`);
  grad.addColorStop(1, `rgba(${style.rgb}, 0)`);

  ctx.save();
  ctx.strokeStyle = grad;
  ctx.lineWidth = style.widthPx;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(tx, ty);
  ctx.stroke();
  ctx.restore();
  return style;
}

/**
 * Renders a stylized tracked catalog target icon on zoomed-out map views:
 * filled purple (or crimson for PLY-#### wrecks) core square framed by a
 * crisp dashed targeting outline and subtle glow halo for instant readability.
 */
export function drawTrackedMapObjectIcon(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  isPlayerWreck: boolean,
  dragSailDeployed = false
): void {
  const coreFill = isPlayerWreck ? '#ff5c6c' : '#b191ff';
  const frameStroke = dragSailDeployed ? '#ff9b6a' : isPlayerWreck ? '#ff8a96' : '#d2beff';
  const glowFill = isPlayerWreck ? 'rgba(255, 92, 108, 0.24)' : 'rgba(177, 145, 255, 0.24)';

  ctx.save();
  // Subtle glow aura behind tracked object
  ctx.fillStyle = glowFill;
  ctx.beginPath();
  ctx.arc(sx, sy, 8.2, 0, Math.PI * 2);
  ctx.fill();

  // Outer dashed targeting outline square
  ctx.strokeStyle = frameStroke;
  ctx.lineWidth = 1.25;
  ctx.setLineDash([3, 2.2]);
  ctx.strokeRect(sx - 6.5, sy - 6.5, 13, 13);
  ctx.setLineDash([]);

  // Crisp inner solid square + bright center glint
  ctx.fillStyle = coreFill;
  ctx.fillRect(sx - 2.8, sy - 2.8, 5.6, 5.6);
  ctx.fillStyle = isPlayerWreck ? '#ffe0e4' : '#f2ebff';
  ctx.fillRect(sx - 0.9, sy - 0.9, 1.8, 1.8);
  ctx.restore();
}

export interface MovingDebrisVisualOptions {
  sx: number;
  sy: number;
  rPx: number;
  tier: 'micro' | 'small' | 'medium';
  id: string;
  angle: number;
  relVx: number;
  relVy: number;
  colorSpeedOverride?: number;
  ppm: number;
  timeSec: number;
  color: string;
  ejected: boolean;
}

/**
 * Renders moving micro/small/medium orbital debris so tiny objects harmonize with
 * the glimmering orbital dust (faceted glinting specks & shards rather than plain circles)
 * accompanied by a speed-length, speed-colored motion trail!
 */
export function drawSparklingMovingDebris(ctx: CanvasRenderingContext2D, opts: MovingDebrisVisualOptions): void {
  const { sx, sy, rPx, tier, id, angle, relVx, relVy, colorSpeedOverride, ppm, timeSec, color, ejected } = opts;

  // Deterministic hash from debris ID
  let seed = 2166136261;
  for (let i = 0; i < id.length; i++) {
    seed = Math.imul(seed ^ id.charCodeAt(i), 16777619);
  }
  const hv = seed >>> 0;

  // 1. Speed-scaled, speed-colored tapered motion trail
  const trailMul = tier === 'micro' ? 0.85 : tier === 'small' ? 1.0 : 1.12;
  const trail = drawSpeedMotionTrail(ctx, sx, sy, relVx, relVy, ppm, ejected, trailMul, colorSpeedOverride);

  // Per-object solar glint pulse (driven by real spin angle + elapsed time)
  const phase = u01(hv, 4) * Math.PI * 2;
  const wave = 0.5 + 0.5 * Math.sin(angle * 1.9 + timeSec * 2.5 + phase);
  const glint = wave * wave * wave * wave;

  // Determine dust-harmonized RGB tint
  let rgb = '174, 232, 255';
  if (ejected) {
    rgb = '60, 227, 150';
  } else if (trail.tier === 'fast') {
    rgb = trail.rgb;
  } else {
    const pick = hv & 3;
    rgb =
      pick === 0
        ? '255, 226, 152'
        : pick === 1
          ? '158, 234, 255'
          : pick === 2
            ? '236, 246, 255'
            : '245, 200, 122';
  }

  ctx.save();

  if (tier === 'micro') {
    // Glimmering crystalline dust fleck (replaces plain circle!)
    const coreR = clamp(rPx * 0.95, 1.3, 2.8);

    // Soft halo
    ctx.fillStyle = `rgba(${rgb}, ${(0.18 + glint * 0.24).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, coreR * 2.15 + glint * 1.6, 0, Math.PI * 2);
    ctx.fill();

    // Specular 4-point solar sparkle
    if (glint > 0.16 || ppm > 6) {
      const sp = clamp((glint - 0.12) / 0.88, 0.2, 1.0);
      const arm = coreR * 1.7 + sp * 3.8;
      ctx.strokeStyle = `rgba(255, 252, 240, ${(0.34 + sp * 0.54).toFixed(3)})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(sx - arm, sy);
      ctx.lineTo(sx + arm, sy);
      ctx.moveTo(sx, sy - arm);
      ctx.lineTo(sx, sy + arm);
      ctx.stroke();
    }

    // Rotated crystalline diamond core
    ctx.translate(sx, sy);
    ctx.rotate(-angle);
    ctx.fillStyle = `rgba(${rgb}, 0.95)`;
    ctx.beginPath();
    ctx.moveTo(0, -coreR * 1.25);
    ctx.lineTo(coreR * 0.85, 0);
    ctx.lineTo(0, coreR * 1.25);
    ctx.lineTo(-coreR * 0.85, 0);
    ctx.closePath();
    ctx.fill();
  } else if (tier === 'small') {
    // Angular glinting metallic shard / irregular faceted fragment
    const shardR = clamp(rPx, 2.2, 7.5);

    // Subtle speed/glint aura
    ctx.fillStyle = `rgba(${rgb}, ${(0.14 + glint * 0.2).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, shardR * 1.85 + glint * 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Irregular 5-point faceted polygon shard
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(-angle);
    ctx.beginPath();
    const verts = 5;
    for (let k = 0; k < verts; k++) {
      const a = (k / verts) * Math.PI * 2 + u01(hv, k * 4) * 0.45;
      const rad = shardR * (0.62 + u01(hv, (k * 5 + 3) % 24) * 0.56);
      const vx = Math.cos(a) * rad;
      const vy = Math.sin(a) * rad;
      if (k === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fillStyle = ejected
      ? 'rgba(60, 227, 150, 0.72)'
      : trail.tier === 'fast'
        ? `rgba(${trail.rgb}, 0.82)`
        : `rgba(${rgb}, 0.78)`;
    ctx.strokeStyle = 'rgba(244, 250, 255, 0.85)';
    ctx.lineWidth = 0.95;
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Crisp specular glint star on tumbling shard corner
    if (glint > 0.26) {
      const sp = (glint - 0.26) / 0.74;
      const arm = shardR * 0.95 + sp * 4.4;
      ctx.strokeStyle = `rgba(255, 252, 238, ${(0.36 + sp * 0.56).toFixed(3)})`;
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(sx - arm, sy);
      ctx.lineTo(sx + arm, sy);
      ctx.moveTo(sx, sy - arm);
      ctx.lineTo(sx, sy + arm);
      ctx.stroke();
    }
  } else {
    // Medium structural panel fragment (chamfered alloy plate + glint)
    const w2 = Math.max(2.6, rPx);
    const h2 = Math.max(1.8, rPx * 0.65);
    const ch = Math.min(w2, h2) * 0.34;
    ctx.translate(sx, sy);
    ctx.rotate(-angle);
    ctx.beginPath();
    ctx.moveTo(-w2 + ch, -h2);
    ctx.lineTo(w2 - ch, -h2);
    ctx.lineTo(w2, -h2 + ch);
    ctx.lineTo(w2, h2 - ch);
    ctx.lineTo(w2 - ch, h2);
    ctx.lineTo(-w2 + ch, h2);
    ctx.lineTo(-w2, h2 - ch);
    ctx.lineTo(-w2, -h2 + ch);
    ctx.closePath();
    ctx.fillStyle = 'rgba(181, 204, 224, 0.36)';
    ctx.strokeStyle = ejected ? '#3ce396' : trail.tier === 'fast' ? `rgb(${trail.rgb})` : color;
    ctx.lineWidth = 1.45;
    ctx.fill();
    ctx.stroke();

    // Bright edge highlight
    if (glint > 0.32 && ppm > 4) {
      ctx.strokeStyle = `rgba(255, 250, 230, ${((glint - 0.32) * 1.1).toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-w2 + ch, -h2);
      ctx.lineTo(w2 - ch, -h2);
      ctx.stroke();
    }
  }

  ctx.restore();
}
