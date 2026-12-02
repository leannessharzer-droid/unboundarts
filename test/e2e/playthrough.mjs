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
async function saidText() {
  await page.waitForFunction(() => !!document.querySelector(".say:not([hidden]) p")?.textContent, null, { timeout: 3000 });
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
  let last = null, stuck = 0;
  for (;;) {
    const s = await st();
    const dx = X - s.x, dy = Y - s.y;
    if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) break;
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
const path = async (...pts) => { for (const [x, y] of pts) await walkTo(x, y); };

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
    if (!(await page.evaluate(() => window.__toy.overlay.active))) break;
    const v = await page.evaluate(() => { const v = window.__toy.overlay.view; return { mode: v.mode, placed: v.st.parts.filter((p) => p.placed).length, broken: v.st.slots.filter((s) => s.state === "broken").length }; });
    if (v.mode === "pick") { await page.keyboard.press("e"); await sleep(90); continue; }
    await page.keyboard.press("e");
    await sleep(110);
    const now = await page.evaluate(() => window.__toy.overlay.active ? window.__toy.overlay.view.st.parts.filter((p) => p.placed).length : 99);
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

console.log("2. meet Hesper");
await walkTo(12.5, 22.6);
await page.keyboard.press("ArrowUp");
await use(/Talk/);
await shot("hesper_intro");
await advance();
assert.ok(await has("q.fetch.started"));
assert.match((await ui()).lead, /lantern back from the old mill/);

console.log("3. first visit to the mill: plain layer");
await path([8.5, 22.6], [8.5, 13]);
await sleep(500);
await shot("mill_first_visit");
assert.ok(await has("seen.mill"));
await walkTo(8.5, 11.5);
await page.keyboard.press("ArrowUp");
await use(/Look.*Mill door/);
assert.match(await saidText(), /barred|shut|bar/i);
await advance();
await path([8.5, 12.5], [7.5, 12.5]);
await page.keyboard.press("ArrowUp");
await use(/Take.*Lantern/);
await shot("take_lantern");
await advance();
assert.equal((await st()).items["item.lantern_damaged"], 1);
await path([10.5, 12.5], [10.5, 11.5]);
await page.keyboard.press("ArrowUp");
await use(/Look.*Sluice lever/);
assert.match(await saidText(), /seized/i);
await advance();
await path([10.5, 12.5], [5.5, 12.5], [5.5, 11.5]);
await page.keyboard.press("ArrowUp");
await use(/Look.*Scratches/);
await advance();
await path([5.5, 12.5], [2.5, 12.5], [2.5, 11.5]);
await page.keyboard.press("ArrowUp");
await use(/Take.*Scrap heap/);
await advance();
assert.deepEqual([(await st()).items["item.cog"], (await st()).items["item.pin"]], [1, 1]);
// the mill is shut: walking at the door must not get the player inside
await path([2.5, 12.5], [8.5, 12.5], [8.5, 11.5]);
await page.keyboard.down("ArrowUp"); await sleep(700); await page.keyboard.up("ArrowUp");
assert.ok((await st()).y > 10.9 * T, "the barred door must stop the player");

console.log("4. back to Hesper: learn Mend");
await path([8.5, 22.6], [12.5, 22.6]);
await page.keyboard.press("ArrowUp");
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
let s = await st();
assert.ok(s.caps.includes("cap.mend") && s.items["item.lantern"] === 1 && !s.items["item.lantern_damaged"]);
await shot("yard_with_workings_sense");
assert.match((await ui()).lead, /looks different now/);

console.log("5. the yard pump, with the keyboard only");
await path([6.5, 22.6]);
await page.keyboard.press("ArrowLeft");
await use(/Mend.*Yard pump/);
await solveMendKeys();
await advance();
assert.ok(await has("yard.pump.mended"));

console.log("6. second visit: the mill answers to Mend");
await path([8.5, 22.6], [8.5, 13]);
await sleep(400);
await shot("mill_second_visit_workings");
await path([10.5, 12.5], [10.5, 11.5]);
await page.keyboard.press("ArrowUp");
await use(/Mend.*Sluice lever/);
await solveMendMouse("lever");
await sleep(900);
await shot("sluice_opening");
await advance();
await sleep(1800);
await shot("wheel_turning");
s = await st();
assert.ok(s.flags.includes("mill.sluice.mended") && !s.items["item.cog"] && !s.items["item.pin"]);
await path([10.5, 12.5], [8.5, 12.5], [8.5, 9.5]);
await sleep(700);
assert.ok(await has("seen.mill_inside"));
await shot("mill_inside");
await path([8.5, 8.6], [6.5, 8.6], [6.5, 5.6]);
await page.keyboard.press("ArrowLeft");
await use(/Take.*Old sack/);
await advance();
assert.equal((await st()).items["item.fork"], 1);
await path([6.5, 8.6], [9.5, 8.6], [9.5, 7.0]);
await page.keyboard.press("ArrowLeft");
await use(/Look.*Millstone/);
await advance();
await walkTo(9.5, 8.5);
await page.keyboard.press("ArrowRight");
await use(/Look.*Hatch/);
await advance();

console.log("7. back to the yard: Tam and Tune");
await path([8.5, 8.6], [8.5, 22.6], [15.5, 24.5]);
await page.keyboard.press("ArrowUp");
await use(/Talk/);
await advance();
await solveTuneMouse("lantern");
await advance();
await closeCard(/New Art: Resonance/);
await shot("unlock_resonance");
await page.keyboard.press("e");
await sleep(900);
assert.ok((await st()).caps.includes("cap.tune"));
await shot("yard_with_tone_sense");

console.log("8. the door chime, with the keyboard only");
await path([11.5, 24.5], [11.5, 25.5]);
await page.keyboard.press("ArrowDown");
await use(/Tune.*Door chime/);
await solveTuneKeys();
await advance();
assert.ok(await has("yard.chime.tuned"));

console.log("9. third visit: the mill answers to Tune");
await path([8.5, 24.5], [8.5, 13]);
await sleep(500);
await shot("mill_third_visit_tone");
await path([8.5, 9.5], [9.5, 8.6], [9.5, 7.0]);
await page.keyboard.press("ArrowLeft");
await sleep(300);
await shot("millstone_humming");
await use(/Tune.*Millstone/);
await solveTuneMouse("stone");
await sleep(500);
await shot("hatch_opening");
await advance();
assert.ok(await has("mill.stone.tuned"));
await walkTo(9.5, 8.5);
await page.keyboard.press("ArrowRight");
await use(/Climb down/);
await sleep(900);
s = await st();
assert.equal(s.zone, "alderreach.mill_cellar");
assert.ok(s.flags.includes("seen.cellar"));
await shot("cellar");

console.log("10. the cellar: lens, bag and Reveal");
await path([7.5, 4.5]);
await page.keyboard.press("ArrowRight");
await use(/Take.*Small case/);
await advance();
assert.equal((await st()).items["item.lens"], 1);
await page.keyboard.press("b");
await sleep(300);
await shot("bag");
await page.click("text=Fit the lens to the lantern");
await solveMendMouse("lens");
await advance();
await closeCard(/Reveal/);
await shot("unlock_reveal");
await page.keyboard.press("e");
await sleep(800);
s = await st();
assert.ok(s.caps.includes("cap.reveal") && s.items["item.lantern_lensed"] === 1 && !s.items["item.lens"] && !s.items["item.lantern"]);
await path([6.5, 4.5], [6.5, 2.7]);
await page.keyboard.press("ArrowUp");
await sleep(300);
await shot("cellar_wall_glows");
await use(/Reveal/);
await advance();
assert.ok(await has("cellar.note.read"));

console.log("11. panels");
await page.keyboard.press("k");
await sleep(250);
await shot("arts_panel");
await page.keyboard.press("j");
await sleep(250);
await shot("discoveries_panel");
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

console.log("12. out of the cellar and the last mark");
await path([3.5, 2.6], [2.6, 2.6]);
await use(/Climb up/);
await sleep(900);
assert.equal((await st()).zone, "alderreach.mill_road");
await path([8.5, 8.6], [8.5, 12.5], [5.5, 12.5], [5.5, 11.5]);
await page.keyboard.press("ArrowUp");
await sleep(400);
await shot("mark_glows");
await use(/Reveal.*Scratches/);
await sleep(300);
await shot("mark_read");
await advance();
await closeCard(/whole toy/);
assert.ok((await st()).ended);
await shot("end_card");
await page.click(".question:nth-of-type(1) .opt >> nth=0").catch(() => {});
for (const label of ["Yes, even more", "Both"]) await page.click(`.opt:text-is("${label}")`);
await page.click("text=Copy my answers and play log");
await sleep(300);
await shot("end_card_copied");
const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => document.querySelector(".end textarea[readonly]")?.value ?? ""));
assert.match(copied, /UNBOUND ARTS PLAY LOG/);
assert.match(copied, /Run back after art\.artifice: \d+ s/);
assert.match(copied, /q2: Yes, even more/);
await page.click("text=Keep wandering");
await sleep(300);
s = await st();
assert.equal(s.discovered.length, 16, "all sixteen discoveries found: " + s.discovered.join(","));
assert.equal(new Set(s.discovered).size, s.discovered.length);
assert.match((await ui()).lead, /everything in this toy/);

