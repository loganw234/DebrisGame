import { GameState, MissionSummary, NewspaperIssue } from './types';

export const RING_CLEAN_TARGET = 80; // % cleanup required per ring to certify the band clean!

export const ALL_RING_IDS = ['vleo', 'leo', 'shrapnel', 'meo', 'geo'] as const;

const RING_LABELS: Record<string, string> = {
  vleo: 'VLEO Dust Band',
  leo: 'LEO Comm Ring',
  shrapnel: 'SSO-X Shrapnel Belt',
  meo: 'MEO Derelict Belt',
  geo: 'GEO Graveyard Belt',
};

export function createDefaultRingCleanup(): Record<string, number> {
  return { vleo: 0, leo: 0, shrapnel: 0, meo: 0, geo: 0 };
}

export function areAllRingsCleaned(ringCleanup?: Record<string, number>): boolean {
  if (!ringCleanup) return false;
  return ALL_RING_IDS.every((id) => (ringCleanup[id] ?? 0) >= RING_CLEAN_TARGET);
}

function editionNum(state: GameState): number {
  return (state.newspapers?.length ?? 0) + 1;
}

function makeDateLabel(missionNum: number, cycle = 1): string {
  const day = 1 + missionNum * 3;
  return `CYCLE ${cycle} · DAY ${day}`;
}

export function createIncidentNewspaper(cycle = 1): NewspaperIssue {
  return {
    id: `news_incident_c${cycle}_${Date.now()}`,
    editionNumber: 1,
    missionNumber: 0,
    dateLabel: `CYCLE ${cycle} · DAY 1`,
    headline: 'WORLD EXPERIENCING MINOR CONNECTIVITY ISSUES',
    subhead: 'Tracker confirms orbital shells "mildly crowded" after routine control-room beverage incident.',
    body:
      'Global telecom networks fell silent early Tuesday after a routine satellite tracking check concluded with an unexpected orbital cascade. Ground Control has issued an optimistic first cleanup contract centered around a recovery pod, a modest rocket, and a piece of cork.',
    quoteSpeaker: 'GROUND CONTROL',
    quoteText: 'The important thing is that the debris comes down. Ideally with the spacecraft.',
    tag: 'incident',
    read: false,
  };
}

export function createFleetDoubledNewspaper(state: GameState, padName: string, bpName: string): NewspaperIssue {
  const ed = editionNum(state);
  return {
    id: `news_fleet_${Date.now()}`,
    editionNumber: ed,
    missionNumber: state.missionCount,
    dateLabel: makeDateLabel(state.missionCount, state.cycleCount ?? 1),
    headline: 'CLEANUP COMPANY DOUBLES STAFF',
    subhead: 'Second employee described as quiet, dependable, and entirely bolted to the bulkhead.',
    body: `With autonomous avionics certified and "${bpName}" stationed on ${padName}, Ground Control is delighted to announce the organization now technically operates a fleet. Pilots are gently reminded to check their radar before crossing paths with their own coworkers.`,
    quoteSpeaker: 'GROUND CONTROL',
    quoteText: 'HR is still deciding whether an AutoNav Core qualifies for dental.',
    tag: 'fleet',
    read: false,
  };
}

export function createVictoryNewspaper(state: GameState, snapshotDataUrl?: string): NewspaperIssue {
  const ed = editionNum(state);
  const exhibits = state.recoveredCatalog.filter((r) => r.method === 'museum').length;
  return {
    id: `news_victory_${Date.now()}`,
    editionNumber: ed,
    missionNumber: state.missionCount,
    dateLabel: makeDateLabel(state.missionCount, state.cycleCount ?? 1),
    headline: "ORBIT CLEARED — WORLD'S WI-FI RESTORED",
    subhead: 'Officials advise everyone to be very careful from now on.',
    body: `After ${state.missionCount} launches, ${state.totalDebrisCleared.toLocaleString()} cleared hazards, and ${exhibits} artifacts preserved in the Orbital Heritage Museum, every major orbital band has dropped below safety thresholds. Astronomers can once again see stars without dodging loose hardware.`,
    quoteSpeaker: 'GROUND CONTROL',
    quoteText: 'Honestly, we didn’t expect the cork plan to scale all the way to GEO.',
    tag: 'finale',
    snapshotDataUrl,
    snapshotCaption: 'Historic skies above Home Spaceport as final clearance orders come in.',
    read: false,
  };
}

