import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { applyEffects, arrive, newGame, placeAt } from "../src/core/state";
import { rawPack } from "../src/content";
import { actionsFor, beginAction } from "../src/core/resolver";

const pack = loadPack(rawPack);

describe("things that grow while you are away (D61)", () => {
  it("the field comes up only when you come back to the yard, after it is sown and the lamp hedge glows", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ setFlag: "field.sown" }]);
    placeAt(s, pack, "alderreach.mill_road", "start");
    expect(arrive(s, pack)).toEqual([]); // sown, but the frost still comes off the wood
    applyEffects(s, pack, [{ setFlag: "hedge.glow" }]);
    expect(s.flags.has("field.grown")).toBe(false); // nothing grows while you watch
    placeAt(s, pack, "alderreach.mill_inside", "door");
    expect(arrive(s, pack)).toEqual([]); // it does not grow in another place
    placeAt(s, pack, "alderreach.mill_road", "mill_door");
    const ev = arrive(s, pack);
    expect(s.flags.has("field.grown")).toBe(true);
    expect(ev.some((e) => e.type === "say")).toBe(true); // the player is told what changed
    expect(arrive(s, pack)).toEqual([]); // and it happens once
  });

  it("a tinkered pump keeps greywort coming back by the stream, and Coax brings it back on the spot (D73)", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ setFlag: "greywort.taken" }]);
    s.zone = "alderreach.mill_road";
    arrive(s, pack);
    expect(s.flags.has("greywort.taken")).toBe(true); // nothing brings it back yet
    applyEffects(s, pack, [{ setFlag: "pump.tinkered" }]);
    arrive(s, pack);
    expect(s.flags.has("greywort.taken")).toBe(false); // back the next time you arrive
    applyEffects(s, pack, [{ setFlag: "greywort.taken" }, { learnArt: "art.botany" }, { learnCap: "cap.coax" }]);
    const herb = pack.objects.get("obj.yard.greywort")!;
    const coax = actionsFor(herb, s, pack).find((a) => a.rule.verb === "cap.coax")!;
    expect(coax).toBeTruthy();
    beginAction(s, pack, coax);
    expect(s.flags.has("greywort.taken")).toBe(false);
    expect(s.skills.get("art.botany")).toBeGreaterThan(0); // coaxing earns Botany experience
  });
});
