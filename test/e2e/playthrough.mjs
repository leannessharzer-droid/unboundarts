// Plays the whole toy in a real browser with real key presses and real mouse drags, start to finish.
// It checks the facts after every step and saves screenshots to test/e2e/out for a human (or Claude) to look at.
// Usage: npm run build, serve dist on port 4173, then: node test/e2e/playthrough.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const URL_ = process.env.TOY_URL ?? "http://localhost:4173/";
const out = new URL("./out/", import.meta.url).pathname;
const T = 32;
// Against the live play link, go out through the session's web proxy. Against localhost, go direct.
const proxy = !/localhost|127\.0\.0\.1/.test(URL_) && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], proxy });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));

let shotN = 0;
const shot = async (name) => { shotN += 1; await page.screenshot({ path: `${out}${String(shotN).padStart(2, "0")}_${name}.png` }); };
const sleep = (ms) => page.waitForTimeout(ms);
const st = () => page.evaluate(() => {
  const s = window.__toy.session.state;
  return { x: s.x, y: s.y, zone: s.zone, flags: [...s.flags], items: Object.fromEntries(s.items), caps: [...s.caps], arts: [...s.arts], discovered: [...s.discovered], ended: s.ended, hints: s.hintsUsed };
});
const ui = () => page.evaluate(() => ({ modal: window.__toy.ui.modal, puzzle: window.__toy.overlay.active, busy: window.__toy.session.busy,
  prompt: document.querySelector(".prompt:not([hidden])")?.textContent ?? "", say: document.querySelector(".say:not([hidden]) p")?.textContent ?? "",
  card: document.querySelector(".layer:not([hidden]) h2")?.textContent ?? "", lead: document.querySelector(".lead")?.dataset.text ?? "" }));
const has = async (flag) => (await st()).flags.includes(flag);
/** The words on screen right now. A line shows whole at once. */
async function saidText(timeout = 3000) {
  await page.waitForFunction(() => !!document.querySelector(".say:not([hidden]) p")?.textContent, null, { timeout });
  return (await ui()).say;
}

/** Walk with real key presses until the player stands on a point given in tiles. */
async function walkTo(tx, ty, { tol = 5, timeout = 14000 } = {}) {
  const X = tx * T, Y = ty * T;
  const held = new Set();
  const set = async (key, on) => {
    if (on && !held.has(key)) { held.add(key); await page.keyboard.down(key); }
    if (!on && held.has(key)) { held.delete(key); await page.keyboard.up(key); }
  };
  const t0 = Date.now();
  let last = null, stuck = 0, zone = null;
  for (;;) {
    const s = await st();
    zone ??= s.zone;
    if (s.zone !== zone) break; // walked through a way out: this walk is over
    const dx = X - s.x, dy = Y - s.y;
    if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) break;
    // the last few pixels go in short taps, so a slow browser cannot carry the player past the spot (and through a door)
    if (Math.hypot(dx, dy) < 22) {
      for (const k of [...held]) await set(k, false);
      const key = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? "ArrowLeft" : "ArrowRight") : dy < 0 ? "ArrowUp" : "ArrowDown";
      await page.keyboard.down(key); await sleep(35); await page.keyboard.up(key);
      if (last && Math.hypot(s.x - last.x, s.y - last.y) < 0.5) stuck += 1; else stuck = 0;
      last = s;
      assert.ok(stuck < 40, `stuck walking to ${tx},${ty} at ${(s.x / T).toFixed(2)},${(s.y / T).toFixed(2)}`);
      await sleep(25);
      continue;
    }
    await set("ArrowLeft", dx < -tol); await set("ArrowRight", dx > tol);
    await set("ArrowUp", dy < -tol); await set("ArrowDown", dy > tol);
    if (last && Math.hypot(s.x - last.x, s.y - last.y) < 0.5) stuck += 1; else stuck = 0;
    last = s;
    assert.ok(stuck < 40, `stuck walking to ${tx},${ty} at ${(s.x / T).toFixed(2)},${(s.y / T).toFixed(2)}`);
    assert.ok(Date.now() - t0 < timeout, `took too long walking to ${tx},${ty}`);
    await sleep(25);
  }
  for (const k of [...held]) await set(k, false);
  await sleep(60);
}
/** Walk through several points in turn. A walk through a way out ends the trip: the points after it belong to the old place. */
async function path(...pts) {
  const zone = (await st()).zone;
  for (const [x, y] of pts) {
    if ((await st()).zone !== zone) return;
    await walkTo(x, y);
  }
}
/** Walk to the spot for using a thing and turn to face it. The game works the way out from the map as it is right now. */
async function goTo(id) {
  const route = await page.evaluate((i) => window.__toy.kit.routeTo(i), id);
  assert.ok(route, `no way to reach ${id} from here`);
  await path(...route.path);
  if (route.face) await page.keyboard.press(route.face);
  await sleep(80);
}
/** Walk into a way out and wait until the next place has faded in. */
async function leave(exitId, expectZone) {
  const from = (await st()).zone;
  const route = await page.evaluate((i) => window.__toy.kit.routeOut(i), exitId);
  assert.ok(route, `the way out ${exitId} is shut or cannot be reached`);
  await path(...route.path);
  await page.waitForFunction((z) => window.__toy.session.state.zone !== z && !window.__toy.session.busy, from, { timeout: 5000 });
  await sleep(450);
  if (expectZone) assert.equal((await st()).zone, expectZone);
}
/** The picture a thing is showing right now, by its name in the art table. Null when it shows none. */
const pic = (id) => page.evaluate((i) => { const im = window.__toy.world.objArt.get(i); return im && im.visible ? im.frame.name : null; }, id);
const ROAD = "alderreach.mill_road", INSIDE = "alderreach.mill_inside", CELLAR = "alderreach.mill_cellar";

