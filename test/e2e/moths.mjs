// Fights the wickmoths in a real browser from the ?try=moths practice link (D74).
// It checks the facts after every step and saves screenshots to test/e2e/out for a human (or Claude) to look at.
// Usage: npm run build, serve dist on port 4173, then: node test/e2e/moths.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { AUTO_POWER_CARDS } from "./solvers.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const URL_ = (process.env.TOY_URL ?? "http://localhost:4173/") + "?try=moths";
const out = new URL("./out/", import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(AUTO_POWER_CARDS);
const errors = [];
let page;
const shot = (name) => page.screenshot({ path: `${out}moths_${name}.png` });
const m = () => page.evaluate(() => {
  const w = window.__toy.world, s = window.__toy.session.state, mo = w.moths;
  return {
    hp: mo?.hp, left: mo ? mo.sw.moths.filter((x) => x.state !== "gone").length : 0, dizzy: mo ? mo.sw.moths.filter((x) => x.state === "dizzy").length : 0,
    smoke: !!mo?.sw.smoke, d: mo ? Math.hypot(s.x - mo.sw.nestX, s.y - mo.sw.nestY) : 0, busy: window.__toy.session.busy,
    prompt: document.querySelector(".prompt:not([hidden])")?.textContent ?? "", say: document.querySelector(".say:not([hidden]) p")?.textContent ?? "",
    items: Object.fromEntries(s.items), flags: [...s.flags].filter((f) => /moths\.cleared|lantern\.bright/.test(f)),
    xp: Object.fromEntries(s.skills), wave: mo?.sw.wave, waves: mo?.sw.waves.length, between: mo?.sw.between > 0,
    bar: [...document.querySelectorAll(".fightbar:not([hidden]) .fbtn")].map((b) => ({ id: b.dataset.fight, ready: b.classList.contains("ready"), glow: b.classList.contains("glow") })),
  };
});
const open = async () => {
  page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  await page.goto(URL_);
  await page.waitForFunction(() => window.__toy?.session?.started && window.__toy.world.moths && !window.__toy.session.busy, null, { timeout: 20000 });
  await sleep(300);
  // the first meeting explains the fight in two lines (D76): read them through
  await page.waitForFunction(() => /Wickmoths!/.test(document.querySelector(".say:not([hidden]) p")?.textContent ?? ""), null, { timeout: 6000 });
  for (let i = 0; i < 6 && (await page.evaluate(() => !!document.querySelector(".say:not([hidden]) p"))); i++) { await page.keyboard.press("Space"); await sleep(350); }
  await page.waitForFunction(() => !window.__toy.session.busy, null, { timeout: 5000 });
};
/** Walk toward the nest until this close. */
const approach = async (to) => {
  const t0 = Date.now();
  while ((await m()).d > to && Date.now() - t0 < 6000) {
    const dir = await page.evaluate(() => { const w = window.__toy.world, s = window.__toy.session.state; return [w.moths.sw.nestX - s.x, w.moths.sw.nestY - s.y]; });
    const k = Math.abs(dir[0]) > Math.abs(dir[1]) ? (dir[0] > 0 ? "ArrowRight" : "ArrowLeft") : dir[1] > 0 ? "ArrowDown" : "ArrowUp";
    await page.keyboard.down(k); await sleep(90); await page.keyboard.up(k);
  }
};

try {
  console.log("1. the cellar has wickmoths, and a smudge is offered first");
  await open();
  let st = await m();
  assert.equal(st.left, 5); // the first wave (D77)
  assert.equal(st.hp, 3);
  await approach(150);
  st = await m();
  assert.equal(st.prompt, "", "in a fight the bar replaces the prompt");
  assert.ok(st.bar.find((b) => b.id === "smoke")?.ready, "Smudge is ready");
  await shot("01_near");

  console.log("2. standing still near them, a moth takes aim, darts and stings: a heart goes");
  const t0 = Date.now();
  while ((await m()).hp === 3 && Date.now() - t0 < 8000) await sleep(100);
  assert.equal((await m()).hp, 2, "a dart landed");
  await shot("02_stung");

  console.log("3. Smudge wraps the player in smoke for mana: a shield, not a stun");
  const mana0 = await page.evaluate(() => window.__toy.world.moths.mana);
  const apo0 = (await m()).xp["art.apothecary"] ?? 0;
  await page.keyboard.press(String((await m()).bar.findIndex((b) => b.id === "smoke") + 1));
  await sleep(400);
  st = await m();
  assert.ok(st.smoke, "a cloud wraps round the player");
  assert.equal(await page.evaluate(() => window.__toy.world.moths.mana), mana0 - 3, "it cost 3 mana");
  assert.equal(st.dizzy, 0, "smoke does not stun");
  assert.ok((st.xp["art.apothecary"] ?? 0) > apo0, "Apothecary experience");
  await shot("03_smoke");

  console.log("4. the fight bar: a button for each move, Throw and Firebolt among them (D80)");
  st = await m();
  assert.deepEqual(st.bar.map((b) => b.id), ["hum", "smoke", "throw", "bolt", "salve"], "a button for each move");
  assert.ok(await page.evaluate(() => !document.querySelector(".fmana").hidden), "the mana bar shows");
  await shot("04_bar");
  // this run checks the flow, not the robot's dodging: it gets plenty of hearts
  await page.evaluate(() => { window.__toy.world.moths.hp = 99; window.__toy.world.moths.manaMax = 99; window.__toy.world.moths.mana = 99; });

  console.log("4b. a puffball grows on the floor: walk over it and it goes in the Bag; then Swap shows");
  await page.evaluate(() => { const w = window.__toy.world, s = window.__toy.session.state, sp = w.moths.spots[0]; s.x = sp.x; s.y = sp.y; });
  await page.waitForFunction(() => window.__toy.session.state.items.get("item.puffball") === 1, null, { timeout: 3000 });
  assert.ok(await page.evaluate(() => window.__toy.world.moths.spots[0].wait > 0), "the spot is regrowing");
  st = await m();
  assert.ok(st.bar.some((b) => b.id === "swap"), "Swap shows with two kinds to throw");
  await shot("04b_puffball");

  console.log("4c. Swap to the puffball and throw it: spores make moths dizzy");
  for (let i = 0; i < 3 && (await page.evaluate(() => window.__toy.world.throwSel())) !== "item.puffball"; i++) {
    await page.keyboard.press(String((await m()).bar.findIndex((b) => b.id === "swap") + 1)); await sleep(150);
  }
  assert.equal(await page.evaluate(() => window.__toy.world.throwSel()), "item.puffball");
  await approach(40);
  const t2 = Date.now();
  while (!(await page.evaluate(() => window.__toy.world.throwUseful("item.puffball"))) && Date.now() - t2 < 6000) { await approach(25); await sleep(60); }
  await page.keyboard.press(String((await m()).bar.findIndex((b) => b.id === "throw") + 1));
  await sleep(200);
  st = await m();
  assert.ok(st.dizzy > 0, "spores made some dizzy");
  assert.equal(st.items["item.puffball"] ?? 0, 0, "the puffball was thrown");
  await sleep(150);
  await shot("04c_spores");

  console.log("4d. with nothing that burns, Firebolt glows on a dizzy moth, costs mana and cools down");
  await page.evaluate(() => window.__toy.session.state.items.delete("item.spark"));
  const t3 = Date.now();
  while (!(await m()).bar.find((b) => b.id === "bolt")?.glow && Date.now() - t3 < 4000) {
    await page.evaluate(() => window.__toy.world.moths.sw.moths.forEach((x) => { if (x.state !== "gone") { x.state = "dizzy"; x.t = 0; } }));
    await sleep(80);
  }
  const mana1 = await page.evaluate(() => window.__toy.world.moths.mana);
  await page.keyboard.press(String((await m()).bar.findIndex((b) => b.id === "bolt") + 1));
  await sleep(150);
  assert.equal(await page.evaluate(() => window.__toy.world.moths.mana), mana1 - 4, "it cost 4 mana");
  assert.ok(await page.evaluate(() => window.__toy.world.moths.boltCool > 0), "it cools down");
  assert.ok(!(await m()).bar.find((b) => b.id === "bolt")?.ready, "not ready again straight away");
  await shot("04d_bolt");

  console.log("4e. every wave to the end, throwing sparks");
  await page.evaluate(() => { window.__toy.session.state.items.set("item.spark", 60); window.__toy.world.moths.sel = "item.spark"; });
  let sawWave2 = false, sawMother = false, sawGlow = false;
  for (let i = 0; i < 400 && !(await page.evaluate(() => /dust/.test(document.querySelector(".say:not([hidden]) p")?.textContent ?? ""))); i++) {
    st = await m();
    // a word from the lantern or the world can come up mid fight: read it through, as a player would
    if (st.busy && st.say && !/dust/.test(st.say)) { await page.keyboard.press("Space"); await sleep(250); continue; }
    if (st.wave >= 1) sawWave2 = true;
    if (st.wave === st.waves - 1) sawMother = true;
    const ready = st.bar.map((b, k) => ({ ...b, k })).filter((b) => b.ready);
    const pick = ready.find((b) => b.id === "throw" && b.glow) ?? ready.find((b) => b.id === "hum");
    if (pick?.id === "throw") sawGlow = true;
    if (pick) await page.keyboard.press(String(pick.k + 1));
    else if (!st.between && st.d > 30) await approach(25); // into the swarm, so the hum's circle reaches them
    await sleep(150);
    if (i === 6) await shot("05_fighting");
    if (sawMother && i % 20 === 0) await shot("06_mother");
  }
  assert.ok(sawWave2 && sawMother, "every wave came, the Mother last");
  assert.ok(sawGlow, "Throw glowed when it mattered");
  // the last one goes with a word, and the dust
  await page.waitForFunction(() => /dust/.test(document.querySelector(".say:not([hidden]) p")?.textContent ?? ""), null, { timeout: 8000 });
  await shot("07_cleared");
  for (let i = 0; i < 6 && (await m()).busy; i++) { await page.keyboard.press("Space"); await sleep(300); }
  st = await m();
  assert.equal(st.left, 0);
  assert.ok(st.flags.includes("moths.cleared"), "the cellar is clear");
  assert.equal(st.items["item.wickdust"], 1, "wick dust gathered");

  console.log("5. a salve gives back a heart in a fight");
  await page.close();
  await open();
  await approach(150);
  // at one heart left, the salve comes first
  while ((await m()).hp > 1) await sleep(100);
  await sleep(150);
  st = await m();
  assert.ok(st.bar.find((b) => b.id === "salve")?.ready, "Salve is ready once hurt");
  await page.keyboard.press("Space");
  await sleep(300);
  st = await m();
  assert.ok(st.hp >= 2, "healed");
  assert.equal(st.items["item.salve"] ?? 0, 0, "the salve is used up");

  console.log("6. out of hearts: you come to at the Waylodge with everything you had");
  const t1 = Date.now();
  while ((await m()).hp > 0 && (await page.evaluate(() => window.__toy.session.state.zone)) === "alderreach.mill_cellar" && Date.now() - t1 < 20000) await sleep(150);
  await page.waitForFunction(() => window.__toy.session.state.zone === "alderreach.waylodge", null, { timeout: 8000 });
  await shot("06_down");
  assert.equal((await page.evaluate(() => window.__toy.session.state.items.get("item.spark"))), 6, "nothing lost");

  assert.deepEqual(errors, []);
  console.log("MOTHS PASSED");
} catch (e) {
  console.log("FAILED:", e.message, JSON.stringify(await m().catch(() => ({}))));
  await shot("FAIL").catch(() => {});
  process.exitCode = 1;
}
await browser.close();
