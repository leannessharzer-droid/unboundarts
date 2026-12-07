import { describe, expect, it } from "vitest";
import { DEFAULT_WAVES, MANA, SWARM, manaMax, cleared, flareSwarm, flareable, humReady, humSwarm, left, newSwarm, smokeSwarm, stepSwarm, toCome, type Swarm } from "../src/core/swarm";

const run = (sw: Swarm, p: { x: number; y: number }, ms: number) => {
  const evs: string[] = [];
  for (let t = 0; t < ms; t += 16) {
    const e = stepSwarm(sw, p, 16);
    if (e) evs.push(e);
  }
  return evs;
};

describe("Wickmoths (D74)", () => {
  it("leave you be from afar, and pick you out one at a time up close, with a tell before each dart", () => {
    const sw = newSwarm([5, 3], [{ count: 5, darters: 1 }]);
    expect(run(sw, { x: sw.nestX + 300, y: sw.nestY }, 3000)).toEqual([]);
    const evs = run(sw, { x: sw.nestX + 90, y: sw.nestY }, 1200);
    expect(evs[0]).toBe("aim");
    expect(evs).toContain("dart");
    expect(sw.moths.filter((m) => m.state === "aim" || m.state === "dart").length).toBeLessThanOrEqual(1);
  });

  it("a dart lands if you stand still and misses if you step out of its line", () => {
    const still = newSwarm([5, 3], [{ count: 4, darters: 1 }]);
    const p = { x: still.nestX + 90, y: still.nestY + 10 };
    expect(run(still, p, 2500)).toContain("sting");

    const dodge = newSwarm([5, 3], [{ count: 4, darters: 1 }]);
    const q = { x: dodge.nestX + 90, y: dodge.nestY + 10 };
    let stung = false;
    for (let t = 0; t < 2500; t += 16) {
      const e = stepSwarm(dodge, q, 16);
      if (e === "dart") q.y += 40; // step aside once the line is set
      if (e === "sting") stung = true;
    }
    expect(stung).toBe(false);
  });

  it("is open only when an Art makes it so: a flare does nothing to a moth that is not dizzy", () => {
    const sw = newSwarm([5, 3], [{ count: 4, darters: 1 }]);
    const p = { x: sw.nestX + 20, y: sw.nestY };
    expect(flareable(sw, p)).toBe(false);
    expect(flareSwarm(sw, p)).toBe(null);
    expect(left(sw)).toBe(4);
  });

  it("a hum sets every moth near you reeling, and a flare then clears them", () => {
    const sw = newSwarm([5, 3], [{ count: 4, darters: 1 }]);
    const p = { x: sw.nestX + 20, y: sw.nestY };
    expect(humSwarm(sw, p)).toBe(4);
    expect(flareSwarm(sw, p)).toBe("cleared");
    expect(left(sw)).toBe(0);
  });

  it("dizziness wears off, so the window to flare is real but not forever", () => {
    const sw = newSwarm([5, 3], [{ count: 3, darters: 1 }]);
    const far = { x: sw.nestX + 400, y: sw.nestY };
    humSwarm(sw, { x: sw.nestX, y: sw.nestY });
    run(sw, far, SWARM.dizzyMs + 100);
    expect(sw.moths.every((m) => m.state === "circle")).toBe(true);
  });

  it("the hum needs a moment to come back, so it is a choice and not a button to hold", () => {
    const sw = newSwarm([5, 3], [{ count: 4, darters: 1 }]);
    const p = { x: sw.nestX + 20, y: sw.nestY };
    expect(humSwarm(sw, p)).toBe(4);
    expect(humReady(sw)).toBe(false);
    for (const m of sw.moths) m.state = "circle"; // as if they had shaken it off
    expect(humSwarm(sw, p)).toBe(0); // too soon
    run(sw, { x: sw.nestX + 400, y: sw.nestY }, SWARM.humCoolMs + 50);
    expect(humReady(sw)).toBe(true);
    expect(humSwarm(sw, p)).toBeGreaterThan(0);
  });

  it("comes in waves: clearing one brings the next after a breath, and the fight is over only after the last", () => {
    const sw = newSwarm([5, 3], [{ count: 2, darters: 1 }, { count: 3, darters: 2 }]);
    const p = { x: sw.nestX + 10, y: sw.nestY };
    expect(toCome(sw)).toBe(5);
    humSwarm(sw, p);
    expect(flareSwarm(sw, p)).toBe("wave");
    expect(cleared(sw)).toBe(false);
    const evs = run(sw, { x: sw.nestX + 400, y: sw.nestY }, SWARM.betweenMs + 100);
    expect(evs).toContain("wave");
    expect(left(sw)).toBe(3);
    sw.humCool = 0;
    humSwarm(sw, p);
    expect(flareSwarm(sw, p)).toBe("cleared");
    expect(cleared(sw)).toBe(true);
  });

  it("later waves send two darters at once", () => {
    const sw = newSwarm([5, 3], [{ count: 6, darters: 2 }]);
    let most = 0;
    const p = { x: sw.nestX + 100, y: sw.nestY + 30 };
    for (let t = 0; t < 4000; t += 16) {
      stepSwarm(sw, p, 16);
      most = Math.max(most, sw.moths.filter((m) => m.state === "aim" || m.state === "dart").length);
    }
    expect(most).toBe(2);
  });

  it("a smudge is a shield: a dart that reaches the smoke fizzles, and no moth darts at you while you stand in it", () => {
    const sw = newSwarm([5, 3], [{ count: 5, darters: 1 }]);
    const p = { x: sw.nestX + 90, y: sw.nestY + 10 };
    // let one take aim and dart, then smudge just before it lands
    let fizzled = false, stung = false;
    for (let t = 0; t < 3000; t += 16) {
      const e = stepSwarm(sw, p, 16);
      if (e === "dart") smokeSwarm(sw, p);
      if (e === "fizzle") fizzled = true;
      if (e === "sting") stung = true;
    }
    expect(fizzled).toBe(true);
    expect(stung).toBe(false);
    expect(sw.moths.some((m) => m.state === "dizzy")).toBe(false); // smoke does not stun: that is the hum's job
  });

  it("the hum only reaches moths inside its circle", () => {
    const sw = newSwarm([5, 3], [{ count: 4, darters: 1 }]);
    sw.moths[0]!.x = sw.nestX + 200; // one far out of the circle
    const p = { x: sw.nestX, y: sw.nestY };
    expect(humSwarm(sw, p)).toBe(3);
    expect(sw.moths[0]!.state).toBe("circle");
  });

  it("the Wick Mother takes three flares, and each strike calls two of her brood", () => {
    const sw = newSwarm([5, 3], [{ count: 0, darters: 1, mother: true }]);
    const p = { x: sw.nestX + 10, y: sw.nestY };
    const mother = sw.moths[0]!;
    expect(mother.big).toBe(true);
    for (let hit = 1; hit <= 2; hit++) {
      sw.humCool = 0;
      mother.state = "dizzy";
      expect(flareSwarm(sw, p)).toBe("hit");
      expect(sw.moths.filter((m) => !m.big && m.state !== "gone").length).toBeGreaterThanOrEqual(2);
      for (const m of sw.moths) if (!m.big) m.state = "gone"; // as if they were sent off
    }
    mother.state = "dizzy";
    expect(flareSwarm(sw, p)).toBe("cleared");
  });

  it("the default fight is four waves with the Mother in the last, and mana grows with Art levels", () => {
    expect(DEFAULT_WAVES.length).toBe(4);
    expect(DEFAULT_WAVES[3]!.mother).toBe(true);
    expect(manaMax([1, 1])).toBe(MANA.base);
    expect(manaMax([3, 2])).toBe(MANA.base + 3 * MANA.perLevel);
  });
});
