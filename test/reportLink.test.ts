import { describe, expect, it, vi } from 'vitest';
import jsQR from 'jsqr';
import { qrSvg, reportLink } from '../src/shared/qr.ts';
import { reportShareUrl } from '../src/shared/reportLink.ts';

function browserAt(address: string): Location {
  const url = new URL(address);
  return { hostname: url.hostname, protocol: url.protocol, origin: url.origin } as Location;
}

function readQr(svg: string): string | null {
  const viewBox = svg.match(/viewBox="-2 -2 (\d+) (\d+)"/);
  if (!viewBox) return null;
  const scale = 6;
  const width = Number(viewBox[1]) * scale, height = Number(viewBox[2]) * scale;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  const paper = svg.match(/<path fill="#fff" d="M-2-2h(\d+)v(\d+)h-(\d+)z"/);
  if (!paper || paper[1] !== paper[3]) return null;
  const paperWidth = Math.min(Number(paper[1]), Number(viewBox[1])) * scale;
  const paperHeight = Math.min(Number(paper[2]), Number(viewBox[2])) * scale;
  for (let py = 0; py < paperHeight; py++) {
    for (let px = 0; px < paperWidth; px++) {
      const offset = (py * width + px) * 4;
      pixels[offset] = 255; pixels[offset + 1] = 255; pixels[offset + 2] = 255;
    }
  }
  const path = svg.match(/<path fill="#141b41" d="([^"]*)"/)?.[1] ?? '';
  const marks = /M(\d+) (\d+)h1v1h-1z/g;
  for (const match of path.matchAll(marks)) {
    const x = Number(match[1]) + 2, y = Number(match[2]) + 2;
    for (let py = y * scale; py < Math.min((y + 1) * scale, height); py++) {
      for (let px = x * scale; px < Math.min((x + 1) * scale, width); px++) {
        const offset = (py * width + px) * 4;
        pixels[offset] = 20; pixels[offset + 1] = 27; pixels[offset + 2] = 65; pixels[offset + 3] = 255;
      }
    }
  }
  return jsQR(pixels, width, height)?.data ?? null;
}

describe('report share links', () => {
  it('shares only the open run without changing the report page address', () => {
    const page = 'https://game.example/report.html?source=booth#newest.oldest';
    expect(reportShareUrl(page, 'oldest')).toBe('https://game.example/report.html#oldest');
  });

  it('keeps every run when the all-runs report is open', () => {
    const page = 'https://game.example/report.html?source=booth#newest.oldest';
    expect(reportShareUrl(page)).toBe('https://game.example/report.html#newest.oldest');
  });
});

describe('the address in a report’s QR code', () => {
  it('opens booth, home-network, and game-site links on the real site', async () => {
    const site = 'https://unreadable-game.vercel.app/report.html#run';
    expect(reportLink('run', browserAt('https://localhost:5173'))).toBe(site);
    expect(reportLink('run', browserAt('https://192.168.1.24:5173'))).toBe(site);
    expect(reportLink('run', browserAt('http://game.example'))).toBe(site);
    expect(reportLink('run', browserAt('https://game.example'))).toBe('https://game.example/report.html#run');
    expect(reportLink('run', browserAt('https://unreadable-game.vercel.app'))).toBe(site);

    vi.stubEnv('MODE', 'portal');
    vi.resetModules();
    try {
      const portal = await import('../src/shared/qr.ts');
      expect(portal.reportLink('run', browserAt('https://game.example'))).toBe(site);
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('keeps the report readable in its QR code', () => {
    const link = reportLink('ABC', browserAt('https://game.example'));
    expect(readQr(qrSvg(link))).toBe(link);
  });
});
