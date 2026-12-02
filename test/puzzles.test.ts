import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { clearSlot, fitsRotation, mendDone, rotatePart, startMend, tryPlace } from "../src/core/puzzles/mend";
import { cents, freqAt, inTune, posOf, setFreq, startTune, stepTune } from "../src/core/puzzles/tune";
import type { MendPuzzle, TunePuzzle } from "../src/core/schema";
import { rawPack } from "../src/content";

const pack = loadPack(rawPack);
const mend = (id: string) => pack.puzzles.get(id) as MendPuzzle;
const tune = (id: string) => pack.puzzles.get(id) as TunePuzzle;

describe("Mend", () => {
  it("starts the same way every time", () => {
    expect(startMend(mend("pz.mend.lantern"))).toEqual(startMend(mend("pz.mend.lantern")));
  });

  it("a part with a right way round never starts the right way round", () => {
    for (const p of pack.puzzles.values()) {
      if (p.type !== "mend") continue;
      const st = startMend(p);
      for (const part of st.parts) {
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

  it("every Mend puzzle can be finished, with and without the turning assist", () => {
    for (const p of pack.puzzles.values()) {
      if (p.type !== "mend") continue;
      for (const assist of [false, true]) {
        const st = startMend(p);
        for (const sl of st.slots) clearSlot(st, sl.id);
        for (const part of st.parts) {
          const slot = st.slots.find((sl) => sl.shape === part.shape && sl.state === "empty")!;
          let r = tryPlace(st, part.id, slot.id, assist);
          for (let i = 0; i < 4 && r === "wrong_way"; i++) {
            rotatePart(st, part.id);
            r = tryPlace(st, part.id, slot.id, assist);
          }
          expect(r, `${p.id}/${part.id}`).toBe("ok");
        }
        expect(mendDone(st)).toBe(true);
      }
    }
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
