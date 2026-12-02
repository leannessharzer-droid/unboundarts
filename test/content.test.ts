import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { loadPack } from "../src/core/content";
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
