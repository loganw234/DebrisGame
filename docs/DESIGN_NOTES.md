# DebrisGame — Design Notes

*Working title. Living architecture & design reference documenting the game's physics, progression, feedback loops, and accessibility systems.*

---

## 1. Core Gameplay Loop

1. **Build & Stress-Test (Hybrid Blueprint Bench):** Assemble a craft from collapsible **Rocket** + **Collector/Structure** part groups, braced with point-to-point trusses and variable-thickness material panels (`Cork`, `Aluminum`, `Steel`, `Silica Aerogel`, `Whipple Shield`). Inspect live **Joint Stress Heatmaps**, run a free **Pad Shake Test**, save multiple specialized craft to the **Hangar**, or exchange validated **`DG1:...` Blueprint Share Codes**.
2. **Plan the Flight (Interactive Flightplan):** On the orbital map, guide your planned path — choose target orbital shell (`VLEO`, `LEO`, `SSO-X`, `MEO`, `GEO`), orbit loop count, and target surface landing zone. Live telemetry compares **required Δv vs. reserve/excess**, highlights active Contracts & `★` Museum Relics in the targeted ring, and tracks persistent **Ring Cleanup %**.
3. **Launch & Active Physics Flight (~60–120 s per manual run):** Launch under **Guidance Autopilot (`[G]`)** or full manual (`W/S` throttle, `A/D` rotation, `[Space]` Tactical Pause, `[Shift]` `0.25×` Precision Slow-Mo). Overloaded unbraced wide wings can snap during high-G liftoff unless braced with trusses or throttled gently.
4. **Dispose or Haul Home:**
   - **Destroy / De-orbit:** Vaporize tiny flecks with Kinetic Cannons or zero-ammo Laser Ablation Nudgers, push scrap retrograde into re-entry, deploy inflatable **Drag-Sails (`[V]`)**, or sling debris into atmospheric decay for **Cleanup Bounties** and Discovery entries.
   - **Capture & Return:** Embed micro/small debris in cork/aerogel, stabilize tumbling derelicts with **Capture Nets (`[N]`)**, reel & secure compact salvage with **Cable Harpoon Winches** or **Magnetic Tractor Beams**, and affix large artifacts onto **Mag-Lock Salvage Clamps** for **Salvage Value**, **Research Points**, and permanent **Orbital Heritage Museum** exhibits.
5. **Post-Flight Debrief, Catch Map & Gazette:** Review itemized payouts, per-fixture refurbishment refunds, and a schematic **Post-Flight Catch Map** showing caught grain/fragment counts per panel, bounced escape deflection vectors, sheared parts, and a targeted Builder Note. Read and export (as a 960×640 PNG) each mission's reactive front page of **The Orbital Gazette**.
6. **Research, Contracts & Autonomous Fleet:** Spend Cash & RP across the 19-node linked **Tech Tree** (with Field-Data RP discounts for in-flight feats), complete launch-window Contracts, and build secondary **Autonomous Launch Sites** that dispatch your actual blueprinted craft concurrently alongside manual flights.

---

## 2. Physics-First Simulation & Scalable World

Physics is the core of every decision — collisions, momentum transfer, torque, recoil, structural G-load bending, containment, and orbital motion are all simulated rather than abstracted.

### Scale Settings (Compact Default → 1:1 Earth Scale)
- **Default Preset (Compact Arcade-KSP):** Tuned for snappy **60–120 second** manual launches with strong visual readability.
- **Configurable Scale Settings:** Planet radius, surface gravity, atmosphere height, and shell radii are fully configurable — including **Extended Compact** and **1:1 Earth Scale (6,371 km)** with scaled propulsion and higher time-warp.
- **Floating-Origin Architecture:**
  - Orbital positions and gravity integration run in `float64` planet-centered coordinates.
  - Rigid-body collisions, torque, impacts, and craft rendering run in a **craft-centered local meter frame** (`planck` Box2D solver) synced with promoted nearby debris bodies.

