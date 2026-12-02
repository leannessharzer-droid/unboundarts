// Call: the rules of coaxing a living thing out with a note.
// Its note wanders, so the player follows it. While the hum is close it creeps nearer. While the hum is far off
// it backs away. A sudden lurch in pitch makes it flinch. There is no way to lose: it only takes longer.
import type { CallPuzzle } from "../schema";
import { cents } from "./tune";

export interface CallState {
  freq: number; // the player's hum
  t: number; // ms since the call began
  progress: number; // 0 at its hole, 1 at the player's offering
  flinches: number;
  lastFreq: number;
  lastFreqAt: number;
  flinchUntil: number;
}

export type CallEvent = "flinch" | "done" | null;

export function startCall(def: CallPuzzle): CallState {
  return { freq: def.start, t: 0, progress: 0, flinches: 0, lastFreq: def.start, lastFreqAt: 0, flinchUntil: 0 };
}

/** The note it wants right now. A slow, even drift either side of its home note. */
export function wantedNote(def: CallPuzzle, tMs: number): number {
  return def.note * Math.pow(2, (def.wanderCents * Math.sin((tMs / def.wanderMs) * Math.PI * 2)) / 1200);
}

export function callOff(st: CallState, def: CallPuzzle): number {
  return cents(st.freq, wantedNote(def, st.t));
}

export function callClose(st: CallState, def: CallPuzzle, widen = 1): boolean {
  return Math.abs(callOff(st, def)) <= def.toleranceCents * widen;
}

export function setHum(st: CallState, def: CallPuzzle, freq: number): void {
  st.freq = Math.min(def.high, Math.max(def.low, freq));
}

export function nudgeHum(st: CallState, def: CallPuzzle, byCents: number): void {
  setHum(st, def, st.freq * Math.pow(2, byCents / 1200));
}

export function stepCall(st: CallState, def: CallPuzzle, dtMs: number, widen = 1): CallEvent {
  if (st.progress >= 1) return null;
  st.t += dtMs;
  let event: CallEvent = null;
  // a lurch: more than three semitones inside a fifth of a second
  if (st.t - st.lastFreqAt >= 200) {
    if (Math.abs(cents(st.freq, st.lastFreq)) > 300 && st.progress > 0.02 && st.t > st.flinchUntil) {
      st.progress = Math.max(0, st.progress - 0.12);
      st.flinches += 1;
      st.flinchUntil = st.t + 900;
      event = "flinch";
    }
    st.lastFreq = st.freq;
    st.lastFreqAt = st.t;
  }
  const off = Math.abs(callOff(st, def));
  const tol = def.toleranceCents * widen;
  if (st.t < st.flinchUntil) {
    /* it is still deciding whether to trust the player */
  } else if (off <= tol) st.progress = Math.min(1, st.progress + dtMs / def.needMs);
  else if (off > tol * 2.5) st.progress = Math.max(0, st.progress - dtMs / (def.needMs * 2));
  return st.progress >= 1 ? "done" : event;
}

/** Proof that a patient player gets there: follow the wanted note with a lag, never lurching. */
export function callSolvable(def: CallPuzzle, maxMs = 90000): boolean {
  if (!(def.low < def.high && def.note > def.low && def.note < def.high && def.start >= def.low && def.start <= def.high)) return false;
  if (Math.abs(cents(def.start, def.note)) < def.toleranceCents * 3) return false; // it must not start solved
  const st = startCall(def);
  for (let t = 0; t < maxMs; t += 16) {
    const want = wantedNote(def, Math.max(0, st.t - 250)); // a quarter second behind, like a person
    const gap = cents(want, st.freq);
    nudgeHum(st, def, Math.max(-9, Math.min(9, gap))); // small steady steps, never a lurch
    if (stepCall(st, def, 16) === "done") return true;
  }
  return false;
}
