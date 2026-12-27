import { existsSync } from 'node:fs';
import { chromium, type Browser } from 'playwright-core';

/** Uses the Chrome or Chromium already on this machine. Set CHROME to point somewhere else. */
export async function launch(more: string[] = []): Promise<Browser> {
  const found = [process.env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe']
    .find((p) => p && existsSync(p));
  if (!found) throw new Error('Chrome was not found. Set CHROME to the path of your browser.');
  return chromium.launch({ executablePath: found, args: ['--ignore-gpu-blocklist', ...(process.platform === 'linux' ? ['--use-angle=gl-egl'] : []), '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', ...more] });
}
