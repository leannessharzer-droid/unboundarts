import { artOfVerb, xpFor } from "../src/core/skills";
import { describe, expect, it } from "vitest";
import { loadPack, nameVars, t } from "../src/core/content";
import {
  actionsFor, beginAction, companionOf, finishAction, finishDialogueChoice, finishDialogueNode, finishItemUse, itemUses, opportunities, pickDialogueNode, sensesOn,
} from "../src/core/resolver";
import { applyEffects, hasPerk, newGame, noteUse } from "../src/core/state";
import { deserialize, serialize } from "../src/core/save";
import { currentLead, hintFor } from "../src/core/leads";
import { rawPack } from "../src/content";

const pack = loadPack(rawPack);
const obj = (id: string) => pack.objects.get(id)!;
const rules = (id: string, s: ReturnType<typeof newGame>) => actionsFor(obj(id), s, pack).map((a) => a.rule.id);
const act = (id: string, rule: string, s: ReturnType<typeof newGame>) => actionsFor(obj(id), s, pack).find((a) => a.rule.id === rule)!;

describe("verbs meet tags", () => {
  it("a known place gains new actions as the player learns new verbs", () => {
    const s = newGame(pack);
    expect(rules("obj.mill.lever", s)).toEqual(["rule.look"]);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    expect(rules("obj.mill.lever", s)).toEqual(["rule.mend", "rule.look"]);
    expect(rules("obj.mill.stone", s)).toEqual(["rule.look"]);
    applyEffects(s, pack, [{ setFlag: "mill.sluice.mended" }, { learnArt: "art.resonance" }]);
    expect(rules("obj.mill.stone", s)).toEqual(["rule.tune", "rule.grind", "rule.look"]);
    expect(rules("obj.mill.mark", s)).toEqual(["rule.look"]);
    applyEffects(s, pack, [{ learnCap: "cap.reveal" }]);
    expect(rules("obj.mill.mark", s)).toEqual(["rule.reveal", "rule.look"]);
  });

  it("each power has at least three different things that answer it", () => {
    for (const verb of ["cap.mend", "cap.tune", "cap.fetch", "cap.reveal"]) {
      const answering = new Set<string>();
      for (const o of pack.objects.values()) for (const a of o.affords) if ((pack.rulesByTag.get(a.tag) ?? []).some((r) => r.verb === verb)) answering.add(o.id);
      expect(answering.size, verb).toBeGreaterThanOrEqual(3);
    }
  });

  it("Senses are always on and follow the world as it changes", () => {
    const s = newGame(pack);
    expect(sensesOn(obj("obj.mill.lever"), s, pack)).toEqual([]);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    expect(sensesOn(obj("obj.mill.lever"), s, pack).map((x) => x.id)).toEqual(["sense.workings"]);
    expect(sensesOn(obj("obj.yard.oven"), s, pack).map((x) => x.id)).toEqual(["sense.workings"]);
    applyEffects(s, pack, [{ setFlag: "mill.sluice.mended" }]);
    expect(sensesOn(obj("obj.mill.lever"), s, pack)).toEqual([]);
    applyEffects(s, pack, [{ learnArt: "art.resonance" }]);
    expect(sensesOn(obj("obj.mill.hatch"), s, pack).map((x) => x.id)).toEqual(["sense.tone"]);
    expect(actionsFor(obj("obj.mill.hatch"), s, pack).some((a) => a.rule.verb)).toBe(false);
    expect(sensesOn(obj("obj.cellar.gap"), s, pack).map((x) => x.id)).toEqual(["sense.tone"]);
    applyEffects(s, pack, [{ setFlag: "thrum.friend" }, { learnCap: "cap.fetch" }]);
    expect(sensesOn(obj("obj.cellar.gap"), s, pack).map((x) => x.id)).toEqual(["sense.burrows"]);
    expect(sensesOn(obj("obj.yard.drain"), s, pack).map((x) => x.id)).toEqual(["sense.burrows"]);
  });

  it("a mark the player cannot see from where they stand still shows: violet leaks up through the hatch", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ setFlag: "mill.stone.tuned" }]);
    expect(sensesOn(obj("obj.mill.hatch"), s, pack)).toEqual([]);
    applyEffects(s, pack, [{ learnCap: "cap.reveal" }]);
    expect(sensesOn(obj("obj.mill.hatch"), s, pack).map((x) => x.id)).toEqual(["sense.marks"]);
    applyEffects(s, pack, [{ setFlag: "cellar.deed.read" }]);
    expect(sensesOn(obj("obj.mill.hatch"), s, pack)).toEqual([]);
    // the first mark and Hesper both say where the rest is
    expect(t(pack, "reveal.mark")).toMatch(/BELOW THE STONES/);
    expect(t(pack, "hesper.lens.3")).toMatch(/cellar/);
    expect(t(pack, "lead.deed")).toMatch(/cellar/);
  });

  it("says plainly what is missing instead of failing silently", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    const mend = act("obj.mill.lever", "rule.mend", s);
    expect(beginAction(s, pack, mend)).toEqual({ kind: "blocked", key: "need.lever" });
    applyEffects(s, pack, [{ give: "item.cog" }, { give: "item.pin" }]);
    expect(beginAction(s, pack, mend)).toEqual({ kind: "puzzle", puzzleId: "pz.mend.lever" });
    const done = finishAction(s, pack, mend);
    expect(done.key).toBe("done.lever");
    expect(s.flags.has("mill.sluice.mended")).toBe(true);
    expect(s.items.has("item.cog")).toBe(false);
    // the stones turn but the hopper is empty
    expect(beginAction(s, pack, act("obj.mill.stone", "rule.grind", s))).toEqual({ kind: "blocked", key: "need.grain" });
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
});

