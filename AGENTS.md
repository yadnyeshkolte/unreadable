# Unreadable

A one-minute booth game. The player picks one of three gates; a scout that learns their habits guards one.

## Commands

- `npm run dev`: work on it
- `npm test`: engine and storage tests, a few seconds
- `npm run build`: type check and build into `dist/`
- `npm run simulate`: bot results. Run it after any change in `src/engine/`
- `npm run check:browser` and `npm run check:soak`: need a fresh build. They can run at the same time

## Layout

- `src/engine/`: rules, scout, bots, report. No browser code, so Node can run it directly
- `src/game/`: the player's screen. `play.ts` runs the timeline, `main.ts` moves between screens. `stage.ts` draws the run, `world.ts` the castle town (`land.ts` hills, `roofs.ts` buildings, `leaves.ts` trees and grass), `runner.ts` and `scout.ts` move the characters, `cast.ts` loads their bodies, `ribbon.ts` simulates loose cloth
- `models/`: Python scripts that shape the characters in Blender. Only needed to change a body
- `src/crowd/`: the second monitor. `src/report/`: the page behind the QR code
- `src/shared/`: friend challenges (`challenge.ts`), leaderboard storage, messages between windows, report view, QR code, service worker

## Rules

- The scout locks its guess before a choice is accepted. Never send the gate to any screen before `pick()`.
- Random play must be read near 33% (being read is not being caught) and, without dodging, score less than a player who knows their habits. `npm test` checks both.
- Reacting to the hand must always beat hammering keys. `npm test` checks this.
- The report may only name habits that pass the luck cut-off in `config.ts`.
- Tuning numbers live in `src/engine/config.ts` and nowhere else.
- Results from bots must be labelled as simulated wherever they are quoted. If a change moves the numbers, update `README.md` and `docs/METHODOLOGY.md`.
- Everything must work offline: no CDN, no external fonts, no server calls.
- Names, art and sounds must be original. No game or team logos.
- TypeScript is strict and must run in Node without a build step: no enums, no parameter properties, `.ts` in imports.
- The look: solid characters and hand-drawn motion. Everything with a body is physically based and has no ink line (`matter()` from `src/game/matter.ts`, light and haze from `src/game/air.ts`). Characters add `alive`: a soft lamp by the camera, a hot edge, light through cloth. Only effects and coins are inked (`strokes.ts` at twelve drawings a second, `paint()` and `part()` from `src/game/ink.ts`). Pages use `.slab`, `.bubble` and `.inked` from `src/shared/base.css`.
- Characters are made by the scripts in `models/` and packed into `src/game/cast.bin`. Never edit that file by hand: change the script, then `pip install bpy==5.3.1` in a virtual environment and `python models/build.py` (about a minute). The glove and the ninja have one skin over many bones: the order and hinges are in `bones()` of `models/hand.py` and `models/ninja.py`, and `Joints` in `cast.ts` turns them. Joints have the same numbers in the script and in `runner.ts` or `scout.ts`.
- Triangle budget: about 55,000 for the giant, 24,000 for its striking hand, 25,000 for the ninja, about 1,300 for a person in the audience, of whom 56 are drawn at once. Nobody in the audience is a flat card closer than about 13 units, and people who sit never hop.
- A run goes from golden hour to blue hour. The three hours live in `HOURS` in `src/game/air.ts`.
- Green only ever means the way out, so leaves and grass are gold and rust. Strong red belongs to the scarf and to being caught.
- The sun stays low and to one side. No disc with rays behind the giant's head, no real family crests, no made-up writing.
- Every surface, hill and leaf is made by code when the game loads. No downloaded pictures or models. The only pictures are in `src/crowd/pictures/`: photographs of our own models for the crowd screen. After changing a model or the light, run `node scripts/pictures.ts`.
- The giant may react to sureness, the watched habit and the runner's position. Before a choice it must never react to the guess.
- Keep 60 frames a second at 1080p on built-in graphics. Nothing may cover the gates while the player is choosing.
- Respect reduced motion: no shake, zoom, spin or speed lines when `calm` is on.
- Plain English in the interface and docs.
