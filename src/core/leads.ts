// Leads are the gentle "what next" line. They never expire and nothing punishes ignoring them.
import type { LeadDef } from "./schema";
import type { Pack } from "./content";
import { allHold, logEvent, type GameState } from "./state";

/** The first lead that is not done yet, or undefined when everything is done. */
export function currentLead(s: GameState, pack: Pack): LeadDef | undefined {
  return pack.leads.find((l) => !allHold(s, l.doneWhen));
}

/** Hints come in three strengths on request: a nudge, the area, then the plain answer. */
export function hintFor(s: GameState, pack: Pack, level: 0 | 1 | 2): string | undefined {
  const lead = currentLead(s, pack);
  if (!lead) return undefined;
  s.hintsUsed += 1;
  logEvent(s, "hint", `${lead.id}:${level + 1}`);
  return lead.hints[level];
}
