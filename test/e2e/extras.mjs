// The awkward corners: things a player does by accident, and devices the main playthrough does not cover.
//  0. One press moves dialogue on: Space, Enter, E, a click anywhere, and a keyboard that only reports characters.
//     A click outside a menu closes it. A click inside does not.
//  1. Space after clicking a tab must not press the tab again.
//  2. Stepping away from a hands on interaction costs nothing and it can be reopened.
//  3. A wrong try in Mend explains itself. The easier setting turns parts for you.
//  4. A save copied from the menu can be loaded back after starting over. A broken save is refused politely.
//     The mouse wheel turns a Mend part and nudges a Tune note. Shift makes small steps.
//  5. A gamepad walks and presses.
//  6. Sound really comes out, and never loud enough to clip.
//  7. Resizing the window in the middle of play keeps everything on screen.
//  8. A save from the first toy is never opened by this one.
//  9. Grind: stepping away keeps the grain, the mouse works, the easier setting widens the band.
// 10. Call: a lurch makes it flinch and costs a little, never everything. Stepping away leaves the bread where it is.
// 11. A question followed by hands on work is only answered once the work is done.
// 12. The end card: nothing looks picked until it is picked, and a blank question is pointed out before the log is copied.
// Usage: npm run build, serve dist on port 4173, then: node test/e2e/extras.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const URL_ = process.env.TOY_URL ?? "http://localhost:4173/";
const out = new URL("./out/", import.meta.url).pathname;
// Against the live play link, go out through the session's web proxy. Against localhost, go direct.
const proxy = !/localhost|127\.0\.0\.1/.test(URL_) && process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"], proxy });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
const sleep = (ms) => page.waitForTimeout(ms);
const st = () => page.evaluate(() => { const s = window.__toy.session.state; return { x: s.x, y: s.y, flags: [...s.flags], items: Object.fromEntries(s.items), caps: [...s.caps], discovered: [...s.discovered] }; });
const ui = () => page.evaluate(() => ({ modal: window.__toy.ui.modal, puzzle: window.__toy.overlay.active, prompt: document.querySelector(".prompt:not([hidden])")?.textContent ?? "", say: document.querySelector(".say:not([hidden]) p")?.textContent ?? "", status: document.querySelector(".chrome-status")?.textContent ?? "" }));
const skip = (fn, arg) => page.evaluate(fn, arg).then(() => sleep(250));
async function advance(max = 14) { for (let i = 0; i < max; i++) { if (!(await ui()).say) return; await page.keyboard.press("e"); await sleep(140); } throw new Error("words never ended"); }
const toClient = (p) => page.evaluate(([x, y]) => { const r = window.__toy.world.game.canvas.getBoundingClientRect(); return [r.left + (x / 640) * r.width, r.top + (y / 360) * r.height]; }, p);
const mend = () => page.evaluate(() => { const v = window.__toy.overlay.view; if (!v?.st?.slots) return { slots: [], parts: [] }; return { slots: v.st.slots.map((s) => ({ ...s, pos: v.slotPos(s.id) })), parts: v.st.parts.map((p) => ({ ...p, pos: { ...v.pos.get(p.id) } })) }; });
async function drag(from, to) {
  const [a, b] = [await toClient(from), await toClient(to)];
  await page.mouse.move(a[0], a[1]); await page.mouse.down();
  await page.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { steps: 4 }); await page.mouse.move(b[0], b[1], { steps: 4 });
  await sleep(40); await page.mouse.up(); await sleep(160);
}
process.on("uncaughtException", async (e) => {
  console.error("FAILED:", e.message);
  try { await page.screenshot({ path: `${out}xFAIL.png` }); console.error("ui:", JSON.stringify(await ui()), "state:", JSON.stringify(await st()), "errors:", errors); } catch {}
  process.exit(1);
});
process.on("unhandledRejection", (e) => { throw e; });