/**
 * Evaluates what ACTUALLY happened on the player's run and generates the most fitting
 * reactive front-page Orbital Gazette issue (unscripted — responds to real mission physics!).
 */
export function evaluateMissionNewspaper(
  state: GameState,
  summary: MissionSummary,
  prevRingCleanup: Record<string, number>
): NewspaperIssue | null {
  const seen = new Set(state.seenStoryEvents ?? []);
  const mark = (key: string) => {
    seen.add(key);
    if (!state.seenStoryEvents) state.seenStoryEvents = [];
    if (!state.seenStoryEvents.includes(key)) state.seenStoryEvents.push(key);
  };

  const ed = editionNum(state);
  const dateLabel = makeDateLabel(summary.missionNumber, state.cycleCount ?? 1);
  const snap = summary.snapshotDataUrl;
  const cap = summary.snapshotCaption;

  // 1. Victory Finale (all 5 rings >= 80% cleaned!)
  if (!state.victoryTriggered && areAllRingsCleaned(state.ringCleanup)) {
    state.victoryTriggered = true;
    mark('campaign_victory');
    return createVictoryNewspaper(state, snap);
  }

  // 1b. Kessler Syndrome 100% Cascade Emergency Edition!
  if (summary.kesslerCascadeTriggered) {
    mark('kessler_100');
    return {
      id: `news_kessler100_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'SKY LOCKDOWN: KESSLER CASCADE HITS 100%',
      subhead: 'Launch insurance surges +35%; emergency corridor clearance contract posted.',
      body: `Chain collisions pushed the global Kessler Index to 100% during Mission #${summary.missionNumber}, triggering a full orbital Sky Lockdown. Armor up with Whipple Shields & Point-Defense and complete the Emergency Corridor Clearance contract to reopen commercial skies.`,
      quoteSpeaker: 'ORBITAL TRAFFIC CONTROL',
      quoteText: 'Every ping on radar just turned into six pings. Please bring a thicker broom.',
      tag: 'milestone',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? 'Chain fragmentation shockwaves recorded across active orbital bands.',
      read: false,
    };
  }

  // 1c. Sky Lockdown Lifted!
  if (summary.lockdownLiftedNow) {
    return {
      id: `news_lockdown_lifted_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'SKIES REOPENED: EMERGENCY CORRIDOR CLEARED',
      subhead: 'Underwriters cancel +35% Kessler surcharge after armored sweep punches through.',
      body: `Mission #${summary.missionNumber} cleared a safe corridor through the worst of the shrapnel belt, dropping the global Kessler Index back below lockdown threshold and restoring normal spaceport launch rates.`,
      quoteSpeaker: 'GROUND CONTROL',
      quoteText: 'Insurance adjusters are weeping with joy. Also please stop hitting pressurized tanks.',
      tag: 'milestone',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? 'Orbital corridor stabilized following Emergency Sky Lockdown clearance.',
      read: false,
    };
  }

  // 2. Moon Discovery Easter Egg!
  if (summary.moonDiscoveredNow && !seen.has('moon_discovered')) {
    mark('moon_discovered');
    return {
      id: `news_moon_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'CLEANERS DISPATCHED TO MOON',
      subhead: 'First telemetry reports indicate: "Very dusty."',
      body:
        'After pushing far beyond the GEO graveyard belt on an ambitious deep-space burn, the cleanup crew collected a curious sample jar now on display in the Orbital Heritage Museum under the label "Moon dust?" (sub-label: "Probably.").',
      quoteSpeaker: 'MUSEUM CURATOR',
      quoteText: 'We are not asking how much fuel that cost. Please sign the donation ledger.',
      tag: 'moon',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? 'Deep-orbit telemetry snapshot taken on translunar excursion.',
      read: false,
    };
  }

  // 3. First Museum Opening (first cataloged object recovered or removed!)
  const hadCatalogEvent =
    summary.catalogMuseumReturned.length > 0 ||
    summary.catalogReturned.length > 0 ||
    summary.catalogDeorbited.length > 0 ||
    summary.catalogExited.length > 0;
  if (hadCatalogEvent && !seen.has('museum_opened')) {
    mark('museum_opened');
    const firstObj =
      summary.catalogMuseumReturned[0] ??
      summary.catalogReturned[0] ??
      summary.catalogDeorbited[0] ??
      summary.catalogExited[0];
    return {
      id: `news_museum_open_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'MUSEUM OF ORBITAL HISTORY NOW OPEN',
      subhead: 'Exhibit space available. Please wipe off the cork dust.',
      body: `Following the recovery and logging of ${firstObj.catalogId} (${firstObj.name}), city officials unveiled the Orbital Heritage Museum. Objects brought home intact on a Mag-Lock Clamp earn permanent display pedestals, while forced re-entries and orbital exits receive official Discovery plaques.`,
      quoteSpeaker: 'MUSEUM CURATOR',
      quoteText: 'It is important that future pieces come back in one piece. We already told the press they have one piece.',
      tag: 'museum',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? `Telemetry archive image from Mission #${summary.missionNumber}.`,
      read: false,
    };
  }

  // 4. First Breakup / Crash ("CLEANUP CREW LOCATES NEW SOURCE OF DEBRIS")
  if (
    (summary.outcome === 'crashed' || summary.outcome === 'burned_up') &&
    !seen.has('first_breakup')
  ) {
    mark('first_breakup');
    return {
      id: `news_breakup_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'CLEANUP CREW LOCATES NEW SOURCE OF DEBRIS',
      subhead: 'Investigation quickly concludes.',
      body: `Mission #${summary.missionNumber} aboard "${summary.blueprintName}" ended in an unscheduled rapid disassembly (${summary.outcome.replace('_', ' ')}). Engineers insist the telemetry data is "priceless," while the accounting desk quietly circles the cork budget in red ink.`,
      quoteSpeaker: 'GROUND CONTROL',
      quoteText: 'Look on the bright side: gravity is still functioning within nominal parameters.',
      tag: 'milestone',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? `Final telemetry frame captured during Mission #${summary.missionNumber}.`,
      read: false,
    };
  }

  // 5. First Ship Left Stranded in Orbit
  if (summary.playerDebrisCreated && !seen.has('first_stranded')) {
    mark('first_stranded');
    return {
      id: `news_stranded_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'CLEANUP COMPANY EXPANDS COLLECTION—TECHNICALLY',
      subhead: `Newly cataloged ${summary.playerDebrisCreated.catalogId} joins crowded orbital registry.`,
      body: `After "${summary.blueprintName}" remained aloft, orbital trackers politely assigned it official hazard designation ${summary.playerDebrisCreated.catalogId}. Flightplan now highlights it in crimson so future missions can recover—or at least avoid—it.`,
      quoteSpeaker: 'GROUND CONTROL',
      quoteText: 'We prefer to call it "pre-positioned salvage inventory."',
      tag: 'milestone',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? `${summary.playerDebrisCreated.catalogId} last seen drifting gracefully past radar.`,
      read: false,
    };
  }

  // 6. VLEO Clean Patch Milestone ("INTERNET RETURNS FOR 11 SECONDS")
  const newVleo = state.ringCleanup?.vleo ?? 0;
  if (newVleo >= 30 && (prevRingCleanup.vleo ?? 0) < 30 && !seen.has('vleo_clean_patch')) {
    mark('vleo_clean_patch');
    return {
      id: `news_vleo_wifi_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'INTERNET RETURNS FOR 11 SECONDS',
      subhead: 'World spends eight seconds accepting cookies.',
      body:
        'As cleanup sweeps visibly thin out the VLEO dust band, residents across three continents briefly reconnected to global networks. Officials celebrate the milestone while pointing toward the far busier LEO traffic lane overhead.',
      quoteSpeaker: 'TELECOM SPOKESPERSON',
      quoteText: 'Two emails went through and someone downloaded half a weather forecast. Progress!',
      tag: 'milestone',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? 'Noticeably clearer corridor sweeping through VLEO.',
      read: false,
    };
  }

  // 7. Any Orbital Band Reaches Certified Clean Milestone (>= 80%)
  for (const ringId of ALL_RING_IDS) {
    const nowPct = state.ringCleanup?.[ringId] ?? 0;
    const prevPct = prevRingCleanup[ringId] ?? 0;
    const key = `zone_clean_${ringId}`;
    if (nowPct >= RING_CLEAN_TARGET && prevPct < RING_CLEAN_TARGET && !seen.has(key)) {
      mark(key);
      const rName = RING_LABELS[ringId] ?? ringId.toUpperCase();
      return {
        id: `news_clean_${ringId}_${Date.now()}`,
        editionNumber: ed,
        missionNumber: summary.missionNumber,
        dateLabel,
        headline: `${ringId.toUpperCase()} CERTIFIED CLEAN — RESIDENTS SUSPICIOUS`,
        subhead: `Local stargazers complain night sky has become "suspiciously empty."`,
        body: `Cleanup operations in the ${rName} have surpassed ${RING_CLEAN_TARGET}% clearance! Debris density and collision hazard rates in ${ringId.toUpperCase()} have dropped substantially, paving the way for deeper orbital expeditions.`,
        quoteSpeaker: 'AMATEUR ASTRONOMER',
        quoteText: 'I used to count forty tumbling bolts before bedtime. Now it’s just constellations. Outrageous.',
        tag: 'milestone',
        snapshotDataUrl: snap,
        snapshotCaption: cap ?? `Mission #${summary.missionNumber} puts ${ringId.toUpperCase()} over the finish line.`,
        read: false,
      };
    }
  }

  // 8. First Successful Home Spaceport Landing
  if (
    summary.outcome === 'landed' &&
    summary.landingZone?.kind === 'spaceport' &&
    !seen.has('first_home_landing')
  ) {
    mark('first_home_landing');
    return {
      id: `news_first_home_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: "ROCKET RETURNS TO CORRECT PLANET; TEAM 'VERY PLEASED'",
      subhead: `Refurbishment crew recovers $${summary.partReuseRefund} in intact hardware on Pad 01.`,
      body: `"${summary.blueprintName}" touched down safely at Home Spaceport at ${summary.touchdownSpeed.toFixed(1)} m/s after sweeping ${summary.dustCaptured} dust grains and ${summary.microCaptured + summary.smallCaptured} fragments. Engineers celebrated with lukewarm breakroom coffee.`,
      quoteSpeaker: 'GROUND CONTROL',
      quoteText: 'Right planet, right hemisphere, right concrete pad. Honestly showing off at this point.',
      tag: 'milestone',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? `Mission #${summary.missionNumber} — "${summary.blueprintName}" in orbital action.`,
      read: false,
    };
  }

  // 9. First Cork Collector Worn Away
  if (summary.corkWornAway && !seen.has('first_cork_worn')) {
    mark('first_cork_worn');
    return {
      id: `news_cork_brochure_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'CORK SUPPLIER OFFERS CONDOLENCES (AND A BROCHURE)',
      subhead: 'Sales rep helpfully highlights Silica Aerogel & Whipple panels in glossy catalog.',
      body: `High-speed particulate abrasion completely wore through a cork collector panel on Mission #${summary.missionNumber}. The parts manufacturer immediately sent a sympathy bouquet accompanied by a 40-page pricing guide for reinforced orbital capture hardware.`,
      quoteSpeaker: 'PARTS REPRESENTATIVE',
      quoteText: 'Cork is wonderful for wine bottles and gentle breezes. Mach 22 shrapnel voids the warranty.',
      tag: 'milestone',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? 'Heavy wear observed across collector surfaces during orbital sweep.',
      read: false,
    };
  }

  // 10. Dynamic Conjunction Prevented!
  if (summary.conjunctionsPrevented > 0) {
    return {
      id: `news_conj_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'ORBITAL PILEUP AVERTED WITH SECONDS TO SPARE',
      subhead: `Crew deflects converging derelicts in ${summary.targetShellId.toUpperCase()} before Kessler cascade.`,
      body: `Quick maneuvering during Mission #${summary.missionNumber} broke up a dangerous orbital conjunction before two massive derelicts could collide. Insurance underwriters briefly applauded before raising launch premiums anyway.`,
      quoteSpeaker: 'TRAFFIC CONTROL',
      quoteText: 'We were already drafting the "Minor Connectivity Issues Part II" headline. Thank you.',
      tag: 'mission',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? `Mission #${summary.missionNumber} conjunction intercept snapshot.`,
      read: false,
    };
  }

  // 11. New Museum Exhibit Unveiled (Mag-Lock return!)
  if (summary.catalogMuseumReturned.length > 0) {
    const obj = summary.catalogMuseumReturned[0];
    return {
      id: `news_exhibit_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: `MUSEUM UNVEILS "${obj.name.toUpperCase()}"`,
      subhead: `Brought down intact via Mag-Lock Clamp on Mission #${summary.missionNumber}.`,
      body: `Visitors lined up outside the Orbital Heritage Museum to inspect ${obj.catalogId} (${obj.name}), delivered in one piece aboard "${summary.blueprintName}". ${obj.comedicNote ?? 'Curators described the condition as "remarkably lightly scorched."'}`,
      quoteSpeaker: 'MUSEUM CURATOR',
      quoteText: 'Please do not tap on the glass; the artifact has already survived forty years of micrometeoroids.',
      tag: 'museum',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? `${obj.catalogId} photographed during Mission #${summary.missionNumber}.`,
      read: false,
    };
  }

  // 12. Fleet Collision Headline!
  if (summary.autoDroneCollisions > 0) {
    return {
      id: `news_fleet_bump_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: 'CLEANUP PILOT EXCHANGES INSURANCE WITH OWN DRONE',
      subhead: `Mid-air fender bender in ${summary.targetShellId.toUpperCase()} costs $${summary.autoDroneDamageCost} in repairs.`,
      body: `In what regulators are calling "an impressively avoidable workplace incident," "${summary.blueprintName}" traded paint with an autonomous company ship. Both vessels blamed the other for failing to signal a lane change.`,
      quoteSpeaker: 'FLEET SAFETY BOARD',
      quoteText: 'The radar diamonds are teal for a reason.',
      tag: 'fleet',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? `Close-quarters fleet telemetry from Mission #${summary.missionNumber}.`,
      read: false,
    };
  }

  // 13. Routine Mission Front-Page Snapshot (kept concise & charming when a nice photo or notable haul occurred!)
  if (summary.outcome === 'landed' && (summary.netCash > 150 || summary.dustCaptured >= 25)) {
    const headlines = [
      {
        h: `SKIES SLIGHTLY LESS TERRIFYING AFTER MISSION #${summary.missionNumber}`,
        s: `"${summary.blueprintName}" hauls ${summary.dustCaptured} dust grains and ${summary.microCaptured + summary.smallCaptured} shards back to Earth.`,
      },
      {
        h: `${summary.targetShellId.toUpperCase()} SWEEP NETS +$${summary.netCash} PROFIT`,
        s: 'Accountants cautiously optimistic; cork budget remains under surveillance.',
      },
      {
        h: `SPACEPORT TOUCHDOWN AT ${summary.touchdownSpeed.toFixed(1)} M/S DRAWS POLITE APPLAUSE`,
        s: `${summary.debrisVaporized + summary.debrisEjected} hazards permanently removed from orbit.`,
      },
    ];
    const pick = headlines[summary.missionNumber % headlines.length];
    return {
      id: `news_run_${summary.missionNumber}_${Date.now()}`,
      editionNumber: ed,
      missionNumber: summary.missionNumber,
      dateLabel,
      headline: pick.h,
      subhead: pick.s,
      body: `Mission #${summary.missionNumber} concluded with a ${summary.landingZone?.name ?? 'surface'} landing, earning +$${summary.netCash} net and +${summary.researchEarned} RP toward orbital cleanup research.`,
      tag: 'mission',
      snapshotDataUrl: snap,
      snapshotCaption: cap ?? `Orbital snapshot captured during Mission #${summary.missionNumber}.`,
      read: false,
    };
  }

  return null;
}
