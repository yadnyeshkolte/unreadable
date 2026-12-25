import './phone.css';
import { decodeCard } from '../shared/codec.ts';
import { reportHtml } from '../shared/reportView.ts';

/** The run travels in the part of the link after #, which browsers never send to a server. */
function draw(): void {
  const card = decodeCard(location.hash.slice(1));
  document.getElementById('card')!.innerHTML = card
    ? reportHtml({
        name: card.name,
        points: card.rounds.reduce((sum, r) => sum + r.points, 0),
        rounds: card.rounds,
        place: `played ${new Date(`${card.day}T12:00`).toLocaleDateString('en', { day: 'numeric', month: 'long' })}`,
      })
    : '<p class="missing">This link has no complete report in it. Scan the code on the booth screen again, or play a run here.</p>';
}
window.addEventListener('hashchange', draw);
draw();
