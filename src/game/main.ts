// Start here. Builds the pieces, wires them together and shows the title screen.
import { pickCheck, startPlaytest } from "./playtest";
import Phaser from "phaser";
import "../ui/style.css";
import { rawPack } from "../content";
import { settle, TILE } from "../core/state";
import { UI } from "../ui/ui";
import { Sound } from "./audio";
import { Input, type Btn } from "./input";
import { OverlayScene } from "./scenes/OverlayScene";
import { WorldScene } from "./scenes/WorldScene";
import { Session } from "./session";
import { makeKit } from "./testkit";

const input = new Input();
const sound = new Sound();
const session = new Session(rawPack, sound, input);
// Playtest mode (D75): only on its own link. The game pauses to ask Leanne questions, and a note button is always there.
const playtestParam = new URLSearchParams(location.search).get("playtest");
if (playtestParam !== null) startPlaytest(session, pickCheck(playtestParam));
const ui = new UI(session, input, sound);
session.ui = ui;

const world = new WorldScene(session);
const overlay = new OverlayScene(session);
session.world = world;
// No more hands on screens (D68): using an Art is one press with a burst of its light. The screens stay reachable
// from the practice links only, for testing.
const ART_COLOUR: Record<string, number> = { mend: 0xe7a93e, tune: 0x6fd6c8, grind: 0xe9e1d0, call: 0x6fd6c8, brew: 0xa9d46f };
session.puzzles = {
  run: async (id: string) => {
    const def = session.pack.puzzles.get(id);
    session.sound.play("mended");
    await world.workEffect(ART_COLOUR[def?.type ?? "mend"]);
    return true;
  },
};

input.onFirstGesture = () => sound.unlock();
input.onDevice = (d) => ui.setDevice(d);
ui.setDevice(window.matchMedia("(pointer: coarse)").matches ? "touch" : "keys");
if (window.matchMedia("(pointer: coarse)").matches) input.device = "touch";

// One place decides who hears a button: an open card or menu first, then a hands on interaction, then the world.
input.onPress = (btn: Btn) => {
  if (ui.modal) {
    ui.handle(btn);
    return;
  }
  if (overlay.active) {
    overlay.handle(btn);
    return;
  }
  if (!session.started) return;
  if (world.handle(btn)) return;
  if (session.busy) return;
  ui.handle(btn);
};

/**
 * Practice links that open one screen and nothing else, for a feel check: no walking, no story, no repeats.
 * ?try=mend the seed press (all four bench tools but the screwdriver), ?try=mend1 the yard pump (unscrew and fit),
 * ?try=song the vault bell (Cracked Song, level 4), ?try=song1 the lantern (level 1),
 * ?try=screens every repair and song in the game, easiest first.
 * Practice only: nothing is saved and nothing in the world changes.
 */
const SCREENS: Record<string, string[] | "all"> = {
  mend: ["pz.mend.winch"],
  mend1: ["pz.mend.pump"],
  echo: ["pz.mend.winch"],
  echo1: ["pz.mend.pump"],
  song: ["pz.tune.vaultbell"],
  song1: ["pz.tune.lantern"],
  screens: "all",
};

// Held upright the world shows tall; held sideways or on a laptop it shows wide (D69).
// The practice screens are drawn for a wide view, so they stay wide.
const practice = new URLSearchParams(location.search).get("try") ?? "";
const upright = () => innerHeight > innerWidth && !(practice in SCREENS);
// upright, the view stretches to the phone's own shape so there are no black bands above and below
const size = () => (upright() ? { width: 720, height: Math.round(Math.max(1100, Math.min(1800, (720 * innerHeight) / innerWidth))) } : { width: 1280, height: 720 });
input.onTap = (x, y, phase) => world.tapAt(x, y, phase);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  ...size(),
  backgroundColor: "#14110f",
  banner: false,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: true, pixelArt: false },
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  audio: { noAudio: true },
  scene: [world, overlay],
});
let wasUpright = upright();
let wasSize = size();
const reshape = () => {
  const next = size();
  if (upright() === wasUpright && next.height === wasSize.height) return;
  wasSize = next;
  wasUpright = upright();
  const { width, height } = size();
  game.scale.setGameSize(width, height);
  world.reshaped();
};
addEventListener("resize", reshape);
screen.orientation?.addEventListener?.("change", () => setTimeout(reshape, 150));

/**
 * A link that drops the player straight in front of one new thing to try, for a quick feel check: ?try=bench.
 * It plays the real game from a set point and never saves, so it cannot spoil a real game on the same device.
 */
