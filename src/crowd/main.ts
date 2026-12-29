import './crowd.css';
import { GATES, LEVEL_IDS, type Level } from '../engine/types.ts';
import { dayOf, openBoard, type Board } from '../shared/board.ts';
import { boardHtml } from '../shared/boardView.ts';
import { onCrowdMessage, type CrowdMessage, type Told } from '../shared/channel.ts';
import type { Look } from '../shared/looks.ts';
import { goOffline } from '../shared/offline.ts';
import { fmt } from '../shared/reportView.ts';
import { THEMES } from '../shared/themes.ts';

const $ = (id: string) => document.getElementById(id)!;
const space = new URLSearchParams(location.search).has('soak') ? 'soak.' : '';
const boards = Object.fromEntries(LEVEL_IDS.map((l) => [l, openBoard(space, l)])) as Record<Level, Board>;
/** The game whose scores are on show. While nobody plays, the three take turns. */
let level: Level = 'castle';
const seen = new Set(LEVEL_IDS.flatMap((l) => boards[l].day(dayOf(Date.now()))).map((e) => e.id));
/** Photographs of the game's own models, made by scripts/pictures.ts. */
const PICTURES = import.meta.glob<string>('./pictures/*/*.webp', { eager: true, query: '?url', import: 'default' });
const picture = (name: string, of: Level = level) => `<img src="${PICTURES[`./pictures/${of}/${name}.webp`]}" alt="" data-is="${name}" draggable="false" />`;
const everyGame = (names: string[]) => LEVEL_IDS.map((l) => `<div data-level="${l}">${names.map((n) => picture(n, l)).join('')}</div>`).join('');
const LOOKS: Look[] = ['eye', 'coin', 'heart', 'cross', 'tick', 'swap', 'happy', 'dizzy'];
// Everything is on the page from the start and only shown or hidden, so no face ever arrives late.
$('face').innerHTML = everyGame(LOOKS.map((l) => `giant-${l}`));
$('town').innerHTML = everyGame([0, 1, 2].map((n) => `street-${n}`));
$('wall').innerHTML = everyGame(['wall']);
for (const [path, url] of Object.entries(PICTURES)) if (path.includes('hand-')) new Image().src = url;

let newest: string | undefined;
let idleTimer = 0;
let open: Extract<CrowdMessage, { type: 'open' }> | null = null;

function drawBoard(): void {
  document.body.dataset.level = level;
  for (const set of document.querySelectorAll<HTMLElement>('#face > div, #town > div, #wall > div')) set.classList.toggle('on', set.dataset['level'] === level);
  $('board-name').textContent = THEMES[level].name;
  const list = boards[level].day(dayOf(Date.now()));
  const fresh = list.find((e) => !seen.has(e.id));
  if (fresh) newest = fresh.id;
  for (const e of list) seen.add(e.id);
  $('board').innerHTML = boardHtml(list, 10, newest);
}

function drawGates(m: CrowdMessage): void {
  $('gates').innerHTML = GATES.map((g) => {
    const coin = open?.coin === g ? `<span class="disc${open.big ? ' big' : ''}"></span>` : '';
    if (m.type !== 'reveal') return `<div class="gate">${coin}</div>`;
    const scout = m.guess === g;
    const you = m.choice === g ? `<span class="you ${m.outcome}">${m.outcome === 'caught' ? 'Caught' : m.outcome === 'dodged' ? 'Dodged' : 'Through'}</span>` : '';
    return `<div class="gate${scout ? ' torn' : ''}">${scout ? picture(m.outcome === 'caught' ? 'hand-fist' : 'hand-open') : ''}${coin}${you}</div>`;
  }).join('');
}

function headline(text: string): void {
  $('headline').textContent = text;
  $('headline').style.setProperty('--n', String(text.length));
}

/** The giant's face, and the hour in the street behind it, follow what just happened. */
function face(look: Look, mood = ''): void {
  for (const img of $('face').querySelectorAll('img')) img.classList.toggle('on', (img as HTMLElement).dataset['is'] === `giant-${look}`);
  document.body.classList.remove('caught', 'escaped');
  if (mood) document.body.classList.add(mood);
}

function idle(): void {
  document.body.classList.remove('finished');
  document.body.classList.add('idle');
  face('eye');
  $('scrawl').textContent = '';
  headline('Unreadable');
  $('line').textContent = 'I learn how you think. Step up and try to get past me.';
}

function hear(m: Told): void {
  if (m.level !== level) { level = m.level; drawBoard(); }
  clearTimeout(idleTimer);
  // If the game window closes in the middle of a run, do not leave a frozen run on show.
  idleTimer = window.setTimeout(idle, m.type === 'finish' ? 60_000 : 15_000);
  switch (m.type) {
    case 'idle': idle(); drawBoard(); break;
    case 'board': drawBoard(); break;
    case 'start':
      newest = undefined;
      open = null;
      document.body.classList.remove('idle', 'finished');
      $('trail').innerHTML = '';
      headline('0');
      face('eye');
      $('line').textContent = 'A new player. I know nothing about them yet.';
      $('scrawl').textContent = '';
      drawGates(m);
      break;
    case 'open':
      open = m;
      document.body.classList.remove('idle');
      headline(fmt(m.points));
      $('line').textContent = m.round === 0 ? 'I have nothing to go on yet.' : `I'm watching ${m.watching}, and I'm ${Math.round(m.sureness * 100)}% sure.`.replace('watching you and', 'watching them and').replace('your favourite', 'their favourite').replace(/you (do|switch)/, 'they $1');
      $('scrawl').textContent = '';
      face(m.look);
      drawGates(m);
      break;
    case 'reveal':
      headline(fmt(m.points));
      face(m.outcome === 'escaped' || m.outcome === 'dodged' ? 'dizzy' : 'happy', m.outcome === 'escaped' || m.outcome === 'dodged' ? 'escaped' : 'caught');
      $('line').textContent = m.outcome === 'escaped' ? 'They got past me. I thought:' : m.outcome === 'dodged' ? 'They dodged me in' : m.outcome === 'caught' ? 'Read them! Because' : 'Too slow!';
      $('scrawl').textContent = m.reason;
      $('trail').insertAdjacentHTML('beforeend', `<i class="${m.outcome}"></i>`);
      drawGates(m);
      break;
    case 'finish':
      document.body.classList.add('finished');
      face(m.choices && m.read / m.choices >= 0.45 ? 'happy' : 'dizzy');
      headline(m.verdict);
      $('line').textContent = `${fmt(m.points)} points. I read them ${m.read} of ${m.choices} times, and grabbed them ${m.caught}.`;
      $('scrawl').textContent = m.habit ? m.habit.replace('After getting caught, you', 'after a catch, they').replace('After a dodge, you', 'after a dodge, they').replace('After an escape, you', 'after an escape, they').replace(/^You /, 'they ') : 'no clear habit found';
  }
}

onCrowdMessage(hear, space);
window.addEventListener('storage', drawBoard);
const full = $('full') as HTMLButtonElement;
full.hidden = !document.fullscreenEnabled || typeof document.documentElement.requestFullscreen !== 'function';
full.addEventListener('click', () => void document.documentElement.requestFullscreen().catch(() => {}));
// The board turns over at midnight even when nobody is playing.
setInterval(drawBoard, 60_000);
setInterval(() => {
  if (!document.body.classList.contains('idle')) return;
  level = LEVEL_IDS[(LEVEL_IDS.indexOf(level) + 1) % LEVEL_IDS.length]!;
  drawBoard();
}, 9_000);
idle();
drawBoard();
goOffline();
