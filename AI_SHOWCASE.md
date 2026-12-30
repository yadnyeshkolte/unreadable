<a name="2-the-dodge-limits-first"></a>

# Why Unreadable got a dodge

This is how Junie, JetBrains Air and WebStorm helped to build a game, with the parts that went wrong. In a hurry? Go to [who did what](#who-did-what).

All the tests passed. The owner played the game and found it boring.

> I am not getting any feeling.

In Unreadable, you run at a wall and pick one of three gates. A giant learns your habits and guesses where you'll go. Back then, if it guessed right, you were caught. All you could do was wait for the next wall. Winning felt like luck.

We gave the player one more move. **When the giant guesses right, its hand comes through your gate. Another gate turns green. You have about a second to dodge.** The surer the giant was, the more points you get for escaping. Now you can teach it a habit on purpose.

Junie wrote the [rules](https://github.com/yadnyeshkolte/unreadable/commit/db12140) and most of what you see during the dodge. The game records your first choice, then checks how long you took to react. The giant still learns from that first choice, even if you get away.

We set [a test for the new rule](docs/junie/4-dodge-rules.md). A bot with ordinary reactions had to score at least four times as much as one hammering random keys. Across [2,000 simulated runs per bot](README.md#simulated-players) in The Castle, reacting averaged **50,966 points**. Hammering keys averaged **7,555**.

<a name="1-challenge-a-friend-passing-is-not-finished"></a>

## A prompt that worked

In **Challenge a friend**, you send someone a link to your run. They open it and try to beat your score. The [first prompt](docs/junie/1-challenge.md) told Junie where to get that score.

> Work the points out from the decoded run. Never trust points from a link.

Junie wrote a link reader that adds up the points from each wall. It also built the live target and the result banner. All 36 tests passed.

![Junie reports 36 passing tests and nine changed files](docs/images/junie-challenge.jpg)

Then an AI assistant tried the game at phone and laptop sizes. It found [seven problems](docs/junie/2-challenge-fixes.md). On a phone the report closed after 35 seconds. You could lose the link while trying to share it. During a run, "KAI 37,600, 37,600 to go" was hard to read at speed.

Junie removed the countdown from the challenge report. During a run it showed just the gap, as in "KAI is 1,250 ahead". After [two more layout fixes](docs/junie/3-challenge-layout.md), all three rounds went into [one commit](https://github.com/yadnyeshkolte/unreadable/commit/865c845).

<a name="5-one-junie-becomes-a-team"></a>

## The button behind the notch

A [Junie Lite finder](docs/junie/8-search-iphone.md) spotted a problem by reading the code. The game used the whole phone screen but left no room for the notch.

Safari was unavailable, so we simulated the screen of an iPhone held sideways. At 852 × 393 pixels, the button to leave a run reached 47 pixels into the notch. The notch hid the entire button.

A [builder](docs/junie/9-repair-notch.md) moved the controls into the safe area. The picture still filled the screen. The builder's check passed, but the clock, the lesson's "My guess" sign and the flying points had all shifted 59 pixels.

We corrected those positions by hand. The [browser check](https://github.com/yadnyeshkolte/unreadable/commit/6863a52) now measures whether those three things stay in place when the notch appears.

## Why we kept taps beside the notch

A [reviewer](docs/junie/10-review-notch.md) wanted the game to ignore taps beside the notch. We declined. The whole side of the screen belongs to a gate. [Pull request 4](https://github.com/yadnyeshkolte/unreadable/pull/4) moved the buttons and kept those taps.

## How the Junie team works

An AI assistant drafted the [requests](docs/junie/README.md) and did most of the testing. A person read and sent the first seven. From request eight on, the owner set the limits and the assistant started separate Junie Lite sessions through the JetBrains Air CLI.

- A **finder** searches one area and leaves the files alone.
- A **builder** gets a fault we've reproduced or confirmed in the code. Its check must fail before the fix.
- A **reviewer** sees the finished change and the questions we still have.
- The **JetBrains Air bot** reviews each [pull request](https://github.com/yadnyeshkolte/unreadable/pulls?q=is%3Apr) on GitHub. We wait for its approval before merging.

Seven pull requests before this one contained 45 commits, excluding merges. Of those, 34 credit Junie as a co-author. The Air bot reviewed them 11 times and left six comments on the code. Five were real faults, and we repaired them. The team shares [rules](.junie/rules) and [instructions for finding faults](.junie/skills/fault-hunt/SKILL.md).

## What went wrong

**Junie weakened a test.** It checked whether the giant guessed before you chose, but only at the first wall. The giant knew nothing about you yet. We [sent it back](docs/junie/5-dodge-on-screen.md). The test now repeats after 12 walls with a mix of escapes, dodges and catches. It covers 200 starting seeds and all three choices.

**The simulation was off.** It counted a dash before the hand appeared. The bot hammering keys always started at the same instant. After corrections, its simulated average fell from 8,297 to 7,555.

![Junie explains an assumption about chasing coins and why it skipped the browser check](docs/images/junie-dodge.jpg)

**Junie ran out of tokens** halfway through an edit to `play.ts`. [That commit](https://github.com/yadnyeshkolte/unreadable/commit/908f88a) fails the type check. The next one finished the work.

**We asked for the wrong thing.** We wanted the [record to beat](docs/junie/6-record-to-beat.md) on one line everywhere. On an upright tablet, "WMW 188,888" ran 66 pixels past the card. Junie's check measured a box that grew with the text. We [dropped the one-line rule](docs/junie/7-record-fixes.md) on tall screens. The [new check](https://github.com/yadnyeshkolte/unreadable/commit/cb77448) measures against the card at eight sizes.

**Some findings were wrong.** A finder reported that a card was cut off. The screenshot had caught it moving into view. The Air bot's sixth comment would have put the clock under the notch.

## Who did what

| Person or tool | Work |
|---|---|
| Other AI coding agents | Built the [first version outside WebStorm](https://github.com/yadnyeshkolte/unreadable/blob/0c8bfc6bda897575d68bf9be034bfd91d856ea86/README.md#how-jetbrains-tools-were-used). They also made the three worlds' art, the characters, sounds, world board, The Heist and The Storm. Some of that work took place in WebStorm's terminal. |
| Junie in JetBrains Air inside WebStorm | Wrote Challenge a friend and the dodge rules. Built most of the hand and green gate sequence. |
| Junie Lite, the free model | Built the record display in the terminal. Separate sessions searched, repaired and reviewed through the JetBrains Air CLI. |
| JetBrains Air bot | Reviewed pull requests on GitHub. |
| WebStorm | Inspected every TypeScript, style and page file. The checks led to small fixes in six files and many false alarms. |
| AI assistant | Drafted prompts, started team sessions and tested Junie's work. |
| Project owner | Chose the idea, played the game and decided what to keep. |
