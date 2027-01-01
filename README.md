# Unreadable

**Teach a giant your habit, then use it as bait.** Unreadable is a one-minute booth game. You run at a wall with three gates, and the giant behind it guesses which one you will take. If it guesses wrong, you are through. If it guesses right, its hand bursts out: one gate turns green, and you have about a second to dodge. The surer the giant was, the more that dodge pays. So you can hide your habit and slip past, or show it on purpose and dodge for the bigger prize.

The giant starts knowing nothing about you, and it learns while you run.

**Play it: [web](https://unreadable-game.vercel.app)** · **[itch.io](https://yadnyeshkolte.itch.io/unreadable)** · **[Game Jolt](https://gamejolt.com/games/unreadable/1138763)**

[How to play](https://unreadable-game.vercel.app/how-to-play.html) · [Crowd screen](https://unreadable-game.vercel.app/crowd.html) · [How it was designed and tested](docs/METHODOLOGY.md) · [How JetBrains tools were used](AI_SHOWCASE.md)
<!-- The video link goes here, first in the row. -->

It is the same game in all three places. Only the web version has the world board.

![The home page: three games to choose from, each hunter leaning over its own sign](docs/images/title.jpg)

## Three games, one rule

| The Castle: easy | The Heist: moderate | The Storm: hardest |
|---|---|---|
| ![A ninja runs at a castle wall in golden evening light](docs/images/castle.jpg) | ![A burglar runs down a snowy street at night toward a giant wind-up constable](docs/images/heist.jpg) | ![A hooded runner crosses a stone bridge toward an ice giant under storm clouds](docs/images/storm.jpg) |
| A ninja against a giant samurai. A grab costs 3 seconds | A burglar against a wind-up constable. Less time to choose and to dodge, and a grab costs 4 seconds | A storm runner against an ice giant. **One grab ends the run** |

Each game has its own world, music, hunter and leaderboard, so scores are never mixed. A new player starts on the easy one, and the arrow keys change games.

| The hand comes: go green | Dodged | Your report |
|---|---|---|
| ![A hand bursts through the middle gate and the left gate turns green](docs/images/hand.jpg) | ![The ninja spins out of the closing hand](docs/images/dodge.jpg) | ![A scouting report with every choice of the run](docs/images/report.jpg) |

The scores in the pictures come from simulated players.

## What a coach does to an opponent, done to a fan

Before a match, coaches study where the other team always goes. It works, because habits last, even among professionals. In official match data from the 2026 Game Changers season, we looked at teams that had placed a device, such as a trap or a camera, from the same spot in at least 80% of the earlier rounds where they used it. **In their next match on that map they did it again in 783 of 958 such rounds, 82%.** Other teams used those same spots in about half of their rounds, so this is not only the map. The report at the end of a run quotes this number. ([How it was counted](docs/METHODOLOGY.md#do-professionals-have-habits-too))

A fan at a booth has never felt that from the other side. Unreadable scouts them for one minute, reaches for them where they are about to go, and hands them the report: "You went for the coin 20 of 31 times. Luck alone would give about 10." The skill it asks for is real: notice your own habit, break it under pressure, and react when you have been read anyway.

| What to look for | Where to see it |
|---|---|
| JetBrains tools | Junie wrote two of the features you play: [the dodge](AI_SHOWCASE.md#2-the-dodge-limits-first) and [Challenge a friend](AI_SHOWCASE.md#1-challenge-a-friend-passing-is-not-finished), with the commits, what was sent back and what went wrong. Then [a team of Junie sessions](AI_SHOWCASE.md#5-one-junie-becomes-a-team) searched the finished game for faults and repaired them, and the JetBrains Air bot reviews [every pull request](https://github.com/yadnyeshkolte/unreadable/pulls?q=is%3Apr) |
| A complete game | Choose, play for 60 seconds, get your score and your report, and [at a booth](https://unreadable-game.vercel.app/?booth) the next player starts clean: [what a booth needs](#what-a-booth-needs), each row with the command that checks it |
| A real audience | The person playing, the queue watching the giant think on the [crowd screen](https://unreadable-game.vercel.app/crowd.html), and the friend who gets the link later |
| A new idea | Being read is not only a mistake, it can be a move. Feed the giant a habit, let it reach for you, and dodge: 200 points when it was unsure, up to 1,100 when it was certain. It learns only from your run, and [cannot cheat](#is-the-scout-fair) |
| Real players | In 14 runs that five friends sent in, the giant guessed 47% of their choices. Luck gives 33%: [the numbers and their limits](#real-players-so-far) |
| Not tested yet | Visitors at a real event. Every other game result on this page comes from bots and is marked as simulated |

## How to play

Press Play. The first time, a lesson of about 15 seconds teaches the game while you run. At the first wall the giant hangs a sign, "My guess", over a gate, and you take another one. Then it hides its guess, is right, and you dodge its hand. At the last wall you use a coin as bait. The lesson has no clock and you cannot lose. Its guesses are written in advance; the scout of the real run starts knowing nothing. The down arrow or **Skip the lesson** leaves it, and **How to play** on the home page starts it again.

| | |
|---|---|
| Pick a gate | Arrow keys, WASD, 1-2-3, a gamepad or arcade stick, or a tap |
| Dodge | When the hand comes, one gate turns green. Press it before the hand closes. In The Castle that is 1.25 seconds for the first two hands, then between 0.92 and 0.36. The other two games give a little less |
| Score | 100 for getting past, 100 more for a coin, 300 more for a big coin. A dodge pays 200 to 1,100: the surer the scout was, the more it pays |
| Streak | Every 3 walls in a row raises the multiplier, up to 5 |
| Get grabbed | It costs your streak and 3 seconds, or 4 in The Heist. In The Storm the run is over |
| Finish | 60 seconds. Points count double in the last 10 |
| Leave | The cross in the corner, Escape, or Select on a gamepad. A run you leave is not saved |
| Next game | The end screen offers the other two. You sign once. Your three letters and your report stay in your browser, also after you close the page. **Not you?** on the home page lets somebody else play |
| Your report | **My report** on the home page, or the down arrow. Two big tabs: all your runs in the three games as one report, or one run by itself |

After each wall the giant says which gate it guessed there. Before each choice it only tells you **its clue**: the coins, your favourite gate, what you do after a dodge or a grab, or how you switch gates. Both its eyes show it too, as a coin, a heart, a cross, a tick or two arrows, so nobody has to read. Break that habit and you slip through. Or feed it on purpose, and dodge for the bigger prize.

## Challenge a friend

Press **Share my report**, or scan the QR code with a phone. **Send to a friend** then shares the link. Their button says "Beat KAI's 48,300", and the game then shows how far ahead you are while they play. At the end they see who won and can send their own report back.

The link holds the runs themselves, not a score. The game replays them to work out the points, so there is no account and no score in the link to edit.

## The world board

Online, the home page also shows today's best players everywhere, and the all-time record of each game. The day list starts again at midnight UTC. A record stays until somebody beats it, and whoever holds it may put their Instagram or X username beside it.

The browser never sends a score. It sends the number the run was built from and what the player did, and the server plays the same run again to work out the points. Runs that do not add up are refused: a hand dodged that never came, a reaction faster than a person, more than a minute of play. That makes a false score hard to send, not impossible: a program that plays well would still pass.

It keeps three letters, points and the username a champion chose to show. It is always on. With no network, the game uses the board on that computer.

![The crowd screen on a second monitor: the giant's thoughts, the gates and today's best](docs/images/crowd.jpg)

## What a booth needs

At a booth, open the game as [`/?booth`](https://unreadable-game.vercel.app/?booth). One computer then serves many visitors: the screens move on by themselves, every visitor starts clean, and staff get a settings button. Without it the game belongs to one person, and nothing they did disappears by itself.

| Need | How it works | Check it |
|---|---|---|
| Start, play, clear ending | Choose a game, 60 seconds of walls, your score against your best, three letters, scouting report | `npm run check:browser` plays a full run |
| Nobody has to explain it | Every visitor first plays a lesson of about 15 seconds, which can be skipped. A visitor who stops pressing for 25 seconds during the lesson makes room for the next | `npm run check:browser` plays it with keys, taps and a gamepad |
| Under 3 minutes | The lesson is about 15 seconds and the clock is 60. A grab only ever takes time away | `npm test` checks both |
| Simple controls | Three buttons. A whole run, initials included, works from a gamepad alone | `npm run check:browser` |
| Clean reset | One key for the next player. Walk away and it returns to the title by itself, without the last name or report. The day's board starts empty every morning | `npm run check:browser` |
| Does not slow down | 120 runs in a row with no reload, and the number of 3D objects never grew (memory: 16.0 MB after 10 runs through all three games, 16.5 MB after 120) | `npm run check:soak` |
| An ordinary laptop | 60 frames a second at 1920x1080 on built-in Intel graphics, plugged in. If the computer is slower, hot or on battery, the picture gets softer to keep the game quick. The Storm is the heaviest: right after minutes of heavy tests it ran at 55 | `npm run check:browser` times all three games |
| Second monitor | The crowd screen shows the run live and the day's top scores | `npm run check:browser` compares both screens |
| No Wi-Fi | The booth needs no server. After the first load the whole game works offline, with the day's board on that computer | `npm run check:browser` reloads with the network off |
| A reason to come back | A friend's report link starts a challenge against that score | `npm run check:browser` plays one at phone and booth sizes |
| Something to take home | The QR code holds the whole run, so the report opens on a phone and is not stored online | `npm run check:browser` reads the code and opens the report |

## Is the scout fair?

- **It guesses first.** The guess is locked before the game accepts a choice. `Run.pick()` throws an error otherwise, and a test tries all three gates against the same locked guess.
- **It tells nobody.** Until you choose, the player screen, the crowd screen and the giant's face only receive how sure the scout is and what it is watching, never the gate. A test checks that everything its eyes can show can go with any of the three gates.
- **It uses no hidden information.** It sees your finished choices and the coin you can see too.

## How the scout works

It is a small prediction model that runs in the browser. It is not a language model, and it calls no service.

1. Ten simple patterns each count what you did in the same situation before. Examples: "after a grab", "after left then right", "when the last coin was taken".
2. Each pattern turns its counts into odds for the three gates. Older choices fade.
3. The scout blends the odds. Patterns that have been right about you get more trust.
4. It guards the likeliest gate.

The code is in [`src/engine/scout.ts`](src/engine/scout.ts), and every number that changes the feel is in [`src/engine/config.ts`](src/engine/config.ts).

### Real players so far

Five friends sent in the report links of 14 runs, with 492 choices.

| How to guess their next gate | Right |
|---|---|
| Blind guessing | 33% |
| Always the coin | 34% |
| Always their favourite gate so far | 45% |
| **The giant** | **47%** (229 of 492) |

They dodged 169 of those 229 hands, 74%. The sample is small, and the friends chose which runs to send. The lead over "favourite gate" is only two points, so it shows that people can be read, not yet that a cleverer giant reads them much better. Count it yourself from report links with `npm run playtest`.

### Simulated players

2,000 runs each, from `npm run simulate`. These are bots, not people.

How often the scout reads each kind of player, with no dodging, over 50 walls:

| Bot | Read | Average points | Told it has a clear habit |
|---|---|---|---|
| Random | 33.4% | 6,327 | 3.3% |
| Knows its habits, never slips | 25.1% | 9,323 | 1.4% |
| Never repeats a gate | 49.0% | 4,034 | 100% |
| Chases the coin 7 times in 10 | 66.0% | 2,287 | 99.3% |
| Rotates left, middle, right | 75.0% | 1,798 | 100% |

Full 60-second runs of The Castle, with dodging:

| Player | Reaction | Dodged | Grabbed | Average points |
|---|---|---|---|---|
| Hammers random keys | none | 1.4 | 12.2 | 7,555 |
| Slow hands, chases coins | 0.62 s | 10.5 | 7.0 | 14,064 |
| Usual hands | 0.50 s | 16.8 | 1.5 | 50,966 |
| Quick hands | 0.40 s | 20.9 | 0.9 | 68,682 |

The same four players in all three games. The number is how many walls a middling run gets past:

| Player | The Castle | The Heist | The Storm |
|---|---|---|---|
| Hammers random keys | 28 | 23 | 1 |
| Slow hands, chases coins | 20 | 14 | 5 |
| Usual hands | 53 | 47 | 26 |
| Quick hands | 65 | 63 | 52 |

Blind guessing would read anyone 33.3% of the time. So hammering keys loses badly, and quick, calm hands win. The report only names a habit that luck would rarely produce, so more than 95 in 100 random players are told "no clear habit".

## How JetBrains tools were used

| Tool | What it did |
|---|---|
| **Junie**, JetBrains' coding agent | Wrote **Challenge a friend** in three rounds ([`865c845`](https://github.com/yadnyeshkolte/unreadable/commit/865c845)): the link reader, the live target, the result banner, the share button and their tests |
| **Junie** again | Wrote **the dodge**, the best second of the game: the rules, the 60-second clock, the new share link and the simulated players ([`db12140`](https://github.com/yadnyeshkolte/unreadable/commit/db12140)), then most of the hand, the green gate and the timing on screen ([`908f88a`](https://github.com/yadnyeshkolte/unreadable/commit/908f88a)) |
| **Junie as a team** | Separate sessions of Junie Lite search, repair and review, started from the JetBrains Air CLI. Junie is a co-author of 38 of the 52 commits in the first eight pull requests. [One fault from start to finish](AI_SHOWCASE.md#5-one-junie-becomes-a-team). Its rules and a skill are in [`.junie`](.junie) |
| **The JetBrains Air bot** | Reviews every [pull request](https://github.com/yadnyeshkolte/unreadable/pulls?q=is%3Apr) before it is merged. In the first nine it gave 14 reviews with eight comments on the code. Six were real faults, and they were repaired |
| **JetBrains Air**, inside WebStorm | Where Junie was given the first tasks, and where its changes were read before the next one |
| **WebStorm** | The project's editor. Its inspections have been run on every TypeScript, style and page file, and led to small fixes in six of them. Its `.idea` folder is in this repository |

Junie did not write everything. Its token budget ran out during the last step, and other AI coding agents built the first version, the look of the three worlds and the sounds. **[The full story, with what went wrong](AI_SHOWCASE.md).**

## How it is drawn

Solid characters in a world with real light, and hand-drawn motion on top. The browser makes the castle, the night town, the storm bridge and every surface by itself. The characters are shaped by our own scripts in [`models/`](models) and arrive as one packed file per game, between 1.2 and 1.8 MB. No image or model was downloaded or bought.

| | |
|---|---|
| Hills | Thousands of simulated raindrops wash soil down a rough mountain and carve its valleys: behind the castle, above the night town and beyond the storm bridge (`land.ts`) |
| Wood, stone, plaster, tiles, brass | Physically based, with grain, cracks, wear and lichen made by code. Polished surfaces mirror the sky more at flat angles (`matter.ts`) |
| Light | A low sun with soft shadows, light bounced from the sky and off the sunlit walkway, corners that darken, light that shines through cloth, leaves, paper and ice, and air that takes over with distance. All of it is worked out per surface 60 times a second, not traced (`air.ts`, `matter.ts`) |
| Fallen leaves | Maple leaves scattered by a rule: heaped along the walls, thin in the lanes, swept clean in places (`world.ts`) |
| Trees and grass | About 2,200 leaves and grass tufts sent to the graphics chip in three batches, moving in gusts, with the sun glowing through them (`leaves.ts`) |
| Characters | The giant, the ninja and the audience are written as Python that runs in Blender: soft shapes melted together for faces, gloves and cloth, bent plates for armour. The scripts also measure how much sky each corner sees, and where paint would rub off (`models/`, `cast.ts`) |
| The giant's glove | One continuous skin over 32 bones, with palm lines, knuckles and a thumb muscle. The seams, cords and fingers follow smooth curves, and each joint bends in two halves so it never pinches. It hangs from a real arm: the left gate gets the hand on that side, the other two the one on the right (`models/hand.py`, `stage.ts`) |
| The ninja | A plain body with real proportions, wearing clothes cut slightly too big. Blender's cloth simulation lets them hang, so the folds are real ones. The eyes are set in real sockets, the cloth is dusty near the ground, and the sword swings on a bone of its own (`models/ninja.py`) |
| The run | Joint angles follow measurements of real runners (Novacheck, 1998). The foot on the ground is locked to it, and the leg bends to fit. The faster the run, the longer the stride, the higher the knee and the longer both feet are in the air. Hips and shoulders twist against each other, and whatever hangs on the back lags behind (`gait.ts`, `runner.ts`) |
| Headband and sash | Simulated live: every point has its own speed, the wind of running pushes on whatever faces it, and threads hold it together. A smooth surface is then laid through the points (`ribbon.ts`) |
| Light on characters | The sun hangs behind the castle, so a soft lamp stands beside the camera. Cloth, hair and the red headband let some sun through from behind, and edges catch it (`matter.ts`) |
| Audience | Six kinds of people: farmers in straw hats, someone clapping, a loud one with a headband, an old man with a fan, standing guards and lantern bearers. The nearest 56 have real bodies that turn their heads, clap, fan and throw their arms up when you slip away. Of everyone further off, the game takes one photograph of the same models each time the light changes (`models/people.py`, `audience.ts`) |
| Night town | Eight different houses with people behind the curtains, street lamps with light in the mist, on the walls and on wet cobbles, bare ivy, washing and awnings in the wind, a last strip of sunset, and searchlights for the final seconds (`heist.ts`) |
| Storm bridge | Broken basalt columns, blue ice with cracks inside that light shines through, snowy peaks, a sea that breaks around the rocks, frozen grass, shafts of light through the clouds, rain, fires that shine on the wet stone, and lightning that never flashes the whole screen (`storm.ts`) |
| The other characters | Four more bodies from the same bones: a burglar with a sack, a nutcracker constable, a hooded runner with a copper lightning rod, and a giant of ice and basalt (`models/thief.py`, `constable.py`, `stormer.py`, `rime.py`) |
| Crowd screen | Photographs of the same models, taken by `scripts/pictures.ts`, so a second monitor costs the computer almost nothing |
| Effects | Smoke, wings and bursts have an ink line and are drawn at twelve drawings a second on purpose, over a world that moves at sixty (`strokes.ts`) |

Time moves with the run. In the castle it goes from golden hour through sunset to blue hour for the last seconds, when points count double. It aims for 60 pictures a second at 1080p on a laptop's built-in graphics, and lowers its own sharpness and detail when a slower or busier machine needs it.

| The last seconds, at blue hour, with points counting double | Time is up: the runner goes on into the fog, and only the giant's face looks over it |
|---|---|
| ![The ninja dodges in blue evening light with one second left](docs/images/last-seconds.jpg) | ![The ninja runs on into violet fog below the giant's face, beside the score of the run](docs/images/ending.jpg) |

## Run it

Needs Node 22.18 or newer.

```sh
npm install
npm run build
npm run booth
```

Open http://localhost:4173/?booth, then press **Open crowd screen** and drag that window to the second monitor. Both windows must be in the same browser. Then click the game window once so it gets the keys, and never cover it with another window: browsers pause a window nobody can see.

| Command | What it does |
|---|---|
| `npm run dev` | Work on the game with live reload |
| `npm test` | Rules, fairness (the giant's face included), scoring, report, challenge and storage tests |
| `npm run simulate` | The bot tables above |
| `npm run check:browser` | Plays the built game in Chrome |
| `npm run check:soak` | 120 runs in a row, watching memory |
| `npm run portal` | Packs the copy for game sites such as itch.io into `dist-portal.zip`. It runs in a frame, with no world board and no crowd screen |
| `npm run check:portal` | Unpacks that zip in a folder and plays all three games in a frame on another site, once with storage blocked |
| `npm run playtest -- runs.json` | Scores real runs against two simple rules. The file holds runs copied from **Booth settings**, or report links pasted from a chat |

The three browser checks need Google Chrome or Chromium installed.

## Credits

The idea of a machine that guesses your next choice is old: see Scott Aaronson's key-press oracle and the many rock-paper-scissors bots. Unreadable adds the dodge, time pressure, temptation, the "what it is watching" hint, a personal report and a booth to put it in.

All characters, art and sounds are original. The world is made in code, and the characters are shaped by the scripts in [`models/`](models), run with [Blender](https://www.blender.org). The 67 sounds, with a different song for each game, are built from maths by [`scripts/sounds.py`](scripts/sounds.py) and [`scripts/sounds_more.py`](scripts/sounds_more.py), with no samples or recordings. Built with [three.js](https://threejs.org), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), and the fonts Anybody and Covered By Your Grace. Their licences are in [`public/licenses.txt`](public/licenses.txt).

[MIT licence](LICENSE)
