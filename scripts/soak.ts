/** Runs player after player without a reload and watches for anything that keeps growing. */
import { launch } from './browser.ts';
import { serveGame } from './server.ts';

const RUNS = Number(process.argv[2] ?? 120);
const server = await serveGame();
const browser = await launch();
const ctx = await browser.newContext({ viewport: { width: 480, height: 270 } });
const errors: string[] = [];
const crowd = await ctx.newPage();
await crowd.goto(`${server.url}/crowd.html?soak`);
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
crowd.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${server.url}/?soak&speed=120`);

const cdp = await ctx.newCDPSession(page);
await cdp.send('Performance.enable');
async function measure() {
  await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const get = (n: string) => metrics.find((m) => m.name === n)!.value;
  const gpu = (await page.evaluate('unreadable.memory')) as { geometries: number; textures: number };
  return { heapMB: +(get('JSHeapUsedSize') / 1e6).toFixed(1), nodes: get('Nodes'), listeners: get('JSEventListeners'), ...gpu };
}
const reach = (n: number) => page.waitForFunction(`unreadable.runs >= ${n}`, null, { timeout: 400_000 });

await reach(10);
const first = await measure();
await reach(RUNS);
const last = await measure();
console.log(`after 10 runs:  ${JSON.stringify(first)}\nafter ${RUNS} runs: ${JSON.stringify(last)}`);
// A shape or picture is sent to the graphics chip the first time it is seen, which can be after run 10. A leak would add one or more every run.
const steady = last.heapMB - first.heapMB < 6 && last.listeners <= first.listeners + 10 && last.nodes < first.nodes + 800
  && last.geometries <= first.geometries + 2 && last.textures <= first.textures + 2 && !errors.length;
console.log(steady ? 'pass  nothing keeps growing' : `FAIL  ${errors.join('; ') || 'something keeps growing'}`);
await browser.close();
server.stop();
process.exit(steady ? 0 : 1);
