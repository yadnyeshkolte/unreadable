import './crowd.css';
import { GAME } from '../engine/config.ts';
import { GATES } from '../engine/types.ts';
import { dayOf, openBoard } from '../shared/board.ts';
import { boardHtml } from '../shared/boardView.ts';
import { onCrowdMessage, type CrowdMessage } from '../shared/channel.ts';
import { goOffline } from '../shared/offline.ts';
import { fmt } from '../shared/reportView.ts';

const $ = (id: string) => document.getElementById(id)!;
const space = new URLSearchParams(location.search).has('soak') ? 'soak.' : '';
const board = openBoard(space);
const seen = new Set(board.day(dayOf(Date.now())).map((e) => e.id));
const ARROW = ['left', 'up', 'right'].map((d) => `<i class="arrow ${d}"></i>`);
const SCOUT = '<svg viewBox="0 0 100 120"><path fill="#4a5599" d="M22 120V84c0-14 12-22 28-22s28 8 28 22v36z"/><path fill="#d90f60" d="M46 64h8v56h-8zM26 34a24 22 0 0 1 48 0l10 5H26z"/><circle cx="50" cy="45" r="20" fill="#ffd9bd"/><path fill="#d90f60" d="M27 34a23 21 0 0 1 46 0l12 5H27z"/><circle cx="41" cy="47" r="9" fill="#141b41"/><circle cx="59" cy="47" r="9" fill="#141b41"/><circle cx="41" cy="47" r="5" fill="#bfe6f7"/><circle cx="59" cy="47" r="5" fill="#bfe6f7"/><path d="M24 84L4 58M76 84l20-26" stroke="#4a5599" stroke-width="11" stroke-linecap="round"/></svg>';

let newest: string | undefined;
let idleTimer = 0;
let open: Extract<CrowdMessage, { type: 'open' }> | null = null;

function drawBoard(): void {
  const list = board.day(dayOf(Date.now()));
  const fresh = list.find((e) => !seen.has(e.id));
  if (fresh) newest = fresh.id;
  for (const e of list) seen.add(e.id);
  $('board').innerHTML = boardHtml(list, 10, newest);
}

function drawGates(m: CrowdMessage): void {
  $('gates').innerHTML = GATES.map((g) => {
    const coin = open?.coin === g ? `<span class="disc${open.big ? ' big' : ''}"></span>` : '';
    if (m.type !== 'reveal') return `<div class="gate">${ARROW[g]}${coin}</div>`;
    const scout = m.guess === g;
    const you = m.choice === g ? `<span class="you">${m.outcome === 'caught' ? 'Caught' : 'Through'}</span>` : '';
    return `<div class="gate${scout ? ' torn' : ''}">${scout ? SCOUT : ARROW[g]}${coin}${you}</div>`;
  }).join('');
}

function idle(): void {
  document.body.classList.remove('finished');
  document.body.classList.add('idle');
  $('headline').textContent = 'Unreadable';
  $('sub').textContent = 'Get past the scout. It learns how you think. Step up and play.';
}

function hear(m: CrowdMessage): void {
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
      $('trail').innerHTML = '<i></i>'.repeat(GAME.rounds);
      $('headline').textContent = '0';
      $('sub').textContent = 'New player. The scout knows nothing about them yet.';
      $('scrawl').textContent = '';
      drawGates(m);
      break;
    case 'open':
      open = m;
      document.body.classList.remove('idle');
      $('headline').textContent = fmt(m.points);
      $('sub').textContent = m.round === 0 ? 'The scout has nothing to go on yet.' : `The scout is watching ${m.watching}, and is ${Math.round(m.sureness * 100)}% sure.`.replace('watching you and', 'watching the player and').replace('your favourite', 'their favourite').replace(/you (do|switch)/, 'they $1');
      $('scrawl').textContent = '';
      drawGates(m);
      break;
    case 'reveal':
      $('headline').textContent = fmt(m.points);
      $('scrawl').textContent = m.reason;
      $('trail').children[m.round]?.classList.add(m.outcome);
      drawGates(m);
      break;
    case 'finish':
      document.body.classList.add('finished');
      $('headline').textContent = m.verdict;
      $('sub').textContent = `${fmt(m.points)} points. The scout was right ${m.caught} of ${m.choices} times.`;
      $('scrawl').textContent = m.habit ? m.habit.replace('After getting caught, you', 'after a catch, they').replace('After an escape, you', 'after an escape, they').replace(/^You /, 'they ') : 'no clear habit found';
  }
}

onCrowdMessage(hear, space);
window.addEventListener('storage', drawBoard);
$('full').addEventListener('click', () => void document.documentElement.requestFullscreen().catch(() => {}));
// The board turns over at midnight even when nobody is playing.
setInterval(drawBoard, 60_000);
idle();
drawBoard();
goOffline();
