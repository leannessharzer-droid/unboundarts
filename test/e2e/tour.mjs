// Takes pictures of places in the real game without playing through it: sets the facts, stands the player
// on a spot and saves what the screen shows. Used for look tests and for checking art.
// Usage: serve dist on port 4173, then: node test/e2e/tour.mjs [name ...]   (no names: every stop)
import { AUTO_POWER_CARDS } from "./solvers.mjs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const URL_ = process.env.TOY_URL ?? "http://localhost:4173/";
const out = process.env.TOUR_OUT ?? new URL("./out/", import.meta.url).pathname;
const road = "alderreach.mill_road", inside = "alderreach.mill_inside", cellar = "alderreach.mill_cellar";
const mended = ["mill.sluice.mended", "yard.pump.mended", "yard.oven.mended"];
const late = [...mended, "mill.lantern.taken", "mill.scrap.taken", "mill.yours", "mill.grain.taken", "mill.flour.made", "bread.baked", "yard.chime.tuned", "mill.stone.tuned", "thrum.friend", "thrum.named", "thrum.name.pip", "sign.hum"];
// each stop: where to stand (tiles), which way to face, and the facts of the world
const STOPS = {
  yard_start: { zone: road, at: [8.5, 23.5], face: 0 },
  yard_late: { zone: road, at: [11.5, 23.2], face: 2, flags: late, caps: ["cap.mend", "cap.tune", "cap.fetch"], items: { "item.lantern": 1 } },
  yard_lodge: { zone: road, at: [16.5, 21.2], face: 2, flags: [...mended, "bread.baked", "yard.chime.tuned"], caps: ["cap.mend", "cap.tune"] },
  greywort: { zone: road, at: [14.5, 13.4], face: 2, flags: [...late, "waylodge.open", "lens.fetched"], caps: ["cap.mend", "cap.tune", "cap.fetch"] },
  lodge_open: { zone: road, at: [18, 21.4], face: 2, flags: [...late, "waylodge.open", "lens.fetched"], caps: ["cap.mend", "cap.tune", "cap.fetch"] },
  lodge_inside: { zone: "alderreach.waylodge", at: [4, 4.6], face: 2, flags: [...late, "waylodge.open", "lens.fetched", "greywort.taken"], caps: ["cap.mend", "cap.tune", "cap.fetch", "cap.brew"], items: { "item.greywort": 1 } },
  sign: { zone: road, at: [8.5, 11.6], face: 2, flags: [...late.filter((f) => f !== "sign.hum"), "sign.mistake"], caps: ["cap.mend", "cap.tune", "cap.fetch"] },
  mill_first: { zone: road, at: [8.5, 12.6], face: 2 },
  mill_wall: { zone: road, at: [7.4, 10.5], face: 2, flags: ["mill.lantern.taken"] },
  mill_open: { zone: road, at: [9.6, 11.4], face: 2, flags: late, caps: ["cap.mend", "cap.tune", "cap.fetch"], items: { "item.lantern": 1 } },
  mill_behind: { zone: road, at: [5.4, 6.5], face: 3 },
  inside_first: { zone: inside, at: [5, 6.2], face: 2, flags: mended, caps: ["cap.mend"], items: { "item.lantern": 1 } },
  inside_late: { zone: inside, at: [6.6, 5.6], face: 3, flags: late, caps: ["cap.mend", "cap.tune", "cap.fetch", "cap.reveal"], items: { "item.lantern_lensed": 1 } },
  cellar_first: { zone: cellar, at: [6.5, 4.4], face: 2, flags: [...mended, "mill.stone.tuned", "mill.lantern.taken"], caps: ["cap.mend", "cap.tune"], items: { "item.lantern": 1 } },
  cellar_late: { zone: cellar, at: [6.5, 3.4], face: 2, flags: [...late, "cellar.deed.read", "lens.fetched"], caps: ["cap.mend", "cap.tune", "cap.fetch", "cap.reveal"], items: { "item.lantern_lensed": 1 } },
};

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const tctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await tctx.addInitScript(AUTO_POWER_CARDS);
const page = await tctx.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(URL_);
await page.waitForFunction(() => !!window.__toy && !!document.querySelector(".card.title"), null, { timeout: 20000 });
await page.keyboard.press("Enter");
await page.waitForTimeout(600);

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(STOPS);
for (const name of names) {
  const stop = STOPS[name];
  if (!stop) throw new Error(`no stop called ${name}`);
  await page.evaluate((st) => {
    const { session, world } = window.__toy;
    const s = session.state;
    s.flags = new Set(["seen.yard", ...(st.flags ?? [])]);
    s.caps = new Set(st.caps ?? []);
    s.items = new Map(Object.entries(st.items ?? {}));
    s.zone = st.zone;
    s.x = st.at[0] * 32;
    s.y = st.at[1] * 32;
    s.facing = st.face ?? 0;
    world.rebuild();
    session.refreshHud();
  }, stop);
  await page.waitForTimeout(stop.wait ?? 900);
  await page.screenshot({ path: `${out}tour_${name}.png` });
  console.log("saved", `${out}tour_${name}.png`);
}
if (errors.length) console.log("errors:", errors);
await browser.close();
