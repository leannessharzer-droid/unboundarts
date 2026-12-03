import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { clearSlot, covered, fitsRotation, mendDone, mendReady, mendSolvable, newPatience, nextMove, playMove, pullSlot, rotatePart, runTest, startMend, trayParts, tryPlace } from "../src/core/puzzles/mend";
import { cents, freqAt, inTune, posOf, setFreq, startTune, stepTune } from "../src/core/puzzles/tune";
import type { MendPuzzle, TunePuzzle } from "../src/core/schema";
import { rawPack } from "../src/content";

const pack = loadPack(rawPack);
const mend = (id: string) => pack.puzzles.get(id) as MendPuzzle;
const tune = (id: string) => pack.puzzles.get(id) as TunePuzzle;

import { callClose, callSolvable, nudgeHum, setHum, startCall, stepCall, wantedNote } from "../src/core/puzzles/call";
import { grindBand, grindSolvable, inBand, startGrind, stepGrind } from "../src/core/puzzles/grind";
import type { CallPuzzle, GrindPuzzle } from "../src/core/schema";
describe("Mend", () => {
  it("starts the same way every time", () => {
    expect(startMend(mend("pz.mend.lantern"))).toEqual(startMend(mend("pz.mend.lantern")));
  });

  it("a loose part with a right way round never starts the right way round", () => {
    for (const p of pack.puzzles.values()) {
      if (p.type !== "mend") continue;
      const st = startMend(p);
      for (const part of trayParts(st)) {
        const slot = st.slots.find((sl) => sl.shape === part.shape)!;
        if (["shutter", "wick", "lens", "arm", "pin", "spring"].includes(part.shape)) expect(fitsRotation(part.shape, part.rot, slot.rot), `${p.id}/${part.id}`).toBe(false);
      }
    }
  });

  it("a wrong try costs nothing and a right one seats the part", () => {
    const st = startMend(mend("pz.mend.lantern"));
    expect(tryPlace(st, "p.wick", "s.pane")).toBe("wrong_shape");
    expect(tryPlace(st, "p.wick", "s.wick")).toBe("wrong_way");
    for (let i = 0; i < 4 && tryPlace(st, "p.wick", "s.wick") !== "ok"; i++) rotatePart(st, "p.wick");
    expect(st.parts.find((p) => p.id === "p.wick")!.placed).toBe(true);
    expect(mendDone(st)).toBe(false);
  });

  it("a jammed slot must be cleared first", () => {
    const st = startMend(mend("pz.mend.lever"));
    expect(tryPlace(st, "p.cog", "s.cog")).toBe("jammed");
    expect(clearSlot(st, "s.cog")).toBe(true);
    expect(tryPlace(st, "p.cog", "s.cog")).toBe("ok");
  });

  it("a slot under another is reached only once the top one is off, and the top one comes out ready to go back", () => {
    const st = startMend(mend("pz.mend.oven"));
    expect(covered(st, "s.latch")).toBe(true);
    expect(pullSlot(st, "s.latch")).toBe("covered");
    expect(pullSlot(st, "s.handle")).toBe("pulled");
    const ring = st.parts.find((p) => p.id === "f.s.handle")!;
    expect(ring.placed).toBe(false);
    expect(pullSlot(st, "s.latch")).toBe("scrapped"); // worn through: on the scrap pile, not back in the tray
    expect(trayParts(st).some((p) => p.id === "f.s.latch")).toBe(false);
    expect(tryPlace(st, ring.id, "s.handle")).toBe("ok"); // the sound part goes straight back
    expect(tryPlace(st, "p.latch", "s.latch")).toBe("covered");
  });

  it("the crank finds a worn part that looks fine, and stops at the first fault only", () => {
    const st = startMend(mend("pz.mend.pump"));
    expect(runTest(st, true).faults).toEqual([{ slot: "s.arm", why: "missing" }, { slot: "s.spring", why: "worn" }]); // the easier setting shows them all
    for (let i = 0; i < 4 && tryPlace(st, "p.arm", "s.arm") !== "ok"; i++) rotatePart(st, "p.arm");
    const r = runTest(st);
    expect(r.ok).toBe(false);
    expect(r.faults).toEqual([{ slot: "s.spring", why: "worn" }]);
  });

  it("a spare of the wrong size seats, then slips when the crank turns", () => {
    const st = startMend(mend("pz.mend.lantern"));
    const stub = st.parts.find((p) => p.id === "p.wick.stub")!;
    while (!fitsRotation("wick", stub.rot, 0)) rotatePart(st, stub.id);
    expect(tryPlace(st, stub.id, "s.wick")).toBe("ok");
    expect(runTest(st).faults[0]).toEqual({ slot: "s.wick", why: "slips" });
    expect(pullSlot(st, "s.wick")).toBe("pulled");
    expect(trayParts(st).some((p) => p.id === stub.id)).toBe(true); // nothing is lost
  });

  it("it is not mended until the crank turns all the way", () => {
    const st = startMend(mend("pz.mend.lantern"));
    const pat = newPatience();
    for (let n = 0; n < 200; n++) {
      const mv = nextMove(st, pat);
      if (!mv) break;
      if (mv.do === "test") expect(mendDone(st)).toBe(false);
      playMove(st, pat, mv);
    }
    expect(mendReady(st)).toBe(true);
    expect(mendDone(st)).toBe(true);
  });

  it("a careless but patient player finishes every Mend, with and without the turning help", () => {
    for (const p of pack.puzzles.values()) {
      if (p.type !== "mend") continue;
      for (const assist of [false, true]) expect(mendSolvable(p, assist), p.id).toBeGreaterThan(0);
    }
  });

  it("every Mend in the game has at least one thing to find: a hidden fault, a layer or a wrong spare", () => {
    for (const p of pack.puzzles.values()) {
      if (p.type !== "mend") continue;
      const depth = p.slots.filter((s) => s.worn || s.under).length + p.parts.filter((x) => !p.slots.some((s) => s.shape === x.shape && (s.size ?? 2) === (x.size ?? 2))).length;
      expect(depth, p.id).toBeGreaterThanOrEqual(2);
    }
  });

  it("the checker refuses a mend with no good replacement for a worn part", () => {
    const def = structuredClone(mend("pz.mend.pump"));
    def.parts = def.parts.filter((x) => x.id !== "p.spring");
    expect(mendSolvable(def)).toBe(0);
  });

  it("the checker refuses slots stacked in a loop", () => {
    const def = structuredClone(mend("pz.mend.lantern"));
    def.slots[1]!.under = "s.shutter";
    def.slots[2]!.under = "s.pane";
    expect(mendSolvable(def)).toBe(0);
  });
});

