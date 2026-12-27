import { describe, expect, it } from 'vitest';
import { BOTS, playTimed, type TimedHands } from '../src/engine/bots.ts';
import { SIMULATION } from '../src/engine/config.ts';
import { makeRng } from '../src/engine/rng.ts';
import { LEVEL_IDS } from '../src/engine/types.ts';
import { proofOf, replayProof } from '../src/online/proof.ts';
import { champion, memoryStore, scores } from '../src/online/server.ts';
import { addScore, cleanHandle, emptyWorld, onDay, SHOWN } from '../src/online/world.ts';

const bot = Object.values(BOTS)[0]!;
const timed = (seed: number, level = LEVEL_IDS[seed % 3]!, hands: TimedHands = SIMULATION.quick) => playTimed(bot, hands, seed, makeRng(seed + 1), level);
const post = (body: unknown, headers: Record<string, string> = {}) => new Request('http://x/api/scores', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-real-ip': String(Math.random()), ...headers } });
const NOW = Date.UTC(2026, 11, 27, 12);

describe('a run played again by the server', () => {
  it('gives the same points for every honest run, however good or slow the hands', () => {
    for (let seed = 1; seed <= 600; seed++) {
      const run = timed(seed, LEVEL_IDS[seed % 3]!, [SIMULATION.quick, SIMULATION.usual, SIMULATION.slow][seed % 3]!);
      if (!run.points) continue;
      const again = replayProof(JSON.parse(JSON.stringify(proofOf(run, seed))));
      expect(again, `seed ${seed}`).not.toBeNull();
      expect(again!.points).toBe(run.points);
    }
  });

  it('turns away what cannot have happened', () => {
    const run = timed(9, 'castle'), good = proofOf(run, 9);
    expect(replayProof(good)).not.toBeNull();
    const dodge = good.walls.findIndex(Array.isArray), [gate] = good.walls[dodge] as [0 | 1 | 2, number];
    const swap = (at: number, wall: unknown) => ({ ...good, walls: good.walls.map((w, i) => (i === at ? wall : w)) });
    for (const [why, bad] of Object.entries({
      'faster than a person': swap(dodge, [gate, 120]),
      'after the hand closed': swap(dodge, [gate, 5000]),
      'not a number': swap(dodge, [gate, 'fast']),
      'a gate that does not exist': swap(0, 3),
      'double points from the start': { ...good, doubleFrom: 0 },
      'another game': { ...good, level: 'park' },
      'no walls': { ...good, walls: [] },
      nothing: null,
      text: 'hello',
    })) expect(replayProof(bad), why).toBeNull();
    // Dodging a hand that never came.
    const free = run.rounds.findIndex((r) => r.outcome === 'escaped');
    expect(replayProof(swap(free, [run.rounds[free]!.choice, 400]))).toBeNull();
  });

  it('does not let a run last longer than the clock', () => {
    // All 110 walls, always at the gate the scout does not guess, would take 32 seconds of pictures alone. With 45 dodges it is over a minute.
    const run = timed(9, 'castle'), good = proofOf(run, 9);
    const long = { ...good, walls: Array.from({ length: 110 }, () => null), doubleFrom: 110 };
    expect(replayProof(long)).toBeNull();
  });
});

describe('the world board', () => {
  it('keeps the ten best of a day, and a champion for longer', () => {
    let world = emptyWorld('2026-12-27');
    for (let i = 1; i <= 14; i++) world = addScore(world, 'heist', i, 'KAI', i * 100, `k${i}`)?.world ?? world;
    expect(world.today.heist).toHaveLength(SHOWN);
    expect(world.today.heist[0]!.points).toBe(1400);
    expect(world.champions.heist).toMatchObject({ name: 'KAI', points: 1400 });
    expect(world.champions.castle).toBeNull();
    expect(addScore(world, 'heist', 99, 'LOW', 100, 'k'), 'a score below the ten best was stored').toBeNull();
    expect(addScore(world, 'heist', 14, 'KAI', 1400, 'k'), 'the same run counted twice').toBeNull();
    expect(addScore(world, 'heist', 98, 'TIE', 1400, 'k')!.champion, 'an equal score took the title').toBe(false);
    const next = onDay(world, '2026-12-28');
    expect(next.today.heist).toEqual([]);
    expect(next.champions.heist!.points).toBe(1400);
    const today = addScore(next, 'heist', 1, 'NEW', 500, 'k')!.world;
    expect(onDay(today, '2026-12-27').today.heist, 'a slow request from yesterday emptied the new day').toHaveLength(1);
    expect(addScore(today, 'castle', 1, 'KAI', 500, 'k'), 'a run in one game shut out a run in another').not.toBeNull();
  });

  it('accepts usernames and nothing else', () => {
    expect(cleanHandle('instagram', ' @kai.plays_1 ')).toBe('kai.plays_1');
    expect(cleanHandle('x', '@kai_1')).toBe('kai_1');
    for (const bad of ['', '@', 'https://evil.example', 'a b', '<b>', '.kai', 'kai.', 'k..i', 'a'.repeat(31), 'kai/../x', 'кай']) expect(cleanHandle('instagram', bad), bad).toBeNull();
    for (const bad of ['kai.plays', 'a'.repeat(16), 'kai-1']) expect(cleanHandle('x', bad), bad).toBeNull();
    expect(cleanHandle('tiktok', 'kai')).toBeNull();
  });

  it('takes a run, crowns a champion, and gives only that browser the right to add an account', async () => {
    const store = memoryStore(), run = timed(9, 'storm').points ? timed(9, 'storm') : timed(12, 'castle'), seed = run.level === 'storm' ? 9 : 12, { level } = run;
    const first = await (await scores(post({ proof: proofOf(run, seed), name: 'kai' }), store, NOW)).json();
    expect(first.points).toBe(run.points);
    expect(first.world.champions[level]).toEqual({ name: 'KAI', points: run.points, day: '2026-12-27' });
    expect(first.key).toBeTypeOf('string');
    const ask = (extra: object) => champion(post({ level, network: 'x', handle: '@kai_1', ...extra }), store, NOW);
    expect((await ask({ key: 'guess' })).status).toBe(409);
    expect((await ask({ key: first.key, handle: 'https://evil.example' })).status).toBe(400);
    expect((await (await ask({ key: first.key })).json()).world.champions[level]).toMatchObject({ network: 'x', handle: 'kai_1' });
    // What everybody can read holds neither the key nor its mark, and no run that could be sent again.
    const shown = await (await scores(new Request('http://x/api/scores'), store, NOW)).text();
    expect(shown).toContain('kai_1');
    expect(Object.keys(JSON.parse(shown)).sort()).toEqual(['champions', 'day', 'rev', 'today']);
    expect((await (await ask({ key: first.key, handle: null })).json()).world.champions[level].handle).toBeUndefined();
  });

  it('gives a champion the record back when the first answer got lost, and nobody else', async () => {
    const store = memoryStore(), run = timed(12, 'castle'), sent = { proof: proofOf(run, 12), name: 'KAI', key: 'a'.repeat(24) };
    await scores(post(sent), store, NOW);
    const again = await (await scores(post(sent), store, NOW)).json();
    expect(again.key).toBe(sent.key);
    expect(again.world.today.castle, 'the run counted twice').toHaveLength(1);
    const thief = await (await scores(post({ ...sent, key: 'b'.repeat(24) }), store, NOW)).json();
    expect(thief.key).toBeUndefined();
    expect((await champion(post({ level: 'castle', network: 'x', handle: 'thief', key: 'b'.repeat(24) }), store, NOW)).status).toBe(409);
  });

  it('loses nobody when many people save at once', async () => {
    const store = memoryStore(), runs = Array.from({ length: 30 }, (_, i) => [i + 100, timed(i + 100, 'castle')] as const).filter(([, r]) => r.points).slice(0, 4);
    const all = await Promise.all(runs.map(([seed, run]) => scores(post({ proof: proofOf(run, seed), name: 'ABC' }), store, NOW)));
    expect(all.map((r) => r.status)).toEqual(runs.map(() => 200));
    expect(store.world!.today.castle).toHaveLength(runs.length);
  });

  it('turns away other sites, floods and nonsense, and is silent without a store', async () => {
    const store = memoryStore(), run = timed(12, 'castle'), good = { proof: proofOf(run, 12), name: 'KAI' };
    expect((await scores(post(good, { 'sec-fetch-site': 'cross-site' }), store, NOW)).status).toBe(400);
    expect((await scores(post(good, { 'content-type': 'text/plain' }), store, NOW)).status).toBe(400);
    expect((await scores(post({ ...good, extra: 'x'.repeat(7000) }), store, NOW)).status).toBe(400);
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await scores(post({}, { 'x-real-ip': '1.2.3.4' }), store, NOW)).status;
    expect(last).toBe(429);
    expect((await scores(new Request('http://x/api/scores'), null, NOW)).status).toBe(204);
  });
});
