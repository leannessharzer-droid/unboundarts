// Plays the key moments of the toy the way a phone would: a touch screen in landscape, no keyboard and no mouse.
// It walks with the touch stick, taps the on screen buttons and answers, drags Mend parts and the Tune slider by finger,
// holds a thumb down to grind, follows the thrum's note with a fingertip and saves screenshots to test/e2e/out for a look at the small screen layout.
// Usage: npm run build, serve dist on port 4173, then: node test/e2e/phone.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");

const URL_ = process.env.TOY_URL ?? "http://localhost:4173/";
const out = new URL("./out/", import.meta.url).pathname;
const T = 32;
// Against the live play link, go out through the session's web proxy. Against localhost, go direct.
const proxy = !/localhost|127\.0\.0\.1/.test(URL_) && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"], proxy });
const ctx = await browser.newContext({ ...devices["Pixel 7 landscape"] });
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
const vp = page.viewportSize();
console.log("phone screen:", vp.width, "x", vp.height);

let shotN = 0;
const shot = async (name) => { shotN += 1; await page.screenshot({ path: `${out}p${String(shotN).padStart(2, "0")}_${name}.png` }); };
const sleep = (ms) => page.waitForTimeout(ms);
const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], i) => ({ x: Math.round(x), y: Math.round(y), id: i })) });
const tap = async (x, y) => { await touch("touchStart", [[x, y]]); await sleep(40); await touch("touchEnd", []); await sleep(120); };
const tapEl = async (sel) => { const b = await page.locator(sel).first().boundingBox(); assert.ok(b, `nothing to tap for ${sel}`); await tap(b.x + b.width / 2, b.y + b.height / 2); };
const st = () => page.evaluate(() => {
  const s = window.__toy.session.state;
  return { x: s.x, y: s.y, zone: s.zone, flags: [...s.flags], items: Object.fromEntries(s.items), caps: [...s.caps], ended: s.ended };
});
const ui = () => page.evaluate(() => ({ modal: window.__toy.ui.modal, puzzle: window.__toy.overlay.active,
  prompt: document.querySelector(".prompt:not([hidden])")?.textContent ?? "", say: document.querySelector(".say:not([hidden]) p")?.textContent ?? "",
  card: document.querySelector(".layer:not([hidden]) h2")?.textContent ?? "" }));
/** Everything on screen that the player must be able to reach has to sit inside the screen. */
async function assertOnScreen(sel) {
  const boxes = await page.locator(sel).evaluateAll((els) => els.filter((e) => e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; }));
  for (const b of boxes) assert.ok(b.l >= -1 && b.t >= -1 && b.r <= vp.width + 1 && b.b <= vp.height + 1, `${sel} runs off the screen: ${JSON.stringify(b)}`);
  return boxes.length;
}

