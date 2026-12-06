import {
  AutomatedLaunchSite,
  OrbitalShell,
  PanelMaterialId,
  PanelMaterialSpec,
  ScaleConfig,
  SurfaceZone,
} from './types';

export const PANEL_MATERIALS: Record<PanelMaterialId, PanelMaterialSpec> = {
  cork: {
    id: 'cork',
    name: 'Thick Cork',
    description: 'Absorbs and embeds 1 mm–10 cm micro-debris on contact. Light, forgiving, wears down as it fills.',
    densityPerMeter: 14,
    costPerMeter: 28,
    hpPerThickness: 120,
    captureKind: 'embed',
    maxEmbedSpeed: 48,
    restitution: 0.08,
    friction: 0.9,
    maxCapacityPerMeter: 10,
    stroke: '#e3a857',
    fill: 'rgba(227, 168, 87, 0.28)',
    hatch: 'dots',
  },
  aluminum: {
    id: 'aluminum',
    name: 'Sheet Aluminum',
    description: 'Cheap, lightweight scoop walls and funnels. Good for guiding slow junk; dents under high-speed bolts.',
    densityPerMeter: 22,
    costPerMeter: 22,
    hpPerThickness: 110,
    captureKind: 'bounce',
    maxEmbedSpeed: 0,
    restitution: 0.32,
    friction: 0.45,
    maxCapacityPerMeter: 0,
    stroke: '#9ec5e6',
    fill: 'rgba(158, 197, 230, 0.2)',
    hatch: 'diag',
  },
  steel: {
    id: 'steel',
    name: 'Plate Steel',
    description: 'Heavy but rugged funnel walls that shrug off 10 cm bolts and keep tumbling scrap contained.',
    densityPerMeter: 46,
    costPerMeter: 45,
    hpPerThickness: 260,
    captureKind: 'bounce',
    maxEmbedSpeed: 0,
    restitution: 0.22,
    friction: 0.65,
    maxCapacityPerMeter: 0,
    stroke: '#7e9cb5',
    fill: 'rgba(126, 156, 181, 0.3)',
    hatch: 'cross',
  },
  aerogel: {
    id: 'aerogel',
    name: 'Silica Aerogel',
    description: 'Ultra-light translucent capture foam. Traps high-speed micro-shrapnel with minimal momentum shock.',
    densityPerMeter: 7,
    costPerMeter: 95,
    hpPerThickness: 95,
    captureKind: 'embed',
    maxEmbedSpeed: 105,
    restitution: 0.02,
    friction: 0.95,
    maxCapacityPerMeter: 22,
    unlockTechId: 'tech_aerogel',
    stroke: '#6ce8ff',
    fill: 'rgba(108, 232, 255, 0.24)',
    hatch: 'foam',
  },
  whipple: {
    id: 'whipple',
    name: 'Whipple Shield',
    description: 'Spaced hypervelocity armor. Vaporizes incoming bolts on contact without shattering your craft.',
    densityPerMeter: 36,
    costPerMeter: 130,
    hpPerThickness: 480,
    captureKind: 'shield',
    maxEmbedSpeed: 0,
    restitution: 0.15,
    friction: 0.4,
    maxCapacityPerMeter: 0,
    unlockTechId: 'tech_whipple',
    stroke: '#ff9b6a',
    fill: 'rgba(255, 155, 106, 0.25)',
    hatch: 'double',
  },
};

