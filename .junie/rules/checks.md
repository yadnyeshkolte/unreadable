# Checks

- Measure text against a fixed edge, not a box that grows with the text. In `scripts/browser-check.ts`, “game best text fits its cards at every size” compares the text range with the card edge minus padding.
- Add new assertions without removing or weakening old ones. `test/gameBest.test.ts` keeps separate cases for today’s score, records, and waiting.
- Run a new check before the repair and paste its failing result. Run it again after and paste the passing result.
