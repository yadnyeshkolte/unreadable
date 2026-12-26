# Unreadable

**A one-minute booth game that scouts you.** Run at a wall with three gates and pick one. A scout stands behind the gate it thinks you will choose. It starts knowing nothing about you, and it learns.

**[Play it](https://unreadable-game.vercel.app)** · [Crowd screen](https://unreadable-game.vercel.app/crowd.html) · [How it was designed and tested](docs/METHODOLOGY.md)

![The runner bursts through the left gate while the scout waits behind the right one, and the giant scout goes dizzy](docs/images/escape.png)

Every serious team studies its opponents' habits. Most players have never seen their own. After one run, Unreadable shows you yours: "After getting caught, you tried the same gate again 18 of 27 times."

Built for the Cloud9 x JetBrains Sky's The Limit Hackathon 2026, Event Mini Game category.

## How to play

| | |
|---|---|
| Pick a gate | Arrow keys, WASD, 1-2-3, a gamepad or arcade stick, or a tap |
| Score | 100 for getting through, 100 more for a coin, 300 more for a star coin |
| Streak | Every 3 escapes in a row raises the multiplier, up to 5 |
| Finish | 45 walls. The last 5 are worth double |

The giant at the end of the court always tells you **what the scout is watching**: the coins, your favourite gate, what you do after a catch or an escape, or how you switch gates. Its lenses show it too, so nobody has to read. It leans in closer as it gets surer of you. Break that habit and you get through.

![Choosing a gate in the floodlit finale while the giant scout watches how you switch gates](docs/images/choose.png)

Go where it expects and it jumps out at you.

![The scout leaps out of the gate it guarded and laughs](docs/images/catch.png)

## Challenge a friend

Scan the QR code after a run and your report opens on your phone. **Send to a friend** shares it. Their button says "Beat KAI's 8,300", and the game then shows how far ahead you are while they play. At the end they see who won and can send their own report back.

![A won challenge: the banner says who won and by how much, above the scouting report](docs/images/challenge.png)

The link holds the run itself, not a score. The game replays the run to work out the points, so there is no account, no server and no score in the link to edit.

## What a booth needs

| Need | How it works | Check it |
|---|---|---|
| Start, play, clear ending | Title, 45 walls, three letters, scouting report | `npm run check:browser` plays a full run |
| Under 3 minutes | A scripted run took 64 seconds using a third of the time to choose, and 107 using almost all of it | `npm test` checks the worst case |
| Simple controls | Three buttons. A whole run, initials included, works from a gamepad alone | `npm run check:browser` |
| Clean reset | One key for the next player. Walk away and it returns to the title by itself | `npm run check:browser` |
| Runs all day | Memory stayed level over 120 runs in a row with no reload (7.7 MB after 10 runs, 8.1 MB after 120) | `npm run check:soak` |
| An ordinary laptop | 60 frames a second at 1920x1080 on built-in Intel graphics, plugged in. If the computer is slower or on battery, the picture gets softer to keep the game quick | Measured by hand |
| Second monitor | The crowd screen shows the run live and the day's top scores | `npm run check:browser` compares both screens |
| No Wi-Fi | No server. After the first load everything works offline | `npm run check:browser` reloads with the network off |
| A reason to come back | A friend's report link starts a challenge against that score | `npm run check:browser` plays one at phone and booth sizes |
| Something to take home | The QR code holds the whole run, so the report opens on a phone and nothing is stored online | `npm run check:browser` reads the code and opens the report |

![The crowd screen: live run on the left, top scores on the right](docs/images/crowd.png)

*Names and scores in these pictures are examples.*

## Is the scout fair?

- **It guesses first.** The guess is locked before the game accepts a choice. `Run.commit()` throws an error otherwise, and a test tries all three gates against the same locked guess.
- **It tells nobody.** Until you choose, the player screen, the crowd screen and the giant's face only receive how sure the scout is and what it is watching, never the gate. A test checks that every look in its lenses can go with any of the three gates.
- **It uses no hidden information.** It sees your finished choices and the coin you can see too.

## How the scout works

It is a small prediction model that runs in the browser. It is not a language model, and it calls no service.

1. Ten simple patterns each count what you did in the same situation before. Examples: "after getting caught", "after left then right", "when the last coin was taken".
2. Each pattern turns its counts into odds for the three gates. Older choices fade.
3. The scout blends the odds. Patterns that have been right about you get more trust.
4. It guards the likeliest gate.

The code is in [`src/engine/scout.ts`](src/engine/scout.ts), and every number that changes the feel is in [`src/engine/config.ts`](src/engine/config.ts).

**Simulated players**, 2,000 runs each, from `npm run simulate`. These are bots, not people:

| Bot | Caught | Average points | Told it has a clear habit |
|---|---|---|---|
| Random | 33.3% | 6,340 | 4.2% |
| Knows its habits, never slips | 26.0% | 9,233 | 2.0% |
| Knows its habits, slips half the time | 29.3% | 7,577 | 1.7% |
| Never repeats a gate | 48.8% | 4,042 | 100% |
| Chases the coin 7 times in 10 | 65.7% | 2,284 | 99.3% |
| Rotates left, middle, right | 74.4% | 1,802 | 100% |

Blind guessing would catch anyone 33.3% of the time. So a habit costs you points, mashing keys is average, and knowing yourself wins. The report only names a habit that luck would rarely produce, so about 95 in 100 random players are told "no clear habit".

## How JetBrains tools were used

| Tool | What it did |
|---|---|
| **Junie**, JetBrains' coding agent | Wrote Challenge a friend: the link reader, the live target, the result banner, the sound, the share button, and the unit and browser tests for them |
| **JetBrains Air**, inside WebStorm | Where Junie was given the work. It took three rounds: one to build it, one for seven problems found in testing, one for two layout problems |
| **WebStorm** | The feature was developed and committed there. Its `.idea` folder is in this repository |

The whole feature is one commit, [`865c845`](https://github.com/yadnyeshkolte/unreadable/commit/865c845). The first version of the game and its comic look came before that and were not made with JetBrains tools.

## Run it

Needs Node 22.18 or newer.

```sh
npm install
npm run build
npm run booth
```

Open http://localhost:4173, then press **Open crowd screen** and drag that window to the second monitor. Both windows must be in the same browser. Then click the game window once so it gets the keys, and never cover it with another window: browsers pause a window nobody can see.

| Command | What it does |
|---|---|
| `npm run dev` | Work on the game with live reload |
| `npm test` | Rules, fairness (the giant's face included), scoring, report, challenge and storage tests |
| `npm run simulate` | The bot table above |
| `npm run check:browser` | Plays the built game in Chrome |
| `npm run check:soak` | 120 runs in a row, watching memory |
| `npm run playtest -- runs.json` | Scores real runs copied from **Booth settings** against two simple rules |

The two browser checks need Google Chrome or Chromium installed.

## Credits

The idea of a machine that guesses your next choice is old: see Scott Aaronson's key-press oracle and the many rock-paper-scissors bots. Unreadable adds time pressure, temptation, the "what it is watching" hint, a personal report and a booth to put it in.

All characters, art and sounds are original; the pictures and the sounds are both made in code, with no image, model or audio files to load. Built with [three.js](https://threejs.org), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), and the fonts Anybody and Covered By Your Grace. Their licences are in [`public/licenses.txt`](public/licenses.txt).

[MIT licence](LICENSE)