describe("the chain: each reward is the key to the next want", () => {
  it("grain becomes flour, flour becomes bread, bread buys a lesson and a friend", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }, { setFlag: "mill.sluice.mended" }]);
    const take = act("obj.mill.sack", "rule.take", s);
    beginAction(s, pack, take);
    expect(s.items.get("item.grain")).toBe(1);
    const grind = act("obj.mill.stone", "rule.grind", s);
    expect(beginAction(s, pack, grind)).toEqual({ kind: "puzzle", puzzleId: "pz.grind.flour" });
    finishAction(s, pack, grind);
    expect([...s.items.keys()]).toEqual(["item.flour"]);
    expect(rules("obj.mill.stone", s)).toEqual(["rule.look"]); // one sack, one grind: nothing to grind twice
    // Hesper will not bake until her oven shuts and her pump runs, and she says which one is missing
    // first she says who built the oven and where its maker kept her spare pins
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.oven");
    finishDialogueNode(s, pack, "dlg.hesper", "hesper.oven");
    expect(s.flags.has("oven.tin.told")).toBe(true);
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.bake_oven");
    applyEffects(s, pack, [{ setFlag: "yard.oven.mended" }]);
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.bake_pump");
    applyEffects(s, pack, [{ setFlag: "yard.pump.mended" }]);
    const bake = pickDialogueNode(s, pack, "dlg.hesper").node;
    expect(bake.id).toBe("hesper.bake");
    finishDialogueNode(s, pack, "dlg.hesper", bake.id);
    expect(s.items.get("item.bread")).toBe(2);
    // one loaf buys the lesson
    const lesson = pickDialogueNode(s, pack, "dlg.tam").node;
    expect(lesson.id).toBe("tam.lesson");
    finishDialogueNode(s, pack, "dlg.tam", lesson.id);
    expect(s.caps.has("cap.tune")).toBe(true);
    expect(s.items.get("item.bread")).toBe(1);
    // the other loaf is for whatever lives under the mill
    expect(rules("obj.cellar.gap", s)).toEqual(["rule.leave", "rule.look"]);
    beginAction(s, pack, act("obj.cellar.gap", "rule.leave", s));
    expect(s.items.has("item.bread")).toBe(false);
    expect(rules("obj.cellar.gap", s)).toEqual(["rule.call", "rule.look"]);
    const call = act("obj.cellar.gap", "rule.call", s);
    expect(beginAction(s, pack, call)).toEqual({ kind: "puzzle", puzzleId: "pz.call.thrum" });
    const events = finishAction(s, pack, call).events;
    expect(events.some((e) => e.type === "cap" && e.id === "cap.fetch")).toBe(true);
    expect(companionOf(s, pack)?.sprite).toBe("thrum");
    // the friend fetches the lens it stole, and the lens fits at the bench in the mill
    expect(rules("obj.cellar.gap", s)).toEqual(["rule.fetch", "rule.look"]);
    beginAction(s, pack, act("obj.cellar.gap", "rule.fetch", s));
    expect(s.items.get("item.lens")).toBe(1);
    expect(rules("obj.mill.bench", s)).toEqual(["rule.look"]); // no lantern in hand in this test yet
    applyEffects(s, pack, [{ give: "item.lantern" }]);
    const fit = act("obj.mill.bench", "rule.mend", s);
    expect(fit.labelKey).toBe("verb.fit_lens");
    finishAction(s, pack, fit);
    expect(s.caps.has("cap.reveal")).toBe(true);
    expect([...s.items.keys()]).toEqual(["item.lantern_lensed"]);
  });

  it("without bread the thing in the gap stays where it is, and the game says why", () => {
    const s = newGame(pack);
    expect(beginAction(s, pack, act("obj.cellar.gap", "rule.leave", s))).toEqual({ kind: "blocked", key: "need.bread" });
    expect(companionOf(s, pack)).toBeNull();
  });
});

