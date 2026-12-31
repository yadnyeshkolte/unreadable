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
  let taps: boolean[];
  let input: Input;
  let now: number;

  beforeEach(() => {
    pads = [];
    presses = [];
    taps = [];
    now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('window', { addEventListener: vi.fn() });
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    input = new Input((press, _at, tapped) => { presses.push(press); taps.push(tapped); });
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
    expect(taps).toEqual([false, false]);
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
    now = 32;
    pads = [pad({ index: 0, axes: [-0.9, -0.8] })];
    input.poll();
    now = 75;
    pads = [pad({ index: 0, axes: [0, -0.8] })];
    input.poll();
    now = 76;
    input.poll();
    now = 100;
    pads = [pad({ index: 0 })];
    input.poll();

    expect(presses).toEqual(['left']);

    presses.length = 0;
    input = new Input((press) => presses.push(press));
    now = 0;
    pads = [pad({ index: 0, axes: [-0.9, -0.8] })];
    input.poll();
    now = 16;
    pads = [pad({ index: 0, axes: [0, -0.8] })];
    input.poll();
    now = 32;
    pads = [pad({ index: 0, axes: [0.9, -0.8] })];
    input.poll();
    now = 75;
    pads = [pad({ index: 0, axes: [0, -0.8] })];
    input.poll();
    now = 76;
    input.poll();

    expect(presses).toEqual(['left', 'right']);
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
    now = 136;
    input.poll();

    expect(presses).toEqual(['left', 'up']);
    expect(taps).toEqual([false, false]);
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
    pads = [pad({ index: 0, buttons: [14] }), pad({ index: 1, buttons: [15] }), pad({ index: 2, buttons: [13] })];

    input.poll();

    expect(presses).toEqual(['left', 'right', 'down']);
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
    pads = [null, pad({ index: 1, buttons: [14] })];
    input.poll();

    expect(presses).toEqual(['left']);
  });

  it('counts a direction and Select again after they are released', () => {
    pads = [pad({ index: 0, buttons: [8], axes: [-0.8, 0] })];
    input.poll();
    pads = [pad({ index: 0 })];
    input.poll();
    pads = [pad({ index: 0, buttons: [8], axes: [-0.8, 0] })];
    input.poll();

    expect(presses).toEqual(['left', 'back', 'left', 'back']);
    expect(taps).toEqual([false, false, false, false]);
  });
});

describe('keyboard input', () => {
  let keydown: ((event: KeyboardEvent) => void) | undefined;
  let events: { press: Press; tapped: boolean; at: number }[];

  function send(code: string, options: Partial<KeyboardEvent> = {}): KeyboardEvent {
    const event = {
      code,
      ctrlKey: false,
      metaKey: false,
      altKey: false,
      shiftKey: false,
      repeat: false,
      target: null,
      preventDefault: vi.fn(),
      ...options,
    } as unknown as KeyboardEvent;
    keydown?.(event);
    return event;
  }

  beforeEach(() => {
    keydown = undefined;
    events = [];
    vi.spyOn(performance, 'now').mockReturnValue(42);
    vi.stubGlobal('HTMLInputElement', class {});
    vi.stubGlobal('window', {
      addEventListener: (type: string, listener: EventListenerOrEventListenerObject) => {
        if (type === 'keydown') keydown = listener as (event: KeyboardEvent) => void;
      },
    });
    new Input((press, at, tapped) => events.push({ press, at, tapped }));
  });

  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('maps every direction key and keeps those keys from scrolling the page', () => {
    const keys: [string, Press][] = [
      ['ArrowLeft', 'left'], ['ArrowUp', 'up'], ['ArrowRight', 'right'], ['ArrowDown', 'down'],
      ['KeyA', 'left'], ['KeyW', 'up'], ['KeyD', 'right'], ['KeyS', 'down'],
      ['Digit1', 'left'], ['Digit2', 'up'], ['Digit3', 'right'], ['Escape', 'back'],
    ];
    const defaults = keys.map(([code]) => send(code).preventDefault);
    send('KeyQ');

    expect(events).toEqual(keys.map(([, press]) => ({ press, at: 42, tapped: false })));
    expect(defaults.slice(0, -1).every((preventDefault) => vi.mocked(preventDefault).mock.calls.length === 1)).toBe(true);
    expect(defaults.at(-1)).not.toHaveBeenCalled();
  });

  it('leaves browser shortcuts alone and counts a held key only once', () => {
    send('KeyA', { ctrlKey: true });
    send('KeyA', { metaKey: true });
    send('KeyA', { altKey: true });
    send('KeyA', { shiftKey: true });
    send('KeyA');
    send('KeyA', { repeat: true });

    expect(events).toEqual([{ press: 'left', at: 42, tapped: false }]);
  });

  it('lets someone type a name but still lets Escape go back', () => {
    class NameBox {}
    vi.stubGlobal('HTMLInputElement', NameBox);
    const box = new NameBox() as unknown as EventTarget;

    send('KeyA', { target: box });
    const escape = send('Escape', { target: box });

    expect(events).toEqual([{ press: 'back', at: 42, tapped: false }]);
    expect(escape.preventDefault).not.toHaveBeenCalled();
  });
});

describe('tap input', () => {
  let pointerdown: ((event: PointerEvent) => void) | undefined;
  let events: { press: Press; tapped: boolean }[];

  beforeEach(() => {
    pointerdown = undefined;
    events = [];
    vi.spyOn(performance, 'now').mockReturnValue(42);
    vi.stubGlobal('window', { addEventListener: vi.fn() });
  });

  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('chooses the gate under the left, middle or right third of the screen', () => {
    const element = {
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        pointerdown = listener as (event: PointerEvent) => void;
      },
      getBoundingClientRect: () => ({ left: 100, width: 300 }),
    } as unknown as HTMLElement;
    const input = new Input((press, _at, tapped) => events.push({ press, tapped }));
    input.taps(element);
    for (const clientX of [100, 200, 350]) pointerdown?.({ clientX } as PointerEvent);

    expect(events).toEqual([
      { press: 'left', tapped: true },
      { press: 'up', tapped: true },
      { press: 'right', tapped: true },
    ]);
  });
});
