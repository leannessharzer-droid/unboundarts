// The hands on interactions, drawn over the world: Echo Mend, Cracked Song, Grind, Call and Brew.
// The rules of each live in src/core/puzzles. This file is only the hands and the eyes.
import Phaser from "phaser";
import { tileWalkable } from "../../core/grid";
import type { BrewPuzzle, CallPuzzle, GrindPuzzle, MendPuzzle, TunePuzzle } from "../../core/schema";
import { crush, crushWindow, heatWindow, isFine, pour, pourBand, scrape, setHeat, settle, startBrew, takeOff, tipBack, warm, type BrewEvent, type BrewState, type Heat } from "../../core/puzzles/brew";
import { callClose, callOff, nudgeHum, setHum, startCall, stepCall, wantedNote, type CallState } from "../../core/puzzles/call";
import { grindBand, inBand, startGrind, stepGrind, type GrindState } from "../../core/puzzles/grind";
import { FADE_MS, fitNow, ghostShows, MEND_TIERS, MOTION, namePart, phaseAt, placeOpen, pose, realPose, startMend, stepMend, type MendOptions, type MendState } from "../../core/puzzles/mend";
import { freqOf, HOLD_MS, KEY_STRING, listenAgain, noteAt, pressString, releaseString, startTune, stepTune, STRINGS, wobble, type TuneOptions, type TuneState } from "../../core/puzzles/tune";
import { logEvent, TILE } from "../../core/state";
import type { ToneHandle } from "../audio";
import type { Btn } from "../input";
import { N } from "../palette";
import type { CallStage, PuzzleRunner, Session } from "../session";
import { drawShapeAt } from "../shapes";

type G = Phaser.GameObjects.Graphics;
interface Pt {
  x: number;
  y: number;
}

interface View {
  update(dt: number): void;
  draw(g: G, time: number): void;
  handle(btn: Btn): void;
  down(p: Pt): void;
  move(p: Pt): void;
  up(p: Pt): void;
  wheel(dir: number): void;
  close(): void;
}

