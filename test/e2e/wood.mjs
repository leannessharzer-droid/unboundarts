// Plays Thornwick Wood in a real browser from the ?try=wood practice link: meet Wren, learn Botany, take cuttings and graft.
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
const shot = async (name) => { shotN += 1; await page.screenshot({ path: `${out}wood_${String(shotN).padStart(2, "0")}_${name}.png` }); };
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

// one press of Space or E with nothing open must do nothing harmful, so answers use the keyboard like the story test
const pickByText = async (re) => {
  await page.waitForFunction(() => !!document.querySelector(".layer:not([hidden]) .card.ask"), null, { timeout: 5000 });
  const labels = await page.$$eval(".card.ask .opt", (els) => els.map((e) => e.textContent));
  const i = labels.findIndex((l) => re.test(l));
  assert.ok(i >= 0, `no answer like ${re} in ${labels.join(" | ")}`);
  return answer(i);
};

const toClient = (p) => page.evaluate(([x, y]) => {
  const r = window.__toy.world.game.canvas.getBoundingClientRect();
  return [r.left + (x / 640) * r.width, r.top + (y / 360) * r.height];
}, p);
const tune = () => page.evaluate(() => {
  const v = window.__toy.overlay.view;
  if (!v) return null; // the last note locked and the view closed while we looked
  const lg = (f) => Math.log(f / v.def.low) / Math.log(v.def.high / v.def.low);
  return { band: v.st.band, freq: v.st.freq, target: v.def.bands[Math.min(v.st.band, v.def.bands.length - 1)].target, x: v.track.x + lg(v.st.freq) * v.track.w,
    tx: v.track.x + lg(v.def.bands[Math.min(v.st.band, v.def.bands.length - 1)].target) * v.track.w, y: v.track.y, bands: v.def.bands.length, locked: [...v.st.locked] };
});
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

await page.goto(URL_ + "?try=wood");
await page.waitForFunction(() => window.__toy?.session?.started, null, { timeout: 15000 });
await sleep(1200);
console.log("1. the east path is open, and leads into the wood");
await leave("exit.wood", "alderreach.wood");
await shot("wood_arrive");
assert.ok(await has("seen.wood"));

console.log("2. Wren teaches Botany");
await goTo("obj.wood.wren");
await use(/Talk.*Wren/);
assert.match(await hearAll(), /Cut on the slant/);
await closeCard(/New Art: Botany/);
await shot("unlock_botany");
await page.keyboard.press("e");
await sleep(900);
assert.ok((await st()).caps.includes("cap.graft"));

console.log("3. a graft with nothing to graft says so, plainly");
await goTo("obj.wood.stump");
await use(/Graft.*Hedge stump/);
assert.match(await hearAll(), /no cutting/);

console.log("4. cuttings: glowcap spawn and a bramble cane");
await goTo("obj.wood.glowcap");
await use(/glowcap spawn/i);
await advance();
await goTo("obj.wood.bramble");
await use(/bramble cane/i);
await advance();
let s = await st();
assert.equal(s.items["item.cut.glow"], 1);
assert.equal(s.items["item.cut.thorn"], 1);

console.log("5. graft the glow onto the stump: a lamp hedge");
await goTo("obj.wood.stump");
await use(/Graft/);
await hearAll(2);
await pickByText(/glowcap/);
await hearAll();
await sleep(400);
assert.equal(await pic("obj.wood.stump"), "hedgestump@glow");
await shot("lamp_hedge");

console.log("6. the stump will not take a second graft yet");
await goTo("obj.wood.bramble"); // a fresh cane is there again, but one is still in the bag
await goTo("obj.wood.stump");
await use(/Graft/);
assert.match(await hearAll(), /cannot carry two/);

