// Start here. Builds the pieces, wires them together and shows the title screen.
import Phaser from "phaser";
import "../ui/style.css";
import { rawPack } from "../content";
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
const ui = new UI(session, input, sound);
session.ui = ui;

const world = new WorldScene(session);
const overlay = new OverlayScene(session);
session.world = world;
session.puzzles = overlay;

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

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  width: 1280,
  height: 720,
  backgroundColor: "#14110f",
  banner: false,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: true, pixelArt: false },
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  audio: { noAudio: true },
  scene: [world, overlay],
});

async function start(): Promise<void> {
  await world.ready;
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