function mix(a: number, b: number, t: number): number {
  const ch = (shift: number) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

function backdrop(g: G, x: number, y: number, w: number, h: number): void {
  g.fillStyle(N.dark, 0.74);
  g.fillRect(-20, -20, 680, 400);
  g.fillStyle(N.ink, 1);
  g.fillRoundedRect(x - 2, y - 2, w + 4, h + 4, 10);
  g.fillStyle(0x2b2521, 1);
  g.fillRoundedRect(x, y, w, h, 8);
}

// ====================================================================== Echo Mend
// The machine runs. Its ghost runs over it, true. Watch for the part that parts ways with its ghost, name it,
// then set it back in the moment its ghost comes to rest in its outline.
const GHOST = 0x6fd6c8, BRASS = 0xb89a55, PLATE = 0x1f1a17;

class MendView implements View {
  st: MendState;
  private o: MendOptions;
  private cursor = 0;
  private doneAt: number | null = null;
  private flash = new Map<string, number>();
  private lastPhase = 0;
  private readonly board = { x: 120, y: 58, w: 400, h: 200 };
  private readonly S = 28;

  constructor(private def: MendPuzzle, private session: Session, private finish: (ok: boolean) => void) {
    this.st = startMend(def);
    this.o = { steady: session.perk("mend_steady"), assist: session.prefs.assist };
    this.say("ui.mend.watch");
  }

  /** For tests and the play log: is the part's place open right now, and which fault is next. */
  get open(): boolean {
    return placeOpen(this.def, this.st, this.o);
  }
  get choiceIds(): string[] {
    return this.choices();
  }
  get cursorAt(): number {
    return this.cursor;
  }

  partPos(id: string): Pt {
    const p = this.def.parts.find((x) => x.id === id)!;
    return { x: this.board.x + p.x * this.board.w, y: this.board.y + p.y * this.board.h };
  }

  /** The parts the player can point at right now. */
  private choices(): string[] {
    return this.def.parts.filter((p) => !this.st.fixed.includes(p.id)).map((p) => p.id);
  }

  private say(key: string, tone: "plain" | "good" | "warn" = "plain"): void {
    this.session.ui.puzzleStatus(key ? this.session.t(key) : "", tone);
  }

  private name(id: string): void {
    const r = namePart(this.def, this.st, id);
    if (r === "right") {
      this.session.sound.play("pull");
      const part = this.def.parts.find((p) => p.id === id)!;
      this.say(part.item ? "ui.mend.named.item" : "ui.mend.named");
    } else if (r === "true") {
      this.session.sound.play("wrong");
      this.say("ui.mend.true", "warn");
    } else if (r === "fading") this.say("ui.mend.fading", "warn");
  }

  private fit(): void {
    const id = this.st.fitting;
    const r = fitNow(this.def, this.st, this.o);
    if (r === "seated" || r === "done") {
      this.session.sound.play("snap");
      if (id) this.flash.set(id, this.st.clock);
      if (r === "done") {
        this.doneAt = this.st.clock;
        this.session.sound.play("mended");
        this.say("ui.mend.done", "good");
      } else {
        this.say("ui.mend.seated");
        this.cursor = 0;
      }
    } else if (r === "early" || r === "late") {
      this.session.sound.play("wrong");
      this.say(r === "early" ? "ui.mend.early" : "ui.mend.late", "warn");
    }
  }

  private nearest(p: Pt): string | null {
    let best: { id: string; d: number } | null = null;
    for (const id of this.choices()) {
      const q = this.partPos(id), d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < 34 && (!best || d < best.d)) best = { id, d };
    }
    return best?.id ?? null;
  }

  down(p: Pt): void {
    if (this.doneAt !== null) return;
    if (this.st.stage === "fit") {
      // anywhere on the board sets the part in: the timing is the skill, not the aim
      const b = this.board;
      if (p.x > b.x - 20 && p.x < b.x + b.w + 20 && p.y > b.y - 20 && p.y < b.y + b.h + 40) this.fit();
      return;
    }
    const id = this.nearest(p);
    if (id) {
      this.cursor = this.choices().indexOf(id);
      this.name(id);
    }
  }
  move(): void {}
  up(): void {}
  wheel(dir: number): void {
    if (this.st.stage === "watch") this.step(dir > 0 ? 1 : -1);
  }

  private step(by: number): void {
    const n = this.choices().length;
    this.cursor = (((this.cursor + by) % n) + n) % n;
    this.session.sound.play("tick");
  }

  handle(btn: Btn): void {
    if (btn === "cancel") return this.finish(false);
    if (this.doneAt !== null) return;
    if (btn === "left" || btn === "up") this.step(-1);
    else if (btn === "right" || btn === "down") this.step(1);
    else if (btn === "use") {
      if (this.st.stage === "fit") this.fit();
      else {
        const id = this.choices()[Math.min(this.cursor, this.choices().length - 1)];
        if (id) this.name(id);
      }
    }
  }

  update(dt: number): void {
    if (this.doneAt !== null) {
      this.st.clock += dt;
      if (this.st.clock - this.doneAt > 1000) {
        this.doneAt = null;
        this.finish(true);
      }
      return;
    }
    stepMend(this.st, dt);
    // on the first two tiers a soft tick marks each time the machine comes round to rest
    const ph = phaseAt(this.def, this.st, this.o);
    if (this.def.tier <= 2 && ph < this.lastPhase) this.session.sound.play("tick");
    this.lastPhase = ph;
    if (this.st.stage === "watch" && this.st.clock >= this.st.fadedUntil && this.st.fadedUntil > 0) {
      this.st.fadedUntil = 0;
      this.say("ui.mend.watch");
    }
  }

  /** Draw one part at a pose. */
  private drawPart(g: G, id: string, value: number, style: "real" | "ghost" | "outline" | "worn", alpha = 1): void {
    const part = this.def.parts.find((p) => p.id === id)!;
    const { x, y } = this.partPos(id);
    const S = this.S, motion = MOTION[part.shape];
    let angle = 0, sy = 1, dx = 0, dy = 0, glow = 0;
    if (motion === "turn") angle = value * Math.PI * 2;
    else if (motion === "slide") {
      const d = value * 12;
      if (part.rot % 2 === 0) dx = d;
      else dy = d;
    } else if (motion === "swing") angle = value * 0.9;
    else if (motion === "squash") sy = 1 - value * 0.45;
    else if (motion === "rock") angle = value * 0.55;
    else glow = value;
    const cx = x + dx, cy = y + dy;
    if (style === "outline") {
      g.lineStyle(1.3, N.bone, 0.4 * alpha);
      drawShapeAt(g, part.shape, x, y, S * 1.06, part.rot, 0, 1, false, 0);
      return;
    }
    if (style === "ghost") {
      if (motion === "glow" && glow > 0.02) {
        g.fillStyle(GHOST, 0.16 * glow * alpha);
        g.fillCircle(cx, cy, S * (1.1 + glow * 0.7));
      }
      g.fillStyle(GHOST, 0.14 * alpha);
      drawShapeAt(g, part.shape, cx, cy, S, part.rot, angle, sy, true, PLATE);
      g.lineStyle(5, GHOST, 0.22 * alpha);
      drawShapeAt(g, part.shape, cx, cy, S, part.rot, angle, sy, false, 0);
      g.lineStyle(1.8, 0xb8fff4, 0.95 * alpha);
      drawShapeAt(g, part.shape, cx, cy, S, part.rot, angle, sy, false, 0);
      if (motion === "turn") {
        // a notch, so a turning part shows which way round it is
        const a = (part.rot * Math.PI) / 2 + angle - Math.PI / 2;
        g.fillStyle(GHOST, 0.9 * alpha);
        g.fillCircle(cx + Math.cos(a) * S * 0.62, cy + Math.sin(a) * S * 0.62, 2.4);
      }
      return;
    }
    if (motion === "glow") {
      g.fillStyle(0xffd27a, 0.08 + 0.3 * glow);
      g.fillCircle(cx, cy, S * (1 + glow * 0.8));
    }
    g.fillStyle(N.ink, 1);
    drawShapeAt(g, part.shape, cx, cy + 1.5, S * 1.07, part.rot, angle, sy, true, N.ink);
    const flash = this.flash.get(id);
    const lit = flash !== undefined ? Math.max(0, 1 - (this.st.clock - flash) / 600) : 0;
    const base = style === "worn" ? 0x8f8270 : motion === "glow" ? mix(0x8a7a52, 0xffe7a8, glow) : BRASS;
    g.fillStyle(mix(base, 0xfff3c8, lit), 1);
    drawShapeAt(g, part.shape, cx, cy, S, part.rot, angle, sy, true, PLATE);
    if (motion === "turn") {
      const a = (part.rot * Math.PI) / 2 + angle - Math.PI / 2;
      g.fillStyle(N.ink, 1);
      g.fillCircle(cx + Math.cos(a) * S * 0.62, cy + Math.sin(a) * S * 0.62, 2.2);
    }
    if (style === "worn") {
      // dents and scratches: it looks worse than it works
      g.lineStyle(1.2, 0x3a322b, 0.9);
      g.lineBetween(cx - 8, cy - 5, cx + 2, cy + 3);
      g.lineBetween(cx + 4, cy - 7, cx + 9, cy - 2);
      g.fillStyle(0x5a4e43, 1);
      g.fillCircle(cx - 3, cy + 6, 2);
    }
  }

  draw(g: G, time: number): void {
    const b = this.board, st = this.st, def = this.def;
    backdrop(g, b.x - 16, b.y - 16, b.w + 32, b.h + 44);
    g.fillStyle(PLATE, 1);
    g.fillRoundedRect(b.x, b.y, b.w, b.h, 6);
    g.fillStyle(0x3a322b, 1);
    for (const [rx, ry] of [[8, 8], [b.w - 8, 8], [8, b.h - 8], [b.w - 8, b.h - 8]] as [number, number][]) g.fillCircle(b.x + rx, b.y + ry, 2.5);
    // the rods that join the parts
    g.lineStyle(2, 0x3a322b, 1);
    for (let i = 1; i < def.parts.length; i++) {
      const a = this.partPos(def.parts[i - 1]!.id), c = this.partPos(def.parts[i]!.id);
      g.lineBetween(a.x, a.y, c.x, c.y);
    }
    const ph = phaseAt(def, st, this.o), plain = MEND_TIERS[def.tier as 1].plain;
    const ghostA = this.doneAt !== null ? 0 : ghostShows(def, st, this.o);
    for (const part of def.parts) {
      const missing = st.fitting === part.id;
      const fixed = st.fixed.includes(part.id);
      const fault = fixed ? undefined : part.fault;
      this.drawPart(g, part.id, 0, "outline");
      if (!missing) this.drawPart(g, part.id, realPose(MOTION[part.shape], fault, ph, plain, st.clock), part.worn ? "worn" : "real");
      if (ghostA > 0) this.drawPart(g, part.id, pose(MOTION[part.shape], ph), "ghost", ghostA);
      if (missing) {
        // its place: on the first two tiers it glows while it is open
        const open = placeOpen(def, st, this.o);
        const q = this.partPos(part.id);
        if (def.tier <= 2 && open) {
          g.lineStyle(3, N.amber, 0.9);
          g.strokeCircle(q.x, q.y, this.S * 1.35);
        }
        // the new part waits above its place
        const bob = Math.sin(time / 260) * 2;
        g.fillStyle(N.ink, 1);
        drawShapeAt(g, part.shape, q.x, q.y - 42 + bob + 1.5, this.S * 0.8, part.rot, 0, 1, true, N.ink);
        g.fillStyle(0xe9dcb8, 1);
        drawShapeAt(g, part.shape, q.x, q.y - 42 + bob, this.S * 0.74, part.rot, 0, 1, true, 0x2b2521);
      }
    }
    // the cursor for buttons
    if (st.stage === "watch" && this.doneAt === null && this.session.input.device !== "touch") {
      const id = this.choices()[Math.min(this.cursor, this.choices().length - 1)];
      if (id) {
        const q = this.partPos(id);
        g.lineStyle(2, N.amber, 0.55 + Math.sin(time / 160) * 0.35);
        g.strokeCircle(q.x, q.y, 31);
      }
    }
    // the memory fading after a wrong guess: a ring that closes as it comes back
    if (st.clock < st.fadedUntil) {
      const u = 1 - (st.fadedUntil - st.clock) / FADE_MS;
      g.lineStyle(3, GHOST, 0.8);
      g.beginPath();
      g.arc(b.x + b.w - 18, b.y + 18, 9, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2);
      g.strokePath();
    }
    // one pip for each fault
    st.faults.forEach((id, i) => {
      const px = b.x + b.w - 12 - (st.faults.length - 1 - i) * 16, py = b.y + b.h + 14;
      g.fillStyle(N.ink, 1);
      g.fillCircle(px, py, 6);
      g.fillStyle(st.fixed.includes(id) ? N.teal : st.fitting === id ? N.amber : 0x5a4e43, 1);
      g.fillCircle(px, py, 4.5);
    });
    if (this.doneAt !== null) {
      const u = (st.clock - this.doneAt) / 900;
      g.lineStyle(3, N.amber, Math.max(0, 1 - u));
      g.strokeRoundedRect(b.x - 4 - u * 10, b.y - 4 - u * 10, b.w + 8 + u * 20, b.h + 8 + u * 20, 8);
    }
  }

  close(): void {}
}

// ====================================================================== Cracked Song
// Five strings. The thing sings a tune built round its own note, the middle string. One of its own notes comes out cracked.
// Sing it back: tap each string, hold the cracked one to sing it whole.
const SLIP_KEYS = { wrong_string: "ui.tune.wrong_string", should_hold: "ui.tune.should_hold", should_tap: "ui.tune.should_tap" } as const;

class TuneView implements View {
  st: TuneState;
  private o: TuneOptions;
  cursor = KEY_STRING;
  private sounding: { note: number; tones: ToneHandle[] } | null = null;
  private mine: ToneHandle | null = null;
  private pointerString: number | null = null;
  private keyDown = false;
  private doneAt: number | null = null;
  private clock = 0;
  private struck = new Map<number, number>(); // string -> when it last sounded
  readonly box = { x: 120, y: 56, w: 400, h: 230 };
  readonly again = { x: 168, y: 170, r: 26 };

  constructor(private def: TunePuzzle, private session: Session, private finish: (ok: boolean) => void, private label: Phaser.GameObjects.Text) {
    this.st = startTune(def);
    this.o = { keen: session.perk("tune_ear"), assist: session.prefs.assist };
    this.showStage();
  }

  stringX(i: number): number {
    return 250 + i * 54;
  }

