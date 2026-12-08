// The world on screen: the ground, everything standing on it, the player and the always on Senses.
// This file only shows what the rules decide. It never decides a rule itself.
import Phaser from "phaser";
import type { Cond, ObjectDef, ZoneDef } from "../../core/schema";
import { anchorOf, DEFAULT_REACH, exitUnder, moveBy, solidBoxes, type Box } from "../../core/grid";
import { flood, nearestReachable, pathTo } from "../../core/path";
import { actionsFor, activeAffords, companionOf, isVisible, sensesOn, type Action } from "../../core/resolver";
import { allHold, logEvent, placeAt, TILE } from "../../core/state";
import { skillLevel } from "../../core/skills";
import { BEAST, beastOpen, flare, humAt, newBeast, stepBeast, treat, type Beast } from "../../core/creature";
import { BOLT, DEFAULT_WAVES, MANA, SWARM, THROW_COOL_MS, manaMax, burstSwarm, cleared, humReady, humSwarm, left as mothsLeft, newSwarm, smokeSwarm, stepSwarm, throwTarget, toCome, type Swarm } from "../../core/swarm";
import type { Btn } from "../input";
import { N, SENSE_COLOUR, type SenseColour } from "../palette";
import { frame as artFrameOf, frameNames, GROUND_URL, pictureOf, THINGS_URL } from "../art";
import { paintDarkness, paintGround, rnd } from "../paint";
import type { Session, WorldView } from "../session";
import { frameOf, SHEET_URL, SHEETS } from "../sprites";

const STEP = 1000 / 60;
const SPEED = 118; // pixels a second
const ZOOM = 2;
type FightVerb = "treat" | "flare" | "hum" | "smoke" | "salve" | "closer" | "throw" | "bolt" | "swap";
import type { FightButton } from "../../ui/ui";
type G = Phaser.GameObjects.Graphics;
type Img = Phaser.GameObjects.Image;
type Cameo = NonNullable<ZoneDef["cameos"]>[number];
type Scenery = NonNullable<ZoneDef["scenery"]>[number];
const THINGS = "things", GROUND = "ground";
const VOID = 0x0b0a09, OUTDOORS = 0x14110f;

/** Things further down the screen are drawn over things further up. Everything standing in the world sits between 3 and 4. */
const depthOf = (y: number) => 3 + Phaser.Math.Clamp(y + 200, 0, 9000) / 10000;
/** Pixel art must land on whole screen pixels or it shimmers. The camera doubles everything, so a half is a whole. */
const snap = (v: number) => Math.round(v * 2) / 2;
const sheetKey = (name: string) => `spr:${name}`;

export class WorldScene extends Phaser.Scene implements WorldView {
  ready: Promise<void>;
  private markReady!: () => void;
  private zone!: ZoneDef;
  private ground!: Phaser.GameObjects.Image;
  private groundLive: Phaser.Textures.CanvasTexture | null = null; // the ground on screen, which the mill race changes as it fills
  private groundWet: HTMLCanvasElement | null = null;
  private raceShown = 0; // how many tiles of the race already show water
  private darkImg!: Phaser.GameObjects.Image;
  private gWater!: G;
  private objG = new Map<string, G>(); // one drawing surface for each thing, so things and people sort by where they stand
  private objImg = new Map<string, Img>(); // the people, from their character sheets
  private objArt = new Map<string, Img>(); // the things, from the art table
  private trees: Img[] = [];
  private scenery: { def: Scenery; imgs: Img[] }[] = [];
  private gShadow!: G;
  private gGlow!: G;
  private playerImg!: Img;
  private compImg!: Img; // the friend who follows
  private guestImg!: Img; // a creature passing through: being called out, or darting past
  private loafImg!: Img; // bread left on the floor for something shy
  private loafShown = false;
  private tops = new Map<string, number>(); // the top edge of each thing's picture, so names and markers clear it
  private signs = new Map<string, Phaser.GameObjects.Text>(); // words painted on a board: the name the player chose
  private gDark!: G;
  private gSense!: G;
  /** The thing the Seeker flame points at, for the tests. */
  seekId: string | null = null;
  private gFx!: G;
  private labels = new Map<string, { text: Phaser.GameObjects.Text; key: string }>();
  private labelAbove = new Set<string>(); // things whose name has moved above them to stay clear of the player
  private objects: ObjectDef[] = [];
  private boxes: Box[] = [];
  private waterTiles: [number, number][] = [];
  private raceTiles: [number, number][] = [];
  private acc = 0;
  private now = 0;
  private inAreas = new Set<string>();
  private flagTimes = new Map<string, number>();
  private senseSince = new Map<number, number>();
  private pulses: { t0: number; colour: number }[] = [];
  private target: { obj: ObjectDef; actions: Action[] } | null = null;
  private cam = { x: 0, y: 0 };
  private darkAlpha = 0;
  private walkMs = 0;
  private moving = false;
  private comp = { x: 0, y: 0, facing: 0, moving: false, placed: false, walkMs: 0, alpha: 1, perk: false };
  /** A creature that can fight, in this place, and the player's side of it. Hearts live only as long as the fight. */
  fight: { def: NonNullable<ZoneDef["creature"]>; beast: Beast; img: Img; hp: number; inv: number; push: { x: number; y: number; ms: number } | null; rng: () => number } | null = null;
  /** The wickmoths, when the zone has them (D74). Hearts work as in the Thornback fight. */
  moths: {
    def: NonNullable<ZoneDef["swarm"]>; sw: Swarm; hp: number; inv: number; mana: number; manaMax: number; manaT: number;
    sel: string | null; throwCool: number; boltCool: number; // what the player throws, and the breath before the next throw or bolt (D80)
    spots: { x: number; y: number; item: string; regrowMs: number; wait: number }[]; // things growing on the floor: wait 0 means ready to pick up
  } | null = null;
  /** Short animations for fight moves, so every move is seen to do something (D76). */
  private fx: { kind: "hum" | "toss" | "flare" | "leave" | "throw" | "bolt"; x: number; y: number; x2?: number; y2?: number; t0: number; effect?: "fire" | "stun"; r?: number }[] = [];
  private trail: { x: number; y: number }[] = [];
  private visit: { obj: ObjectDef; phase: "go" | "in" | "wait" | "out"; t0: number; done: () => void } | null = null;
  private cameo: { def: Cameo; t0: number } | null = null;
  private callSpot: { x: number; y: number } | null = null;
  private lastCallProgress = 0;
  private leaving = false; // walking through a way out: the fade is running
  private fade = { alpha: 0, from: 0, to: 0, t0: 0, dur: 1, done: null as (() => void) | null };
  private lastSave = 0;

  constructor(private session: Session) {
    super("world");
    this.ready = new Promise((r) => (this.markReady = r));
  }

  preload(): void {
    for (const [name, info] of Object.entries(SHEETS)) {
      this.load.spritesheet(sheetKey(name), SHEET_URL[name]!, { frameWidth: info.w, frameHeight: info.h });
    }
    this.load.image(THINGS, THINGS_URL);
    this.load.image(GROUND, GROUND_URL);
  }

  /** A picture from the art table, standing with its foot point on a spot of the map. */
  private place(img: Img, name: string, x: number, y: number, depth: number): Img {
    const f = artFrameOf(name)!;
    return img.setFrame(name).setOrigin(f.footX / f.w, f.footY / f.h).setPosition(snap(x), snap(y)).setDepth(depth);
  }

  private sprite(name: string): Img {
    const info = SHEETS[name]!;
    return this.add.image(0, 0, sheetKey(name), 0).setOrigin(0.5, info.foot / info.h).setVisible(false);
  }

  create(): void {
    this.cameras.main.setZoom(ZOOM);
    // The shapes are drawn smooth. The pixel art must not be: each sheet keeps its hard edges.
    for (const name of Object.keys(SHEETS)) this.textures.get(sheetKey(name)).setFilter(Phaser.Textures.FilterMode.NEAREST);
    const things = this.textures.get(THINGS);
    things.setFilter(Phaser.Textures.FilterMode.NEAREST);
    for (const name of frameNames()) {
      const f = artFrameOf(name)!;
      things.add(name, 0, f.x, f.y, f.w, f.h);
    }
    this.ground = this.add.image(0, 0, "__DEFAULT").setOrigin(0, 0).setDepth(0);
    this.gWater = this.add.graphics().setDepth(1);
    this.gShadow = this.add.graphics().setDepth(depthOf(-140)); // over flat things on the ground, under everything standing
    this.gGlow = this.add.graphics();
    this.playerImg = this.sprite("player");
    this.compImg = this.sprite("thrum");
    this.guestImg = this.sprite("thrum");
    this.loafImg = this.add.image(0, 0, THINGS).setVisible(false);
    this.textures.addCanvas("dark", paintDarkness(256, 112));
    this.darkImg = this.add.image(0, 0, "dark").setDepth(7).setAlpha(0);
    this.gDark = this.add.graphics().setDepth(7);
    this.gSense = this.add.graphics().setDepth(8);
    this.gFx = this.add.graphics().setDepth(10);
    this.buildZone();
    this.markReady();
  }

