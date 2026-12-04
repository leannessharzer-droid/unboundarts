// Echo Mend: the Artifice interaction (D63).
// Touch a broken thing and its memory of working plays as a ghost laid over it. Every part of the ghost moves true.
// The real part that is wrong moves differently: it stalls, lags, falls short, rattles, turns the wrong way or goes dark.
//  1. Watch. Find where the real thing parts ways with its ghost and name that part.
//     Naming a part that moves true costs a little time: the memory fades and has to come back.
//  2. Fit. The broken part lifts out and the ghost keeps moving. Set the part back in at the moment the ghost
//     of that part comes round to rest in its place. Too early or too late and it does not seat. Nothing is lost.
// The tier sets how plain the fault is, how fast the ghost moves, how long its place stays open and whether the ghost flickers.
import type { MendFault, MendPuzzle, MendShape } from "../schema";

// A small steady random number source, so a puzzle always starts the same way and bugs can be repeated.
export function seeded(seedText: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seedText.length; i++) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What each tier asks. Plainness is how far the broken part strays from its ghost: 1 is plain to see. */
export const MEND_TIERS = {
  1: { periodMs: 2600, window: 0.2, plain: 1, flicker: 0 },
  2: { periodMs: 2300, window: 0.17, plain: 0.75, flicker: 0 },
  3: { periodMs: 2050, window: 0.14, plain: 0.55, flicker: 0.3 },
  4: { periodMs: 1850, window: 0.12, plain: 0.45, flicker: 0.4 },
  5: { periodMs: 1650, window: 0.1, plain: 0.35, flicker: 0.5 },
} as const;

/** How long the ghost stays faded after naming a part that moves true. */
export const FADE_MS = 1600;

/** The kind of movement each shape makes when the machine runs. */
export type Motion = "turn" | "slide" | "swing" | "squash" | "rock" | "glow";
export const MOTION: Record<MendShape, Motion> = {
  cog: "turn",
  ring: "turn",
  arm: "slide",
  shutter: "swing",
  spring: "squash",
  pin: "rock",
  wick: "glow",
  lens: "glow",
  pane: "glow",
};

/** The faults that make sense for each kind of movement. Content may only use these. */
export const FAULTS_FOR: Record<Motion, MendFault[]> = {
  turn: ["stall", "lag", "short", "jitter", "reverse"],
  slide: ["stall", "lag", "short", "jitter"],
  swing: ["stall", "lag", "short", "jitter"],
  squash: ["stall", "lag", "short", "jitter"],
  rock: ["stall", "lag", "short", "jitter"],
  glow: ["stall", "lag", "dark", "jitter"],
};

/**
 * Where a part is in its movement at a moment of the cycle, as one number.
 * For turning parts it is the angle in turns (it keeps growing). For the rest it runs 0 at rest to 1 at full stretch.
 * phase runs 0 to 1 over one turn of the machine. Every part comes to rest at phase 0.
 */
export function pose(motion: Motion, phase: number): number {
  const p = ((phase % 1) + 1) % 1;
  if (motion === "turn") return p;
  return (1 - Math.cos(p * Math.PI * 2)) / 2;
}

/** Where the real part is, given its fault and how plain the tier makes it. `t` is time in ms, for rattling. */
export function realPose(motion: Motion, fault: MendFault | undefined, phase: number, plain: number, t = 0): number {
  if (!fault) return pose(motion, phase);
  const p = ((phase % 1) + 1) % 1;
  switch (fault) {
    case "stall": {
      // it sticks for a stretch of every turn, then jumps to catch up
      const from = 0.3, len = 0.12 + 0.3 * plain;
      return p >= from && p < from + len ? pose(motion, from) : pose(motion, p);
    }
    case "lag":
      return pose(motion, p - (0.06 + 0.2 * plain));
    case "short":
      // a turning part that falls short only rocks to and fro; the rest stop short of their full stretch
      return motion === "turn" ? 0.35 * (1 - 0.6 * plain) * Math.sin(p * Math.PI * 2) : pose(motion, p) * (1 - (0.25 + 0.5 * plain));
    case "jitter":
      return pose(motion, p) + Math.sin(t * 0.06) * (0.02 + 0.07 * plain) + Math.sin(t * 0.137) * (0.01 + 0.03 * plain);
    case "reverse":
      return -p;
    case "dark": {
      // it fails to light for part of every turn
      const off = p > 0.45 && p < 0.45 + 0.15 + 0.3 * plain;
      return off ? 0 : pose(motion, p);
    }
  }
}

export interface MendState {
  stage: "watch" | "fit" | "done";
  /** The parts still wrong, in the order they will be fitted. */
  faults: string[];
  /** The part being fitted now. */
  fitting: string | null;
  /** The phase of the cycle at which each part comes to rest in its place, 0 for all. */
  clock: number; // ms since the start
  fadedUntil: number; // the ghost is faded until this time after a wrong guess
  wrongNames: number;
  missedFits: number;
  named: string[]; // faults already named and lifted out
  fixed: string[];
}

