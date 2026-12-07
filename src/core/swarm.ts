// Wickmoths: a swarm that fights for the light (D74). Real time, readable, and never a matter of hitting harder.
//
// How it fights:
//  - Pale moths circle their nest. Come close and one at a time they pick you out: a moth hangs still and brightens
//    (the tell), then darts straight at your lantern. Step aside and it sails past.
//  - A dart that lands dims your light: you lose a heart, as with the Thornback. Lose them all and you come to
//    at the Waylodge with everything you had.
//  - A moth is open to you only when your Arts make it so:
//      Resonance: hum and every moth near you reels, dizzy.
//      Apothecary: light a smudge bundle and every moth that flies into the smoke reels, dizzy.
//  - A flare of the lantern while a moth is dizzy sends it off for good. Clear them all and the cellar is yours.
import { TILE } from "./state";

export type MothState = "circle" | "aim" | "dart" | "dizzy" | "gone";

export interface Moth {
  state: MothState;
  t: number; // ms in this state
  x: number;
  y: number;
  a: number; // angle round the nest, while circling
  r: number; // how far from the nest it circles
  dirX: number; // the dart line, a unit vector
  dirY: number;
}

export interface Smoke {
  x: number;
  y: number;
  ms: number; // how long it still hangs
}

export interface Swarm {
  moths: Moth[];
  nestX: number;
  nestY: number;
  smoke: Smoke | null;
  cooldown: number; // ms before another moth picks you out
}

export const SWARM = {
  notice: 150, // px: how close before they start picking you out
  orbitSpeed: 1.6, // radians per second round the nest
  aimMs: 750, // the tell: long enough to read and step aside
  dartSpeed: 230, // px per second
  dartMs: 900, // the longest a dart lasts
  sting: 13, // px: a dart this close lands
  dizzyMs: 3600, // reeling: open to a flare
  humReach: 96, // px: a hum reaches every moth this close
  flareReach: 78, // px: a flare reaches every dizzy moth this close
  smokeR: 46, // px: the cloud's size
  smokeThrow: 150, // px: how far a lit bundle is tossed toward the nest: from a safe distance it lands among them
  smokeMs: 9000,
  cooldownMs: 1100, // between one moth's dart and the next one picking you out
} as const;

export type SwarmEvent = "aim" | "dart" | "sting" | "dizzy" | "gone" | "cleared" | null;

export function newSwarm(at: [number, number], count: number): Swarm {
  const nestX = (at[0] + 0.5) * TILE, nestY = (at[1] + 0.5) * TILE;
  const moths: Moth[] = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2, r = 18 + (i % 3) * 9;
    return { state: "circle", t: 0, x: nestX + Math.cos(a) * r, y: nestY + Math.sin(a) * r, a, r, dirX: 0, dirY: 1 };
  });
  return { moths, nestX, nestY, smoke: null, cooldown: 800 };
}

export const left = (sw: Swarm) => sw.moths.filter((m) => m.state !== "gone").length;
export const cleared = (sw: Swarm) => left(sw) === 0;

function to(m: Moth, s: MothState): void {
  m.state = s;
  m.t = 0;
}

const inSmoke = (sw: Swarm, x: number, y: number) => !!sw.smoke && Math.hypot(x - sw.smoke.x, y - sw.smoke.y) < SWARM.smokeR;