  private showStage(): void {
    const key = this.st.stage === "listen" ? "ui.tune.listen" : this.st.stage === "sing" ? "ui.tune.sing" : "";
    this.label.setText(key ? this.session.t(key) : "").setVisible(true);
    this.label.setPosition(this.box.x + 16, this.box.y + 10);
  }

  private say(key: string, tone: "plain" | "good" | "warn" = "plain"): void {
    this.session.ui.puzzleStatus(key ? this.session.t(key) : "", tone);
  }

  private hush(): void {
    this.sounding?.tones.forEach((t) => t.stop());
    this.sounding = null;
  }

  private listen(): void {
    if (this.doneAt !== null) return;
    this.release(true);
    listenAgain(this.st);
    this.hush();
    this.say("");
    this.showStage();
  }

  private press(string: number): void {
    if (this.st.stage !== "sing" || this.doneAt !== null) return;
    this.cursor = string;
    pressString(this.st, string);
    this.mine?.stop();
    this.mine = this.session.sound.tone(freqOf(this.def, string), 0.07, "triangle");
    this.struck.set(string, this.clock);
  }

  /** Let go of a string. quiet: let go without singing, when the player asks to hear it again mid press. */
  private release(quiet = false): void {
    this.mine?.stop();
    this.mine = null;
    if (quiet) {
      this.st.pressing = null;
      return;
    }
    if (!this.st.pressing) return;
    const r = releaseString(this.st);
    if (r === "good") this.say("");
    else if (r === "whole") {
      this.session.sound.play("locked");
      this.say("ui.tune.whole", "good");
    } else if (r === "done") {
      this.session.sound.play("mended");
      this.say("ui.tune.done", "good");
      this.doneAt = this.clock;
      this.showStage();
    } else if (r === "wrong_string" || r === "should_hold" || r === "should_tap") {
      this.session.sound.play("wrong");
      const why = SLIP_KEYS[r];
      this.say(why, "warn");
      // a breath, then it sings again
      setTimeout(() => {
        if (this.doneAt === null && this.st.stage === "sing") this.listen();
        this.say(why, "warn");
      }, 900);
    }
  }

  private stringAt(p: Pt): number | null {
    if (p.y < this.box.y + 30 || p.y > this.box.y + this.box.h - 10) return null;
    for (let i = 0; i < STRINGS.length; i++) if (Math.abs(p.x - this.stringX(i)) < 24) return i;
    return null;
  }

  down(p: Pt): void {
    if (Math.hypot(p.x - this.again.x, p.y - this.again.y) < this.again.r + 6) return this.listen();
    const s = this.stringAt(p);
    if (s !== null) {
      this.pointerString = s;
      this.press(s);
    }
  }
  move(): void {}
  up(): void {
    if (this.pointerString === null) return;
    this.pointerString = null;
    this.release();
  }
  wheel(dir: number): void {
    this.cursor = Math.max(0, Math.min(STRINGS.length - 1, this.cursor + (dir > 0 ? 1 : -1)));
  }

  handle(btn: Btn): void {
    if (btn === "cancel") return this.finish(false);
    if (btn === "look") return this.listen();
    if (btn === "left") this.cursor = Math.max(0, this.cursor - 1);
    else if (btn === "right") this.cursor = Math.min(STRINGS.length - 1, this.cursor + 1);
    else if (btn === "use" && !this.keyDown) {
      this.keyDown = true;
      this.press(this.cursor);
    }
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.doneAt !== null) {
      if (this.clock - this.doneAt > 1100) {
        this.doneAt = null;
        this.finish(true);
      }
      return;
    }
    // a key held down is a hold; letting go sings the note
    if (this.keyDown && !this.session.input.held("use")) {
      this.keyDown = false;
      this.release();
    }
    const ev = stepTune(this.def, this.st, dt, this.o);
    if (this.st.stage === "listen") {
      const i = noteAt(this.def, this.st, this.st.playMs, this.o);
      if (i !== (this.sounding?.note ?? -1)) {
        this.hush();
        if (i >= 0) {
          const n = this.st.song[i]!;
          const f = freqOf(this.def, n.string, n.off);
          // a cracked note is off pitch and rough: two voices a little apart, beating against each other
          const tones = [this.session.sound.tone(f, 0.06, "triangle")];
          if (n.cracked) tones.push(this.session.sound.tone(f * Math.pow(2, 22 / 1200), 0.045, "sawtooth"));
          this.sounding = { note: i, tones };
          this.struck.set(n.string, this.clock);
        }
      }
    } else if (this.sounding) this.hush();
    if (ev === "song_over") this.showStage();
  }

  draw(g: G, time: number): void {
    const { box, st, def } = this;
    backdrop(g, box.x, box.y, box.w, box.h);
    // the bell to hear it again
    const a = this.again;
    g.fillStyle(st.stage === "listen" ? 0x3a322b : 0x2f2823, 1);
    g.fillCircle(a.x, a.y, a.r);
    g.lineStyle(2, st.stage === "listen" ? N.teal : N.bone, st.stage === "listen" ? 0.9 : 0.6);
    g.strokeCircle(a.x, a.y, a.r);
    g.fillStyle(N.bone, 0.85);
    g.fillTriangle(a.x - 6, a.y - 10, a.x - 6, a.y + 10, a.x + 10, a.y);
    // the song as a row of pips: grey to come, lit as you sing them
    const n = st.song.length, top = box.y + 34;
    const playing = st.stage === "listen" ? noteAt(def, st, st.playMs, this.o) : -1;
    st.song.forEach((_, i) => {
      const px = 360 - ((n - 1) * 16) / 2 + i * 16;
      g.fillStyle(N.ink, 1);
      g.fillCircle(px, top, 6);
      const col = i < st.sung || st.stage === "done" ? N.teal : i === playing ? N.amber : 0x4a4037;
      g.fillStyle(col, 1);
      g.fillCircle(px, top, 4.5);
    });
    // the strings
    const y0 = box.y + 56, y1 = box.y + box.h - 22, wob = wobble(def, this.o);
    for (let i = 0; i < STRINGS.length; i++) {
      const x = this.stringX(i);
      const since = this.clock - (this.struck.get(i) ?? -9999);
      const ringing = Math.max(0, 1 - since / 700);
      const pressed = st.pressing?.string === i;
      const nowNote = playing >= 0 ? st.song[playing]! : null;
      const cracked = nowNote?.cracked && nowNote.string === i;
      const amp = (pressed ? 1 : ringing) * 4;
      // the thing's own note is the middle string, a little thicker
      const thick = i === KEY_STRING ? 3 : 2;
      const lit = pressed || (nowNote?.string === i && playing >= 0);
      g.lineStyle(thick + 3, N.ink, 1);
      g.lineBetween(x, y0, x, y1);
      g.lineStyle(thick, lit ? N.amber : i === KEY_STRING ? 0xc9b98f : N.bone, lit ? 1 : 0.7);
      g.beginPath();
      for (let k = 0; k <= 24; k++) {
        const u = k / 24, y = y0 + u * (y1 - y0);
        let off = Math.sin(u * Math.PI) * Math.sin(time / 30 + i) * amp;
        // a cracked note shakes raggedly, as far as the tier lets you see it
        if (cracked && wob > 0) off += Math.sin(u * 23 + time / 17) * Math.sin(u * Math.PI) * 5 * wob;
        if (k === 0) g.moveTo(x + off, y);
        else g.lineTo(x + off, y);
      }
      g.strokePath();
      g.fillStyle(0x5a4e43, 1);
      g.fillCircle(x, y0, 3);
      g.fillCircle(x, y1, 3);
      // holding a string: a ring fills, so a hold and a tap feel different before you let go
      if (pressed && st.pressing) {
        const u = Math.min(1, st.pressing.ms / HOLD_MS);
        g.lineStyle(3, u >= 1 ? N.teal : N.amber, 0.95);
        g.beginPath();
        g.arc(x, y1 + 2, 9, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2);
        g.strokePath();
      }
    }
    // the cursor for buttons
    if (st.stage === "sing" && this.session.input.device !== "touch") {
      const x = this.stringX(this.cursor);
      g.lineStyle(2, N.amber, 0.5 + Math.sin(time / 160) * 0.3);
      g.strokeRoundedRect(x - 16, y0 - 10, 32, y1 - y0 + 20, 8);
    }
    if (this.doneAt !== null) {
      const u = (this.clock - this.doneAt) / 900;
      g.lineStyle(3, N.teal, Math.max(0, 1 - u));
      g.strokeRoundedRect(box.x - u * 10, box.y - u * 10, box.w + u * 20, box.h + u * 20, 10);
    }
  }

  close(): void {
    this.hush();
    this.mine?.stop();
    this.label.setVisible(false);
  }
}

