# Request 7: two things that went back

This is the text that Junie was given, unchanged. [All requests on this page](README.md)

---

Good work: the function and its tests are right, and the wide screens look right. I measured the cards at eight sizes with the name WMW and the score 188,888. Two things go back, and one of them comes from my own request.

1. On tall screens the line runs out of its card. Distance from the end of the text to the edge of the card, for "Record: WMW 188,888": -66 pixels at 768x1024, -40 at 440x900, -4 at 390x844, -11 at 360x740. Your check passes there, because .game-best grows with its text, so scrollWidth is never larger than clientWidth. At 1024x768 "Best today: WMW 188,888" is 8 pixels wider than its box.
2. The text on phones is now 10 pixels, smaller than the rest of the card. I asked for one line at every size, and that was the wrong rule for a narrow card.

So, instead:
- On tall screens (the block in src/game/game.css for a narrow or tall screen, where the label is "Best: "), put the label on its own line above the score: "Record" over "WMW 188,888", "Best" over "KAI 21,300", "Best" over "Be the first". No colon there. All three cards keep the same height as each other.
- Remove the smaller font size and font-stretch you added for phones. The score must be at least as large as .game-stakes in the same card.
- On wide screens keep one line. Make "Best today: WMW 188,888" fit at 1024x768 too, without making the text smaller than .game-stakes.
- In src/shared/gameBest.ts use the existing fmt from src/shared/reportView.ts instead of a second toLocaleString.

Make the browser check catch this: compare the right edge of the text (a Range around the contents of .game-best) with the right edge of the card minus its padding, for all three cards, with WMW and 188,888, at 1366x768, 1920x1080, 1024x768, 768x1024, 440x900, 390x844, 360x740 and 844x390. Do it for a record, for a score of today and for "Be the first". Also check that the font is not smaller than .game-stakes, except where .game-stakes is hidden. Rename the check if its name is no longer true.

The same limits as before: no changes to the rules, the scout, scores, saved data, links, README.md or docs/, nothing else on the page looks different, no commit or push, and never loosen a limit to make a check pass.

When done, run npm test and npm run build, then only your own check, with CHECK_ONLY="<its name>" node scripts/browser-check.ts. Look at a screenshot at 390x844 and at 1366x768 before you call it finished. Then list what you changed, anything that failed, and anything you were unsure about.
