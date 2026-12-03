// The hands on interactions, drawn over the world: Mend, Tune, Grind, Call and Brew.
// The rules of each live in src/core/puzzles. This file is only the hands and the eyes.
import Phaser from "phaser";
import { tileWalkable } from "../../core/grid";
import type { BrewPuzzle, CallPuzzle, GrindPuzzle, MendPuzzle, MendShape, TunePuzzle } from "../../core/schema";
import { crush, crushWindow, heatWindow, isFine, pour, pourBand, scrape, setHeat, settle, startBrew, takeOff, tipBack, warm, type BrewEvent, type BrewState, type Heat } from "../../core/puzzles/brew";
import { callClose, callOff, nudgeHum, setHum, startCall, stepCall, wantedNote, type CallState } from "../../core/puzzles/call";
import { grindBand, inBand, startGrind, stepGrind, type GrindState } from "../../core/puzzles/grind";
import { covered, pullSlot, rotatePart, runTest, SIZE_SCALE, startMend, trayParts, tryPlace, type Fault, type MendState, type TestResult } from "../../core/puzzles/mend";
import { freqAt, inTune, nudge, offBy, posOf, setFreq, startTune, stepTune, type TuneState } from "../../core/puzzles/tune";
import { logEvent, TILE } from "../../core/state";
import type { ToneHandle } from "../audio";
import type { Btn } from "../input";
import { N } from "../palette";
import type { CallStage, PuzzleRunner, Session } from "../session";
import { drawShape } from "../shapes";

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

// ====================================================================== Mend
type MendPick = { kind: "part" | "slot" | "crank"; id: string };

class MendView implements View {
  private st: MendState;
  private pos = new Map<string, { x: number; y: number; hx: number; hy: number }>();
  private drag: { kind: "part" | "slot"; id: string; sx: number; sy: number; t0: number; moved: boolean; x: number; y: number } | null = null;
  private keys = false; // true while the player is using buttons instead of a pointer
  private mode: "pick" | "hold" = "pick";
  private pickIndex = 0;
  private slotIndex = 0;
  private held: string | null = null;
  private lastTouched: string | null = null;
  private doneAt: number | null = null;
  private clock = 0;
  private flash = new Map<string, number>();
  /** Where the crank stopped, kept on screen until that slot changes. */
  private marks = new Map<string, { why: Fault; part: string | null }>();
  /** The drive running through the slots after a turn of the crank. */
  private run: { t0: number; path: Pt[]; result: TestResult } | null = null;
  private crankAngle = 0;
  private label: Phaser.GameObjects.Text;
  private readonly board = { x: 130, y: 62, w: 380, h: 150 };
  private readonly trayY = 258;
  private readonly S = 21;
  private readonly crank = { x: 130 + 380 - 26, y: 62 + 150 - 30 };
  private readonly HOP = 210; // ms for the drive to pass from one slot to the next

  constructor(private def: MendPuzzle, private session: Session, private finish: (ok: boolean) => void, scene: Phaser.Scene) {
    this.st = startMend(def);
    this.layoutTray();
    const style = { fontFamily: "system-ui, sans-serif", fontSize: "8px", color: "#f0e7d6", align: "center" };
    this.label = scene.add.text(this.crank.x, this.crank.y - 30, session.t("ui.mend.crank"), style).setOrigin(0.5, 0.5).setResolution(4).setDepth(5);
  }

  private slotPos(id: string): Pt {
    const sl = this.def.slots.find((s) => s.id === id)!;
    return { x: this.board.x + sl.x * this.board.w, y: this.board.y + sl.y * this.board.h };
  }

  private size(n: number): number {
    return this.S * (SIZE_SCALE[n] ?? 1);
  }