// ====================================================================== Brew
// The apothecary bench: a mortar, a measuring jug and a pot on a burner, worked left to right.
// Every tool shows its own state, so the player reads the herb, the line on the jug and the colour, not a gauge.
const HERB = 0x6f9a52, HERB_DARK = 0x4a6b37, PASTE = 0x7c9a48, JUICE = 0x8fae5a, LIQ = 0x9cc4c9;
const GOLD = 0xd9a83a, SCORCH = 0x6a3f22;

class BrewView implements View {
  st: BrewState = startBrew();
  private pointerPour = false;
  private armed: boolean;
  private clock = 0;
  private doneAt: number | null = null;
  private strokeAt = -1000;
  private bubbles: ToneHandle;
  private trickle: ToneHandle;
  private say: { key: string; tone: "plain" | "good" | "warn"; until: number } | null = null;

  // The controls, written under each tool in the words of the device in hand. The one in use is lit.
  // Feel check 1: the help line alone did not explain the controls.
  private labels: Phaser.GameObjects.Text[] = [];

  constructor(private def: BrewPuzzle, private session: Session, private finish: (ok: boolean) => void, scene: Phaser.Scene) {
    this.armed = !session.input.held("use");
    this.bubbles = session.sound.tone(90, 0, "sine");
    this.trickle = session.sound.tone(700, 0, "triangle");
    const style = { fontFamily: "system-ui, sans-serif", fontSize: "8px", color: "#f0e7d6", align: "center", lineSpacing: 1 };
    for (const x of [222, 320, 428]) this.labels.push(scene.add.text(x, 58, "", style).setOrigin(0.5, 0).setResolution(4).setDepth(5));
  }

  /** The words for a key on the device the player is using. */
  private key(what: "use" | "look" | "heat"): string {
    const d = this.session.input.device;
    return this.session.t(`ui.brew.key.${what}.${d === "pad" ? "pad" : "keys"}`);
  }



  private get assist(): boolean {
    return this.session.prefs.assist;
  }

  /** The Careful hand perk: the gold of the heat step lasts half as long again. */
  private get hand(): boolean {
    return this.session.perk("brew_hand");
  }

  /** For the automated playthroughs: how the work stands. */
  get progress() {
    const { st, def } = this;
    return { stage: st.stage, presses: st.presses, level: st.level, heat: st.heat, colour: st.colour, runny: st.runny, scorched: st.scorched,
      crush: crushWindow(def, this.assist), pour: pourBand(def, this.assist), window: heatWindow(def, this.assist, this.hand) };
  }

  private react(ev: BrewEvent): void {
    const { session } = this;
    const tell = (key: string, tone: "plain" | "good" | "warn", ms = 1600) => (this.say = { key, tone, until: this.clock + ms });
    switch (ev) {
      case "paste": tell(this.st.stage === "pour" ? "ui.brew.scraped" : "ui.brew.paste", "good"); session.sound.play("snap"); break;
      case "runny": tell("ui.brew.runny", "warn", 2600); break;
      case "still_whole": tell("ui.brew.whole", "warn"); session.sound.play("wrong"); break;
      case "too_much": tell("ui.brew.too_much", "warn", 2200); break;
      case "measured": tell("ui.brew.measured", "good"); session.sound.play("snap"); break;
      case "not_ready": tell("ui.brew.not_ready", "warn"); session.sound.play("wrong"); break;
      case "ready": tell("ui.brew.ready", "good", 99999); session.sound.play("tick"); break;
      case "scorched": tell("ui.brew.scorched", "warn", 99999); session.sound.play("wrong"); break;
      case "done": tell(isFine(this.st) ? "ui.brew.fine" : "ui.brew.plain", "good", 99999); session.sound.play("mended"); this.doneAt = this.clock; break;
      default: break;
    }
  }

  private stroke(): void {
    if (this.st.stage !== "crush") return;
    this.strokeAt = this.clock;
    this.session.sound.play("turn");
    this.react(crush(this.st, this.def, this.assist));
  }

  private next(): void {
    const { st } = this;
    if (st.stage === "crush") this.react(scrape(st, this.def, this.assist));
    else if (st.stage === "pour") this.react(tipBack(st));
    else if (st.stage === "heat") this.react(takeOff(st, this.def, this.assist, this.hand));
  }

  private heatBy(dir: number): void {
    if (this.st.stage !== "heat") return;
    const h = Math.max(0, Math.min(2, this.st.heat + dir)) as Heat;
    if (h !== this.st.heat) this.session.sound.play("tick");
    setHeat(this.st, h);
  }

  /** The small step buttons under the bench: tip back while pouring, turn the burner while heating. */
  nudgeBy(dir: number): void {
    if (this.st.stage === "pour" && dir < 0) this.react(tipBack(this.st));
    else this.heatBy(dir);
  }

  handle(btn: Btn): void {
    if (btn === "cancel") return this.finish(false);
    if (this.doneAt !== null) return;
    const { st } = this;
    if (btn === "use") {
      if (st.stage === "crush") this.stroke();
      else if (st.stage === "heat") this.next();
    } else if (btn === "look" || btn === "rotate") this.next();
    else if (btn === "left") this.nudgeBy(-1);
    else if (btn === "right") this.nudgeBy(1);
  }

  private hit(p: Pt): "mortar" | "jug" | "pot" | Heat | null {
    if (Math.hypot(p.x - 222, p.y - 205) < 44) return "mortar";
    if (p.x > 288 && p.x < 352 && p.y > 96 && p.y < 236) return "jug";
    for (const h of [0, 1, 2] as Heat[]) if (Math.hypot(p.x - (398 + h * 30), p.y - 268) < 13) return h;
    if (p.x > 384 && p.x < 472 && p.y > 140 && p.y < 252) return "pot";
    return null;
  }

  down(p: Pt): void {
    if (this.doneAt !== null) return;
    const what = this.hit(p), { st } = this;
    if (what === "mortar") st.stage === "crush" ? this.stroke() : null;
    else if (what === "jug") {
      if (st.stage === "pour") this.pointerPour = true;
    } else if (what === "pot") {
      if (st.stage === "crush") this.next();
      else if (st.stage === "pour") this.react(tipBack(st));
      else if (st.stage === "heat") this.next();
    } else if (typeof what === "number") {
      if (st.stage === "heat") {
        if (what !== st.heat) this.session.sound.play("tick");
        setHeat(st, what);
      }
    }
  }
  move(): void {}
  up(): void {
    if (this.pointerPour) {
      this.pointerPour = false;
      this.react(settle(this.st, this.def, this.assist));
    }
  }
  wheel(dir: number): void {
    this.nudgeBy(-dir);
  }

  update(dt: number): void {
    this.clock += dt;
    const { session, st, def } = this;
    if (!this.armed && !session.input.held("use")) this.armed = true;
    if (this.doneAt !== null) {
      this.bubbles.set(90, 0);
      this.trickle.set(700, 0);
      session.ui.puzzleStatus(session.t(isFine(st) ? "ui.brew.fine" : "ui.brew.plain"), "good");
      if (this.clock - this.doneAt > 1300) {
        this.doneAt = null;
        const fine = isFine(st);
        if (fine) session.state.flags.add(def.fineFlag);
        logEvent(session.state, "brew", `${fine ? "fine" : "plain"} strokes ${st.presses} tips ${st.tips} heat ${st.heat}`);
        this.finish(true);
      }
      return;
    }
    // pouring: hold Use (keys or pad) or hold a finger on the jug
    if (st.stage === "pour") {
      const holding = (this.armed && session.input.held("use")) || this.pointerPour;
      if (holding) this.react(pour(st, def, dt, this.assist));
      else if (this.wasPouring) this.react(settle(st, def, this.assist));
      this.wasPouring = holding;
      this.trickle.set(620 + (1 - st.level) * 500, holding ? 0.012 : 0);
    } else this.trickle.set(700, 0);
    if (st.stage === "heat") {
      this.react(warm(st, def, dt, this.assist, this.hand));
      this.bubbles.set(70 + st.heat * 30, 0.008 + st.heat * 0.008);
    }
    const [lo, hi] = heatWindow(def, this.assist, this.hand);
    const base = st.stage === "crush" ? (st.presses === 0 ? "ui.brew.step.crush" : st.presses < crushWindow(def, this.assist)[0] ? "ui.brew.crushing" : st.runny ? "ui.brew.runny" : "ui.brew.paste")
      : st.stage === "pour" ? "ui.brew.step.pour"
      : st.colour < lo ? "ui.brew.step.heat" : st.colour <= hi ? "ui.brew.ready" : "ui.brew.scorched";
    const tone = base === "ui.brew.paste" || base === "ui.brew.ready" ? "good" : base === "ui.brew.runny" || base === "ui.brew.scorched" ? "warn" : "plain";
    const show = this.say && this.say.until > this.clock ? this.say : { key: base, tone };
    session.ui.puzzleStatus(session.t(show.key), show.tone as "plain" | "good" | "warn");
  }
  private wasPouring = false;

