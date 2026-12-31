import { chooseSeconds, GAME, HAND, LESSON, LEVELS, PICTURES } from '../engine/config.ts';
import type { Hint, Reveal, Run } from '../engine/run.ts';
import type { Gate, Outcome } from '../engine/types.ts';
import { reasonText } from '../engine/words.ts';
import { GAP, LANES } from './layout.ts';
import type { Stage } from './stage.ts';

/** What the timeline needs from the rules. A `Run` has it, and so has the first-time lesson. */
export type Course = Pick<Run, 'level' | 'walls' | 'rounds' | 'index' | 'done' | 'lost' | 'abandoned' | 'open' | 'pick' | 'settle' | 'doubleUp'>;

/** With a teacher the clock stands still and the world waits for the right press. */
export interface Teacher {
  takes(gate: Gate): boolean;
  wrong(): void;
}

export interface PlayEvents<R extends Course = Run> {
  open(run: R, hint: Hint, last: Outcome | null): void;
  /** The scout was right and its hand is out. `way` is the green gate, or null when no gate was chosen in time. `seconds` is how long it takes to close. */
  hand(run: R, way: Gate | null, seconds: number): void;
  /** The wall is decided. `detail` goes with the verdict: a reaction time, the scout's reason or a tip. */
  settle(run: R, reveal: Reveal, detail: string): void;
  /** Contact: the runner tears through a gate, or the hand closes. */
  impact(run: R, reveal: Reveal): void;
  done(run: R): void;
  abandoned(): void;
}

/** The run-up before the first wall. The clock waits for it. */
const READY = 1.1;
/** Speed just after going through a gate. */
const PASS = 24;
/** How close to the wall the runner gets while time runs out. */
const BRINK = 7.5;
/** How much closer the runner creeps while a lesson waits for a press. */
const CREEP = 1.6;
/** How far from the wall the runner hangs in the air while the hand is out. */
const HANG = 5.4;
/** How high the runner hangs, on the scale of a full dive. */
const HOVER = 0.55;
/** The hand needs this long to come through the paper. */
const BURST = 0.12;
/** A grab: the hand holds the runner, then throws them over the wall. Together they are `PICTURES.grab`. */
const HOLD = 0.55;
/** How high the hand lifts the runner. */
const HOIST = 1.5;
const THROW = PICTURES.grab - HOLD;
/** One held frame on contact makes a hit feel real. The clock stops with it. */
const FREEZE = { escaped: 0.03, dodged: 0.06, caught: 0.09 } as const;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Coast, then brake evenly. At half speed on average, braking takes twice as long as coasting the same distance. */
function brake(from: number, stop: number, speed: number): (t: number) => number {
  if (stop === from) return () => stop;
  const travel = (stop - from) / speed;
  // A fast landing with little room needs a harder first step and a softer last one.
  if (2 * travel < 1.1) return (t) => stop - (stop - from) * Math.max(0, 1 - t / 1.1) ** (1.1 / travel);
  const half = Math.min(travel, 0.6, Math.max(0.3, 1.8 - travel));
  return (t) => t < travel - half ? from + speed * t
    : stop - speed * Math.max(0, travel + half - t) ** 2 / (4 * half);
}

/** Moves one run through time. All rules live in `Run`; all drawing lives in `Stage`. */
export class Play<R extends Course = Run> {
  readonly run: R;
  private readonly stage: Stage;
  private readonly on: PlayEvents<R>;
  private readonly teacher: Teacher | null;
  private phase: 'ready' | 'open' | 'dash' | 'lunge' | 'roll' | 'hold' | 'toss' | 'kept' | 'pause' | 'over' = 'ready';
  private t = 0;
  private from = 0;
  private fromLane = 0;
  private seconds: number = GAME.seconds;
  private still = 0;
  private arrival = 0;
  private braking: ((t: number) => number) | null = null;
  private reveal: Reveal | null = null;
  /** The wall being played out, the gate the hand came through, and the gates beside it. */
  private wall = 0;
  private gate: Gate = 1;
  private open: Gate | null = null;
  private shutGate: Gate | null = null;
  /** Seconds the player has to dodge. */
  private limit = 0;
  /** Where the runner hangs while the hand is out. */
  private hang = 0;
  /** How long the hand holds the runner this time. */
  private holdFor: number = HOLD;
  /** A press that came just before the next wall opened. */
  private early: Gate | null = null;

