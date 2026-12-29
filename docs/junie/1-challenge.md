# Request 1: Challenge a friend

This is the text that Junie was given, unchanged. [All requests on this page](README.md)

---

Read AGENTS.md first and follow its rules. Then build "Challenge a friend".

What the player sees
1. On the phone report (report.html), when the link holds a valid run, replace the plain "Play Unreadable" link with two
   buttons: "Beat KAI's 8,300" (the run's own name and points) and "Send to a friend".
   - "Send to a friend" uses navigator.share when the browser has it. If not, it copies the report link and says "Link copied".
     If copying is blocked, it shows the link so it can be selected. Closing the share sheet is not an error.
   - When the link holds no valid run, keep today's message and the plain "Play Unreadable" link.
2. "Beat KAI's 8,300" opens the game with that run as the target. The title screen says who to beat and by how much.
3. While playing, show the target next to the points, with the gap that is left, such as "KAI 8,300, 1,250 to go". When the
   player passes it, change it once to "You beat KAI" and mark the moment without covering the gates.
4. On the report after the run, say whether the target was beaten and by how many points. A tie is not a win: say it is a tie.
   In a challenge only, also show a link to the player's own phone report, so they can send the challenge back.

How it must work
- Pass the run in the part of the link after #, using the existing encodeCard and decodeCard. Never put it in the query string.
  Work the points out from the decoded run. Never trust points from a link. A damaged link starts a normal game.
- The challenge stays for replays while the page has that link. Without it, the game must look and behave exactly as today.
- Put the pure logic (reading the link, the gap, won / tied / lost, the wording) in its own small file in src/shared/ with no
  browser code, and test it in test/. Cover: valid link, damaged link, behind, passing the target, tie, win, loss.
- Add a check to scripts/browser-check.ts: open a report link, press the challenge button, see the target on the title and
  during play. Check 390x844 and 1600x900, and that the target never overlaps the gates or other text.
- Use the existing look: .slab, .bubble and .inked from src/shared/base.css. Respect reduced motion.
- It must work offline after the first visit. No new packages, no server calls.

Do not
- change anything in src/engine/, or anything the scout knows, says or does
- edit README.md or files in docs/
- commit, push or deploy

When done, run: npm test, npm run build, npm run check:browser. Then list the files you changed, anything that failed, and
anything you were unsure about.