describe("Tune", () => {
  it("the slider runs evenly by pitch", () => {
    const def = tune("pz.tune.lantern");
    expect(freqAt(def, 0)).toBeCloseTo(def.low);
    expect(freqAt(def, 1)).toBeCloseTo(def.high);
    expect(freqAt(def, 0.5)).toBeCloseTo(Math.sqrt(def.low * def.high));
    expect(posOf(def, freqAt(def, 0.3))).toBeCloseTo(0.3);
    expect(cents(880, 440)).toBeCloseTo(1200);
  });

  it("holding the note locks it and drifting away loses the hold", () => {
    const def = tune("pz.tune.lantern");
    const st = startTune(def);
    expect(inTune(st, def)).toBe(false);
    expect(stepTune(st, def, 5000)).toBeNull();
    setFreq(st, def, 441);
    expect(stepTune(st, def, def.holdMs / 2)).toBeNull();
    setFreq(st, def, 500);
    stepTune(st, def, def.holdMs);
    expect(st.heldMs).toBe(0);
    setFreq(st, def, 439);
    expect(stepTune(st, def, def.holdMs)).toBe("done");
    expect(st.done).toBe(true);
  });

  it("the millstone has two notes, one after the other", () => {
    const def = tune("pz.tune.stone");
    const st = startTune(def);
    setFreq(st, def, def.bands[0]!.target);
    expect(stepTune(st, def, def.holdMs)).toBe("locked");
    expect(st.band).toBe(1);
    expect(inTune(st, def)).toBe(false);
    setFreq(st, def, def.bands[1]!.target);
    expect(stepTune(st, def, def.holdMs)).toBe("done");
  });

  it("the assist widens the window", () => {
    const def = tune("pz.tune.stone");
    const st = startTune(def);
    setFreq(st, def, def.bands[0]!.target * Math.pow(2, 35 / 1200));
    expect(inTune(st, def)).toBe(false);
    expect(inTune(st, def, 2)).toBe(true);
  });
});

