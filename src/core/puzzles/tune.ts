// Tune: the Resonance interaction. Slide your note until it sits on the thing's true note, then hold it there.
// There is no way to fail. Drift off and the hold simply starts again.
import type { TunePuzzle } from "../schema";

export interface TuneState {
  band: number;
  freq: number;
  heldMs: number;
  locked: boolean[];
  done: boolean;
}

export function cents(a: number, b: number): number {
  return 1200 * Math.log2(a / b);
}

/** The slider runs evenly by pitch, not by Hz, the way ears do. */
export function freqAt(def: TunePuzzle, pos: number): number {
  const p = Math.min(1, Math.max(0, pos));
  return def.low * Math.pow(def.high / def.low, p);
}

export function posOf(def: TunePuzzle, freq: number): number {
  return Math.log(freq / def.low) / Math.log(def.high / def.low);
}

export function startTune(def: TunePuzzle): TuneState {
  return { band: 0, freq: def.bands[0]!.start, heldMs: 0, locked: def.bands.map(() => false), done: false };
}

export function setFreq(st: TuneState, def: TunePuzzle, freq: number): void {
  if (st.done) return;
  st.freq = Math.min(def.high, Math.max(def.low, freq));
}

export function nudge(st: TuneState, def: TunePuzzle, centsBy: number): void {
  setFreq(st, def, st.freq * Math.pow(2, centsBy / 1200));
}

/** How far off the current note is, in cents. Negative means flat. */
export function offBy(st: TuneState, def: TunePuzzle): number {
  const band = def.bands[st.band];
  return band ? cents(st.freq, band.target) : 0;
}

export function inTune(st: TuneState, def: TunePuzzle, widen = 1): boolean {
  return Math.abs(offBy(st, def)) <= def.toleranceCents * widen;
}

export type TuneEvent = "locked" | "done" | null;

/** Advance time. Holding the note inside the window for long enough locks the band. */
export function stepTune(st: TuneState, def: TunePuzzle, dtMs: number, widen = 1): TuneEvent {
  if (st.done) return null;
  if (!inTune(st, def, widen)) {
    st.heldMs = Math.max(0, st.heldMs - dtMs * 2);
    return null;
  }
  st.heldMs += dtMs;
  if (st.heldMs < def.holdMs) return null;
  st.locked[st.band] = true;
  st.heldMs = 0;
  if (st.band + 1 >= def.bands.length) {
    st.done = true;
    return "done";
  }
  st.band += 1;
  st.freq = def.bands[st.band]!.start;
  return "locked";
}