  private layoutTray(): void {
    const loose = trayParts(this.st);
    const gap = loose.length > 1 ? Math.min(76, (this.board.w - 60) / (loose.length - 1)) : 0;
    loose.forEach((p, i) => {
      const hx = 320 + (i - (loose.length - 1) / 2) * gap, hy = this.trayY;
      const cur = this.pos.get(p.id);
      if (cur) {
        cur.hx = hx;
        cur.hy = hy;
      } else {
        // a part just taken out of a slot starts where the slot is and glides down to the tray
        const from = this.st.slots.find((s) => s.partId === undefined && this.lastPulledFrom === s.id);
        const at = from ? this.slotPos(from.id) : { x: hx, y: hy };
        this.pos.set(p.id, { x: at.x, y: at.y, hx, hy });
      }
    });
  }
  private lastPulledFrom: string | null = null;

  private busy(): boolean {
    return this.doneAt !== null || this.run !== null;
  }

  private pickables(): MendPick[] {
    return [
      ...trayParts(this.st).map((p) => ({ kind: "part" as const, id: p.id })),
      ...this.st.slots.filter((s) => s.state !== "empty").map((s) => ({ kind: "slot" as const, id: s.id })),
      { kind: "crank" as const, id: "crank" },
    ];
  }

  /** Slots a held part could go into. Covered ones are listed so trying them explains why not. */
  private openSlots() {
    return this.st.slots.filter((s) => s.state !== "filled");
  }

  private say(key: string, tone: "plain" | "good" | "warn" = "plain"): void {
    this.session.ui.puzzleStatus(key ? this.session.t(key) : "", tone);
  }

  /** A crank mark stays until the slot it points at changes. */
  private tidyMarks(): void {
    for (const [id, m] of this.marks) {
      const sl = this.st.slots.find((s) => s.id === id)!;
      const still = m.why === "jammed" ? sl.state === "broken" : m.why === "missing" ? sl.state === "empty" : sl.partId === m.part;
      if (!still) this.marks.delete(id);
    }
  }

  private place(partId: string, slotId: string): boolean {
    const result = tryPlace(this.st, partId, slotId, this.session.prefs.assist);
    if (result === "ok") {
      this.session.sound.play("snap");
      this.flash.set(slotId, this.clock);
      this.say("");
      this.layoutTray();
      this.tidyMarks();
      return true;
    }
    this.session.sound.play("wrong");
    if (result === "wrong_shape") this.say("ui.mend.wrong_shape", "warn");
    else if (result === "wrong_way") this.say("ui.mend.wrong_way", "warn");
    else if (result === "jammed") this.say("ui.mend.jammed", "warn");
    else if (result === "covered") this.say("ui.mend.covered", "warn");
    return false;
  }

  private pull(slotId: string): void {
    const r = pullSlot(this.st, slotId);
    if (r === "covered") {
      this.session.sound.play("wrong");
      this.say("ui.mend.covered", "warn");
      return;
    }
    if (r === "nothing") return;
    this.session.sound.play("pull");
    this.say(r === "scrapped" ? "ui.mend.scrapped" : r === "cleared" ? "ui.mend.pulled" : "ui.mend.lifted", r === "scrapped" ? "warn" : "plain");
    this.lastPulledFrom = slotId;
    this.layoutTray();
    this.lastPulledFrom = null;
    this.tidyMarks();
  }

  private turn(partId: string): void {
    rotatePart(this.st, partId);
    this.session.sound.play("turn");
    this.lastTouched = partId;
  }

  /** Turn the crank: the drive runs slot to slot and stops at the first thing wrong. */
  private test(): void {
    if (this.busy()) return;
    const result = runTest(this.st, this.session.prefs.assist);
    const stop = result.ok ? this.st.slots.length : this.st.slots.findIndex((s) => s.id === result.faults[0]!.slot) + 1;
    const path: Pt[] = [{ ...this.crank }, ...this.st.slots.slice(0, stop).map((s) => this.slotPos(s.id))];
    this.run = { t0: this.clock, path, result };
    this.marks.clear();
    this.say("");
    this.session.sound.play("crank");
  }