describe("Grind", () => {
  const def = pack.puzzles.get("pz.grind.flour") as GrindPuzzle;

  it("holding opens the chute and letting go eases it", () => {
    const st = startGrind();
    for (let i = 0; i < 30; i++) stepGrind(st, def, 16, true);
    expect(st.flow).toBeGreaterThan(0.3);
    const peak = st.flow;
    for (let i = 0; i < 30; i++) stepGrind(st, def, 16, false);
    expect(st.flow).toBeLessThan(peak);
  });

  it("the bag fills only while the flow is in the good band", () => {
    const st = startGrind();
    st.flow = (def.band[0] + def.band[1]) / 2;
    expect(inBand(st, def)).toBe(true);
    let holding = false;
    for (let t = 0; t < def.fillMs * 0.5; t += 16) {
      holding = st.flow < (def.band[0] + def.band[1]) / 2;
      stepGrind(st, def, 16, holding);
    }
    expect(st.filled).toBeGreaterThan(0.4);
    expect(st.filled).toBeLessThan(0.6);
  });

  it("jamming it wide open chokes the stones for a moment and loses nothing", () => {
    const st = startGrind();
    st.filled = 0.5;
    let choked = false;
    for (let t = 0; t < 6000 && !choked; t += 16) choked = stepGrind(st, def, 16, true) === "choked";
    expect(choked).toBe(true);
    expect(st.filled).toBeGreaterThanOrEqual(0.5);
    expect(st.stalledMs).toBeGreaterThan(0);
    // and it comes back by itself
    for (let t = 0; t < 2000; t += 16) stepGrind(st, def, 16, false);
    expect(st.stalledMs).toBe(0);
  });

  it("a plain hold and release finishes it, and the easier setting widens the band", () => {
    expect(grindSolvable(def)).toBe(true);
    const [lo, hi] = grindBand(def);
    const [elo, ehi] = grindBand(def, 1.5);
    expect(ehi - elo).toBeGreaterThan(hi - lo);
  });

  it("a player who never lets go still gets there in the end", () => {
    const st = startGrind();
    let done = false;
    // hold for a second, rest for a second, forever: clumsy but honest
    for (let t = 0; t < 240000 && !done; t += 16) done = stepGrind(st, def, 16, Math.floor(t / 1000) % 2 === 0) === "done";
    expect(done).toBe(true);
  });
});

describe("Call", () => {
  const def = pack.puzzles.get("pz.call.thrum") as CallPuzzle;

  it("its note wanders either side of home and never leaves the range", () => {
    let lo = Infinity, hi = -Infinity;
    for (let t = 0; t < def.wanderMs; t += 50) {
      const n = wantedNote(def, t);
      lo = Math.min(lo, n);
      hi = Math.max(hi, n);
    }
    expect(lo).toBeLessThan(def.note);
    expect(hi).toBeGreaterThan(def.note);
    expect(lo).toBeGreaterThan(def.low);
    expect(hi).toBeLessThan(def.high);
  });

  it("it does not start solved", () => {
    const st = startCall(def);
    expect(callClose(st, def)).toBe(false);
  });

  it("staying close brings it out and staying far lets it slip back", () => {
    const st = startCall(def);
    setHum(st, def, wantedNote(def, 0));
    st.lastFreq = st.freq; // arrive on the note gently, before it has started to trust anyone
    for (let t = 0; t < 3000; t += 16) {
      setHum(st, def, wantedNote(def, st.t));
      stepCall(st, def, 16);
    }
    const near = st.progress;
    expect(near).toBeGreaterThan(0.3);
    setHum(st, def, def.low);
    st.lastFreq = st.freq; // walk away slowly: no lurch
    for (let t = 0; t < 3000; t += 16) stepCall(st, def, 16);
    expect(st.progress).toBeLessThan(near);
  });

  it("a lurch makes it flinch back, once, and costs only time", () => {
    const st = startCall(def);
    setHum(st, def, wantedNote(def, 0));
    st.lastFreq = st.freq; // arrive on the note gently, before it has started to trust anyone
    for (let t = 0; t < 3000; t += 16) {
      setHum(st, def, wantedNote(def, st.t));
      stepCall(st, def, 16);
    }
    const before = st.progress;
    setHum(st, def, def.high);
    let flinched = 0;
    for (let t = 0; t < 600; t += 16) if (stepCall(st, def, 16) === "flinch") flinched += 1;
    expect(flinched).toBe(1);
    expect(st.progress).toBeLessThan(before);
    expect(st.progress).toBeGreaterThan(0);
  });

  it("a patient player always gets there, sooner with the easier setting", () => {
    expect(callSolvable(def)).toBe(true);
    const run = (widen: number) => {
      const st = startCall(def);
      for (let t = 0; t < 120000; t += 16) {
        const gap = 1200 * Math.log2(wantedNote(def, Math.max(0, st.t - 400)) / st.freq);
        nudgeHum(st, def, Math.max(-6, Math.min(6, gap)));
        if (stepCall(st, def, 16, widen) === "done") return st.t;
      }
      return Infinity;
    };
    expect(run(1)).toBeLessThan(40000);
    expect(run(1.6)).toBeLessThanOrEqual(run(1));
  });
});

