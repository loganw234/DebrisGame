import { CatalogEntry } from './types';

// Deterministic PRNG (Mulberry32) so any of the 80,000 catalog IDs resolves reproducibly.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TOTAL_CATALOG_OBJECTS = 80_000;

/**
 * Curated collection of iconic real-world historical space-debris artifacts (13)
 * and lighthearted comical orbital oddities (7) for the Orbital Heritage Museum!
 * Each occupies a real catalog number inside the 80,000-entry registry.
 */
export const CURATED_ARTIFACTS: (CatalogEntry & { catalogNumber: number })[] = [
  // === REAL-WORLD HISTORICAL SPACE DEBRIS (13) ===
  {
    catalogNumber: 5,
    catalogId: 'OBJ-00005',
    name: 'Vanguard 1 ("The Grapefruit")',
    category: 'Historical Satellite',
    year: 1958,
    origin: 'historical',
    preferredShellId: 'meo',
    agencyOrNation: 'U.S. Navy / NRL',
    realOrbitNote: '654 × 3,840 km · Oldest human object still orbiting Earth',
    story: '1958 aluminum calibration sphere — the oldest human-made satellite still circling Earth.',
    educationalFact:
      'Launched on March 17, 1958, Vanguard 1 was the first solar-powered satellite. Tracking tiny drag wobbles in its high elliptical orbit let scientists discover that Earth is slightly pear-shaped rather than a perfect sphere. Its radio went silent in 1964, but its orbit is expected to last another ~200 years.',
    comedicNote:
      'Soviet Premier Nikita Khrushchev mocked it as "the grapefruit satellite." Nearly seven decades later, the grapefruit is still lapping the planet and shows zero interest in retiring.',
    mass: 48,
    radius: 0.95,
    material: 'aluminum',
    shape: 'probe',
    bountyValue: 260,
    salvageValue: 690,
    researchValue: 36,
  },
  {
    catalogNumber: 1390,
    catalogId: 'OBJ-01390',
    name: "Ed White's Thermal EVA Glove",
    category: 'Historical EVA Relic',
    year: 1965,
    origin: 'historical',
    preferredShellId: 'vleo',
    agencyOrNation: 'NASA · Gemini IV',
    realOrbitNote: '163 × 282 km · Orbited ~1 month before atmospheric re-entry',
    story: 'Spare right-hand thermal glove that floated out the open Gemini IV hatch during America’s first spacewalk.',
    educationalFact:
      'On June 3, 1965, astronaut Ed White floated outside Gemini IV for 23 minutes. As the hatch opened, an untethered spare thermal glove drifted serenely into low Earth orbit, becoming one of the earliest personal pieces of orbital debris tracked by ground stations before burning up a month later.',
    comedicNote:
      'Technically a five-fingered satellite. Museum staff kindly ask visitors not to try it on; the manufacturer warranty expired during the Johnson administration.',
    mass: 26,
    radius: 0.82,
    material: 'composite',
    shape: 'glove',
    bountyValue: 130,
    salvageValue: 410,
    researchValue: 24,
  },
  {
    catalogNumber: 2310,
    catalogId: 'OBJ-02310',
    name: "Michael Collins' Hasselblad 500C",
    category: 'Historical EVA Relic',
    year: 1966,
    origin: 'historical',
    preferredShellId: 'vleo',
    agencyOrNation: 'NASA · Gemini X',
    realOrbitNote: '~290 km LEO · Orbited for months after slipping free on EVA',
    story: 'Modified medium-format Swedish camera lost during a Gemini X spacewalk.',
    educationalFact:
      'While retrieving a micrometeoroid collector plate from an Agena target vehicle during Gemini X in July 1966, Michael Collins lost his grip on his modified Hasselblad camera. Without atmospheric air drag to stop it, even a gentle bump sends an untethered tool into its own independent orbit.',
    comedicNote:
      'Somewhere over the Pacific, it almost certainly snapped the blurriest self-portrait in photographic history.',
    mass: 32,
    radius: 0.88,
    material: 'aluminum',
    shape: 'camera',
    bountyValue: 145,
    salvageValue: 460,
    researchValue: 26,
  },
  {
    catalogNumber: 29199,
    catalogId: 'OBJ-29199',
    name: "Piers Sellers' Heat-Shield Spatula",
    category: 'Historical EVA Tool',
    year: 2006,
    origin: 'historical',
    preferredShellId: 'vleo',
    agencyOrNation: 'NASA · STS-121 Discovery',
    realOrbitNote: '~350 km LEO · Tracked by NORAD for 4 months before re-entry',
    story: 'Modified culinary-style spatula lost during a Shuttle heat-shield repair test.',
    educationalFact:
      'During Space Shuttle Discovery mission STS-121 in 2006, astronauts Piers Sellers and Michael Fossum tested an experimental silicone putty for patching damaged thermal tiles. The 35 cm spatula slipped loose and received its own official space-debris catalog tracking number until it safely burned up four months later.',
    comedicNote:
      'Sellers reportedly mourned it on radio as "my favorite spatch." Certified for orbital velocities up to Mach 22; definitely not dishwasher safe.',
    mass: 24,
    radius: 0.8,
    material: 'steel',
    shape: 'spatula',
    bountyValue: 120,
    salvageValue: 380,
    researchValue: 20,
  },
  {
    catalogNumber: 58229,
    catalogId: 'OBJ-58229',
    name: 'ISS Maintenance Toolbag Mk. II',
    category: 'Historical EVA Hardware',
    year: 2023,
    origin: 'historical',
    preferredShellId: 'vleo',
    agencyOrNation: 'NASA · ISS Expedition 70',
    realOrbitNote: '~415 km LEO · Visible through binoculars as magnitude +6',
    story: 'Reflective white tool satchel lost during an ISS solar-array bearing repair in November 2023.',
    educationalFact:
      'During an external rotary-joint repair outside the International Space Station, a white canvas toolbag floated ahead of the station in its own slightly lower orbit. Because white thermal fabric reflects sunlight well, backyard astronomers spotted it moving just ahead of the ISS before it re-entered in early 2024.',
    comedicNote:
      'Following the famous 2008 incident, orbital mechanics now appears to follow a strict rule: every fifteen years, low Earth orbit receives a complimentary set of free wrenches.',
    mass: 38,
    radius: 0.92,
    material: 'steel',
    shape: 'toolbag',
    bountyValue: 135,
    salvageValue: 430,
    researchValue: 22,
  },
  {
    catalogNumber: 33442,
    catalogId: 'OBJ-33442',
    name: "Stefanyshyn-Piper's EVA Toolbag",
    category: 'Historical EVA Hardware',
    year: 2008,
    origin: 'historical',
    preferredShellId: 'leo',
    agencyOrNation: 'NASA · STS-126 Endeavour',
    realOrbitNote: '~355 km LEO · Tracked 8 months before re-entering in Aug 2009',
    story: 'The original $100,000 grease-gun toolbag that drifted away on live NASA television.',
    educationalFact:
      'During STS-126 in November 2008, a grease gun burst inside astronaut Heidemarie Stefanyshyn-Piper’s tool satchel. While wiping grease off her gloves and camera, the untethered backpack-sized bag drifted clear of the ISS — becoming one of the largest single hand-held items ever lost on a spacewalk.',
    comedicNote:
      'Contents: two grease guns, scraper blades, wipe cloths, and one deeply awkward post-mission equipment sign-in form.',
    mass: 44,
    radius: 0.98,
    material: 'steel',
    shape: 'toolbag',
    bountyValue: 155,
    salvageValue: 510,
    researchValue: 26,
  },
  {
    catalogNumber: 107,
    catalogId: 'OBJ-00107',
    name: 'Transit 4A / Ablestar Fragment',
    category: 'Historical Breakup Relic',
    year: 1961,
    origin: 'historical',
    preferredShellId: 'leo',
    agencyOrNation: 'U.S. Navy · Thor-Ablestar',
    realOrbitNote: '~940 km LEO · First recorded orbital rocket breakup in history',
    story: 'Upper-stage casing fragment from the 1961 Ablestar explosion — humanity’s first satellite breakup.',
    educationalFact:
      'On June 29, 1961, shortly after deploying Transit 4A, the Thor-Ablestar upper stage exploded in orbit, generating nearly 300 trackable debris fragments — overnight tripling the number of cataloged human objects in space. Over 180 pieces are still orbiting more than 60 years later.',
    comedicNote:
      'Humanity’s inaugural contribution to the Kessler Syndrome starter pack. Please handle edges with Kevlar gloves.',
    mass: 145,
    radius: 1.25,
    material: 'aluminum',
    shape: 'booster',
    bountyValue: 190,
    salvageValue: 490,
    researchValue: 28,
  },
  {
    catalogNumber: 4953,
    catalogId: 'OBJ-04953',
    name: 'Prospero X-3 ("Black Arrow")',
    category: 'Historical Satellite',
    year: 1971,
    origin: 'historical',
    preferredShellId: 'leo',
    agencyOrNation: 'United Kingdom · RAE',
    realOrbitNote: '530 × 1,400 km · Polar elliptical orbit, still intact',
    story: 'Britain’s sole satellite launched on its own indigenous Black Arrow rocket.',
    educationalFact:
      'Launched from Woomera, Australia in October 1971, Prospero X-3 tested experimental solar cells and micrometeoroid impact detectors. Remarkably, British ground engineers were still able to command its tape recorder and receive radio telemetry pings more than 25 years after launch.',
    comedicNote:
      'The UK government canceled the Black Arrow rocket program just before liftoff, making Prospero a very polite, stiff-upper-lip space orphan.',
    mass: 112,
    radius: 1.15,
    material: 'gold-foil',
    shape: 'probe',
    bountyValue: 185,
    salvageValue: 540,
    researchValue: 30,
  },
  {
    catalogNumber: 27386,
    catalogId: 'OBJ-27386',
    name: 'Envisat Earth-Observation Bus',
    category: 'Historical Mega-Derelict',
    year: 2002,
    origin: 'historical',
    preferredShellId: 'sso',
    agencyOrNation: 'European Space Agency (ESA)',
    realOrbitNote: '766 km Sun-Synchronous · 8-ton derelict in crowded polar traffic',
    story: 'Bus-sized climate observation satellite that suddenly went silent in 2012 in high-traffic SSO.',
    educationalFact:
      'For ten years Envisat revolutionized Earth climate science, measuring ozone holes, ocean currents, and melting ice sheets. After sudden contact loss in April 2012, its enormous 26-meter span became one of the highest-priority targets for real-world Active Debris Removal (ADR) mission studies.',
    comedicNote:
      'Weighs roughly as much as a city bus cruising at 7.5 km/s — museum movers recommend bringing BOTH Mag-Lock Clamps and bending at the knees.',
    mass: 360,
    radius: 1.75,
    material: 'gold-foil',
    shape: 'satellite',
    bountyValue: 310,
    salvageValue: 820,
    researchValue: 42,
  },
  {
    catalogNumber: 24946,
    catalogId: 'OBJ-24946',
    name: 'Iridium-33 / Kosmos-2251 Bus',
    category: 'Historical Collision Wreck',
    year: 2009,
    origin: 'historical',
    preferredShellId: 'sso',
    agencyOrNation: 'Iridium / Roscosmos (Collision Site)',
    realOrbitNote: '789 km Polar Crossing · 11.7 km/s hypervelocity collision (2009)',
    story: 'Torn main bus section from the first major intact satellite-on-satellite collision in history.',
    educationalFact:
      'On February 10, 2009, active communications satellite Iridium 33 collided nearly head-on with derelict Russian satellite Kosmos 2251 at 42,000 km/h over Siberia. Both spacecraft disintegrated into over 2,300 trackable fragments and tens of thousands of tiny shrapnel flecks.',
    comedicNote:
      'Exhibit A in every university orbital-mechanics lecture titled "Why We Cannot Have Nice Orbits."',
    mass: 240,
    radius: 1.5,
    material: 'titanium',
    shape: 'wreck',
    bountyValue: 290,
    salvageValue: 760,
    researchValue: 40,
  },
  {
    catalogNumber: 16908,
    catalogId: 'OBJ-16908',
    name: 'Ariane-1 H10 Passivation Ring',
    category: 'Historical Rocket Stage',
    year: 1986,
    origin: 'historical',
    preferredShellId: 'sso',
    agencyOrNation: 'Arianespace / CNES',
    realOrbitNote: '~810 km SSO · Sparked global rocket passivation standards',
    story: 'Thrust ring from the 1986 upper-stage explosion that reshaped modern debris mitigation rules.',
    educationalFact:
      'Nine months after delivering the SPOT-1 satellite, leftover fuel inside the Ariane-1 H10 third stage overheated and ruptured, scattering nearly 500 tracked shards. That incident led international space agencies to mandate "passivation" — venting unused fuel and discharging batteries after payload release.',
    comedicNote:
      'Turns out leaving half a tank of rocket fuel baking in unfiltered sunlight for nine months is essentially a delayed orbital piñata.',
    mass: 210,
    radius: 1.45,
    material: 'aluminum',
    shape: 'booster',
    bountyValue: 240,
    salvageValue: 610,
    researchValue: 32,
  },
  {
    catalogNumber: 7411,
    catalogId: 'OBJ-07411',
    name: 'West Ford Copper Dipole Clump',
    category: 'Historical Cold-War Experiment',
    year: 1963,
    origin: 'historical',
    preferredShellId: 'meo',
    agencyOrNation: 'MIT Lincoln Lab / U.S. Air Force',
    realOrbitNote: '~3,650 km MEO · Fused clumps of a 480-million needle radio ring',
    story: 'Tangled metallic cluster from Project West Ford’s artificial copper-needle communications ring.',
    educationalFact:
      'Before reliable relay satellites existed, Project West Ford dispersed 480 million tiny 1.8 cm copper needles into medium Earth orbit to bounce radio signals across oceans. Most individual needles were pushed down by solar radiation pressure, but dozens of fused clumps that failed to separate still orbit today.',
    comedicNote:
      'Historical proof that "let’s just dump half a billion tiny metal needles into orbit" was once an actual approved engineering memo.',
    mass: 62,
    radius: 1.05,
    material: 'steel',
    shape: 'panel',
    bountyValue: 220,
    salvageValue: 590,
    researchValue: 34,
  },
  {
    catalogNumber: 1965,
    catalogId: 'OBJ-01965',
    name: 'LES-1 "Zombie" Lincoln Sat',
    category: 'Historical Deep-Orbit Relic',
    year: 1965,
    origin: 'historical',
    preferredShellId: 'geo',
    agencyOrNation: 'MIT Lincoln Laboratory',
    realOrbitNote: 'High Orbit / GEO Graveyard · Mysteriously woke up after 46 years!',
    story: 'Abandoned 1965 polyhedral communications satellite that spontaneously resumed radio broadcasts in 2013.',
    educationalFact:
      'Retired in 1967 after a wiring error stranded it in a tumbling orbit, LES-1 stayed silent for 46 years until an amateur radio astronomer heard its ghostly 237 MHz tone return in 2013. Decayed onboard wiring had shorted its solar panels directly to the transmitter — turning it into a real-life "zombie satellite."',
    comedicNote:
      'Museum electricians kindly request unplugging its solar panels before mounting; it hums ominously whenever the gallery skylights open.',
    mass: 135,
    radius: 1.25,
    material: 'titanium',
    shape: 'probe',
    bountyValue: 340,
    salvageValue: 920,
    researchValue: 48,
  },

  // === COMICAL & WHIMSICAL ORBITAL ODDITIES (7) ===
  {
    catalogNumber: 77701,
    catalogId: 'OBJ-77701',
    name: 'Launchpad Lawn Flamingo #4',
    category: 'Orbital Oddity',
    year: 2024,
    origin: 'comical',
    preferredShellId: 'vleo',
    agencyOrNation: 'Pad Crew "Night Shift"',
    realOrbitNote: '260 km VLEO · Unauthorized pink aerodynamic stowaway',
    story: 'Injection-molded pink lawn flamingo somehow wedged inside a fairing vent and lifted cleanly to VLEO.',
    educationalFact:
      'Real fairing interiors are inspected obsessively under cleanroom protocols because even a 100-gram loose object becomes a dangerous projectile at 7.8 km/s — though real launch pads have famously hosted wild wildlife encounters, including a frog photographed mid-launch during LADEE in 2013!',
    comedicNote:
      'Officially the fastest wading bird in recorded history at Mach 23. The aerodynamics department has declined all interview requests.',
    mass: 18,
    radius: 0.85,
    material: 'composite',
    shape: 'flamingo',
    bountyValue: 115,
    salvageValue: 440,
    researchValue: 18,
  },
  {
    catalogNumber: 51008,
    catalogId: 'OBJ-51008',
    name: '"World\'s Okayest Flight Director" Mug',
    category: 'Orbital Oddity',
    year: 2019,
    origin: 'comical',
    preferredShellId: 'vleo',
    agencyOrNation: 'Mission Control Breakroom',
    realOrbitNote: '275 km VLEO · Still contains a solid frozen sphere of espresso',
    story: 'Weighted stainless-steel office mug vented overboard during an overzealous airlock depressurization drill.',
    educationalFact:
      'In microgravity, liquids don’t pour — surface tension pulls floating coffee into wobbling spheres! Real astronauts actually use specially engineered 3D-printed "capillary space cups" whose sharp corner geometry wicks hot coffee straight to their lips without spilling.',
    comedicNote:
      'Radiocarbon analysis confirms the frozen breakroom coffee inside was already stale three weeks before launch.',
    mass: 22,
    radius: 0.78,
    material: 'steel',
    shape: 'toolbag',
    bountyValue: 110,
    salvageValue: 390,
    researchValue: 16,
  },
  {
    catalogNumber: 61404,
    catalogId: 'OBJ-61404',
    name: 'Zero-G Chromed 2-Slice Toaster',
    category: 'Orbital Oddity',
    year: 2021,
    origin: 'comical',
    preferredShellId: 'leo',
    agencyOrNation: 'Orbital Galley Skunkworks',
    realOrbitNote: '540 km LEO · Ejected immediately after the Great Breadcrumb Incident',
    story: 'Unauthorized morale-boosting kitchen prototype jettisoned after engineers remembered floating crumbs.',
    educationalFact:
      'Real spacecraft ban crusty bread and toasters completely! In 1965, John Young famously smuggled a corned-beef sandwich onto Gemini 3 — and the floating rye breadcrumbs immediately threatened cockpit switches and eyes. Ever since, astronauts eat tortillas instead of sliced bread.',
    comedicNote:
      'Safety label reads: "Toast ejects at 1.4 m/s Δv. Do not operate while docked or facing solar arrays."',
    mass: 36,
    radius: 0.92,
    material: 'steel',
    shape: 'toaster',
    bountyValue: 150,
    salvageValue: 520,
    researchValue: 24,
  },
  {
    catalogNumber: 64812,
    catalogId: 'OBJ-64812',
    name: 'Y2K-Compliant Debugging Duck',
    category: 'Orbital Oddity',
    year: 1999,
    origin: 'comical',
    preferredShellId: 'leo',
    agencyOrNation: 'Flight Software Team',
    realOrbitNote: '580 km LEO · Survived the Year 2000 rollover without a single glitch',
    story: 'Bright yellow rubber debugging duck taped inside an avionics bay for luck before New Year’s Eve 1999.',
    educationalFact:
      'Many real rockets carry tiny plush toys or mascots as "zero-G indicators" suspended on a string inside the capsule — the moment the mascot starts floating, astronauts and ground cameras know main engine cutoff has reached true microgravity.',
    comedicNote:
      'Patiently listened to 27 years of orbital telemetry bugs without interrupting the flight computer once.',
    mass: 20,
    radius: 0.82,
    material: 'composite',
    shape: 'flamingo',
    bountyValue: 140,
    salvageValue: 480,
    researchValue: 22,
  },
  {
    catalogNumber: 70123,
    catalogId: 'OBJ-70123',
    name: 'Stranded Space-Pizza Delivery Box',
    category: 'Orbital Oddity',
    year: 2025,
    origin: 'comical',
    preferredShellId: 'sso',
    agencyOrNation: 'Orbital Crust Marketing LLC',
    realOrbitNote: '790 km Polar SSO · Exceeded its 30-minute guarantee by 14 million minutes',
    story: 'Foil-lined insulated pizza box from a publicity suborbital hop whose booster burned slightly too long.',
    educationalFact:
      'Believe it or not, Pizza Hut actually paid ~$1 million in 2001 to deliver a real vacuum-sealed, extra-spiced salami pizza to cosmonaut Yuri Usachov aboard the International Space Station via a Russian Progress resupply ship!',
    comedicNote:
      'Technically 14 million minutes late. The coupon taped inside is still legally redeemable for one complimentary order of garlic knots.',
    mass: 42,
    radius: 1.05,
    material: 'gold-foil',
    shape: 'fairing',
    bountyValue: 210,
    salvageValue: 640,
    researchValue: 28,
  },
  {
    catalogNumber: 79999,
    catalogId: 'OBJ-79999',
    name: 'Gold Vinyl: "10h of Dial-Up Modem"',
    category: 'Orbital Oddity',
    year: 1997,
    origin: 'comical',
    preferredShellId: 'meo',
    agencyOrNation: 'Grad Student Cubesat Prank',
    realOrbitNote: '2,200 km MEO · Gold-plated parody of the Voyager Golden Record',
    story: 'Satirical gold-plated vinyl record piggybacked on a university test deployer during the late-90s internet boom.',
    educationalFact:
      'Inspired by Carl Sagan’s real 1977 Voyager Golden Records — copper-gold phonograph discs carrying Bach, Chuck Berry, greetings in 55 languages, and Earth sounds, now sailing over 24 billion km away in interstellar space.',
    comedicNote:
      'If extraterrestrial civilizations ever decode Track 1, humanity’s first diplomatic greeting will be a 56k modem handshake screech.',
    mass: 54,
    radius: 1.1,
    material: 'gold-foil',
    shape: 'panel',
    bountyValue: 250,
    salvageValue: 740,
    researchValue: 35,
  },
  {
    catalogNumber: 42069,
    catalogId: 'OBJ-42069',
    name: "Starman's Stray Hubcap & Fuzzy Dice",
    category: 'Orbital Oddity',
    year: 2018,
    origin: 'comical',
    preferredShellId: 'geo',
    agencyOrNation: 'Deep-Space Auto Publicity Dept.',
    realOrbitNote: 'GEO Graveyard · Left behind before trans-Mars injection',
    story: 'Chrome sports-car hubcap and zero-G plush dice somehow trapped in the high GEO graveyard ring.',
    educationalFact:
      'Heavy rockets on maiden flights traditionally carry cheap "boilerplate" mass simulators (like blocks of concrete or steel). In 2018, a cherry-red electric sports car famously served as the test mass simulator and entered a real solar orbit reaching past Mars!',
    comedicNote:
      'Still smells faintly of new-car vinyl, unfiltered solar UV, and wildly unconventional mission-budget priorities.',
    mass: 95,
    radius: 1.25,
    material: 'composite',
    shape: 'roadster',
    bountyValue: 330,
    salvageValue: 960,
    researchValue: 44,
  },
];

