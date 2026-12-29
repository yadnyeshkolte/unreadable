# Request 10: review the repair

This is the text that Junie was given, unchanged: one session that had not seen the work. [All requests on this page](README.md)

---

Review everything on this commit that is not on the branch origin/main (git diff origin/main...HEAD). You did not write it. Read AGENTS.md and .junie/rules first. Only read: do not change files, do not commit, do not open a browser, do not run the browser check or the test suite. Do not start another review program.

Look closely at these questions:
- src/game/game.css: `main > section` is no longer the whole screen on a phone with a notch, but its box without the four insets. Which children were placed by numbers of the whole screen (vw, vh, vmin, innerWidth, a value set from src/game/main.ts such as --face, a position from the 3D picture) and are now wrong? Which sit outside the sections (dialogs, #leave, the taps, the curtain) and still reach under the notch?
- src/game/main.ts: the calc() with --safe-left and --safe-top for the sign of the lesson and the flying points. Is it right with one inset only (an Android phone held sideways has a cut-out on one side), when the phone is turned during a run, and in the copy for game sites inside a frame?
- crowd.html and report.html: do they use a style with the new properties, which are only defined in src/game/game.css? What happens there with var(--safe-left) not defined?
- The buttons for full screen: can they be hidden in a browser that does have full screen, for example iPad Safari, or a frame without the permission? Does anything count or select the buttons of the settings by their place?

Report only faults the author must act on: the file and line, the exact situation in which it goes wrong, the repair, how sure you are. No praise, no style, no summary. An empty review is a good answer.
