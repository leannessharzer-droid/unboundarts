// Mend: the Artifice interaction. Find what is wrong, take apart what is in the way, fit the right parts the right
// way round and turn the crank to prove it runs.
//
// What makes it a puzzle and not a sorting job (D51):
//  - Not every fault shows. A worn part sits in its slot looking fine. The crank finds it, or taking it out does.
//  - Some slots sit under others. To reach the one underneath, take the top one off first, then put it back.
//  - The tray holds spares that look right and are not: the same shape, a size too small or too big. They seat,
//    then slip when the crank turns. The empty slot shows the size it wants, so a careful eye spots them first.
//  - It is not mended until the crank turns all the way through.
// A wrong try never costs anything. Nothing good is ever lost: a worn part goes on the scrap pile, a sound one goes
// back in the tray the way it came out.
import type { MendPuzzle, MendShape } from "../schema";

/** How many quarter turns bring a shape back to looking the same. 1 means it looks the same every way round. */
export const SYMMETRY: Record<MendShape, 1 | 2 | 4> = {
  cog: 1,
  ring: 1,
  pane: 1,
  pin: 2,
  spring: 2,
  shutter: 4,
  wick: 4,
  lens: 4,
  arm: 4,
};

/** How big each size draws, against the middle size. */
export const SIZE_SCALE: Record<number, number> = { 1: 0.8, 2: 1, 3: 1.2 };

export interface MendSlot {
  id: string;
  shape: MendShape;
  x: number;
  y: number;
  rot: number;
  size: number;
  under?: string; // the slot that sits on top of this one
  state: "broken" | "empty" | "filled";
  partId?: string;
}

export interface MendPart {
  id: string;
  shape: MendShape;
  size: number;
  rot: number;
  placed: boolean;
  worn: boolean;
  scrapped: boolean;
  item?: string;
}

export type Fault = "missing" | "jammed" | "worn" | "slips";

export interface TestResult {
  ok: boolean;
  /** Where the crank stops, in the order the drive runs. Only the first unless the easier setting is on. */
  faults: { slot: string; why: Fault }[];
}

export interface MendState {
  slots: MendSlot[];
  parts: MendPart[];
  tries: number;
  tests: number;
  running: boolean; // the crank went all the way round: mended
  last: TestResult | null;
}

export type PlaceResult = "ok" | "wrong_shape" | "wrong_way" | "jammed" | "taken" | "covered";
export type PullResult = "pulled" | "scrapped" | "cleared" | "covered" | "nothing";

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

export function fitsRotation(shape: MendShape, partRot: number, slotRot: number): boolean {
  return (((partRot - slotRot) % SYMMETRY[shape]) + SYMMETRY[shape]) % SYMMETRY[shape] === 0;
}

export function startMend(def: MendPuzzle): MendState {
  const rnd = seeded(def.id);
  const parts: MendPart[] = [];
  const slots: MendSlot[] = def.slots.map((sl) => {
    const slot: MendSlot = { id: sl.id, shape: sl.shape, x: sl.x, y: sl.y, rot: sl.rot, size: sl.size ?? 2, state: sl.broken ? "broken" : "empty" };
    if (sl.under) slot.under = sl.under;
    // a part already in place: sound, or worn through and looking fine
    if (!sl.broken && (sl.fitted || sl.worn)) {
      const id = `f.${sl.id}`;
      parts.push({ id, shape: sl.shape, size: slot.size, rot: sl.rot, placed: true, worn: !!sl.worn, scrapped: false });
      slot.state = "filled";
      slot.partId = id;
    }
    return slot;
  });
  const loose: MendPart[] = def.parts.map((p) => {
    const slot = def.slots.find((sl) => sl.shape === p.shape);
    let rot = Math.floor(rnd() * 4);
    // Parts that have a right way round always start the wrong way, so turning them is part of the job.
    if (slot && SYMMETRY[p.shape] > 1 && fitsRotation(p.shape, rot, slot.rot)) rot = (rot + 1) % 4;
    const part: MendPart = { id: p.id, shape: p.shape, size: p.size ?? 2, rot, placed: false, worn: false, scrapped: false };
    if (p.item) part.item = p.item;
    return part;
  });
  // Shuffle the tray so the parts are not laid out in the order of the answer.
  for (let i = loose.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [loose[i], loose[j]] = [loose[j]!, loose[i]!];
  }
  return { slots, parts: [...parts, ...loose], tries: 0, tests: 0, running: false, last: null };
}

