/** Arrow keys, WASD, 1-2-3, an arcade stick or a tap all end up as the same four presses. Escape, or Select on a pad, goes back. */
export type Press = 'left' | 'up' | 'right' | 'down' | 'back';

const KEYS: Record<string, Press> = {
  ArrowLeft: 'left', ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down',
  KeyA: 'left', KeyW: 'up', KeyD: 'right', KeyS: 'down',
  Digit1: 'left', Digit2: 'up', Digit3: 'right',
  Escape: 'back',
};

export class Input {
  private readonly listen: (p: Press, at: number, tapped: boolean) => void;
  private held = new Set<string>();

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
    for (const pad of navigator.getGamepads?.() ?? []) {
      if (!pad) continue;
      const on: Record<Press, boolean> = {
        left: !!pad.buttons[14]?.pressed || (pad.axes[0] ?? 0) < -0.6,
        right: !!pad.buttons[15]?.pressed || (pad.axes[0] ?? 0) > 0.6,
        up: !!pad.buttons[12]?.pressed || (pad.axes[1] ?? 0) < -0.6,
        down: !!pad.buttons[13]?.pressed || (pad.axes[1] ?? 0) > 0.6,
        back: !!pad.buttons[8]?.pressed,
      };
      for (const press of Object.keys(on) as Press[]) {
        const id = `${pad.index}${press}`;
        if (on[press] && !this.held.has(id)) this.listen(press, performance.now(), false);
        if (on[press]) this.held.add(id);
        else this.held.delete(id);
      }
    }
  }
}
