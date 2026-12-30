import { describe, expect, it } from 'vitest';
import { boardHtml } from '../src/shared/boardView.ts';

describe('today’s board', () => {
  it('shows the newest run below the cut with its real place', () => {
    const html = boardHtml([
      { id: 'best', name: 'AAA', points: 9000 },
      { id: 'next', name: 'BBB', points: 8000 },
      { id: 'third', name: 'CCC', points: 7000 },
      { id: 'newest', name: 'KAI', points: 6000 },
      { id: 'last', name: 'DDD', points: 5000 },
    ], 3, 'newest');
    const rows = html.match(/<li\b[^>]*>.*?<\/li>/gs) ?? [];
    expect(rows.map((row) => row.replace(/<[^>]+>/g, ' ').trim().replace(/\s+/g, ' '))).toEqual([
      '1 AAA 9,000', '2 BBB 8,000', '4 KAI 6,000',
    ]);
  });

  it('says when nobody has played today', () => {
    expect(boardHtml([], 5)).toContain('Nobody has played today. The top spot is free.');
  });

  it('marks the visitor’s new run and no other row', () => {
    const html = boardHtml([
      { id: 'best', name: 'AAA', points: 9_000 },
      { id: 'visitor', name: 'KAI', points: 8_000 },
    ], 2, 'visitor');
    expect(html).toContain('<li class="new"><span class="place">2</span><span class="who">KAI</span><span>8,000</span></li>');
    expect(html.match(/class="new"/g)).toHaveLength(1);
  });
});
