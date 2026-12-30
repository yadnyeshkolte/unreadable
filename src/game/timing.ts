export interface CrowdState {
  burst: number;
  excited: number;
}

export function resetCrowd(crowd: CrowdState): void {
  crowd.burst = 0;
  crowd.excited = 0;
}

export function jawStep(open: number, target: number, dt: number): number {
  return open + (target - open) * (1 - 0.7 ** (Math.max(0, dt) * 60));
}

export function stormCheerRise(hop: number, lastHop: number, dt: number): boolean {
  return hop > 0.58 && (lastHop <= 0.58 || (dt > 0 && hop - lastHop > 0.72 * dt));
}

/** The wall comes up quickly behind the falling gates, then settles onto its foot. */
export function rampartRise(seconds: number): number {
  const t = Math.min(1, seconds / 0.5);
  return 1 - (1 - t) ** 3 * (1 - 2 * t);
}
