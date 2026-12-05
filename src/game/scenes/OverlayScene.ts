// The hands on interactions, drawn over the world: Echo Mend, Cracked Song, Grind, Call and Brew.
// The rules of each live in src/core/puzzles. This file is only the hands and the eyes.
import Phaser from "phaser";
import { tileWalkable } from "../../core/grid";
import type { BrewPuzzle, CallPuzzle, GrindPuzzle, MendPuzzle, TunePuzzle } from "../../core/schema";
import { crush, crushWindow, heatWindow, isFine, pour, pourBand, scrape, setHeat, settle, startBrew, takeOff, tipBack, warm, type BrewEvent, type BrewState, type Heat } from "../../core/puzzles/brew";
import { callClose, callOff, nudgeHum, setHum, startCall, stepCall, wantedNote, type CallState } from "../../core/puzzles/call";
import { grindBand, inBand, startGrind, stepGrind, type GrindState } from "../../core/puzzles/grind";
import { BENCH, fitPart, grabScrew, letGo, result, seam, setFire, startMend, stepBench, stroke, tap, traceTo, turn, workable, type Help, type MendEvent, type MendState } from "../../core/puzzles/mend";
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

// ====================================================================== Mend at the bench
// A repair is two to four hands on steps with tools: unscrew, clean, shape, fit, bind (D67). Each step says what to do.
const PLATE = 0x2b2521, BRASS = 0xb89a55, RUST = 0x8a4b2a;
const STEP_KEYS = { unscrew: "ui.mend.step.unscrew", clean: "ui.mend.step.clean", shape: "ui.mend.step.shape", fit: "ui.mend.step.fit", bind: "ui.mend.step.bind" } as const;
const STEP_KEYS_KEYS = { unscrew: "ui.mend.keys.unscrew", clean: "ui.mend.keys.clean", shape: "ui.mend.keys.shape", fit: "ui.mend.keys.fit", bind: "ui.mend.keys.bind" } as const;
const RESULT_KEYS = { rough: "ui.mend.result.rough", sound: "ui.mend.result.sound", fine: "ui.mend.result.fine" } as const;

class MendView implements View {
  st: MendState;
  private h: Help;
  cursor = 0;
  private doneAt: number | null = null;
  private clock = 0;
  private flash = 0;
  private pointerDown = false;
  private lastX: number | null = null;
  private lastDir = 0;
  private lastKey: "left" | "right" | null = null;
  private keyHeld = false;
  private stylusY = 0;
  private drag: { part: number; x: number; y: number } | null = null;
  readonly board = { x: 120, y: 46, w: 400, h: 184 };

  constructor(private def: MendPuzzle, private session: Session, private finish: (ok: boolean) => void, private label: Phaser.GameObjects.Text) {
    this.st = startMend(def);
    this.h = { steady: session.perk("mend_steady"), assist: session.prefs.assist };
    this.showStep();
  }

  private get touch(): boolean {
    return this.session.input.device === "touch";
  }

  /** For tests: the working colours of the metal, and the stylus height. */
  get work(): [number, number] {
    return workable(this.def, this.h);
  }
  get stylus(): number {
    return this.stylusY;
  }

  private get stepDef() {
    return this.def.steps[this.st.step];
  }

  private showStep(): void {
    const k = this.st.kind;
    if (k === "done") return;
    const t = this.session.t;
    this.label.setText(`${this.st.step + 1} of ${this.def.steps.length}.  ${t(STEP_KEYS[k])}`).setVisible(true);
    this.label.setPosition(this.board.x, this.board.y + this.board.h + 8).setWordWrapWidth(this.board.w, true);
    this.say(this.touch ? "" : STEP_KEYS_KEYS[k]);
    this.cursor = 0;
    this.stylusY = 0;
  }

  private say(key: string, tone: "plain" | "good" | "warn" = "plain"): void {
    this.session.ui.puzzleStatus(key ? this.session.t(key) : "", tone);
  }