/** Walk with the touch stick: thumb down on the left of the screen, lean toward the goal, lift when there. */
async function walkTo(tx, ty, tol = 6) {
  const X = tx * T, Y = ty * T, ox = 130, oy = vp.height - 120;
  await touch("touchStart", [[ox, oy]]);
  const t0 = Date.now();
  for (;;) {
    const s = await st();
    const dx = X - s.x, dy = Y - s.y, d = Math.hypot(dx, dy);
    if (Math.abs(dx) <= tol && Math.abs(dy) <= tol) break;
    const lean = d > 40 ? 44 : 22;
    await touch("touchMove", [[ox + (dx / d) * lean, oy + (dy / d) * lean]]);
    assert.ok(Date.now() - t0 < 15000, `took too long walking to ${tx},${ty}`);
    await sleep(30);
  }
  await touch("touchEnd", []);
  await sleep(80);
}
async function advance(max = 14) {
  for (let i = 0; i < max; i++) {
    if (!(await ui()).say) return;
    await tap(vp.width / 2, 70); // a tap anywhere moves the words on, not only on the box
    await sleep(140);
  }
  throw new Error("words never ended");
}
const toClient = (p) => page.evaluate(([x, y]) => {
  const r = window.__toy.world.game.canvas.getBoundingClientRect();
  return [r.left + (x / 640) * r.width, r.top + (y / 360) * r.height];
}, p);
const mend = () => page.evaluate(() => {
  const v = window.__toy.overlay.view;
  if (!v?.st?.slots) return { slots: [], parts: [] };
  return { slots: v.st.slots.map((s) => ({ ...s, pos: v.slotPos(s.id) })), parts: v.st.parts.map((p) => ({ ...p, pos: { ...v.pos.get(p.id) } })) };
});
async function drag(from, to) {
  const [a, b] = [await toClient(from), await toClient(to)];
  await touch("touchStart", [a]);
  for (let i = 1; i <= 6; i++) { await touch("touchMove", [[a[0] + ((b[0] - a[0]) * i) / 6, a[1] + ((b[1] - a[1]) * i) / 6]]); await sleep(16); }
  await touch("touchEnd", []);
  await sleep(160);
}
async function solveMendTouch(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(350);
  await shot(`mend_${name}`);
  await assertOnScreen(".chrome button");
  let m = await mend();
  for (const sl of m.slots.filter((s) => s.state === "broken")) { const c = await toClient([sl.pos.x, sl.pos.y]); await tap(c[0], c[1]); }
  for (let guard = 0; guard < 24; guard++) {
    m = await mend();
    const part = m.parts.find((p) => !p.placed);
    if (!part) break;
    const slot = m.slots.find((s) => s.shape === part.shape && s.state === "empty");
    await drag([part.pos.x, part.pos.y], [slot.pos.x, slot.pos.y]);
    const after = (await page.evaluate(() => window.__toy.overlay.active)) ? await mend() : null;
    const still = after?.parts.find((p) => p.id === part.id);
    if (still && !still.placed) {
      await sleep(450);
      const again = (await mend()).parts.find((p) => p.id === part.id);
      if (!again) break;
      const c = await toClient([again.pos.x, again.pos.y]);
      await tap(c[0], c[1]); // a tap turns the part
    }
  }
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(200);
}
const tune = () => page.evaluate(() => {
  const v = window.__toy.overlay.view;
  if (!v) return null; // the note locked and the view closed
  const lg = (f) => Math.log(f / v.def.low) / Math.log(v.def.high / v.def.low);
  const target = v.def.bands[Math.min(v.st.band, v.def.bands.length - 1)].target;
  return { band: v.st.band, freq: v.st.freq, target, x: v.track.x + lg(v.st.freq) * v.track.w, tx: v.track.x + lg(target) * v.track.w, y: v.track.y, locked: [...v.st.locked] };
});
async function solveTuneTouch(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(400);
  await shot(`tune_${name}`);
  assert.equal(await assertOnScreen(".chrome button"), 3, "step away and the two nudge buttons are on screen");
  // a rough finger drag gets close, then the nudge buttons finish the job
  let t = await tune();
  const a = await toClient([t.x, t.y]), b = await toClient([t.tx + 16, t.y]);
  await touch("touchStart", [a]);
  for (let i = 1; i <= 8; i++) { await touch("touchMove", [[a[0] + ((b[0] - a[0]) * i) / 8, a[1]]]); await sleep(16); }
  await touch("touchEnd", []);
  await sleep(150);
  for (let guard = 0; guard < 60; guard++) {
    if (!(await page.evaluate(() => window.__toy.overlay.active))) break;
    t = await tune();
    if (!t) break;
    const off = 1200 * Math.log2(t.freq / t.target);
    if (Math.abs(off) < 8) { await sleep(150); continue; }
    const btn = await page.locator(".chrome .nudge").nth(off > 0 ? 0 : 1).boundingBox().catch(() => null);
    if (btn) await tap(btn.x + btn.width / 2, btn.y + btn.height / 2); // gone means the note locked while we looked
  }
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
  await sleep(200);
}
const tapNth = async (sel, n) => { const b = await page.locator(sel).nth(n).boundingBox(); assert.ok(b, `nothing to tap for ${sel} ${n}`); await tap(b.x + b.width / 2, b.y + b.height / 2); };
/** Answer a question by tapping one of the answers. All of them must be on the screen. */
async function answer(index) {
  await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.ask"), null, { timeout: 5000 });
  await sleep(350);
  await assertOnScreen(".card.ask, .card.ask .opt, .card.ask .face");
  await tapNth(".card.ask .opt", index);
  await sleep(250);
  assert.ok(!(await page.isVisible(".card.ask")), "a tap on an answer closes the question");
}
const work = () => page.evaluate(() => window.__toy.overlay.view?.progress ?? null);
/** Grind by thumb: press and hold anywhere to open the chute, lift to ease it. */
async function solveGrindTouch(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(350);
  await shot(`grind_${name}`);
  await assertOnScreen(".chrome button");
  const c = await toClient([320, 210]);
  let holding = false;
  for (let guard = 0; guard < 1200; guard++) {
    const g = await work();
    if (!g || g.filled >= 1) break;
    const want = g.flow < (g.band[0] + g.band[1]) / 2;
    if (want !== holding) { holding = want; if (want) await touch("touchStart", [c]); else await touch("touchEnd", []); }
    if (guard === 80) await shot(`grind_${name}_good`);
    await sleep(30);
  }
  if (holding) await touch("touchEnd", []);
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
  await sleep(200);
}
/** Brew by fingertip: tap the mortar, tap the pot to scrape, hold the jug, tap low heat, tap the pot at gold. */
async function solveBrewTouch(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(350);
  await assertOnScreen(".chrome button");
  let b = await work();
  const mortar = await toClient([222, 205]), pot = await toClient([428, 190]), jug = await toClient([320, 170]), low = await toClient([398, 268]);
  for (let i = 0; i < b.crush[0]; i++) await tap(...mortar);
  await shot(`brew_${name}_paste`);
  await tap(...pot);
  assert.equal((await work()).stage, "pour", "a tap on the pot scrapes the paste in");
  for (let i = 0; i < 60; i++) {
    b = await work();
    if (b.stage !== "pour") break;
    if (b.level > b.pour[1]) { await tap(...pot); continue; } // tip some back
    await touch("touchStart", [jug]); await sleep(b.level >= b.pour[0] ? 16 : 120); await touch("touchEnd", []); await sleep(150);
  }
  assert.equal((await work()).stage, "heat", "the measure went in by finger");
  await tap(...low);
  for (let i = 0; i < 400; i++) { b = await work(); if (b.colour >= (b.window[0] + b.window[1]) / 2) break; await sleep(40); }
  await shot(`brew_${name}_gold`);
  await tap(...pot);
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
  await sleep(200);
}
/** Call by fingertip: put a finger on the slider and follow the wandering note, slowly enough not to startle it. */
async function solveCallTouch(name) {
  await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
  await sleep(400);
  await shot(`call_${name}`);
  assert.equal(await assertOnScreen(".chrome button"), 3, "step away and the two nudge buttons are on screen");
  // two taps on a nudge button first: they move the hum a little and never startle it
  let c = await work();
  await tapNth(".chrome .nudge", 1); await tapNth(".chrome .nudge", 1);
  assert.ok((await work()).freq > c.freq, "the nudge buttons move the hum");
  c = await work();
  const [x0, y] = await toClient([c.trackX, 298]);
  let fx = c.trackX, mid = false;
  await touch("touchStart", [[x0, y]]);
  for (let guard = 0; guard < 3000; guard++) {
    c = await work();
    if (!c || c.progress >= 1) break;
    fx += Math.max(-4, Math.min(4, c.wantedX - fx));
    await touch("touchMove", [[(await toClient([fx, 298]))[0], y]]);
    if (!mid && c.progress > 0.5) { mid = true; await shot(`call_${name}_coming`); }
    await sleep(25);
  }
  await touch("touchEnd", []);
  assert.equal((await work())?.flinches ?? 0, 0, "a steady finger never startles it");
  await sleep(600);
  await shot(`call_${name}_eating`);
  await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 8000 });
  await sleep(200);
}
/** Jump the story forward without playing it, so the phone test can spend its time on what is different about a phone. */
const skip = (fn) => page.evaluate(fn).then(() => sleep(250));

