import { describe, expect, it } from "vitest";
import { DEFAULT_WAVES, SWARM, cleared, flareSwarm, flareable, humReady, humSwarm, left, newSwarm, smokeSwarm, stepSwarm, toCome, type Swarm } from "../src/core/swarm";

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

  it("a smudge tossed toward the nest sets moths reeling as they fly in, and none will dart at you while you stand in it", () => {
    const sw = newSwarm([5, 3], [{ count: 5, darters: 1 }]);
    const p = { x: sw.nestX + 30, y: sw.nestY };
    smokeSwarm(sw, p);
    const evs = run(sw, p, 2000);
    expect(evs).not.toContain("sting");
    expect(evs).not.toContain("aim");
    expect(sw.moths.some((m) => m.state === "dizzy")).toBe(true);
    run(sw, p, SWARM.smokeMs);
    expect(sw.smoke).toBe(null); // it thins away
  });

  it("from further off the smudge still lands where they fly, not at your feet", () => {
    const sw = newSwarm([5, 3], [{ count: 6, darters: 1 }]);
    const p = { x: sw.nestX + 110, y: sw.nestY };
    smokeSwarm(sw, p);
    expect(Math.hypot(sw.smoke!.x - sw.nestX, sw.smoke!.y - sw.nestY)).toBeLessThan(SWARM.smokeR);
    run(sw, p, 1500);
    expect(sw.moths.filter((m) => m.state === "dizzy").length).toBeGreaterThanOrEqual(3);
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

  it("the Wick Mother takes two flares: the first only drives her back", () => {
    const sw = newSwarm([5, 3], [{ count: 0, darters: 1, mother: true }]);
    const p = { x: sw.nestX + 10, y: sw.nestY };
    expect(sw.moths.length).toBe(1);
    expect(sw.moths[0]!.big).toBe(true);
    humSwarm(sw, p);
    expect(flareSwarm(sw, p)).toBe("hit");
    expect(left(sw)).toBe(1);
    sw.humCool = 0;
    humSwarm(sw, p);
    expect(flareSwarm(sw, p)).toBe("cleared");
  });

  it("the default fight is three waves with the Mother in the last", () => {
    expect(DEFAULT_WAVES.length).toBe(3);
    expect(DEFAULT_WAVES[2]!.mother).toBe(true);
    expect(toCome(newSwarm([5, 3]))).toBe(5 + 7 + 5);
  });
});
