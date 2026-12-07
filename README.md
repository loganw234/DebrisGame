# DebrisGame *(working title)*

> *"The important thing is that the debris comes down. Ideally with the spacecraft."* — Ground Control

A 2D browser-based physics orbital-cleanup game combining KSP-style modular & freeform craft construction, structural joint stress & pad shake testing, interactive orbital flightplanning, floating-origin Box2D debris physics, post-flight catch maps, real-world space-history museum curation, autonomous blueprinted fleets, a full accessibility & assists suite, and a reactive newspaper that prints shareable front-page headlines and telephoto snapshots from your actual flights.

**Play Live (GitHub Pages):** https://loganw234.github.io/DebrisGame/

![DebrisGame Orbital Debris Map](docs/media/orbital_map.png)

---

## Visual Tour

### The Incident & Shareable Orbital Gazette
Every new campaign opens with a 60 fps animated control-room incident—one tipped coffee mug on the satellite tracking console triggers a global Kessler cascade—and every mission thereafter prints a reactive front page of **The Orbital Gazette** with a zoomed telephoto snapshot captured live from your flight. Export any front page as a crisp **960×640 archival PNG** with one click (`Save Front Page (PNG)`).

| Opening Coffee-Mug Cascade | Post-Mission Orbital Gazette |
| :---: | :---: |
| ![Coffee Mug Incident](docs/media/coffee_mug_intro.png) | ![The Orbital Gazette](docs/media/orbital_gazette.png) |

### Hybrid Blueprint Bench (Joint Stress, Shake Test & Share Codes)
Snap rocket parts, fuel tanks, chutes, cannons, harpoons, lasers, nets, heat shields, Mag-Lock clamps, and Drag-Sail pods onto flush hardpoints with machined interstage collars—then brace custom point-to-point trusses and variable-thickness capture/armor panels (`Cork`, `Aluminum`, `Steel`, `Silica Aerogel`, `Whipple Shield`) using collapsible part groups, **`[X]` Mirror Symmetry**, live **Joint Stress Heatmaps**, a free **`Shake Test`** on the bench, a multi-craft **Blueprint Hangar**, and copy-paste **`DG1:...` Blueprint Share Codes**.

![Blueprint Bench with Mirror Symmetry](docs/media/blueprint_bench.png)

### Interactive Flightplan Editor & Persistent Ring Cleanup
Drag around the planet ring to pick a landing zone (`Home Spaceport`, `Plains`, `Ocean`, `Mountains`, or `Restricted Metro`), target any of the 5 orbital bands (`VLEO`, `LEO`, `SSO-X`, `MEO`, `GEO`), track active Contracts and `★` Museum Relics, monitor **Fuel Excess (Δv)**, and watch persistent **Ring Cleanup %** visibly clear each orbital shell toward `80%`.

![Interactive Flightplan Map](docs/media/flightplan_map.png)

### Floating-Origin Orbital Physics, Impact Slow-Mo & Post-Flight Catch Map
Real `float64` orbital mechanics paired with craft-local `planck` Box2D collisions: micro-dust embeds into cork and aerogel, point-defense cannons recoil realistically, unbraced mega-wings collapse under real high-G liftoff loads, heavy scrap shears unarmored wings in slow motion, stranded ships stay in orbit as `PLY-####` hazards until salvaged, and every Mission Debrief draws a schematic **Post-Flight Catch Map** highlighting what each panel caught, where debris bounced off and escaped, and what to tweak next.

![Mid-Orbit Impact Slow-Mo Clip](docs/media/gameplay_impact.gif)

![Impact Slow-Mo Cam Fracture](docs/media/impact_cam.png)

---

## Key Features

