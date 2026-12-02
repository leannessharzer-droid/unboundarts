// Zones are written as text blueprints. This file reads them and answers "can I walk here".
import type { ObjectDef, ZoneDef } from "./schema";
import type { Pack } from "./content";
import { allHold, TILE, type GameState } from "./state";
import { isVisible } from "./resolver";

export interface TileKind {
  walk: boolean;
  name: string;
}

// One letter per tile. The painter in the game layer uses the same letters.
export const LEGEND: Record<string, TileKind> = {
  g: { walk: true, name: "grass" },
  p: { walk: true, name: "path" },
  s: { walk: true, name: "yard" },
  f: { walk: true, name: "floor" },
  F: { walk: false, name: "floor with something standing on it" },
  e: { walk: true, name: "earth" },
  b: { walk: true, name: "bridge" },
  "~": { walk: false, name: "water" },
  c: { walk: false, name: "race" },
  "#": { walk: false, name: "wall" },
  D: { walk: false, name: "door" },
  t: { walk: false, name: "tree" },
  r: { walk: false, name: "rock" },
  h: { walk: false, name: "thicket" },
  x: { walk: false, name: "void" },
};

export function zoneSize(zone: ZoneDef): { cols: number; rows: number } {
  return { cols: zone.rows[0]!.length, rows: zone.rows.length };
}

/** The letter at a tile. Off the map is void. */
export function tileAt(zone: ZoneDef, col: number, row: number): string {
  if (row < 0 || row >= zone.rows.length) return "x";
  const line = zone.rows[row]!;
  if (col < 0 || col >= line.length) return "x";
  return line[col]!;
}

export type ExitDef = NonNullable<ZoneDef["exits"]>[number];

/** The way out that covers a tile, open or shut. */
export function exitAt(zone: ZoneDef, col: number, row: number): ExitDef | undefined {
  return (zone.exits ?? []).find((e) => col >= e.at[0] && col < e.at[0] + (e.size?.[0] ?? 1) && row >= e.at[1] && row < e.at[1] + (e.size?.[1] ?? 1));
}

/** The open way out the player is standing in right now, if any. */
export function exitUnder(zone: ZoneDef, s: GameState): ExitDef | undefined {
  const e = exitAt(zone, Math.floor(s.x / TILE), Math.floor(s.y / TILE));
  return e && allHold(s, e.when) ? e : undefined;
}

/** A way out is walkable while it is open, whatever is drawn under it. Everything else goes by its letter. */
export function tileWalkable(zone: ZoneDef, s: GameState, col: number, row: number): boolean {
  const exit = exitAt(zone, col, row);
  if (exit) return allHold(s, exit.when);
  return LEGEND[tileAt(zone, col, row)]?.walk ?? false;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function objectBox(o: ObjectDef): Box {
  const [w, h] = o.size ?? [1, 1];
  const inset = 3;
  return { x: o.at[0] * TILE + inset, y: o.at[1] * TILE + inset, w: w * TILE - inset * 2, h: h * TILE - inset * 2 };
}

export function solidBoxes(zoneId: string, s: GameState, pack: Pack): Box[] {
  const out: Box[] = [];
  for (const o of pack.objectsByZone.get(zoneId) ?? []) {
    if (o.solid === false || !isVisible(o, s)) continue;
    out.push(objectBox(o));
  }
  return out;
}

export const PLAYER_HALF = 8; // the player's feet are a small square, so doorways feel roomy

function blocked(zone: ZoneDef, s: GameState, boxes: Box[], x: number, y: number): boolean {
  const l = x - PLAYER_HALF, r = x + PLAYER_HALF, tp = y - PLAYER_HALF, bt = y + PLAYER_HALF;
  const c0 = Math.floor(l / TILE), c1 = Math.floor((r - 0.001) / TILE);
  const r0 = Math.floor(tp / TILE), r1 = Math.floor((bt - 0.001) / TILE);
  for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) if (!tileWalkable(zone, s, col, row)) return true;
  for (const b of boxes) if (r > b.x && l < b.x + b.w && bt > b.y && tp < b.y + b.h) return true;
  return false;
}

/** Move by a small step, sliding along walls. Each axis is tried by itself so corners do not snag. */
export function moveBy(zone: ZoneDef, s: GameState, boxes: Box[], dx: number, dy: number): void {
  if (dx !== 0 && !blocked(zone, s, boxes, s.x + dx, s.y)) s.x += dx;
  if (dy !== 0 && !blocked(zone, s, boxes, s.x, s.y + dy)) s.y += dy;
}

/** The point the player reaches toward when interacting with an object, in pixels. */
export function anchorOf(o: ObjectDef): { x: number; y: number } {
  if (o.anchor) return { x: o.anchor[0] * TILE, y: o.anchor[1] * TILE };
  const [w, h] = o.size ?? [1, 1];
  return { x: (o.at[0] + w / 2) * TILE, y: (o.at[1] + h / 2) * TILE };
}

export const DEFAULT_REACH = 46;

/** Every tile the player can walk to from a starting tile, given the world as it is now. */
export function reachableTiles(zone: ZoneDef, s: GameState, pack: Pack, from: [number, number]): Set<string> {
  const { cols, rows } = zoneSize(zone);
  const solid = new Set<string>();
  for (const o of pack.objectsByZone.get(zone.id) ?? []) {
    if (o.solid === false || !isVisible(o, s)) continue;
    const [w, h] = o.size ?? [1, 1];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) solid.add(`${Math.floor(o.at[0]) + dx},${Math.floor(o.at[1]) + dy}`);
  }
  const seen = new Set<string>();
  const queue: [number, number][] = [from];
  while (queue.length) {
    const [c, r] = queue.pop()!;
    const k = `${c},${r}`;
    if (seen.has(k) || c < 0 || r < 0 || c >= cols || r >= rows) continue;
    if (!tileWalkable(zone, s, c, r) || solid.has(k)) continue;
    seen.add(k);
    queue.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
  }
  return seen;
}

/** Can the player get close enough to this object to use it, starting from a tile. */
export function canReach(o: ObjectDef, zone: ZoneDef, s: GameState, pack: Pack, from: [number, number]): boolean {
  return withinReach(o, reachableTiles(zone, s, pack, from));
}

/** The same question when the walkable tiles are already known. */
export function withinReach(o: ObjectDef, tiles: Set<string>): boolean {
  const a = anchorOf(o);
  const reach = o.reach ?? DEFAULT_REACH;
  for (const k of tiles) {
    const [c, r] = k.split(",").map(Number) as [number, number];
    const cx = (c + 0.5) * TILE, cy = (r + 0.5) * TILE;
    if (Math.hypot(cx - a.x, cy - a.y) <= reach) return true;
  }
  return false;
}
