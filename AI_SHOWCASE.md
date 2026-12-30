# "I am not getting any feeling": building a game with Junie

Unreadable is a booth game that scouts you. You pick one of three gates, and a giant guesses which. This page is about how Junie, JetBrains Air and WebStorm were used to build it, including the parts that went wrong.

**In short**

- Junie wrote two features that players touch, **Challenge a friend** and **the dodge**, and later a small one, **the record to beat**.
- That took [seven requests, printed here word for word](docs/junie/README.md). The first five fill a little over four hours of screen recordings.
- Later Junie worked [as a team](#5-one-junie-becomes-a-team): some sessions only search, one repairs, another one reviews. The JetBrains Air bot reads every pull request.
- An AI assistant tested Junie's work and drafted the requests. A person played the game, set the limits and decided.
- Tests passed after the first request. The feature still went back with seven problems.
- The dodge exists because a person played the game, with every test green, and said the words in the title.

| Step | Tool | What came back | What a check found |
|---|---|---|---|
| Challenge a friend, round 1 | Junie in Air | 9 files, 36 tests passing | Seven problems, seen by playing it on two screen sizes |
| Rounds 2 and 3 | The same Junie session | All seven fixed, then two new layout problems fixed | An older bug on large screens that nobody had seen |
| The dodge: rules | Junie in Air | 18 files, 48 tests passing | One fairness test had become weaker, and simulated scores were off |
| The dodge: on screen | Junie in Air | The hand, the green gate, the slow motion | The token budget ran out in the middle of an edit |
| The record to beat | Junie Lite in the terminal | 5 files, 139 tests passing | Text that ran out of its card, which its own check had passed |
| Searches, repairs, reviews | Junie Lite, most of it started from the JetBrains Air CLI | Six pull requests by 30 December. 29 of their 37 commits hold code by Junie | Real faults that no test had seen, and several false alarms |
| Every pull request | The JetBrains Air bot on GitHub | Nine reviews by 30 December | Four real faults. One wrong note |
| The whole project | WebStorm inspections | Every TypeScript, style and page file checked | Small fixes in six files, and many false alarms |

## 1. Challenge a friend: passing is not finished

Scan the code after a run, send the link, and a friend plays against your score. The first request described what the player sees, how it must work, and what not to touch. One line mattered most:

> Work the points out from the decoded run. Never trust points from a link.

Junie read the project's rules, built it, and found a timing fault in its own new browser check on the way.

![Junie's report after round 1: 36 tests passed, 9 files changed](docs/images/junie-challenge.jpg)

Everything was green. Then the assistant opened the game at phone and laptop size, and seven things went back. The result, the big moment of the feature, was a small tag whose shadow covered the link below it. On a phone, the report closed itself after 35 seconds, before you could send it. "KAI 37,600, 37,600 to go" could not be read while running.

None of those is a bug that a unit test looks for. They are what a tired visitor at a booth would meet first. The second request listed them by number, and each new rule also became a browser check. The third request had only two items left. Result: [`865c845`](https://github.com/yadnyeshkolte/unreadable/commit/865c845).

## 2. The dodge: limits first

At this point the game worked, the scout was fair, and the checks passed. Then the owner played it and said it gave no feeling at all. Being read meant waiting for the next wall. Winning felt like luck.

So the main rule changed: **when the giant reads you, its hand comes, one gate turns green, and you have about a second.**

That change could break the game quietly. If hammering keys won, there would be no skill left. So the request for Junie began with numbers, tried first in a throwaway copy, and listed seven tests that had to exist. It ended with this:

> Do not loosen a limit to make a test pass: stop and tell me the number you got.

Junie split the old single step into two, `pick` and `settle`, so that the engine and not the screen decides whether a dodge was in time. It also said openly what the request had left out:

![Junie's notes on the dodge: a missing detail in the request, a check it did not run, and 18 changed files](docs/images/junie-dodge.jpg)

Two things were found when its work was compared with the throwaway copy:

- **A test had become weaker.** The fairness test now looked only at the first wall, before the scout has learned anything. It would have passed even if the scout cheated later. It went back, and now checks after 12 mixed walls, for 200 seeds and all three choices.
- **The simulated scores did not match.** Someone hammering keys scored 8,297 instead of about 7,600. There were three causes: a dash was counted before the hand came, the coin chaser followed coins more than in the copy, and the key-hammerer always made its first press at the same moment. After the corrections it scores 7,555, and a player with normal reactions scores 50,966. Those are bots, not people.

Result: [`db12140`](https://github.com/yadnyeshkolte/unreadable/commit/db12140).

## 3. The hand, and an empty budget

The next request was about timing: when the hand bursts out, how much the world slows down, and which sizes must keep the green gate in sight. Junie worked on it for almost three hours, played the game in a browser, looked at its own screenshots and corrected what it saw.

Then the token budget ran out in the middle of an edit in `play.ts`. The commit [`908f88a`](https://github.com/yadnyeshkolte/unreadable/commit/908f88a) keeps that state, so it does **not** pass the type check by itself. The next commit finishes it. We left it that way because the history should show who wrote what.

## 4. The record to beat: small, and free

On a day when nobody had played yet, the home page said "No score yet" three times. Now each card shows the record to beat. This was one small task for Junie Lite, the free model, in the terminal: two requests, about three minutes of work each.

The first answer passed every test, its own new one too. Measured with a long name and a six-digit score, the text ran 66 pixels past the edge of its card on an upright tablet. Junie's check could not see that, because it compared the text with a box that grows with the text. The text on phones had also become too small, and that was our fault: the request wanted one line at every size.

The second request gave the measurements, dropped the bad rule and said what the check must compare. The new check looks at three cards, three kinds of text and eight screen sizes. Result: [`cb77448`](https://github.com/yadnyeshkolte/unreadable/commit/cb77448).

## 5. One Junie becomes a team

One long session gets used to its own work. So the last round used separate sessions of Junie Lite, each with one job, started from the JetBrains Air CLI:

- **Finders** search one area and may not change a file. One read the code with an iPhone in mind, one walked through the game as a stranger, one compared about 200 statements in our texts with the code.
- **Builders** get one fault that had been repeated or found in the code first, and a check that has to fail before the repair.
- **Reviewers** see only the finished change and the questions we were unsure about.
- **The JetBrains Air bot** then reads the pull request on GitHub. Nothing is merged before it approves.

**One fault, from start to finish.** A [finder](docs/junie/8-search-iphone.md) saw that the page asks a phone for its whole screen, and that no style keeps away from the edges. Measured with an imitated notch, the button that leaves a run was covered completely. A [builder](docs/junie/9-repair-notch.md) moved everything inside the safe area, and its own check was green. But the clock, the "My guess" sign and the flying points are placed by the picture, and they had moved 59 pixels away from it. That was corrected by hand, and the check now measures it. A [reviewer](docs/junie/10-review-notch.md) wanted taps beside the notch to stop counting. We kept them, because the whole side of the screen belongs to a gate. Result: [pull request 4](https://github.com/yadnyeshkolte/unreadable/pull/4).

What the others found, all of it with green tests:

| Who | What |
|---|---|
| Reviewer | A run could go on the world board under letters that nobody had chosen, when the time for signing ran out |
| Finder | At a stand, a friend's challenge stayed on the screen for the next visitor |
| Finder | On a slow line the start button did nothing at first, and nothing said why |
| Reviewer | Larger press areas covered the edge of the start button on a phone held sideways |
| Air bot | On itch.io the link "About the game" could lead to an empty page while the game was loading |

**What was wrong.** A finder called a card "cut off" because its picture was taken in the first tenth of a second of a movement. A reviewer said that a check could not pass, and it passed. A builder wrote a measuring script that never ended. The Air bot once suggested a change that would have put the clock under a notch. That is why every report was checked before anything was repaired. Five of the searches ended with nothing to repair, and that is a good result too.

The rules that came out of this are in [`.junie/rules`](.junie/rules), and the way to search is a skill that any Junie session can load: [`.junie/skills/fault-hunt`](.junie/skills/fault-hunt/SKILL.md).

## 6. WebStorm's inspections

The inspections were run on the drawing code, then on the three games, and finally on every TypeScript, style and page file. In the last pass they found three fields that should have been read-only. Most other messages were false alarms: our helper is called `$`, so WebStorm took it for jQuery. The built game was identical before and after the fixes, which is how we knew nothing had to be played again.

## What Junie did not do

The first version, the look of the three worlds, the characters, the sounds, the world board and The Heist and The Storm were built with other AI coding agents, partly in WebStorm's terminal. An assistant did most of the testing of Junie's work and drafted the requests that Junie was given. A person chose the idea, played the game, and decided what was not good enough.

## What we would do again

1. **Play it before you praise it.** Green tests said the game worked. Only a person could say it was dull.
2. **Write the limit before the feature.** "Reacting must score at least four times as much as hammering keys" is a better request than "make it fair".
3. **Say what must not change.** Both dodge requests ended with a "do not" list, such as "do not edit the README". Junie kept to it.
4. **Read what a test checks, not its colour.** The weak fairness test was green, and so was the card that did not fit.
5. **Save the budget for the last mile.** The hardest step came last, with the least left to spend.