const TRY: Record<string, { zone: string; spawn: string; at?: [number, number]; flags: string[]; items: Record<string, number>; caps: string[]; arts?: string[] }> = {
  // the yard oven: its hinge pin is gone. Hesper knows who made it, and the maker's spares are in the mill.
  // Thornwick Wood, the day the thrum's paw is healed: the east path is open and Wren is waiting
  wood: {
    zone: "alderreach.mill_road", spawn: "wood_edge", caps: ["cap.mend", "cap.tune", "cap.fetch", "cap.brew", "cap.reveal"], arts: ["art.apothecary"],
    flags: ["seen.yard", "q.fetch.started", "voice.kind", "mill.lantern.taken", "mill.scrap.taken", "yard.pump.mended", "mill.sluice.mended", "seen.mill",
      "seen.mill_inside", "mill.grain.taken", "mill.flour.made", "yard.oven.mended", "bread.baked", "tam.met", "yard.chime.tuned", "mill.stone.tuned", "seen.cellar",
      "cellar.bread.left", "thrum.friend", "lens.fetched", "thrum.named", "thrum.name.pip", "waylodge.open", "greywort.taken", "salve.made", "thrum.paw.healed",
      "chat.hesper.wood", "oven.tin.told", "mill.tin.taken"],
    items: { "item.lantern_lensed": 1 },
  },
  // the Hollow, with a thorn hedge grown on the stump and a salve in the Bag: catch the Thornback, then calm it or drive it out
  hollow: {
    zone: "alderreach.hollow", spawn: "from_wood", at: [9, 8.7], caps: ["cap.mend", "cap.tune", "cap.fetch", "cap.brew", "cap.reveal", "cap.graft", "cap.lantern"],
    arts: ["art.apothecary", "art.botany"],
    flags: ["seen.yard", "q.fetch.started", "voice.kind", "mill.lantern.taken", "mill.scrap.taken", "yard.pump.mended", "mill.sluice.mended", "seen.mill",
      "seen.mill_inside", "mill.grain.taken", "mill.flour.made", "yard.oven.mended", "bread.baked", "tam.met", "yard.chime.tuned", "mill.stone.tuned", "seen.cellar",
      "cellar.bread.left", "thrum.friend", "lens.fetched", "thrum.named", "thrum.name.pip", "waylodge.open", "greywort.taken", "salve.made", "thrum.paw.healed",
      "chat.hesper.wood", "oven.tin.told", "mill.tin.taken", "seen.wood", "stump.glow", "grafted.glow", "hollow.thorn", "grafted.thorn", "moths.gift",
      "chat.wren.map", "chat.wren.glow", "chat.wren.thorn", "lantern.awake", "lantern.perk.wide", "chat.hesper.waking", "said.remark.wake", "said.remark.hollow"],
    items: { "item.lantern_awake": 1, "item.salve": 1, "item.mothmap": 1 },
  },
  // the Seedvault, the day the Thornback was calmed: down the burrow, mend the press, ring the bell, find the seed, then raise the field
  vault: {
    zone: "alderreach.hollow", spawn: "burrow", caps: ["cap.mend", "cap.tune", "cap.fetch", "cap.brew", "cap.reveal", "cap.graft", "cap.lantern"],
    arts: ["art.apothecary", "art.botany"],
    flags: ["seen.yard", "q.fetch.started", "voice.kind", "mill.lantern.taken", "mill.scrap.taken", "yard.pump.mended", "mill.sluice.mended", "seen.mill",
      "seen.mill_inside", "mill.grain.taken", "mill.flour.made", "yard.oven.mended", "bread.baked", "tam.met", "yard.chime.tuned", "mill.stone.tuned", "seen.cellar",
      "cellar.bread.left", "thrum.friend", "lens.fetched", "thrum.named", "thrum.name.pip", "waylodge.open", "greywort.taken", "salve.made", "thrum.paw.healed",
      "chat.hesper.wood", "oven.tin.told", "mill.tin.taken", "seen.wood", "stump.glow", "grafted.glow", "hollow.thorn", "grafted.thorn", "moths.gift",
      "chat.wren.map", "chat.wren.glow", "chat.wren.thorn", "lantern.awake", "lantern.perk.wide", "chat.hesper.waking", "said.remark.wake", "said.remark.hollow",
      "seen.hollow", "beast.note.known", "beast.thorn.seen", "beast.calm", "hollow.clear"],
    items: { "item.lantern_awake": 1, "item.mothmap": 1, "item.cut.glow": 1 },
  },
  // the wickmoths in the mill cellar (D74): late in the story, the wheel humming, two smudge bundles and a salve in the Bag
  moths: {
    zone: "alderreach.mill_cellar", spawn: "ladder", caps: ["cap.mend", "cap.tune", "cap.fetch", "cap.brew", "cap.reveal", "cap.graft", "cap.lantern", "cap.tinker", "cap.smudge"],
    arts: ["art.apothecary", "art.botany"],
    flags: ["seen.yard", "q.fetch.started", "voice.kind", "mill.lantern.taken", "mill.scrap.taken", "yard.pump.mended", "mill.sluice.mended", "seen.mill",
      "seen.mill_inside", "mill.grain.taken", "mill.flour.made", "yard.oven.mended", "bread.baked", "tam.met", "yard.chime.tuned", "mill.stone.tuned", "seen.cellar",
      "cellar.bread.left", "thrum.friend", "lens.fetched", "thrum.named", "thrum.name.pip", "waylodge.open", "greywort.taken", "salve.made", "thrum.paw.healed",
      "chat.hesper.wood", "oven.tin.told", "mill.tin.taken", "seen.wood", "stump.glow", "grafted.glow", "hollow.thorn", "grafted.thorn", "moths.gift",
      "chat.wren.map", "chat.wren.glow", "chat.wren.thorn", "lantern.awake", "lantern.perk.wide", "chat.hesper.waking", "said.remark.wake", "said.remark.hollow",
      "seen.hollow", "beast.note.known", "beast.thorn.seen", "beast.calm", "hollow.clear", "lever.tinkered"],
    items: { "item.lantern_awake": 1, "item.mothmap": 1, "item.smudge": 2, "item.salve": 1 },
  },
  mend: {
    zone: "alderreach.mill_road", spawn: "start", at: [14, 21.4], caps: ["cap.mend"],
    flags: ["seen.yard", "q.fetch.started", "voice.kind", "mill.lantern.taken", "mill.scrap.taken", "yard.pump.mended", "mill.sluice.mended", "seen.mill",
      "seen.mill_inside", "mill.grain.taken", "mill.flour.made", "chat.hesper.mill", "chat.hesper.mill.b", "chat.hesper.wheel"],
    items: { "item.lantern": 1, "item.flour": 1 },
  },
  bench: {
    zone: "alderreach.waylodge", spawn: "door", caps: ["cap.mend", "cap.tune", "cap.fetch", "cap.brew"], arts: ["art.apothecary"],
    flags: ["seen.yard", "q.fetch.started", "voice.kind", "mill.lantern.taken", "mill.scrap.taken", "yard.pump.mended", "mill.sluice.mended", "seen.mill", "seen.mill_inside",
      "mill.grain.taken", "mill.flour.made", "yard.oven.mended", "bread.baked", "tam.met", "yard.chime.tuned", "mill.stone.tuned", "seen.cellar", "cellar.bread.left",
      "thrum.friend", "lens.fetched", "thrum.named", "thrum.name.pip", "waylodge.open", "greywort.taken"],
    items: { "item.lantern": 1, "item.lens": 1, "item.greywort": 1 },
  },
};


