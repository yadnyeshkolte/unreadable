# How Unreadable was designed and tested

## The problem

Being predictable loses rounds. Teams prepare for opponents by finding their habits, but a player at a fan booth has no way to feel that. Unreadable makes the lesson physical: a scout learns your habits in about a minute and reaches for you where you are about to go.

## Do professionals have habits too?

The game only makes sense if habits are worth scouting, and we had measured that just before building it, with official match data from GRID.

1. Take the 2026 Game Changers season (VALORANT). For each team, map, side and device that is placed and left behind (traps, cameras, turrets and similar), find the spot the team used most in its earlier matches. "Spot" means where the player stood, within 6 metres, up to 30 seconds into the round.
2. Then look at the team's next match on that map: how many rounds did it use the same spot? Only cases with at least three earlier maps, twelve earlier rounds and five rounds in the next match count.
3. That gave 902 forecasts for 40 teams over 121 matches.

| Rounds with the same spot so far | Forecasts | Same spot in the next match |
|---|---|---|
| Under 40% | 206 | 28% (534 of 1,920) |
| 40 to 60% | 373 | 44% (1,657 of 3,794) |
| 60 to 80% | 229 | 62% (1,403 of 2,279) |
| 80% or more | 94 | **82% (783 of 958)** |

So a strong habit mostly comes back, a little weaker than before. Two limits: the count covers only rounds where the team used that device, and some spots are simply good. For the strongest habits, other teams used the same spot in about half of their rounds. The match data itself is licensed and is not in this repository. The game only quotes this one result, under every scouting report.

## One rule

You choose a gate. The scout chooses a gate. If they differ, you are through. If they match, a hand comes out, and you must dodge to the gate that turns green. Everything else exists to make those two moments interesting:

- **Coins** tempt you to one gate. The scout knows about greed too.
- **The clock** gives 2.8 seconds for the first walls and shrinks to 1, so you fall back on habit.
- **The dodge** pays more when the scout was surer. Being read is a risk you can choose to take.
- **Streaks** make each wall matter more than the last.

## Three games

The rule never changes, only the pressure. Every game has its own leaderboard, because a point in The Storm is not worth the same as a point in The Castle.

| | The Castle | The Heist | The Storm |
|---|---|---|---|
| Time to choose, first walls to last | 2.8 to 1 s | 2.4 to 0.85 s | 2.4 to 0.85 s |
| Time to dodge, against The Castle | the same | 12% less | 8% less |
| A grab costs | 3 seconds | 4 seconds | the run |

A new player always starts on The Castle. Colours keep their meaning in all three: green is the way out, and nothing else in any world is green.

## Two design changes that mattered

**Showing what the scout is watching.** The first version hid everything the scout was thinking. Bots showed the flaw. A random player scored about 6,300 points, and a bot that tried to outthink the scout by weighing coins against risk scored less, about 4,200. Mashing keys was the best plan, so the game taught nothing. The fix was to show **what kind of habit the scout is watching**, without showing the gate. A player who knows their own habits can break the right one. In simulation, with no dodging, that player scores 9,323 on average against 6,327 for random.

**Adding the dodge.** Being caught used to mean waiting for the next wall, which felt flat. Now a correct guess starts the best second of the game. It also changed what wins: with the dodge, reaction decides most of the score (see the second table below), and habits decide how often the hand comes and what it pays.

## Keeping the scout honest

The scout locks its guess before the game accepts a choice. The code enforces the order: choosing before the guess is locked throws an error. Tests check that the guess is the same whichever gate the player then picks, and that nothing sent to the player or the crowd before the choice contains the gate. The browser check listens to the crowd channel during a full run and confirms it there too.

## Keeping the report honest

With enough things to look for, a report will always find *something*, even in pure noise. So each candidate habit is compared with what luck alone would do, using exact binomial odds, and the cut-off is set so that about 95 in 100 random players are told "no clear habit". The report always prints the luck number next to yours.

The word at the top ("Unreadable", "Hard to read", "Readable", "Open book") is a label for one run, not a measurement of a person. In 60 choices, luck alone moves how often you are read by about 6 points either way. That is why the leaderboard ranks points instead.

## Built for a booth

| Risk at an event | What was done |
|---|---|
| The Wi-Fi fails | The game does not need one. A service worker stores every file on the first visit |
| A player walks away | Five missed walls in a row return The Castle and The Heist to the title without saving. In The Storm, one missed wall ends the run; if nobody pressed any gate, it also returns to the title without saving. In booth mode the report closes after 35 seconds and the name goes with it |
| Someone holds a key down | Repeats are ignored. Each wall needs a new press |
| The game slows down after hours | Walls, particles and figures are reused. The soak check watches memory, page elements and 3D objects |
| Someone enters a rude name | Three letters only, with a blocked list |
| Friends shout out the answer | The crowd screen shows the scout's gate only after the player has chosen |
| Motion makes someone uncomfortable | The game follows the system's reduced-motion setting |

The report travels inside the QR code itself. The phone replays the run to draw the report, so the report itself sends no name or score to a server. The world board on the home page is separate and optional: see the README.

## What was measured

| Question | Method | Result |
|---|---|---|
| Does the scout read habits? | 2,000 simulated runs per bot | Habit bots were read 49% to 85% of the time; random 33% |
| Does knowing yourself help? | Same, with no dodging | 9,323 points against 6,327 for random, and it helps in all three games |
| Does hammering keys win? | 2,000 simulated 60-second runs per player | No: 7,555 points, against 50,966 for a 0.50 second reaction |
| Do the three games really get harder? | Same four players in each | Usual hands get past 53, 47 and 26 walls in a middling run |
| Does the report invent habits? | 2,000 random runs | 3.3% were told they have one |
| Does it when several runs are added up? | 2,400 to 3,000 random players with 2, 3 or 5 runs each | 2.5% to 3.1%, with a stricter limit than for one run |
| Is the green gate always in sight? | Every picture checked at four screen sizes | Fully clear for the first 0.45 seconds, never more than a third covered |
| Does it stay stable? | 120 runs with no reload, at high speed | Memory 16.0 MB after 10 runs through all three games, 16.5 MB after 120 |

Bots prove that the rules work. They cannot prove that the scout reads real people. For that, **Booth settings** (in booth mode) copies the day's runs, and `npm run playtest -- runs.json` compares the scout with blind guessing and with two simple rules, "always the coin" and "always their favourite gate", on the same choices. A first small sample, 14 runs from five friends, gave 47% for the scout, 45% for the favourite gate and 34% for the coin: [the numbers and their limits](../README.md#real-players-so-far).