  private endRun(): void {
    const r = this.run!.result;
    this.run = null;
    if (r.ok) {
      this.doneAt = this.clock;
      this.session.sound.play("mended");
      this.say("ui.mend.done", "good");
      logEvent(this.session.state, "mend", `${this.def.id} tests ${this.st.tests} tries ${this.st.tries}`);
      return;
    }
    for (const f of r.faults) {
      const sl = this.st.slots.find((s) => s.id === f.slot)!;
      this.marks.set(f.slot, { why: f.why, part: sl.partId ?? null });
      this.flash.set(`stop:${f.slot}`, this.clock);
    }
    this.session.sound.play("catch");
    this.say(`ui.mend.test.${r.faults[0]!.why}`, "warn");
  }

  // ---- pointer
  down(p: Pt): void {
    if (this.busy()) return;
    this.keys = false;
    this.mode = "pick";
    this.held = null;
    if (Math.hypot(p.x - this.crank.x, p.y - this.crank.y) < 24) {
      this.test();
      return;
    }
    let best: { kind: "part" | "slot"; id: string; d: number } | null = null;
    for (const part of trayParts(this.st)) {
      const q = this.pos.get(part.id)!, d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < 30 && (!best || d < best.d)) best = { kind: "part", id: part.id, d };
    }
    // a slot on top wins over the one under it
    for (const sl of this.st.slots) {
      if (sl.state === "empty") continue;
      const q = this.slotPos(sl.id), d = Math.hypot(p.x - q.x, p.y - q.y) + (covered(this.st, sl.id) ? 12 : 0);
      if (d < 26 && (!best || d < best.d)) best = { kind: "slot", id: sl.id, d };
    }
    if (!best) return;
    const at = best.kind === "part" ? this.pos.get(best.id)! : this.slotPos(best.id);
    this.drag = { kind: best.kind, id: best.id, sx: p.x, sy: p.y, t0: this.clock, moved: false, x: at.x, y: at.y };
    if (best.kind === "part") this.lastTouched = best.id;
  }

  move(p: Pt): void {
    const d = this.drag;
    if (!d) return;
    if (Math.hypot(p.x - d.sx, p.y - d.sy) > 5) d.moved = true;
    d.x = p.x;
    d.y = p.y;
    if (d.kind === "part" && d.moved) {
      const q = this.pos.get(d.id)!;
      q.x = p.x;
      q.y = p.y;
    }
  }

  up(p: Pt): void {
    const d = this.drag;
    this.drag = null;
    if (!d) return;
    if (d.kind === "slot") {
      // a tap or a drag out of the slot takes the part out
      const q = this.slotPos(d.id);
      if (!d.moved || Math.hypot(p.x - q.x, p.y - q.y) > 26) this.pull(d.id);
      return;
    }
    if (!d.moved && this.clock - d.t0 < 320) {
      this.turn(d.id); // a tap turns the part
      return;
    }
    const near = this.nearestOpenSlot(p.x, p.y);
    if (near) this.place(d.id, near);
  }

  wheel(): void {
    const id = this.drag?.kind === "part" ? this.drag.id : this.lastTouched;
    if (id && trayParts(this.st).some((p) => p.id === id)) this.turn(id);
  }

  // ---- buttons
  handle(btn: Btn): void {
    if (btn === "cancel" && this.mode === "pick" && !this.busy()) {
      this.finish(false);
      return;
    }
    if (this.busy()) return;
    this.keys = true;
    const step = btn === "left" || btn === "up" ? -1 : btn === "right" || btn === "down" ? 1 : 0;
    if (this.mode === "pick") {
      const list = this.pickables();
      this.pickIndex = Math.min(this.pickIndex, list.length - 1);
      const cur = list[this.pickIndex]!;
      if (step) {
        this.pickIndex = (this.pickIndex + step + list.length) % list.length;
        this.session.sound.play("tick");
      } else if (btn === "use") {
        if (cur.kind === "crank") this.test();
        else if (cur.kind === "slot") this.pull(cur.id);
        else {
          this.mode = "hold";
          this.held = cur.id;
          const shape = this.st.parts.find((p) => p.id === cur.id)!.shape;
          this.slotIndex = Math.max(0, this.openSlots().findIndex((s) => s.shape === shape && s.state === "empty" && !covered(this.st, s.id)));
          this.session.sound.play("tick");
        }
      } else if ((btn === "rotate" || btn === "look") && cur.kind === "part") this.turn(cur.id);
      return;
    }
    const slots = this.openSlots();
    if (!this.held || !slots.length) {
      this.mode = "pick";
      return;
    }
    this.slotIndex = Math.min(this.slotIndex, slots.length - 1);
    if (step) {
      this.slotIndex = (this.slotIndex + step + slots.length) % slots.length;
      this.session.sound.play("tick");
    } else if (btn === "rotate" || btn === "look") this.turn(this.held);
    else if (btn === "use") {
      if (this.place(this.held, slots[this.slotIndex]!.id)) {
        this.mode = "pick";
        this.held = null;
        this.pickIndex = 0;
      }
    } else if (btn === "cancel") {
      this.mode = "pick";
      this.held = null;
    }
  }

  update(dt: number): void {
    this.clock += dt;
    // loose parts glide back to their place in the tray
    for (const part of trayParts(this.st)) {
      const q = this.pos.get(part.id)!;
      if (this.drag?.kind === "part" && this.drag.id === part.id && this.drag.moved) continue;
      let tx = q.hx, ty = q.hy;
      if (this.keys && this.mode === "hold" && this.held === part.id) {
        const sl = this.openSlots()[this.slotIndex];
        if (sl) {
          const sp = this.slotPos(sl.id);
          tx = sp.x;
          ty = sp.y - 40;
        }
      }
      const k = Math.min(1, dt * 0.018);
      q.x += (tx - q.x) * k;
      q.y += (ty - q.y) * k;
    }
    if (this.run) {
      this.crankAngle += dt * 0.012;
      if (this.clock - this.run.t0 > (this.run.path.length - 1) * this.HOP + 120) this.endRun();
    }
    if (this.doneAt !== null) {
      this.crankAngle += dt * 0.012;
      if (this.clock - this.doneAt > 900) {
        this.doneAt = null;
        this.finish(true);
      }
    }
  }

  private drawPart(g: G, shape: MendShape, x: number, y: number, s: number, rot: number, colour: number, hole: number, dots: number): void {
    g.fillStyle(N.ink, 1);
    drawShape(g, shape, x, y + 1.5, s * 1.07, rot, true, N.ink);
    g.fillStyle(colour, 1);
    drawShape(g, shape, x, y, s, rot, true, hole);
    if (dots) this.drawDots(g, x, y + s + 6, dots, N.ink);
  }

  /** The easier setting stamps each part and slot with its size, one to three dots. */
  private drawDots(g: G, x: number, y: number, n: number, colour: number): void {
    g.fillStyle(colour, 0.9);
    for (let i = 0; i < n; i++) g.fillCircle(x + (i - (n - 1) / 2) * 4, y, 1.3);
  }

  draw(g: G, time: number): void {
    const b = this.board, S = this.S, assist = this.session.prefs.assist;
    backdrop(g, b.x - 20, b.y - 16, b.w + 40, 258);
    // the workings: a plate with rivets
    g.fillStyle(0x1f1a17, 1);
    g.fillRoundedRect(b.x, b.y, b.w, b.h, 6);
    g.fillStyle(0x3a322b, 1);
    for (const [rx, ry] of [[8, 8], [b.w - 8, 8], [8, b.h - 8], [b.w - 8, b.h - 8]] as [number, number][]) g.fillCircle(b.x + rx, b.y + ry, 2.5);
    // the drive: from the crank through every slot in order
    const line = [this.crank, ...this.st.slots.map((s) => this.slotPos(s.id))];
    g.lineStyle(1, 0x3a322b, 1);
    for (let i = 1; i < line.length; i++) g.lineBetween(line[i - 1]!.x, line[i - 1]!.y, line[i]!.x, line[i]!.y);
    // tray
    g.fillStyle(0x231e1a, 1);
    g.fillRoundedRect(b.x, this.trayY - 34, b.w, 68, 6);

    const dragSlot = this.drag?.kind === "part" && this.drag.moved ? this.nearestOpenSlot(this.drag.x, this.drag.y) : null;
    // lower slots first, so the ones on top are drawn over them
    const order = [...this.st.slots].sort((a, c) => Number(!a.under) - Number(!c.under));
    for (const sl of order) {
      const p = this.slotPos(sl.id), s = this.size(sl.size);
      const flash = this.flash.get(sl.id);
      const glow = flash !== undefined ? Math.max(0, 1 - (this.clock - flash) / 500) : 0;
      const stop = this.flash.get(`stop:${sl.id}`);
      const shake = stop !== undefined && this.clock - stop < 450 ? Math.sin((this.clock - stop) / 22) * 2 * (1 - (this.clock - stop) / 450) : 0;
      const x = p.x + shake, y = p.y;
      const dots = assist ? sl.size : 0;
      const under = covered(this.st, sl.id); // a part underneath another is drawn in shadow
      if (sl.state === "filled") {
        const part = this.st.parts.find((q) => q.id === sl.partId)!;
        const done = this.doneAt !== null ? 0.5 + Math.sin((this.clock - this.doneAt) / 90) * 0.5 : 0;
        // a worn part looks like any other. Only the crank or taking it out tells.
        this.drawPart(g, sl.shape, x, y, this.size(part.size), sl.rot, mix(mix(mix(0xd9c27a, 0xfff3c8, glow), 0xfff3c8, done), 0x1f1a17, under ? 0.45 : 0), 0x1f1a17, dots);
      } else {
        // the empty socket shows the size of part it wants
        g.fillStyle(0x120f0d, 1);
        drawShape(g, sl.shape, x, y, s * 1.04, sl.rot, true, 0x1f1a17);
        const hot = dragSlot === sl.id || (this.keys && this.mode === "hold" && this.openSlots()[this.slotIndex]?.id === sl.id);
        g.lineStyle(hot ? 2.2 : 1.3, hot ? N.amber : N.bone, hot ? 1 : 0.45);
        drawShape(g, sl.shape, x, y, s * 1.04, sl.rot, false, 0);
        if (dots) this.drawDots(g, x, y + s + 6, dots, N.bone);
        if (sl.state === "broken") {
          const dragging = this.drag?.kind === "slot" && this.drag.id === sl.id && this.drag.moved;
          const bx = dragging ? this.drag!.x : x + Math.sin(time / 60) * 0.4, by = dragging ? this.drag!.y : y;
          g.fillStyle(N.ink, 1);
          drawShape(g, sl.shape, bx, by + 1.5, s * 1.02, sl.rot, true, N.ink);
          g.fillStyle(under ? mix(N.warn, 0x1f1a17, 0.45) : N.warn, 1);
          drawShape(g, sl.shape, bx, by, s * 0.95, sl.rot, true, 0x1f1a17);
          g.lineStyle(1.6, N.ink, 1);
          g.beginPath();
          g.moveTo(bx - 12, by - 9);
          g.lineTo(bx - 2, by - 1);
          g.lineTo(bx - 6, by + 4);
          g.lineTo(bx + 9, by + 12);
          g.strokePath();
        }
      }
      // where the crank stopped
      if (this.marks.has(sl.id)) {
        g.lineStyle(2, N.warn, 0.7 + Math.sin(time / 180) * 0.3);
        g.strokeCircle(x, y, s + 8);
      }
    }
    // the crank
    const c = this.crank;
    g.fillStyle(N.ink, 1);
    g.fillCircle(c.x, c.y + 1.5, 15);
    g.fillStyle(0x6b5a48, 1);
    g.fillCircle(c.x, c.y, 14);
    g.fillStyle(0x3a322b, 1);
    g.fillCircle(c.x, c.y, 4);
    const hx = c.x + Math.cos(this.crankAngle) * 10, hy = c.y + Math.sin(this.crankAngle) * 10;
    g.lineStyle(3, 0xd9c27a, 1);
    g.lineBetween(c.x, c.y, hx, hy);
    g.fillStyle(0xd9c27a, 1);
    g.fillCircle(hx, hy, 3.5);
    // the drive running through the slots
    if (this.run) {
      const u = (this.clock - this.run.t0) / this.HOP, i = Math.min(Math.floor(u), this.run.path.length - 2), f = Math.min(1, u - i);
      const a = this.run.path[i]!, z = this.run.path[i + 1] ?? a;
      g.lineStyle(2, N.amber, 0.9);
      for (let k = 1; k <= i; k++) g.lineBetween(this.run.path[k - 1]!.x, this.run.path[k - 1]!.y, this.run.path[k]!.x, this.run.path[k]!.y);
      const px = a.x + (z.x - a.x) * f, py = a.y + (z.y - a.y) * f;
      g.lineBetween(a.x, a.y, px, py);
      g.fillStyle(0xfff3c8, 1);
      g.fillCircle(px, py, 3);
    }
    // loose parts, the dragged or held one last so it sits on top
    const loose = trayParts(this.st);
    const topId = this.drag?.kind === "part" ? this.drag.id : this.held;
    loose.sort((a, z) => Number(a.id === topId) - Number(z.id === topId));
    for (const part of loose) {
      const q = this.pos.get(part.id)!;
      const lifted = part.id === topId;
      // lifted, a part is drawn at the size it will be in its slot, so a spare that is too small or too big shows
      const s = this.size(part.size) * (lifted ? 1 : 0.9);
      g.fillStyle(0x000000, 0.3);
      drawShape(g, part.shape, q.x + 2, q.y + (lifted ? 6 : 3), s, part.rot, true, 0x000000);
      this.drawPart(g, part.shape, q.x, q.y, s, part.rot, 0xcfc7b6, 0x2b2521, assist ? part.size : 0);
    }
    // the button cursor
    if (this.keys && this.mode === "pick" && !this.busy()) {
      const list = this.pickables();
      const cur = list[Math.min(this.pickIndex, list.length - 1)];
      if (cur) {
        const q = cur.kind === "part" ? this.pos.get(cur.id)! : cur.kind === "crank" ? this.crank : this.slotPos(cur.id);
        g.lineStyle(2, N.amber, 0.6 + Math.sin(time / 160) * 0.35);
        g.strokeCircle(q.x, q.y, cur.kind === "crank" ? 22 : 30);
      }
    }
    if (this.doneAt !== null) {
      const u = (this.clock - this.doneAt) / 900;
      g.lineStyle(3, N.amber, 1 - u);
      g.strokeRoundedRect(b.x - 4 - u * 10, b.y - 4 - u * 10, b.w + 8 + u * 20, b.h + 8 + u * 20, 8);
    }
  }

  private nearestOpenSlot(x: number, y: number): string | null {
    const snap = this.session.prefs.assist ? 46 : 30;
    let near: { id: string; d: number } | null = null;
    for (const sl of this.openSlots()) {
      const q = this.slotPos(sl.id), d = Math.hypot(x - q.x, y - q.y);
      if (d < snap && (!near || d < near.d)) near = { id: sl.id, d };
    }
    return near?.id ?? null;
  }

  close(): void {
    this.label.destroy();
  }
}

