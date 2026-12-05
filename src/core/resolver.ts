// The heart of the design: verbs meet tags.
// An object carries tags (affordances). A rule says which verb answers which tag.
// What you can do to a thing is worked out here from what you know and what the thing is.
import type { Afford, Effect, ObjectDef, RuleDef, SenseDef } from "./schema";
import type { Pack } from "./content";
import { artOfVerb, gainXp, skillLevel } from "./skills";
import { allHold, applyEffects, logEvent, noteUse, type GameEvent, type GameState } from "./state";

export interface Action {
  objId: string;
  rule: RuleDef;
  afford: Afford;
  labelKey: string;
}

export function isVisible(o: ObjectDef, s: GameState): boolean {
  return allHold(s, o.visibleWhen);
}

/** The tags an object carries right now. Tags come and go as the world changes. */
export function activeAffords(o: ObjectDef, s: GameState): Afford[] {
  return o.affords.filter((a) => allHold(s, a.when));
}

/** Everything the player can do to this object right now, best first. */
export function actionsFor(o: ObjectDef, s: GameState, pack: Pack): Action[] {
  if (!isVisible(o, s)) return [];
  const out: Action[] = [];
  for (const afford of activeAffords(o, s)) {
    for (const rule of pack.rulesByTag.get(afford.tag) ?? []) {
      if (rule.verb !== null && !s.caps.has(rule.verb)) continue;
      out.push({ objId: o.id, rule, afford, labelKey: afford.labelKey ?? rule.labelKey });
    }
  }
  return out.sort((a, b) => b.rule.priority - a.rule.priority);
}

/** The companion walking with the player right now, if any. */
export function companionOf(s: GameState, pack: Pack) {
  return pack.companions.find((c) => allHold(s, c.when)) ?? null;
}

/** Which of the player's Senses pick this object out right now. Senses are always on. */
export function sensesOn(o: ObjectDef, s: GameState, pack: Pack): SenseDef[] {
  if (!isVisible(o, s)) return [];
  const tags = new Set(activeAffords(o, s).map((a) => a.tag));
  return pack.senses.filter((sense) => s.caps.has(sense.grantedBy) && sense.tags.some((tag) => tags.has(tag)));
}

export type Outcome =
  | { kind: "text"; key: string; events: GameEvent[] }
  | { kind: "blocked"; key: string }
  | { kind: "puzzle"; puzzleId: string }
  | { kind: "dialogue"; dialogueId: string }
  | { kind: "none"; events: GameEvent[] };

function pickText(a: Afford, s: GameState): string | undefined {
  return a.text?.find((v) => allHold(s, v.when))?.key;
}

/**
 * Start an action. Instant actions apply their effects now.
 * Puzzles and dialogues hand control to the screen, which calls finishAction when the player succeeds.
 */
/** Whether the work just started is on something new, held until it is finished. */
const pendingWork = new WeakMap<GameState, boolean>();

/**
 * Work comes out fine once you are good enough at its Art: the level at least the work's tier (2 for work with no tier).
 * A fine result sets the work's fine flag, which the world can notice (a fine lantern burns brighter).
 */
export function workQuality(s: GameState, pack: Pack, puzzleId: string | undefined, verb: string | null | undefined): GameEvent[] {
  const def = puzzleId ? pack.puzzles.get(puzzleId) : undefined;
  const fine = def && "fineFlag" in def ? def.fineFlag : undefined;
  const art = verb ? artOfVerb(pack, verb) : null;
  if (!fine || !art) return [];
  const need = "tier" in def! ? Math.max(2, def!.tier) : 2;
  return skillLevel(s, art) >= need ? applyEffects(s, pack, [{ setFlag: fine }]) : [];
}

export function beginAction(s: GameState, pack: Pack, action: Action): Outcome {
  const { afford, rule } = action;
  if (afford.requires && !allHold(s, afford.requires.when)) {
    logEvent(s, "blocked", action.objId);
    return { kind: "blocked", key: afford.requires.missingKey };
  }
  // skill experience: doing counts more than looking, and doing it to something new counts double (D68)
  const xpEvents: GameEvent[] = [];
  if (rule.verb) {
    logEvent(s, "verb", `${rule.verb} ${action.objId}`);
    const first = !s.uses.get(rule.verb)?.has(action.objId);
    noteUse(s, rule.verb, action.objId);
    if (rule.kind !== "puzzle") xpEvents.push(...gainXp(s, pack, rule.verb, rule.kind === "look" ? "look" : "act", first));
    else pendingWork.set(s, first);
  }
  if (rule.kind !== "look") noteUse(s, "any", action.objId); // anything done to a thing, beyond looking
  if (rule.kind === "puzzle") {
    if (!afford.puzzle) throw new Error(`Object ${action.objId} tag ${afford.tag} needs a puzzle`);
    logEvent(s, "puzzle_start", afford.puzzle);
    return { kind: "puzzle", puzzleId: afford.puzzle };
  }
  if (rule.kind === "talk") {
    if (!afford.dialogue) throw new Error(`Object ${action.objId} needs a dialogue`);
    return { kind: "dialogue", dialogueId: afford.dialogue };
  }
  // look, take, instant, go: pick the words first (they describe the world before it changes), then change it
  const key = pickText(afford, s);
  logEvent(s, rule.kind, action.objId);
  const events = [...xpEvents, ...applyEffects(s, pack, afford.effects)];
  if (key) return { kind: "text", key, events };
  return { kind: "none", events };
}