const CURATED_BY_NUMBER = new Map<number, CatalogEntry>(
  CURATED_ARTIFACTS.map((item) => [item.catalogNumber, item])
);

/**
 * Secret / bonus Museum exhibit unlocked when the player reaches translunar space!
 */
export const MOON_DUST_EXHIBIT: CatalogEntry = {
  catalogId: 'LUN-0001',
  name: 'Jar of "Moon Dust?"',
  category: 'Lunar Oddity',
  year: 2026,
  origin: 'comical',
  agencyOrNation: 'Deep-Orbit Cleanup Division',
  realOrbitNote: 'Translunar Excursion · Beyond GEO Graveyard',
  story: 'A hastily corked glass sample jar labeled "Moon dust?" with a smaller label underneath reading "Probably."',
  educationalFact:
    'Real lunar regolith is razor-sharp microscopic basaltic glass pulverized by billions of micrometeoroid impacts with zero wind or water erosion. Apollo astronauts noted it clung statically to spacesuits and smelled faintly like spent gunpowder.',
  comedicNote:
    'Lab technician signed the authenticity certificate "Almost certainly lunar, or possibly pocket lint from Pad 01."',
  mass: 12,
  radius: 0.72,
  material: 'composite',
  shape: 'jar',
  bountyValue: 400,
  salvageValue: 900,
  researchValue: 65,
};

