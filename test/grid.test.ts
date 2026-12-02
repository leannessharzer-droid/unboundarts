import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { canReach, moveBy, reachableTiles, solidBoxes, tileWalkable } from "../src/core/grid";
import { applyEffects, newGame, TILE } from "../src/core/state";
import { rawPack } from "../src/content";

const pack = loadPack(rawPack);
const road = pack.zones.get("alderreach.mill_road")!;

describe("the map", () => {
  it("walls stop the player and open ground does not", () => {
    const s = newGame(pack);
    const boxes = solidBoxes(road.id, s, pack);
    const x0 = s.x;
    for (let i = 0; i < 30; i++) moveBy(road, s, boxes, -2, 0);
    expect(s.x).toBe(x0 - 60);
    s.x = 8.5 * TILE;
    s.y = 25.5 * TILE;
    for (let i = 0; i < 60; i++) moveBy(road, s, boxes, 0, 2);
    expect(s.y).toBeLessThan(26 * TILE - 7);
    expect(s.y).toBeGreaterThan(25 * TILE);
  });

  it("the player slides along a wall instead of sticking to it", () => {
    const s = newGame(pack);
    s.x = 8.5 * TILE;
    s.y = 25.5 * TILE;
    const boxes = solidBoxes(road.id, s, pack);
    const x0 = s.x;
    for (let i = 0; i < 40; i++) moveBy(road, s, boxes, 1.5, 1.5);
    expect(s.x).toBeGreaterThan(x0 + 30);
  });

  it("the mill door is shut until the sluice is mended", () => {
    const s = newGame(pack);
    expect(tileWalkable(road, s, 8, 10)).toBe(false);
    expect(reachableTiles(road, s, pack, [8, 23]).has("8,8")).toBe(false);
    expect(canReach(pack.objects.get("obj.mill.stone")!, road, s, pack, [8, 23])).toBe(false);
    applyEffects(s, pack, [{ setFlag: "mill.sluice.mended" }]);
    expect(tileWalkable(road, s, 8, 10)).toBe(true);
    expect(canReach(pack.objects.get("obj.mill.stone")!, road, s, pack, [8, 23])).toBe(true);
  });

  it("everything outside the mill can be reached from the start", () => {
    const s = newGame(pack);
    for (const id of ["obj.yard.hesper", "obj.yard.pump", "obj.yard.chime", "obj.mill.crate", "obj.mill.mark", "obj.mill.lever", "obj.mill.wheel", "obj.mill.scrap", "obj.mill.door"]) {
      expect(canReach(pack.objects.get(id)!, road, s, pack, [8, 23]), id).toBe(true);
    }
  });
});
