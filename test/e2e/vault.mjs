// Plays the Seedvault and the common field in a real browser from the ?try=vault practice link.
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
const shot = async (name) => { shotN += 1; await page.screenshot({ path: `${out}vault_${String(shotN).padStart(2, "0")}_${name}.png` }); };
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
  await page.waitForFunction((z) => window.__toy.session.state.zone !== z, from, { timeout: 5000 }); // a companion may speak up on arrival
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

await page.goto(URL_ + "?try=vault");
await page.waitForFunction(() => window.__toy?.session?.started, null, { timeout: 15000 });
await sleep(1200);

console.log("1. the Thornback is calm, and the burrow under the rock goes down");
await goTo("obj.hollow.burrow");
await use(/Climb down.*Burrow/);
await page.waitForFunction(() => window.__toy.session.state.zone === "alderreach.seedvault", null, { timeout: 5000 });
await sleep(500);
assert.match(await hearAll(), /old work/); // the lantern knows this place
assert.ok(await has("seen.seedvault"));
await shot("seedvault");

console.log("2. the cabinet is not there yet: mend the seed press and a panel opens");
assert.equal(await page.evaluate(() => window.__toy.kit.routeTo("obj.vault.cabinet")), null);
await goTo("obj.vault.winch");
await use(/Mend.*Seed press/);
await solveMendKeys();
assert.match(await saidText(4000), /panel in the wall slides back/);
await advance();
assert.ok(await has("vault.winch.mended"));
assert.equal(await pic("obj.vault.winch"), "seedpress@mended");

console.log("3. the vault bell: tune it, and the plaque can be heard");
await goTo("obj.vault.plaque");
await use(/Brass plaque/);
assert.match(await hearAll(), /wants to be heard/);
await goTo("obj.vault.bell");
await use(/Vault bell/);
await solveTuneMouse("vaultbell");
await advance();
assert.ok(await has("vault.bell.tuned"));
await goTo("obj.vault.plaque");
await use(/Brass plaque/);
assert.match(await hearAll(), /SOW WHERE THE LIGHT STAYS/);

console.log("4. Reveal finds the drawer, and the seed is taken");
await goTo("obj.vault.cabinet");
await use(/Reveal.*Seed cabinet/);
await advance();
await use(/Seed cabinet/);
await advance();
let s = await st();
assert.equal(s.items["item.seed.sunbarley"], 1);
for (const d of ["disc.seedvault", "disc.vaultbell", "disc.sunbarley"]) assert.ok(s.discovered.includes(d), d);
await shot("seed");

console.log("5. home to the yard: the plot by the old hedge");
await goTo("obj.vault.ladder");
await use(/Climb up/);
await page.waitForFunction(() => window.__toy.session.state.zone === "alderreach.hollow", null, { timeout: 5000 });
await sleep(500);
await leave("exit.wood", "alderreach.wood");
await hearAll(4);
await goTo("obj.wood.ivy"); // the moth catcher remembers how the Hollow ended
await use(/Talk.*Ivy/);
assert.match(await hearAll(), /Thornback let me walk past/);
await leave("exit.road", "alderreach.mill_road");
await hearAll(4);
await goTo("obj.yard.plot");
await use(/Sow.*Bare plot/);
await advance();
assert.ok(await has("field.sown"));
assert.equal(await pic("obj.yard.plot"), "plot@sown");
await use(/Sown plot/);
assert.match(await hearAll(), /ground is cold/);

console.log("6. a lamp hedge beside it keeps the frost off, but nothing grows while you watch");
await goTo("obj.yard.hedge");
await use(/Graft.*Old hedge/);
await hearAll(2);
await pickByText(/glowcap/);
await hearAll();
await sleep(400);
assert.ok(await has("hedge.glow"));
assert.ok(!(await has("field.grown")));
await goTo("obj.yard.plot");
await use(/Sown plot/);
assert.match(await hearAll(), /come back/);

console.log("7. away and back: the field has come up");
await leave("exit.mill_door", "alderreach.mill_inside");
await hearAll(4);
await leave("exit.out", "alderreach.mill_road");
assert.match(await hearAll(), /gold field/);
assert.ok(await has("field.grown"));
assert.equal(await pic("obj.yard.plot"), "plot@grown");
await shot("field");
s = await page.evaluate(() => [...window.__toy.session.state.nodes]);
assert.ok(s.includes("node.botany.sow"), "Sowing learned: " + s.join(","));

console.log("8. reap a sheaf, and Corin grinds it");
await goTo("obj.yard.plot");
await use(/Reap.*Sunbarley field/);
await advance();
assert.equal(await pic("obj.yard.plot"), "plot@reaped");
await goTo("obj.mill.corin");
await use(/Talk.*Corin/);
assert.match(await hearAll(), /sings through the stones/);
assert.equal((await st()).items["item.sunbread"], 1);

console.log("9. Hesper and the sunbread: a market opens in the yard");
await goTo("obj.yard.hesper");
await use(/Talk.*Hesper/);
assert.match(await hearAll(), /Alderreach is waking up/);
assert.ok(await has("market.open"));
await sleep(400);
await shot("market");
await goTo("obj.yard.pell");
await use(/Talk.*Pell/);
assert.match(await hearAll(), /greywort in stock/);
s = await st();
for (const d of ["disc.field", "disc.corin", "disc.market"]) assert.ok(s.discovered.includes(d), d);

console.log("10. save, then load it the way a player would: the yard stays changed");
const before = await st();
await page.evaluate(() => { const s = window.__toy.session; s.practice = false; s.saveNow(); });
await page.goto(URL_);
await page.waitForFunction(() => !!window.__toy && !!document.querySelector(".card.title"), null, { timeout: 20000 });
await page.click('button:text-is("Continue")');
await sleep(1200);
const after = await st();
const norm = (v) => (Array.isArray(v) ? [...v].sort() : v);
for (const k of ["zone", "flags", "items", "caps", "arts"]) assert.deepEqual(norm(after[k]), norm(before[k]), `${k} changed across a load`);
assert.deepEqual(after.discovered, before.discovered);
assert.equal(await pic("obj.yard.plot"), "plot@reaped");
assert.equal(await pic("obj.yard.stall"), "stall"); // the market is still there
assert.ok(after.flags.includes("lantern.awake") && after.flags.some((f) => f.startsWith("lantern.perk.")), "the lantern's upgrade survives a load");
assert.equal(await page.evaluate(() => document.querySelectorAll(".toast").length), 0, "loading must not replay discoveries");
await shot("after_load");
await page.evaluate(() => localStorage.clear());

assert.deepEqual(errors, []);
console.log("VAULT PASSED");
await browser.close();