const slotOf = (st: MendState, id: string) => st.slots.find((x) => x.id === id);
const partOf = (st: MendState, id: string) => st.parts.find((x) => x.id === id);

/** The parts lying in the tray, ready to pick up. */
export function trayParts(st: MendState): MendPart[] {
  return st.parts.filter((p) => !p.placed && !p.scrapped);
}

/** Is something seated on top of this slot. */
export function covered(st: MendState, slotId: string): boolean {
  const sl = slotOf(st, slotId);
  if (!sl?.under) return false;
  const top = slotOf(st, sl.under);
  return !!top && top.state === "filled";
}

export function rotatePart(st: MendState, partId: string, by = 1): void {
  const p = partOf(st, partId);
  if (p && !p.placed) p.rot = (((p.rot + by) % 4) + 4) % 4;
}

/** Take a part out of a slot: the cracked one jammed in it, or whatever is seated there. */
export function pullSlot(st: MendState, slotId: string): PullResult {
  const sl = slotOf(st, slotId);
  if (!sl || sl.state === "empty") return "nothing";
  if (covered(st, slotId)) return "covered";
  st.running = false;
  if (sl.state === "broken") {
    sl.state = "empty";
    return "cleared";
  }
  const p = partOf(st, sl.partId!)!;
  sl.state = "empty";
  delete sl.partId;
  p.placed = false;
  if (p.worn) {
    p.scrapped = true;
    return "scrapped";
  }
  p.rot = sl.rot; // it comes out the way it went in, so putting it back is easy
  return "pulled";
}

/** Older name for pulling a cracked part, kept for the tests and the bot. */
export function clearSlot(st: MendState, slotId: string): boolean {
  const sl = slotOf(st, slotId);
  if (!sl || sl.state !== "broken") return false;
  return pullSlot(st, slotId) === "cleared";
}

export function tryPlace(st: MendState, partId: string, slotId: string, autoTurn = false): PlaceResult {
  const p = partOf(st, partId);
  const sl = slotOf(st, slotId);
  if (!p || !sl || p.placed || p.scrapped) return "taken";
  st.tries += 1;
  if (sl.state === "broken") return "jammed";
  if (sl.state === "filled") return "taken";
  if (covered(st, slotId)) return "covered";
  if (p.shape !== sl.shape) return "wrong_shape";
  if (!fitsRotation(p.shape, p.rot, sl.rot)) {
    if (!autoTurn) return "wrong_way";
    p.rot = sl.rot;
  }
  p.placed = true;
  sl.state = "filled";
  sl.partId = p.id;
  st.running = false;
  return "ok";
}

/** What would stop the drive at this slot, if anything. */
function faultAt(st: MendState, sl: MendSlot): Fault | null {
  if (sl.state === "broken") return "jammed";
  if (sl.state === "empty") return "missing";
  const p = partOf(st, sl.partId!)!;
  if (p.worn) return "worn";
  if (p.size !== sl.size) return "slips";
  return null;
}

/** Turn the crank. The drive runs through the slots in order and stops at the first fault. */
export function runTest(st: MendState, all = false): TestResult {
  st.tests += 1;
  const faults: TestResult["faults"] = [];
  for (const sl of st.slots) {
    const why = faultAt(st, sl);
    if (why) {
      faults.push({ slot: sl.id, why });
      if (!all) break;
    }
  }
  const r = { ok: faults.length === 0, faults };
  st.running = r.ok;
  st.last = r;
  return r;
}

export function mendDone(st: MendState): boolean {
  return st.running;
}

/** True when every slot holds the right part. The crank still has to prove it. */
export function mendReady(st: MendState): boolean {
  return st.slots.every((sl) => faultAt(st, sl) === null);
}

export type MendMove = { do: "pull"; slot: string } | { do: "turn"; part: string; slot: string } | { do: "place"; part: string; slot: string } | { do: "test" };

export interface Patience {
  /** The slot the crank last stopped at, and what was in it then. Kept until that slot changes. */
  target: { slot: string; part: string | null } | null;
  /** Parts that slipped in a slot. A patient player does not try them there again. */
  slipped: Record<string, string[]>;
}

