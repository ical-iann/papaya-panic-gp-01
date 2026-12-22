# Papaya Panic GP — Coconut Coast Kart Cup

[![make.fun](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/ical-iann/papaya-panic-gp-01/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/ical-iann/papaya-panic-gp-01/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600)

An original top-down kart racer built for the [make.fun Kart Racer Game bounty](https://make.fun/bounty/best-kart-racer-game-20261222-1600): eight fruit-named karts race 3 laps around a papaya-shaped island circuit on Coconut Coast — red/white kerbs, palm trees, beach huts, a start gantry and checkered finish line. You start 6th on the grid, drift for boost, hit glowing `?` crates for items (chili boost, coconut shot, banana peel, soap-bubble shield), ride orange boost pads, and cross the checkers first. Live position/lap/clock HUD, full standings, minimap, speedometer and item slot. Plain canvas 2D and WebAudio, no libraries and no network — open `game/index.html` in a browser (or run `node serve.ts`).

## How to play

- **Enter / click** — start. **WASD / arrow keys** — drive and steer. **Mouse hold** — drive + steer toward the pointer side.
- **Shift** — drift (hold through a corner, release for a drift boost). **Space** — use item.
- **R** restart, **M** mute. Off-road sand/grass slows you; coconut hits and banana peels spin a kart once unless its bubble shield is up.

## Screenshots

Deterministic poses rendered by the real engine via `?shot=grid|race|item|finish` (see `shots.json`); reproduce with `node serve.ts` plus headless Chrome at 1280×720.
