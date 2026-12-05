// Help for the automated playthroughs. They walk with real key presses and real touches, so they need to know where
// to walk. This answers that from the map as it is right now, so a test says "go to the oven" and keeps working when
// the oven moves.
import { anchorOf, DEFAULT_REACH, exitAt } from "../core/grid";
import { flood as floodTiles, pathTo } from "../core/path";
import { isVisible } from "../core/resolver";
import { allHold, TILE } from "../core/state";
import type { Session } from "./session";

export interface Route {
  path: [number, number][]; // the turning points to walk through, in tiles, ending on the spot to stand on
  face: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight" | null; // the key that turns the player toward the thing
}

export function makeKit(session: Session) {
  const flood = () => floodTiles(session.state, session.pack);

  return {
    /** Where a thing is touched, in world pixels: what a finger aims at to tap it. */
    anchor(objId: string): { x: number; y: number } | null {
      const o = session.pack.objects.get(objId);
      return o ? anchorOf(o) : null;
    },
    /** How to walk to the best spot for using a thing in this zone: the reachable tile nearest its interaction point. */
    routeTo(objId: string): Route | null {
      const s = session.state;
      const o = session.pack.objects.get(objId);
      if (!o || o.zone !== s.zone || !isVisible(o, s)) return null;
      const an = anchorOf(o), reach = o.reach ?? DEFAULT_REACH;
      const from = flood();
      let best: { k: string; d: number } | null = null;
      for (const k of from.keys()) {
        const [c, r] = k.split(",").map(Number) as [number, number];
        if (exitAt(session.pack.zones.get(s.zone)!, c, r)) continue;
        const px = (c + 0.5) * TILE, py = (r + 0.5) * TILE;
        const d = Math.hypot(px - an.x, py - an.y);
        if (d > reach) continue;
        // among stand spots equally near, take the one furthest from anything else, so the prompt picks this thing
        let near = Infinity;
        for (const other of session.pack.objects.values()) {
          if (other.id === o.id || other.zone !== s.zone || !isVisible(other, s)) continue;
          const oa = anchorOf(other);
          near = Math.min(near, Math.hypot(px - oa.x, py - oa.y));
        }
        const score = d - Math.min(near, 96) * 0.05;
        if (!best || score < best.d - 0.01) best = { k, d: score };
      }
      if (!best) return null;
      const [c, r] = best.k.split(",").map(Number) as [number, number];
      const dx = an.x - (c + 0.5) * TILE, dy = an.y - (r + 0.5) * TILE; // face the thing itself
      const face = Math.abs(dx) < 1 && Math.abs(dy) < 1 ? null : Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "ArrowLeft" : "ArrowRight") : dy < 0 ? "ArrowUp" : "ArrowDown";
      return { path: pathTo(from, best.k), face };
    },
    /** How to walk into a way out of this zone. Null while it is shut or cannot be reached. */
    routeOut(exitId: string): Route | null {
      const s = session.state;
      const zone = session.pack.zones.get(s.zone)!;
      const exit = (zone.exits ?? []).find((e) => e.id === exitId);
      if (!exit || !allHold(s, exit.when)) return null;
      const from = flood();
      for (let r = exit.at[1]; r < exit.at[1] + (exit.size?.[1] ?? 1); r++) {
        for (let c = exit.at[0]; c < exit.at[0] + (exit.size?.[0] ?? 1); c++) if (from.has(`${c},${r}`)) return { path: pathTo(from, `${c},${r}`), face: null };
      }
      return null;
    },
  };
}
