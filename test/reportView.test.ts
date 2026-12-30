import { describe, expect, it } from 'vitest';
import { allRunsHtml, fmt, ordinal, reportHtml } from '../src/shared/reportView.ts';
import type { Card } from '../src/shared/codec.ts';
import type { Gate, Level, Outcome, Round } from '../src/engine/types.ts';

const round = (choice: Gate | null, guess: Gate, coin: Gate, outcome: Outcome, points = 0, big = false): Round => ({
  choice, guess, coin, outcome, points, big, doubled: false, prize: 0,
});

const card = (level: Level, day: string, rounds: Round[]): Card => ({ level, name: 'KAI', day, rounds });

const readRun = (reads: number, day: string): Card => {
  const choices: Gate[] = [0, 1, 2, 1, 0];
  const rounds = choices.map((choice, i) => {
    const guess = i < reads ? choice : choice === 2 ? 0 : (choice + 1) as Gate;
    return round(choice, guess, 2, guess === choice ? 'caught' : 'escaped', guess === choice ? 0 : 100);
  });
  return card('castle', day, rounds);
};

describe('scouting report numbers', () => {
  it('uses the right suffix for gate places and groups large scores', () => {
    expect([1, 2, 3, 4, 10, 11, 12, 13, 14, 20, 21, 22, 23, 111].map(ordinal)).toEqual([
      '1st', '2nd', '3rd', '4th', '10th', '11th', '12th', '13th', '14th', '20th', '21st', '22nd', '23rd', '111th',
    ]);
    expect(fmt(1_234_567)).toBe('1,234,567');
    expect(fmt(0)).toBe('0');
  });

  it('draws each chosen gate and marks catches, dodges, coins and missed walls', () => {
    const rounds = [
      round(0, 1, 1, 'escaped', 100),
      round(1, 0, 1, 'escaped', 200, true),
      round(2, 2, 0, 'caught'),
      round(0, 0, 2, 'dodged', 250),
      round(null, 1, 2, 'froze'),
      round(2, 1, 2, 'escaped', 100),
    ];
    const html = reportHtml({
      level: 'castle', name: 'KAI', points: 12_345, rounds, place: '3rd today',
      side: '<p class="note">A note from a friend.</p>', of: 2, index: 1,
    });

    expect(html).toContain('<article class="sheet eye">');
    expect(html).toContain('Scouting report on <b>KAI</b> in The Castle');
    expect(html).toContain('<p class="wide points num">12,345</p>');
    expect(html).toContain('<p class="points-label">points, 3rd today</p>');
    expect(html).toContain('<p class="note">A note from a friend.</p>');
    expect(html).toContain('It guessed your gate <b>2 of 5 times</b> and grabbed you 2 times. Blind guessing would get about 2.');
    expect(html).toContain('<span class="fill" style="width:40.0%">');
    expect(html).toContain('aria-label="The gate you chose at each of the 6 walls"');
    expect(html).toContain('<rect class="lane-0" x="122" y="8" width="966" height="40"/>');
    expect(html).toContain('<rect class="lane-1" x="122" y="65" width="966" height="40"/>');
    expect(html).toContain('<rect class="lane-2" x="122" y="122" width="966" height="40"/>');
    expect(html).toContain('<path class="route" d="M202.5 28L363.5 85L524.5 142L685.5 28L1007.5 142"/>');
    expect(html).toContain('<circle class="through" cx="202.5" cy="28" r="4.5"/>');
    expect(html).toContain('<circle class="coin" cx="363.5" cy="85" r="9"/>');
    expect(html).toContain('<path class="caught" d="M517.5 135l14 14m0-14l-14 14"/>');
    expect(html).toContain('<circle class="dodged" cx="685.5" cy="28" r="6.5"/>');
    expect(html).toContain('<circle class="froze" cx="846.5" cy="85" r="4"/>');
    expect(html).toContain('<circle class="coin" cx="1007.5" cy="142" r="7"/>');
    expect(html).toContain('class="key-froze">ran out of time</span>');
    expect(html).toContain('data-run="1" aria-pressed="true">This run</button>');
  });

  it('keeps the hand count and singular wording right when nobody or one person is caught', () => {
    const empty = reportHtml({
      level: 'storm', name: 'KAI', points: 0,
      rounds: Array.from({ length: 5 }, () => round(null, 0, 1, 'froze')),
    });
    expect(empty).toContain('<article class="sheet dizzy">');
    expect(empty).toContain('It guessed your gate <b>0 of 0 times</b> and grabbed you 5 times. Blind guessing would get about 0.');
    expect(empty).toContain('<span class="fill" style="width:0%">');
    expect(empty).toContain('class="key-froze">ran out of time</span>');

    const oneGrab = reportHtml({
      level: 'castle', name: 'KAI', points: 400,
      rounds: [
        round(0, 0, 2, 'caught'), round(1, 0, 2, 'escaped', 100), round(2, 0, 1, 'escaped', 100),
        round(1, 0, 2, 'escaped', 100), round(2, 0, 1, 'escaped', 100),
      ],
    });
    expect(oneGrab).toContain('and grabbed you 1 time.');
    expect(oneGrab).not.toContain('points, undefined');
    expect(oneGrab).not.toContain('class="key-froze"');
    expect(oneGrab).not.toContain('<nav class="views"');
  });
});