- **Main Menu, Sandbox / Chaos Mode, Guided Onboarding & Teaching Relics:**
  - **Main Menu & Living Sky Backdrop:** Launch into an animated orbital horizon where your own saved Hangar blueprints (plus stock designs) drift across the sky sweeping ambient dust, with immediate access to **Continue / New Campaign**, **Sandbox / Chaos Mode**, **Pre-Game Settings & Accessibility**, **Opening Incident Replay**, and the in-engine **Watch Trailer** showcase.
  - **Isolated Sandbox / Chaos Mode:** All 19 Tech Tree nodes unlocked, unlimited funds, all 4 launch sites open, live topbar **Kessler % Slider (`0–100%`)**, and an in-flight **Chaos Bar** to spawn `Volatile Tank`, `High-Spin Array`, or `Multi-Module Wreck` targets or trigger an instant **`☢ Kessler 100%`** cascade without ever touching your Campaign save.
  - Fresh runs (`?fresh=1` or Reset Campaign) walk players step-by-step through assembling the free **\$0 Bootstrap Cork-Dart**, taking a 3-stop spotlighted tour of the **Flightplan Map**, and flying a hands-free **Autopilot** first orbit before unlocking the full workbench and menus.
  - **First-Steps Gallery (`EDU-0001`–`EDU-0004`):** Four milestone relics each teach one core verb—**First Orbital Dust Jar** (*Sweep & Return*), **Marked Vanguard Paint Fleck** (*Course Nudge* in VLEO, requiring zero extra tech), **Battle-Worn Cork Pad** (*Wear & Refurbish*), and **Self-Salvaged Wreck Fragment** (*Clean Your Own Mess*, displayed alongside the original *Orbital Gazette* headline from when you lost it).
- **Modular + Freeform Craft Builder:**
  - Collapsible Rocket & Collector part groups, centered tank side hardpoints, live **Center of Mass (CoM)** + **Center of Thrust (CoT)** thrust-axis vector & torque-arm warnings, **Atmospheric Drag Rating** (`Sleek` → `Flying Barn`), **Simple vs. Advanced Staging**, LMB subtree dragging, RMB delete/deselect, **`[X]` Mirror Symmetry**, and **Saved Blueprint Hangar**.
  - **Bench Joint Stress & Pad Shake Test:** Color-coded joint stress overlay scaling with thrust-to-weight (`launchG`) and cantilever width—rewarding both *Gentle Wide-Wing Sweepers* and *Truss-Braced High-TWR Interceptors*. Run a free 2.2 s **Shake Test** before paying to launch; overloaded unbraced wings also physically shear under high-G liftoff in flight.
  - **Shareable Blueprint Codes (`DG1:...`):** One-click **Copy Code** / **Import Code** with strict part/material validation, HTML sanitization, R&D unlock checking, and overwrite confirmation.
- **Orbital Flight, Salvage & Rendezvous Tools:**
  - **Guidance Autopilot (`[G]`)**, **SAS (`[F]`)**, **Tactical Pause (`[Space]`)**, and **0.25× Precision Slow-Mo (`[Shift]`)** with instant manual `W/S/A/D` override and optional thermal overspeed auto-braking on throttle cut (`[X]`).
  - **Target Lock (`[T]`) & Closest-Approach Markers:** Click-to-lock or cycle targets to see rendezvous distance, closing speed, screen-edge guidance chevrons, and KSP-style **Closest-Approach (`CA`) intercept diamonds** predicting minimum separation up to 28 seconds ahead.
  - **Progressive Capture & Defense Arsenal:** Auto Point-Defense Kinetic Cannon (`[C]` / `LMB`), **Mechanical Cable Harpoon Winch** (Tier 1 tethered reel with audible tension creak & small-item securing), **Zero-Ammo Laser Ablation Nudger** (Tier 2 continuous optical beam), **Weighted Kevlar Capture Net (`[N]`)**, **Magnetic Tractor Beam (`RMB` / `[E]`)**, **Mag-Lock Salvage Clamps (`[J]`)**, **De-Orbit Drag-Sails (`[V]`)**, **Ablative Heat Shield**, and **Hall-Effect Ion Thruster**.
  - **Hazardous & Multi-Behavior Derelicts:** Outer rings spawn **Pressurized Hydrazine Tanks** (detonate into shrapnel if shot with Laser or Cannon—use Drag-Sails or gentle Tractor!), **High-Spin Comms Arrays** (deflect Mag-Lock clamps until arrested with a **Capture Net `[N]`**), and high-value **Multi-Module Station Wrecks** (`1.85×` salvage).
  - **Post-Flight Catch Map:** Every debrief draws your exact craft with caught grain/fragment counts per panel, dashed deflection vectors where debris bounced and escaped, sheared segment callouts, and an actionable **Builder Note**.
  - **Dynamic Conjunction Alerts, High-Speed Shatter & Systemic Kessler Sky Lockdown:** Intercept converging derelicts before countdown expires for bonus payouts, avoid ramming heavy boosters head-on above `32 m/s` (which disperses them into glowing high-speed fragments), and keep orbital shells below critical density—hitting `100%` triggers multi-wave cascade shockwaves and enters a **Sky Lockdown** crisis (`+35%` launch insurance surcharge + heightened LEO/SSO-X density) until you complete the high-payout **Emergency Corridor Clearance** contract to reopen the skies.
