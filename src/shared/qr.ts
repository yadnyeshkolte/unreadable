import qrcode from 'qrcode-generator';

/** Phones must be able to open the link, so a booth machine on localhost points at the public site. */
const PUBLIC_SITE = 'https://unreadable-game.vercel.app';

export function reportLink(code: string, from: Location = location): string {
  const local = /^(localhost|127\.|10\.|192\.168\.|\[)/.test(from.hostname) || from.protocol !== 'https:';
  return `${local ? PUBLIC_SITE : from.origin}/report.html#${code}`;
}

export function qrSvg(text: string): string {
  const qr = qrcode(0, 'L');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg class="qr" viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code that opens this report" shape-rendering="crispEdges"><path fill="#fff" d="M-2-2h${n + 4}v${n + 4}h-${n + 4}z"/><path fill="#141b41" d="${d}"/></svg>`;
}