describe('the habits on a scouting report', () => {
  it('counts the gates that made a clear habit and marks only those choices', () => {
    const html = reportHtml({
      level: 'castle', name: 'KAI', points: 700,
      rounds: [
        round(0, 2, 2, 'escaped', 100), round(0, 2, 2, 'escaped', 100),
        round(0, 2, 2, 'escaped', 100), round(0, 2, 2, 'escaped', 100),
        round(0, 2, 2, 'escaped', 100), round(0, 2, 2, 'escaped', 100),
        round(0, 2, 2, 'escaped', 100), round(1, 2, 2, 'escaped', 100),
      ],
    });
    const row = html.match(/<li>\s*<p class="habit-text">You went left 7 of 8 times<\/p>[\s\S]*?<\/li>/)?.[0];
    expect(row).toBeDefined();
    expect(row).toContain('Luck alone would give about 3.');
    expect(row?.match(/<i class="hit"><\/i>/g)).toHaveLength(7);
    expect(row?.match(/<i><\/i>/g)).toHaveLength(1);
    expect(html).not.toContain('class="no-habit"');
  });

  it('keeps hand-countable chances as dots through sixty and uses a true share above it', () => {
    const sixty = [6, 6, 6, 6, 6, 6, 6, 6, 1, 1].map((left, i) => {
      const rounds = Array.from({ length: 6 }, (_, wall) => round(wall < left ? 0 : 1, 2, 2, 'escaped', 100));
      return card('castle', `2026-02-${String(i + 1).padStart(2, '0')}`, rounds);
    });
    const sixtyOne = [
      { length: 7, left: 7 }, { length: 7, left: 7 }, { length: 7, left: 7 }, { length: 7, left: 7 },
      { length: 7, left: 7 }, { length: 7, left: 7 }, { length: 7, left: 6 }, { length: 7, left: 2 }, { length: 5, left: 0 },
    ].map(({ length, left }, i) => {
      const rounds = Array.from({ length }, (_, wall) => round(wall < left ? 0 : 1, 2, 2, 'escaped', 100));
      return card('castle', `2026-03-${String(i + 1).padStart(2, '0')}`, rounds);
    });
    const sixtyHtml = allRunsHtml(sixty);
    const sixtyOneHtml = allRunsHtml(sixtyOne);
    const sixtyRow = sixtyHtml.match(/<li>\s*<p class="habit-text">You went left 50 of 60 times<\/p>[\s\S]*?<\/li>/)?.[0];
    const sixtyOneRow = sixtyOneHtml.match(/<li>\s*<p class="habit-text">You went left 50 of 61 times<\/p>[\s\S]*?<\/li>/)?.[0];

    expect(sixtyRow).toBeDefined();
    expect(sixtyRow?.match(/<i(?: class="hit")?><\/i>/g)).toHaveLength(60);
    expect(sixtyRow).not.toContain('class="share"');
    expect(sixtyOneRow).toContain('<b class="share" style="--hits:82.0%"></b>');
  });
});