/**
 * Early Teaching Relics: each teaches one core verb of orbital cleanup naturally in VLEO!
 * 1. First Orbital Dust Jar (unfailable first exhibit; sets up the Moon Dust jar callback!)
 * 2. Marked Vanguard Paint Fleck (embedded in cork via a gentle course nudge)
 * 3. Battle-Worn Cork Pad (brought home visibly abraded — teaches wear & refurbishment)
 * 4. Self-Salvaged Wreck Fragment (your own PLY-#### wreck displayed beside its Gazette headline!)
 */
export const FIRST_DUST_JAR_EXHIBIT: CatalogEntry = {
  catalogId: 'EDU-0001',
  name: 'First Orbital Dust Jar',
  category: 'First Field Specimen',
  year: 2026,
  origin: 'comical',
  preferredShellId: 'vleo',
  agencyOrNation: 'Cleanup Crew — Launch #1',
  realOrbitNote: 'VLEO Micro-Dust Sweep · Unfailable First Exhibit',
  story:
    'A modest mason jar of gleaming sub-millimeter VLEO grime scraped off your first cork bumper. Verb taught: Sweep & Return.',
  educationalFact:
    'More than 100 million untrackable flecks smaller than 1 mm orbit Earth at ~7.8 km/s. Even tiny paint and slag grains pit spacecraft windows and solar arrays—low-density foam and cork traps are real concepts for sweeping micro-particulates.',
  comedicNote:
    'Label reads "Genuine Orbital Dust (plus ~12% cork shavings)." The curator swears it looks dignified under Track Light #2.',
  mass: 2,
  radius: 0.45,
  material: 'composite',
  shape: 'jar',
  bountyValue: 60,
  salvageValue: 120,
  researchValue: 10,
};

