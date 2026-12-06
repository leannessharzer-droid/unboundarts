// The one screen practice links: ?try=screens opens every Echo Mend and Cracked Song in order, easiest first.
// ?try=echo and ?try=song open exactly one screen and nothing else.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { makeSolvers, AUTO_POWER_CARDS } from "./solvers.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const URL_ = process.env.TOY_URL ?? "http://localhost:4173/";
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
await page.addInitScript(AUTO_POWER_CARDS);
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toClient = (p) => page.evaluate(([x, y]) => { const r = window.__toy.world.game.canvas.getBoundingClientRect(); return [r.left + (x / 640) * r.width, r.top + (y / 360) * r.height]; }, p);
const { solveMend, solveTune } = makeSolvers({ page, sleep, toClient });
try {
  await page.goto(URL_ + "?try=screens");
  const levels = { mend: [], tune: [] };
  let total = 1;
  for (let n = 0; n < total; n++) {
    await page.waitForSelector(".say:not([hidden]) p", { timeout: 15000 });
    const intro = await page.textContent(".say:not([hidden]) p");
    assert.match(intro, /^(Mend|Cracked Song) \d+ of \d+: .+ Level \d of 5\.$/);
    total = Number(intro.match(/of (\d+):/)[1]); // every screen in the content, however many there are
    await page.keyboard.press("e");
    await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
    const { type, tier } = await page.evaluate(() => window.__toy.overlay.view.def);
    levels[type].push(tier);
    if (type === "mend") await solveMend("keys"); else await solveTune("keys");
  }
  await page.waitForSelector(".say:not([hidden]) p", { timeout: 15000 });
  assert.match(await page.textContent(".say:not([hidden]) p"), /every one/);
  for (const k of ["mend", "tune"]) assert.deepEqual(levels[k], [...levels[k]].sort(), `${k} goes easiest first`);
  assert.equal(await page.evaluate(() => localStorage.length), 0, "the workshop never saves");
  for (const [q, id] of [["mend", "pz.mend.winch"], ["song", "pz.tune.vaultbell"]]) {
    await page.goto(URL_ + "?try=" + q);
    await page.waitForSelector(".say:not([hidden]) p", { timeout: 15000 });
    assert.doesNotMatch(await page.textContent(".say:not([hidden]) p"), /\d+ of \d+:/, "one screen only");
    await page.keyboard.press("e");
    await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => window.__toy.overlay.view.def.id), id);
    if (q === "mend") await solveMend("keys"); else await solveTune("keys");
    await page.waitForSelector(".say:not([hidden]) p", { timeout: 15000 });
    assert.match(await page.textContent(".say:not([hidden]) p"), /^Done\./);
  }
  assert.deepEqual(errors, []);
  console.log("WORKSHOP PASSED", JSON.stringify(levels));
} catch (e) {
  console.log("ERRORS", errors);
  console.log("LOOP", JSON.stringify(await page.evaluate(async () => { const l = window.__toy.world.game.loop; const f = l.frame; await new Promise((r) => setTimeout(r, 500)); const ov = window.__toy.overlay; const c0 = ov.view?.st?.clock; await new Promise((r) => setTimeout(r, 500)); return { active: ov.sys.isActive(), paused: ov.sys.isPaused(), sleeping2: ov.sys.isSleeping(), c0, c1: ov.view?.st?.clock, delta: l.delta, fps: l.actualFps, running: l.running, f0: f, f1: l.frame, sleeping: l.sleeping, hidden: document.hidden, focus: document.hasFocus() }; })));
  console.log("FAILED: " + e.message + "\n" + (e.stack ?? "").split("\n").filter((l) => l.includes("e2e")).join("\n"));
  console.log(JSON.stringify(await page.evaluate(() => { const v = window.__toy.overlay.view; return v?.st ? { missed: v.st.missedFits, clock: v.st.clock, wrong: v.st.wrongNames, stage: v.st.stage, sung: v.st.sung, song: v.st.song, faults: v.st.faults, fixed: v.st.fixed, tier: v.def.tier } : null; })));
  process.exitCode = 1;
}
await browser.close();