console.log("7. graft the thorn onto Hesper's old hedge: Double graft is learned by doing both");
await leave("exit.road", "alderreach.mill_road");
await goTo("obj.yard.hedge");
await use(/Graft.*Old hedge/);
await hearAll(2);
await pickByText(/bramble/);
await hearAll();
await sleep(600);
assert.equal(await pic("obj.yard.hedge"), "hedgestump@thorn");
s = await page.evaluate(() => [...window.__toy.session.state.nodes]);
assert.ok(s.includes("node.botany.double"), "Double graft learned: " + s.join(","));

console.log("8. a second graft on the lamp hedge: witchlight thorn");
await leave("exit.wood", "alderreach.wood");
await goTo("obj.wood.bramble");
await use(/bramble cane/i);
await advance();
await goTo("obj.wood.stump");
await use(/Graft/);
await hearAll(2);
await pickByText(/as well/);
await hearAll();
await sleep(400);
assert.equal(await pic("obj.wood.stump"), "hedgestump@both");
await shot("witchlight_thorn");
s = await st();
for (const d of ["disc.wood", "disc.glowgraft", "disc.thorngraft", "disc.doublegraft"]) assert.ok(s.discovered.includes(d), d);

console.log("9. Wren notices");
await goTo("obj.wood.wren");
await use(/Talk/);
assert.match(await hearAll(), /Two traits on one root/);
await page.keyboard.press("k");
await sleep(300);
await shot("arts_botany");
assert.match(await page.evaluate(() => document.querySelector(".card.panel")?.textContent ?? ""), /Double graft/);

await page.keyboard.press("Escape");
await sleep(300);

console.log("10. the lantern wakes: Hesper's clue, glowcap spawn and the lantern's own two notes at the Waylodge hearth");
await goTo("obj.wood.glowcap");
await use(/glowcap spawn/i);
await advance();
await leave("exit.road", "alderreach.mill_road");
await goTo("obj.yard.hesper");
await use(/Talk/);
assert.match(await hearAll(), /hearthstone/);
await goTo("obj.yard.lodge_door");
await leave("exit.waylodge_door", "alderreach.waylodge");
await goTo("obj.lodge.hearth");
await use(/Wake the lantern/);
await solveTuneMouse("waking");
assert.match(await hearAll(), /clears its throat/);
await closeCard(/lantern is awake/);
await shot("unlock_lantern");
await page.keyboard.press("e");
await sleep(900);
assert.match(await hearAll(), /Talk to me from your Bag/, "the lantern speaks up by itself");
s = await st();
assert.ok(s.items["item.lantern_awake"] === 1 && !s.items["item.lantern_lensed"] && s.flags.includes("lantern.awake"));

console.log("11. talk to it from the Bag and choose: seek");
await page.keyboard.press("b");
await sleep(300);
await shot("bag_lantern");
await page.click("text=Talk to it");
await sleep(400);
// read the lines until the question comes up, without pressing on the question itself
for (let i = 0; i < 6 && !(await page.isVisible(".card.ask")); i++) { await sleep(200); await page.keyboard.press("Space"); await sleep(250); }
await pickByText(/Seek/);
await hearAll();
assert.ok(await has("lantern.perk.seeker"));
if ((await ui()).modal) { await page.keyboard.press("Escape"); await sleep(300); } // the Bag stays open behind the talk
// out into the yard: the lantern has something to say about the lamp hedge, once
const yardRoute = await page.evaluate(() => window.__toy.kit.routeOut("exit.out"));
await path(...yardRoute.path);
await page.waitForFunction(() => window.__toy.session.state.zone === "alderreach.mill_road", null, { timeout: 5000 });
assert.match(await saidText(), /lamp hedge/i, "the lantern remarks on the hedge");
await hearAll();
await sleep(500);
await shot("seeker_flame");
assert.ok(await page.evaluate(() => window.__toy.session.state.uses.get("any")?.size > 0));
const seek = await page.evaluate(() => window.__toy.world.seekId);
assert.ok(seek, "the Seeker flame points at something");
assert.ok(!(await page.evaluate((id) => window.__toy.session.state.uses.get("any").has(id), seek)), "and never at something already done");

assert.deepEqual(errors, []);
console.log("WOOD PASSED");
await browser.close();