await page.goto(URL_);
await page.waitForFunction(() => !!window.__toy && !!document.querySelector(".card.title"), null, { timeout: 20000 });
console.log("8. a save from the first toy is never opened by this one");
await page.evaluate(() => localStorage.setItem("unboundarts.toy.save", JSON.stringify({ format: "unboundarts-save", version: 1, flags: ["mill.mark.read"], ended: true })));
await page.reload();
await page.waitForFunction(() => !!window.__toy && !!document.querySelector(".card.title"), null, { timeout: 20000 });
await sleep(300);
assert.ok(!(await page.isVisible('button:text-is("Continue")')), "the old save is not offered");
assert.ok(await page.evaluate(() => localStorage.getItem("unboundarts.toy.save") !== null), "and it is left alone, not wiped");
await page.keyboard.press("Enter");
await sleep(600);
assert.deepEqual((await st()).flags, ["seen.yard"], "a clean start");
console.log("0. one press moves a line of dialogue on, every time, whichever way it is pressed");
await skip(() => { const s = window.__toy.session.state; s.x = 12.5 * 32; s.y = 22.6 * 32; s.facing = 2; });
assert.match((await ui()).prompt, /^Space\s*Talk/, "the prompt names the Space key");
const pressers = {
  Space: () => page.keyboard.press("Space"),
  Enter: () => page.keyboard.press("Enter"),
  E: () => page.keyboard.press("e"),
  "a click on the box": () => page.click(".say"),
  "a click anywhere else on the screen": () => page.mouse.click(180, 140),
  // a keyboard that does not report which physical key was pressed, only the character
  "Space with no key position": () => page.evaluate(() => { for (const type of ["keydown", "keyup"]) window.dispatchEvent(new KeyboardEvent(type, { key: " ", code: "", bubbles: true, cancelable: true })); }),
};
const linesSeen = [];
for (const [name, press] of Object.entries(pressers)) {
  if (await page.isVisible(".card.ask")) {
    // her question: a click outside it, or Escape, must not make it go away. An answer does.
    await sleep(300);
    await page.mouse.click(60, 200);
    await page.keyboard.press("Escape");
    await sleep(300);
    assert.ok(await page.isVisible(".card.ask"), "a question waits for an answer");
    await page.locator(".card.ask .opt").nth(2).click();
    await sleep(350);
    assert.ok((await st()).flags.includes("voice.greedy"), "the answer clicked is the answer kept");
  }
  if (!(await ui()).say) { await page.keyboard.press("Space"); await sleep(350); } // talk to her again for more lines
  const line = (await ui()).say;
  assert.ok(line.length > 10, "a line is on screen");
  await sleep(250);
  assert.equal((await ui()).say, line, "the whole line shows at once and stays put");
  assert.match(await page.evaluate(() => document.querySelector(".say .more").innerText), /Space\s*Next/i, "the box says which key moves on");
  await press();
  await sleep(300);
  const next = (await ui()).say;
  assert.notEqual(next, line, `${name} moved the words on with one press`);
  linesSeen.push(line);
}
assert.equal(linesSeen.length, 6);
if ((await ui()).say) await advance();
// the same press that opens a line cannot also skip it: two presses 40 ms apart show the first line, not the second
await page.keyboard.press("Space");
await sleep(40);
await page.keyboard.press("Space");
await sleep(300);
assert.ok((await ui()).say.length > 10, "a bounced key does not skip a line unread");
await advance();
// browser shortcuts stay with the browser
assert.equal(await page.evaluate(() => { const e = new KeyboardEvent("keydown", { key: "r", code: "KeyR", ctrlKey: true, bubbles: true, cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), false, "Ctrl R is left for the browser");

// jump to: Mend learned, parts in the bag, standing by the yard pump
await skip(() => {
  const { session, world } = window.__toy, s = session.state;
  for (const f of ["q.fetch.started", "seen.mill", "mill.lantern.taken", "mill.scrap.taken"]) s.flags.add(f);
  s.arts.add("art.artifice"); s.caps.add("cap.mend");
  s.items.set("item.lantern", 1); s.items.set("item.cog", 1); s.items.set("item.pin", 1);
  s.x = 6.5 * 32; s.y = 22.6 * 32; s.facing = 1;
  world.rebuild(); session.refreshHud();
});

console.log("1. Space after clicking a tab does one thing only");
await page.click('.tab[data-tab="bag"]');
await sleep(200);
assert.equal((await ui()).modal, true);
await page.keyboard.press("Escape");
await sleep(200);
assert.equal((await ui()).modal, false);
assert.match((await ui()).prompt, /Mend.*Yard pump/);
await page.keyboard.press("Space");
await sleep(400);
let u = await ui();
assert.equal(u.modal, false, "Space must not reopen the Bag");
assert.equal(u.puzzle, true, "Space used the pump");

console.log("1b. a click outside a menu closes it");
await page.keyboard.press("Escape"); // step away from the pump for a moment
await sleep(300);
for (const tab of ["bag", "arts", "menu"]) {
  await page.click(`.tab[data-tab="${tab}"]`);
  await sleep(200);
  assert.equal((await ui()).modal, true, `${tab} opened`);
  await page.mouse.click(60, 420); // the dimmed area, well clear of the card
  await sleep(250);
  assert.equal((await ui()).modal, false, `a click outside closed ${tab}`);
}
await page.click('.tab[data-tab="menu"]');
await sleep(200);
await page.click(".card.panel h2"); // a click inside the card must not close it
await sleep(200);
assert.equal((await ui()).modal, true, "a click inside the menu leaves it open");
await page.keyboard.press("Escape");
await sleep(250);
await page.keyboard.press("Space"); // back to the pump
await sleep(400);
assert.equal((await ui()).puzzle, true);

console.log("2. stepping away costs nothing");
const leftCount = () => page.evaluate(() => window.__toy.session.state.log.filter((l) => JSON.stringify(l).includes("puzzle_left")).length);
const leftBefore = await leftCount();
await page.keyboard.press("Escape");
await sleep(300);
u = await ui();
assert.equal(u.puzzle, false);
assert.ok(!(await st()).flags.includes("yard.pump.mended"));
await page.keyboard.press("e");
await sleep(400);
assert.equal((await ui()).puzzle, true, "it opens again");
await page.click("text=Step away");
await sleep(300);
assert.equal((await ui()).puzzle, false);
assert.match((await ui()).prompt, /Mend.*Yard pump/, "and the pump is still waiting");
assert.equal((await leftCount()) - leftBefore, 2, "both exits are in the play log");

console.log("3. a wrong try explains itself, and the easier setting turns parts for you");
await page.keyboard.press("e");
await sleep(400);
let m = await mend();
for (const sl of m.slots.filter((s) => s.state === "broken")) await drag([sl.pos.x, sl.pos.y], [sl.pos.x + 70, sl.pos.y + 60]);
m = await mend();
// find a part that is turned the wrong way for its slot and try it as it lies
let wrongWay = null;
for (const part of m.parts) {
  const slot = m.slots.find((s) => s.shape === part.shape && s.state === "empty");
  if (!slot) continue;
  await drag([part.pos.x, part.pos.y], [slot.pos.x, slot.pos.y]);
  const after = await mend();
  const still = after.parts.find((p) => p.id === part.id);
  if (still && !still.placed) { wrongWay = part.id; break; }
  m = after;
}
if (wrongWay) {
  assert.match((await ui()).status, /turn|way/i, `status was "${(await ui()).status}"`);
  await page.screenshot({ path: `${out}x01_wrong_way.png` });
} else console.log("   (every part happened to lie the right way this time)");
await page.keyboard.press("Escape");
await sleep(300);
// the easier setting
await page.keyboard.press("m");
await sleep(250);
await page.click("text=Easier hands on work");
await sleep(150);
assert.equal(await page.evaluate(() => window.__toy.session.prefs.assist), true);
await page.keyboard.press("Escape");
await sleep(250);
assert.equal((await ui()).modal, false);
await page.keyboard.press("e");
await sleep(400);
let seatedNearby = 0;
for (let guard = 0; guard < 80; guard++) {
  const mv = await page.evaluate(() => window.__toy.overlay.active ? window.__toy.kit.mendNext() : null);
  if (!mv) break;
  if (mv.do === "wait") { await sleep(150); continue; }
  if (mv.do === "turn" || mv.do === "place") {
    // drop it a little off centre and without turning it: the easier setting must take it anyway
    const to = await page.evaluate((id) => window.__toy.overlay.view.slotPos(id), mv.slot);
    await drag([mv.at.x, mv.at.y], [to.x + 12, to.y + 9]); // off centre, but nearer this slot than its neighbour
    const seated = (await mend()).parts.find((p) => p.id === mv.part);
    assert.ok(seated.placed, "the easier setting seats a part dropped nearby, whichever way it lies");
    seatedNearby++;
  } else {
    const c = await toClient([mv.at.x, mv.at.y]);
    await page.mouse.click(c[0], c[1]);
    await sleep(350);
    if (mv.do === "test") {
      await page.waitForFunction(() => !window.__toy.overlay.view?.run, null, { timeout: 5000 });
      const marks = await page.evaluate(() => window.__toy.overlay.view ? window.__toy.overlay.view.marks.size : 0);
      const faults = await page.evaluate(() => window.__toy.overlay.view?.st.last?.faults.length ?? 0);
      assert.equal(marks, faults, "the easier setting marks every fault at once");
    }
  }
}
assert.ok(seatedNearby >= 1);
await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 5000 });
await page.waitForFunction(() => !!document.querySelector(".say:not([hidden]) p")?.textContent, null, { timeout: 3000 });
await advance();
assert.ok((await st()).flags.includes("yard.pump.mended"));
assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("unboundarts.toy.settings")).assist), true, "the setting is remembered");