- **~80,000 Tracked Catalog Objects & Orbital Heritage Museum:**
  - Force tracked objects into re-entry or orbital exit for bounties & Discovery entries, or bring them home intact on a **Mag-Lock Clamp** (or winched recovery bay for compact relics) to exhibit 20+ real-world space-history artifacts and comical orbital oddities—complete with educational plaques, Curator notes, and acquisition grants.
- **19-Node Linked Tech Tree, Field-Data Goals & Autonomous Fleet:**
  - 5-tier × 4-branch prerequisite tree (*Capture*, *Materials*, *Propulsion*, *Defense & Fleet*) with **Field-Data RP Discounts** earned by completing in-flight engineering feats, fleet-wide passive upgrades, and Tier 4 **Autonomous Fleet Avionics** to build secondary launch pads that dispatch **your actual blueprinted craft** live alongside manual flights.
- **Band-Tailored, Playstyle-Flexible Contracts Board:** Every orbital ring (`VLEO` → `GEO`) generates contracts matched to that band's hazards and your unlocked tech—and the board always pairs **Intact Salvage** (`📦`), **De-Orbit / Disposal** (`🔥`), **Tactical / Hazard** (`⚡`), and **Any-Method** (`✦`) commissions with interactive Playstyle & Band filters so you can always fly how you like. Accepted contracts count down by completed launches (`5–6 launches`) with zero penalty for expiration or dismissal.
- **Accessibility & Flight Assists Suite:**
  - **3 Quick Presets:** `Relaxed Assisted`, `Standard`, and `Full Manual` (controls flight-start defaults for Guidance, SAS, Auto-PD, Auto-Grab, Auto-Deploy, Auto-Slow, and Thermal Auto-Brake while preserving your Reduced Motion preference).
  - **Capture & Time Assists:** **Auto-Grab Assist (`[U]`)** for Harpoon & Magnet (ignores objects larger than your ship; respects manual `[RMB]` sling release & `[J]` eject), **Auto-Sail / Auto-Net**, **Auto-Slow (`0.5×`)** on `★` Relic/Conjunction approach, **One-Handed Toggle Slow-Mo**, and **Hull & Landing Forgiveness (`50%–150%`)**.
  - **Visual & Sensory Comfort:** **Simple Flight HUD**, **Camera Shake slider (`0%–100%`)**, **Reduced Motion** (eliminates shake, sudden camera zoom lunges/pans, and pulsing animations while keeping slow-mo reaction time), **5 Colorblind & High-Contrast Palettes**, **Text / UI Scale (`90%–125%`)**, **High-Legibility Sans Telemetry (Dyslexia-Friendly)**, **Visual Audio Cues / Sound Captions**, and collapsed shear/loss toasts.
- **Reactive Story Arc, Atmospheric Visuals, Layered Soundscape & World Scale:** Full campaign arc from the Coffee-Mug Incident through clearing all 5 orbital shells (plus a far-outskirts Easter Egg), **Day/Night Earth Terminator** with twinkling night-side city lights & sunlit debris glints, visible in-flight cork abrasion pitting & thermal scorch marks, layered procedural Web Audio (vacuum-muffled space thrust opening into atmospheric roar, pitch-escalating dust embed ticks, harpoon cable tension creaks), and tunable world scale from snappy 60–120 s Compact orbits up to **1:1 Earth Scale (6,371 km)**.