export const SURFACE_ZONES: SurfaceZone[] = [
  {
    id: 'spaceport_home',
    name: 'Home Spaceport',
    kind: 'spaceport',
    startAngle: -0.22,
    endAngle: 0.22,
    salvageMultiplier: 1.0,
    recoveryFee: 15,
    partReuseRatio: 0.92,
    finePerImpact: 0,
    color: '#3ce396',
  },
  {
    id: 'east_plains',
    name: 'East Steppe Plains',
    kind: 'plains',
    startAngle: 0.22,
    endAngle: 1.05,
    salvageMultiplier: 0.92,
    recoveryFee: 85,
    partReuseRatio: 0.65,
    finePerImpact: 0,
    color: '#88c973',
  },
  {
    id: 'pacific_basin',
    name: 'Open Ocean Corridor',
    kind: 'ocean',
    startAngle: 1.05,
    endAngle: 2.55,
    salvageMultiplier: 0.72, // mitigated when cargo bay is sealed
    recoveryFee: 210,
    partReuseRatio: 0.45,
    finePerImpact: 0,
    color: '#2b7cc4',
  },
  {
    id: 'south_ridge',
    name: 'Polar Ridge Mountains',
    kind: 'mountains',
    startAngle: 2.55,
    endAngle: 3.55,
    salvageMultiplier: 0.78,
    recoveryFee: 360,
    partReuseRatio: 0.35,
    finePerImpact: 0,
    color: '#8e8aa8',
  },
  {
    id: 'metro_belt',
    name: 'Populated Metro Belt',
    kind: 'restricted',
    startAngle: 3.55,
    endAngle: 4.45,
    salvageMultiplier: 0.8,
    recoveryFee: 260,
    partReuseRatio: 0.5,
    finePerImpact: 450,
    color: '#e5626e',
  },
  {
    id: 'west_ocean',
    name: 'West Shelf Sea',
    kind: 'ocean',
    startAngle: 4.45,
    endAngle: 5.55,
    salvageMultiplier: 0.75,
    recoveryFee: 190,
    partReuseRatio: 0.48,
    finePerImpact: 0,
    color: '#256ba8',
  },
  {
    id: 'west_plains',
    name: 'Approach Flats',
    kind: 'plains',
    startAngle: 5.55,
    endAngle: Math.PI * 2 - 0.22,
    salvageMultiplier: 0.94,
    recoveryFee: 70,
    partReuseRatio: 0.7,
    finePerImpact: 0,
    color: '#76bf7c',
  },
];