/**
 * Press Space through any words on screen until the game is waiting for the player again, or a card or a puzzle opens.
 * One press must move exactly one line on: more presses than lines means a press was swallowed.
 */
async function advance(max = 8) {
  for (let i = 0; i < max; i++) {
    const u = await ui();
    if (!u.say) return u;
    await sleep(200); // read it, as a person would
    await page.keyboard.press("Space");
    await sleep(200);
    assert.notEqual((await ui()).say, u.say, `Space moved on from "${u.say.slice(0, 40)}"`);
  }
  throw new Error("words never ended");
}
/** Read every line on screen, pressing Space after each, and give back all of it as one string. */
async function hearAll(max = 10) {
  let heard = "";
  for (let i = 0; i < max; i++) {
    const u = await ui();
    if (!u.say) break;
    heard += u.say + " ";
    await sleep(200);
    await page.keyboard.press("Space");
    await sleep(220);
  }
  return heard;
}
async function use(expectPrompt) {
  await sleep(120);
  const u = await ui();
  if (expectPrompt) assert.match(u.prompt, expectPrompt, `prompt was "${u.prompt}"`);
  await page.keyboard.press("e");
  await sleep(200);
}
async function closeCard(expectTitle) {
  await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card"), null, { timeout: 5000 });
  const u = await ui();
  if (expectTitle) assert.match(u.card, expectTitle, `card was "${u.card}"`);
  await sleep(500);
  return u;
}
const toClient = (p) => page.evaluate(([x, y]) => {
  const r = window.__toy.world.game.canvas.getBoundingClientRect();
  return [r.left + (x / 640) * r.width, r.top + (y / 360) * r.height];
}, p);
const mend = () => page.evaluate(() => {
  const v = window.__toy.overlay.view;
  if (!v?.st?.slots) return { slots: [], parts: [] }; // the last part seated and the view closed
  return {
    slots: v.st.slots.map((s) => ({ ...s, pos: v.slotPos(s.id) })),
    parts: v.st.parts.map((p) => ({ ...p, pos: { ...v.pos.get(p.id) } })),
  };
});
async function drag(from, to) {
  const [a, b] = [await toClient(from), await toClient(to)];
  await page.mouse.move(a[0], a[1]);
  await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 });
  await page.mouse.move(b[0], b[1], { steps: 4 });
  await sleep(40);
  await page.mouse.up();
  await sleep(160);
}
/** Solve a Mend interaction with the mouse: pull out anything cracked, turn each part by clicking it, drag it home. */
async function solveMendMouse(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(350);
  await shot(`mend_${name}`);
  let m = await mend();
  for (const sl of m.slots.filter((s) => s.state === "broken")) await drag([sl.pos.x, sl.pos.y], [sl.pos.x + 70, sl.pos.y + 60]);
  // one deliberately wrong try first: it must cost nothing
  m = await mend();
  const wrong = m.parts.find((p) => m.slots.some((s) => s.shape !== p.shape && s.state === "empty"));
  if (wrong) {
    const sl = m.slots.find((s) => s.shape !== wrong.shape && s.state === "empty");
    await drag([wrong.pos.x, wrong.pos.y], [sl.pos.x, sl.pos.y]);
    assert.ok((await mend()).parts.find((p) => p.id === wrong.id).placed === false, "a wrong part must not seat");
    await sleep(500);
  }
  for (let guard = 0; guard < 24; guard++) {
    m = await mend();
    const part = m.parts.find((p) => !p.placed);
    if (!part) break;
    const slot = m.slots.find((s) => s.shape === part.shape && s.state === "empty");
    await drag([part.pos.x, part.pos.y], [slot.pos.x, slot.pos.y]);
    const after = (await page.evaluate(() => window.__toy.overlay.active)) ? await mend() : null;
    const still = after?.parts.find((p) => p.id === part.id);
    if (still && !still.placed) {
      await sleep(450); // let it glide home, then click it once to turn it
      const again = (await mend()).parts.find((p) => p.id === part.id);
      if (!again) break;
      const c = await toClient([again.pos.x, again.pos.y]);
      await page.mouse.click(c[0], c[1]);
      await sleep(120);
    }
  }
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(200);
}
/** Solve a Mend interaction with the keyboard only. */
async function solveMendKeys() {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(300);
  for (let guard = 0; guard < 60; guard++) {
    // the view goes away a moment before the overlay says it is done, so read both at once
    const v = await page.evaluate(() => { const o = window.__toy.overlay, v = o.view; return o.active && v?.st ? { mode: v.mode, placed: v.st.parts.filter((p) => p.placed).length, broken: v.st.slots.filter((s) => s.state === "broken").length } : null; });
    if (!v) break;
    if (v.mode === "pick") { await page.keyboard.press("e"); await sleep(90); continue; }
    await page.keyboard.press("e");
    await sleep(110);
    const now = await page.evaluate(() => window.__toy.overlay.active && window.__toy.overlay.view?.st ? window.__toy.overlay.view.st.parts.filter((p) => p.placed).length : 99);
    if (now === v.placed) {
      // did not seat: try turning, and after four turns try the next slot
      await page.keyboard.press("r");
      await sleep(70);
      if (guard % 5 === 4) { await page.keyboard.press("ArrowRight"); await sleep(70); }
    }
  }
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
  await sleep(200);
}
const tune = () => page.evaluate(() => {
  const v = window.__toy.overlay.view;
  if (!v) return null; // the last note locked and the view closed while we looked
  const lg = (f) => Math.log(f / v.def.low) / Math.log(v.def.high / v.def.low);
  return { band: v.st.band, freq: v.st.freq, target: v.def.bands[Math.min(v.st.band, v.def.bands.length - 1)].target, x: v.track.x + lg(v.st.freq) * v.track.w,
    tx: v.track.x + lg(v.def.bands[Math.min(v.st.band, v.def.bands.length - 1)].target) * v.track.w, y: v.track.y, bands: v.def.bands.length, locked: [...v.st.locked] };
});
/** Solve a Tune interaction by dragging the slider with the mouse, the way a player would: overshoot, then settle. */
async function solveTuneMouse(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(400);
  await shot(`tune_${name}`);
  for (let guard = 0; guard < 6; guard++) {
    if (!(await page.evaluate(() => window.__toy.overlay.active))) break;
    const t = await tune();
    if (!t || t.locked.every(Boolean)) break;
    const a = await toClient([t.x, t.y]), over = await toClient([t.tx + 22, t.y]), b = await toClient([t.tx, t.y]);
    await page.mouse.move(a[0], a[1]);
    await page.mouse.down();
    await page.mouse.move(over[0], over[1], { steps: 8 });
    await sleep(250);
    assert.equal((await tune())?.band, t.band, "an off note must not lock");
    await page.mouse.move(b[0], b[1], { steps: 5 });
    await sleep(1250);
    if (guard === 0) await shot(`tune_${name}_held`);
    await page.mouse.up();
    await sleep(250);
  }
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
  await sleep(200);
}
/** Solve a Tune interaction by holding the arrow keys. */
async function solveTuneKeys() {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(300);
  for (let guard = 0; guard < 400; guard++) {
    if (!(await page.evaluate(() => window.__toy.overlay.active))) break;
    const t = await tune();
    if (!t) break;
    const off = 1200 * Math.log2(t.freq / t.target);
    if (Math.abs(off) < 10) { await sleep(120); continue; }
    const key = off < 0 ? "ArrowRight" : "ArrowLeft";
    if (Math.abs(off) > 90) { await page.keyboard.down(key); await sleep(Math.min(700, 230 + Math.abs(off) * 1.6)); await page.keyboard.up(key); }
    else { await page.keyboard.press(key); }
    await sleep(60);
  }
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
  await sleep(200);
}