  draw(g: G, time: number): void {
    const { st, def } = this;
    backdrop(g, 150, 46, 340, 252);
    // the bench top
    g.fillStyle(0x5a4030, 1);
    g.fillRect(156, 236, 328, 56);
    g.fillStyle(0x6e4f3a, 1);
    g.fillRect(156, 236, 328, 4);
    const active = (s: string) => (st.stage === s ? 1 : 0.55);
    const [clo, chi] = crushWindow(def, this.assist);

    // ---- the mortar
    const mx = 222, my = 214, a1 = active("crush");
    g.fillStyle(0x000000, 0.25);
    g.fillEllipse(mx, my + 22, 92, 14);
    g.fillStyle(N.ink, a1);
    g.fillEllipse(mx, my - 8, 92, 30);
    g.beginPath(); g.moveTo(mx - 46, my - 8); g.lineTo(mx - 34, my + 20); g.lineTo(mx + 34, my + 20); g.lineTo(mx + 46, my - 8); g.closePath(); g.fillPath();
    g.fillStyle(N.stone, a1);
    g.beginPath(); g.moveTo(mx - 43, my - 7); g.lineTo(mx - 32, my + 18); g.lineTo(mx + 32, my + 18); g.lineTo(mx + 43, my - 7); g.closePath(); g.fillPath();
    g.fillStyle(N.stoneDark, a1);
    g.fillEllipse(mx, my - 8, 86, 25);
    // what is in it: a leaf, bruised leaves, a paste, a juice, or nothing once scraped
    if (st.stage === "crush") {
      const t = Math.min(1, st.presses / clo);
      if (st.runny) {
        g.fillStyle(JUICE, 1); g.fillEllipse(mx, my - 6, 64, 15);
        g.fillStyle(0xc7dc8f, 0.8); g.fillEllipse(mx - 10, my - 8, 18, 4);
      } else if (t >= 1) {
        g.fillStyle(PASTE, 1); g.fillEllipse(mx, my - 6, 52, 12);
        g.fillStyle(HERB_DARK, 1); for (let i = 0; i < 6; i++) g.fillCircle(mx - 18 + i * 7, my - 6 + ((i * 3) % 4) - 1, 1.5);
      } else {
        const n = 3;
        for (let i = 0; i < n; i++) {
          const ang = -0.6 + i * 0.6, len = 22 - t * 10, w = 9 - t * 3;
          const lx = mx - 14 + i * 14, ly = my - 7;
          g.fillStyle(t > 0.4 ? HERB_DARK : HERB, 1);
          g.fillEllipse(lx + Math.cos(ang) * 3, ly, len, w);
          g.lineStyle(1, HERB_DARK, 1);
          g.lineBetween(lx - len / 2 + 3, ly, lx + len / 2 - 3, ly);
        }
      }
      // the strokes count shown as notches on the rim: green up to a paste, then the last safe ones, then red
      for (let i = 1; i <= chi + 1; i++) {
        const x = mx - 40 + (i - 1) * (80 / (chi + 1)) + 3;
        g.fillStyle(i < clo ? 0x6a5f55 : i <= chi ? N.moss : N.warn, i <= st.presses ? 1 : 0.35);
        g.fillRect(x, my + 26, 3, 5);
      }
    }
    // the pestle, which drops on a stroke
    const lift = Math.max(0, 1 - (this.clock - this.strokeAt) / 160);
    const px = mx + 20, py = my - 30 + lift * 10;
    g.lineStyle(8, N.ink, a1); g.lineBetween(px, py - 24, px - 10, py + 8);
    g.lineStyle(6, N.wood, a1); g.lineBetween(px, py - 24, px - 10, py + 8);

    // ---- the measuring jug, with its two marks
    const jx = 292, jy = 100, jw = 56, jh = 128, a2 = active("pour");
    const [plo, phi] = pourBand(def, this.assist);
    g.fillStyle(N.ink, a2); g.fillRoundedRect(jx - 2, jy - 2, jw + 4, jh + 4, 6);
    g.fillStyle(0x3a4448, a2); g.fillRoundedRect(jx, jy, jw, jh, 5);
    const lvl = st.stage === "pour" ? st.level : st.stage === "crush" ? 0 : 0;
    if (lvl > 0) {
      g.fillStyle(LIQ, 0.85);
      g.fillRect(jx + 2, jy + jh - lvl * (jh - 4) - 2, jw - 4, lvl * (jh - 4));
      g.fillStyle(0xd6eef0, 0.7);
      g.fillRect(jx + 2, jy + jh - lvl * (jh - 4) - 2, jw - 4, 2);
    }
    for (const v of [plo, phi]) {
      const y = jy + jh - v * (jh - 4) - 2;
      g.lineStyle(2, N.moss, 0.95 * a2);
      g.lineBetween(jx - 6, y, jx + 12, y);
    }
    g.fillStyle(N.moss, 0.14 * a2);
    g.fillRect(jx + 2, jy + jh - phi * (jh - 4) - 2, jw - 4, (phi - plo) * (jh - 4));
    // water falling in while pouring
    if (st.stage === "pour" && (this.wasPouring || this.pointerPour)) {
      g.fillStyle(LIQ, 0.9);
      for (let i = 0; i < 5; i++) g.fillRect(jx + jw / 2 - 1 + Math.sin(time / 50 + i) * 1, jy - 30 + ((time / 3 + i * 9) % 30), 2, 5);
      g.fillStyle(0x8a8f92, 1); g.fillRect(jx + jw / 2 - 12, jy - 40, 24, 10);
    }

    // ---- the pot on its burner
    const kx = 428, ky = 214, a3 = active("heat");
    const [hlo, hhi] = heatWindow(def, this.assist, this.hand);
    // flame size follows the dial
    if (st.stage === "heat") {
      const f = 0.5 + st.heat * 0.35;
      for (let i = 0; i < 5; i++) {
        const fl = Math.sin(time / 70 + i * 1.7) * 2;
        g.fillStyle(0xe07a2a, 0.9); g.fillTriangle(kx - 20 + i * 10, ky + 24, kx - 14 + i * 10, ky + 24, kx - 17 + i * 10, ky + 24 - (8 + fl) * f * 1.6);
        g.fillStyle(0xf6c453, 0.9); g.fillTriangle(kx - 19 + i * 10, ky + 24, kx - 15 + i * 10, ky + 24, kx - 17 + i * 10, ky + 24 - (5 + fl) * f);
      }
    }
    g.fillStyle(N.ink, 1); g.fillRect(kx - 36, ky + 24, 72, 8);
    g.fillStyle(N.metalDark, 1); g.fillRect(kx - 34, ky + 25, 68, 5);
    g.fillStyle(N.ink, a3); g.fillRoundedRect(kx - 32, ky - 30, 64, 52, 8);
    g.fillStyle(0x4a4e52, a3); g.fillRoundedRect(kx - 30, ky - 28, 60, 48, 7);
    g.fillStyle(N.ink, a3); g.fillRect(kx - 38, ky - 32, 76, 6);
    if (st.stage === "heat" || st.stage === "done") {
      // green, warming to gold, then brown if left too long
      const c = st.colour;
      const col = c < hlo ? mix(HERB, GOLD, Math.max(0, c / hlo) * 0.7) : c <= hhi ? GOLD : mix(GOLD, SCORCH, Math.min(1, (c - hhi) / 0.25));
      g.fillStyle(col, 1); g.fillEllipse(kx, ky - 24, 56, 10);
      if (st.stage === "heat") for (let i = 0; i < 2 + st.heat * 2; i++) {
        const u = ((time / (600 - st.heat * 150)) + i / (2 + st.heat * 2)) % 1;
        g.fillStyle(0xfff3c8, (1 - u) * 0.8); g.fillCircle(kx - 20 + ((i * 13) % 40), ky - 24 - u * 6, 1.5 + u);
      }
      if (st.scorched) for (let i = 0; i < 3; i++) {
        const u = ((time / 1400) + i / 3) % 1;
        g.fillStyle(0x6a6a6a, (1 - u) * 0.5); g.fillCircle(kx - 8 + i * 8, ky - 34 - u * 30, 3 + u * 6);
      }
      // the colour strip on the pot's side: where gold is, and where the liquid is now
      const sx = kx - 26, sw = 52, sy = ky + 6;
      const xOf = (v: number) => sx + Math.min(1, v / 1.5) * sw;
      g.fillStyle(0x1a1613, 1); g.fillRect(sx, sy, sw, 5);
      g.fillStyle(GOLD, 0.9); g.fillRect(xOf(hlo), sy, xOf(hhi) - xOf(hlo), 5);
      g.fillStyle(N.bone, 1); g.fillRect(xOf(c) - 1, sy - 2, 2, 9);
    }
    // the dial: low, medium, high
    for (const h of [0, 1, 2] as Heat[]) {
      const dx = 398 + h * 30, on = st.heat === h && st.stage === "heat";
      g.fillStyle(N.ink, 1); g.fillCircle(dx, 268, 9);
      g.fillStyle(on ? [0xd9a83a, 0xe07a2a, 0xd9422a][h]! : 0x4a403a, st.stage === "heat" ? 1 : 0.5); g.fillCircle(dx, 268, 7);
      for (let k = 0; k <= h; k++) { g.fillStyle(N.bone, on ? 1 : 0.5); g.fillRect(dx - 3 + k * 2.4, 266, 1.4, 4); }
    }
    // ---- the controls, under each tool. The tool in use is lit, the others dimmed.
    const t = this.session.t, keys = { use: this.key("use"), look: this.key("look"), heat: this.key("heat") };
    const tools = [["crush", "ui.brew.controls.mortar"], ["pour", "ui.brew.controls.jug"], ["heat", "ui.brew.controls.pot"]] as const;
    tools.forEach(([stage, k], i) => {
      const lit = st.stage === stage;
      const touch = this.session.input.device === "touch";
      this.labels[i]!.setText(t(touch ? `${k}.touch` : k, keys)).setColor(lit ? "#ffe9b8" : "#8f857a").setFontStyle(lit ? "bold" : "normal");
    });
    if (st.stage === "done") {
      // the remedy, corked
      g.fillStyle(N.ink, 1); g.fillRoundedRect(kx - 7, ky - 70, 14, 26, 4);
      g.fillStyle(isFine(st) ? GOLD : mix(GOLD, SCORCH, 0.5), 1); g.fillRoundedRect(kx - 5, ky - 62, 10, 16, 3);
      g.fillStyle(0x9a7b5c, 1); g.fillRect(kx - 3, ky - 72, 6, 6);
    }
  }

