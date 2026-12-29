import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOTS, playBot } from '../src/engine/bots.ts';
import { makeRng } from '../src/engine/rng.ts';
import { gameBest } from '../src/shared/gameBest.ts';
import { WorldBoard } from '../src/online/client.ts';
import { emptyWorld, worldDay } from '../src/online/world.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('world board refresh', () => {
  it('keeps an answered record visible during a refresh and after that refresh fails', async () => {
    let time = 0;
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('performance', { now: () => time });

    const world = emptyWorld(worldDay(Date.now()));
    world.champions.castle = { name: 'ACE', points: 48_000, day: world.day };
    let failRefresh!: (response: Response) => void;
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(world), { status: 200 }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { failRefresh = resolve; }));
    vi.stubGlobal('fetch', fetcher);

    const changed = vi.fn();
    const board = new WorldBoard(true, changed);
    board.load();
    await vi.waitFor(() => expect(board.now?.champions.castle?.name).toBe('ACE'));
    expect(gameBest(null, null, board.now?.champions.castle, board.waiting))
      .toEqual({ kind: 'record', text: 'ACE 48,000' });

    time += 5 * 60_000;
    board.load();
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    const waitingDuringRefresh = board.waiting;
    const bestDuringRefresh = gameBest(null, null, board.now?.champions.castle, board.waiting);

    const changesBeforeFailure = changed.mock.calls.length;
    failRefresh(new Response('', { status: 503 }));
    await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(changesBeforeFailure + 1));
    const bestAfterFailure = gameBest(null, null, board.now?.champions.castle, board.waiting);
    expect({ waitingDuringRefresh, bestDuringRefresh, bestAfterFailure }).toEqual({
      waitingDuringRefresh: false,
      bestDuringRefresh: { kind: 'record', text: 'ACE 48,000' },
      bestAfterFailure: { kind: 'record', text: 'ACE 48,000' },
    });
  });
});

describe('world board sending', () => {
  it('sends a signed run before the first board has been read and takes the answer', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const world = emptyWorld(worldDay(Date.now()));
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ world, key: 'account-key' }), { status: 200 }));
    vi.stubGlobal('fetch', fetcher);
    const board = new WorldBoard(true, vi.fn());
    const run = playBot(Object.values(BOTS)[0]!, 9, makeRng(10));
    expect(run.points).toBeGreaterThan(0);
    expect(board.now).toBeNull();

    const result = await board.send(run, 9, 'KAI');

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0]![0]).toBe('/api/scores');
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toMatchObject({ name: 'KAI', proof: { level: run.level, seed: 9 } });
    expect(result).toEqual({ key: 'account-key', points: run.points });
    expect(board.now).toEqual(world);
  });

  it('does not send a run with no points', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const board = new WorldBoard(true, vi.fn());
    const run = playBot(Object.values(BOTS)[0]!, 9, makeRng(10));
    run.points = 0;

    expect(await board.send(run, 9, 'KAI')).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('does not send while offline, and exposes whether sending is switched on', async () => {
    const world = emptyWorld(worldDay(Date.now()));
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(world), { status: 200 }));
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('navigator', { onLine: true });
    const enabled = new WorldBoard(true, vi.fn());
    enabled.load();
    await vi.waitFor(() => expect(enabled.now).toEqual(world));
    const callsBeforeSending = fetcher.mock.calls.length;

    vi.stubGlobal('navigator', { onLine: false });
    const run = playBot(Object.values(BOTS)[0]!, 9, makeRng(10));
    expect(await enabled.send(run, 9, 'KAI')).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(callsBeforeSending);
    expect(enabled.enabled).toBe(true);
    expect(new WorldBoard(false, vi.fn()).enabled).toBe(false);
  });

  it('keeps an answered empty board distinct from a missing board', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    const world = emptyWorld(worldDay(Date.now()));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(world), { status: 200 })));
    const board = new WorldBoard(true, vi.fn());

    board.load();

    await vi.waitFor(() => expect(board.now).toEqual(world));
    expect(gameBest(null, null, board.now?.champions.castle, board.waiting))
      .toEqual({ kind: 'first', text: 'Be the first' });
  });
});