  /** React to what a tool did. */
  private on(ev: MendEvent): void {
    if (!ev) return;
    const s = this.session.sound;
    switch (ev) {
      case "catch": s.play("locked"); this.say("ui.mend.catch", "warn"); break;
      case "eased": s.play("tick"); this.say(""); break;
      case "stripped": s.play("wrong"); this.say("ui.mend.stripped", "warn"); break;
      case "screw_out": s.play("take"); break;
      case "stroke": s.play("tick"); break;
      case "scratch": s.play("wrong"); this.say("ui.mend.scratch", "warn"); break;
      case "spot_clean": s.play("snap"); break;
      case "tap_good": s.play("snap"); this.flash = this.clock; break;
      case "tap_cold": s.play("tick"); this.say("ui.mend.cold", "warn"); break;
      case "scorched": s.play("wrong"); this.say("ui.mend.scorched", "warn"); break;
      case "snap": s.play("snap"); this.flash = this.clock; break;
      case "not_here": s.play("wrong"); this.say("ui.mend.not_here", "warn"); break;
      case "off_line": this.say("ui.mend.off_line", "warn"); break;
      case "step_done": s.play("mended"); this.flash = this.clock; this.showStep(); break;
      case "done": this.complete(); break;
      default: break;
    }
  }

  private complete(): void {
    const { session, def, st } = this;
    const r = result(st);
    if (def.fineFlag && r === "fine" && !st.patched) session.state.flags.add(def.fineFlag);
    if (def.patchFlag && st.patched) session.state.flags.add(def.patchFlag);
    session.sound.play("mended");
    this.say(st.patched ? "ui.mend.result.patched" : RESULT_KEYS[r], r === "rough" ? "plain" : "good");
    this.label.setText("");
    logEvent(session.state, "mend", `${def.id} ${st.patched ? "patched" : r} marks ${st.marks.map((m) => m.toFixed(2)).join(" ")}`);
    this.doneAt = this.clock;
  }

  // ---- layout of each step ----
  screwPos(i: number): Pt {
    const n = this.st.screws.length, b = this.board;
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    return { x: b.x + b.w / 2 + Math.cos(a) * 120, y: b.y + b.h / 2 + Math.sin(a) * 62 };
  }
  spotPos(i: number): Pt {
    const n = this.st.rust.length, b = this.board;
    return { x: b.x + ((i + 1) / (n + 1)) * b.w, y: b.y + b.h / 2 + (i % 2 ? 18 : -14) };
  }
  readonly forge = { x: 190, y: 160, r: 46 };
  readonly anvil = { x: 420, y: 156, w: 110, h: 34 };
  slotPos(i: number): Pt {
    const n = this.fitParts().length, b = this.board;
    return { x: b.x + ((i + 1) / (n + 1)) * b.w, y: b.y + 60 };
  }
  trayPos(i: number): Pt {
    const n = this.fitParts().length, b = this.board;
    return { x: b.x + ((i + 1) / (n + 1)) * b.w, y: b.y + b.h - 26 };
  }
  private fitParts() {
    const s = this.stepDef;
    return s && s.kind === "fit" ? s.parts : [];
  }
  seamAt(u: number): Pt {
    const b = this.board;
    return { x: b.x + 30 + u * (b.w - 60), y: b.y + b.h / 2 + seam(this.def, u) * b.h };
  }