  close(): void {
    this.bubbles.stop();
    this.trickle.stop();
    for (const l of this.labels) l.destroy();
  }
}

// ====================================================================== Grind
// Hold to open the chute, let go to ease it. The stones, the grain and the bag show the same thing the gauge does.
class GrindView implements View {
  private st: GrindState = startGrind();
  private pointerHeld = false;
  private armed: boolean; // the press that started the work must be let go before it can open the chute
  private clock = 0;
  private spin = 0;
  private doneAt: number | null = null;
  private rumble: ToneHandle;

  constructor(private def: GrindPuzzle, private session: Session, private finish: (ok: boolean) => void) {
    this.armed = !session.input.held("use");
    this.rumble = session.sound.tone(48, 0, "sawtooth");
  }

  private get widen(): number {
    return this.session.prefs.assist ? 1.5 : 1;
  }

  /** Is the chute being held open right now. */
  get holding(): boolean {
    return this.doneAt === null && ((this.armed && this.session.input.held("use")) || this.pointerHeld);
  }

  /** For the automated playthroughs: how the work stands. */
  get progress(): { flow: number; filled: number; band: [number, number]; stalled: boolean; chokes: number } {
    return { flow: this.st.flow, filled: this.st.filled, band: grindBand(this.def, this.widen), stalled: this.st.stalledMs > 0, chokes: this.st.chokes };
  }

  down(): void {
    this.pointerHeld = true;
  }
  move(): void {}
  up(): void {
    this.pointerHeld = false;
  }
  wheel(): void {}

  handle(btn: Btn): void {
    if (btn === "cancel") this.finish(false);
  }

  update(dt: number): void {
    this.clock += dt;
    const { session, st, def } = this;
    if (!this.armed && !session.input.held("use")) this.armed = true;
    if (this.doneAt !== null) {
      if (this.clock - this.doneAt > 1100) {
        this.doneAt = null;
        logEvent(session.state, "grind", `chokes ${st.chokes}`);
        this.finish(true);
      }
      return;
    }
    const ev = stepGrind(st, def, dt, this.holding, this.widen);
    const stalled = st.stalledMs > 0;
    this.spin += dt * 0.004 * (stalled ? 0 : 0.3 + st.flow * 1.4);
    this.rumble.set(46 + st.flow * 36, stalled ? 0 : 0.01 + st.flow * 0.03);
    const say = (key: string, tone: "plain" | "good" | "warn") => session.ui.puzzleStatus(session.t(key), tone);
    if (ev === "choked") session.sound.play("wrong");
    if (ev === "done") {
      this.doneAt = this.clock;
      session.sound.play("mended");
      this.rumble.set(46, 0.008);
      say("ui.grind.done", "good");
      return;
    }
    const [lo] = grindBand(def, this.widen);
    if (stalled) say("ui.grind.choked", "warn");
    else if (inBand(st, def, this.widen)) say("ui.grind.good", "good");
    else if (st.flow < lo) say("ui.grind.thin", "plain");
    else say("ui.grind.much", "warn");
  }

