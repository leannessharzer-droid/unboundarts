// Mend at the bench: the Artifice craft (D67).
// The design asks for hands on, readable crafting where precision matters and a slip is recoverable, sometimes into
// something interesting. Artifice snaps visible components into meaningful slots. No guessing, no physics contraptions.
// A repair is a short run of steps, each a tool in the hand:
//   unscrew  hold to turn each screw out. A rusted screw catches partway (it glows red): ease off and go again,
//            or force it and it strips. A stripped screw still comes out, more slowly, and the mend is patched.
//   clean    rub the rust off a part with steady strokes. Rushed strokes leave scratches.
//   shape    heat a bent arm until it glows orange, then tap it straight. Cold taps ring off; white hot scorches it.
//   fit      carry each piece to its slot and it snaps in. A rune lights.
//   bind     trace the Artifice sigil along the seam. Staying on the line seals it well.
// How well each step went sets the result: rough, sound or fine. A fine mend works better. A patched one works differently.
import type { MendPuzzle } from "../schema";

export type StepKind = "unscrew" | "clean" | "shape" | "fit" | "bind";
export type Result = "rough" | "sound" | "fine";

/** Timings. Generous by default; the tier tightens them a little; Steady Hand and the easier setting loosen them. */
export const BENCH = {
  turnMs: 900, // holding time to turn a free screw all the way out
  catchAt: 0.45, // how far out a rusted screw catches
  catchMs: 1000, // holding through a catch longer than this strips it: a full second to see the red and let go
  strippedSlow: 2.5, // a stripped screw turns this much slower
  strokesPerSpot: 5, // steady strokes to clean one spot
  rushedStroke: 150, // a stroke quicker than this (ms) scratches
  heatRate: 0.33, // glow per second while held in the fire
  coolRate: 0.12, // glow lost per second out of it
  workable: [0.55, 0.85], // orange to yellow: taps straighten it
  scorch: 0.97, // white hot
  tapsToStraighten: 3,
  traceBand: 0.07, // how far off the seam still counts, as a share of the board
} as const;

export interface Help {
  steady?: boolean;
  assist?: boolean;
}
const ease = (h: Help) => (h.steady ? 1.4 : 1) * (h.assist ? 1.6 : 1);
const tight = (def: MendPuzzle) => 1 - (def.tier - 1) * 0.08; // tier 5 is about a third tighter than tier 1

export interface Screw {
  out: number; // 0 in, 1 out
  rusted: boolean;
  caught: number; // ms held against the catch
  freed: boolean; // got past the catch
  stripped: boolean;
}

export interface MendState {
  step: number;
  kind: StepKind | "done";
  screws: Screw[];
  holding: number | null; // which screw is being turned
  rust: number[]; // per spot, 1 rusty to 0 clean
  scratches: number;
  lastStroke: number; // ms since the last stroke
  glow: number; // 0 cold to 1 white
  inFire: boolean;
  bend: number; // 1 bent to 0 straight
  scorched: boolean;
  coldTaps: number;
  fitted: boolean[];
  trace: number; // 0 to 1 along the seam
  offLine: number; // how much of the trace was off the line, 0 to 1
  /** Marks for each finished step, 0 to 1. */
  marks: number[];
  patched: boolean;
}

export function startMend(def: MendPuzzle): MendState {
  const st: MendState = {
    step: 0, kind: def.steps[0]!.kind, screws: [], holding: null, rust: [], scratches: 0, lastStroke: 9999,
    glow: 0, inFire: false, bend: 1, scorched: false, coldTaps: 0, fitted: [], trace: 0, offLine: 0, marks: [], patched: false,
  };
  enterStep(def, st);
  return st;
}

function enterStep(def: MendPuzzle, st: MendState): void {
  const s = def.steps[st.step];
  if (!s) {
    st.kind = "done";
    return;
  }
  st.kind = s.kind;
  if (s.kind === "unscrew") st.screws = Array.from({ length: s.screws }, (_, i) => ({ out: 0, rusted: (s.rusted ?? []).includes(i), caught: 0, freed: false, stripped: false }));
  if (s.kind === "clean") st.rust = Array.from({ length: s.spots }, () => 1);
  if (s.kind === "shape") Object.assign(st, { glow: 0, inFire: false, bend: 1, scorched: false, coldTaps: 0 });
  if (s.kind === "fit") st.fitted = s.parts.map(() => false);
  if (s.kind === "bind") Object.assign(st, { trace: 0, offLine: 0 });
}

