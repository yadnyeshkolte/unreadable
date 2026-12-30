# Request 3: the last two layout fixes

This is the text that Junie was given, unchanged. [All requests on this page](README.md)

---

This is nearly ready. Two last layout fixes, CSS only if you can. Same rules as before: no changes in src/engine/, README.md or
docs/, no new packages, no commit or push.

1. In a challenge on a 1366x768 laptop, the report is 836 pixels tall, so "Play again" and "Send your report back" are cut off at
   the bottom of the screen. Make the result banner, the report and all the buttons fit without scrolling at 1366x768 and
   1600x900. Keep the banner big. A game without a challenge must look the same as now.
2. The verdict word on phones became too small and its letters are squeezed together, and on a 700 pixel wide screen it is tiny.
   Make it as large as fits: remove the negative letter spacing, let "Unreadable" fill most of the space beside the face at 360
   and 390, and let it grow with the screen up to 720. It must still never scroll sideways.

Add both to the browser check: no vertical scrolling of the challenge report at 1366x768 and 1600x900, and the verdict fits at 360,
390 and 700.

When done, run: npm test, npm run build, npm run check:browser. Then list what you changed and anything that failed.
