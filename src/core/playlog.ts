// The play log is how a player who is not in the room tells the builder what happened.
// It records when things were found and how soon each new power got used. Nothing personal, nothing sent anywhere.
import type { Pack } from "./content";
import type { GameState } from "./state";

export interface PlaySummary {
  minutes: number;
  discoveries: number;
  hintsUsed: number;
  /** For each new power: how long until the player first used it, on what, and on how many different things in all. */
  firstUse: { power: string; seconds: number | null; on: string | null; things: number }[];
  puzzles: { id: string; seconds: number }[];
  stepsAway: number; // hands on screens the player left unfinished
  choices: string[];
}

function fmt(t: number): string {
  const m = Math.floor(t / 60);
  const sec = Math.round(t - m * 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function summarize(s: GameState, pack?: Pack): PlaySummary {
  const firstUse: PlaySummary["firstUse"] = [];
  const puzzles: PlaySummary["puzzles"] = [];
  const choices: string[] = [];
  let stepsAway = 0;
  const starts = new Map<string, number>();
  for (let i = 0; i < s.log.length; i++) {
    const l = s.log[i]!;
    if ((l.e === "art" || l.e === "cap") && l.d) {
      // an Art is used through its verbs. A lone capability is its own verb.
      const verbs = l.e === "art" ? (pack?.arts.get(l.d)?.caps ?? []) : [l.d];
      const uses = s.log.slice(i + 1).filter((x) => x.e === "verb" && x.d && verbs.some((v) => x.d!.startsWith(v + " ")));
      const first = uses[0];
      firstUse.push({
        power: l.d,
        seconds: first ? Math.round(first.t - l.t) : null,
        on: first ? first.d!.split(" ")[1]! : null,
        things: new Set(uses.map((u) => u.d!.split(" ")[1])).size,
      });
    }
    if (l.e === "puzzle_start" && l.d) starts.set(l.d, l.t);
    if (l.e === "puzzle_done" && l.d && starts.has(l.d)) {
      puzzles.push({ id: l.d, seconds: Math.round(l.t - starts.get(l.d)!) });
      starts.delete(l.d);
    }
    if (l.e === "puzzle_left") stepsAway += 1;
    if (l.e === "choice" && l.d) choices.push(l.d);
  }
  return { minutes: Math.round(s.playMs / 6000) / 10, discoveries: s.discovered.length, hintsUsed: s.hintsUsed, firstUse, puzzles, stepsAway, choices };
}

/** A short block of plain text the player can copy and paste to the builder. */
export function playLogText(s: GameState, build: string, answers?: Record<string, string>, pack?: Pack): string {
  const sum = summarize(s, pack);
  const lines: string[] = [];
  lines.push(`UNBOUND ARTS PLAY LOG | build ${build}`);
  lines.push(`Play time ${sum.minutes} min | discoveries ${sum.discoveries} | hints ${sum.hintsUsed} | stepped away ${sum.stepsAway} | finished ${s.ended ? "yes" : "no"}`);
  for (const u of sum.firstUse) {
    lines.push(u.seconds === null ? `First use of ${u.power}: not used yet` : `First use of ${u.power}: after ${u.seconds} s on ${u.on} | used on ${u.things} things in all`);
  }
  for (const p of sum.puzzles) lines.push(`Hands on ${p.id}: ${p.seconds} s`);
  if (sum.choices.length) lines.push(`Answers picked in talk: ${sum.choices.join(", ")}`);
  if (answers && Object.keys(answers).length) {
    lines.push("ANSWERS");
    for (const [q, a] of Object.entries(answers)) lines.push(`${q}: ${a}`);
  }
  lines.push("TIMELINE");
  for (const l of s.log) {
    if (l.e === "look" || l.e === "flag" || l.e === "verb") continue; // keep it short
    lines.push(`${fmt(l.t)} ${l.e}${l.d ? " " + l.d : ""}`);
  }
  return lines.join("\n");
}
