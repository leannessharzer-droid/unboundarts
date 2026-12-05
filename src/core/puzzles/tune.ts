// Cracked Song: the Resonance interaction (D64).
// Every made thing has its own note. When it is damaged it forgets it. Ask it to sing and it sings a short tune
// built round its own note, played on five glowing strings. Where its own note should sound, one comes out cracked:
// a little off pitch and rough, and on the easier tiers its string wobbles.
//  1. Listen as often as you like.
//  2. Sing the tune back, string by string. Tap a string for an ordinary note.
//     Hold the string on the cracked note: that sings it whole.
// Get one wrong and the song falls apart; the thing sings it again and you start over. Nothing is lost.
import type { TunePuzzle } from "../schema";
import { seeded } from "../random";

/** The five strings, in semitones from the thing's own note. The middle string is its own note. */
/** How far apart two notes are, in cents. */
export function cents(a: number, b: number): number {
  return 1200 * Math.log2(a / b);
}

export const STRINGS = [-5, -3, 0, 2, 4] as const;
export const KEY_STRING = 2;

export const TUNE_TIERS = {
  1: { notes: 3, noteMs: 720, crackCents: 95, wobble: 1 },
  2: { notes: 4, noteMs: 660, crackCents: 75, wobble: 1 },
  3: { notes: 5, noteMs: 600, crackCents: 55, wobble: 0.45 },
  4: { notes: 5, noteMs: 560, crackCents: 45, wobble: 0.3 },
  5: { notes: 6, noteMs: 500, crackCents: 38, wobble: 0 },
} as const;

/** How long a press must last to count as holding a string, in ms. */
export const HOLD_MS = 450;

export interface TuneOptions {
  /** Keen Ear (a perk) and Assist both slow the song and keep the crack easier to see. */
  keen?: boolean;
  assist?: boolean;
}

export interface Note {
  string: number;
  cracked: boolean;
  /** How far off the cracked note sounds, in cents. 0 for a true note. */
  off: number;
}

export interface TuneState {
  song: Note[];
  stage: "listen" | "sing" | "done";
  /** How far through the song the player has sung. */
  sung: number;
  /** The player's string, while a press is going on. */
  pressing: { string: number; ms: number } | null;
  listens: number;
  slips: number;
  /** While the song plays: ms since it began. */
  playMs: number;
}

export function tierOf(def: TunePuzzle) {
  return TUNE_TIERS[def.tier as 1 | 2 | 3 | 4 | 5];
}

export function freqOf(def: TunePuzzle, string: number, cents = 0): number {
  return def.key * Math.pow(2, (STRINGS[string]! * 100 + cents) / 1200);
}

export function noteMs(def: TunePuzzle, o: TuneOptions = {}): number {
  return tierOf(def).noteMs * (o.keen ? 1.25 : 1) * (o.assist ? 1.35 : 1);
}

/** How strongly the cracked string wobbles while it sounds, 0 to 1. */
export function wobble(def: TunePuzzle, o: TuneOptions = {}): number {
  if (o.assist) return 1;
  const tiers = [1, 2, 3, 4, 5] as const;
  // Keen Ear shows the crack as if the tier were one easier
  const t = o.keen ? tiers[Math.max(0, def.tier - 2)]! : (def.tier as 1 | 2 | 3 | 4 | 5);
  return TUNE_TIERS[t].wobble;
}

/** Build the song. It is the same every time for the same thing, so a player can learn it. */
export function makeSong(def: TunePuzzle): Note[] {
  const rnd = seeded(def.id);
  const tier = tierOf(def);
  // room for its own note to sound once more than it cracks, never twice in a row
  const len = Math.max(def.notes ?? tier.notes, 2 * (def.cracks + 1) - 1);
  // the thing's own note sounds at least once more than it cracks, so the player has to find which one; never twice in a row
  const keys = def.cracks + 1;
  // choose places that never touch: pick from a shorter row, then spread them out by one each
  const picks = new Set<number>();
  while (picks.size < keys) picks.add(Math.floor(rnd() * (len - keys + 1)));
  const keyAt = new Set([...picks].sort((a, b) => a - b).map((v, i) => v + i));
  const strings: number[] = [];
  for (let i = 0; i < len; i++) {
    if (keyAt.has(i)) {
      strings.push(KEY_STRING);
      continue;
    }
    // any other string, but not the one just before and not the thing's own note (that is in the next slot if any)
    let s: number;
    do s = Math.floor(rnd() * STRINGS.length);
    while (s === KEY_STRING || s === strings[i - 1]);
    strings.push(s);
  }
  const keyPlaces = [...keyAt].sort((a, b) => a - b);
  const crackAt = new Set<number>();
  while (crackAt.size < def.cracks) crackAt.add(keyPlaces[Math.floor(rnd() * keyPlaces.length)]!);
  return strings.map((s, i) => {
    const cracked = crackAt.has(i);
    return { string: s, cracked, off: cracked ? tier.crackCents * (rnd() < 0.5 ? -1 : 1) : 0 };
  });
}

