// Wickmoths: a swarm that fights for the light (D74, rebuilt in D77). Real time, readable, never a matter of hitting harder.
//
// How it fights:
//  - The moths come in waves. Pale moths circle their nest; come close and they pick you out. A moth hangs still and
//    brightens (the tell, with a red line), then darts straight at your lantern. Step aside and it sails past.
//    Later waves send two at once, and dart faster.
//  - A dart that lands costs a heart. Lose them all and you come to at the Waylodge with everything you had.
//  - Each move has one job (D78):
//      Hum (Resonance, costs mana): every moth inside the hum's circle reels, dizzy. The circle is small and shown,
//        so where you stand matters.
//      Smudge (Apothecary, costs mana): smoke wraps round where you stand. No moth will cross it: a dart that
//        reaches it fizzles. A shield, not a way to win.
//      Flare (the lantern, costs a spark): every dizzy moth near enough leaves for good.
//      Salve: a heart back.
//  - Mana refills slowly during the fight; how much you hold grows with your Art levels.
//  - Five waves. The last brings the Wick Mother: bigger, four flares to send off, and each time she is struck
//    she calls two of her brood.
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
  hp: number; // flares it takes: 1, or 2 for the Wick Mother
  big: boolean;
}

export interface Smoke {
  x: number;
  y: number;
  ms: number; // how long it still hangs
}

export interface WaveDef {
  count: number;
  darters: number; // how many can be on the attack at once
  mother?: boolean; // the Wick Mother comes with this wave
}

/** Mana for fight moves (D78). How much you hold grows with your Art levels. */
export const MANA = { hum: 4, smudge: 3, regenMs: 2000, base: 6, perLevel: 2 } as const; // tuned in D79: no more spamming
/** Most mana a player can hold, from the levels of the Arts they know. */
export function manaMax(levels: number[]): number {
  return MANA.base + MANA.perLevel * levels.reduce((n, l) => n + Math.max(0, l - 1), 0);
}

export interface Swarm {
  moths: Moth[];
  nestX: number;
  nestY: number;
  smoke: Smoke | null;
  cooldown: number; // ms before another moth picks you out
  waves: WaveDef[];
  wave: number; // index of the wave on now
  between: number; // ms until the next wave arrives, while > 0
  humCool: number; // ms until the hum is ready again
}

export const SWARM = {
  notice: 160, // px: how close before they start picking you out
  orbitSpeed: 1.6, // radians per second round the nest
  aimMs: 750, // the tell, first wave: long enough to read and step aside
  aimFloor: 560, // the tell never gets shorter than this
  dartSpeed: 230, // px per second, first wave
  dartSpeedStep: 25, // each later wave darts this much faster
  dartMs: 900, // the longest a dart lasts
  sting: 13, // px: a dart this close lands
  dizzyMs: 1800, // reeling: open to a flare, briefly (D79)
  humReach: 46, // px: the hum's circle: only moths inside it reel (shown round the player); small, so you must get in among them (D79)
  humCoolMs: 1800, // a breath between hums (D79)
  flareReach: 54, // px: a flare reaches every dizzy moth this close: close in, where it is dangerous (D79)
  smokeR: 42, // px: the shield of smoke round where you stood
  smokeMs: 5000,
  cooldownMs: 900, // between one wave of darts and the next moth picking you out
  betweenMs: 2600, // a breath between waves
} as const;

export type SwarmEvent = "aim" | "dart" | "sting" | "fizzle" | "dizzy" | "gone" | "hit" | "wave" | "cleared" | null;

/** The default fight: three waves, the last with the Wick Mother. */
export const DEFAULT_WAVES: WaveDef[] = [
  { count: 5, darters: 1 },
  { count: 7, darters: 2 },
  { count: 8, darters: 3 },
  { count: 9, darters: 3 },
  { count: 5, darters: 3, mother: true },
];

