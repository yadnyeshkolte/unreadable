# Request 5: the dodge on screen

This is the text that Junie was given, unchanged. The last sentence was cut off when it was pasted, so it ends in the middle of a word. The missing part asked for a list of what changed and what failed. [All requests on this page](README.md)

---

Read AGENTS.md first and follow it. The rules of the dodge are in place (src/engine/run.ts: open, pick, settle). Now make it playable and make it
feel great. This is the moment people will remember: a giant hand smashes through the gate you chose, the world slows down, one gate turns
green, and you flick to it. Keep today's art style. A new theme comes later, so spend the effort on timing, clarity and impact, not on decoration.

### First, five small corrections to the last task
1. The fairness test now checks the guess only on the first wall, before the scout has learned anything. Check it again after 12 mixed walls
   (escapes, dodges and catches), for 200 seeds and all three choices. Do the same for the open gate.
2. Remove the habits "After a dodge, you used the same gate again" and "you switched gates". After a dodge the player has gone through a different
   gate from the one they picked, so those lines read as wrong. Keep "After a dodge, you went left".
3. Use the existing bot 'Chases the coin 7 in 10' in the timed simulation, and delete timedCoinChaser. A bot's wrong presses apply to the dodge only,
   not to choosing a gate. The masher's first press while the hand is out comes at a random moment between 0 and 0.13 s, then every 0.13 s.
   Delete SIMULATION.coinChase, which nothing needs any more.
4. The hand comes the instant a gate is chosen. There is no dash first. In the timed simulation a dodge therefore costs reaction + 0.2 + 0.09 s, and
   a grab costs reaction + 0.95 + 3 s, with no dash and no pause. A frozen wall costs the choosing time + 0.95 + 3 s.
5. "grabbed you 1 times" should be "1 time". escapeValue and wallPoints repeat the same sum, so let one use the other.

### The timeline of one wall
- Countdown: 1.1 s run-up. The 60-second clock does not move during it.
- Choosing: the runner closes in on the wall while time runs out. Never let anything react to the guess here.
- Clean escape: a 0.2 s dash through the gate, then 0.09 s, then the next wall opens. It should feel fast and light.
- The scout was right: no dash. The runner has already jumped and hangs in the air in front of the wall. In the first 0.12 s the hand
  bursts through the chosen gate towards the runner, then keeps closing in until the time allowed by pick() is over.
  - Everything except the runner and the hand slows to about a sixth of normal speed. Behind the wall it goes dark.
  - A shutter slams over the third gate. The open gate glows green and pulses. Green is used for nothing else in the game.
- Dodge (settle says `dodged`): the runner rolls sideways and through the green gate in 0.2 s, the hand closes on nothing, full speed returns
  at once, then 0.09 s. Show the points at the moment of the press, not after the roll.
- Grabbed: the hand closes, holds the runner for 0.55 s, then throws them over the wall in 0.4 s. The next wall opens straight after.
- No gate chosen in time: the hand comes through the gate the scout guessed and grabs the runner.
- A tiny freeze on contact makes a hit feel real: 0.03 s for an escape, 0.06 s for a dodge, 0.09 s for a grab. The clock stops with it.

### Input
- The same press that chooses a gate also dodges: arrows, WASD, 1-2-3, tap or gamepad. Send the real reaction time to settle().
- While the hand is out, pressing the gate you already chose does nothing. The shut gate, or the green gate earlier than 0.2 s, gets you grabbed at once.
- A press in the last part of the dash or in the short pause is remembered and used for the next wall. A key held down never chooses or dodges.
- If the clock reaches zero while choosing, the run ends there. If it reaches zero later in a wall, that wall finishes and counts, and no new wall opens.
- After the end the runner keeps running for a moment, as it did before. The last task removed that by accident.

### The screen
- The clock is a large number near the top centre, clear of the scout's face. In the last 10 seconds it turns red and ticks, and says points count double.
  Being grabbed shows "-3" beside it.
- The scout's bubble keeps "I'm watching ..." and the bar. Replace the words under the bar with the prize: "Dodge me for +600", using the real
  sureness, streak and doubling. It must not hint at the gate.
- Teach by doing. Title bubble: "I will guess your gate. If I guess right, dodge my hand." First two walls: "Pick a gate". First three hands:
  "Dodge to the green gate!"
- Words after a wall: "Dodged!" with the time in ms; "Got you!" with the scout's reason, or "too early, wait for green"; "Too slow!" with "pick faster".
- While the hand is out, the score, bubble and clock step back so the eye goes to the green gate.
- The light on the pitch now follows the clock (first, second and last 20 seconds), not the wall number.

### Around the run
- After a run, keep today's name screen and report. A new end screen is the next task.
- The demo behind the title screen must show the new game. Its bot dodges most hands, 0.36 to 0.6 s after they appear, and is grabbed about one time
  in eight. It stays silent. Soak mode uses the same bot.

### Feel, and its limits
- Use camera, debris and a short shake together on the burst, the dodge and the grab. The dodge is the best moment of the game: make it
  feel better than a clean escape. A bigger prize should look bigger.
- Sound: only simple sounds with the existing code, one named method each in src/game/sound.ts: the hand, the wait, the dodge, the grab. Do not polish
  them. A new sound pack replaces them in the next task.
- Reduced motion (`calm`): no shake, roll, freeze or camera push. The slow motion stays, because it is part of the rules.
- Prepare every new object before the run starts, so the first hand does not stutter. 60 frames a second at 1920x1080 on built-in graphics.
- The hand must never cover the green gate, on any screen size. Nothing covers the gates while choosing.
- Score, clock and bubble must not touch each other at 390x844, 740x360, 1366x768 and 1920x1080, with a 6-digit score.

### Checks
Put `way`, `clock`, `points` and `rounds` on window.unreadable next to the existing values. `way` is the green gate while the hand is out, otherwise null.
Bring scripts/browser-check.ts up to date. Keep every check that still makes sense, and add:
- a bot that watches `way` and dodges after about 0.4 s finishes a run and has dodged most hands
- a press before 0.2 s, and a press on the shut gate, both end in a grab and take 3 seconds off
- pressing the chosen gate again during the lunge does nothing
- the guess and `way` are not on the page or on window.unreadable while choosing
- the title demo dodges at least one hand
- the size and overlap rules above, with a 6-digit score
Run the checks side by side so that they finish in about two minutes, but measure frame rate alone. Keep the challenge, QR and offline checks working.
The crowd screen only has to keep working. It gets its own task.

### Do not
Change any rule or number in src/engine/config.ts (corrections 1 to 5 are the only engine changes). Add packages. Edit README.md or docs/. Commit, push or deploy.

When done, run npm test, npm run build, npm run simulate and npm run check:browser. Play a run yourself in the browser and look at screenshots of the burst, the
dodge and the grab before you call it finished. Then tel
