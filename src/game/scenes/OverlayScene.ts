// The hands on interactions, drawn over the world: Mend and Tune.
// The rules of each live in src/core/puzzles. This file is only the hands and the eyes.
import Phaser from "phaser";
import type { MendPuzzle, TunePuzzle } from "../../core/schema";
import { clearSlot, mendDone, rotatePart, startMend, tryPlace, type MendState } from "../../core/puzzles/mend";
import { freqAt, inTune, nudge, offBy, posOf, setFreq, startTune, stepTune, type TuneState } from "../../core/puzzles/tune";
import { logEvent } from "../../core/state";
import type { ToneHandle } from "../audio";
import type { Btn } from "../input";
import { N } from "../palette";
import type { PuzzleRunner, Session } from "../session";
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
class MendView implements View {
  private st: MendState;
  private pos = new Map<string, { x: number; y: number; hx: number; hy: number }>();
  private drag: { kind: "part" | "broken"; id: string; sx: number; sy: number; t0: number; moved: boolean; x: number; y: number } | null = null;
  private keys = false; // true while the player is using buttons instead of a pointer
  private mode: "pick" | "hold" = "pick";
  private pickIndex = 0;
  private slotIndex = 0;
  private held: string | null = null;
  private lastTouched: string | null = null;
  private doneAt: number | null = null;
  private clock = 0;
  private flash = new Map<string, number>();
  private readonly board = { x: 130, y: 62, w: 380, h: 150 };
  private readonly trayY = 258;
  private readonly S = 21;

  constructor(private def: MendPuzzle, private session: Session, private finish: (ok: boolean) => void) {
    this.st = startMend(def);
    this.layoutTray();
  }

  private slotPos(id: string): Pt {
    const sl = this.def.slots.find((s) => s.id === id)!;
    return { x: this.board.x + sl.x * this.board.w, y: this.board.y + sl.y * this.board.h };
  }

  private layoutTray(): void {
    const loose = this.st.parts.filter((p) => !p.placed);
    loose.forEach((p, i) => {
      const hx = 320 + (i - (loose.length - 1) / 2) * 76, hy = this.trayY;
      const cur = this.pos.get(p.id);
      if (cur) {
        cur.hx = hx;
        cur.hy = hy;
      } else this.pos.set(p.id, { x: hx, y: hy, hx, hy });
    });
  }

  private pickables(): { kind: "part" | "broken"; id: string }[] {
    return [
      ...this.st.slots.filter((s) => s.state === "broken").map((s) => ({ kind: "broken" as const, id: s.id })),
      ...this.st.parts.filter((p) => !p.placed).map((p) => ({ kind: "part" as const, id: p.id })),
    ];
  }

  private openSlots() {
    return this.st.slots.filter((s) => s.state !== "filled");
  }

  private say(key: string, tone: "plain" | "good" | "warn" = "plain"): void {
    this.session.ui.puzzleStatus(key ? this.session.t(key) : "", tone);
  }

  private place(partId: string, slotId: string): boolean {
    const result = tryPlace(this.st, partId, slotId, this.session.prefs.assist);
    if (result === "ok") {
      this.session.sound.play("snap");
      this.flash.set(slotId, this.clock);
      this.say("");
      this.layoutTray();
      if (mendDone(this.st)) {
        this.doneAt = this.clock;
        this.session.sound.play("mended");
        this.say("ui.mend.done", "good");
      }
      return true;
    }
    this.session.sound.play("wrong");
    if (result === "wrong_shape") this.say("ui.mend.wrong_shape", "warn");
    else if (result === "wrong_way") this.say("ui.mend.wrong_way", "warn");
    else if (result === "jammed") this.say("ui.mend.jammed", "warn");
    return false;
  }

  private pull(slotId: string): void {
    if (clearSlot(this.st, slotId)) {
      this.session.sound.play("pull");
      this.say("ui.mend.pulled");
    }
  }

  private turn(partId: string): void {
    rotatePart(this.st, partId);
    this.session.sound.play("turn");
    this.lastTouched = partId;
  }

