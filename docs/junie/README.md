# The seven requests to Junie

This is what Junie was asked, word for word, in the order it was sent. The first five went to Junie in WebStorm, the last two to Junie in the terminal, with its free model, Junie Lite. An AI assistant drafted the requests and tested the results. A person read them, gave them to Junie, played the game and decided what was not good enough. [What came back, and what went wrong](../../AI_SHOWCASE.md)

| Request | What it asked for | Where it ended up |
|---|---|---|
| [1. Challenge a friend](1-challenge.md) | A friend opens your report and plays against your score | [`865c845`](https://github.com/yadnyeshkolte/unreadable/commit/865c845), with 2 and 3 |
| [2. Seven things that went back](2-challenge-fixes.md) | A bigger result, no countdown before you can share, words you can read while running | the same commit |
| [3. The last two layout fixes](3-challenge-layout.md) | Buttons that fit a small laptop, a verdict that fits a phone | the same commit |
| [4. The dodge, rules only](4-dodge-rules.md) | Being read is no longer the end: a hand comes, one gate turns green | [`db12140`](https://github.com/yadnyeshkolte/unreadable/commit/db12140) |
| [5. The dodge on screen](5-dodge-on-screen.md) | The hand, the slow motion, the green gate | [`908f88a`](https://github.com/yadnyeshkolte/unreadable/commit/908f88a), stopped by an empty budget and finished in the next commit |
| [6. A record to beat](6-record-to-beat.md) | On a day when nobody has played, each game card shows the all-time record | [`cb77448`](https://github.com/yadnyeshkolte/unreadable/commit/cb77448), with 7 |
| [7. Two things that went back](7-record-fixes.md) | Long scores ran out of the card on tall screens, and the text on phones was too small | the same commit |

The numbers in requests 4 and 5 are from that day. Some have been tuned since: the ones the game uses now are in [`src/engine/config.ts`](../../src/engine/config.ts).