### Structural Stress & Core Physics Interactions
- **Bench Joint Stress & Liftoff Pad Collapse:** `computeJointStressReport()` evaluates part seams and cantilevered panels against scale-invariant launch G-load (`rawThrust / (wetMass * g0)`) and outboard lever arm, with truss triangulation dramatically cutting bending moments. This exact stress map feeds both the Builder's **Stress Overlay** / **Shake Test** and `FlightSimulation`'s powered liftoff G-load shear check — creating distinct viable archetypes (*Gentle Wide-Wing Sweepers* vs. *Truss-Braced High-TWR Interceptors*).
- **Real Momentum, Torque & Connectivity:** Every debris impact transfers linear impulse and off-center rotational torque; clamping heavy derelicts shifts CoM and inertia. Severing a root segment detaches disconnected downstream fixtures and scatters their captured particles unless braced via an alternate truss path.
- **Material Capture & Wear:** Thick **Cork** and **Silica Aerogel** physically embed low-to-moderate relative speed micro/small debris and sweep ambient orbital micro-dust while visibly eroding HP (triggering realistic refurbishment costs on landing). Thin **Aluminum/Steel** funnels guide or ricochet scrap; **Whipple Shields** vaporize incoming hypervelocity bolts.
- **Speed Envelope & Thermal Overload:** Exceeding the safe orbital speed envelope or plunging steeply into atmosphere builds thermal stress (mitigated by **Ablative Heat Shields** and Ceramic Coating passives). With the optional **Thermal Overspeed Auto-Brake** assist enabled, cutting throttle (`[X]`) progressively bleeds excess velocity back into the safe band; disabling the assist enforces pure Newtonian speed management.
- **Engine Audio & Dry Tanks:** `effectiveThrottle` drops to `0` immediately whenever propellant hits `0 kg` or no active engines remain, silencing engine rumble cleanly while preserving atmospheric wind ambience.

---

## 3. Controls, Camera, Staging & Assists

### Flight Controls & Time Control
- **`W / S` (`Z` Max / `X` Cut) & `A / D`:** Manual throttle & rotation with crisp SAS angular damping (`[F]`). Manual keys temporarily override Guidance Autopilot (`[G]`), and `[X]` holds override long enough for deliberate coasting or thermal cool-down.
- **`Space` (Tactical Pause) & `Shift` (`0.25×` Precision Slow-Mo):** Pause anytime to plan a maneuver or inspect radar; hold (or tap in Toggle mode) `Shift` for precision aiming and docking.
- **Mouse & Tool Keys:** Aim **Kinetic Cannons / Laser Ablation Nudgers (`LMB`)**, **Magnetic Tractor Beam / Cable Harpoon Winch (`RMB` / `[E]`)**, **Mag-Clamp Release (`[J]`)**, **Drag-Sail (`[V]`)**, **Capture Net (`[N]`)**, **Chute (`[P]`)**, **Next Stage (`[B]`)**, and **Target Lock (`[T]`)**.
- **Staging Modes:** **Simple Mode** (default — automatic ascent/chute choreography) and **Advanced Mode** (KSP-style stage assignment & inline decouplers).

### Accessibility & Flight Assists Suite
Every assist is optional and tweakable anytime in **Settings** (with **Relaxed Assisted**, **Standard**, and **Full Manual** presets that never overwrite an active Reduced Motion preference, and persist across Campaign Resets):
- **Auto-Grab Assist (`[U]`):** Cable Harpoon and Magnetic Tractor automatically acquire, reel in, and secure manageable targets smaller than the ship. Manual `[RMB]` release still evaluates sling-to-re-entry trajectories and applies a cooldown so Auto-Grab never snatches released or `[J]`-ejected objects back.
- **Auto-Sail / Auto-Net Assist:** Automatically deploys Drag-Sails or Capture Nets directly onto triggering Conjunction derelicts or fast-tumbling `★` relics in range.
- **Auto-Slow on `★` Relic / Conjunction Approach:** Brief `0.5×` slow-motion window (3 s, zero sudden camera zoom) when a featured relic or conjunction enters capture range.
- **Flight Start Defaults & Thermal Auto-Brake:** Individual toggles for starting flights with Guidance `[G]`, SAS `[F]`, Auto-PD `[C]`, and Thermal Auto-Brake enabled or disabled (`Full Manual` disables all of them).
- **Visual, Motion & Comfort Controls:** **Simple Flight HUD**, **Camera Shake (`0%–100%`)**, **Reduced Motion** (suppresses shake, sudden camera zoom lunges/pans, and pulsing shockwave rings while preserving helpful slow-mo reaction time), **5 Colorblind & High-Contrast Palettes**, **Text / UI Scale (`90%–125%`)**, **High-Legibility Sans Telemetry**, **Visual Audio Cues / Sound Captions**, **Hull & Landing Forgiveness (`50%–150%`)**, and merged shear/cargo-loss alert toasts.

