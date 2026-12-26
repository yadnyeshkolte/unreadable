/** Everything you hear is made here from oscillators and noise. There are no audio files. */
const STEP = 60 / 128 / 4;
const BASS = [36, 0, 36, 0, 0, 36, 0, 39, 34, 0, 34, 0, 0, 34, 0, 41];
const TUNE = [60, 0, 63, 67, 0, 63, 0, 70, 58, 0, 62, 65, 0, 62, 0, 67];
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

export class Sound {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private step = 0;
  private due = 0;
  private playing = false;
  /** 1 to 5. More instruments join as the multiplier climbs. */
  layer = 1;
  #on: boolean;

  constructor(on: boolean) {
    this.#on = on;
  }

  get on() {
    return this.#on;
  }

  set on(value: boolean) {
    this.#on = value;
    if (this.ctx) this.out.gain.setTargetAtTime(value ? 0.8 : 0, this.ctx.currentTime, 0.02);
  }

  /** Browsers only allow sound after a key press or a tap. */
  wake(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    const c = this.ctx;
    const press = c.createDynamicsCompressor();
    this.out = c.createGain();
    this.out.gain.value = this.#on ? 0.8 : 0;
    this.music = c.createGain();
    this.music.gain.value = 0.42;
    this.music.connect(this.out);
    this.out.connect(press).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  start(): void {
    if (!this.ctx) return;
    this.playing = true;
    this.layer = 1;
    this.step = 0;
    this.due = this.ctx.currentTime + 0.05;
  }

  stop(): void {
    this.playing = false;
  }

  /** Call every frame. Schedules a little ahead, so a slow frame never leaves a gap. */
  tick(): void {
    if (!this.ctx || !this.playing) return;
    const now = this.ctx.currentTime;
    if (this.due < now - 0.3) this.due = now;
    while (this.due < now + 0.14) {
      this.beat(this.step++ % 16, this.due);
      this.due += STEP;
    }
  }

  open(): void { this.tone(880, 0.05, 0.06, 'square'); }
  /** The hand comes through the paper. */
  hand(): void {
    this.hiss(0.2, 0.5, 900);
    this.tone(110, 0.22, 0.45, 'sawtooth', 0, 55);
  }
  /** One beat while the hand closes in. `danger` runs 0 to 1 as the time to dodge runs out. */
  wait(danger: number): void { this.tone(180 + danger * 240, 0.06, 0.13, 'square'); }
  dodge(): void {
    this.sweep(420, 1680, 0.2, 0.2);
    this.hiss(0.16, 0.3, 4200);
  }
  grab(): void {
    this.hiss(0.3, 0.6, 500);
    this.tone(150, 0.32, 0.5, 'sawtooth', 0, 45);
  }
  pass(): void {
    [76, 83, 88].forEach((n, i) => this.tone(hz(n), 0.11, 0.14, 'triangle', i * 0.055));
  }
  rip(streak: number): void {
    this.hiss(0.24, 0.42, 2400);
    const n = [0, 3, 7, 10, 12][Math.min(4, Math.floor(streak / 3))]!;
    this.tone(hz(67 + n), 0.12, 0.16, 'triangle');
  }
  coin(big: boolean): void {
    (big ? [76, 81, 88, 93] : [83, 88]).forEach((n, i) => this.tone(hz(n), 0.2, 0.13, 'square', i * 0.06));
  }
  letter(): void { this.tone(620, 0.05, 0.1, 'square'); }
  signed(): void { [67, 72, 76, 79].forEach((n, i) => this.tone(hz(n), 0.25, 0.16, 'triangle', i * 0.08)); }
  finish(): void { [60, 64, 67, 72, 76].forEach((n, i) => this.tone(hz(n), 0.4, 0.15, 'square', i * 0.09)); }

  private beat(step: number, at: number): void {
    if (step % 4 === 0) this.tone(130, 0.14, 0.8, 'sine', at, 42, this.music);
    if (step % 8 === 4) this.hiss(0.12, 0.35, 1800, at, this.music);
    if (this.layer >= 2 && step % 2 === 0) this.hiss(0.03, 0.2, 7500, at, this.music);
    if (BASS[step]) this.tone(hz(BASS[step]!), 0.13, 0.42, 'sawtooth', at, undefined, this.music, 520);
    if (this.layer >= 3 && TUNE[step]) this.tone(hz(TUNE[step]!), 0.11, 0.17, 'square', at, undefined, this.music, 2600);
    if (this.layer >= 4 && TUNE[(step + 4) % 16]) this.tone(hz(TUNE[(step + 4) % 16]! + 12), 0.08, 0.1, 'triangle', at, undefined, this.music);
    if (this.layer >= 5 && step % 4 === 2) this.hiss(0.09, 0.22, 5200, at, this.music);
  }

  /** `when` below one second means "from now"; the music passes exact times. */
  private at(when: number): number {
    return when < 1 && when < this.ctx!.currentTime ? this.ctx!.currentTime + when : when;
  }

  private tone(freq: number, len: number, loud: number, type: OscillatorType, when = 0, slideTo?: number, to: AudioNode = this.out, cut?: number): void {
    if (!this.ctx) return;
    const t = this.at(when);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + len);
    gain.gain.setValueAtTime(loud, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + len);
    if (cut) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cut;
      osc.connect(f).connect(gain).connect(to);
    } else osc.connect(gain).connect(to);
    osc.start(t);
    osc.stop(t + len + 0.02);
  }

  private sweep(from: number, to: number, len: number, loud: number): void {
    this.tone(from, len, loud, 'triangle', 0, to);
  }

  private hiss(len: number, loud: number, freq: number, when = 0, to: AudioNode = this.out): void {
    if (!this.ctx) return;
    const t = this.at(when);
    const src = this.ctx.createBufferSource();
    const f = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    src.buffer = this.noise;
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = 0.8;
    gain.gain.setValueAtTime(loud, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + len);
    src.connect(f).connect(gain).connect(to);
    src.start(t, Math.random() * 0.5);
    src.stop(t + len + 0.02);
  }
}
