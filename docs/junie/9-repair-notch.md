# Request 9: keep everything clear of a notch

This is the text that Junie was given, unchanged: one session that repairs. [All requests on this page](README.md)

---

Read AGENTS.md and .junie/rules first. You are the builder in a team. Work only in this folder and on this branch. Do not commit, do not push. Do not touch src/engine/, scores, saved formats, or the look of a run on a screen without a notch.

The fault, repeated by us: index.html asks for viewport-fit=cover, but no style uses env(safe-area-inset-*). On an iPhone held sideways (852x393, 59 px left and right, 21 px below) the button #leave reaches 47 px into the notch, so it is completely covered, the logo 36, the start button 33, the first game card 30, "How to play" 30. Held upright (393x852, 34 px below) "Tap for sound" reaches 22 px into the strip of the home bar, "Go again" and "Sign the board" 9, the red card #call 17. Android phones that draw to the edge have the same strip below.

1. The picture (#stage, the backgrounds, the curtain, #taps) stays full size, to every edge. Only what a person reads or presses keeps out of the four insets: title, HUD, lesson, end, letters, report, champion's account, settings for a stand, #leave, #call, #lanes. Look first for the smallest way, such as custom properties for the four insets in one place and the padding of the sections made of them, and not one rule per element. With insets of 0 every element must stay exactly where it is now, to the pixel: prove it by comparing the boxes of all buttons, links and headings before and after at 1920x1080, 1366x768, 844x390, 640x360, 390x844, 360x640 and 820x1180 on every screen.
2. crowd.html and report.html do not ask for viewport-fit=cover, so leave them, unless a style they share changes.
3. A browser without full screen for pages (iPhone: document.fullscreenEnabled is missing and requestFullscreen does not exist, so the call throws) must not show the buttons "Full screen" (index.html data-do="fullscreen", crowd.html #full). Hide them there with the hidden attribute.
4. The text box with the link in src/report/phone.css (#share-url) has 14 px, and Safari zooms into the page when such a box gets the focus. Give it 16 px.

Checks: add one check to scripts/browser-check.ts named "a notch and a home bar cover nothing that is read or pressed". It uses the DevTools command Emulation.setSafeAreaInsetsOverride with { insets: { top, right, bottom, left } } through page.context().newCDPSession(page), at 852x393 with 59 left and right and 21 below, and 393x852 with 34 below and 47 above, on the title, a run with #call showing, the lesson, the end, the letters and the report, and measures boxes with getBoundingClientRect (wait 400 ms after #call shows, it moves in at first). A scrolling report may pass under the strip while it scrolls, but its last button must be able to come above it. Show first that this check fails without your repair. /tmp/build-8/notch.ts is our measuring script: you may read and copy it. A second small check for point 3 with document.fullscreenEnabled removed by addInitScript.

Only one member of the team may use a browser at a time: turns are automatic, waiting is not an error. Every command with timeout of at most three minutes, scripts end by themselves. Never open the live site. Run only the parts of the browser check that belong to your change (CHECK_ONLY="notch|full screen|nothing is cut off|easy to hit"), then npm test and npm run build. Look at pictures of 852x393 with the insets on the title, in a run and at the end before you say it is done.

Report: what changed in which file, the numbers before and after, what failed before the repair, and what you did not check.