---

## 4. Debris Ecosystem, Teaching Relics, ~80k Catalog & Kessler Risk

- **Ambient Dust & Micro/Small Debris (1 mm – 10 cm):** Procedural particles tracking mass, material, and velocity; sweep into cork/aerogel, test scoop geometry, and erode exposed pads.
- **Early Teaching Relics (`First-Steps Gallery`, `EDU-0001`–`EDU-0004`):**
  - `EDU-0001` **First Orbital Dust Jar** — unfailable first-flight exhibit introducing sweeping & returning (foreshadowing the Moon Dust Easter Egg).
  - `EDU-0002` **Marked Vanguard Paint Fleck** — phase-aligned ~105 m ahead and slightly off-corridor in VLEO so a gentle course nudge embeds it straight into cork (serves as the opening zero-tech Museum contract).
  - `EDU-0003` **Battle-Worn Cork Pad** — awarded upon returning a visibly eroded cork pad (`<55%` HP) to teach abrasion & refurbishment.
  - `EDU-0004` **Self-Salvaged Wreck Fragment** — awarded when cleaning up your own `PLY-####` wreck, plaque-mounted with the original *Orbital Gazette* front-page headline from when the craft was lost.
- **~80,000 Seeded Catalog Objects & 20+ Curated Relics:** Deterministic catalog entries plus curated historical space-debris artifacts and comical orbital oddities with educational facts, Curator notes, and SVG silhouettes.
- **Player-Created Debris (`PLY-####`), High-Speed Dispersion & Kessler 100% Cascade:** Stranded or shattered craft persist in orbit with their originating mission headline. Ramming heavy derelicts or catalog stages head-on (`relSpeed > 32 m/s`) disperses them into glowing high-speed shrapnel bursts and shockwave rings. Dynamic **Conjunction Alerts** reward intercepting converging pairs; if the global **Kessler Index hits 100%**, a 5-wave **Kessler Cascade Event** fires chained orbital fragmentations across both close-up flight and planetary map rings, triggers a pulsing red-alert HUD warning, and prints a dedicated `"SKY LOCKDOWN: KESSLER CASCADE HITS 100%"` *Orbital Gazette* front page.

---

## 5. Progression, Contracts, Tech Tree & Autonomous Fleet

