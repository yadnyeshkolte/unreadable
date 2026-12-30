import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input, type Press } from '../src/game/input.ts';

type PadState = { index: number; buttons?: number[]; axes?: number[] };

function pad({ index, buttons = [], axes = [] }: PadState): Gamepad {
  return {
    index,
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: buttons.includes(i) })) as GamepadButton[],
    axes,
  } as unknown as Gamepad;
}

describe('gamepad input', () => {
  let pads: (Gamepad | null)[];
  let presses: Press[];
  let input: Input;
  let now: number;

  beforeEach(() => {
    pads = [];
    presses = [];
    now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('window', { addEventListener: vi.fn() });
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    input = new Input((press) => presses.push(press));
  });

  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('chooses only the stronger axis on a diagonal and emits a held direction once', () => {
    pads = [pad({ index: 0, axes: [-0.8, -0.9] })];

    input.poll();
    input.poll();

    expect(presses).toEqual(['up']);
  });

  it('hands off to a still-held direction only after the first direction is released', () => {
    pads = [pad({ index: 0, axes: [-0.9, 0] })];
    input.poll();
    now = 16;
    pads = [pad({ index: 0, axes: [-0.9, -0.8] })];
    input.poll();
    expect(presses).toEqual(['left']);
    now = 32;
    pads = [pad({ index: 0, axes: [0, -0.8] })];
    input.poll();
    now = 91;
    input.poll();
    expect(presses).toEqual(['left']);
    now = 92;
    input.poll();

    expect(presses).toEqual(['left', 'up']);
  });

  it('accepts a new direction immediately after the stick returns to the middle', () => {
    pads = [pad({ index: 0, axes: [-0.9, 0] })];
    input.poll();
    pads = [pad({ index: 0 })];
    input.poll();
    pads = [pad({ index: 0, axes: [0, -0.9] })];
    input.poll();

    expect(presses).toEqual(['left', 'up']);
  });

  it('chooses only one of two d-pad directions pressed in the same frame', () => {
    pads = [pad({ index: 0, buttons: [14, 12] })];

    input.poll();

    expect(presses).toHaveLength(1);
  });

  it('hands off to the other d-pad direction after the first button is released', () => {
    pads = [pad({ index: 0, buttons: [14, 12] })];
    input.poll();
    pads = [pad({ index: 0, buttons: [12] })];
    input.poll();
    now = 59;
    input.poll();
    expect(presses).toEqual(['left']);
    now = 60;
    input.poll();

    expect(presses).toEqual(['left', 'up']);
  });

  it('does not count the other direction as the diagonal stick is released', () => {
    pads = [pad({ index: 0, axes: [-0.9, -0.8] })];
    input.poll();
    now = 16;
    pads = [pad({ index: 0, axes: [-0.55, -0.7] })];
    input.poll();
    now = 100;
    pads = [pad({ index: 0 })];
    input.poll();

    expect(presses).toEqual(['left']);
  });

  it('does not count the other button as the diagonal d-pad is released', () => {
    pads = [pad({ index: 0, buttons: [14, 12] })];
    input.poll();
    now = 16;
    pads = [pad({ index: 0, buttons: [12] })];
    input.poll();
    now = 100;
    pads = [pad({ index: 0 })];
    input.poll();

    expect(presses).toEqual(['left']);
  });

  it('counts a deliberate roll once after the held direction stays alone for 60 ms', () => {
    pads = [pad({ index: 0, axes: [-0.9, -0.8] })];
    input.poll();
    now = 16;
    pads = [pad({ index: 0, axes: [0, -0.8] })];
    input.poll();
    now = 75;
    input.poll();
    expect(presses).toEqual(['left']);
    now = 76;
    input.poll();
    input.poll();

    expect(presses).toEqual(['left', 'up']);
  });

  it('counts a direction that starts in the same frame the first one releases', () => {
    pads = [pad({ index: 0, buttons: [14] })];
    input.poll();
    now = 16;
    pads = [pad({ index: 0, buttons: [12] })];
    input.poll();

    expect(presses).toEqual(['left', 'up']);
  });

  it('keeps directions from separate pads independent', () => {
    pads = [pad({ index: 0, buttons: [14] }), pad({ index: 1, buttons: [15] })];

    input.poll();

    expect(presses).toEqual(['left', 'right']);
  });

  it('keeps back independent from directional presses and emits it once while held', () => {
    pads = [pad({ index: 0, buttons: [8, 14] })];
    input.poll();
    input.poll();

    expect(presses).toEqual(['left', 'back']);
  });

  it('goes on without a pad while the browser denies access, and hears it once that is over', () => {
    let denied = true;
    vi.stubGlobal('navigator', { getGamepads: () => { if (denied) throw new DOMException('Denied', 'SecurityError'); return pads; } });
    pads = [pad({ index: 0, buttons: [14] })];

    expect(() => input.poll()).not.toThrow();
    expect(presses).toEqual([]);
    denied = false;
    input.poll();

    expect(presses).toEqual(['left']);
  });
});
