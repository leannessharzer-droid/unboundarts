// Skills that grow with use (D68). Every Art has a level that rises as you use it, Skyrim style.
// Doing something counts more than looking; doing it to something new counts double. A level never goes down.
// Levels open new powers: tree nodes can wait on a level ({ skill, atLeast }) and work comes out fine once you are good at it.
import type { Pack } from "./content";
import type { GameEvent, GameState } from "./state";

export const XP = { look: 4, act: 12, work: 30, firstTimeBonus: 2 } as const;

/** Experience needed to reach a level: 0 for level 1, then 40, 120, 240, 400, 600... */
export function xpFor(level: number): number {
  return 20 * level * (level - 1);
}

export function levelOf(xp: number): number {
  let l = 1;
  while (xp >= xpFor(l + 1)) l += 1;
  return l;
}

/** Which Art a verb belongs to, if any. */
export function artOfVerb(pack: Pack, verb: string): string | null {
  for (const a of pack.arts.values()) {
    if (a.caps.includes(verb)) return a.id;
    // a power one of its nodes grants later, at a level milestone (D73)
    if (a.nodes.some((n) => n.grants?.some((g) => "learnCap" in g && g.learnCap === verb))) return a.id;
  }
  return null;
}

export function skillLevel(s: GameState, art: string): number {
  return levelOf(s.skills.get(art) ?? 0);
}

/** How far through the current level, 0 to 1, for the bar in the Arts panel. */
export function levelProgress(s: GameState, art: string): number {
  const xp = s.skills.get(art) ?? 0, l = levelOf(xp);
  return (xp - xpFor(l)) / (xpFor(l + 1) - xpFor(l));
}

/** Earn experience in the Art a verb belongs to. Returns a level event for each level gained. */
export function gainXp(s: GameState, pack: Pack, verb: string, kind: keyof Omit<typeof XP, "firstTimeBonus">, firstTime: boolean): GameEvent[] {
  const art = artOfVerb(pack, verb);
  if (!art) return [];
  const before = skillLevel(s, art);
  s.skills.set(art, (s.skills.get(art) ?? 0) + XP[kind] * (firstTime ? XP.firstTimeBonus : 1));
  const after = skillLevel(s, art);
  const out: GameEvent[] = [];
  for (let l = before + 1; l <= after; l++) out.push({ type: "level", art, level: l });
  return out;
}
