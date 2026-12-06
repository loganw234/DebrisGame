# DebrisGame — Design Notes

*Working title. Living design notes capturing our gameplay, physics, and progression plan.*

---

## 1. Core Gameplay Loop

1. **Build (Hybrid Blueprint Bench):** Assemble a craft from the **Rocket Set** + **Collector/Structure Set**, braced with point-to-point trusses and material/thickness panels.
2. **Plan the Flight (Interactive Flightplan):** On the orbital map, guide your planned path — choose orbital ring(s) to stay in (e.g., staying in the lowest ring for a full pass), mission arc length, and target landing zone. Live calculations show **required fuel vs. fuel reserve/excess** for your current craft.
3. **Launch & Active Physics Flight (~60–120 s per manual run):** Fly manually with `W/S` throttle and `A/D` rotation, keeping speed inside a healthy envelope while aiming mouse-controlled tools (starting with a basic kinetic gun) and physically catching debris with cork pads, scoops, and structures.
4. **Dispose or Haul Home:**
   - **Destroy / De-orbit:** Vaporize tiny flecks or impart real retrograde momentum to push small/medium debris into an ejection/re-entry orbit for **Cleanup Bounties**.
   - **Capture & Return:** Embed small debris in cork/aerogel or trap chunks in scoops/bays and haul them back for **Salvage Value**, **Research Points**, and unique **Catalog Object bonuses/stories**.
5. **Guided Re-entry & Touchdown:** Follow the flightplan guideline (or dip off-line and use the return-to-line arrow to rejoin) toward your chosen landing zone, compensating for gained cargo mass and remaining fuel.
6. **Recovery, Research & Fleet Expansion:** Earn cash & research scaled by landing zone and integrity, unlock new parts/materials/tools, and eventually build secondary Launch Sites that autonomously replay your proven human-flown runs.

---

## 2. Physics-First Simulation & Scalable World

Physics is the heart of the game — collisions, momentum transfer, torque, recoil, containment, and orbital motion are all real simulated mechanics rather than abstract stat rolls.

### Scale Settings (Compact Default → Optional Earth Scale)
- **Default Preset (Snappy Arcade-KSP Scale):** Compact planet and orbital shells tuned for crisp **60–120 second** manual launches with strong visual readability.
- **Configurable Scale Settings:** Planet radius, gravity, atmosphere height, and shell radii are fully configurable — including a **1:1 Earth-scale preset** (paired with higher time-warp).
- **Floating-Origin Architecture (Key Technical Rule):** To keep physics rock-solid from compact scale all the way to Earth scale (6,371 km) without floating-point jitter:
  - Orbital positions and gravity integration run in `float64` planet-centered coordinates.
  - Rigid-body collisions, torque, impacts, and rendering run in a **craft-centered local meter frame** (`planck-js` / Box2D-style solver) synced with nearby debris bodies.

### Core Physics Interactions
- **Real Momentum & Torque:** Every debris impact transfers linear impulse and off-center rotational torque to the craft; trapping heavy debris shifts your center of mass and delta-v.
- **Gun Recoil & Mass-Ratio Physics:** Firing the basic kinetic gun imparts real recoil on the craft and real impulse on hit debris:
  - *Tiny debris (1 mm–1 cm):* Shattered/vaporized cleanly.
  - *Slightly larger debris (1 cm–10 cm):* Knocked onto a new orbit — shooting retrograde pushes it into a decaying ejection trajectory; sloppy shots can knock it higher!
  - *Large derelicts (boosters, dead satellites):* Too massive for the starter gun to meaningfully budge — pellets visibly spark/ping off with negligible orbit change.
- **Material & Cork Capture Physics:** Thick **cork panels** physically absorb low-to-moderate energy micro-debris on impact (visually embedding flecks and adding tiny mass while gradually wearing down cork thickness), whereas hard impacts on thin metal panels ricochet or puncture.
- **Geometric Containment:** Scoops, funnels, and hinged cages trap debris because of actual physical walls and collision geometry.

---

## 3. Interactive Flightplan, Controls & Staging