console.log("13. talk to both people after the end");
await path([5.5, 12.5], [8.5, 12.5], [8.5, 22.6], [12.5, 22.6]);
await page.keyboard.press("ArrowUp");
await use(/Talk/);
await shot("hesper_after");
await advance();

console.log("14. save, reload and continue");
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
await sleep(700);
const after = await st();
const norm = (v) => (Array.isArray(v) ? [...v].sort() : v);
for (const k of ["zone", "flags", "items", "caps", "arts", "ended"]) assert.deepEqual(norm(after[k]), norm(before[k]), `${k} changed across a reload`);
assert.deepEqual(after.discovered, before.discovered, "discoveries keep the order they were found in");
assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 2, "the player comes back where they stood");
await shot("after_reload");
assert.equal(await page.evaluate(() => document.querySelectorAll(".toast").length), 0, "loading must not replay discoveries");

console.log("15. start over wipes the save");
await page.keyboard.press("Escape");
await sleep(200);
await page.click("text=Start over");
await page.click("text=Yes, start over");
await sleep(500);
s = await st();
assert.deepEqual([s.flags.filter((f) => f !== "seen.yard"), Object.keys(s.items), s.discovered], [[], [], []]);

console.log("errors:", errors);
assert.deepEqual(errors, []);
console.log("PLAYTHROUGH PASSED with", shotN, "screenshots");
await browser.close();