console.log("4. copy a save, start over, load it back");
const before = await st();
await page.keyboard.press("m");
await sleep(250);
await page.click("text=Copy my save");
await sleep(300);
const saveText = await page.evaluate(() => navigator.clipboard.readText());
assert.match(saveText, /unboundarts-save/);
await page.click("text=Start over");
await page.click("text=Yes, start over");
await sleep(500);
assert.deepEqual((await st()).caps, []);
await page.keyboard.press("m");
await sleep(250);
await page.click("text=Load a save");
await page.fill("textarea", "this is not a save");
await page.click('button:text-is("Load")');
await sleep(200);
assert.ok(await page.isVisible("text=That did not work"), "a broken save is refused with a reason");
await page.screenshot({ path: `${out}x02_bad_save.png` });
assert.deepEqual((await st()).caps, [], "and nothing changed");
await page.fill("textarea", saveText);
await page.click('button:text-is("Load")');
await sleep(500);
const after = await st();
assert.deepEqual([...after.flags].sort(), [...before.flags].sort());
assert.deepEqual(after.items, before.items);
assert.deepEqual(after.caps, before.caps);
assert.equal((await ui()).modal, false);

console.log("4b. the mouse wheel turns a part and nudges a note");
await skip(() => {
  const { session, world } = window.__toy, s = session.state;
  s.flags.delete("yard.pump.mended");
  s.arts.add("art.resonance"); s.caps.add("cap.tune"); s.flags.add("tam.met"); s.flags.add("mill.sluice.mended");
  s.x = 6.5 * 32; s.y = 22.6 * 32; s.facing = 1;
  world.rebuild(); session.refreshHud();
});
await page.keyboard.press("e");
await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
await sleep(400);
{
  const m0 = await mend();
  const part = m0.parts.find((p) => !p.placed);
  const c = await toClient([part.pos.x, part.pos.y]);
  await page.mouse.move(c[0], c[1]);
  await page.mouse.down(); await page.mouse.move(c[0] + 12, c[1] - 12, { steps: 3 }); // pick it up
  await page.mouse.wheel(0, 100);
  await sleep(120);
  const rot1 = (await mend()).parts.find((p) => p.id === part.id).rot;
  await page.mouse.up();
  assert.notEqual(rot1, part.rot, "the wheel turns the part in hand");
}
await page.keyboard.press("Escape");
await sleep(300);
await skip(() => { const s = window.__toy.session.state; s.x = 16.5 * 32; s.y = 20.5 * 32; s.facing = 2; });
assert.match((await ui()).prompt, /Tune.*Door chime/);
await page.keyboard.press("e");
await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
await sleep(400);
{
  const f0 = await page.evaluate(() => window.__toy.overlay.view.st.freq);
  const c = await toClient([320, 180]);
  await page.mouse.move(c[0], c[1]);
  await page.mouse.wheel(0, -100);
  await sleep(120);
  const f1 = await page.evaluate(() => window.__toy.overlay.view.st.freq);
  assert.ok(f1 > f0, "rolling the wheel up raises the note");
  await page.keyboard.down("Shift"); await page.keyboard.press("ArrowRight"); await page.keyboard.up("Shift");
  await sleep(100);
  const f2 = await page.evaluate(() => window.__toy.overlay.view.st.freq);
  await page.keyboard.press("ArrowRight");
  await sleep(100);
  const f3 = await page.evaluate(() => window.__toy.overlay.view.st.freq);
  assert.ok(f2 > f1 && f3 - f2 > (f2 - f1) * 1.5, "Shift makes smaller steps than a plain press");
}
await page.keyboard.press("Escape");
await sleep(300);
assert.equal((await ui()).puzzle, false);

