import { PORTAL } from './site.ts';

/** Keep a copy of the whole game in the browser, so a booth without Wi-Fi can still load it. */
export function goOffline(): void {
  if (import.meta.env.PROD && !PORTAL && 'serviceWorker' in navigator) {
    // Browsers check for a new copy in their own time, so ask on every visit.
    navigator.serviceWorker.register('/sw.js').then((r) => r.update()).catch(() => {
      // Private windows can refuse. The game still runs; it just needs the network to load.
    });
  }
}
