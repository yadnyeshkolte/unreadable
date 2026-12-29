import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVEL_IDS } from '../src/engine/types.ts';
import { THEMES } from '../src/shared/themes.ts';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

describe('the title is useful before the game loads', () => {
  it('keeps every game name, difficulty, and stake in step with its theme', () => {
    for (const level of LEVEL_IDS) {
      const card = html.match(new RegExp(`<button\\b[^>]*data-level="${level}"[^>]*>([\\s\\S]*?)</button>`));
      expect(card, `missing ${level} title card`).not.toBeNull();
      expect(card![1]).toContain(`<b class="game-name wide">${THEMES[level].name}</b>`);
      expect(card![1]).toContain(`<span class="game-hard">${THEMES[level].difficulty}</span>`);
      expect(card![1]).toContain(`<span class="game-stakes">${THEMES[level].stakes}</span>`);
    }
  });

  it('shows the castle dare under the logo before the game script runs', () => {
    expect(html).toContain(`<p id="says" class="says bubble">${THEMES.castle.dare}</p>`);
  });

  it('keeps the booth settings hidden until the game knows that it stands at a booth', () => {
    expect(html).toMatch(/<button id="open-staff"[^>]*\bhidden\b/);
  });

  it('shows a loading mark behind each Best today label before records arrive', () => {
    for (const level of LEVEL_IDS) {
      const card = html.match(new RegExp(`<button\\b[^>]*data-level="${level}"[^>]*>([\\s\\S]*?)</button>`));
      expect(card?.[1], `missing ${level} best-score placeholder`).toContain('<span class="game-best num">…</span>');
    }
  });
});