  constructor(run: R, stage: Stage, on: PlayEvents<R>, teacher: Teacher | null = null) {
    this.run = run;
    this.stage = stage;
    this.on = on;
    this.teacher = teacher;
    stage.reset(this.run.walls);
    this.from = -9;
    stage.distance = this.from;
  }

  get choosing(): boolean {
    return this.phase === 'open' && (!this.teacher || this.t >= LESSON.reply);
  }

  get secondsLeft(): number {
    return this.seconds;
  }

  /** Seconds left to choose at this wall. */
  private get choiceLeft(): number {
    return chooseSeconds(this.run.index, this.run.level) - this.t;
  }

  /** 1 down to 0 while choosing. */
  get timeLeft(): number {
    return this.phase === 'open' ? 1 - this.t / chooseSeconds(this.run.index, this.run.level) : this.phase === 'ready' ? 1 : 0;
  }

  /** The green gate while a dodge is still possible, otherwise null. */
  get way(): Gate | null {
    return this.phase === 'lunge' ? this.open : null;
  }

  /** The wall being played, and the gate the giant guessed there. Null until the player has chosen or the time is over: before that nobody may know it. */
  get guessed(): { wall: number; gate: Gate; right: boolean | null } | null {
    if (this.phase === 'dash') return { wall: this.wall, gate: this.reveal!.round.guess, right: false };
    // With no choice made in time, the guess was neither right nor wrong.
    return this.phase === 'lunge' || this.phase === 'roll' || this.phase === 'hold' ? { wall: this.wall, gate: this.gate, right: this.open === null ? null : true } : null;
  }

  /** The gate that shut when the hand came out. */
  get shut(): Gate | null {
    return this.phase === 'lunge' ? this.shutGate : null;
  }

  /** Seconds since the hand came out. */
  get handTime(): number {
    return this.phase === 'lunge' ? Math.max(0, this.t) : 0;
  }

  /** 0 to 1 as the time to dodge runs out. */
  get danger(): number {
    return this.way === null ? 0 : Math.min(1, Math.max(0, this.t) / this.limit);
  }

  /** `lag` is the time from the last frame to the press, in seconds, so a reaction is timed from the key and not from the frame. */
  choose(gate: Gate, lag = 0): void {
    if (this.teacher) { this.learn(gate, this.teacher); return; }
    const open = this.phase === 'open';
    // Time ran out before this press, inside the same frame. The next update plays that out.
    if (open && lag >= Math.min(this.choiceLeft, this.seconds)) return;
    if ((open || this.phase === 'lunge') && this.seconds - lag <= GAME.doubleSeconds) this.run.doubleUp();
    if (open) this.commit(gate, lag);
    else if (this.phase === 'lunge') this.react(gate, lag);
    else if (this.phase === 'pause' || (this.phase === 'dash' && this.t >= PICTURES.dash - PICTURES.pause)) this.early = gate;
  }

  /** Only the press that was asked for does something, and only once there was time to see why. */
  private learn(gate: Gate, teacher: Teacher): void {
    if (this.choosing) {
      if (teacher.takes(gate)) this.commit(gate, 0); else teacher.wrong();
    } else if (this.phase === 'lunge' && this.t >= LESSON.handReply) {
      if (gate === this.open) this.react(gate, 0); else teacher.wrong();
    }
  }