export function startTune(def: TunePuzzle): TuneState {
  return { song: makeSong(def), stage: "listen", sung: 0, pressing: null, listens: 1, slips: 0, playMs: 0 };
}

/** The whole song lasts this long, with a breath at the end. */
export function songMs(def: TunePuzzle, st: TuneState, o: TuneOptions = {}): number {
  return st.song.length * noteMs(def, o) + 500;
}

/** Which note is sounding at a moment of the song, or -1 between notes and after the end. */
export function noteAt(def: TunePuzzle, st: TuneState, ms: number, o: TuneOptions = {}): number {
  const n = noteMs(def, o);
  const i = Math.floor(ms / n);
  if (i >= st.song.length || ms < 0) return -1;
  return ms - i * n < n * 0.82 ? i : -1;
}

export type TuneEvent = "song_over" | null;

/** Advance time. While the thing sings, nothing the player does counts. */
export function stepTune(def: TunePuzzle, st: TuneState, dt: number, o: TuneOptions = {}): TuneEvent {
  if (st.pressing) st.pressing.ms += dt;
  if (st.stage !== "listen") return null;
  st.playMs += dt;
  if (st.playMs >= songMs(def, st, o)) {
    st.stage = "sing";
    st.sung = 0;
    return "song_over";
  }
  return null;
}

/** Ask the thing to sing again. */
export function listenAgain(st: TuneState): void {
  if (st.stage === "done") return;
  st.stage = "listen";
  st.playMs = 0;
  st.sung = 0;
  st.pressing = null;
  st.listens += 1;
}

export function pressString(st: TuneState, string: number): void {
  if (st.stage === "sing") st.pressing = { string, ms: 0 };
}

export type SingResult = "good" | "whole" | "done" | "wrong_string" | "should_hold" | "should_tap" | "not_now";

/** The player lets go of the string. Whether it was a tap or a hold depends on how long they pressed. */
export function releaseString(st: TuneState): SingResult {
  const p = st.pressing;
  st.pressing = null;
  if (st.stage !== "sing" || !p) return "not_now";
  const want = st.song[st.sung]!;
  const held = p.ms >= HOLD_MS;
  let r: SingResult;
  if (p.string !== want.string) r = "wrong_string";
  else if (want.cracked && !held) r = "should_hold";
  else if (!want.cracked && held) r = "should_tap";
  else r = want.cracked ? "whole" : "good";
  if (r === "wrong_string" || r === "should_hold" || r === "should_tap") {
    st.slips += 1;
    return r;
  }
  st.sung += 1;
  if (st.sung >= st.song.length) {
    st.stage = "done";
    return "done";
  }
  return r;
}

/** After a slip the thing sings the song again from the start. */
export function fallApart(st: TuneState): void {
  listenAgain(st);
}

/** Is this puzzle fair. Used by the content checker. Returns what is wrong, or null. */
export function tuneProblem(def: TunePuzzle): string | null {
  if (def.cracks === 2 && def.tier < 4) return "two cracks belong to tier 4 or 5";
  if (def.key < 110 || def.key > 1000) return "its own note is too low or too high to hear well";
  const song = makeSong(def);
  if (song.filter((n) => n.cracked).length !== def.cracks) return "the song does not hold the cracks it should";
  if (song.filter((n) => n.string === KEY_STRING && !n.cracked).length < 1) return "its own note must sound true at least once";
  for (let i = 1; i < song.length; i++) if (song[i]!.string === song[i - 1]!.string) return "two notes in a row on one string";
  return null;
}
