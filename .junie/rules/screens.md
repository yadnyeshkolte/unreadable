# Screens

- When fixing a layout, check nearby things too. In `scripts/browser-check.ts`, “tablet title bubbles stay clear of every chosen hunter” checks the logo size and the bubble and tail against logo lines and hunters.
- Capture and open screenshots at the changed sizes before calling a layout fix done. “tablet title bubbles stay clear of every chosen hunter” can save screenshots with `CHECK_SCREENSHOTS`, but does not open them.
- Keep a visible record during a board refresh until a newer result arrives. `test/gameBest.test.ts` checks that a known record stays visible while waiting.
- Do not send a player's name or run to the world board before the sign screen says the letters go online and the player submits them. The browser check “the world board plays the run again and shows the champion an account box” checks this order.
