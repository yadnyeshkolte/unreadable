import { summarise, type Habit } from '../engine/habits.ts';
import type { Level, Round } from '../engine/types.ts';
import { scoutFace, type Look } from './looks.ts';
import { THEMES } from './themes.ts';
import './report.css';

export const fmt = (n: number) => n.toLocaleString('en');

export function ordinal(n: number): string {
  const tail = n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${tail}`;
}

/** The run drawn like a play on a coach's board: one column per wall, one row per gate. */
function playDiagram(rounds: readonly Round[]): string {
  const W = 1100, H = 170, left = 122, right = 12;
  const x = (i: number) => left + ((W - left - right) * (i + 0.5)) / Math.max(1, rounds.length);
  const y = (g: number) => 28 + g * 57;
  let path = '';
  let marks = '';
  rounds.forEach((r, i) => {
    if (r.choice === null) {
      marks += `<circle class="froze" cx="${x(i)}" cy="${y(1)}" r="4"/>`;
      return;
    }
    path += `${path ? 'L' : 'M'}${x(i).toFixed(1)} ${y(r.choice)}`;
    if (r.outcome === 'caught') marks += `<path class="caught" d="M${x(i) - 7} ${y(r.choice) - 7}l14 14m0-14l-14 14"/>`;
    else if (r.outcome === 'dodged') marks += `<circle class="dodged" cx="${x(i)}" cy="${y(r.choice)}" r="6.5"/>`;
    else marks += `<circle class="${r.choice === r.coin ? 'coin' : 'through'}" cx="${x(i)}" cy="${y(r.choice)}" r="${r.choice === r.coin ? (r.big ? 9 : 7) : 4.5}"/>`;
  });
  const rows = ['Left', 'Middle', 'Right']
    .map((n, g) => `<rect class="lane-${g}" x="${left}" y="${y(g) - 20}" width="${W - left - right}" height="40"/><text x="0" y="${y(g) + 6}">${n}</text><line x1="${left}" x2="${W - right}" y1="${y(g)}" y2="${y(g)}"/>`)
    .join('');
  return `<svg class="play" viewBox="0 0 ${W} ${H}" role="img" aria-label="The gate you chose at each of the ${rounds.length} walls">${rows}<path class="route" d="${path}"/>${marks}</svg>`;
}

function habitItem(h: Habit): string {
  const dots = Array.from({ length: h.chances }, (_, i) => `<i${i < h.hits ? ' class="hit"' : ''}></i>`).join('');
  return `<li>
    <p class="habit-text">${h.text}</p>
    <div class="dots" aria-hidden="true">${dots}</div>
    <p class="habit-luck">Luck alone would give about ${Math.round(h.expected * h.chances)}.</p>
    <p class="hand tip">${h.tip}</p>
  </li>`;
}

export interface ReportData {
  level: Level;
  name: string;
  points: number;
  rounds: readonly Round[];
  /** Shown beside the points, such as "3rd today". */
  place?: string;
  /** Extra HTML for the side column. Must already be safe. */
  side?: string;
}

/** Name is always three letters A to Z and everything else is a number, so this is safe to set as HTML. */
export function reportHtml(d: ReportData): string {
  const s = summarise(d.rounds);
  const luck = Math.round(s.choices / 3);
  // The hand also takes a player who never chose.
  const grabbed = s.caught + s.frozen;
  const share = (n: number) => `${s.choices ? ((100 * n) / s.choices).toFixed(1) : 0}%`;
  const habits = s.habits.length
    ? `<ol class="habits">${s.habits.map(habitItem).join('')}</ol>`
    : `<p class="no-habit">No clear habit found. Nothing you did was too regular to be luck.</p>
       <p class="hand tip">Next time, read what the scout is watching and do the opposite of your usual.</p>`;
  // The scout is delighted with a readable player and quite lost with the other kind.
  const rate = s.choices ? s.read / s.choices : 0;
  const mood: Look = rate >= 0.45 ? 'happy' : rate <= 0.34 ? 'dizzy' : 'eye';
  return `
  <article class="sheet ${mood}">
    <header>
      ${scoutFace(mood, d.level)}
      <div>
        <p class="who">Scouting report on <b>${d.name}</b> in ${THEMES[d.level].name}</p>
        <h2 class="wide inked verdict">${s.verdict}</h2>
        <p class="detail">${s.detail} It read you <b>${s.read} of ${s.choices} times</b> and grabbed you ${grabbed} ${grabbed === 1 ? 'time' : 'times'}. Blind guessing would get about ${luck}.</p>
        <div class="meter" aria-hidden="true"><span class="fill" style="width:${share(s.read)}"></span><span class="luck" style="left:33.3%"><em>luck</em></span></div>
      </div>
      <aside>
        <p class="wide points num">${fmt(d.points)}</p>
        <p class="points-label">points${d.place ? `, ${d.place}` : ''}</p>
        ${d.side ?? ''}
      </aside>
    </header>
    <section>
      <h3>What gave you away</h3>
      ${habits}
    </section>
    <figure>
      ${playDiagram(d.rounds)}
      <figcaption><span class="key-caught">caught</span><span class="key-dodged">read, but dodged</span><span class="key-through">got through</span><span class="key-coin">took the coin</span>${s.frozen ? '<span class="key-froze">ran out of time</span>' : ''}</figcaption>
    </figure>
  </article>`;
}