async function workshop(which: string[] | "all"): Promise<void> {
  session.practice = true;
  session.startNew();
  session.started = true;
  await world.changeZone("alderreach.waylodge", "door", 2);
  session.refreshHud();
  const names = { mend: "Mend", tune: "Cracked Song" } as Record<string, string>;
  const all = [...session.pack.puzzles.values()];
  const list =
    which === "all"
      ? (["mend", "tune"] as const).flatMap((k) => all.filter((p) => p.type === k).sort((a, b) => ("tier" in a && "tier" in b ? a.tier - b.tier : 0)))
      : which.map((id) => session.pack.puzzles.get(id)!);
  for (const [i, def] of list.entries()) {
    const tier = "tier" in def ? def.tier : 1;
    const count = list.length > 1 ? ` ${i + 1} of ${list.length}` : "";
    await ui.sayAll([`${names[def.type]}${count}: ${session.t(def.titleKey)}. Level ${tier} of 5.`], "Practice");
    await overlay.run(def.id); // practice only: the old hands on screens
  }
  await ui.sayAll([list.length > 1 ? "That is every one. Reload the page to go again." : "Done. Reload the page to try it again."], "Practice");
}

async function start(): Promise<void> {
  await world.ready;
  const shop = SCREENS[new URLSearchParams(location.search).get("try") ?? ""];
  if (shop) return workshop(shop);
  const tryIt = TRY[new URLSearchParams(location.search).get("try") ?? ""];
  if (tryIt) {
    session.practice = true;
    session.startNew();
    const s = session.state;
    for (const f of tryIt.flags) s.flags.add(f);
    for (const c of tryIt.caps) s.caps.add(c);
    for (const [id, n] of Object.entries(tryIt.items)) s.items.set(id, n);
    s.arts.add("art.artifice").add("art.resonance");
    for (const a of tryIt.arts ?? []) s.arts.add(a);
    settle(s, session.pack); // what this point in the story has already learned and found, without a notice for each
    session.started = true;
    await world.changeZone(tryIt.zone, tryIt.spawn, 2);
    if (tryIt.at) {
      s.x = tryIt.at[0] * TILE;
      s.y = tryIt.at[1] * TILE;
    }
    session.refreshHud();
    return;
  }
  const choice = await ui.title(session.hasSave());
  if (choice === "new" || !session.loadSave()) session.startNew();
  session.started = true;
  world.rebuild();
  session.refreshHud();
  session.saveNow();
}
void start();

// A small window into the game for the automated playthrough tests.
(window as any).__toy = { session, world, overlay, ui, kit: makeKit(session) };
