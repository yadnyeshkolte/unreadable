import { afterEach, describe, expect, it, vi } from 'vitest';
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