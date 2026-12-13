/**
 * Generative dark rain ambience, built entirely with the Web Audio API.
 *
 * Layers:
 * - Rain: pink-noise hiss with slow gusts, a low brown-noise rumble, and
 *   individually synthesised droplets panned across the stereo field.
 * - Distant thunder every minute or two.
 * - A slow, dark pad drifting through D minor chords.
 * - Soft bell/piano notes played by the garden's flowers as they bloom,
 *   higher towards the top of the screen and panned by position.
 *
 * Nothing loops: every droplet, note and chord voicing is scheduled live.
 */

const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// D minor: Dm9, Bbmaj9, Gm9, Am7 (lowest note is the bass).
const CHORDS: readonly (readonly number[])[] = [
  [38, 50, 57, 60, 64, 65],
  [34, 46, 53, 57, 60, 62],
  [31, 43, 50, 53, 58, 69],
  [33, 45, 52, 55, 60, 64],
];
const CHORD_SECONDS = 22;

type NoiseKind = "white" | "pink" | "brown";

function noiseBuffer(ctx: AudioContext, kind: NoiseKind, seconds: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if (kind === "white") {
        d[i] = white;
      } else if (kind === "pink") {
        // Paul Kellet's refined pink noise filter.
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      } else {
        last = (last + 0.02 * white) / 1.02;
        d[i] = last * 3.5;
      }
    }
  }
  return buf;
}