console.log("9. Grind: stepping away keeps the grain, the mouse works, the easier setting widens the band");
const work = () => page.evaluate(() => window.__toy.overlay.view?.progress ?? null);
await skip(async () => {
  const { session, world } = window.__toy, s = session.state;
  for (const f of ["seen.mill_inside", "mill.grain.taken", "mill.sluice.mended"]) s.flags.add(f);
  s.items.set("item.grain", 1);
  s.caps.delete("cap.tune"); // in a real game the grain is ground long before anyone teaches Tune
  await world.changeZone("alderreach.mill_inside", "door");
  s.x = 6.5 * 32; s.y = 4.0 * 32; s.facing = 1;
  session.refreshHud();
});
await sleep(700);
assert.match((await ui()).prompt, /Grind.*Millstone/);
await page.keyboard.press("Space");
await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
await sleep(300);
const wideBand = (await work()).band; // the easier setting is still on from before
{
  const c = await toClient([320, 200]);
  await page.mouse.move(c[0], c[1]);
  await page.mouse.down();
  await sleep(500);
  const held = await work();
  await page.mouse.up();
  assert.ok(held.flow > 0.25, `holding the mouse down opens the chute (flow ${held.flow.toFixed(2)})`);
  await sleep(700);
  assert.ok((await work()).flow < held.flow, "letting go eases it");
}
await page.screenshot({ path: `${out}x05_grind.png` });
await page.keyboard.press("Escape");
await sleep(300);
u = await ui();
assert.equal(u.puzzle, false);
let g = await st();
assert.ok(g.items["item.grain"] === 1 && !g.items["item.flour"], "stepping away from the stones keeps the grain");
await page.evaluate(() => window.__toy.session.setAssist(false));
await page.keyboard.press("Space");
await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
await sleep(300);
const plain = await work();
assert.equal(plain.filled, 0, "and the bag starts empty again");
assert.ok(wideBand[1] - wideBand[0] > (plain.band[1] - plain.band[0]) * 1.3, "the easier setting makes the good band wider");
await page.keyboard.press("Escape");
await sleep(300);