### Pre-Flight Flightplan Editor
- Before launch, players shape their mission path directly on the orbital map:
  - Choose target orbital shell(s) (e.g., hug the lowest ring the whole flight, climb-and-dip, or sub-orbital skim).
  - Choose orbit duration / pass arc and select a target surface **Landing Zone**.
  - Live **Fuel & Δv Gauge** compares flightplan requirement against the craft's propellant, clearly displaying **fuel reserve / excess** available for off-line detours, cargo mass penalties, and correction burns (or warning if fuel falls short of the chosen pad).

### Manual Flight Controls
- **`W / S` — Throttle & Speed Envelope:** Maintaining speed inside a target range is active gameplay:
  - **Too fast:** Risk losing control/craft to hypervelocity impacts, thermal stress, or overshooting the orbital corridor.
  - **Too slow:** Premature decay, missing the chosen landing site.
- **`A / D` — Rotation:** Point scoops/cork pads into the debris stream, counteract impact spin, align burns.
- **Fuel Management:** Monitor propellant (and tool ammo/power) continuously as extra captured mass lowers acceleration.
- **Guideline & Return Arrow:** Your pre-planned flightplan renders as a live guideline. Deviating off-line to dodge or chase rare objects is encouraged; a directional **return-to-line arrow** guides you back whenever you want to rejoin your landing approach.
- **Mouse — Directional Tools & Abilities:** Aim and fire turrets/guns, harpoons, nets, magnet cones, drag-sail taggers, or laser brooms independently of craft thrust.

### Staging Modes
- **Simple Mode (Default):** Streamlined staging so early and casual flights stay focused on contraption design and debris cleanup.
- **Advanced Mode:** Full manual KSP-style stage configuration (custom stage order, decouplers, multi-stage boosters, jettisonable scoops/tanks).

---

## 4. Hybrid Craft Builder & Starter Kit

### Part Sets & Controlled Freeform Tools
1. **Rocket Parts Set:** Command pods/avionics, fuel tanks, thrusters/boosters, RCS, decouplers, heat shields, parachutes, landing legs — providing clean **hardpoint attachment points**.
2. **Collector & Structure Set:** Cork pads, aerogel blocks, scoop doors/hinges, cargo cages, sealed waterproof bays, Whipple armor, basic kinetic gun, electromagnets, nets, tether harpoons, drag sails, laser brooms.
3. **Controlled Freeform Engineering:**
   - **Point-to-point truss supports** between any two valid anchor points.
   - **Shaped panels / scoops** anchored between valid points with **material** and **thickness** choices (trading mass/cost against durability, capture absorption, and ricochet behavior).

### Bootstrap Free Craft & Starting Loadout
- **Bootstrap Subsidy Craft (Always Free if Broke):** A bare-bones starter rocket so a player who loses everything can never soft-lock — just enough performance to scrape early cash and rebuild.
- **Starter Loadout Concept:**
  - Simple rocket core + thruster + basic chute/legs
  - **Thick Cork Nose / Capture Pads** to physically catch and embed small 1 mm–10 cm debris
  - **Basic Kinetic Gun** (mouse-aimed) to destroy tiny flecks or knock slightly larger debris into de-orbit/ejection paths (ineffective against heavy derelicts).

---

## 5. Debris Ecosystem, ~80k Catalog & Self-Inflicted Kessler

### Small / Untracked Debris (1 mm – 10 cm)
- High-count procedural particles tracking **weight/mass, material, and velocity**.
- Provide bulk bounty/scrap income, embed into cork/aerogel, test funnel geometry, and erode weak surfaces at high speed.

### Large Tracked Objects (~80,000 Seeded Catalog IDs)
- Every larger object carries a **unique Catalog ID**, object class (*booster debris*, *weather relay*, *fairing half*, *payload adapter*, *lost tool*, *vintage probe*), unique bonus/research reward, and a short discovery story logged upon de-orbit or recovery.

### Player-Created Debris (`PLY-####`) & Kessler Compounding
- Lost, broken, or stranded player craft **remain in orbit** with their own Catalog IDs!
- Crucially, stranded player craft can themselves be **struck by other debris and fragmented**, spawning fresh clouds of shrapnel and compounding the orbital hazard until you clean up your own mess (or salvage it back!).