  update(dt: number): void {
    const s = this.stage;
    if (this.still > 0) {
      this.still -= dt;
      s.frozen = this.still > 0;
      return;
    }
    if (this.phase === 'over') {
      if (this.braking) {
        this.t += dt;
        s.distance = this.braking(this.t);
        s.lane = this.t < 1 ? this.fromLane * (1 - this.t) ** 4 : 0;
      } else {
        s.distance += dt * 16;
        s.lane += (0 - s.lane) * Math.min(1, dt * 4);
      }
      s.leap = Math.max(0, s.leap - dt * 5);
      return;
    }
    if (this.phase !== 'ready' && this.phase !== 'kept' && !this.teacher) {
      // When both clocks run out in one frame, the one that ran out first decides.
      const missed = this.phase === 'open' && this.choiceLeft < this.seconds;
      const left = this.seconds;
      this.seconds = Math.max(0, left - dt);
      if (this.seconds <= GAME.doubleSeconds) this.run.doubleUp();
      // Out of time between walls ends the run. A wall that is under way is played out and counts.
      if (this.seconds <= 0 && this.phase === 'open' && !missed) {
        // The next approach may not have had a single frame yet.
        const speed = this.t === 0 ? this.arrival : ((this.run.index + 1) * GAP - BRINK - this.from) / chooseSeconds(this.run.index, this.run.level);
        s.distance += speed * left;
        this.finish(speed, dt - left);
        return;
      }
    }
    this.t += dt;
    s.light(this.seconds);
    s.burn(this.run.index, this.phase === 'open' && !this.teacher ? this.timeLeft : 0);
    const wallAt = (this.wall + 1) * GAP;
    switch (this.phase) {
      case 'ready':
        s.distance = this.from * (1 - Math.min(1, this.t / READY));
        if (this.t >= READY) this.next(-this.from / READY);
        break;
      case 'open': {
        const k = this.teacher ? 1 - (1 - Math.min(1, this.t / LESSON.approach)) ** 2 : Math.min(1, this.t / chooseSeconds(this.run.index, this.run.level));
        s.distance = this.from + ((this.run.index + 1) * GAP - BRINK - this.from) * k;
        // While a lesson waits, the runner keeps creeping on, slower and slower.
        if (this.teacher) s.distance += CREEP * (1 - Math.exp(-Math.max(0, this.t - LESSON.approach) / 4));
        s.lane += (0 - s.lane) * Math.min(1, dt * 6);
        s.leap = Math.max(0, s.leap - dt * 5);
        if (k >= 1 && !this.teacher) this.miss();
        break;
      }
      case 'dash': {
        const k = Math.min(1, Math.max(0, this.t) / (this.teacher ? LESSON.dash : PICTURES.dash));
        s.leap = ease(k);
        s.distance = this.from + (wallAt - 0.6 - this.from) * k ** 1.4;
        s.lane = this.fromLane + (LANES[this.gate] - this.fromLane) * ease(Math.min(1, k * 1.5));
        if (k >= 1) this.through();
        break;
      }
      case 'lunge': {
        // The runner has jumped at the gate and hangs there, in real time, while the hand comes.
        const out = Math.min(1, Math.max(0, this.t) / BURST), jump = 1 - (1 - out) ** 3;
        s.distance = this.from + (this.hang - this.from) * jump;
        if (this.open !== null) s.lane = this.fromLane + (LANES[this.gate] - this.fromLane) * jump;
        s.leap = HOVER;
        s.lift = s.calm ? 0 : Math.sin(Math.max(0, this.t) * 7) * 0.07;
        s.reach(out, Math.min(this.teacher ? LESSON.handStops : 1, Math.max(0, this.t - BURST) / Math.max(0.01, this.limit - BURST)), this.open === null);
        if (this.t < this.limit || this.teacher) break;
        if (this.open === null) this.seize(this.reveal!);
        else this.caught('');
        break;
      }
      case 'roll': {
        const k = Math.min(1, this.t / PICTURES.dodge);
        s.distance = this.from + (wallAt - 0.6 - this.from) * k ** 1.4;
        s.lane = this.fromLane + (LANES[this.open!] - this.fromLane) * ease(Math.min(1, k * 1.25));
        s.roll = s.calm ? 0 : Math.sign(LANES[this.open!] - this.fromLane) * ease(k);
        s.leap = HOVER + (1 - HOVER) * k;
        s.lift = 0;
        s.slip(k);
        if (k >= 1) {
          s.roll = 0;
          s.release();
          this.through();
        }
        break;
      }
      case 'hold':
        s.lift = s.calm ? 0 : HOIST * (1 - (1 - Math.min(1, this.t / 0.16)) ** 3) + Math.sin(this.t * 46) * 0.06 * (1 - this.t / this.holdFor);
        s.lane = this.fromLane + (s.calm ? 0 : Math.sin(this.t * 38) * 0.09 * (1 - this.t / this.holdFor));
        if (this.t < this.holdFor) break;
        if (this.run.lost) this.keep();
        else this.go('toss');
        break;
      case 'kept':
        // It is over. The runner hangs in the fist and swings a little.
        s.lift = s.calm ? 0 : HOIST + Math.sin(this.t * 2.1) * 0.05;
        s.lane = this.fromLane + (s.calm ? 0 : Math.sin(this.t * 1.7) * 0.05);
        break;
      case 'toss': {
        const k = Math.min(1, this.t / THROW), arc = Math.sin(Math.PI * k ** 1.6);
        // Up, over the top of the wall and down behind it.
        s.distance = this.from + (wallAt + 2.4 - this.from) * k;
        s.flip = s.calm ? 0 : k;
        s.lift = arc * (s.calm ? 7.2 : 3.6) + (s.calm ? 0 : HOIST * (1 - k));
        s.toss(k);
        if (k >= 1) {
          s.flip = s.lift = 0;
          s.release();
          this.next((s.distance - this.from) / THROW, this.t - THROW);
        }
        break;
      }
      case 'pause':
        s.distance += dt * PASS;
        s.leap = Math.max(0, s.leap - dt * 5);
        if (this.t >= PICTURES.pause) this.next();
        break;
    }
  }