  // ---- pointer ----
  down(p: Pt): void {
    if (this.doneAt !== null) return;
    this.pointerDown = true;
    this.lastX = p.x;
    const k = this.st.kind;
    if (k === "unscrew") {
      this.st.screws.forEach((_, i) => {
        const q = this.screwPos(i);
        if (Math.hypot(p.x - q.x, p.y - q.y) < 20) grabScrew(this.st, i);
      });
    } else if (k === "shape") {
      if (Math.hypot(p.x - this.forge.x, p.y - this.forge.y) < this.forge.r + 14) setFire(this.st, true);
      else if (Math.abs(p.x - this.anvil.x) < this.anvil.w / 2 + 30 && Math.abs(p.y - this.anvil.y) < 60) this.on(tap(this.def, this.st, this.h));
    } else if (k === "fit") {
      this.fitParts().forEach((_, i) => {
        const q = this.trayPos(i);
        if (!this.st.fitted[i] && Math.hypot(p.x - q.x, p.y - q.y) < 26) this.drag = { part: i, x: p.x, y: p.y };
      });
    } else if (k === "bind") this.traceAt(p);
  }
  move(p: Pt): void {
    if (!this.pointerDown || this.doneAt !== null) return;
    const k = this.st.kind;
    if (k === "clean") {
      // a stroke is a change of direction while over a rusty patch
      const dx = p.x - (this.lastX ?? p.x);
      if (Math.abs(dx) > 3) {
        const dir = Math.sign(dx);
        if (dir !== this.lastDir) {
          this.lastDir = dir;
          this.st.rust.forEach((r, i) => {
            const q = this.spotPos(i);
            if (r > 0 && Math.hypot(p.x - q.x, p.y - q.y) < 34) this.on(stroke(this.def, this.st, i, this.h));
          });
        }
        this.lastX = p.x;
      }
    } else if (k === "fit" && this.drag) {
      this.drag.x = p.x;
      this.drag.y = p.y;
    } else if (k === "bind") this.traceAt(p);
  }
  up(): void {
    this.pointerDown = false;
    this.lastDir = 0;
    const k = this.st.kind;
    if (k === "unscrew") this.on(letGo(this.st));
    if (k === "shape") setFire(this.st, false);
    if (k === "fit" && this.drag) {
      const d = this.drag;
      this.drag = null;
      let hit = -1;
      this.fitParts().forEach((_, i) => {
        const q = this.slotPos(i);
        if (!this.st.fitted[i] && Math.hypot(d.x - q.x, d.y - q.y) < 34) hit = i;
      });
      if (hit >= 0) this.on(fitPart(this.def, this.st, d.part, hit));
    }
  }
  wheel(dir: number): void {
    this.step(dir > 0 ? 1 : -1);
  }
  private traceAt(p: Pt): void {
    const b = this.board;
    const u = (p.x - b.x - 30) / (b.w - 60);
    // the stylus has to start at the near end of what is done
    if (Math.abs(u - this.st.trace) > 0.12) return;
    this.on(traceTo(this.def, this.st, u, (p.y - (b.y + b.h / 2)) / b.h, this.h));
  }

