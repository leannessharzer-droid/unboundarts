// The game state holds facts only: what you learned, did and own.
// Everything else (what is highlighted, what is open, what the tracker shows) is worked out from these facts.
import type { Cond, Effect } from "./schema";
import type { Pack } from "./content";

export interface LogEntry {
  t: number; // seconds of play time
  e: string; // event code
  d?: string; // detail
}

export interface GameState {
  zone: string;
  x: number; // position in pixels inside the zone
  y: number;
  facing: number; // 0 down, 1 left, 2 up, 3 right
  flags: Set<string>;
  items: Map<string, number>;
  arts: Set<string>;
  caps: Set<string>;
  discovered: string[]; // in the order found
  seen: Set<string>; // objects the player has laid eyes on
  hintsUsed: number;
  playMs: number;
  ended: boolean;
  log: LogEntry[];
}

export type GameEvent =
  | { type: "flag"; id: string }
  | { type: "item"; id: string; delta: number }
  | { type: "art"; id: string }
  | { type: "cap"; id: string }
  | { type: "discovery"; id: string }
  | { type: "say"; key: string }
  | { type: "goto"; zone: string; spawn: string }
  | { type: "end" };

export const TILE = 32;

export function newGame(pack: Pack): GameState {
  const zone = pack.zones.get(pack.raw.start.zone);
  if (!zone) throw new Error("Start zone missing");
  const spawn = zone.spawns[pack.raw.start.spawn];
  if (!spawn) throw new Error("Start spawn missing");
  return {
    zone: zone.id,
    x: (spawn[0] + 0.5) * TILE,
    y: (spawn[1] + 0.5) * TILE,
    facing: 0,
    flags: new Set(),
    items: new Map(),
    arts: new Set(),
    caps: new Set(),
    discovered: [],
    seen: new Set(),
    hintsUsed: 0,
    playMs: 0,
    ended: false,
    log: [],
  };
}

export function count(s: GameState, item: string): number {
  return s.items.get(item) ?? 0;
}

export function holds(s: GameState, c: Cond): boolean {
  if ("flag" in c) return s.flags.has(c.flag);
  if ("notFlag" in c) return !s.flags.has(c.notFlag);
  if ("has" in c) return count(s, c.has) >= (c.count ?? 1);
  if ("lacks" in c) return count(s, c.lacks) === 0;
  if ("knows" in c) return s.caps.has(c.knows);
  if ("notKnows" in c) return !s.caps.has(c.notKnows);
  const never: never = c;
  throw new Error("Unknown condition " + JSON.stringify(never));
}

export function allHold(s: GameState, conds: Cond[] | undefined): boolean {
  return !conds || conds.every((c) => holds(s, c));
}

export function logEvent(s: GameState, e: string, d?: string): void {
  const entry: LogEntry = { t: Math.round(s.playMs / 100) / 10, e };
  if (d !== undefined) entry.d = d;
  s.log.push(entry);
  if (s.log.length > 600) s.log.splice(0, s.log.length - 600);
}

/**
 * Apply effects. Every grant happens once: learning an Art twice or finding a discovery twice does nothing.
 * Returns the events that really happened so the screen can react to them.
 */
export function applyEffects(s: GameState, pack: Pack, effects: Effect[] | undefined): GameEvent[] {
  const out: GameEvent[] = [];
  for (const e of effects ?? []) {
    if ("setFlag" in e) {
      if (!s.flags.has(e.setFlag)) {
        s.flags.add(e.setFlag);
        out.push({ type: "flag", id: e.setFlag });
        logEvent(s, "flag", e.setFlag);
      }
    } else if ("give" in e) {
      const n = e.count ?? 1;
      s.items.set(e.give, count(s, e.give) + n);
      out.push({ type: "item", id: e.give, delta: n });
      logEvent(s, "item", e.give);
    } else if ("take" in e) {
      const n = Math.min(e.count ?? 1, count(s, e.take));
      if (n > 0) {
        const left = count(s, e.take) - n;
        if (left > 0) s.items.set(e.take, left);
        else s.items.delete(e.take);
        out.push({ type: "item", id: e.take, delta: -n });
      }
    } else if ("learnArt" in e) {
      if (!s.arts.has(e.learnArt)) {
        const art = pack.arts.get(e.learnArt);
        if (!art) throw new Error("Unknown art " + e.learnArt);
        s.arts.add(art.id);
        logEvent(s, "art", art.id);
        for (const c of art.caps) if (!s.caps.has(c)) s.caps.add(c);
        out.push({ type: "art", id: art.id });
      }
    } else if ("learnCap" in e) {
      if (!s.caps.has(e.learnCap)) {
        s.caps.add(e.learnCap);
        logEvent(s, "cap", e.learnCap);
        out.push({ type: "cap", id: e.learnCap });
      }
    } else if ("say" in e) {
      out.push({ type: "say", key: e.say });
    } else if ("goto" in e) {
      out.push({ type: "goto", zone: e.goto.zone, spawn: e.goto.spawn });
    } else if ("end" in e) {
      if (!s.ended) {
        s.ended = true;
        logEvent(s, "end");
        out.push({ type: "end" });
      }
    } else {
      const never: never = e;
      throw new Error("Unknown effect " + JSON.stringify(never));
    }
  }
  out.push(...checkDiscoveries(s, pack));
  return out;
}

/** Discoveries are declared as conditions. Each one is granted once, the first time its conditions hold. */
export function checkDiscoveries(s: GameState, pack: Pack): GameEvent[] {
  const out: GameEvent[] = [];
  for (const d of pack.discoveries) {
    if (!s.discovered.includes(d.id) && allHold(s, d.when)) {
      s.discovered.push(d.id);
      logEvent(s, "disc", d.id);
      out.push({ type: "discovery", id: d.id });
    }
  }
  return out;
}

/** Move the player to a named spawn point in a zone. */
export function placeAt(s: GameState, pack: Pack, zoneId: string, spawnId: string): void {
  const zone = pack.zones.get(zoneId);
  const spawn = zone?.spawns[spawnId];
  if (!zone || !spawn) throw new Error(`Unknown spawn ${zoneId}/${spawnId}`);
  s.zone = zone.id;
  s.x = (spawn[0] + 0.5) * TILE;
  s.y = (spawn[1] + 0.5) * TILE;
}
