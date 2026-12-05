// Saving and loading. A save stores facts only and carries a version number.
// Every released save version is kept as a test fixture so an update can never quietly break an old save.
import { z } from "zod";
import type { Pack } from "./content";
import { exitAt, solidBoxes, tileWalkable } from "./grid";
import { artOfVerb, XP } from "./skills";
import { newGame, noteUse, settle, TILE, type GameState } from "./state";

export const SAVE_VERSION = 1;
export const SAVE_FORMAT = "unboundarts-save";

const SaveV1 = z.object({
  format: z.literal(SAVE_FORMAT),
  v: z.literal(1),
  build: z.string(),
  savedAt: z.string(),
  state: z.object({
    zone: z.string(),
    x: z.number(),
    y: z.number(),
    facing: z.number(),
    flags: z.array(z.string()),
    items: z.record(z.string(), z.number()),
    arts: z.array(z.string()),
    caps: z.array(z.string()),
    nodes: z.array(z.string()).optional(), // added in 0.7.0, missing from older saves
    uses: z.record(z.string(), z.array(z.string())).optional(),
    skills: z.record(z.string(), z.number()).optional(),
    discovered: z.array(z.string()),
    seen: z.array(z.string()),
    hintsUsed: z.number(),
    playMs: z.number(),
    ended: z.boolean(),
    log: z.array(z.object({ t: z.number(), e: z.string(), d: z.string().optional() })),
  }),
});
export type SaveFile = z.infer<typeof SaveV1>;

export function serialize(s: GameState, build: string, now: Date = new Date()): string {
  const file: SaveFile = {
    format: SAVE_FORMAT,
    v: 1,
    build,
    savedAt: now.toISOString(),
    state: {
      zone: s.zone,
      x: Math.round(s.x * 10) / 10,
      y: Math.round(s.y * 10) / 10,
      facing: s.facing,
      flags: [...s.flags].sort(),
      items: Object.fromEntries([...s.items.entries()].sort(([a], [b]) => a.localeCompare(b))),
      arts: [...s.arts].sort(),
      caps: [...s.caps].sort(),
      nodes: [...s.nodes].sort(),
      skills: Object.fromEntries([...s.skills.entries()].sort(([a], [b]) => a.localeCompare(b))),
      uses: Object.fromEntries([...s.uses.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, [...v].sort()])),
      discovered: [...s.discovered],
      seen: [...s.seen].sort(),
      hintsUsed: s.hintsUsed,
      playMs: Math.round(s.playMs),
      ended: s.ended,
      log: s.log,
    },
  };
  return JSON.stringify(file);
}

// Upgrades from older versions go here, one step at a time: 1 to 2, 2 to 3 and so on.
const migrations: Record<number, (old: any) => any> = {};

export class SaveError extends Error {}

export function deserialize(text: string, pack: Pack): GameState {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new SaveError("That is not a save file.");
  }
  if (!data || data.format !== SAVE_FORMAT) throw new SaveError("That is not an Unbound Arts save.");
  if (typeof data.v !== "number" || data.v > SAVE_VERSION) throw new SaveError("This save comes from a newer build.");
  while (data.v < SAVE_VERSION) {
    const step = migrations[data.v];
    if (!step) throw new SaveError("This save is too old to upgrade.");
    data = step(data);
  }
  const parsed = SaveV1.safeParse(data);
  if (!parsed.success) throw new SaveError("This save is damaged.");
  const f = parsed.data.state;

  // Drop anything the current content no longer knows, so an old save can never leave orphans behind.
  const fresh = newGame(pack);
  const zone = pack.zones.get(f.zone);
  const s: GameState = {
    zone: zone ? f.zone : fresh.zone,
    x: zone ? f.x : fresh.x,
    y: zone ? f.y : fresh.y,
    facing: f.facing,
    flags: new Set(f.flags),
    items: new Map(Object.entries(f.items).filter(([id, n]) => pack.items.has(id) && n > 0)),
    arts: new Set(f.arts.filter((id) => pack.arts.has(id))),
    caps: new Set(f.caps.filter((id) => pack.caps.has(id))),
    nodes: new Set((f.nodes ?? []).filter((id) => [...pack.arts.values()].some((a) => a.nodes.some((n) => n.id === id)))),
    uses: new Map(Object.entries(f.uses ?? {}).map(([k, v]) => [k, new Set(v)])),
    skills: new Map(Object.entries(f.skills ?? {})),
    discovered: f.discovered.filter((id) => pack.discoveries.some((d) => d.id === id)),
    seen: new Set(f.seen.filter((id) => pack.objects.has(id))),
    hintsUsed: f.hintsUsed,
    playMs: f.playMs,
    ended: f.ended,
    log: f.log.map((l) => (l.d === undefined ? { t: l.t, e: l.e } : { t: l.t, e: l.e, d: l.d })),
  };
  // The map can change between builds. If the saved spot is now inside a wall, a thing or a doorway, the player
  // comes back at the nearest named spot of the same place instead of stuck.
  const here = pack.zones.get(s.zone)!;
  const col = Math.floor(s.x / TILE), row = Math.floor(s.y / TILE);
  const inThing = solidBoxes(here.id, s, pack).some((b) => s.x > b.x && s.x < b.x + b.w && s.y > b.y && s.y < b.y + b.h);
  if (!tileWalkable(here, s, col, row) || exitAt(here, col, row) || inThing) {
    const spots = Object.values(here.spawns).map(([c, r]) => ({ x: (c + 0.5) * TILE, y: (r + 0.5) * TILE }));
    spots.sort((a, b) => Math.hypot(a.x - s.x, a.y - s.y) - Math.hypot(b.x - s.x, b.y - s.y));
    s.x = spots[0]!.x;
    s.y = spots[0]!.y;
  }
  // An Art always carries its verbs, even if the save somehow lost one.
  for (const artId of s.arts) for (const c of pack.arts.get(artId)?.caps ?? []) s.caps.add(c);
  // An older save never counted uses. Rebuild what the play log still remembers.
  if (!f.uses) for (const l of s.log) if (l.e === "verb" && l.d) { const [verb, obj] = l.d.split(" "); if (verb && obj) noteUse(s, verb, obj); }
  // An older save had no skill levels: credit what it had already done with each Art.
  if (!f.skills) for (const [verb, objs] of s.uses) { const art = artOfVerb(pack, verb); if (art) s.skills.set(art, (s.skills.get(art) ?? 0) + objs.size * XP.act * XP.firstTimeBonus); }
  // Nodes and discoveries are worked out from facts. This grants any the save should already have, once, without fanfare.
  settle(s, pack);
  return s;
}