---

## 6. Orbital Shells, Surface Zones & Multi-Site Automation

### Orbital Shell Progression (Tunable Sizes)
1. **VLEO Dust Band** — Low altitude, gentle relative speeds, natural drag decay; ideal for starter cork pads & basic guns.
2. **LEO Comm Ring** — Denser 1 mm–10 cm shrapnel + booster debris; rewards custom scoops, trusses, and aerogel.
3. **Cross-Orbit / Shrapnel Belt** — High relative velocities; demands Whipple shielding, careful speed-envelope flying, and stronger capture tools.
4. **MEO Derelict Belt** — Heavy dead satellites & tumbling stages; requires grapples, tethers, drag sails, or multi-stage rigs.
5. **GEO Graveyard** — High delta-v, high-value rare catalog objects, precision fuel & return planning.

### Surface Landing Zones
- **Home Spaceport / Launch Sites:** Top salvage value, minimal recovery cost, intact parts reusable.
- **Plains / Friendly Land:** Small recovery haul fee.
- **Open Ocean:** Higher ship recovery cost + saltwater penalty unless sealed bays are used.
- **Mountains / Polar:** High extraction cost + rough touchdown risk.
- **Restricted / Populated:** Fines for uncontrolled debris drops.

### Progression & Multi-Launch-Site Automation
- **Drivers:** Shell cleanliness & Kessler risk meter, rotating contracts (bulk quotas + targeted Catalog ID missions), R&D part/material tree.
- **Additional Launch Sites:** Unlockable around the planet ring **only after** the player has craft capable of surviving autonomous launches. Each extra site can be assigned a proven human-flown blueprint/flightplan and will autonomously launch and repeat that mission in the background.

---

## 7. Visual Direction & Tech Stack

- **Aesthetic:** Clean schematic / technical vector blueprint (dark slate background, crisp vector lines, speed-band HUD, guideline spline + return arrow, material-coded hatching/thickness).
- **Generative SVG Assets:** Procedural SVG generators for all parts, trusses, material panels, debris silhouettes, and surface markers.
- **Browser Stack:** TypeScript + Vite + HTML5 Canvas (crisp schematic rendering + procedural SVG sprites) + `planck-js` (Box2D rigid-body physics in craft-local frame) paired with a `float64` orbital integrator.

---

## 8. Proposed v0.1 Playable Prototype Slice

Goal: Get the **core physics joy** playable in the browser fast (before building the full tech tree or multi-site automation):

1. **Tunable Compact Planet & 2 Orbital Shells (VLEO + LEO)** with surface landing zones (Spaceport, Plains, Ocean, Mountains) and a Scale Settings panel (Compact default + Earth-scale toggle to validate floating-origin early).
2. **Hybrid Blueprint Builder (Starter Set):**
   - Rocket parts: Pod, Fuel Tank, Main Engine, Chute, Landing Legs.
   - Collector/Structure: Thick Cork Pad, Basic Kinetic Gun, Angled Scoop Wall.
   - Freeform tools: Point-to-point Truss + Material/Thickness Panel (`Aluminum`, `Steel`, `Cork`).
   - Free Bootstrap preset button.
3. **Interactive Flightplan Overlay:** Pick ring + arc length + landing zone, inspect live **Fuel Required vs. Excess Margin**, hit Launch.
4. **Active Physics Flight (`WASD` + Mouse):**
   - Floating-origin `float64` orbit + `planck-js` rigid-body collisions, impact torque, cork embedding, scoop funneling, and mouse-aimed kinetic gun with real recoil + mass-ratio impulse on debris.
   - Speed-envelope HUD, fuel gauge, live flightplan guideline + off-line return arrow, time-warp.
   - Mix of lightweight micro-debris + seeded Catalog ID larger objects (`OBJ-#####`) + crashed player ships persisting as `PLY-####` debris that can fragment on impact.
5. **Landing & Payout Loop:** Touchdown zone detection → itemized payout (`Bounties + Salvage + Catalog Bonuses - Recovery Cost`) → Cash & Research + 2–3 unlockable parts/materials to feel the incremental loop!
