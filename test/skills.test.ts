import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { runBot } from "../src/core/bot";
import { deserialize, serialize } from "../src/core/save";
import { gainXp, levelOf, skillLevel, xpFor } from "../src/core/skills";
import { allHold, newGame } from "../src/core/state";
import { workQuality } from "../src/core/resolver";
import { rawPack, BUILD } from "../src/content";

const pack = loadPack(rawPack);

describe("skills that grow with use (D68)", () => {
  it("levels need more experience each time, and never go down", () => {
    expect(levelOf(0)).toBe(1);
    expect(levelOf(xpFor(2))).toBe(2);
    expect(levelOf(xpFor(2) - 1)).toBe(1);
    for (let l = 2; l < 30; l++) expect(xpFor(l + 1) - xpFor(l)).toBeGreaterThan(xpFor(l) - xpFor(l - 1));
  });

  it("doing something new counts double, and a level up is announced once", () => {
    const s = newGame(pack);
    const a = gainXp(s, pack, "cap.mend", "work", true);
    expect(s.skills.get("art.artifice")).toBe(60);
    expect(a).toEqual([{ type: "level", art: "art.artifice", level: 2 }]);
    expect(gainXp(s, pack, "cap.mend", "look", false)).toEqual([]);
    expect(gainXp(s, pack, "cap.nothing", "work", true)).toEqual([]);
  });

  it("a player who plays the whole game levels every Art they use", () => {
    const s = newGame(pack);
    runBot(s, pack, "levels");
    for (const art of ["art.artifice", "art.resonance"]) expect(skillLevel(s, art), art).toBeGreaterThanOrEqual(3);
  });

  it("work comes out fine once the Art's level reaches the work's tier", () => {
    const s = newGame(pack);
    expect(workQuality(s, pack, "pz.mend.oven", "cap.mend")).toEqual([]); // level 1, tier 3
    s.skills.set("art.artifice", xpFor(3));
    expect(workQuality(s, pack, "pz.mend.oven", "cap.mend").some((e) => e.type === "flag" && e.id === "yard.oven.fine")).toBe(true);
  });

  it("a node can wait on a level", () => {
    const s = newGame(pack);
    expect(allHold(s, [{ skill: "art.artifice", atLeast: 4 }])).toBe(false);
    s.skills.set("art.artifice", xpFor(4));
    expect(allHold(s, [{ skill: "art.artifice", atLeast: 4 }])).toBe(true);
  });

  it("levels survive saving and loading, and an older save gets credit for what it already did", () => {
    const s = newGame(pack);
    runBot(s, pack, "save-levels");
    const back = deserialize(serialize(s, BUILD, new Date(0)), pack);
    expect([...back.skills]).toEqual([...s.skills].sort(([a], [b]) => a.localeCompare(b)));
    const old = JSON.parse(serialize(s, BUILD, new Date(0)));
    delete old.state.skills;
    const rebuilt = deserialize(JSON.stringify(old), pack);
    expect(skillLevel(rebuilt, "art.artifice")).toBeGreaterThan(1);
  });
});