function finishStep(def: MendPuzzle, st: MendState, mark: number): MendEvent {
  st.marks.push(Math.max(0, Math.min(1, mark)));
  st.step += 1;
  enterStep(def, st);
  return st.kind === "done" ? "done" : "step_done";
}

export type MendEvent =
  | "turning" | "catch" | "eased" | "stripped" | "screw_out"
  | "stroke" | "scratch" | "spot_clean"
  | "glowing" | "tap_good" | "tap_cold" | "scorched"
  | "snap" | "not_here"
  | "tracing" | "off_line"
  | "step_done" | "done" | null;

// ---- unscrew ----
export function grabScrew(st: MendState, i: number): void {
  if (st.kind === "unscrew" && st.screws[i] && st.screws[i]!.out < 1) st.holding = i;
}
export function letGo(st: MendState): MendEvent {
  if (st.kind !== "unscrew" || st.holding === null) return null;
  const s = st.screws[st.holding]!;
  st.holding = null;
  // easing off at the catch frees it
  if (s.rusted && !s.freed && !s.stripped && s.caught > 0) {
    s.freed = true;
    s.caught = 0;
    return "eased";
  }
  return null;
}
export function turn(def: MendPuzzle, st: MendState, dt: number, h: Help = {}): MendEvent {
  if (st.kind !== "unscrew" || st.holding === null) return null;
  const s = st.screws[st.holding]!;
  const atCatch = s.rusted && !s.freed && !s.stripped && s.out >= BENCH.catchAt;
  if (atCatch) {
    s.caught += dt;
    if (s.caught > BENCH.catchMs * ease(h) * tight(def)) {
      s.stripped = true;
      st.patched = true;
      return "stripped";
    }
    return s.caught === dt ? "catch" : null;
  }
  s.out = Math.min(1, s.out + dt / (BENCH.turnMs * (s.stripped ? BENCH.strippedSlow : 1)));
  if (s.out >= 1) {
    st.holding = null;
    if (st.screws.every((x) => x.out >= 1)) {
      const clean = st.screws.filter((x) => !x.stripped).length / st.screws.length;
      return finishStep(def, st, clean);
    }
    return "screw_out";
  }
  return "turning";
}

// ---- clean ----
/** One stroke across a spot. msSinceLast is how long since the previous stroke. */
export function stroke(def: MendPuzzle, st: MendState, spot: number, h: Help = {}): MendEvent {
  if (st.kind !== "clean" || st.rust[spot] === undefined || st.rust[spot]! <= 0) return null;
  const rushed = st.lastStroke < BENCH.rushedStroke / ease(h) / tight(def);
  st.lastStroke = 0;
  if (rushed) {
    st.scratches += 1;
    st.rust[spot] = Math.max(0, st.rust[spot]! - 1 / BENCH.strokesPerSpot);
  } else st.rust[spot] = Math.max(0, st.rust[spot]! - 1 / BENCH.strokesPerSpot);
  if (st.rust[spot]! <= 0.001) {
    st.rust[spot] = 0;
    if (st.rust.every((r) => r === 0)) return finishStep(def, st, 1 - Math.min(1, st.scratches / (st.rust.length * 3)));
    return "spot_clean";
  }
  return rushed ? "scratch" : "stroke";
}