console.log("10. Call: a lurch makes it flinch, stepping away leaves the bread");
await skip(async () => {
  const { session, world } = window.__toy, s = session.state;
  for (const f of ["mill.stone.tuned", "seen.cellar", "cellar.bread.left"]) s.flags.add(f);
  s.caps.add("cap.tune");
  await world.changeZone("alderreach.mill_cellar", "ladder");
  s.x = 8.5 * 32; s.y = 4.9 * 32; s.facing = 2;
  session.refreshHud();
});
await sleep(700);
assert.match((await ui()).prompt, /Hum to it/);
await page.keyboard.press("Space");
await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
await sleep(400);
{
  // the mouse wheel moves the hum a little
  const c0 = await work();
  const mid = await toClient([320, 150]);
  await page.mouse.move(mid[0], mid[1]);
  await page.mouse.wheel(0, -100);
  await sleep(120);
  assert.ok((await work()).freq > c0.freq, "rolling the wheel up raises the hum");
  // follow it with the keys until it is well out of its hole
  let dir = 0;
  const setDir = async (d) => { if (d === dir) return; if (dir === 1) await page.keyboard.up("ArrowRight"); if (dir === -1) await page.keyboard.up("ArrowLeft"); dir = d; if (d === 1) await page.keyboard.down("ArrowRight"); if (d === -1) await page.keyboard.down("ArrowLeft"); };
  for (let guard = 0; guard < 1500; guard++) {
    const c = await work();
    if (c.progress > 0.4) break;
    const gap = c.wantedX - c.trackX;
    await setDir(gap > 6 ? 1 : gap < -6 ? -1 : 0);
    await sleep(30);
  }
  await setDir(0);
  const before = await work();
  assert.equal(before.flinches, 0, "followed gently, it never flinches");
  // now lurch: grab the slider and throw it
  const a = await toClient([before.trackX, 298]), b = await toClient([before.trackX + 170, 298]);
  await page.mouse.move(a[0], a[1]);
  await page.mouse.down();
  await page.mouse.move(b[0], b[1], { steps: 2 });
  await sleep(450);
  await page.mouse.up();
  const afterLurch = await work();
  assert.equal(afterLurch.flinches, 1, "a sudden jump in the hum makes it flinch");
  assert.ok(afterLurch.progress < before.progress - 0.04 && afterLurch.progress > 0, `it backs off a little, not all the way (${before.progress.toFixed(2)} to ${afterLurch.progress.toFixed(2)})`);
  assert.match((await ui()).status, /flinched|backing away/i);
  await page.screenshot({ path: `${out}x06_call_flinch.png` });
}
await page.keyboard.press("Escape");
await sleep(400);
g = await st();
assert.ok(g.flags.includes("cellar.bread.left") && !g.flags.includes("thrum.friend"), "stepping away leaves the bread, and the thrum, where they were");
assert.match((await ui()).prompt, /Hum to it/, "and it can be called again");
assert.equal(await page.evaluate(() => window.__toy.session.stage.call), null, "nothing is left half called in the world");

