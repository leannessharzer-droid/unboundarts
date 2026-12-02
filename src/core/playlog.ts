// The play log is how a player who is not in the room tells the builder what happened.
// It records when things were found and how long the walk back took. Nothing personal, nothing sent anywhere.
import type { GameState } from "./state";

export interface PlaySummary {
  minutes: number;
  discoveries: number;
  hintsUsed: number;
  runBack: { art: string; seconds: number | null }[]; // time from learning an Art to standing at the mill again
  puzzles: { id: string; seconds: number }[];
  millVisits: number;
}

function fmt(t: number): string {
  const m = Math.floor(t / 60);
  const sec = Math.round(t - m * 60);
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function summarize(s: GameState): PlaySummary {
  const runBack: PlaySummary["runBack"] = [];
  const puzzles: PlaySummary["puzzles"] = [];
  let millVisits = 0;
  const starts = new Map<string, number>();
  for (let i = 0; i < s.log.length; i++) {
    const l = s.log[i]!;
    if (l.e === "art" && l.d) {
      const back = s.log.slice(i + 1).find((x) => x.e === "enter" && x.d === "area.mill_front");
      runBack.push({ art: l.d, seconds: back ? Math.round(back.t - l.t) : null });
    }
    if (l.e === "enter" && l.d === "area.mill_front") millVisits += 1;
    if (l.e === "puzzle_start" && l.d) starts.set(l.d, l.t);
    if (l.e === "puzzle_done" && l.d && starts.has(l.d)) {
      puzzles.push({ id: l.d, seconds: Math.round(l.t - starts.get(l.d)!) });
      starts.delete(l.d);
    }
  }
  return {
    minutes: Math.round(s.playMs / 6000) / 10,
    discoveries: s.discovered.length,
    hintsUsed: s.hintsUsed,
    runBack,
    puzzles,
    millVisits,
  };
}

/** A short block of plain text the player can copy and paste to the builder. */
export function playLogText(s: GameState, build: string, answers?: Record<string, string>): string {
  const sum = summarize(s);
  const lines: string[] = [];
  lines.push(`UNBOUND ARTS PLAY LOG | build ${build}`);
  lines.push(`Play time ${sum.minutes} min | discoveries ${sum.discoveries} | hints ${sum.hintsUsed} | mill visits ${sum.millVisits} | finished ${s.ended ? "yes" : "no"}`);
  for (const r of sum.runBack) lines.push(`Run back after ${r.art}: ${r.seconds === null ? "did not return yet" : r.seconds + " s"}`);
  for (const p of sum.puzzles) lines.push(`Hands on ${p.id}: ${p.seconds} s`);
  if (answers && Object.keys(answers).length) {
    lines.push("ANSWERS");
    for (const [q, a] of Object.entries(answers)) lines.push(`${q}: ${a}`);
  }
  lines.push("TIMELINE");
  for (const l of s.log) {
    if (l.e === "look" || l.e === "flag") continue; // keep it short
    lines.push(`${fmt(l.t)} ${l.e}${l.d ? " " + l.d : ""}`);
  }
  return lines.join("\n");
}