/** The player finished the hands on part. Apply what it earns. */
export function finishAction(s: GameState, pack: Pack, action: Action): { key?: string; events: GameEvent[] } {
  logEvent(s, "puzzle_done", action.afford.puzzle ?? action.objId);
  const events: GameEvent[] = [];
  if (action.rule.verb) events.push(...gainXp(s, pack, action.rule.verb, "work", pendingWork.get(s) ?? false));
  pendingWork.delete(s);
  events.push(...workQuality(s, pack, action.afford.puzzle, action.rule.verb));
  events.push(...applyEffects(s, pack, action.afford.effects));
  const out: { key?: string; events: GameEvent[] } = { events };
  if (action.afford.doneKey) out.key = action.afford.doneKey;
  return out;
}

// ---- dialogue ----
export function pickDialogueNode(s: GameState, pack: Pack, dialogueId: string) {
  const d = pack.dialogues.get(dialogueId);
  if (!d) throw new Error("Unknown dialogue " + dialogueId);
  const node = d.nodes.find((n) => allHold(s, n.when));
  if (!node) throw new Error(`Dialogue ${dialogueId} has nothing to say in this state`);
  return { dialogue: d, node };
}

/** The player picked an answer. Returns what the speaker says back and what changed. */
export function finishDialogueChoice(s: GameState, pack: Pack, dialogueId: string, nodeId: string, index: number): { lines: string[]; events: GameEvent[] } {
  const node = pack.dialogues.get(dialogueId)?.nodes.find((n) => n.id === nodeId);
  const option = node?.choice?.options[index];
  if (!option) throw new Error(`Unknown choice ${dialogueId}/${nodeId}/${index}`);
  logEvent(s, "choice", `${nodeId} ${index + 1}`);
  return { lines: option.lines ?? [], events: applyEffects(s, pack, option.effects) };
}

export function finishDialogueNode(s: GameState, pack: Pack, dialogueId: string, nodeId: string): GameEvent[] {
  const d = pack.dialogues.get(dialogueId);
  const node = d?.nodes.find((n) => n.id === nodeId);
  if (!node) throw new Error(`Unknown dialogue node ${dialogueId}/${nodeId}`);
  logEvent(s, "talk", nodeId);
  return applyEffects(s, pack, node.effects);
}

// ---- items you can use from the bag ----
export interface ItemUse {
  itemId: string;
  useId: string;
  labelKey: string;
  puzzle?: string;
  dialogue?: string;
  effects: Effect[];
  doneKey?: string;
}

export function itemUses(s: GameState, pack: Pack, itemId: string): ItemUse[] {
  const item = pack.items.get(itemId);
  if (!item || (s.items.get(itemId) ?? 0) < 1) return [];
  const out: ItemUse[] = [];
  for (const u of item.uses ?? []) {
    if (!allHold(s, u.when)) continue;
    const use: ItemUse = { itemId, useId: u.id, labelKey: u.labelKey, effects: u.effects };
    if (u.puzzle) use.puzzle = u.puzzle;
    if (u.dialogue) use.dialogue = u.dialogue;
    if (u.doneKey) use.doneKey = u.doneKey;
    out.push(use);
  }
  return out;
}

export function finishItemUse(s: GameState, pack: Pack, use: ItemUse): GameEvent[] {
  logEvent(s, "use", use.useId);
  return applyEffects(s, pack, use.effects);
}

// ---- the tracker: places worth a return trip ----
export interface Opportunity {
  locId: string;
  objIds: string[];
}

/**
 * Places the player already knows where something now answers to one of their verbs.
 * Only objects the player has laid eyes on count, so the tracker never spoils what is behind a closed door.
 */
export function opportunities(s: GameState, pack: Pack): Opportunity[] {
  const byLoc = new Map<string, string[]>();
  for (const o of pack.objects.values()) {
    if (!o.loc || !s.seen.has(o.id)) continue;
    const loc = pack.locations.get(o.loc);
    if (!loc || !s.flags.has(loc.seenFlag)) continue;
    if (!actionsFor(o, s, pack).some((a) => a.rule.verb !== null)) continue;
    const list = byLoc.get(o.loc) ?? [];
    list.push(o.id);
    byLoc.set(o.loc, list);
  }
  return [...byLoc.entries()].map(([locId, objIds]) => ({ locId, objIds }));
}