export const PAINT_FLECK_EXHIBIT: CatalogEntry = {
  catalogId: 'EDU-0002',
  name: 'Marked Vanguard Paint Fleck',
  category: 'Course-Nudge Specimen',
  year: 1983,
  origin: 'historical',
  preferredShellId: 'vleo',
  agencyOrNation: 'NASA · STS-7 Window Study',
  realOrbitNote: 'VLEO Marked Spot · Embedded directly in cork via gentle course nudge',
  story:
    'A famous 0.2 mm flake of white thermal paint floating slightly off-corridor—nudge your craft with [W/A/D] to catch it cleanly in your cork pad!',
  educationalFact:
    'In 1983, a single 0.2 mm speck of white paint struck Space Shuttle Challenger’s windshield at orbital speed, carving a 4 mm crater that forced a full window replacement after landing.',
  comedicNote:
    'Displayed behind magnifying glass #4 with a tiny arrow pointing to the dot and another arrow confirming "Yes, that dot."',
  mass: 1.5,
  radius: 0.42,
  material: 'aluminum',
  shape: 'panel',
  bountyValue: 110,
  salvageValue: 260,
  researchValue: 18,
};

export const WORN_CORK_EXHIBIT: CatalogEntry = {
  catalogId: 'EDU-0003',
  name: 'Battle-Worn Cork Pad',
  category: 'Materials Wear Study',
  year: 2026,
  origin: 'comical',
  preferredShellId: 'vleo',
  agencyOrNation: 'Your Refurbishment Hangar',
  realOrbitNote: 'VLEO Particulate Abrasion · Brought home visibly sandblasted',
  story:
    'An honest slice of aerospace cork sandblasted below half integrity by orbital micro-dust and still hauled home in one piece. Verb taught: Wear & Refurbishment.',
  educationalFact:
    'Real whipple bumpers and sacrificial heat shields are designed to erode gradually so the main pressure hull survives. Tracking wear lets engineers size replacements and know when to upgrade materials.',
  comedicNote:
    'The cork supplier enclosed a sympathy card alongside a glossy brochure for their "Reinforced Cork" upgrade.',
  mass: 10,
  radius: 0.65,
  material: 'composite',
  shape: 'wreck',
  bountyValue: 90,
  salvageValue: 190,
  researchValue: 14,
};

