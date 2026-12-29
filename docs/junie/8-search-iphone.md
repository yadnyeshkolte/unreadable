# Request 8: search for what an iPhone does differently

This is the text that Junie was given, unchanged: one session that only searches. [All requests on this page](README.md)

---

Read AGENTS.md and .junie/rules first. You are the finder in a team: you search, somebody else repairs. Do not change, create or delete any file of the project, do not commit, do not open a browser.

Your area: iPhones and iPads. Our checks run in Chrome and once in Firefox. Nobody has tried Safari, and there is no Safari on this computer, so read the code (index.html, crowd.html, report.html, how-to-play.html, src/, the service worker) with Safari 16.4, 17 and 18 in mind. Look for what Safari does differently and what a player would notice: CSS (translate and scale as properties, :has, svh/dvh, aspect-ratio, container units, backdrop, @property, text-wrap, safe areas with viewport-fit=cover, position: fixed with the address bar, input text under 16 px that makes the page zoom in, double tap zoom, rubber band scrolling, text selection and the long press menu during a run), JavaScript (top-level await in modules, DecompressionStream, OffscreenCanvas, structuredClone, BroadcastChannel, requestIdleCallback, showModal, clipboard and navigator.share only inside a press, fullscreen on iPhone which does not exist there, screen orientation, wake lock, vibration), sound (AudioContext needs a press, the mute switch, "interrupted" state after a call or a lock, decodeAudioData, sample rates), WebGL 2 (half float targets, extensions, context lost in the background, memory limits on an iPhone, highp), storage (private mode, seven day limit, partitioned storage in a frame), and the build target es2023.

For every point say what the code does today, in which Safari version it goes wrong, and what the player sees. Look up what you are not sure of only from what you know, and say how sure you are. Leave out everything that already has a fallback in the code: show the fallback in the list at the end. Report at most 6 real faults, the worst first, with file and line and the smallest repair in words.
