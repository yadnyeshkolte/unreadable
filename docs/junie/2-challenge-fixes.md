# Request 2: seven things that went back

This is the text that Junie was given, unchanged. [All requests on this page](README.md)

---

Good work. The tests pass and the feature works. I played it at 390x844 and 1600x900 and found these problems. Fix all of them,
with the same rules as before: no changes in src/engine/, README.md or docs/, no new packages, no commit or push.

1. The result is the big moment, but it is a small tag inside the points box, and its shadow covers the "Send your report back"
   link. In a challenge, show the result as a large comic banner at the top of the report: "You beat KAI by 1,250!",
   "KAI wins by 1,250" or "A tie with KAI!". Make a win look clearly different from a loss. Move "Send your report back" next to
   "Play again" as a real button in the same style, at least 44 pixels high.
2. On a phone the report goes back to the title after 35 seconds, so the player can lose the link they wanted to send. In a
   challenge, do not count down or leave the report by itself. Without a challenge, keep the countdown exactly as it is.
3. Passing the target is too quiet. When it happens, make the tag pop once, bigger, with a short sound made in
   src/game/sound.ts like the others. It must not cover the gates. With reduced motion, change the colour only, no movement.
4. "KAI 37,600, 37,600 to go" is hard to read at speed. Show one number: "KAI is 1,250 ahead". When the points are equal, show
   "Level with KAI". Make the tag about a third larger on wide screens.
5. If the game is already open and a second friend's link opens in the same tab, only the part after # changes, and the game
   still shows the first friend. When the hash changes, use the new target from the title screen. Never change it in the middle
   of a run. If the new link is damaged, go back to a normal game with the usual title text.
6. On phones the verdict word "Unreadable" is wider than the report and makes the page scroll sideways (566 pixels wide on a 390
   screen). This was there before your change. Make every verdict fit at 360 and 390 pixels wide, on report.html and in the game.
7. Small things: replaceAll(',', ',') in scripts/browser-check.ts does nothing, so remove it. End src/shared/challenge.ts with a
   new line.

Add to the browser check: the report after a challenge run at both sizes (banner shown, nothing overlaps, send button works), no
sideways scrolling with the verdict "Unreadable" at 360 and 390, and a second link in the same tab. Update the unit tests for the
new wording.

When done, run: npm test, npm run build, npm run check:browser. Then list the files you changed, anything that failed, and
anything you were unsure about.
