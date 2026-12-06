import { CraftBlueprint, GameState, TutorialStep } from './types';

export interface TutorialBuildSpec {
  step: 'build_pod' | 'build_tank' | 'build_engine' | 'build_chute' | 'build_cork';
  stepNum: number;
  totalSteps: number;
  defId: string;
  tab: 'rocket' | 'collector';
  title: string;
  instruction: string;
  groundControlNote: string;
}

export interface TutorialPlanSpec {
  step: 'plan_map' | 'plan_route' | 'plan_fuel';
  stepNum: number;
  totalSteps: number;
  title: string;
  body: string;
  groundControlNote: string;
  ctaLabel: string;
  spotlightSections: string[];
  nextStep: 'plan_route' | 'plan_fuel' | 'flight_ignite';
}

export const TUTORIAL_PLAN_SPECS: Record<TutorialPlanSpec['step'], TutorialPlanSpec> = {
  plan_map: {
    step: 'plan_map',
    stepNum: 1,
    totalSteps: 3,
    title: 'Flightplan Map — Your Planned Orbit & Landing Aim',
    body: 'The dashed cyan arc shows the exact orbit Autopilot will fly. You can drag anywhere around the planet to choose a landing zone — we aimed right at <strong>Home Spaceport</strong> (green) for full salvage value and free refurbishment.',
    groundControlNote: 'Avoid the red Restricted Metro Belt unless you enjoy paperwork and fines.',
    ctaLabel: 'Next: Orbital Rings & Targets →',
    spotlightSections: [],
    nextStep: 'plan_route',
  },
  plan_route: {
    step: 'plan_route',
    stepNum: 2,
    totalSteps: 3,
    title: 'Right Panel — Rings, Cleanup % & Mission Targets',
    body: 'Choose which <strong>Orbital Ring</strong> to sweep on the right (we are starting safely in <strong>VLEO</strong>). Cleaning rings toward <strong>80%</strong> clears the skies, and <strong>Mission Targets</strong> highlight which rings hold active Contracts and ★ Museum Relics.',
    groundControlNote: 'Higher rings pay much bigger bounties, but pack nasty cross-orbit shrapnel—armor up before venturing past LEO!',
    ctaLabel: 'Next: Fuel Margin & Launch →',
    spotlightSections: ['route', 'cleanup', 'targets'],
    nextStep: 'plan_fuel',
  },
  plan_fuel: {
    step: 'plan_fuel',
    stepNum: 3,
    totalSteps: 3,
    title: 'Right Panel — Fuel Margin & Ready for Liftoff',
    body: 'Before every flight, check <strong>Fuel Excess</strong>: green means comfortable propellant margin to reach orbit and return home. Your free Cork-Dart is pre-checked for VLEO—hit Launch to hand controls to Autopilot!',
    groundControlNote: 'Everything is green on our end. Let’s go sweep some space dust!',
    ctaLabel: '▶ LAUNCH FIRST MISSION ($0)',
    spotlightSections: ['fuel', 'landing', 'launch'],
    nextStep: 'flight_ignite',
  },
};

export const TUTORIAL_BUILD_SPECS: Record<TutorialBuildSpec['step'], TutorialBuildSpec> = {
  build_pod: {
    step: 'build_pod',
    stepNum: 1,
    totalSteps: 5,
    defId: 'pod_starter',
    tab: 'rocket',
    title: 'Step 1 of 5 — Place the Recovery Pod',
    instruction: 'Click the glowing outline on the blueprint grid to place your free Recovery Pod.',
    groundControlNote: 'Every orbital cleanup craft begins with a recovery capsule to bring your haul home.',
  },
  build_tank: {
    step: 'build_tank',
    stepNum: 2,
    totalSteps: 5,
    defId: 'tank_small',
    tab: 'rocket',
    title: 'Step 2 of 5 — Snap On the Fuel Tank',
    instruction: 'Click directly beneath the pod to snap the Standard Fuel Tank into place.',
    groundControlNote: 'One compact tank is plenty to reach Very Low Earth Orbit (VLEO) and return home.',
  },
  build_engine: {
    step: 'build_engine',
    stepNum: 3,
    totalSteps: 5,
    defId: 'engine_starter',
    tab: 'rocket',
    title: 'Step 3 of 5 — Mount the Rocket Engine',
    instruction: 'Click beneath the fuel tank to bolt on the Kestrel-1 Thruster.',
    groundControlNote: 'Always point the nozzle away from the planet. Mostly.',
  },
  build_chute: {
    step: 'build_chute',
    stepNum: 4,
    totalSteps: 5,
    defId: 'chute_basic',
    tab: 'rocket',
    title: 'Step 4 of 5 — Bolt On a Parachute',
    instruction: 'Click the glowing slot on the side of the pod to mount a Recovery Parachute.',
    groundControlNote: 'The important thing is that the debris comes down. Ideally with the spacecraft.',
  },
  build_cork: {
    step: 'build_cork',
    stepNum: 5,
    totalSteps: 5,
    defId: 'cork_bumper',
    tab: 'collector',
    title: 'Step 5 of 5 — Cap With a Cork Nose',
    instruction: 'Click the nose of the pod to mount the Cork Impact Bumper for sweeping orbital dust.',
    groundControlNote: 'Yes, real cork. It traps high-speed micro-dust without shattering on impact.',
  },
};