  draw(g: G, time: number): void {
    const { st, def } = this;
    backdrop(g, 150, 46, 340, 252);
    const stalled = st.stalledMs > 0;
    const done = this.doneAt !== null;
    const good = !stalled && inBand(st, def, this.widen);
    const [lo, hi] = grindBand(def, this.widen);
    const shake = stalled ? Math.sin(time / 28) * 1.6 : 0;
    const cx = 300;

    // ---- the gauge: how open the chute is, with the good band marked
    const gx = 180, gy = 72, gh = 200, gw = 18;
    const yOf = (v: number) => gy + gh - v * gh;
    g.fillStyle(N.ink, 1);
    g.fillRoundedRect(gx - 2, gy - 2, gw + 4, gh + 4, 5);
    g.fillStyle(0x1a1613, 1);
    g.fillRoundedRect(gx, gy, gw, gh, 4);
    g.fillStyle(N.moss, good ? 0.55 : 0.3);
    g.fillRect(gx, yOf(hi), gw, yOf(lo) - yOf(hi));
    g.lineStyle(1.5, N.moss, 0.95);
    g.lineBetween(gx - 4, yOf(hi), gx + gw + 4, yOf(hi));
    g.lineBetween(gx - 4, yOf(lo), gx + gw + 4, yOf(lo));
    const ny = yOf(st.flow);
    g.fillStyle(stalled ? N.warn : good ? N.bone : N.amber, 1);
    g.fillRect(gx - 3, ny - 2, gw + 6, 4);
    g.fillTriangle(gx + gw + 5, ny, gx + gw + 13, ny - 6, gx + gw + 13, ny + 6);
    // the stones complain before they choke
    g.fillStyle(0x1a1613, 1);
    g.fillRect(gx + gw + 18, gy, 5, gh);
    g.fillStyle(N.warn, 0.95);
    g.fillRect(gx + gw + 18, gy + gh - st.choke * gh, 5, st.choke * gh);

    // ---- the hopper, with the grain going down as the bag fills
    const left = 1 - st.filled;
    g.fillStyle(N.ink, 1);
    g.beginPath();
    g.moveTo(cx - 46, 62); g.lineTo(cx + 46, 62); g.lineTo(cx + 14, 114); g.lineTo(cx - 14, 114);
    g.closePath();
    g.fillPath();
    g.fillStyle(N.woodDark, 1);
    g.beginPath();
    g.moveTo(cx - 42, 65); g.lineTo(cx + 42, 65); g.lineTo(cx + 12, 111); g.lineTo(cx - 12, 111);
    g.closePath();
    g.fillPath();
    if (left > 0.02) {
      const top = 111 - 44 * left, half = 12 + (30 * (111 - top)) / 46;
      g.fillStyle(0xd9b45a, 1);
      g.beginPath();
      g.moveTo(cx - half, top); g.lineTo(cx + half, top); g.lineTo(cx + 12, 111); g.lineTo(cx - 12, 111);
      g.closePath();
      g.fillPath();
    }
    // the gate: wider as the chute opens
    const open = 2 + st.flow * 18;
    g.fillStyle(N.ink, 1);
    g.fillRect(cx - 16, 113, 32, 6);
    g.fillStyle(0xd9b45a, st.flow > 0.02 ? 1 : 0);
    g.fillRect(cx - open / 2, 114, open, 4);
    // grain falling to the stones
    const grains = Math.round(st.flow * 16);
    g.fillStyle(0xe6c670, 1);
    for (let i = 0; i < grains; i++) {
      const u = ((this.clock * 0.0031 + i * 0.137) % 1);
      g.fillRect(cx + Math.sin(i * 7.3) * open * 0.45 - 1, 119 + u * 44, 2, 3);
    }

    // ---- the stones
    const sy = 172;
    g.fillStyle(0x000000, 0.3);
    g.fillEllipse(cx, sy + 30, 150, 16);
    g.fillStyle(N.ink, 1);
    g.fillEllipse(cx + shake, sy + 18, 142, 34);
    g.fillStyle(N.stoneDark, 1);
    g.fillEllipse(cx + shake, sy + 16, 138, 30);
    g.fillStyle(N.ink, 1);
    g.fillEllipse(cx + shake, sy + 2, 130, 30);
    g.fillRect(cx - 65 + shake, sy - 10, 130, 12);
    g.fillEllipse(cx + shake, sy - 10, 130, 30);
    g.fillStyle(stalled ? mix(N.stone, N.warn, 0.45) : N.stoneDark, 1);
    g.fillRect(cx - 63 + shake, sy - 10, 126, 12);
    g.fillEllipse(cx + shake, sy + 2, 126, 27);
    g.fillStyle(stalled ? mix(N.stone, N.warn, 0.3) : N.stone, 1);
    g.fillEllipse(cx + shake, sy - 10, 126, 27);
    // marks on the runner stone show it turning
    g.lineStyle(1.6, N.stoneDark, 1);
    for (let k = 0; k < 8; k++) {
      const a = this.spin + (k / 8) * Math.PI * 2;
      g.lineBetween(cx + shake + Math.cos(a) * 14, sy - 10 + Math.sin(a) * 3, cx + shake + Math.cos(a) * 58, sy - 10 + Math.sin(a) * 12);
    }
    g.fillStyle(N.ink, 1);
    g.fillEllipse(cx + shake, sy - 10, 16, 5);

    // ---- flour down the spout and into the bag
    const bx = 398, by = 226, bw = 52, bh = 54;
    g.fillStyle(N.ink, 1);
    g.fillRect(cx + 60, sy + 12, 44, 7);
    g.fillStyle(N.woodDark, 1);
    g.fillRect(cx + 62, sy + 13, 44, 4);
    if (!stalled && st.flow > 0.03 && !done) {
      g.fillStyle(0xf3ecd8, good ? 0.95 : 0.5);
      const n = good ? 9 : 3;
      for (let i = 0; i < n; i++) {
        const u = (this.clock * 0.0027 + i / n) % 1;
        g.fillRect(bx + bw / 2 - 3 + Math.sin(i * 5.1) * 3, sy + 18 + u * (by - sy - 14), 2, 3);
      }
    }
    g.fillStyle(N.ink, 1);
    g.fillRoundedRect(bx - 2, by - 2, bw + 4, bh + 4, 7);
    g.fillStyle(N.clothDark, 1);
    g.fillRoundedRect(bx, by, bw, bh, 6);
    const fh = (bh - 6) * st.filled;
    g.fillStyle(0xf3ecd8, 1);
    g.fillRoundedRect(bx + 3, by + bh - 3 - fh, bw - 6, fh, Math.min(4, fh / 2));
    g.lineStyle(1.5, N.cloth, 0.9);
    g.strokeRoundedRect(bx, by, bw, bh, 6);
    if (done) {
      const u = (this.clock - this.doneAt!) / 1100;
      g.lineStyle(3, N.amber, 1 - u);
      g.strokeRoundedRect(bx - 6 - u * 10, by - 6 - u * 10, bw + 12 + u * 20, bh + 12 + u * 20, 9);
    }
  }

  close(): void {
    this.rumble.stop();
  }
}

// ====================================================================== Call
// Coaxing a living thing out with a note. The creature itself is drawn by the world scene, in the world.
// This view is only the player's voice: a slider, its note wandering along it and how far it has come.
class CallView implements View {
  private st: CallState;
  private stage: CallStage;
  private mine: ToneHandle;
  private theirs: ToneHandle;
  private dragging = false;
  private clock = 0;
  private heldFor = 0;
  private doneAt: number | null = null;
  private readonly track = { x: 120, y: 298, w: 400 };

  constructor(private def: CallPuzzle, private session: Session, private finish: (ok: boolean) => void) {
    this.st = startCall(def);
    this.stage = { sprite: def.sprite, from: def.from, to: def.to, progress: 0, close: false, sinceFlinch: Infinity, done: false };
    session.stage.call = this.stage;
    this.theirs = session.sound.tone(def.note, 0.04, "sine");
    this.mine = session.sound.tone(this.st.freq, 0.045, "triangle");
    // Step back from the offering and face it, so the creature has room to come out and the player can watch.
    const s = session.state, zone = session.pack.zones.get(s.zone)!;
    const back = 1.6;
    if (tileWalkable(zone, s, Math.floor(def.to[0]), Math.floor(def.to[1] + back))) {
      s.x = def.to[0] * TILE;
      s.y = (def.to[1] + back) * TILE;
    }
    s.facing = def.to[1] >= def.from[1] ? 2 : 0;
  }

  private get widen(): number {
    return (this.session.prefs.assist ? 1.6 : 1) * (this.session.input.device === "touch" ? 1.4 : 1);
  }

  /** For the automated playthroughs: where the hum is, where it should be and how far the creature has come. */
  get progress(): { freq: number; wanted: number; progress: number; flinches: number; trackX: number; wantedX: number } {
    return { freq: this.st.freq, wanted: wantedNote(this.def, this.st.t), progress: this.st.progress, flinches: this.st.flinches, trackX: this.xOf(this.st.freq), wantedX: this.xOf(wantedNote(this.def, this.st.t)) };
  }

  private xOf(freq: number): number {
    return this.track.x + (Math.log2(freq / this.def.low) / Math.log2(this.def.high / this.def.low)) * this.track.w;
  }

  private setFromX(x: number): void {
    const u = Math.min(1, Math.max(0, (x - this.track.x) / this.track.w));
    setHum(this.st, this.def, this.def.low * Math.pow(this.def.high / this.def.low, u));
  }

  nudgeBy(dir: number): void {
    if (this.doneAt === null) nudgeHum(this.st, this.def, dir * (this.session.input.fine ? 5 : 14));
  }

  down(p: Pt): void {
    if (this.doneAt !== null) return;
    if (p.y > this.track.y - 32 && p.y < this.track.y + 30 && p.x > this.track.x - 24 && p.x < this.track.x + this.track.w + 24) {
      this.dragging = true;
      this.setFromX(p.x);
    }
  }
  move(p: Pt): void {
    if (this.dragging && this.doneAt === null) this.setFromX(p.x);
  }
  up(): void {
    this.dragging = false;
  }
  wheel(dir: number): void {
    if (this.doneAt === null) nudgeHum(this.st, this.def, dir > 0 ? -20 : 20);
  }

  handle(btn: Btn): void {
    if (btn === "cancel") this.finish(false);
    else if (btn === "left") this.nudgeBy(-1);
    else if (btn === "right") this.nudgeBy(1);
  }

