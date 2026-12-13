/** Small synthesised sound effects (no audio files). */

export class Sfx {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  muted = false;

  /** Call from a user gesture (key press) so the browser allows audio. */
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.35;
      this.out.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    void this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, level: number, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private burst(freq: number, dur: number, level: number) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(120, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  /** A correct key: a short shot that rises with progress (0..1). */
  key(progress: number) {
    this.tone("square", 520 + progress * 500, 260, 0.06, 0.12);
    this.burst(3000, 0.05, 0.15);
  }

  miss() {
    this.tone("sawtooth", 140, 90, 0.12, 0.1);
  }

  kill() {
    this.burst(5000, 0.4, 0.4);
    this.tone("triangle", 880, 220, 0.35, 0.2);
    this.tone("triangle", 1320, 330, 0.3, 0.12, 0.05);
  }

  hurt() {
    this.burst(600, 0.6, 0.6);
    this.tone("sine", 110, 40, 0.5, 0.5);
  }

  select() {
    this.tone("square", 660, 990, 0.08, 0.1);
  }

  levelUp() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone("square", f, f, 0.12, 0.08, i * 0.08));
  }

  lifeUp() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone("triangle", f, f, 0.22, 0.14, i * 0.07));
  }

  /** The golden spirit's blast: a deep boom with a bright shimmer. */
  purge() {
    this.burst(8000, 1.2, 0.6);
    this.tone("sine", 220, 40, 1.0, 0.5);
    [1047, 1319, 1568, 2093].forEach((f, i) => this.tone("triangle", f, f * 0.5, 0.6, 0.08, 0.05 + i * 0.05));
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
  }
}
