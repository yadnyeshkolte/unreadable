/**
 * Photographs the game's own 3D models for the crowd screen, which shows pictures so that a second monitor costs the computer nothing.
 * One game at a time: `node scripts/pictures.ts castle`, `heist` or `storm`.
 */
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { LEVEL_IDS } from '../src/engine/types.ts';
import { launch } from './browser.ts';

const level = process.argv[2] ?? 'castle';
if (!(LEVEL_IDS as readonly string[]).includes(level)) throw new Error(`Choose one of ${LEVEL_IDS.join(', ')}`);

const OUT = join(import.meta.dirname, '..', 'src', 'crowd', 'pictures', level);
const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (e) => { throw e; });
  await page.goto(`${server.resolvedUrls!.local[0]}`);
  await page.waitForFunction('window.unreadable?.ready && window.stage', null, { timeout: 60_000 });
  if (level !== 'castle') {
    await page.click(`#games [data-level="${level}"]`);
    await page.waitForFunction(`unreadable.level === '${level}' && !document.body.hasAttribute('data-loading')`, null, { timeout: 60_000 });
  }
  // Runs in the page, on the parts of the game that only the development server hands out.
  await page.evaluate(`(() => {
    window.requestAnimationFrame = () => 0;
    const s = window.stage, view = s.camera.clone(), gl = s.renderer;
    s.pose(false, 0); s.hero = 0; s.slide = 0; s.distance = 4;
    gl.setPixelRatio(1);
    for (let i = 0; i < 30; i++) s.render(1 / 60);
    const world = s.world, kept = new Map();
    const only = (...keep) => { for (const o of [...s.scene.children, ...world.root.children, ...s.giant.root.children]) { if (!kept.has(o)) kept.set(o, o.visible); o.visible = kept.get(o); }
      if (!keep.length) return;
      for (const o of s.scene.children) if (o !== world.root && !keep.includes(o)) o.visible = false;
      for (const o of world.root.children) if (o !== world.sun && o !== world.sun.target) o.visible = false;
      for (const o of keep) o.visible = true; };
    const look = (w, h, fov, from, to) => { gl.setSize(w, h, false); view.clearViewOffset(); view.fov = fov; view.aspect = w / h; view.near = 0.1; view.far = 600; view.position.set(...from); view.up.set(0, 1, 0); view.lookAt(...to); view.updateProjectionMatrix(); view.updateMatrixWorld(); world.seenFrom(view.position, h); };
    const copy = (w, h, back) => { gl.setClearColor(back, 1); const was = s.scene.background; s.scene.background = null; gl.render(s.scene, view); s.scene.background = was;
      const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(gl.domElement, 0, 0); return [c, g, g.getImageData(0, 0, w, h)]; };
    const save = async (c, quality) => { const b = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality })).arrayBuffer()); let t = ''; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(t); };
    window.bake = {
      s, only, look, world, view,
      /** On black and on white: what differs is see-through. */
      cut: async (w, h, quality = 0.86) => { const [c, g, dark] = copy(w, h, 0x000000), [, , light] = copy(w, h, 0xffffff), d = dark.data, l = light.data;
        for (let i = 0; i < d.length; i += 4) { const a = 255 - Math.max(0, Math.min(l[i] - d[i], l[i + 1] - d[i + 1], l[i + 2] - d[i + 2])); for (let k = 0; k < 3; k++) d[i + k] = a ? Math.min(255, d[i + k] * 255 / a) : 0; d[i + 3] = a; }
        g.putImageData(dark, 0, 0); return save(c, quality); },
      whole: async (w, h, quality = 0.8) => save(copy(w, h, 0x000000)[0], quality),
    };
  })()`);
  const taken = new Map<string, Buffer>();
  const shoot = async (name: string, js: string) => { taken.set(name, Buffer.from(await page.evaluate(`(async () => { const { s, only, look, world, view, cut, whole } = bake; ${js} })()`) as string, 'base64')); };

  // The giant with its shoulders and hands, once for every sign that can light up on its forehead.
  const giant = (see: string, say: string, brow: number, mood: number, reach: number) => `world.mood(${mood}, true); only(s.giant.root); const g = s.giant; g.root.position.set(0, 0, 0); g.root.scale.setScalar(1); g.hands.forEach((h) => (h.visible = true));
    g.head.see('${see}'); g.head.say('${say}'); g.head.reach = ${reach}; g.head.root.position.set(0, 0, 0.1); g.head.root.rotation.set(0.1, 0, 0); g.hands.forEach((h) => (h.position.y = -0.94)); for (let i = 0; i < 30; i++) g.head.pose(0, -0.3, 0, ${brow});
    look(960, 720, 21.6, [0, 0.45, 12.2], [0, 0.37, 0]); return cut(960, 720, 0.74);`;
  for (const see of ['eye', 'coin', 'heart', 'cross', 'tick', 'swap']) await shoot(`giant-${see}`, giant(see, 'smirk', 0.6, 1, 0.45));
  await shoot('giant-happy', giant('happy', 'laugh', 0.5, 2, 0.5));
  await shoot('giant-dizzy', giant('dizzy', 'gasp', -1.2, 0, 0.1));

  // Its hand, for the gate it reached through.
  for (const [name, grip, mood] of [['open', 'wide', 0], ['fist', 'fist', 2]] as const) await shoot(`hand-${name}`, `world.mood(${mood}, true); only(s.hand.root); s.hand.arm.visible = false; const h = s.hand.root; h.position.set(0, 0, 0); h.rotation.set(0, 0, 0.06); h.scale.setScalar(1); s.hand.be('${grip}'); look(520, 600, 22, [0.4, 0.6, 10.5], [0, 0.42, 0]); return cut(520, 600, 0.8);`);

  // One wall of three gates, straight on, and the street it stands in at each hour.
  await shoot('wall', `only(s.sets[0].root); world.mood(1, true); s.dress(s.sets[0], 0); const r = s.sets[0].root; s.sets[0].coin.visible = s.sets[0].bigCoin.visible = false; r.position.set(0, 0, 0); look(1600, 800, 9.32, [0, 3.75, 46], [0, 3.75, 0]); world.seenFrom(view.position.clone().setZ(9), 800); return cut(1600, 800, 0.8);`);
  for (const mood of [0, 1, 2]) await shoot(`street-${mood}`, `only(); world.mood(${mood}, true); for (const o of [s.runner.root, s.runner.tails, s.hand.root, s.giant.root, ...s.sets.map((x) => x.root)]) o.visible = false; look(1600, 900, 52, [0, 5.6, 9], [0, 6.6, -30]); return whole(1600, 900, 0.55);`);
  // The old ones go only when every new one is there.
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  for (const [name, data] of taken) await writeFile(join(OUT, `${name}.webp`), data);
  console.log((await readdir(OUT)).join('\n'));
} finally {
  await browser.close();
  await server.close();
}