export function isTutorialActive(state: GameState): boolean {
  return Boolean(state.tutorialStep && state.tutorialStep !== 'completed');
}

export function isBuilderTutorialStep(step?: TutorialStep): boolean {
  return (
    step === 'build_pod' ||
    step === 'build_tank' ||
    step === 'build_engine' ||
    step === 'build_chute' ||
    step === 'build_cork' ||
    step === 'launch_ready'
  );
}

export function isFlightplanTutorialStep(step?: TutorialStep): step is TutorialPlanSpec['step'] {
  return step === 'plan_map' || step === 'plan_route' || step === 'plan_fuel';
}

export function createEmptyTutorialBlueprint(): CraftBlueprint {
  return {
    id: 'bp_tutorial_dart',
    name: 'Bootstrap Cork-Dart (Free)',
    advancedStaging: false,
    isBootstrap: true,
    parts: [],
    trusses: [],
    panels: [],
  };
}

/**
 * Evaluates the current blueprint during the guided build onboarding and returns the
 * exact tutorial step the player should be on (advancing automatically as each part snaps on).
 */
export function evaluateTutorialBuildStep(
  bp: CraftBlueprint,
  currentStep?: TutorialStep
): TutorialStep {
  if (!currentStep || currentStep === 'completed') return 'completed';
  if (
    currentStep === 'plan_map' ||
    currentStep === 'plan_route' ||
    currentStep === 'plan_fuel' ||
    currentStep === 'flight_ignite' ||
    currentStep === 'flight_watch'
  ) {
    return currentStep;
  }

  const hasPod = bp.parts.some((p) => p.defId === 'pod_starter');
  if (!hasPod) return 'build_pod';
  const hasTank = bp.parts.some((p) => p.defId === 'tank_small' || p.defId === 'tank_large');
  if (!hasTank) return 'build_tank';
  const hasEngine = bp.parts.some((p) => p.defId === 'engine_starter' || p.defId === 'engine_orbital');
  if (!hasEngine) return 'build_engine';
  const hasChute = bp.parts.some((p) => p.defId === 'chute_basic');
  if (!hasChute) return 'build_chute';
  const hasCork = bp.parts.some((p) => p.defId === 'cork_bumper');
  if (!hasCork) return 'build_cork';

  return 'launch_ready';
}

/**
 * Computes exact live world coordinates (x, y, rotation) for the pulsing guided-placement
 * silhouette, anchored dynamically to wherever the player placed their pod / tank!
 */
export function getTutorialTargetPlacement(
  bp: CraftBlueprint,
  step: TutorialStep
): { defId: string; x: number; y: number; rotation: number } | null {
  if (step === 'build_pod') {
    return { defId: 'pod_starter', x: 0, y: 2.0, rotation: 0 };
  }
  const pod = bp.parts.find((p) => p.defId === 'pod_starter');
  const px = pod?.x ?? 0;
  const py = pod?.y ?? 2.0;

  if (step === 'build_tank') {
    // pod bottom hp = -0.75, tank top hp = +1.10 => offset -1.85
    return { defId: 'tank_small', x: px, y: py - 1.85, rotation: 0 };
  }
  const tank = bp.parts.find((p) => p.defId === 'tank_small' || p.defId === 'tank_large');
  const tx = tank?.x ?? px;
  const ty = tank?.y ?? py - 1.85;

  if (step === 'build_engine') {
    // tank bottom hp = -1.10, engine top hp = +0.60 => offset -1.70
    return { defId: 'engine_starter', x: tx, y: ty - 1.7, rotation: 0 };
  }
  if (step === 'build_chute') {
    // pod right flank hp = +0.80, chute bottom hp = -0.40 rotated -PI/2 => flush center at px + 1.20!
    return { defId: 'chute_basic', x: Number((px + 1.2).toFixed(2)), y: py, rotation: -Math.PI / 2 };
  }
  if (step === 'build_cork') {
    // pod top hp = +0.75, cork bottom hp = -0.35 => offset +1.10
    return { defId: 'cork_bumper', x: px, y: py + 1.1, rotation: 0 };
  }
  return null;
}