process.on("uncaughtException", async (e) => {
  console.error("FAILED:", e.message);
  try { await page.screenshot({ path: `${out}pFAIL.png` }); console.error("ui:", JSON.stringify(await ui()), "state:", JSON.stringify(await st()), "errors:", errors); } catch {}
  process.exit(1);
});
process.on("unhandledRejection", (e) => { throw e; });

// =====================================================================================================
console.log("1. title on a phone");
await page.goto(URL_);
await page.waitForFunction(() => !!window.__toy && !!document.querySelector(".card.title"), null, { timeout: 20000 });
await sleep(400);
await shot("title");
await assertOnScreen(".card.title button");
await tapEl(".card.title button");
await sleep(700);
assert.equal(await page.evaluate(() => document.querySelector("#ui").dataset.device), "touch");
const wentFull = await page.evaluate(() => !!document.fullscreenElement);
console.log("   full screen after the first tap:", wentFull);
assert.ok(wentFull, "starting by touch asks for the full screen");
await shot("start");
await assertOnScreen(".tab, .use, .lead");

console.log("2. walk with the stick, talk with a tap and answer with a tap");
await walkTo(12.5, 22.7);
await touch("touchStart", [[130, vp.height - 120]]); await touch("touchMove", [[130, vp.height - 150]]); await sleep(120); await touch("touchEnd", []);
await sleep(200);
await shot("near_hesper");
assert.match((await ui()).prompt, /Talk/);
await tapEl(".use");
await sleep(300);
await shot("hesper_talking");
await assertOnScreen(".say, .say .face");
await advance();
await sleep(200);
await shot("hesper_question");
await answer(0);
await advance();
let f = (await st()).flags;
assert.ok(f.includes("q.fetch.started") && f.includes("voice.kind"));

