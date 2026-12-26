import { chooseSeconds, GAME, PICTURES } from '../engine/config.ts';
import { Run, type Hint, type Reveal } from '../engine/run.ts';
import type { Gate, Outcome } from '../engine/types.ts';
import { GAP, LANES, type Stage } from './stage.ts';

export interface PlayEvents {
  open(run: Run, hint: Hint, last: Outcome | null): void;
  /** The choice is in. The scout's guess may be shown from here on. */
  commit(run: Run, reveal: Reveal): void;
  /** The runner reaches the wall. */
  impact(run: Run, reveal: Reveal): void;
  done(run: Run): void;
  abandoned(): void;
}

/** How close to the wall the runner gets while time runs out. */
const BRINK = 7.5;
const READY = 1.3;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Moves one run through time. All rules live in `Run`; all drawing lives in `Stage`. */
export class Play {
  readonly run: Run;
  private stage: Stage;
  private on: PlayEvents;
  private phase: 'ready' | 'open' | 'dash' | 'after' | 'over' = 'ready';
  private t = 0;
  private from = 0;
  private fromLane = 0;
  private dash = 0.4;
  private reveal: Reveal | null = null;
  private hold = 0;
  private seconds: number = GAME.seconds;

  constructor(seed: number, stage: Stage, on: PlayEvents) {
    this.run = new Run(seed);
    this.stage = stage;
    this.on = on;
    stage.reset(this.run.walls);
    this.from = -9;
    stage.distance = this.from;
  }

  get choosing(): boolean {
    return this.phase === 'open';
  }

  get secondsLeft(): number {
    return this.seconds;
  }

  /** 1 down to 0 while choosing. */
  get timeLeft(): number {
    return this.phase === 'open' ? 1 - this.t / chooseSeconds(this.run.index) : this.phase === 'ready' ? 1 : 0;
  }

  choose(gate: Gate): void {
    if (this.phase === 'open') this.commit(gate);
  }

  update(dt: number): void {
    if (this.phase === 'over') return;
    this.seconds = Math.max(0, this.seconds - dt);
    if (this.seconds <= GAME.doubleSeconds) this.run.doubleUp();
    if (this.seconds <= 0) {
      this.finish();
      return;
    }
    // One held beat on contact. It is what makes a hit feel like a hit.
    if (this.hold > 0) {
      this.hold -= dt;
      this.t += dt;
      return;
    }
    this.t += dt;
    const s = this.stage;
    s.burn(this.run.index, this.phase === 'open' ? this.timeLeft : 0);
    if (this.phase !== 'dash' && s.leap > 0) s.leap = Math.max(0, s.leap - dt * 5);
    // Early in a somersault the next wall may already be open, so finish it on its own clock.
    if (s.flip > 0) {
      s.flip += dt / 0.62;
      if (s.flip >= 1) s.flip = 0;
    }
    switch (this.phase) {
      case 'ready':
        s.distance = this.from * (1 - Math.min(1, this.t / READY));
        if (this.t >= READY) this.open();
        break;
      case 'open': {
        const k = Math.min(1, this.t / chooseSeconds(this.run.index));
        const goal = (this.run.index + 1) * GAP - BRINK;
        s.distance = this.from + (goal - this.from) * k;
        s.lane += (0 - s.lane) * Math.min(1, dt * 6);
        if (k >= 1) this.commit(null);
        break;
      }
      case 'dash': {
        const k = Math.min(1, this.t / this.dash);
        s.leap = ease(k);
        const goal = this.run.index * GAP - 0.6;
        s.distance = this.from + (goal - this.from) * k ** 1.4;
        const to = this.reveal!.round.choice === null ? this.fromLane : LANES[this.reveal!.round.choice];
        s.lane = this.fromLane + (to - this.fromLane) * ease(Math.min(1, k * 1.5));
        if (k >= 1) this.impact();
        break;
      }
      case 'after': {
        const caught = this.reveal!.round.outcome === 'caught' || this.reveal!.round.outcome === 'froze';
        s.distance += dt * (caught ? 13 : 24);
        if (this.t >= (caught ? PICTURES.grab + PICTURES.pause : PICTURES.pause)) this.next();
        break;
      }
    }
  }

  private go(phase: Play['phase']): void {
    this.phase = phase;
    this.t = 0;
    this.from = this.stage.distance;
    this.fromLane = this.stage.lane;
  }

  private open(): void {
    const last = this.run.rounds.at(-1)?.outcome ?? null;
    const hint = this.run.open();
    this.stage.think(this.run.index, hint, last);
    this.go('open');
    this.on.open(this.run, hint, last);
  }

  private commit(choice: Gate | null): void {
    const index = this.run.index;
    this.run.pick(choice);
    this.reveal = this.run.settle(null);
    if (this.reveal.round.outcome === 'caught' || this.reveal.round.outcome === 'froze') {
      this.seconds = Math.max(0, this.seconds - GAME.penaltySeconds);
      if (this.seconds <= GAME.doubleSeconds) this.run.doubleUp();
    }
    this.go('dash');
    this.dash = PICTURES.dash;
    this.stage.revealScout(index, this.reveal.round.guess, this.reveal.round.outcome === 'caught');
    this.on.commit(this.run, this.reveal);
  }

  private impact(): void {
    const { round, streak } = this.reveal!;
    const index = this.run.index - 1;
    if (round.outcome === 'escaped' || round.outcome === 'dodged') {
      this.stage.burst(index, round.choice!, round.choice === round.coin ? (round.big ? 'big' : 'small') : 'none');
    } else {
      this.stage.crash(index, round.choice);
      this.stage.flip = 0.001;
      this.stage.leap = 0;
    }
    this.hold = this.stage.calm ? 0 : round.outcome === 'escaped' || round.outcome === 'dodged' ? 0.035 : 0.1;
    this.stage.wear(streak);
    this.go('after');
    this.on.impact(this.run, this.reveal!);
  }

  private next(): void {
    if (this.run.abandoned) {
      this.go('over');
      this.on.abandoned();
    } else if (this.run.done) this.finish();
    else this.open();
  }

  private finish(): void {
    if (this.phase === 'over') return;
    this.go('over');
    this.on.done(this.run);
  }
}
