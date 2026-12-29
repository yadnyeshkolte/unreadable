# Request 4: the dodge, rules only

This is the text that Junie was given, unchanged. [All requests on this page](README.md)

---

Read AGENTS.md first and follow it. We are changing the main rule of the game. This task covers the rules, the tests and the share link.
The new animation comes in the next task, so do not design new visuals now.

### The new rule
Today, when the scout guesses your gate you are caught. From now on that is not the end of the wall: a giant hand comes through your gate,
one other gate stays open, and you have a moment to change direction. Dodge in time and you score more than for a clean escape. The surer
the scout was, the faster the hand and the bigger the prize. A run lasts 60 seconds instead of 45 walls.

### Numbers (all in src/engine/config.ts)
- Run: 60 seconds. Lay out 110 walls, more than anyone can reach. Being grabbed, or not choosing in time, costs 3 seconds.
- Points count double in the last 10 seconds. This replaces the "last 5 walls" finale.
- "How sure" is the scout's sureness mapped to 0..1: (sureness - 1/3) / 0.45, kept between 0 and 1.
- Time to choose a gate: 2.8 s for the first three walls, then 1.8 s falling evenly to 1.0 s over the next 40 walls, and 1.0 s after that.
- Time to dodge: 0.92 - 0.36 x how sure - 0.2 x min(1, wall / 45) seconds. For the first two hands of a run it is never less than 1.25 s.
- A dodge faster than 0.2 s is a guess, not a reaction. It counts as grabbed.
- Prize for a dodge: 200 + 900 x how sure, rounded to the nearest 50, then times the streak multiplier, then doubled in the last 10 seconds.
  A clean escape scores as it does now: 100, plus 100 for a coin or 300 for a big coin, times the multiplier, doubled at the end.
- A dodge keeps the streak going and adds one, exactly like an escape. Being grabbed or freezing resets it.
- Time taken by the pictures, so that the simulation and the game agree: dash 0.2 s, dodge 0.2 s, pause after a wall 0.09 s, grab 0.95 s.
- Report cut-off `luck`: 0.004. Runs now differ in length, and at 0.006 long random runs were flagged up to 7.5% of the time.

### The engine
- `open()` stays as it is. Replace `commit()` with two steps:
  - `pick(choice)` takes the gate, or null for no choice. It says whether the hand is coming, which gate is still open, and how long the player
    has. Calling it twice returns the same answer. It must throw if `open()` has not locked the guess.
  - `settle(ms)` ends the wall. `ms` is how long the dodge took, or null when there was no dodge. The engine decides whether that time counts,
    so no screen can award a dodge that was too early or too late.
- The open gate is one of the two the scout did not guess, half and half, from its own seeded random stream. It must not depend on the choice.
- Add the outcome `dodged`. `caught` now means the hand got you. The scout and the habit report still learn from the gate the player picked first.
- "How often the scout read you" now means choice equals guess, whether or not you dodged. Keep that separate from being caught. In the report,
  say "It read you 12 of 40 times" there, not "caught". Where the scout talks about what you do after a catch or an escape, add "after a dodge".
- Each finished wall also records whether points were doubled, the dodge prize before the multiplier, and the dodge time.
- The run does not own a clock. The screen tells it when points start to count double.

### Share link (src/shared/codec.ts)
- New version of the link. It must rebuild every wall and every point from the link, including dodges and doubled walls. Never store a total and
  trust it. There are only 19 possible dodge prizes, so one wall still fits in two characters.
- Accept 1 to 110 walls. Reject impossible walls: a dodge where the scout was wrong, values out of range, doubling that switches off again.
- Old links must be refused cleanly, with the message the report page already shows for a damaged link.
- The dodge time is not in the link. A page opened from a link simply does not have it.
- A full 110-wall link must still fit in the QR code from src/shared/qr.ts and read back correctly.

### Keep the game running
Make only the smallest change in src/game/ so that the project builds and can be played: a 60-second clock that ends the run, seconds left in the
place of "walls to go", 3 seconds off when caught or when no gate was picked in time, and `settle(null)` straight after `pick()`. Nobody can
dodge on screen yet. That is expected.
The report chart (src/shared/reportView.ts) and the crowd screen's row of dots (src/crowd/main.ts) assume every run has the same number of walls.
Make both follow the walls really played. Update calls in scripts/ and test/ so that they still compile.

### Simulation (npm run simulate)
Keep the table of bots without dodging, at 50 walls per run. Add a second table of full 60-second runs, where bots also have hands: a time to
choose, a time to react, and a chance to press the wrong gate. All times are normally distributed (mean, spread in seconds).

| Player | Choose | React | Wrong press |
|---|---|---|---|
| Masher | 0.08, 0.03 | presses a random gate every 0.13 s, watching nothing | |
| Slow hands | 0.65, 0.18 | 0.62, 0.12 | 8% |
| Usual hands | 0.55, 0.15 | 0.50, 0.09 | 6% |
| Quick hands | 0.45, 0.10 | 0.40, 0.06 | 4% |

While the hand is out, pressing the gate you already picked does nothing. Pressing the shut gate, or the open gate too early, gets you grabbed.

### Tests that must exist and pass (npm test)
1. The guess is fixed before the choice, for 200 seeds and all three choices. `open()` returns only sureness and the watched habit.
2. The open gate is never the guessed gate, is the same whatever the player picks, and is split between 47% and 53% over many walls.
3. A dodge at 0.19 s, or later than the time allowed, counts as caught. One at 0.2 s, or exactly at the limit, counts as dodged.
4. At 50 walls per run, random choices are read 32.5% to 34.2% of the time, and every bot with a habit more than 45%.
5. Fewer than 5.5% of random players get a habit in their report, at 30, 50, 80 and 110 walls, for bots that never dodge.
   At 50 walls, more than 95% of players with a habit still get one. Knowing your own habits still beats random choices in this no-dodge case.
6. In 60-second runs, reacting beats hammering: usual hands with random gates score at least 4 times the random masher, and slow hands that chase
   the coin at least 1.4 times. Hammering one key scores less than hammering random keys.
7. A new link gives back the same walls, outcomes and points for runs with escapes, dodges, catches, frozen walls and doubled walls.
   Damaged, old and impossible links are refused.
Rewrite an old test only where the rule it checks has changed. Do not delete any without telling me which one and why. Do not loosen a limit to
make a test pass: stop and tell me the number you got.

### AGENTS.md
Update the lines this makes wrong: the guess stays hidden until `pick()`, random play is *read* near 33% (being read is not being caught) and,
without dodging, scores less than a player who knows their habits, and reacting to the hand must always beat hammering keys. Keep every other rule.

### Do not
Change how the scout learns, or its numbers. Add packages. Edit README.md or docs/. Commit, push or deploy.

When done, run `npm test`, `npm run build` and `npm run simulate`. `npm run check:browser` still expects 45 walls, so leave it for the next task.
Then tell me: both simulation tables, the files you changed, the old tests you rewrote, and anything you were unsure about.