/** A question from someone, with answers under it. Arrows move, Space picks. It cannot be closed without answering. */
async function answer(index, expect) {
  await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.ask"), null, { timeout: 5000 });
  const labels = await page.$$eval(".card.ask .opt", (els) => els.map((e) => e.textContent));
  if (expect) assert.match(labels[index], expect, `answers were ${labels.join(" | ")}`);
  await page.keyboard.press("Escape");
  await sleep(350);
  assert.ok(await page.isVisible(".card.ask"), "a question stays up until it is answered");
  for (let i = 0; i < index; i++) { await page.keyboard.press("ArrowRight"); await sleep(80); }
  await page.keyboard.press("Space");
  await sleep(250);
  assert.ok(!(await page.isVisible(".card.ask")), "an answer closes the question");
  return labels;
}
const work = () => page.evaluate(() => window.__toy.overlay.view?.progress ?? null);
/** Grind with the keyboard: choke the stones once on purpose, then hold and ease Space to keep the flow in the band. */
async function solveGrindKeys(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(350);
  await shot(`grind_${name}`);
  await page.keyboard.down("Space");
  await page.waitForFunction(() => window.__toy.overlay.view?.progress.chokes >= 1, null, { timeout: 9000 });
  await page.keyboard.up("Space");
  const atChoke = (await work()).filled;
  await shot(`grind_${name}_choked`);
  assert.match(await page.textContent(".chrome-status"), /Choked/);
  await sleep(1400);
  let holding = false;
  for (let guard = 0; guard < 1200; guard++) {
    const g = await work();
    if (!g || g.filled >= 1) break;
    assert.ok(g.filled >= atChoke - 1e-6, "choking the stones loses nothing");
    const want = g.flow < (g.band[0] + g.band[1]) / 2;
    if (want !== holding) { holding = want; if (want) await page.keyboard.down("Space"); else await page.keyboard.up("Space"); }
    if (guard === 90) await shot(`grind_${name}_good`);
    await sleep(30);
  }
  await page.keyboard.up("Space");
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
  await sleep(200);
}
/** Call with the keyboard: follow the wandering note by holding and tapping the arrows, never lurching. */
async function solveCallKeys(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(400);
  await shot(`call_${name}`);
  let dir = 0, mid = false;
  const setDir = async (d) => {
    if (d === dir) return;
    if (dir === 1) await page.keyboard.up("ArrowRight");
    if (dir === -1) await page.keyboard.up("ArrowLeft");
    dir = d;
    if (d === 1) await page.keyboard.down("ArrowRight");
    if (d === -1) await page.keyboard.down("ArrowLeft");
  };
  for (let guard = 0; guard < 3000; guard++) {
    const c = await work();
    if (!c || c.progress >= 1) break;
    const gap = c.wantedX - c.trackX;
    await setDir(gap > 6 ? 1 : gap < -6 ? -1 : 0);
    if (!mid && c.progress > 0.55) { mid = true; await shot(`call_${name}_coming`); }
    await sleep(30);
  }
  await setDir(0);
  await sleep(600);
  await shot(`call_${name}_eating`);
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 8000 });
  await sleep(200);
}

