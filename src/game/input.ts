/** Arrow keys, WASD, 1-2-3, an arcade stick or a tap all end up as the same four presses. Escape, or Select on a pad, goes back. */
export type Press = 'left' | 'up' | 'right' | 'down' | 'back';
type DirectionState = { active: Press | undefined; held: Set<Press>; pending: { press: Press; since: number } | undefined };

export function readGamepads(): Iterable<Gamepad | null> {
  try {
    return navigator.getGamepads?.() ?? [];
  } catch {
    return [];
  }
}

const KEYS: Record<string, Press> = {
  ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down',
  KeyA: 'left', KeyW: 'up', KeyD: 'right', KeyS: 'down',
  Digit1: 'left', Digit2: 'up', Digit3: 'right',
  Escape: 'back',
};

export class Input {
  private readonly listen: (p: Press, at: number, tapped: boolean) => void;
  private held = new Set<string>();
  private direction = new Map<number, DirectionState>();

  /** `at` is when the press happened, on the `performance.now()` clock. `tapped` is true for a finger or mouse. */
  constructor(listen: (p: Press, at: number, tapped: boolean) => void) {
    this.listen = listen;
    window.addEventListener('keydown', (e) => {
      const press = KEYS[e.code];
      if (!press || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      // Somebody is typing. Those letters are theirs.
      if (e.target instanceof HTMLInputElement && press !== 'back') return;
      // Escape also closes boxes, and the browser does that itself.
      if (press !== 'back') e.preventDefault();
      // A key held down from the last wall must not choose the next one.
      if (e.repeat) return;
      this.listen(press, performance.now(), false);
    });
  }

  /** Tap the left, middle or right third of an element. */
  taps(el: HTMLElement): void {
    el.addEventListener('pointerdown', (e) => {
      const box = el.getBoundingClientRect();
      const third = Math.floor(((e.clientX - box.left) / box.width) * 3);
      this.listen(third <= 0 ? 'left' : third === 1 ? 'up' : 'right', performance.now(), true);
    });
  }

  /** Sticks and pads have no events, so look at them once per frame. */
  poll(): void {
    for (const pad of readGamepads()) {
      if (!pad) continue;
      const x = pad.axes[0] ?? 0;
      const y = pad.axes[1] ?? 0;
      const on: Record<Press, boolean> = {
        left: !!pad.buttons[14]?.pressed || x < -0.6,
        right: !!pad.buttons[15]?.pressed || x > 0.6,
        up: !!pad.buttons[12]?.pressed || y < -0.6,
        down: !!pad.buttons[13]?.pressed || y > 0.6,
        back: !!pad.buttons[8]?.pressed,
      };

      const horizontal = Math.abs(x) > 0.6;
      const vertical = Math.abs(y) > 0.6;
      const axis = horizontal && vertical
        ? Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down')
        : horizontal ? (x < 0 ? 'left' : 'right')
          : vertical ? (y < 0 ? 'up' : 'down') : undefined;
      const state = this.direction.get(pad.index) ?? { active: undefined, held: new Set<Press>(), pending: undefined };
      const previous = state.active;
      const press = previous && on[previous]
        ? previous
        : axis ?? (['left', 'up', 'right', 'down'] as const).find((candidate) => on[candidate]);
      if (press) {
        if (press === previous) {
          state.pending = undefined;
        } else if (previous && state.held.has(press)) {
          // A lingering diagonal is more likely a shaky stick than an intentional turn.
          const now = performance.now();
          if (state.pending?.press !== press) state.pending = { press, since: now };
          if (now - state.pending.since >= 60) {
            this.listen(press, now, false);
            state.active = press;
            state.pending = undefined;
          }
        } else {
          this.listen(press, performance.now(), false);
          state.active = press;
          state.pending = undefined;
        }
      } else {
        state.active = undefined;
        state.pending = undefined;
      }
      state.held = new Set((['left', 'up', 'right', 'down'] as const).filter((candidate) => on[candidate]));
      this.direction.set(pad.index, state);

      const backId = `${pad.index}back`;
      if (on.back && !this.held.has(backId)) this.listen('back', performance.now(), false);
      if (on.back) this.held.add(backId);
      else this.held.delete(backId);
    }
  }
}
