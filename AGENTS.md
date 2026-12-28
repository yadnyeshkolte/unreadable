# Unreadable

A one-minute booth game. The player picks one of three gates; a scout that learns their habits guards one. There are three games with the same rule and rising difficulty: The Castle (`castle`), The Heist (`heist`) and The Storm (`storm`, one grab ends the run). Each has its own world, runner, hunter, music and leaderboard.

## Commands

- `npm run dev`: work on it
- `npm test`: engine and storage tests, a few seconds
- `npm run build`: type check and build into `dist/`
- `npm run simulate`: bot results. Run it after any change in `src/engine/`
- `npm run portal`, then `npm run check:portal`: the copy for game sites (itch.io and others), packed into `dist-portal.zip`. It lives in a frame in somebody else's folder, so use no address that starts with `/` in the game, and put anything that needs a site of its own behind `PORTAL` (`src/shared/site.ts`)
- `npm run check:browser` and `npm run check:soak`: need a fresh build. They can run at the same time

## Layout

- `src/engine/`: rules, scout, bots, report. No browser code, so Node can run it directly
- `src/game/`: the player's screen. `play.ts` runs the timeline, `main.ts` moves between screens. `lesson.ts` is the first-time lesson: a written course that `play.ts` runs instead of a `Run`. `stage.ts` draws the run. `wardrobe.ts` says what each game is made of. `place.ts` is the sky, light and hours that every world shares; `world.ts` (castle), `heist.ts` (night town) and `storm.ts` (bridge) add the rest. `doors.ts` draws what fills the gates, `land.ts` hills, `roofs.ts` buildings, `leaves.ts` trees and grass. `runner.ts` and `scout.ts` move the characters, `gait.ts` is the maths of the run cycle (no drawing, tested alone), `cast.ts` loads their bodies, `ribbon.ts` simulates loose cloth
- `models/`: Python scripts that shape the characters in Blender. Only needed to change a body
- `src/crowd/`: the second monitor. `src/report/`: the page behind the QR code
- `src/shared/`: friend challenges (`challenge.ts`), leaderboard storage, the player and their runs (`player.ts`), messages between windows, report view, QR code, service worker

## Rules

- The scout locks its guess before a choice is accepted. Never send the gate to any screen before `pick()`.
- Random play must be read near 33% (being read is not being caught) and, without dodging, score less than a player who knows their habits. `npm test` checks both.
- Reacting to the hand must always beat hammering keys. `npm test` checks this.
- The report may only name habits that pass the luck cut-off in `config.ts`.
- Tuning numbers live in `src/engine/config.ts` and nowhere else. What differs between the three games is in `LEVELS`; their names and words are in `src/shared/themes.ts`.
- Scores are never mixed between games: leaderboards, personal bests and challenge links all carry the game.
- Two ways to run: at a booth (`?booth`) the next visitor must find nothing of the last one. Everywhere else nothing a player did may disappear by itself. `player.ts` keeps the name, runs and records, and `booth` in `main.ts` decides which timers run.
- The first-time lesson counts for nothing: no score, no clock, nothing saved, nothing sent to the crowd screen or the world board. It waits for the right press, however long that takes, and can always be skipped. On somebody's own device it comes once, at a booth for every visitor. `npm run check:browser` plays it with keys, taps and a gamepad; the other checks skip it.
- The sign "My guess" hangs over the gate the giant guessed, from the choice until the runner is through the wall, or is thrown over it. New players did not see that the giant guesses at all until it was shown on the gate itself, so say it there and not only in the bubble. In a run it takes the gate from `Play.guessed`, which is null until a gate is chosen or the time to choose is over. Only the lesson may show a guess earlier, because its guesses are written in advance.
- The first wrong guesses of a run play slowly (`SHOW` in `config.ts`), and the clock slows down with them, so the times in `PICTURES` stay true for the bots and the world board.
- The lesson names and lights one key at a time. A player who saw two pressed both.
- Results from bots must be labelled as simulated wherever they are quoted. If a change moves the numbers, update `README.md` and `docs/METHODOLOGY.md`.
- Everything must work offline: no CDN, no external fonts. The only server calls are the world board's (`src/online/`, `api/`). It is optional: the game never waits for it, and without it nothing looks broken.
- The world board never trusts a score. A browser sends the seed and the choices, and the server plays the run again (`src/online/proof.ts`). Automatic runs (`?soak`) never send anything.
- Names, art and sounds must be original. No game or team logos.
- TypeScript is strict and must run in Node without a build step: no enums, no parameter properties, `.ts` in imports.
- The look: solid characters and hand-drawn motion. Everything with a body is physically based and has no ink line (`matter()` from `src/game/matter.ts`, light and haze from `src/game/air.ts`). Characters add `alive`: a soft lamp by the camera, a hot edge, light through cloth. Only effects and coins are inked (`strokes.ts` at twelve drawings a second, `paint()` and `part()` from `src/game/ink.ts`). Pages use `.slab`, `.bubble` and `.inked` from `src/shared/base.css`.
- Characters are made by the scripts in `models/` and packed into `src/game/cast.bin`, `heist.bin` and `storm.bin`. Never edit those files by hand: change the script, then `pip install bpy==5.3.1` in a virtual environment and `python models/build.py cast` (or `heist`, `storm`; about a minute each). The cloth simulation can move by a triangle between two builds, so compare pictures before replacing a file. The glove and the ninja have one skin over many bones: the order and hinges are in `bones()` of `models/hand.py` and `models/ninja.py`, and `Joints` in `cast.ts` turns them. Joints have the same numbers in the script and in `runner.ts` or `scout.ts`. The last two bones of a runner carry the sword, sack or shield; `swing` in `wardrobe.ts` says how far it moves.
- Triangle budget: about 58,000 for the giant, 24,000 for its striking hand, 34,000 for the ninja, 32,000 for the burglar, 42,000 for the storm runner, about 1,300 for a person in the audience, of whom 56 are drawn at once. Nobody in the audience is a flat card closer than about 13 units, and people who sit never hop.
- A run goes from golden hour to blue hour. Every world has three hours of its own, given to `Place`.
- Green only ever means the way out, so leaves and grass are gold and rust. Strong red belongs to the ninja's scarf and to being caught, so the constable's lamp is blue.
- The storm runner and the ice giant are our own. No names, costumes, hammers or music from comics or films. The constable wears no real badge.
- The sun stays low and to one side. No disc with rays behind the giant's head, no real family crests, no made-up writing.
- Every surface, hill and leaf is made by code when the game loads. No downloaded pictures or models. The only pictures are in `src/crowd/pictures/`: photographs of our own models for the crowd screen. After changing a model or the light, run `node scripts/pictures.ts castle` (or `heist`, `storm`).
- The giant may react to sureness, the watched habit and the runner's position. Before a choice it must never react to the guess.
- Keep 60 frames a second at 1080p on built-in graphics. Nothing may cover the gates while the player is choosing.
- Respect reduced motion: no shake, zoom, spin or speed lines when `calm` is on.
- Plain English in the interface and docs.