// ====================================================================== Tune
class TuneView implements View {
  private st: TuneState;
  private mine: ToneHandle;
  private theirs: ToneHandle;
  private dragging = false;
  private clock = 0;
  private doneAt: number | null = null;
  private lockFlash = -9999;
  private heldFor = 0;
  private readonly track = { x: 110, y: 276, w: 420 };
  private readonly wave = { x: 110, y: 78, w: 420, h: 116 };

  constructor(private def: TunePuzzle, private session: Session, private finish: (ok: boolean) => void, private label: Phaser.GameObjects.Text) {
    this.st = startTune(def);
    this.theirs = session.sound.tone(def.bands[0]!.target, 0.04, "sine");
    this.mine = session.sound.tone(this.st.freq, 0.05, "triangle");
    this.showLabel();
  }

  /** How forgiving the note window is. A fingertip is blunter than a mouse pointer, so touch gets half as much again. */
  private get widen(): number {
    return (this.session.prefs.assist ? 2 : 1) * (this.session.input.device === "touch" ? 1.5 : 1);
  }

  private showLabel(): void {
    const band = this.def.bands[this.st.band];
    this.label.setText(band?.labelKey ? this.session.t(band.labelKey) : "").setVisible(true);
  }

  nudgeBy(dir: number): void {
    if (this.doneAt !== null) return;
    nudge(this.st, this.def, dir * (this.session.input.fine ? 3 : 7));
  }

