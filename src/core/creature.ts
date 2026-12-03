// A creature that can fight: the Thornback of the Hollow. Real time, readable, and never a matter of hitting harder.
//
// How it fights (D59):
//  - It roams near its burrow. Come close and it warns: head down, a line on the ground shows where it will charge.
//    Then it charges along that line. Step out of the line and it thunders past.
//  - A charge that ends in a wall only shakes it. It is open to you only when your Arts make it so:
//      Resonance: hum its own note (once you have heard it) and it is dazed.
//      Botany: a thorn hedge in its path catches it and holds it.
//  - While it is open, a flare of the lantern drives it back. Three flares and it flees the Hollow for good.
//  - Or, once you have seen what is wrong with it, treat it while it is open. Then it has no reason to fight.
// Losing costs nothing: you come to at the Waylodge, with everything you had.
import { TILE } from "./state";

export type BeastState = "roam" | "warn" | "charge" | "shake" | "stuck" | "dazed" | "recoil" | "fled" | "calm";

export interface Beast {
  state: BeastState;
  t: number; // ms in this state
  x: number; // pixels
  y: number;
  homeX: number;
  homeY: number;
  dirX: number; // the charge line, a unit vector
  dirY: number;
  hits: number; // flares landed
  roamTo: { x: number; y: number } | null;
  cooldown: number; // ms before it will warn again
}

export const BEAST = {
  notice: 150, // px: how close before it warns
  warnMs: 950, // the telegraph: long enough to read and step aside
  speed: 250, // px per second while charging
  chargeMs: 1500, // the longest a charge lasts
  shakeMs: 700, // after hitting a wall: not open, just cross
  stuckMs: 4200, // caught in a thorn hedge: open
  dazedMs: 3200, // hummed at with its own note: open
  recoilMs: 900, // after a flare: it backs off
  cooldownMs: 1300,
  reach: 74, // px: how close the player must be to flare, hum or treat
  hurt: 20, // px: a charge this close hits the player
  roamSpeed: 40,
  flaresToWin: 3,
} as const;

export type BeastEvent = "warn" | "charge" | "hit" | "shake" | "stuck" | "dazed" | "flared" | "fled" | "calmed" | null;

export function newBeast(at: [number, number]): Beast {
  const x = (at[0] + 0.5) * TILE, y = (at[1] + 0.5) * TILE;
  return { state: "roam", t: 0, x, y, homeX: x, homeY: y, dirX: 0, dirY: 1, hits: 0, roamTo: null, cooldown: 600 };
}

/** Is it open to a flare or a treatment right now. */
export function beastOpen(b: Beast): boolean {
  return b.state === "stuck" || b.state === "dazed";
}

export interface BeastWorld {
  player: { x: number; y: number };
  /** What stands at a point: a wall or anything solid, a thorn hedge, or nothing. */
  at(x: number, y: number): "solid" | "thorn" | null;
  rnd(): number;
}

function to(b: Beast, s: BeastState): void {
  b.state = s;
  b.t = 0;
}