describe('scout reading rates', () => {
  it('shows the right look at exactly forty-five and thirty-four percent', () => {
    const atFortyFive = allRunsHtml([3, 2, 2, 2].map((reads, i) => readRun(reads, `2026-04-0${i + 1}`)));
    expect(atFortyFive).toContain('<article class="sheet happy">');
    expect(atFortyFive).toContain('It guessed your gate <b>9 of 20 times</b>');
    expect(atFortyFive).toContain('style="width:45.0%"');

    const atThirtyFour = allRunsHtml([2, 2, 2, 2, 2, 2, 2, 1, 1, 1].map((reads, i) =>
      readRun(reads, `2026-05-${String(i + 1).padStart(2, '0')}`)));
    expect(atThirtyFour).toContain('<article class="sheet dizzy">');
    expect(atThirtyFour).toContain('It guessed your gate <b>17 of 50 times</b>');
    expect(atThirtyFour).toContain('style="width:34.0%"');
  });
});

describe('all the runs on a scouting report', () => {
  it('keeps each game’s best, newest-first records and the chosen run together', () => {
    const pointsRun = (values: number[]) => values.map((points) =>
      points ? round(0, 1, 2, 'escaped', points) : round(0, 0, 2, 'caught'));
    const cards = [
      card('storm', '2026-01-04', pointsRun([100, 100, 100, 100, 100])),
      card('castle', '2026-01-03', pointsRun([100, 100, 0, 0, 0])),
      card('heist', '2026-01-02', pointsRun([100, 100, 100, 0, 0])),
      card('castle', '2026-01-01', pointsRun([100, 100, 100, 100, 0])),
    ];
    const html = allRunsHtml(cards, '<p class="note">Friend’s note</p>');
    const bests = html.match(/<ul class="bests">([\s\S]*?)<\/ul>/)?.[1];
    expect(bests).toBe(
      '<li><span>The Castle</span> <b class="num">400</b></li>' +
      '<li><span>The Heist</span> <b class="num">300</b></li>' +
      '<li><span>The Storm</span> <b class="num">500</b></li>',
    );
    expect(html).toContain('Scouting report on <b>KAI</b>, all 4 runs');
    expect(html).toContain('<b>The Storm</b> <b class="num">500</b><span>Unreadable: read 0 of 5</span><span>January 4</span>');
    expect(html).toContain('<b>The Castle</b> <b class="num">200</b><span>Open book: read 3 of 5</span><span>January 3</span>');
    expect(html).toContain('<b>The Heist</b> <b class="num">300</b><span>Readable: read 2 of 5</span><span>January 2</span>');
    expect(html).toContain('<b class="num">400</b><span>Unreadable: read 1 of 5</span><span>January 1</span>');
    expect(html).toContain('<p class="note">Friend’s note</p>');
    expect(html).toContain('data-run="all" aria-pressed="true">All 4 runs</button>');
    expect(html).toContain('data-run="0" aria-pressed="false">Latest run</button>');

    const defaultRun = reportHtml({ level: 'castle', name: 'KAI', points: 100, rounds: cards[0]!.rounds, of: 2 });
    expect(defaultRun).toContain('data-run="0" aria-pressed="true">Latest run</button>');
    expect(defaultRun).not.toContain('data-run="all" aria-pressed="true"');
  });
});