  // ------------------------------------------------------------------ building a zone
  private buildZone(): void {
    const { pack, state } = this.session;
    this.zone = pack.zones.get(state.zone)!;
    this.cameras.main.setBackgroundColor(this.zone.inside ? VOID : OUTDOORS);
    this.buildGround();
    this.objects = pack.objectsByZone.get(this.zone.id) ?? [];
    for (const l of this.labels.values()) l.text.destroy();
    this.labels.clear();
    for (const g of this.objG.values()) g.destroy();
    this.objG.clear();
    for (const img of this.objImg.values()) img.destroy();
    this.objImg.clear();
    for (const img of this.objArt.values()) img.destroy();
    this.objArt.clear();
    this.tops.clear();
    for (const t of this.signs.values()) t.destroy();
    this.signs.clear();
    for (const img of this.trees) img.destroy();
    for (const sc of this.scenery) for (const img of sc.imgs) img.destroy();
    this.buildScenery();
    this.fight?.img.destroy();
    this.fight = null;
    const cr = this.zone.creature;
    if (cr && allHold(state, cr.when) && SHEETS[cr.sprite]) {
      let seed = 7;
      const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      this.fight = { def: cr, beast: newBeast(cr.at), img: this.sprite(cr.sprite).setVisible(true), hp: 3, inv: 0, push: null, rng };
    }
    this.moths = null;
    const sw = this.zone.swarm;
    if (sw && allHold(state, sw.when)) {
      // how much mana you hold grows with the levels of every Art you know (D78)
      const max = manaMax([...state.arts].map((a) => skillLevel(state, a)));
      this.moths = { def: sw, sw: newSwarm(sw.at, sw.waves ?? DEFAULT_WAVES), hp: 3, inv: 0, mana: max, manaMax: max, manaT: 0, sel: null, throwCool: 0, boltCool: 0, spots: sw.spots.map((sp) => ({ x: (sp.at[0] + 0.5) * TILE, y: (sp.at[1] + 0.5) * TILE, item: sp.item, regrowMs: sp.regrowMs, wait: 0 })) };
    }
    // the first time, a few plain words on how this fight works (D76)
    if (this.moths && !state.flags.has("moths.intro")) this.time.delayedCall(500, () => void this.session.swarmIntro());
    this.comp.placed = false;
    this.trail = [];
    this.cameo = null;
    this.guestImg.setVisible(false);
    if (this.visit) {
      const v = this.visit;
      this.visit = null;
      v.done();
    }
    for (const o of this.objects) {
      this.objG.set(o.id, this.add.graphics());
      if (o.look.sprite && SHEETS[o.look.sprite]) this.objImg.set(o.id, this.sprite(o.look.sprite));
      if (o.look.art) this.objArt.set(o.id, this.add.image(0, 0, THINGS).setVisible(false));
      if (o.look.special === "sign") {
        this.signs.set(o.id, this.add.text(0, 0, "", {
          fontFamily: "Georgia, 'Times New Roman', serif", fontStyle: "bold", fontSize: "7px", color: "#4a2c1c", align: "center", lineSpacing: -2,
          wordWrap: { width: 34 },
        }).setOrigin(0.5, 0.5).setResolution(6).setVisible(false));
      }
      const text = this.add.text(0, 0, "", { fontFamily: "system-ui, sans-serif", fontSize: "8px", color: "#f0e7d6", stroke: "#1d1a17", strokeThickness: 3 })
        .setOrigin(0.5, 0).setDepth(9).setResolution(4).setAlpha(0);
      this.labels.set(o.id, { text, key: "" });
    }
    this.waterTiles = [];
    const race: [number, number][] = [];
    this.zone.rows.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch === "~") this.waterTiles.push([c, r]);
      if (ch === "c") race.push([c, r]);
    }));
    // Order the race from its head, where it leaves the stream, so the water can run down it.
    const isWater = (c: number, r: number) => this.zone.rows[r]?.[c] === "~";
    const head = race.find(([c, r]) => isWater(c, r - 1) || isWater(c - 1, r) || isWater(c + 1, r) || isWater(c, r + 1));
    this.raceTiles = [];
    if (head) {
      const left = new Set(race.map(([c, r]) => `${c},${r}`));
      let cur: [number, number] | undefined = head;
      while (cur) {
        this.raceTiles.push(cur);
        left.delete(`${cur[0]},${cur[1]}`);
        const [c, r]: [number, number] = cur;
        cur = ([[c, r + 1], [c + 1, r], [c - 1, r], [c, r - 1]] as [number, number][]).find(([cc, rr]) => left.has(`${cc},${rr}`));
      }
    }
    this.inAreas.clear();
    this.target = null;
    this.leaving = false;
    this.snapCamera();
  }

  /** The ground picture of this zone. A zone with a mill race keeps a second one with water in it, shown tile by tile as the race fills. */
  private buildGround(): void {
    const zone = this.zone;
    const sheet = this.textures.get(GROUND).getSourceImage() as HTMLImageElement;
    const key = `ground:${zone.id}`;
    if (this.textures.exists(key)) this.textures.remove(key);
    const dry = paintGround(zone, sheet, false);
    this.groundLive = this.textures.addCanvas(key, dry)!;
    this.groundLive.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.groundWet = zone.raceFlag ? paintGround(zone, sheet, true) : null;
    this.raceShown = 0;
    this.ground.setTexture(key);
  }

  /** Trees for every tree on the map, and the pictures the zone lists as scenery. Each sorts by where it stands. */
  private buildScenery(): void {
    this.trees = [];
    this.scenery = [];
    this.zone.rows.forEach((row, r) => [...row].forEach((ch, c) => {
      if (ch !== "t") return;
      const name = rnd(c, r, 3) > 0.75 ? "tree2" : "tree";
      const x = (c + 0.5) * TILE + Math.round((rnd(c, r, 4) - 0.5) * 8), y = (r + 1) * TILE + Math.round((rnd(c, r, 5) - 0.5) * 8);
      const img = this.place(this.add.image(0, 0, THINGS), name, x, y, depthOf(y - 6));
      img.setFlipX(rnd(c, r, 6) > 0.5);
      this.trees.push(img);
    }));
    for (const def of this.zone.scenery ?? []) {
      const imgs: Img[] = [];
      for (let i = 0; i < (def.span ?? 1); i++) {
        const x = (def.at[0] + i) * TILE, y = def.at[1] * TILE;
        imgs.push(this.place(this.add.image(0, 0, THINGS), def.art, x, y, def.flat ? 2 : depthOf(y - 4)));
      }
      this.scenery.push({ def, imgs });
    }
  }

  rebuild(): void {
    this.flagTimes.clear();
    this.senseSince.clear();
    this.pulses = [];
    this.callSpot = null;
    this.buildZone();
  }

  changeZone(zone: string, spawn: string, face?: number): Promise<void> {
    return new Promise((resolve) => {
      this.startFade(1, 170, () => {
        placeAt(this.session.state, this.session.pack, zone, spawn);
        if (face !== undefined) this.session.state.facing = face;
        this.buildZone();
        this.startFade(0, 240, resolve);
      });
    });
  }

  private startFade(to: number, dur: number, done: () => void): void {
    this.fade = { alpha: this.fade.alpha, from: this.fade.alpha, to, t0: this.now, dur, done };
  }

  flagSet(id: string): void {
    this.flagTimes.set(id, this.now);
    if (id === this.zone.raceFlag) this.session.sound.play("open");
    const cameo = (this.zone.cameos ?? []).find((c) => c.onFlag === id);
    if (cameo && SHEETS[cameo.sprite]) {
      this.cameo = { def: cameo, t0: this.now };
      this.guestImg.setTexture(sheetKey(cameo.sprite));
      this.session.sound.play("skitter");
    }
  }

  /** The friend goes to a thing, vanishes into it for a moment and comes back. Resolves when it is out again. */
  /**
   * Using an Art on something is one press (D68): a burst of the Art's light on the thing, a sound, and it is done.
   * The colour follows the Art: amber for Artifice, teal for Resonance, moss for growing things, violet for the rest.
   */
  workEffect(colour = 0xe7a93e): Promise<void> {
    const s = this.session.state;
    const at = this.target ? anchorOf(this.target.obj) : { x: s.x, y: s.y - 10 };
    return new Promise((resolve) => {
      for (let i = 0; i < 3; i++) {
        const ring = this.add.circle(at.x, at.y, 5, colour, 0).setStrokeStyle(2, colour, 0.95).setDepth(9000);
        this.tweens.add({ targets: ring, scale: 5 + i * 1.5, alpha: 0, duration: 520 + i * 120, delay: i * 90, ease: "Cubic.easeOut", onComplete: () => ring.destroy() });
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2, spark = this.add.circle(at.x, at.y, 1.6, 0xfff3c8, 1).setDepth(9001);
        this.tweens.add({ targets: spark, x: at.x + Math.cos(a) * 22, y: at.y + Math.sin(a) * 16 - 6, alpha: 0, duration: 480, ease: "Quad.easeOut", onComplete: () => spark.destroy() });
      }
      this.time.delayedCall(560, resolve);
    });
  }

  companionVisit(objId: string): Promise<void> {
    const obj = this.objects.find((o) => o.id === objId);
    if (!obj || !this.comp.placed || this.visit) return Promise.resolve();
    return new Promise((done) => {
      this.visit = { obj, phase: "go", t0: this.now, done };
    });
  }

  sensePulse(colour: SenseColour): void {
    const c = SENSE_COLOUR[colour];
    this.pulses.push({ t0: this.now, colour: c });
    this.senseSince.set(c, this.now);
  }

  /** Milliseconds since something changed while the player watched, or forever if it was already so. */
  private since(conds: Cond[] | undefined): number {
    for (const c of conds ?? []) {
      if ("flag" in c) {
        const t = this.flagTimes.get(c.flag);
        if (t !== undefined) return this.now - t;
      }
    }
    return Infinity;
  }

  private stateOf(o: ObjectDef): { state: string; since: number; labelKey: string | undefined } {
    const s = this.session.state;
    const st = o.states?.find((x) => allHold(s, x.when));
    return { state: st?.state ?? "", since: st ? this.since(st.when) : Infinity, labelKey: st?.labelKey ?? o.look.labelKey };
  }

  // ------------------------------------------------------------------ a creature that can fight
  /** What stands at a point, for the creature: solid ground and things, or a thorn hedge that catches a charge. */
  private beastAt(x: number, y: number): "solid" | "thorn" | null {
    const s = this.session.state, f = this.fight!;
    const col = Math.floor(x / TILE), row = Math.floor(y / TILE);
    if (f.def.thornHost) {
      const host = this.session.pack.objects.get(f.def.thornHost);
      if (host && isVisible(host, s) && ["thorn", "both"].includes(this.stateOf(host).state)) {
        const [w, h] = host.size ?? [1, 1];
        if (x > host.at[0] * TILE - 6 && x < (host.at[0] + w) * TILE + 6 && y > host.at[1] * TILE - 6 && y < (host.at[1] + h) * TILE + 6) return "thorn";
      }
    }
    const ch = this.zone.rows[row]?.[col];
    if (!ch || !"gpse".includes(ch)) return "solid";
    for (const b of this.boxes) if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return "solid";
    return null;
  }

  private stepFight(dt: number): void {
    const f = this.fight!, s = this.session.state, snd = this.session.sound;
    f.inv = Math.max(0, f.inv - dt);
    const ev = stepBeast(f.beast, { player: { x: s.x, y: s.y }, at: (x: number, y: number) => this.beastAt(x, y), rnd: f.rng }, dt);
    if (ev === "warn") snd.play("wrong");
    else if (ev === "charge") snd.play("pull");
    else if (ev === "stuck") snd.play("snap");
    else if (ev === "shake") snd.play("tick");
    else if (ev === "hit" && f.inv === 0) {
      snd.play("wrong");
      f.hp -= 1;
      f.inv = 1300;
      f.push = { x: f.beast.dirX * 150, y: f.beast.dirY * 150, ms: 260 };
      if (f.hp <= 0) void this.session.knockedOut();
    }
    if (f.push) {
      const k = Math.min(dt, f.push.ms) / 1000;
      moveBy(this.zone, s, this.boxes, f.push.x * k, f.push.y * k);
      f.push.ms -= dt;
      if (f.push.ms <= 0) f.push = null;
    }
  }

  /** The fight verbs the player has right now, best first. Each comes from an Art or a tool, never from a weapon. */
  private fightVerbs(): { id: FightVerb; labelKey: string }[] {
    if (this.mothsNear()) return this.mothVerbs();
    const f = this.fight;
    if (!f || f.beast.state === "fled" || f.beast.state === "calm") return [];
    const s = this.session.state, b = f.beast, d = Math.hypot(b.x - s.x, b.y - s.y);
    const out: { id: FightVerb; labelKey: string }[] = [];
    const lantern = this.hasLantern();
    const heal = this.fightItem("heal");
    if (heal && f.hp === 1) out.push({ id: "salve", labelKey: "verb.fight.salve" }); // nearly down: mend first
    if (beastOpen(b) && d < BEAST.reach) {
      if (s.flags.has(f.def.thornFlag) && s.items.has(f.def.treatItem)) out.push({ id: "treat", labelKey: "verb.treat" });
      if (lantern) out.push({ id: "flare", labelKey: "verb.flare" });
    }
    if (!beastOpen(b) && s.caps.has("cap.tune") && s.flags.has(f.def.noteFlag) && d < BEAST.reach * 1.6 && ["roam", "warn", "shake"].includes(b.state)) out.push({ id: "hum", labelKey: "verb.fight.hum" });
    if (heal && f.hp === 2) out.push({ id: "salve", labelKey: "verb.fight.salve" });
    return out;
  }

  private hasLantern(): boolean {
    const s = this.session.state;
    return ["item.lantern", "item.lantern_lensed", "item.lantern_awake"].some((i) => s.items.has(i));
  }
  /** Something in the Bag with a job in a fight (D74): a smudge bundle for smoke, a salve to heal. */
  private fightItem(job: "throw" | "heal"): string | undefined {
    const s = this.session.state;
    return [...s.items.keys()].find((i) => this.session.pack.items.get(i)?.fight === job);
  }
  /** Everything in the Bag that can be thrown (D80), in a steady order: fire first, the smallest fire first, then the rest. */
  private throwables(): string[] {
    const s = this.session.state, pack = this.session.pack;
    const rank = (id: string) => { const b = pack.items.get(id)!.burst!; return (b.effect === "fire" ? 0 : 100) + b.radius; };
    return [...s.items.keys()].filter((i) => pack.items.get(i)?.fight === "throw" && (s.items.get(i) ?? 0) > 0).sort((a, b) => rank(a) - rank(b));
  }
  /** The thing the player throws next: the one they picked, while they still have it, else the first. */
  private throwSel(): string | undefined {
    const m = this.moths, list = this.throwables();
    if (m?.sel && list.includes(m.sel)) return m.sel;
    return list[0];
  }
  /** The Firebolt matters when a reeling moth is the target and nothing in the Bag burns (D80). */
  private boltUseful(): boolean {
    const m = this.moths!, s = this.session.state, tg = throwTarget(m.sw, { x: s.x, y: s.y });
    const fireInBag = this.throwables().some((i) => this.session.pack.items.get(i)!.burst!.effect === "fire");
    return !fireInBag && !!tg && m.sw.moths.some((x) => x.state === "dizzy" && x.x === tg.x && x.y === tg.y);
  }
  /** Would throwing this right now do something useful. Fire wants a reeling moth in reach; spores want one that is not. */
  private throwUseful(item: string): boolean {
    const m = this.moths!, s = this.session.state, b = this.session.pack.items.get(item)!.burst!;
    const t = throwTarget(m.sw, { x: s.x, y: s.y });
    if (!t) return false;
    const near = m.sw.moths.filter((x) => x.state !== "gone" && Math.hypot(x.x - t.x, x.y - t.y) <= b.radius);
    return b.effect === "fire" ? near.some((x) => x.state === "dizzy") : near.some((x) => x.state !== "dizzy");
  }

  // ------------------------------------------------------------------ wickmoths (D74)
  private mothsNear(): boolean {
    const m = this.moths;
    if (!m || cleared(m.sw)) return false;
    const s = this.session.state;
    return Math.hypot(m.sw.nestX - s.x, m.sw.nestY - s.y) < 190;
  }

  private mothVerbs(): { id: FightVerb; labelKey: string }[] {
    const m = this.moths!, s = this.session.state, p = { x: s.x, y: s.y };
    const out: { id: FightVerb; labelKey: string }[] = [];
    const heal = this.fightItem("heal");
    if (heal && m.hp === 1) out.push({ id: "salve", labelKey: "verb.fight.salve" });
    const sel = this.throwSel(), target = throwTarget(m.sw, p), canThrow = !!sel && !!target && m.throwCool <= 0;
    const dizzyTarget = !!target && m.sw.moths.some((x) => x.state === "dizzy" && x.x === target.x && x.y === target.y);
    const canBolt = this.hasLantern() && m.mana >= MANA.bolt && m.boltCool <= 0 && !!target;
    if (canThrow && this.throwUseful(sel!)) out.push({ id: "throw", labelKey: "verb.moths.throw" });
    else if (canBolt && dizzyTarget) out.push({ id: "bolt", labelKey: "verb.moths.bolt" });
    const reachable = m.sw.moths.some((x) => x.state !== "gone" && x.state !== "dizzy" && Math.hypot(x.x - s.x, x.y - s.y) < SWARM.humReach);
    if (s.caps.has("cap.tune") && reachable && humReady(m.sw) && m.mana >= MANA.hum) out.push({ id: "hum", labelKey: "verb.moths.hum" });
    if (s.caps.has("cap.smudge") && !m.sw.smoke && m.mana >= MANA.smudge) out.push({ id: "smoke", labelKey: "fight.btn.smudge" });
    if (canThrow && !out.some((v) => v.id === "throw")) out.push({ id: "throw", labelKey: "verb.moths.throw" });
    if (canBolt && !out.some((v) => v.id === "bolt")) out.push({ id: "bolt", labelKey: "verb.moths.bolt" });
    if (heal && m.hp === 2) out.push({ id: "salve", labelKey: "verb.fight.salve" });
    if (this.throwables().length > 1) out.push({ id: "swap", labelKey: "fight.btn.swap" });
    // some are reeling but out of reach: say what to do rather than leave the player guessing
    if (!out.length && m.sw.moths.some((x) => x.state === "dizzy")) out.push({ id: "closer", labelKey: "verb.fight.closer" });
    return out;
  }

  private stepMoths(dt: number): void {
    const m = this.moths!, s = this.session.state, snd = this.session.sound;
    m.inv = Math.max(0, m.inv - dt);
    m.throwCool = Math.max(0, m.throwCool - dt);
    m.boltCool = Math.max(0, m.boltCool - dt);
    // things on the floor: walk over them to pick them up (D80); puffballs grow back
    for (const sp of m.spots) {
      if (sp.wait > 0) sp.wait = Math.max(0, sp.wait - dt);
      else if (Math.hypot(sp.x - s.x, sp.y - s.y) < 14) {
        sp.wait = sp.regrowMs;
        this.session.fightPickup(sp.item);
      }
    }
    if (m.def.dropItem) {
      const keep = m.sw.drops.filter((d) => Math.hypot(d.x - s.x, d.y - s.y) >= 14);
      for (let k = keep.length; k < m.sw.drops.length; k++) this.session.fightPickup(m.def.dropItem);
      m.sw.drops = keep;
    }
    // mana fills back slowly, one at a time
    if (m.mana < m.manaMax) {
      m.manaT += dt;
      if (m.manaT >= MANA.regenMs) {
        m.manaT = 0;
        m.mana += 1;
      }
    } else m.manaT = 0;
    const dizzyBefore = m.sw.moths.filter((x) => x.state === "dizzy").length;
    const ev = stepSwarm(m.sw, { x: s.x, y: s.y }, dt);
    const dizzyNow = m.sw.moths.filter((x) => x.state === "dizzy").length;
    // moths flying into smoke go dizzy on their own: say so, so the player knows the moment to flare
    if (dizzyNow > dizzyBefore && m.sw.smoke) this.session.fightNote("moths.note.dizzy", { n: String(dizzyNow) });
    if (ev === "fizzle") {
      snd.play("tick");
      this.session.fightNote("moths.note.fizzle");
    } else if (ev === "wave") {
      snd.play("unlock");
      const w = m.sw.waves[m.sw.wave]!;
      this.session.fightNote(w.mother ? "moths.note.mother" : "moths.note.wave", { n: String(m.sw.wave + 1), total: String(m.sw.waves.length) });
    } else if (ev === "aim") snd.play("tick");
    else if (ev === "dart") snd.play("pull");
    else if (ev === "sting" && m.inv === 0) {
      snd.play("wrong");
      logEvent(s, "stung", "moth");
      this.session.fightNote(m.hp > 1 ? "moths.note.stung" : "moths.note.last");
      m.hp -= 1;
      m.inv = 1100;
      if (m.hp <= 0) void this.session.knockedOut();
    }
  }

  private mothHandle(btn: Btn, chosen?: FightVerb): boolean {
    const m = this.moths!, s = this.session.state, p = { x: s.x, y: s.y };
    const verb = chosen ? this.mothVerbs().find((v) => v.id === chosen) : this.mothVerbs().find((v) => v.id !== "swap");
    if (btn === "look" || (btn === "use" && !verb)) {
      void this.session.studySwarm(m.sw.moths.some((x) => x.state === "dizzy"));
      return true;
    }
    if (btn !== "use" || !verb) return false;
    if (verb.id === "throw" || verb.id === "bolt") {
      const target = throwTarget(m.sw, p);
      if (!target) return true;
      const item = verb.id === "throw" ? this.throwSel()! : null;
      const burst = item ? this.session.pack.items.get(item)!.burst! : { effect: "fire" as const, radius: BOLT.radius };
      const caught = m.sw.moths.filter((x) => x.state !== "gone" && Math.hypot(x.x - target.x, x.y - target.y) <= burst.radius);
      const leaving = burst.effect === "fire" ? caught.filter((x) => x.state === "dizzy" && x.hp <= 1).map((x) => ({ x: x.x, y: x.y })) : [];
      const ev = burstSwarm(m.sw, target, burst.effect, burst.radius);
      if (item) {
        m.throwCool = THROW_COOL_MS;
        this.session.fightPractice(burst.effect === "fire" ? "cap.lantern" : "cap.brew", item);
      } else {
        m.mana -= MANA.bolt;
        m.boltCool = BOLT.coolMs;
        this.session.fightPractice("cap.lantern");
      }
      this.fx.push({ kind: item ? "throw" : "bolt", x: p.x, y: p.y - 12, x2: target.x, y2: target.y, t0: this.now, effect: burst.effect, r: burst.radius });
      for (const l of leaving) this.fx.push({ kind: "leave", x: l.x, y: l.y, t0: this.now + 250 });
      if (burst.effect === "stun") this.session.fightNote(ev ? "moths.note.spores" : "moths.note.spores.none", { n: String(caught.length) });
      else if (ev === "wave") this.session.fightNote("moths.note.wave.clear");
      else if (ev === "hit") this.session.fightNote("moths.note.mother.hit");
      else if (ev === "gone") this.session.fightNote("moths.note.burn", { n: String(leaving.length), left: String(toCome(m.sw)) });
      else if (!ev && caught.length) this.session.fightNote("moths.note.scatter");
      this.session.sound.play(ev === "cleared" ? "mended" : burst.effect === "stun" ? "turn" : "unlock");
      if (ev === "cleared") {
        // anything still on the floor comes with you
        if (m.def.dropItem) for (const _ of m.sw.drops) this.session.fightPickup(m.def.dropItem, true);
        m.sw.drops = [];
        void this.session.swarmDone();
      }
    } else if (verb.id === "swap") {
      const list = this.throwables(), cur = this.throwSel();
      m.sel = list[(list.indexOf(cur!) + 1) % list.length] ?? null;
      if (m.sel) this.session.fightNote("moths.note.swap", { item: this.session.t(this.session.pack.items.get(m.sel)!.nameKey) });
      this.session.sound.play("tick");
    } else if (verb.id === "hum") {
      const n = humSwarm(m.sw, p);
      m.mana -= MANA.hum;
      this.fx.push({ kind: "hum", x: p.x, y: p.y - 10, t0: this.now });
      if (n) this.session.sound.play("locked");
      this.session.fightNote(n ? "moths.note.hummed" : "moths.note.hum.none", { n: String(m.sw.moths.filter((x) => x.state === "dizzy").length) });
      this.session.fightPractice("cap.tune");
    } else if (verb.id === "smoke") {
      smokeSwarm(m.sw, p);
      m.mana -= MANA.smudge;
      this.session.fightNote("moths.note.shield");
      this.session.sound.play("turn");
      this.session.fightPractice("cap.smudge");
    } else if (verb.id === "salve") this.useSalve();
    return true; // "closer" does nothing: it is only the prompt
  }

  /** A salve in a fight gives back a heart. */
  private useSalve(): void {
    const item = this.fightItem("heal");
    const h = this.moths && this.mothsNear() ? this.moths : this.fight;
    if (!item || !h || h.hp >= 3) return;
    h.hp += 1;
    this.session.sound.play("discovery");
    this.session.fightPractice("cap.brew", item);
  }

  private drawMoths(time: number): void {
    const m = this.moths;
    if (!m || cleared(m.sw)) return;
    const gf = this.gFx, s = this.session.state;
    // on the floor (D80): puffballs by the walls, wick ends where moths fell. A soft pulse says "walk over me".
    const pulse = 0.5 + 0.5 * Math.sin(time / 260);
    for (const sp of m.spots) {
      if (sp.wait > 0) {
        // regrowing: a tiny bud that swells as it comes back
        const g = 1 - sp.wait / sp.regrowMs;
        gf.fillStyle(0x8a6a44, 0.7);
        gf.fillCircle(sp.x, sp.y, 1.5 + g * 2.5);
        continue;
      }
      gf.fillStyle(0xfff1c4, 0.12 + 0.12 * pulse);
      gf.fillCircle(sp.x, sp.y - 2, 11);
      gf.fillStyle(0x9b7148, 1);
      gf.fillEllipse(sp.x, sp.y - 2, 12, 9);
      gf.fillStyle(0xc89a68, 1);
      gf.fillEllipse(sp.x - 1.5, sp.y - 4, 6, 3.5);
      gf.fillStyle(0x6a4b2e, 1);
      gf.fillCircle(sp.x + 3, sp.y, 1);
    }
    for (const d of m.sw.drops) {
      gf.fillStyle(0xffd27a, 0.15 + 0.15 * pulse);
      gf.fillCircle(d.x, d.y, 9);
      gf.fillStyle(0xe9dcc4, 1);
      gf.fillRect(d.x - 4, d.y - 1.5, 8, 3);
      gf.fillStyle(0xff8a3d, 0.6 + 0.4 * pulse);
      gf.fillCircle(d.x + 4.5, d.y - 0.5, 1.8);
    }
    // where a throw or a firebolt would land: a small ring on the target, fire orange or spore green
    if (this.mothsNear() && !this.session.busy) {
      const tg = throwTarget(m.sw, { x: s.x, y: s.y }), sel = this.throwSel();
      if (tg) {
        const b = sel ? this.session.pack.items.get(sel)!.burst! : { effect: "fire", radius: BOLT.radius };
        gf.lineStyle(1.5, b.effect === "stun" ? 0x9fd46a : 0xff9a4a, 0.5 + 0.3 * pulse);
        gf.strokeCircle(tg.x, tg.y, b.radius);
      }
    }
    // the smoke: a slow grey cloud
    if (m.sw.smoke) {
      const k = Math.min(1, m.sw.smoke.ms / 1500);
      for (let i = 0; i < 7; i++) {
        const a = time / 1400 + i * 0.9, r = SWARM.smokeR * (0.45 + 0.35 * Math.sin(time / 900 + i));
        gf.fillStyle(0xc9c3b8, 0.24 * k);
        gf.fillCircle(m.sw.smoke.x + Math.cos(a) * r * 0.5, m.sw.smoke.y - 6 + Math.sin(a) * r * 0.35, r * 0.7);
      }
    }
    // the hum's circle, always shown round the player in this fight: only moths inside it will reel (D78)
    if (this.mothsNear() && s.caps.has("cap.tune")) {
      const ready = humReady(m.sw) && m.mana >= MANA.hum;
      gf.lineStyle(1.5, N.teal, ready ? 0.55 : 0.18);
      gf.strokeCircle(s.x, s.y - 10, SWARM.humReach);
      gf.fillStyle(N.teal, ready ? 0.05 : 0.02);
      gf.fillCircle(s.x, s.y - 10, SWARM.humReach);
    }
    // the nest: old wick ends
    gf.fillStyle(0x6b5a44, 0.9);
    gf.fillEllipse(m.sw.nestX, m.sw.nestY + 4, 22, 8);
    for (const mo of m.sw.moths) {
      if (mo.state === "gone") continue;
      const flap = Math.sin(time / (mo.state === "dizzy" ? 160 : 55) + mo.a * 3);
      const glow = mo.state === "aim" ? 0.55 + 0.45 * Math.sin(time / 40) : mo.state === "dart" ? 0.9 : 0.35;
      // a dart's line, while it takes aim: so a player can read it and step aside
      if (mo.state === "aim") {
        const dx = s.x - mo.x, dy = s.y - 10 - mo.y, d = Math.hypot(dx, dy) || 1;
        const len = (SWARM.dartSpeed * SWARM.dartMs) / 1000, u = mo.t / SWARM.aimMs;
        this.gSense.lineStyle(2, 0xd8432c, 0.25 + u * 0.5);
        this.gSense.lineBetween(mo.x, mo.y, mo.x + (dx / d) * len, mo.y + (dy / d) * len);
      }
      gf.fillStyle(0xfff1c4, glow * 0.35);
      gf.fillCircle(mo.x, mo.y, mo.big ? 14 : 7);
      const k = mo.big ? 2.2 : 1;
      const wy = (3 * Math.abs(flap) + 1) * k, wob = mo.state === "dizzy" ? Math.sin(time / 120 + mo.a) * 2 : 0;
      gf.fillStyle(mo.state === "dizzy" ? 0xc9c1d6 : mo.big ? 0xf0d98a : 0xeee6d2, 1);
      gf.fillTriangle(mo.x + wob, mo.y, mo.x - 5 * k + wob, mo.y - wy, mo.x - 4 * k + wob, mo.y + 2 * k);
      gf.fillTriangle(mo.x + wob, mo.y, mo.x + 5 * k + wob, mo.y - wy, mo.x + 4 * k + wob, mo.y + 2 * k);
      gf.fillStyle(0x7a6a55, 1);
      gf.fillRect(mo.x - 0.5 * k + wob, mo.y - 2 * k, 1.5 * k, 4 * k);
      // the Wick Mother shows how many flares she still takes
      if (mo.big) for (let h = 0; h < mo.hp; h++) {
        gf.fillStyle(0xe7a93e, 1);
        gf.fillCircle(mo.x - 3 + h * 6, mo.y + 12, 2);
      }
      if (mo.state === "dizzy") {
        // dizzy: a ring of little stars circling its head, and a teal glow (open to a flare)
        gf.fillStyle(N.teal, 0.22);
        gf.fillCircle(mo.x, mo.y, 9);
        for (let k = 0; k < 3; k++) {
          const a = time / 180 + mo.a + (k * Math.PI * 2) / 3;
          gf.fillStyle(0xfff3a0, 1);
          gf.fillCircle(mo.x + Math.cos(a) * 7, mo.y - 9 + Math.sin(a) * 2.5, 1.4);
        }
      }
    }
    this.drawFx();
    this.drawHearts(m.hp, m.inv, time);
  }

  /** Each fight move, seen (D76): a hum ripples out, a smudge arcs through the air, a flare bursts, sent moths fly off. */
  private drawFx(): void {
    const gf = this.gFx, now = this.now;
    this.fx = this.fx.filter((f) => now - f.t0 < (f.kind === "leave" ? 1100 : 700));
    for (const f of this.fx) {
      const u = (now - f.t0) / (f.kind === "leave" ? 1100 : 700);
      if (u < 0) continue; // a moth leaves just after the fire reaches it
      if (f.kind === "hum") {
        // three bold rings ripple out to the edge of the hum's reach, over a soft teal wash
        gf.fillStyle(N.teal, 0.18 * (1 - u));
        gf.fillCircle(f.x, f.y, 8 + u * SWARM.humReach);
        for (let k = 0; k < 3; k++) {
          const v = Math.max(0, Math.min(1, u * 1.4 - k * 0.2));
          if (v <= 0 || v >= 1) continue;
          gf.lineStyle(5 - k, N.teal, 0.95 * (1 - v));
          gf.strokeCircle(f.x, f.y, 8 + v * SWARM.humReach);
          // little notes riding the ring
          for (let j = 0; j < 6; j++) {
            const a = (j / 6) * Math.PI * 2 + k;
            gf.fillStyle(0xd9fff4, 0.9 * (1 - v));
            gf.fillCircle(f.x + Math.cos(a) * (8 + v * SWARM.humReach), f.y + Math.sin(a) * (8 + v * SWARM.humReach), 2);
          }
        }
      } else if (f.kind === "toss") {
        // the bundle flies in an arc, trailing smoke, and lands
        const v = Math.min(1, u * 1.6);
        const x = f.x + (f.x2! - f.x) * v, y = f.y + (f.y2! - f.y) * v - Math.sin(v * Math.PI) * 26;
        for (let k = 1; k <= 4; k++) {
          const w = Math.max(0, v - k * 0.06), tx = f.x + (f.x2! - f.x) * w, ty = f.y + (f.y2! - f.y) * w - Math.sin(w * Math.PI) * 26;
          gf.fillStyle(0xb8b2a8, 0.35 - k * 0.07);
          gf.fillCircle(tx, ty, 3 + k);
        }
        if (v < 1) {
          gf.fillStyle(0x6f8f4a, 1);
          gf.fillRect(x - 3, y - 2, 6, 4);
          gf.fillStyle(0xe7a93e, 1);
          gf.fillCircle(x + 3, y - 2, 1.5);
        } else {
          // the puff where it lands
          const p = (u * 1.6 - 1) / 0.6;
          gf.fillStyle(0xd8d2c6, 0.5 * (1 - p));
          gf.fillCircle(f.x2!, f.y2! - 6, 10 + p * SWARM.smokeR);
        }
      } else if (f.kind === "throw" || f.kind === "bolt") {
        // a thrown thing arcs; a firebolt streaks straight. Then it bursts where it lands: fire or spores.
        const fly = f.kind === "bolt" ? 0.3 : 0.45, v = Math.min(1, u / fly);
        const arc = f.kind === "bolt" ? 0 : Math.sin(v * Math.PI) * 30;
        const x = f.x + (f.x2! - f.x) * v, y = f.y + (f.y2! - f.y) * v - arc;
        const fire = f.effect !== "stun";
        if (v < 1) {
          for (let k = 1; k <= 4; k++) {
            const w = Math.max(0, v - k * 0.07), tx = f.x + (f.x2! - f.x) * w, ty = f.y + (f.y2! - f.y) * w - (f.kind === "bolt" ? 0 : Math.sin(w * Math.PI) * 30);
            gf.fillStyle(fire ? 0xff9a4a : 0xb9a27a, 0.5 - k * 0.1);
            gf.fillCircle(tx, ty, (f.kind === "bolt" ? 4 : 2.5) + k * 0.6);
          }
          gf.fillStyle(fire ? 0xffe08a : 0x9b7148, 1);
          gf.fillCircle(x, y, f.kind === "bolt" ? 4.5 : 3.5);
        } else {
          const p = (u - fly) / (1 - fly), r = f.r ?? 30;
          if (fire) {
            gf.fillStyle(0xffb35c, 0.55 * (1 - p));
            gf.fillCircle(f.x2!, f.y2!, 6 + p * r);
            gf.lineStyle(3, 0xffe08a, 0.9 * (1 - p));
            gf.strokeCircle(f.x2!, f.y2!, 6 + p * r);
            for (let j = 0; j < 8; j++) {
              const a = (j / 8) * Math.PI * 2;
              gf.fillStyle(0xff6a2a, 0.9 * (1 - p));
              gf.fillCircle(f.x2! + Math.cos(a) * p * r, f.y2! + Math.sin(a) * p * r - p * 8, 2);
            }
          } else {
            for (let j = 0; j < 10; j++) {
              const a = (j / 10) * Math.PI * 2 + p, rr = p * r * (0.6 + 0.4 * ((j * 7) % 3) / 2);
              gf.fillStyle(0xb5d98a, 0.6 * (1 - p));
              gf.fillCircle(f.x2! + Math.cos(a) * rr, f.y2! + Math.sin(a) * rr * 0.8, 4 + p * 4);
            }
          }
        }
      } else if (f.kind === "flare") {
        gf.fillStyle(0xfff3c0, 0.55 * (1 - u));
        gf.fillCircle(f.x, f.y, 10 + u * SWARM.flareReach);
        gf.lineStyle(3, 0xffe08a, 0.9 * (1 - u));
        gf.strokeCircle(f.x, f.y, 10 + u * SWARM.flareReach);
      } else if (f.kind === "leave") {
        // a sent moth spirals up and away, fading
        const x = f.x + Math.sin(u * 9) * 10 * u, y = f.y - u * 70;
        gf.fillStyle(0xfff1c4, 0.9 * (1 - u));
        gf.fillTriangle(x, y, x - 5, y - 3, x - 4, y + 2);
        gf.fillTriangle(x, y, x + 5, y - 3, x + 4, y + 2);
      }
    }
  }

  private drawHearts(hp: number, inv: number, time: number): void {
    const gf = this.gFx, v = this.cameras.main.worldView;
    for (let i = 0; i < 3; i++) {
      const x = v.x + 14 + i * 14, y = v.bottom - 16;
      gf.fillStyle(i < hp ? 0xc8553d : 0x3a322b, 1);
      gf.fillCircle(x - 2.5, y - 1, 3.2);
      gf.fillCircle(x + 2.5, y - 1, 3.2);
      gf.fillTriangle(x - 5.6, y, x + 5.6, y, x, y + 6);
    }
    if (inv > 0 && Math.floor(time / 90) % 2 === 0) this.playerImg?.setAlpha(0.45);
    else this.playerImg?.setAlpha(1);
  }

  private fightNear(): boolean {
    if (this.mothsNear()) return true;
    const f = this.fight;
    if (!f || f.beast.state === "fled" || f.beast.state === "calm") return false;
    const s = this.session.state;
    return Math.hypot(f.beast.x - s.x, f.beast.y - s.y) < 170;
  }

  private fightHandle(btn: Btn, chosen?: FightVerb): boolean {
    const f = this.fight;
    if (!this.fightNear() || this.session.busy) return false;
    if (this.mothsNear()) return this.mothHandle(btn, chosen);
    if (!f) return false;
    const s = this.session.state, b = f.beast, p = { x: s.x, y: s.y };
    const verb = chosen ? this.fightVerbs().find((v) => v.id === chosen) : this.fightVerbs()[0];
    if (btn === "look" || (btn === "use" && !verb)) {
      void this.session.studyBeast(beastOpen(b) ? "open" : "roam");
      return true;
    }
    if (btn !== "use" || !verb) return false;
    if (verb.id === "salve") this.useSalve();
    else if (verb.id === "hum") {
      if (humAt(b, p)) this.session.sound.play("locked");
      this.session.fightPractice("cap.tune");
    } else if (verb.id === "flare") {
      const ev = flare(b, p);
      this.session.sound.play(ev === "fled" ? "mended" : "unlock");
      this.flash = this.now;
      if (ev === "fled") void this.session.beastDone("fled");
    } else if (treat(b, p)) {
      this.session.sound.play("discovery");
      void this.session.beastDone("calm");
    }
    return true;
  }
  private flash = -9999;

  private drawFight(time: number): void {
    this.drawMoths(time);
    const f = this.fight;
    if (!f) return;
    const b = f.beast, img = f.img;
    if (b.state === "fled" || b.state === "calm") {
      img.setVisible(false);
      return;
    }
    // the warning: the line it will charge down, on the ground
    if (b.state === "warn") {
      const len = (BEAST.speed * BEAST.chargeMs) / 1000, u = b.t / BEAST.warnMs;
      const g = this.gSense, nx = -b.dirY, ny = b.dirX, wdt = 13; // over the ground and everything on it: a warning must never hide
      g.fillStyle(0xd8432c, 0.14 + u * 0.26);
      g.beginPath();
      g.moveTo(b.x + nx * wdt, b.y + ny * wdt);
      g.lineTo(b.x + nx * wdt + b.dirX * len, b.y + ny * wdt + b.dirY * len);
      g.lineTo(b.x - nx * wdt + b.dirX * len, b.y - ny * wdt + b.dirY * len);
      g.lineTo(b.x - nx * wdt, b.y - ny * wdt);
      g.closePath();
      g.fillPath();
      g.lineStyle(1.5, 0xff8a5c, 0.5 + u * 0.5);
      g.strokePath();
    }
    const facing = Math.abs(b.dirX) > Math.abs(b.dirY) ? (b.dirX < 0 ? 1 : 3) : b.dirY < 0 ? 2 : 0;
    const shake = b.state === "warn" ? Math.sin(time / 30) * 1.2 : b.state === "shake" || b.state === "stuck" ? Math.sin(time / 45) * 0.8 : 0;
    this.gShadow.fillStyle(0x000000, 0.25);
    this.gShadow.fillEllipse(b.x, b.y + 6, 30, 10);
    img.setFrame(frameOf(f.def.sprite, "stand", facing, 0)).setPosition(snap(b.x + shake), snap(b.y + 8)).setDepth(depthOf(b.y + 6)).setVisible(true);
    const gf = this.gFx;
    if (b.state === "dazed") {
      for (let i = 0; i < 3; i++) {
        const a = time / 300 + (i * Math.PI * 2) / 3;
        gf.fillStyle(N.teal, 0.9);
        gf.fillCircle(b.x + Math.cos(a) * 12, b.y - 28 + Math.sin(a) * 4, 2);
      }
    }
    if (beastOpen(b)) {
      gf.lineStyle(1.5, N.amber, 0.5 + Math.sin(time / 120) * 0.3);
      gf.strokeEllipse(b.x, b.y + 6, 40, 14);
    }
    if (time - this.flash < 260) {
      const u = (time - this.flash) / 260;
      gf.fillStyle(0xfff1c4, (1 - u) * 0.6);
      gf.fillCircle(this.session.state.x, this.session.state.y - 10, 20 + u * 60);
    }
    // the player's hearts, while a fight is close
    if (this.fightNear() || f.hp < 3) {
      const v = this.cameras.main.worldView;
      for (let i = 0; i < 3; i++) {
        const x = v.x + 14 + i * 14, y = v.bottom - 16;
        gf.fillStyle(i < f.hp ? 0xc8553d : 0x3a322b, 1);
        gf.fillCircle(x - 2.5, y - 1, 3.2);
        gf.fillCircle(x + 2.5, y - 1, 3.2);
        gf.fillTriangle(x - 5.6, y, x + 5.6, y, x, y + 6);
      }
    }
    if (f.inv > 0 && Math.floor(time / 90) % 2 === 0) this.playerImg?.setAlpha(0.45);
    else this.playerImg?.setAlpha(1);
  }

  // ------------------------------------------------------------------ buttons
  handle(btn: Btn): boolean {
    if (this.fightHandle(btn)) return true;
    if (!this.target || this.session.busy) return false;
    const acts = this.target.actions;
    const look = acts.find((a) => a.rule.kind === "look");
    const others = acts.filter((a) => a.rule.kind !== "look");
    if (btn === "look" && look) {
      void this.session.act(look);
      return true;
    }
    if (btn !== "use") return false;
    if (others.length > 1) {
      const t = this.session.t;
      void this.session.ui.choose(t("ui.choose"), others.map((a) => t(a.labelKey))).then((i) => {
        if (i !== null && others[i]) void this.session.act(others[i]!);
      });
    } else {
      const pick = others[0] ?? look;
      if (pick) void this.session.act(pick);
    }
    return true;
  }

  // ------------------------------------------------------------------ every frame
  override update(time: number, delta: number): void {
    this.now = time;
    const { session } = this;
    session.input.poll();
    if (session.started && !document.hidden) session.state.playMs += Math.min(delta, 250);
    this.acc += Math.min(delta, 120);
    while (this.acc >= STEP) {
      this.step(STEP);
      this.acc -= STEP;
    }
    this.updateCamera(delta);
    this.draw(time, delta);
    this.updateSound();
    this.updatePrompt();
    this.updateFightBar();
    if (session.started && time - this.lastSave > 5000) {
      this.lastSave = time;
      session.scheduleSave();
    }
  }

  private step(dt: number): void {
    const { session } = this;
    const s = session.state;
    if (!session.started) return;
    this.boxes = solidBoxes(this.zone.id, s, session.pack);
    this.moving = false;
    if (!session.busy) {
      const a = session.input.axis();
      if (a.x || a.y) this.walk = null; // keys or a pad take over from a tapped walk
      else if (this.followWalk(dt)) this.moving = true;
      if (a.x || a.y) {
        const d = (SPEED * dt) / 1000;
        const bx = s.x, by = s.y;
        moveBy(this.zone, s, this.boxes, a.x * d, a.y * d);
        this.moving = s.x !== bx || s.y !== by;
        s.facing = Math.abs(a.x) > Math.abs(a.y) ? (a.x < 0 ? 1 : 3) : a.y < 0 ? 2 : 0;
      }
    }
    // An offering left on the floor for something shy: the player backs off it, and stays off it.
    for (const o of this.objects) {
      if (!isVisible(o, s) || !activeAffords(o, s).some((a) => a.puzzle && session.pack.puzzles.get(a.puzzle)?.type === "call")) continue;
      // Straight back along the way the creature will come out, far enough that the player's own body hides nothing.
      const at = this.lureSpot(o);
      const dx = s.x - at.x, dy = s.y - (at.y - 4);
      const along = dx * at.dirX + dy * at.dirY, across = Math.abs(dx * at.dirY - dy * at.dirX);
      if (along < 46 && across < 34 && !session.stage.call) {
        const bx = s.x, by = s.y;
        moveBy(this.zone, s, this.boxes, (at.dirX * SPEED * 0.7 * dt) / 1000, (at.dirY * SPEED * 0.7 * dt) / 1000);
        if (s.x !== bx || s.y !== by) {
          this.moving = true;
          s.facing = 2; // walking backwards, eyes on the gap
        }
      }
    }
    this.walkMs = this.moving ? this.walkMs + dt : 0;
    // a way out the player has walked into: a doorway, a gap in a fence
    const exit = this.leaving || session.busy ? undefined : exitUnder(this.zone, s);
    if (exit) {
      this.leaving = true;
      void session.leaveBy(exit.to.zone, exit.to.spawn, exit.face);
    }
    this.stepCompanion(dt);
    if (this.fight && !session.busy) this.stepFight(dt);
    if (this.moths && !session.busy) this.stepMoths(dt);
    // areas the player walks into
    const tc = s.x / TILE, tr = s.y / TILE;
    for (const area of this.zone.areas ?? []) {
      const [c, r, w, h] = area.rect;
      const inside = tc >= c && tc < c + w && tr >= r && tr < r + h;
      if (inside && !this.inAreas.has(area.id)) {
        this.inAreas.add(area.id);
        session.enterArea(area.id, area.onEnter);
      } else if (!inside) this.inAreas.delete(area.id);
    }
    // what the player has laid eyes on, and what is in reach
    // When two things are in reach, the one the player is facing wins.
    const fx = [0, -1, 0, 1][s.facing]!, fy = [1, 0, -1, 0][s.facing]!;
    let best: { obj: ObjectDef; actions: Action[]; score: number } | null = null;
    for (const o of this.objects) {
      if (!isVisible(o, s)) continue;
      const an = anchorOf(o);
      const d = Math.hypot(an.x - s.x, an.y - s.y);
      if (d < 176 && !s.seen.has(o.id)) s.seen.add(o.id);
      if (d > (o.reach ?? DEFAULT_REACH)) continue;
      const facing = d > 1 ? ((an.x - s.x) * fx + (an.y - s.y) * fy) / d : 1;
      const score = d - facing * 16;
      if (best && score >= best.score) continue;
      const actions = actionsFor(o, s, session.pack);
      if (actions.length) best = { obj: o, actions, score };
    }
    this.target = best;
  }

  // ------------------------------------------------------------------ the friend who follows
  private stepCompanion(dt: number): void {
    const { session, comp } = this;
    const s = session.state;
    const def = companionOf(s, session.pack);
    if (!def || !SHEETS[def.sprite]) {
      comp.placed = false;
      return;
    }
    if (!comp.placed) {
      // It starts where it was last seen being called out, if that was close by. Otherwise at the player's heel.
      const spot = this.callSpot && Math.hypot(this.callSpot.x - s.x, this.callSpot.y - s.y) < 140 ? this.callSpot : { x: s.x - 14, y: s.y + 4 };
      Object.assign(comp, { x: spot.x, y: spot.y, facing: 0, moving: false, placed: true, alpha: 1, perk: false });
      this.callSpot = null;
      this.trail = [];
      this.compImg.setTexture(sheetKey(def.sprite));
    }
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(s.x - last.x, s.y - last.y) > 6) this.trail.push({ x: s.x, y: s.y });
    if (this.trail.length > 48) this.trail.shift();

    let tx = comp.x, ty = comp.y, speed = 135;
    comp.perk = false;
    const v = this.visit;
    if (v) {
      const an = anchorOf(v.obj);
      tx = an.x;
      ty = an.y;
      speed = 210;
      const arrived = Math.hypot(tx - comp.x, ty - comp.y) < 4;
      const age = this.now - v.t0;
      const next = (phase: "in" | "wait" | "out") => {
        v.phase = phase;
        v.t0 = this.now;
      };
      if (v.phase === "go" && (arrived || age > 2500)) {
        comp.x = tx;
        comp.y = ty;
        next("in");
        session.sound.play("skitter");
      } else if (v.phase === "in") {
        comp.alpha = Math.max(0, 1 - age / 260);
        if (age >= 260) next("wait");
      } else if (v.phase === "wait") {
        comp.alpha = 0;
        if (age >= 900) next("out");
      } else if (v.phase === "out") {
        comp.alpha = Math.min(1, age / 220);
        if (age >= 420) {
          comp.alpha = 1;
          this.visit = null;
          session.sound.play("chirp");
          v.done();
        }
      }
      if (v.phase !== "go") {
        comp.moving = false;
        comp.facing = an.y < (v.obj.at[1] + 1) * TILE + 2 && v.obj.look.shape === "wall" ? 2 : 0;
        return;
      }
    } else {
      // Near something it can get into, it runs over and waits there, looking pleased with itself.
      let perkAt: { x: number; y: number } | null = null, best = 96;
      for (const o of this.objects) {
        if (!isVisible(o, s)) continue;
        if (!activeAffords(o, s).some((a) => def.perksAt.includes(a.tag))) continue;
        const an = anchorOf(o), d = Math.hypot(an.x - s.x, an.y - s.y);
        if (d < best) {
          best = d;
          perkAt = { x: an.x + (s.x < an.x ? 12 : -12), y: an.y + 3 };
        }
      }
      if (perkAt) {
        tx = perkAt.x;
        ty = perkAt.y;
        comp.perk = true;
        speed = 170;
      } else {
        // otherwise it trots a little way behind, along the path the player took
        let back = 0;
        tx = s.x - 14;
        ty = s.y + 4;
        for (let i = this.trail.length - 1; i > 0; i--) {
          back += Math.hypot(this.trail[i]!.x - this.trail[i - 1]!.x, this.trail[i]!.y - this.trail[i - 1]!.y);
          if (back >= 30) {
            // a little to one side of the path, so the player's own body does not hide it
            const ax = this.trail[i]!.x - this.trail[i - 1]!.x, ay = this.trail[i]!.y - this.trail[i - 1]!.y, al = Math.hypot(ax, ay) || 1;
            tx = this.trail[i - 1]!.x + (ay / al) * 13;
            ty = this.trail[i - 1]!.y + 5 - (ax / al) * 5;
            this.trail.splice(0, Math.max(0, i - 6));
            break;
          }
        }
        if (this.trail.length < 2 || back < 30) {
          tx = comp.x;
          ty = comp.y; // the player has barely moved: stay put
          if (Math.hypot(s.x - comp.x, s.y - comp.y) > 60) {
            tx = s.x - 14;
            ty = s.y + 4;
          }
        }
      }
    }
    const dx = tx - comp.x, dy = ty - comp.y, d = Math.hypot(dx, dy);
    if (d > 300) {
      comp.x = tx;
      comp.y = ty;
      comp.moving = false;
    } else if (d > 2.5) {
      const stepLen = Math.min(d, ((d > 70 ? speed * 1.5 : speed) * dt) / 1000);
      comp.x += (dx / d) * stepLen;
      comp.y += (dy / d) * stepLen;
      comp.moving = true;
      comp.facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : dy < 0 ? 2 : 0;
    } else comp.moving = false;
    comp.walkMs = comp.moving ? comp.walkMs + dt : 0;
  }

  /** How much of the world shows, in world pixels: wide on a laptop, tall on a phone held upright (D69). */
  get viewW(): number {
    return this.scale.width / ZOOM;
  }
  get viewH(): number {
    return this.scale.height / ZOOM;
  }

  // ------------------------------------------------------------------ tap to walk (D69)
  private walk: { path: [number, number][]; objId: string | null } | null = null;
  private dragAt = 0;

  /** A finger on the open screen. Tap a thing: walk to it, or use it if you are already there. Tap the ground: walk there. Drag: steer. */
  tapAt(clientX: number, clientY: number, phase: "down" | "move" | "up" | "cancel"): void {
    const { session } = this;
    if (phase === "cancel") {
      this.walk = null;
      return;
    }
    if (!session.started || session.busy) return;
    const r = this.game.canvas.getBoundingClientRect();
    const sx = ((clientX - r.left) / r.width) * this.scale.width, sy = ((clientY - r.top) / r.height) * this.scale.height;
    const p = this.cameras.main.getWorldPoint(sx, sy);
    if (phase === "move") {
      if (this.walk?.objId || this.time.now - this.dragAt < 140) return;
      this.dragAt = this.time.now;
      this.walkTo(p.x, p.y, null);
      return;
    }
    if (phase !== "down") return;
    const s = session.state;
    // a thing under the finger, if any, nearest first
    let hit: { id: string; d: number } | null = null;
    for (const o of session.pack.objects.values()) {
      if (o.zone !== s.zone || !isVisible(o, s) || !actionsFor(o, s, session.pack).length) continue;
      const an = anchorOf(o), d = Math.hypot(an.x - p.x, an.y - 8 - p.y);
      if (d < 26 && (!hit || d < hit.d)) hit = { id: o.id, d };
    }
    if (hit && this.target?.obj.id === hit.id) {
      this.walk = null;
      this.handle("use");
      return;
    }
    this.walkTo(p.x, p.y, hit?.id ?? null);
  }

  private walkTo(x: number, y: number, objId: string | null): void {
    const { session } = this, s = session.state;
    const from = flood(s, session.pack);
    let goal: string | null;
    if (objId) {
      const o = session.pack.objects.get(objId)!, an = anchorOf(o);
      goal = nearestReachable(from, an.x, an.y, o.reach ?? DEFAULT_REACH) ?? nearestReachable(from, an.x, an.y);
    } else goal = nearestReachable(from, x, y);
    if (!goal) return;
    const path = pathTo(from, goal).map(([c, r]) => [c * TILE, r * TILE] as [number, number]);
    // finish on the exact spot tapped when it is open ground, not just the middle of its tile
    if (!objId && path.length) {
      const last = path[path.length - 1]!;
      if (Math.hypot(last[0] - x, last[1] - y) < TILE * 0.7) path[path.length - 1] = [x, y];
    }
    this.walk = { path, objId };
  }

  /** Take one step along a tapped path. Returns true while walking. */
  private followWalk(dt: number): boolean {
    const w = this.walk, s = this.session.state;
    if (!w) return false;
    let next = w.path[0];
    while (next && Math.hypot(next[0] - s.x, next[1] - s.y) < 3) {
      w.path.shift();
      next = w.path[0];
    }
    if (!next) {
      if (w.objId) {
        const an = anchorOf(this.session.pack.objects.get(w.objId)!), dx = an.x - s.x, dy = an.y - s.y;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) s.facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : dy < 0 ? 2 : 0;
      }
      this.walk = null;
      return false;
    }
    const dx = next[0] - s.x, dy = next[1] - s.y, d = Math.hypot(dx, dy), step = Math.min(d, (SPEED * dt) / 1000);
    const bx = s.x, by = s.y;
    moveBy(this.zone, s, this.boxes, (dx / d) * step, (dy / d) * step);
    s.facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : dy < 0 ? 2 : 0;
    if (s.x === bx && s.y === by) this.walk = null; // bumped into something: stop rather than push forever
    return true;
  }

  private viewBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    const w = this.zone.rows[0]!.length * TILE, h = this.zone.rows.length * TILE;
    return {
      minX: w <= this.viewW ? w / 2 : this.viewW / 2, maxX: w <= this.viewW ? w / 2 : w - this.viewW / 2,
      minY: h <= this.viewH ? h / 2 : this.viewH / 2, maxY: h <= this.viewH ? h / 2 : h - this.viewH / 2,
    };
  }

  /** The phone turned: fit the camera to the new shape and keep the player in view. */
  reshaped(): void {
    this.cameras.main.setSize(this.scale.width, this.scale.height);
    this.walk = null;
    this.snapCamera();
  }

  private snapCamera(): void {
    const s = this.session.state, b = this.viewBounds();
    this.cam.x = Phaser.Math.Clamp(s.x, b.minX, b.maxX);
    this.cam.y = Phaser.Math.Clamp(s.y - 10, b.minY, b.maxY);
    this.cameras.main.centerOn(this.cam.x, this.cam.y);
  }

  private updateCamera(delta: number): void {
    const s = this.session.state, b = this.viewBounds();
    const k = Math.min(1, delta * 0.009);
    this.cam.x += (Phaser.Math.Clamp(s.x, b.minX, b.maxX) - this.cam.x) * k;
    this.cam.y += (Phaser.Math.Clamp(s.y - 10, b.minY, b.maxY) - this.cam.y) * k;
    this.cameras.main.centerOn(this.cam.x, this.cam.y);
  }

  /** A button for each fight move (D77): what it is, whether it works right now, how many are left, the one that matters now. */
  private updateFightBar(): void {
    const { session } = this, ui = session.ui;
    if (session.busy || !this.fightNear()) return ui.fightBar(null);
    const s = session.state, t = (k: string) => session.t(k);
    const pick = (id: string) => this.fightHandle("use", id as FightVerb);
    const salves = (() => { const i = this.fightItem("heal"); return i ? s.items.get(i)! : 0; })();
    const out: FightButton[] = [];
    if (this.mothsNear()) {
      const m = this.moths!, ready = new Set(this.mothVerbs().map((v) => v.id));
      if (s.caps.has("cap.tune")) out.push({ id: "hum", icon: "🎶", label: t("fight.btn.hum"), ready: ready.has("hum"), cost: MANA.hum, cool: m.sw.humCool / SWARM.humCoolMs, hint: t("fight.hint.hum") });
      if (s.caps.has("cap.smudge")) out.push({ id: "smoke", icon: "🌫️", label: t("fight.btn.smudge"), ready: ready.has("smoke"), cost: MANA.smudge, hint: t("fight.hint.smudge") });
      // Throw shows what it will throw (D80); Swap changes it when there is more than one kind
      const sel = this.throwSel(), def = sel ? session.pack.items.get(sel) : undefined;
      out.push({
        id: "throw", icon: def?.icon ?? "🧪", label: def ? t(def.nameKey) : t("fight.btn.throw"), ready: ready.has("throw"), glow: !!sel && ready.has("throw") && this.throwUseful(sel),
        count: sel ? s.items.get(sel)! : 0, hint: t(def?.burst?.effect === "stun" ? "fight.hint.throw.stun" : "fight.hint.throw.fire"),
      });
      if (this.throwables().length > 1) out.push({ id: "swap", icon: "🔄", label: t("fight.btn.swap"), ready: true, small: true, hint: t("fight.hint.swap") });
      if (this.hasLantern()) out.push({ id: "bolt", icon: "🔥", label: t("fight.btn.bolt"), ready: ready.has("bolt"), glow: ready.has("bolt") && this.boltUseful(), cost: MANA.bolt, cool: m.boltCool / BOLT.coolMs, hint: t("fight.hint.bolt") });
      out.push({ id: "salve", icon: "🩹", label: t("fight.btn.salve"), ready: ready.has("salve"), count: salves, hint: t("fight.hint.salve") });
      return ui.fightBar(out, pick, { cur: m.mana, max: m.manaMax, label: t("fight.mana") });
    } else {
      const ready = new Set(this.fightVerbs().map((v) => v.id));
      if (s.caps.has("cap.tune")) out.push({ id: "hum", icon: "🎶", label: t("fight.btn.hum"), ready: ready.has("hum"), hint: t("fight.hint.hum.beast") });
      if (this.hasLantern()) out.push({ id: "flare", icon: "🏮", label: t("fight.btn.flare"), ready: ready.has("flare"), glow: ready.has("flare"), hint: t("fight.hint.flare.beast") });
      if (ready.has("treat")) out.push({ id: "treat", icon: "🌱", label: t("fight.btn.treat"), ready: true, glow: true });
      out.push({ id: "salve", icon: "🩹", label: t("fight.btn.salve"), ready: ready.has("salve"), count: salves, hint: t("fight.hint.salve") });
    }
    ui.fightBar(out, pick);
  }

  private updatePrompt(): void {
    const { session } = this;
    if (!session.busy && this.fightNear()) {
      // in a fight the bar of moves does the prompt's job (D77); Space still does the first move that works
      session.ui.setPrompt(null, false);
      return;
    }
    if (session.busy || !this.target) {
      session.ui.setPrompt(null, false);
      return;
    }
    const acts = this.target.actions;
    const others = acts.filter((a) => a.rule.kind !== "look");
    const look = acts.find((a) => a.rule.kind === "look");
    const primary = others[0] ?? look!;
    const label = this.stateOf(this.target.obj).labelKey;
    session.ui.setPrompt({ verb: session.t(primary.labelKey), target: label ? session.t(label) : "" }, !!look && others.length > 0);
  }

  private updateSound(): void {
    const { session } = this;
    const s = session.state;
    if (!session.started) return;
    const hums: { id: string; freq: number; gain: number; off: boolean }[] = [];
    for (const o of this.objects) {
      if (!o.note) continue;
      const senses = sensesOn(o, s, session.pack);
      if (!senses.some((x) => x.colour === "teal")) continue;
      const an = anchorOf(o);
      const d = Math.hypot(an.x - s.x, an.y - s.y);
      const gain = Math.max(0, 1 - d / 300) * 0.045;
      if (gain > 0.002) hums.push({ id: o.id, freq: o.note, gain, off: true });
    }
    session.sound.setHums(session.busy ? [] : hums);
    // the rumble of the mill: loudest beside whatever is turning, the wheel outside or the stones inside
    let mill = 0;
    for (const o of this.objects) {
      if (o.look.special !== "wheel" && o.look.special !== "millstone") continue;
      const st = this.stateOf(o).state;
      if (st !== "turning" && st !== "tuned") continue;
      const an = anchorOf(o);
      mill = Math.max(mill, 1 - Math.hypot(an.x - s.x, an.y - s.y) / 430);
    }
    session.sound.setMill(mill);
  }

  // ------------------------------------------------------------------ drawing
  private draw(time: number, delta: number): void {
    const { session } = this;
    const s = session.state;
    const t = session.t;

    // ---- water: glints drifting on the stream, and the mill race filling from its head once the sluice is open
    const gw = this.gWater;
    gw.clear();
    gw.fillStyle(N.waterLight, 0.4);
    for (const [c, r] of this.waterTiles) {
      const x = c * TILE + ((time * 0.018 + c * 37 + r * 91) % TILE), y = r * TILE + 8 + ((c * 13 + r * 29) % 16);
      gw.fillRect(snap(x), snap(y), Math.min(6, (c + 1) * TILE - x), 1);
    }
    if (this.zone.raceFlag && s.flags.has(this.zone.raceFlag)) {
      const since = this.since([{ flag: this.zone.raceFlag }]);
      const reach = Math.min(this.raceTiles.length, Math.floor((since / 1500) * this.raceTiles.length));
      if (this.groundLive && this.groundWet && this.raceShown < reach) {
        // each race tile, as the water reaches it, is copied in from the picture of the ground with water in it
        const ctx = this.groundLive.getContext();
        for (; this.raceShown < reach; this.raceShown++) {
          const [c, r] = this.raceTiles[this.raceShown]!;
          const x = Math.max(0, c * TILE - TILE / 2), y = Math.max(0, r * TILE - TILE / 2);
          ctx.drawImage(this.groundWet, x, y, TILE * 2, TILE * 2, x, y, TILE * 2, TILE * 2);
        }
        this.groundLive.refresh();
      }
      gw.fillStyle(N.waterLight, 0.5);
      for (let i = 0; i < reach; i++) {
        const [c, r] = this.raceTiles[i]!;
        const off = (time * 0.05 + i * 11) % TILE;
        const next = this.raceTiles[i + 1] ?? this.raceTiles[i - 1];
        const down = !next || next[0] === c; // does the water run down the screen here, or across it
        if (down) gw.fillRect(c * TILE + 9 + ((i * 7) % 12), snap(r * TILE + off), 1, Math.min(5, TILE - off));
        else gw.fillRect(snap(c * TILE + off), r * TILE + 11 + ((i * 7) % 9), Math.min(5, TILE - off), 1);
      }
    }
    // the sluice gate at the head of the race: down until the lever is mended, lifted after
    const head = this.raceTiles[0];
    if (head && this.zone.raceFlag) {
      const open = s.flags.has(this.zone.raceFlag);
      const lift = open ? Math.min(1, this.since([{ flag: this.zone.raceFlag }]) / 600) : 0;
      const gx = head[0] * TILE, gy = head[1] * TILE;
      gw.fillStyle(N.ink, 1);
      gw.fillRect(gx, gy - 2, 4, 12);
      gw.fillRect(gx + TILE - 4, gy - 2, 4, 12);
      gw.fillStyle(N.woodDark, 1);
      gw.fillRect(gx + 4, gy + 1 - lift * 9, TILE - 8, 6 * (1 - lift * 0.6));
    }

    // ---- how dark this place is
    const k = Math.min(1, delta * 0.008);
    this.darkAlpha += ((this.zone.dark ?? 0) - this.darkAlpha) * k;

    // ---- scenery that comes and goes with the world
    for (const sc of this.scenery) {
      const on = allHold(s, sc.def.when);
      for (const img of sc.imgs) img.setVisible(on);
    }

    // ---- things, people and the player: each on its own surface, sorted by where it stands
    this.gShadow.clear();
    this.loafShown = false;
    for (const o of this.objects) {
      const label = this.labels.get(o.id)!;
      const g = this.objG.get(o.id)!;
      const img = this.objImg.get(o.id);
      const art = this.objArt.get(o.id);
      g.clear();
      if (!isVisible(o, s)) {
        label.text.setAlpha(0);
        img?.setVisible(false);
        art?.setVisible(false);
        this.signs.get(o.id)?.setVisible(false);
        continue;
      }
      const st = this.stateOf(o);
      const [w, h] = o.size ?? [1, 1];
      const flat = o.look.shape === "flat";
      const onWall = o.look.shape === "wall";
      // A thing on a wall sorts just in front of the wall it hangs on. A thing on the floor lies under everything.
      const sortY = flat ? -150 : onWall ? anchorOf(o).y + 0.5 : (o.at[1] + h) * TILE - 4;
      g.setDepth(depthOf(sortY) + 0.00001);
      const cx = (o.at[0] + w / 2) * TILE, bottom = (o.at[1] + h) * TILE;
      const an = anchorOf(o);
      const dist = Math.hypot(an.x - s.x, an.y - s.y);
      if (img) this.drawPerson(g, img, o, cx, bottom, sortY, dist, time);
      else if (art) {
        // a door takes a moment to open after whatever unbars it
        const shown = o.look.special === "door" && st.state === "open" && st.since < 2300 ? "" : st.state;
        const name = pictureOf(o.look.art!, shown, time);
        const at = o.look.artAt ? { x: o.look.artAt[0] * TILE, y: o.look.artAt[1] * TILE } : flat ? { x: cx, y: (o.at[1] + h / 2) * TILE } : { x: cx, y: bottom };
        if (name) {
          this.place(art, name, at.x, at.y, depthOf(sortY)).setVisible(true);
          if (!flat) this.tops.set(o.id, at.y - artFrameOf(name)!.footY);
        } else art.setVisible(false);
        const words = this.signs.get(o.id);
        if (words && name) {
          // painted on the middle of the board, in the name the player chose
          const f = artFrameOf(name)!, painted = st.labelKey ? t(st.labelKey) : "";
          if (words.text !== painted) words.setText(painted).setFontSize(painted.length > 9 ? 6 : 7);
          words.setPosition(snap(at.x - f.footX + f.w / 2), snap(at.y - f.footY + f.h / 2 - 0.5)).setDepth(depthOf(sortY) + 0.000005).setVisible(true);
        }
        this.drawLife(g, o, st.state, st.since, time, at);
      }
      // labels: people and signs always, other things when the player is close
      const near = dist < 78;
      const isSign = o.look.special === "sign";
      // Names crowd each other where things stand side by side. The one the player is about to use wins.
      const tg = this.target?.obj;
      const crowded = !!tg && tg.id !== o.id && o.look.shape !== "npc"
        && Math.abs((tg.at[0] + (tg.size?.[0] ?? 1) / 2) * TILE - cx) < 52 && Math.abs((tg.at[1] + (tg.size?.[1] ?? 1)) * TILE - bottom) < 24;
      // a sign has its name painted on it already
      const want = crowded || isSign ? 0 : o.look.shape === "npc" ? 1 : near ? 0.95 : 0;
      const key = st.labelKey ?? "";
      const words = key ? t(key) : "";
      if (label.key !== words) {
        label.key = words;
        label.text.setText(words);
      }
      const isTarget = this.target?.obj.id === o.id && !session.busy;
      // A name sits under its thing, unless the player is standing there. Then it slides above, out of the way.
      const top = this.tops.get(o.id) ?? o.at[1] * TILE;
      const above = isSign || (o.look.shape !== "npc" && s.y > bottom - 6 && Math.abs(s.x - cx) < (w * TILE) / 2 + 26);
      if (above) this.labelAbove.add(o.id);
      else this.labelAbove.delete(o.id);
      const ly = o.look.shape === "npc" ? this.headOf(o) - 12 : above ? top - 11 : bottom + (onWall ? 1 : 2);
      const slide = label.text.alpha < 0.05 ? 1 : Math.min(1, delta * 0.02);
      label.text.setPosition(cx, label.text.y + (ly - label.text.y) * slide);
      label.text.setAlpha(label.text.alpha + (want - label.text.alpha) * Math.min(1, delta * 0.012));
      label.text.setColor(isTarget ? "#ffe9b8" : "#f0e7d6");
    }
    if (!this.loafShown) this.loafImg.setVisible(false);
    this.drawPlayer(time);
    this.drawCompanion(time);

    // ---- darkness with a pool of lantern light
    const gd = this.gDark;
    gd.clear();
    if (this.darkAlpha > 0.01) {
      let light = 44;
      for (const id of s.items.keys()) light = Math.max(light, session.pack.items.get(id)?.light ?? 0);
      if (s.flags.has("lantern.perk.wide")) light += 46; // the Wide flame perk of the woken lantern
      if (s.flags.has("lantern.fine")) light += 18; // a lantern mended fine at the bench burns a little brighter
      if (s.flags.has("lantern.bright")) light += 30; // fed bright oil brewed from wick dust (D74)
      const flicker = s.items.has("item.lantern_damaged") ? 1 + Math.sin(time / 83) * 0.035 + Math.sin(time / 31) * 0.02 : 1 + Math.sin(time / 700) * 0.012;
      const scale = (light / 80) * flicker;
      const half = 128 * scale, px = s.x, py = s.y - 8;
      this.darkImg.setPosition(px, py).setScale(scale).setAlpha(this.darkAlpha);
      gd.fillStyle(N.dark, this.darkAlpha);
      const far = 1400;
      gd.fillRect(px - far, py - far, far * 2, far - half);
      gd.fillRect(px - far, py + half, far * 2, far - half);
      gd.fillRect(px - far, py - half, far - half, half * 2);
      gd.fillRect(px + half, py - half, far - half, half * 2);
    } else this.darkImg.setAlpha(0);

    // ---- Senses: always on, laid over the world
    const gs = this.gSense;
    gs.clear();
    for (const o of this.objects) {
      const senses = sensesOn(o, s, session.pack);
      if (!senses.length) continue;
      const acts = actionsFor(o, s, session.pack);
      const [w, h] = o.size ?? [1, 1];
      const onWall = o.look.shape === "wall";
      const cx = (o.at[0] + w / 2) * TILE, cy = onWall ? o.at[1] * TILE + 21 : (o.at[1] + h / 2) * TILE;
      for (const sense of senses) {
        const colour = SENSE_COLOUR[sense.colour];
        const born = this.senseSince.get(colour);
        const a = born === undefined ? 1 : Phaser.Math.Clamp((time - born - 250) / 900, 0, 1);
        const answers = acts.some((x) => x.rule.verb === sense.grantedBy);
        if (sense.colour === "amber") this.drawWorkings(gs, cx, cy, Math.max(w, h) * 13 + 4, time, a, colour);
        else if (sense.colour === "teal") this.drawTone(gs, cx, cy, time, a, colour, answers, Math.max(w, h));
        else if (sense.colour === "moss") this.drawBurrow(gs, cx, onWall ? o.at[1] * TILE + 29 : cy, time, a, colour, answers);
        else this.drawMarks(gs, cx, cy, time, a, colour);
      }
    }

    // ---- effects on top
    const gf = this.gFx;
    gf.clear();
    this.drawFight(time);
    // ---- the woken lantern's Seeker perk: a small flame over the nearest thing here you have never done anything with
    if (s.flags.has("lantern.perk.seeker") && !session.busy) {
      const done = s.uses.get("any");
      let near: { o: ObjectDef; d: number } | null = null;
      for (const o of this.objects) {
        if (done?.has(o.id)) continue;
        if (!actionsFor(o, s, session.pack).some((a) => a.rule.kind !== "look")) continue;
        const an = anchorOf(o), d = Math.hypot(an.x - s.x, an.y - s.y);
        if (!near || d < near.d) near = { o, d };
      }
      this.seekId = near?.o.id ?? null;
      if (near) {
        const o = near.o, [w] = o.size ?? [1, 1];
        let cx = (o.at[0] + w / 2) * TILE, top = (this.tops.get(o.id) ?? o.at[1] * TILE) - 10 + Math.sin(time / 300) * 2;
        // off screen, the flame waits at the edge nearest the thing, so it still says which way
        const v = this.cameras.main.worldView;
        cx = Phaser.Math.Clamp(cx, v.x + 14, v.right - 14);
        top = Phaser.Math.Clamp(top, v.y + 30, v.bottom - 30);
        gf.fillStyle(0xffb347, 0.25 + Math.sin(time / 180) * 0.1);
        gf.fillCircle(cx, top, 9);
        gf.fillStyle(0xffd27a, 0.9);
        gf.fillTriangle(cx - 4, top + 3, cx + 4, top + 3, cx, top - 7);
        gf.fillStyle(0xfff6dc, 1);
        gf.fillTriangle(cx - 2, top + 3, cx + 2, top + 3, cx, top - 2);
      }
    }

    this.pulses = this.pulses.filter((p) => time - p.t0 < 1100);
    for (const p of this.pulses) {
      const u = (time - p.t0) / 1100;
      gf.lineStyle(3 * (1 - u) + 1, p.colour, (1 - u) * 0.9);
      gf.strokeCircle(s.x, s.y - 6, 12 + u * 430);
    }
    if (this.target && !session.busy) {
      const o = this.target.obj;
      const [w] = o.size ?? [1, 1];
      const cx = (o.at[0] + w / 2) * TILE;
      const onWall = o.look.shape === "wall";
      const artTop = this.tops.get(o.id) ?? o.at[1] * TILE + (onWall ? 8 : 0);
      const top = o.look.shape === "npc" ? this.headOf(o) - 14 : this.labelAbove.has(o.id) ? artTop - 14 : artTop - 3;
      const bob = Math.sin(time / 220) * 2;
      gf.fillStyle(N.bone, 0.95);
      gf.fillTriangle(cx - 5, top - 8 + bob, cx + 5, top - 8 + bob, cx, top - 2 + bob);
    }
    const f = this.fade;
    if (f.done || f.alpha > 0) {
      const u = Math.min(1, (time - f.t0) / f.dur);
      f.alpha = f.from + (f.to - f.from) * u;
      if (u >= 1 && f.done) {
        const done = f.done;
        f.done = null;
        done();
      }
      if (f.alpha > 0.003) {
        gf.fillStyle(N.dark, f.alpha);
        gf.fillRect(this.cam.x - this.viewW, this.cam.y - this.viewH, this.viewW * 2, this.viewH * 2);
      }
    }
    this.drawGuest(time);
  }

  /** The top of a person's head, so names and markers sit just above it whatever their height. */
  private headOf(o: ObjectDef): number {
    const info = o.look.sprite ? SHEETS[o.look.sprite] : undefined;
    return info ? (o.at[1] + 1) * TILE - 2 - (info.foot - info.top) : o.at[1] * TILE - 4;
  }

  private drawPerson(g: G, img: Img, o: ObjectDef, cx: number, bottom: number, sortY: number, dist: number, time: number): void {
    const s = this.session.state, name = o.look.sprite!;
    g.fillStyle(0x000000, 0.22);
    g.fillEllipse(cx, bottom - 3, 24, 8);
    // People turn to look at the player when the player is close. Left alone, they breathe.
    const dx = s.x - cx, dy = s.y - (bottom - 8);
    const facing = Math.abs(dx) > Math.abs(dy) * 1.2 ? (dx < 0 ? 1 : 3) : dy < 0 ? 2 : 0;
    const frame = dist < 86 ? frameOf(name, "stand", facing, 0) : frameOf(name, "idle", 0, time / 260 + cx);
    const breath = dist < 86 ? 0 : Math.sin(time / 760 + cx) > 0.55 ? 0.5 : 0; // one screen pixel, now and then
    img.setFrame(frame).setPosition(snap(cx), snap(bottom - 2) + breath).setDepth(depthOf(sortY) + 0.00001).setVisible(true);
  }

  private drawCompanion(time: number): void {
    const { comp } = this;
    const def = comp.placed ? companionOf(this.session.state, this.session.pack) : null;
    if (!def) {
      this.compImg.setVisible(false);
      return;
    }
    const waiting = comp.perk && !comp.moving;
    const fl = this.session.state.flags;
    // a cut paw: it hops on three legs, and does not bounce about waiting
    const limping = fl.has("lens.fetched") && !fl.has("thrum.paw.healed");
    const hop = limping ? (comp.moving ? (Math.floor(comp.walkMs / 85) % 4 === 0 ? 1.5 : 0) : 0) : waiting ? Math.abs(Math.sin(time / 170)) * 3 : 0;
    const frame = comp.moving ? frameOf(def.sprite, "walk", comp.facing, comp.walkMs / 85) : frameOf(def.sprite, "stand", this.visit ? comp.facing : 0, 0);
    this.gShadow.fillStyle(0x000000, 0.2 * comp.alpha);
    this.gShadow.fillEllipse(comp.x, comp.y + 5, 15, 6);
    this.compImg.setFrame(frame).setPosition(snap(comp.x), snap(comp.y + 6 - hop)).setDepth(depthOf(comp.y + 4)).setAlpha(comp.alpha).setScale(0.6 + comp.alpha * 0.4).setVisible(comp.alpha > 0.02);
    // dust at the mouth of the gap while it rummages
    const v = this.visit;
    if (v && (v.phase === "wait" || v.phase === "in")) {
      const g = this.objG.get(v.obj.id);
      if (g) {
        for (let i = 0; i < 4; i++) {
          const u = (time / 520 + i / 4) % 1;
          g.fillStyle(0xcfc7b6, (1 - u) * 0.55);
          g.fillCircle(comp.x + Math.sin(i * 2.4 + time / 300) * 7, comp.y - 2 - u * 9, 1.4 + u * 2.2);
        }
      }
    }
  }

  /** A creature passing through: one being called out of hiding, or one darting past with something in its mouth. */
  private drawGuest(time: number): void {
    const img = this.guestImg;
    const call = this.session.stage.call;
    if (call && SHEETS[call.sprite]) {
      const p = call.progress;
      const flinch = call.sinceFlinch < 450;
      const x = Phaser.Math.Linear(call.from[0], call.to[0], p) * TILE + (flinch ? Math.sin(time / 22) * 1.4 : 0);
      const y = Phaser.Math.Linear(call.from[1], call.to[1], p) * TILE - (flinch ? 3 : 0);
      const moving = p > this.lastCallProgress + 0.0002;
      this.lastCallProgress = p;
      const frame = call.done ? frameOf(call.sprite, "eat", 0, time / 130) : moving ? frameOf(call.sprite, "walk", 0, time / 105) : frameOf(call.sprite, "stand", 0, 0);
      const alpha = call.done ? 1 : Phaser.Math.Clamp(p / 0.05, 0, 1);
      if (img.texture.key !== sheetKey(call.sprite)) img.setTexture(sheetKey(call.sprite));
      img.setFrame(frame).setPosition(snap(x), snap(y + 6)).setDepth(depthOf(y + 4)).setAlpha(alpha).setScale(1).setVisible(alpha > 0.02);
      this.gShadow.fillStyle(0x000000, 0.2 * alpha);
      this.gShadow.fillEllipse(x, y + 5, 15, 6);
      this.callSpot = { x, y };
      // its note, as rings: strong while the hum sits with it, faint while it does not
      if (!call.done) {
        const rings = call.close ? 3 : 1;
        for (let i = 0; i < rings; i++) {
          const u = (time / (call.close ? 1300 : 2200) + i / rings) % 1;
          this.gSense.lineStyle(call.close ? 1.8 : 1.2, N.teal, (1 - u) * (call.close ? 0.9 : 0.45));
          this.gSense.strokeCircle(x, y - 4, 8 + u * (call.close ? 22 : 12));
        }
      } else {
        // crumbs
        for (let i = 0; i < 3; i++) {
          const u = (time / 420 + i / 3) % 1;
          this.gFx.fillStyle(0xd9a45c, 1 - u);
          this.gFx.fillRect(x - 6 + i * 6 + Math.sin(i + time / 200) * 2, y + 2 - u * 7, 1.5, 1.5);
        }
      }
      return;
    }
    this.lastCallProgress = 0;
    const c = this.cameo;
    if (!c) {
      if (img.visible) img.setVisible(false);
      return;
    }
    const u = (time - c.t0) / c.def.ms;
    if (u >= 1) {
      this.cameo = null;
      img.setVisible(false);
      return;
    }
    // a beat of stillness while it grabs, then it runs
    const run = Phaser.Math.Clamp((u - 0.25) / 0.75, 0, 1), e = run * run * (3 - 2 * run);
    const x = Phaser.Math.Linear(c.def.from[0], c.def.to[0], e) * TILE, y = Phaser.Math.Linear(c.def.from[1], c.def.to[1], e) * TILE;
    const dx = c.def.to[0] - c.def.from[0], dy = c.def.to[1] - c.def.from[1];
    const facing = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 3) : dy < 0 ? 2 : 0;
    const alpha = u > 0.88 ? (1 - u) / 0.12 : Math.min(1, u / 0.06);
    const frame = run > 0 ? frameOf(c.def.sprite, "walk", facing, time / 60) : frameOf(c.def.sprite, "stand", facing, 0);
    img.setFrame(frame).setPosition(snap(x), snap(y + 6)).setDepth(depthOf(y + 4)).setAlpha(alpha).setScale(1 - Math.max(0, u - 0.85) * 2).setVisible(true);
    this.gShadow.fillStyle(0x000000, 0.2 * alpha);
    this.gShadow.fillEllipse(x, y + 5, 15, 6);
    // the lens in its mouth catches the light
    const tw = (Math.sin(time / 45) + 1) / 2;
    this.gFx.fillStyle(0xfff3c8, alpha * (0.6 + tw * 0.4));
    const gx = x + (facing === 1 ? -7 : facing === 3 ? 7 : 0), gy = y - 4;
    this.gFx.fillTriangle(gx, gy - 3.5, gx + 1.2, gy, gx, gy + 3.5);
    this.gFx.fillTriangle(gx, gy - 3.5, gx - 1.2, gy, gx, gy + 3.5);
    this.gFx.fillTriangle(gx - 3.5, gy, gx, gy - 1.2, gx + 3.5, gy);
    this.gFx.fillTriangle(gx - 3.5, gy, gx, gy + 1.2, gx + 3.5, gy);
  }

  /** Where an offering lies in front of a hiding place: the spot its creature is called out to. */
  private lureSpot(o: ObjectDef): { x: number; y: number; dirX: number; dirY: number } {
    for (const a of o.affords) {
      const pz = a.puzzle ? this.session.pack.puzzles.get(a.puzzle) : undefined;
      if (pz?.type !== "call") continue;
      const dx = pz.to[0] - pz.from[0], dy = pz.to[1] - pz.from[1], len = Math.hypot(dx, dy) || 1;
      return { x: pz.to[0] * TILE, y: pz.to[1] * TILE, dirX: dx / len, dirY: dy / len };
    }
    return { x: (o.at[0] + 0.5) * TILE, y: (o.at[1] + 2.3) * TILE, dirX: 0, dirY: 1 };
  }

  private drawBurrow(g: G, cx: number, cy: number, time: number, alpha: number, colour: number, answers: boolean): void {
    // small arrows walking in, the way a small thing would go
    const n = answers ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const u = (time / 1500 + i / n) % 1;
      const y = cy + 24 - u * 18;
      g.lineStyle(1.8, colour, Math.sin(u * Math.PI) * alpha * (answers ? 0.95 : 0.5));
      g.beginPath();
      g.moveTo(cx - 5, y + 4);
      g.lineTo(cx, y);
      g.lineTo(cx + 5, y + 4);
      g.strokePath();
    }
    g.lineStyle(1.5, colour, (0.55 + Math.sin(time / 400) * 0.3) * alpha);
    g.strokeEllipse(cx, cy, 25, 19);
  }

  private drawWorkings(g: G, cx: number, cy: number, rad: number, time: number, alpha: number, colour: number): void {
    const spin = time / 900;
    g.lineStyle(1.6, colour, 0.95 * alpha);
    for (let i = 0; i < 8; i++) {
      const a0 = spin + (i / 8) * Math.PI * 2;
      g.beginPath();
      g.arc(cx, cy, rad, a0, a0 + 0.42);
      g.strokePath();
    }
    // a glint that comes and goes
    const tw = (Math.sin(time / 260) + 1) / 2;
    const gx = cx + Math.cos(spin * 0.7) * rad * 0.7, gy = cy + Math.sin(spin * 0.7) * rad * 0.7;
    g.fillStyle(colour, alpha * (0.35 + tw * 0.65));
    g.fillTriangle(gx, gy - 4, gx + 1.4, gy, gx, gy + 4);
    g.fillTriangle(gx, gy - 4, gx - 1.4, gy, gx, gy + 4);
    g.fillTriangle(gx - 4, gy, gx, gy - 1.4, gx + 4, gy);
    g.fillTriangle(gx - 4, gy, gx, gy + 1.4, gx + 4, gy);
  }

  private drawTone(g: G, cx: number, cy: number, time: number, alpha: number, colour: number, answers: boolean, size: number): void {
    const rings = answers ? 3 : 1;
    for (let i = 0; i < rings; i++) {
      const u = (time / (answers ? 1500 : 2300) + i / rings) % 1;
      g.lineStyle(answers ? 1.8 : 1.2, colour, (1 - u) * (answers ? 0.9 : 0.5) * alpha);
      g.strokeCircle(cx, cy, 7 + size * 5 + u * (answers ? 26 : 14));
    }
  }

  private drawMarks(g: G, cx: number, cy: number, time: number, alpha: number, colour: number): void {
    const pulse = (Math.sin(time / 380) + 1) / 2;
    g.lineStyle(1.6, colour, (0.55 + pulse * 0.4) * alpha);
    g.strokeRoundedRect(cx - 13, cy - 10, 26, 19, 3);
    g.fillStyle(colour, 0.1 * alpha + pulse * 0.08 * alpha);
    g.fillRoundedRect(cx - 13, cy - 10, 26, 19, 3);
    for (let i = 0; i < 3; i++) {
      const u = (time / 1600 + i / 3) % 1;
      g.fillStyle(colour, (1 - u) * 0.85 * alpha);
      g.fillRect(cx - 9 + i * 8, cy - 10 - u * 14, 1.6, 1.6);
    }
  }

  private drawPlayer(time: number): void {
    const s = this.session.state;
    const d = depthOf(s.y + 6);
    this.gShadow.fillStyle(0x000000, 0.22);
    this.gShadow.fillEllipse(s.x, s.y + 6, 22, 8);
    const frame = this.moving ? frameOf("player", "walk", s.facing, this.walkMs / 95 + 1) : frameOf("player", "stand", s.facing, 0);
    this.playerImg.setFrame(frame).setPosition(snap(s.x), snap(s.y + 7)).setDepth(d).setVisible(this.session.started);
    // the lantern on the belt glows once it is carried. Seen from behind, the cloak hides it.
    const glow = this.gGlow;
    glow.clear();
    glow.setDepth(d + 0.00002);
    const lit = [...s.items.keys()].some((id) => (this.session.pack.items.get(id)?.light ?? 0) > 0);
    if (lit && s.facing !== 2) {
      const side = s.facing === 3 ? 1 : -1;
      const lx = s.x + side * (s.facing === 0 ? 7 : 4), ly = s.y - 6;
      const colour = s.caps.has("cap.reveal") ? N.violet : N.amber;
      glow.fillStyle(colour, 0.2 + Math.sin(time / 170) * 0.04);
      glow.fillCircle(lx, ly, 7);
      glow.fillStyle(colour, 0.55);
      glow.fillCircle(lx, ly, 2);
    }
  }

  /**
   * What moves on or around a thing that has a picture: fire, water, a glow, a pair of eyes.
   * The picture itself comes from the art table. This only adds what a still picture cannot show.
   */
  private drawLife(g: G, o: ObjectDef, state: string, since: number, time: number, at: { x: number; y: number }): void {
    const s = this.session.state;
    // a spot on a picture, given in the pixels of its drawing, for things that stand on the middle of their bottom edge
    const on = (x: number, y: number, w: number, h: number) => ({ x: at.x - w / 2 + x, y: at.y - h + y });
    const dot = (x: number, y: number, size: number, colour: number, alpha: number) => {
      g.fillStyle(colour, alpha);
      g.fillRect(snap(x), snap(y), size, size);
    };
    if (state === "lantern") {
      // the lantern on the crate, still burning
      const p = on(16, 13, 32, 48);
      g.fillStyle(N.amber, 0.14 + Math.sin(time / 90) * 0.04);
      g.fillCircle(p.x, p.y, 12);
      g.fillStyle(N.amber, 0.1);
      g.fillCircle(p.x, p.y, 20);
    }
    switch (o.look.special) {
      case "gap": {
        // a hole at the foot of a wall. Something in it watches, and stares hard at bread.
        const hx = at.x, hy = at.y - 5;
        const call = this.session.stage.call;
        const watching = (state === "eyes" || state === "bread") && !(call && call.progress > 0.04);
        if (watching && (time + o.at[0] * 977) % 3300 > 130) {
          const lookX = Phaser.Math.Clamp(Math.round((s.x - hx) / 40), -1, 1) * 0.5;
          const big = state === "bread";
          for (const ex of [hx - (big ? 5 : 4), hx + 2]) {
            dot(ex, hy - (big ? 2 : 1), big ? 3 : 2, 0xf3e9c8, 1);
            dot(ex + (big ? 1 : 0.5) + lookX, hy - (big ? 1 : 0.5), 1, 0x16110f, 1);
          }
        }
        if (state === "bread" && !call?.done) {
          const spot = this.lureSpot(o);
          this.gShadow.fillStyle(0x000000, 0.22);
          this.gShadow.fillEllipse(spot.x, spot.y + 3, 15, 5);
          this.place(this.loafImg, "bread", spot.x, spot.y + 3, depthOf(spot.y)).setVisible(true);
          this.loafShown = true;
        }
        break;
      }
      case "oven": {
        if (state !== "lit") break;
        const mouth = on(24, 40, 64, 64), flue = on(33, 6, 64, 64);
        g.fillStyle(0xf6a53a, 0.1 + Math.sin(time / 90) * 0.03 + Math.sin(time / 37) * 0.02);
        g.fillCircle(mouth.x, mouth.y, 20);
        for (let i = 0; i < 3; i++) dot(mouth.x - 3 + i * 3 + Math.sin(time / 130 + i * 2) * 1.5, mouth.y - 3 - ((time / 90 + i * 5) % 7), 1, 0xffe08a, 0.9);
        for (let i = 0; i < 4; i++) {
          const u = (time / 2800 + i / 4) % 1;
          g.fillStyle(0xcfc7b6, (1 - u) * 0.38);
          g.fillCircle(flue.x + Math.sin(u * 5 + i * 1.7) * 4, flue.y - u * 34, 2.5 + u * 5);
        }
        break;
      }
      case "pump": {
        if (state !== "mended") break;
        // water falls from the spout into the trough
        const spout = on(25, 15, 32, 40);
        for (let i = 0; i < 3; i++) {
          const u = (time / 420 + i / 3) % 1;
          dot(spout.x, spout.y + u * 11, 1, N.waterLight, 0.95);
          dot(spout.x, spout.y + u * 11 + 1, 1, N.water, 0.9);
        }
        const pool = on(24, 28, 32, 40);
        g.fillStyle(N.water, 0.85);
        g.fillRect(snap(pool.x - 3), snap(pool.y), 7, 2);
        dot(pool.x - 2 + ((time / 200) % 4), pool.y, 1, N.waterLight, 0.9);
        break;
      }
      case "drain": {
        if (state === "empty") break;
        // something down there catches the light now and then
        const tw = Math.max(0, Math.sin(time / 520 + 1));
        dot(at.x + 2, at.y + 1, 2, 0xe7c35a, tw * tw * 0.95);
        break;
      }
      case "wheel": {
        if (state !== "turning" || since < 900) break;
        // water thrown off the paddles where they leave the race
        for (let i = 0; i < 6; i++) {
          const u = (time / 520 + i / 6) % 1;
          dot(at.x + 24 + i * 3 + u * 5, at.y + 36 - Math.sin(u * Math.PI) * 9, 1, N.waterLight, (1 - u) * 0.9);
        }
        break;
      }
      case "millstone": {
        const turning = (state === "turning" || state === "tuned") && since > 1300;
        if (turning) {
          // flour hangs in the air around stones that are turning
          for (let i = 0; i < 7; i++) {
            const u = (time / 2600 + i / 7) % 1;
            dot(at.x - 22 + ((i * 17) % 44) + Math.sin(time / 700 + i) * 2, at.y - 14 - u * 26, 1, 0xf2ead6, Math.sin(u * Math.PI) * 0.75);
          }
          // the runner stone shudders a hair as it goes round
          const art = this.objArt.get(o.id);
          if (art) art.y += Math.floor(time / 140) % 2 ? 0.5 : 0;
        }
        if (state === "tuned") {
          g.lineStyle(1, N.teal, 0.5 + Math.sin(time / 420) * 0.25);
          g.strokeEllipse(at.x, at.y - 30, 46, 16);
        }
        break;
      }
      case "chime": {
        if (state !== "tuned") break;
        const tw = Math.max(0, Math.sin(time / 380));
        dot(at.x - 2, at.y - 12, 1, 0xfff3c8, tw * tw);
        break;
      }
      default:
        break;
    }
  }
}
