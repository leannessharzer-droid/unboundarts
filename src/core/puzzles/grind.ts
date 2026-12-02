// Grind: the rules of running grain through the stones.
// Hold to open the chute, let go to ease it. Keep the flow in the good band and the bag fills.
// Too much chokes the stones for a moment. Nothing is ever lost, so the only cost of a mistake is a second or two.
import type { GrindPuzzle } from "../schema";

export interface GrindState {
  flow: number; // 0 to 1
  filled: number; // 0 to 1
  choke: number; // 0 to 1, climbs while the flow is too high
  stalledMs: number; // time left before the stones turn again after choking
  chokes: number; // how many times the player choked them, for the play log
}

export type GrindEvent = "choked" | "done" | null;

const RISE = 0.75; // flow gained per second while holding
const FALL = 0.6; // flow lost per second while not holding
const CHOKE_RISE = 0.9; // choke gained per second at full overflow
const CHOKE_FALL = 0.6;
const STALL_MS = 1200;
const SLOW = 0.2; // how fast the bag fills when the flow is too thin

export function startGrind(): GrindState {
  return { flow: 0, filled: 0, choke: 0, stalledMs: 0, chokes: 0 };
}

/** The good band, widened by the easier setting. */
export function grindBand(def: GrindPuzzle, widen = 1): [number, number] {
  const mid = (def.band[0] + def.band[1]) / 2, half = ((def.band[1] - def.band[0]) / 2) * widen;
  return [Math.max(0.05, mid - half), Math.min(0.97, mid + half)];
}

export function inBand(st: GrindState, def: GrindPuzzle, widen = 1): boolean {
  const [lo, hi] = grindBand(def, widen);
  return st.flow >= lo && st.flow <= hi;
}

export function stepGrind(st: GrindState, def: GrindPuzzle, dtMs: number, holding: boolean, widen = 1): GrindEvent {
  if (st.filled >= 1) return null;
  const dt = dtMs / 1000;
  if (st.stalledMs > 0) {
    st.stalledMs = Math.max(0, st.stalledMs - dtMs);
    st.flow = Math.max(0, st.flow - FALL * 2 * dt);
    return null;
  }
  st.flow = Math.min(1, Math.max(0, st.flow + (holding ? RISE : -FALL) * dt));
  const [lo, hi] = grindBand(def, widen);
  if (st.flow > hi) {
    st.choke = Math.min(1, st.choke + ((CHOKE_RISE * (st.flow - hi)) / Math.max(0.05, 1 - hi)) * dt * (widen > 1 ? 0.6 : 1));
    if (st.choke >= 1) {
      st.choke = 0;
      st.stalledMs = STALL_MS;
      st.chokes += 1;
      return "choked";
    }
  } else st.choke = Math.max(0, st.choke - CHOKE_FALL * dt);
  if (st.flow >= lo && st.flow <= hi) st.filled = Math.min(1, st.filled + dtMs / def.fillMs);
  else if (st.flow > 0.03 && st.flow < lo) st.filled = Math.min(1, st.filled + (dtMs / def.fillMs) * SLOW);
  return st.filled >= 1 ? "done" : null;
}

/** Proof that a plain strategy finishes: hold while under the middle of the band, let go while over it. */
export function grindSolvable(def: GrindPuzzle, maxMs = 60000): boolean {
  if (!(def.band[0] > 0.05 && def.band[1] < 0.97 && def.band[1] - def.band[0] >= 0.12 && def.fillMs > 0)) return false;
  const st = startGrind();
  const mid = (def.band[0] + def.band[1]) / 2;
  for (let t = 0; t < maxMs; t += 16) if (stepGrind(st, def, 16, st.flow < mid) === "done") return true;
  return false;
}