  update(dt: number): void {
    this.clock += dt;
    const { session, def, st, stage } = this;
    stage.sinceFlinch += dt;
    if (this.doneAt !== null) {
      if (this.clock - this.doneAt > 2100) {
        this.doneAt = null;
        logEvent(session.state, "call", `flinches ${st.flinches}`);
        this.finish(true);
      }
      return;
    }
    // Holding left or right slides the hum at a steady walking pace: quick enough to follow, too slow to startle.
    const dir = (session.input.held("right") ? 1 : 0) - (session.input.held("left") ? 1 : 0);
    if (dir) {
      this.heldFor += dt;
      if (this.heldFor > 160) nudgeHum(st, def, dir * (session.input.fine ? 60 : 240) * (dt / 1000));
    } else this.heldFor = 0;

    const ev = stepCall(st, def, dt, this.widen);
    const close = callClose(st, def, this.widen);
    stage.progress = st.progress;
    stage.close = close;
    this.mine.set(st.freq);
    this.theirs.set(wantedNote(def, st.t));
    const say = (key: string, tone: "plain" | "good" | "warn") => session.ui.puzzleStatus(session.t(key), tone);
    if (ev === "flinch") {
      stage.sinceFlinch = 0;
      session.sound.play("wrong");
    }
    if (ev === "done") {
      this.doneAt = this.clock;
      stage.done = true;
      stage.progress = 1;
      session.sound.play("locked");
      session.sound.play("mended");
      this.mine.set(wantedNote(def, st.t));
      say("ui.call.done", "good");
      return;
    }
    if (stage.sinceFlinch < 900) say("ui.call.flinch", "warn");
    else if (close) say("ui.call.close", "good");
    else if (Math.abs(callOff(st, def)) <= def.toleranceCents * this.widen * 2.5) say("ui.call.warm", "plain");
    else say("ui.call.far", "warn");
  }

  draw(g: G): void {
    const { def, st, track } = this;
    const done = this.doneAt !== null;
    const close = done || callClose(st, def, this.widen);
    g.fillStyle(N.ink, 0.92);
    g.fillRoundedRect(track.x - 22, track.y - 34, track.w + 44, 60, 10);
    g.fillStyle(0x2b2521, 0.96);
    g.fillRoundedRect(track.x - 20, track.y - 32, track.w + 40, 56, 8);
    // how far it has come
    g.fillStyle(0x1a1613, 1);
    g.fillRoundedRect(track.x, track.y - 24, track.w, 6, 3);
    g.fillStyle(N.teal, 1);
    if (st.progress > 0.01) g.fillRoundedRect(track.x, track.y - 24, track.w * Math.min(1, st.progress), 6, 3);
    // the slider
    g.fillStyle(N.ink, 1);
    g.fillRoundedRect(track.x - 4, track.y - 5, track.w + 8, 10, 5);
    g.fillStyle(0x4a4037, 1);
    g.fillRoundedRect(track.x, track.y - 2, track.w, 4, 2);
    // its note: a soft band the width of "close enough", wandering
    const wanted = wantedNote(def, st.t);
    const wx = this.xOf(wanted);
    const half = this.xOf(wanted * Math.pow(2, (def.toleranceCents * this.widen) / 1200)) - wx;
    g.fillStyle(N.teal, close ? 0.5 : 0.28);
    g.fillRoundedRect(wx - half, track.y - 11, half * 2, 22, 5);
    g.lineStyle(1.5, N.teal, 0.95);
    g.lineBetween(wx, track.y - 13, wx, track.y + 13);
    // the player's hum
    const hx = this.xOf(done ? wanted : st.freq);
    g.fillStyle(N.ink, 1);
    g.fillCircle(hx, track.y, 12);
    g.fillStyle(close ? N.bone : N.amber, 1);
    g.fillCircle(hx, track.y, 10);
    g.fillStyle(N.ink, 1);
    g.fillRect(hx - 1, track.y - 5, 2, 10);
  }

  close(): void {
    this.mine.stop();
    this.theirs.stop();
    this.session.stage.call = null;
  }
}

// ====================================================================== the scene that hosts them
export class OverlayScene extends Phaser.Scene implements PuzzleRunner {
  private g!: G;
  private view: View | null = null;
  private label!: Phaser.GameObjects.Text;
  private resolve: ((ok: boolean) => void) | null = null;
  private puzzleId = "";

  constructor(private session: Session) {
    super({ key: "overlay", active: true }); // active: Phaser only starts the first scene in its list by itself
  }

  get active(): boolean {
    return this.view !== null;
  }

  create(): void {
    this.cameras.main.setZoom(2).centerOn(320, 180);
    this.g = this.add.graphics();
    this.label = this.add.text(110, 54, "", { fontFamily: "Georgia, serif", fontSize: "11px", color: "#6fd6c8" }).setResolution(4).setVisible(false);
    const canvas = this.game.canvas;
    const pt = (e: PointerEvent | WheelEvent): Pt => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * 640, y: ((e.clientY - r.top) / r.height) * 360 };
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (!this.view) return;
      canvas.setPointerCapture(e.pointerId);
      this.view.down(pt(e));
    });
    canvas.addEventListener("pointermove", (e) => this.view?.move(pt(e)));
    canvas.addEventListener("pointerup", (e) => this.view?.up(pt(e)));
    canvas.addEventListener("pointercancel", (e) => this.view?.up(pt(e)));
    canvas.addEventListener("wheel", (e) => {
      if (!this.view) return;
      e.preventDefault();
      this.view.wheel(Math.sign(e.deltaY));
    }, { passive: false });
    canvas.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      this.view?.wheel(1);
    });
  }

  /** Open a hands on interaction and wait. Resolves true when the player finishes it, false if they step away. */
  run(puzzleId: string): Promise<boolean> {
    const { session } = this;
    const def = session.pack.puzzles.get(puzzleId);
    if (!def) throw new Error("Unknown puzzle " + puzzleId);
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.puzzleId = puzzleId;
      const finish = (ok: boolean) => this.finish(ok);
      const touch = session.input.device === "touch";
      if (def.type === "mend") {
        this.view = new MendView(def, session, finish);
        session.ui.puzzleChrome({ title: session.t(def.titleKey), help: session.t(touch ? "ui.mend.help.pointer" : "ui.mend.help.keys"), onLeave: () => finish(false) });
      } else if (def.type === "tune") {
        const v = new TuneView(def, session, finish, this.label);
        this.view = v;
        session.ui.puzzleChrome({ title: session.t(def.titleKey), help: session.t(touch ? "ui.tune.help.pointer" : "ui.tune.help.keys"), onLeave: () => finish(false) });
      } else if (def.type === "grind") {
        this.view = new GrindView(def, session, finish);
        session.ui.puzzleChrome({ title: session.t(def.titleKey), help: session.t(touch ? "ui.grind.help.pointer" : "ui.grind.help.keys"), onLeave: () => finish(false) });
      } else if (def.type === "brew") {
        const v = new BrewView(def, session, finish, this);
        this.view = v;
        session.ui.puzzleChrome({ title: session.t(def.titleKey), help: session.t(touch ? "ui.brew.help.pointer" : "ui.brew.help.keys"), onLeave: () => finish(false), nudge: (dir) => v.nudgeBy(dir) });
      } else {
        const v = new CallView(def, session, finish);
        this.view = v;
        session.ui.puzzleChrome({ title: session.t(def.titleKey), help: session.t(touch ? "ui.call.help.pointer" : "ui.call.help.keys"), onLeave: () => finish(false), nudge: (dir) => v.nudgeBy(dir) });
      }
    });
  }

  private finish(ok: boolean): void {
    if (!this.view) return;
    this.view.close();
    this.view = null;
    this.g.clear();
    this.session.ui.puzzleChrome(null);
    if (!ok) {
      this.session.sound.play("step_away");
      logEvent(this.session.state, "puzzle_left", this.puzzleId);
    }
    const r = this.resolve;
    this.resolve = null;
    r?.(ok);
  }

  handle(btn: Btn): void {
    this.view?.handle(btn);
  }

  override update(time: number, delta: number): void {
    if (!this.view) return;
    this.view.update(Math.min(delta, 100));
    if (!this.view) return; // finishing closes the view
    this.g.clear();
    this.view.draw(this.g, time);
  }
}
