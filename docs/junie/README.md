# Requests to Junie, word for word

This is what Junie was asked, word for word, in the order it was sent. The first five went to Junie in WebStorm. The others went to its free model, Junie Lite, in the terminal, and from 8 on through the JetBrains Air CLI. An AI assistant drafted the requests and tested the results. Up to 7 a person read each one and gave it to Junie. From 8 on the assistant started the sessions, after the owner had asked for a team and set its limits. [What came back, and what went wrong](../../AI_SHOWCASE.md)

| Request | What it asked for | Where it ended up |
|---|---|---|
| [1. Challenge a friend](1-challenge.md) | A friend opens your report and plays against your score | [`865c845`](https://github.com/yadnyeshkolte/unreadable/commit/865c845), with 2 and 3 |
| [2. Seven things that went back](2-challenge-fixes.md) | A bigger result, no countdown before you can share, words you can read while running | the same commit |
| [3. The last two layout fixes](3-challenge-layout.md) | Buttons that fit a small laptop, a verdict that fits a phone | the same commit |
| [4. The dodge, rules only](4-dodge-rules.md) | Being read is no longer the end: a hand comes, one gate turns green | [`db12140`](https://github.com/yadnyeshkolte/unreadable/commit/db12140) |
| [5. The dodge on screen](5-dodge-on-screen.md) | The hand, the slow motion, the green gate | [`908f88a`](https://github.com/yadnyeshkolte/unreadable/commit/908f88a), stopped by an empty budget and finished in the next commit |
| [6. A record to beat](6-record-to-beat.md) | On a day when nobody has played, each game card shows the all-time record | [`cb77448`](https://github.com/yadnyeshkolte/unreadable/commit/cb77448), with 7 |
| [7. Two things that went back](7-record-fixes.md) | Long scores ran out of the card on tall screens, and the text on phones was too small | the same commit |
| [8. A search](8-search-iphone.md) | What goes wrong on an iPhone, by reading the code only | Five points: three repaired, two left as they are |
| [9. A repair](9-repair-notch.md) | Keep words and buttons clear of a notch | [`6863a52`](https://github.com/yadnyeshkolte/unreadable/commit/6863a52) and [`ab83792`](https://github.com/yadnyeshkolte/unreadable/commit/ab83792), after a correction by hand |
| [10. A review](10-review-notch.md) | Read that repair with fresh eyes | One point, not followed, for a reason |

Requests 8 to 10 are one example out of many. [How the team worked](../../AI_SHOWCASE.md#5-one-junie-becomes-a-team)

The numbers in requests 4 and 5 are from that day. Some have been tuned since: the ones the game uses now are in [`src/engine/config.ts`](../../src/engine/config.ts).