- **5 Orbital Shells:** `VLEO Dust Band` → `LEO Comm Ring` → `Cross-Orbit Shrapnel Belt (SSO-X)` → `MEO Derelict Belt` → `GEO Graveyard`. Persistent **Ring Cleanup %** visibly thins ambient debris and softens outer hazards as you push each shell toward `80%`.
- **Surface Landing Zones:** `Home Spaceport` (top salvage, minimal recovery fee, high per-fixture reuse), `Plains`, `Open Ocean` (saltwater penalty unless using a Sealed Cargo Bay), `Mountains`, and `Restricted Metro` (impact fines).
- **Band-Tailored, Playstyle-Flexible Contracts:** Rotating Agency (`5 launches`) and Museum (`6 launches`) commissions adapt to each orbital band (`VLEO` → `GEO`) and your unlocked tech tier while always offering **Intact Salvage**, **De-Orbit / Disposal**, **Tactical / Hazard** (Conjunction intercepts, Zero-Shear armored sweeps, Zero-Detonation hazard ops), and **Any-Method** choices simultaneously with interactive Playstyle & Band filters. Flying a deeper/harder orbital shell also counts toward lower-band contracts, and launch-based timers never tick down while away.
- **19-Node Linked Tech Tree (5 Tiers × 4 Branches):**
  - *Capture Branch:* Cable Harpoon Winch → Magnetic Tractor Beam & Capture Net → Mag-Lock Clamps & Drag-Sail Pod → Dual Mag-Lock Rack.
  - *Materials Branch:* Reinforced Cork & Bulkheads → Ablative Heat Shield & Silica Aerogel → Sealed Recovery Bay → Whipple Hypervelocity Armor.
  - *Propulsion Branch:* High-Capacity Tanks & RCS → Valkyrie Vacuum Bell & Inline Decouplers → Hall-Effect Ion Thruster → Titan Heavy Booster & Jumbo Tank.
  - *Defense & Fleet Branch:* Recovery Logistics → Laser Ablation Nudger & Rotary PD → Deep-Space Telemetry Radar → Autonomous Fleet Avionics (unlocks secondary launch pads running your actual blueprinted craft live in orbit!).
  - **Field-Data Research Goals:** In-flight feats (first safe landing, wearing through cork, harpoon catch, surviving a thermal warning, averting a conjunction) grant 20–30% RP discounts on matching Tech Tree nodes.

---

## 6. Architecture, Security & Verification

- **Tech Stack & Code-Splitting:** TypeScript + Vite (dynamically code-split views keeping the initial landing bundle at ~91 kB / ~28 kB gzipped with zero >500 kB chunks) + HTML5 Canvas + procedural SVG asset generators + `planck` Box2D solver + layered procedural Web Audio synthesizer (vacuum-muffle lowpass filter, streak-pitched dust embed ticks, cable tension creaks, and hazard audio).
- **Main Menu, Sandbox Mode & Scripted Trailer Pipeline:** `MenuView` (`src/ui/menuView.ts`) renders a live orbital backdrop populated with the player's saved Hangar blueprints sweeping ambient dust alongside pre-game Settings & Accessibility and an isolated **Sandbox / Chaos Mode** (`all 19 techs unlocked, infinite cash, live Kessler % slider, instant Kessler 100% & hazard spawner` saved separately from Campaign). `TrailerDirector` (`src/ui/trailerDirector.ts`) drives an isolated, deterministic ~3.4-minute multi-scene showcase (`?trailer=1`) with color-accented intertitle beat cards, unobstructed gameplay, and audio cue logging; `scripts/record-trailer.mjs` (`npm run record-trailer` / `npm run record-trailer:4k`) automates headless Chrome CDP frame stepping + FFmpeg H.264/AAC encoding + pure-Node stereo procedural audio synthesis.
- **Blueprint Share Code Security (`DG1:...`):** Strict own-property validation against `PARTS` and `PANEL_MATERIALS`, finite coordinate and element-count bounds, name sanitization on decode & save hydration, and full HTML escaping (`escapeHtml`) across all UI views.
- **Automated Test Suite (`src/game/simulation.test.ts`):** 61 Vitest tests covering orbital mechanics, 1:1 Earth-scale floating origin, CoT torque offset & Atmospheric Drag ratings, Closest-Approach intercept predictions, structural connectivity & pad collapse, hazardous multi-behavior derelicts (volatile tank detonation & high-spin net-before-clamp), Kessler 100% Cascade waves & systemic Sky Lockdown / Sandbox economics, band-tailored & playstyle-flexible contract generation/evaluation, cork/aerogel capture & wear, Catch Map bounce recording, `EDU-0002` VLEO phase alignment, Tech Tree prerequisites & discounts, Harpoon/Laser/Net/Tractor/Mag-Clamp tools, Auto-Grab & Auto-Deploy assists, blueprint code security, autonomous fleet runs, and reactive *Orbital Gazette* generation.