describe("people", () => {
  it("say different things as the world changes, and remember how you answered", () => {
    const s = newGame(pack);
    const intro = pickDialogueNode(s, pack, "dlg.hesper").node;
    expect(intro.id).toBe("hesper.intro");
    expect(intro.choice?.options).toHaveLength(3);
    const picked = finishDialogueChoice(s, pack, "dlg.hesper", intro.id, 2);
    expect(picked.lines).toEqual(["hesper.voice.greedy"]);
    expect(s.flags.has("voice.greedy")).toBe(true);
    finishDialogueNode(s, pack, "dlg.hesper", intro.id);
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.remind");
    applyEffects(s, pack, [{ give: "item.lantern_damaged" }]);
    const lesson = pickDialogueNode(s, pack, "dlg.hesper").node;
    expect(lesson.id).toBe("hesper.lesson");
    finishDialogueNode(s, pack, "dlg.hesper", lesson.id);
    expect(s.caps.has("cap.mend")).toBe(true);
    expect(s.items.get("item.lantern")).toBe(1);
    // much later, at the deed, she quotes the answer back
    applyEffects(s, pack, [{ setFlag: "thrum.friend" }, { setFlag: "thrum.named" }, { setFlag: "cellar.deed.read" }]);
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.deed.greedy");
  });

  it("talking again brings something new before it repeats", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ setFlag: "q.fetch.started" }, { learnArt: "art.artifice" }]);
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) {
      const node = pickDialogueNode(s, pack, "dlg.hesper").node;
      seen.push(node.id);
      finishDialogueNode(s, pack, "dlg.hesper", node.id);
    }
    expect(seen).toEqual(["hesper.mill", "hesper.mill.b", "hesper.mill.c", "hesper.mill.c"]);
  });

  it("names the player chose show up wherever the words use them", () => {
    const s = newGame(pack);
    expect(t(pack, "verb.fetch", nameVars(pack, s.flags))).toBe("Send the thrum in");
    applyEffects(s, pack, [{ setFlag: "thrum.name.wages" }, { setFlag: "sign.mistake" }]);
    const vars = nameVars(pack, s.flags);
    expect(t(pack, "verb.fetch", vars)).toBe("Send Wages in");
    expect(t(pack, "label.sign", vars)).toBe("Hesper's Mistake");
  });

  it("the thrum is always named before the toy can end", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ setFlag: "voice.kind" }, { setFlag: "thrum.friend" }, { setFlag: "cellar.deed.read" }]);
    expect(pickDialogueNode(s, pack, "dlg.hesper").node.id).toBe("hesper.name");
  });
});

describe("leads and hints", () => {
  it("leads move on by themselves and hints come in three strengths", () => {
    const s = newGame(pack);
    expect(currentLead(s, pack)?.id).toBe("lead.meet");
    expect(hintFor(s, pack, 0)).toBe("hint.meet.1");
    expect(hintFor(s, pack, 2)).toBe("hint.meet.3");
    expect(s.hintsUsed).toBe(2);
    applyEffects(s, pack, [{ setFlag: "q.fetch.started" }, { setFlag: "mill.lantern.taken" }]);
    expect(currentLead(s, pack)?.id).toBe("lead.return");
  });

  it("a cut paw keeps the thrum out of the drain until it is dressed with a salve brewed at the bench", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnCap: "cap.fetch" }, { setFlag: "thrum.friend" }, { setFlag: "lens.fetched" }]);
    const drain = pack.objects.get("obj.yard.drain")!;
    const send = actionsFor(drain, s, pack).find((a) => a.rule.id === "rule.fetch")!;
    expect(beginAction(s, pack, send)).toEqual({ kind: "blocked", key: "need.paw" });
    // the bench is in the Waylodge, which Hesper opens. She teaches Apothecary there. It needs greywort and gives a salve.
    const bench0 = pack.objects.get("obj.lodge.bench")!;
    expect(actionsFor(bench0, s, pack).some((a) => a.rule.id === "rule.brew")).toBe(false); // no Brew without the Art
    applyEffects(s, pack, [{ learnArt: "art.apothecary" }]);
    expect(s.nodes.has("node.apothecary.remedy")).toBe(true);
    const bench = pack.objects.get("obj.lodge.bench")!;
    const brew = actionsFor(bench, s, pack).find((a) => a.rule.id === "rule.brew")!;
    expect(beginAction(s, pack, brew)).toEqual({ kind: "blocked", key: "need.greywort" });
    applyEffects(s, pack, [{ give: "item.greywort" }]);
    expect(beginAction(s, pack, brew)).toEqual({ kind: "puzzle", puzzleId: "pz.brew.salve" });
    finishAction(s, pack, brew);
    expect([s.items.get("item.salve"), s.items.has("item.greywort")]).toEqual([1, false]);
    const use = itemUses(s, pack, "item.salve")[0]!;
    finishItemUse(s, pack, use);
    expect(s.flags.has("thrum.paw.healed")).toBe(true);
    expect(s.items.has("item.salve")).toBe(false);
    expect(beginAction(s, pack, send).kind).toBe("text");
  });
});

