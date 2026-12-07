import { AccessibilitySettings, ColorblindMode, GameState } from './types';

export interface SemanticPalette {
  label: string;
  description: string;
  good: string; // safe, prograde, capture, landed
  warn: string; // caution, retrograde, medium speed
  bad: string; // hazard, high tension, critical damage
  cyan: string; // primary info, trajectory, nav
  violet: string; // catalog, magnetic, research
  shellColors: [string, string, string, string, string];
}

export const COLORBLIND_PALETTES: Record<ColorblindMode, SemanticPalette> = {
  none: {
    label: 'Default',
    description: 'Standard orbital blueprint palette (cyan / emerald / amber / coral).',
    good: '#3ce396',
    warn: '#f5b942',
    bad: '#ff5c6c',
    cyan: '#38d9f5',
    violet: '#b191ff',
    shellColors: ['#38d9f5', '#3ce396', '#ff8b3d', '#b191ff', '#f5b942'],
  },
  deuteranopia: {
    label: 'Deuteranopia (Red-Green)',
    description: 'High-separation blue / gold / magenta-orange palette for green-weak vision.',
    good: '#4cc3ff',
    warn: '#ffd147',
    bad: '#ff5ea8',
    cyan: '#7be3ff',
    violet: '#b4a7ff',
    shellColors: ['#4cc3ff', '#8ae6ff', '#ffd147', '#c59bff', '#ff5ea8'],
  },
  protanopia: {
    label: 'Protanopia (Red-Weak)',
    description: 'Bright cyan / lemon-gold / electric magenta palette avoiding red-dark confusion.',
    good: '#38e8ff',
    warn: '#ffe052',
    bad: '#f75ce6',
    cyan: '#70c8ff',
    violet: '#b8b0ff',
    shellColors: ['#38e8ff', '#80d0ff', '#ffe052', '#c8b4ff', '#f75ce6'],
  },
  tritanopia: {
    label: 'Tritanopia (Blue-Yellow)',
    description: 'Turquoise / soft rose / crimson-red palette avoiding blue-yellow overlap.',
    good: '#2de6c5',
    warn: '#ff96a8',
    bad: '#ff3b52',
    cyan: '#6ef5e0',
    violet: '#ffa6d0',
    shellColors: ['#2de6c5', '#7ef7e4', '#ff96a8', '#ff647f', '#ff3b52'],
  },
  high_contrast: {
    label: 'High Contrast',
    description: 'Maximum luminance contrast across text, HUD indicators, and orbital trails.',
    good: '#00ff99',
    warn: '#ffee33',
    bad: '#ff3b4e',
    cyan: '#44f2ff',
    violet: '#ddb8ff',
    shellColors: ['#44f2ff', '#00ff99', '#ffee33', '#ddb8ff', '#ff3b4e'],
  },
};

let cachedPrefersReduced: boolean | null = null;
function detectPrefersReducedMotion(): boolean {
  if (cachedPrefersReduced !== null) return cachedPrefersReduced;
  cachedPrefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return cachedPrefersReduced;
}

export function createDefaultAccessibility(): AccessibilitySettings {
  const prefersReduced = detectPrefersReducedMotion();

  return {
    autoGrabEnabled: true,
    autoDeployTactical: false,
    autoSlowOnRelic: true,
    thermalAutoBrake: true,
    defaultGuidance: true,
    defaultSas: true,
    defaultAutoDefense: true,
    slowMoToggleMode: false,
    screenShakeIntensity: prefersReduced ? 0 : 1,
    reducedMotion: prefersReduced,
    simpleHud: false,
    colorblindMode: 'none',
    uiScale: 1.0,
    readableFont: false,
    visualAudioCues: false,
    physicsTolerance: 1.0,
  };
}

export function getAccessibility(state?: Partial<GameState> | null): AccessibilitySettings {
  const base = createDefaultAccessibility();
  const saved = state?.accessibility;
  if (!saved) return base;
  return {
    autoGrabEnabled: saved.autoGrabEnabled ?? base.autoGrabEnabled,
    autoDeployTactical: Boolean(saved.autoDeployTactical),
    autoSlowOnRelic: saved.autoSlowOnRelic ?? base.autoSlowOnRelic,
    thermalAutoBrake: saved.thermalAutoBrake ?? base.thermalAutoBrake,
    defaultGuidance: saved.defaultGuidance ?? base.defaultGuidance,
    defaultSas: saved.defaultSas ?? base.defaultSas,
    defaultAutoDefense: saved.defaultAutoDefense ?? base.defaultAutoDefense,
    slowMoToggleMode: Boolean(saved.slowMoToggleMode),
    screenShakeIntensity:
      typeof saved.screenShakeIntensity === 'number'
        ? Math.max(0, Math.min(1, saved.screenShakeIntensity))
        : base.screenShakeIntensity,
    reducedMotion: Boolean(saved.reducedMotion),
    simpleHud: Boolean(saved.simpleHud),
    colorblindMode:
      saved.colorblindMode && saved.colorblindMode in COLORBLIND_PALETTES
        ? saved.colorblindMode
        : 'none',
    uiScale:
      typeof saved.uiScale === 'number'
        ? Math.max(0.9, Math.min(1.25, saved.uiScale))
        : base.uiScale,
    readableFont: Boolean(saved.readableFont),
    visualAudioCues: Boolean(saved.visualAudioCues),
    physicsTolerance:
      typeof saved.physicsTolerance === 'number'
        ? Math.max(0.5, Math.min(1.5, saved.physicsTolerance))
        : base.physicsTolerance,
  };
}

export function getColorblindPalette(mode?: ColorblindMode): SemanticPalette {
  return COLORBLIND_PALETTES[mode ?? 'none'] ?? COLORBLIND_PALETTES.none;
}

export function applyAccessibilityDocumentAttrs(acc: AccessibilitySettings): void {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const el = document.documentElement;
  el.setAttribute('data-cb-mode', acc.colorblindMode);
  el.style.setProperty('--ui-scale', acc.uiScale.toFixed(2));
  el.style.fontSize = `${Math.round(acc.uiScale * 100)}%`;
  if (acc.reducedMotion) el.setAttribute('data-reduced-motion', '1');
  else el.removeAttribute('data-reduced-motion');
  if (acc.simpleHud) el.setAttribute('data-simple-hud', '1');
  else el.removeAttribute('data-simple-hud');
  if (acc.readableFont) el.setAttribute('data-readable-font', '1');
  else el.removeAttribute('data-readable-font');
}
