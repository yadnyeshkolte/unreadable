import { describe, expect, it, vi } from 'vitest';
import { BOTS, playTimed, type TimedHands } from '../src/engine/bots.ts';
import { SIMULATION } from '../src/engine/config.ts';
import { makeRng } from '../src/engine/rng.ts';
import { LEVEL_IDS } from '../src/engine/types.ts';
import { proofOf, replayProof } from '../src/online/proof.ts';
import { champion, Conflict, memoryStore, scores } from '../src/online/server.ts';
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
  it('keeps the first visitor ahead when scores tie', () => {
    const first = addScore(emptyWorld('2026-12-27'), 'castle', 1, 'KAI', 500, 'first')!;
    const next = addScore(first.world, 'castle', 2, 'MIA', 500, 'second')!;

    expect(next.world.today.castle).toEqual([
      { name: 'KAI', points: 500 },
      { name: 'MIA', points: 500 },
    ]);
    expect(next.world.rev).toBe(2);
  });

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

  it('keeps the scores of today while the day is the same', () => {
    const first = addScore(emptyWorld('2026-12-27'), 'castle', 1, 'KAI', 500, 'first')!;

    expect(onDay(first.world, '2026-12-27').today.castle).toEqual([{ name: 'KAI', points: 500 }]);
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

  it('does not let a reader change the server store through its answer', async () => {
    const store = memoryStore(), run = timed(12, 'castle');
    expect(run.points).toBeGreaterThan(0);
    expect((await scores(post({ proof: proofOf(run, 12), name: 'KAI' }, { 'x-real-ip': 'fixed' }), store, NOW)).status).toBe(200);

    const answer = await store.load();
    answer.world!.today.castle[0]!.points = 1;
    answer.world!.champions.castle!.name = 'BAD';

    const again = await store.load();
    expect(again.world!.today.castle[0]).toEqual({ name: 'KAI', points: run.points });
    expect(again.world!.champions.castle!.name).toBe('KAI');
  });

  it('loses nobody when many people save at once', async () => {
    const store = memoryStore(), runs = Array.from({ length: 30 }, (_, i) => [i + 100, timed(i + 100, 'castle')] as const).filter(([, r]) => r.points).slice(0, 4);
    const all = await Promise.all(runs.map(([seed, run]) => scores(post({ proof: proofOf(run, seed), name: 'ABC' }), store, NOW)));
    expect(all.map((r) => r.status)).toEqual(runs.map(() => 200));
    expect(store.world!.today.castle).toHaveLength(runs.length);
  });

  it('limits each visitor to twenty tries a minute for scores and claims', async () => {
    const store = memoryStore();
    for (const [submit, ip] of [[scores, '198.51.100.41'], [champion, '198.51.100.42']] as const) {
      const attempt = (now: number, from: string = ip) => submit(post({}, { 'x-real-ip': from }), store, now);
      for (let i = 0; i < 20; i++) expect((await attempt(NOW)).status).toBe(400);
      expect((await attempt(NOW)).status).toBe(429);
      expect((await attempt(NOW, '198.51.100.43')).status).toBe(400);
      expect((await attempt(NOW + 60_000)).status).toBe(429);
      expect((await attempt(NOW + 60_001)).status).toBe(400);
    }
  });

  it('gives up after four saves collide', async () => {
    vi.useFakeTimers();
    try {
      const store = memoryStore(), last = new Conflict();
      store.save = vi.fn(store.save)
        .mockRejectedValueOnce(new Conflict())
        .mockRejectedValueOnce(new Conflict())
        .mockRejectedValueOnce(new Conflict())
        .mockRejectedValueOnce(last);
      const run = timed(12, 'castle');
      const result = scores(post({ proof: proofOf(run, 12), name: 'KAI' }), store, NOW);
      await Promise.all([expect(result).rejects.toBe(last), vi.runAllTimersAsync()]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('turns away the wrong methods and is silent without a store', async () => {
    const store = memoryStore();
    expect((await scores(new Request('http://x/api/scores', { method: 'PUT' }), store, NOW)).status).toBe(405);
    expect((await champion(new Request('http://x/api/champion'), store, NOW)).status).toBe(405);
    expect((await scores(post({}), null, NOW)).status).toBe(204);
    expect((await champion(post({}), null, NOW)).status).toBe(204);
  });

  it('turns away a run without proof', async () => {
    expect((await scores(post({ proof: null, name: 'KAI' }), memoryStore(), NOW)).status).toBe(400);
  });

  it('leaves scores of zero off the board', () => {
    expect(addScore(emptyWorld('2026-12-27'), 'castle', 1, 'KAI', 0, 'key')).toBeNull();
  });

  it('tells a bad claim apart from a claim on a missing record', async () => {
    const store = memoryStore();
    const ask = (extra: object) => champion(post({ level: 'castle', key: 'guess', handle: 'KAI', ...extra }), store, NOW);
    expect((await ask({})).status).toBe(409);
    expect((await ask({ level: 'park' })).status).toBe(400);
    expect((await ask({ key: 1 })).status).toBe(400);
  });

  it('accepts a message of 6000 characters but turns away one more', async () => {
    const store = memoryStore(), run = timed(12, 'castle');
    const body = JSON.stringify({ proof: proofOf(run, 12), name: 'KAI' }).padEnd(6000);
    const send = (text: string) => scores(new Request('http://x/api/scores', {
      method: 'POST', body: text, headers: { 'content-type': 'application/json' },
    }), store, NOW);
    expect((await send(body + ' ')).status).toBe(400);
    expect((await send(body)).status).toBe(200);
  });

  it('replaces a bad key with one the champion can use', async () => {
    const store = memoryStore(), run = timed(12, 'castle');
    const saved = await (await scores(post({ proof: proofOf(run, 12), name: 'KAI', key: 'bad' }), store, NOW)).json();
    const ask = (key: string) => champion(post({ level: 'castle', key, network: 'x', handle: 'KAI' }), store, NOW);
    expect((await ask('bad')).status).toBe(409);
    const claimed = await ask(saved.key);
    expect(claimed.status).toBe(200);
    const named = await claimed.json();
    expect(named.world.rev).toBeGreaterThan(saved.world.rev);
    expect(named.world.champions.castle.handle).toBe('KAI');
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
