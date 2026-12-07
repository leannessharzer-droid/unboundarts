// Checks the playtest mode (D75) in a real browser: the game pauses to ask, answers and notes are sent with context,
// typing a note never moves the player, and the mode is invisible without its link.
// Usage: npm run build, serve dist on port 4173, then: node test/e2e/playtest.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.env.TOY_URL ?? "http://localhost:4173/";
const out = new URL("./out/", import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch();
const errors = [];
const posts = [];
const open = async (query, vp = { width: 1280, height: 720 }) => {
  const ctx = await browser.newContext({ viewport: vp });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  // the local server has no function: catch what would be sent
  await page.route("**/api/playtest", async (route) => {
    posts.push(JSON.parse(route.request().postData()));
    await route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' });
  });
  await page.goto(BASE + query);
  await page.waitForFunction(() => window.__toy?.session?.started && !window.__toy.session.busy, null, { timeout: 20000 });
  await sleep(300);
  // the first meeting explains the fight in two lines (D76): read them through
  await page.waitForFunction(() => /Wickmoths!/.test(document.querySelector(".say:not([hidden]) p")?.textContent ?? ""), null, { timeout: 6000 });
  for (let i = 0; i < 6 && (await page.evaluate(() => !!document.querySelector(".say:not([hidden]) p"))); i++) { await page.keyboard.press("Space"); await sleep(350); }
  await page.waitForFunction(() => !window.__toy.session.busy, null, { timeout: 5000 });
  return page;
};

try {
  console.log("1. without its link there is no playtest mode");
  let page = await open("?try=moths");
  assert.equal(await page.locator(".pt-note-btn").count(), 0);
  await page.close();

  console.log("2. with it, a Note to Claude button; typing a note pauses the game and never walks the player");
  page = await open("?try=moths&playtest=fc7");
  assert.equal(await page.locator(".pt-note-btn").count(), 1);
  const before = await page.evaluate(() => [window.__toy.session.state.x, window.__toy.session.state.y]);
  await page.click(".pt-note-btn");
  await page.waitForSelector(".pt-card textarea");
  assert.equal(await page.evaluate(() => window.__toy.session.busy), true, "the game holds still");
  // the moment is snapped before the card: a real picture of the game, not a blank one
  const shotSrc = await page.getAttribute(".pt-shot img", "src");
  assert.match(shotSrc ?? "", /^data:image\/jpeg;base64,/);
  assert.ok(shotSrc.length > 8000, "the picture has something in it");
  assert.equal(await page.locator(".pt-mic").count(), 1, "Chrome can listen, so the Speak button is there");
  await page.keyboard.type("dddd the moths are wasd cute");
  await page.screenshot({ path: `${out}playtest_01_note.png` });
  await page.click(".pt-send");
  await page.waitForSelector(".pt-card", { state: "detached" });
  const after = await page.evaluate(() => [window.__toy.session.state.x, window.__toy.session.state.y]);
  assert.deepEqual(after, before, "typing did not move the player");
  await sleep(300);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].kind, "note");
  assert.match(posts[0].note, /moths are wasd cute/);
  assert.match(posts[0].image ?? "", /^data:image\/jpeg/, "the snapshot is sent with the words");
  assert.equal(posts[0].ctx.zone, "alderreach.mill_cellar");
  assert.ok(posts[0].ctx.build, "the build is attached");

  console.log("3. clearing the moths pauses the game for the check's questions, one at a time");
  await page.evaluate(() => { void window.__toy.session.swarmDone(); });
  for (let i = 0; i < 6 && (await page.locator(".pt-card").count()) === 0; i++) {
    if (await page.evaluate(() => !!document.querySelector(".say:not([hidden]) p"))) await page.keyboard.press("Space");
    await sleep(500);
  }
  const answers = [];
  for (let n = 0; n < 3; n++) {
    await page.waitForSelector(".pt-card .pt-choices button", { timeout: 6000 });
    const q = await page.textContent(".pt-q");
    if (n === 0) await page.screenshot({ path: `${out}playtest_02_question.png` });
    assert.equal(await page.locator(".pt-send").isDisabled(), true, "an answer is needed first");
    // the third: none of the choices fit, so just type an answer
    if (n === 2) await page.fill(".pt-card textarea", "neither really, I want a bigger fight");
    else await page.locator(".pt-choices button").first().click();
    if (n === 1) await page.fill(".pt-card textarea", "loved it");
    assert.equal(await page.locator(".pt-send").isDisabled(), false);
    await page.click(".pt-send");
    // the next question can follow at once, so wait for this one to go rather than for the card to vanish
    await page.waitForFunction((q) => document.querySelector(".pt-q")?.textContent !== q, q, { timeout: 6000 });
    answers.push(q);
  }
  assert.equal(new Set(answers).size, 3, "three different questions");
  const sent = posts.filter((p) => p.kind === "answer");
  assert.equal(sent.length, 3);
  assert.deepEqual(sent.map((p) => p.question), ["understood", "feel", "tool"]);
  assert.equal(sent[1].note, "loved it");
  assert.equal(sent[2].answer, "(own answer)");
  assert.match(sent[2].note, /bigger fight/);
  assert.equal(sent[0].check, "fc7");
  assert.ok(sent[0].ctx.lastEvents.some((e) => /fight swarm/.test(e)), "what just happened is attached");

  console.log("4. an answered question is not asked again after a reload");
  await page.reload();
  await page.waitForFunction(() => window.__toy?.session?.started, null, { timeout: 20000 });
  await page.evaluate(() => { void window.__toy.session.swarmDone(); });
  await sleep(2500);
  assert.equal(await page.locator(".pt-card").count(), 0);

  console.log("5. on a phone held upright the card fits the screen");
  const phone = await open("?try=moths&playtest=fc7", { width: 412, height: 839 });
  await phone.click(".pt-note-btn");
  await phone.waitForSelector(".pt-card");
  const box = await phone.locator(".pt-card").boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 412 && box.y >= 0 && box.y + box.height <= 839, JSON.stringify(box));
  await phone.screenshot({ path: `${out}playtest_03_phone.png` });

  assert.deepEqual(errors, []);
  console.log("PLAYTEST PASSED");
} catch (e) {
  console.log("FAILED:", e.message.split("\n")[0], (e.stack.match(/playtest.mjs:(\d+)/) || [])[1]);
  for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: `${out}playtest_FAIL.png` }).catch(() => {});
  process.exitCode = 1;
}
await browser.close();