console.log("3. Mend by finger");
await skip(() => { const s = window.__toy.session; s.state.items.set("item.lantern_damaged", 1); s.state.flags.add("mill.lantern.taken"); s.refreshHud(); });
await tapEl(".use");
await sleep(300);
await advance();
await solveMendTouch("lantern");
await advance();
await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.unlock"), null, { timeout: 5000 });
await sleep(500);
await shot("unlock_card");
await assertOnScreen(".card.unlock, .card.unlock button");
await tapEl(".card.unlock button");
await sleep(800);
assert.ok((await st()).caps.includes("cap.mend"));
await shot("yard_after_mend");

console.log("4. panels on a phone");
for (const tab of ["bag", "arts", "tracker", "menu"]) {
  await tapEl(`.tab[data-tab="${tab}"]`);
  await sleep(250);
  await shot(`panel_${tab}`);
  await assertOnScreen(".card.panel .panel-head button");
  const fits = await page.evaluate(() => { const c = document.querySelector(".card.panel"); const r = c.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, scrolls: c.scrollHeight > c.clientHeight + 1, canScroll: getComputedStyle(c).overflowY }; });
  assert.ok(fits.top >= 0 && fits.bottom <= vp.height + 1, `${tab} panel runs off the screen: ${JSON.stringify(fits)}`);
  if (fits.scrolls) assert.match(fits.canScroll, /auto|scroll/, `${tab} panel is too tall and cannot scroll`);
  await tapEl(".card.panel .panel-head button");
  await sleep(200);
}

console.log("5. Grind by thumb");
await skip(async () => { const s = window.__toy.session; for (const f of ["mill.sluice.mended", "seen.mill", "seen.mill_inside", "mill.scrap.taken", "yard.pump.mended", "yard.oven.mended", "mill.grain.taken"]) s.state.flags.add(f);
  s.state.items.set("item.grain", 1); await window.__toy.world.changeZone("alderreach.mill_inside", "door"); s.state.x = 6.5 * 32; s.state.y = 4.0 * 32; s.state.facing = 1; s.refreshHud(); });
await sleep(900);
assert.match((await ui()).prompt, /Grind.*Millstone/);
await shot("at_the_millstone");
await tapEl(".use");
await solveGrindTouch("flour");
await advance();
assert.equal((await st()).items["item.flour"], 1);

console.log("6. Tune by finger, paid for in bread");
await skip(async () => { const s = window.__toy.session; s.state.flags.add("bread.baked"); s.state.items.delete("item.flour"); s.state.items.set("item.bread", 2);
  await window.__toy.world.changeZone("alderreach.mill_road", "start"); s.state.x = 13.5 * 32; s.state.y = 24.6 * 32; s.refreshHud(); });
await walkTo(15.5, 24.6);
await touch("touchStart", [[130, vp.height - 120]]); await touch("touchMove", [[130, vp.height - 150]]); await sleep(120); await touch("touchEnd", []);
await sleep(200);
assert.match((await ui()).prompt, /Talk/);
await shot("yard_with_bread");
await tapEl(".use");
await sleep(300);
await advance();
await solveTuneTouch("lantern");
await advance();
await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.unlock"), null, { timeout: 5000 });
await sleep(400);
await shot("unlock_resonance");
await assertOnScreen(".card.unlock, .card.unlock button");
await tapEl(".card.unlock button");
await sleep(700);
assert.ok((await st()).caps.includes("cap.tune"));

console.log("7. Call by fingertip: the thrum comes out");
await skip(async () => { const s = window.__toy.session; for (const f of ["mill.stone.tuned", "seen.cellar", "cellar.bread.left"]) s.state.flags.add(f); s.state.items.delete("item.bread");
  await window.__toy.world.changeZone("alderreach.mill_cellar", "ladder"); s.state.x = 8.5 * 32; s.state.y = 4.9 * 32; s.state.facing = 2; s.refreshHud(); });
await sleep(900);
assert.match((await ui()).prompt, /Hum to it/);
await shot("cellar_bread_left");
await tapEl(".use");
await solveCallTouch("thrum");
await advance();
await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.unlock"), null, { timeout: 5000 });
await sleep(400);
await shot("unlock_friend");
await assertOnScreen(".card.unlock, .card.unlock button");
await tapEl(".card.unlock button");
await sleep(900);
assert.ok((await st()).caps.includes("cap.fetch"));