  private go(phase: Play['phase']): void {
    this.phase = phase;
    this.t = 0;
    this.from = this.stage.distance;
    this.fromLane = this.stage.lane;
  }

  /** The scout locks its guess here. Nothing on screen may know it until a gate is chosen. */
  private next(speed = PASS, elapsed = 0): void {
    if (this.run.abandoned) {
      this.go('over');
      this.on.abandoned();
      return;
    }
    if (this.run.done || this.seconds <= 0) {
      this.finish(speed, elapsed);
      return;
    }
    this.arrival = speed;
    const last = this.run.rounds.at(-1)?.outcome ?? null;
    const hint = this.run.open();
    this.wall = this.run.index;
    this.open = this.shutGate = this.reveal = null;
    this.stage.think(hint, last);
    this.go('open');
    this.on.open(this.run, hint, last);
    const early = this.early;
    this.early = null;
    if (early !== null) this.commit(early, 0);
  }

  private commit(choice: Gate, lag: number): void {
    const pick = this.run.pick(choice);
    this.gate = choice;
    if (pick.hand) {
      this.limit = pick.ms! / 1000;
      this.holdFor = HOLD;
      this.strike(choice, pick.open, lag);
      return;
    }
    this.reveal = this.run.settle(null);
    this.stage.revealScout(this.wall, this.reveal.round.guess);
    this.on.settle(this.run, this.reveal, '');
    this.stage.slow = !!this.teacher;
    this.go('dash');
    // The dash is timed from the press, like the hand.
    this.t = -lag;
  }

  /** Nobody chose. The hand comes through the gate the scout guessed and takes the runner. */
  private miss(): void {
    this.run.pick(null);
    this.reveal = this.run.settle(null);
    this.penalty();
    // The burst comes out of the hold, so a frozen wall takes as long as any other grab.
    this.limit = BURST;
    this.holdFor = HOLD - BURST;
    this.strike(this.reveal.round.guess, null, 0);
    this.on.settle(this.run, this.reveal, 'pick faster');
  }

