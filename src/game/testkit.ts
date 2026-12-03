// Help for the automated playthroughs. They walk with real key presses and real touches, so they need to know where
// to walk. This answers that from the map as it is right now, so a test says "go to the oven" and keeps working when
// the oven moves.
import { anchorOf, DEFAULT_REACH, exitAt, solidBoxes, tileWalkable, zoneSize } from "../core/grid";
import { isVisible } from "../core/resolver";
import { allHold, TILE } from "../core/state";
import { learn, newPatience, nextMove, type Patience } from "../core/puzzles/mend";
import type { Session } from "./session";

export interface Route {
  path: [number, number][]; // the turning points to walk through, in tiles, ending on the spot to stand on
  face: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight" | null; // the key that turns the player toward the thing
}

export function makeKit(session: Session) {
  /** Every tile the player can walk to from where they stand, each with the tile it was reached from. */
  function flood(): Map<string, string | null> {
    const s = session.state, pack = session.pack;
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

  function pathTo(from: Map<string, string | null>, goal: string): [number, number][] {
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

  let pat: { view: unknown; seen: number; p: Patience } | null = null;
  return {
    /**
     * The next move on an open Mend screen, played the way a careless but patient player would: no size checks,
     * faults found only by the crank. Says where on the screen to act, so the test can do it with real input.
     */
    mendNext() {
      const v = (session.puzzles as any)?.view;
      if (!v?.st?.slots) return null;
      if (!pat || pat.view !== v) pat = { view: v, seen: 0, p: newPatience() };
      if (v.st.tests > pat.seen && v.st.last && !v.run) {
        pat.seen = v.st.tests;
        learn(v.st, pat.p, v.st.last);
      }
      if (v.run || v.doneAt !== null) return { do: "wait" };
      const mv = nextMove(v.st, pat.p);
      if (!mv) return { do: "wait" };
      const at = mv.do === "test" ? v.crank : mv.do === "pull" ? v.slotPos(mv.slot) : { ...v.pos.get(mv.part) };
      const to = mv.do === "place" ? v.slotPos(mv.slot) : null;
      return { ...mv, at, to };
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
        const d = Math.hypot((c + 0.5) * TILE - an.x, (r + 0.5) * TILE - an.y);
        if (d <= reach && (!best || d < best.d - 0.01)) best = { k, d };
      }
      if (!best) return null;
      const [c, r] = best.k.split(",").map(Number) as [number, number];
      const dx = an.x - (c + 0.5) * TILE, dy = an.y - (r + 0.5) * TILE;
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
