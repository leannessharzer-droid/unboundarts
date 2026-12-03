// All sound is made on the spot from simple tones. No sound files yet.
// Resonance needs real pitch, so the tones here are true to the note numbers in the content.
type Wave = OscillatorType;

export interface ToneHandle {
  set(freq: number, gain?: number): void;
  stop(): void;
}

export class Sound {
  private ctx: BaseAudioContext | null = null;
  private lead = 0.03; // how far ahead short notes are scheduled, in seconds
  private master: GainNode | null = null;
  /** The last node before the speakers. Tests listen here. */
  out: AudioNode | null = null;
  get context(): BaseAudioContext | null {
    return this.ctx;
  }
  private volume = 0.6;
  private hums = new Map<string, { osc: OscillatorNode; gain: GainNode; lfo: OscillatorNode }>();
  private mill: { gain: GainNode } | null = null;

  /**
   * Browsers only allow sound after the player touches something. Call this from the first key or tap.
   * Tests pass in an offline context so every sound can be rendered and measured exactly.
   */
  unlock(given?: BaseAudioContext): void {
    if (this.ctx) {
      void (this.ctx as AudioContext).resume?.();
      return;
    }
    try {
      const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as any).webkitAudioContext;
      if (!given && !AC) return;
      this.ctx = given ?? new AC!();
      // Slow sound cards report a bigger delay. Give short notes enough head start to keep their attack.
      const base = (this.ctx as AudioContext).baseLatency;
      this.lead = Math.min(0.06, Math.max(0.03, (typeof base === "number" ? base : 0) * 2.5));
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      // A limiter on the way out: however many sounds pile up, nothing reaches the speakers harsh or clipped.
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.knee.value = 10;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.2;
      this.master.connect(limiter).connect(this.ctx.destination);
      this.out = limiter;
    } catch {
      this.ctx = null;
    }
  }

  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
  }

  private note(freq: number, at: number, dur: number, gain: number, wave: Wave = "triangle"): void {
    if (!this.ctx || !this.master) return;
    // Start a hair in the future. A note asked for "right now" is already late by the time the sound card
    // hears about it, and a short one would lose its whole attack and come out as almost nothing.
    const t = this.ctx.currentTime + this.lead + at;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /** Short named sounds. Kept soft on purpose. */
  play(name: "tick" | "take" | "snap" | "turn" | "wrong" | "pull" | "mended" | "locked" | "discovery" | "unlock" | "open" | "step_away" | "page" | "skitter" | "chirp" | "door" | "crank" | "catch"): void {
    switch (name) {
      case "tick": this.note(660, 0, 0.08, 0.05, "sine"); break;
      case "page": this.note(520, 0, 0.07, 0.035, "sine"); break;
      case "take": this.note(523, 0, 0.09, 0.07); this.note(784, 0.07, 0.14, 0.07); break;
      case "turn": this.note(440, 0, 0.07, 0.04, "square"); break;
      case "snap": this.note(330, 0, 0.08, 0.06, "square"); this.note(990, 0.02, 0.11, 0.05, "sine"); break;
      case "crank": [0, 0.07, 0.14, 0.21].forEach((t) => this.note(523, t, 0.04, 0.035, "square")); break;
      case "catch": this.note(147, 0, 0.18, 0.08, "triangle"); this.note(110, 0.05, 0.2, 0.06, "sine"); break;
      case "wrong": this.note(196, 0, 0.14, 0.06, "sine"); break;
      case "pull": this.note(294, 0, 0.07, 0.07, "square"); this.note(220, 0.06, 0.1, 0.06, "square"); break;
      case "step_away": this.note(330, 0, 0.08, 0.04, "sine"); break;
      case "mended": [392, 494, 587, 784].forEach((f, i) => this.note(f, i * 0.09, 0.3, 0.08)); break;
      case "locked": this.note(880, 0, 0.5, 0.07, "sine"); this.note(1320, 0.02, 0.6, 0.04, "sine"); break;
      case "discovery": this.note(587, 0, 0.16, 0.06, "sine"); this.note(880, 0.1, 0.3, 0.06, "sine"); break;
      case "unlock": [392, 523, 659, 784, 1047].forEach((f, i) => this.note(f, i * 0.11, 0.7, 0.075)); this.note(196, 0, 1.2, 0.05, "sine"); break;
      case "skitter": [1568, 1319, 1760, 1397].forEach((f, i) => this.note(f, i * 0.05, 0.06, 0.05, "square")); break; // small claws, in a hurry
      case "chirp": this.note(392, 0, 0.16, 0.07, "sine"); this.note(587, 0.1, 0.22, 0.07, "sine"); break; // the thrum, pleased
      case "door": this.note(147, 0, 0.08, 0.05, "square"); this.note(98, 0.05, 0.16, 0.05, "sine"); break; // a latch, then the weight of the door
      case "open": this.note(110, 0, 0.5, 0.09, "sawtooth"); this.note(82, 0.15, 0.7, 0.08, "sawtooth"); break;
    }
  }

  /** A held tone for the Tune interaction. */
  tone(freq: number, gain: number, wave: Wave = "sine"): ToneHandle {
    if (!this.ctx || !this.master) return { set() {}, stop() {} };
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = freq;
    g.gain.value = 0;
    g.gain.setTargetAtTime(gain, ctx.currentTime, 0.05);
    osc.connect(g).connect(this.master);
    osc.start();
    return {
      set(f: number, gn?: number) {
        osc.frequency.setTargetAtTime(f, ctx.currentTime, 0.015);
        if (gn !== undefined) g.gain.setTargetAtTime(gn, ctx.currentTime, 0.05);
      },
      stop() {
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
        osc.stop(ctx.currentTime + 0.4);
      },
    };
  }

  /** The hum of things with a note of their own. Call every frame with what is near. Things that are off wobble. */
  setHums(list: { id: string; freq: number; gain: number; off: boolean }[]): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const want = new Set(list.map((h) => h.id));
    for (const [id, h] of this.hums) {
      if (want.has(id)) continue;
      h.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      h.osc.stop(ctx.currentTime + 0.6);
      h.lfo.stop(ctx.currentTime + 0.6);
      this.hums.delete(id);
    }
    for (const item of list) {
      let h = this.hums.get(item.id);
      if (!h) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        osc.type = "sine";
        lfo.frequency.value = 2.3;
        lfoGain.gain.value = 0;
        lfo.connect(lfoGain).connect(osc.detune);
        gain.gain.value = 0;
        osc.connect(gain).connect(this.master);
        osc.start();
        lfo.start();
        h = { osc, gain, lfo };
        (h as any).lfoGain = lfoGain;
        this.hums.set(item.id, h);
      }
      h.osc.frequency.setTargetAtTime(item.off ? item.freq * 0.972 : item.freq, ctx.currentTime, 0.05);
      ((h as any).lfoGain as GainNode).gain.setTargetAtTime(item.off ? 28 : 0, ctx.currentTime, 0.1);
      h.gain.gain.setTargetAtTime(item.gain, ctx.currentTime, 0.12);
    }
  }

  /** The low rumble of the mill once the wheel turns. Level is 0 to 1 by distance. */
  setMill(level: number): void {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    if (!this.mill) {
      if (level <= 0) return;
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        last = last * 0.985 + (Math.random() * 2 - 1) * 0.015; // soft brown noise
        data[i] = last * 6;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 420;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      this.mill = { gain };
    }
    // kept under the short sounds: a rumble that never stops must never be the loudest thing
    this.mill.gain.gain.setTargetAtTime(Math.min(1, Math.max(0, level)) * 0.085, ctx.currentTime, 0.2);
  }
}
