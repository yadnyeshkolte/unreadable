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
- `src/game/`: the player's screen. `play.ts` runs the timeline, `main.ts` moves between screens. `stage.ts` draws the run, `world.ts` the castle town, `runner.ts` and `scout.ts` the characters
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
- The look is a woodblock print of a castle town at night: flat colour, one ink line around shapes. Green only ever means the way out. No real family crests, no made-up writing, no sun rays. Use `paint()` and `part()` from `src/game/ink.ts` for 3D, and `.slab`, `.bubble` and `.inked` from `src/shared/base.css` for pages.
- The giant may react to sureness, the watched habit and the runner's position. Before a choice it must never react to the guess.
- Keep 60 frames a second at 1080p on built-in graphics. Nothing may cover the gates while the player is choosing.
- Respect reduced motion: no shake, zoom, spin or speed lines when `calm` is on.
- Plain English in the interface and docs.
