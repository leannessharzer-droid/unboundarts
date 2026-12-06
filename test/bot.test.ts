import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { runBot } from "../src/core/bot";
import { currentLead } from "../src/core/leads";
import { deserialize, serialize } from "../src/core/save";
import { newGame } from "../src/core/state";
import { rawPack, BUILD } from "../src/content";

const pack = loadPack(rawPack);

describe("bot players", () => {
  it("a curious bot always reaches the end, whatever order it tries things in", () => {
    const steps: number[] = [];
    for (let i = 0; i < 300; i++) {
      const s = newGame(pack);
      const r = runBot(s, pack, `seed-${i}`);
      expect(r.ended, `seed-${i} got stuck after: ${r.trail.slice(-8).join(" > ")}`).toBe(true);
      // optional: the chime, Hesper's ring, the moth, the miller's notice and Hesper's ledger
      // M1's branches (the wood, the lantern, the Hollow) are optional before the end, so they are not counted here
      const m1 = /^disc\.(wood|glowgraft|thorngraft|doublegraft|lantern\.awake|moths|hollow|beast|seedvault|vaultbell|sunbarley|field|corin|market)/;
      const story = pack.discoveries.filter((d) => !m1.test(d.id)).length;
      expect(s.discovered.filter((d) => !m1.test(d)).length, `seed-${i}`).toBeGreaterThanOrEqual(story - 5);
      // the mill story is done. The wood (M1) is a branch that may still be open.
      expect([undefined, "lead.wren", "lead.graft", "lead.wake", "lead.hollow", "lead.vault", "lead.field", "lead.market"]).toContain(currentLead(s, pack)?.id);
      steps.push(r.steps);
    }
    expect(Math.max(...steps)).toBeLessThan(900); // M1 added branches to wander
  }, 180_000); // 300 full games: slow on a busy machine

  it("every discovery can be found", () => {
    const found = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const s = newGame(pack);
      runBot(s, pack, `all-${i}`, 600);
      // keep playing after the end so optional things get found too
      s.ended = false;
      runBot(s, pack, `more-${i}`, 60);
      s.discovered.forEach((d) => found.add(d));
    }
    expect(pack.discoveries.map((d) => d.id).filter((d) => !found.has(d))).toEqual([]);
  }, 180_000); // 300 full games: slow on a busy machine

  it("saving and loading at any point never changes how the game plays out", () => {
    for (let i = 0; i < 40; i++) {
      const a = newGame(pack);
      const b0 = newGame(pack);
      const cut = 5 + (i * 7) % 60;
      runBot(a, pack, `cut-${i}`, cut);
      runBot(b0, pack, `cut-${i}`, cut);
      const b = deserialize(serialize(b0, BUILD), pack);
      const ra = runBot(a, pack, `rest-${i}`);
      const rb = runBot(b, pack, `rest-${i}`);
      expect(rb.trail).toEqual(ra.trail);
      expect(b.discovered).toEqual(a.discovered);
      expect([...b.items.entries()]).toEqual([...a.items.entries()]);
    }
  });

  it("nothing is ever handed out twice", () => {
    for (let i = 0; i < 100; i++) {
      const s = newGame(pack);
      runBot(s, pack, `dupe-${i}`, 600);
      expect(new Set(s.discovered).size).toBe(s.discovered.length);
      for (const [id, n] of s.items) if (!pack.items.get(id)!.renewable) expect(n, `${id} in dupe-${i}`).toBeLessThanOrEqual(id === "item.bread" ? 2 : 1);
      expect(s.items.has("item.lantern_damaged") && s.items.has("item.lantern")).toBe(false);
    }
  });
});
