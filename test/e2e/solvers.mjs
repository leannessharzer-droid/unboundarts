// Shared ways to play Echo Mend and Cracked Song in a real browser, by keys, mouse or touch, the way a player would.
// Each test file passes in its own page helpers.
import assert from "node:assert/strict";

/**
 * @param {object} h
 * @param {import("playwright").Page} h.page
 * @param {(ms: number) => Promise<void>} h.sleep
 * @param {(p: [number, number]) => Promise<[number, number]>} h.toClient game coordinates to page coordinates
 * @param {(x: number, y: number) => Promise<void>} [h.fingerDown] for touch
 * @param {() => Promise<void>} [h.fingerUp] for touch
 */
export function makeSolvers(h) {
  const { page, sleep, toClient } = h;
  const active = () => page.evaluate(() => window.__toy.overlay.active);
  const mendState = () => page.evaluate(() => {
    const o = window.__toy.overlay, v = o.view;
    if (!o.active || !v?.st?.faults) return null;
    return { stage: v.st.stage, faults: [...v.st.faults], fixed: [...v.st.fixed], fading: v.st.clock < v.st.fadedUntil, choices: v.choiceIds, cursor: v.cursorAt,
      pos: Object.fromEntries(v.def.parts.map((p) => [p.id, v.partPos(p.id)])), tier: v.def.tier };
  });
  async function press(mode, xy, holdMs = 60) {
    if (mode === "keys") {
      await page.keyboard.down("e");
      await sleep(holdMs);
      await page.keyboard.up("e");
      return;
    }
    const [x, y] = await toClient(xy);
    if (mode === "mouse") {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await sleep(holdMs);
      await page.mouse.up();
    } else {
      await h.fingerDown(x, y);
      await sleep(holdMs);
      await h.fingerUp();
    }
  }

  /** Name each fault, then set each part in when its place opens. wrongFirst: name a true part first and check it explains itself. */
  async function solveMend(mode, { wrongFirst = false } = {}) {
    await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
    await sleep(500);
    let triedWrong = !wrongFirst;
    for (let guard = 0; guard < 80; guard++) {
      const m = await mendState();
      if (!m) break;
      if (m.stage === "done") { await sleep(200); continue; }
      if (m.stage === "watch") {
        if (m.fading) { await sleep(150); continue; }
        const next = m.faults.find((f) => !m.fixed.includes(f));
        const target = triedWrong ? next : m.choices.find((c) => !m.faults.includes(c));
        const idx = m.choices.indexOf(target);
        if (mode === "keys") {
          const n = m.choices.length;
          for (let k = 0; k < ((idx - m.cursor) % n + n) % n; k++) { await page.keyboard.press("ArrowRight"); await sleep(40); }
          await press("keys");
        } else await press(mode, [m.pos[target].x, m.pos[target].y]);
        await sleep(200);
        if (!triedWrong) {
          triedWrong = true;
          const status = await page.evaluate(() => document.querySelector(".chrome-status")?.textContent ?? "");
          assert.match(status, /moves true/, `naming a true part says so: "${status}"`);
        }
        continue;
      }
      // fit: wait for the ghost to come round to rest, then set it in
      if (mode === "keys") {
        // wait inside the page and press the moment its place opens, so the test's own lag cannot make it miss
        const r = await page.evaluate(() => new Promise((res) => {
          const t0 = performance.now();
          const tick = () => {
            const v = window.__toy.overlay.view;
            if (!v?.st || v.st.stage !== "fit") return res("gone");
            if (v.open) {
              window.dispatchEvent(new KeyboardEvent("keydown", { key: "e", code: "KeyE", bubbles: true }));
              setTimeout(() => window.dispatchEvent(new KeyboardEvent("keyup", { key: "e", code: "KeyE", bubbles: true })), 40);
              return res("pressed");
            }
            if (performance.now() - t0 > 20000) return res("timeout");
            requestAnimationFrame(tick);
          };
          tick();
        }));
        assert.notEqual(r, "timeout", "the place never opened");
      } else {
        await page.waitForFunction(() => window.__toy.overlay.view?.open !== false, null, { timeout: 20000, polling: 20 });
        const v = await mendState();
        if (!v) break;
        await press(mode, [320, 160]);
      }
      await sleep(250);
    }
    await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 6000 });
    await sleep(200);
  }

  const tuneState = () => page.evaluate(() => {
    const o = window.__toy.overlay, v = o.view;
    if (!o.active || !v?.st?.song) return null;
    return { stage: v.st.stage, sung: v.st.sung, song: v.st.song.map((n) => ({ ...n })), cursor: v.cursor, xs: [0, 1, 2, 3, 4].map((i) => v.stringX(i)), y: v.box.y + 130, again: v.again };
  });

  /** Listen, then sing the song back: tap each true note, hold the cracked one. slipFirst: sing a wrong string first and check it falls apart. */
  async function solveTune(mode, { slipFirst = false } = {}) {
    await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 5000 });
    let slipped = !slipFirst;
    for (let guard = 0; guard < 12; guard++) {
      const ok = await page.waitForFunction(() => { const v = window.__toy.overlay.view; return !window.__toy.overlay.active || v?.st?.stage === "sing" || v?.st?.stage === "done"; }, null, { timeout: 20000 }).then(() => true, () => false);
      assert.ok(ok, "the song must end so the player can sing");
      let t = await tuneState();
      if (!t || t.stage === "done") break;
      for (let i = t.sung; i < t.song.length; i++) {
        t = await tuneState();
        if (!t || t.stage !== "sing") break;
        const note = t.song[i];
        const string = slipped ? note.string : (note.string + 1) % 5;
        if (mode === "keys") {
          const d = string - t.cursor;
          for (let k = 0; k < Math.abs(d); k++) { await page.keyboard.press(d > 0 ? "ArrowRight" : "ArrowLeft"); await sleep(30); }
        }
        await press(mode, [t.xs[string], t.y], note.cracked ? 620 : 90);
        await sleep(90);
        if (!slipped) {
          slipped = true;
          const status = await page.evaluate(() => document.querySelector(".chrome-status")?.textContent ?? "");
          assert.match(status, /falls apart/, `a wrong string says so: "${status}"`);
          await sleep(1100); // a breath, then it sings again
          break;
        }
      }
    }
    await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 8000 });
    await sleep(200);
  }

  return { solveMend, solveTune, mendState, tuneState, active };
}