/** Brew at the remedy bench with keys only: crush to a paste, scrape, pour to the marks, low heat, off at gold. */
async function solveBrewKeys(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(300);
  const pr = () => page.evaluate(() => window.__toy.overlay.view?.progress ?? null);
  let p = await pr();
  // too soon to scrape: the game says so and nothing is lost
  await page.keyboard.press("q");
  await sleep(150);
  assert.equal((await pr()).stage, "crush");
  for (let i = 0; i < p.crush[0] + 1; i++) { await page.keyboard.press("Space"); await sleep(120); }
  await shot(`brew_${name}_paste`);
  await page.keyboard.press("q");
  await sleep(250);
  assert.equal((await pr()).stage, "pour");
  // pour in short holds so the browser cannot overshoot, then tip back if it did
  for (let i = 0; i < 60; i++) {
    p = await pr();
    if (p.stage !== "pour") break;
    if (p.level > p.pour[1]) { await page.keyboard.press("q"); await sleep(120); continue; }
    if (p.level >= p.pour[0]) { await page.keyboard.down("Space"); await sleep(16); await page.keyboard.up("Space"); await sleep(200); continue; }
    await page.keyboard.down("Space"); await sleep(140); await page.keyboard.up("Space"); await sleep(60);
  }
  p = await pr();
  assert.equal(p.stage, "heat", "the measure went in");
  await shot(`brew_${name}_heat`);
  // low heat: slow and forgiving
  for (let i = 0; i < 400; i++) { p = await pr(); if (p.colour >= (p.window[0] + p.window[1]) / 2) break; await sleep(40); }
  await shot(`brew_${name}_gold`);
  await page.keyboard.press("Space");
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
  await sleep(200);
}
process.on("uncaughtException", async (e) => {
  console.error("FAILED:", e.message);
  try {
    await page.screenshot({ path: `${out}FAIL.png` });
    console.error("ui:", JSON.stringify(await ui()), "state:", JSON.stringify(await st()), "errors:", errors);
  } catch {}
  process.exit(1);
});
process.on("unhandledRejection", (e) => { throw e; });

// =====================================================================================================
console.log("1. title and start");
await page.goto(URL_);
await page.waitForFunction(() => !!window.__toy && !!document.querySelector(".card.title"), null, { timeout: 20000 });
await sleep(400);
await shot("title");
await page.keyboard.press("Enter");
await sleep(700);
assert.match((await ui()).lead, /Somebody in the yard/);
assert.ok(await has("seen.yard"), "standing in the yard counts as seeing it");
await shot("start");

console.log("2. meet Hesper: a face, a question and an answer that is remembered");
assert.deepEqual([await pic("obj.yard.oven"), await pic("obj.yard.pump"), await pic("obj.yard.chime")], ["oven", "pump", "chime"], "the yard is drawn from the art table");
await goTo("obj.yard.hesper");
await use(/Talk/);
await shot("hesper_intro");
assert.ok(await page.isVisible(".say .face"), "whoever is talking has a face");
await advance();
await shot("hesper_question");
await answer(1, /opinions/);
await advance();
assert.ok((await has("q.fetch.started")) && (await has("voice.dry")));
assert.match((await ui()).lead, /lantern back from the old mill/);

console.log("3. first visit to the mill: the lantern, and a thief");
let s;
await path([8.5, 22.6], [8.5, 13]);
await sleep(500);
await shot("mill_first_visit");
assert.ok(await has("seen.mill"));
assert.deepEqual([await pic("obj.mill.wheel"), await pic("obj.mill.crate"), await pic("obj.mill.door")], ["wheel", "crate@lantern", null], "a still wheel, a lantern on the crate and a shut door");
await goTo("obj.mill.door");
await use(/Look.*Mill door/);
assert.match(await saidText(), /Barred/);
await advance();
await goTo("obj.mill.crack");
await use(/Look.*Gap in the wall/);
assert.match(await saidText(), /one loaf wide/);
await advance();
await goTo("obj.mill.crate");
await use(/Take.*Lantern/);
assert.ok(await page.evaluate(() => !!window.__toy.world.cameo), "the thief is seen, not only described");
await sleep(420);
await shot("thief");
assert.match(await saidText(), /pulls the lens clean off/);
await advance();
assert.equal((await st()).items["item.lantern_damaged"], 1);
assert.equal(await pic("obj.mill.crate"), "crate", "the crate is bare once the lantern is taken");
await sleep(700);
await goTo("obj.mill.crack");
await use(/Look.*Gap in the wall/);
assert.match(await saidText(), /gloating/);
await shot("gap_with_eyes");
await advance();
await goTo("obj.mill.lever");
await use(/Look.*Sluice lever/);
assert.match(await saidText(), /seized/i);
await advance();
await goTo("obj.mill.wheel");
await use(/Look.*Waterwheel/);
assert.match(await saidText(), /has not turned in years/);
await advance();
await goTo("obj.mill.scrap");
await use(/Take.*Scrap heap/);
await advance();
assert.deepEqual([(await st()).items["item.cog"], (await st()).items["item.pin"]], [1, 1]);
assert.equal(await pic("obj.mill.scrap"), "scrap@taken");
// the mill is shut: walking at the door must not get the player inside
await goTo("obj.mill.door");
assert.equal(await page.evaluate(() => window.__toy.kit.routeOut("exit.mill_door")), null, "a barred door is no way in");
await page.keyboard.down("ArrowUp"); await sleep(700); await page.keyboard.up("ArrowUp");
s = await st();
assert.ok(s.zone === ROAD && s.y > 10 * T, "the barred door must stop the player");