function spawn(sw: Swarm, w: WaveDef): void {
  const n = w.count + (w.mother ? 1 : 0);
  sw.moths = Array.from({ length: n }, (_, i) => {
    const big = !!w.mother && i === n - 1;
    const a = (i / n) * Math.PI * 2, r = big ? 10 : 18 + (i % 3) * 10;
    return { state: "circle", t: 0, x: sw.nestX + Math.cos(a) * r, y: sw.nestY + Math.sin(a) * r, a, r, dirX: 0, dirY: 1, hp: big ? 4 : 1, big };
  });
  sw.cooldown = 1000;
}

export function newSwarm(at: [number, number], waves: WaveDef[] = DEFAULT_WAVES): Swarm {
  const sw: Swarm = { moths: [], nestX: (at[0] + 0.5) * TILE, nestY: (at[1] + 0.5) * TILE, smoke: null, cooldown: 0, waves, wave: 0, between: 0, humCool: 0 };
  spawn(sw, waves[0]!);
  return sw;
}

export const left = (sw: Swarm) => sw.moths.filter((m) => m.state !== "gone").length;
/** Every wave done. */
export const cleared = (sw: Swarm) => sw.wave >= sw.waves.length - 1 && left(sw) === 0 && sw.between <= 0;
/** How many moths are still to come, this wave and the ones after. */
export const toCome = (sw: Swarm) => left(sw) + sw.waves.slice(sw.wave + 1).reduce((n, w) => n + w.count + (w.mother ? 1 : 0), 0);

function to(m: Moth, s: MothState): void {
  m.state = s;
  m.t = 0;
}

const inSmoke = (sw: Swarm, x: number, y: number) => !!sw.smoke && Math.hypot(x - sw.smoke.x, y - sw.smoke.y) < SWARM.smokeR;
const aimMs = (sw: Swarm) => Math.max(SWARM.aimFloor, SWARM.aimMs - sw.wave * 90);
const dartSpeed = (sw: Swarm) => SWARM.dartSpeed + sw.wave * SWARM.dartSpeedStep;

