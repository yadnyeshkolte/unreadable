/** Keep a copy of the whole game in the browser, so a booth without Wi-Fi can still load it. */
export function goOffline(): void {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Private windows can refuse. The game still runs; it just needs the network to load.
    });
  }
}
