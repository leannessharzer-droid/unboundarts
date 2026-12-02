// The world on screen: the ground, everything standing on it, the player and the always on Senses.
// This file only shows what the rules decide. It never decides a rule itself.
import Phaser from "phaser";
import type { Cond, ObjectDef, ZoneDef } from "../../core/schema";
import { anchorOf, DEFAULT_REACH, moveBy, solidBoxes, type Box } from "../../core/grid";
import { actionsFor, activeAffords, companionOf, isVisible, sensesOn, type Action } from "../../core/resolver";
import { allHold, placeAt, TILE } from "../../core/state";
import type { Btn } from "../input";
import { N, SENSE_COLOUR, type SenseColour } from "../palette";
import { GROUND_SCALE, paintDarkness, paintGround } from "../paint";
import type { Session, WorldView } from "../session";
import { frameOf, SHEET_URL, SHEETS } from "../sprites";

const STEP = 1000 / 60;
const SPEED = 118; // pixels a second
const VIEW_W = 640, VIEW_H = 360, ZOOM = 2;
type G = Phaser.GameObjects.Graphics;
type Img = Phaser.GameObjects.Image;
type Cameo = NonNullable<ZoneDef["cameos"]>[number];

/** Things further down the screen are drawn over things further up. Everything standing in the world sits between 3 and 4. */
const depthOf = (y: number) => 3 + Phaser.Math.Clamp(y + 200, 0, 9000) / 10000;
/** Pixel art must land on whole screen pixels or it shimmers. The camera doubles everything, so a half is a whole. */
const snap = (v: number) => Math.round(v * 2) / 2;
const sheetKey = (name: string) => `spr:${name}`;

const TONES: Record<string, [number, number]> = {
  neutral: [N.neutral, N.neutralDark], wood: [N.wood, N.woodDark], metal: [N.metal, N.metalDark], stone: [N.stone, N.stoneDark],
  cloth: [N.cloth, N.clothDark], hesper: [N.hesper, 0x8a5a2c], tam: [N.tam, 0x386768], dark: [0x2a2420, 0x1a1613],
};

