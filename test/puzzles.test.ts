import { describe, expect, it } from "vitest";
import { loadPack } from "../src/core/content";
import { FADE_MS, FAULTS_FOR, fitNow, MEND_TIERS, mendProblem, MOTION, namePart, periodMs, phaseAt, pose, realPose, startMend, stepMend, windowOf, type MendOptions, type MendState } from "../src/core/puzzles/mend";
import { cents, fallApart, freqOf, HOLD_MS, KEY_STRING, makeSong, noteMs, pressString, releaseString, startTune, stepTune, TUNE_TIERS, tuneProblem, wobble, type TuneState } from "../src/core/puzzles/tune";
import type { MendPuzzle, TunePuzzle } from "../src/core/schema";
import { rawPack } from "../src/content";

const pack = loadPack(rawPack);
const mend = (id: string) => pack.puzzles.get(id) as MendPuzzle;
const tune = (id: string) => pack.puzzles.get(id) as TunePuzzle;

import { callClose, callSolvable, nudgeHum, setHum, startCall, stepCall, wantedNote } from "../src/core/puzzles/call";
import { grindBand, grindSolvable, inBand, startGrind, stepGrind } from "../src/core/puzzles/grind";
import type { CallPuzzle, GrindPuzzle } from "../src/core/schema";
describe("Echo Mend (D63)", () => {
  const all = () => [...pack.puzzles.values()].filter((p): p is MendPuzzle => p.type === "mend");
  /** Step to a phase of the cycle. */
  const goTo = (def: MendPuzzle, st: MendState, phase: number, o: MendOptions = {}) => {
    const per = periodMs(def, o), now = phaseAt(def, st, o);
    stepMend(st, (((phase - now) % 1) + 1) % 1 * per);
  };

  it("every part of the ghost comes to rest at the start of each turn", () => {
    for (const m of ["turn", "slide", "swing", "squash", "rock", "glow"] as const) expect(pose(m, 0)).toBeCloseTo(0, 6);
  });

  it("every fault really parts ways with its ghost at some moment, and plainly on tier 1", () => {
    for (const shape of Object.keys(MOTION) as (keyof typeof MOTION)[]) {
      const m = MOTION[shape];
      for (const fault of FAULTS_FOR[m]) {
        for (const plain of [1, 0.35]) {
          let most = 0;
          for (let i = 0; i < 200; i++) {
            const ph = i / 200;
            const g = pose(m, ph), r = realPose(m, fault, ph, plain, i * 13);
            const d = m === "turn" ? Math.abs(((r - g + 0.5) % 1 + 1) % 1 - 0.5) : Math.abs(r - g);
            most = Math.max(most, d);
          }
          expect(most, `${shape} ${fault} at ${plain}`).toBeGreaterThan(plain === 1 ? 0.12 : 0.04);
        }
      }
    }
  });

  it("a part that is not wrong moves exactly with its ghost, worn or not", () => {
    for (let i = 0; i < 50; i++) expect(realPose("turn", undefined, i / 50, 1)).toBeCloseTo(pose("turn", i / 50), 9);
  });

  it("naming a part that moves true fades the memory for a while and costs nothing else", () => {
    const def = mend("pz.mend.pump"), st = startMend(def);
    expect(namePart(def, st, "p.spring")).toBe("true");
    expect(namePart(def, st, "p.arm")).toBe("fading");
    stepMend(st, FADE_MS + 1);
    expect(namePart(def, st, "p.arm")).toBe("right");
    expect(st.wrongNames).toBe(1);
  });

  it("a part sets in only while its ghost is at rest; too early or late just waits for the next turn", () => {
    const def = mend("pz.mend.pump"), st = startMend(def);
    namePart(def, st, "p.arm");
    goTo(def, st, 0.5);
    expect(fitNow(def, st)).toBe("late");
    goTo(def, st, 0.8);
    expect(fitNow(def, st)).toBe("early");
    goTo(def, st, 0.995);
    expect(fitNow(def, st)).toBe("done");
    expect(st.missedFits).toBe(2);
  });

  it("two faults: name and fit one, then the other", () => {
    const def = mend("pz.mend.lever"), st = startMend(def);
    expect(st.faults.length).toBe(2);
    expect(namePart(def, st, "p.cog")).toBe("right");
    goTo(def, st, 0);
    expect(fitNow(def, st)).toBe("seated");
    expect(st.stage).toBe("watch");
    expect(namePart(def, st, "p.cog")).toBe("true"); // already mended: it moves true now
    stepMend(st, FADE_MS + 1);
    expect(namePart(def, st, "p.pin")).toBe("right");
    goTo(def, st, 0);
    expect(fitNow(def, st)).toBe("done");
  });

  it("higher tiers are faster, narrower and plainer to miss; Steady Hand and Assist give some back", () => {
    for (let t = 2; t <= 5; t++) {
      const a = MEND_TIERS[(t - 1) as 1], b = MEND_TIERS[t as 1];
      expect(b.periodMs).toBeLessThan(a.periodMs);
      expect(b.window).toBeLessThan(a.window);
      expect(b.plain).toBeLessThan(a.plain);
    }
    const def = mend("pz.mend.winch");
    expect(windowOf(def, { steady: true })).toBeGreaterThan(windowOf(def));
    expect(periodMs(def, { assist: true })).toBeGreaterThan(periodMs(def));
    // the open moment always lasts long enough to catch by eye, even on tier 5
    for (const p of all()) expect(windowOf(p) * periodMs(p)).toBeGreaterThan(150);
  });

  it("the repairs climb in difficulty through the game and every one is fair", () => {
    for (const p of all()) expect(mendProblem(p), p.id).toBeNull();
    expect(mend("pz.mend.pump").tier).toBe(1);
    expect(mend("pz.mend.winch").tier).toBeGreaterThanOrEqual(4);
  });
});

