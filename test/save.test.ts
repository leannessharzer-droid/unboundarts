import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { loadPack } from "../src/core/content";
import { runBot } from "../src/core/bot";
import { tileWalkable } from "../src/core/grid";
import { deserialize, SaveError, serialize } from "../src/core/save";
import { applyEffects, newGame } from "../src/core/state";
import { playLogText, summarize } from "../src/core/playlog";
import { actionsFor, beginAction, finishAction } from "../src/core/resolver";
import { rawPack, BUILD } from "../src/content";

const pack = loadPack(rawPack);
const when = new Date("2026-12-02T12:00:00Z");

describe("saving", () => {
  it("a save and load gives back exactly the same game", () => {
    const s = newGame(pack);
    runBot(s, pack, "save-round-trip", 25);
    s.playMs = 123456;
    const text = serialize(s, BUILD, when);
    const back = deserialize(text, pack);
    expect(serialize(back, BUILD, when)).toBe(text);
    for (const o of pack.objects.values()) {
      expect(actionsFor(o, back, pack).map((a) => a.rule.id), o.id).toEqual(actionsFor(o, s, pack).map((a) => a.rule.id));
    }
  });

  it("loading never hands out a reward twice", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }, { setFlag: "mill.sluice.mended" }]);
    const back = deserialize(serialize(s, BUILD, when), pack);
    expect(back.discovered).toEqual(s.discovered);
    expect(applyEffects(back, pack, [{ learnArt: "art.artifice" }])).toEqual([]);
  });

  it("drops things the content no longer knows instead of leaving orphans", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    const file = JSON.parse(serialize(s, BUILD, when));
    file.state.items["item.removed_long_ago"] = 3;
    file.state.caps.push("cap.gone");
    file.state.discovered.push("disc.gone");
    file.state.zone = "zone.gone";
    const back = deserialize(JSON.stringify(file), pack);
    expect(back.items.has("item.removed_long_ago")).toBe(false);
    expect(back.caps.has("cap.gone")).toBe(false);
    expect(back.discovered).not.toContain("disc.gone");
    expect(back.zone).toBe(pack.raw.start.zone);
  });

  it("a save from an older map never leaves the player inside a wall", () => {
    // Build 0.2.1 let the player stand on the mill floor at 8.5, 7.5 of the road map. That is solid building now.
    const s = newGame(pack);
    applyEffects(s, pack, [{ setFlag: "mill.sluice.mended" }]);
    const file = JSON.parse(serialize(s, BUILD, when));
    file.state.x = 8.5 * 32;
    file.state.y = 7.5 * 32;
    const back = deserialize(JSON.stringify(file), pack);
    const road = pack.zones.get(back.zone)!;
    expect(tileWalkable(road, back, Math.floor(back.x / 32), Math.floor(back.y / 32))).toBe(true);
    expect([back.x / 32, back.y / 32]).toEqual([8.5, 10.5]); // the nearest named spot: the mill doorstep
    // standing in the doorway itself would send the player through it the moment the game starts
    file.state.x = 8.5 * 32;
    file.state.y = 9.5 * 32;
    const again = deserialize(JSON.stringify(file), pack);
    expect(again.y / 32).toBe(10.5);
    // a spot that is still good is left alone
    file.state.x = 5.2 * 32;
    file.state.y = 14.1 * 32;
    const same = deserialize(JSON.stringify(file), pack);
    expect([same.x, same.y]).toEqual([file.state.x, file.state.y]);
  });

  it("refuses nonsense politely", () => {
    expect(() => deserialize("hello", pack)).toThrow(SaveError);
    expect(() => deserialize("{}", pack)).toThrow(SaveError);
    expect(() => deserialize(JSON.stringify({ format: "unboundarts-save", v: 99 }), pack)).toThrow(/newer build/);
    expect(() => deserialize(JSON.stringify({ format: "unboundarts-save", v: 1, state: {} }), pack)).toThrow(/damaged/);
  });

  // Every released save version stays here for good. If this test fails, an update broke somebody's save.
  it("still loads the version 1 save kept from the first toy build", () => {
    const path = "test/fixtures/save.v1.json";
    if (!existsSync(path)) {
      const s = newGame(pack);
      runBot(s, pack, "fixture-v1", 60);
      s.playMs = 754321;
      writeFileSync(path, serialize(s, BUILD, when));
    }
    const s = deserialize(readFileSync(path, "utf8"), pack);
    expect(s.caps.has("cap.mend")).toBe(true);
    expect(s.discovered.length).toBeGreaterThan(3);
    expect(s.playMs).toBe(754321);
  });
});

describe("play log", () => {
  it("measures how soon each new power was first used, and on how many things", () => {
    const s = newGame(pack);
    s.playMs = 60_000;
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    s.playMs = 71_000;
    const pump = pack.objects.get("obj.yard.pump")!;
    const mendPump = actionsFor(pump, s, pack).find((a) => a.rule.id === "rule.mend")!;
    beginAction(s, pack, mendPump);
    finishAction(s, pack, mendPump);
    s.playMs = 95_000;
    s.items.set("item.hingepin", 1); // the oven only takes its maker's pin
    const oven = pack.objects.get("obj.yard.oven")!;
    beginAction(s, pack, actionsFor(oven, s, pack).find((a) => a.rule.id === "rule.mend")!);
    s.playMs = 200_000;
    applyEffects(s, pack, [{ learnArt: "art.resonance" }]);
    const sum = summarize(s, pack);
    expect(sum.firstUse).toEqual([
      { power: "art.artifice", seconds: 11, on: "obj.yard.pump", things: 2 },
      { power: "cap.tinker", seconds: null, on: null, things: 0 }, // two first mends reach Artifice level 2 (D73)
      { power: "art.resonance", seconds: null, on: null, things: 0 },
    ]);
    const text = playLogText(s, BUILD, { q1: "Yes" }, pack);
    expect(text).toContain("First use of art.artifice: after 11 s on obj.yard.pump | used on 2 things in all");
    expect(text).toContain("First use of art.resonance: not used yet");
    expect(text).toContain("q1: Yes");
  });
});