function impulse(ctx: AudioContext, seconds: number, decay: number) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export class Ambience {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private white!: AudioBuffer;
  private brown!: AudioBuffer;
  private timer: number | null = null;
  private suspendTimer: number | null = null;

  private nextDrop = 0;
  private nextChord = 0;
  private nextThunder = 0;
  private chordIndex = 0;
  private rain = 0.7; // 0..1, drifts over time
  private lastBloom = -Infinity;
  private lastScatter = -Infinity;
  private volume!: GainNode;
  private volumeValue = 0.9;

  playing = false;

  start() {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    void ctx.resume();
    if (this.suspendTimer !== null) clearTimeout(this.suspendTimer);

    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0.9, now + 4);

    this.nextDrop = Math.max(this.nextDrop, now);
    this.nextChord = Math.max(this.nextChord, now + 0.1);
    if (this.nextThunder < now) this.nextThunder = now + rand(25, 60);

    this.playing = true;
    if (this.timer === null) this.timer = window.setInterval(() => this.tick(), 100);
  }

  stop() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + 1.5);
    this.playing = false;
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.suspendTimer = window.setTimeout(() => {
      if (!this.playing) void ctx.suspend();
    }, 1700);
  }

  dispose() {
    if (this.timer !== null) clearInterval(this.timer);
    if (this.suspendTimer !== null) clearTimeout(this.suspendTimer);
    void this.ctx?.close();
    this.ctx = null;
    this.playing = false;
  }

  /** Output volume, 0..1 (mapped to a perceptual curve). */
  setVolume(v: number) {
    this.volumeValue = Math.min(1, Math.max(0, v));
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.volume.gain.cancelScheduledValues(now);
    this.volume.gain.setTargetAtTime(1.25 * this.volumeValue ** 2, now, 0.05);
  }

  // Flower notes. x and y are fractions of the screen (0..1, y from the top).

  /** A flower opened on its own. Returns true if it played a note. */
  bloom(x: number, y: number) {
    if (!this.ctx || !this.playing) return false;
    const now = this.ctx.currentTime;
    // Keep the background sparse: at most one note every ~1.4s, and not every flower sings.
    if (now - this.lastBloom < 1.4 || Math.random() > 0.6) return false;
    this.lastBloom = now;
    this.bell(now + 0.01, this.noteAt(y), rand(0.035, 0.06), x * 1.6 - 0.8);
    return true;
  }

  /** The visitor planted a flower. */
  plant(x: number, y: number) {
    if (!this.ctx || !this.playing) return;
    this.bell(this.ctx.currentTime + 0.01, this.noteAt(y), 0.08, x * 1.6 - 0.8);
  }

  /** The visitor scattered a flower: a short, light note, rate-limited. */
  scatter(x: number, y: number) {
    if (!this.ctx || !this.playing) return;
    const now = this.ctx.currentTime;
    if (now - this.lastScatter < 0.09) return;
    this.lastScatter = now;
    this.bell(now + 0.01, this.noteAt(y) + 12, rand(0.025, 0.04), x * 1.6 - 0.8, rand(0.8, 1.6));
  }

  /** A note from the current chord: higher on screen means higher pitch. */
  private noteAt(y: number) {
    const tones = CHORDS[this.chordIndex].slice(1).sort((a, b) => a - b);
    const scale = [...tones.map((n) => n + 12), ...tones.map((n) => n + 24)];
    const pos = (1 - Math.min(1, Math.max(0, y))) * (scale.length - 1);
    const i = Math.round(pos + rand(-1, 1));
    return scale[Math.min(scale.length - 1, Math.max(0, i))];
  }

  // Graph ----------------------------------------------------------------------

  private build() {
    const ctx = new AudioContext();
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    this.volume = ctx.createGain();
    this.volume.gain.value = 1.25 * this.volumeValue ** 2;
    comp.connect(this.volume).connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(comp);

    const reverb = ctx.createConvolver();
    reverb.buffer = impulse(ctx, 6, 2.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.75;
    reverb.connect(wet).connect(this.master);

    this.music = ctx.createGain();
    this.music.gain.value = 0.55;
    this.music.connect(this.master);
    this.music.connect(reverb);

    this.white = noiseBuffer(ctx, "white", 2);
    this.brown = noiseBuffer(ctx, "brown", 8);
    const pink = noiseBuffer(ctx, "pink", 8);

    // Rain hiss with slow gusts.
    const hiss = this.loop(pink);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 500;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 6500;
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.178;
    hiss.connect(hp).connect(lp).connect(hissGain).connect(this.master);
    this.lfo(0.031, 0.048, hissGain.gain);
    this.lfo(0.013, 0.04, hissGain.gain);
    this.lfo(0.021, 1500, lp.frequency);

    // Low rumble: rain on roofs and ground, far away.
    const rumble = this.loop(this.brown);
    const rlp = ctx.createBiquadFilter();
    rlp.type = "lowpass";
    rlp.frequency.value = 320;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.32;
    rumble.connect(rlp).connect(rumbleGain).connect(this.master);
    this.lfo(0.017, 0.08, rumbleGain.gain);
  }

  private loop(buffer: AudioBuffer) {
    const src = this.ctx!.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = rand(0, buffer.duration / 2);
    src.start(0, rand(0, buffer.duration));
    return src;
  }

  private lfo(freq: number, depth: number, target: AudioParam) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = depth;
    osc.connect(g).connect(target);
    osc.start(ctx.currentTime + rand(0, 10));
  }

  // Scheduling -----------------------------------------------------------------

  private tick() {
    const ctx = this.ctx;
    if (!ctx) return;
    const horizon = ctx.currentTime + 0.3;

    while (this.nextDrop < horizon) {
      this.drop(this.nextDrop);
      this.nextDrop += rand(0.012, 0.09) / (0.3 + this.rain);
    }
    while (this.nextChord < horizon) {
      this.chord(this.nextChord);
      this.nextChord += CHORD_SECONDS;
    }
    while (this.nextThunder < horizon) {
      this.thunder(this.nextThunder);
      this.nextThunder += rand(60, 150);
    }
  }

  private drop(t: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = rand(1200, 7000);
    bp.Q.value = rand(2, 9);
    const g = ctx.createGain();
    const peak = rand(0.015, 0.09) * (0.5 + this.rain * 0.5);
    const len = rand(0.012, 0.05);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.9, 0.9);
    src.connect(bp).connect(g).connect(pan).connect(this.master);
    src.start(t, rand(0, 1.9), len + 0.02);
  }

  private chord(t: number) {
    const ctx = this.ctx!;
    // Mostly step through the progression, occasionally linger or skip.
    this.chordIndex = (this.chordIndex + pick([1, 1, 1, 2, 0])) % CHORDS.length;
    this.rain = Math.min(1, Math.max(0.25, this.rain + rand(-0.25, 0.25)));
    const notes = CHORDS[this.chordIndex];
    const attack = 7;
    const hold = CHORD_SECONDS - attack;
    const release = 9;
    const end = t + attack + hold + release;

    notes.forEach((note, i) => {
      if (i > 0 && Math.random() < 0.2) return; // leave gaps in the voicing
      const bass = i === 0;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = bass ? 260 : rand(650, 1100);
      filter.Q.value = 0.7;
      const env = ctx.createGain();
      const level = bass ? 0.17 : 0.07;
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level, t + attack + rand(-2, 2));
      env.gain.setValueAtTime(level, t + attack + hold);
      env.gain.linearRampToValueAtTime(0, end);
      const pan = ctx.createStereoPanner();
      pan.pan.value = bass ? 0 : rand(-0.6, 0.6);
      filter.connect(env).connect(pan).connect(this.music);

      const types: OscillatorType[] = bass ? ["sine", "triangle"] : ["sawtooth", "triangle"];
      types.forEach((type, k) => {
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = mtof(note);
        osc.detune.value = (k === 0 ? -1 : 1) * rand(3, 9);
        osc.connect(filter);
        osc.start(t);
        osc.stop(end + 0.1);
      });

      if (!bass) {
        // Slow filter breathing.
        const lfo = ctx.createOscillator();
        lfo.frequency.value = rand(0.03, 0.09);
        const depth = ctx.createGain();
        depth.gain.value = rand(150, 350);
        lfo.connect(depth).connect(filter.frequency);
        lfo.start(t);
        lfo.stop(end + 0.1);
      }
    });
  }

  private bell(t: number, note: number, level: number, panValue: number, decay = rand(3, 5.5)) {
    const ctx = this.ctx!;
    const f = mtof(note);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2600;
    const pan = ctx.createStereoPanner();
    pan.pan.value = panValue;
    env.connect(lp).connect(pan).connect(this.music);

    // Fundamental plus soft partials, like a felt piano or a distant bell.
    [
      [1, 1],
      [2, 0.25],
      [3.01, 0.08],
    ].forEach(([ratio, gain]) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = f * ratio;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(env);
      osc.start(t);
      osc.stop(t + decay + 0.1);
    });
  }

  private thunder(t: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.brown;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(400, t);
    lp.frequency.exponentialRampToValueAtTime(90, t + 7);
    const g = ctx.createGain();
    const peak = rand(0.35, 0.7);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.6, t + 0.4);
    g.gain.linearRampToValueAtTime(peak, t + rand(1.2, 2.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + 9);
    const pan = ctx.createStereoPanner();
    pan.pan.value = rand(-0.5, 0.5);
    src.connect(lp).connect(g).connect(pan).connect(this.master);
    src.start(t, rand(0, 4), 9.2);
  }
}
