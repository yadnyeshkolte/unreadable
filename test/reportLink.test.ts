import { describe, expect, it } from 'vitest';
import { reportShareUrl } from '../src/shared/reportLink.ts';

describe('report share links', () => {
  it('shares only the open run without changing the report page address', () => {
    const page = 'https://game.example/report.html?source=booth#newest.oldest';
    expect(reportShareUrl(page, 'oldest')).toBe('https://game.example/report.html#oldest');
  });

  it('keeps every run when the all-runs report is open', () => {
    const page = 'https://game.example/report.html?source=booth#newest.oldest';
    expect(reportShareUrl(page)).toBe('https://game.example/report.html#newest.oldest');
  });
});