// ---- shape ----
export function setFire(st: MendState, on: boolean): void {
  if (st.kind === "shape") st.inFire = on;
}
export function workable(def: MendPuzzle, h: Help = {}): [number, number] {
  const mid = (BENCH.workable[0] + BENCH.workable[1]) / 2, half = ((BENCH.workable[1] - BENCH.workable[0]) / 2) * Math.min(1.3, ease(h)) * tight(def);
  return [mid - half, mid + half];
}
export function tap(def: MendPuzzle, st: MendState, h: Help = {}): MendEvent {
  if (st.kind !== "shape" || st.inFire) return null;
  const [lo, hi] = workable(def, h);
  if (st.glow < lo) {
    st.coldTaps += 1;
    return "tap_cold";
  }
  // a hot tap straightens it; past the window it still straightens but the metal is scorched
  if (st.glow > hi) st.scorched = true;
  st.bend = Math.max(0, st.bend - 1 / BENCH.tapsToStraighten);
  st.glow = Math.max(0, st.glow - 0.12); // each blow takes some heat
  if (st.bend <= 0.001) return finishStep(def, st, (st.scorched ? 0.5 : 1) - Math.min(0.3, st.coldTaps * 0.05));
  return "tap_good";
}

// ---- fit ----
export function fitPart(def: MendPuzzle, st: MendState, part: number, slot: number): MendEvent {
  const s = def.steps[st.step];
  if (st.kind !== "fit" || !s || s.kind !== "fit" || st.fitted[part]) return null;
  if (part !== slot) return "not_here";
  st.fitted[part] = true;
  if (st.fitted.every(Boolean)) return finishStep(def, st, 1);
  return "snap";
}

// ---- bind ----
/** The seam, as a function from 0..1 along it to a height offset, -0.5..0.5 of the board's height. */
export function seam(def: MendPuzzle, u: number): number {
  const s = def.steps[def.steps.findIndex((x) => x.kind === "bind")];
  const waves = s && s.kind === "bind" ? s.waves : 2;
  return Math.sin(u * Math.PI * waves) * 0.22 + Math.sin(u * Math.PI * waves * 2.3) * 0.06;
}
/** The stylus moved to (u, y) along the seam. */
export function traceTo(def: MendPuzzle, st: MendState, u: number, y: number, h: Help = {}): MendEvent {
  if (st.kind !== "bind" || u <= st.trace) return null;
  const step = Math.min(u, st.trace + 0.05) - st.trace; // a jump ahead only counts a little at a time
  const off = Math.abs(y - seam(def, st.trace + step)) > BENCH.traceBand * ease(h) * tight(def);
  st.trace += step;
  if (off) st.offLine += step;
  if (st.trace >= 0.999) return finishStep(def, st, 1 - st.offLine * 1.5);
  return off ? "off_line" : "tracing";
}

/** Time passing: the heat rises or falls and the stroke clock runs. */
export function stepBench(def: MendPuzzle, st: MendState, dt: number, h: Help = {}): MendEvent {
  st.lastStroke += dt;
  if (st.kind !== "shape") return null;
  const before = st.glow;
  st.glow = st.inFire ? Math.min(1, st.glow + (BENCH.heatRate * dt) / 1000) : Math.max(0, st.glow - (BENCH.coolRate * dt) / 1000 / Math.min(1.3, ease(h)));
  if (st.inFire && st.glow >= BENCH.scorch && before < BENCH.scorch) {
    st.scorched = true;
    return "scorched";
  }
  return st.inFire && before < workable(def, h)[0] && st.glow >= workable(def, h)[0] ? "glowing" : null;
}

/** How it turned out. */
export function result(st: MendState): Result {
  if (!st.marks.length) return "rough";
  const avg = st.marks.reduce((a, b) => a + b, 0) / st.marks.length;
  return avg >= 0.85 ? "fine" : avg >= 0.5 ? "sound" : "rough";
}

/** Is this repair fair and complete. Used by the content checker. Returns what is wrong, or null. */
export function mendProblem(def: MendPuzzle): string | null {
  if (def.steps.length < 2 || def.steps.length > 4) return "a repair has two to four steps";
  if (new Set(def.steps.map((s) => s.kind)).size !== def.steps.length) return "each step kind once per repair";
  for (const s of def.steps) {
    if (s.kind === "unscrew" && (s.rusted ?? []).some((i) => i >= s.screws)) return "a rusted screw that is not there";
    if (s.kind === "fit" && s.parts.length < 1) return "nothing to fit";
  }
  return null;
}