  // ---- keys ----
  private count(): number {
    const k = this.st.kind;
    return k === "unscrew" ? this.st.screws.length : k === "clean" ? this.st.rust.length : k === "fit" ? this.fitParts().length : 1;
  }
  private step(by: number): void {
    const n = this.count();
    this.cursor = (((this.cursor + by) % n) + n) % n;
  }
  handle(btn: Btn): void {
    if (btn === "cancel") return this.finish(false);
    if (this.doneAt !== null) return;
    const k = this.st.kind;
    if (k === "clean" && (btn === "left" || btn === "right")) {
      // alternate left and right to rub; the same way twice is not a stroke
      if (this.st.rust[this.cursor]! <= 0) this.cursor = this.st.rust.findIndex((r) => r > 0);
      if (btn !== this.lastKey && this.cursor >= 0) this.on(stroke(this.def, this.st, this.cursor, this.h));
      this.lastKey = btn;
      return;
    }
    if (k === "clean" && (btn === "up" || btn === "down")) return this.step(btn === "down" ? 1 : -1);
    if (k === "bind") return; // steered with held keys in update
    if (k === "shape") {
      if (btn === "use") this.on(tap(this.def, this.st, this.h));
      return;
    }
    if (btn === "left" || btn === "up") return this.step(-1);
    if (btn === "right" || btn === "down") return this.step(1);
    if (btn === "use") {
      if (k === "unscrew") {
        if (this.st.screws[this.cursor]!.out >= 1) this.cursor = this.st.screws.findIndex((s) => s.out < 1);
        grabScrew(this.st, this.cursor);
        this.keyHeld = true;
      } else if (k === "fit") {
        if (this.st.fitted[this.cursor]) this.cursor = this.st.fitted.findIndex((f) => !f);
        this.on(fitPart(this.def, this.st, this.cursor, this.cursor));
      }
    }
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.doneAt !== null) {
      if (this.clock - this.doneAt > 1600) {
        this.doneAt = null;
        this.label.setVisible(false);
        this.finish(true);
      }
      return;
    }
    const inp = this.session.input, k = this.st.kind;
    if (k === "unscrew") {
      if (this.keyHeld && !inp.held("use")) {
        this.keyHeld = false;
        this.on(letGo(this.st));
      }
      this.on(turn(this.def, this.st, dt, this.h));
    }
    if (k === "shape" && !this.pointerDown) setFire(this.st, inp.held("down"));
    if (k === "bind" && inp.held("use")) {
      const dy = (inp.held("down") ? 1 : 0) - (inp.held("up") ? 1 : 0);
      this.stylusY = Math.max(-0.45, Math.min(0.45, this.stylusY + dy * dt * 0.0011));
      this.on(traceTo(this.def, this.st, this.st.trace + dt * 0.00018, this.stylusY, this.h));
    }
    this.on(stepBench(this.def, this.st, dt, this.h));
  }

  draw(g: G, time: number): void {
    const b = this.board, st = this.st;
    backdrop(g, b.x - 16, b.y - 12, b.w + 32, b.h + 68);
    g.fillStyle(PLATE, 1);
    g.fillRoundedRect(b.x, b.y, b.w, b.h, 6);
    // one pip per step
    this.def.steps.forEach((_, i) => {
      const px = b.x + b.w - 10 - (this.def.steps.length - 1 - i) * 14, py = b.y + 10;
      g.fillStyle(N.ink, 1);
      g.fillCircle(px, py, 5.5);
      g.fillStyle(i < st.step || st.kind === "done" ? N.teal : i === st.step ? N.amber : 0x4a4037, 1);
      g.fillCircle(px, py, 4);
    });
    const keys = !this.touch;
    const lit = Math.max(0, 1 - (this.clock - this.flash) / 400);
    if (st.kind === "unscrew") {
      // the casing, and its screws
      g.fillStyle(0x4a3f36, 1);
      g.fillRoundedRect(b.x + 60, b.y + 18, b.w - 120, b.h - 36, 14);
      g.lineStyle(2, 0x2a231e, 1);
      g.strokeRoundedRect(b.x + 60, b.y + 18, b.w - 120, b.h - 36, 14);
      st.screws.forEach((s, i) => {
        const q = this.screwPos(i), out = s.out;
        if (out >= 1) {
          g.fillStyle(0x1a1512, 1);
          g.fillCircle(q.x, q.y, 6);
          return;
        }
        const caught = s.rusted && !s.freed && !s.stripped && out >= BENCH.catchAt && st.holding === i;
        const rise = out * 4;
        g.fillStyle(0x000000, 0.35);
        g.fillCircle(q.x + rise, q.y + rise + 2, 13);
        const col = s.stripped ? 0x6b5e52 : caught ? mix(0x9a6a3a, 0xff4a2a, 0.5 + Math.sin(time / 60) * 0.5) : s.rusted && !s.freed ? mix(N.metal, RUST, 0.6) : N.metal;
        g.fillStyle(col, 1);
        g.fillCircle(q.x, q.y - rise, 12);
        g.lineStyle(1.5, N.ink, 1);
        g.strokeCircle(q.x, q.y - rise, 12);
        const a = out * Math.PI * 6;
        g.lineStyle(3, N.ink, 1);
        g.lineBetween(q.x - Math.cos(a) * 8, q.y - rise - Math.sin(a) * 8, q.x + Math.cos(a) * 8, q.y - rise + Math.sin(a) * 8);
        if (keys && this.cursor === i) {
          g.lineStyle(2, N.amber, 0.6 + Math.sin(time / 160) * 0.3);
          g.strokeCircle(q.x, q.y - rise, 18);
        }
      });
    } else if (st.kind === "clean") {
      g.fillStyle(BRASS, 1);
      g.fillRoundedRect(b.x + 30, b.y + 50, b.w - 60, b.h - 100, 10);
      st.rust.forEach((r, i) => {
        const q = this.spotPos(i);
        if (r > 0) {
          g.fillStyle(RUST, 0.25 + r * 0.75);
          g.fillEllipse(q.x, q.y, 50 * (0.5 + r * 0.5), 30 * (0.5 + r * 0.5));
          g.fillStyle(0x5a2e18, r);
          for (let k2 = 0; k2 < 5; k2++) g.fillCircle(q.x - 14 + k2 * 7, q.y + Math.sin(k2 * 2.3) * 6, 2.5);
        } else {
          g.fillStyle(0xfff3c8, 0.5);
          g.fillEllipse(q.x - 6, q.y - 4, 18, 6);
        }
        if (keys && this.cursor === i) {
          g.lineStyle(2, N.amber, 0.6 + Math.sin(time / 160) * 0.3);
          g.strokeEllipse(q.x, q.y, 64, 42);
        }
      });
      for (let i = 0; i < st.scratches; i++) {
        g.lineStyle(1, 0x6e5a33, 0.9);
        const x = b.x + 60 + ((i * 53) % (b.w - 120)), y = b.y + 64 + ((i * 29) % 50);
        g.lineBetween(x, y, x + 14, y + 4);
      }
    } else if (st.kind === "shape") {
      const f = this.forge, a = this.anvil;
      // the forge
      g.fillStyle(0x2a1d16, 1);
      g.fillCircle(f.x, f.y, f.r);
      for (let k2 = 0; k2 < 7; k2++) {
        g.fillStyle(mix(0xb5402a, 0xffb44a, (Math.sin(time / 170 + k2) + 1) / 2), 1);
        g.fillCircle(f.x - 26 + k2 * 9, f.y + 8 + Math.sin(k2 * 1.7) * 6, 7);
      }
      // the anvil
      g.fillStyle(0x3a3a3e, 1);
      g.fillRect(a.x - a.w / 2, a.y, a.w, 18);
      g.fillRect(a.x - 18, a.y + 18, 36, 24);
      // the bar: in the fire or on the anvil, bent by how much is left
      const at = st.inFire ? { x: f.x, y: f.y - 6 } : { x: a.x, y: a.y - 6 };
      const glow = st.glow;
      const col = glow < 0.3 ? mix(0x55575c, 0x8a3a2a, glow / 0.3) : glow < 0.85 ? mix(0xd2462a, 0xffc04a, (glow - 0.3) / 0.55) : mix(0xffc04a, 0xfffbe8, (glow - 0.85) / 0.15);
      g.lineStyle(9, N.ink, 1);
      this.bar(g, at.x, at.y + 1, st.bend);
      g.lineStyle(7, col, 1);
      this.bar(g, at.x, at.y, st.bend);
      if (lit > 0) {
        g.fillStyle(0xfff3c8, lit);
        g.fillCircle(a.x, a.y - 8, 10 * lit + 4);
      }
      // the heat scale, with the working colours marked
      const [lo, hi] = workable(this.def, this.h);
      const sx = b.x + 40, sy = b.y + 22, sw = b.w - 80;
      for (let i = 0; i < 40; i++) {
        const u = i / 40;
        const c = u < 0.3 ? mix(0x55575c, 0x8a3a2a, u / 0.3) : u < 0.85 ? mix(0xd2462a, 0xffc04a, (u - 0.3) / 0.55) : mix(0xffc04a, 0xfffbe8, (u - 0.85) / 0.15);
        g.fillStyle(c, 1);
        g.fillRect(sx + u * sw, sy, sw / 40 + 0.5, 8);
      }
      g.lineStyle(2, N.teal, 1);
      g.strokeRect(sx + lo * sw, sy - 3, (hi - lo) * sw, 14);
      g.fillStyle(N.bone, 1);
      g.fillTriangle(sx + glow * sw - 5, sy + 16, sx + glow * sw + 5, sy + 16, sx + glow * sw, sy + 9);
    } else if (st.kind === "fit") {
      g.fillStyle(0x4a3f36, 1);
      g.fillRoundedRect(b.x + 20, b.y + 20, b.w - 40, 84, 12);
      this.fitParts().forEach((part, i) => {
        const q = this.slotPos(i);
        if (st.fitted[i]) {
          g.fillStyle(BRASS, 1);
          drawShapeAt(g, part.shape, q.x, q.y, 22, 0, 0, 1, true, PLATE);
          g.fillStyle(N.teal, 0.9);
          g.fillCircle(q.x + 22, q.y - 18, 3);
        } else {
          g.lineStyle(1.5, N.bone, 0.55);
          drawShapeAt(g, part.shape, q.x, q.y, 22, 0, 0, 1, false, 0);
          const d = this.drag?.part === i ? this.drag : null;
          const t = d ? { x: d.x, y: d.y } : this.trayPos(i);
          g.fillStyle(N.ink, 1);
          drawShapeAt(g, part.shape, t.x, t.y + 1.5, 23, 0, 0, 1, true, N.ink);
          g.fillStyle(0xe9dcb8, 1);
          drawShapeAt(g, part.shape, t.x, t.y, 22, 0, 0, 1, true, 0x2b2521);
          if (keys && this.cursor === i) {
            g.lineStyle(2, N.amber, 0.6 + Math.sin(time / 160) * 0.3);
            g.strokeCircle(t.x, t.y, 28);
          }
        }
      });
    } else if (st.kind === "bind") {
      // the seam: dim ahead, sealed behind
      for (let i = 0; i < 60; i++) {
        const u0 = i / 60, u1 = (i + 1) / 60, p0 = this.seamAt(u0), p1 = this.seamAt(u1);
        const done = u1 <= st.trace;
        g.lineStyle(done ? 4 : 10, done ? N.teal : N.teal, done ? 0.95 : 0.14);
        g.lineBetween(p0.x, p0.y, p1.x, p1.y);
        if (!done) {
          g.lineStyle(1.5, N.teal, 0.55);
          g.lineBetween(p0.x, p0.y, p1.x, p1.y);
        }
      }
      const tip = this.seamAt(st.trace);
      g.fillStyle(N.amber, 0.6 + Math.sin(time / 120) * 0.3);
      g.fillCircle(tip.x, tip.y, 6);
      if (keys) {
        g.fillStyle(N.bone, 0.9);
        g.fillCircle(tip.x, b.y + b.h / 2 + this.stylusY * b.h, 3.5);
      }
    }
    if (this.doneAt !== null) {
      const u = (this.clock - this.doneAt) / 900;
      g.lineStyle(3, N.amber, Math.max(0, 1 - u));
      g.strokeRoundedRect(b.x - 4 - u * 10, b.y - 4 - u * 10, b.w + 8 + u * 20, b.h + 8 + u * 20, 8);
    }
  }

  /** The bar to straighten: a line with a kink in the middle as deep as the bend. */
  private bar(g: G, x: number, y: number, bend: number): void {
    g.beginPath();
    g.moveTo(x - 48, y);
    g.lineTo(x, y - bend * 18);
    g.lineTo(x + 48, y);
    g.strokePath();
  }

  close(): void {
    this.label.setVisible(false);
  }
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
        this.view = new MendView(def, session, finish, this.label);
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