/** Advance the swarm by one frame. Returns the most telling thing that happened, for the sound and the hearts. */
export function stepSwarm(sw: Swarm, player: { x: number; y: number }, dt: number): SwarmEvent {
  if (cleared(sw)) return null;
  sw.humCool = Math.max(0, sw.humCool - dt);
  if (sw.smoke) {
    sw.smoke.ms -= dt;
    if (sw.smoke.ms <= 0) sw.smoke = null;
  }
  // a breath between waves, then the next one comes out of the nest
  if (sw.between > 0) {
    sw.between -= dt;
    if (sw.between <= 0) {
      sw.wave += 1;
      spawn(sw, sw.waves[sw.wave]!);
      return "wave";
    }
    return null;
  }
  let ev: SwarmEvent = null;
  const note = (e: SwarmEvent) => {
    const rank: SwarmEvent[] = [null, "aim", "dart", "dizzy", "fizzle", "sting"];
    if (rank.indexOf(e) > rank.indexOf(ev)) ev = e;
  };
  sw.cooldown = Math.max(0, sw.cooldown - dt);
  const near = Math.hypot(player.x - sw.nestX, player.y - sw.nestY) < SWARM.notice;
  for (const m of sw.moths) {
    if (m.state === "gone") continue;
    m.t += dt;
    // the smoke is a shield: a dart that reaches it fizzles, and nothing drifts inside it
    if (inSmoke(sw, m.x, m.y)) {
      if (m.state === "dart") {
        to(m, "circle");
        sw.cooldown = SWARM.cooldownMs;
        note("fizzle");
        continue;
      }
      const dx = m.x - sw.smoke!.x, dy = m.y - sw.smoke!.y, d = Math.hypot(dx, dy) || 1;
      m.x = sw.smoke!.x + (dx / d) * SWARM.smokeR;
      m.y = sw.smoke!.y + (dy / d) * SWARM.smokeR;
    }
    switch (m.state) {
      case "circle": {
        m.a += ((m.big ? 0.8 : 1) * SWARM.orbitSpeed * dt) / 1000;
        const tx = sw.nestX + Math.cos(m.a) * m.r, ty = sw.nestY + Math.sin(m.a) * m.r * 0.7;
        m.x += (tx - m.x) * Math.min(1, dt / 120);
        m.y += (ty - m.y) * Math.min(1, dt / 120);
        break;
      }
      case "aim":
        if (m.t >= aimMs(sw)) {
          // the line is fixed when the tell ends: this is what the player steps out of
          const dx = player.x - m.x, dy = player.y - 10 - m.y, d = Math.hypot(dx, dy) || 1;
          m.dirX = dx / d;
          m.dirY = dy / d;
          to(m, "dart");
          note("dart");
        }
        break;
      case "dart": {
        const step = (dartSpeed(sw) * dt) / 1000;
        m.x += m.dirX * step;
        m.y += m.dirY * step;
        if (Math.hypot(player.x - m.x, player.y - 10 - m.y) < SWARM.sting + (m.big ? 5 : 0)) {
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
  // up to this wave's number of darters pick you out, one after another, and never while you stand in the smoke
  const attacking = sw.moths.filter((m) => m.state === "aim" || m.state === "dart").length;
  const allowed = sw.waves[sw.wave]!.darters;
  if (near && attacking < allowed && sw.cooldown === 0 && !inSmoke(sw, player.x, player.y)) {
    const pick = sw.moths
      .filter((m) => m.state === "circle")
      .sort((p, q) => Math.hypot(p.x - player.x, p.y - player.y) - Math.hypot(q.x - player.x, q.y - player.y))[0];
    if (pick) {
      to(pick, "aim");
      // a second darter follows a beat behind the first, so the two lines never arrive together
      sw.cooldown = attacking + 1 < allowed ? 450 : 0;
      note("aim");
    }
  }
  return ev;
}

/** Is the hum ready. */
export const humReady = (sw: Swarm) => sw.humCool <= 0;

/** Hum: every moth near enough reels. Returns how many. The hum then needs a moment. */
export function humSwarm(sw: Swarm, player: { x: number; y: number }): number {
  if (!humReady(sw)) return 0;
  sw.humCool = SWARM.humCoolMs;
  let n = 0;
  for (const m of sw.moths)
    if (m.state !== "gone" && m.state !== "dizzy" && Math.hypot(m.x - player.x, m.y - player.y) < SWARM.humReach) {
      to(m, "dizzy");
      n += 1;
    }
  return n;
}

/** Smudge: smoke wraps round where you stand, for a few seconds. */
export function smokeSwarm(sw: Swarm, player: { x: number; y: number }): void {
  sw.smoke = { x: player.x, y: player.y - 8, ms: SWARM.smokeMs };
}

/**
 * A flare of the lantern: every dizzy moth near enough leaves for good, except the Wick Mother the first time,
 * who is only driven back. Returns "cleared" when the last wave is done, "wave" when this wave is done and another
 * is coming, "hit" when only the Mother was struck, "gone" otherwise.
 */
export function flareSwarm(sw: Swarm, player: { x: number; y: number }): SwarmEvent {
  let gone = 0, hit = 0;
  for (const m of sw.moths)
    if (m.state === "dizzy" && Math.hypot(m.x - player.x, m.y - player.y) < SWARM.flareReach) {
      m.hp -= 1;
      if (m.hp <= 0) {
        to(m, "gone");
        gone += 1;
      } else {
        to(m, "circle");
        hit += 1;
        // struck, the Wick Mother calls two of her brood out of the nest
        for (let k = 0; k < 2; k++) {
          const a = Math.random() * Math.PI * 2;
          sw.moths.push({ state: "circle", t: 0, x: sw.nestX, y: sw.nestY, a, r: 20 + k * 10, dirX: 0, dirY: 1, hp: 1, big: false });
        }
      }
    }
  if (!gone && !hit) return null;
  if (left(sw) === 0) {
    if (sw.wave >= sw.waves.length - 1) return "cleared";
    sw.between = SWARM.betweenMs;
    sw.smoke = null;
    return "wave";
  }
  return gone ? "gone" : "hit";
}

/** Is any moth open to a flare from here. */
export function flareable(sw: Swarm, player: { x: number; y: number }): boolean {
  return sw.moths.some((m) => m.state === "dizzy" && Math.hypot(m.x - player.x, m.y - player.y) < SWARM.flareReach);
}
