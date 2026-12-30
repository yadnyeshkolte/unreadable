import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOTS, playBot } from '../src/engine/bots.ts';
import { makeRng } from '../src/engine/rng.ts';
import { gameBest } from '../src/shared/gameBest.ts';
import { WorldBoard } from '../src/online/client.ts';
import { emptyWorld, visible, worldDay } from '../src/online/world.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function startOnline() {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 27, 12) });
  vi.stubGlobal('navigator', { onLine: true });
}

describe('world board refresh', () => {
  it('shows the wait for the first answer and clears it when the player goes offline', async () => {
    startOnline();
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 503 }));
    vi.stubGlobal('fetch', fetcher);
    const waits: boolean[] = [];
    const board = new WorldBoard(true, () => waits.push(board.waiting));
    expect(board.waiting).toBe(false);
    board.load();
    expect(waits).toEqual([true]);

    vi.stubGlobal('navigator', { onLine: false });
    board.load();
    expect(waits).toEqual([true, false]);
    await vi.advanceTimersByTimeAsync(0);
  });

  it('tells the screen when the first board arrives', async () => {
    startOnline();
    const world = visible(emptyWorld('2026-12-27'));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(world)));
    const changed = vi.fn(), board = new WorldBoard(true, changed);

    board.load();
    await vi.advanceTimersByTimeAsync(0);

    expect(board.now).toEqual(world);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('does not ask for the board while offline or when switched off', () => {
    startOnline();
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    new WorldBoard(false, vi.fn()).load();
    vi.stubGlobal('navigator', { onLine: false });
    new WorldBoard(true, vi.fn()).load();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it.each([503, 200])('waits twenty seconds after a %i response with no usable board', async (status) => {
    startOnline();
    const world = visible(emptyWorld('2026-12-27'));
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(status === 503 ? world : { ...world, today: null }, { status }))
      .mockResolvedValueOnce(Response.json(world));
    vi.stubGlobal('fetch', fetcher);
    const board = new WorldBoard(true, vi.fn());

    board.load();
    await vi.advanceTimersByTimeAsync(0);
    expect(board.waiting).toBe(false);
    expect(board.now).toBeNull();
    await vi.advanceTimersByTimeAsync(19_999);
    board.load();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    board.load();
    await vi.advanceTimersByTimeAsync(0);
    expect(board.now).toEqual(world);
  });

  it('waits five minutes before refreshing a good board', async () => {
    startOnline();
    const world = visible(emptyWorld('2026-12-27'));
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(world)).mockResolvedValueOnce(Response.json({ ...world, rev: 1 }));
    vi.stubGlobal('fetch', fetcher);
    const board = new WorldBoard(true, vi.fn());

    board.load();
    board.load();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(0);
    expect(board.now).toEqual(world);
    await vi.advanceTimersByTimeAsync(299_999);
    board.load();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    board.load();
    await vi.advanceTimersByTimeAsync(0);
    expect(board.now?.rev).toBe(1);
  });

  it('keeps the newer board when an older answer arrives late', async () => {
    startOnline();
    const older = visible(emptyWorld('2026-12-27')), newer = visible(emptyWorld('2026-12-27'));
    older.rev = 4;
    older.today.castle = [{ name: 'OLD', points: 100 }];
    newer.rev = 5;
    newer.today.castle = [{ name: 'NEW', points: 200 }];
    let finishOld!: (response: Response) => void;
    const fetcher = vi.fn()
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { finishOld = resolve; }))
      .mockResolvedValueOnce(Response.json({ world: newer }));
    vi.stubGlobal('fetch', fetcher);
    const board = new WorldBoard(true, vi.fn());

    board.load();
    expect(await board.claim('castle', 'account-key', 'x', 'new')).toBe(true);
    expect(board.now).toEqual(newer);

    finishOld(Response.json(older));
    await vi.advanceTimersByTimeAsync(0);
    expect(board.now).toEqual(newer);
  });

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