---

## Controls Quick Reference

| Context | Input | Action |
| :--- | :--- | :--- |
| **Builder** | `LMB` | Place selected part/truss/panel, or pick up & move a part subtree with empty hand |
| **Builder** | `RMB` | Delete hovered part/panel/truss, or deselect part in hand on empty space |
| **Builder** | `R` / `X` / `Esc` | Rotate part 45° / Toggle Mirror Symmetry / Cancel move or tool |
| **Builder** | `Stress` / `Shake Test` | Toggle live joint-load heatmap / Run free 2.2 s pad launch-load test |
| **Builder** | `Copy Code` / `Import Code` | Export or paste shareable `DG1:...` craft blueprints |
| **Flight** | `Space` / `Shift` | Tactical Pause / `0.25×` Precision Slow-Mo (Hold or Toggle mode) |
| **Flight** | `G` / `F` / `C` / `U` | Toggle Guidance Autopilot / SAS / Auto Point-Defense / Auto-Grab Assist |
| **Flight** | `W/S/A/D`, `Z`/`X` | Manual throttle & rotation override, Max (`Z`) / Cut (`X`) throttle |
| **Flight** | `LMB` / `RMB` or `E` | Manual Kinetic Cannon or Laser / Magnetic Tractor or Cable Harpoon |
| **Flight** | `T` / `J` / `V` / `N` / `P` / `B` | Cycle Target Lock / Release Mag-Clamps / Drag-Sail / Capture Net / Chute / Next Stage |
| **Flight** | `1`/`2`/`3`, `M`, Scroll, `.` | Close / Sweep / Map camera, zoom, Time Warp |

---

## Local Development

```bash
npm install
npm run dev            # play locally at http://localhost:5178 (?fresh=1 for fresh run, ?trailer=1 for trailer)
npm test               # run 61 Vitest physics, onboarding, security, contract, hazard & Kessler tests
npm run build          # TypeScript check + production Vite bundle (dist/)
npm run record-trailer # render a fresh 1080p30 MP4 + stereo audio trailer headlessly into captures/trailer/
```

### Regenerating the Scripted Trailer (Headless 1080p MP4)
The built-in **Trailer Director** (`src/ui/trailerDirector.ts`) stages an isolated ~3.3-minute tour of the full game—including the Coffee-Mug Incident, Shake Test failure & live launch pad collapse, truss-braced sweeping & Post-Flight Catch Map, comedic headfirst heavy-object fragmentation, Harpoon/Laser/`0.25×` Slow-Mo/Net/Mag-Lock salvage, the **Kessler 100% Cascade Event**, Tech Tree, Autonomous Fleet, Orbital Heritage Museum, and Accessibility Suite—with smooth crossfade transitions and synced procedural audio.

- **Watch live in-browser:** click **Watch Trailer** on the Main Menu or open `?trailer=1`.
- **Render headless 1080p MP4** (requires local Chrome/Edge + `ffmpeg` on `PATH`, zero extra npm dependencies):
```bash
npm run record-trailer     # standard 1080p30 MP4 + stereo audio
npm run record-trailer:4k  # 4K (3840×2160) supersampled vector render Lanczos-downscaled to 1080p
# optional flags:
node scripts/record-trailer.mjs --width 1280 --height 720 --fps 30 --scene 08_kessler_100_cascade --out captures/trailer/preview.mp4
```
Outputs `captures/trailer/debrisgame_trailer.mp4` and a 5×5 visual overview sheet at `captures/trailer/trailer_contact_sheet.jpg`.

### Live Playthrough Capture (Windows + FFmpeg)
To record a manual playthrough with periodic PNG screenshots:
```powershell
.\scripts\capture-gameplay.ps1
```

## GitHub Pages Deployment
This repository includes [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), which builds `dist/` via Vite (`base: './'`) on every push to `main` and publishes directly to GitHub Pages.

## Docs
- [Design Notes](docs/DESIGN_NOTES.md)