describe("the Arts' trees", () => {
  it("a level milestone is a new power: Artifice level 3 teaches Tinker, which only works on mended things (D73)", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }]);
    expect(s.caps.has("cap.tinker")).toBe(false); // learning the Art is not enough
    expect(actionsFor(obj("obj.yard.pump"), s, pack).some((a) => a.rule.verb === "cap.tinker")).toBe(false);
    s.skills.set("art.artifice", xpFor(2));
    expect(applyEffects(s, pack, []).some((e) => e.type === "node")).toBe(false); // level 2 is not enough
    s.skills.set("art.artifice", xpFor(3));
    const got = applyEffects(s, pack, []);
    expect(got.filter((e) => e.type === "node").map((e) => (e as { id: string }).id)).toEqual(["node.artifice.tinker"]);
    expect(s.caps.has("cap.tinker")).toBe(true);
    expect(actionsFor(obj("obj.yard.pump"), s, pack).some((a) => a.rule.verb === "cap.tinker")).toBe(false); // still broken
    applyEffects(s, pack, [{ setFlag: "yard.pump.mended" }]);
    expect(actionsFor(obj("obj.yard.pump"), s, pack).some((a) => a.rule.verb === "cap.tinker")).toBe(true);
    expect(artOfVerb(pack, "cap.tinker")).toBe("art.artifice"); // tinkering earns Artifice experience
  });

  it("a node waits for the nodes it comes after, and never comes from an Art not yet learned", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ setFlag: "thrum.friend" }]);
    expect(s.nodes.has("node.resonance.answer")).toBe(false); // no Resonance yet
    applyEffects(s, pack, [{ learnArt: "art.resonance" }]);
    expect([...s.nodes].sort()).toEqual(["node.resonance.answer", "node.resonance.tune"]);
  });

  it("an old save learns the nodes its facts already earned, without fanfare", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.artifice" }, { learnCap: "cap.reveal" }]);
    const file = JSON.parse(serialize(s, "0.6.0"));
    delete file.state.nodes;
    delete file.state.uses;
    const back = deserialize(JSON.stringify(file), pack);
    expect(back.nodes.has("node.artifice.fit")).toBe(true);
  });

  it("the still bench: lantern sparks from greywort, Smudge learned at Apothecary 3, bright oil from wick dust (D74, D78)", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.apothecary" }, { give: "item.greywort" }, { give: "item.wickdust" }]);
    const bench = obj("obj.lodge.bench");
    expect(actionsFor(bench, s, pack).some((a) => a.rule.id === "rule.spark")).toBe(false); // not before the first salve
    applyEffects(s, pack, [{ setFlag: "salve.made" }]);
    const spark = actionsFor(bench, s, pack).find((a) => a.rule.id === "rule.spark")!;
    expect(spark).toBeTruthy(); // any apothecary can grind sparks
    beginAction(s, pack, spark);
    expect(s.items.get("item.spark")).toBe(3);
    expect(s.items.has("item.greywort")).toBe(false);
    expect(s.caps.has("cap.smudge")).toBe(false);
    s.skills.set("art.apothecary", xpFor(3));
    applyEffects(s, pack, []);
    expect(s.caps.has("cap.smudge")).toBe(true); // the fight move, learned at level 3
    const oil = actionsFor(bench, s, pack).find((a) => a.rule.id === "rule.oil")!;
    beginAction(s, pack, oil);
    expect(s.flags.has("lantern.bright")).toBe(true);
    expect(s.items.has("item.wickdust")).toBe(false);
    expect(actionsFor(bench, s, pack).some((a) => a.rule.id === "rule.oil")).toBe(false); // once is enough
  });
});