  // ---- pointer
  down(p: Pt): void {
    if (this.doneAt !== null) return;
    this.keys = false;
    this.mode = "pick";
    this.held = null;
    let best: { kind: "part" | "broken"; id: string; d: number } | null = null;
    for (const sl of this.st.slots) {
      if (sl.state !== "broken") continue;
      const q = this.slotPos(sl.id), d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < 27 && (!best || d < best.d)) best = { kind: "broken", id: sl.id, d };
    }
    for (const part of this.st.parts) {
      if (part.placed) continue;
      const q = this.pos.get(part.id)!, d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d < 30 && (!best || d < best.d)) best = { kind: "part", id: part.id, d };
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
    if (d.kind === "broken") {
      const q = this.slotPos(d.id);
      if (Math.hypot(p.x - q.x, p.y - q.y) > 30 || !d.moved) this.pull(d.id);
      return;
    }
    if (!d.moved && this.clock - d.t0 < 320) {
      this.turn(d.id); // a tap turns the part
      return;
    }
    const snap = this.session.prefs.assist ? 46 : 30;
    let near: { id: string; d: number } | null = null;
    for (const sl of this.openSlots()) {
      const q = this.slotPos(sl.id), dist = Math.hypot(p.x - q.x, p.y - q.y);
      if (dist < snap && (!near || dist < near.d)) near = { id: sl.id, d: dist };
    }
    if (near) this.place(d.id, near.id);
  }

  wheel(): void {
    const id = this.drag?.kind === "part" ? this.drag.id : this.lastTouched;
    if (id && !this.st.parts.find((p) => p.id === id)?.placed) this.turn(id);
  }

  // ---- buttons
  handle(btn: Btn): void {
    if (this.doneAt !== null) return;
    this.keys = true;
    const step = btn === "left" || btn === "up" ? -1 : btn === "right" || btn === "down" ? 1 : 0;
    if (this.mode === "pick") {
      const list = this.pickables();
      if (!list.length) return;
      this.pickIndex = Math.min(this.pickIndex, list.length - 1);
      const cur = list[this.pickIndex]!;
      if (step) {
        this.pickIndex = (this.pickIndex + step + list.length) % list.length;
        this.session.sound.play("tick");
      } else if (btn === "use") {
        if (cur.kind === "broken") this.pull(cur.id);
        else {
          this.mode = "hold";
          this.held = cur.id;
          this.slotIndex = Math.max(0, this.openSlots().findIndex((s) => s.shape === this.st.parts.find((p) => p.id === cur.id)!.shape && s.state === "empty"));
          this.session.sound.play("tick");
        }
      } else if ((btn === "rotate" || btn === "look") && cur.kind === "part") this.turn(cur.id);
      else if (btn === "cancel") this.finish(false);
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
    for (const part of this.st.parts) {
      if (part.placed) continue;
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
    if (this.doneAt !== null && this.clock - this.doneAt > 850) {
      this.doneAt = null;
      this.finish(true);
    }
  }

  draw(g: G, time: number): void {
    const b = this.board, S = this.S;
    backdrop(g, b.x - 20, b.y - 16, b.w + 40, 258);
    // the workings: a plate with rivets
    g.fillStyle(0x1f1a17, 1);
    g.fillRoundedRect(b.x, b.y, b.w, b.h, 6);
    g.fillStyle(0x3a322b, 1);
    for (const [rx, ry] of [[8, 8], [b.w - 8, 8], [8, b.h - 8], [b.w - 8, b.h - 8]] as [number, number][]) g.fillCircle(b.x + rx, b.y + ry, 2.5);
    g.lineStyle(1, 0x3a322b, 1);
    for (let i = 1; i < this.st.slots.length; i++) {
      const a = this.slotPos(this.st.slots[i - 1]!.id), c = this.slotPos(this.st.slots[i]!.id);
      g.lineBetween(a.x, a.y, c.x, c.y);
    }
    // tray
    g.fillStyle(0x231e1a, 1);
    g.fillRoundedRect(b.x, this.trayY - 34, b.w, 68, 6);

    const dragSlot = this.drag?.kind === "part" && this.drag.moved ? this.nearestOpenSlot(this.drag.x, this.drag.y) : null;
    for (const sl of this.st.slots) {
      const p = this.slotPos(sl.id);
      const flash = this.flash.get(sl.id);
      const glow = flash !== undefined ? Math.max(0, 1 - (this.clock - flash) / 500) : 0;
      if (sl.state === "filled") {
        g.fillStyle(N.ink, 1);
        drawShape(g, sl.shape, p.x, p.y + 1.5, S * 1.07, sl.rot, true, N.ink);
        g.fillStyle(mix(0xd9c27a, 0xfff3c8, glow), 1);
        drawShape(g, sl.shape, p.x, p.y, S, sl.rot, true, 0x1f1a17);
      } else {
        g.fillStyle(0x120f0d, 1);
        drawShape(g, sl.shape, p.x, p.y, S * 1.04, sl.rot, true, 0x1f1a17);
        const hot = dragSlot === sl.id || (this.keys && this.mode === "hold" && this.openSlots()[this.slotIndex]?.id === sl.id);
        g.lineStyle(hot ? 2.2 : 1.3, hot ? N.amber : N.bone, hot ? 1 : 0.45);
        drawShape(g, sl.shape, p.x, p.y, S * 1.04, sl.rot, false, 0);
        if (sl.state === "broken") {
          const dragging = this.drag?.kind === "broken" && this.drag.id === sl.id && this.drag.moved;
          const bx = dragging ? this.drag!.x : p.x + Math.sin(time / 60) * 0.4, by = dragging ? this.drag!.y : p.y;
          g.fillStyle(N.ink, 1);
          drawShape(g, sl.shape, bx, by + 1.5, S * 1.02, sl.rot, true, N.ink);
          g.fillStyle(N.warn, 1);
          drawShape(g, sl.shape, bx, by, S * 0.95, sl.rot, true, 0x1f1a17);
          g.lineStyle(1.6, N.ink, 1);
          g.beginPath();
          g.moveTo(bx - 12, by - 9);
          g.lineTo(bx - 2, by - 1);
          g.lineTo(bx - 6, by + 4);
          g.lineTo(bx + 9, by + 12);
          g.strokePath();
        }
      }
    }
    // loose parts, the dragged or held one last so it sits on top
    const loose = this.st.parts.filter((p) => !p.placed);
    const topId = this.drag?.kind === "part" ? this.drag.id : this.held;
    loose.sort((a, c) => Number(a.id === topId) - Number(c.id === topId));
    for (const part of loose) {
      const q = this.pos.get(part.id)!;
      const lifted = part.id === topId;
      const s = lifted ? S * 1.1 : S * 0.86;
      g.fillStyle(0x000000, 0.3);
      drawShape(g, part.shape, q.x + 2, q.y + (lifted ? 6 : 3), s, part.rot, true, 0x000000);
      g.fillStyle(N.ink, 1);
      drawShape(g, part.shape, q.x, q.y, s * 1.09, part.rot, true, N.ink);
      g.fillStyle(0xcfc7b6, 1);
      drawShape(g, part.shape, q.x, q.y, s, part.rot, true, 0x2b2521);
    }
    // the button cursor
    if (this.keys && this.mode === "pick" && this.doneAt === null) {
      const cur = this.pickables()[Math.min(this.pickIndex, this.pickables().length - 1)];
      if (cur) {
        const q = cur.kind === "part" ? this.pos.get(cur.id)! : this.slotPos(cur.id);
        g.lineStyle(2, N.amber, 0.6 + Math.sin(time / 160) * 0.35);
        g.strokeCircle(q.x, q.y, 30);
      }
    }
    if (this.doneAt !== null) {
      const u = (this.clock - this.doneAt) / 850;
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

  close(): void {}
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
      } else {
        const v = new TuneView(def, session, finish, this.label);
        this.view = v;
        session.ui.puzzleChrome({ title: session.t(def.titleKey), help: session.t(touch ? "ui.tune.help.pointer" : "ui.tune.help.keys"), onLeave: () => finish(false), nudge: (dir) => v.nudgeBy(dir) });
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