export const OWN_WRECK_EXHIBIT: CatalogEntry = {
  catalogId: 'EDU-0004',
  name: 'Self-Salvaged Wreck Fragment',
  category: 'Lessons Learned Wing',
  year: 2026,
  origin: 'comical',
  preferredShellId: 'vleo',
  agencyOrNation: 'Your Own Earlier Mission',
  realOrbitNote: 'Recovered PLY-#### Hull Segment · Displayed beside its Gazette Front Page',
  story:
    'A bent piece of your very own prior launch, tracked down in orbit and brought home for humble reflection. Verb taught: Clean Up Your Own Mess.',
  educationalFact:
    'Real Active Debris Removal (ADR) concepts emphasize strict end-of-life passivation and self-disposal—because a broken cleanup craft quickly becomes the exact hazard it was meant to remove.',
  comedicNote:
    'Mounted beneath a framed clipping of the exact Orbital Gazette headline that reported the incident.',
  mass: 28,
  radius: 0.85,
  material: 'aluminum',
  shape: 'wreck',
  bountyValue: 180,
  salvageValue: 340,
  researchValue: 24,
};

export const TEACHING_RELICS: CatalogEntry[] = [
  FIRST_DUST_JAR_EXHIBIT,
  PAINT_FLECK_EXHIBIT,
  WORN_CORK_EXHIBIT,
  OWN_WRECK_EXHIBIT,
];

