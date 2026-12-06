# DebrisGame *(working title)*

> *"The important thing is that the debris comes down. Ideally with the spacecraft."* — Ground Control

A 2D browser-based physics orbital-cleanup game combining KSP-style modular & freeform craft construction, interactive orbital flightplanning, floating-origin Box2D debris physics, real-world space-history museum curation, autonomous blueprinted fleets, and a reactive newspaper that prints front-page headlines and telephoto snapshots from your actual flights.

**Play Live (GitHub Pages):** https://loganw234.github.io/DebrisGame/

![DebrisGame Orbital Debris Map](docs/media/orbital_map.png)

---

## Visual Tour

### The Incident & Reactive Orbital Gazette
Every new campaign opens with a 60 fps animated control-room incident—one tipped coffee mug on the satellite tracking console triggers a global Kessler cascade—and every mission thereafter prints a reactive front page of **The Orbital Gazette** with a zoomed telephoto snapshot captured live from your flight.

| Opening Coffee-Mug Cascade | Post-Mission Orbital Gazette |
| :---: | :---: |
| ![Coffee Mug Incident](docs/media/coffee_mug_intro.png) | ![The Orbital Gazette](docs/media/orbital_gazette.png) |

### Hybrid Blueprint Bench (Mirror Symmetry & Freeform Scoops)
Snap rocket parts, fuel tanks, chutes, cannons, Mag-Lock clamps, and Drag-Sail pods onto flush hardpoints with machined interstage collars—then brace custom point-to-point trusses and variable-thickness capture/armor panels (`Cork`, `Aluminum`, `Steel`, `Silica Aerogel`, `Whipple Shield`) using **`[X]` Mirror Symmetry** and the multi-craft **Blueprint Hangar**.

![Blueprint Bench with Mirror Symmetry](docs/media/blueprint_bench.png)

### Interactive Flightplan Editor & Persistent Ring Cleanup
Drag around the planet ring to pick a landing zone (`Home Spaceport`, `Plains`, `Ocean`, `Mountains`, or `Restricted Metro`), target any of the 5 orbital bands (`VLEO`, `LEO`, `SSO-X`, `MEO`, `GEO`), track active Contracts and `★` Museum Relics, monitor **Fuel Excess (Δv)**, and watch persistent **Ring Cleanup %** visibly clear each orbital shell toward `80%`.

![Interactive Flightplan Map](docs/media/flightplan_map.png)

### Floating-Origin Orbital Physics & Impact Slow-Mo Cam
Real `float64` orbital mechanics paired with craft-local `planck` Box2D collisions: micro-dust embeds into cork and aerogel, point-defense cannons recoil realistically, heavy scrap physically shears unarmored wings in slow motion, and stranded ships stay in orbit as `PLY-####` hazards until recovered.

![Mid-Orbit Impact Slow-Mo Clip](docs/media/gameplay_impact.gif)

![Impact Slow-Mo Cam Fracture](docs/media/impact_cam.png)

---

## Key Features

- **Guided Onboarding Flow:** Fresh runs (`?fresh=1` or Reset Campaign) walk players step-by-step through assembling the free **\$0 Bootstrap Cork-Dart**, taking a 3-stop spotlighted tour of the **Flightplan Map**, and flying a hands-free **Autopilot** first orbit before unlocking the full workbench and menus.
- **Modular + Freeform Craft Builder:**
  - Rocket & Collector part catalogs, centered tank side hardpoints, live Center of Mass indicator, **Simple vs. Advanced Staging**, LMB subtree dragging, RMB delete/deselect, **`[X]` Mirror Symmetry**, and **Saved Blueprint Hangar**.
- **Orbital Flight, Salvage & Rendezvous Tools:**
  - **Guidance Autopilot (`[G]`)** & **SAS (`[F]`)** with instant manual `W/S/A/D` override.
  - **Target Lock (`[T]`)** or click-to-lock on Map with rendezvous distance, closing speed, and screen-edge guidance chevrons.
  - **Auto Point-Defense Kinetic Cannon (`[C]` / `LMB`)**, **Magnetic Tractor Beam (`RMB` / `[E]`)**, **Mag-Lock Salvage Clamps (`[J]`)**, and **De-Orbit Drag-Sails (`[V]`)**.
  - **Dynamic Conjunction Alerts:** intercept converging derelicts before countdown expires for bonus payouts and cleanup progress.
  - **Lethal Outer Rings:** `SSO-X`, `MEO`, and `GEO` shred unarmored starter craft until you upgrade to Whipple Shields, Reinforced Bulkheads, and Rotary Point-Defense.
- **~80,000 Tracked Catalog Objects & Orbital Heritage Museum:**
  - Force tracked objects into re-entry or orbital exit for bounties & Discovery entries, or bring them home intact on a **Mag-Lock Clamp** to exhibit 20+ real-world space-history artifacts and comical orbital oddities—complete with educational plaques, Curator notes, and acquisition grants.
- **Linked 4-Column Tech Tree & Blueprinted Autonomous Fleet:**
  - Research prerequisite branches up to Tier 3 **Autonomous Fleet Avionics**, build secondary launch pads, and dispatch **your actual blueprinted craft** into any human-proven orbital band—launching live alongside every manual flight (marked on radar so you can avoid mid-air collisions!).
- **Selectable Contracts Board:** Pick from rotating Agency & Museum offers with 1-hour realtime expiration and zero penalty for expiration or dismissal.
- **Reactive Story Arc & Soundscape:** Full campaign arc from the Coffee-Mug Incident through clearing all 5 orbital shells (plus a subtle far-outskirts Easter Egg), procedural Web Audio soundscape with Master Volume & Mute controls, and tunable world scale from snappy 60–120 s Compact orbits up to **1:1 Earth Scale (6,371 km)**.

---

## Controls Quick Reference

| Context | Input | Action |
| :--- | :--- | :--- |
| **Builder** | `LMB` | Place selected part/truss/panel, or pick up & move a part subtree with empty hand |
| **Builder** | `RMB` | Delete hovered part/panel/truss, or deselect part in hand on empty space |
| **Builder** | `R` / `X` / `Esc` | Rotate part 45° / Toggle Mirror Symmetry / Cancel move or tool |
| **Flight** | `G` / `F` / `C` | Toggle Guidance Autopilot / SAS / Auto Point-Defense |
| **Flight** | `W/S/A/D`, `Z`/`X` | Manual throttle & rotation override, Max (`Z`) / Cut (`X`) throttle |
| **Flight** | `LMB` / `RMB` or `E` | Manual Kinetic Cannon / Magnetic Tractor Beam |
| **Flight** | `T` / `J` / `V` / `P` | Cycle Target Lock / Release Mag-Clamps / Deploy Drag-Sail / Deploy Chute |
| **Flight** | `1`/`2`/`3`, `M`, Scroll, `.` | Close / Sweep / Map camera, zoom, Time Warp |

---

## Local Development

```bash
npm install
npm run dev       # play locally at http://localhost:5178 (append ?fresh=1 for isolated fresh run)
npm test          # run 33 Vitest physics, onboarding, catalog & narrative tests
npm run build     # TypeScript check + production Vite bundle (dist/)
```

### Showcase Media Capture (Windows + FFmpeg)
To record a 1080p MP4 + periodic PNG screenshots + visual contact sheet of a fresh playthrough:
```powershell
.\scripts\capture-gameplay.ps1
```

## GitHub Pages Deployment
This repository includes [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), which builds `dist/` via Vite (`base: './'`) on every push to `main` and publishes directly to GitHub Pages.

## Docs
- [Design Notes](docs/DESIGN_NOTES.md)