console.log("5. a gamepad walks and presses");
await skip(async () => { const { session, world } = window.__toy; await world.changeZone("alderreach.mill_road", "start"); session.refreshHud(); });
await sleep(400);
await page.evaluate(() => {
  const pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) };
  window.__pad = pad;
  navigator.getGamepads = () => [pad];
});
const p0 = await st();
await page.evaluate(() => { window.__pad.axes[0] = 1; });
await sleep(600);
await page.evaluate(() => { window.__pad.axes[0] = 0; });
await sleep(150);
const p1 = await st();
assert.ok(p1.x - p0.x > 40, `the stick walks right (moved ${Math.round(p1.x - p0.x)})`);
assert.equal(await page.evaluate(() => document.querySelector("#ui").dataset.device), "pad");
await page.evaluate(() => { window.__pad.buttons[9].pressed = true; });
await sleep(150);
await page.evaluate(() => { window.__pad.buttons[9].pressed = false; });
await sleep(200);
assert.equal((await ui()).modal, true, "Start opens the menu");
await page.screenshot({ path: `${out}x03_pad_menu.png` });
await page.evaluate(() => { window.__pad.buttons[1].pressed = true; });
await sleep(150);
await page.evaluate(() => { window.__pad.buttons[1].pressed = false; });
await sleep(200);
assert.equal((await ui()).modal, false, "B closes it");
// the remedy bench with the pad only: A to crush, X to scrape, hold A to pour, d pad for heat, A to take it off
await skip(async () => { const { session, world } = window.__toy, s = session.state;
  for (const f of ["waylodge.open", "lens.fetched", "thrum.friend"]) s.flags.add(f); s.flags.delete("salve.made"); s.items.set("item.greywort", 1);
  await world.changeZone("alderreach.waylodge", "door"); s.x = 4 * 32; s.y = 3.5 * 32; s.facing = 2; session.refreshHud(); });
const btn = async (i, ms = 90) => { await page.evaluate((k) => { window.__pad.buttons[k].pressed = true; }, i); await sleep(ms); await page.evaluate((k) => { window.__pad.buttons[k].pressed = false; }, i); await sleep(110); };
await btn(0);
await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
await sleep(300);
let b = await work();
for (let i = 0; i < b.crush[0]; i++) await btn(0);
await btn(2);
assert.equal((await work()).stage, "pour", "X scrapes the paste into the pot");
for (let i = 0; i < 60; i++) {
  b = await work();
  if (b.stage !== "pour") break;
  if (b.level > b.pour[1]) { await btn(2); continue; }
  await btn(0, b.level >= b.pour[0] ? 20 : 150);
}
assert.equal((await work()).stage, "heat", "holding A pours");
await btn(15); // d pad right: medium heat
assert.equal((await work()).heat, 1, "the d pad turns the burner");
for (let i = 0; i < 400; i++) { b = await work(); if (b.colour >= (b.window[0] + b.window[1]) / 2) break; await sleep(40); }
await btn(0);
await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
assert.ok((await st()).flags.includes("salve.made"), "a salve brewed with a gamepad");
await sleep(300);
await page.keyboard.press("Space"); await sleep(200);
await page.evaluate(() => { navigator.getGamepads = () => []; });
await page.keyboard.press("ArrowLeft");
await sleep(100);