const CURATED_BY_ID = new Map<string, CatalogEntry>([
  ...CURATED_ARTIFACTS.map((item): [string, CatalogEntry] => [item.catalogId, item]),
  ...TEACHING_RELICS.map((item): [string, CatalogEntry] => [item.catalogId, item]),
  [MOON_DUST_EXHIBIT.catalogId, MOON_DUST_EXHIBIT],
]);

export function getCuratedArtifactById(catalogId: string): CatalogEntry | undefined {
  return CURATED_BY_ID.get(catalogId);
}

export function getCuratedArtifactsForShell(shellId: string): CatalogEntry[] {
  return CURATED_ARTIFACTS.filter((a) => a.preferredShellId === shellId);
}

interface Archetype {
  category: string;
  prefixes: string[];
  shape: CatalogEntry['shape'];
  material: CatalogEntry['material'];
  massRange: [number, number];
  radiusRange: [number, number];
  bountyRange: [number, number];
  salvageRange: [number, number];
  researchRange: [number, number];
  stories: string[];
  fact: string;
  quirks: string[];
}

const ARCHETYPES: Archetype[] = [
  {
    category: 'Booster Debris',
    prefixes: ['SL-12 Ullage Casing', 'Centaur Interstage Ring', 'Ariane Thrust Frame', 'Delta-II Casing', 'Proton Stage-3 Hull'],
    shape: 'booster',
    material: 'aluminum',
    massRange: [180, 520],
    radiusRange: [1.3, 2.2],
    bountyRange: [130, 260],
    salvageRange: [240, 460],
    researchRange: [6, 14],
    stories: [
      'Spent upper-stage casing left tumbling after a 1994 passivation valve jam.',
      'Scorched aluminum interstage ring carrying intact telemetry strain gauges.',
      'Boosters from an early commercial constellation launch — clean titanium weld seams.',
    ],
    fact: 'Derelict rocket upper stages account for a huge share of total orbital mass. Because they are large and hollow, a single impact with a spent stage can spawn thousands of secondary fragments.',
    quirks: [
      'Still bears a faintly stenciled "THIS END TOWARD SPACE" arrow.',
      'Museum interns spent three hours sweeping scorched insulation foam off the gallery floor.',
    ],
  },
  {
    category: 'Decommissioned Satellite',
    prefixes: ['METEOSAT Relay', 'COSMOS Beacon', 'IRIDIUM Bus', 'NOAA-B Weather Core', 'ORBIT-COM Node'],
    shape: 'satellite',
    material: 'gold-foil',
    massRange: [240, 680],
    radiusRange: [1.5, 2.4],
    bountyRange: [180, 340],
    salvageRange: [360, 680],
    researchRange: [12, 24],
    stories: [
      'Battery bus failed in 2003; gold Kapton foil and optical star-tracker still intact.',
      'Retired weather relay still chirping a faint 137 MHz carrier on sunlit passes.',
      'Legacy comm satellite with high-purity reaction wheels prized by salvage labs.',
    ],
    fact: 'Multi-Layer Insulation (MLI) — the famous crinkly gold Kapton foil wrapped around satellites — isn’t actually gold; it’s ultra-thin aluminized polyimide film that shields electronics from +120 °C sun and -150 °C shadow.',
    quirks: [
      'Its star-tracker kept politely reporting "STILL LOST" for eleven consecutive years.',
      'Crinkles louder than a movie-theater snack bag when carried through the museum hallway.',
    ],
  },
  {
    category: 'Payload Fairing Half',
    prefixes: ['Composite Nose Shell', 'Acoustic Fairing Half', 'Vented Shroud Segment'],
    shape: 'fairing',
    material: 'composite',
    massRange: [90, 240],
    radiusRange: [1.2, 1.9],
    bountyRange: [95, 190],
    salvageRange: [180, 320],
    researchRange: [5, 11],
    stories: [
      'Honeycomb carbon fairing jettisoned slightly high during a rapid ascent profile.',
      'Acoustic liner foam still clings to the interior ribs — light and awkward to scoop.',
    ],
    fact: 'Payload fairings protect delicate satellites from roaring supersonic airflow during launch, then split in half once above the dense atmosphere to save mass. Modern launch providers often recover fairings with parachutes and ocean vessels.',
    quirks: [
      'Surprisingly roomy inside — two museum volunteers briefly debated turning it into a reading nook.',
    ],
  },
  {
    category: 'Solar Array Wing',
    prefixes: ['GaAs Solar Paddle', 'Hinged Wing Segment', 'Photovoltaic Truss'],
    shape: 'panel',
    material: 'composite',
    massRange: [65, 175],
    radiusRange: [1.1, 1.8],
    bountyRange: [90, 180],
    salvageRange: [210, 390],
    researchRange: [8, 16],
    stories: [
      'Sheared off at the deployment hinge; triple-junction cells remain surprisingly unpitted.',
      'Micrometeoroid pitting across the wing tells a 20-year history of LEO dust.',
    ],
    fact: 'Spacecraft solar wings are peppered by microscopic paint flecks and micrometeoroids every year. Returning real arrays to Earth gives scientists direct data on the sub-millimeter debris environment that ground radar cannot see.',
    quirks: [
      'Still generates 4.2 watts under the museum gift-shop track lighting.',
    ],
  },
  {
    category: 'Vintage Science Probe',
    prefixes: ['GEOS-II Magnetometer', 'VANGUARD-X Sphere', 'SOLRAD Film Canister', 'ION-7 Calibration Drum'],
    shape: 'probe',
    material: 'titanium',
    massRange: [75, 210],
    radiusRange: [0.95, 1.5],
    bountyRange: [160, 300],
    salvageRange: [440, 820],
    researchRange: [20, 38],
    stories: [
      '1968 calibration sphere machined from solid titanium — museum curators will pay top dollar.',
      'Radiation-hardened experimental probe thought lost during a solar storm in 1979.',
      'Contains sealed analog dosimetry plates exposed to four decades of Van Allen flux.',
    ],
    fact: 'Passive radar-calibration spheres of known size and mass are placed in orbit so ground radar networks can benchmark tracking accuracy and measure subtle upper-atmosphere density changes driven by solar cycles.',
    quirks: [
      'Precision-machined to 0.01 mm — and still somehow rolled under the curator’s desk during intake.',
    ],
  },
  {
    category: 'EVA Lost Hardware',
    prefixes: ['EVA Tethered Toolbag', 'Torque Wrench Pouch', 'Thermal Camera Housing'],
    shape: 'toolbag',
    material: 'steel',
    massRange: [22, 65],
    radiusRange: [0.75, 1.05],
    bountyRange: [80, 150],
    salvageRange: [280, 520],
    researchRange: [14, 26],
    stories: [
      'Slipped free during a rushed solar-panel EVA; grease gun and sockets still zippered inside.',
      'Unexpectedly reflective target tracked by amateur astronomers for nine months.',
    ],
    fact: 'Spacewalk tools are custom-built with oversized triggers for pressurized gloves, special low-outgassing lubricants, and wrist tethers — though even careful astronauts occasionally lose grip of a bolt or pouch.',
    quirks: [
      'The 10 mm socket inside is, predictably, still missing.',
    ],
  },
];

