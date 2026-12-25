# How Unreadable was designed and tested

## The problem

Being predictable loses rounds. Teams prepare for opponents by finding their habits, but a player at a fan booth has no way to feel that. Unreadable makes the lesson physical: a scout learns your habits in about a minute and stands where you are about to go.

## One rule

You choose a gate. The scout chooses a gate. If they match, you are caught. Everything else exists to make that one decision interesting:

- **Coins** tempt you to one gate. The scout knows about greed too.
- **The clock** shrinks from 3 seconds to 1.3, so you fall back on habit.
- **Streaks** make each wall matter more than the last.

## The design change that mattered

The first version hid everything the scout was thinking. Bots showed the flaw. A random player scored about 6,300 points, and a bot that tried to outthink the scout by weighing coins against risk scored less, about 4,200. Mashing keys was the best plan, so the game taught nothing.

The fix was to show **what kind of habit the scout is watching**, without showing the gate. Now a player who knows their own habits can break the right one. In simulation that player scores 9,233 on average against 6,340 for random, and still beats random when they slip half the time.

## Keeping the scout honest

The scout locks its guess before the game accepts a choice. The code enforces the order: choosing before the guess is locked throws an error. Tests check that the guess is the same whichever gate the player then picks, and that nothing sent to the player or the crowd before the choice contains the gate. The browser check listens to the crowd channel during a full run and confirms it there too.

## Keeping the report honest

With enough things to look for, a report will always find *something*, even in pure noise. So each candidate habit is compared with what luck alone would do, using exact binomial odds, and the cut-off is set so that about 95 in 100 random players are told "no clear habit". The report always prints the luck number next to yours.

The word at the top ("Unreadable", "Hard to read", "Readable", "Open book") is a label for one run, not a measurement of a person. In 45 choices, luck alone moves the catch rate by about 7 points either way. That is why the leaderboard ranks points instead.

## Built for a booth

| Risk at an event | What was done |
|---|---|
| The Wi-Fi fails | There is no server. A service worker stores every file on the first visit |
| A player walks away | Five missed walls in a row return the game to the title, and nothing is saved |
| Someone holds a key down | Repeats are ignored. Each wall needs a new press |
| The game slows down after hours | Walls, particles and figures are reused. The soak check watches memory, page elements and 3D objects |
| Someone enters a rude name | Three letters only, with a blocked list |
| Friends shout out the answer | The crowd screen shows the scout's gate only after the player has chosen |
| Motion makes someone uncomfortable | The game follows the system's reduced-motion setting |

The report travels inside the QR code itself. The phone replays the run to draw the report, so no name or score is sent to a server.

## What was measured

| Question | Method | Result |
|---|---|---|
| Does the scout read habits? | 2,000 simulated runs per bot | Habit bots caught 49% to 83% of the time; random 33% |
| Does skill beat luck? | Same | 9,233 points against 6,340 |
| Does the report invent habits? | 2,000 random runs | 4.2% were told they have one |
| How long is a run? | A script playing in Chrome | 64 s using a third of the time to choose, 107 s using almost all of it |
| Does it stay smooth? | 600 frames at 1920x1080 early in a run, on a plugged-in laptop with integrated graphics. The night section costs about a tenth more per frame | Half of all frames within 16.7 ms, 95% within 16.8 ms, slowest 50.1 ms |
| Does it stay stable? | 120 runs with no reload, at high speed | Memory 7.7 MB after 10 runs, 8.1 MB after 120 |

Bots prove that the rules work. They cannot prove that the scout reads real people. For that, **Booth settings** copies the day's runs, and `npm run playtest -- runs.json` compares the scout with blind guessing and with two simple rules, "always the coin" and "always their favourite gate", on the same choices.