/** Advance the creature by one frame. Returns what happened, for the sound and the words. */
export function stepBeast(b: Beast, w: BeastWorld, dt: number): BeastEvent {
  if (b.state === "fled" || b.state === "calm") return null;
  b.t += dt;
  const px = w.player.x - b.x, py = w.player.y - b.y, dist = Math.hypot(px, py);
  switch (b.state) {
    case "roam": {
      b.cooldown = Math.max(0, b.cooldown - dt);
      if (b.cooldown === 0 && dist < BEAST.notice) {
        // the charge line is fixed now: this is what the player reads and steps out of
        b.dirX = px / (dist || 1);
        b.dirY = py / (dist || 1);
        to(b, "warn");
        return "warn";
      }
      if (!b.roamTo || Math.hypot(b.roamTo.x - b.x, b.roamTo.y - b.y) < 4 || b.t > 3000) {
        const a = w.rnd() * Math.PI * 2, r = w.rnd() * 40;
        b.roamTo = { x: b.homeX + Math.cos(a) * r, y: b.homeY + Math.sin(a) * r };
        b.t = 0;
      }
      const rx = b.roamTo.x - b.x, ry = b.roamTo.y - b.y, rd = Math.hypot(rx, ry) || 1;
      const step = Math.min(rd, (BEAST.roamSpeed * dt) / 1000);
      if (!w.at(b.x + (rx / rd) * step, b.y + (ry / rd) * step)) {
        b.x += (rx / rd) * step;
        b.y += (ry / rd) * step;
      } else b.roamTo = null;
      return null;
    }
    case "warn":
      if (b.t >= BEAST.warnMs) {
        to(b, "charge");
        return "charge";
      }
      return null;
    case "charge": {
      const step = (BEAST.speed * dt) / 1000;
      const nx = b.x + b.dirX * step, ny = b.y + b.dirY * step;
      const hit = w.at(nx + b.dirX * 10, ny + b.dirY * 10);
      if (hit === "thorn") {
        to(b, "stuck");
        return "stuck";
      }
      if (hit === "solid") {
        to(b, "shake");
        return "shake";
      }
      b.x = nx;
      b.y = ny;
      if (Math.hypot(w.player.x - b.x, w.player.y - b.y) < BEAST.hurt) {
        to(b, "shake");
        b.cooldown = BEAST.cooldownMs;
        return "hit";
      }
      if (b.t >= BEAST.chargeMs) {
        to(b, "shake");
        return "shake";
      }
      return null;
    }
    case "shake":
      if (b.t >= BEAST.shakeMs) {
        b.cooldown = BEAST.cooldownMs;
        to(b, "roam");
      }
      return null;
    case "stuck":
    case "dazed":
      if (b.t >= (b.state === "stuck" ? BEAST.stuckMs : BEAST.dazedMs)) {
        b.cooldown = BEAST.cooldownMs;
        to(b, "roam");
      }
      return null;
    case "recoil": {
      // backs away from the player, toward home
      const hx = b.homeX - b.x, hy = b.homeY - b.y, hd = Math.hypot(hx, hy) || 1;
      const step = Math.min(hd, (BEAST.roamSpeed * 2 * dt) / 1000);
      if (!w.at(b.x + (hx / hd) * step, b.y + (hy / hd) * step)) {
        b.x += (hx / hd) * step;
        b.y += (hy / hd) * step;
      }
      if (b.t >= BEAST.recoilMs) {
        b.cooldown = BEAST.cooldownMs;
        to(b, "roam");
      }
      return null;
    }
  }
  return null;
}

/** Hum its own note at it. Only works when the player has heard its note and is close, and only before it is open. */
export function humAt(b: Beast, player: { x: number; y: number }): BeastEvent {
  if (b.state !== "roam" && b.state !== "warn" && b.state !== "shake") return null;
  if (Math.hypot(player.x - b.x, player.y - b.y) > BEAST.reach * 1.6) return null;
  to(b, "dazed");
  return "dazed";
}

/** A flare of the lantern. Lands only while it is open. */
export function flare(b: Beast, player: { x: number; y: number }): BeastEvent {
  if (!beastOpen(b) || Math.hypot(player.x - b.x, player.y - b.y) > BEAST.reach) return null;
  b.hits += 1;
  if (b.hits >= BEAST.flaresToWin) {
    to(b, "fled");
    return "fled";
  }
  to(b, "recoil");
  return "flared";
}

/** Treat what is wrong with it. Only while it is open and close. */
export function treat(b: Beast, player: { x: number; y: number }): BeastEvent {
  if (!beastOpen(b) || Math.hypot(player.x - b.x, player.y - b.y) > BEAST.reach) return null;
  to(b, "calm");
  return "calmed";
}