console.log("6. every sound can be heard and nothing clips");
// A real sound card cannot be measured fairly from a test, so each sound is rendered offline, sample for sample,
// through the same code and the same limiter the game uses. Then the live engine is checked for one steady tone.
const levels = await page.evaluate(async () => {
  const Sound = window.__toy.session.sound.constructor;
  const render = async (seconds, fn, volume = 0.6) => {
    const off = new OfflineAudioContext(1, Math.ceil(44100 * seconds), 44100);
    const snd = new Sound();
    snd.unlock(off);
    snd.setVolume(volume);
    off.suspend(0.05).then(() => { fn(snd); off.resume(); }); // let the volume settle first, as it has in a real game
    const data = (await off.startRendering()).getChannelData(0);
    let peak = 0, sum = 0;
    for (const v of data) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
    return { peak, rms: Math.sqrt(sum / data.length) };
  };
  const res = { silence: await render(0.5, () => {}) };
  for (const name of ["tick", "page", "turn", "take", "snap", "wrong", "pull", "step_away", "mended", "locked", "discovery", "unlock", "open", "skitter", "chirp"]) res[name] = await render(2, (s) => s.play(name));
  res.grind_rumble = await render(1, (s) => s.tone(70, 0.035, "sawtooth"));
  res.call_tones = await render(1, (s) => { s.tone(392, 0.04, "sine"); s.tone(380, 0.045, "triangle"); });
  res.tune_tones = await render(1, (s) => { s.tone(440, 0.05, "triangle"); s.tone(452, 0.04, "sine"); });
  res.hums = await render(1.5, (s) => s.setHums([{ id: "a", freq: 196, gain: 0.05, off: true }, { id: "b", freq: 147, gain: 0.04, off: false }]));
  res.mill = await render(2, (s) => s.setMill(1));
  res.pileup_full_volume = await render(2, (s) => {
    for (const name of ["take", "snap", "wrong", "pull", "mended", "locked", "discovery", "unlock", "open"]) s.play(name);
    s.tone(440, 0.05, "triangle"); s.tone(446, 0.04, "sine"); s.setMill(1);
    s.setHums([{ id: "a", freq: 196, gain: 0.05, off: true }]);
  }, 1);
  // the live engine
  const live = window.__toy.session.sound, ac = live.context;
  await ac.resume();
  const an = ac.createAnalyser();
  an.fftSize = 2048;
  live.out.connect(an);
  const buf = new Float32Array(an.fftSize);
  const tone = live.tone(440, 0.05, "sine");
  let peak = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < 700) { an.getFloatTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v)); await new Promise((r) => setTimeout(r, 20)); }
  tone.stop();
  res.live = { state: ac.state, peak };
  return res;
});
const show = Object.fromEntries(Object.entries(levels).map(([k, v]) => [k, typeof v.peak === "number" ? Number(v.peak.toFixed(3)) : v]));
console.log("   peak levels (1.0 would clip):", JSON.stringify(show));
assert.ok(levels.silence.peak < 0.0005, "silence is silent");
for (const [name, v] of Object.entries(levels)) {
  if (name === "silence" || name === "live") continue;
  assert.ok(v.peak > 0.02, `${name} can be heard (peak ${v.peak})`);
  assert.ok(v.peak < 0.8, `${name} stays clear of clipping (peak ${v.peak})`);
}
assert.ok(levels.unlock.peak > levels.tick.peak, "the big moment is louder than a menu tick");
assert.equal(levels.live.state, "running", "the live sound engine is running");
assert.ok(levels.live.peak > 0.01 && levels.live.peak < 0.8, `the live engine puts out a tone (peak ${levels.live.peak})`);

console.log("6b. the full screen button never breaks the game, allowed or not");
await page.keyboard.press("m");
await sleep(250);
await page.click("text=Full screen on or off");
await sleep(500);
await page.click("text=Full screen on or off");
await sleep(500);
await page.keyboard.press("Escape");
await sleep(300);
if ((await ui()).modal) { await page.keyboard.press("Escape"); await sleep(300); } // the first Escape may only have left full screen
assert.equal((await ui()).modal, false);
{
  const a = await st();
  await page.keyboard.down("ArrowUp"); await sleep(300); await page.keyboard.up("ArrowUp");
  assert.ok((await st()).y < a.y, "the game still plays afterwards");
}

