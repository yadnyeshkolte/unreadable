import type { Level } from '../engine/types.ts';

/** Plays the sound pack. `scripts/sounds.py` and `sounds_more.py` make every file from maths, so nothing here is borrowed. */
const STEMS = ['drums', 'bass', 'hats', 'lead', 'hype'] as const;
const HITS = ['laugh', 'roar', 'huh', 'nooo', 'cheer', 'gasp', 'groan', 'punch', 'slam', 'slip', 'miss', 'clang', 'stab', 'coin', 'big-coin', 'heart', 'tick', 'horn', 'rip-1', 'rip-2', 'rip-3'] as const;
type Hit = (typeof HITS)[number];
/** What each game has of its own, in a folder. Everything else is shared. Nobody watches on the storm bridge, so thunder and ice take the place of the audience. */
const OWN: Record<Level, readonly string[]> = {
  castle: [],
  heist: [...STEMS, 'murmur', 'laugh', 'roar', 'huh', 'nooo', 'punch', 'slam', 'slip', 'stab', 'horn', 'rip-1', 'rip-2', 'rip-3'],
  storm: [...STEMS, 'murmur', 'laugh', 'roar', 'huh', 'nooo', 'cheer', 'gasp', 'groan', 'punch', 'slam', 'slip', 'stab', 'horn', 'heart', 'rip-1', 'rip-2', 'rip-3'],
};
/** Eight bars at 140 beats per minute, and a loop that starts inside the file, past any silence MP3 adds. */
const BAR = (60 / 140) * 4, SONG = BAR * 8, IN = 0.2, MURMUR = 7;
/** How much faster the music runs at the end of a run. */
const RUSH = 0.16;
/** On the home screen the music plays as if from behind the gates: fewer instruments, softer and duller, so a run still opens up. */
const HOME = { layer: 3, loud: 0.55, bright: 3200 }, RUN = { loud: 0.85, bright: 18000 };
/** Which multiplier brings in which instrument. The harder two games start with their tune, because a run there can be over before x3. */
const JOINS: Record<Level, Record<(typeof STEMS)[number], number>> = {
  castle: { drums: 1, bass: 1, hats: 2, lead: 3, hype: 4 },
  heist: { drums: 1, bass: 1, lead: 1, hats: 2, hype: 3 },
  storm: { drums: 1, bass: 1, lead: 1, hype: 2, hats: 3 },
};

