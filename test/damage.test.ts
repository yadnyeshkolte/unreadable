import assert from 'node:assert/strict';
import { describe, expect, it, vi } from 'vitest';
import { GAME } from '../src/engine/config.ts';
import { makeRng } from '../src/engine/rng.ts';
import { LEVEL_IDS } from '../src/engine/types.ts';
import { replayProof } from '../src/online/proof.ts';
import { memoryStore, scores } from '../src/online/server.ts';
import { readChallenge } from '../src/shared/challenge.ts';
import { decodeCard, encodeCard } from '../src/shared/codec.ts';
import { Player } from '../src/shared/player.ts';

const card = '2KAI20261230AEAB';
const older = '2KAI20261229AE';

describe('damaged links and saved runs', () => {
  it('turns away broken links and keeps every wall of a run it can read', () => {
    expect(readChallenge(`#${card}.${older}`)).toEqual({ level: 'castle', name: 'KAI', points: 300, card });
    expect(decodeCard(card)?.rounds).toMatchObject([{ choice: 0, points: 200 }, { choice: 1, points: 100 }]);
    for (const bad of ['', '2', 'not a run', card.slice(0, -1), '2KAI20260230AE', card + 'A'.repeat(30_000)]) {
      expect(decodeCard(bad)).toBeNull();
      expect(readChallenge(`#${bad}.${older}`)).toBeNull();
    }

    const rng = makeRng(0x5eed1234);
    const text = card + 'AEAB'.repeat(8);
    for (let i = 0; i < 375; i++) {
      const at = Math.floor(rng() * text.length);
      const other = Math.floor(rng() * text.length);
      const swapped = [...text];
      [swapped[at], swapped[other]] = [swapped[other]!, swapped[at]!];
      const letter = String.fromCharCode(65 + Math.floor(rng() * 26));
      for (const changed of [
        text.slice(0, at) + letter + text.slice(at + 1),
        text.slice(0, at),
        text.slice(0, at + 1) + text.slice(at),
        swapped.join(''),
      ]) {
        const decoded = decodeCard(changed);
        if (decoded) assert.equal(encodeCard(decoded), changed);
      }
    }
  });

  it('keeps good runs among damaged ones and can still save the next run', () => {
    const broken = Array.from({ length: 1300 }, (_, i) => `${card}${String(i).padStart(5, '0')}`);
    const data: Record<string, string> = {
      'unreadable.player.name': 'KAI',
      'unreadable.player.runs.KAI': JSON.stringify([null, 7, {}, card, ...broken, older, '{oops']),
      'unreadable.player.best.KAI': '{broken',
      'unreadable.player.crowns.KAI': JSON.stringify({ castle: null, storm: { key: 3, points: 'many' } }),
    };
    const storage = {
      getItem: (key: string) => data[key] ?? null,
      setItem(key: string, value: string) { data[key] = value; },
      length: 0, key: () => null, removeItem() {},
    };
    const player = new Player(storage, '', false);
    expect(player.runs).toEqual([card, older]);
    expect(player.best('castle')).toBe(0);
    expect(player.crowns).toEqual({});
    const next = '3hKAI20261230AB';
    player.keep(next);
    expect(new Player(storage, '', false).runs).toEqual([next, card, older]);
  });
});

const good = { level: 'castle', seed: 1, walls: [0, 1, 2], doubleFrom: 3 };

function damagedProof(i: number) {
  const run = { ...good, level: LEVEL_IDS[i % LEVEL_IDS.length], seed: i };
  switch (i % 10) {
    case 0: return { ...run, seed: -1 - i };
    case 1: return { ...run, seed: 2 ** 32 + i };
    case 2: return { ...run, seed: i + 0.5 };
    case 3: return { ...run, level: 'other' };
    case 4: return { ...run, doubleFrom: -1 };
    case 5: return { ...run, doubleFrom: 4 };
    case 6: return { ...run, walls: [3, 1, 2] };
    case 7: return { ...run, walls: [[0, 'fast'], 1, 2] };
    case 8: return { ...run, walls: [[0, 1], 1, 2] };
    default: return { ...run, walls: Array(GAME.rounds + 1).fill(0) };
  }
}

describe('the world board', () => {
  it('turns away runs with impossible choices, times or game details', () => {
    expect(replayProof(good)?.points).toBeGreaterThan(0);
    for (const raw of [null, true, false, 0, -1, 1e100, '', 'x'.repeat(8000), [], {}]) {
      expect(replayProof(raw)).toBeNull();
    }
    for (let i = 0; i < 1500; i++) assert.equal(replayProof(damagedProof(i)), null, `run ${i}`);
  });

  it('leaves the board alone when it turns away a score', async () => {
    const store = memoryStore();
    async function post(payload: unknown, i: number) {
      const request = new Request('http://game.test/api/scores', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-real-ip': `damage-${i}` },
        body: JSON.stringify(payload),
      });
      return scores(request, store, Date.UTC(2026, 11, 30));
    }
    expect((await post({ proof: good, name: 'KAI' }, -1)).status).toBe(200);
    const before = structuredClone(store.world);
    const save = vi.spyOn(store, 'save');
    for (let i = 0; i < 1000; i++) {
      const payload = i % 11 === 0 ? { proof: good, name: ['K', 'A', 'I'] } : { proof: damagedProof(i), name: 'KAI' };
      const response = await post(payload, i);
      assert.equal(response.status, 400, `message ${i}`);
    }
    expect(save).not.toHaveBeenCalled();
    expect(store.world).toEqual(before);
  });
});
