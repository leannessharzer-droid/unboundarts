// The design document's ten acceptance tests for the first slice, checked by code where code can check them.
// Each test names the acceptance test it answers. The ones that need a real browser are in test/e2e (see docs/M1_SLICE.md).
import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { runBot } from "../src/core/bot";
import { currentLead } from "../src/core/leads";
import { actionsFor, finishDialogueNode, pickDialogueNode } from "../src/core/resolver";
import { deserialize, serialize } from "../src/core/save";
import { applyEffects, newGame, type GameState } from "../src/core/state";
import { rawPack, BUILD } from "../src/content";
import strings from "../src/content/strings.en.json";

const pack = loadPack(rawPack);
const when = new Date("2026-12-03T12:00:00Z");
const M1_END = ["disc.seedvault", "disc.field", "disc.corin", "disc.market"];

/** Play the mill story to its end, then keep going until every lead is done, like a player who wants to see it all. */
function playAll(s: GameState, seed: string, rounds = 12): number {
  let steps = runBot(s, pack, `${seed}-story`).steps;
  for (let k = 0; k < rounds && currentLead(s, pack); k++) {
    s.ended = false;
    steps += runBot(s, pack, `${seed}-more-${k}`, 300).steps;
  }
  return steps;
}

function json(o: unknown): string {
  return JSON.stringify(o);
}