export interface MendOptions {
  /** Steady Hand (a perk) and Assist both widen the moment and slow the ghost. */
  steady?: boolean;
  assist?: boolean;
}

export function tierOf(def: MendPuzzle) {
  return MEND_TIERS[def.tier as 1 | 2 | 3 | 4 | 5];
}

/** The length of one turn of the machine, with the player's help applied. */
export function periodMs(def: MendPuzzle, o: MendOptions = {}): number {
  return tierOf(def).periodMs * (o.steady ? 1.25 : 1) * (o.assist ? 1.4 : 1);
}

/** How wide the moment is for setting a part in, as a share of one turn. */
export function windowOf(def: MendPuzzle, o: MendOptions = {}): number {
  return Math.min(0.4, tierOf(def).window * (o.steady ? 1.5 : 1) * (o.assist ? 2 : 1));
}

export function startMend(def: MendPuzzle): MendState {
  return {
    stage: "watch",
    faults: def.parts.filter((p) => p.fault).map((p) => p.id),
    fitting: null,
    clock: 0,
    fadedUntil: 0,
    wrongNames: 0,
    missedFits: 0,
    named: [],
    fixed: [],
  };
}

export function phaseAt(def: MendPuzzle, st: MendState, o: MendOptions = {}): number {
  return (st.clock / periodMs(def, o)) % 1;
}

export function stepMend(st: MendState, dt: number): void {
  if (st.stage !== "done") st.clock += dt;
}

/** Is the ghost showing right now. It fades after a wrong guess, and on higher tiers it flickers. */
export function ghostShows(def: MendPuzzle, st: MendState, o: MendOptions = {}): number {
  if (st.clock < st.fadedUntil) return 0.08;
  const fl = o.assist ? 0 : tierOf(def).flicker;
  if (!fl) return 1;
  // a slow flicker: the memory drifts in and out, never off for long
  const w = (Math.sin(st.clock / 430) + Math.sin(st.clock / 170) * 0.5) / 1.5;
  return w < -1 + fl * 1.6 ? 0.15 : 1;
}

export type NameResult = "right" | "true" | "fading" | "not_now";

/** Name the part that is wrong. */
export function namePart(def: MendPuzzle, st: MendState, partId: string): NameResult {
  if (st.stage !== "watch") return "not_now";
  if (st.clock < st.fadedUntil) return "fading";
  if (!st.faults.includes(partId) || st.named.includes(partId)) {
    st.wrongNames += 1;
    st.fadedUntil = st.clock + FADE_MS;
    return "true";
  }
  st.named.push(partId);
  st.fitting = partId;
  st.stage = "fit";
  return "right";
}

/** How far the ghost of the part being fitted is from rest, as a share of one turn, 0 being exactly at rest. */
export function fromRest(def: MendPuzzle, st: MendState, o: MendOptions = {}): number {
  const p = phaseAt(def, st, o);
  return Math.min(p, 1 - p);
}

/** Is the place open right now. */
export function placeOpen(def: MendPuzzle, st: MendState, o: MendOptions = {}): boolean {
  return st.stage === "fit" && fromRest(def, st, o) <= windowOf(def, o) / 2;
}

export type FitResult = "seated" | "done" | "early" | "late" | "not_now";

/** Set the part in now. */
export function fitNow(def: MendPuzzle, st: MendState, o: MendOptions = {}): FitResult {
  if (st.stage !== "fit" || !st.fitting) return "not_now";
  if (!placeOpen(def, st, o)) {
    st.missedFits += 1;
    return phaseAt(def, st, o) > 0.5 ? "early" : "late";
  }
  st.fixed.push(st.fitting);
  st.fitting = null;
  if (st.fixed.length >= st.faults.length) {
    st.stage = "done";
    return "done";
  }
  st.stage = "watch";
  return "seated";
}

/** Can this repair be done at all, and is it fair. Used by the content checker. Returns what is wrong, or null. */
export function mendProblem(def: MendPuzzle): string | null {
  const faults = def.parts.filter((p) => p.fault);
  if (!faults.length) return "no part is wrong";
  if (faults.length > 2) return "more than two faults at once is too many";
  if (faults.length === 2 && def.tier < 2) return "two faults at once is not for the first tier";
  if (def.parts.length - faults.length < 1) return "there must be at least one true part to compare against";
  for (const p of faults) if (!FAULTS_FOR[MOTION[p.shape]].includes(p.fault!)) return `a ${p.shape} cannot ${p.fault}`;
  if (def.parts.some((p) => p.worn && p.fault)) return "a worn part is a decoy and must move true";
  if (def.parts.some((p) => p.item && !p.fault)) return "only a wrong part needs a new piece";
  return null;
}
