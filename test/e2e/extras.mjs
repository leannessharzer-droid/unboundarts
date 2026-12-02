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
await sleep(300);
await page.keyboard.press("Enter");
await sleep(600);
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
m = await mend();
for (const sl of m.slots.filter((s) => s.state === "broken")) await drag([sl.pos.x, sl.pos.y], [sl.pos.x + 70, sl.pos.y + 60]);
for (let guard = 0; guard < 8; guard++) {
  if (!(await page.evaluate(() => window.__toy.overlay.active))) break;
  m = await mend();
  const part = m.parts.find((p) => !p.placed);
  if (!part) break;
  const slot = m.slots.find((s) => s.shape === part.shape && s.state === "empty");
  // drop it a little off centre and without turning it: the easier setting must take it anyway
  await drag([part.pos.x, part.pos.y], [slot.pos.x + 30, slot.pos.y + 18]);
  const after = (await page.evaluate(() => window.__toy.overlay.active)) ? await mend() : null;
  const seated = after?.parts.find((p) => p.id === part.id);
  if (seated) assert.ok(seated.placed, "the easier setting seats a part dropped nearby, whichever way it lies");
}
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
await skip(() => { const s = window.__toy.session.state; s.x = 11.5 * 32; s.y = 25.5 * 32; s.facing = 0; });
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

console.log("5. a gamepad walks and presses");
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
  for (const name of ["tick", "page", "turn", "take", "snap", "wrong", "pull", "step_away", "mended", "locked", "discovery", "unlock", "open"]) res[name] = await render(2, (s) => s.play(name));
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

console.log("errors:", errors);
assert.deepEqual(errors, []);
console.log("EXTRAS PASSED");
await browser.close();
