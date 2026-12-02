import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { canReach, exitUnder, moveBy, reachableTiles, solidBoxes, tileWalkable } from "../src/core/grid";
import { applyEffects, newGame, placeAt, TILE } from "../src/core/state";
import { rawPack } from "../src/content";

const pack = loadPack(rawPack);
const road = pack.zones.get("alderreach.mill_road")!;
const inside = pack.zones.get("alderreach.mill_inside")!;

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

  it("the mill is a building: nobody walks through its walls or behind its roof", () => {
    const s = newGame(pack);
    const tiles = reachableTiles(road, s, pack, [8, 23]);
    for (let r = 5; r <= 9; r++) for (let c = 6; c <= 11; c++) expect(tiles.has(`${c},${r}`), `${c},${r}`).toBe(false);
    expect(tiles.has("8,10")).toBe(true);
  });

  it("the mill door is shut until the sluice is mended, then it is a way in", () => {
    const s = newGame(pack);
    expect(tileWalkable(road, s, 8, 9)).toBe(false);
    s.x = 8.5 * TILE;
    s.y = 10.5 * TILE;
    const boxes = solidBoxes(road.id, s, pack);
    for (let i = 0; i < 40; i++) moveBy(road, s, boxes, 0, -2);
    expect(s.y).toBeGreaterThan(10 * TILE);
    expect(exitUnder(road, s)).toBeUndefined();
    applyEffects(s, pack, [{ setFlag: "mill.sluice.mended" }]);
    expect(tileWalkable(road, s, 8, 9)).toBe(true);
    for (let i = 0; i < 40 && !exitUnder(road, s); i++) moveBy(road, s, boxes, 0, -2);
    const exit = exitUnder(road, s)!;
    expect(exit.to).toEqual({ zone: "alderreach.mill_inside", spawn: "door" });
    // arriving never lands the player in a way out, or they would bounce straight back
    placeAt(s, pack, exit.to.zone, exit.to.spawn);
    expect(exitUnder(inside, s)).toBeUndefined();
    for (let i = 0; i < 40 && !exitUnder(inside, s); i++) moveBy(inside, s, solidBoxes(inside.id, s, pack), 0, 2);
    expect(exitUnder(inside, s)!.to).toEqual({ zone: "alderreach.mill_road", spawn: "mill_door" });
  });

  it("everything outside the mill can be reached from the start", () => {
    const s = newGame(pack);
    for (const id of ["obj.yard.hesper", "obj.yard.pump", "obj.yard.oven", "obj.yard.chime", "obj.yard.lodge_door", "obj.yard.drain", "obj.mill.crate", "obj.mill.crack", "obj.mill.mark", "obj.mill.lever", "obj.mill.wheel", "obj.mill.scrap", "obj.mill.door"]) {
      expect(canReach(pack.objects.get(id)!, road, s, pack, [8, 23]), id).toBe(true);
    }
  });

  it("everything inside the mill can be reached from its door", () => {
    const s = newGame(pack);
    for (const id of ["obj.mill.stone", "obj.mill.hatch", "obj.mill.sack", "obj.mill.bench"]) {
      expect(canReach(pack.objects.get(id)!, inside, s, pack, [4, 6]), id).toBe(true);
    }
  });
});