describe("Cracked Song (D64)", () => {
  const all = () => [...pack.puzzles.values()].filter((p): p is TunePuzzle => p.type === "tune");
  const playThrough = (def: TunePuzzle, st: TuneState) => {
    while (st.stage === "listen") stepTune(def, st, 50);
  };
  const sing = (st: TuneState, string: number, ms: number) => {
    pressString(st, string);
    st.pressing!.ms = ms;
    return releaseString(st);
  };

  it("every song is the same each time, holds its cracks on the thing's own note and sounds that note true at least once", () => {
    for (const def of all()) {
      expect(makeSong(def)).toEqual(makeSong(def));
      expect(tuneProblem(def), def.id).toBeNull();
      const song = makeSong(def);
      for (const n of song.filter((x) => x.cracked)) {
        expect(n.string).toBe(KEY_STRING);
        expect(Math.abs(n.off)).toBeGreaterThan(30);
      }
    }
  });

  it("nothing the player does counts while the thing is singing", () => {
    const def = tune("pz.tune.chime"), st = startTune(def);
    pressString(st, 0);
    expect(releaseString(st)).toBe("not_now");
    playThrough(def, st);
    expect(st.stage).toBe("sing");
  });

  it("sing it back: tap true notes, hold the cracked one", () => {
    for (const def of all()) {
      const st = startTune(def);
      playThrough(def, st);
      let last = "";
      for (const n of st.song) last = sing(st, n.string, n.cracked ? HOLD_MS + 50 : 120);
      expect(last, def.id).toBe("done");
    }
  });

  it("each kind of slip makes it fall apart and sing again from the start, and costs nothing else", () => {
    const def = tune("pz.tune.chime");
    const st = startTune(def);
    playThrough(def, st);
    const first = st.song[0]!;
    expect(sing(st, (first.string + 1) % 5, 100)).toBe("wrong_string");
    const crackAt = st.song.findIndex((n) => n.cracked);
    for (let i = 0; i < crackAt; i++) sing(st, st.song[i]!.string, 100);
    expect(sing(st, st.song[crackAt]!.string, 100)).toBe("should_hold");
    fallApart(st);
    expect(st.stage).toBe("listen");
    expect(st.sung).toBe(0);
    expect(st.slips).toBe(2);
    playThrough(def, st);
    const trueAt = st.song.findIndex((n) => !n.cracked);
    for (let i = 0; i < trueAt; i++) sing(st, st.song[i]!.string, st.song[i]!.cracked ? HOLD_MS + 10 : 100);
    expect(sing(st, st.song[trueAt]!.string, HOLD_MS + 10)).toBe("should_tap");
  });

  it("higher tiers are longer, faster, subtler and show less; Keen Ear and Assist give some back", () => {
    for (let t = 2; t <= 5; t++) {
      const a = TUNE_TIERS[(t - 1) as 1], b = TUNE_TIERS[t as 1];
      expect(b.notes).toBeGreaterThanOrEqual(a.notes);
      expect(b.noteMs).toBeLessThan(a.noteMs);
      expect(b.crackCents).toBeLessThan(a.crackCents);
      expect(b.wobble).toBeLessThanOrEqual(a.wobble);
    }
    const def = tune("pz.tune.vaultbell");
    expect(wobble(def, { keen: true })).toBeGreaterThan(wobble(def));
    expect(noteMs(def, { assist: true })).toBeGreaterThan(noteMs(def));
    expect(cents(freqOf(def, KEY_STRING), def.key)).toBeCloseTo(0, 6);
  });

  it("the songs climb in difficulty through the game", () => {
    expect(tune("pz.tune.lantern").tier).toBe(1);
    expect(tune("pz.tune.vaultbell").tier).toBeGreaterThanOrEqual(4);
    expect(tune("pz.tune.vaultbell").cracks).toBe(2);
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
