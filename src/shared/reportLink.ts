/** Build a shareable report address, optionally narrowing it to the open run. */
export function reportShareUrl(href: string, selectedCard?: string): string {
  const url = new URL(href);
  url.search = '';
  if (selectedCard !== undefined) url.hash = selectedCard;
  return url.href;
}