console.log("4. back to Hesper: learn Mend and hear the offer");
await goTo("obj.yard.hesper");
await use(/Talk/);
await advance();
await solveMendMouse("lantern");
await sleep(300);
await advance();
await closeCard(/New Art: Artifice/);
await shot("unlock_artifice");
// a card that must be read does not vanish on a stray click outside it
await page.mouse.click(60, 420);
await sleep(250);
assert.ok(await page.isVisible(".card.unlock"), "a click outside leaves the unlock card up");
await page.keyboard.press("e");
await sleep(900);
s = await st();
assert.ok(s.caps.includes("cap.mend") && s.items["item.lantern"] === 1 && !s.items["item.lantern_damaged"]);
await shot("yard_with_workings_sense");
assert.match((await ui()).lead, /mill is yours if the wheel turns/);

console.log("5. Mend answers in the yard: the pump, with the keyboard only");
await goTo("obj.yard.pump");
await use(/Mend.*Yard pump/);
await solveMendKeys();
await advance();
assert.ok(await has("yard.pump.mended"));

console.log("6. Mend answers at the mill: the sluice, the wheel and the way in");
await path([8.5, 22.6], [8.5, 13]);
await sleep(400);
await shot("mill_second_visit_workings");
await goTo("obj.mill.lever");
await use(/Mend.*Sluice lever/);
await solveMendMouse("lever");
await sleep(900);
await shot("sluice_opening");
await advance();
await sleep(1800);
await shot("wheel_turning");
s = await st();
assert.ok(s.flags.includes("mill.sluice.mended") && !s.items["item.cog"] && !s.items["item.pin"]);
assert.match((await ui()).lead, /See what it can do/);
// the art moves: the race has filled along its whole length, the wheel is going round and the door stands open
assert.equal(await pic("obj.mill.lever"), "lever@mended");
assert.ok(await page.evaluate(() => { const w = window.__toy.world; return w.raceTiles.length > 10 && w.raceShown === w.raceTiles.length; }), "water has run the length of the race");
const turnA = await pic("obj.mill.wheel");
await sleep(350);
const turnB = await pic("obj.mill.wheel");
assert.ok(/^wheel@turning#\d+$/.test(turnA) && /^wheel@turning#\d+$/.test(turnB) && turnA !== turnB, `the wheel turns: ${turnA} then ${turnB}`);
await sleep(600);
assert.equal(await pic("obj.mill.door"), "mill_door@open");
// the door is a way in now: walk at it and you are inside
await leave("exit.mill_door", INSIDE);
assert.ok(await has("seen.mill_inside"));
s = await st();
assert.ok(Math.abs(s.x - 5 * T) < 2 && Math.abs(s.y - 6.5 * T) < 2, "arriving puts the player just inside the door");
await shot("mill_inside");
assert.deepEqual([await pic("obj.mill.stone"), await pic("obj.mill.sack"), await pic("obj.mill.hatch"), await pic("obj.mill.bench")], ["millstone", "sack", "hatch", "mybench"]);

console.log("7. something new to do: grind");
await goTo("obj.mill.stone");
await use(/Grind.*Millstone/);
assert.match(await saidText(), /hopper is empty/, "no grain: the game says so plainly");
await advance();
await goTo("obj.mill.sack");
await use(/Take.*Old sack/);
await advance();
assert.equal((await st()).items["item.grain"], 1);
assert.equal(await pic("obj.mill.sack"), "sack@taken");
await goTo("obj.mill.stone");
await use(/Grind.*Millstone/);
await solveGrindKeys("flour");
assert.match(await saidText(), /Flour/);
await advance();
s = await st();
assert.ok(s.items["item.flour"] === 1 && !s.items["item.grain"] && s.flags.includes("mill.flour.made"));
assert.match((await ui()).lead, /bake with that flour/);

console.log("8. a payoff you can eat: Hesper bakes, once her oven shuts");
// out again: walking at the doorway from inside puts the player on the doorstep, facing the yard
await leave("exit.out", ROAD);
s = await st();
assert.ok(Math.abs(s.x - 8.5 * T) < 2 && Math.abs(s.y - 10.5 * T) < 2, "leaving puts the player on the doorstep");
await goTo("obj.yard.hesper");
await use(/Talk/);
await saidText();
assert.match(await hearAll(), /Odile/, "she says who built the oven and where its maker kept her pins");
assert.ok(await has("oven.tin.told"));
assert.ok(!(await st()).items["item.bread"]);
assert.equal(await pic("obj.yard.oven"), "oven", "the oven stands cold with its door off");
// the oven cannot be mended yet: its hinge pin is gone, and the game says so plainly
await goTo("obj.yard.oven");
await use(/Mend.*Bread oven/);
assert.match(await saidText(), /hinge pin is not broken/);
await advance();
assert.equal((await ui()).puzzle, false, "no Mend screen without the pin");
// Odile's tin, up on the beam in the mill, only shows once Hesper has said to look up
await leave("exit.mill_door", INSIDE);
await sleep(300);
await shot("odile_tin");
await goTo("obj.mill.tin");
await use(/Take.*Odile's tin/);
await advance();
assert.equal((await st()).items["item.hingepin"], 1);
assert.equal(await pic("obj.mill.tin"), "tin@taken");
await leave("exit.out", ROAD);
await goTo("obj.yard.oven");
await use(/Mend.*Bread oven/);
await solveMendMouse("oven");
await advance();
assert.ok(await has("yard.oven.mended"));
assert.equal(await pic("obj.yard.oven"), "oven@mended", "mended, the oven is shut");
await goTo("obj.yard.hesper");
await use(/Talk/);
await advance();
s = await st();
assert.ok(s.items["item.bread"] === 2 && !s.items["item.flour"] && s.flags.includes("bread.baked"));
await sleep(600);
await shot("bread_baked");
assert.equal(await pic("obj.yard.oven"), "oven@lit", "baking, the oven is lit");
assert.match((await ui()).lead, /stranger in the yard is hungry/);

console.log("9. Tam teaches Tune for a loaf");
await goTo("obj.yard.tam");
await use(/Talk/);
await shot("tam");
await advance();
await solveTuneMouse("lantern");
await advance();
await closeCard(/New Art: Resonance/);
await shot("unlock_resonance");
await page.keyboard.press("e");
await sleep(900);
s = await st();
assert.ok(s.caps.includes("cap.tune") && s.items["item.bread"] === 1, "one loaf paid, one kept");
await shot("yard_with_tone_sense");

console.log("10. Tune answers in the yard: the door chime, with the keyboard only");
await goTo("obj.yard.chime");
await shot("chime_on_the_waylodge");
await use(/Tune.*Door chime/);
await solveTuneKeys();
await advance();
assert.ok(await has("yard.chime.tuned"));

console.log("11. Tune answers at the mill: the stone opens the floor");
await goTo("obj.mill.door");
await sleep(500);
await shot("mill_third_visit_tone");
// what hums inside can be heard through the door: the teal Sense marks the door until the stone is in tune
assert.ok(await page.evaluate(() => { const { session } = window.__toy; const o = session.pack.objects.get("obj.mill.door"); return o.affords.some((a) => a.tag === "aff.echoing"); }));
await leave("exit.mill_door", INSIDE);
await goTo("obj.mill.stone");
await sleep(300);
await use(/Tune.*Millstone/);
await solveTuneMouse("stone");
await sleep(500);
await shot("hatch_opening");
await advance();
assert.ok(await has("mill.stone.tuned"));
assert.equal(await pic("obj.mill.hatch"), "hatch@open");
await goTo("obj.mill.hatch");
await use(/Climb down/);
await sleep(900);
s = await st();
assert.equal(s.zone, CELLAR);
assert.ok(s.flags.includes("seen.cellar"));
await shot("cellar");

console.log("12. somebody to care about: bread, a hum and a thrum");
await path([8.5, 3.2]);
await page.keyboard.press("ArrowUp");
await use(/Leave bread.*Gap in the wall/);
assert.match(await saidText(), /two eyes get very large/);
await sleep(900);
await shot("bread_left");
await advance();
s = await st();
assert.ok(s.flags.includes("cellar.bread.left") && !s.items["item.bread"]);
assert.ok(s.y > 4.5 * T, "the player backs away from the loaf, as the words say");
await use(/Hum to it.*Gap in the wall/);
await solveCallKeys("thrum");
assert.match(await saidText(), /sits on your boot/);
await advance();
await closeCard(/A friend: the thrum/);
await shot("unlock_friend");
assert.ok(await page.isVisible(".unlock-picture"), "the card shows who it is");
await page.keyboard.press("e");
await sleep(900);
s = await st();
assert.ok(s.caps.includes("cap.fetch") && s.flags.includes("thrum.friend"));
assert.ok(await page.evaluate(() => window.__toy.world.comp.placed), "it follows the player from now on");
assert.match((await ui()).lead, /friend knows where the lens is/);
await shot("burrows_sense");

console.log("13. it follows, and it fetches");
await path([5.5, 5.0], [8.5, 4.2], [8.5, 3.2]);
await page.keyboard.press("ArrowUp");
await sleep(900);
await shot("friend_waits_at_gap");
await use(/Send the thrum in.*Gap in the wall/);
await sleep(700);
await shot("friend_in_gap");
assert.match(await saidText(8000), /^The thrum dives in/);
await advance();
s = await st();
assert.ok(s.items["item.lens"] === 1 && s.flags.includes("lens.fetched"));
assert.match((await ui()).lead, /thrum is limping/, "the cut paw is the next thing to care about");

console.log("14. panels and a hint");
await page.keyboard.press("k");
await sleep(250);
await shot("arts_panel");
await page.keyboard.press("j");
await sleep(250);
await shot("discoveries_panel");
await page.keyboard.press("b");
await sleep(250);
await shot("bag");
await page.keyboard.press("Escape");
await sleep(150);
await page.keyboard.press("Escape");
await sleep(250);
await page.click("text=Give me a hint");
await sleep(150);
await shot("menu_hint");
assert.equal((await st()).hints, 1);
await page.keyboard.press("Escape");
await sleep(200);
assert.equal((await ui()).modal, false);

console.log("15. Hesper names it, and gets her ring back");
await path([3.5, 2.6], [2.6, 2.6]);
await use(/Climb up/);
await sleep(900);
assert.equal((await st()).zone, INSIDE, "the ladder comes up inside the mill");
assert.ok(await page.evaluate(() => window.__toy.world.comp.placed), "the friend comes up the ladder too");
await leave("exit.out", ROAD);
await sleep(500);
assert.ok(await page.evaluate(() => window.__toy.world.comp.placed), "and follows out of the door");
await goTo("obj.yard.hesper");
await use(/Talk/);
await advance();
await answer(2, /Wages/);
assert.match(await saidText(), /Wages\. Because it is owed some/);
await advance();
assert.ok((await has("thrum.named")) && (await has("thrum.name.wages")));

console.log("15b. M0: a cut paw, a herb, the Waylodge workroom and a salve brewed by hand");
assert.match((await ui()).lead, /Wages is limping/);
// the drain is closed to a limping thrum, and the game says why
await goTo("obj.yard.drain");
await use(/Send Wages in.*Yard drain/);
assert.match(await saidText(), /Not on that paw/);
await advance();
await goTo("obj.yard.hesper");
await use(/Talk/);
assert.match(await hearAll(), /Greywort grows by the stream/);
assert.ok(await has("waylodge.open"));
await closeCard(/New Art: Apothecary/); // Hesper teaches the bench as she opens the workroom
await shot("unlock_apothecary");
await page.keyboard.press("e");
await sleep(900);
await sleep(2500); // a door takes a moment to swing open
assert.equal(await pic("obj.yard.lodge_door"), "lodge_door@open");
await goTo("obj.yard.greywort");
await use(/Take.*Greywort/);
await advance();
assert.equal((await st()).items["item.greywort"], 1);
assert.equal(await pic("obj.yard.greywort"), "greywort@taken");
await goTo("obj.yard.lodge_door");
await leave("exit.waylodge_door", "alderreach.waylodge");
await shot("waylodge_workroom");
await goTo("obj.lodge.card");
await use(/Look.*Recipe card/);
assert.match(await saidText(), /GOLD, NOT BROWN/);
await advance();
await goTo("obj.lodge.bench");
await use(/Brew.*Old remedy bench/);
await solveBrewKeys("salve");
assert.match(await saidText(), /greywort salve/);
await advance();
s = await st();
assert.ok(s.items["item.salve"] === 1 && !s.items["item.greywort"] && s.flags.includes("salve.made") && s.flags.includes("salve.fine"), "a careful brew is a fine one");
await leave("exit.out", ROAD);
// dress the paw from the Bag
await page.keyboard.press("b");
await sleep(300);
await shot("bag_with_salve");
await page.click("text=Dress Wages's paw");
assert.match(await saidText(), /looks at you as if this was its idea/);
await advance();
assert.ok(await has("thrum.paw.healed"));
assert.match((await ui()).lead, /workbench in your mill/, "with the paw dressed, the lens is next");
await goTo("obj.yard.drain");
await sleep(700);
await shot("friend_at_drain");
await use(/Send Wages in.*Yard drain/);
assert.match(await saidText(8000), /^Wages goes down the drain/, "the chosen name is used everywhere");
await advance();
assert.equal((await st()).items["item.ring"], 1);
await goTo("obj.yard.hesper");
await use(/Talk/);
assert.match(await saidText(), /smell the drain/);
await advance();
s = await st();
assert.ok(s.flags.includes("hesper.ring.given") && !s.items["item.ring"]);
await goTo("obj.mill.crack");
await sleep(600);
await shot("friend_at_the_mill_gap");
await use(/Send Wages in.*Gap in the wall/);
assert.match(await saidText(8000), /dead moth/);
await advance();
assert.ok(await has("moth.fetched"));

console.log("16. the lens, fitted at a bench of your own");
await leave("exit.mill_door", INSIDE);
await goTo("obj.mill.bench");
await use(/Fit the lens.*Workbench/);
await solveMendMouse("lens");
await advance();
await closeCard(/Reveal/);
await shot("unlock_reveal");
await page.keyboard.press("e");
await sleep(800);
s = await st();
assert.ok(s.caps.includes("cap.reveal") && s.items["item.lantern_lensed"] === 1 && !s.items["item.lens"] && !s.items["item.lantern"]);
assert.match((await ui()).lead, /wall in your cellar that is far too clean/);
assert.equal(await pic("obj.mill.bench"), "mybench@used");

console.log("17. Reveal answers in three places");
await leave("exit.out", ROAD);
await goTo("obj.mill.mark");
await sleep(400);
await shot("mark_glows");
await use(/Reveal.*Scratches/);
assert.match(await saidText(), /FEED THE THRUM.*THE REST IS BELOW THE STONES/, "the first mark says where the rest is");
await advance();
assert.ok(await has("mill.mark.read"));
assert.equal(await pic("obj.mill.mark"), "mark@read");
await goTo("obj.yard.bench");
await use(/Reveal.*Hesper's bench/);
assert.match(await saidText(), /PEOPLE WHO OWE ME/);
await advance();
assert.ok(await has("bench.mark.read"));
assert.equal(await pic("obj.yard.bench"), "bench@read");
await goTo("obj.mill.door");
await leave("exit.mill_door", INSIDE);
await goTo("obj.mill.hatch");
await sleep(500);
// the mark she cannot see from up here still shows: violet leaks up through the hatch
assert.deepEqual(await page.evaluate(() => { const { session } = window.__toy; const o = session.pack.objects.get("obj.mill.hatch"); return o.affords.filter((a) => a.tag === "aff.marked_below" && (a.when ?? []).every((c) => !("notFlag" in c) || !session.state.flags.has(c.notFlag))).length; }), 1);
await shot("hatch_glows_violet");
await use(/Climb down/);
await sleep(900);
await path([5.5, 2.6]);
await page.keyboard.press("ArrowUp");
await sleep(300);
await shot("cellar_wall_glows");
await use(/Reveal.*Bare wall/);
assert.match(await saidText(), /BELONGS TO WHOEVER KEEPS IT TURNING/);
await advance();
assert.ok(await has("cellar.deed.read"));
assert.equal(await pic("obj.cellar.wall"), "bare@read");
assert.match((await ui()).lead, /Hesper should hear/);
await path([3.5, 2.6], [2.6, 2.6]);
await use(/Climb up/);
await sleep(900);

console.log("18. the deed, a name for the workshop and the end");
await leave("exit.out", ROAD);
await goTo("obj.yard.hesper");
await use(/Talk/);
await saidText();
assert.match(await hearAll(), /what kind of opinions/i, "she remembers the first thing the player said to her");
await shot("deed_question");
await answer(1, /Unbound Works/);
assert.match(await saidText(), /Unbound Works\. The guild will hate every letter/);
await advance();
await closeCard(/whole toy/);
assert.ok((await st()).ended);
await shot("end_card");
const pick = (q, a) => page.locator(".card.end .question").nth(q).locator(".opt").nth(a).click();
await pick(0, 0); await pick(1, 1); await pick(2, 0); await pick(3, 1); await pick(4, 1); await pick(5, 0);
await page.locator(".card.end textarea").first().fill("test note");
await page.click("text=Copy my answers and play log");
await sleep(300);
await shot("end_card_copied");
const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => document.querySelector(".end textarea[readonly]")?.value ?? ""));
assert.match(copied, /UNBOUND ARTS PLAY LOG \| build 0\.\d+\.\d/);
assert.match(copied, /First use of art\.artifice: after \d+ s on obj\.yard\.pump \| used on 4 things in all/);
assert.match(copied, /First use of art\.resonance: after \d+ s on obj\.yard\.chime \| used on 3 things in all/);
assert.match(copied, /First use of cap\.fetch: after \d+ s on obj\.cellar\.gap \| used on 3 things in all/);
assert.match(copied, /First use of cap\.reveal: after \d+ s on obj\.mill\.mark \| used on 3 things in all/);
assert.match(copied, /Hands on pz\.grind\.flour: \d+ s/);
assert.match(copied, /Hands on pz\.call\.thrum: \d+ s/);
assert.match(copied, /Answers picked in talk: hesper\.intro 2, hesper\.name 3, hesper\.deed\.dry 2/);
assert.match(copied, /q1: Yes\nq2: Mostly\nq3: Never\nq4: Mostly\nq5: Mostly\nq6: Never\nq7: test note/);
await page.click("text=Keep wandering");
await sleep(300);
s = await st();
assert.equal(s.discovered.length, 30, "all thirty discoveries found: " + s.discovered.join(","));
// the Arts' trees grew from what was done: four things mended, a creature hummed out, a lens fitted, a fine salve
const nodes = await page.evaluate(() => [...window.__toy.session.state.nodes].sort());
for (const n of ["node.artifice.quick", "node.artifice.fit", "node.resonance.answer", "node.apothecary.remedy"]) assert.ok(nodes.includes(n), `${n} learned: ${nodes.join(",")}`);
await page.keyboard.press("k");
await sleep(300);
await shot("arts_trees");
const panel = await page.evaluate(() => document.querySelector(".card.panel")?.textContent ?? "");
assert.match(panel, /Quick hands/);
assert.match(panel, /Apothecary/);
await page.keyboard.press("Escape");
await sleep(200);
assert.equal(new Set(s.discovered).size, s.discovered.length);
// the mill story is done, and the lead points on into M1: the hedge keeper in Thornwick Wood
assert.match((await ui()).lead, /hedge keeper from Thornwick Wood/);

console.log("19. the mill wears the name the player chose");
await goTo("obj.mill.sign");
await sleep(600);
await shot("sign");
assert.equal(await pic("obj.mill.sign"), "sign");
await use(/Look.*Unbound Works/);
assert.match(await saidText(), /the paint still tacky: Unbound Works/);
await advance();

console.log("20. talk to both people after the end");
await goTo("obj.yard.hesper");
await use(/Talk/);
await shot("hesper_after");
await advance();
await goTo("obj.yard.tam");
await use(/Talk/);
assert.match(await saidText(), /^Unbound Works\. Good name/);
await advance();

console.log("21. save, reload and continue");
const before = await st();
await sleep(700);
await page.reload();
await page.waitForFunction(() => !!window.__toy && !!document.querySelector(".card.title"), null, { timeout: 20000 });
await sleep(300);
assert.ok(await page.isVisible("text=Continue"));
// New game with a save on the device asks first, and one click alone changes nothing
await page.click('button:text-is("New game")');
await sleep(200);
assert.ok(await page.isVisible("text=Really start over"), "a new game over a save has to be asked for twice");
assert.ok(await page.evaluate(() => document.querySelector("#ui").classList.contains("at-title")), "still on the title screen");
await shot("title_with_continue");
await page.keyboard.press("Enter");
await sleep(900);
const after = await st();
const norm = (v) => (Array.isArray(v) ? [...v].sort() : v);
for (const k of ["zone", "flags", "items", "caps", "arts", "ended"]) assert.deepEqual(norm(after[k]), norm(before[k]), `${k} changed across a reload`);
assert.deepEqual(after.discovered, before.discovered, "discoveries keep the order they were found in");
assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 2, "the player comes back where they stood");
assert.ok(await page.evaluate(() => window.__toy.world.comp.placed), "the friend is still there after a reload");
await shot("after_reload");
assert.equal(await page.evaluate(() => document.querySelectorAll(".toast").length), 0, "loading must not replay discoveries");

console.log("22. start over wipes the save");
await page.keyboard.press("Escape");
await sleep(200);
await page.click("text=Start over");
await page.click("text=Yes, start over");
await sleep(500);
s = await st();
assert.deepEqual([s.flags.filter((f) => f !== "seen.yard"), Object.keys(s.items), s.discovered], [[], [], []]);
assert.ok(!(await page.evaluate(() => window.__toy.world.comp.placed)), "a new game has no friend yet");

console.log("errors:", errors);
assert.deepEqual(errors, []);
console.log("PLAYTHROUGH PASSED with", shotN, "screenshots");
await browser.close();