export class WorldScene extends Phaser.Scene implements WorldView {
  ready: Promise<void>;
  private markReady!: () => void;
  private zone!: ZoneDef;
  private ground!: Phaser.GameObjects.Image;
  private darkImg!: Phaser.GameObjects.Image;
  private gWater!: G;
  private objG = new Map<string, G>(); // one drawing surface for each thing, so things and people sort by where they stand
  private objImg = new Map<string, Img>(); // the people who have real art
  private gShadow!: G;
  private gGlow!: G;
  private playerImg!: Img;
  private compImg!: Img; // the friend who follows
  private guestImg!: Img; // a creature passing through: being called out, or darting past
  private gRoof!: G;
  private gDark!: G;
  private gSense!: G;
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
  private roofAlpha = 1;
  private darkAlpha = 0;
  private walkMs = 0;
  private moving = false;
  private comp = { x: 0, y: 0, facing: 0, moving: false, placed: false, walkMs: 0, alpha: 1, perk: false };
  private trail: { x: number; y: number }[] = [];
  private visit: { obj: ObjectDef; phase: "go" | "in" | "wait" | "out"; t0: number; done: () => void } | null = null;
  private cameo: { def: Cameo; t0: number } | null = null;
  private callSpot: { x: number; y: number } | null = null;
  private lastCallProgress = 0;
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
  }

  private sprite(name: string): Img {
    const info = SHEETS[name]!;
    return this.add.image(0, 0, sheetKey(name), 0).setOrigin(0.5, info.foot / info.h).setVisible(false);
  }

  create(): void {
    this.cameras.main.setZoom(ZOOM);
    // The shapes are drawn smooth. The pixel art must not be: each sheet keeps its hard edges.
    for (const name of Object.keys(SHEETS)) this.textures.get(sheetKey(name)).setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.ground = this.add.image(0, 0, "__DEFAULT").setOrigin(0, 0).setDepth(0);
    this.gWater = this.add.graphics().setDepth(1);
    this.gShadow = this.add.graphics().setDepth(depthOf(-140)); // over flat things on the ground, under everything standing
    this.gGlow = this.add.graphics();
    this.playerImg = this.sprite("player");
    this.compImg = this.sprite("thrum");
    this.guestImg = this.sprite("thrum");
    this.gRoof = this.add.graphics().setDepth(4);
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
    const key = `ground:${this.zone.id}`;
    if (!this.textures.exists(key)) this.textures.addCanvas(key, paintGround(this.zone));
    this.ground.setTexture(key).setScale(1 / GROUND_SCALE);
    this.objects = pack.objectsByZone.get(this.zone.id) ?? [];
    for (const l of this.labels.values()) l.text.destroy();
    this.labels.clear();
    for (const g of this.objG.values()) g.destroy();
    this.objG.clear();
    for (const img of this.objImg.values()) img.destroy();
    this.objImg.clear();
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
    this.snapCamera();
  }

  rebuild(): void {
    this.flagTimes.clear();
    this.senseSince.clear();
    this.pulses = [];
    this.callSpot = null;
    this.buildZone();
  }

  changeZone(zone: string, spawn: string): Promise<void> {
    return new Promise((resolve) => {
      this.startFade(1, 170, () => {
        placeAt(this.session.state, this.session.pack, zone, spawn);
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

  private areaOf(c: number, r: number, want: "roof" | "dark") {
    return (this.zone.areas ?? []).find((a) => a[want] && c >= a.rect[0] && c < a.rect[0] + a.rect[2] && r >= a.rect[1] && r < a.rect[1] + a.rect[3]);
  }

  /** Is this object hidden under a roof the player is not standing beneath. */
  private underRoof(o: ObjectDef): boolean {
    const area = this.areaOf(Math.floor(o.at[0]), Math.floor(o.at[1]), "roof");
    return !!area && !this.inAreas.has(area.id);
  }

  // ------------------------------------------------------------------ buttons
  handle(btn: Btn): boolean {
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
    this.stepCompanion(dt);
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
      if (!isVisible(o, s) || this.underRoof(o)) continue;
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
        comp.facing = an.y < (v.obj.at[1] + 1) * TILE + 2 && v.obj.look.shape === "wallplate" ? 2 : 0;
        return;
      }
    } else {
      // Near something it can get into, it runs over and waits there, looking pleased with itself.
      let perkAt: { x: number; y: number } | null = null, best = 96;
      for (const o of this.objects) {
        if (!isVisible(o, s) || this.underRoof(o)) continue;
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

  private viewBounds(): { minX: number; maxX: number; minY: number; maxY: number } {
    const w = this.zone.rows[0]!.length * TILE, h = this.zone.rows.length * TILE;
    return {
      minX: w <= VIEW_W ? w / 2 : VIEW_W / 2, maxX: w <= VIEW_W ? w / 2 : w - VIEW_W / 2,
      minY: h <= VIEW_H ? h / 2 : VIEW_H / 2, maxY: h <= VIEW_H ? h / 2 : h - VIEW_H / 2,
    };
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

  private updatePrompt(): void {
    const { session } = this;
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
    const wheel = this.objects.find((o) => o.look.special === "wheel");
    const racing = !!this.zone.raceFlag && s.flags.has(this.zone.raceFlag);
    if (wheel && racing) {
      const an = anchorOf(wheel);
      session.sound.setMill(Math.max(0, 1 - Math.hypot(an.x - s.x, an.y - s.y) / 430));
    } else session.sound.setMill(0);
  }

  // ------------------------------------------------------------------ drawing
  private draw(time: number, delta: number): void {
    const { session } = this;
    const s = session.state;
    const t = session.t;

    // ---- water
    const gw = this.gWater;
    gw.clear();
    gw.lineStyle(1, N.waterLight, 0.45);
    for (const [c, r] of this.waterTiles) {
      const x = c * TILE + ((time * 0.018 + c * 37 + r * 91) % TILE), y = r * TILE + 8 + ((c * 13 + r * 29) % 16);
      gw.lineBetween(x, y, Math.min(x + 7, (c + 1) * TILE), y);
    }
    if (this.zone.raceFlag && s.flags.has(this.zone.raceFlag)) {
      const since = this.since([{ flag: this.zone.raceFlag }]);
      const reach = Math.min(this.raceTiles.length, Math.floor((since / 1500) * this.raceTiles.length));
      for (let i = 0; i < reach; i++) {
        const [c, r] = this.raceTiles[i]!;
        gw.fillStyle(N.water, 1);
        gw.fillRect(c * TILE + 3, r * TILE, TILE - 6, TILE);
        gw.fillStyle(N.waterLight, 0.5);
        const off = (time * 0.05 + i * 11) % TILE;
        const next = this.raceTiles[i + 1] ?? this.raceTiles[i - 1];
        const down = !next || next[0] === c; // does the water run down the screen here, or across it
        if (down) gw.fillRect(c * TILE + 8 + ((i * 7) % 12), r * TILE + off, 2, Math.min(6, TILE - off));
        else gw.fillRect(c * TILE + off, r * TILE + 10 + ((i * 7) % 10), Math.min(6, TILE - off), 2);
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

    // ---- roof and darkness: which areas is the player standing in
    const roofArea = (this.zone.areas ?? []).find((a) => a.roof);
    const inside = !!roofArea && this.inAreas.has(roofArea.id);
    const darkArea = (this.zone.areas ?? []).find((a) => a.dark && this.inAreas.has(a.id));
    const k = Math.min(1, delta * 0.008);
    this.roofAlpha += ((inside ? 0 : 1) - this.roofAlpha) * k;
    this.darkAlpha += ((this.zone.dark ? 0.9 : darkArea ? 0.62 : 0) - this.darkAlpha) * k;

    // ---- things, people and the player: each on its own surface, sorted by where it stands
    this.gShadow.clear();
    for (const o of this.objects) {
      const label = this.labels.get(o.id)!;
      const g = this.objG.get(o.id)!;
      const img = this.objImg.get(o.id);
      g.clear();
      if (!isVisible(o, s)) {
        label.text.setAlpha(0);
        img?.setVisible(false);
        continue;
      }
      const st = this.stateOf(o);
      const [w, h] = o.size ?? [1, 1];
      const flat = o.look.shape === "plate";
      const onWall = o.look.shape === "wallplate" || o.look.special === "door";
      const sortY = flat ? -150 : onWall ? o.at[1] * TILE + 12 : (o.at[1] + h) * TILE - 4;
      g.setDepth(depthOf(sortY));
      const cx = (o.at[0] + w / 2) * TILE, bottom = (o.at[1] + h) * TILE;
      const an = anchorOf(o);
      const dist = Math.hypot(an.x - s.x, an.y - s.y);
      if (img) this.drawPerson(g, img, o, cx, bottom, sortY, dist, time);
      else this.drawObject(g, o, st.state, st.since, time);
      // labels: people and signs always, other things when the player is close
      const near = dist < 78;
      const isSign = o.look.special === "sign";
      // Names crowd each other where things stand side by side. The one the player is about to use wins.
      const tg = this.target?.obj;
      const crowded = !!tg && tg.id !== o.id && o.look.shape !== "npc"
        && Math.abs((tg.at[0] + (tg.size?.[0] ?? 1) / 2) * TILE - cx) < 52 && Math.abs((tg.at[1] + (tg.size?.[1] ?? 1)) * TILE - bottom) < 24;
      const want = this.underRoof(o) || crowded ? 0 : o.look.shape === "npc" || isSign ? 1 : near ? 0.95 : 0;
      const key = st.labelKey ?? "";
      const words = key ? t(key) : "";
      if (label.key !== words) {
        label.key = words;
        label.text.setText(words);
      }
      const isTarget = this.target?.obj.id === o.id && !session.busy;
      // A name sits under its thing, unless the player is standing there. Then it slides above, out of the way.
      const top = o.at[1] * TILE;
      const above = isSign || (o.look.shape !== "npc" && s.y > bottom - 6 && Math.abs(s.x - cx) < (w * TILE) / 2 + 26);
      if (above) this.labelAbove.add(o.id);
      else this.labelAbove.delete(o.id);
      const ly = o.look.shape === "npc" ? this.headOf(o) - 12 : above ? top - (onWall ? 9 : 22) : bottom + (onWall ? 1 : 2);
      const slide = label.text.alpha < 0.05 ? 1 : Math.min(1, delta * 0.02);
      label.text.setPosition(cx, label.text.y + (ly - label.text.y) * slide);
      label.text.setAlpha(label.text.alpha + (want - label.text.alpha) * Math.min(1, delta * 0.012));
      label.text.setColor(isTarget ? "#ffe9b8" : "#f0e7d6");
    }
    this.drawPlayer(time);
    this.drawCompanion(time);

    // ---- roof
    const gr = this.gRoof;
    gr.clear();
    if (roofArea && this.roofAlpha > 0.01) {
      const [c, r, w, h] = roofArea.rect;
      const x = (c - 1) * TILE - 3, y = (r - 1) * TILE - 7, rw = (w + 2) * TILE + 6, rh = (h + 1) * TILE + 17;
      gr.fillStyle(0x5e554d, this.roofAlpha);
      gr.fillRect(x, y, rw, rh);
      gr.fillStyle(0x514942, this.roofAlpha);
      for (let yy = y + 9; yy < y + rh - 4; yy += 9) gr.fillRect(x, yy, rw, 1);
      gr.fillStyle(0x6d635a, this.roofAlpha);
      gr.fillRect(x, y + rh / 2 - 2, rw, 4);
      gr.fillStyle(0x38322d, this.roofAlpha);
      gr.fillRect(x, y + rh - 3, rw, 3);
    }

    // ---- darkness with a pool of lantern light
    const gd = this.gDark;
    gd.clear();
    if (this.darkAlpha > 0.01) {
      let light = 44;
      for (const id of s.items.keys()) light = Math.max(light, session.pack.items.get(id)?.light ?? 0);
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
      const hidden = this.underRoof(o);
      const acts = actionsFor(o, s, session.pack);
      const [w, h] = o.size ?? [1, 1];
      const onWall = o.look.shape === "wallplate";
      const cx = (o.at[0] + w / 2) * TILE, cy = onWall ? o.at[1] * TILE + 21 : (o.at[1] + h / 2) * TILE;
      for (const sense of senses) {
        const colour = SENSE_COLOUR[sense.colour];
        if (hidden && sense.colour !== "teal") continue; // sight stops at a roof, sound does not
        const born = this.senseSince.get(colour);
        const a = born === undefined ? 1 : Phaser.Math.Clamp((time - born - 250) / 900, 0, 1);
        const answers = acts.some((x) => x.rule.verb === sense.grantedBy);
        if (sense.colour === "amber") this.drawWorkings(gs, cx, cy, Math.max(w, h) * 13 + 4, time, a, colour);
        else if (sense.colour === "teal") this.drawTone(gs, cx, cy, time, a * (hidden ? 0.75 : 1), colour, answers, Math.max(w, h));
        else if (sense.colour === "moss") this.drawBurrow(gs, cx, onWall ? o.at[1] * TILE + 29 : cy, time, a, colour, answers);
        else this.drawMarks(gs, cx, cy, time, a, colour);
      }
    }

    // ---- effects on top
    const gf = this.gFx;
    gf.clear();
    this.pulses = this.pulses.filter((p) => time - p.t0 < 1100);
    for (const p of this.pulses) {
      const u = (time - p.t0) / 1100;
      gf.lineStyle(3 * (1 - u) + 1, p.colour, (1 - u) * 0.9);
      gf.strokeCircle(s.x, s.y - 6, 12 + u * 430);
    }
    if (this.target && !session.busy && !this.underRoof(this.target.obj)) {
      const o = this.target.obj;
      const [w] = o.size ?? [1, 1];
      const cx = (o.at[0] + w / 2) * TILE;
      const onWall = o.look.shape === "wallplate" || o.look.special === "door";
      const top = o.look.shape === "npc" ? this.headOf(o) - 14
        : this.labelAbove.has(o.id) ? o.at[1] * TILE - (onWall ? 12 : 25)
        : onWall ? o.at[1] * TILE + 4 : o.at[1] * TILE - 4;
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
        gf.fillRect(this.cam.x - VIEW_W, this.cam.y - VIEW_H, VIEW_W * 2, VIEW_H * 2);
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
    const hop = waiting ? Math.abs(Math.sin(time / 170)) * 3 : 0;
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

  /** The yard oven: its door hangs off until it is mended, then it is shut, then lit with the door swung wide. */
  private drawOven(g: G, cx: number, bottom: number, state: string, time: number): void {
    const lit = state === "lit", mended = lit || state === "mended";
    const bw = 54, bh = 25, bx = cx - bw / 2, by = bottom - bh - 5;
    g.fillStyle(0x000000, 0.2);
    g.fillEllipse(cx, bottom - 4, 62, 9);
    // chimney
    g.fillStyle(N.ink, 1);
    g.fillRect(cx + 11, by - 24, 13, 22);
    g.fillStyle(N.stoneDark, 1);
    g.fillRect(cx + 12, by - 23, 11, 21);
    g.fillStyle(N.stone, 1);
    g.fillRect(cx + 11, by - 24, 13, 3);
    // the dome and its base
    g.fillStyle(N.ink, 1);
    g.fillEllipse(cx, by + 3, bw + 2, 36);
    g.fillRoundedRect(bx - 1, by + 1, bw + 2, bh, 3);
    g.fillStyle(N.stone, 1);
    g.fillEllipse(cx, by + 3, bw, 33);
    g.fillStyle(N.stoneDark, 1);
    g.fillRoundedRect(bx, by + 6, bw, bh - 6, 2);
    g.lineStyle(1, N.stoneDark, 0.8);
    g.strokeEllipse(cx, by + 3, bw - 12, 22);
    // the mouth
    const mx = cx - 7, my = bottom - 6;
    const mouth = (w: number, h: number) => {
      g.fillEllipse(mx, my - h / 2, w, h);
      g.fillRect(mx - w / 2, my - h / 2, w, h / 2);
    };
    g.fillStyle(N.ink, 1);
    mouth(27, 24);
    if (lit) {
      const fl = 0.8 + Math.sin(time / 90) * 0.1 + Math.sin(time / 37) * 0.07;
      g.fillStyle(0xd9622a, fl);
      mouth(22, 20);
      g.fillStyle(0xf6c453, fl);
      g.fillEllipse(mx, my - 5, 13, 9);
      g.fillStyle(N.amber, 0.1);
      g.fillCircle(mx, my - 4, 28);
      // the door, swung wide on its hinge
      g.fillStyle(N.ink, 1);
      g.fillRect(mx - 21, my - 21, 6, 22);
      g.fillStyle(N.metalDark, 1);
      g.fillRect(mx - 20, my - 20, 4, 20);
      for (let i = 0; i < 4; i++) {
        const u = (time / 2800 + i / 4) % 1;
        g.fillStyle(0xcfc7b6, (1 - u) * 0.4);
        g.fillCircle(cx + 17.5 + Math.sin(u * 5 + i * 1.7) * 4, by - 26 - u * 36, 3 + u * 5);
      }
    } else if (mended) {
      g.fillStyle(N.metalDark, 1);
      mouth(22, 20);
      g.fillStyle(N.metal, 1);
      g.fillRect(mx - 1.5, my - 12, 3, 7);
      g.fillRect(mx - 9, my - 17, 18, 1.5);
    } else {
      g.fillStyle(0x15110f, 1);
      mouth(22, 20);
      // the door, hanging off one hinge
      const pts: [number, number][] = [[mx - 15, my - 20], [mx + 5, my - 14], [mx + 1, my + 3], [mx - 19, my - 3]];
      const quad = (grow: number, colour: number) => {
        g.fillStyle(colour, 1);
        g.beginPath();
        pts.forEach(([px, py], i) => {
          const qx = px + Math.sign(px - (mx - 7)) * grow, qy = py + Math.sign(py - (my - 8)) * grow;
          if (i === 0) g.moveTo(qx, qy);
          else g.lineTo(qx, qy);
        });
        g.closePath();
        g.fillPath();
      };
      quad(1, N.ink);
      quad(0, N.metalDark);
      g.fillStyle(N.warn, 1);
      g.fillCircle(mx - 15, my - 19, 2);
    }
  }

  private drawObject(g: G, o: ObjectDef, state: string, since: number, time: number): void {
    const [w, h] = o.size ?? [1, 1];
    const x0 = o.at[0] * TILE, y0 = o.at[1] * TILE;
    const cx = x0 + (w * TILE) / 2, cy = y0 + (h * TILE) / 2, bottom = y0 + h * TILE;
    const [tone, toneDark] = TONES[o.look.tone ?? "neutral"]!;
    const shadow = (sw: number) => {
      g.fillStyle(0x000000, 0.2);
      g.fillEllipse(cx, bottom - 4, sw, 8);
    };
    const special = o.look.special;

    if (special === "wheel") {
      const turning = state === "turning";
      const spin = turning ? Phaser.Math.Clamp((since - 900) / 1600, 0, 1) : 0;
      g.fillStyle(N.ink, 1);
      g.fillRect(x0 + 5, y0 + 1, 22, h * TILE - 2);
      g.fillStyle(N.woodDark, 1);
      g.fillRect(x0 + 7, y0 + 3, 18, h * TILE - 6);
      const phase = turning ? (time * 0.03 * spin) % 12 : 4;
      g.fillStyle(N.wood, 1);
      for (let yy = y0 + 3 + phase; yy < bottom - 5; yy += 12) g.fillRect(x0 + 7, yy, 18, 3);
      g.fillStyle(N.ink, 1);
      g.fillRect(x0 + 14, y0 + 1, 4, h * TILE - 2);
      if (spin > 0.3) {
        g.fillStyle(N.waterLight, 0.7);
        for (let i = 0; i < 4; i++) {
          const u = (time / 420 + i / 4) % 1;
          g.fillCircle(x0 + 8 + i * 5, bottom - 2 + u * 6, 1.6 * (1 - u) + 0.6);
        }
      }
      return;
    }
    if (special === "millstone") {
      const turning = state === "turning" || state === "tuned";
      const spin = turning ? Phaser.Math.Clamp((since - 1300) / 1800, 0, 1) : 0;
      const ang = turning ? (time / 1100) * spin : 0.4;
      g.fillStyle(0x000000, 0.25);
      g.fillEllipse(cx, cy + 6, 62, 52);
      g.fillStyle(N.ink, 1);
      g.fillCircle(cx, cy, 28);
      g.fillStyle(N.stoneDark, 1);
      g.fillCircle(cx, cy, 26.5);
      g.fillStyle(N.stone, 1);
      g.fillCircle(cx, cy - 2, 24);
      g.lineStyle(1.5, N.stoneDark, 1);
      for (let i = 0; i < 6; i++) {
        const a = ang + (i / 6) * Math.PI * 2;
        g.lineBetween(cx + Math.cos(a) * 7, cy - 2 + Math.sin(a) * 7, cx + Math.cos(a) * 22, cy - 2 + Math.sin(a) * 22);
      }
      g.fillStyle(N.ink, 1);
      g.fillCircle(cx, cy - 2, 5);
      if (state === "tuned") {
        g.lineStyle(1.5, N.teal, 0.8);
        g.strokeCircle(cx, cy - 2, 15);
      }
      return;
    }
    if (special === "hatch") {
      const open = state === "open";
      const slide = open ? Phaser.Math.Clamp(since / 900, 0, 1) : 0;
      g.fillStyle(N.ink, 1);
      g.fillRect(x0 + 2, y0 + 2, 28, 28);
      if (open) {
        g.fillStyle(0x0e0c0b, 1);
        g.fillRect(x0 + 4, y0 + 4, 24, 24);
        g.fillStyle(N.woodDark, 1);
        g.fillRect(x0 + 9, y0 + 5, 2, 22);
        g.fillRect(x0 + 21, y0 + 5, 2, 22);
        for (let i = 0; i < 3; i++) g.fillRect(x0 + 9, y0 + 9 + i * 7, 14, 2);
      }
      const lidW = 24 * (1 - slide);
      if (lidW > 0.5) {
        g.fillStyle(N.woodDark, 1);
        g.fillRect(x0 + 4, y0 + 4, lidW, 24);
        g.fillStyle(N.wood, 1);
        for (let i = 0; i < 3; i++) g.fillRect(x0 + 4, y0 + 5 + i * 8, lidW, 6);
      }
      return;
    }
    if (special === "ladder") {
      g.fillStyle(0xcdbf9f, 0.16);
      g.fillRect(x0 + 2, y0 + 2, 28, 28);
      g.fillStyle(N.woodDark, 1);
      g.fillRect(x0 + 8, y0 + 2, 3, 28);
      g.fillRect(x0 + 21, y0 + 2, 3, 28);
      for (let i = 0; i < 4; i++) g.fillRect(x0 + 8, y0 + 5 + i * 7, 16, 2);
      return;
    }
    if (special === "door" && o.look.shape === "none") {
      // the mill door, set into the front wall
      const open = state === "open" && since > 2300;
      g.fillStyle(0x4b4540, 1);
      g.fillRect(x0, y0, TILE, 10);
      if (open) {
        g.fillStyle(0x2a2420, 0.55);
        g.fillRect(x0 + 2, y0 + 10, 28, 8);
        g.fillStyle(N.woodDark, 1);
        g.fillRect(x0 + 1, y0 + 8, 5, 24);
      } else {
        g.fillStyle(N.ink, 1);
        g.fillRect(x0 + 2, y0 + 8, 28, 24);
        g.fillStyle(N.woodDark, 1);
        g.fillRect(x0 + 4, y0 + 10, 24, 22);
        g.fillStyle(N.wood, 1);
        g.fillRect(x0 + 4, y0 + 10, 11, 22);
        g.fillStyle(N.metalDark, 1);
        g.fillRect(x0 + 3, y0 + 19, 26, 3);
      }
      return;
    }

    switch (o.look.shape) {
      case "npc": {
        const bob = Math.sin(time / 600 + x0) * 0.8;
        shadow(20);
        g.fillStyle(N.ink, 1);
        g.fillRoundedRect(cx - 9, cy - 9 - bob, 18, 23, 6);
        g.fillStyle(tone, 1);
        g.fillRoundedRect(cx - 8, cy - 8 - bob, 16, 21, 5);
        g.fillStyle(toneDark, 1);
        g.fillRect(cx - 8, cy + 3 - bob, 16, 3);
        g.fillStyle(N.ink, 1);
        g.fillCircle(cx, cy - 14 - bob, 7.5);
        g.fillStyle(0xe2cdb0, 1);
        g.fillCircle(cx, cy - 14 - bob, 6.5);
        g.fillStyle(N.ink, 1);
        g.fillRect(cx - 3, cy - 14 - bob, 1.6, 2);
        g.fillRect(cx + 1.4, cy - 14 - bob, 1.6, 2);
        break;
      }
      case "wallplate": {
        const px = x0 + 5, py = y0 + 12, pw = 22, ph = 17;
        if (special === "door") {
          g.fillStyle(N.ink, 1);
          g.fillRect(x0 + 5, y0 + 2, 22, 30);
          g.fillStyle(toneDark, 1);
          g.fillRect(x0 + 7, y0 + 4, 18, 28);
          g.fillStyle(N.metal, 1);
          g.fillRect(x0 + 20, y0 + 18, 3, 3);
          break;
        }
        if (special === "gap") {
          // a hole at the foot of the wall, about the size of a cat
          g.fillStyle(N.ink, 1);
          g.fillEllipse(cx, y0 + 29, 20, 16);
          g.fillStyle(0x0c0a09, 1);
          g.fillEllipse(cx, y0 + 30, 16, 12);
          g.fillStyle(0x5f544b, 1);
          g.fillRect(cx - 13, y0 + 34, 3, 2);
          g.fillRect(cx + 10, y0 + 35, 2, 2);
          g.fillRect(cx + 5, y0 + 36.5, 2, 1.5);
          const call = this.session.stage.call;
          const watching = (state === "eyes" || state === "bread") && !(call && call.progress > 0.04);
          if (watching && (time + o.at[0] * 977) % 3300 > 130) {
            // two eyes that follow the player, and get very large when there is bread
            const s = this.session.state;
            const lookX = Phaser.Math.Clamp((s.x - cx) / 70, -0.8, 0.8), lookY = Phaser.Math.Clamp((s.y - (y0 + 30)) / 90, -0.3, 0.6);
            const r = state === "bread" ? 2.5 : 1.8;
            g.fillStyle(0xf3e9c8, 1);
            g.fillCircle(cx - 3.4, y0 + 29.5, r);
            g.fillCircle(cx + 3.4, y0 + 29.5, r);
            g.fillStyle(N.ink, 1);
            g.fillCircle(cx - 3.4 + lookX, y0 + 29.5 + lookY, r * 0.45);
            g.fillCircle(cx + 3.4 + lookX, y0 + 29.5 + lookY, r * 0.45);
          }
          if (state === "bread" && !call?.done) {
            const at = this.lureSpot(o);
            g.fillStyle(0x000000, 0.22);
            g.fillEllipse(at.x, at.y + 4, 16, 6);
            g.fillStyle(N.ink, 1);
            g.fillEllipse(at.x, at.y, 15, 10);
            g.fillStyle(0xb07a3c, 1);
            g.fillEllipse(at.x, at.y, 13, 8);
            g.fillStyle(0xd9a45c, 1);
            g.fillEllipse(at.x - 1, at.y - 1.5, 9, 4);
            g.lineStyle(1, 0x8a5a2c, 1);
            g.lineBetween(at.x - 3, at.y - 2.5, at.x - 1, at.y + 1);
            g.lineBetween(at.x + 1, at.y - 2.5, at.x + 3, at.y + 1);
          }
          break;
        }
        if (special === "sign") {
          // a painted board, with a lamp kept lit over it
          g.fillStyle(N.amber, 0.16 + Math.sin(time / 190) * 0.04);
          g.fillCircle(cx, y0 + 5, 11);
          g.fillStyle(N.ink, 1);
          g.fillRect(cx - 3, y0, 6, 9);
          g.fillStyle(N.amber, 0.9 + Math.sin(time / 80) * 0.1);
          g.fillRect(cx - 1.5, y0 + 2, 3, 5);
          g.fillStyle(N.ink, 1);
          g.fillRect(x0 + 2, y0 + 11, 28, 15);
          g.fillStyle(tone, 1);
          g.fillRect(x0 + 3, y0 + 12, 26, 13);
          g.fillStyle(N.bone, 0.92);
          for (let i = 0; i < 5; i++) g.fillRect(x0 + 6 + i * 4.3, y0 + 15 + (i % 2), 2.6, 3 + ((i * 3) % 4));
          g.fillStyle(toneDark, 1);
          g.fillRect(x0 + 6, y0 + 22, 20, 1);
          break;
        }
        if (special === "chime") {
          g.fillStyle(N.ink, 1);
          g.fillRect(cx - 1, y0 + 6, 2, 6);
          g.fillTriangle(cx - 8, y0 + 24, cx + 8, y0 + 24, cx, y0 + 9);
          g.fillStyle(state === "tuned" ? 0xd9c27a : tone, 1);
          g.fillTriangle(cx - 6, y0 + 23, cx + 6, y0 + 23, cx, y0 + 12);
          g.fillStyle(N.ink, 1);
          g.fillCircle(cx + (state === "tuned" ? Math.sin(time / 300) * 1.5 : 0), y0 + 25, 2);
          break;
        }
        g.fillStyle(N.ink, 1);
        g.fillRect(px - 1, py - 1, pw + 2, ph + 2);
        g.fillStyle(tone, 1);
        g.fillRect(px, py, pw, ph);
        if (special === "lever") {
          const mended = state === "mended";
          const swing = mended ? Phaser.Math.Clamp(since / 500, 0, 1) : 0;
          const a = Phaser.Math.Linear(2.3, -0.9, swing);
          const pvx = px + pw / 2, pvy = py + ph / 2 + 2;
          g.lineStyle(3.2, N.ink, 1);
          g.lineBetween(pvx, pvy, pvx + Math.cos(a) * 13, pvy + Math.sin(a) * 13);
          g.lineStyle(1.8, mended ? N.bone : N.warn, 1);
          g.lineBetween(pvx, pvy, pvx + Math.cos(a) * 12, pvy + Math.sin(a) * 12);
          g.fillStyle(N.ink, 1);
          g.fillCircle(pvx, pvy, 3);
        } else {
          // scratches, or a blank stretch of wall
          const read = state === "read";
          g.lineStyle(1, read ? N.violet : toneDark, read ? 0.95 : 0.9);
          const marks = o.id.includes("mark") || read;
          if (marks) {
            for (let i = 0; i < 4; i++) {
              const yy = py + 3 + i * 3.6;
              if (read) g.lineBetween(px + 3, yy, px + pw - 3 - ((i * 5) % 7), yy);
              else g.lineBetween(px + 3 + ((i * 7) % 5), yy, px + 9 + ((i * 11) % 9), yy + 1.5);
            }
          }
        }
        break;
      }
      case "plate": {
        if (special === "drain") {
          g.fillStyle(N.ink, 1);
          g.fillRoundedRect(x0 + 5, y0 + 7, 22, 18, 3);
          g.fillStyle(0x0e0c0b, 1);
          g.fillRoundedRect(x0 + 7, y0 + 9, 18, 14, 2);
          if (state !== "empty") {
            // something down there catches the light now and then
            const tw = Math.max(0, Math.sin(time / 520 + 1));
            g.fillStyle(0xe7c35a, tw * tw * 0.9);
            g.fillRect(cx + 2, cy + 1, 2, 2);
          }
          g.fillStyle(toneDark, 1);
          for (let i = 0; i < 4; i++) g.fillRect(x0 + 9 + i * 4.4, y0 + 8, 1.8, 16);
          break;
        }
        g.fillStyle(N.ink, 1);
        g.fillRect(x0 + 3, y0 + 3, 26, 26);
        g.fillStyle(tone, 1);
        g.fillRect(x0 + 5, y0 + 5, 22, 22);
        break;
      }
      case "post": {
        // the yard pump
        shadow(26);
        const mended = state === "mended";
        g.fillStyle(N.ink, 1);
        g.fillRect(cx + 4, bottom - 14, 16, 10);
        g.fillStyle(mended ? N.water : 0x3a342f, 1);
        g.fillRect(cx + 6, bottom - 12, 12, 6);
        g.fillStyle(N.ink, 1);
        g.fillRoundedRect(cx - 7, y0 + 3, 11, 26, 3);
        g.fillStyle(tone, 1);
        g.fillRoundedRect(cx - 6, y0 + 4, 9, 24, 2);
        g.fillStyle(toneDark, 1);
        g.fillRect(cx + 3, y0 + 13, 7, 4);
        const pump = mended ? Math.sin(time / 500) * 0.35 : 0.9;
        g.lineStyle(3, N.ink, 1);
        g.lineBetween(cx - 2, y0 + 6, cx - 2 - Math.cos(pump) * 13, y0 + 6 + Math.sin(pump) * 13 - 4);
        if (mended) {
          g.fillStyle(N.waterLight, 0.9);
          const u = (time / 380) % 1;
          g.fillRect(cx + 9, y0 + 17 + u * 5, 1.6, 4);
        }
        break;
      }
      case "heap": {
        shadow(28);
        const taken = state === "taken";
        const bits: [number, number, number, number, number][] = [[-10, -6, 12, 7, toneDark], [0, -10, 11, 8, tone], [-4, -14, 9, 6, 0x7a5a45], [5, -5, 8, 5, toneDark], [-12, -11, 6, 5, 0x7a5a45]];
        for (const [bx, by, bw, bh, col] of taken ? bits.slice(0, 3) : bits) {
          g.fillStyle(N.ink, 1);
          g.fillRect(cx + bx - 1, bottom - 6 + by - 1, bw + 2, bh + 2);
          g.fillStyle(taken ? 0x7a5a45 : col, 1);
          g.fillRect(cx + bx, bottom - 6 + by, bw, bh);
        }
        if (!taken) {
          g.fillStyle(N.ink, 1);
          g.fillCircle(cx + 3, bottom - 20, 5);
          g.fillStyle(0xc9b06a, 1);
          g.fillCircle(cx + 3, bottom - 20, 4);
          g.fillStyle(N.ink, 1);
          g.fillCircle(cx + 3, bottom - 20, 1.3);
        }
        break;
      }
      case "disc": {
        shadow(30);
        for (const [dx, dy] of [[-6, -2], [7, -1], [0, -11]] as [number, number][]) {
          g.fillStyle(N.ink, 1);
          g.fillCircle(cx + dx, cy + dy + 2, 9);
          g.fillStyle(tone, 1);
          g.fillCircle(cx + dx, cy + dy + 2, 8);
          g.lineStyle(1, toneDark, 1);
          g.strokeCircle(cx + dx, cy + dy + 2, 5);
        }
        break;
      }
      case "box": {
        if (special === "oven") {
          this.drawOven(g, cx, bottom, state, time);
          break;
        }
        if (special === "sack") {
          const taken = state === "taken";
          shadow(26);
          g.fillStyle(N.ink, 1);
          g.fillEllipse(cx, bottom - 15, 25, taken ? 22 : 27);
          g.fillStyle(tone, 1);
          g.fillEllipse(cx, bottom - 15, 22.5, taken ? 19.5 : 24.5);
          g.fillStyle(toneDark, 1);
          g.fillEllipse(cx + 3.5, bottom - 12, 12, taken ? 11 : 15);
          if (taken) {
            // open, and a good deal lighter
            g.fillStyle(N.ink, 1);
            g.fillEllipse(cx, bottom - 23, 15, 7);
            g.fillStyle(0xd9b45a, 1);
            g.fillEllipse(cx, bottom - 22.5, 12, 4.5);
          } else {
            g.fillStyle(N.ink, 1);
            g.fillRect(cx - 4.5, bottom - 33, 9, 7);
            g.fillStyle(tone, 1);
            g.fillRect(cx - 3.5, bottom - 32, 7, 5);
            g.fillStyle(0x7a5a45, 1);
            g.fillRect(cx - 4.5, bottom - 28, 9, 1.6);
          }
          break;
        }
        const bw = w * TILE - 8, bh = special === "bench" ? 20 : 22;
        const bx = cx - bw / 2, by = bottom - bh - 5;
        shadow(bw + 4);
        g.fillStyle(N.ink, 1);
        g.fillRoundedRect(bx - 1, by - 1, bw + 2, bh + 2, 3);
        g.fillStyle(toneDark, 1);
        g.fillRoundedRect(bx, by, bw, bh, 2);
        g.fillStyle(tone, 1);
        g.fillRoundedRect(bx, by, bw, 9, 2);
        if (o.look.tone === "cloth") {
          g.fillStyle(toneDark, 1);
          g.fillRect(cx - 4, by - 3, 8, 4);
        }
        if (special === "bench") {
          g.fillStyle(N.metal, 1);
          g.fillRect(bx + 6, by + 2, 12, 2);
          g.fillRect(bx + 24, by + 3, 3, 5);
          g.fillStyle(0xc9b06a, 1);
          g.fillCircle(bx + 40, by + 4, 3);
          g.fillStyle(N.ink, 1);
          g.fillRect(bx + 3, by + bh, 3, 5);
          g.fillRect(bx + bw - 6, by + bh, 3, 5);
          if (state === "read") {
            // the ledger, with what the lantern found written across it
            g.fillStyle(0xe9e1d0, 1);
            g.fillRect(bx + 28, by + 1.5, 13, 6.5);
            g.lineStyle(1, N.violet, 0.95);
            for (let i = 0; i < 3; i++) g.lineBetween(bx + 30, by + 3 + i * 2, bx + 39 - (i % 2) * 3, by + 3 + i * 2);
          }
          if (state === "used") {
            // a lens stand, left out where it was used
            g.fillStyle(N.ink, 1);
            g.fillCircle(bx + bw - 13, by - 3, 5.5);
            g.fillStyle(N.violet, 0.75 + Math.sin(time / 300) * 0.15);
            g.fillCircle(bx + bw - 13, by - 3, 4);
            g.fillStyle(N.ink, 1);
            g.fillRect(bx + bw - 14, by + 2, 2, 3);
          }
        }
        if (state === "lantern") {
          const ly = by - 11;
          g.fillStyle(N.amber, 0.16 + Math.sin(time / 90) * 0.04);
          g.fillCircle(cx, ly + 5, 11);
          g.fillStyle(N.ink, 1);
          g.fillRect(cx - 4, ly, 8, 11);
          g.fillRect(cx - 2, ly - 3, 4, 3);
          g.fillStyle(N.amber, 0.85 + Math.sin(time / 70) * 0.15);
          g.fillRect(cx - 2.5, ly + 2, 5, 7);
        }
        break;
      }
      default:
        break;
    }
  }
}