describe("acceptance tests for the first slice", () => {
  it("2. every thing you can carry has a use, a clue or a trade value", () => {
    const text = json(rawPack);
    const useless = [...pack.items.keys()].filter((id) => {
      const used = [`"has":"${id}"`, `"take":"${id}"`, `"treatItem":"${id}"`].some((p) => text.includes(p)) || !!pack.items.get(id)!.fight; // a job in a fight counts (D74)
      return !used && !(pack.items.get(id)!.uses ?? []).length;
    });
    expect(useless).toEqual([]);
  });

  it("2. the Bag stays short: at the end of everything it holds only a handful of things", () => {
    for (let i = 0; i < 20; i++) {
      const s = newGame(pack);
      playAll(s, `bag-${i}`);
      expect(s.items.size, `bag-${i}: ${[...s.items.keys()].join(", ")}`).toBeLessThanOrEqual(7); // room for a smudge bundle kept for fights (D74)
    }
  });

  it("3. every Art gives verbs that open real actions on several things, not a number going up", () => {
    for (const art of pack.arts.values()) {
      for (const cap of art.caps) {
        // the tags this verb answers, and how many things in the world carry one
        const tags = new Set([...pack.rules.values()].filter((r) => r.verb === cap).map((r) => r.tag));
        const things = [...pack.objects.values()].filter((o) => (o.affords ?? []).some((af) => tags.has(af.tag)));
        expect(things.length, `${cap} opens actions on ${things.length} things`).toBeGreaterThanOrEqual(cap === "cap.lantern" || cap === "cap.brew" ? 1 : 2);
        const s = newGame(pack);
        expect([...pack.objects.values()].some((o) => actionsFor(o, s, pack).some((x) => x.rule.verb === cap)), `${cap} before it is learned`).toBe(false);
      }
      // every perk changes how a screen plays; the content checker refuses a perk that changes nothing
      for (const n of art.nodes) if (n.kind === "perk") expect(n.perk, n.id).toBeTruthy();
    }
    // and the new verbs of the slice really are used: graft and sow on living roots
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.botany" }, { give: "item.seed.sunbarley" }, { give: "item.cut.glow" }]);
    const plot = pack.objects.get("obj.yard.plot")!;
    expect(actionsFor(plot, s, pack).map((a) => a.rule.id)).toContain("rule.plant");
  });

  it("4. places you already know gain something new after a later discovery", () => {
    const s = newGame(pack);
    const burrow = pack.objects.get("obj.hollow.burrow")!;
    const plot = pack.objects.get("obj.yard.plot")!;
    expect(actionsFor(burrow, s, pack).map((a) => a.rule.id)).not.toContain("rule.go");
    applyEffects(s, pack, [{ setFlag: "hollow.clear" }, { learnArt: "art.botany" }]);
    expect(actionsFor(burrow, s, pack).map((a) => a.rule.id)).toContain("rule.go");
    expect(actionsFor(plot, s, pack).map((a) => a.rule.id)).toContain("rule.plant"); // shows, and says what is missing
  });

  it("5. the Thornback has two answers, and both open the Seedvault and lead to the market", () => {
    const endings = { fled: 0, calm: 0 };
    for (let i = 0; i < 40; i++) {
      const s = newGame(pack);
      playAll(s, `beast-${i}`);
      if (s.flags.has("beast.fled")) endings.fled += 1;
      if (s.flags.has("beast.calm")) endings.calm += 1;
      expect(s.flags.has("beast.fled") && s.flags.has("beast.calm"), `beast-${i}`).toBe(false);
      for (const d of M1_END) expect(s.discovered, `beast-${i}`).toContain(d);
    }
    expect(endings.fled).toBeGreaterThan(0);
    expect(endings.calm).toBeGreaterThan(0);
  });

  it("6. the lantern's first upgrade is usable and survives saving and loading", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ give: "item.lantern_awake" }, { setFlag: "lantern.awake" }, { setFlag: "lantern.perk.wide" }]);
    const back = deserialize(serialize(s, BUILD), pack);
    expect(back.items.get("item.lantern_awake")).toBe(1);
    expect(back.flags.has("lantern.perk.wide")).toBe(true);
    const talk = pack.items.get("item.lantern_awake")!.uses!;
    expect(talk.length).toBeGreaterThan(0);
  });

  it("7. the village project changes the world for good: nothing can undo it and it needs no upkeep", () => {
    // the only flags that can be cleared are picked things growing back, so a finished project stays finished
    for (const m of json(rawPack).matchAll(/"clearFlag":"([^"]+)"/g)) expect(m[1]).toMatch(/\.taken$/);
    for (let i = 0; i < 10; i++) {
      const s = newGame(pack);
      playAll(s, `keep-${i}`);
      expect(s.flags.has("market.open"), `keep-${i}`).toBe(true);
      s.ended = false;
      runBot(s, pack, `keep-after-${i}`, 150); // wander for a long time after
      for (const f of ["field.grown", "market.open", "mill.corin"]) expect(s.flags.has(f), f).toBe(true);
      const stall = pack.objects.get("obj.yard.stall")!;
      expect(stall.visibleWhen?.every((c) => "flag" in c && s.flags.has(c.flag))).toBe(true);
    }
  });

  it("8. every lead has three hints, and a curious player always finishes everything", () => {
    for (const l of pack.leads) {
      expect(l.hints.length, l.id).toBe(3);
      for (const h of l.hints) expect((strings as Record<string, string>)[h], h).toBeTruthy();
    }
    const steps: number[] = [];
    for (let i = 0; i < 60; i++) {
      const s = newGame(pack);
      steps.push(playAll(s, `all-${i}`));
      expect(currentLead(s, pack)?.id, `all-${i} stuck`).toBeUndefined();
    }
    expect(Math.max(...steps)).toBeLessThan(4000);
  });

  it("8. grafting the same trait onto both roots is never a dead end: Wren shows how a root takes a second", () => {
    const s = newGame(pack);
    applyEffects(s, pack, [{ learnArt: "art.botany" }, { setFlag: "stump.thorn" }, { setFlag: "hedge.thorn" }, { setFlag: "grafted.thorn" }, { give: "item.cut.glow" }]);
    expect(s.nodes.has("node.botany.double")).toBe(false);
    const { node } = pickDialogueNode(s, pack, "dlg.wren");
    expect(node.id).toBe("wren.full.thorn");
    finishDialogueNode(s, pack, "dlg.wren", node.id);
    expect(s.nodes.has("node.botany.double")).toBe(true);
    expect(pickDialogueNode(s, pack, "dlg.graft.hedge").node.id).toBe("hedge.add.glow");
  });

  it("9. saving and loading in the middle of the slice keeps everything, with no reward twice", () => {
    for (let i = 0; i < 20; i++) {
      const a = newGame(pack);
      runBot(a, pack, `mid-${i}-story`);
      a.ended = false;
      runBot(a, pack, `mid-${i}-m1`, 20 + i * 9); // somewhere inside M1
      const b = deserialize(serialize(a, BUILD, when), pack);
      expect(serialize(b, BUILD, when)).toBe(serialize(a, BUILD, when));
      expect([...b.nodes].sort()).toEqual([...a.nodes].sort());
      for (const o of pack.objects.values()) {
        expect(actionsFor(o, b, pack).map((x) => x.rule.id), o.id).toEqual(actionsFor(o, a, pack).map((x) => x.rule.id));
      }
      // carry on from the loaded game: nothing doubles
      playAll(b, `mid-${i}-after`);
      expect(new Set(b.discovered).size).toBe(b.discovered.length);
      for (const [id, n] of b.items) if (!pack.items.get(id)!.renewable) expect(n, id).toBeLessThanOrEqual(id === "item.bread" ? 2 : 1);
    }
  });

  it("10. nothing in the words promises something that is not there", () => {
    const text = Object.values(strings as Record<string, string>).join("\n");
    expect(text).not.toMatch(/coming soon|todo|tbd|lorem|placeholder|not yet available/i);
  });
});
