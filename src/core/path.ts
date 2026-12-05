// Finding a way across a zone on foot: used by tap to walk on phones and by the automated playthroughs.
import type { Pack } from "./content";
import { exitAt, solidBoxes, tileWalkable, zoneSize } from "./grid";
import { TILE, type GameState } from "./state";

/** Every tile the player can walk to from where they stand, each with the tile it was reached from. */
export function flood(s: GameState, pack: Pack): Map<string, string | null> {
  const zone = pack.zones.get(s.zone)!;
  const { cols, rows } = zoneSize(zone);
  const boxes = solidBoxes(zone.id, s, pack);
  const blocked = (c: number, r: number) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows || !tileWalkable(zone, s, c, r)) return true;
    const x = (c + 0.5) * TILE, y = (r + 0.5) * TILE;
    return boxes.some((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
  };
  const start = `${Math.floor(s.x / TILE)},${Math.floor(s.y / TILE)}`;
  const from = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  while (queue.length) {
    const k = queue.shift()!;
    const [c, r] = k.split(",").map(Number) as [number, number];
    // a way out is somewhere to walk to, never somewhere to walk through
    if (k !== start && exitAt(zone, c, r)) continue;
    for (const [nc, nr] of [[c, r + 1], [c, r - 1], [c + 1, r], [c - 1, r]] as [number, number][]) {
      const nk = `${nc},${nr}`;
      if (from.has(nk) || blocked(nc, nr)) continue;
      from.set(nk, k);
      queue.push(nk);
    }
  }
  return from;
}

/** The turning points from the start to a tile, in tiles (centres). */
export function pathTo(from: Map<string, string | null>, goal: string): [number, number][] {
  const tiles: [number, number][] = [];
  for (let k: string | null = goal; k; k = from.get(k) ?? null) tiles.unshift(k.split(",").map(Number) as [number, number]);
  // keep only the corners: the walker goes in straight lines between them
  const out: [number, number][] = [];
  tiles.forEach((t, i) => {
    const a = tiles[i - 1], b = tiles[i + 1];
    if (!a || !b || (a[0] === t[0]) !== (t[0] === b[0])) out.push([t[0] + 0.5, t[1] + 0.5]);
  });
  return out;
}

/** The reachable tile nearest a point in pixels, within a distance in pixels. */
export function nearestReachable(from: Map<string, string | null>, x: number, y: number, within = Infinity): string | null {
  let best: { k: string; d: number } | null = null;
  for (const k of from.keys()) {
    const [c, r] = k.split(",").map(Number) as [number, number];
    const d = Math.hypot((c + 0.5) * TILE - x, (r + 0.5) * TILE - y);
    if (d <= within && (!best || d < best.d)) best = { k, d };
  }
  return best?.k ?? null;
}