interface Loop { src: AudioBufferSourceNode; gain: GainNode }

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private music!: GainNode;
  /** Slow motion closes this, as if the whole hall went under water. */
  private ear!: BiquadFilterNode;
  private files = new Map<string, ArrayBuffer>();
  private readonly asked = new Set<string>();
  private level: Level = 'castle';
  private buffers = new Map<string, AudioBuffer>();
  private song: Loop[] = [];
  private crowd: Loop | null = null;
  private riser: GainNode | null = null;
  private beats: ReturnType<typeof setTimeout>[] = [];
  private under = false;
  private wanted = false;
  private lobby = false;
  private touched = -Infinity;
  /** Which song is playing, by game. */
  private songOf: Level | null = null;
  /** Called when the browser lets sound through, or stops it. */
  changed: () => void = () => {};
  /** 0 to 1: how far through the run. The music speeds up with it. */
  heat = 0;
  #layer = 1;
  #on: boolean;

  constructor(on: boolean) {
    this.#on = on;
    // Fetched at once, decoded on the first press, because browsers only allow sound after one.
    for (const name of [...STEMS, ...HITS, 'murmur']) this.fetch(name);
  }

  private fetch(name: string): void {
    if (this.asked.has(name)) return;
    this.asked.add(name);
    void fetch(`${import.meta.env.BASE_URL}sound/${name}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.statusText))))
      .then((b) => { this.files.set(name, b); this.decode(name); })
      .catch(() => this.missing(name));
  }

  /** A missing sound must never stop the game. It is asked for again before the next run. */
  private missing(name: string): void {
    this.asked.delete(name);
    if (this.wanted && !this.song.length) this.begin();
  }

  /** Every game has its own music and its own hunter. */
  play(level: Level): void {
    this.level = level;
    for (const name of [...STEMS, ...HITS, 'murmur']) this.fetch(name);
    for (const name of OWN[level]) this.fetch(`${level}/${name}`);
  }

  /** This game's own version of a sound, or the shared one while that is missing. */
  private find(name: string): AudioBuffer | undefined {
    return (OWN[this.level].includes(name) ? this.buffers.get(`${this.level}/${name}`) : undefined) ?? this.buffers.get(name);
  }

  get on() { return this.#on; }
  set on(value: boolean) {
    this.#on = value;
    if (this.ctx) this.out.gain.setTargetAtTime(value ? 0.85 : 0, this.ctx.currentTime, 0.02);
  }

  /** 1 to 5. More instruments join as the multiplier climbs. */
  get layer() { return this.#layer; }
  set layer(value: number) {
    this.#layer = value;
    this.mix(0.05);
  }

  wake(touched = false): void {
    if (touched) this.touched = performance.now();
    if (this.ctx) {
      if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => {});
      return;
    }
    try {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
    } catch {
      return;
    }
    const c = this.ctx;
    c.addEventListener('statechange', () => this.changed());
    const press = c.createDynamicsCompressor();
    press.threshold.value = -14;
    press.ratio.value = 5;
    press.attack.value = 0.002;
    press.release.value = 0.16;
    this.out = c.createGain();
    this.out.gain.value = this.#on ? 0.85 : 0;
    this.music = c.createGain();
    this.music.gain.value = RUN.loud;
    this.ear = c.createBiquadFilter();
    this.ear.type = 'lowpass';
    this.ear.frequency.value = RUN.bright;
    this.ear.Q.value = 1.4;
    this.music.connect(this.ear).connect(this.out);
    // The browser's compressor adds loudness of its own, so take it off again, with a last hard stop just under full.
    const trim = c.createGain(), stop = c.createDynamicsCompressor();
    trim.gain.value = 0.5;
    stop.threshold.value = -6;
    stop.knee.value = 0;
    stop.ratio.value = 20;
    stop.attack.value = 0.001;
    stop.release.value = 0.08;
    const last = c.createGain();
    last.gain.value = 0.72;
    this.out.connect(press).connect(trim).connect(stop).connect(last).connect(c.destination);
    for (const name of this.files.keys()) this.decode(name);
  }

  private decode(name: string): void {
    const raw = this.files.get(name);
    if (!this.ctx || !raw) return;
    this.files.delete(name);
    void this.ctx.decodeAudioData(raw).then((b) => {
      this.buffers.set(name, b);
      if (this.wanted && !this.song.length) this.begin();
    }).catch(() => this.missing(name));
  }

  /** The browser lets sound through. */
  get live() { return this.ctx?.state === 'running'; }
  get playing() { return this.live && this.#on && this.song.length ? `${this.lobby ? 'home' : 'run'} ${this.songOf}` : ''; }

  /** Nobody wants music from a page they cannot see. */
  hush(quiet: boolean): void {
    if (!this.ctx) return;
    if (quiet) void this.ctx.suspend().catch(() => {});
    else this.wake();
  }

  /** The music between runs. It carries on from one screen to the next. */
  home(): void {
    if (this.lobby && this.wanted && this.songOf === this.level) return;
    this.surface();
    this.wanted = this.lobby = true;
    this.#layer = HOME.layer;
    this.heat = 0;
    this.begin();
  }

  start(): void {
    // The lesson can be skipped while the hand is out, and its heartbeat must not run on into the game.
    this.surface();
    this.wanted = true;
    this.lobby = false;
    this.#layer = 1;
    this.heat = 0;
    this.begin();
  }

  /** The folder to play a whole song from, or null while it is still on its way. The shared song steps in only when this game's own cannot be had, and the two are never mixed. */
  private record(): string | null {
    for (const from of OWN[this.level].includes('murmur') ? [`${this.level}/`, ''] : ['']) {
      const parts = [...STEMS, 'murmur'].map((n) => from + n);
      if (parts.every((n) => this.buffers.has(n))) return from;
      if (parts.every((n) => this.asked.has(n))) return null;
    }
    return null;
  }

  /** Every instrument starts on the same sample and only its volume changes, so they never drift apart. */
  private begin(): void {
    if (!this.ctx) return;
    this.halt(0.02);
    const from = this.record();
    if (from === null) return;
    const { loud, bright } = this.lobby ? HOME : RUN, t = this.ctx.currentTime;
    this.songOf = this.level;
    this.music.gain.setTargetAtTime(loud, t, 0.03);
    this.ear.frequency.setTargetAtTime(bright, t, 0.05);
    const at = this.ctx.currentTime + 0.04;
    this.song = STEMS.map((n) => this.loop(from + n, SONG, at, this.music));
    this.crowd = this.loop(`${from}murmur`, MURMUR, at, this.ear);
    this.mix(0.01);
  }

  private loop(name: string, length: number, at: number, to: AudioNode): Loop {
    const src = this.ctx!.createBufferSource(), gain = this.ctx!.createGain();
    src.buffer = this.buffers.get(name)!;
    src.loop = true;
    src.loopStart = IN;
    src.loopEnd = IN + length;
    gain.gain.value = 0;
    src.connect(gain).connect(to);
    src.start(at, IN);
    return { src, gain };
  }

  private mix(speed: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.song.forEach((l, i) => l.gain.gain.setTargetAtTime(this.#layer >= JOINS[this.level][STEMS[i]!] ? 1 : 0, t, speed));
    this.crowd?.gain.gain.setTargetAtTime(0.1 + this.#layer * 0.035, t, 0.2);
  }

  private halt(fade: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const l of this.crowd ? [...this.song, this.crowd] : this.song) {
      l.gain.gain.setTargetAtTime(0, t, fade);
      if (this.ctx.state === 'running') l.src.stop(t + fade * 6 + 0.02);
      else l.src.stop();
    }
    this.song = [];
    this.songOf = this.crowd = null;
  }

  stop(): void {
    this.wanted = false;
    this.surface();
    this.halt(0.12);
  }

  /** Call every frame. Time pressure is a slow climb in speed, not a switch. */
  tick(): void {
    if (!this.ctx || this.under) return;
    const rate = 1 + RUSH * this.heat;
    for (const l of this.song) if (Math.abs(l.src.playbackRate.value - rate) > 0.002) l.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.1);
  }

  private get effectsMayBePlanned(): boolean { return this.ctx?.state === 'running' || performance.now() - this.touched < 500; }

  private hit(name: Hit, loud = 1, rate = 1, when = 0): void {
    const buffer = this.find(name);
    if (!this.ctx || !this.effectsMayBePlanned || !buffer) return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    gain.gain.value = loud * 0.72;
    src.connect(gain).connect(this.out);
    src.start(this.ctx.currentTime + when);
  }

  /** The hand is out. The music winds down like a stopped record, and all that is left is a heart and a climbing note. */
  hand(seconds: number): void {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    this.under = true;
    this.ear.frequency.cancelScheduledValues(t);
    this.ear.frequency.setTargetAtTime(260, t, 0.025);
    for (const l of this.song) { l.src.playbackRate.cancelScheduledValues(t); l.src.playbackRate.setTargetAtTime(0.42, t, 0.05); }
    this.hit('punch', 1);
    this.hit('roar', 0.8, 1 + Math.random() * 0.08, 0.02);
    this.hit('gasp', 0.5, 1, 0.03);
    for (let at = 0.16; at < seconds - 0.05; at += 0.3) this.beats.push(setTimeout(() => this.hit('heart', 0.9), at * 1000));
    if (!this.effectsMayBePlanned) return;
    const osc = c.createOscillator(), low = c.createBiquadFilter(), gain = this.riser = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(130, t);
    osc.frequency.exponentialRampToValueAtTime(780, t + seconds);
    low.type = 'lowpass';
    low.frequency.value = 1500;
    gain.gain.setValueAtTime(0.02, t);
    gain.gain.exponentialRampToValueAtTime(0.15, t + seconds);
    osc.connect(low).connect(gain).connect(this.out);
    osc.start(t);
    osc.stop(t + seconds + 0.1);
  }

  private surface(): void {
    this.beats.forEach(clearTimeout);
    this.beats = [];
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.riser?.gain.cancelScheduledValues(t);
    this.riser?.gain.setTargetAtTime(0, t, 0.01);
    this.riser = null;
    if (!this.under) return;
    this.under = false;
    this.ear.frequency.cancelScheduledValues(t);
    this.ear.frequency.setTargetAtTime(this.lobby ? HOME.bright : RUN.bright, t, 0.03);
    for (const l of this.song) { l.src.playbackRate.cancelScheduledValues(t); l.src.playbackRate.setTargetAtTime(1 + RUSH * this.heat, t, 0.03); }
  }

  /** Dodged it. The hall comes back at once, and the chord climbs with the streak. */
  dodge(streak: number, sure: number): void {
    this.surface();
    const step = [0, 2, 3, 5, 7, 8, 10, 12][Math.min(7, Math.floor(streak / 2))]!;
    this.hit('slip', 0.95);
    this.hit('stab', 0.7, 2 ** (step / 12), 0.02);
    this.hit('cheer', 0.4 + sure * 0.4, 0.97 + Math.random() * 0.08, 0.03);
    this.hit(sure > 0.45 ? 'nooo' : 'huh', 0.75, 0.96 + Math.random() * 0.1, 0.12);
  }

  grab(): void {
    this.surface();
    this.hit('slam', 1);
    this.hit('groan', 0.55, 1, 0.08);
    this.hit('laugh', 0.85, 0.95 + Math.random() * 0.1, 0.22);
  }

  /** Straight through. Each one in a streak tears a little higher. */
  rip(streak: number): void {
    this.hit((['rip-1', 'rip-2', 'rip-3'] as const)[streak % 3]!, 0.55, 1 + Math.min(12, streak) * 0.02);
    this.hit('miss', 0.35, 1.1);
  }
  coin(big: boolean): void { this.hit(big ? 'big-coin' : 'coin', big ? 0.5 : 0.34); }
  /** The last ten seconds, one for each. */
  last(): void { this.hit('tick', 0.5); }
  choose(): void { this.hit('miss', 0.22, 1.7); }
  pass(): void { this.hit('stab', 0.5, 1.5); this.hit('cheer', 0.4); }
  letter(): void { this.hit('tick', 0.35, 0.8); }
  signed(): void { this.hit('stab', 0.6); }
  finish(): void { this.hit('horn', 0.55); this.hit('cheer', 0.7, 1, 0.1); }
}
