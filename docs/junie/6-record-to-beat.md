# Request 6: a record to beat

This is the text that Junie was given, unchanged. [All requests on this page](README.md)

---

Read AGENTS.md first and follow it. This is one small change to the home page.

Today, when nobody has played yet, each of the three game cards says "Best today: No score yet". On a quiet day that is three empty cards. Give the player something to beat.

### What the player sees on each card
- Somebody has played today: no change. "Best today: KAI 21,300", and "Best: KAI 21,300" on a narrow phone.
- Nobody has played today, but the world board has an all-time record for that game: "Record: YAD 48,150", at every width.
- Neither, or no world board: "Best today: Be the first", and "Best: Be the first" on a narrow phone.

### How it must work
- Which of the three it is, and its words, come from one small pure function in src/shared/ with no browser code. It gets today's best on this computer, today's best in the world and the all-time record, each of which can be missing. Today's best still picks the higher of the first two, as drawGames() in src/game/main.ts does now.
- Names go through cleanName, as they do now.
- The label "Best today: " is not in the page: it is a ::before in src/game/game.css, with a shorter one for narrow phones. Keep it there. Mark a card that shows a record with a data attribute and give that its own ::before.
- Use only the data drawGames() already has. No new request to the server, no new packages, never an invented score.
- The line must stay on one line inside its card at 1366x768, 1920x1080, 390x844 and 360x740, with a name of three letters and a score of six digits.

### Tests
- A new file in test/ for the function: today's best here, today's best in the world, only a record, a record while somebody has also played today, nothing at all, no world board, and a name that needs cleaning.
- scripts/browser-check.ts expects 'No score yet' in one place. Update that line. Add a check that a card with only a record says so and stays on one line at the four sizes above.

### Do not
Change the rules, the scout, scores, saved data, links, README.md or docs/. Change how anything else on the page looks. Commit or push. Loosen a limit to make a test pass: stop and tell me the number you got.

When done, run npm test and npm run build. Do not run npm run check:browser, I will do that. Then list the files you changed, anything that failed, and anything you were unsure about.
