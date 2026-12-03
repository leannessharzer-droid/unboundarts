import { describe, expect, it } from "vitest";
import { BEAST, beastOpen, flare, humAt, newBeast, stepBeast, treat, type Beast, type BeastWorld } from "../src/core/creature";

// an open field 20 tiles wide with walls round it, and an optional thorn hedge
function field(player: { x: number; y: number }, thorn?: { x: number; y: number }): BeastWorld {
  return {
    player,
    at: (x, y) => (x < 0 || y < 0 || x > 640 || y > 640 ? "solid" : thorn && Math.hypot(x - thorn.x, y - thorn.y) < 20 ? "thorn" : null),
    rnd: () => 0.5,
  };
}
function run(b: Beast, w: BeastWorld, ms: number, onTick?: () => void) {
  const seen: string[] = [];
  for (let t = 0; t < ms; t += 16) {
    onTick?.();
    const e = stepBeast(b, w, 16);
    if (e) seen.push(e);
  }
  return seen;
}

describe("the Thornback", () => {
  it("warns before it charges, and the warning fixes the line it will run", () => {
    const b = newBeast([10, 10]);
    const player = { x: b.x + 100, y: b.y };
    const w = field(player);
    const seen = run(b, w, 1000);
    expect(seen).toEqual(["warn"]);
    expect([b.dirX, b.dirY]).toEqual([1, 0]);
    player.y += 200; // the player moves after the warning: the line does not follow
    run(b, w, BEAST.warnMs - 300);
    expect(b.state).toBe("charge");
    expect([b.dirX, b.dirY]).toEqual([1, 0]);
  });

  it("standing still in the line gets you hit. Stepping out of it does not.", () => {
    const b1 = newBeast([10, 10]);
    expect(run(b1, field({ x: b1.x + 100, y: b1.y }), 4000)).toContain("hit");
    const b2 = newBeast([10, 10]);
    const p = { x: b2.x + 100, y: b2.y };
    const seen = run(b2, field(p), 4000, () => { if (b2.state === "warn") p.y = b2.y + 60; });
    expect(seen).not.toContain("hit");
    expect(seen).toContain("shake"); // it thunders past and pulls up
  });

  it("a wall only shakes it. A thorn hedge in its path catches and holds it open.", () => {
    const b1 = newBeast([10, 10]);
    const p1 = { x: b1.x + 100, y: b1.y };
    run(b1, field(p1), 1000);
    p1.y += 80;
    expect(run(b1, field(p1), 3000)).toContain("shake");
    expect(beastOpen(b1)).toBe(false);

    const b2 = newBeast([10, 10]);
    const p2 = { x: b2.x + 120, y: b2.y };
    const w = field(p2, { x: b2.x + 70, y: b2.y });
    const seen = run(b2, w, 2500);
    expect(seen).toContain("stuck");
    expect(beastOpen(b2)).toBe(true);
  });

  it("a flare lands only while it is open, and three drive it out of the Hollow", () => {
    const b = newBeast([10, 10]);
    const p = { x: b.x + 40, y: b.y };
    expect(flare(b, p)).toBeNull(); // roaming: no use
    for (let i = 1; i <= BEAST.flaresToWin; i++) {
      expect(humAt(b, p)).toBe("dazed");
      expect(flare(b, p)).toBe(i < BEAST.flaresToWin ? "flared" : "fled");
      if (b.state === "recoil") run(b, field({ x: 9999, y: 9999 }), BEAST.recoilMs + 50);
    }
    expect(b.state).toBe("fled");
  });

  it("treating it while it is open ends the fight with no winner", () => {
    const b = newBeast([10, 10]);
    const p = { x: b.x + 40, y: b.y };
    expect(treat(b, p)).toBeNull();
    humAt(b, p);
    expect(treat(b, p)).toBe("calmed");
    expect(run(b, field(p), 3000)).toEqual([]); // calm for good
  });

  it("the warning is long enough to read: never shorter than most of a second", () => {
    expect(BEAST.warnMs).toBeGreaterThanOrEqual(800);
    expect(BEAST.stuckMs).toBeGreaterThan(BEAST.recoilMs);
  });
});
