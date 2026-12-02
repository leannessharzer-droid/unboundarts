import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { actionsFor, beginAction, finishAction, finishDialogueNode, itemUses, finishItemUse, opportunities, pickDialogueNode, sensesOn } from "../src/core/resolver";
import { applyEffects, newGame } from "../src/core/state";
import { currentLead, hintFor } from "../src/core/leads";
import { rawPack } from "../src/content";

const pack = loadPack(rawPack);
const obj = (id: string) => pack.objects.get(id)!;
const labels = (id: string, s: ReturnType<typeof newGame>) => actionsFor(obj(id), s, pack).map((a) => a.rule.id);

describe("verbs meet tags", () => {
  it("a known place gains new actions as the player learns new verbs", () => {
    const s = newGame(pack);
    expect(labels("obj.mill.lever", s)).toEqual(["rule.look"]);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    expect(labels("obj.mill.lever", s)).toEqual(["rule.mend", "rule.look"]);
    expect(labels("obj.mill.stone", s)).toEqual(["rule.look"]);
    applyEffects(s, pack, [{ learnArt: "art.resonance" }]);
    expect(labels("obj.mill.stone", s)).toEqual(["rule.tune", "rule.look"]);
    expect(labels("obj.mill.mark", s)).toEqual(["rule.look"]);
    applyEffects(s, pack, [{ learnCap: "cap.reveal" }]);
    expect(labels("obj.mill.mark", s)).toEqual(["rule.reveal", "rule.look"]);
  });

  it("Senses are always on and follow the world as it changes", () => {
    const s = newGame(pack);
    expect(sensesOn(obj("obj.mill.lever"), s, pack)).toEqual([]);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    expect(sensesOn(obj("obj.mill.lever"), s, pack).map((x) => x.id)).toEqual(["sense.workings"]);
    applyEffects(s, pack, [{ setFlag: "mill.sluice.mended" }]);
    expect(sensesOn(obj("obj.mill.lever"), s, pack)).toEqual([]);
    applyEffects(s, pack, [{ learnArt: "art.resonance" }]);
    expect(sensesOn(obj("obj.mill.hatch"), s, pack).map((x) => x.id)).toEqual(["sense.tone"]);
    expect(actionsFor(obj("obj.mill.hatch"), s, pack).some((a) => a.rule.verb)).toBe(false);
  });

  it("says plainly what is missing instead of failing silently", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    const mend = actionsFor(obj("obj.mill.lever"), s, pack)[0]!;
    expect(beginAction(s, pack, mend)).toEqual({ kind: "blocked", key: "need.lever" });
    applyEffects(s, pack, [{ give: "item.cog" }, { give: "item.pin" }]);
    expect(beginAction(s, pack, mend)).toEqual({ kind: "puzzle", puzzleId: "pz.mend.lever" });
    const done = finishAction(s, pack, mend);
    expect(done.key).toBe("done.lever");
    expect(s.flags.has("mill.sluice.mended")).toBe(true);
    expect(s.items.has("item.cog")).toBe(false);
  });

  it("grants every unlock and discovery exactly once", () => {
    const s = newGame(pack);
    const first = applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    expect(first.filter((e) => e.type === "art")).toHaveLength(1);
    expect(first.filter((e) => e.type === "discovery").map((e) => (e as any).id)).toEqual(["disc.artifice"]);
    const again = applyEffects(s, pack, [{ learnArt: "art.artifice" }, { learnCap: "cap.mend" }]);
    expect(again).toEqual([]);
    expect(s.discovered).toEqual(["disc.artifice"]);
  });

  it("the tracker only points at things the player has seen", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ setFlag: "seen.mill" }, { setFlag: "seen.yard" }, { learnArt: "art.artifice" }]);
    expect(opportunities(s, pack)).toEqual([]);
    s.seen.add("obj.mill.lever");
    s.seen.add("obj.yard.pump");
    expect(opportunities(s, pack).map((o) => o.locId).sort()).toEqual(["loc.mill", "loc.yard"]);
    applyEffects(s, pack, [{ setFlag: "yard.pump.mended" }]);
    expect(opportunities(s, pack).map((o) => o.locId)).toEqual(["loc.mill"]);
  });

  it("people say different things as the world changes", () => {
    const s = newGame(pack);
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.intro");
    applyEffects(s, pack, finishDialogueNode(s, pack, "dlg.hesper", "hesper.intro").length ? [] : []);
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.remind");
    applyEffects(s, pack, [{ give: "item.lantern_damaged" }]);
    const { node } = pickDialogueNode(s, pack, "dlg.hesper");
    expect(node.id).toBe("hesper.lesson");
    finishDialogueNode(s, pack, "dlg.hesper", node.id);
    expect(s.caps.has("cap.mend")).toBe(true);
    expect(s.items.get("item.lantern")).toBe(1);
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.mill");
  });

  it("the lens can be fitted from the bag once the player can mend", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ give: "item.lens" }, { give: "item.lantern" }]);
    expect(itemUses(s, pack, "item.lens")).toEqual([]);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    const use = itemUses(s, pack, "item.lens")[0]!;
    expect(use.puzzle).toBe("pz.mend.lens");
    finishItemUse(s, pack, use);
    expect(s.caps.has("cap.reveal")).toBe(true);
    expect([...s.items.keys()]).toEqual(["item.lantern_lensed"]);
  });

  it("leads move on by themselves and hints come in three strengths", () => {
    const s = newGame(pack);
    expect(currentLead(s, pack)?.id).toBe("lead.meet");
    expect(hintFor(s, pack, 0)).toBe("hint.meet.1");
    expect(hintFor(s, pack, 2)).toBe("hint.meet.3");
    expect(s.hintsUsed).toBe(2);
    applyEffects(s, pack, [{ setFlag: "q.fetch.started" }, { setFlag: "mill.lantern.taken" }]);
    expect(currentLead(s, pack)?.id).toBe("lead.return");
  });
});
