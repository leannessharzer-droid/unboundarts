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
 * @param {(x: number, y: number) => Promise<void>} [h.fingerMove] for touch
 */
export function makeSolvers(h) {
  const { page, sleep, toClient } = h;
  const active = () => page.evaluate(() => window.__toy.overlay.active);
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

  const benchState = () => page.evaluate(() => {
    const o = window.__toy.overlay, v = o.view;
    if (!o.active || !v?.st?.marks) return null;
    const st = v.st;
    return { kind: st.kind, step: st.step, cursor: v.cursor, screws: st.screws.map((s, i) => ({ ...s, pos: v.screwPos(i) })), holding: st.holding,
      rust: st.rust.map((r, i) => ({ r, pos: v.spotPos(i) })), glow: st.glow, work: v.work, forge: v.forge, anvil: v.anvil,
      fitted: [...st.fitted], slots: st.fitted.map((_, i) => v.slotPos(i)), tray: st.fitted.map((_, i) => v.trayPos(i)),
      trace: st.trace, stylus: v.stylus, seamNext: (v.seamAt(Math.min(1, st.trace + 0.04)).y - (v.board.y + v.board.h / 2)) / v.board.h,
      seamPts: Array.from({ length: 51 }, (_, i) => v.seamAt(i / 50)) };
  });
  const catchAt = 0.45;
  async function pDown(mode, xy) {
    const [x, y] = await toClient(xy);
    if (mode === "mouse") { await page.mouse.move(x, y); await page.mouse.down(); } else await h.fingerDown(x, y);
  }
  async function pMove(mode, xy) {
    const [x, y] = await toClient(xy);
    if (mode === "mouse") await page.mouse.move(x, y, { steps: 3 }); else await h.fingerMove(x, y);
  }
  async function pUp(mode) {
    if (mode === "mouse") await page.mouse.up(); else await h.fingerUp();
  }
  async function toCursor(i, n, key = "ArrowRight") {
    for (let g = 0; g < n + 1; g++) {
      const c = await page.evaluate(() => window.__toy.overlay.view.cursor);
      if (c === i) return;
      await page.keyboard.press(key);
      await sleep(40);
    }
  }

  /** In normal play there is no screen any more (D68): the work is one press. Returns true if a practice screen opened. */
  async function screenOpened() {
    const opened = await page.waitForFunction(() => window.__toy.overlay.active, null, { timeout: 1200 }).then(() => true, () => false);
    if (!opened) await page.waitForFunction(() => !window.__toy.session.busy, null, { timeout: 8000 }).catch(() => {});
    return opened;
  }

  /** Repair it carefully at the bench, step by step, the way a player would: ease off a caught screw, rub steadily, strike at orange. */
  async function solveMend(mode) {
    if (!(await screenOpened())) return;
    await sleep(400);
    for (let guard = 0; guard < 400; guard++) {
      const s = await benchState();
      if (!s || s.kind === "done") break;
      if (s.kind === "unscrew") {
        const i = s.screws.findIndex((x) => x.out < 1);
        if (mode === "keys") { await toCursor(i, s.screws.length); await page.keyboard.down("e"); } else await pDown(mode, [s.screws[i].pos.x, s.screws[i].pos.y]);
        for (let t = 0; t < 200; t++) {
          await sleep(40);
          const n = await benchState();
          if (!n || n.kind !== "unscrew" || n.screws[i].out >= 1) break;
          const sc = n.screws[i];
          if (sc.rusted && !sc.freed && !sc.stripped && sc.out >= catchAt) {
            // it caught: ease off and go again
            if (mode === "keys") { await page.keyboard.up("e"); await sleep(80); await page.keyboard.down("e"); } else { await pUp(mode); await sleep(80); await pDown(mode, [sc.pos.x, sc.pos.y]); }
          }
        }
        if (mode === "keys") await page.keyboard.up("e"); else await pUp(mode);
        await sleep(80);
      } else if (s.kind === "clean") {
        const i = s.rust.findIndex((x) => x.r > 0);
        if (mode === "keys") {
          await toCursor(i, s.rust.length, "ArrowDown");
          for (let k = 0; k < 14; k++) {
            await page.keyboard.press(k % 2 ? "ArrowLeft" : "ArrowRight");
            await sleep(260);
            const n = await benchState();
            if (!n || n.kind !== "clean" || n.rust[i].r <= 0) break;
          }
        } else {
          const p = s.rust[i].pos;
          await pDown(mode, [p.x - 14, p.y]);
          for (let k = 0; k < 14; k++) {
            await pMove(mode, [p.x + (k % 2 ? -14 : 14), p.y]);
            await sleep(260);
            const n = await benchState();
            if (!n || n.kind !== "clean" || n.rust[i].r <= 0) break;
          }
          await pUp(mode);
        }
      } else if (s.kind === "shape") {
        const mid = (s.work[0] + s.work[1]) / 2;
        if (mode === "keys") await page.keyboard.down("ArrowDown"); else await pDown(mode, [s.forge.x, s.forge.y]);
        for (let t = 0; t < 200; t++) {
          await sleep(30);
          const n = await benchState();
          if (!n || n.glow >= mid) break;
        }
        if (mode === "keys") { await page.keyboard.up("ArrowDown"); await sleep(30); await page.keyboard.press("e"); } else { await pUp(mode); await sleep(30); await pDown(mode, [s.anvil.x, s.anvil.y]); await pUp(mode); }
        await sleep(120);
      } else if (s.kind === "fit") {
        const i = s.fitted.findIndex((f) => !f);
        if (mode === "keys") { await toCursor(i, s.fitted.length); await page.keyboard.press("e"); } else {
          await pDown(mode, [s.tray[i].x, s.tray[i].y]);
          await pMove(mode, [(s.tray[i].x + s.slots[i].x) / 2, (s.tray[i].y + s.slots[i].y) / 2]);
          await pMove(mode, [s.slots[i].x, s.slots[i].y]);
          await pUp(mode);
        }
        await sleep(150);
      } else if (s.kind === "bind") {
        if (mode === "keys") {
          await page.keyboard.down("e");
          let held = null;
          for (let t = 0; t < 600; t++) {
            const n = await benchState();
            if (!n || n.kind !== "bind") break;
            const want = n.seamNext > n.stylus + 0.015 ? "ArrowDown" : n.seamNext < n.stylus - 0.015 ? "ArrowUp" : null;
            if (want !== held) { if (held) await page.keyboard.up(held); if (want) await page.keyboard.down(want); held = want; }
            await sleep(15);
          }
          if (held) await page.keyboard.up(held);
          await page.keyboard.up("e");
        } else {
          const pts = s.seamPts;
          const from = Math.floor(s.trace * 50);
          await pDown(mode, [pts[from].x, pts[from].y]);
          for (let k = from + 1; k < pts.length; k++) { await pMove(mode, [pts[k].x, pts[k].y]); await sleep(15); }
          await pUp(mode);
        }
        await sleep(150);
      }
    }
    await page.waitForFunction(() => !window.__toy.overlay.active, null, { timeout: 8000 });
    await sleep(200);
  }

  const tuneState = () => page.evaluate(() => {
    const o = window.__toy.overlay, v = o.view;
    if (!o.active || !v?.st?.song) return null;
    return { stage: v.st.stage, sung: v.st.sung, song: v.st.song.map((n) => ({ ...n })), cursor: v.cursor, xs: [0, 1, 2, 3, 4].map((i) => v.stringX(i)), y: v.box.y + 130, again: v.again };
  });

  /** Listen, then sing the song back: tap each true note, hold the cracked one. slipFirst: sing a wrong string first and check it falls apart. */
  async function solveTune(mode, { slipFirst = false } = {}) {
    if (!(await screenOpened())) return;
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

  return { solveMend, solveTune, benchState, tuneState, active };
}

/**
 * Level milestone power cards (D73) can come up in the middle of any walk. Most runs are checking something else,
 * so this closes them the way a player would, with the card's own button, after a moment to read it.
 * A run that wants to look at one sets window.__keepPowerCards = true.
 */
export const AUTO_POWER_CARDS = () => {
  setInterval(() => {
    if (window.__keepPowerCards) return;
    const card = document.querySelector(".layer:not([hidden]) .card.unlock");
    const title = card?.querySelector("h2")?.textContent ?? "";
    if (!/level \d+:/i.test(title)) return;
    if (!card.dataset.seenAt) card.dataset.seenAt = String(Date.now());
    else if (Date.now() - Number(card.dataset.seenAt) > 400) card.querySelector("button.primary")?.click();
  }, 150);
};
