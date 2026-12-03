// Mend: the Artifice interaction. Pull out what is broken, turn each part the right way round and seat it.
// A wrong try never costs anything. The part just does not go in.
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

export interface MendSlot {
  id: string;
  shape: MendShape;
  x: number;
  y: number;
  rot: number;
  state: "broken" | "empty" | "filled";
  partId?: string;
}

export interface MendPart {
  id: string;
  shape: MendShape;
  rot: number;
  placed: boolean;
  item?: string;
}

export interface MendState {
  slots: MendSlot[];
  parts: MendPart[];
  tries: number;
}

export type PlaceResult = "ok" | "wrong_shape" | "wrong_way" | "jammed" | "taken";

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
  const slots: MendSlot[] = def.slots.map((sl) => ({ id: sl.id, shape: sl.shape, x: sl.x, y: sl.y, rot: sl.rot, state: sl.broken ? "broken" : "empty" }));
  const parts: MendPart[] = def.parts.map((p) => {
    const slot = def.slots.find((sl) => sl.shape === p.shape);
    let rot = Math.floor(rnd() * 4);
    // Parts that have a right way round always start the wrong way, so turning them is part of the job.
    if (slot && SYMMETRY[p.shape] > 1 && fitsRotation(p.shape, rot, slot.rot)) rot = (rot + 1) % 4;
    const part: MendPart = { id: p.id, shape: p.shape, rot, placed: false };
    if (p.item) part.item = p.item;
    return part;
  });
  // Shuffle the tray so the parts are not laid out in the order of the answer.
  for (let i = parts.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [parts[i], parts[j]] = [parts[j]!, parts[i]!];
  }
  return { slots, parts, tries: 0 };
}

export function rotatePart(st: MendState, partId: string, by = 1): void {
  const p = st.parts.find((x) => x.id === partId);
  if (p && !p.placed) p.rot = (((p.rot + by) % 4) + 4) % 4;
}

/** Pull a broken part out of a jammed slot. */
export function clearSlot(st: MendState, slotId: string): boolean {
  const sl = st.slots.find((x) => x.id === slotId);
  if (!sl || sl.state !== "broken") return false;
  sl.state = "empty";
  return true;
}

export function tryPlace(st: MendState, partId: string, slotId: string, autoTurn = false): PlaceResult {
  const p = st.parts.find((x) => x.id === partId);
  const sl = st.slots.find((x) => x.id === slotId);
  if (!p || !sl || p.placed) return "taken";
  st.tries += 1;
  if (sl.state === "broken") return "jammed";
  if (sl.state === "filled") return "taken";
  if (p.shape !== sl.shape) return "wrong_shape";
  if (!fitsRotation(p.shape, p.rot, sl.rot)) {
    if (!autoTurn) return "wrong_way";
    p.rot = sl.rot;
  }
  p.placed = true;
  sl.state = "filled";
  sl.partId = p.id;
  return "ok";
}

export function mendDone(st: MendState): boolean {
  return st.slots.every((sl) => sl.state === "filled");
}

/** Can this puzzle be finished at all. Used by the content checker. */
export function mendSolvable(def: MendPuzzle): boolean {
  const need = new Map<string, number>();
  for (const sl of def.slots) need.set(sl.shape, (need.get(sl.shape) ?? 0) + 1);
  const have = new Map<string, number>();
  for (const p of def.parts) have.set(p.shape, (have.get(p.shape) ?? 0) + 1);
  if (need.size !== have.size) return false;
  for (const [shape, n] of need) if (have.get(shape) !== n) return false;
  return true;
}
