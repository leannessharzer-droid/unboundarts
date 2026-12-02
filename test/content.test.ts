import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadPack, nameVars } from "../src/core/content";
import { validatePack } from "../src/core/validate";
import { rawPack } from "../src/content";

const pack = loadPack(rawPack);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? sourceFiles(p) : p.endsWith(".ts") ? [p] : [];
  });
}

describe("content pack", () => {
  it("passes every check in the content checker", () => {
    const problems = validatePack(pack);
    expect(problems.map((p) => `${p.where}: ${p.what}`)).toEqual([]);
  });

  it("has words for every interface string the code asks for", () => {
    const missing = new Set<string>();
    for (const file of sourceFiles("src")) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/["'`](ui\.[a-z0-9_.]+)["'`]/g)) if (pack.strings[m[1]!] === undefined) missing.add(`${m[1]} (${file})`);
    }
    expect([...missing]).toEqual([]);
  });

  it("has art for every sprite and face the content names", () => {
    const sheets = JSON.parse(readFileSync("src/assets/sprites/sprites.json", "utf8")) as Record<string, { anims: Record<string, unknown> }>;
    const art = new Set(readdirSync("src/assets/sprites"));
    const wanted = new Set<string>();
    for (const o of pack.objectsByZone.values()) for (const obj of o) if (obj.look.sprite) wanted.add(obj.look.sprite);
    for (const c of pack.companions) wanted.add(c.sprite);
    for (const z of pack.zones.values()) for (const c of z.cameos ?? []) wanted.add(c.sprite);
    for (const pz of pack.puzzles.values()) if (pz.type === "call") wanted.add(pz.sprite);
    for (const name of wanted) {
      expect(sheets[name], `no sheet for ${name}`).toBeDefined();
      expect(art.has(`${name}.png`), `no picture for ${name}`).toBe(true);
      for (const dir of ["south", "west", "north", "east"]) expect(sheets[name]!.anims[`stand.${dir}`], `${name} cannot stand facing ${dir}`).toBeDefined();
    }
    // a creature that is called out of hiding has to be able to walk out and eat, and a friend has to be able to follow
    for (const pz of pack.puzzles.values()) if (pz.type === "call") for (const a of ["walk.south", "eat.south"]) expect(sheets[pz.sprite]!.anims[a], `${pz.sprite} needs ${a}`).toBeDefined();
    for (const c of pack.companions) for (const dir of ["south", "west", "north", "east"]) expect(sheets[c.sprite]!.anims[`walk.${dir}`], `${c.sprite} cannot walk ${dir}`).toBeDefined();
    expect(sheets.player, "the player has a sheet").toBeDefined();
    for (const dir of ["south", "west", "north", "east"]) expect(sheets.player!.anims[`walk.${dir}`], `the player cannot walk ${dir}`).toBeDefined();
    for (const d of pack.dialogues.values()) if (d.portrait) expect(art.has(`portrait_${d.portrait}.png`), `no face for ${d.portrait}`).toBe(true);
  });

  it("has a picture for every thing, in every state it can be in, and for every piece of scenery", () => {
    const table = JSON.parse(readFileSync("src/assets/world/world.json", "utf8")) as { ground: string[]; frames: Record<string, number[]>; anims: Record<string, { frames: number }> };
    const drawn = (name: string) => table.frames[name] !== undefined || table.anims[name] !== undefined;
    for (const o of pack.objects.values()) {
      if (o.look.shape === "npc") {
        expect(o.look.sprite, `${o.id} is a person and needs a character sheet`).toBeDefined();
        continue;
      }
      // the one thing allowed no picture of its own is a door painted on a building that is scenery
      if (!o.look.art) {
        expect(o.look.special, `${o.id} has no picture`).toBe("door");
        continue;
      }
      const states = ["", ...(o.states ?? []).map((st) => st.state ?? "")];
      const some = states.some((st) => drawn(st ? `${o.look.art}@${st}` : o.look.art!) || drawn(o.look.art!));
      expect(some, `${o.id}: nothing is drawn for "${o.look.art}"`).toBe(true);
      // a thing that is always visible must have something to show in its first state
      if (o.look.special !== "door") expect(drawn(o.look.art) || states.every((st) => st && drawn(`${o.look.art}@${st}`)), `${o.id}: "${o.look.art}" has no picture before anything happens`).toBe(true);
    }
    for (const z of pack.zones.values()) for (const sc of z.scenery ?? []) expect(drawn(sc.art), `${z.id}: no scenery picture "${sc.art}"`).toBe(true);
    // every moving picture has all its frames
    for (const [name, a] of Object.entries(table.anims)) for (let i = 0; i < a.frames; i++) expect(table.frames[`${name}#${i}`], `${name} frame ${i}`).toBeDefined();
    // the ground sets the painter asks for by name
    for (const set of ["path", "yard", "water", "ditch", "floor", "earth"]) expect(table.ground, `ground set ${set}`).toContain(set);
    for (const name of ["tree", "tree2", "bread"]) expect(drawn(name), name).toBe(true);
  });

  it("keeps the baked art in step with its sources", () => {
    // tools/bake_art.py writes src/assets/world from art/world and stamps it with a fingerprint of everything it read.
    // If this fails, a picture or the tool changed and nobody ran: python3 tools/bake_art.py
    const h = createHash("sha256");
    const names = readdirSync("art/world").filter((n) => n.endsWith(".png") || n.endsWith(".json")).sort();
    for (const path of ["tools/bake_art.py", ...names.map((n) => join("art/world", n))]) {
      h.update(Buffer.concat([Buffer.from(path.split("/").pop()!), Buffer.from([0])]));
      h.update(readFileSync(path));
    }
    expect(JSON.parse(readFileSync("src/assets/world/world.json", "utf8")).sources).toBe(h.digest("hex"));
  });

  it("gives chosen names a capital at the start of a sentence", () => {
    const plain = nameVars(pack, new Set());
    expect(plain.thrum).toBe("the thrum");
    expect(plain.Thrum).toBe("The thrum");
    const named = nameVars(pack, new Set(["thrum.name.wages", "sign.hum"]));
    expect([named.thrum, named.Thrum, named.workshop]).toEqual(["Wages", "Wages", "The Hum"]);
    // no line may open a sentence with a name in small letters. A sign is the one place a bare name stands alone.
    const names = pack.names.map((n) => n.id).join("|");
    const opens = new RegExp(`(^|[.!?] )\\{(${names})\\}`);
    for (const [k, v] of Object.entries(pack.strings)) if (k !== "label.sign") expect(opens.test(v), `${k} starts a sentence with a small letter name`).toBe(false);
  });

  it("follows the house writing rules: no dashes and no missing words", () => {
    for (const [k, v] of Object.entries(pack.strings)) {
      expect(v.trim().length, k).toBeGreaterThan(0);
      expect(/[‐-―]/.test(v), `${k} has a dash`).toBe(false);
      expect(/[A-Za-z]-[A-Za-z]/.test(v), `${k} has a hyphenated word`).toBe(false);
      expect(/, (and|or) /.test(v), `${k} has a comma before and/or`).toBe(false);
    }
  });

  it("catches broken content", () => {
    const broken = structuredClone(rawPack) as any;
    broken.objects[0].affords[0].dialogue = "dlg.nobody";
    broken.items.push({ id: "item.junk", nameKey: "item.cog.name", descKey: "item.cog.desc" });
    broken.zones[0].rows[3] = broken.zones[0].rows[3].slice(1);
    const problems = validatePack(loadPack(broken)).map((p) => p.what).join(" | ");
    expect(problems).toContain("unknown dialogue");
    expect(problems).toContain("no practical use");
    expect(problems).toContain("wide, expected");
  });

  it("refuses content that does not fit the schema", () => {
    const broken = structuredClone(rawPack) as any;
    broken.items[0].id = 5;
    expect(() => loadPack(broken)).toThrow();
    const typo = structuredClone(rawPack) as any;
    typo.objects[0].lok = {};
    expect(() => loadPack(typo)).toThrow();
  });
});