export function normalizeAngle(rad: number): number {
  let a = rad % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

export function getSurfaceZoneAtAngle(rad: number): SurfaceZone {
  const a = normalizeAngle(rad);
  for (const z of SURFACE_ZONES) {
    const start = normalizeAngle(z.startAngle);
    const end = normalizeAngle(z.endAngle);
    if (start <= end) {
      if (a >= start && a < end) return z;
    } else {
      if (a >= start || a < end) return z;
    }
  }
  return SURFACE_ZONES[0];
}

export function makeShellsForRadius(planetRadius: number): OrbitalShell[] {
  // Scale altitudes cleanly relative to planet radius, tuned for compact default (R=1800m)
  // and realistic ratios up to Earth scale (R=6,371,000m).
  const isEarthLike = planetRadius >= 500_000;
  if (isEarthLike) {
    const s = planetRadius / 6_371_000;
    return [
      {
        id: 'vleo',
        name: 'VLEO Dust Band',
        code: 'VLEO',
        minAlt: Math.round(180_000 * s),
        maxAlt: Math.round(320_000 * s),
        targetAlt: Math.round(240_000 * s),
        smallDebrisCount: 160,
        catalogObjectCount: 14,
        dustDensity: 1.15,
        hazardRating: 0.0,
        hazardLabel: 'LOW · STARTER SAFE',
        retrogradeFraction: 0.04,
        eccentricitySpread: 0.015,
        bountyMultiplier: 1.0,
        color: '#38d9f5',
      },
      {
        id: 'leo',
        name: 'LEO Comm Ring',
        code: 'LEO',
        minAlt: Math.round(380_000 * s),
        maxAlt: Math.round(700_000 * s),
        targetAlt: Math.round(520_000 * s),
        smallDebrisCount: 185,
        catalogObjectCount: 22,
        dustDensity: 1.45,
        hazardRating: 0.2,
        hazardLabel: 'MODERATE · WATCH IMPACTS',
        retrogradeFraction: 0.14,
        eccentricitySpread: 0.03,
        bountyMultiplier: 1.45,
        color: '#4ea8ff',
      },
      {
        id: 'shrapnel',
        name: 'Cross-Orbit Shrapnel Belt',
        code: 'SSO-X',
        minAlt: Math.round(760_000 * s),
        maxAlt: Math.round(1_200_000 * s),
        targetAlt: Math.round(950_000 * s),
        smallDebrisCount: 210,
        catalogObjectCount: 24,
        dustDensity: 1.75,
        hazardRating: 0.9,
        hazardLabel: 'HIGH · WHIPPLE / PD ADVISED',
        retrogradeFraction: 0.42,
        eccentricitySpread: 0.055,
        bountyMultiplier: 2.35,
        color: '#f5b942',
      },
      {
        id: 'meo',
        name: 'MEO Derelict Belt',
        code: 'MEO',
        minAlt: Math.round(1_500_000 * s),
        maxAlt: Math.round(2_400_000 * s),
        targetAlt: Math.round(1_900_000 * s),
        smallDebrisCount: 155,
        catalogObjectCount: 28,
        dustDensity: 0.95,
        hazardRating: 1.25,
        hazardLabel: 'SEVERE · ARMORED RIG ONLY',
        retrogradeFraction: 0.34,
        eccentricitySpread: 0.06,
        bountyMultiplier: 3.25,
        color: '#c48eff',
      },
      {
        id: 'geo',
        name: 'GEO Graveyard',
        code: 'GEO',
        minAlt: Math.round(3_000_000 * s),
        maxAlt: Math.round(4_200_000 * s),
        targetAlt: Math.round(3_600_000 * s),
        smallDebrisCount: 130,
        catalogObjectCount: 30,
        dustDensity: 0.65,
        hazardRating: 1.6,
        hazardLabel: 'EXTREME · HEAVY DEEP-ORBIT',
        retrogradeFraction: 0.38,
        eccentricitySpread: 0.065,
        bountyMultiplier: 4.8,
        color: '#ff7a90',
      },
    ];
  }

  const k = planetRadius / 1800;
  return [
    {
      id: 'vleo',
      name: 'VLEO Dust Band',
      code: 'VLEO',
      minAlt: Math.round(210 * k),
      maxAlt: Math.round(320 * k),
      targetAlt: Math.round(265 * k),
      smallDebrisCount: 165,
      catalogObjectCount: 14,
      dustDensity: 1.15,
      hazardRating: 0.0,
      hazardLabel: 'LOW · STARTER SAFE',
      retrogradeFraction: 0.04,
      eccentricitySpread: 0.025,
      bountyMultiplier: 1.0,
      color: '#38d9f5',
    },
    {
      id: 'leo',
      name: 'LEO Comm Ring',
      code: 'LEO',
      minAlt: Math.round(370 * k),
      maxAlt: Math.round(520 * k),
      targetAlt: Math.round(445 * k),
      smallDebrisCount: 185,
      catalogObjectCount: 22,
      dustDensity: 1.45,
      hazardRating: 0.2,
      hazardLabel: 'MODERATE · WATCH IMPACTS',
      retrogradeFraction: 0.14,
      eccentricitySpread: 0.038,
      bountyMultiplier: 1.5,
      color: '#4ea8ff',
    },
    {
      id: 'shrapnel',
      name: 'Cross-Orbit Shrapnel Belt',
      code: 'SSO-X',
      minAlt: Math.round(580 * k),
      maxAlt: Math.round(760 * k),
      targetAlt: Math.round(670 * k),
      smallDebrisCount: 215,
      catalogObjectCount: 24,
      dustDensity: 1.75,
      hazardRating: 0.9,
      hazardLabel: 'HIGH · WHIPPLE / PD ADVISED',
      retrogradeFraction: 0.42,
      eccentricitySpread: 0.06,
      bountyMultiplier: 2.4,
      color: '#f5b942',
    },
    {
      id: 'meo',
      name: 'MEO Derelict Belt',
      code: 'MEO',
      minAlt: Math.round(840 * k),
      maxAlt: Math.round(1080 * k),
      targetAlt: Math.round(960 * k),
      smallDebrisCount: 155,
      catalogObjectCount: 28,
      dustDensity: 0.95,
      hazardRating: 1.25,
      hazardLabel: 'SEVERE · ARMORED RIG ONLY',
      retrogradeFraction: 0.34,
      eccentricitySpread: 0.065,
      bountyMultiplier: 3.3,
      color: '#c48eff',
    },
    {
      id: 'geo',
      name: 'GEO Graveyard',
      code: 'GEO',
      minAlt: Math.round(1180 * k),
      maxAlt: Math.round(1480 * k),
      targetAlt: Math.round(1330 * k),
      smallDebrisCount: 130,
      catalogObjectCount: 30,
      dustDensity: 0.65,
      hazardRating: 1.6,
      hazardLabel: 'EXTREME · HEAVY DEEP-ORBIT',
      retrogradeFraction: 0.38,
      eccentricitySpread: 0.07,
      bountyMultiplier: 4.8,
      color: '#ff7a90',
    },
  ];
}

export const SCALE_PRESETS: Record<'compact' | 'medium' | 'earth', ScaleConfig> = {
  compact: {
    presetId: 'compact',
    label: 'Compact Arcade-KSP (60–120s runs)',
    planetRadius: 1800,
    surfaceGravity: 9.81,
    atmosphereHeight: 155,
    autoScalePropulsion: true,
    impactSlowMoEnabled: true,
    maxTimeWarp: 8,
    shells: makeShellsForRadius(1800),
  },
  medium: {
    presetId: 'medium',
    label: 'Extended Compact (3–5 min orbits)',
    planetRadius: 9000,
    surfaceGravity: 9.81,
    atmosphereHeight: 750,
    autoScalePropulsion: true,
    impactSlowMoEnabled: true,
    maxTimeWarp: 20,
    shells: makeShellsForRadius(9000),
  },
  earth: {
    presetId: 'earth',
    label: 'Earth Scale (6,371 km floating-origin)',
    planetRadius: 6_371_000,
    surfaceGravity: 9.81,
    atmosphereHeight: 100_000,
    autoScalePropulsion: true,
    impactSlowMoEnabled: true,
    maxTimeWarp: 120,
    shells: makeShellsForRadius(6_371_000),
  },
};

export function getGravitationalParameter(cfg: ScaleConfig): number {
  return cfg.surfaceGravity * cfg.planetRadius * cfg.planetRadius;
}

export function getCircularSpeed(cfg: ScaleConfig, altitude: number): number {
  const mu = getGravitationalParameter(cfg);
  return Math.sqrt(mu / (cfg.planetRadius + altitude));
}

export function getPropulsionScale(cfg: ScaleConfig): { ispMul: number; thrustMul: number } {
  if (!cfg.autoScalePropulsion) return { ispMul: 1, thrustMul: 1 };
  // Reference compact orbital speed at VLEO (~124 m/s)
  const vRef = Math.sqrt((9.81 * 1800 * 1800) / (1800 + 265));
  const vCur = getCircularSpeed(cfg, cfg.shells[0].targetAlt);
  const ratio = vCur / vRef;
  return {
    ispMul: Math.max(1, ratio),
    thrustMul: Math.max(1, Math.pow(ratio, 0.35)),
  };
}

/**
 * Real-world coordinates for the subtle Easter-Egg Moon on the far outskirts beyond GEO.
 * Invisible during normal orbital play and standard Map zoom; when zoomed all the way out
 * on the Map, only its quiet cratered limb peeks into the far upper-right outskirts.
 */
export function getMoonWorldPos(cfg: ScaleConfig): { x: number; y: number; radius: number } {
  const outerMaxAlt = cfg.shells[cfg.shells.length - 1].maxAlt;
  const distFromCenter = cfg.planetRadius + outerMaxAlt * 3.25;
  const angle = 0.62; // far upper-right outskirts (clockwise from North)
  const radius = Math.max(240, cfg.planetRadius * 0.185);
  return {
    x: distFromCenter * Math.sin(angle),
    y: distFromCenter * Math.cos(angle),
    radius,
  };
}

export function createInitialLaunchSites(): AutomatedLaunchSite[] {
  return [
    {
      id: 'pad_home',
      name: 'Pad 01 — Home Spaceport (Manual)',
      angle: 0,
      unlocked: true,
      unlockCost: 0,
      assignedBlueprintName: null,
      provenCashPerCycle: 0,
      provenResearchPerCycle: 0,
      provenDebrisCleared: 0,
      cycleDurationSec: 45,
      cycleProgressSec: 0,
      active: false,
    },
    {
      id: 'pad_east',
      name: 'Pad 02 — Steppe Autonomous Range',
      angle: 0.65,
      unlocked: false,
      unlockCost: 2200,
      assignedBlueprintName: null,
      provenCashPerCycle: 0,
      provenResearchPerCycle: 0,
      provenDebrisCleared: 0,
      cycleDurationSec: 36,
      cycleProgressSec: 0,
      active: false,
    },
    {
      id: 'pad_west',
      name: 'Pad 03 — West Shelf Sea Platform',
      angle: 5.75,
      unlocked: false,
      unlockCost: 4800,
      assignedBlueprintName: null,
      provenCashPerCycle: 0,
      provenResearchPerCycle: 0,
      provenDebrisCleared: 0,
      cycleDurationSec: 30,
      cycleProgressSec: 0,
      active: false,
    },
  ];
}