  private strike(gate: Gate, way: Gate | null, lag: number): void {
    this.gate = gate;
    this.open = way;
    this.shutGate = way === null ? null : ([0, 1, 2] as Gate[]).find((g) => g !== gate && g !== way)!;
    this.go('lunge');
    // The hand is on screen from the next frame. The time since the press already counts.
    this.t = -lag;
    this.hang = Math.max(this.from, (this.wall + 1) * GAP - HANG);
    this.stage.slow = true;
    this.stage.strike(this.wall, gate, way, this.shutGate);
    this.on.hand(this.run, way, this.limit);
  }

  /** A press while the hand is out. The chosen gate does nothing. Only the green gate, and not too soon, gets away. */
  private react(gate: Gate, lag: number): void {
    if (this.open === null || gate === this.gate) return;
    const seconds = Math.max(0, this.t + lag);
    if (gate !== this.open) {
      this.caught('');
      return;
    }
    const reveal = this.run.settle(seconds * 1000);
    if (reveal.round.outcome !== 'dodged') {
      this.taken(reveal, seconds < HAND.tooSoonSeconds ? 'too early, wait for green' : '');
      return;
    }
    this.reveal = reveal;
    this.stage.slow = false;
    this.stage.dodge(reveal.round.points);
    this.stage.wear(reveal.streak);
    this.on.settle(this.run, reveal, `${Math.round(seconds * 1000)} ms`);
    this.freeze('dodged');
    this.go('roll');
  }

  private caught(detail: string): void {
    this.taken(this.run.settle(null), detail);
  }

  private taken(reveal: Reveal, detail: string): void {
    this.reveal = reveal;
    this.penalty();
    const before = this.run.rounds.at(-2);
    this.on.settle(this.run, reveal, detail || reasonText(reveal.read, reveal.round, before?.choice ?? null, before?.outcome ?? null));
    this.seize(reveal);
  }

  private seize(reveal: Reveal): void {
    this.stage.slow = false;
    this.stage.lift = 0;
    this.stage.seize();
    this.stage.wear(reveal.streak);
    this.on.impact(this.run, reveal);
    this.freeze('caught');
    this.go('hold');
  }

  /** The runner goes through the paper. */
  private through(): void {
    const { round, streak } = this.reveal!;
    this.stage.slow = false;
    // A dodge pays its prize, not the coin.
    const coin = round.outcome === 'escaped' && round.choice === round.coin ? (round.big ? 'big' : 'small') : 'none';
    this.stage.burst(this.wall, round.outcome === 'dodged' ? this.open! : round.choice!, coin);
    this.stage.wear(streak);
    this.on.impact(this.run, this.reveal!);
    if (round.outcome === 'escaped') this.freeze('escaped');
    this.go('pause');
  }

  private freeze(hit: keyof typeof FREEZE): void {
    if (this.stage.calm) return;
    this.still = FREEZE[hit];
    this.stage.frozen = true;
  }

  private penalty(): void {
    this.seconds = Math.max(0, this.seconds - LEVELS[this.run.level].penaltySeconds);
    if (this.seconds <= GAME.doubleSeconds) this.run.doubleUp();
  }

  private keep(): void {
    this.stage.keep();
    this.go('kept');
    // Somebody who never chose a gate has walked away.
    if (this.run.rounds.every((r) => r.choice === null)) this.on.abandoned();
    else this.on.done(this.run);
  }

  private finish(speed: number, elapsed: number): void {
    const stop = this.stage.finish(speed, !!this.teacher);
    this.go('over');
    if (stop != null) {
      this.braking = brake(this.from, stop, speed);
      this.t = elapsed;
      this.stage.distance = this.braking(elapsed);
    }
    this.on.done(this.run);
  }
}