export const newPatience = (): Patience => ({ target: null, slipped: {} });

/**
 * The next move of a patient player who is not careful: one who does not compare sizes and finds faults only by
 * turning the crank. The content checker plays every Mend this way to prove nobody is ever stuck, and the browser
 * tests play the real screen with it. Call learn() with every crank result.
 */
export function nextMove(st: MendState, pat: Patience): MendMove | null {
  if (st.running) return null;
  const t = pat.target;
  if (t) {
    const sl = slotOf(st, t.slot)!;
    const same = sl.state === "broken" || (sl.state === "filled" && sl.partId === t.part);
    if (sl.state === "empty" && covered(st, sl.id)) return { do: "pull", slot: sl.under! }; // a gap with something on top
    if (same) {
      if (covered(st, sl.id)) return { do: "pull", slot: sl.under! };
      if (sl.state === "filled") {
        const p = partOf(st, sl.partId!)!;
        if (!p.worn) (pat.slipped[sl.id] ??= []).push(p.id);
      }
      return { do: "pull", slot: sl.id };
    }
    if (sl.state === "filled") pat.target = null; // a new part went in: the crank will tell
  }
  // anything visibly cracked comes out first
  const cracked = st.slots.find((sl) => sl.state === "broken" && !covered(st, sl.id));
  if (cracked) return { do: "pull", slot: cracked.id };
  // fill an empty slot, lower ones first so a top one never blocks them
  const empty = st.slots
    .filter((sl) => sl.state === "empty" && !covered(st, sl.id))
    .sort((a, b) => Number(!a.under) - Number(!b.under) || Number(b.id === t?.slot) - Number(a.id === t?.slot));
  for (const sl of empty) {
    const tried = pat.slipped[sl.id] ?? [];
    const part = trayParts(st).find((p) => p.shape === sl.shape && !tried.includes(p.id));
    if (!part) continue;
    if (!fitsRotation(part.shape, part.rot, sl.rot)) return { do: "turn", part: part.id, slot: sl.id };
    return { do: "place", part: part.id, slot: sl.id };
  }
  return { do: "test" };
}

/** Tell the patient player what the crank showed. */
export function learn(st: MendState, pat: Patience, r: TestResult): void {
  const f = r.faults[0];
  if (!f) {
    pat.target = null;
    return;
  }
  const sl = slotOf(st, f.slot)!;
  pat.target = { slot: f.slot, part: sl.state === "filled" ? sl.partId! : null };
}

/** Play one move. Returns false if the move did nothing, which a proof treats as stuck. */
export function playMove(st: MendState, pat: Patience, mv: MendMove, autoTurn = false): boolean {
  if (mv.do === "test") {
    learn(st, pat, runTest(st));
    return true;
  }
  if (mv.do === "turn") {
    rotatePart(st, mv.part);
    return true;
  }
  if (mv.do === "pull") {
    const r = pullSlot(st, mv.slot);
    if (r === "nothing" || r === "covered") return false;
    if (pat.target?.slot === mv.slot) pat.target = null;
    return true;
  }
  return tryPlace(st, mv.part, mv.slot, autoTurn) === "ok";
}

/** Does a slot sit under itself, through a chain of slots on top of slots. */
function looped(def: MendPuzzle): boolean {
  for (const sl of def.slots) {
    const seen = new Set<string>();
    let cur: string | undefined = sl.id;
    while (cur) {
      if (seen.has(cur)) return true;
      seen.add(cur);
      cur = def.slots.find((x) => x.id === cur)?.under;
    }
  }
  return false;
}

/**
 * Can this puzzle be finished, and finished by a careless but patient player. Used by the content checker.
 * Returns the number of moves that player needed, or 0 if they got stuck.
 */
export function mendSolvable(def: MendPuzzle, autoTurn = false): number {
  const ids = new Set(def.slots.map((s) => s.id));
  if (ids.size !== def.slots.length) return 0;
  if (def.slots.some((s) => s.under !== undefined && (!ids.has(s.under) || s.under === s.id)) || looped(def)) return 0;
  const st = startMend(def);
  const pat = newPatience();
  for (let n = 1; n <= 600; n++) {
    const mv = nextMove(st, pat);
    if (!mv) return mendReady(st) ? n : 0;
    if (!playMove(st, pat, mv, autoTurn)) return 0;
  }
  return 0;
}