/** Advance the swarm by one frame. Returns the most telling thing that happened, for the sound and the hearts. */
export function stepSwarm(sw: Swarm, player: { x: number; y: number }, dt: number): SwarmEvent {
  if (cleared(sw)) return null;
  let ev: SwarmEvent = null;
  const note = (e: SwarmEvent) => {
    const rank: SwarmEvent[] = [null, "aim", "dart", "dizzy", "sting"];
    if (rank.indexOf(e) > rank.indexOf(ev)) ev = e;
  };
  if (sw.smoke) {
    sw.smoke.ms -= dt;
    if (sw.smoke.ms <= 0) sw.smoke = null;
  }
  sw.cooldown = Math.max(0, sw.cooldown - dt);
  const near = Math.hypot(player.x - sw.nestX, player.y - sw.nestY) < SWARM.notice;
  const busy = sw.moths.some((m) => m.state === "aim" || m.state === "dart");
  for (const m of sw.moths) {
    if (m.state === "gone") continue;
    m.t += dt;
    // smoke sends any moth that flies into it reeling
    if (m.state !== "dizzy" && inSmoke(sw, m.x, m.y)) {
      to(m, "dizzy");
      note("dizzy");
      continue;
    }
    switch (m.state) {
      case "circle": {
        m.a += (SWARM.orbitSpeed * dt) / 1000;
        const tx = sw.nestX + Math.cos(m.a) * m.r, ty = sw.nestY + Math.sin(m.a) * m.r * 0.7;
        m.x += (tx - m.x) * Math.min(1, dt / 120);
        m.y += (ty - m.y) * Math.min(1, dt / 120);
        break;
      }
      case "aim":
        if (m.t >= SWARM.aimMs) {
          // the line is fixed when the tell ends: this is what the player steps out of
          const dx = player.x - m.x, dy = player.y - 10 - m.y, d = Math.hypot(dx, dy) || 1;
          m.dirX = dx / d;
          m.dirY = dy / d;
          to(m, "dart");
          note("dart");
        }
        break;
      case "dart": {
        const step = (SWARM.dartSpeed * dt) / 1000;
        m.x += m.dirX * step;
        m.y += m.dirY * step;
        if (Math.hypot(player.x - m.x, player.y - 10 - m.y) < SWARM.sting) {
          to(m, "circle");
          sw.cooldown = SWARM.cooldownMs;
          note("sting");
        } else if (m.t >= SWARM.dartMs) {
          to(m, "circle");
          sw.cooldown = SWARM.cooldownMs;
        }
        break;
      }
      case "dizzy": {
        // it flutters slowly back toward the nest
        m.x += (sw.nestX - m.x) * Math.min(1, dt / 2400);
        m.y += (sw.nestY - m.y) * Math.min(1, dt / 2400);
        if (m.t >= SWARM.dizzyMs) to(m, "circle");
        break;
      }
    }
  }
  // one moth at a time picks you out, and never while you stand in the smoke
  if (near && !busy && sw.cooldown === 0 && !inSmoke(sw, player.x, player.y)) {
    const pick = sw.moths.filter((m) => m.state === "circle").sort((p, q) => Math.hypot(p.x - player.x, p.y - player.y) - Math.hypot(q.x - player.x, q.y - player.y))[0];
    if (pick) {
      to(pick, "aim");
      note("aim");
    }
  }
  return ev;
}

/** Hum: every moth near enough reels. Returns how many. */
export function humSwarm(sw: Swarm, player: { x: number; y: number }): number {
  let n = 0;
  for (const m of sw.moths)
    if (m.state !== "gone" && m.state !== "dizzy" && Math.hypot(m.x - player.x, m.y - player.y) < SWARM.humReach) {
      to(m, "dizzy");
      n += 1;
    }
  return n;
}

/** Light a smudge bundle and toss it toward the nest: the cloud lands between you and them, where they fly. */
export function smokeSwarm(sw: Swarm, player: { x: number; y: number }): void {
  const dx = sw.nestX - player.x, dy = sw.nestY - player.y, d = Math.hypot(dx, dy) || 1;
  const throwTo = Math.min(SWARM.smokeThrow, d);
  sw.smoke = { x: player.x + (dx / d) * throwTo, y: player.y + (dy / d) * throwTo, ms: SWARM.smokeMs };
}

/** A flare of the lantern: every dizzy moth near enough leaves for good. */
export function flareSwarm(sw: Swarm, player: { x: number; y: number }): SwarmEvent {
  let n = 0;
  for (const m of sw.moths)
    if (m.state === "dizzy" && Math.hypot(m.x - player.x, m.y - player.y) < SWARM.flareReach) {
      to(m, "gone");
      n += 1;
    }
  if (!n) return null;
  return cleared(sw) ? "cleared" : "gone";
}

/** Is any moth open to a flare from here. */
export function flareable(sw: Swarm, player: { x: number; y: number }): boolean {
  return sw.moths.some((m) => m.state === "dizzy" && Math.hypot(m.x - player.x, m.y - player.y) < SWARM.flareReach);
}
