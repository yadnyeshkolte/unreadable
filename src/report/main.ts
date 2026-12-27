import './phone.css';
import { decodeCard } from '../shared/codec.ts';
import { readChallenge } from '../shared/challenge.ts';
import { goOffline } from '../shared/offline.ts';
import { fmt, reportHtml } from '../shared/reportView.ts';
import { THEMES } from '../shared/themes.ts';

/** The run travels in the part of the link after #, which browsers never send to a server. */
function draw(): void {
  const card = decodeCard(location.hash.slice(1));
  const link = document.getElementById('play-link')!;
  document.getElementById('card')!.innerHTML = card
    ? reportHtml({
        level: card.level,
        name: card.name,
        points: card.rounds.reduce((sum, r) => sum + r.points, 0),
        rounds: card.rounds,
        place: `played ${new Date(`${card.day}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'long' })}`,
      })
    : '<p class="missing">This link has no complete report in it. Scan the code on the booth screen again, or play a run here.</p>';
  if (!card) {
    link.innerHTML = '<a href="/">Play Unreadable</a>';
    return;
  }

  const target = readChallenge(location.hash)!;
  link.innerHTML = `<a class="challenge-button slab" href="/#${target.card}">Beat ${target.name}'s ${fmt(target.points)}</a>
    <button id="share" class="share-button slab" type="button">Send to a friend</button>
    <p id="share-status" aria-live="polite" hidden></p>
    <textarea id="share-url" readonly aria-label="Report link" hidden></textarea>`;
  document.getElementById('share')!.addEventListener('click', async () => {
    const status = document.getElementById('share-status')!;
    const field = document.getElementById('share-url') as HTMLTextAreaElement;
    status.hidden = true;
    status.textContent = '';
    field.hidden = true;
    field.value = '';
    const reportUrl = new URL(location.href);
    reportUrl.search = '';
    const url = reportUrl.href;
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

window.addEventListener('hashchange', draw);
draw();
goOffline();