  private setFromX(x: number): void {
    setFreq(this.st, this.def, freqAt(this.def, (x - this.track.x) / this.track.w));
  }

  down(p: Pt): void {
    if (this.doneAt !== null) return;
    if (p.y > this.track.y - 30 && p.y < this.track.y + 30 && p.x > this.track.x - 24 && p.x < this.track.x + this.track.w + 24) {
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
    this.nudgeBy(dir > 0 ? -1 : 1);
  }

  handle(btn: Btn): void {
    if (btn === "cancel") this.finish(false);
    else if (btn === "left") this.nudgeBy(-1);
    else if (btn === "right") this.nudgeBy(1);
  }

  update(dt: number): void {
    this.clock += dt;
    const { session, def, st } = this;
    if (this.doneAt !== null) {
      if (this.clock - this.doneAt > 900) {
        this.doneAt = null;
        this.finish(true);
      }
      return;
    }
    // holding left or right slides the note after a short pause, so a single tap stays a small step
    const dir = (session.input.held("right") ? 1 : 0) - (session.input.held("left") ? 1 : 0);
    if (dir) {
      this.heldFor += dt;
      if (this.heldFor > 230) nudge(st, def, dir * (session.input.fine ? 50 : 420) * (dt / 1000));
    } else this.heldFor = 0;

    const ev = stepTune(st, def, dt, this.widen);
    if (ev === "locked") {
      session.sound.play("locked");
      this.lockFlash = this.clock;
      this.showLabel();
      this.theirs.set(def.bands[st.band]!.target);
    } else if (ev === "done") {
      session.sound.play("locked");
      session.sound.play("mended");
      this.lockFlash = this.clock;
      this.doneAt = this.clock;
      this.mine.set(def.bands[def.bands.length - 1]!.target);
      session.ui.puzzleStatus(session.t("ui.tune.locked"), "good");
      return;
    }
    this.mine.set(st.freq);
    const off = offBy(st, def);
    if (inTune(st, def, this.widen)) session.ui.puzzleStatus(session.t("ui.tune.close"), "good");
    else session.ui.puzzleStatus(session.t(off < 0 ? "ui.tune.flat" : "ui.tune.sharp"), "warn");
  }

  draw(g: G, time: number): void {
    const { def, st, wave, track } = this;
    backdrop(g, wave.x - 22, wave.y - 30, wave.w + 44, 262);
    const band = def.bands[Math.min(st.band, def.bands.length - 1)]!;
    const done = this.doneAt !== null;
    const target = band.target, mine = done ? target : st.freq;
    const tuned = done || inTune(st, def, this.widen);

    // one pip for each note to find
    def.bands.forEach((_, i) => {
      const px = wave.x + wave.w - 10 - (def.bands.length - 1 - i) * 16, py = wave.y - 14;
      g.fillStyle(N.ink, 1);
      g.fillCircle(px, py, 6);
      g.fillStyle(st.locked[i] ? N.teal : i === st.band ? 0x5a4e43 : 0x2b2521, 1);
      g.fillCircle(px, py, 4.5);
    });

    // the two waves
    g.fillStyle(0x1a1613, 1);
    g.fillRoundedRect(wave.x, wave.y, wave.w, wave.h, 6);
    const mid = wave.y + wave.h / 2, amp = wave.h * 0.3, phase = time * 0.0042;
    const line = (freq: number, colour: number, width: number, alpha: number) => {
      g.lineStyle(width, colour, alpha);
      g.beginPath();
      const cycles = freq / 62;
      for (let i = 0; i <= 140; i++) {
        const u = i / 140;
        const y = mid - Math.sin(u * cycles * Math.PI * 2 + phase) * amp;
        if (i === 0) g.moveTo(wave.x + 6, y);
        else g.lineTo(wave.x + 6 + u * (wave.w - 12), y);
      }
      g.strokePath();
    };
    line(target, N.teal, 2.2, 0.9);
    line(mine, tuned ? N.bone : N.amber, tuned ? 2.6 : 2, tuned ? 0.95 : 0.9);

    // the ring wobbles faster the further off you are, and goes still when the notes agree
    const beat = Math.min(13, Math.abs(mine - target) * 0.5);
    const rx = 320, ry = wave.y + wave.h + 34;
    const wob = tuned ? 0 : Math.sin(this.clock * 0.001 * beat * Math.PI * 2) * 5;
    g.lineStyle(3, tuned ? N.teal : N.amber, 1);
    g.strokeCircle(rx, ry, 14 + wob);
    if (tuned && !done) {
      const u = Math.min(1, st.heldMs / def.holdMs);
      g.lineStyle(4, N.bone, 1);
      g.beginPath();
      g.arc(rx, ry, 20, -Math.PI / 2, -Math.PI / 2 + u * Math.PI * 2);
      g.strokePath();
    }
    const fl = Math.max(0, 1 - (this.clock - this.lockFlash) / 700);
    if (fl > 0) {
      g.lineStyle(3, N.teal, fl);
      g.strokeCircle(rx, ry, 22 + (1 - fl) * 46);
    }

    // the slider
    g.fillStyle(N.ink, 1);
    g.fillRoundedRect(track.x - 4, track.y - 5, track.w + 8, 10, 5);
    g.fillStyle(0x4a4037, 1);
    g.fillRoundedRect(track.x, track.y - 2, track.w, 4, 2);
    g.fillStyle(0x5a4e43, 1);
    for (let i = 0; i <= 12; i++) g.fillRect(track.x + (i / 12) * track.w - 0.5, track.y + 8, 1, i % 6 === 0 ? 7 : 4);
    const hx = track.x + posOf(def, mine) * track.w;
    g.fillStyle(N.ink, 1);
    g.fillCircle(hx, track.y, 12);
    g.fillStyle(tuned ? N.teal : N.amber, 1);
    g.fillCircle(hx, track.y, 10);
    g.fillStyle(N.ink, 1);
    g.fillRect(hx - 1, track.y - 5, 2, 10);
  }

  close(): void {
    this.mine.stop();
    this.theirs.stop();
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

  /** For the automated playthroughs: how the work stands. */
  get progress() {
    const { st, def } = this;
    return { stage: st.stage, presses: st.presses, level: st.level, heat: st.heat, colour: st.colour, runny: st.runny, scorched: st.scorched,
      crush: crushWindow(def, this.assist), pour: pourBand(def, this.assist), window: heatWindow(def, this.assist) };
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
    else if (st.stage === "heat") this.react(takeOff(st, this.def, this.assist));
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
      this.react(warm(st, def, dt, this.assist));
      this.bubbles.set(70 + st.heat * 30, 0.008 + st.heat * 0.008);
    }
    const [lo, hi] = heatWindow(def, this.assist);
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
    const [hlo, hhi] = heatWindow(def, this.assist);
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
        this.view = new MendView(def, session, finish, this);
        session.ui.puzzleChrome({ title: session.t(def.titleKey), help: session.t(touch ? "ui.mend.help.pointer" : "ui.mend.help.keys"), onLeave: () => finish(false) });
      } else if (def.type === "tune") {
        const v = new TuneView(def, session, finish, this.label);
        this.view = v;
        session.ui.puzzleChrome({ title: session.t(def.titleKey), help: session.t(touch ? "ui.tune.help.pointer" : "ui.tune.help.keys"), onLeave: () => finish(false), nudge: (dir) => v.nudgeBy(dir) });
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