import { brewSolvable, crush, crushWindow, heatWindow, isFine, pour, pourBand, scrape, setHeat, settle, startBrew, takeOff, tipBack, warm } from "../src/core/puzzles/brew";
import type { BrewPuzzle } from "../src/core/schema";

describe("Brew: the remedy bench", () => {
  const def = pack.puzzles.get("pz.brew.salve") as BrewPuzzle;
  const toPot = (st = startBrew(), strokes = def.crush[0]) => {
    for (let i = 0; i < strokes; i++) crush(st, def);
    scrape(st, def);
    while (st.level < (def.pour[0] + def.pour[1]) / 2) pour(st, def, 16);
    settle(st, def);
    return st;
  };

  it("a careful player makes a fine remedy and a careless one still makes a plain one", () => {
    expect(brewSolvable(def)).toEqual({ careful: true, careless: true });
  });

  it("a whole herb cannot go in the pot, and crushing past a paste makes it runny, not lost", () => {
    const st = startBrew();
    crush(st, def);
    expect(scrape(st, def)).toBe("still_whole");
    expect(st.stage).toBe("crush");
    for (let i = 1; i <= def.crush[1]; i++) crush(st, def);
    expect(st.runny).toBe(true);
    expect(scrape(st, def)).toBe("paste");
    expect(st.stage).toBe("pour");
  });

  it("pouring too much is tipped back, nothing is spilled and it can still be measured", () => {
    const st = startBrew();
    for (let i = 0; i < def.crush[0]; i++) crush(st, def);
    scrape(st, def);
    for (let t = 0; t < 5000; t += 16) pour(st, def, 16);
    expect(st.level).toBe(1);
    expect(settle(st, def)).toBe("too_much");
    for (let i = 0; i < 10 && settle(st, def) !== "measured"; i++) tipBack(st);
    expect(st.stage).toBe("heat");
  });

  it("taking it off too early does nothing, and too late scorches it but still finishes", () => {
    const st = toPot();
    setHeat(st, 2);
    expect(takeOff(st, def)).toBe("not_ready");
    expect(st.stage).toBe("heat");
    for (let t = 0; t < 20000; t += 16) warm(st, def, 16);
    expect(st.scorched).toBe(true);
    expect(takeOff(st, def)).toBe("done");
    expect(isFine(st)).toBe(false);
  });

  it("low heat gives the most time at gold, and the easier setting gives more of everything", () => {
    const timeAtGold = (heat: 0 | 1 | 2, assist = false) => {
      const st = toPot();
      setHeat(st, heat);
      const [lo, hi] = heatWindow(def, assist);
      let ms = 0;
      for (let t = 0; t < 60000; t += 16) {
        warm(st, def, 16, assist);
        if (st.colour >= lo && st.colour <= hi) ms += 16;
      }
      return ms;
    };
    expect(timeAtGold(0)).toBeGreaterThan(3500); // the slow heat is forgiving
    expect(timeAtGold(1)).toBeGreaterThan(1800);
    expect(timeAtGold(0)).toBeGreaterThan(timeAtGold(2) * 3);
    expect(timeAtGold(1, true)).toBeGreaterThan(timeAtGold(1) * 1.8);
    expect(crushWindow(def, true)[1]).toBeGreaterThan(crushWindow(def)[1]);
    const [a, b] = pourBand(def), [c, d] = pourBand(def, true);
    expect(d - c).toBeGreaterThan(b - a);
  });
});
