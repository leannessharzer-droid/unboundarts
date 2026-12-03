// Brew: the rules of the apothecary bench. Crush the herb, pour a measure, warm it and take it off at the right colour.
// The design asks for readable tool states, generous timing and no lost ingredients. So:
//  - crushing is counted, not timed. The player decides when the herb is ready and can see it change.
//  - pouring too much is tipped back. Nothing is spilled and nothing is lost.
//  - the heat is a choice: low is slow and forgiving, high is quick and tight. Taking it off too late scorches it.
// A careless brew still makes the remedy. A careful one is a fine remedy, and the world notices.
import type { BrewPuzzle } from "../schema";

export type BrewStage = "crush" | "pour" | "heat" | "done";
export type Heat = 0 | 1 | 2; // low, medium, high

export interface BrewState {
  stage: BrewStage;
  presses: number; // pestle strokes so far
  level: number; // 0 to 1, how full the measure is
  heat: Heat;
  colour: number; // 0 green, readyAt gold, past the window scorched
  runny: boolean; // crushed past a paste
  scorched: boolean; // left on the heat past the window
  tips: number; // times a measure was tipped back, for the play log
}

export type BrewEvent = "paste" | "runny" | "measured" | "too_much" | "not_ready" | "ready" | "scorched" | "done" | "still_whole" | null;

const POUR_RATE = 0.42; // of the jug per second while pouring
const TIP = 0.12; // how much one tip pours back
export const HEAT_RATE = [0.07, 0.14, 0.28] as const; // colour per second at each setting

export function startBrew(): BrewState {
  return { stage: "crush", presses: 0, level: 0, heat: 0, colour: 0, runny: false, scorched: false, tips: 0 };
}

/** How many strokes make a paste, and how many before it runs. The easier setting allows more. */
export function crushWindow(def: BrewPuzzle, assist = false): [number, number] {
  return [def.crush[0], def.crush[1] + (assist ? 4 : 0)];
}

/** The marks on the jug. */
export function pourBand(def: BrewPuzzle, assist = false): [number, number] {
  const mid = (def.pour[0] + def.pour[1]) / 2, half = ((def.pour[1] - def.pour[0]) / 2) * (assist ? 1.6 : 1);
  return [Math.max(0.05, mid - half), Math.min(0.98, mid + half)];
}

/** The colour to take it off at. The Careful hand perk widens it by half. */
export function heatWindow(def: BrewPuzzle, assist = false, hand = false): [number, number] {
  const half = (def.window / 2) * (assist ? 2 : 1) * (hand ? 1.5 : 1);
  return [def.readyAt - half, def.readyAt + half];
}

/** One stroke of the pestle. */
export function crush(st: BrewState, def: BrewPuzzle, assist = false): BrewEvent {
  if (st.stage !== "crush") return null;
  st.presses += 1;
  const [lo, hi] = crushWindow(def, assist);
  if (st.presses === lo) return "paste";
  if (st.presses === hi + 1) {
    st.runny = true;
    return "runny";
  }
  return null;
}

/** Scrape the mortar into the pot. Only once the herb is no longer whole. */
export function scrape(st: BrewState, def: BrewPuzzle, assist = false): BrewEvent {
  if (st.stage !== "crush") return null;
  if (st.presses < crushWindow(def, assist)[0]) return "still_whole";
  st.stage = "pour";
  return "paste";
}

/** Pour for a moment. Returns "too_much" the moment the level passes the top mark. */
export function pour(st: BrewState, def: BrewPuzzle, dtMs: number, assist = false): BrewEvent {
  if (st.stage !== "pour") return null;
  const before = st.level;
  st.level = Math.min(1, st.level + (POUR_RATE * dtMs) / 1000);
  const hi = pourBand(def, assist)[1];
  return before <= hi && st.level > hi ? "too_much" : null;
}

/** Tip a little back out of the jug. Nothing is wasted: it goes back into the pitcher. */
export function tipBack(st: BrewState): BrewEvent {
  if (st.stage !== "pour" || st.level <= 0) return null;
  st.level = Math.max(0, st.level - TIP);
  st.tips += 1;
  return null;
}

/** Stop pouring. If the level sits between the marks, the measure goes in and the pot goes on the heat. */
export function settle(st: BrewState, def: BrewPuzzle, assist = false): BrewEvent {
  if (st.stage !== "pour") return null;
  const [lo, hi] = pourBand(def, assist);
  if (st.level >= lo && st.level <= hi) {
    st.stage = "heat";
    return "measured";
  }
  return st.level > hi ? "too_much" : null;
}

export function setHeat(st: BrewState, heat: Heat): void {
  st.heat = heat;
}

/** Time on the burner. */
export function warm(st: BrewState, def: BrewPuzzle, dtMs: number, assist = false, hand = false): BrewEvent {
  if (st.stage !== "heat") return null;
  const before = st.colour;
  st.colour += (HEAT_RATE[st.heat] * dtMs) / 1000;
  const [lo, hi] = heatWindow(def, assist, hand);
  if (before < lo && st.colour >= lo) return "ready";
  if (before <= hi && st.colour > hi) {
    st.scorched = true;
    return "scorched";
  }
  return null;
}

/** Take it off the heat. Too early and it is not ready yet, and nothing happens. Any time after, it is done. */
export function takeOff(st: BrewState, def: BrewPuzzle, assist = false, hand = false): BrewEvent {
  if (st.stage !== "heat") return null;
  if (st.colour < heatWindow(def, assist, hand)[0]) return "not_ready";
  st.stage = "done";
  return "done";
}

/** A fine remedy needs a paste, not a juice, and gold, not brown. Anything else is still a remedy. */
export function isFine(st: BrewState): boolean {
  return st.stage === "done" && !st.runny && !st.scorched;
}

/**
 * Proofs, run by the content checker for every brew in the game:
 * a careful player makes a fine remedy on the slowest heat, and a careless one (crushes too long, pours too much,
 * leaves it on high and walks away) still finishes with a plain one. Nobody is ever stuck at the bench.
 */
export function brewSolvable(def: BrewPuzzle): { careful: boolean; careless: boolean } {
  const ok = def.crush[0] >= 1 && def.crush[1] >= def.crush[0] && def.pour[0] > 0.05 && def.pour[1] < 0.98 && def.pour[1] - def.pour[0] >= TIP
    && def.readyAt > 0 && def.window > 0 && def.readyAt - def.window / 2 > 0.05;
  if (!ok) return { careful: false, careless: false };
  const careful = startBrew();
  for (let i = 0; i < def.crush[0]; i++) crush(careful, def);
  scrape(careful, def);
  const mid = (def.pour[0] + def.pour[1]) / 2;
  while (careful.level < mid) pour(careful, def, 16);
  settle(careful, def);
  setHeat(careful, 0);
  for (let t = 0; t < 120000 && careful.stage === "heat"; t += 16) {
    warm(careful, def, 16);
    if (careful.colour >= def.readyAt) takeOff(careful, def);
  }
  const careless = startBrew();
  for (let i = 0; i < def.crush[1] + 6; i++) crush(careless, def);
  scrape(careless, def);
  for (let t = 0; t < 4000; t += 16) pour(careless, def, 16);
  for (let i = 0; i < 20 && settle(careless, def) !== "measured"; i++) tipBack(careless);
  setHeat(careless, 2);
  for (let t = 0; t < 30000; t += 16) warm(careless, def, 16);
  takeOff(careless, def);
  return { careful: isFine(careful), careless: careless.stage === "done" && !isFine(careless) };
}