export function getCatalogEntryByNumber(num: number): CatalogEntry {
  const clamped = ((Math.floor(num) - 1 + TOTAL_CATALOG_OBJECTS) % TOTAL_CATALOG_OBJECTS) + 1;
  const curated = CURATED_BY_NUMBER.get(clamped);
  if (curated) {
    return { ...curated };
  }

  const rng = mulberry32((clamped * 2654435761) ^ 0x9e3779b9);

  // Rare vintage probes & EVA toolbags appear less frequently
  const roll = rng();
  let archIdx = 0;
  if (roll < 0.30) archIdx = 0;
  else if (roll < 0.56) archIdx = 1;
  else if (roll < 0.72) archIdx = 2;
  else if (roll < 0.85) archIdx = 3;
  else if (roll < 0.94) archIdx = 4;
  else archIdx = 5;

  const arch = ARCHETYPES[archIdx];
  const prefix = arch.prefixes[Math.floor(rng() * arch.prefixes.length)];
  const year = 1964 + Math.floor(rng() * 62);
  const suffixCode = String.fromCharCode(65 + Math.floor(rng() * 26));
  const padded = String(clamped).padStart(5, '0');

  const lerp = (a: number, b: number) => a + (b - a) * rng();

  return {
    catalogId: `OBJ-${padded}`,
    name: `${prefix} ${year}-${suffixCode}`,
    category: arch.category,
    year,
    origin: 'procedural',
    story: arch.stories[Math.floor(rng() * arch.stories.length)],
    educationalFact: arch.fact,
    comedicNote: arch.quirks[Math.floor(rng() * arch.quirks.length)],
    mass: Math.round(lerp(arch.massRange[0], arch.massRange[1])),
    radius: Number(lerp(arch.radiusRange[0], arch.radiusRange[1]).toFixed(2)),
    material: arch.material,
    shape: arch.shape,
    bountyValue: Math.round(lerp(arch.bountyRange[0], arch.bountyRange[1])),
    salvageValue: Math.round(lerp(arch.salvageRange[0], arch.salvageRange[1])),
    researchValue: Math.round(lerp(arch.researchRange[0], arch.researchRange[1])),
  };
}

export function createPlayerDebrisCatalogEntry(
  seq: number,
  craftName: string,
  mass: number,
  reason: string
): CatalogEntry {
  const padded = String(seq).padStart(4, '0');
  return {
    catalogId: `PLY-${padded}`,
    name: `${craftName} (Derelict)`,
    category: 'Player Wreckage',
    year: 2026,
    origin: 'player',
    agencyOrNation: 'Your Cleanup Program',
    story: `Your own mission hardware left in orbit (${reason}). Vulnerable to debris strikes & fragmentation until recovered.`,
    educationalFact:
      'Even orbital cleanup missions must carefully manage their own propellant budgets and passivation! Stranding a cleanup tug adds new mass to the exact congested shells it was sent to clear.',
    comedicNote:
      'Quietly displayed in the Museum’s "Lessons Learned" alcove behind a velvet rope.',
    mass: Math.max(80, Math.round(mass)),
    radius: 1.55,
    material: 'aluminum',
    shape: 'wreck',
    bountyValue: 110,
    salvageValue: 260,
    researchValue: 8,
    isPlayerDebris: true,
  };
}