console.log("8. two choices on one thing, and the friend goes in at a tap");
await walkTo(8.5, 3.3);
await touch("touchStart", [[130, vp.height - 120]]); await touch("touchMove", [[130, vp.height - 150]]); await sleep(120); await touch("touchEnd", []);
await sleep(900);
assert.match((await ui()).prompt, /Send the thrum in/);
await shot("friend_at_gap");
assert.equal(await assertOnScreen(".use, .look"), 2, "the use and look buttons are both on screen");
await tapEl(".use");
await page.waitForFunction(() => !!document.querySelector(".say:not([hidden]) p")?.textContent, null, { timeout: 8000 });
await shot("lens_fetched");
await advance();
assert.equal((await st()).items["item.lens"], 1);

console.log("8b. the remedy bench by finger");
await skip(async () => { const s = window.__toy.session; for (const f of ["thrum.named", "thrum.name.soot", "waylodge.open", "greywort.taken"]) s.state.flags.add(f); s.state.items.set("item.greywort", 1); s.state.arts.add("art.apothecary"); s.state.caps.add("cap.brew");
  await window.__toy.world.changeZone("alderreach.waylodge", "door"); s.state.x = 4 * 32; s.state.y = 3.5 * 32; s.state.facing = 2; s.refreshHud(); });
await sleep(700);
assert.match((await ui()).prompt, /Brew/);
await tapEl(".use");
await solveBrewTouch("salve");
await advance();
let fl = (await st()).flags;
assert.ok(fl.includes("salve.made") && fl.includes("salve.fine") && (await st()).items["item.salve"] === 1, "a fine salve by finger");

console.log("9. the last talk and the end card on a phone");
await skip(async () => { const s = window.__toy.session; for (const f of ["thrum.named", "thrum.name.soot", "cellar.deed.read", "mill.mark.read", "bench.mark.read"]) s.state.flags.add(f);
  s.state.caps.add("cap.reveal"); s.state.items.delete("item.lantern"); s.state.items.delete("item.lens"); s.state.items.set("item.lantern_lensed", 1);
  await window.__toy.world.changeZone("alderreach.mill_road", "start"); s.state.x = 12.5 * 32; s.state.y = 22.7 * 32; s.state.facing = 2; s.refreshHud(); });
await sleep(900);
assert.match((await ui()).prompt, /Talk/);
await tapEl(".use");
await sleep(300);
await advance();
await shot("deed_question");
await answer(2);
await advance();
await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.end"), null, { timeout: 5000 });
await sleep(400);
await shot("end_card");
f = (await st()).flags;
assert.ok(f.includes("mill.yours") && f.includes("sign.mistake"));
const end = await page.evaluate(() => { const c = document.querySelector(".card.end"); const r = c.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, scrolls: c.scrollHeight > c.clientHeight + 1, canScroll: getComputedStyle(c).overflowY }; });
assert.ok(end.top >= 0 && end.bottom <= vp.height + 1, `the end card runs off the screen: ${JSON.stringify(end)}`);
if (end.scrolls) assert.match(end.canScroll, /auto|scroll/);
if (end.scrolls) {
  const box = await page.locator(".card.end").boundingBox();
  const mx = box.x + box.width - 30, y0 = box.y + box.height * 0.75;
  await touch("touchStart", [[mx, y0]]);
  for (let i = 1; i <= 8; i++) { await touch("touchMove", [[mx, y0 - i * 22]]); await sleep(16); }
  await touch("touchEnd", []);
  await sleep(500);
  assert.ok(await page.evaluate(() => document.querySelector(".card.end").scrollTop > 40), "a finger swipe scrolls the end card");
  await shot("end_card_swiped");
}
await page.evaluate(() => document.querySelector(".card.end").scrollTo(0, 99999));
await sleep(200);
await shot("end_card_bottom");
assert.equal(await page.locator(".card.end .question").count(), 7, "six questions and a note");

console.log("10. held upright, the game asks to be turned");
await page.evaluate(() => document.exitFullscreen?.().catch(() => {})); // a full screen window cannot be resized
await sleep(400);
assert.equal(await page.evaluate(() => !!document.fullscreenElement), false);
await page.setViewportSize({ width: vp.height, height: vp.width });
await sleep(400);
await shot("portrait");
assert.ok(await page.evaluate(() => getComputedStyle(document.querySelector(".rotate")).display !== "none"), "portrait shows the turn your phone note");

console.log("errors:", errors);
assert.deepEqual(errors, []);
console.log("PHONE RUN PASSED with", shotN, "screenshots");
await browser.close();
