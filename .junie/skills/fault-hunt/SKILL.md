---
name: fault-hunt
description: Search one area of the game for faults without changing files. Use when investigating a problem a player, visitor at a stand, or person with a bad connection might meet.
---

Use this skill to search one area of the game for faults without changing files.

- Read only. Do not repair anything. Put throwaway scripts in `/tmp`.
- Read `AGENTS.md` and `README.md`. State what is known and wanted, and do not call those requirements faults.
- A fault is something a player, a visitor at a stand, or someone with a bad connection would meet. Do not report style or new features.
- Report at most three faults, worst first. Finding nothing is a good result; do not fill the report.
- For each fault, say what the player sees, the file and line numbers, the steps or test run and what it printed, how sure you are, and the smallest repair in words.
- Before anything is repaired, ask a person to repeat each report by hand.