console.log("7. resizing in the middle of play");
for (const [w, h] of [[1920, 1080], [1024, 600], [1536, 730], [800, 800]]) {
  await page.setViewportSize({ width: w, height: h });
  await sleep(350);
  const fit = await page.evaluate(() => { const r = window.__toy.world.game.canvas.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, ratio: r.width / r.height }; });
  assert.ok(fit.l >= -0.5 && fit.t >= -0.5 && fit.l + fit.w <= w + 0.5 && fit.t + fit.h <= h + 0.5, `the picture fits ${w}x${h}: ${JSON.stringify(fit)}`);
  assert.ok(Math.abs(fit.ratio - 16 / 9) < 0.01, "and keeps its shape");
  assert.ok(Math.abs(fit.w - w) < 1 || Math.abs(fit.h - h) < 1, "and fills the window one way");
  await page.screenshot({ path: `${out}x04_size_${w}x${h}.png` });
}

console.log("11. a question followed by hands on work is only answered once the work is done");
await page.setViewportSize({ width: 1366, height: 768 });
await sleep(300);
await skip(() => {
  const { session } = window.__toy;
  session.reset();
  const s = session.state;
  s.items.set("item.lantern_damaged", 1); s.flags.add("mill.lantern.taken"); s.flags.add("seen.mill");
  s.x = 12.5 * 32; s.y = 22.6 * 32; s.facing = 2;
  session.refreshHud();
});
await sleep(400);
assert.match((await ui()).prompt, /Talk/);
await page.keyboard.press("Space");
await sleep(350);
await advance();
await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.ask"), null, { timeout: 5000 });
await sleep(350);
await page.locator(".card.ask .opt").nth(0).click();
await sleep(350);
await advance();
await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
await sleep(300);
await page.keyboard.press("Escape"); // walk away from her lesson half way through
await sleep(400);
let half = await st();
assert.ok(!half.flags.some((f) => f.startsWith("voice.")) && !half.flags.includes("q.fetch.started") && half.items["item.lantern_damaged"] === 1, "nothing is half decided: " + half.flags.join(","));
await page.keyboard.press("Space");
await sleep(350);
await advance();
await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.ask"), null, { timeout: 5000 });
assert.ok(true, "she asks again");
await sleep(350);
await page.locator(".card.ask .opt").nth(1).click();
await sleep(350);
await advance();
await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
await page.keyboard.press("Escape");
await sleep(300);

console.log("12. the end card never lets a blank answer slip by unnoticed");
await page.evaluate(() => { window.__sent = null; void window.__toy.ui.end({ minutes: 10, found: 24, total: 24, copy: (a) => { window.__sent = a; return "LOG " + JSON.stringify(a); } }); });
await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.end"), null, { timeout: 5000 });
await sleep(300);
assert.equal(await page.locator(".card.end .nav").count(), 0, "no button is outlined when the card opens, so nothing looks picked");
assert.equal(await page.locator(".card.end .opt.picked").count(), 0);
// answer everything except the first question, the way Leanne's second playtest went
for (let i = 1; i < 6; i++) await page.locator(".card.end .question").nth(i).locator(".opt").nth(0).click();
assert.equal(await page.locator(".card.end .opt.picked").count(), 5);
await page.click("text=Copy my answers and play log");
await sleep(250);
assert.equal(await page.evaluate(() => window.__sent), null, "the first press does not copy while a question is blank");
assert.equal(await page.locator(".card.end .question.missing").count(), 1, "the blank question is marked");
assert.ok(await page.isVisible("text=Some questions have no answer yet"), "and the card says so");
await page.screenshot({ path: `${out}x07_end_card_blank.png` });
// a second press sends it anyway, with the gap named
await page.click("text=Copy my answers and play log");
await sleep(250);
let sent = await page.evaluate(() => window.__sent);
assert.equal(sent.q1, "No answer", "a blank is written into the log as a blank");
assert.equal(Object.keys(sent).filter((k) => /^q[1-6]$/.test(k)).length, 6, "all six questions are in the log");
// picking the answer clears the mark
await page.locator(".card.end .question").nth(0).locator(".opt").nth(0).click();
assert.equal(await page.locator(".card.end .question.missing").count(), 0);
await page.click("text=Copy my answers and play log");
await sleep(250);
sent = await page.evaluate(() => window.__sent);
assert.equal(sent.q1, "Yes");
// the keyboard still reaches every button: the first arrow press puts the cursor on the first answer
await page.keyboard.press("ArrowDown");
await sleep(120);
assert.equal(await page.locator(".card.end .nav").count(), 1, "an arrow key brings the cursor in");
await page.click("text=Keep wandering");
await sleep(300);
assert.equal((await ui()).modal, false);

console.log("errors:", errors);
assert.deepEqual(errors, []);
console.log("EXTRAS PASSED");
await browser.close();
