import './phone.css';
import { cardPoints, decodeCards, encodeCard } from '../shared/codec.ts';
import { readChallenge } from '../shared/challenge.ts';
import { goOffline } from '../shared/offline.ts';
import { reportShareUrl } from '../shared/reportLink.ts';
import { allRunsHtml, fmt, playedOn, reportHtml } from '../shared/reportView.ts';
import { THEMES } from '../shared/themes.ts';

/** Which run is open. Null shows all of them together. */
let open: number | null = null;

/** The runs travel in the part of the link after #, which browsers never send to a server. */
function draw(): void {
  const cards = decodeCards(location.hash.slice(1));
  if (cards.length === 1) open = 0;
  const card = cards[open ?? 0];
  const link = document.getElementById('play-link')!;
  document.getElementById('card')!.innerHTML = card
    ? open === null ? allRunsHtml(cards) : reportHtml({ level: card.level, name: card.name, points: cardPoints(card), rounds: card.rounds, place: playedOn(card), of: cards.length, index: open })
    : '<p class="missing">This link has no complete report in it. Scan the code on the booth screen again, or play a run here.</p>';
  if (!card) {
    link.innerHTML = '<a href="/">Play Unreadable</a>';
    return;
  }

  // The button is about the run on show, or the newest one.
  const target = readChallenge(encodeCard(card))!;
  link.innerHTML = `<a class="challenge-button slab" href="/#${target.card}">Beat ${target.name}'s ${fmt(target.points)}</a>
    <button id="share" class="share-button slab" type="button">Send to a friend</button>
    <p id="share-status" aria-live="polite" hidden></p>
    <textarea id="share-url" readonly aria-label="Report link" hidden></textarea>
    <a class="home-link slab" href="/">Back to the game</a>`;
  document.getElementById('share')!.addEventListener('click', async () => {
    const status = document.getElementById('share-status')!;
    const field = document.getElementById('share-url') as HTMLTextAreaElement;
    status.hidden = true;
    status.textContent = '';
    field.hidden = true;
    field.value = '';
    const url = reportShareUrl(location.href, open === null ? undefined : target.card);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: `Unreadable report for ${card.name}`, text: `Can you beat ${card.name}'s ${fmt(target.points)} points in ${THEMES[card.level].name}?`, url });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        showLink(url, 'Sharing did not open. Select this link:');
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      status.textContent = 'Link copied';
      status.hidden = false;
    } catch {
      showLink(url, 'Copying is blocked. Select this link:');
    }
  });
}

function showLink(url: string, message: string): void {
  const status = document.getElementById('share-status')!;
  const field = document.getElementById('share-url') as HTMLTextAreaElement;
  status.textContent = message;
  status.hidden = false;
  field.value = url;
  field.hidden = false;
  field.focus();
  field.select();
}

document.getElementById('card')!.addEventListener('click', (e) => {
  const to = (e.target as Element).closest<HTMLElement>('[data-run]')?.dataset.run;
  if (!to) return;
  open = to === 'all' ? null : Number(to);
  draw();
  scrollTo(0, 0);
});
window.addEventListener('hashchange', () => { open = null; draw(); });
draw();
goOffline();
